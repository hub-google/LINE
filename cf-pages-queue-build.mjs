// Build Queue Monster's Cloudflare Pages static origin from the existing released snapshot.
// This file lives in the gh-pages root. GitHub Actions only replaces queue-prod/, so it persists.
// No Pages Functions, Workers or server-side runtime is used.
import fs from 'node:fs';
import path from 'node:path';

const source = process.cwd();
if (path.basename(source) !== 'queue-prod') {
  throw new Error('Build must run inside queue-prod/');
}
const output = path.join(source, 'dist');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

const SITE = 'https://queue.monsterport.com';
const legacyBases = [
  'https://hub-google.github.io/LINE/queue-prod',
  'https://hub-google.github.io/LINE/booking',
  'https://hub-google.github.io/LINE/saas',
];
const textExtensions = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.xml', '.svg', '.txt']);
function rewrite(text) {
  for (const base of legacyBases) {
    text = text.replaceAll(base + '/home.html', SITE + '/');
    text = text.replaceAll(base + '/', SITE + '/');
    text = text.replaceAll(base, SITE);
  }
  return text;
}
function copy(src, dest) {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (src === source && entry.name === 'dist') continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      copy(from, to);
    } else if (entry.isFile()) {
      if (textExtensions.has(path.extname(entry.name))) {
        let text = rewrite(fs.readFileSync(from, 'utf8'));
        if (entry.name.endsWith('.html')) {
          text = text.replaceAll('href="./home.html"', 'href="/"');
          text = text.replaceAll("href='./home.html'", "href='/'");
        }
        fs.writeFileSync(to, text, 'utf8');
      } else {
        fs.copyFileSync(from, to);
      }
    }
  }
}
copy(source, output);

const app = path.join(output, 'index.html');
const home = path.join(output, 'home.html');
if (!fs.existsSync(app) || !fs.existsSync(home)) {
  throw new Error('Missing production index.html or home.html');
}
const applicationHTML = fs.readFileSync(app, 'utf8');
const marketingHTML = fs.readFileSync(home, 'utf8');

// Previously, a Cloudflare reverse-proxy Worker chose home.html for the bare root
// and index.html for /?view=... . Pages is static, so the browser does this selection.
// Query-route visitors get the application document; history restores their canonical URL.
const routeKeys = [
  'view', 'merchant', 'tab', 'site_login', 'site_return', 'liff.state',
  'code', 'state', 'access_token', 'ticket', 'manage', 'recover', 'kind',
  'item', 'mode', 'entry', 'staff_invite'
];
const routeGuard = '<script id="queue-pages-router">(function(){' +
  'var p=new URLSearchParams(location.search);' +
  'var keys=' + JSON.stringify(routeKeys) + ';' +
  'var useApp=Array.from(p.keys()).some(function(k){return keys.includes(k)||k.indexOf("liff.")===0;});' +
  'if(useApp){location.replace("/app.html"+location.search+location.hash);}' +
  '})();</script>';
const restoreUrl = '<script id="queue-pages-restore-url">(function(){' +
  'if(location.pathname==="/app.html" && location.search){' +
  'history.replaceState(history.state,"","/"+location.search+location.hash);}' +
  '})();</script>';
if (!/<head[^>]*>/i.test(marketingHTML) || !/<head[^>]*>/i.test(applicationHTML)) {
  throw new Error('Cannot locate HTML head for static routing');
}
fs.writeFileSync(app, marketingHTML.replace(/<head([^>]*)>/i, '<head$1>' + routeGuard));
fs.writeFileSync(path.join(output, 'app.html'),
  applicationHTML.replace(/<head([^>]*)>/i, '<head$1>' + restoreUrl));


// SEO is finalized here, at the production-only origin, not on the test site.
// Cloudflare Pages serves extensionless HTML URLs. Include only public pages.
const publicPages = ['home', 'for-merchants', 'for-customers', 'demo', 'directory', 'merchant-center', 'privacy', 'terms', 'video'];
const canonicalUrl = (name) => SITE + (name === 'home' || name === 'index' ? '/' : '/' + name);
const publishedPages = publicPages.filter(name => fs.existsSync(path.join(output, name + '.html')));
function setCanonical(html, url) {
  html = html.replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>\s*/gi, '');
  html = html.replace(/<meta\b[^>]*\bproperty=["']og:url["'][^>]*>\s*/gi, '');
  return html.replace(/<\/head>/i, '<link rel="canonical" href="' + url + '">\n<meta property="og:url" content="' + url + '">\n</head>');
}
for (const name of [...publishedPages, 'index']) {
  const file = path.join(output, name + '.html');
  let html = fs.readFileSync(file, 'utf8');
  html = setCanonical(html, canonicalUrl(name));
  if (name === 'home' || name === 'index') {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>排隊怪獸｜LINE 排隊叫號、線上預約、線上點餐系統</title>');
    html = html.replace(/<meta property="og:title" content="[^"]*">/i, '<meta property="og:title" content="排隊怪獸｜LINE 排隊叫號、線上預約、線上點餐系統">');
    html = html.replace(/<meta name="twitter:title" content="[^"]*">/i, '<meta name="twitter:title" content="排隊怪獸｜LINE 排隊叫號、線上預約、線上點餐系統">');
  }
  fs.writeFileSync(file, html, 'utf8');
}
// Account and operational screens remain reachable, but should not be indexed.
for (const name of ['app','template','my-records','merchant-register','platform-login','password-reset','board','pickup-board','queue-preview','merchant','customer','offline']) {
  const file = path.join(output, name + '.html');
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/<meta\b[^>]*\bname=["']robots["'][^>]*>\s*/gi, '');
  fs.writeFileSync(file, html.replace(/<\/head>/i, '<meta name="robots" content="noindex,follow">\n</head>'), 'utf8');
}
const robots = 'User-agent: *\nAllow: /\nSitemap: ' + SITE + '/sitemap.xml\n';
fs.writeFileSync(path.join(output, 'robots.txt'), robots);
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  publishedPages.map(name => '  <url><loc>' + canonicalUrl(name) + '</loc></url>').join('\n') + '\n</urlset>\n';
fs.writeFileSync(path.join(output, 'sitemap.xml'), sitemap);
if (!sitemap.includes('<loc>' + SITE + '/</loc>') || !fs.readFileSync(app, 'utf8').includes('rel="canonical" href="' + SITE + '/"')) {
  throw new Error('Missing production homepage SEO');
}

// Previously issued PWA cache names must not survive a new hosting strategy.
const sw = path.join(output, 'pwa-sw.js');
if (fs.existsSync(sw)) {
  let content = fs.readFileSync(sw, 'utf8');
  content = content.replace(/(const CACHE_NAME=CACHE_PREFIX\+)"([^"]+)"/,
    '$1"$2-cf-pages-v1"');
  fs.writeFileSync(sw, content);
}
// The platform OA basic ID was verified via the deployed LINE Messaging API
// bot info: @555wfhod. Cloudflare Pages performs one HTTP 302 straight to LINE.
// No LIFF, no intermediate website, no Worker, no database read per visitor.
// This intentionally does not send a source-specific follow greeting: LINE's
// ordinary follow webhook does not contain the add-friend URL/referrer.
const lineTarget = 'https://line.me/R/ti/p/%40555wfhod';
fs.rmSync(path.join(output, 'feedback.html'), { force: true });
fs.writeFileSync(path.join(output, '_redirects'), [
  '/home.html / 301',
  '/home / 301',
  '/feedback ' + lineTarget + ' 302',
  '/feedback.html ' + lineTarget + ' 302',
  '/line-group ' + lineTarget + ' 302',
  '',
].join('\n'));
console.log('QueueMonster feedback: one-hop static redirect to verified OA @555wfhod.');
fs.writeFileSync(path.join(output, '_headers'),
  '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n' +
  '/*.html\n  Cache-Control: no-cache\n' +
  '/release.json\n  Cache-Control: no-store\n' +
  '/pwa-sw.js\n  Cache-Control: no-cache\n' +
  '/\n  Cache-Control: no-cache\n');
for (const p of ['index.html', 'app.html', 'release.json', 'site-auth.js', 'pwa-sw.js', 'assets']) {
  if (!fs.existsSync(path.join(output, p))) throw new Error('Missing expected Pages asset ' + p);
}
console.log('Cloudflare Pages static origin ready: ' + output +
  '; no Worker; root=marketing; query root=application.');
