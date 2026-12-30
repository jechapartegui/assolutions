const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..');
const front='apps/assolutions-front/src/';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

function loadNavigation() {
  const source=read(front+'app/app-navigation.ts');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};
  const localize=(parts,...args)=>parts.reduce((s,p,i)=>s+(i?args[i-1]:'')+p,'');
  new Function('module','exports','$localize',js)(mod,mod.exports,localize);
  return mod.exports;
}

test('admin desktop and mobile share all existing navigation routes, financial views and issue reporting',()=>{
  const {ADMIN_NAVIGATION,LEGACY_ADMIN_ROUTES,PROFESSOR_NAVIGATION,MEMBER_REGISTRATION}=loadNavigation();
  const links=ADMIN_NAVIGATION.flatMap(g=>g.links);
  const routes=read(front+'app/app-routing.module.ts');
  for(const link of [...links,...PROFESSOR_NAVIGATION,MEMBER_REGISTRATION]) {
    assert.ok(routes.includes("path: '"+link.path.slice(1)+"'"),link.path);
  }
  assert.equal(ADMIN_NAVIGATION.length,6);
  assert.equal(new Set(ADMIN_NAVIGATION.map(g=>g.id)).size,6);
  assert.deepEqual(links.filter(l=>l.path==='/comptabilite').map(l=>l.queryParams.vue),['DASHBOARD','BUDGET','FLUX']);
  assert.deepEqual(links.find(l=>l.path==='/operations').queryParams,{context:'LISTE'});
  assert.deepEqual(links.find(l=>l.path==='/menu-admin').queryParams,{signalerBug:1});
  assert.equal(LEGACY_ADMIN_ROUTES.size,15);
  for(const route of LEGACY_ADMIN_ROUTES) assert.ok(links.some(l=>l.path===route),route);
  for(const route of ['/super-admin','/menu-admin','/cra-admin','/adherent','/cours','/seance','/groupe','/calendrier','/saison','/lieu','/login','/mon-compte']) {
    assert.ok(!LEGACY_ADMIN_ROUTES.has(route),route+' must not be restyled');
  }
});

test('shell and admin dashboard templates compile, shared palette is route-scoped and date inputs remain native',async()=>{
  const {parseTemplate}=await import('@angular/compiler');
  for(const file of ['app/app.component.html','app/menu-admin/menu-admin.component.html','app/custom-button/custom-button.component.html']) {
    const parsed=parseTemplate(read(front+file),file);
    assert.equal(parsed.errors?.length||0,0,parsed.errors?.map(String).join('\n'));
  }
  const html=read(front+'app/app.component.html');
  assert.match(html,/\[class\.is-legacy-admin-route\]="!isPublic && store.isAdmin\(\) && isLegacyAdminRoute"/);
  assert.match(html,/\*ngIf="!isPublic/);
  assert.match(html,/app-mobile-more-trigger/);
  assert.match(html,/\[queryParams\]="link.queryParams \|\| null"/);
  assert.match(html,/aria-expanded/);
  assert.equal((html.match(/ngTemplateOutlet="navigationLinks; context: \{\$implicit: group.links\}"/g)||[]).length,2);
  assert.match(read(front+'app/app.component.ts'),/\/super-admin/);
  const css=read(front+'admin-workspace.css');
  assert.match(css,/\.is-admin-workspace\.is-legacy-admin-route > router-outlet \+ \*/);
  assert.match(css,/color-scheme: dark/);
  assert.match(css,/\[type=date\]/);
  assert.match(read(front+'final-ui-fixes.css'),/@import "\.\/admin-workspace.css"/);
  const actions=read(front+'action-buttons.css');
  for(const kind of ['add','remove','edit','neutral'])assert.ok(actions.includes('.is-admin-workspace.is-legacy-admin-route .button[data-admin-action="'+kind+'"]'));
  const buttons=read(front+'app/custom-button/custom-button.component.html');
  for(const [kind,key] of [['neutral','Retour'],['neutral','Annuler'],['add','Sauvegarder'],['remove','Supprimer'],['edit','Editer']]) {
    const button=buttons.split('\n').find(l=>l.includes('*ngSwitchCase="\''+key+'\'"'));
    assert.ok(button.includes('data-admin-action="'+kind+'"'),key);
  }
});
