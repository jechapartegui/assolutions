import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  SuperAdminAuthService,
  SuperSession,
} from './super-admin-auth.service';
import { digest, randomToken } from './super-admin.security';
const { Pool } = require('pg');

type Statement = { sql: string; params: unknown[] };
type Pending = {
  session: string;
  expires: number;
  statements: Statement[];
  target: string;
  hash: string;
};
const MAX_ROWS = 500;
const MAX_CHANGE = 1000;
const id = (v: string) => '"' + v.replace(/"/g, '""') + '"';
const obj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const sensitive =
  /password|passwd|secret|token|pepper|credential|private.?key|api.?key|refresh|access.?key|file_data|photo|iban|bic|medical|certificat/i;
export function statementKind(raw: unknown): {
  sql: string;
  kind: 'read' | 'write';
} {
  if (typeof raw !== 'string' || raw.length > 20000 || !raw.trim())
    throw new BadRequestException('Requête SQL absente ou trop longue');
  const sql = raw.trim().replace(/;\s*$/, '');
  if (/^(SELECT|WITH)\b/i.test(sql)) return { sql, kind: 'read' };
  if (/^(INSERT|UPDATE|DELETE)\b/i.test(sql)) return { sql, kind: 'write' };
  throw new BadRequestException(
    'SELECT / WITH en lecture ; INSERT / UPDATE / DELETE en écriture. DDL et commandes système hors interface.'
  );
}
export function ensurePayloadSize(value: unknown, max = 256000) {
  if (Buffer.byteLength(JSON.stringify(value) || '') > max)
    throw new BadRequestException('Taille de la demande dépassée');
}
@Injectable()
export class SuperAdminDataService implements OnModuleDestroy {
  private pool: any;
  private pending = new Map<string, Pending>();
  constructor(
    private readonly auth: SuperAdminAuthService,
    private readonly db: DataSource
  ) {}
  async onModuleDestroy() {
    if (this.pool) await this.pool.end();
  }
  private async connection() {
    this.auth.assertEnabled();
    if (!this.pool)
      this.pool = new Pool({
        connectionString: process.env.SUPER_ADMIN_DATABASE_URL,
        max: 2,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 10000,
        ssl:
          process.env.SUPER_ADMIN_DB_TLS === 'false' &&
          this.auth.environment === 'local'
            ? false
            : { rejectUnauthorized: true },
        application_name: 'assolutions-super-admin',
      });
    const c = await this.pool.connect();
    try {
      const checked =
        await c.query(`SELECT current_user AS role, r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
        OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
        OR EXISTS(SELECT 1 FROM pg_database d WHERE d.datdba=r.oid)
        OR EXISTS(SELECT 1 FROM pg_class t WHERE t.relowner=r.oid AND t.relnamespace='public'::regnamespace)
        OR has_schema_privilege(current_user,'public','CREATE')
        OR has_schema_privilege(current_user,'super_admin','USAGE') AS unsafe
        FROM pg_roles r WHERE r.rolname=current_user`);
      if (
        checked.rows.length !== 1 ||
        checked.rows[0].unsafe !== false ||
        checked.rows[0].role !== 'assolutions_superadmin'
      )
        throw new ForbiddenException(
          'Le rôle PostgreSQL dédié n’est pas suffisamment isolé'
        );
      return c;
    } catch (e) {
      c.release(true);
      throw e;
    }
  }
  private async tx<T>(read: boolean, fn: (c: any) => Promise<T>): Promise<T> {
    let c: any;
    try {
      c = await this.connection();
      await c.query(read ? 'BEGIN READ ONLY' : 'BEGIN');
      await c.query(
        "SET LOCAL statement_timeout='8000ms'; SET LOCAL lock_timeout='2000ms'; SET LOCAL idle_in_transaction_session_timeout='12000ms'; SET LOCAL search_path=pg_catalog,public"
      );
      const result = await fn(c);
      ensurePayloadSize(result, 2_000_000);
      await c.query(read ? 'ROLLBACK' : 'COMMIT');
      return result;
    } catch (e: any) {
      if (c) {
        try {
          await c.query('ROLLBACK');
        } catch {
          /* release destroyed below */
        }
      }
      if (e instanceof BadRequestException || e instanceof ForbiddenException)
        throw e;
      // PostgreSQL messages can include raw values and credentials; only SQLSTATE goes to the UI.
      throw new BadRequestException(
        `Opération PostgreSQL refusée (${
          /^[0-9A-Z]{5}$/.test(e?.code || '') ? e.code : 'CONNECTION'
        }). Vérifier permissions, contraintes et connexion dédiée.`
      );
    } finally {
      if (c) c.release(true);
    }
  }
  private query(c: any, s: Statement) {
    // Force extended protocol even for zero params: a Parse message contains one statement only.
    return c.query({ text: s.sql, values: s.params, queryMode: 'extended' });
  }
  private async columns(c: any, table: string) {
    if (typeof table !== 'string' || !/^[a-z_][a-z0-9_]{0,62}$/.test(table))
      throw new BadRequestException('Table invalide');
    const r = await c.query(
      `SELECT a.attname AS name, format_type(a.atttypid,a.atttypmod) AS type,
      NOT a.attnotnull AS nullable, a.attgenerated <> '' OR a.attidentity <> '' AS generated,
      has_column_privilege(t.oid,a.attnum,'INSERT') AS insertable, has_column_privilege(t.oid,a.attnum,'UPDATE') AS updatable,
      EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid=t.oid AND i.indisprimary AND a.attnum=ANY(i.indkey)) AS pk
      FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_attribute a ON a.attrelid=t.oid
      WHERE n.nspname='public' AND t.relname=$1 AND t.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
      AND has_column_privilege(t.oid,a.attnum,'SELECT') ORDER BY a.attnum`,
      [table]
    );
    const cols = r.rows.filter(
      (x) => !sensitive.test(x.name) && x.type !== 'bytea'
    );
    if (!cols.length)
      throw new ForbiddenException(
        'Table non autorisée ou sans colonne consultable'
      );
    return cols;
  }
  async tables() {
    return this.tx(
      true,
      async (c) =>
        (
          await c.query(`SELECT c.relname AS name, pg_total_relation_size(c.oid)::text AS bytes,
    COALESCE(s.n_live_tup,0)::text AS estimated_rows, has_table_privilege(c.oid,'DELETE') AS deletable
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_stat_user_tables s ON s.relid=c.oid
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND has_any_column_privilege(c.oid,'SELECT') ORDER BY c.relname`)
        ).rows
    );
  }
  async dashboard() {
    return this.tx(true, async (c) => {
      const r =
        await c.query(`SELECT current_database() AS database, current_setting('server_version') AS postgres,
        pg_database_size(current_database())::text AS bytes, (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database())::int AS connections,
        (SELECT count(*) FROM pg_stat_user_tables)::int AS tables, pg_postmaster_start_time() AS started_at`);
      const counts: Record<string, string> = {};
      for (const table of [
        'project',
        'compte',
        'personne',
        'groupes',
        'cours',
        'seance',
        'saison',
      ]) {
        const allowed = await c.query(
          `SELECT to_regclass($1) IS NOT NULL AND COALESCE(has_any_column_privilege(to_regclass($1),'SELECT'),false) AS ok`,
          ['public.' + table]
        );
        if (allowed.rows[0]?.ok)
          counts[table] = (
            await c.query(
              `SELECT count(*)::text AS count FROM public.${id(table)}`
            )
          ).rows[0].count;
      }
      const statistics = (
        await c.query(
          `SELECT relname AS table_name,seq_scan,idx_scan,n_live_tup,n_dead_tup,last_autovacuum,last_autoanalyze FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 50`
        )
      ).rows;
      return {
        ...r.rows[0],
        counts,
        statistics,
        environment: this.auth.environment,
        writeEnabled: this.auth.writeEnabled,
        uptime_seconds: Math.floor(process.uptime()),
        process_memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        google_auto_sync: process.env.GOOGLE_CALENDAR_AUTO_SYNC === 'true',
        google_configured: !!process.env.GOOGLE_CLIENT_ID,
        mail_sandbox: process.env.MAIL_SANDBOX === 'true',
        version: process.env.RENDER_GIT_COMMIT?.slice(0, 12) || 'local',
      };
    });
  }
  async browse(
    table: string,
    pageRaw: unknown,
    limitRaw: unknown,
    searchRaw: unknown,
    sortRaw: unknown,
    directionRaw: unknown
  ) {
    const page = Math.min(10000, Math.max(0, Number(pageRaw) || 0));
    const limit = Math.min(100, Math.max(1, Number(limitRaw) || 25));
    if (!Number.isInteger(page) || !Number.isInteger(limit))
      throw new BadRequestException('Pagination invalide');
    return this.tx(true, async (c) => {
      const cols = await this.columns(c, table);
      const names = cols.map((x) => x.name);
      const sort =
        typeof sortRaw === 'string' && names.includes(sortRaw)
          ? sortRaw
          : cols.find((x) => x.pk)?.name || names[0];
      const direction = directionRaw === 'desc' ? 'DESC' : 'ASC';
      const search =
        typeof searchRaw === 'string' ? searchRaw.trim().slice(0, 120) : '';
      const params: any[] = [];
      let where = '';
      if (search) {
        params.push('%' + search.replace(/[\\%_]/g, '\\$&') + '%');
        where =
          'WHERE (' +
          names.map((n) => `${id(n)}::text ILIKE $1`).join(' OR ') +
          ')';
      }
      params.push(limit + 1, page * limit);
      const r = await this.query(c, {
        sql: `SELECT ${names.map(id).join(',')} FROM public.${id(
          table
        )} ${where} ORDER BY ${id(sort)} ${direction} NULLS LAST LIMIT $${
          params.length - 1
        } OFFSET $${params.length}`,
        params,
      });
      const constraints = (
        await c.query(
          `SELECT conname AS name,contype AS type,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=to_regclass($1) ORDER BY conname`,
          ['public.' + table]
        )
      ).rows;
      const indexes = (
        await c.query(
          `SELECT indexrelid::regclass::text AS name,indisunique AS unique,indisvalid AS valid,pg_get_indexdef(indexrelid) AS definition FROM pg_index WHERE indrelid=to_regclass($1) ORDER BY indexrelid`,
          ['public.' + table]
        )
      ).rows;
      await this.auth.audit('BROWSE', table, 'OK', {
        page,
        rows: r.rows.length > limit ? limit : r.rows.length,
        filtered: !!search,
      });
      return {
        columns: cols,
        constraints,
        indexes,
        rows: r.rows.slice(0, limit),
        more: r.rows.length > limit,
        page,
        limit,
      };
    });
  }
  private result(r: any, ms: number) {
    return {
      columns: r.fields?.map((x) => x.name) || [],
      rows: r.rows.slice(0, MAX_ROWS),
      rowCount: r.rowCount,
      truncated: r.rows.length > MAX_ROWS,
      elapsedMs: ms,
    };
  }
  async read(raw: unknown) {
    const s = statementKind(raw);
    if (s.kind !== 'read')
      throw new ForbiddenException(
        'Utiliser le parcours de validation des écritures'
      );
    const hash = digest(s.sql);
    await this.auth.audit('SQL_READ', '', 'START', { sha256: hash });
    try {
      const started = Date.now();
      const r = await this.tx(true, async (c) =>
        this.result(
          await this.query(c, {
            sql: `SELECT * FROM (${s.sql}) AS sa_result LIMIT ${MAX_ROWS + 1}`,
            params: [],
          }),
          Date.now() - started
        )
      );
      await this.auth.audit('SQL_READ', '', 'OK', {
        sha256: hash,
        rows: r.rows.length,
      });
      return r;
    } catch (e) {
      await this.auth.audit('SQL_READ', '', 'ERROR', { sha256: hash });
      throw e;
    }
  }
  private assertWrite() {
    if (!this.auth.writeEnabled)
      throw new ForbiddenException(
        'Écritures désactivées sur cet environnement'
      );
  }
  async prepareScript(session: SuperSession, raw: unknown) {
    this.assertWrite();
    ensurePayloadSize(raw);
    if (!Array.isArray(raw) || !raw.length || raw.length > 20)
      throw new BadRequestException('1 à 20 instructions maximum');
    const statements = raw.map((x) => {
      const s = statementKind(x);
      if (/\bRETURNING\b/i.test(s.sql))
        throw new BadRequestException(
          'RETURNING exclu des lots web ; utiliser SELECT séparément pour lire le résultat'
        );
      if (s.kind !== 'write')
        throw new BadRequestException(
          'Le lot doit contenir seulement INSERT/UPDATE/DELETE'
        );
      return { sql: s.sql, params: [] };
    });
    return this.prepare(session, statements, 'SQL_SCRIPT');
  }
  async prepareCrud(session: SuperSession, input: unknown) {
    this.assertWrite();
    ensurePayloadSize(input);
    if (!obj(input) || typeof input.table !== 'string')
      throw new BadRequestException('Demande invalide');
    const table = input.table,
      operation = input.operation;
    const statements = await this.tx(true, async (c) => {
      const cols = await this.columns(c, table);
      const pk = cols.filter((x) => x.pk).map((x) => x.name);
      const values = obj(input.values) ? input.values : {};
      const fields = Object.keys(values);
      if (operation === 'insert' && Array.isArray(input.values)) {
        if (!input.values.length || input.values.length > 100)
          throw new BadRequestException('Import limité à 100 lignes');
        return input.values.map((record) => {
          if (!obj(record))
            throw new BadRequestException(
              'Chaque ligne doit être un objet JSON'
            );
          const keys = Object.keys(record);
          if (
            !keys.length ||
            keys.some(
              (k) =>
                !cols.some(
                  (x) => x.name === k && !x.pk && !x.generated && x.insertable
                )
            )
          )
            throw new BadRequestException('Colonne non insérable');
          return {
            sql: `INSERT INTO public.${id(table)} (${keys
              .map(id)
              .join(',')}) VALUES (${keys
              .map((_, i) => '$' + (i + 1))
              .join(',')})`,
            params: keys.map((k) => record[k]),
          };
        });
      }
      const keys = Array.isArray(input.keys) ? input.keys : [];
      if (
        operation !== 'insert' &&
        (!pk.length || !keys.length || keys.length > 100)
      )
        throw new BadRequestException(
          'Clés primaires complètes requises (100 maximum)'
        );
      if (operation === 'insert' || operation === 'update') {
        if (
          !fields.length ||
          fields.some(
            (k) =>
              !cols.some(
                (x) =>
                  x.name === k &&
                  !x.generated &&
                  !x.pk &&
                  (operation === 'insert' ? x.insertable : x.updatable)
              )
          )
        )
          throw new BadRequestException('Colonnes non modifiables ou absentes');
      }
      const name = 'public.' + id(table);
      if (operation === 'insert')
        return [
          {
            sql: `INSERT INTO ${name} (${fields
              .map(id)
              .join(',')}) VALUES (${fields
              .map((_, i) => '$' + (i + 1))
              .join(',')})`,
            params: fields.map((k) => values[k]),
          },
        ];
      if (operation !== 'update' && operation !== 'delete')
        throw new BadRequestException('Opération inconnue');
      if (
        operation === 'delete' &&
        !(
          await c.query(`SELECT has_table_privilege($1,'DELETE') AS allowed`, [
            'public.' + table,
          ])
        ).rows[0]?.allowed
      )
        throw new ForbiddenException('Suppression non autorisée');
      return keys.map((k) => {
        if (
          !obj(k) ||
          Object.keys(k).length !== pk.length ||
          pk.some((x) => !(x in k) || k[x] === null || typeof k[x] === 'object')
        )
          throw new BadRequestException('Clé primaire incomplète');
        const params =
          operation === 'update' ? fields.map((x) => values[x]) : [];
        const set = fields.map((x, i) => `${id(x)}=$${i + 1}`).join(',');
        const where = pk
          .map((x) => {
            params.push(k[x]);
            return `${id(x)}=$${params.length}`;
          })
          .join(' AND ');
        return {
          sql:
            operation === 'update'
              ? `UPDATE ${name} SET ${set} WHERE ${where}`
              : `DELETE FROM ${name} WHERE ${where}`,
          params,
        };
      });
    });
    return this.prepare(session, statements, table + ':' + operation);
  }
  private async prepare(
    session: SuperSession,
    statements: Statement[],
    target: string
  ) {
    const hash = digest(JSON.stringify(statements));
    await this.auth.audit('PREVIEW', target, 'START', {
      sha256: hash,
      statements: statements.length,
    });
    // EXPLAIN without ANALYZE is a plan, not an execution or a reliable affected-row count.
    const plans = await this.tx(true, async (c) => {
      const out = [];
      for (const s of statements)
        out.push(
          (
            await this.query(c, {
              sql: 'EXPLAIN (FORMAT JSON) ' + s.sql,
              params: s.params,
            })
          ).rows
        );
      return out;
    });
    for (const [k, v] of this.pending)
      if (v.expires < Date.now() || v.session !== session.id)
        this.pending.delete(k);
    if (this.pending.size >= 10)
      throw new BadRequestException('Trop de prévisualisations en attente');
    const ticket = randomToken();
    this.pending.set(ticket, {
      session: session.id,
      expires: Date.now() + 5 * 60000,
      statements,
      target,
      hash,
    });
    await this.auth.audit('PREVIEW', target, 'OK', {
      sha256: hash,
      statements: statements.length,
    });
    return {
      ticket,
      hash,
      plans,
      statements: statements.map((x) => ({ sql: x.sql, params: x.params })),
      confirmation: 'EXECUTER ' + this.auth.environment?.toUpperCase(),
      limit: MAX_CHANGE,
    };
  }
  async execute(session: SuperSession, input: unknown) {
    this.assertWrite();
    if (
      !obj(input) ||
      typeof input.ticket !== 'string' ||
      input.confirmation !== 'EXECUTER ' + this.auth.environment?.toUpperCase()
    )
      throw new BadRequestException('Confirmation environnement requise');
    const pending = this.pending.get(input.ticket);
    if (
      !pending ||
      pending.session !== session.id ||
      pending.expires < Date.now()
    )
      throw new ForbiddenException('Prévisualisation expirée ou inconnue');
    await this.auth.authenticate(input.password, input.otp, 'STEP_UP');
    await this.auth.assertCurrent(session);
    // Consume ticket once, before writes; two concurrent requests cannot execute it twice.
    if (this.pending.get(input.ticket) !== pending)
      throw new ForbiddenException('Prévisualisation déjà utilisée');
    this.pending.delete(input.ticket);
    await this.auth.audit('EXECUTE', pending.target, 'START', {
      sha256: pending.hash,
      statements: pending.statements.length,
    });
    let result: any;
    try {
      result = await this.tx(false, async (c) => {
        const rows = [];
        let affected = 0;
        const deadline = Date.now() + 20000;
        for (const s of pending.statements) {
          if (Date.now() > deadline)
            throw new BadRequestException(
              'Durée totale dépassée : transaction annulée'
            );
          const r = await this.query(c, s);
          if (!['INSERT', 'UPDATE', 'DELETE'].includes(r.command))
            throw new ForbiddenException('Commande non autorisée');
          affected += Number(r.rowCount) || 0;
          if (affected > MAX_CHANGE)
            throw new BadRequestException(
              'Plus de 1000 lignes directement modifiées : transaction annulée'
            );
          rows.push({ command: r.command, rowCount: r.rowCount });
        }
        return { affected, statements: rows };
      });
    } catch (e) {
      await this.auth.audit('EXECUTE', pending.target, 'ERROR', {
        sha256: pending.hash,
      });
      throw e;
    }
    await this.auth.audit('EXECUTE', pending.target, 'COMMITTED', {
      sha256: pending.hash,
      affected: result.affected,
    });
    return result;
  }
  async integrity() {
    return this.tx(true, async (c) => {
      const constraints = (
        await c.query(
          `SELECT c.conname AS constraint_name, t.relname AS table_name, c.contype AS type FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND NOT c.convalidated ORDER BY t.relname,c.conname`
        )
      ).rows;
      const invalidIndexes = (
        await c.query(
          `SELECT indexrelid::regclass::text AS index_name FROM pg_index WHERE NOT indisvalid`
        )
      ).rows;
      const duplicates = [];
      for (const [table, column] of [
        ['compte', 'login'],
        ['project', 'login'],
      ]) {
        try {
          const r = await c.query(
            `SELECT count(*)::int AS duplicates FROM (SELECT ${id(
              column
            )} FROM public.${id(table)} GROUP BY ${id(
              column
            )} HAVING count(*)>1) d`
          );
          duplicates.push({ table, column, groups: r.rows[0].duplicates });
        } catch {
          throw new BadRequestException(
            'Contrôle indisponible : droits compte/project requis'
          );
        }
      }
      return { constraints, invalidIndexes, duplicates };
    });
  }
  async favorites() {
    return this.db.query(
      'SELECT name,statements,updated_at FROM super_admin.favorite WHERE environment=$1 ORDER BY name',
      [this.auth.environment]
    );
  }
  async saveFavorite(input: unknown) {
    if (
      !obj(input) ||
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.length > 100 ||
      !Array.isArray(input.statements) ||
      !input.statements.length ||
      input.statements.length > 20
    )
      throw new BadRequestException('Favori invalide');
    ensurePayloadSize(input);
    const statements = input.statements.map((x) => statementKind(x).sql);
    await this.db.query(
      `INSERT INTO super_admin.favorite(environment,name,statements) VALUES($1,$2,$3::jsonb) ON CONFLICT(environment,name) DO UPDATE SET statements=excluded.statements,updated_at=now()`,
      [this.auth.environment, input.name.trim(), JSON.stringify(statements)]
    );
    await this.auth.audit('FAVORITE_SAVE', '', 'OK', {
      nameHash: digest(input.name),
    });
    return { ok: true };
  }
  async removeFavorite(name: unknown) {
    if (typeof name !== 'string' || name.length > 100)
      throw new BadRequestException('Nom invalide');
    await this.db.query(
      'DELETE FROM super_admin.favorite WHERE environment=$1 AND name=$2',
      [this.auth.environment, name]
    );
    await this.auth.audit('FAVORITE_DELETE', '', 'OK', {
      nameHash: digest(name),
    });
    return { ok: true };
  }
}
