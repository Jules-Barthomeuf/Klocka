// Prospection Agent Immo et Mes agents (2 déc. 2026, Jules) : pose « Fiches reçues » sur chaque agent de Twenty qui a
// envoyé une fiche (Propriétés liées, Fiches à son nom, fiches reçues par Klocka, anciens liens de Monday), ce qui le
// range dans Mes agents ; les autres restent en Prospection. Ne baisse jamais une case. Rejouable.
//   node scripts/crm/fiches-agents-twenty.mjs            (à blanc : le plan, rien d'écrit)
//   node scripts/crm/fiches-agents-twenty.mjs --ecrire
import 'dotenv/config';
import fs from 'node:fs';
import { marquerAgents } from '../../server/crm/agents-fiches.js';

const ecrire = process.argv.includes('--ecrire');
const r = await marquerAgents({ ecrire });
if (r.ignore) { console.error(r.raison); process.exit(1); }
const fichier = `exports-prives/fiches-agents-twenty-${new Date().toISOString().slice(0, 10)}.json`;
fs.mkdirSync('exports-prives', { recursive: true });
fs.writeFileSync(fichier, JSON.stringify(r, null, 2));
console.log(`${r.agents} agents : ${r.mesAgents} dans Mes agents, ${r.prospection} en Prospection.`);
console.log(`${r.plan.length} case(s) « Fiches reçues » à monter${ecrire ? ` : ${r.ecrites} écrite(s), ${r.erreurs.length} erreur(s)` : ' (à blanc, --ecrire pour écrire)'}. Détail : ${fichier}`);
process.exit(0);
