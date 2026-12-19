-- Fix 130. Apply separately on each target, using the application database owner.
-- No credentials or application data are created or changed by this migration.
BEGIN;
CREATE SCHEMA IF NOT EXISTS super_admin;
REVOKE ALL ON SCHEMA super_admin FROM PUBLIC;
CREATE TABLE IF NOT EXISTS super_admin.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  environment text NOT NULL CHECK (environment IN ('preprod','prod','local')),
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  outcome text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS super_admin_audit_created_idx ON super_admin.audit (created_at DESC);
CREATE TABLE IF NOT EXISTS super_admin.auth_state (
  environment text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  totp_counter bigint NOT NULL DEFAULT -1,
  generation bigint NOT NULL DEFAULT 0,
  maintenance boolean NOT NULL DEFAULT false
);
ALTER TABLE super_admin.auth_state ADD COLUMN IF NOT EXISTS generation bigint NOT NULL DEFAULT 0;
ALTER TABLE super_admin.auth_state ADD COLUMN IF NOT EXISTS maintenance boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS super_admin.favorite (
  environment text NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  statements jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment,name)
);
REVOKE ALL ON ALL TABLES IN SCHEMA super_admin FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA super_admin FROM PUBLIC;
COMMIT;
