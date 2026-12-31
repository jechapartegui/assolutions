const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const front = 'apps/assolutions-front/src/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const mod = { exports: {} };
new Function('module','exports',ts.transpileModule(read(front+'app/public-landing/onboarding-feedback.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const { onboardingIssues, onboardingServerIssues } = mod.exports;
// Synthetic input only: never store login credentials in a test fixture.
const fixturePassword = length => 'x'.repeat(length - 1) + String(1);
function valid() {
  return {clubName:'Club Roller',activity:'Roller',clubEmail:'club@example.fr',adminEmail:'admin@example.fr',sameEmail:true,phone:'',
    password:fixturePassword(10),passwordConfirm:fixturePassword(10),couleur:'#087c72',hasAddress:false,
    address:{Street:'',PostCode:'',City:'',Country:'France'},seasonEnabled:false,
    season:{name:'',start:'',end:''},venueEnabled:false,venue:{name:'',address:''}};
}
test('Public creation identifies each missing field rather than disabling the submit silently',()=>{
  assert.deepEqual(onboardingIssues({...valid(), clubName:' ',activity:'',clubEmail:'oops',password:fixturePassword(4),passwordConfirm:''}),
    {name:'required',activity:'required',clubEmail:'email',password:'password',confirm:'required'});
  assert.deepEqual(onboardingIssues(valid()),{});
  assert.deepEqual(onboardingIssues({...valid(),sameEmail:false,adminEmail:'bad',passwordConfirm:fixturePassword(11)}),{adminEmail:'email',confirm:'mismatch'});
});
test('Optional sections are only validated if enabled; dates, address and passwords remain strict',()=>{
  assert.deepEqual(onboardingIssues({...valid(),hasAddress:true,address:{Street:'Rue',PostCode:'123',City:'',Country:'France'},seasonEnabled:true,
    season:{name:'2027',start:'2027-02-29',end:'2027-03-01'},venueEnabled:true,venue:{name:'Gymnase',address:''}}),
    {postal:'postal',city:'required',start:'date',venueAddress:'required'});
  assert.deepEqual(onboardingIssues({...valid(),seasonEnabled:true,season:{name:'2028',start:'2028-03-01',end:'2028-02-29'}}),{end:'period'});
  assert.deepEqual(onboardingIssues({...valid(),seasonEnabled:true,season:{name:'2028',start:'2028-02-29',end:'2028-02-29'},hasAddress:true,address:{Street:'Street',City:'London',Country:'GB'}}),{});
  assert.deepEqual(onboardingIssues({...valid(),password:fixturePassword(129),passwordConfirm:fixturePassword(129)}),{password:'password'});
});
test('Known API errors map to the right fields without leaking technical text',()=>{
  assert.deepEqual(onboardingServerIssues('ACCOUNT_ALREADY_EXISTS',null,true),{clubEmail:'duplicate'});
  assert.deepEqual(onboardingServerIssues('ACCOUNT_ALREADY_EXISTS',null,false),{adminEmail:'duplicate'});
  assert.deepEqual(onboardingServerIssues('BAD_REQUEST',{message:['club_email must be an email','season.end must be a valid ISO date','adresse.City must not be empty','secret internal failure']},false),
    {clubEmail:'rejected',end:'rejected',city:'rejected'});
  assert.deepEqual(onboardingServerIssues('SERVER_ERROR',{message:'SQL failed'},false),{});
  assert.deepEqual(onboardingServerIssues('DATA_ES_ID_INVALID',null,false),{venueName:'equipment'});
});
test('Public fields expose accessible messages and invalid submissions stay local',()=>{
  const html=read(front+'app/public-landing/public-landing.component.html');
  const source=read(front+'app/public-landing/public-landing.component.ts');
  assert.match(html,/type="submit"[^>]*\[disabled\]="loading"/);
  assert.match(html,/role="alert"/);
  assert.match(source,/if \(this.invalidFields.length\) \{\s*this.focusField\(this.invalidFields\[0\]\);\s*return;/);
  for(const field of ['name','activity','clubEmail','phone','street','postal','city','country','adminEmail','password','confirm','seasonName','firstGroup','start','end','venueName','venueAddress','color','lang']){
    assert.ok(html.includes('id="'+field+'-error"'),field);
    assert.ok(html.includes("'"+field+"-error' : null"),field);
  }
});
test('Feedback translations exist and modified templates parse as Angular templates', async()=>{
  const {parseTemplate}=await import('@angular/compiler');
  const catalog=JSON.parse(read(front+'locale/en/translations-28.json'));
  for(const component of ['public-landing','creer-compte','login','cours-editor','seance-editor','adherent/detail/adherent-editor','saison','lieu','groupe','custom-notification']){
    const base=component.includes('/') ? 'app/'+component : 'app/'+component+'/'+component;
    const html=read(front+base+'.component.html');
    const source=read(front+base+'.component.ts');
    const result=parseTemplate(html,component);
    assert.equal(result.errors?.length||0,0,result.errors?.map(String).join('\n'));
    for(const [,id] of (html+source).matchAll(/@@(feedback150\.[A-Za-z0-9]+)/g)) assert.ok(catalog[id],id);
  }
});
