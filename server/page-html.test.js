// La livraison des pages (29 déc. 2026) : les fichiers annoncés dans le HTML, le socle à part, les doubles .br servis,
// et les lectures refusées qui ne se retentent pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { assetsCompresses, avecFichiersDeLaPage, lecteurDePage, avecDepart } from './page-html.js';
import { fichiersDesPages, paquetDe } from '../scripts/livraison.mjs';
import { reessayer } from '../src/lib/query-client.js';

const TABLE = { dossiers: { js: ['assets/Analyse-a.js'], css: ['assets/Analyse-a.css'] } };

test('les fichiers de la page demandée sont annoncés, quelle que soit la casse ; ailleurs le HTML ne change pas', () => {
  const html = '<html><head><title>K</title></head><body></body></html>';
  const h = avecFichiersDeLaPage(html, '/Dossiers?deal_id=1', TABLE);
  assert.match(h, /modulepreload" crossorigin fetchpriority="low" href="\/assets\/Analyse-a\.js"/);
  assert.match(h, /as="style" crossorigin href="\/assets\/Analyse-a\.css"/);
  for (const c of ['/', '/Inconnue', '/constructor', '/__proto__']) assert.equal(avecFichiersDeLaPage(html, c, TABLE), html);
  assert.equal(avecFichiersDeLaPage(html, '/Dossiers', null), html);
});

test('la table suit les imports et les petites pages réunies, sans ce que l\'entrée charge déjà', () => {
  const c = (fileName, imports, modules, plus = {}) => ({ type: 'chunk', fileName, imports, moduleIds: modules, ...plus });
  const bundle = Object.fromEntries([
    c('e.js', ['socle.js'], ['/r/src/main.jsx'], { isEntry: true }), c('socle.js', [], []), c('commun.js', ['socle.js'], []),
    c('deux.js', ['commun.js', 'e.js'], ['/r/src/pages/Un.jsx', '/r/src/pages/Deux.jsx']),
  ].map((x) => [x.fileName, x]));
  const t = fichiersDesPages(bundle, { Un: 'Premiere', Deux: 'Deux', Absente: 'Absente' });
  assert.deepEqual(t.premiere.js.sort(), ['commun.js', 'deux.js']);
  assert.deepEqual(Object.keys(t).sort(), ['deux', 'premiere']);
});

test('le socle, les animations et les icônes ont leur fichier', () => {
  assert.equal(paquetDe('/r/node_modules/react-dom/client.js'), 'socle');
  assert.equal(paquetDe('/r/node_modules/framer-motion/dist/x.mjs'), 'animation');
  assert.equal(paquetDe('/r/node_modules/lucide-react/dist/esm/icons/x.js'), 'icones');
  assert.equal(paquetDe('/r/node_modules/react-leaflet/lib/x.js'), undefined);
  assert.equal(paquetDe('/r/src/App.jsx'), undefined);
});

test('le double compressé part à qui l\'accepte, et rien ne sort du dossier', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-dist-'));
  fs.mkdirSync(path.join(d, 'assets'));
  fs.writeFileSync(path.join(d, 'index.html'), '<head></head>');
  fs.writeFileSync(path.join(d, 'pages-fichiers.json'), JSON.stringify(TABLE));
  fs.writeFileSync(path.join(d, 'assets', 'a-1.js'), 'export const a = 1');
  fs.writeFileSync(path.join(d, 'assets', 'a-1.js.br'), zlib.brotliCompressSync('export const a = 1'));
  assert.match(lecteurDePage(d)('/dossiers'), /Analyse-a\.js/);
  const app = express();
  app.use(assetsCompresses(d));
  app.use((req, res) => res.status(404).end());
  const s = app.listen(0);
  t.after(() => { s.close(); fs.rmSync(d, { recursive: true, force: true }); });
  await new Promise((r) => s.once('listening', r));
  const base = `http://localhost:${s.address().port}`;
  const r = await fetch(`${base}/assets/a-1.js`, { headers: { 'accept-encoding': 'br' } });
  assert.equal(r.headers.get('content-encoding'), 'br');
  assert.match(r.headers.get('content-type'), /javascript/);
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal(await r.text(), 'export const a = 1');
  assert.equal((await fetch(`${base}/assets/a-1.js`, { headers: { 'accept-encoding': 'gzip' } })).status, 404);
  assert.equal((await fetch(`${base}/assets/..%2Findex.html`, { headers: { 'accept-encoding': 'br' } })).status, 404);
});

test('une lecture refusée ne se retente pas ; un serveur absent, une fois', () => {
  assert.equal(reessayer(0, { status: 404 }), false);
  assert.equal(reessayer(0, { status: 429 }), true);
  assert.equal(reessayer(0, { status: 502 }), true);
  assert.equal(reessayer(0, new Error('réseau')), true);
  assert.equal(reessayer(1, { status: 502 }), false);
});

test('la session posée dans la page : relisible telle quelle, et rien ne peut fermer la balise', () => {
  const page = '<head><!--klocka-depart--><script>1</script></head>';
  const corps = { full_name: '</script><script>alert(1)</script> $& \u2028' };
  const html = avecDepart(page, { '/api/auth/me': { status: 200, corps } }, 5);
  assert.equal(html.split('</script>').length, 3);
  const lu = JSON.parse(/id="klocka-depart">(.*?)<\/script>/s.exec(html)[1]);
  assert.deepEqual(lu, { le: 5, reponses: { '/api/auth/me': { status: 200, corps } } });
  assert.equal(avecDepart(page, null), page);
});
