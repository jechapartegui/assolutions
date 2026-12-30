const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const front = 'apps/assolutions-front/src/';
const back = 'apps/assolutions-back/src/lien_groupe/';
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
const dates = load('libs/shared/src/lib/date-input.ts', () => ({}));
const angular = { Component: decorator, Input: decorator, Output: decorator, EventEmitter: Emitter, Directive: decorator, HostListener: decorator };
const frontend = name => name === '@angular/core' ? angular : name === '@shared/index' ? {...dates, calculerHeureFin: () => '15:30'} : {};
const { GroupPickerComponent } = load(front + 'app/component/group-picker/group-picker.component.ts', frontend);
const group = (id, nom, saison_id=10) => ({ id, nom, saison_id });
test('shared picker is controlled, excludes chosen groups and keeps changes local until caller acts', () => {
  const p = new GroupPickerComponent();
  p.groups = [group(1,'Initiation')]; p.options = [group(1,'Initiation'), group(2,'Confirmés')];
  p.selectedId = 1; p.add(); assert.equal(p.groupsChange.value, undefined);
  p.selectedId = 2; p.add();
  assert.deepEqual(p.groups.map(g => g.id), [1]);
  assert.deepEqual(p.groupsChange.value.map(g => g.id), [1,2]);
  p.groups = p.groupsChange.value;
  p.remove(1); assert.deepEqual(p.groupsChange.value.map(g => g.id), [2]);
  p.disabled = true; const before = p.groupsChange.value; p.remove(2); assert.equal(p.groupsChange.value,before);
});

for (const name of ['cours','seance']) {
  const session = name === 'seance';
  const component = session ? 'SeanceListComponent' : 'CoursListComponent';
  const { [component]: List } = load(front + 'app/' + name + '-list/' + name + '-list.component.ts', frontend);
  function fixture() {
    const calls = [];
    let fail = false;
    const api = { async updatePlanningGroupes(...args) { calls.push(['api',...args]); if (fail) throw new Error('conflict'); return [group(2,'Confirmés')]; } };
    const store = { applyGroupUpdate(...args) { calls.push(['store',...args]); } };
    const e = session ? new List(store, {}, {}, {}, {}, api) : new List(store, {}, api);
    const item = {id: 5, nom: 'École Débutants', saison_id:10, groupes:[group(1,'Initiation')], date_seance:'2027-01-03', statut:'prévue', type_seance:'MATCH', lieu_nom:'Salle A', lieu_id:1, jour_semaine:'dimanche', prof_principal_id:2};
    e.isAdmin=true;
    e.vm={ list:[item], activeSaison:{id:10,active:true}, refs:{listeGroupe:[group(1,'Initiation'),group(2,'Confirmés'),group(3,'Ancien',9)]}, filter:{}, multiSelectMode:false, action:'' };
    return {e,item,calls,fail:()=>{fail=true;}};
  }
  test(name + ': separate group draft, scope/rights and save failure', async () => {
    const {e,item,calls,fail}=fixture();
    e.isAdmin=false; e.beginGroupEdit(item); assert.equal(e.groupDraft,null);
    e.isAdmin=true; e.vm.activeSaison.active=false; e.beginGroupEdit(item); assert.equal(e.groupDraft,null);
    e.vm.activeSaison.active=true; e.vm.multiSelectMode=true; e.beginGroupEdit(item); assert.equal(e.groupDraft,null);
    e.vm.multiSelectMode=false; e.beginGroupEdit(item);
    assert.deepEqual(e.groupOptions.map(g=>g.id),[1,2]);
    e.groupDraft.groups = [group(2,'Confirmés')];
    assert.deepEqual(item.groupes.map(g=>g.id),[1]);
    await e.saveGroupEdit();
    assert.deepEqual(calls[0],['api',session?'séance':'cours',5,10,[2],[1]]);
    assert.deepEqual(calls[1],['store',5,10,[group(2,'Confirmés')]]);
    assert.equal(e.groupDraft,null);
    e.beginGroupEdit(item); fail(); await e.saveGroupEdit(); assert.equal(e.groupError,'conflict'); assert.ok(e.groupDraft);
    e.cancelGroupEdit(); assert.equal(e.groupDraft,null);
  });
  test(name + ': search with accents and exact groups, original date/type filters retained', () => {
    const {e}=fixture();
    const filtered = () => session ? e.getFilteredSeances() : e.getFilteredCours();
    e.vm.filter.filter_nom='debutants ecole'; assert.equal(filtered().length,1);
    e.vm.filter.filter_groupe='Init'; assert.equal(filtered().length,0);
    e.vm.filter.filter_groupe='Initiation'; assert.equal(filtered().length,1);
    if(session) {
      e.vm.filter.filter_type='SORTIE'; assert.equal(filtered().length,0); e.vm.filter.filter_type='MATCH';
      e.vm.filter.filter_date_apres='2027-01-04'; assert.equal(filtered().length,0);
      e.vm.filter.filter_date_apres='2027-01-03'; e.vm.filter.filter_date_avant='2027-01-03'; assert.equal(filtered().length,1);
    } else {e.vm.filter.filter_jour='lundi';assert.equal(filtered().length,0);}
  });
}

const Group=class{},Season=class{},Course=class{},Session=class{},Link=class{};
class ForbiddenException extends Error {}
class ConflictException extends Error {}
class BadRequestException extends Error {}
const { LienGroupeService } = load(back+'lien_groupe.service.ts', name => {
  if(name==='@nestjs/common') return { Injectable:decorator, ForbiddenException, ConflictException, BadRequestException };
  if(name==='@nestjs/typeorm') return {InjectRepository:decorator};
  if(name==='typeorm') return {In:ids=>ids};
  if(name.endsWith('/saison.entity')) return {SaisonEntity:Season};
  if(name.endsWith('/cours.entity')) return {CoursEntity:Course};
  if(name.endsWith('/seance.entity')) return {SeanceEntity:Session};
  if(name.endsWith('/groupes.entity')) return {GroupesEntity:Group};
  if(name.endsWith('lien_groupe.entity')) return {LienGroupeEntity:Link};
  return {};
});
function backend(){
  let records=[
    {id:1,object_id:5,object_type:'cours',groupe_id:1},
    {id:2,object_id:5,object_type:'séance',groupe_id:1},
    {id:3,object_id:6,object_type:'cours',groupe_id:1},
    {id:4,object_id:5,object_type:'rider',groupe_id:1},
    {id:5,object_id:5,object_type:'cours',groupe_id:3},
  ];
  let nextId=10,tx=0;
  const manager={
    async findOne(entity,{where,lock}){
      if(entity===Season){assert.equal(lock.mode,'pessimistic_read');return where.id===10&&where.active&&where.project_id===7?{id:10}:null;}
      assert.equal(lock.mode,'pessimistic_write');
      if(entity===Course) return where.id===5&&where.saison_id===10&&where.project_id===7?{id:5}:null;
      assert.equal(entity,Session);return where.seance_id===5&&where.saison_id===10?{seance_id:5}:null;
    },
    getRepository(entity){
      if(entity===Group)return{async find({where}){assert.equal(where.saison_id,10);return[group(1,'Initiation'),group(2,'Confirmés')];}};
      assert.equal(entity,Link);
      return {
        async find({where}){return records.filter(x=>x.object_id===where.object_id&&x.object_type===where.object_type&&where.groupe_id.includes(x.groupe_id));},
        async remove(rows){records=records.filter(r=>!rows.some(x=>x.id===r.id));},
        create(row){return row;},
        async save(rows){records.push(...rows.map(r=>({...r,id:nextId++})));},
      };
    },
  };
  return {service:new LienGroupeService({manager:{async transaction(fn){tx++;return fn(manager);}}},{},{}),records:()=>records,tx:()=>tx};
}
test('course group update only touches the selected course, not its sessions/other seasons; retries idempotent',async()=>{
  const f=backend();const dto={objectType:'cours',objectId:5,saisonId:10,groupeIds:[2,2],expectedGroupIds:[1]};
  const result=await f.service.updatePlanningGroupes(7,dto);
  assert.deepEqual(result,[{...group(2,'Confirmés'),project_id:7}]);
  assert.deepEqual(f.records().map(r=>r.id),[2,3,4,5,10]);
  await f.service.updatePlanningGroupes(7,dto);
  assert.deepEqual(f.records().map(r=>r.id),[2,3,4,5,10]);
  assert.equal(f.tx(),2);
});
test('session update keeps course links; wrong project/season/group and stale edits rejected before writing',async()=>{
  const f=backend();const dto={objectType:'séance',objectId:5,saisonId:10,groupeIds:[2],expectedGroupIds:[1]};
  const before=f.records().map(r=>({...r}));
  await assert.rejects(f.service.updatePlanningGroupes(8,dto),ForbiddenException);
  await assert.rejects(f.service.updatePlanningGroupes(7,{...dto,saisonId:9}),ForbiddenException);
  await assert.rejects(f.service.updatePlanningGroupes(7,{...dto,objectId:6}),ForbiddenException);
  await assert.rejects(f.service.updatePlanningGroupes(7,{...dto,groupeIds:[3]}),BadRequestException);
  await assert.rejects(f.service.updatePlanningGroupes(7,{...dto,expectedGroupIds:[]}),ConflictException);
  assert.deepEqual(f.records(),before);
  await f.service.updatePlanningGroupes(7,dto);
  assert.deepEqual(f.records().map(r=>r.id),[1,3,4,5,10]);
  assert.match(read(back+'lien_groupe.controller.ts'),/@UseGuards\(JwtAuthGuard, ProjectAdminGuard\)\s+@Post\('updatePlanningGroupes'\)/);
});

test('both lists and records parse, share styles and group picker, retain native dates and specific actions',async()=>{
  const {parseTemplate}=await import('@angular/compiler');
  for(const name of ['cours','seance']){
    const base=front+'app/'+name;
    for(const part of ['', '-list','-editor']){
      const file=base+part+'/'+name+part+'.component.html',html=read(file);
      assert.equal(parseTemplate(html,file).errors?.length||0,0,file);
      if(part==='-list'){
        assert.match(html,/<app-list-panel>/);
        assert.match(html,/<app-group-picker/);
        assert.match(html,/appCopyLieuAddress/);
        assert.match(html,/saveInline\(\)/);
        assert.match(html,/exportExcel\(\)/);
        assert.match(html,/exg-mobile-quick-list/);
        assert.match(read(file.replace('.html','.ts')),/'\.\.\/\.\.\/list-ui\.css'/);
      }
      if(part==='-editor'){
        assert.match(html,/as-record-save[^>]*|as-record-save\s/);
        assert.match(html,/\(click\)="save\(\)"/);
        assert.match(html,/<app-group-picker/);
        assert.match(html,/appCopyLieuAddress/);
        assert.match(read(file.replace('.html','.ts')),/'\.\.\/\.\.\/action-buttons\.css'/);
      }
    }
  }
  const course=read(front+'app/cours-editor/cours-editor.component.html');
  assert.match(course,/modifierSerie\(\)/);assert.match(course,/duplicateCours\(\)/);
  const session=read(front+'app/seance-editor/seance-editor.component.html');
  for(const action of ['copyWhatsappSurvey','openMaSeance','forcerGoogle','duplicateSeance']) assert.ok(session.includes(action+'()'));
  assert.ok(session.includes('seriesStart'));assert.ok(session.includes('seriesEnd'));
});

test('address copy uses the scoped venue API on a cache miss, not another project cache; contact copy stays local', async () => {
  const calls = [];
  const { CopyTextDirective } = load(front+'app/directives/copy-text.directive.ts', name => {
    if(name==='@angular/core') return angular;
    if(name.endsWith('error.service')) return {ErrorService:{instance:{
      emitChange(v){calls.push(['message',v]);}, OKMessage(s){return s;}, CreateError(a,b){return a+':'+b;}
    }}};
    if(name==='@shared/lib/lieu.interface') return {parseAdresse: v => ({raw:v})};
    return {};
  });
  const app = {selectedProject:()=>({id:7})};
  const refs = {getLieuxState:()=>({Liste:[]}),lieux:()=>({another:{Liste:[{id:2,adresse:{raw:'another project'}}]}})};
  const api = {async get(id){calls.push(['api',id]);return {project_id:7,adresse:'1 rue Exemple'};}};
  const d = new CopyTextDirective(app,refs,{}, {},api);
  d.copyToClipboard=async text=>{calls.push(['copy',text]);return true;};
  const event={stopPropagation(){},preventDefault(){}};
  d.appCopyLieuAddress=2;
  await d.copy(event);
  assert.deepEqual(calls.slice(0,2),[['api',2],['copy','1 rue Exemple']]);
  d.appCopyText='test@example.invalid';d.appCopyKind='contact';
  await d.copy(event);
  assert.equal(calls.filter(c=>c[0]==='api').length,1);
  assert.ok(calls.some(c=>c[0]==='copy'&&c[1]==='test@example.invalid'));
});
