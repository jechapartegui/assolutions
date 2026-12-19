'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const dir = path.resolve(
  __dirname,
  '../../apps/assolutions-front/src/app/super-admin'
);

function component() {
  // Test local UI state without a browser, network or privileged backend.
  const source = fs.readFileSync(
    path.join(dir, 'super-admin.component.ts'),
    'utf8'
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true,
    },
  }).outputText;
  const module = { exports: {} };
  const requireStub = (name) => {
    if (name === '@angular/core')
      return { Component: () => (target) => target };
    if (name === '@angular/common') return { CommonModule: {} };
    if (name === '@angular/forms') return { FormsModule: {} };
    if (name === '@angular/common/http') return { HttpClient: class {} };
    if (name === 'rxjs') return {};
    if (name.endsWith('/environments/environment'))
      return { environment: { environment: 'dev', apiUrl: '/api' } };
    throw Error('Unexpected import: ' + name);
  };
  vm.runInNewContext(js, {
    module,
    exports: module.exports,
    require: requireStub,
    setTimeout,
    clearTimeout,
  });
  return new module.exports.SuperAdminComponent({});
}
test('le Super Admin possède une hauteur bornée et un défilement vertical autonome', () => {
  const css = fs.readFileSync(
    path.join(dir, 'super-admin.component.css'),
    'utf8'
  );
  const host = css.match(/:host\s*\{[^}]+\}/)?.[0] || '';
  const grid = css.match(/\.scroll\s*\{[^}]+\}/)?.[0] || '';
  assert.match(host, /height:\s*100dvh/);
  assert.match(host, /overflow-y:\s*scroll/);
  assert.match(grid, /max-height:\s*58dvh/);
  assert.match(grid, /overflow-y:\s*scroll/);
  assert.match(grid, /overflow-x:\s*auto/);
  const html = fs.readFileSync(
    path.join(dir, 'super-admin.component.html'),
    'utf8'
  );
  assert.match(html, /aria-controls="sa-data-table"/);
  assert.match(html, /id="sa-data-table" \[hidden\]="tableCollapsed"/);
  assert.match(html, /\[class.editor-focused\]="tableCollapsed"/);
});
test('replier ou réafficher le tableau ne perd ni la sélection, ni le texte, ni la prévisualisation', () => {
  const c = component();
  c.table = 'project';
  c.rows = [
    { id: 1, nom: 'Club 1' },
    { id: 2, nom: 'Club 2' },
  ];
  c.columns = [
    { name: 'id', pk: true },
    { name: 'nom', updatable: true },
  ];
  c.toggle(0, true);
  c.edit('update');
  assert.equal(c.editing, true);
  assert.equal(c.tableCollapsed, true);
  assert.equal(JSON.parse(c.values).nom, 'Club 1');
  c.values = '{"nom":"Club modifié"}';
  const preview = { ticket: 'test' };
  c.preview = preview;
  c.toggleDataTable();
  assert.equal(c.tableCollapsed, false);
  // A reopened grid is inspectable but cannot change the editing target.
  c.toggle(1, true);
  c.selectAll(true);
  assert.deepEqual([...c.selected], [0]);
  c.toggleDataTable();
  assert.equal(c.tableCollapsed, true);
  assert.equal(JSON.parse(c.values).nom, 'Club modifié');
  assert.equal(c.preview, preview);
  c.cancelEdit();
  assert.equal(c.editing, false);
  assert.equal(c.tableCollapsed, false);
  assert.equal(c.preview, null);
  assert.deepEqual([...c.selected], [0]);
  c.toggle(1, true);
  assert.deepEqual([...c.selected], [0, 1]);
});
test('les créations replient le tableau mais les suppressions gardent la sélection visible', () => {
  const c = component();
  c.edit('insert');
  assert.equal(c.tableCollapsed, true);
  c.cancelEdit();
  c.edit('delete');
  assert.equal(c.tableCollapsed, false);
  c.clear();
  assert.equal(c.editing, false);
  assert.equal(c.tableCollapsed, false);
});
