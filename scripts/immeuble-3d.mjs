// Les captures d'une demande d'immeuble réaliste (22 déc. 2026, Jules), pour Claude Code : les télécharger, puis poser la
// fiche de l'immeuble. Voir server/deal/immeuble-3d.js et CLAUDE.md, « Le clone », MODELE_3D.
//   node scripts/immeuble-3d.mjs captures <dealId> [en-ligne]   → server/data/immeuble-3d/<dealId>/capture-<n>.<ext>
//   node scripts/immeuble-3d.mjs poser <dealId> <fiche.json> [en-ligne]
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secret = (fs.readFileSync(path.join(racine, '.env'), 'utf8').match(/^KLOCKA_SEED_KEY=(.*)$/m)?.[1] || '').replace(/^["']|["']$/g, '');
const cle = crypto.createHmac('sha256', secret).update('klocka-clone-feedback-v1').digest('hex');
const [geste, dealId, ...reste] = process.argv.slice(2);
const enLigne = reste.includes('en-ligne');
const base = enLigne ? 'https://klocka-fra.onrender.com' : 'http://localhost:3001';
const entetes = { 'x-klocka-clone': cle };
if (!dealId || !['captures', 'poser'].includes(geste)) { console.log('Usage : captures <dealId> [en-ligne] | poser <dealId> <fiche.json> [en-ligne]'); process.exit(1); }

if (geste === 'captures') {
  const r = await fetch(`${base}/api/clone/immeuble-3d`, { headers: entetes });
  const j = await r.json();
  const d = (j.data?.demandes || j.demandes || []).find((x) => x.deal_id === dealId);
  if (!d) { console.log('Aucune demande en attente pour ce dossier.'); process.exit(1); }
  const dossier = path.join(racine, 'server', 'data', 'immeuble-3d', dealId);
  fs.mkdirSync(dossier, { recursive: true });
  for (let n = 0; n < d.captures.length; n++) {
    const q = await fetch(`${base}/api/clone/immeuble-3d/${dealId}/capture/${n}`, { headers: entetes });
    if (!q.ok) { console.log(`capture ${n} : ${q.status}`); continue; }
    const ext = (q.headers.get('content-type') || '').includes('png') ? 'png' : (q.headers.get('content-type') || '').includes('webp') ? 'webp' : 'jpg';
    const f = path.join(dossier, `capture-${n}.${ext}`);
    fs.writeFileSync(f, Buffer.from(await q.arrayBuffer()));
    console.log(f);
  }
} else {
  const fiche = JSON.parse(fs.readFileSync(reste.find((x) => x !== 'en-ligne'), 'utf8'));
  const r = await fetch(`${base}/api/clone/immeuble-3d/${dealId}`, { method: 'POST', headers: { ...entetes, 'Content-Type': 'application/json' }, body: JSON.stringify({ fiche }) });
  console.log(r.status, (await r.text()).slice(0, 600));
}
