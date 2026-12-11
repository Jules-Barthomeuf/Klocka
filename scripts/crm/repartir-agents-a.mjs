// Les agents sans analyste actif repartent entre Maxime, Coralie, Nora et Jules (10 déc. 2026, Jules : « je veux pas que Paul ait
// des agents… c'est juste pour Nora, Coralie, Maxime et moi »). Paul, Alexis, Agathe, toute l'équipe ou personne : l'agent est
// donné, ville par ville, à celui des quatre qui suit déjà le plus d'agents dans cette ville ; une ville que personne ne suit va à
// celui qui a le moins d'agents. Tous les niveaux (A, B, C).
//   node scripts/crm/repartir-agents-a.mjs            (à blanc)
//   node scripts/crm/repartir-agents-a.mjs --ecrire
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const tw = await import('../../server/twenty.js');
const ecrire = process.argv.includes('--ecrire');
const AGENTS = 'agentImmobilierListe', JONCTION = 'agentImmobilierSpocMembreListe';
const QUATRE = { 'Maxime Pama': '28beb554-413f-4350-bd97-54b53d69a4a9', 'Coralie GUILLAUD': 'b827e4df-f09d-4ca1-8053-b49b5d44dc0e',
  'Nora LORINQUER': '661d66cc-cb0f-4cea-bb62-0396c5313b81', JulesB: '159ef4b5-f404-4864-8d66-1224c3ea99a5' };
const noms = (t) => String(t || '').split(',').map((x) => x.trim()).filter(Boolean);
const essai = (a) => /\(test\)|essai/i.test(`${a.name} ${a.entreprise}`);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ville = (a) => norm(a.ville) || '(sans ville)';

const agents = (await tw.lister(AGENTS)).filter((a) => !essai(a));
const seul = (a) => { const l = noms(a.spoc); return l.length === 1 && l[0] in QUATRE ? l[0] : null; };
const charge = Object.fromEntries(Object.keys(QUATRE).map((n) => [n, 0]));
const dansVille = new Map();
const orphelins = [];
for (const a of agents) {
  const q = seul(a);
  if (!q) { orphelins.push(a); continue; }
  charge[q] += 1;
  const m = dansVille.get(ville(a)) || {}; m[q] = (m[q] || 0) + 1; dansVille.set(ville(a), m);
}
const parVille = new Map();
for (const a of orphelins) parVille.set(ville(a), [...(parVille.get(ville(a)) || []), a]);
const plan = [];
for (const [v, liste] of [...parVille.entries()].sort((x, y) => y[1].length - x[1].length)) {
  const moinsCharge = () => Object.entries(charge).sort((x, y) => x[1] - y[1])[0][0];
  // Sans ville connue : un par un, au moins chargé, pour ne pas tout donner d'un bloc.
  if (v === '(sans ville)') { for (const a of liste) { const qui = moinsCharge(); charge[qui] += 1; plan.push({ id: a.id, nom: a.name, ville: '', avant: a.spoc || '', apres: qui, pourquoi: 'sans ville' }); } continue; }
  const deja = Object.entries(dansVille.get(v) || {}).sort((x, y) => y[1] - x[1])[0]?.[0];
  const qui = deja || moinsCharge();
  charge[qui] += liste.length;
  for (const a of liste) plan.push({ id: a.id, nom: a.name, ville: a.ville || '', avant: a.spoc || '', apres: qui, pourquoi: deja ? 'suit déjà la ville' : 'le moins chargé' });
}
const erreurs = [];
if (ecrire) {
  const jonctions = await tw.lister(JONCTION);
  for (const p of plan) {
    try {
      await tw.modifier(AGENTS, p.id, { spoc: p.apres });
      for (const j of jonctions.filter((x) => x.ficheId === p.id)) await tw.supprimer(JONCTION, j.id);
      await tw.creer(JONCTION, { ficheId: p.id, membreId: QUATRE[p.apres] });
    } catch (e) { erreurs.push(`${p.nom} : ${e.message}`); }
  }
}
const fichier = `exports-prives/repartition-agents-${new Date().toISOString().slice(0, 16).replace(':', 'h')}${ecrire ? '' : '-plan'}.json`;
fs.writeFileSync(fichier, JSON.stringify({ plan, charge, erreurs }, null, 2));
const recu = {}, avant = {};
for (const p of plan) { (recu[p.apres] ||= {})[p.ville || '(sans ville)'] = (recu[p.apres][p.ville || '(sans ville)'] || 0) + 1; avant[p.avant || '-'] = (avant[p.avant || '-'] || 0) + 1; }
console.log(`${plan.length} agents donnés (venant de ${JSON.stringify(avant)}). Agents par analyste après : ${JSON.stringify(charge)}`);
for (const [q, v] of Object.entries(recu)) console.log(`  ${q} reçoit ${Object.values(v).reduce((s, n) => s + n, 0)} : ${Object.entries(v).map(([k, n]) => `${k} ${n}`).join(', ')}`);
console.log(`Erreurs : ${erreurs.length}${erreurs.length ? '\n' + erreurs.join('\n') : ''}. Détail : ${fichier}${ecrire ? '' : ' (à blanc)'}`);
process.exit(0);
