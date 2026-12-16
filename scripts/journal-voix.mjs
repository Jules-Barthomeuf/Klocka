// Le journal de la commande à la voix (server/data/voix-journal.jsonl) : chaque phrase entendue et ce que l'écran en a
// fait. Les ratés se recopient dans server/voix-banc.json avec l'action attendue, puis `npm run banc:voix`.
//   npm run journal:voix          les 40 dernières phrases
//   npm run journal:voix -- 200   les 200 dernières
import fs from 'node:fs';
import path from 'node:path';

const dossier = (process.env.KLOCKA_DATA_DIR || '').trim() || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'server', 'data');
const fichier = path.join(dossier, 'voix-journal.jsonl');
if (!fs.existsSync(fichier)) { console.log('Aucune phrase encore : parlez avec Option, puis relancez.'); process.exit(0); }
const n = Number(process.argv[2]) || 40;
const lignes = fs.readFileSync(fichier, 'utf8').trim().split('\n').slice(-n).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const marge = ' '.repeat(19);
for (const l of lignes) {
  const tete = [l.famille, l.decideur, l.delai_ms != null ? `${l.delai_ms} ms` : null].filter(Boolean).join(' · ');
  console.log(`${l.le.slice(11, 19)} ${l.source.padEnd(9)} « ${l.dit} »${tete ? `   [${tete}]` : ''}\n${marge}→ ${l.fait}   (${l.ou})`);
  if (l.champ) console.log(`${marge}  ${l.champ.libelle} : ${l.champ.avant ?? '∅'} → ${l.champ.apres ?? '∅'}`);
  if (l.cibles?.length) console.log(`${marge}  candidats : ${l.cibles.map((c) => `${c.nom}${c.score != null ? ` (${c.score})` : ''}`).join(' | ')}`);
}
