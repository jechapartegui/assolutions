#!/usr/bin/env node
'use strict';
// Versioned SQL migration launcher, separate from the web console. No shell, no remote code execution.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const { Client } = require('pg');
const root = path.resolve(__dirname, '..');
function env() {
  const out = { ...process.env },
    p = path.join(root, 'apps', 'assolutions-back', '.env.local');
  if (fs.existsSync(p))
    for (const raw of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z_0-9]+)\s*=\s*(.*)$/.exec(raw.trim());
      if (m && !out[m[1]]) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  return out;
}
async function main() {
  const [target, file, flag] = process.argv.slice(2);
  if (
    !['preprod', 'prod'].includes(target) ||
    !file ||
    !['--plan', '--apply'].includes(flag) ||
    process.argv.length !== 5
  )
    throw Error(
      'Usage: npm run db:super-admin:script -- preprod|prod chemin.sql --plan|--apply'
    );
  const full = path.resolve(root, file);
  const relative = path.relative(root, full).replace(/\\/g, '/');
  if (
    !/^(database\/migrations|scripts\/migrations)\/.+\.sql$/.test(relative) ||
    !fs.existsSync(full) ||
    fs.realpathSync(full) !== full
  )
    throw Error(
      'Seuls les fichiers SQL versionnés dans les répertoires de migration sont autorisés'
    );
  cp.execFileSync('git', ['ls-files', '--error-unmatch', '--', relative], {
    cwd: root,
    stdio: 'ignore',
  });
  cp.execFileSync('git', ['diff', '--quiet', 'HEAD', '--', relative], {
    cwd: root,
    stdio: 'ignore',
  });
  const contents = fs.readFileSync(full, 'utf8');
  const hash = crypto.createHash('sha256').update(contents).digest('hex');
  const settings = env(),
    label = target.toUpperCase(),
    url = new URL(settings['DATABASE_' + label] || 'invalid:');
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.hostname !==
      settings[label + '_EXPECTED_HOST_FRAGMENT']?.toLowerCase() ||
    decodeURIComponent(url.pathname.slice(1)) !==
      settings[label + '_EXPECTED_DATABASE'] ||
    !url.password
  )
    throw Error('Destination non vérifiée. Exécuter npm run db:setup.');
  const other =
    settings['DATABASE_' + (target === 'prod' ? 'PREPROD' : 'PROD')];
  if (other && new URL(other).hostname === url.hostname)
    throw Error('Cibles sur le même hôte : refus');
  console.log(
    `${label} — ${url.hostname}/${decodeURIComponent(
      url.pathname.slice(1)
    )}\nScript : ${relative}\nSHA256 : ${hash}\n--plan n’exécute rien. --apply applique le script tel que versionné ; vérifier explicitement les BEGIN/COMMIT/ROLLBACK et réaliser une sauvegarde.`
  );
  if (flag === '--plan') return;
  if (!process.stdin.isTTY) throw Error('Terminal interactif obligatoire');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let ok;
  try {
    ok = await rl.question(
      `Confirmez en tapant APPLIQUER_${label}_${hash.slice(0, 12)} : `
    );
  } finally {
    rl.close();
  }
  if (ok !== `APPLIQUER_${label}_${hash.slice(0, 12)}`) throw Error('Annulé');
  if (
    crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex') !==
    hash
  )
    throw Error('Le script a changé depuis sa prévisualisation');
  url.search = '';
  const db = new Client({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
  });
  await db.connect();
  try {
    const check = await db.query('SELECT current_database() AS database');
    if (check.rows[0].database !== settings[label + '_EXPECTED_DATABASE'])
      throw Error('Base inattendue');
    await db.query("SET statement_timeout='180s'; SET lock_timeout='5s'");
    const result = await db.query(contents);
    const commands = (Array.isArray(result) ? result : [result]).map((x) => ({
      command: x.command,
      rows: x.rowCount,
    }));
    console.log(
      'Script terminé (résultats non affichés) :',
      JSON.stringify(commands)
    );
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(
    'Script non terminé : ' + (e.code ? 'SQLSTATE ' + e.code : e.message)
  );
  process.exitCode = 1;
});
