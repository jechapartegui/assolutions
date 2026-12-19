'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const dir =
  '../../dist/apps/assolutions-back/apps/assolutions-back/src/super-admin/';
const s = require(dir + 'super-admin.security.js');
const { statementKind, ensurePayloadSize } = require(dir +
  'super-admin-data.service.js');
const { SuperAdminAuthService } = require(dir + 'super-admin-auth.service.js');
test('environments stricts et connexions séparées', () => {
  assert.equal(s.environmentLabel('production'), 'prod');
  assert.equal(s.environmentLabel('preprod'), 'preprod');
  assert.equal(s.environmentLabel(undefined), null);
  assert.equal(
    s.sameDatabase('postgres://owner:x@db/app', 'postgres://sa:y@db/app'),
    true
  );
  assert.equal(
    s.sameDatabase('postgres://owner:x@db/app', 'postgres://sa:y@other/app'),
    false
  );
  assert.equal(
    s.sameDatabase('postgres://owner:x@db/app', 'postgres://owner:y@db/app'),
    false
  );
  assert.equal(
    s.sameDatabase(
      'postgres://owner:x@dpg-abc-a/app',
      'postgres://sa:y@dpg-abc-a.frankfurt-postgres.render.com/app'
    ),
    true
  );
  assert.equal(
    s.sameDatabase(
      'postgres://owner:x@dpg-abc-a/app',
      'postgres://sa:y@dpg-xyz-a.frankfurt-postgres.render.com/app'
    ),
    false
  );
});
test('TOTP vector RFC 6238 (6 digits)', () => {
  assert.equal(
    s.totpCounter('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59000),
    1
  );
  assert.equal(
    s.totpCounter('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287083', 59000),
    null
  );
});
test('verifier scrypt strict, refuses wrong password and legacy format', async () => {
  const p = 'un-long-mot-de-passe-pour-test',
    salt = crypto.randomBytes(16),
    hash = crypto.scryptSync(p, salt, 32, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 160 * 1024 * 1024,
    });
  const encoded = `scrypt$131072$8$1$${salt.toString('hex')}$${hash.toString(
    'hex'
  )}`;
  assert.equal(await s.verifySuperPassword(p, encoded), true);
  assert.equal(await s.verifySuperPassword(p + 'x', encoded), false);
  assert.equal(await s.verifySuperPassword(p, 'plaintext'), false);
});
test('console SQL limitée aux catégories attendues, commandes système et DDL refusées', () => {
  assert.equal(statementKind('SELECT 1;').kind, 'read');
  assert.equal(
    statementKind('WITH x AS (SELECT 1) SELECT * FROM x').kind,
    'read'
  );
  assert.equal(statementKind("UPDATE public.seance SET nom='x'").kind, 'write');
  for (const sql of [
    'DROP TABLE compte',
    'TRUNCATE seance',
    'SET ROLE postgres',
    "COPY compte TO PROGRAM 'x'",
    'COMMIT',
    'DO $$ BEGIN END $$',
    'ALTER ROLE x',
    'BEGIN',
  ])
    assert.throws(() => statementKind(sql));
  assert.throws(() => ensurePayloadSize('x'.repeat(100), 20));
});
test('super admin fermé si non configuré et jeton normal non accepté', async () => {
  const before = process.env.SUPER_ADMIN_ENABLED;
  process.env.SUPER_ADMIN_ENABLED = 'false';
  try {
    const a = new SuperAdminAuthService({
      query() {
        throw Error('must not query');
      },
    });
    assert.equal(a.enabled(), false);
    await assert.rejects(a.require('normal-project-jwt'));
  } finally {
    if (before === undefined) delete process.env.SUPER_ADMIN_ENABLED;
    else process.env.SUPER_ADMIN_ENABLED = before;
  }
});
test('privileges et copie de base découplés du journal privé', () => {
  const root = path.resolve(__dirname, '../..');
  const sql = fs.readFileSync(
    path.join(root, 'database/migrations/20261218_super_admin_grants.sql'),
    'utf8'
  );
  assert.match(sql, /rolsuper OR rolcreaterole/);
  assert.match(sql, /REVOKE ALL ON ALL TABLES/);
  assert.match(sql, /password\|passwd\|secret\|token/);
  const cron = fs.readFileSync(
    path.join(root, 'ops/render/refresh-preprod-db.sh'),
    'utf8'
  );
  assert.match(cron, /--exclude-schema=super_admin/);
  assert.match(cron, /maintenance=true,generation=/);
});

const { withLocalSuperAdminRecipe } = require(dir +
  'super-admin-local-config.js');
const localSettings = {
  APP_ENV: 'local',
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://app:x@localhost:5433/assolution-db',
  MAIL_SANDBOX: 'true',
  GOOGLE_CALENDAR_ENABLED: 'true',
};
const localRecipe = {
  SUPER_ADMIN_PASSWORD_HASH: `scrypt$131072$8$1$${'a'.repeat(32)}$${'b'.repeat(
    64
  )}`,
  SUPER_ADMIN_TOTP_SECRET: 'A'.repeat(32),
  SUPER_ADMIN_DATABASE_URL:
    'postgres://assolutions_superadmin:y@localhost:5433/assolution-db',
};
test('npm start : recette existante chargée automatiquement sur la base locale, sans autres réglages', () => {
  const result = withLocalSuperAdminRecipe(localSettings, () => ({
    ...localRecipe,
    DATABASE_URL: 'postgres://x:y@remote/prod',
    APP_ENV: 'prod',
    GOOGLE_CALENDAR_ENABLED: 'false',
    SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED: 'true',
  }));
  assert.deepEqual(result, {
    ...localSettings,
    ...localRecipe,
    SUPER_ADMIN_ENABLED: 'true',
    SUPER_ADMIN_TARGET: 'local',
    SUPER_ADMIN_WRITE_ENABLED: 'true',
    SUPER_ADMIN_DB_TLS: 'false',
    SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED: 'false',
  });
});
test('recette locale jamais lue en PROD/PREPROD ou avec un environnement/base incompatible ou désactivation explicite', () => {
  for (const override of [
    { APP_ENV: 'preprod' },
    { APP_ENV: 'production' },
    { NODE_ENV: 'production' },
    { DATABASE_URL: 'postgres://app:x@remote/assolution-db' },
    { DATABASE_URL: 'postgres://app:x@localhost:5433/assolutions_db_prod' },
    { SUPER_ADMIN_ENABLED: 'false' },
    { SUPER_ADMIN_TARGET: 'prod' },
  ]) {
    const settings = { ...localSettings, ...override };
    assert.equal(
      withLocalSuperAdminRecipe(settings, () =>
        assert.fail('lecture interdite')
      ),
      settings
    );
  }
});
test('configuration locale absente ou invalide : pas d’activation automatique', () => {
  for (const recipe of [
    undefined,
    {},
    {
      ...localRecipe,
      SUPER_ADMIN_DATABASE_URL:
        'postgres://assolutions_superadmin:y@localhost:5432/assolution-db',
    },
    {
      ...localRecipe,
      SUPER_ADMIN_DATABASE_URL:
        'postgres://other:y@localhost:5433/assolution-db',
    },
    { ...localRecipe, SUPER_ADMIN_PASSWORD_HASH: 'plaintext' },
    { ...localRecipe, SUPER_ADMIN_TOTP_SECRET: 'invalide' },
  ])
    assert.equal(
      withLocalSuperAdminRecipe(localSettings, () => recipe),
      localSettings
    );
  assert.equal(
    withLocalSuperAdminRecipe(localSettings, () => {
      throw Error('unreadable');
    }),
    localSettings
  );
});
test('les valeurs explicitement fournies gardent la priorité', () => {
  const settings = {
    ...localSettings,
    SUPER_ADMIN_WRITE_ENABLED: 'false',
    SUPER_ADMIN_DB_TLS: 'true',
  };
  const result = withLocalSuperAdminRecipe(settings, () => localRecipe);
  assert.equal(result.SUPER_ADMIN_ENABLED, 'true');
  assert.equal(result.SUPER_ADMIN_WRITE_ENABLED, 'false');
  assert.equal(result.SUPER_ADMIN_DB_TLS, 'true');
  const different = {
    ...settings,
    SUPER_ADMIN_DATABASE_URL:
      'postgres://assolutions_superadmin:y@remote/assolution-db',
  };
  assert.equal(
    withLocalSuperAdminRecipe(different, () => localRecipe),
    different
  );
});

test('démarrage Nest : charge réellement le fichier de recette dans process.env et active le service auth', () => {
  const os = require('node:os');
  const { spawnSync } = require('node:child_process');
  const folder = fs.mkdtempSync(
    path.join(os.tmpdir(), 'assolutions-sa-config-')
  );
  try {
    fs.writeFileSync(
      path.join(folder, '.env.local'),
      Object.entries(localSettings)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n')
    );
    fs.writeFileSync(
      path.join(folder, '.env.super-admin.local'),
      Object.entries(localRecipe)
        .map(([k, v]) => `${k}=${v}`)
        .join('\n')
    );
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([k]) => !k.startsWith('SUPER_ADMIN_') && !(k in localSettings)
      )
    );
    const script = `
      const assert = require('node:assert/strict');
      const { ConfigModule } = require(${JSON.stringify(
        require.resolve('@nestjs/config')
      )});
      const { withLocalSuperAdminRecipe } = require(${JSON.stringify(
        require.resolve(dir + 'super-admin-local-config.js')
      )});
      const { SuperAdminAuthService } = require(${JSON.stringify(
        require.resolve(dir + 'super-admin-auth.service.js')
      )});
      (async () => {
        await ConfigModule.forRoot({envFilePath: '.env.local', validate: withLocalSuperAdminRecipe});
        const auth = new SuperAdminAuthService({});
        assert.equal(auth.enabled(), true);
        assert.equal(auth.writeEnabled, true);
        assert.equal(process.env.SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED, 'false');
        assert.equal(process.env.GOOGLE_CALENDAR_ENABLED, 'true');
      })().catch(() => { process.exitCode = 1; });
    `;
    const result = spawnSync(process.execPath, ['-e', script], {
      cwd: folder,
      env,
    });
    assert.equal(
      result.status,
      0,
      'le démarrage Nest doit activer le service avec les fichiers locaux'
    );
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
