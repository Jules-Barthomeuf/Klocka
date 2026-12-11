// Rend à Paul ses agents (10 déc. 2026, Jules : « Paul doit garder ses agents… juste, il a pas de relance »), retirés par
// repartir-agents-a.mjs : chaque ligne du journal dont l'analyste d'avant était Paul le redevient (texte et membre SPOC).
//   node scripts/crm/rendre-agents-paul.mjs <journal repartition-agents-*.json> [--ecrire]
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const tw = await import('../../server/twenty.js');
const ecrire = process.argv.includes('--ecrire');
const journal = process.argv.slice(2).find((x) => !x.startsWith('--'));
const AGENTS = 'agentImmobilierListe', JONCTION = 'agentImmobilierSpocMembreListe';
const PAUL = 'Paul De Zulueta', PAUL_ID = '79441c62-f39f-46a5-9500-55149cfae95b';
const siens = JSON.parse(fs.readFileSync(journal)).plan.filter((p) => p.avant === PAUL);
const erreurs = [];
if (ecrire) {
  const jonctions = await tw.lister(JONCTION);
  for (const p of siens) {
    try {
      await tw.modifier(AGENTS, p.id, { spoc: PAUL });
      for (const j of jonctions.filter((x) => x.ficheId === p.id)) await tw.supprimer(JONCTION, j.id);
      await tw.creer(JONCTION, { ficheId: p.id, membreId: PAUL_ID });
    } catch (e) { erreurs.push(`${p.nom} : ${e.message}`); }
  }
}
console.log(`${siens.length} agents rendus à Paul${ecrire ? '' : ' (à blanc)'}. Erreurs : ${erreurs.length}${erreurs.length ? '\n' + erreurs.join('\n') : ''}`);
process.exit(0);
