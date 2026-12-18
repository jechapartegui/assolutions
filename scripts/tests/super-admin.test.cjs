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
