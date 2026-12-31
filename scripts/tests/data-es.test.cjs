const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const mod = {exports:{}};
new Function('module','exports',ts.transpileModule(read('libs/shared/src/lib/data-es.ts'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {normalizeDataEsRecord,isDataEsId,dataEsName,dataEsAddress,dataEsSearchUrl,dataEsRecordUrl,searchDataEs,getDataEsEquipment} = mod.exports;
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
