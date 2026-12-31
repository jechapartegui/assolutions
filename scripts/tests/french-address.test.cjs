const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(path.resolve(__dirname, '../../apps/assolutions-front/src/services/french-address.service.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = { exports: {} };
new Function('module', 'exports', compiled.outputText)(mod, mod.exports);
const { isFrenchProjectLanguage, searchFrenchAddresses } = mod.exports;

test('Only French project languages enable lookup', () => {
  for (const lang of ['fr', 'FR', 'fr-FR', ' FR ']) assert.equal(isFrenchProjectLanguage(lang), true);
  for (const lang of ['en', 'de', '', null, undefined]) assert.equal(isFrenchProjectLanguage(lang), false);
});

test('French address lookup uses public IGN service with no credentials and projects only address data', async () => {
  const signal = new AbortController().signal;
  const feature = { properties: {
    label: '10 Rue Royale 74000 Annecy', type: 'housenumber', name: '10 Rue Royale',
    postcode: '74000', city: 'Annecy', score: 0.9,
  } };
  const result = await searchFrenchAddresses('10 rue Royale & Annecy', signal, async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin + url.pathname, 'https://data.geopf.fr/geocodage/search');
    assert.equal(url.searchParams.get('q'), '10 rue Royale & Annecy');
    assert.equal(url.searchParams.get('index'), 'address');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers, undefined);
    assert.equal(init.signal, signal);
    return { ok: true, json: async () => ({ features: [
      feature, feature,
      { properties: { ...feature.properties, type: 'municipality' } },
      { properties: { ...feature.properties, postcode: '7400' } },
      { properties: { ...feature.properties, name: '', street: 'Rue Nationale', housenumber: '12', label: '12 Rue Nationale 74000 Annecy' } },
    ] }) };
  });
  assert.deepEqual(result, [
    { label: '10 Rue Royale 74000 Annecy', street: '10 Rue Royale', postCode: '74000', city: 'Annecy' },
    { label: '12 Rue Nationale 74000 Annecy', street: '12 Rue Nationale', postCode: '74000', city: 'Annecy' },
  ]);
});

test('Short queries do not call the service; errors are propagated for manual fallback', async () => {
  const signal = new AbortController().signal;
  assert.deepEqual(await searchFrenchAddresses(' 12 ', signal, () => { throw Error('unexpected request'); }), []);
  await assert.rejects(() => searchFrenchAddresses('rue test', signal, async () => ({ ok: false })));
  await assert.rejects(() => searchFrenchAddresses('rue test', signal, async () => ({ ok: true, json: async () => ({}) })));
});
