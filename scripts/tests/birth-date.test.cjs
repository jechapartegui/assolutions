const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.resolve(__dirname, '../../libs/shared/src/lib/date-input.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mod = { exports: {} };
new Function('module', 'exports', compiled.outputText)(mod, mod.exports);
const { dateInputValue, birthDateInputValue, parseBirthDate } = mod.exports;

test('birth date picker preserves the civil day in several timezones', () => {
  const original = process.env.TZ;
  try {
    for (const tz of ['Europe/Paris', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = tz;
      const date = parseBirthDate('1986-06-26', new Date(2026, 11, 28));
      assert.ok(date);
      assert.equal(dateInputValue(date), '1986-06-26');
      assert.equal(date.getFullYear(), 1986);
      assert.equal(date.getMonth(), 5);
      assert.equal(date.getDate(), 26);
      assert.equal(birthDateInputValue('1986-06-26T00:00:00Z'), '1986-06-26');
      assert.equal(birthDateInputValue('26/6/1986'), '1986-06-26');
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test('reject invalid, incomplete, out-of-range and future birth dates', () => {
  const today = new Date(2026, 11, 28);
  for (const value of ['', '2026-12', '2026-02-29', '1899-12-31', '2026-12-29', '2027-01-01', '2026-13-01']) {
    assert.equal(parseBirthDate(value, today), null);
  }
  for (const value of ['1900-01-01', '1984-02-29', '2026-12-28']) {
    assert.equal(dateInputValue(parseBirthDate(value, today)), value);
  }
});

test('person editor has a single native date input with bounds', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../apps/assolutions-front/src/app/adherent/detail/adherent-editor.component.html'), 'utf8');
  assert.equal((html.match(/id="personBirthDate"/g) || []).length, 1);
  assert.match(html, /id="personBirthDate"[\s\S]*?type="date"[\s\S]*?min="1900-01-01"[\s\S]*?\[max\]="todayDateInput"/);
  assert.doesNotMatch(html, /dateNaissanceValue|setDateNaissanceValue/);
});
