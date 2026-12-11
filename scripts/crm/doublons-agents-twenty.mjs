// Doublons du tableau « Agent immobilier » de Twenty (10 déc. 2026, Jules : « un agent apparaît une seule fois »).
// Réunit chaque personne présente sur plusieurs lignes dans la plus ancienne, les autres vont à la corbeille Twenty
// (restaurables). Le détail, avec chaque ligne retirée telle qu'elle était, est écrit dans exports-prives/.
//   node scripts/crm/doublons-agents-twenty.mjs            (à blanc : le plan, rien d'écrit)
//   node scripts/crm/doublons-agents-twenty.mjs --ecrire
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const { fusionnerDoublons } = await import('../../server/crm/doublons-agents.js');

const ecrire = process.argv.includes('--ecrire');
const r = await fusionnerDoublons({ ecrire });
if (r.ignore) { console.error(r.raison); process.exit(1); }
const fichier = `exports-prives/doublons-agents-twenty-${new Date().toISOString().slice(0, 16).replace(':', 'h')}${ecrire ? '' : '-plan'}.json`;
fs.mkdirSync('exports-prives', { recursive: true });
fs.writeFileSync(fichier, JSON.stringify(r, null, 2));
for (const g of r.rapport) {
  const etat = !ecrire ? '' : g.fait ? ' : fait' : ` : ERREUR ${g.erreur}`;
  console.log(`${g.garde.nom} (${g.garde.entreprise || '-'}) <- ${g.retirees.map((x) => x.nom).join(' / ')} [${Object.keys(g.valeurs).join(', ') || 'rien à compléter'}]${etat}`);
}
const faits = r.rapport.filter((g) => g.fait);
const bilan = ecrire ? `${faits.reduce((s, g) => s + g.retirees.length, 0)} ligne(s) retirée(s) pour ${faits.length} personne(s), ${r.rapport.length - faits.length} en erreur` : `${r.retirees} ligne(s) à retirer (à blanc, --ecrire pour fusionner)`;
console.log(`${r.agents} agents, ${r.groupes} personnes en double : ${bilan}. Détail : ${fichier}`);
process.exit(0);
