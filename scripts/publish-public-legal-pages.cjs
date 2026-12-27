/* Publish static public pages and environment-specific search engine metadata.
 * Keeps Angular's root index.html and OAuth branding URLs intact.
 * Usage: node scripts/publish-public-legal-pages.cjs [prod|preprod]
 */
const fs = require('node:fs');
const path = require('node:path');
const PROD_ORIGIN = 'https://assolutions.club';

function walkFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walkFiles(file) : entry.isFile() ? [file] : [];
  });
}

function setNoIndex(file) {
  const html = fs.readFileSync(file, 'utf8');
  if (!/<\/head\s*>/i.test(html)) return; // not a standalone HTML document
  const next = html.replace(/<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>/gi, '')
    .replace(/<\/head\s*>/i, '<meta name="robots" content="noindex,follow">\n</head>');
  if (next !== html) fs.writeFileSync(file, next);
}

function publish({ source, output, environment }) {
  if (!['prod', 'preprod'].includes(environment)) throw new Error('Environnement de publication inconnu : ' + environment);
  if (!fs.existsSync(output)) throw new Error('Build frontend introuvable : ' + output);

  // Discover actual static public pages, never application routes.
  const paths = ['public/index.html', 'confidentialite/index.html', 'conditions/index.html'];
  for (const file of walkFiles(path.join(source, 'public'))) {
    const relative = path.relative(source, file).split(path.sep).join('/');
    if (relative.endsWith('/index.html') && !paths.includes(relative)) paths.push(relative);
  }
  paths.sort();
  const urls = paths.map(relative => PROD_ORIGIN + '/' + relative.replace(/index\.html$/, ''));
  for (const [i, relative] of paths.entries()) {
    const html = fs.readFileSync(path.join(source, relative), 'utf8');
    if (!html.includes('rel="canonical" href="' + urls[i] + '"')) {
      throw new Error('URL canonique incohérente : ' + relative);
    }
  }

  const targets = [output];
  if (fs.existsSync(path.join(output, 'browser'))) targets.push(path.join(output, 'browser'));
  const indexable = new Set();

  for (const target of targets) {
    // Includes newly added topic pages and their static assets.
    for (const folder of ['public', 'confidentialite', 'conditions']) {
      fs.cpSync(path.join(source, folder), path.join(target, folder), { recursive: true });
    }
    for (const asset of ['site.css', 'as-ui.css']) fs.copyFileSync(path.join(source, asset), path.join(target, asset));
    fs.copyFileSync(path.resolve(source, '..', 'favicon.ico'), path.join(target, 'public', 'brand.ico'));

    // Let robots read noindex directives, including in PREPROD. This is not access control.
    const robots = 'User-agent: *\nAllow: /\n' + (environment === 'prod' ? 'Sitemap: ' + PROD_ORIGIN + '/sitemap.xml\n' : '');
    fs.writeFileSync(path.join(target, 'robots.txt'), robots);
    const sitemap = path.join(target, 'sitemap.xml');
    if (environment === 'prod') {
      const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        urls.map(url => '  <url><loc>' + url + '</loc></url>').join('\n') + '\n</urlset>\n';
      fs.writeFileSync(sitemap, xml);
      for (const relative of paths) indexable.add(path.resolve(target, relative));
    } else {
      fs.rmSync(sitemap, { force: true });
    }
  }

  // Localized copies (/fr/public/, /en/public/), the SPA shell and PREPROD
  // must not compete with the canonical public URLs. Never touch authentication.
  for (const file of walkFiles(output)) {
    if (/\.html$/i.test(file) && !indexable.has(path.resolve(file))) setNoIndex(file);
  }
  return urls;
}

if (require.main === module) {
  const environment = process.argv[2] || 'prod';
  const buildFolder = environment === 'prod' ? 'assolutions-front-prod' : 'assolutions-front-preprod';
  const urls = publish({
    source: path.resolve(__dirname, '..', 'apps/assolutions-front/src/seo'),
    output: path.resolve(__dirname, '..', 'dist/apps', buildFolder),
    environment
  });
  console.log('Pages publiques publiées dans le build ' + environment + ' : ' + urls.length +
    ' pages, ' + (environment === 'prod' ? 'sitemap activé' : 'noindex généralisé'));
}

module.exports = { publish };
