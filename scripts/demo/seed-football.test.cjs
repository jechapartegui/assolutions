'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {cli, readEnv, parseUrl, validateTarget, seedBody, checkVerification, install} = require('./seed-football.cjs');
const seed = fs.readFileSync(path.join(__dirname, 'seed-us-ivry-football.sql'), 'utf8');
const verify = fs.readFileSync(path.join(__dirname, 'verify-us-ivry-football.sql'), 'utf8');
const PREPROD = 'dpg-d9of2p710e5c73f5tsi0-a.frankfurt-postgres.render.com';
const PROD = 'dpg-d20e87q4d50c73b1rde0-a.frankfurt-postgres.render.com';
const uri = (host, db, params = '') => `postgresql://test:fakepass@${host}:5432/${db}${params}`;
const env = {APP_ENV: 'local', DATABASE_URL: uri('localhost','assolutions-db','?schema=public'), DATABASE_PREPROD: uri(PREPROD,'assolutions_db_preprod','?sslmode=require'), DATABASE_PROD: uri(PROD,'assolutions','?sslmode=require')};
const verified = {comptes:'643', adherents:'1000', groupes:'40', cours:'80', entrainements:'2640', matchs:'880', evenements:'4', calendriers_non_locaux:'0', references_helloasso:'0', budgets:'1', projet_public:false, paiement_mode:'MANUEL', administrateur:'foot-demo.admin.0001@example.invalid'};
const options = {target:'local', dryRun:false};
const config = validateTarget('local',env);

test('la CLI choisit LOCAL et interdit la cible prod', () => {
  assert.deepEqual(cli([]), {target:'local',plan:false,dryRun:false});
  assert.equal(cli(['--target=preprod','--dry-run']).dryRun, true);
  assert.throws(() => cli(['--target=prod']), /interdite/);
  assert.throws(() => cli(['--target=production']), /interdite/);
  assert.throws(() => cli(['--plan','--dry-run']), /incompatibles/);
  assert.throws(() => cli(['--target=preprod','--target=local']), /dupliquée/);
});
test('LOCAL correspond à la connexion applicative locale sans SSL imposé', () => {
  assert.equal(config.database,'assolutions-db'); assert.equal(config.host,'localhost'); assert.equal(config.ssl,false);
  assert.equal(validateTarget('local',{...env,DATABASE_URL:uri('[::1]','assolutions_test')}).host,'::1');
  assert.equal(validateTarget('local',{...env,DATABASE_URL:uri('localhost','assolutions_db')}).database,'assolutions_db');
  assert.equal(validateTarget('local',{...env,DATABASE_URL:uri('localhost','assolution-db')}).database,'assolution-db');
  assert.throws(()=>validateTarget('local',{...env,DATABASE_URL:uri('remote.example.invalid','assolution-db')}),/loopback/);
  assert.match(seed,/base IN \('assolution-db','assolutions-db','assolutions_db'\)/);
});
test('une base locale distante, ambiguë ou de même nom que la prod est refusée', () => {
  assert.throws(() => validateTarget('local',{...env,DATABASE_URL:uri(PREPROD,'assolutions_db_preprod')}), /loopback/);
  assert.throws(() => validateTarget('local',{...env,DATABASE_URL:uri('localhost','assolutions')}), /PROD/);
  assert.throws(() => validateTarget('local',{...env,DATABASE_URL:uri('localhost','club')}), /ambigu/);
});
test('PREPROD connue est autorisée même avec NODE_ENV=production et APP_ENV=preprod', () => {
  const c=validateTarget('preprod',env,{NODE_ENV:'production',APP_ENV:'preprod'});
  assert.equal(c.database,'assolutions_db_preprod');assert.equal(c.ssl.rejectUnauthorized,true);
});
test('préprod inconnue requiert la confirmation db:setup et rejette une discordance', () => {
  const remote={...env,DATABASE_PREPROD:uri('new.example.invalid','assolutions_preprod')};
  assert.throws(()=>validateTarget('preprod',remote),/db:setup/);
  assert.throws(()=>validateTarget('preprod',{...remote,PREPROD_EXPECTED_DATABASE:'assolutions_preprod'}),/garde-fous/);
  assert.equal(validateTarget('preprod',{...remote,PREPROD_EXPECTED_HOST_FRAGMENT:'new.example.invalid',PREPROD_EXPECTED_DATABASE:'assolutions_preprod'}).host,'new.example.invalid');
  assert.throws(()=>validateTarget('preprod',{...remote,PREPROD_EXPECTED_HOST_FRAGMENT:'old.example.invalid',PREPROD_EXPECTED_DATABASE:'assolutions_preprod'}),/garde-fous/);
});
test('la production Render est bloquée même avec un nom de base et une confirmation nonprod', () => {
  const disguised={...env,DEMO_DATABASE_URL:uri(PROD,'assolutions_test'),DEMO_EXPECTED_HOST:PROD,DEMO_EXPECTED_DATABASE:'assolutions_test'};
  assert.throws(()=>validateTarget('nonprod',disguised),/PROD/);
  assert.throws(()=>validateTarget('preprod',{...env,DATABASE_PREPROD:env.DATABASE_PROD}),/PROD/);
  const prodDb={...env,DEMO_DATABASE_URL:uri('other.example.invalid','assolutions'),DEMO_EXPECTED_HOST:'other.example.invalid',DEMO_EXPECTED_DATABASE:'assolutions'};
  assert.throws(()=>validateTarget('nonprod',prodDb),/PROD/);
});
test('la configuration PROD personnalisée constitue une seconde liste noire', () => {
  const custom={...env,DATABASE_PROD:uri('other.example.invalid','another_test'),DEMO_DATABASE_URL:uri('other.example.invalid','assolutions_test'),DEMO_EXPECTED_HOST:'other.example.invalid',DEMO_EXPECTED_DATABASE:'assolutions_test'};
  assert.throws(()=>validateTarget('nonprod',custom),/DATABASE_PROD/);
  assert.throws(()=>validateTarget('nonprod',{...custom,DATABASE_PROD:env.DATABASE_PROD,PROD_EXPECTED_HOST_FRAGMENT:'other.example.invalid'}),/garde-fous PROD/);
});
test('environnement applicatif production refusé indépendamment de la connexion', () => {
  assert.throws(()=>validateTarget('local',env,{APP_ENV:'production'}),/interdite/);
  assert.throws(()=>validateTarget('local',{...env,APP_ENV_LABEL:'PROD'}),/interdite/);
  assert.throws(()=>validateTarget('local',env,{NODE_ENV:'production'}),/sans APP_ENV/);
});
test('autre recette autorisée seulement avec identités exactes et marqueur nonprod', () => {
  const other={...env,DEMO_DATABASE_URL:uri('test.example.invalid','assolutions_recette'),DEMO_EXPECTED_HOST:'test.example.invalid',DEMO_EXPECTED_DATABASE:'assolutions_recette'};
  assert.equal(validateTarget('nonprod',other).database,'assolutions_recette');
  assert.throws(()=>validateTarget('nonprod',{...other,DEMO_EXPECTED_HOST:'elsewhere.example.invalid'}),/exactement/);
  assert.throws(()=>validateTarget('nonprod',{...other,DEMO_DATABASE_URL:uri('test.example.invalid','assolutions'),DEMO_EXPECTED_DATABASE:'assolutions'}),/PROD/);
});
test('URL avec paramètres de redirection, TLS désactivé et base prod explicite refusés', () => {
  assert.throws(()=>parseUrl(uri('localhost','assolutions-db','?host=evil.example.invalid'),'DATABASE_URL'),/paramètre/);
  assert.throws(()=>parseUrl(uri('localhost','assolutions-db','?dbname=assolutions'),'DATABASE_URL'),/paramètre/);
  assert.throws(()=>parseUrl(uri(PREPROD,'assolutions_db_preprod','?sslmode=disable'),'DATABASE_PREPROD'),/TLS/);
  assert.throws(()=>validateTarget('local',{...env,DATABASE_URL:uri('localhost','assolutions_prod_test')}),/PROD/);
});
test('parse .env.local avec BOM, CRLF et chaînes quotées sans modifier process.env', () => {
  const v=readEnv('\uFEFF# comment\r\nAPP_ENV=local\r\nDATABASE_URL="postgres://user:fake@localhost:5432/assolutions-db?schema=public"\r\n');
  assert.equal(v.APP_ENV,'local'); assert.match(v.DATABASE_URL,/schema=public$/);
});
test('le SQL possède sa propre garde de destination et le runner retire uniquement la transaction extérieure', () => {
  assert.match(seed,/current_setting\('assolutions.demo_target', true\)/);
  assert.match(seed,/base = 'assolutions'/);
  const body=seedBody(seed);
  assert.doesNotMatch(body,/^BEGIN;/m); assert.doesNotMatch(body,/\nCOMMIT;\s*$/);
  assert.match(body,/DO \$\$\nDECLARE/); assert.match(body,/BEGIN\n IF cible/);
  assert.throws(()=>seedBody('SELECT 1;'),/BEGIN et COMMIT/);
});
function fakeClient({database='assolutions-db', result=verified, failSeed=false}={}) {
  const calls=[];
  return {calls, async query(sql,args) {
    calls.push({sql,args});
    if(sql==='SELECT current_database() AS database') return {rows:[{database}]};
    if(sql===verify) return {rows:[result]};
    if(sql===seedBody(seed) && failSeed) throw Error('SQL invalide');
    return {rows:[]};
  }};
}
test('installation confirme la base, configure la garde et vérifie avant COMMIT', async()=>{
  const c=fakeClient(); const row=await install(c,options,config,seed,verify);
  assert.equal(row.adherents,'1000'); assert.equal(c.calls[0].sql,'BEGIN'); assert.deepEqual(c.calls[2].args,['local','assolutions-db']);
  assert.equal(c.calls.at(-2).sql,verify); assert.equal(c.calls.at(-1).sql,'COMMIT');
});
test('simulation effectue le contrôle puis rollback sans COMMIT', async()=>{
  const c=fakeClient(); await install(c,{...options,dryRun:true},config,seed,verify);
  assert.equal(c.calls.at(-2).sql,verify); assert.equal(c.calls.at(-1).sql,'ROLLBACK');
  assert.ok(c.calls.every(x=>x.sql!=='COMMIT'));
});
test('base réelle inattendue : rollback avant seed',async()=>{
  const c=fakeClient({database:'assolutions'}); await assert.rejects(install(c,options,config,seed,verify),/réellement connectée/);
  assert.equal(c.calls.at(-1).sql,'ROLLBACK'); assert.equal(c.calls.length,3);
});
test('échec SQL ou vérification : rollback, aucune validation',async()=>{
  for(const c of [fakeClient({failSeed:true}), fakeClient({result:{...verified,adherents:'999'}})]) {
    await assert.rejects(install(c,options,config,seed,verify));
    assert.equal(c.calls.at(-1).sql,'ROLLBACK'); assert.ok(c.calls.every(x=>x.sql!=='COMMIT'));
  }
  assert.throws(()=>checkVerification({rows:[]}),/uniques/);
  assert.throws(()=>checkVerification({rows:[{...verified,projet_public:true}]}),/non conforme/);
});

test('le seed contrôle les séquences après les gardes et avant tout nextval', () => {
  const start = seed.indexOf('-- Après une copie/restauration');
  const end = seed.indexOf('CREATE TEMP TABLE seed_context');
  assert.ok(start > seed.indexOf('Démo Football déjà installée') && start < end);
  const repair = seed.slice(start,end);
  const expected = [...repair.matchAll(/\('([a-z_]+)','([a-z_]+)'\)/g)].map(m=>m[1]+'.'+m[2]);
  assert.equal(expected.length,32);
  assert.equal(new Set(expected).size,32);
  assert.ok(expected.includes('compte_bancaire.id'));
  for(const match of seed.matchAll(/nextval\(pg_get_serial_sequence\('public\.([a-z_]+)','([a-z_]+)'\)\)/g)) assert.ok(expected.includes(match[1]+'.'+match[2]));
  assert.match(repair,/LOCK TABLE public\.%I IN SHARE ROW EXCLUSIVE MODE/);
  assert.match(repair,/ALTER SEQUENCE %s RESTART WITH %s/);
  assert.match(repair,/maximum >= valeur \+ \(CASE WHEN appelee THEN 1 ELSE 0 END\)/);
  assert.doesNotMatch(repair,/setval\s*\(/);
});

test('tous les blocs DO du seed conservent leurs délimiteurs PostgreSQL complets', () => {
  const lines = seed.split(/\r?\n/);
  const opens = lines.filter(line => /^DO \$/.test(line));
  const closes = lines.filter(line => /^END \$/.test(line));
  assert.equal(opens.length, 4);
  assert.equal(closes.length, 4);
  assert.ok(opens.every(line => line === 'DO $$'));
  assert.ok(closes.every(line => line === 'END $$;'));
  assert.equal([...seed.matchAll(/^DO \$\$\r?\n[\s\S]*?^END \$\$;/gm)].length, 4);
});

test('un échec SQL remonte la ligne approximative sans perdre le rollback',async()=>{
  const client=fakeClient();
  const original=client.query.bind(client);
  client.query=async(sql,args)=>{
    if(sql===seedBody(seed)){
      const error=Object.assign(new Error('syntax error'),{code:'42601',position:String(sql.indexOf('SET LOCAL lock_timeout')+1)});
      throw error;
    }
    return original(sql,args);
  };
  await assert.rejects(install(client,options,config,seed,verify),error=>{
    assert.equal(error.code,'42601');
    assert.equal(error.seedLine,12);
    return true;
  });
  assert.equal(client.calls.at(-1).sql,'ROLLBACK');
});
