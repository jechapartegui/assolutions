import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  digest,
  environmentLabel,
  isLocalDatabase,
  passwordFormat,
  randomToken,
  sameDatabase,
  totpCounter,
  verifySuperPassword,
} from './super-admin.security';

export type SuperSession = { id: string; expires: number; generation: string };
@Injectable()
export class SuperAdminAuthService {
  private readonly sessions = new Map<string, SuperSession>();
  private authenticating = false;
  constructor(private readonly db: DataSource) {}
  get environment() {
    return environmentLabel(process.env.APP_ENV);
  }
  enabled(): boolean {
    return (
      process.env.SUPER_ADMIN_ENABLED === 'true' &&
      !!this.environment &&
      process.env.SUPER_ADMIN_TARGET === this.environment &&
      (this.environment !== 'local' ||
        (process.env.NODE_ENV !== 'production' &&
          isLocalDatabase(process.env.DATABASE_URL || '') &&
          isLocalDatabase(process.env.SUPER_ADMIN_DATABASE_URL || ''))) &&
      passwordFormat.test(process.env.SUPER_ADMIN_PASSWORD_HASH || '') &&
      /^[A-Z2-7]{32,64}$/.test(process.env.SUPER_ADMIN_TOTP_SECRET || '') &&
      sameDatabase(
        process.env.DATABASE_URL || '',
        process.env.SUPER_ADMIN_DATABASE_URL || ''
      )
    );
  }
  assertEnabled() {
    if (!this.enabled()) throw new NotFoundException();
  }
  get writeEnabled() {
    return process.env.SUPER_ADMIN_WRITE_ENABLED === 'true';
  }
  async audit(
    action: string,
    target: string,
    outcome: string,
    detail: Record<string, unknown> = {}
  ) {
    // No password, TOTP, token, SQL text, row contents or connection strings in the audit.
    await this.db.query(
      'INSERT INTO super_admin.audit(environment,action,target,outcome,detail) VALUES($1,$2,$3,$4,$5::jsonb)',
      [
        this.environment,
        action,
        target.slice(0, 200),
        outcome,
        JSON.stringify(detail),
      ]
    );
  }
  private cleanSessions() {
    for (const [key, session] of this.sessions)
      if (session.expires <= Date.now()) this.sessions.delete(key);
  }
  async authenticate(password: unknown, otp: unknown, action: string) {
    this.assertEnabled();
    // DB-backed global throttle for the special single identity, across workers/restarts.
    if (this.authenticating)
      throw new ForbiddenException('Réessayer dans quelques secondes');
    this.authenticating = true;
    try {
      let rows: any[];
      try {
        rows = await this.db.query(
          `INSERT INTO super_admin.auth_state(environment,attempts) VALUES($1,1)
          ON CONFLICT(environment) DO UPDATE SET attempts=CASE WHEN super_admin.auth_state.window_start < now()-interval '15 minutes' THEN 1 ELSE super_admin.auth_state.attempts+1 END,
          window_start=CASE WHEN super_admin.auth_state.window_start < now()-interval '15 minutes' THEN now() ELSE super_admin.auth_state.window_start END RETURNING attempts,maintenance`,
          [this.environment]
        );
      } catch {
        throw new ServiceUnavailableException(
          'Migration Super Admin non disponible'
        );
      }
      if (rows[0]?.maintenance)
        throw new ServiceUnavailableException(
          'Maintenance de la base en cours'
        );
      if (Number(rows[0]?.attempts) > 8)
        throw new ForbiddenException(
          'Trop de tentatives : réessayer après 15 minutes'
        );
      const valid = await verifySuperPassword(
        password,
        process.env.SUPER_ADMIN_PASSWORD_HASH || ''
      );
      const counter = totpCounter(
        process.env.SUPER_ADMIN_TOTP_SECRET || '',
        otp
      );
      if (!valid || counter === null) {
        await this.audit(action, '', 'DENIED');
        throw new UnauthorizedException('Identifiants incorrects');
      }
      const accepted = await this.db.query(
        'WITH changed AS (UPDATE super_admin.auth_state SET totp_counter=$2, attempts=0 WHERE environment=$1 AND totp_counter < $2 AND NOT maintenance RETURNING generation) SELECT generation FROM changed',
        [this.environment, counter]
      );
      if (!accepted.length) {
        await this.audit(action, '', 'DENIED_REPLAY');
        throw new UnauthorizedException(
          'Utiliser le prochain code de l’application d’authentification'
        );
      }
      await this.audit(action, '', 'OK');
      return String(accepted[0].generation);
    } finally {
      this.authenticating = false;
    }
  }
  async login(password: unknown, otp: unknown) {
    const generation = await this.authenticate(password, otp, 'LOGIN');
    this.cleanSessions();
    // One operator: rotating the session also invalidates an older browser.
    this.sessions.clear();
    const token = randomToken(),
      session = {
        id: randomToken(),
        expires: Date.now() + 30 * 60 * 1000,
        generation,
      };
    this.sessions.set(digest(token), session);
    return {
      token,
      expiresAt: session.expires,
      environment: this.environment,
      writeEnabled: this.writeEnabled,
    };
  }
  async assertCurrent(session: SuperSession) {
    const rows = await this.db.query(
      'SELECT generation,maintenance FROM super_admin.auth_state WHERE environment=$1',
      [this.environment]
    );
    if (
      !rows.length ||
      rows[0].maintenance ||
      String(rows[0].generation) !== session.generation ||
      session.expires <= Date.now()
    )
      throw new UnauthorizedException('Session invalidée ; reconnectez-vous');
  }
  async require(token: string): Promise<SuperSession> {
    this.assertEnabled();
    this.cleanSessions();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException();
    const session = this.sessions.get(digest(token));
    if (!session) throw new UnauthorizedException();
    await this.assertCurrent(session);
    return session;
  }
  async logout(token: string) {
    this.sessions.delete(digest(token));
    await this.audit('LOGOUT', '', 'OK');
  }
  async auditList() {
    return this.db.query(
      `SELECT id, created_at, environment, action, target, outcome, detail FROM super_admin.audit WHERE environment=$1 ORDER BY id DESC LIMIT 200`,
      [this.environment]
    );
  }
}
@Injectable()
export class SuperAdminSessionGuard implements CanActivate {
  constructor(private readonly auth: SuperAdminAuthService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = String(req.headers.authorization || '').replace(
      /^Bearer /,
      ''
    );
    req.superAdminSession = await this.auth.require(token);
    req.superAdminToken = token;
    return true;
  }
}
