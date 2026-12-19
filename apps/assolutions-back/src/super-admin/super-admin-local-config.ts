import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'dotenv';
import {
  isLocalDatabase,
  passwordFormat,
  sameDatabase,
} from './super-admin.security';

type Settings = Record<string, string | undefined>;

// Read only the local recipe, from either supported backend working directory.
// This function is called exclusively after the effective environment and DB are checked.
export function readLocalSuperAdminRecipe(): Settings | undefined {
  const paths = [
    join(process.cwd(), 'apps/assolutions-back/.env.super-admin.local'),
    join(process.cwd(), '.env.super-admin.local'),
  ];
  const file = paths.find(existsSync);
  return file ? parse(readFileSync(file)) : undefined;
}

// ConfigModule passes the effective .env + process settings here; explicit settings
// win. Never import arbitrary environment variables from the recipe file.
export function withLocalSuperAdminRecipe(
  settings: Settings,
  readRecipe = readLocalSuperAdminRecipe
): Settings {
  if (
    settings.APP_ENV !== 'local' ||
    (settings.NODE_ENV || '').toLowerCase() === 'production' ||
    !isLocalDatabase(settings.DATABASE_URL || '') ||
    (settings.SUPER_ADMIN_ENABLED !== undefined &&
      settings.SUPER_ADMIN_ENABLED !== 'true') ||
    (settings.SUPER_ADMIN_TARGET !== undefined &&
      settings.SUPER_ADMIN_TARGET !== 'local')
  ) {
    return settings;
  }
  let recipe: Settings | undefined;
  try {
    recipe = readRecipe();
  } catch {
    // An unreadable recipe must not prevent the regular application from starting.
    return settings;
  }
  if (!recipe) return settings;

  const hash =
    settings.SUPER_ADMIN_PASSWORD_HASH ??
    recipe.SUPER_ADMIN_PASSWORD_HASH ??
    '';
  const totp =
    settings.SUPER_ADMIN_TOTP_SECRET ?? recipe.SUPER_ADMIN_TOTP_SECRET ?? '';
  const database =
    settings.SUPER_ADMIN_DATABASE_URL ?? recipe.SUPER_ADMIN_DATABASE_URL ?? '';
  if (
    !passwordFormat.test(hash) ||
    !/^[A-Z2-7]{32,64}$/.test(totp) ||
    !isLocalDatabase(database) ||
    !sameDatabase(settings.DATABASE_URL || '', database) ||
    new URL(database).username !== 'assolutions_superadmin'
  ) {
    return settings;
  }
  return {
    ...settings,
    SUPER_ADMIN_PASSWORD_HASH: hash,
    SUPER_ADMIN_TOTP_SECRET: totp,
    SUPER_ADMIN_DATABASE_URL: database,
    SUPER_ADMIN_ENABLED: 'true',
    SUPER_ADMIN_TARGET: 'local',
    SUPER_ADMIN_WRITE_ENABLED: settings.SUPER_ADMIN_WRITE_ENABLED ?? 'true',
    SUPER_ADMIN_DB_TLS: settings.SUPER_ADMIN_DB_TLS ?? 'false',
    SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED:
      settings.SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED ?? 'false',
  };
}
