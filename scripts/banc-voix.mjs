// Rejoue le banc de la commande à la voix (server/voix-banc.json) sur le code seul, sans IA ni frais : ce que ferait
// l'écran pour chaque phrase dite, comparé à l'action attendue. Une ÉCRITURE fausse fait échouer le banc (code 1) :
// « une page ouverte par erreur agace, un loyer faux fait perdre confiance » (16 déc. 2026, Jules).
//   npm run banc:voix            le tableau des ratés et le score
//   npm run banc:voix -- --tout  chaque phrase
import fs from 'node:fs';
import { comprendreCommande, demandeArret, meilleurChamp } from '../src/lib/commande-vocale.js';

const banc = JSON.parse(fs.readFileSync(new URL('../server/voix-banc.json', import.meta.url), 'utf8'));
const tout = process.argv.includes('--tout');

/** Ce que l'écran fait de la phrase entière (la logique de src/components/pilote/CommandeVocale.jsx, sans le DOM). */
export function decision(dit, { cibles, champs }) {
  if (demandeArret(dit)) return { arret: true };
  const r = comprendreCommande(dit, { cibles, final: true });
  if (r.mission) return { assistant: true };
  if (r.aller?.genre === 'site') return r.aller.requete ? { site: r.aller.cle, cherche: r.aller.requete } : { site: r.aller.cle };
  if (r.aller?.genre === 'creation') return { creer: r.aller.params.creer.trim() };
  if (r.aller?.genre === 'page') return { page: r.aller.page };
  if (r.aller) return { ouvrir: { genre: r.aller.genre, id: r.aller.params.deal_id || r.aller.params.id } };
  if (r.choix) return { choix: true };
  if (r.modifier) {
    const c = r.modifier.champ ? meilleurChamp(r.modifier.champ, r.modifier.brut, champs) : null;
    if (!c) return { ia: true };
    return r.modifier.valeur === null ? { ouvrir_champ: c.libelle } : { ecrire: { champ: c.libelle, valeur: r.modifier.valeur } };
  }
  return { rien: true };
}

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let justes = 0; let ecrituresFausses = 0;
const lignes = [];
for (const p of banc.phrases) {
  const fait = decision(p.dit, banc);
  const ok = egal(fait, p.attendu);
  if (ok) justes += 1;
  const ecritureFausse = !ok && (fait.ecrire || fait.ouvrir_champ);
  if (ecritureFausse) ecrituresFausses += 1;
  if (!ok || tout) lignes.push(`${ok ? 'ok  ' : ecritureFausse ? 'FAUX' : 'raté'}  « ${p.dit} »\n      attendu ${JSON.stringify(p.attendu)}\n      fait    ${JSON.stringify(fait)}`);
}
console.log(lignes.join('\n'));
console.log(`\n${justes}/${banc.phrases.length} justes · ${ecrituresFausses} écriture(s) fausse(s)`);
process.exitCode = ecrituresFausses ? 1 : 0;
