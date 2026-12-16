// Rejoue le banc de la commande à la voix (server/voix-banc.json) sur le code seul, sans IA ni frais : ce que ferait
// l'écran pour chaque phrase dite, comparé à l'action attendue. Une ÉCRITURE fausse fait échouer le banc (code 1) :
// « une page ouverte par erreur agace, un loyer faux fait perdre confiance » (16 déc. 2026, Jules).
//   npm run banc:voix            le tableau des ratés et le score
//   npm run banc:voix -- --tout  chaque phrase
import fs from 'node:fs';
import { aiguiller, demandeArret } from '../src/lib/commande-vocale.js';

const banc = JSON.parse(fs.readFileSync(new URL('../server/voix-banc.json', import.meta.url), 'utf8'));
const tout = process.argv.includes('--tout');

/**
 * Ce que le code fait de la phrase entière (l'aiguillage de src/lib/ecoute-vocale.js) : une action, l'IA (Haiku décide,
 * ici sans appel) ou rien. Une phrase qui doit ne rien faire, ou poser une question, peut partir à Haiku : c'est lui qui
 * juge, le banc ne le compte pas comme un raté.
 */
export function decision(dit, { cibles, champs }, { apresAction = false } = {}) {
  if (demandeArret(dit)) return { arret: true };
  const r = aiguiller(dit, { cibles, champs, depuisAction: apresAction ? 3000 : null });
  if (r.ouvrirChamp) return { ouvrir_champ: r.ouvrirChamp.libelle };
  if (r.haiku) return { ia: true };
  if (!r.code) return { rien: true };
  const a = r.code[0];
  if (a.type === 'annuler') return { annuler: true };
  if (a.type === 'confier_a_l_assistant') return { assistant: true };
  if (a.type === 'rechercher') return a.requete ? { site: a.site, cherche: a.requete } : { site: a.site };
  if (a.type === 'ouvrir_page') return a.params?.creer ? { creer: a.params.creer.trim() } : { page: a.page };
  if (a.type === 'ouvrir_dossier' || a.type === 'ouvrir_projet') return { ouvrir: { genre: a.type === 'ouvrir_dossier' ? 'dossier' : 'projet', id: a.id } };
  if (a.type === 'modifier_champ') return { ecrire: { champ: champs.find((c) => c.id === a.id)?.libelle, valeur: a.valeur } };
  return { rien: true };
}

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let justes = 0; let ecrituresFausses = 0;
const lignes = [];
for (const p of banc.phrases) {
  const fait = decision(p.dit, banc, { apresAction: !!p.apres_action });
  const ok = egal(fait, p.attendu) || (fait.ia && (p.attendu.rien || p.attendu.choix));
  if (ok) justes += 1;
  const ecritureFausse = !ok && (fait.ecrire || fait.ouvrir_champ);
  if (ecritureFausse) ecrituresFausses += 1;
  if (!ok || tout) lignes.push(`${ok ? 'ok  ' : ecritureFausse ? 'FAUX' : 'raté'}  « ${p.dit} »\n      attendu ${JSON.stringify(p.attendu)}\n      fait    ${JSON.stringify(fait)}`);
}
console.log(lignes.join('\n'));
console.log(`\n${justes}/${banc.phrases.length} justes · ${ecrituresFausses} écriture(s) fausse(s)`);
process.exitCode = ecrituresFausses ? 1 : 0;
