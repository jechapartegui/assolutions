const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const front = 'apps/assolutions-front/src/';
const back = 'apps/assolutions-back/src/lien_groupe/';
const view = front + 'app/adherent/list/adherent-list.component';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const decorator = () => () => {};
class Emitter { emit(value) { this.value = value; } }
const localize = (strings, ...values) => strings.reduce((s, part, i) => s + (i ? values[i - 1] : '') + part, '');
function load(file, mapping) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', '$localize', outputText)(mod, mod.exports, mapping, localize);
  return mod.exports;
}
const { dateInputValue, parseDateInput } = load('libs/shared/src/lib/date-input.ts', () => ({}));
const { AdherentListComponent } = load(view + '.ts', name => name === '@angular/core'
  ? { Component: decorator, Input: decorator, Output: decorator, EventEmitter: Emitter }
  : name === '@shared/index' ? { dateInputValue, parseDateInput } : {});

function fixture() {
  const calls = [];
  let fail = false;
  const person = { id: 8, prenom: 'Élodie', nom: 'Durand', surnom: '', inscrit: true, archive: false, sexe: false,
    date_naissance: '2000-05-01', groupesActifs: [{ id: 1, nom: 'Initiation', id_lien: 7 }],
    contact: [{ Pref: true, Value: ' ' }, { Type: 'Email', Value: 'exemple@example.invalid' }] };
  const editor = new AdherentListComponent({ applyGroupUpdate(...args) { calls.push(['store', ...args]); } }, {}, {}, {}, {
    async updateGroupesForPersonne(...args) { calls.push(['api', ...args]); if (fail) throw new Error('conflict'); return [{ id: 2, nom: 'Confirmés', id_lien: 9 }]; },
  });
  editor.isAdmin = true;
  editor.vm = { list: [person], activeSaison: { id: 10, active: true }, refs: { liste_groupe_filter: [
    { id: 1, saison_id: 10, nom: 'Initiation' }, { id: 2, saison_id: 10, nom: 'Confirmés' }, { id: 3, saison_id: 9, nom: 'Ancien' },
  ] }, multiSelectMode: false, filter: { filter_nom: null, filter_groupe: null, filter_inscrit: true, filter_archive: null, filter_sexe: null } };
  return { editor, person, calls, fail: () => { fail = true; } };
}
test('member search ignores accents and order, filters exact groups and copies nonempty preferred/fallback contact', () => {
  const { editor, person } = fixture();
  editor.vm.filter.filter_nom = 'durand elodie';
  assert.equal(editor.getFilteredAdherent().length, 1);
  editor.vm.filter.filter_groupe = 'Init';
  assert.equal(editor.getFilteredAdherent().length, 0);
  editor.vm.filter.filter_groupe = 'Initiation';
  assert.equal(editor.getFilteredAdherent().length, 1);
  assert.equal(editor.get_contact(person), 'exemple@example.invalid');
  person.contact.unshift({ Pref: true, Value: '0102030405' });
  assert.equal(editor.get_contact(person), '0102030405');
});
test('group edit keeps source unchanged until server confirmation, excludes old seasons and duplicates, saves only group ids', async () => {
  const { editor, person, calls } = fixture();
  editor.beginGroupEdit(person);
  assert.deepEqual(editor.availableGroups.map(g => g.id), [2]);
  editor.addGroup(3); editor.addGroup('2'); editor.addGroup('2');
  editor.removeGroup(1);
  assert.deepEqual(person.groupesActifs.map(g => g.id), [1]);
  assert.deepEqual(editor.groupDraft.groups.map(g => g.id), [2]);
  await editor.saveGroupEdit();
  assert.deepEqual(calls[0], ['api', 8, 10, [2], [1]]);
  assert.deepEqual(calls[1], ['store', 8, 10, [{ id: 2, nom: 'Confirmés', id_lien: 9 }]]);
  assert.equal(editor.groupDraft, null);
});
test('group editing is blocked for non-admin, archive, non-registered, other season and bulk mode; failure keeps draft', async () => {
  const { editor, person, calls, fail } = fixture();
  editor.isAdmin = false; editor.beginGroupEdit(person); assert.equal(editor.groupDraft, null);
  editor.isAdmin = true; person.inscrit = false; editor.beginGroupEdit(person); assert.equal(editor.groupDraft, null);
  person.inscrit = true; person.archive = true; editor.beginGroupEdit(person); assert.equal(editor.groupDraft, null);
  person.archive = false; editor.vm.activeSaison.active = false; editor.beginGroupEdit(person); assert.equal(editor.groupDraft, null);
  editor.vm.activeSaison.active = true; editor.vm.multiSelectMode = true; editor.beginGroupEdit(person); assert.equal(editor.groupDraft, null);
  editor.vm.multiSelectMode = false; editor.beginGroupEdit(person); editor.addGroup(2); fail(); await editor.saveGroupEdit();
  assert.equal(editor.groupError, 'conflict');
  assert.equal(editor.groupDraft.groups.length, 2);
  assert.equal(calls.length, 1);
  editor.cancelGroupEdit(); assert.equal(editor.groupDraft, null);
});
const Group = class Group {}, Season = class Season {}, Registration = class Registration {}, Link = class Link {};
class ForbiddenException extends Error {}
class ConflictException extends Error {}
class BadRequestException extends Error {}
const { LienGroupeService } = load(back + 'lien_groupe.service.ts', name => {
  if (name === '@nestjs/common') return { Injectable: decorator, ForbiddenException, ConflictException, BadRequestException };
  if (name === '@nestjs/typeorm') return { InjectRepository: decorator };
  if (name === 'typeorm') return { In: ids => ids };
  if (name.endsWith('groupes.entity')) return { GroupesEntity: Group };
  if (name.endsWith('saison.entity') && name.includes('inscription_saison')) return { InscriptionSaisonEntity: Registration };
  if (name.endsWith('saison.entity')) return { SaisonEntity: Season };
  if (name.endsWith('lien_groupe.entity')) return { LienGroupeEntity: Link };
  return {};
});
function backendFixture() {
  let records = [
    { id: 11, object_id: 8, object_type: 'rider', groupe_id: 1 },
    { id: 12, object_id: 8, object_type: 'rider', groupe_id: 3 }, // historical
    { id: 13, object_id: 8, object_type: 'cours', groupe_id: 1 },
    { id: 14, object_id: 9, object_type: 'rider', groupe_id: 1 },
  ];
  let transactions = 0;
  const manager = {
    async findOne(entity, options) {
      if (entity === Season) return options.where.id === 10 && options.where.project_id === 7 && options.where.active ? { id: 10 } : null;
      assert.equal(entity, Registration);
      assert.equal(options.lock.mode, 'pessimistic_write');
      return options.where.personne_id === 8 && options.where.saison_id === 10 ? { id: 5 } : null;
    },
    getRepository(entity) {
      if (entity === Group) return { async find({ where }) { assert.equal(where.saison_id, 10); return [{ id: 1, nom: 'Initiation' }, { id: 2, nom: 'Confirmés' }]; } };
      assert.equal(entity, Link);
      return {
        async find({ where }) { return records.filter(r => r.object_id === where.object_id && r.object_type === where.object_type && where.groupe_id.includes(r.groupe_id)); },
        async remove(rows) { records = records.filter(r => !rows.some(x => x.id === r.id)); },
        create(row) { return row; },
        async save(rows) { records.push(...rows.map((r, i) => ({ ...r, id: 20 + i }))); },
      };
    },
  };
  const service = new LienGroupeService({ manager: { async transaction(fn) { transactions++; return fn(manager); } } }, {}, {});
  return { service, records: () => records, transactions: () => transactions };
}
test('atomic group update preserves historical, other member and course links; same request is idempotent', async () => {
  const f = backendFixture();
  const dto = { personneId: 8, saisonId: 10, groupeIds: [2, 2], expectedGroupIds: [1] };
  assert.deepEqual(await f.service.updateGroupesForPersonne(7, dto), [{ id: 2, nom: 'Confirmés', id_lien: 20 }]);
  assert.deepEqual(f.records().map(x => x.id), [12, 13, 14, 20]);
  assert.deepEqual(await f.service.updateGroupesForPersonne(7, dto), [{ id: 2, nom: 'Confirmés', id_lien: 20 }]);
  assert.equal(f.transactions(), 2);
});
test('group API rejects mismatched project, missing registration, invalid group and stale edit before mutation', async () => {
  const f = backendFixture();
  const dto = { personneId: 8, saisonId: 10, groupeIds: [2], expectedGroupIds: [1] };
  const before = f.records().map(x => ({ ...x }));
  await assert.rejects(f.service.updateGroupesForPersonne(42, dto), ForbiddenException);
  await assert.rejects(f.service.updateGroupesForPersonne(7, { ...dto, personneId: 9 }), ForbiddenException);
  await assert.rejects(f.service.updateGroupesForPersonne(7, { ...dto, groupeIds: [3] }), BadRequestException);
  await assert.rejects(f.service.updateGroupesForPersonne(7, { ...dto, expectedGroupIds: [] }), ConflictException);
  assert.deepEqual(f.records(), before);
  const controller = read(back + 'lien_groupe.controller.ts');
  assert.match(controller, /@UseGuards\(JwtAuthGuard, ProjectAdminGuard\)\s+@Post\('updateGroupesForPersonne'\)/);
});
test('shared shell projects independent content and retains sticky table, mobile list, native dates and copy buttons', async () => {
  const { parseTemplate } = await import('@angular/compiler');
  const shell = front + 'app/component/list-panel/list-panel.component';
  for (const file of [view + '.html', shell + '.html', front + 'app/adherent/main/adherent.component.html']) {
    assert.deepEqual(parseTemplate(read(file), file).errors, null);
  }
  for (const slot of ['list-title', 'list-actions', 'list-filters', 'list-bulk', 'list-content']) {
    assert.ok(read(shell + '.html').includes('select="[' + slot + ']"'));
    assert.ok(read(view + '.html').includes(slot));
  }
  assert.match(read(shell + '.css'), /\.list-scroll\s*\{[^}]*overflow: auto/);
  assert.match(read(front + 'list-ui.css'), /thead th\s*\{[^}]*position: sticky/);
  assert.match(read(view + '.ts'), /'\.\.\/\.\.\/\.\.\/list-ui\.css'/);
  assert.equal((read(view + '.html').match(/appCopyKind="contact"/g) || []).length, 3);
  assert.match(read(view + '.html'), /type="date"[^>]*\[\(ngModel\)\]="d.date"/);
});
