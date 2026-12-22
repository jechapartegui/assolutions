#!/usr/bin/env node
'use strict';

// Commande volontairement manuelle : aucun hook npm, aucune migration automatique.
const fs = require('node:fs');
const path = require('node:path');
const ENV_FILE = path.resolve(__dirname, '../../apps/assolutions-back/.env.local');
const SEED_FILE = path.join(__dirname, 'seed-us-ivry-football.sql');
const VERIFY_FILE = path.join(__dirname, 'verify-us-ivry-football.sql');
const KNOWN_PROD_DB = 'assolutions';
const KNOWN_PROD_HOST = 'dpg-d20e87q4d50c73b1rde0-a';
const KNOWN_PREPROD_DB = 'assolutions_db_preprod';
const KNOWN_PREPROD_HOST = 'dpg-d9of2p710e5c73f5tsi0-a';
const NONPROD_MARKER = /(?:^|[-_])(?:local|dev|development|test|testing|recette|demo|sandbox|staging|uat|preprod|preproduction|nonprod)(?:$|[-_])/i;
const PROD_MARKER = /(?:^|[-_])(?:prod|production)(?:$|[-_])/i;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const EXPECTED = { comptes: 643, adherents: 1000, groupes: 40, cours: 80, entrainements: 2640, matchs: 880, evenements: 4, calendriers_non_locaux: 0, references_helloasso: 0, budgets: 1 };
const fail = message => { throw new Error(message); };
const normalize = value => String(value ?? '').trim().toLowerCase();
const hostName = value => normalize(value).replace(/^\[|\]$/g, '').replace(/\.$/, '');
const isInstance = (host, instance) => host === instance || host.startsWith(instance + '.') || host.startsWith(instance + '-pgbouncer.');
const sameHost = (a, b) => a === b || (b.startsWith('dpg-') && isInstance(a, b.split('.')[0]));

function help() {
  console.log(`AsSolutions — démo autonome Football (hors PROD uniquement)\n` +
    `  npm run db:demo:football                       # LOCAL\n` +
    `  npm run db:demo:football:preprod               # PREPROD\n` +
    `  npm run db:demo:football -- --target=nonprod   # Autre recette explicitement configurée\n` +
    `  Ajouter -- --plan : contrôle de la configuration sans connexion\n` +
    `  Ajouter -- --dry-run : exécution SQL et vérifications, puis ROLLBACK\n` +
    `  Configuration : apps/assolutions-back/.env.local (jamais versionné).`);
}
function cli(args) {
  let target = 'local', plan = false, dryRun = false, targetSet = false;
  for (const arg of args) {
    if (arg === '--help' || arg === '-h') return {help: true};
    if (arg === '--plan') { if (plan) fail('Option --plan répétée.'); plan = true; }
    else if (arg === '--dry-run') { if (dryRun) fail('Option --dry-run répétée.'); dryRun = true; }
    else if (arg.startsWith('--target=') && !targetSet) { target = arg.slice(9); targetSet = true; }
    else fail('Option inconnue ou dupliquée.');
  }
  if (!['local', 'preprod', 'nonprod'].includes(target)) fail('Cible interdite : seules local, preprod et nonprod sont autorisées.');
  if (plan && dryRun) fail('--plan et --dry-run sont incompatibles.');
  return {target, plan, dryRun};
}
function readEnv(content) {
  const values = Object.create(null);
  for (const raw of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z_][\w]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.length >= 2 && ['"', "'"].includes(value[0]) && value.at(-1) === value[0]) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}
function parseUrl(raw, label) {
  if (!raw) fail(`${label} manquante dans .env.local.`);
  let u, config;
  try {
    u = new URL(raw);
    config = {host: hostName(u.hostname), port: u.port ? Number(u.port) : 5432, database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password)};
  } catch { fail(`${label} : URL PostgreSQL invalide.`); }
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !config.host || !/^[a-zA-Z0-9_-]+$/.test(config.database) || !config.user || !config.password || u.hash || !Number.isInteger(config.port) || config.port < 1 || config.port > 65535) fail(`${label} : hôte, base, utilisateur et mot de passe PostgreSQL requis.`);
  // Ne pas laisser un paramètre d'URL remplacer l'hôte, le port ou la base validés.
  for (const [key, value] of u.searchParams) {
    if (key === 'schema' && value === 'public') continue;
    if (key === 'sslmode' && ['disable', 'require', 'verify-ca', 'verify-full'].includes(value) && u.searchParams.getAll(key).length === 1) continue;
    fail(`${label} : paramètre de connexion non pris en charge.`);
  }
  const local = LOCAL_HOSTS.has(config.host);
  if (!local && u.searchParams.get('sslmode') === 'disable') fail(`${label} : TLS requis pour une base distante.`);
  config.ssl = local && (!u.searchParams.has('sslmode') || u.searchParams.get('sslmode') === 'disable') ? false : {rejectUnauthorized: true};
  return config;
}
function validateTarget(target, env, runtime = {}) {
  // APP_ENV est la vraie distinction AsSolutions : NODE_ENV=production est normal en PREPROD.
  for (const value of [env.APP_ENV, env.APP_ENV_LABEL, runtime.APP_ENV, runtime.APP_ENV_LABEL]) {
    if (['prod', 'production'].includes(normalize(value))) fail('Exécution interdite dans un environnement applicatif PROD.');
  }
  if (normalize(runtime.NODE_ENV) === 'production' && !['local', 'preprod', 'preproduction', 'development', 'dev', 'test', 'testing', 'recette', 'demo', 'sandbox', 'staging', 'uat', 'nonprod'].includes(normalize(runtime.APP_ENV || runtime.APP_ENV_LABEL))) fail('NODE_ENV=production sans APP_ENV non-production explicite : refus.');
  if (!['local', 'preprod', 'nonprod'].includes(target)) fail('Cible non autorisée.');
  const key = {local: 'DATABASE_URL', preprod: 'DATABASE_PREPROD', nonprod: 'DEMO_DATABASE_URL'}[target];
  const config = parseUrl(env[key], key);
  const {host, database} = config;
  const db = normalize(database);
  const local = LOCAL_HOSTS.has(host);
  // Interdiction indépendante du nom donné à la commande et de la configuration utilisateur.
  if (db === KNOWN_PROD_DB || PROD_MARKER.test(db) || PROD_MARKER.test(host) || isInstance(host, KNOWN_PROD_HOST)) fail('Destination PROD ou ambiguë : installation interdite.');
  // Si db:setup a été configuré, mettre aussi sur liste noire cette identité PROD.
  const prodHost = hostName(env.PROD_EXPECTED_HOST_FRAGMENT);
  const prodDb = normalize(env.PROD_EXPECTED_DATABASE);
  if ((prodHost && sameHost(host, prodHost)) || (prodDb && db === prodDb)) fail('Destination correspondant aux garde-fous PROD configurés : refus.');
  if (env.DATABASE_PROD) {
    const prod = parseUrl(env.DATABASE_PROD, 'DATABASE_PROD');
    if (sameHost(host, prod.host) || db === normalize(prod.database)) fail('Destination correspondant à DATABASE_PROD : refus.');
  }
  if (target === 'local') {
    if (!local) fail('LOCAL doit utiliser un hôte loopback (localhost, 127.0.0.1 ou ::1).');
    if (!['assolution-db','assolutions-db','assolutions_db'].includes(db) && !NONPROD_MARKER.test(db)) fail('Nom de base locale ambigu : utiliser assolution-db, assolutions-db, assolutions_db ou un nom explicitement non-production (ex. assolutions_test).');
  } else {
    if (!NONPROD_MARKER.test(db)) fail('Nom de base ambigu : marqueur non-production obligatoire (preprod, test, dev, recette, demo, etc.).');
    if (target === 'preprod') {
      if (local) fail('PREPROD doit être distante.');
      const expectedHost = hostName(env.PREPROD_EXPECTED_HOST_FRAGMENT), expectedDb = env.PREPROD_EXPECTED_DATABASE;
      if (expectedHost || expectedDb) {
        if (!expectedHost || !expectedDb || host !== expectedHost || database !== expectedDb) fail('Cible PREPROD différente des garde-fous db:setup.');
      } else if (database !== KNOWN_PREPROD_DB || !isInstance(host, KNOWN_PREPROD_HOST)) fail('PREPROD inconnue : configurer les identifiants de destination avec npm run db:setup.');
    } else {
      if (!env.DEMO_EXPECTED_HOST || !env.DEMO_EXPECTED_DATABASE || host !== hostName(env.DEMO_EXPECTED_HOST) || database !== env.DEMO_EXPECTED_DATABASE) fail('Cible nonprod : DEMO_EXPECTED_HOST et DEMO_EXPECTED_DATABASE doivent confirmer exactement la destination.');
    }
  }
  return config;
}
function seedBody(sql) {
  // Le SQL reste autonome, avec son propre garde-fou. Le runner possède la transaction
  // pour lancer le contrôle avant COMMIT, sans découper les blocs DO $$ ni le SQL métier.
  if (!/^\s*(?:--[^\n]*\n\s*)*BEGIN;\s*$/m.test(sql) || !/\nCOMMIT;\s*$/.test(sql)) fail('Le fichier seed doit conserver BEGIN et COMMIT.');
  return sql.replace(/^BEGIN;\r?\n/m, '').replace(/\nCOMMIT;\s*$/, '\n');
}
function checkVerification(result) {
  if (!result || result.rows.length !== 1) fail('Contrôle final : le club et sa saison active doivent être uniques.');
  const row = result.rows[0];
  for (const [key, expected] of Object.entries(EXPECTED)) {
    if (row[key] == null || Number(row[key]) !== expected) fail(`Contrôle final : ${key} différent de ${expected}.`);
  }
  if (row.projet_public !== false || row.paiement_mode !== 'MANUEL' || row.administrateur !== 'foot-demo.admin.0001@example.invalid') fail('Contrôle final : configuration du projet non conforme.');
  return row;
}
async function install(client, options, config, seed, verify) {
  const body = seedBody(seed);
  // Une seule connexion, une seule transaction. Aucun changement en cas de contrôle KO.
  await client.query('BEGIN');
  try {
    const server = await client.query('SELECT current_database() AS database');
    if (server.rows.length !== 1 || server.rows[0].database !== config.database || normalize(server.rows[0].database) === KNOWN_PROD_DB) fail('La base réellement connectée ne correspond pas à la destination autorisée.');
    await client.query("SELECT set_config('assolutions.demo_target',$1,true), set_config('assolutions.demo_expected_database',$2,true)", [options.target, config.database]);
    try {
      await client.query(body);
    } catch (error) {
      // PostgreSQL reports character position in the submitted text, not the file.
      // No SQL text, parameters, or connection credentials in diagnostics.
      const pos = Number(error.position);
      if (Number.isInteger(pos) && pos >= 1 && pos <= body.length) {
        const offset = body.slice(0, pos - 1);
        error.seedLine = offset.split('\n').length + 1; // outer BEGIN removed
      }
      throw error;
    }
    const row = checkVerification(await client.query(verify));
    await client.query(options.dryRun ? 'ROLLBACK' : 'COMMIT');
    return row;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* connexion perdue : PostgreSQL annule la transaction ouverte */ }
    throw error;
  }
}
async function main(args = process.argv.slice(2)) {
  const options = cli(args);
  if (options.help) { help(); return; }
  if (!fs.existsSync(ENV_FILE)) fail('Fichier apps/assolutions-back/.env.local absent. Configurer la connexion de développement.');
  const config = validateTarget(options.target, readEnv(fs.readFileSync(ENV_FILE, 'utf8')), process.env);
  console.log(`Démo Football : ${options.target.toUpperCase()} — ${config.host}:${config.port}/${config.database}`);
  if (options.plan) { console.log('PLAN VALIDE — aucune connexion ni modification.'); return; }
  console.log(options.dryRun ? 'Simulation SQL : ROLLBACK final (séquences consommées).' : 'Installation transactionnelle et vérification avant COMMIT.');
  // pg est déjà une dépendance du monorepo. Pas de binaire psql ni de mot de passe en ligne de commande.
  const {Client} = require('pg');
  const client = new Client({...config, application_name: 'assolutions-demo-football', connectionTimeoutMillis: 10000});
  try {
    await client.connect();
    client.on('notice', notice => {
      if (notice.message.startsWith('Séquence ') && notice.message.includes('réalignée : prochain ID')) console.log(notice.message);
    });
    const row = await install(client, options, config, fs.readFileSync(SEED_FILE, 'utf8'), fs.readFileSync(VERIFY_FILE, 'utf8'));
    console.table([row]);
    console.log(options.dryRun ? 'SIMULATION OK — transaction annulée.' : 'INSTALLATION OK — club créé et vérifié.');
  } finally { await client.end(); }
}
if (require.main === module) main().catch(error => {
  // Les erreurs de validation ne contiennent aucun secret/URL complète ; éviter toute stack ou dump de connexion.
  const contexte = [error.code && `SQLSTATE=${error.code}`, error.table && `table=${error.table}`, error.constraint && `contrainte=${error.constraint}`, error.seedLine && `ligne SQL ~${error.seedLine}`].filter(Boolean).join(' · ');
  console.error('Démo Football : ' + String(error.message || 'échec') + (contexte ? ` [${contexte}]` : ''));
  process.exitCode = 1;
});
module.exports = {cli, readEnv, parseUrl, validateTarget, seedBody, checkVerification, install};
