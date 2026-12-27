#!/usr/bin/env node
'use strict';
// Run locally on the administrator PC; never in CI or on a shared terminal.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');
const readline = require('node:readline/promises');
const root = path.resolve(__dirname, '..');
function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0,
    v = 0,
    s = '';
  for (const b of bytes) {
    v = (v << 8) | b;
    bits += 8;
    while (bits >= 5) {
      s += alphabet[(v >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) s += alphabet[(v << (5 - bits)) & 31];
  return s;
}
function readLocal() {
  const file = path.join(root, 'apps', 'assolutions-back', '.env.local');
  const env = { ...process.env };
  if (fs.existsSync(file))
    for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z_0-9]+)\s*=\s*(.*)$/.exec(raw.trim());
      if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  return env;
}
function credentials() {
  const password = crypto.randomBytes(24).toString('base64url'),
    salt = crypto.randomBytes(16),
    hash = crypto.scryptSync(password, salt, 32, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 160 * 1024 * 1024,
    });
  return {
    password,
    hash: `scrypt$131072$8$1$${salt.toString('hex')}$${hash.toString('hex')}`,
    totp: base32(crypto.randomBytes(20)),
  };
}
async function main() {
  const [target, flag] = process.argv.slice(2);
  if (
    !['preprod', 'prod'].includes(target) ||
    !['--check', '--apply', '--refresh-grants'].includes(flag) ||
    process.argv.length !== 4
  )
    throw Error(
      'Usage: npm run db:super-admin -- preprod|prod --check|--apply|--refresh-grants'
    );
  const env = readLocal(),
    label = target.toUpperCase(),
    raw = env['DATABASE_' + label];
  if (!raw) throw Error('DATABASE_' + label + ' manquant dans .env.local');
  const u = new URL(raw);
  if (
    !['postgres:', 'postgresql:'].includes(u.protocol) ||
    !u.hostname ||
    !u.password ||
    !u.username ||
    u.hostname !== env[label + '_EXPECTED_HOST_FRAGMENT']?.toLowerCase() ||
    decodeURIComponent(u.pathname.slice(1)) !==
      env[label + '_EXPECTED_DATABASE']
  )
    throw Error(
      'Contrôle indépendant de la destination absent ou incohérent. Exécuter npm run db:setup.'
    );
  const other = env['DATABASE_' + (target === 'prod' ? 'PREPROD' : 'PROD')];
  if (other && new URL(other).hostname === u.hostname)
    throw Error('PREPROD et PROD sur le même hôte : refus');
  const ownerUrl = new URL(u);
  ownerUrl.search = '';
  const db = new Client({
    connectionString: ownerUrl.toString(),
    ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 10000,
  });
  await db.connect();
  try {
    const status = (
      await db.query(
        "SELECT current_database() AS database, current_user AS role, EXISTS(SELECT 1 FROM pg_roles WHERE rolname='assolutions_superadmin') AS role_exists, to_regclass('super_admin.audit') IS NOT NULL AS migration_done"
      )
    ).rows[0];
    if (status.database !== env[label + '_EXPECTED_DATABASE'])
      throw Error('Base inattendue');
    console.log(
      `${label}: hôte et base vérifiés. Migration=${status.migration_done}, rôle dédié=${status.role_exists}.`
    );
    if (flag === '--check') return;
    if (!process.stdin.isTTY)
      throw Error('Confirmation sur terminal interactif obligatoire');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    let answer;
    try {
      answer = await rl.question(`Confirmez en tapant CONFIGURER_${label}: `);
    } finally {
      rl.close();
    }
    if (answer !== `CONFIGURER_${label}`) throw Error('Annulé');
    if (flag === '--refresh-grants') {
      if (!status.role_exists || !status.migration_done)
        throw Error('Configuration initiale nécessaire');
      await db.query(
        fs.readFileSync(
          path.join(
            root,
            'database/migrations/20261218_super_admin_grants.sql'
          ),
          'utf8'
        )
      );
      await db.query(
        'UPDATE super_admin.auth_state SET maintenance=false,generation=generation+1 WHERE environment=$1',
        [target]
      );
      console.log('Droits actualisés ; sessions invalidées.');
      return;
    }
    if (status.role_exists)
      throw Error(
        'Le rôle existe déjà. Utiliser --refresh-grants ou faire une rotation contrôlée en tant que propriétaire.'
      );
    const dbPassword = crypto.randomBytes(32).toString('hex'),
      c = credentials();
    await db.query(
      fs.readFileSync(
        path.join(root, 'database/migrations/20261218_super_admin.sql'),
        'utf8'
      )
    );
    // Only generated hex is interpolated, not user input. Do not log any SQL or error detail.
    await db.query(
      `CREATE ROLE assolutions_superadmin LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${dbPassword}'`
    );
    try {
      await db.query(
        fs.readFileSync(
          path.join(
            root,
            'database/migrations/20261218_super_admin_grants.sql'
          ),
          'utf8'
        )
      );
    } catch (e) {
      try {
        await db.query('ROLLBACK');
        await db.query('DROP ROLE assolutions_superadmin');
      } catch {}
      throw e;
    }
    const restricted = new URL(ownerUrl);
    restricted.username = 'assolutions_superadmin';
    restricted.password = dbPassword;
    console.log(
      '\nConserver le mot de passe dans le gestionnaire de mots de passe et saisir le secret dans une application TOTP. Ne pas partager les valeurs.'
    );
    console.log(
      'Mot de passe Super Admin : ' +
        c.password +
        '\nSecret TOTP (SHA1, 6 chiffres, 30 s) : ' +
        c.totp
    );
    console.log(
      '\nVariables back Render, secret local uniquement (adapter le hostname au DATABASE_URL du service si interne) :'
    );
    console.log(
      'SUPER_ADMIN_ENABLED=false\nSUPER_ADMIN_TARGET=' +
        target +
        '\nSUPER_ADMIN_WRITE_ENABLED=false\nSUPER_ADMIN_PASSWORD_HASH=' +
        c.hash +
        '\nSUPER_ADMIN_TOTP_SECRET=' +
        c.totp +
        '\nSUPER_ADMIN_DATABASE_URL=' +
        restricted.toString()
    );
    console.log(
      'Activer seulement après validation et fermeture du terminal contenant les valeurs.'
    );
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(
    'Configuration refusée : ' + (e.code ? 'SQLSTATE ' + e.code : e.message)
  );
  process.exitCode = 1;
});
