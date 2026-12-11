// Corrige repartir-agents-a.mjs (10 déc. 2026, Jules : « je veux pas que ce soit égal… tu vois qui on a appelé »). Les agents
// donnés pour équilibrer reprennent comme analyste le premier qui les a appelés parmi Maxime, Coralie, Nora et Jules (CSV de
// Suivi > Appels) ; personne ne les a appelés : sans analyste, le premier qui l'appelle le prend (règle de Klocka du 1er déc.).
// Une liste de toute l'équipe (4 noms ou plus) avant la répartition redevient cette liste (Jules : « laisser à toute l'équipe »).
// Plusieurs journaux : l'analyste d'avant est celui du plus ancien journal où l'agent figure.
//   node scripts/crm/analyste-par-appel.mjs <appels.csv> <journal le plus récent> [<journal plus ancien>…]            (à blanc)
//   node scripts/crm/analyste-par-appel.mjs <appels.csv> <journal le plus récent> [<journal plus ancien>…] --ecrire
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const tw = await import('../../server/twenty.js');
const ecrire = process.argv.includes('--ecrire');
const [csv, ...journaux] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
const AGENTS = 'agentImmobilierListe', JONCTION = 'agentImmobilierSpocMembreListe';
const MEMBRES = { 'Maxime Pama': '28beb554-413f-4350-bd97-54b53d69a4a9', 'Coralie GUILLAUD': 'b827e4df-f09d-4ca1-8053-b49b5d44dc0e',
  'Nora LORINQUER': '661d66cc-cb0f-4cea-bb62-0396c5313b81', JulesB: '159ef4b5-f404-4864-8d66-1224c3ea99a5' };
const PAR_MAIL = { 'maxime.p@klocka.immo': 'Maxime Pama', 'nora.l@klocka.immo': 'Nora LORINQUER', 'jules.b@klocka.immo': 'JulesB', 'coralie.g@klocka.immo': 'Coralie GUILLAUD' };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tel9 = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : null; };

const txt = fs.readFileSync(csv, 'utf8').replace(/^\uFEFF/, '');
const rows = []; let row = [], f = '', q = false;
for (let i = 0; i < txt.length; i++) { const c = txt[i];
  if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
  else if (c === '"') q = true; else if (c === ';') { row.push(f); f = ''; }
  else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; }
const [h, ...data] = rows;
const appels = data.filter((r) => r.length > 5).map((r) => Object.fromEntries(h.map((k, j) => [k, r[j] ?? ''])))
  .filter((a) => a.appel_essai !== 'true' && a.agent_essai !== 'true' && a.appel_source !== 'essai' && a.appel_etat !== 'remplace' && PAR_MAIL[a.appel_par])
  .sort((x, y) => (x.appel_le < y.appel_le ? -1 : 1));

// L'analyste d'avant toute répartition : le plus ancien journal l'emporte.
const origine = new Map();
for (const j of journaux) for (const p of JSON.parse(fs.readFileSync(j)).plan) origine.set(p.id, { id: p.id, avant: p.avant });
// Les agents qui étaient à Paul seul avant toute répartition restent à lui (Jules : « si c'est à lui, c'est à lui »).
const plan = [...origine.values()].filter((p) => p.avant !== 'Paul De Zulueta');
const agents = await tw.lister(AGENTS);
const vise = new Map(agents.filter((a) => plan.some((p) => p.id === a.id)).map((a) => [a.id, a]));
const lis = (a, c) => { try { return JSON.parse(a[c] || '[]'); } catch { return []; } };
const premier = new Map();
for (const ap of appels) {
  const tels = new Set([ap.appel_numero, ...lis(ap, 'agent_telephones')].map(tel9).filter(Boolean));
  const mails = new Set(lis(ap, 'agent_emails').map((m) => String(m).toLowerCase()));
  const nom = `${norm(ap.agent_nom_crm || ap.agent_nom)}|${norm(ap.agent_agence)}`;
  for (const a of vise.values()) {
    if (premier.has(a.id)) continue;
    const aTels = [a.telephone?.primaryPhoneNumber, ...(a.telephone?.additionalPhones || []).map((p) => p.number)].map(tel9).filter(Boolean);
    const aMails = [a.eMail?.primaryEmail, ...(a.eMail?.additionalEmails || [])].map((m) => String(m || '').toLowerCase()).filter(Boolean);
    if (ap.agent_twenty_id === a.id || aTels.some((t) => tels.has(t)) || aMails.some((m) => mails.has(m)) || `${norm(a.name)}|${norm(a.entreprise)}` === nom) premier.set(a.id, PAR_MAIL[ap.appel_par]);
  }
}
const resultat = [], erreurs = [];
const jonctions = ecrire ? await tw.lister(JONCTION) : [];
for (const p of plan) {
  const a = vise.get(p.id); if (!a) continue;
  const equipe = String(p.avant || '').split(',').filter((x) => x.trim()).length >= 4;
  const qui = premier.get(a.id) || (equipe ? p.avant : '');
  resultat.push({ id: a.id, nom: a.name, ville: a.ville || '', ancien: p.avant, etait: a.spoc || '', apres: qui || '(sans analyste)' });
  if (!ecrire) continue;
  try {
    await tw.modifier(AGENTS, a.id, { spoc: qui });
    for (const j of jonctions.filter((x) => x.ficheId === a.id)) await tw.supprimer(JONCTION, j.id);
    for (const n of String(qui).split(',').map((x) => x.trim()).filter((x) => MEMBRES[x])) await tw.creer(JONCTION, { ficheId: a.id, membreId: MEMBRES[n] });
  } catch (e) { erreurs.push(`${a.name} : ${e.message}`); }
}
const fichier = `exports-prives/analyste-par-appel-${new Date().toISOString().slice(0, 16).replace(':', 'h')}${ecrire ? '' : '-plan'}.json`;
fs.writeFileSync(fichier, JSON.stringify({ resultat, erreurs }, null, 2));
const c = {}; for (const r of resultat) c[r.apres] = (c[r.apres] || 0) + 1;
const niv = {}; for (const r of resultat) { const a = vise.get(r.id); const k = `${r.apres}|${Number(a.fichesRecues) > 0 ? 'A' : 'B/C'}`; niv[k] = (niv[k] || 0) + 1; }
console.log(resultat.length, 'agents :', c, niv);
console.log(`Erreurs : ${erreurs.length}${erreurs.length ? '\n' + erreurs.join('\n') : ''}. Détail : ${fichier}${ecrire ? '' : ' (à blanc)'}`);
process.exit(0);
