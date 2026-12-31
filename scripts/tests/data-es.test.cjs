const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const mod = {exports:{}};
new Function('module','exports',ts.transpileModule(read('libs/shared/src/lib/data-es.ts'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {normalizeDataEsRecord,isDataEsId,dataEsName,dataEsAddress,dataEsSearchUrl,dataEsRecordUrl,searchDataEs,getDataEsEquipment,groupDataEsResults} = mod.exports;
const id = 'E002I940410031';
const source = {equip_numero:id,inst_numero:'I940410031',equip_nom:'Gymnase',inst_nom:'Halle Venise Gosnat',new_name:'Ivry-sur-Seine',inst_cp:'94200',inst_adresse:'Rue Exemple',equip_coordonnees:{lat:48.8,lon:2.4},equip_surf:'800',equip_haut:7,equip_vest_sport:7,equip_douche:'Non',equip_sanit:'Oui',equip_trib_nb:0,equip_long:'',equip_maj_date:'2025-03-31',aps_name:['Roller','Roller'],declarant_email:'no@example.com'};
const signal = new AbortController().signal;
test('Normalize only public sports fields, keep zero and false distinct from missing',()=>{
 const item=normalizeDataEsRecord(source,new Date('2026-12-31T12:00:00Z'));
 assert.equal(item.equipment_id,id); assert.equal(item.area_m2,800); assert.equal(item.seats,0); assert.equal(item.showers,false);
 assert.equal(item.toilets,true); assert.equal(item.length_m,null); assert.equal(item.free_access,null); assert.deepEqual(item.activities,['Roller']);
 assert.equal(item.updated_at,'2025-03-31'); assert.equal(item.retrieved_at,'2026-12-31T12:00:00.000Z');
 assert.ok(!JSON.stringify(item).includes('no@example.com')); assert.equal(dataEsName(item),'Gymnase – Halle Venise Gosnat');
 assert.equal(dataEsAddress(item),'Rue Exemple, 94200 Ivry-sur-Seine, France');
 assert.deepEqual(normalizeDataEsRecord({...source,equip_coordonnees:{lat:-21,lon:55}}).coordinates,{lat:-21,lon:55});
 assert.equal(normalizeDataEsRecord({...source,equip_coordonnees:{lat:999,lon:55}}).coordinates,null);
 assert.equal(normalizeDataEsRecord({...source,equip_numero:'arbitrary'}),null);
});
test('Use only the official fixed API, safe query filters, bounded paging and validated identifiers',()=>{
 assert.equal(isDataEsId(id),true); assert.equal(isDataEsId('https://bad.example'),false);
 assert.throws(()=>dataEsRecordUrl('bad'),/DATA_ES_ID_INVALID/);
 assert.equal(dataEsSearchUrl('ab',''),null);
 const url=dataEsSearchUrl('Gosnat") OR 1=1','94200',99999);
 assert.equal(url.origin,'https://equipements.sports.gouv.fr'); assert.equal(url.searchParams.get('offset'),'1000');
 assert.equal(url.searchParams.get('limit'),'20'); assert.match(url.searchParams.get('where'),/inst_cp="94200"/);
 assert.ok(!url.searchParams.get('where').includes('1=1')); assert.ok(!url.searchParams.get('select').includes('declarant'));
 assert.equal(dataEsRecordUrl(id).searchParams.get('where'),'equip_numero="'+id+'"');
});
test('Search, exact ID lookup, malformed payload and unavailable API',async()=>{
 const fetcher=async (url,options)=>{assert.match(url,/^https:\/\/equipements\.sports\.gouv\.fr\//);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.signal,signal);return {ok:true,json:async()=>({total_count:42,results:[source,{}]})}};
 const page=await searchDataEs('Gosnat','Ivry',20,signal,fetcher);
 assert.equal(page.total,42);assert.equal(page.offset,20);assert.equal(page.items.length,1);
 assert.equal((await getDataEsEquipment(id,signal,fetcher)).equipment_id,id);
 assert.equal(await getDataEsEquipment('E002I940410011',signal,fetcher),null);
 await assert.rejects(searchDataEs('Gosnat','',0,signal,async()=>({ok:false})),/DATA_ES_UNAVAILABLE/);
 await assert.rejects(searchDataEs('Gosnat','',0,signal,async()=>({ok:true,json:async()=>({bad:null})})),/DATA_ES_UNAVAILABLE/);
});
test('Migration is additive and uniqueness is scoped to the project',()=>{
 const sql=read('database/migrations/20261231_fix149_data_es.sql');
 assert.match(sql,/ALTER TABLE public\.lieu ADD COLUMN IF NOT EXISTS data_es_id varchar\(32\)/);
 assert.match(sql,/ADD COLUMN IF NOT EXISTS data_es jsonb/);
 assert.match(sql,/ON public\.lieu\(project_id, data_es_id\) WHERE data_es_id IS NOT NULL/);
 assert.doesNotMatch(sql,/\b(DROP|DELETE|TRUNCATE|UPDATE)\b/i);
});
test('Backend validates and resolves links, refreshes snapshot only; clients cannot write metadata',()=>{
 const prefix='apps/assolutions-back/src/lieu/';
 const service=read(prefix+'lieu.service.ts'),dto=read(prefix+'lieu.dto.ts');
 assert.match(service,/resolveDataEsReference\(data_es_id\)/);
 assert.match(service,/data_es_id !== undefined/);
 assert.match(service,/repo\.update\(\{ id, project_id: projectId, data_es_id: item.data_es_id \}, \{ data_es, date_maj: new Date\(\) \}\)/);
 assert.match(service,/uq_lieu_project_data_es_id/);assert.doesNotMatch(dto,/data_es\s*[?:]/);
 const onboarding=read('apps/assolutions-back/src/onboarding/onboarding.service.ts');
 assert.ok(onboarding.indexOf('resolveDataEsReference(')<onboarding.indexOf('this.dataSource.transaction'));
});
test('All Data ES UI messages have English translations',()=>{
 const front='apps/assolutions-front/src/', translations=JSON.parse(read(front+'locale/en/translations-27.json'));
 for(const name of ['app/component/data-es-picker/data-es-picker.component.ts','app/component/data-es-picker/data-es-picker.component.html','app/lieu/lieu.component.ts','app/lieu/lieu.component.html','app/public-landing/public-landing.component.ts','app/public-landing/public-landing.component.html']){
  for(const [,key] of read(front+name).matchAll(/@@(dataes149\.[A-Za-z0-9]+)/g)) assert.ok(translations[key],'Missing '+key);
 }
});

test('Search multiple words across the installation and equipment and recognize local hall terminology',()=>{
 const combined=dataEsSearchUrl('Gosnat gymnase','Ivry-sur-Seine').searchParams.get('where');
 assert.match(combined,/search\(inst_nom,"Gosnat"\)/);
 assert.match(combined,/ AND \(search\(inst_nom,"gymnase"\)/);
 assert.match(combined,/search\(equip_type_name,"gymnase"\)/);
 assert.match(dataEsSearchUrl('Halle Venise Gosnat','94200').searchParams.get('where'),/search\(equip_type_name,"gymnase"\)/);
 assert.match(dataEsSearchUrl(id.toLowerCase(),'').searchParams.get('where'),/equip_numero="E002I940410031"/);
 assert.equal(dataEsSearchUrl('les',''),null);
});
test('Group official Gosnat equipment without losing results; local hall name ranks the gym first',()=>{
 const facility={...source,inst_nom:'COMPLEXE SPORTIF VENISE GOSNAT'};
 const tennis=Array.from({length:9},(_,i)=>normalizeDataEsRecord({...facility,equip_numero:'E'+String(10+i).padStart(3,'0')+'I940410031',equip_nom:'COURTS DE TENNIS '+i,equip_type_name:'Court de tennis'}));
 const gym=normalizeDataEsRecord({...facility,equip_nom:'GYMNASE',equip_type_name:'Salle multisports (gymnase)'});
 const groups=groupDataEsResults([...tennis,gym],'Gosnat','Halle Venise Gosnat');
 assert.equal(groups.length,1); assert.equal(groups[0].name,facility.inst_nom);
 assert.equal(groups[0].items.length,10); assert.equal(groups[0].items[0].equipment_id,id);
 assert.equal(groupDataEsResults([...tennis,gym],'Gosnat gymnase')[0].items[0].equipment_id,id);
 assert.equal(new Set(groups[0].items.map(x=>x.equipment_id)).size,10);
});
test('Venue results remain in normal flow; both venue editors receive their local name',()=>{
 const front='apps/assolutions-front/src/app/';
 const picker=read(front+'component/data-es-picker/data-es-picker.component.html');
 const pickerCss=read(front+'component/data-es-picker/data-es-picker.component.css');
 const lieuCss=read(front+'lieu/lieu.component.css');
 assert.match(picker,/let group of groups/); assert.match(picker,/group.name/); assert.match(picker,/item.equipment_id/);
 assert.doesNotMatch(pickerCss,/\.data-es-results\{[^}]*max-height/);
 assert.match(lieuCss,/grid-auto-rows:\s*max-content/);
 assert.match(read(front+'lieu/lieu.component.html'),/\[preferredName\]="Item.nom"/);
 assert.match(read(front+'public-landing/public-landing.component.html'),/\[preferredName\]="venue.name"/);
});
test('Existing project address lookup is enabled by French project language and optional French country; manual fields remain',()=>{
 const front='apps/assolutions-front/src/app/admin-project/admin-project.component.';
 const component=read(front+'ts'), html=read(front+'html');
 assert.match(component,/isFrenchProjectLanguage\(this.projectDraft.lang\)/);
 assert.match(component,/isFrenchCountry\(country\)/);
 assert.match(component,/searchFrenchAddresses\(value, controller.signal\)/);
 assert.match(component,/Street: item.street, PostCode: item.postCode, City: item.city, Country: 'France'/);
 assert.match(component,/ngOnDestroy\(\): void \{ this.clearProjectAddressLookup\(\); \}/);
 assert.match(html,/searchProjectAddress\(\$event\)/); assert.match(html,/chooseProjectAddress\(item\)/);
 for(const field of ['PostCode','City','Country']) assert.ok(html.includes('[(ngModel)]="projectDraft.adresse.'+field+'"'));
});
