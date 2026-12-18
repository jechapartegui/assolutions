#!/usr/bin/env node
'use strict';

// Assolutions : operations PostgreSQL MANUELLES depuis le PC administrateur.
// Usage : node scripts/db-maintenance.cjs backup-prod [--plan] [--output-dir=...]
//         node scripts/db-maintenance.cjs prod-to-preprod --execute --preprod-isolated [--output-dir=...]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, 'apps', 'assolutions-back', '.env.local');
const DATE = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');
const fail = (message) => { throw new Error(message); };

function help() {
  console.log([
    'Assolutions — maintenance locale PostgreSQL',
    '  backup-prod [--plan] [--output-dir=CHEMIN]',
    '  prod-to-preprod --plan [--output-dir=CHEMIN]',
    '  prod-to-preprod-anonymized --execute --preprod-isolated [--output-dir=CHEMIN]',
    '  prod-to-preprod-raw --execute --preprod-isolated [--output-dir=CHEMIN]',
    '  prod-to-preprod : alias historique du mode anonymisé',
    'Variables requises dans apps/assolutions-back/.env.local :',
    '  DATABASE_PROD (les autres paramètres peuvent être créés via npm run db:setup)',
    '  DATABASE_PREPROD et garde-fous : requis seulement pour restaurer PREPROD',
    '  PREPROD_TEST_PASSWORD (mode anonymisé seulement)',
    'Sauvegardes hors Git. Aucun lancement automatique ni accès en écriture à la PROD.',
  ].join('\n'));
}
function cli(args) {
  const operation = args[0];
  if (!operation || ['-h', '--help', 'help'].includes(operation)) { help(); process.exit(0); }
  if (!['backup-prod', 'prod-to-preprod','prod-to-preprod-anonymized','prod-to-preprod-raw'].includes(operation)) fail('Commande inconnue : ' + operation);
  const flags = args.slice(1);
  for (const flag of flags) {
    if (!['--plan', '--execute', '--preprod-isolated'].includes(flag) && !flag.startsWith('--output-dir=')) fail('Option inconnue : ' + flag);
  }
  if (flags.includes('--plan') && flags.includes('--execute')) fail('--plan et --execute incompatibles.');
  const customDir = flags.find(x => x.startsWith('--output-dir='));
  return {
    operation, anonymize:operation!=='prod-to-preprod-raw', plan: flags.includes('--plan'), execute: flags.includes('--execute'),
    isolated: flags.includes('--preprod-isolated'),
    directory: customDir ? customDir.slice('--output-dir='.length) : path.join(os.homedir(), 'Documents', 'Assolutions', 'Backups'),
  };
}
function readEnv() {
  if (!fs.existsSync(ENV_PATH)) fail('Fichier absent : ' + ENV_PATH);
  const values = {};
  for (const lineRaw of fs.readFileSync(ENV_PATH, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = lineRaw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx < 1) continue;
    const name = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (value.length >= 2 && ['"', "'"].includes(value[0]) && value.at(-1) === value[0]) value = value.slice(1, -1);
    values[name] = value;
  }
  return values;
}
function connect(url, label, env, requireIdentity = false) {
  const variable = label === 'PROD' ? 'DATABASE_PROD' : 'DATABASE_PREPROD';
  if (!url) fail(variable + ' manquante dans apps/assolutions-back/.env.local. Lance npm run db:setup.');
  let parsed;
  try { parsed = new URL(url); } catch { fail(variable + ' : URL PostgreSQL invalide. Lance npm run db:setup.'); }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) fail(variable + ' : protocole PostgreSQL requis.');
  const host = parsed.hostname.toLowerCase();
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const username = decodeURIComponent(parsed.username);
  const expectedName = env[label + '_EXPECTED_DATABASE'];
  const expectedHost = env[label + '_EXPECTED_HOST_FRAGMENT'];
  if (!host || !name || !username || !parsed.password) fail(variable + ' : hôte, base, utilisateur et mot de passe requis.');
  if (['localhost','127.0.0.1','::1','[::1]'].includes(host)) fail(label + ' : base distante obligatoire.');
  if ((expectedName && !expectedHost) || (!expectedName && expectedHost)) {
    fail(label + ' : identifiants de contrôle incomplets. Lance npm run db:setup.');
  }
  if (requireIdentity && (!expectedName || !expectedHost)) {
    fail(label + ' : vérification indépendante de la destination requise pour restauration. Lance npm run db:setup.');
  }
  if (expectedName && (name !== expectedName || host !== expectedHost.toLowerCase())) {
    fail(label + ' : destination inattendue (' + host + '/' + name + ').');
  }
  if (!expectedName) {
    console.warn('ATTENTION : ' + label + ' sans identifiants de contrôle ; sauvegarde en lecture seule. Lance npm run db:setup pour valider la cible.');
  }
  return {
    label, host, name, username,
    password: decodeURIComponent(parsed.password), port: parsed.port || '5432',
    sslmode: parsed.searchParams.get('sslmode') || 'require',
  };
}
function tool(name) {
  if (process.platform === 'win32') {
    const folder = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PostgreSQL');
    if (fs.existsSync(folder)) {
      for (const version of fs.readdirSync(folder).filter(v => /^\d+$/.test(v)).sort((a,b) => +b - +a)) {
        const file = path.join(folder, version, 'bin', name + '.exe');
        if (fs.existsSync(file)) return file;
      }
    }
  }
  return name;
}
function pg(command, database, args, { withoutDb = false, quiet = false } = {}) {
  const connectArgs = ['-h', database.host, '-p', database.port, '-U', database.username, '-d', database.name];
  const result = cp.spawnSync(tool(command), withoutDb ? args : [...connectArgs, ...args], {
    env: { ...process.env, PGPASSWORD: database.password, PGSSLMODE: database.sslmode },
    encoding: 'utf8', stdio: quiet ? 'ignore' : 'inherit', windowsHide:true,
  });
  if (result.error || result.status !== 0) fail(command + ' : échec sur ' + database.label + ' (code ' + result.status + ') ' + (result.error?.message || ''));
}
function major(database) {
  const r = cp.spawnSync(tool('psql'), ['-X', '-A', '-t', '-h', database.host, '-p', database.port, '-U', database.username, '-d', database.name, '-c', 'SHOW server_version_num'], {
    env: { ...process.env, PGPASSWORD: database.password, PGSSLMODE: database.sslmode }, encoding:'utf8', windowsHide:true,
  });
  if (r.error || r.status !== 0) fail('Impossible de lire la version de ' + database.label);
  const value = Number(r.stdout.trim());
  if (!Number.isFinite(value) || value < 10000) fail('Version PostgreSQL invalide.');
  return Math.floor(value / 10000);
}
function archive(database, filename, excludeSuperAdmin = false) {
  console.log('Export ' + database.label + ' : ' + filename);
  pg('pg_dump', database, ['--format=custom','--compress=9','--no-owner','--no-privileges',
    '--exclude-extension=pg_stat_statements', ...(excludeSuperAdmin ? ['--exclude-schema=super_admin'] : []),'--file=' + filename]);
  if (!fs.existsSync(filename) || fs.statSync(filename).size < 100) fail('Dump absent ou vide.');
  pg('pg_restore', database, ['--list',filename], {withoutDb:true, quiet:true});
  if (process.platform !== 'win32') fs.chmodSync(filename, 0o600);
  const sha = crypto.createHash('sha256');
  const fd = fs.openSync(filename, 'r');
  const b = Buffer.alloc(1024*1024);
  try { let n; while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) sha.update(b.subarray(0,n)); }
  finally { fs.closeSync(fd); }
  const digest = sha.digest('hex');
  fs.writeFileSync(filename + '.sha256', digest + '  ' + path.basename(filename) + '\n', {mode:0o600});
  console.log('Vérification archive OK, ' + (fs.statSync(filename).size/1024/1024).toFixed(1) + ' Mio, SHA256 ' + digest);
}
// Restore SQL and schema reset are executed in the SAME PostgreSQL transaction.
// The TOC public schema entry is omitted, since we explicitly recreate public.
function superAdminMaintenance(database, enabled) {
  const command = enabled
    ? "DO $sa$ BEGIN IF to_regclass('super_admin.auth_state') IS NOT NULL THEN INSERT INTO super_admin.auth_state(environment,maintenance) VALUES('preprod',true) ON CONFLICT(environment) DO UPDATE SET maintenance=true,generation=super_admin.auth_state.generation+1; END IF; END $sa$;"
    : "DO $sa$ BEGIN IF to_regclass('super_admin.auth_state') IS NOT NULL THEN UPDATE super_admin.auth_state SET maintenance=false WHERE environment='preprod'; END IF; END $sa$;";
  pg('psql',database,['-X','-v','ON_ERROR_STOP=1','-c',command]);
}
function restore(database, file, isolate = false) {
  if (database.label !== 'PREPROD') fail('Restauration refusée : destination non PREPROD.');
  const work=fs.mkdtempSync(path.join(path.dirname(file),'.restore-'));
  try {
    const list=cp.spawnSync(tool('pg_restore'),['--list',file],{encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024});
    if(list.error||list.status!==0)fail('Lecture du sommaire de restauration impossible.');
    const toc=path.join(work,'archive.list'),sql=path.join(work,'restore.sql');
    fs.writeFileSync(toc,list.stdout.split(/\r?\n/).filter(line=>!/^\d+;\s+\d+\s+\d+\s+SCHEMA\s+-\s+public(?:\s|$)/.test(line)).join('\n'),{mode:0o600});
    pg('pg_restore',database,['--no-owner','--no-privileges','--exit-on-error','--use-list='+toc,'--file='+sql,file],{withoutDb:true});
    if(process.platform!=='win32')fs.chmodSync(sql,0o600);
    const args=['-X','-q','-v','ON_ERROR_STOP=1','--single-transaction','-c','DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;','-f',sql];
    if(isolate)args.push('-f',path.join(__dirname,'neutralize-preprod-integrations.sql'));
    superAdminMaintenance(database,true);
    pg('psql',database,args);
    // Restoring public drops the limited role grants; refresh locally using db:super-admin -- preprod --refresh-grants.
    // Fail closed until grants have been reviewed/reapplied.

  } finally {fs.rmSync(work,{recursive:true,force:true});}
}
function directory(dir) {
  const resolved = path.resolve(dir);
  const relative = path.relative(ROOT, resolved);
  if (!relative.startsWith('..' + path.sep)) fail('Répertoire de sauvegarde interdit dans le dépôt Git.');
  fs.mkdirSync(resolved, {recursive:true,mode:0o700});
  return resolved;
}
async function prompt() {
  const rl = readline.createInterface({input:process.stdin,output:process.stdout});
  try {
    const answer = await rl.question('PREPROD sera écrasée. Confirme en tapant REMPLACER_PREPROD : ');
    if (answer !== 'REMPLACER_PREPROD') fail('Confirmation annulée.');
  } finally {rl.close();}
}
async function main() {
  const options = cli(process.argv.slice(2));
  const env = readEnv();
  const destructive = options.operation !== 'backup-prod';
  const prod = connect(env.DATABASE_PROD, 'PROD', env, destructive);
  const preprod = destructive ? connect(env.DATABASE_PREPROD, 'PREPROD', env, true) : null;
  if (preprod && prod.host === preprod.host) fail('Source et destination partagent le même host : refus.');
  console.log('\n' + options.operation + ' : source=' + prod.host + '/' + prod.name);
  if (preprod) {
    console.log('Destination=' + preprod.host + '/' + preprod.name);
    console.log('Mode : ' + (options.anonymize?'AVEC ANONYMISATION':'SANS ANONYMISATION (données réelles, accès restreint)'));
  }
  console.log('Dossier=' + path.resolve(options.directory));
  if (options.plan) { console.log('PLAN VALIDE — aucune connexion ou modification.'); return; }

  if (preprod) {
    if (!options.execute || !options.isolated) fail('Restauration interdite sans --execute et --preprod-isolated.');
    if (options.anonymize && (!env.PREPROD_TEST_PASSWORD || env.PREPROD_TEST_PASSWORD.length < 12 || !/\d/.test(env.PREPROD_TEST_PASSWORD))) fail('PREPROD_TEST_PASSWORD requis : 12 caractères et chiffre.');
    console.log('IMPORTANT : suspendre API/cron PREPROD dans Render et désactiver SMTP/Google/HelloAsso avant de continuer.');
    await prompt();
  }
  const dir = directory(options.directory);
  const prodFile = path.join(dir, 'assolutions-prod-' + DATE + '.dump');
  const prodVersion = major(prod);
  if (!preprod) {
    archive(prod,prodFile);
    console.log('Sauvegarde PROD locale terminée. Archiver une copie chiffrée hors du PC.');
    return;
  }
  const ppVersion = major(preprod);
  if (ppVersion < prodVersion) fail('PREPROD PostgreSQL ' + ppVersion + ' < PROD ' + prodVersion);
  const ppFile = path.join(dir,'assolutions-preprod-avant-' + DATE + '.dump');
  archive(prod,prodFile,true);
  archive(preprod,ppFile,true);
  try {
    restore(preprod,prodFile,true);
    console.log('Restauration terminée ; intégrations de paiement et SMTP neutralisées.');
    if(options.anonymize){
    const result = cp.spawnSync(process.execPath,[path.join(__dirname,'anonymize-preprod.cjs')], {
      cwd:ROOT, stdio:'inherit', windowsHide:true,
      env:{...process.env, APP_ENV:'preprod', PREPROD_DATABASE_URL:env.DATABASE_PREPROD,
        PREPROD_EXPECTED_DATABASE:env.PREPROD_EXPECTED_DATABASE,
        PREPROD_EXPECTED_HOST_FRAGMENT:env.PREPROD_EXPECTED_HOST_FRAGMENT,
        PREPROD_TEST_PASSWORD:env.PREPROD_TEST_PASSWORD,
        ANONYMIZE_PREPROD_CONFIRM:'ANONYMIZE_PREPROD', ANONYMIZE_PREPROD_DRY_RUN:'false'},
    });
    if (result.error || result.status !== 0) fail('Anonymisation PREPROD en échec (voir étape et code SQL ci-dessus).');
    } else console.log('Anonymisation ignorée explicitement. Les données métier et comptes sont conservés.');
  } catch (error) {
    console.error('ERREUR : tentative de restauration de la PREPROD précédente.');
    try { restore(preprod,ppFile); console.error('PREPROD précédente restaurée.'); }
    catch (rollback) {console.error('ROLLBACK ÉCHOUÉ : laisser PREPROD HORS SERVICE et restaurer manuellement ' + ppFile); console.error(rollback.message);}
    throw error;
  }
  console.log(options.anonymize?'PREPROD copiée et anonymisée (contrôles résiduels nécessaires).':'PREPROD copiée SANS anonymisation. Données réelles : accès strictement restreint.');
  console.log('Contrôler les services externes avant de réactiver PREPROD.');
  console.log('Sauvegardes conservées dans : ' + dir);
}
main().catch(error => {console.error('[ERREUR] ' + error.message); process.exitCode=1;});
