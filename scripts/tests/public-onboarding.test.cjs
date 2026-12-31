const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function loadTs(file) {
  try {
    const ts = require('typescript');
    const mod = { exports: {} };
    const compiled = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    new Function('module', 'exports', 'require', compiled.outputText)(mod, mod.exports, spec => spec.startsWith('.') ? loadTs(path.join(path.dirname(file), spec + '.ts')) : require(spec));
    return mod.exports;
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return require(path.join(root, file));
  }
}
const { normalizeBootstrapOptions, suggestedSeason, projectAccent, isFrenchCountry } = loadTs('libs/shared/src/lib/onboarding-plan.ts');
const front = 'apps/assolutions-front/src/';
const back = 'apps/assolutions-back/src/';
test('Legacy bootstrap defaults preserve private setup without optional objects', () => {
  assert.deepEqual(normalizeBootstrapOptions({}), { lang: 'fr', couleur: '#087c72', adresse: null, season: null, venue: null });
});
test('Normalize explicitly requested identity, season, first group and venue', () => {
  assert.deepEqual(normalizeBootstrapOptions({ lang: 'en', couleur: '#123ABC',
    adresse: { Street: ' 1 rue Exemple ', PostCode: '94200', City: ' Ivry ', Country: 'France' },
    season: { name: '2026-2027', start: '2026-09-01', end: '2027-08-31', group_name: ' Débutants ' },
    venue: { name: ' Gymnase ', address: ' 2 rue Exemple ' } }), {
    lang: 'en', couleur: '#123abc', adresse: { Street:'1 rue Exemple', PostCode:'94200', City:'Ivry', Country:'France' },
    season: { name:'2026-2027', start:'2026-09-01', end:'2027-08-31', group_name:'Débutants' },
    venue: { name:'Gymnase', address:'2 rue Exemple' }
  });
});
test('Reject unsafe color, language, incomplete French address, invalid date and invalid venue', () => {
  for (const [options, error] of [
    [{ lang:'de' }, 'LANGUAGE'], [{ couleur:'url(example)' }, 'COLOR'],
    [{ adresse:{ Street:'street', City:'city', Country:'FR', PostCode:'abcd' } }, 'ADDRESS'],
    [{ adresse:{ Street:'', City:'city', Country:'GB' } }, 'ADDRESS'],
    [{ season:{ name:'2027', start:'2027-02-29', end:'2027-03-01' } }, 'SEASON'],
    [{ season:{ name:'2027', start:'2027-12-01', end:'2027-01-01' } }, 'SEASON'],
    [{ venue:{ name:'gym', address:' ' } }, 'VENUE']
  ]) assert.throws(() => normalizeBootstrapOptions(options), new RegExp('ONBOARDING_' + error + '_INVALID'));
  assert.equal(normalizeBootstrapOptions({ season:{ name:'2028', start:'2028-02-29', end:'2028-02-29' } }).season.group_name, null);
  assert.equal(normalizeBootstrapOptions({ adresse:{ Street:'Street', City:'London', Country:'GB' } }).adresse.PostCode, '');
});
test('Season suggestion is September-August; color fallback is safe', () => {
  assert.deepEqual(suggestedSeason(new Date(2027, 0, 1)), { name:'2026-2027', start:'2026-09-01', end:'2027-08-31', group_name:'' });
  assert.equal(suggestedSeason(new Date(2027, 8, 1)).name,'2027-2028');
  assert.equal(projectAccent('lightgreen'),'#087c72');
  assert.equal(projectAccent('#123ABC'),'#123abc');
  assert.equal(isFrenchCountry(' FR '),true);
  assert.equal(isFrenchCountry('Belgique'),false);
});
test('Server uses existing tables and one transaction, keeps activation and registration protections', () => {
  const src = read(back + 'onboarding/onboarding.service.ts');
  const transaction = src.slice(src.indexOf('this.dataSource.transaction'), src.indexOf('const activationUrl'));
  for (const entity of ['CompteEntity','ProjectEntity','LoginProjectEntity','MailProjectEntity','SaisonEntity','GroupesEntity','LieuEntity']) assert.ok(transaction.includes(entity));
  assert.match(transaction,/inscriptions_ouvertes:\s*false/);
  assert.match(transaction,/public:\s*false/);
  assert.match(transaction,/actif:\s*false/);
  assert.match(transaction,/paiement_mode:\s*'MANUEL'/);
  assert.match(src,/ONBOARDING_PUBLIC_ENABLED/);
  assert.match(src,/normalizeBootstrapOptions\(dto\)/);
  assert.match(src,/defaultMailProject\(options.lang\)/);
});
test('Public screens use the shared semantic actions, explicit join route and translations', () => {
  const pages = ['public-landing','projets-publics','creer-compte'];
  const translations = JSON.parse(read(front + 'locale/en/translations-26.json'));
  for (const page of pages) {
    const html = read(front + 'app/' + page + '/' + page + '.component.html');
    const ts = read(front + 'app/' + page + '/' + page + '.component.ts');
    assert.match(html,/public-workspace as-space/);
    assert.match(html,/as-action-add/);
    for (const [,id] of (html + ts).matchAll(/@@(public147\.[A-Za-z0-9]+)/g)) assert.ok(translations[id], 'Missing English translation ' + id);
  }
  assert.match(read(front + 'app/projets-publics/projets-publics.component.html'), /project_id: project.id/);
  const ts = read(front + 'app/public-landing/public-landing.component.ts');
  assert.match(ts,/searchFrenchAddresses\(value, controller.signal\)/);
  assert.match(ts,/this\.seasonEnabled \? this\.season : undefined/);
  assert.match(ts,/this\.venueEnabled \? this\.venue : undefined/);
});

test('English and French default mail templates use exactly the same placeholders', () => {
  const { defaultMailProject } = loadTs(back + 'mail_project/default-mail-project.ts');
  const fr = defaultMailProject();
  const en = defaultMailProject('en');
  assert.deepEqual(Object.keys(en), Object.keys(fr));
  const placeholders = value => [...value.matchAll(/\{\{[A-Z_]+\}\}/g)].map(match=>match[0]).sort();
  for (const key of Object.keys(fr)) assert.deepEqual(placeholders(en[key]), placeholders(fr[key]));
  assert.match(en.mail_bienvenue,/Welcome|Your registration/);
  assert.match(fr.mail_bienvenue,/Votre inscription/);
});

test('Public onboarding and account screens load on demand without raising initial bundle limit', () => {
  const routes = read(front + 'app/app-routing.module.ts');
  const app = read(front + 'app/app.module.ts');
  for (const component of ['PublicLandingComponent','CreerCompteComponent','MonCompteComponent']) {
    assert.match(routes,new RegExp('loadComponent: .*m\\.' + component));
    assert.ok(!app.includes(component));
  }
});
