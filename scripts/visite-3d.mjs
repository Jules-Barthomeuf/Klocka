// La visite virtuelle d'un projet (28 déc. 2026, Jules), pour Claude Code : télécharger les photos d'une demande, puis
// envoyer la visite faite. Voir server/visite-3d.js, docs/recette-visite-3d.md et CLAUDE.md, « Le clone », VISITE_3D.
//   node scripts/visite-3d.mjs photos <projetId> [en-ligne]            → server/data/visites/<projetId>/photos/<n>-<nom>
//   node scripts/visite-3d.mjs poser <projetId> <dossier> [en-ligne] [--reponse "texte"]   le dossier tient visite.json, p/, m/, r/
//   node scripts/visite-3d.mjs demande <projetId> [en-ligne]           la demande en attente : type, note, fil du chat
//   node scripts/visite-3d.mjs en-place <projetId> <dossier> [en-ligne]  copie la visite en place, pour la modifier
//   node scripts/visite-3d.mjs repondre <projetId> "texte" [en-ligne]    répondre dans le chat sans reposer la visite
//   node scripts/visite-3d.mjs retoucher <projetId> <dossier> [en-ligne] [--reponse "texte"]
//        une modification : le dossier ne tient QUE ce qui change (p/<piece>.jpg et -s.jpg, m/…, r/…, visite.json si
//        elle change) ; le reste de la visite en place ne bouge pas.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secret = (fs.readFileSync(path.join(racine, '.env'), 'utf8').match(/^KLOCKA_SEED_KEY=(.*)$/m)?.[1] || '').replace(/^["']|["']$/g, '');
const cle = crypto.createHmac('sha256', secret).update('klocka-clone-feedback-v1').digest('hex');
const [geste, id, ...args] = process.argv.slice(2);
const enLigne = args.includes('en-ligne');
const iRep = args.indexOf('--reponse');
const reponse = iRep >= 0 ? args[iRep + 1] || null : null;
// Sans --reponse, iRep vaut -1 : ne rien écarter d'autre que en-ligne (sinon le premier argument, le texte, disparaissait).
const reste = args.filter((x, i) => x !== 'en-ligne' && (iRep < 0 || (i !== iRep && i !== iRep + 1)));
const base = enLigne ? 'https://klocka-fra.onrender.com' : 'http://localhost:3001';
const entetes = { 'x-klocka-clone': cle };
if (!id || !['photos', 'poser', 'demande', 'en-place', 'repondre', 'retoucher'].includes(geste)) { console.log('Usage : photos | demande <projetId> [en-ligne] ; en-place | poser <projetId> <dossier> [en-ligne] ; repondre <projetId> "texte" [en-ligne]'); process.exit(1); }
const demandeDe = async () => {
  const j = await (await fetch(`${base}/api/clone/visites`, { headers: entetes })).json();
  return (j.data?.demandes || j.demandes || []).find((x) => x.projet_id === id) || null;
};

if (geste === 'demande') {
  const d = await demandeDe();
  if (!d) { console.log('Aucune demande en attente pour ce projet.'); process.exit(1); }
  console.log(JSON.stringify({ type: d.type, titre: d.titre, surface_m2: d.surface_m2, note: d.note, visite: d.visite, fil: d.fil, photos: d.photos.length }, null, 1));
} else if (geste === 'en-place') {
  const dossier = path.resolve(reste[0] || '');
  const q = await fetch(`${base}/api/clone/visites/${id}/en-place?chemin=visite.json`, { headers: entetes });
  if (!q.ok) { console.log(`visite.json : ${q.status}`); process.exit(1); }
  const texte = await q.text();
  const visite = JSON.parse(texte);
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(path.join(dossier, 'visite.json'), texte);
  const fichiers = new Set();
  for (const p of visite.pieces || []) { fichiers.add(`p/${p.id}.jpg`); fichiers.add(`p/${p.id}-s.jpg`); }
  for (const n of visite.niveaux || []) if (n.maquette) { fichiers.add(`m/${n.maquette}.json`); fichiers.add(`m/${n.maquette}.jpg`); }
  for (const ph of visite.photos || []) if (ph?.src) fichiers.add(ph.src);
  for (const f of fichiers) {
    const r = await fetch(`${base}/api/clone/visites/${id}/en-place?chemin=${encodeURIComponent(f)}`, { headers: entetes });
    if (!r.ok) { console.log(`${f} : ${r.status}`); continue; }
    fs.mkdirSync(path.join(dossier, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(dossier, f), Buffer.from(await r.arrayBuffer()));
  }
  console.log(`${fichiers.size + 1} fichiers dans ${dossier}`);
} else if (geste === 'retoucher') {
  const dossier = path.resolve(reste[0] || '');
  const fichiers = [];
  for (const sous of ['p', 'm', 'r']) {
    const d = path.join(dossier, sous);
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/\.(jpe?g|png|webp|json)$/i.test(f)) fichiers.push(`${sous}/${f}`);
  }
  for (const f of fichiers) {
    const r = await fetch(`${base}/api/clone/visites/${id}/en-place/fichier?chemin=${encodeURIComponent(f)}`, { method: 'PUT', headers: { ...entetes, 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(path.join(dossier, f)) });
    if (!r.ok) { console.log(`${f} : ${r.status} ${(await r.text()).slice(0, 200)}`); process.exit(1); }
  }
  const vj = path.join(dossier, 'visite.json');
  const visite = fs.existsSync(vj) ? JSON.parse(fs.readFileSync(vj, 'utf8')) : null;
  const r = await fetch(`${base}/api/clone/visites/${id}/en-place/fin`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: JSON.stringify({ visite, fichiers, reponse }) });
  console.log(`${fichiers.length} fichier(s)${visite ? ' + visite.json' : ''} ·`, r.status, (await r.text()).slice(0, 300));
} else if (geste === 'repondre') {
  const r = await fetch(`${base}/api/clone/visites/${id}/reponse`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: JSON.stringify({ texte: reste[0] || '' }) });
  console.log(r.status, (await r.text()).slice(0, 300));
} else if (geste === 'photos') {
  const j = await (await fetch(`${base}/api/clone/visites`, { headers: entetes })).json();
  const d = (j.data?.demandes || j.demandes || []).find((x) => x.projet_id === id);
  if (!d) { console.log('Aucune demande en attente pour ce projet.'); process.exit(1); }
  console.log(JSON.stringify({ titre: d.titre, adresse: d.adresse, surface_m2: d.surface_m2, note: d.note }));
  const dossier = path.join(racine, 'server', 'data', 'visites', id, 'photos');
  fs.mkdirSync(dossier, { recursive: true });
  for (let n = 0; n < d.photos.length; n++) {
    const q = await fetch(`${base}/api/clone/visites/${id}/photo/${n}`, { headers: entetes });
    if (!q.ok) { console.log(`photo ${n} : ${q.status}`); continue; }
    const nom = String(d.photos[n].nom || `photo-${n}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const f = path.join(dossier, `${String(n).padStart(2, '0')}-${nom}`);
    fs.writeFileSync(f, Buffer.from(await q.arrayBuffer()));
    console.log(f);
  }
} else {
  const dossier = path.resolve(reste[0] || '');
  const visite = JSON.parse(fs.readFileSync(path.join(dossier, 'visite.json'), 'utf8'));
  const version = new Date().toISOString().slice(0, 19).replace(/[^0-9]/g, '');
  const fichiers = [];
  for (const sous of ['p', 'm', 'r']) {
    const d = path.join(dossier, sous);
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (/\.(jpe?g|png|webp|json)$/i.test(f)) fichiers.push(`${sous}/${f}`);
  }
  let octets = 0;
  for (const f of fichiers) {
    const corps = fs.readFileSync(path.join(dossier, f));
    const r = await fetch(`${base}/api/clone/visites/${id}/${version}/fichier?chemin=${encodeURIComponent(f)}`, { method: 'PUT', headers: { ...entetes, 'Content-Type': 'application/octet-stream' }, body: corps });
    if (!r.ok) { console.log(`${f} : ${r.status} ${(await r.text()).slice(0, 200)}`); process.exit(1); }
    octets += corps.length;
  }
  console.log(`${fichiers.length} fichiers envoyés, ${(octets / 1e6).toFixed(1)} Mo`);
  const r = await fetch(`${base}/api/clone/visites/${id}/${version}/fin`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: JSON.stringify({ visite, reponse }) });
  console.log(r.status, (await r.text()).slice(0, 600));
}
