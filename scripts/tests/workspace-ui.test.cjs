const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const root=path.resolve(__dirname,'../..');
const front='apps/assolutions-front/src/';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const component=(name,extension)=>read(front+'app/'+name+'/'+name+'.component.'+extension);
const screens=['menu','login','mon-compte','cra','cra-admin'];

test('workspace screens compile as Angular templates and explicitly share styles and semantic actions',async()=>{
  const {parseTemplate}=await import('@angular/compiler');
  for(const name of screens){
    const html=component(name,'html');
    const parsed=parseTemplate(html,name+'.html');
    assert.equal(parsed.errors?.length||0,0,parsed.errors?.map(String).join('\n'));
    assert.match(html,/class="[^"]*\bas-space\b/);
    const source=component(name,'ts');
    assert.match(source,/\.\.\/\.\.\/workspace-ui\.css/);
    assert.match(source,/\.\.\/\.\.\/action-buttons\.css/);
  }
  const styles=read(front+'workspace-ui.css');
  assert.match(styles,/var\(--as-brand/);
  assert.match(styles,/font-size: 16px/);
  assert.match(styles,/color-scheme: dark/);
});

test('menu filter controls precede scrollable rows; all attendance, trial, contact and navigation operations remain present',()=>{
  const html=component('menu','html');
  assert.ok(html.indexOf('class="menu-filters"')<html.indexOf('#scrollableContent'));
  for(const action of ['AfficherProfil(personne)','toggleContactClub()','envoyerContactClub()','demanderEssai(ms, rider)','MAJInscription(ms, rider, null)','MAJInscription(ms, rider, true)','MAJInscription(ms, rider, false)','VoirMaSeance(ms.seance)','MAJInscriptionAffichee(rider, true)','MAJInscriptionAffichee(rider, false)','ReinitFiltre(rider)']){
    assert.ok(html.includes('(click)="'+action+'"'),action);
  }
  assert.equal((html.match(/\(click\)="VoirMaSeance\(ms.seance\)"/g)||[]).length,2);
  assert.equal((html.match(/type="date"/g)||[]).length,2);
});

test('login preserves every authentication route, mode, native input and legal footer inside the scrolling shell',()=>{
  const html=component('login','html');
  for(const action of ['Login()','retryStoredSession()','ValiderNouveauMotDePasse()','ReinitMDP()','ConnectToProject()','LogOut()','goCreateAccount()','togglePassword()']){
    assert.ok(html.includes('(click)="'+action+'"'),action);
  }
  assert.match(html,/autocomplete="username"/);
  assert.match(html,/autocomplete="current-password"/);
  assert.match(html,/\[routerLink\]="\['\/projets-publics'\]"/);
  assert.match(html,/class="login-legal"/);
  assert.match(component('login','css'),/overflow:auto/);
});

test('account actions and CRA workflow stay reachable; line tables share responsive labels and native dates',()=>{
  const account=component('mon-compte','html');
  for(const action of ['addPersonne()','editPersonne(personne)','deletePersonne(personne)','enterProject(project)','joinPublicProject(project)','joinWithToken()','reinitPassword()']){
    assert.ok(account.includes('(click)="'+action+'"'),action);
  }
  assert.match(account,/\[routerLink\]="\['\/cra'\]"/);
  for(const [name,actions] of [['cra',['selectMonth(m)','saveLine(l)','remove(l.id)','addSession()','add()','validate()','depositInvoice()','confirmWithoutInvoice()']],['cra-admin',['open(r)','startEdit()','cancelEdit()','removeDraft(l.id)','addSession()','addManual()','saveDraft()','bill()','returnForCorrection()','validate()']]]){
    const html=component(name,'html');
    for(const action of actions)assert.ok(html.includes('(click)="'+action+'"'),action);
    assert.match(html,/data-label="Montant"/);
    assert.match(html,/type="date"/);
    assert.match(component(name,'ts'),/\.\.\/\.\.\/cra-ui\.css/);
  }
  assert.match(read(front+'cra-ui.css'),/content:attr\(data-label\)/);
});

test('CRA admin search is accent-insensitive and status filtering does not mutate rows',()=>{
  const source=component('cra-admin','ts');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true}}).outputText;
  const mod={exports:{}};
  const requireStub=name=>name==='@angular/core'?{Component:()=>()=>{}}:{};
  new Function('module','exports','require',js)(mod,mod.exports,requireStub);
  const c=new mod.exports.CraAdminComponent({});
  c.rows=[{id:1,professeur:'Élodie Martin',statut:'SOUMIS'},{id:2,professeur:'Martin Paul',statut:'BROUILLON'}];
  c.search='martin elodie';assert.deepEqual(c.filteredRows.map(r=>r.id),[1]);
  c.search='martin';c.statusFilter='BROUILLON';assert.deepEqual(c.filteredRows.map(r=>r.id),[2]);
  assert.equal(c.rows.length,2);
});
