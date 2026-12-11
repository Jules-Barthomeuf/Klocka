// Les agents d'Alexis et d'Agathe, qui ne sont plus là, passent sans analyste (10 déc. 2026, Jules : « ceux de Alexis tu les mets
// dans la pool sans agent qu'on peut prendre car il est plus là, idem pour Agathe ») : le premier qui appelle les prend.
// Seules les fiches où l'un d'eux est le seul analyste ; les listes de toute l'équipe restent telles quelles.
//   node scripts/crm/liberer-anciens-analystes.mjs [--ecrire]
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const tw = await import('../../server/twenty.js');
const ecrire = process.argv.includes('--ecrire');
const AGENTS = 'agentImmobilierListe', JONCTION = 'agentImmobilierSpocMembreListe';
const PARTIS = new Set(['Alexis PETIT', 'Agathe Landas']);
const agents = (await tw.lister(AGENTS)).filter((a) => PARTIS.has(String(a.spoc || '').trim()));
const erreurs = [];
if (ecrire) {
  const jonctions = await tw.lister(JONCTION);
  for (const a of agents) {
    try {
      await tw.modifier(AGENTS, a.id, { spoc: '' });
      for (const j of jonctions.filter((x) => x.ficheId === a.id)) await tw.supprimer(JONCTION, j.id);
    } catch (e) { erreurs.push(`${a.name} : ${e.message}`); }
  }
}
const fichier = `exports-prives/liberer-anciens-analystes-${new Date().toISOString().slice(0, 16).replace(':', 'h')}${ecrire ? '' : '-plan'}.json`;
fs.writeFileSync(fichier, JSON.stringify({ agents: agents.map((a) => ({ id: a.id, nom: a.name, avant: a.spoc, fiches: a.fichesRecues || 0 })), erreurs }, null, 2));
const n = {}; for (const a of agents) n[a.spoc] = (n[a.spoc] || 0) + 1;
console.log(`${agents.length} agents libérés${ecrire ? '' : ' (à blanc)'}`, n, `dont A : ${agents.filter((a) => Number(a.fichesRecues) > 0).length}. Erreurs : ${erreurs.length}. Détail : ${fichier}`);
process.exit(0);
