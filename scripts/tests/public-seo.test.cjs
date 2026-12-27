const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { publish } = require('../publish-public-legal-pages.cjs');

const canonical = 'https://assolutions.club/';
function put(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}
function get(file) { return fs.readFileSync(file, 'utf8'); }
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assolutions-seo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'src', 'seo');
  const output = path.join(dir, 'dist');
  const pages = ['public/', 'public/gestion-club-football/', 'conditions/', 'confidentialite/'];
  for (const route of pages) put(path.join(source, route, 'index.html'), '<html><head><meta name="robots" content="index,follow"><link rel="canonical" href="' + canonical + route + '"></head><body>page</body></html>');
  for (const asset of ['site.css','as-ui.css','public/vitrine.css','public/brand.png','public/brand.ico']) put(path.join(source, asset), 'asset');
  put(path.join(source, '..', 'favicon.ico'), 'favicon');
  for (const root of [output, path.join(output, 'browser')]) {
    put(path.join(root, 'index.html'), '<html><head></head><body><app-root></app-root></body></html>');
    put(path.join(root, 'fr/public/index.html'), get(path.join(source, 'public/index.html')));
    put(path.join(root, 'en/public/index.html'), get(path.join(source, 'public/index.html')));
  }
  return { source, output, pages };
}

test('PROD: canonical public pages, sitemap and noindex on SPA and duplicates', t => {
  const { source, output, pages } = setup(t);
  const urls = publish({ source, output, environment: 'prod' });
  assert.equal(urls.length, pages.length);
  for (const root of [output, path.join(output, 'browser')]) {
    const sitemap = get(path.join(root, 'sitemap.xml'));
    assert.match(get(path.join(root, 'robots.txt')), /Sitemap: https:\/\/assolutions\.club\/sitemap\.xml/);
    for (const route of pages) {
      assert.ok(sitemap.includes('<loc>' + canonical + route + '</loc>'));
      assert.match(get(path.join(root, route, 'index.html')), /content="index,follow"/);
    }
    for (const file of ['index.html','fr/public/index.html','en/public/index.html']) {
      const html = get(path.join(root,file));
      assert.match(html, /content="noindex,follow"/);
      assert.equal((html.match(/name="robots"/g) || []).length, 1);
    }
    assert.match(get(path.join(root,'index.html')), /<app-root>/);
    assert.ok(!sitemap.includes('/fr/public/'));
  }
});

test('PREPROD: all published HTML is noindex, no sitemap even after PROD build', t => {
  const { source, output, pages } = setup(t);
  publish({ source, output, environment: 'prod' });
  publish({ source, output, environment: 'preprod' });
  for (const root of [output, path.join(output, 'browser')]) {
    assert.ok(!fs.existsSync(path.join(root, 'sitemap.xml')));
    assert.ok(!get(path.join(root,'robots.txt')).includes('Sitemap:'));
    for (const route of pages) assert.match(get(path.join(root, route,'index.html')), /content="noindex,follow"/);
    assert.match(get(path.join(root,'index.html')), /content="noindex,follow"/);
    assert.match(get(path.join(root,'fr/public/index.html')), /content="noindex,follow"/);
  }
});

test('real source: topic pages have distinct titles, canonical URLs and inbound links', () => {
  const root = path.resolve(__dirname,'../../apps/assolutions-front/src/seo/public');
  const home = get(path.join(root,'index.html'));
  const slugs = ['gestion-club-sportif','gestion-club-football','gestion-adherents-association','gestion-planning-sportif'];
  const titles = [home.match(/<title>(.*?)<\/title>/)[1]];
  for (const slug of slugs) {
    const content = get(path.join(root,slug,'index.html'));
    assert.ok(home.includes('href="/public/' + slug + '/"'));
    assert.ok(content.includes('rel="canonical" href="' + canonical + 'public/' + slug + '/"'));
    assert.equal((content.match(/<h1(?:\s|>)/g)||[]).length,1);
    titles.push(content.match(/<title>(.*?)<\/title>/)[1]);
    assert.match(content, /<meta name="description" content="[^"]+"/);
  }
  assert.equal(new Set(titles).size,titles.length);
});
