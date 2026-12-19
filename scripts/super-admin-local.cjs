#!/usr/bin/env node
'use strict';
// LOCAL recipe only. Never consult DATABASE_PREPROD or DATABASE_PROD.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline/promises');
const { Writable } = require('node:stream');
const { parse } = require('dotenv');
const { Client } = require('pg');

const root = path.resolve(__dirname, '..');
const back = path.join(root, 'apps', 'assolutions-back');
const configFile = path.join(back, '.env.local');
const secretsFile = path.join(back, '.env.super-admin.local');
const role = 'assolutions_superadmin';
const marker =
  /(?:^|[-_])(?:local|dev|development|test|recette|demo|sandbox)(?:$|[-_])/i;
const reject = (message) => {
  throw new Error(message);
};

function localUrl(raw, source = 'DATABASE_URL') {
  const refusal = (reason) => reject(`Recette LOCAL — ${source} : ${reason}`);
  let u, database;
  if (!raw || typeof raw !== 'string') refusal('URL manquante.');
  try {
    u = new URL(raw);
    database = decodeURIComponent(u.pathname.slice(1));
  } catch {
    refusal(
      'URL PostgreSQL invalide. Vérifier la syntaxe et encoder les caractères spéciaux du mot de passe.'
    );
  }
  if (!['postgres:', 'postgresql:'].includes(u.protocol))
    refusal('protocole attendu : postgres:// ou postgresql://.');
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host))
    refusal(
      `hôte "${
        host || '(absent)'
      }" non local. DATABASE_URL doit viser localhost/127.0.0.1/::1, pas Render.`
    );
  if (!u.username || !u.password)
    refusal('nom utilisateur ou mot de passe PostgreSQL absent dans l’URL.');
  if (u.hash)
    refusal(
      'fragment # inattendu dans l’URL. Les caractères spéciaux du mot de passe doivent être encodés.'
    );
  if (!/^[a-zA-Z0-9_-]+$/.test(database))
    refusal('nom de base absent ou invalide.');
  if (
    /(?:^|[-_])(?:prod|production|preprod|preproduction)(?:$|[-_])/i.test(
      database
    ) ||
    database.toLowerCase() === 'assolutions'
  )
    refusal(
      `base "${database}" identifiée comme PROD/PREPROD ou ambiguë : utiliser une base de recette locale distincte.`
    );
  if (
    !['assolution-db', 'assolutions-db', 'assolutions_db'].includes(
      database.toLowerCase()
    ) &&
    !marker.test(database)
  )
    refusal(
      `nom de base "${database}" non reconnu comme recette : utiliser assolution-db, assolutions-db, assolutions_db ou un nom marqué local/dev/test/demo.`
    );
  for (const [k, v] of u.searchParams)
    if (
      !(
        (k === 'schema' && v === 'public') ||
        (k === 'sslmode' && v === 'disable')
      ) ||
      u.searchParams.getAll(k).length !== 1
    )
      refusal(
        'paramètre de connexion non autorisé (seuls schema=public et sslmode=disable sont acceptés).'
      );
  u.hostname = host;
  u.search = '';
  return { url: u, database };
}
function readLocal() {
  if (!fs.existsSync(configFile))
    reject(
      'apps/assolutions-back/.env.local absent. Configurer ta base locale habituelle.'
    );
  const settings = parse(fs.readFileSync(configFile));
  if (settings.APP_ENV !== 'local' || settings.NODE_ENV === 'production')
    reject(
      'Le fichier .env.local doit déclarer APP_ENV=local et NODE_ENV=development.'
    );
  const result = localUrl(settings.DATABASE_URL, '.env.local → DATABASE_URL');
  // Never accidentally inherit a different target from the launching terminal.
  if (
    process.env.DATABASE_URL &&
    localUrl(
      process.env.DATABASE_URL,
      'DATABASE_URL du terminal'
    ).url.toString() !== result.url.toString()
  )
    reject(
      'DATABASE_URL du terminal différente de .env.local : fermer ce terminal et relancer.'
    );
  return result;
}
function readSecrets(target) {
  if (!fs.existsSync(secretsFile)) return null;
  const secrets = parse(fs.readFileSync(secretsFile));
  const restricted = localUrl(
    secrets.SUPER_ADMIN_DATABASE_URL,
    'fichier de recette → SUPER_ADMIN_DATABASE_URL'
  );
  if (
    restricted.url.hostname !== target.url.hostname ||
    (restricted.url.port || '5432') !== (target.url.port || '5432') ||
    restricted.database !== target.database ||
    restricted.url.username !== role ||
    target.url.username === role ||
    !/^scrypt\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{64}$/.test(
      secrets.SUPER_ADMIN_PASSWORD_HASH || ''
    ) ||
    !/^[A-Z2-7]{32}$/.test(secrets.SUPER_ADMIN_TOTP_SECRET || '')
  )
    reject(
      'Les identifiants de recette ne correspondent pas à cette base locale.'
    );
  return { ...secrets, restricted };
}
function base32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0,
    acc = 0,
    out = '';
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(acc >>> bits) & 31];
    }
  }
  if (bits) out += alphabet[(acc << (5 - bits)) & 31];
  return out;
}
function makeCredentials(target) {
  const password = crypto.randomBytes(24).toString('base64url');
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 32, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 160 * 1024 * 1024,
  });
  const restricted = new URL(target.url);
  restricted.username = role;
  restricted.password = crypto.randomBytes(32).toString('hex');
  return {
    password,
    restricted,
    hash: `scrypt$131072$8$1$${salt.toString('hex')}$${hash.toString('hex')}`,
    totp: base32(crypto.randomBytes(20)),
  };
}
function codeAt(secret, now = Date.now()) {
  const bits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let n = 0,
    acc = 0;
  const key = [];
  if (!/^[A-Z2-7]{32}$/.test(secret)) reject('Secret de recette invalide.');
  for (const c of secret) {
    acc = (acc << 5) | bits.indexOf(c);
    n += 5;
    if (n >= 8) {
      n -= 8;
      key.push((acc >>> n) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const h = crypto
    .createHmac('sha1', Buffer.from(key))
    .update(counter)
    .digest();
  return String(
    (h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff) % 1000000
  ).padStart(6, '0');
}
function migrationBody(sql) {
  const start = /^([\s\S]*?)^BEGIN;\r?\n/m;
  if (!start.test(sql) || !/\r?\nCOMMIT;\s*$/.test(sql))
    reject('Enveloppe transactionnelle de migration inattendue.');
  return sql.replace(start, '$1').replace(/\r?\nCOMMIT;\s*$/, '\n');
}
function clientFor(url, credentials) {
  return new Client({
    ...(credentials
      ? {
          // The operator cannot enter a host, port or database for the admin connection.
          // Reuse the already validated local target and do not save these credentials.
          host: url.hostname.replace(/^\[|\]$/g, ''),
          port: Number(url.port || '5432'),
          database: decodeURIComponent(url.pathname.slice(1)),
          user: credentials.user,
          password: credentials.password,
        }
      : { connectionString: url.toString() }),
    ssl: false,
    connectionTimeoutMillis: 5000,
    application_name: 'assolutions-super-admin-local-setup',
  });
}
async function inspect(target, credentials) {
  const db = clientFor(target.url, credentials);
  try {
    await db.connect();
    const row = (
      await db.query(`SELECT current_database() AS database,
      current_user AS connected_role,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser,
      (SELECT rolsuper OR rolcreaterole FROM pg_roles WHERE rolname=current_user) AS can_create_role,
      has_database_privilege(current_user,current_database(),'CREATE') AS can_create_schema,
      host(inet_server_addr()) AS server_address,
      EXISTS(SELECT 1 FROM pg_roles WHERE rolname='assolutions_superadmin') AS role_exists,
      to_regclass('super_admin.audit') IS NOT NULL AS migration_done,
      to_regclass('public.project') IS NOT NULL AS app_schema,
      EXISTS(SELECT 1 FROM pg_namespace n,
        LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) a
        WHERE n.nspname='public' AND a.grantee=0 AND a.privilege_type='CREATE') AS public_create`)
    ).rows[0];
    if (
      row.database !== target.database ||
      !['127.0.0.1', '::1'].includes(row.server_address)
    )
      reject('Le serveur PostgreSQL réellement joint n’est pas local.');
    return { db, row };
  } catch (e) {
    await db.end().catch(() => {});
    throw e;
  }
}
async function confirm() {
  if (!process.stdin.isTTY)
    reject('Confirmation sur terminal interactif obligatoire.');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    if (
      (await rl.question('Saisir CONFIGURER_LOCAL : ')) !== 'CONFIGURER_LOCAL'
    )
      reject('Annulé.');
  } finally {
    rl.close();
  }
}
async function verifyRestricted(secrets) {
  const db = clientFor(secrets.restricted.url);
  try {
    await db.connect();
    const row = (
      await db.query(`SELECT current_user AS role, current_database() AS database,
      r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
      OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
      OR has_schema_privilege(current_user,'public','CREATE')
      OR COALESCE(has_schema_privilege(current_user,to_regnamespace('super_admin'),'USAGE'),false) AS unsafe
      FROM pg_roles r WHERE r.rolname=current_user`)
    ).rows[0];
    if (
      row.role !== role ||
      row.database !== secrets.restricted.database ||
      row.unsafe
    )
      reject('Le rôle technique de recette n’est pas isolé.');
  } finally {
    await db.end().catch(() => {});
  }
}
// Use the same hidden input method as the existing database maintenance setup.
async function promptLocalAdmin() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let user;
  try {
    user =
      (
        await rl.question(
          'Compte PostgreSQL administrateur LOCAL [postgres] : '
        )
      ).trim() || 'postgres';
  } finally {
    rl.close();
  }
  process.stdout.write(
    'Mot de passe PostgreSQL LOCAL (saisie masquée, non enregistré) : '
  );
  const muted = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const hidden = readline.createInterface({
    input: process.stdin,
    output: muted,
    terminal: true,
  });
  try {
    const password = await hidden.question('');
    if (!password) reject('Mot de passe administrateur local requis.');
    return { user, password };
  } finally {
    hidden.close();
    process.stdout.write('\n');
  }
}
function appGrants(appRole) {
  // current_user comes from PostgreSQL, not from a typed SQL fragment.
  if (!appRole || appRole === role)
    reject('Le compte applicatif doit être distinct du rôle Super Admin.');
  const ident = '"' + appRole.replace(/"/g, '""') + '"';
  return [
    `GRANT USAGE ON SCHEMA super_admin TO ${ident}`,
    `GRANT SELECT, INSERT ON TABLE super_admin.audit TO ${ident}`,
    `GRANT USAGE ON SEQUENCE super_admin.audit_id_seq TO ${ident}`,
    `GRANT SELECT, INSERT, UPDATE ON TABLE super_admin.auth_state TO ${ident}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE super_admin.favorite TO ${ident}`,
  ];
}
async function applySetup(db, c, appRole, adminBootstrap) {
  let stage = 'ouverture de la transaction';
  await db.query('BEGIN');
  try {
    if (c) {
      stage = 'création du rôle technique PostgreSQL';
      await db.query(
        `CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${c.restricted.password}'`
      );
    }
    for (const [file, label] of [
      ['20261218_super_admin.sql', 'création du schéma privé'],
      [
        '20261218_super_admin_grants.sql',
        'attribution des droits sur les tables applicatives',
      ],
    ]) {
      stage = label;
      await db.query(
        migrationBody(
          fs.readFileSync(path.join(root, 'database/migrations', file), 'utf8')
        )
      );
    }
    if (adminBootstrap) {
      stage = 'droits du back sur le schéma privé (aucun droit administrateur)';
      for (const sql of appGrants(appRole)) await db.query(sql);
    }
    stage = 'actualisation des sessions locales';
    await db.query(
      "UPDATE super_admin.auth_state SET maintenance=false,generation=generation+1 WHERE environment='local'"
    );
    stage = 'validation de la transaction';
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    e.setupStage = stage;
    throw e;
  }
}
async function setup(target, db, row, secrets, adminBootstrap = false) {
  if (!row.app_schema)
    reject(
      'La base locale AsSolutions doit déjà être initialisée (table public.project absente).'
    );
  if (row.public_create)
    reject(
      'Le schéma public local accorde CREATE à PUBLIC. Vérifier ses privilèges avant la création du rôle dédié (PostgreSQL 14 et antérieurs).'
    );
  if (row.role_exists !== !!secrets)
    reject(
      'Rôle et fichier local incohérents : ne pas écraser le rôle existant. Vérifier la configuration locale.'
    );
  if (secrets) await verifyRestricted(secrets);
  if (
    !adminBootstrap &&
    ((!secrets && !row.can_create_role) ||
      (!row.migration_done && !row.can_create_schema))
  ) {
    reject(
      `Le compte applicatif "${row.connected_role}" n’a pas les droits de création requis. Utiliser npm run db:super-admin:local:setup-admin (administrateur PostgreSQL local, temporaire).`
    );
  }
  await confirm();
  const c = secrets ? null : makeCredentials(target);
  let installer = db;
  try {
    if (adminBootstrap) {
      console.log(
        'Connexion administrateur temporaire à la même base LOCAL uniquement. Aucun secret administrateur ne sera enregistré.'
      );
      const checked = await inspect(target, await promptLocalAdmin());
      installer = checked.db;
      if (!checked.row.is_superuser)
        reject(
          'Le compte administrateur doit être un super-utilisateur PostgreSQL de cette instance locale (souvent postgres).'
        );
      if (
        checked.row.role_exists !== row.role_exists ||
        checked.row.migration_done !== row.migration_done ||
        !checked.row.app_schema ||
        checked.row.public_create
      )
        reject('L’état de la base locale a changé : relancer le contrôle.');
    }
    await applySetup(installer, c, row.connected_role, adminBootstrap);
  } finally {
    if (installer !== db) await installer.end().catch(() => {});
  }
  if (c) {
    fs.writeFileSync(
      secretsFile,
      '# Identifiants de recette LOCAL uniquement. Ne jamais copier vers Render, PREPROD ou PROD.\n' +
        'SUPER_ADMIN_PASSWORD_HASH=' +
        c.hash +
        '\n' +
        'SUPER_ADMIN_TOTP_SECRET=' +
        c.totp +
        '\n' +
        'SUPER_ADMIN_DATABASE_URL=' +
        c.restricted.toString() +
        '\n',
      { flag: 'wx', mode: 0o600 }
    );
    console.log(
      'Mot de passe temporaire LOCAL (à conserver, affiché une seule fois) : ' +
        c.password
    );
  } else
    console.log('Droits LOCAL actualisés ; mot de passe de recette inchangé.');
  console.log('Configuration LOCAL prête. npm run start:super-admin:local');
}
function launch() {
  if (!process.env.npm_execpath)
    reject('Lancer via npm run start:super-admin:local.');
  const env = { ...process.env };
  for (const key of Object.keys(env))
    if (key.startsWith('SUPER_ADMIN_')) delete env[key];
  Object.assign(env, {
    APP_ENV: 'local',
    APP_ENV_LABEL: 'LOCAL',
    NODE_ENV: 'development',
    PORT: '3000',
    SUPER_ADMIN_LOCAL_RECIPE: 'true',
    SUPER_ADMIN_ENABLED: 'true',
    SUPER_ADMIN_TARGET: 'local',
    SUPER_ADMIN_WRITE_ENABLED: 'true',
    SUPER_ADMIN_DB_TLS: 'false',
    SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED: 'false',
    DB_SYNCHRONIZE: 'false',
    MAIL_SANDBOX: 'true',
    GOOGLE_CALENDAR_ENABLED: 'false',
    GOOGLE_CALENDAR_AUTO_SYNC: 'false',
    FRONT_URL: 'http://localhost:2211',
    CORS_ORIGINS: 'http://localhost:2211',
    ASSOLUTIONS_FRONT_URL: 'http://localhost:2211',
    HELLOASSO_ENV: 'sandbox',
    HELLOASSO_FRONT_URL: 'http://localhost:2211',
    NX_DAEMON: 'false',
  });
  // Only the backend loads .env.super-admin.local; no generated secrets are passed by this launcher.
  console.log('Portail LOCAL : http://localhost:2211/super-admin');
  const child = spawn(
    process.execPath,
    [process.env.npm_execpath, 'run', 'start:all'],
    { cwd: root, env, stdio: 'inherit' }
  );
  child.on('error', () => {
    console.error('Impossible de lancer AsSolutions.');
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
}
async function main(args = process.argv.slice(2)) {
  const [action] = args;
  if (
    args.length !== 1 ||
    !['check', 'setup', 'setup-admin', 'start', 'otp'].includes(action)
  )
    reject(
      'Usage : node scripts/super-admin-local.cjs check|setup|setup-admin|start|otp'
    );
  const target = readLocal();
  const secrets = readSecrets(target);
  if (action === 'otp') {
    if (!secrets)
      reject('Effectuer npm run db:super-admin:local:setup auparavant.');
    console.log(
      'Code TOTP LOCAL : ' +
        codeAt(secrets.SUPER_ADMIN_TOTP_SECRET) +
        ' (renouvelé dans ' +
        (30 - (Math.floor(Date.now() / 1000) % 30)) +
        ' s ; utiliser une seule fois).'
    );
    return;
  }
  const { db, row } = await inspect(target);
  try {
    console.log(
      `LOCAL — ${target.url.hostname}:${target.url.port || '5432'}/${
        target.database
      } ; schéma AsSolutions=${row.app_schema}, migration=${
        row.migration_done
      }, rôle dédié=${
        row.role_exists
      }, fichier de recette=${!!secrets} ; CREATE pour PUBLIC=${
        row.public_create
      } ; rôle applicatif=${row.connected_role}, création de rôles=${
        row.can_create_role
      }, création de schéma=${row.can_create_schema}`
    );
    if (['setup', 'setup-admin'].includes(action))
      await setup(target, db, row, secrets, action === 'setup-admin');
    if (action === 'start') {
      if (
        !row.app_schema ||
        !row.migration_done ||
        !row.role_exists ||
        !secrets
      )
        reject('Effectuer npm run db:super-admin:local:setup auparavant.');
      await verifyRestricted(secrets);
    }
  } finally {
    await db.end();
  }
  if (action === 'start') launch();
}

if (require.main === module)
  main().catch((e) => {
    console.error(
      'Recette Super Admin LOCAL refusée : ' +
        (e.code
          ? 'SQLSTATE / code ' +
            e.code +
            (e.setupStage ? ' — étape : ' + e.setupStage : '') +
            (e.code === '42501'
              ? ' — droits PostgreSQL insuffisants. Utiliser le lanceur local setup-admin avec un administrateur PostgreSQL.'
              : '')
          : e.message)
    );
    process.exitCode = 1;
  });
module.exports = {
  localUrl,
  codeAt,
  migrationBody,
  makeCredentials,
  appGrants,
  applySetup,
};
