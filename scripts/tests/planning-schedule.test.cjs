const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const F = 'apps/assolutions-front/src/';
const B = 'apps/assolutions-back/src/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const decorator = () => () => {};
const localize = (strings, ...values) => strings.reduce((s, part, i) => s + (i ? values[i - 1] : '') + part, '');
function load(file, mapping) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', '$localize', outputText)(mod, mod.exports, mapping, localize);
  return mod.exports;
}
class ConflictException extends Error {}
class ForbiddenException extends Error {}
class NotFoundException extends Error {}
class BadRequestException extends Error {}
class Session {}
class Season {}
class Inscription {}
const schedule = load('libs/shared/src/lib/seance.interface.ts', name => name.endsWith('corelistobject.interface') ? {corelistobject:class {}} : {});
const backendImports = name => {
  if (name === '@shared/index') return schedule;
  if (name === '@nestjs/common') return { Injectable: decorator, ConflictException, ForbiddenException, NotFoundException, BadRequestException, Logger: class {} };
  if (name === '@nestjs/typeorm') return { InjectRepository: decorator };
  if (name.endsWith('/seance.entity')) return { SeanceEntity: Session };
  if (name.endsWith('/saison.entity')) return { SaisonEntity: Season };
  if (name.endsWith('inscription_seance.entity')) return { InscriptionSeanceEntity: Inscription };
  if (name.endsWith('inscription_seance.service')) return { InscriptionSeanceService: class {} };
  if (name === 'crypto') return require('crypto');
  return {};
};
const { CapacityAwareInscriptionSeanceService } = load(B + 'inscription_seance/capacity-aware-inscription-seance.service.ts', backendImports);
function fixture() {
  const session = { seance_id: 3, saison_id: 5, essai_possible: true, nb_essai_possible: 1, est_place_maximum: false };
  const rows = new Map();
  let transaction = Promise.resolve();
  let locks = 0;
  let active = false;
  const manager = {
    async findOne(entity, opts) {
      assert.ok(active);
      if (entity === Session) {
        assert.equal(opts.lock.mode, 'pessimistic_write'); locks++;
        return opts.where.seance_id === 3 ? session : null;
      }
      assert.equal(entity, Season);
      return opts.where.id === 5 ? { id: 5, project_id: 7 } : null;
    },
    getRepository(entity) {
      assert.equal(entity, Inscription);
      return {
        async findOne({ where }) { return rows.get(where.personne_id) ?? null; },
        create(key) { return { ...key }; },
        async save(row) { assert.ok(active); rows.set(row.personne_id, { ...row }); return row; },
      };
    },
    async query(sql, params) {
      assert.ok(active);
      assert.match(sql, /statut_inscription::text = 'essai'/);
      assert.equal(params[0], 3);
      const others = [...rows.values()].filter(r => r.personne_id !== params[1]);
      return [{ places: others.filter(r => ['présent','essai'].includes(r.statut_inscription)).length, essais: others.filter(r => r.statut_inscription === 'essai').length }];
    },
  };
  const service = new CapacityAwareInscriptionSeanceService({manager: { transaction(fn) {
    const next = transaction.then(async () => { active = true; try { return await fn(manager); } finally { active = false; } });
    transaction = next.catch(() => {});
    return next;
  } }}, {}, {}, {}, {}, {});
  return { service, session, rows, locks: () => locks };
}
const dto = id => ({ personne_id: id, seance_id: 3, statut_inscription: 'essai' });
test('quota essai: NULL illimité, zéro interdit, désactivation refusée et contrôle projet', async () => {
  const f = fixture();
  f.session.nb_essai_possible = 0;
  await assert.rejects(f.service.create(dto(1),7), /ESSAIS_COMPLETS/);
  f.session.nb_essai_possible = null;
  await assert.rejects(f.service.upsert(dto(1),8), ForbiddenException);
  await f.service.create(dto(1),7);
  await f.service.upsert(dto(2),7);
  f.session.essai_possible = false;
  await assert.rejects(f.service.update(3,3,{statut_inscription:'essai'},7), /ESSAI_NON_AUTORISE/);
  // Les essais existants restent visibles/modifiables même si le quota est fermé.
  await f.service.update(1,3,{statut_seance:'présent'},7);
  await f.service.upsert({...dto(2),statut_seance:'présent'},7);
  assert.equal(f.rows.size,2);
});
test('quota séance: dernier essai réservé une seule fois, une annulation libère la place', async () => {
  const f = fixture();
  const settled = await Promise.allSettled([f.service.upsert(dto(1),7), f.service.create(dto(2),7)]);
  assert.deepEqual(settled.map(r => r.status), ['fulfilled','rejected']);
  assert.match(settled[1].reason.message, /ESSAIS_COMPLETS/);
  await f.service.update(1,3,{statut_inscription:'absent'},7);
  await f.service.update(2,3,{statut_inscription:'essai'},7);
  assert.equal(f.rows.get(2).statut_inscription, 'essai');
  assert.equal(f.locks(),4);
});
test('quota total continue de bloquer les essais même si quota essai illimité', async () => {
  const f = fixture();
  f.session.nb_essai_possible = null;
  f.session.est_place_maximum = true;
  f.session.place_maximum = 1;
  await f.service.upsert({...dto(1), statut_inscription:'présent'},7);
  await assert.rejects(f.service.upsert(dto(2),7), /SEANCE_FULL/);
  await f.service.update(1,3,{statut_inscription:'essai'},7);
  assert.equal(f.rows.get(1).statut_inscription,'essai');
});
test('Google journée entière en jour civil (y compris changement d’heure), avec stockage 00:00 + 1440', async () => {
  const { CalendrierSyncService } = load(B + 'calendrier/calendrier-sync.service.ts', backendImports);
  const event = { date_iso:'2027-03-28', heure_debut:'00:00', duree_seance:1440, type_seance:'MATCH', label:'Test' };
  const service = new CalendrierSyncService({ query:async()=>[event] },{}, { isProduction:()=>true });
  const body = await service.eventBody(3,{ id:1,saison_id:5,timezone:'Europe/Paris' },[]);
  assert.deepEqual(body.start,{date:'2027-03-28'});
  assert.deepEqual(body.end,{date:'2027-03-29'});
  assert.equal(event.duree_seance,1440);
  event.heure_debut='14:30'; event.duree_seance=90;
  const timed = await service.eventBody(3,{ id:1,saison_id:5,timezone:'Europe/Paris' },[]);
  assert.equal(timed.start.dateTime,'2027-03-28T12:30:00.000Z');
  assert.equal(timed.end.dateTime,'2027-03-28T14:00:00.000Z');
  assert.ok(!fs.existsSync(path.join(root,'database/migrations/20261230_fix143_seance_journee_entiere.sql')));
  for(const file of ['seance/seance.entity.ts','seance/seance.dto.ts','calendrier/calendrier.service.ts']) assert.doesNotMatch(read(B+file),/journee_entiere/);
});
test('fin calculée pendant l’édition, sans implémentation editable; affichage conditionnel du quota et accès Ma séance', async () => {
  const { calculerHeureFin } = load('libs/shared/src/lib/seance.interface.ts', name => name.endsWith('corelistobject.interface') ? {corelistobject:class {}} : {});
  assert.equal(calculerHeureFin('14:00',90),'15:30');
  assert.equal(calculerHeureFin('23:30',90),'01:00');
  assert.equal(calculerHeureFin('',90),'');
  const session = read(F+'app/seance-editor/seance-editor.component.html');
  const course = read(F+'app/cours-editor/cours-editor.component.html');
  for(const s of [session,course]) assert.match(s, /\[value\]="heureFin" readonly/);
  assert.match(session, /\*ngIf="seance.essai_possible"[^>]*>\s*<label[^>]*>Places d’essai disponibles/);
  assert.match(session, /\[ngModel\]="journeeEntiere" \(ngModelChange\)="onAllDayChange\(\$event\)"/);
  const list = read(F+'app/seance-list/seance-list.component.html');
  assert.equal((list.match(/\(click\)="openMaSeance\(seance, \$event\)"/g)||[]).length,3);
  assert.doesNotMatch(read(F+'mapper/seance.mapper.ts'), /journee_entiere/);
  assert.doesNotMatch(read(F+'services/seance-api.service.ts'), /journee_entiere/);
});
test('Calendrier et Groupes conservent leurs actions métier avec composants et styles partagés', async () => {
  const { parseTemplate } = await import('@angular/compiler');
  for(const name of ['calendrier','groupe']) {
    const file = F+'app/'+name+'/'+name+'.component.html', html = read(file);
    assert.equal(parseTemplate(html,file).errors?.length || 0,0);
    assert.match(html, /<app-list-panel>/);
    assert.match(html, /class="[^"]*as-record-header/);
    assert.match(html, /as-action-add/);
    assert.match(html, /as-action-remove/);
    const component = read(file.replace('.html','.ts'));
    assert.match(component,/record-form\.css/);
    assert.match(component,/action-buttons\.css/);
  }
  const calendar = read(F+'app/calendrier/calendrier.component.html');
  for(const action of ['save()', 'synchroniser()', 'verifierWorker()', 'proposerAbonnement(', 'changerPublication()', 'importerReponses()']) assert.ok(calendar.includes(action),action);
  assert.match(calendar,/<app-group-picker/);
  const group = read(F+'app/groupe/groupe.component.html');
  for(const action of ['saveGroupe()', 'deleteGroupe(groupe)', 'addAdherent()', 'removeAdherent(adherent)']) assert.ok(group.includes(action),action);
  assert.match(group,/appCopyText/);
});

test('Journée entière dérivée des deux champs existants, sans faux positifs ni 24 h d’encadrement', () => {
  const { estJourneeEntiere, minutesEncadrementParDefaut } = schedule;
  for (const heure_debut of ['00:00','00:00:00','0:00','0:00:00']) {
    assert.equal(estJourneeEntiere({heure_debut,duree_seance:1440}),true);
    assert.equal(minutesEncadrementParDefaut({heure_debut,duree_seance:1440}),0);
  }
  for(const row of [{heure_debut:'00:00',duree_seance:90},{heure_debut:'01:00',duree_seance:1440},{heure_debut:'00:00:01',duree_seance:1440}]) {
    assert.equal(estJourneeEntiere(row),false);
    assert.equal(minutesEncadrementParDefaut(row),row.duree_seance);
  }
  assert.equal(estJourneeEntiere(undefined),false);
  assert.match(read(B+'seance_professeur/seance_professeur.service.ts'), /minutesEncadrementParDefaut\(seance\)/);
  assert.match(read(F+'app/cra-admin/cra-admin.component.ts'),/estJourneeEntiere\(session\) \? null/);
});
test('cocher et décocher journée entière ne nécessite aucun champ supplémentaire, restaure les horaires', () => {
  const { SeanceEditorComponent } = load(F+'app/seance-editor/seance-editor.component.ts', name => {
    if(name==='@angular/core')return {Component:decorator, Input:decorator, Output:decorator, ViewChild:decorator, EventEmitter:class{}};
    if(name==='@shared/index')return schedule;
    return {};
  });
  const e=new SeanceEditorComponent({}, {}, {}, {}, {}, {});
  e.vm={editSeance:{id:5,heure_debut:'14:00',duree_seance:90}};
  e.onDureeChange=()=>{};
  e.onAllDayChange(true);
  assert.deepEqual(e.seance,{id:5,heure_debut:'00:00',duree_seance:1440});
  assert.equal(e.journeeEntiere,true);
  e.onAllDayChange(false);
  assert.deepEqual(e.seance,{id:5,heure_debut:'14:00',duree_seance:90});
  e.vm={editSeance:{id:9,heure_debut:'00:00:00',duree_seance:1440}};
  assert.equal(e.journeeEntiere,true);
  e.onAllDayChange(false);
  assert.equal(e.journeeEntiere,false);
  assert.equal(e.seance.duree_seance,60);
});
