import { CommonModule } from '@angular/common';
import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-super-admin',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './super-admin.component.html',
  styleUrls: ['./super-admin.component.css'],
})
export class SuperAdminComponent implements OnDestroy {
  private readonly http: HttpClient;
  private token = '';
  private expiryTimer?: ReturnType<typeof setTimeout>;
  expected =
    environment.environment === 'dev' ? 'local' : environment.environment;
  connected = false;
  writeEnabled = false;
  busy = false;
  password = '';
  otp = '';
  error = '';
  notice = '';
  tab = 'dashboard';
  dashboard: any = null;
  tables: any[] = [];
  audit: any[] = [];
  integrity: any = null;
  favorites: any[] = [];
  table = '';
  tableFilter = '';
  search = '';
  page = 0;
  limit = 25;
  sort = '';
  direction = 'asc';
  columns: any[] = [];
  constraints: any[] = [];
  indexes: any[] = [];
  rows: any[] = [];
  more = false;
  selected = new Set<number>();
  operation = 'update';
  values = '{}';
  editing = false;
  tableCollapsed = false;
  sql = 'SELECT id, nom, actif FROM public.project ORDER BY id';
  script = '[\n  "UPDATE public.seance SET nom = nom WHERE seance_id = -1"\n]';
  favoriteName = '';
  result: any = null;
  maintenance: any = null;
  taskKind = 'calendar-sync';
  taskId = 0;
  taskResult: any = null;
  preview: any = null;
  confirmation = '';
  stepPassword = '';
  stepOtp = '';
  constructor(backend: HttpBackend) {
    this.http = new HttpClient(backend);
  }
  private api(path: string, body?: any): Promise<any> {
    const headers = new HttpHeaders(
      this.token ? { Authorization: 'Bearer ' + this.token } : {}
    );
    const url = environment.apiUrl + '/super-admin/' + path;
    return firstValueFrom(
      body === undefined
        ? this.http.get<any>(url, { headers })
        : this.http.post<any>(url, body, { headers })
    );
  }
  private async run(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      await fn();
    } catch (e: any) {
      this.error =
        typeof e?.error?.message === 'string'
          ? e.error.message
          : e?.status === 404
          ? 'Super Admin désactivé sur cet environnement.'
          : e?.status === 0
          ? 'Backend inaccessible.'
          : 'Opération refusée (' + (e?.status || '') + ').';
    } finally {
      this.busy = false;
    }
  }
  login() {
    const password = this.password,
      otp = this.otp;
    this.password = '';
    this.otp = '';
    void this.run(async () => {
      const r = await this.api('login', { password, otp });
      if (r.environment !== this.expected) {
        throw {
          error: {
            message: 'Environnement du serveur inattendu : accès refusé.',
          },
        };
      }
      this.token = r.token;
      this.connected = true;
      this.writeEnabled = r.writeEnabled;
      clearTimeout(this.expiryTimer);
      this.expiryTimer = setTimeout(() => {
        this.clear();
        this.error = 'Session expirée. Reconnectez-vous.';
      }, Math.max(1000, r.expiresAt - Date.now()));
      await this.load('dashboard');
    });
  }
  clear() {
    clearTimeout(this.expiryTimer);
    this.token = '';
    this.connected = false;
    this.writeEnabled = false;
    this.rows = [];
    this.columns = [];
    this.constraints = [];
    this.indexes = [];
    this.result = null;
    this.dashboard = null;
    this.audit = [];
    this.integrity = null;
    this.favorites = [];
    this.maintenance = null;
    this.taskResult = null;
    this.tables = [];
    this.selected.clear();
    this.editing = false;
    this.tableCollapsed = false;
    this.values = '{}';
    this.sql = 'SELECT id, nom, actif FROM public.project ORDER BY id';
    this.script = '[]';
    this.favoriteName = '';
    this.cancelPreview();
    this.password = '';
    this.otp = '';
  }
  logout() {
    void this.run(async () => {
      try {
        await this.api('logout', {});
      } finally {
        this.clear();
      }
    });
  }
  ngOnDestroy() {
    if (this.token) void this.api('logout', {}).catch(() => {});
    this.clear();
  }
  open(tab: string) {
    this.cancelPreview();
    this.editing = false;
    this.tableCollapsed = false;
    void this.run(() => this.load(tab));
  }
  private async load(tab: string) {
    this.tab = tab;
    if (tab === 'dashboard') {
      this.dashboard = await this.api('dashboard');
      this.tables = await this.api('tables');
    } else if (tab === 'explorer') {
      this.tables = await this.api('tables');
      if (this.table) await this.browseNow();
    } else if (tab === 'audit') {
      this.audit = await this.api('audit');
    } else if (tab === 'integrity') {
      this.integrity = await this.api('integrity');
    } else if (tab === 'sql') {
      this.favorites = await this.api('favorites');
    } else if (tab === 'maintenance') {
      this.maintenance = await this.api('maintenance');
    }
  }
  get filteredTables() {
    return this.tables.filter((t) =>
      String(t.name).toLowerCase().includes(this.tableFilter.toLowerCase())
    );
  }
  openTable(table: string) {
    this.table = table;
    this.page = 0;
    this.sort = '';
    this.search = '';
    this.cancelPreview();
    this.editing = false;
    this.tableCollapsed = false;
    void this.run(async () => {
      this.tab = 'explorer';
      this.tables = await this.api('tables');
      await this.browseNow();
    });
  }
  browse(reset = false) {
    if (reset) this.page = 0;
    this.cancelPreview();
    this.editing = false;
    void this.run(() => this.browseNow());
  }
  private async browseNow() {
    if (!this.table) return;
    this.selected.clear();
    this.tableCollapsed = false;
    const q = {
      table: this.table,
      page: String(this.page),
      limit: String(this.limit),
      search: this.search,
      sort: this.sort,
      direction: this.direction,
    };
    const r = await this.api('browse', q);
    this.columns = r.columns;
    this.constraints = r.constraints || [];
    this.indexes = r.indexes || [];
    this.rows = r.rows;
    this.more = r.more;
  }
  setSort(name: string) {
    if (this.sort === name)
      this.direction = this.direction === 'asc' ? 'desc' : 'asc';
    else {
      this.sort = name;
      this.direction = 'asc';
    }
    this.browse(true);
  }
  toggle(row: number, checked: boolean) {
    if (this.editing) return;
    if (checked) this.selected.add(row);
    else this.selected.delete(row);
  }
  selectAll(checked: boolean) {
    if (this.editing) return;
    this.selected.clear();
    if (checked) this.rows.forEach((_, i) => this.selected.add(i));
  }
  toggleDataTable() {
    // Change the layout only: keep selections, editor contents and preview.
    this.tableCollapsed = !this.tableCollapsed;
  }
  cancelEdit() {
    this.editing = false;
    this.tableCollapsed = false;
    this.cancelPreview();
  }
  edit(operation: string) {
    this.operation = operation;
    this.editing = true;
    // Keep the grid visible for a delete; collapse it for a focused JSON edit.
    this.tableCollapsed = operation !== 'delete';
    this.cancelPreview();
    this.values = '{}';
    if (operation === 'update' && this.selected.size === 1) {
      const row = this.rows[Array.from(this.selected)[0]];
      this.values = JSON.stringify(
        Object.fromEntries(
          this.columns
            .filter((c) => c.updatable && !c.pk && !c.generated)
            .map((c) => [c.name, row[c.name]])
        ),
        null,
        2
      );
    }
  }
  duplicate() {
    if (this.selected.size !== 1) return;
    const row = this.rows[Array.from(this.selected)[0]];
    this.edit('insert');
    this.values = JSON.stringify(
      Object.fromEntries(
        this.columns
          .filter((c) => c.insertable && !c.pk && !c.generated)
          .map((c) => [c.name, row[c.name]])
      ),
      null,
      2
    );
  }
  prepareCrud() {
    void this.run(async () => {
      const keys = Array.from(this.selected).map((i) =>
        Object.fromEntries(
          this.columns
            .filter((c) => c.pk)
            .map((c) => [c.name, this.rows[i][c.name]])
        )
      );
      let values: any = {};
      if (this.operation !== 'delete') {
        try {
          values = JSON.parse(this.values);
        } catch {
          throw { error: { message: 'JSON des valeurs invalide' } };
        }
      }
      this.preview = await this.api('prepare-crud', {
        table: this.table,
        operation: this.operation,
        keys,
        values,
      });
    });
  }
  read() {
    this.cancelPreview();
    void this.run(async () => {
      this.result = await this.api('read', { sql: this.sql });
    });
  }
  prepareSql(batch = false) {
    this.cancelPreview();
    void this.run(async () => {
      let statements: any = [this.sql];
      if (batch) {
        try {
          statements = JSON.parse(this.script);
        } catch {
          throw {
            error: {
              message: 'Le script doit être un tableau JSON de requêtes',
            },
          };
        }
      }
      this.preview = await this.api('prepare-script', { statements });
    });
  }
  cancelPreview() {
    this.preview = null;
    this.confirmation = '';
    this.stepPassword = '';
    this.stepOtp = '';
  }
  execute() {
    const p = this.stepPassword,
      o = this.stepOtp;
    this.stepPassword = '';
    this.stepOtp = '';
    void this.run(async () => {
      const r = await this.api('execute', {
        ticket: this.preview.ticket,
        confirmation: this.confirmation,
        password: p,
        otp: o,
      });
      this.cancelPreview();
      this.editing = false;
      this.tableCollapsed = false;
      this.notice = `Transaction confirmée : ${r.affected} ligne(s) directement modifiée(s).`;
      if (this.tab === 'explorer') await this.browseNow();
    });
  }
  runTask() {
    const password = this.stepPassword,
      otp = this.stepOtp;
    this.stepPassword = '';
    this.stepOtp = '';
    void this.run(async () => {
      this.taskResult = await this.api('maintenance', {
        kind: this.taskKind,
        id: this.taskId,
        password,
        otp,
        confirmation: this.confirmation,
      });
      this.confirmation = '';
      this.maintenance = await this.api('maintenance');
    });
  }
  favoriteSave(batch = false) {
    void this.run(async () => {
      let statements: any = [this.sql];
      if (batch) {
        try {
          statements = JSON.parse(this.script);
        } catch {
          throw {
            error: {
              message: 'Le script doit être un tableau JSON de requêtes',
            },
          };
        }
      }
      await this.api('favorites', { name: this.favoriteName, statements });
      this.favorites = await this.api('favorites');
      this.notice = 'Favori enregistré sur cet environnement.';
    });
  }
  favoriteLoad(item: any) {
    this.sql = item.statements[0] || '';
    this.script = JSON.stringify(item.statements, null, 2);
    this.favoriteName = item.name;
    this.cancelPreview();
  }
  favoriteRemove(name: string) {
    void this.run(async () => {
      await this.api('favorites/remove', { name });
      this.favorites = await this.api('favorites');
    });
  }
  display(value: any): string {
    if (value === null) return 'NULL';
    if (value === undefined) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  json(value: any): string {
    return JSON.stringify(value, null, 2);
  }
  download(kind: 'json' | 'csv', result = false) {
    const rows = result ? this.result?.rows || [] : this.rows;
    const fields = result
      ? this.result?.columns || []
      : this.columns.map((c) => c.name);
    let data: string;
    if (kind === 'json') data = JSON.stringify(rows, null, 2);
    else {
      const csv = (v: any) => {
        let s = v === null ? '' : this.display(v);
        if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
      };
      data = [
        fields.map(csv).join(';'),
        ...rows.map((r: any) => fields.map((f: string) => csv(r[f])).join(';')),
      ].join('\r\n');
    }
    const url = URL.createObjectURL(
      new Blob([data], {
        type: kind === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
      })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download =
      'assolutions-' +
      this.expected +
      '-' +
      (result ? 'sql' : this.table) +
      '.' +
      kind;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
