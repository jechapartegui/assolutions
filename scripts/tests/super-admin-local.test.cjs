'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const local = require('../super-admin-local.cjs');
const security = require('../../dist/apps/assolutions-back/apps/assolutions-back/src/super-admin/super-admin.security.js');
test('recette locale: aucune URL distante ni base production, pas de paramètres de redirection', () => {
  for (const value of [
    'postgres://owner:x@localhost:5432/assolutions-db?schema=public',
    'postgres://owner:x@localhost:5432/assolution-db?schema=public',
    'postgres://owner:x@localhost:5432/assolutions_db?schema=public',
    'postgres://owner:x@LOCALHOST.:5432/assolutions_db',
    'postgres://owner:x@127.0.0.1:5432/assolutions_test',
    'postgres://owner:x@[::1]:5432/assolutions-local?sslmode=disable',
  ]) {
    assert.ok(local.localUrl(value));
    assert.equal(security.isLocalDatabase(value), true);
  }
  for (const value of [
    'postgres://owner:x@dpg-example-a.frankfurt-postgres.render.com/assolutions',
    'postgres://owner:x@remote.example.invalid/assolutions_test',
    'postgres://owner:x@remote.example.invalid/assolution-db',
    'postgres://owner:x@localhost/assolutions',
    'postgres://owner:x@localhost/assolutions_db_preprod',
    'postgres://owner:x@localhost/assolutions_test?host=remote.example.invalid',
    'postgres://owner:x@localhost/assolutions_test?schema=public&schema=public',
    'postgres://owner:x@localhost/assolutions_test?sslmode=require',
  ]) {
    assert.throws(() => local.localUrl(value));
    assert.equal(security.isLocalDatabase(value), false);
  }
});
test('migration et grants locaux sont exécutables dans une transaction unique', () => {
  for (const file of [
    '20261218_super_admin.sql',
    '20261218_super_admin_grants.sql',
  ]) {
    const sql = fs.readFileSync(
      path.resolve(__dirname, '../../database/migrations', file),
      'utf8'
    );
    const body = local.migrationBody(sql);
    assert.doesNotMatch(body, /^BEGIN;/m);
    assert.doesNotMatch(body, /^COMMIT;/m);
    assert.match(body, /CREATE SCHEMA|BEGIN\n/);
  }
  assert.throws(() => local.migrationBody('SELECT 1;'));
});
test('mot de passe de recette et TOTP compatibles avec le vrai backend', async () => {
  const creds = local.makeCredentials(
    local.localUrl('postgres://owner:x@localhost/assolutions_test')
  );
  assert.equal(creds.restricted.username, 'assolutions_superadmin');
  assert.equal(
    await security.verifySuperPassword(creds.password, creds.hash),
    true
  );
  assert.equal(
    security.totpCounter(creds.totp, local.codeAt(creds.totp, 59000), 59000),
    1
  );
  assert.equal(
    local.codeAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000),
    '287082'
  );
});

test('auth locale refuse une paire de connexions distantes même si leurs bases correspondent', () => {
  const {
    SuperAdminAuthService,
  } = require('../../dist/apps/assolutions-back/apps/assolutions-back/src/super-admin/super-admin-auth.service.js');
  const env = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    SUPER_ADMIN_ENABLED: 'true',
    SUPER_ADMIN_TARGET: 'local',
    SUPER_ADMIN_PASSWORD_HASH:
      'scrypt$131072$8$1$' + 'a'.repeat(32) + '$' + 'b'.repeat(64),
    SUPER_ADMIN_TOTP_SECRET: 'A'.repeat(32),
    DATABASE_URL: 'postgres://owner:x@remote.example.invalid/assolutions_test',
    SUPER_ADMIN_DATABASE_URL:
      'postgres://assolutions_superadmin:y@remote.example.invalid/assolutions_test',
  };
  const saved = Object.fromEntries(
    Object.keys(env).map((key) => [key, process.env[key]])
  );
  try {
    Object.assign(process.env, env);
    const auth = new SuperAdminAuthService({});
    assert.equal(auth.enabled(), false);
    process.env.DATABASE_URL = 'postgres://owner:x@localhost/assolution-db';
    process.env.SUPER_ADMIN_DATABASE_URL =
      'postgres://assolutions_superadmin:y@localhost/assolution-db';
    assert.equal(auth.enabled(), true);
    process.env.NODE_ENV = 'production';
    assert.equal(auth.enabled(), false);
  } finally {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});

test('diagnostic local précis sans impression du mot de passe ni de l’URL complète', () => {
  const cases = [
    [
      'postgres://owner:NE_PAS_AFFICHER@remote.example.invalid/assolutions_test',
      /hôte .* non local/,
    ],
    [
      'postgres://owner:NE_PAS_AFFICHER@localhost/assolutions',
      /identifiée comme PROD\/PREPROD/,
    ],
    [
      'postgres://owner:NE_PAS_AFFICHER@localhost/ma_base',
      /nom de base .* non reconnu/,
    ],
    [
      'postgres://owner@localhost/assolutions_db',
      /mot de passe PostgreSQL absent/,
    ],
    [
      'postgres://owner:NE_PAS_AFFICHER@localhost/assolutions_db?host=remote.example.invalid',
      /paramètre de connexion non autorisé/,
    ],
  ];
  for (const [value, reason] of cases) {
    assert.throws(
      () => local.localUrl(value, '.env.local → DATABASE_URL'),
      (error) => {
        assert.match(error.message, reason);
        assert.match(error.message, /\.env\.local/);
        assert.doesNotMatch(error.message, /NE_PAS_AFFICHER|postgres:\/\//);
        return true;
      }
    );
  }
});
