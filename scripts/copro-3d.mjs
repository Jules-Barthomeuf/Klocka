/* global window */
// L'immeuble 3D de l'onglet Copropriété (29 déc. 2026, Jules), pour Claude Code. Voir docs/recette-copro-3d.md.
//   node scripts/copro-3d.mjs photos <projetId> [en-ligne]             la demande (JSON) et ses photos
//   node scripts/copro-3d.mjs etape <projetId> "<texte>" [en-ligne]     où en est Klock, vu en direct dans l'onglet
//   node scripts/copro-3d.mjs apercu <projetId> <dossier> [zone]         la scène vue en local, capture dans <dossier>/apercu*.png
//   node scripts/copro-3d.mjs poser <projetId> <dossier> [en-ligne]      la scène : index.html, copro.json, ses fichiers
//   node scripts/copro-3d.mjs poser <projetId> <copro.json> [en-ligne]   l'ancienne description en chiffres
// Vérifié par le serveur avant d'être posé.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secret = (fs.readFileSync(path.join(racine, '.env'), 'utf8').match(/^KLOCKA_SEED_KEY=(.*)$/m)?.[1] || '').replace(/^["']|["']$/g, '');
const entetes = { 'x-klocka-clone': crypto.createHmac('sha256', secret).update('klocka-clone-feedback-v1').digest('hex') };
const [geste, id, ...args] = process.argv.slice(2);
const base = args.includes('en-ligne') ? 'https://klocka-fra.onrender.com' : 'http://localhost:3001';
const fichier = args.find((x) => x !== 'en-ligne');
if (!/^[a-z0-9-]+$/i.test(id || '') || !['photos', 'poser', 'etape', 'apercu'].includes(geste) || (geste !== 'photos' && !fichier)) { console.log('Usage : photos <projetId> [en-ligne] ; etape <projetId> "<texte>" [en-ligne] ; poser <projetId> <dossier|copro.json> [en-ligne]'); process.exit(1); }

/** Un dossier de scène : index.html + copro.json { zones, lot, assemblees, copropriete, exemple } + ses fichiers à plat. */
function corpsScene(dossier) {
  const copro = JSON.parse(fs.readFileSync(path.join(dossier, 'copro.json'), 'utf8'));
  const fichiers = {};
  for (const nom of fs.readdirSync(dossier)) {
    if (['index.html', 'copro.json'].includes(nom) || nom.startsWith('.') || /^(apercu|compare).*\.png$/.test(nom) || !fs.statSync(path.join(dossier, nom)).isFile()) continue;
    if (!/\.(jpe?g|png|webp|json|glb|bin|js)$/i.test(nom)) continue;
    fichiers[nom] = fs.readFileSync(path.join(dossier, nom)).toString('base64');
  }
  const { zones = [], ...reste } = copro;
  return JSON.stringify({ ...reste, scene: { html: fs.readFileSync(path.join(dossier, 'index.html'), 'utf8'), fichiers, zones } });
}

if (geste === 'photos') {
  const r = await fetch(`${base}/api/clone/copro-3d`, { headers: entetes });
  if (!r.ok) { console.log(r.status, (await r.text()).slice(0, 200)); process.exit(1); }
  const j = await r.json();
  const d = (j.data?.demandes || j.demandes || []).find((x) => x.projet_id === id);
  if (!d) { console.log('Aucune demande en attente pour ce projet.'); process.exit(1); }
  const dossier = path.join(racine, 'server', 'data', 'visites', id, 'photos-copro');
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(path.join(dossier, 'demande.json'), JSON.stringify(d, null, 1));
  console.log(JSON.stringify({ titre: d.titre, adresse: d.adresse, quote_part: d.quote_part, note: d.note, visite: d.visite, assemblees: d.assemblees.length }));
  for (let n = 0; n < d.photos.length; n++) {
    const q = await fetch(`${base}/api/clone/copro-3d/${id}/photo/${n}`, { headers: entetes });
    if (!q.ok) { console.log(`photo ${n} : ${q.status}`); continue; }
    const f = path.join(dossier, `${String(n).padStart(2, '0')}-${String(d.photos[n].nom || 'photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_')}`);
    fs.writeFileSync(f, Buffer.from(await q.arrayBuffer()));
    console.log(f);
  }
} else if (geste === 'apercu') {
  // Servie par le serveur local comme en vrai (cadre isolé), puis capturée : la vue de départ, ou celle d'une zone.
  const ici = path.resolve(fichier), zone = args.filter((x) => x !== 'en-ligne')[1] || null;
  const cible = path.join(racine, 'server', 'uploads', 'scenes-copro', `apercu-${id}`);
  fs.rmSync(cible, { recursive: true, force: true });
  fs.cpSync(ici, cible, { recursive: true, filter: (f) => !/apercu[^/]*\.png$/.test(f) });
  // La carte des imports, comme le serveur l'ajoute à la pose.
  const page = path.join(cible, 'index.html'), html = fs.readFileSync(page, 'utf8');
  const carte = '<script type="importmap">{"imports":{"three":"/scene-3d/three/build/three.module.js","three/addons/":"/scene-3d/three/examples/jsm/"}}</script>';
  if (!/type=["']importmap["']/i.test(html)) fs.writeFileSync(page, html.replace(/<head[^>]*>/i, (m) => `${m}${carte}`));
  const { chromium } = await import('playwright-core');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1200, height: 760 } });
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  await p.addInitScript(() => { window.__pret = null; window.addEventListener('message', (e) => { if (e.data?.klocka === 'pret') window.__pret = e.data; }); });
  await p.goto(`http://localhost:3001/scene-3d/s/apercu-${id}/index.html`);
  await p.waitForFunction(() => window.__pret, null, { timeout: 60000 }).catch(() => erreurs.push('la scène n\'a pas envoyé « pret » en 60 s'));
  if (zone) { await p.evaluate((z) => window.postMessage({ klocka: 'choisir', id: z }, '*'), zone); await p.waitForTimeout(10000); } else await p.waitForTimeout(1500);
  const png = path.join(ici, `apercu${zone ? `-${zone}` : ''}.png`);
  await p.screenshot({ path: png });
  console.log(JSON.stringify({ capture: png, zones: (await p.evaluate(() => window.__pret?.zones)) || [], erreurs }));
  await b.close();
} else if (geste === 'etape') {
  const r = await fetch(`${base}/api/clone/copro-3d/${id}/etape`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: JSON.stringify({ texte: fichier }) });
  console.log(r.status, (await r.text()).slice(0, 200));
} else {
  const cible = path.resolve(fichier);
  const corps = fs.statSync(cible).isDirectory() ? corpsScene(cible) : fs.readFileSync(cible, 'utf8');
  const r = await fetch(`${base}/api/clone/copro-3d/${id}`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: corps });
  console.log(r.status, (await r.text()).slice(0, 400));
  if (!r.ok) process.exit(1);
}
