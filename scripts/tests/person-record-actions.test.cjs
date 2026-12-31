const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const front = 'apps/assolutions-front/src/';
const back = 'apps/assolutions-back/src/exigence-dossier/';
const person = front + 'app/adherent/detail/adherent-editor.component';
const medical = front + 'app/medical-proof-editor/medical-proof-editor.component';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const noopDecorator = () => () => {};
class Emitter { emit(value) { this.value = value; } }
class Link { constructor(id, nom, id_lien) { Object.assign(this, { id, nom, id_lien }); } }
const localize = (strings, ...values) => strings.reduce((s, part, i) => s + (i ? values[i - 1] : '') + part, '');
const angular = { Component: noopDecorator, Input: noopDecorator, Output: noopDecorator, ViewChild: noopDecorator, EventEmitter: Emitter };
const errors = { ErrorService: { instance: { emitChange() {}, CreateError() {}, OKMessage() {} } } };
const dates = { dateInputValue: () => '2026-12-30', LienGroupe_VM: Link };
function loadModule(file, mapping) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  });
  const mod = { exports: {} };
  const requireStub = name => mapping(name);
  new Function('module', 'exports', 'require', '$localize', outputText)(mod, mod.exports, requireStub, localize);
  return mod.exports;
}
function loadFront(file) {
  return loadModule(file, name => name === '@angular/core' ? angular : name === '@shared/index' ? dates :
    name.endsWith('error.service') ? errors : {});
}
const { AdherentEditorComponent } = loadFront(person + '.ts');
const { MedicalProofEditorComponent } = loadFront(medical + '.ts');

test('Personne filters already selected groups, excludes other seasons, and preserves group links until save', () => {
  const e = new AdherentEditorComponent({}, {}, {}, { saison_active_id: () => 10 }, {}, {}, {});
  e.context = 'ADHERENT';
  e.vm = { activeSaison: { id: 10 }, refs: { liste_groupe_filter: [
    { id: 1, nom: 'Débutants', saison_id: 10, visible: true },
    { id: 2, nom: 'Avancés', saison_id: 10, visible: false },
    { id: 3, nom: 'Autre saison', saison_id: 11 },
    { id: 4, nom: 'Intermédiaires', saison_id: 10, visible: true },
  ] }, editAdherent: { inscriptionsSaison: [{ saison_id: 10 }], groupesParSaison: [new Link(1, 'Débutants', 99)] } };
  assert.deepEqual(e.availableGroups.map(g => g.id), [2, 4]);
  e.selectedGroupeId = 3; e.addSelectedGroup();
  assert.deepEqual(e.selectedGroups.map(g => g.id), [1]);
  e.selectedGroupeId = 2; e.addSelectedGroup();
  assert.equal(e.selectedGroupeId, null);
  assert.deepEqual(e.selectedGroups.map(g => g.id), [1, 2]);
  assert.equal(e.selectedGroups[0].id_lien, 99);
  e.selectedGroupeId = 2; e.addSelectedGroup();
  assert.equal(e.selectedGroups.length, 2);
  assert.equal(e.groupsChanged, true);
  e.removeSelectedGroup(1);
  assert.deepEqual(e.selectedGroups.map(g => g.id), [2]);
  e.context = 'MON_COMPTE';
  assert.equal(e.canEditGroups, false);
  assert.deepEqual(e.selectedGroups, []);
  e.selectedGroupeId = 4; e.addSelectedGroup(); e.removeSelectedGroup(2);
  assert.deepEqual(e.vm.editAdherent.groupesParSaison.map(g => g.id), [2]);
  e.context = 'ADHERENT'; e.vm.activeSaison = { id: 11 };
  assert.equal(e.canEditGroups, false);
  e.vm.activeSaison = { id: 10 }; e.vm.editAdherent.inscriptionsSaison = [];
  assert.equal(e.canEditGroups, false);
  assert.deepEqual(e.availableGroups, []);
});

const qp = (id, season, negative, valid = true) => ({
  id, project_id: 7, personne_id: 5, saison_id: season, type_preuve: 'QS_SPORT',
  date_document: '2026-12-30', qs_reponses_negatives: negative, valide: valid,
});
function medicalFixture(initial = []) {
  let proofs = initial;
  let saved = 0, canceled = 0, fail = false;
  const api = {
    async listMedicalProofs() { if (fail) throw new Error('offline'); return proofs; },
    async evaluateMedicalProof(_p, season) { return { qs_sport: proofs.find(p => p.type_preuve === 'QS_SPORT' && p.saison_id === season && p.valide) ?? null }; },
    async saveMedicalProof(dto) { ++saved; proofs = [qp(100 + saved, dto.saison_id, dto.qs_reponses_negatives), ...proofs]; },
    async cancelQs(_person, _season, id) { ++canceled; proofs = proofs.map(p => p.id === id ? { ...p, valide: false } : p); },
  };
  const e = new MedicalProofEditorComponent(api);
  e.personId = 5; e.seasonId = 10;
  return { e, counts: () => ({ saved, canceled }), fail: () => { fail = true; } };
}

test('QS Sport is closed until explicit add; cancel draft clears answers; successful save closes it and blocks another', async () => {
  const { e, counts } = medicalFixture([qp(1, 9, true)]);
  assert.equal(e.formType, null);
  assert.equal(e.canAddQs, false);
  await e.reload();
  assert.equal(e.formType, null);
  assert.equal(e.canAddQs, true);
  e.openForm('QS_SPORT');
  assert.equal(e.canSave, false);
  e.setQsAnswer(0, true); e.cancelForm();
  assert.equal(e.formType, null);
  assert.ok(e.qsAnswers.every(v => v === null));
  e.openForm('QS_SPORT');
  for (let i = 0; i < e.qsQuestions.length; i++) e.setQsAnswer(i, false);
  assert.equal(e.canSave, true);
  await Promise.all([e.save(), e.save()]);
  assert.deepEqual(counts(), { saved: 1, canceled: 0 });
  assert.equal(e.formType, null);
  assert.equal(e.canAddQs, false);
  e.openForm('QS_SPORT');
  assert.equal(e.formType, null);
  e.openForm('CERTIFICAT');
  assert.equal(e.formType, 'CERTIFICAT');
});
test('positive QS also prevents another questionnaire; confirmed cancellation restores the add button and preserves history', async () => {
  const { e, counts } = medicalFixture([qp(2, 10, false)]);
  await e.reload();
  assert.equal(e.canAddQs, false);
  global.window = { confirm: () => false };
  try {
    await e.cancelQs();
    assert.equal(counts().canceled, 0);
    global.window.confirm = () => true;
    await e.cancelQs();
    assert.equal(counts().canceled, 1);
    assert.equal(e.proofs[0].valide, false);
    assert.equal(e.canAddQs, true);
    assert.equal(e.formType, null);
  } finally { delete global.window; }
});
test('medical loading failures do not allow creation without checking existing proofs', async () => {
  const { e, fail } = medicalFixture();
  fail(); await e.reload();
  assert.equal(e.loadFailed, true);
  assert.equal(e.canAddQs, false);
  e.openForm('QS_SPORT');
  assert.equal(e.formType, null);
});

class ProofEntity {}
class PersonEntity {}
const nest = require('@nestjs/common');
const { PreuveMedicaleService } = loadModule(back + 'preuve-medicale.service.ts', name => {
  if (name === '@nestjs/common') return nest;
  if (name === '@nestjs/typeorm') return { InjectRepository: noopDecorator };
  if (name.endsWith('preuve-medicale.entity')) return { PreuveMedicaleEntity: ProofEntity };
  if (name.endsWith('personne.entity')) return { PersonneEntity: PersonEntity };
  return {};
});
function backendFixture(initial = []) {
  let rows = initial.map(x => ({ ...x }));
  let id = 100;
  let locks = 0;
  let queue = Promise.resolve();
  const matches = (row, criteria) => Object.entries(criteria).every(([k, v]) => row[k] === v);
  const order = rows => [...rows].sort((a, b) => b.date_document.localeCompare(a.date_document) || b.id - a.id);
  const repo = {
    async find({ where }) { return order(rows.filter(r => matches(r, where))); },
    async findOne({ where }) { return order(rows.filter(r => matches(r, where)))[0] ?? null; },
    async update(criteria, patch) { rows.filter(r => matches(r, criteria)).forEach(r => Object.assign(r, patch)); },
    create(data) { return data; },
    async save(data) { const result = { ...data, id: ++id }; rows.push(result); return result; },
    createQueryBuilder() {
      const criteria = { valide: true }; let patch = {};
      const builder = {
        update() { return builder; }, set(value) { patch = value; return builder; },
        where(_condition, params) { criteria.project_id = params.projectId; return builder; },
        andWhere(_condition, params) {
          if (params && 'personneId' in params) criteria.personne_id = params.personneId;
          if (params && 'typePreuve' in params) criteria.type_preuve = params.typePreuve;
          return builder;
        },
        execute() { return repo.update(criteria, patch); },
      };
      return builder;
    },
  };
  const person = { id: 5, compte: 13, date_naissance: '2000-01-01' };
  const manager = {
    async findOne(entity, opts) {
      assert.equal(entity, PersonEntity); assert.equal(opts.lock.mode, 'pessimistic_write'); ++locks; return person;
    },
    getRepository(entity) { assert.equal(entity, ProofEntity); return repo; },
  };
  const datasource = {
    // Simulate serialized transactions; each operation must request the row lock.
    transaction(fn) { const p = queue.then(() => fn(manager)); queue = p.catch(() => {}); return p; },
  };
  const service = new PreuveMedicaleService(repo, { findOne: async () => person },
    { findOne: async ({ where }) => ({ id: where.id, project_id: 7, date_debut: '2026-09-01' }) }, datasource);
  const dto = { personne_id: 5, saison_id: 10, type_preuve: 'QS_SPORT', date_document: '2026-12-30',
    qs_reponses_negatives: false, valable_competition: false };
  return { service, dto, rows: () => rows, locks: () => locks };
}
test('backend: concurrent creation is serialized; same-season positive QS is not overwritten or duplicated', async () => {
  const { service, dto, rows, locks } = backendFixture([qp(1, 9, true)]);
  const result = await Promise.allSettled([service.save(dto, 7, 13), service.save(dto, 7, 13)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.getStatus(), 409);
  assert.equal(locks(), 2);
  assert.equal(rows().filter(p => p.saison_id === 10 && p.valide).length, 1);
  assert.equal(rows().find(p => p.id === 1).valide, false);
});
test('backend: cancellation is bound to the exact active proof; archive duplicates but never a certificate or another project/season', async () => {
  const cert = { ...qp(4, 10, null), type_preuve: 'CERTIFICAT' };
  const foreign = { ...qp(5, 10, true), project_id: 8 };
  const { service, dto, rows } = backendFixture([qp(1, 9, true), qp(2, 10, true), qp(3, 10, false), cert, foreign]);
  await assert.rejects(service.cancelQs(5, 10, 2, 7, 13), e => e.getStatus() === 409);
  await assert.rejects(service.cancelQs(5, 10, 3, 8, 13), e => e.getStatus() === 403);
  await service.cancelQs(5, 10, 3, 7, 13);
  assert.equal(rows().find(p => p.id === 2).valide, false);
  assert.equal(rows().find(p => p.id === 3).valide, false);
  for (const id of [1, 4, 5]) assert.equal(rows().find(p => p.id === id).valide, true);
  const result = await service.save(dto, 7, 13);
  assert.equal(result.valide, true);
  await assert.rejects(service.cancelQs(5, 10, 3, 7, 13), e => e.getStatus() === 409);
});
test('backend evaluation selects the requested season, including a positive attestation', async () => {
  const { service } = backendFixture([qp(1, 10, false), qp(2, 11, true)]);
  const result = await service.evaluate({ personne_id: 5, saison_id: 10, type_licence: 'LOISIR' }, 7, 13);
  assert.equal(result.qs_sport.id, 1);
  assert.equal(result.eligible, false);
});

test('semantic styles are directly included in Personne and medical editors; templates use explicit selection and accessible controls', async () => {
  const css = read(front + 'action-buttons.css');
  assert.match(css, /\.button\.as-action-add\s*\{[^}]*#087c72/);
  assert.match(css, /\.button\.as-action-remove\s*\{[^}]*#aa3543/);
  assert.match(css, /\.button\.as-action-edit\s*\{[^}]*#245c86/);
  assert.match(read(front + 'final-ui-fixes.css'), /@import "\.\/action-buttons\.css";/);
  for (const view of [person, medical]) assert.match(read(view + '.ts'), /action-buttons\.css/);
  const p = read(person + '.html'), m = read(medical + '.html');
  assert.match(p, /\*ngFor="let groupe of selectedGroups"/);
  assert.match(p, /\*ngFor="let groupe of availableGroups"/);
  assert.match(p, /\*ngIf="canEditGroups"/);
  assert.doesNotMatch(p, /toggleGroupeForActiveSaison/);
  assert.match(m, /\*ngIf="!currentSeasonQs".*\(click\)="openForm\('QS_SPORT'\)"/);
  assert.match(m, /\*ngIf="formType"/);
  assert.match(m, /\(click\)="cancelQs\(\)"/);
  assert.match(read(front + 'repository/adherent.repository.ts'), /if \(syncGroups\) await this\.syncGroupes/);
  const { parseTemplate } = await import('@angular/compiler');
  for (const view of [person, medical, front + 'app/add-info-editor/add-info-editor.component']) {
    const result = parseTemplate(read(view + '.html'), view);
    assert.equal(result.errors?.length || 0, 0, result.errors?.map(String).join('\n'));
  }
});
