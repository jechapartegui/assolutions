const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const front = 'apps/assolutions-front/src/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const template = name => read(front + 'app/' + name + '/' + name + '.component.html');

test('all five records opt into the shared layout with one reachable action bar and scroll body', () => {
  for (const name of ['cours-editor', 'seance-editor', 'saison', 'lieu', 'groupe']) {
    const html = template(name);
    assert.match(html, /class="[^"]*\bas-record\b/);
    assert.match(html, /class="[^"]*\bas-record-header\b/);
    assert.match(html, /class="[^"]*\bas-record-actions\b/);
    assert.match(html, /class="[^"]*\bas-record-body\b/);
    const component = read(front + 'app/' + name + '/' + name + '.component.ts');
    assert.match(component, /styleUrls:\s*\[[^\]]*'..\/..\/record-form\.css'/);
  }
  for (const name of ['cours', 'seance']) {
    const html = template(name);
    assert.doesNotMatch(html, new RegExp('class="' + name + '-hero"'));
    assert.match(html, /\(refreshNow\)="onRefreshNow\(\)"/);
  }
  const styles = read(front + 'record-form.css');
  assert.match(read(front + 'record-ui.css'), /--as-brand:\s*#087c72/);
  assert.match(styles, /--record-brand:\s*var\(--as-brand, #087c72\)/);
  assert.match(styles, /\.as-record-save\s*\{[^}]*background:\s*var\(--record-brand\) !important;[^}]*color:\s*#fff !important/);
  assert.match(styles, /grid-template-columns:\s*minmax\(0, 1fr\) minmax\(290px, \.42fr\)/);
  assert.match(styles, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.as-record \.as-record-body\s*\{[^}]*overflow:\s*auto/);
  assert.match(styles, /\.as-record \.as-record-actions\s*\{[^}]*position:\s*static/);
  assert.match(styles, /@media \(max-width: 600px\)/);
  assert.match(styles, /@media \(prefers-color-scheme: dark\)/);
  assert.match(styles, /font-size:\s*16px/);
  assert.match(read(front + 'final-ui-fixes.css'), /^@import "\.\/record-ui\.css";/);
  const config = JSON.parse(read('apps/assolutions-front/project.json'));
  for (const target of ['build', 'test']) {
    const styles = config.targets[target]?.options?.styles;
    if (styles) {
      assert.ok(styles.includes(front + 'final-ui-fixes.css'));
      assert.ok(!styles.includes(front + 'record-ui.css'));
    }
  }
});

test('Personne exposes its original save action before optional secondary actions, with a visible fallback color', () => {
  const html = read(front + 'app/adherent/detail/adherent-editor.component.html');
  const css = read(front + 'app/adherent/detail/adherent-editor.component.css');
  assert.equal((html.match(/\(click\)="save\(\)"/g) || []).length, 1);
  assert.match(html, /<button class="button is-success editor-save" type="button" [^>]*\(click\)="save\(\)"/);
  assert.ok(html.indexOf('(click)="save()"') < html.indexOf('(click)="toggleArchive()"'));
  assert.match(css, /\.adherent-editor-actions\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\.adherent-editor-actions \.editor-save\s*\{[^}]*background:\s*var\(--as-brand, #087c72\) !important;[^}]*color:\s*#fff !important/);
  assert.equal((html.match(/type="date"/g) || []).length, 1);
});

test('each season/session date keeps exactly one labelled native input, including a recurring series', () => {
  for (const [view, ids] of [['saison', ['seasonStart', 'seasonEnd']], ['seance-editor', ['sessionDate', 'seriesStart', 'seriesEnd']]]) {
    const html = template(view);
    assert.equal((html.match(/type="date"/g) || []).length, ids.length);
    for (const id of ids) {
      assert.equal((html.match(new RegExp('id="' + id + '"', 'g')) || []).length, 1);
      assert.match(html, new RegExp('for="' + id + '"'));
      assert.match(html, new RegExp('<input[^>]*id="' + id + '"[^>]*type="date"[^>]*required'));
    }
  }
  assert.match(template('seance-editor'), /type="time"/);
  assert.match(template('cours-editor'), /type="time"/);
});

test('calendar dates preserve the day and validate leap years without a birth-date or today limit', () => {
  const { outputText } = ts.transpileModule(read('libs/shared/src/lib/date-input.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const mod = { exports: {} };
  new Function('module', 'exports', outputText)(mod, mod.exports);
  const { parseDateInput, dateInputValue } = mod.exports;
  const previous = process.env.TZ;
  try {
    for (const timezone of ['Europe/Paris', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = timezone;
      for (const day of ['2027-01-01', '2027-09-01', '2028-02-29']) {
        assert.equal(dateInputValue(parseDateInput(day)), day);
        assert.equal(dateInputValue(day + 'T00:00:00Z'), day);
      }
      for (const invalid of ['', '2027-02-29', '2027-00-01', '2027-01', '2027-04-31']) assert.equal(parseDateInput(invalid), null);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('all redesigned templates parse successfully as Angular templates', async () => {
  const { parseTemplate } = await import('@angular/compiler');
  for (const name of ['cours-editor', 'seance-editor', 'saison', 'lieu', 'groupe']) {
    const result = parseTemplate(template(name), name + '.component.html');
    assert.equal(result.errors?.length || 0, 0, result.errors?.map(String).join('\n'));
  }
});
