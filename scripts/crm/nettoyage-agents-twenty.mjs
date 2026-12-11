// Nettoyage des agents de Twenty (10 déc. 2026, Jules : « fais tout ce que je t'ai dit avant avec les étapes »), après la fusion
// des doublons (doublons-agents-twenty.mjs). Trois étapes, dans cet ordre :
//   1. retirer les agents qui ont dit non (statut « Ne plus appeler », ou refus net noté dans les remarques) et ceux qui font
//      surtout du résidentiel, sans fiche reçue ni intérêt ;
//   2. un référent par agence (même entreprise, même ville ; réseaux de mandataires indépendants et franchises exclus) :
//      le plus de fiches reçues, puis le meilleur statut, puis le plus ancien. Les autres vont à la corbeille, sauf s'ils ont
//      envoyé des fiches ou montré de l'intérêt (gardés et signalés) ; leurs notes, tâches, fichiers et propriétés passent
//      au référent, avec une note qui liste leurs coordonnées ;
//   3. un seul analyste par agent : celui qui a appelé le premier (le CSV des appels de Suivi > Appels), sinon le premier
//      inscrit ; une liste de toute l'équipe (4 noms ou plus) est laissée telle quelle.
// Les lignes « (test) » et « Essai » ne sont jamais touchées. Tout va à la corbeille de Twenty, restaurable.
//   node scripts/crm/nettoyage-agents-twenty.mjs <appels.csv>            (à blanc)
//   node scripts/crm/nettoyage-agents-twenty.mjs <appels.csv> --ecrire
import fs from 'node:fs';
process.loadEnvFile?.('.env');
const tw = await import('../../server/twenty.js');
const ecrire = process.argv.includes('--ecrire');
const csv = process.argv.slice(2).find((x) => !x.startsWith('--'));
if (!csv) { console.error('Donnez le CSV des appels.'); process.exit(1); }

const AGENTS = 'agentImmobilierListe', JONCTION = 'agentImmobilierSpocMembreListe', CIBLE = 'targetAgentImmobilierId';
const MEMBRES = { 'Maxime Pama': '28beb554-413f-4350-bd97-54b53d69a4a9', 'Nora LORINQUER': '661d66cc-cb0f-4cea-bb62-0396c5313b81', JulesB: '159ef4b5-f404-4864-8d66-1224c3ea99a5',
  'Paul De Zulueta': '79441c62-f39f-46a5-9500-55149cfae95b', 'Coralie GUILLAUD': 'b827e4df-f09d-4ca1-8053-b49b5d44dc0e' };
const PAR_MAIL = { 'maxime.p@klocka.immo': 'Maxime Pama', 'nora.l@klocka.immo': 'Nora LORINQUER', 'jules.b@klocka.immo': 'JulesB', 'paul.dz@klocka.immo': 'Paul De Zulueta', 'coralie.g@klocka.immo': 'Coralie GUILLAUD' };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tel9 = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : null; };
const noms = (t) => String(t || '').split(',').map((x) => x.trim()).filter(Boolean);
const essai = (a) => /\(test\)|essai/i.test(`${a.name} ${a.entreprise}`);
const libelle = (a) => [a.prenom && !String(a.name || '').includes(a.prenom) ? a.prenom : '', a.name].filter(Boolean).join(' ').trim() || '(sans nom)';
const coord = (a) => [a.eMail?.primaryEmail, ...(a.eMail?.additionalEmails || []), a.telephone?.primaryPhoneNumber && `0${String(a.telephone.primaryPhoneNumber).replace(/^0/, '')}`].filter(Boolean).join(', ') || 'sans coordonnées';

let agents = await tw.lister(AGENTS);
const rapport = { retires: [], referents: [], gardes_signales: [], analystes: [], equipe_laissee: [], erreurs: [] };

// --- 1. Les « non » et le résidentiel ---
const REFUS = /ne fait pas de commerce|n'est pas du tout pour lui|ne traite pas de locaux commerciaux|refuse l'envoi d'un mail/i;
const RESID = /r[ée]sidenti/i;
const positif = (a) => ['INTERESSE', 'A_UN_BIEN_INTERESSANT'].includes(a.statut) || Number(a.fichesRecues) > 0;
const aRetirer = agents.filter((a) => !essai(a) && (a.statut === 'NE_PLUS_APPELER'
  || (!positif(a) && REFUS.test(a.remarques || ''))
  || (!positif(a) && RESID.test(a.remarques || '') && !/envoyer des fiches/i.test(a.remarques || ''))));
for (const a of aRetirer) {
  const pourquoi = a.statut === 'NE_PLUS_APPELER' ? 'Ne plus appeler' : RESID.test(a.remarques || '') ? 'résidentiel' : 'a dit non';
  rapport.retires.push({ id: a.id, nom: libelle(a), entreprise: a.entreprise || '', pourquoi, remarques: String(a.remarques || '').slice(0, 200), avant: a });
  if (ecrire) try { await tw.supprimer(AGENTS, a.id); } catch (e) { rapport.erreurs.push(`${libelle(a)} : ${e.message}`); }
}
const partis = new Set(aRetirer.map((a) => a.id));
agents = agents.filter((a) => !partis.has(a.id));

// --- 2. Un référent par agence ---
const RESEAUX = /^(iad|safti|capi ?france|capifrance|proprietes privees|efficity|megagence|orpi|century 21|guy hoquet|particulier|agent)$/;
const RANG = { A_UN_BIEN_INTERESSANT: 0, INTERESSE: 1, A_RAPPELER: 2, PAS_DE_BIEN_POUR_L_INSTANT: 3 };
const agences = new Map();
for (const a of agents) {
  const e = norm(a.entreprise); if (!e || RESEAUX.test(e) || essai(a)) continue;
  const k = `${e}@${norm(a.ville)}`; agences.set(k, [...(agences.get(k) || []), a]);
}
const jour = new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
for (const g of [...agences.values()].filter((g) => g.length > 1)) {
  const tri = [...g].sort((a, b) => (Number(b.fichesRecues) || 0) - (Number(a.fichesRecues) || 0) || (RANG[a.statut] ?? 9) - (RANG[b.statut] ?? 9)
    || String(a.mondayCreeLe || a.createdAt).localeCompare(String(b.mondayCreeLe || b.createdAt)));
  const [ref, ...autres] = tri;
  const partent = autres.filter((a) => !positif(a)), restent = autres.filter(positif);
  rapport.referents.push({ agence: ref.entreprise, ville: ref.ville || '', referent: libelle(ref), id: ref.id, retires: partent.map((a) => ({ id: a.id, nom: libelle(a), avant: a })), gardes: restent.map(libelle) });
  if (restent.length) rapport.gardes_signales.push(`${ref.entreprise} (${ref.ville || '-'}) : référent ${libelle(ref)}, gardés car ils envoient des fiches ou sont intéressés : ${restent.map((a) => `${libelle(a)} (${a.fichesRecues || 0} fiche(s))`).join(', ')}`);
  if (!ecrire || !partent.length) continue;
  try {
    for (const a of partent) {
      for (const lien of ['noteTargets', 'taskTargets', 'attachments'])
        for (const l of await tw.lister(lien, { filtre: tw.filtre({ [CIBLE]: a.id }), champs: 'id' })) await tw.modifier(lien, l.id, { [CIBLE]: ref.id });
      for (const p of await tw.lister('proprietesListe', { filtre: tw.filtre({ agentId: a.id }), champs: 'id' })) await tw.modifier('proprietesListe', p.id, { agentId: ref.id });
      await tw.supprimer(AGENTS, a.id);
    }
    await tw.noter(CIBLE, ref.id, 'Référent de l’agence', [`Le ${jour}, ${libelle(ref)} devient le seul contact de ${ref.entreprise}. Ses collègues ci-dessous sont à la corbeille de Twenty (restaurables) ; leurs notes et pièces sont ici.`, '',
      ...partent.map((a) => `- ${libelle(a)} · ${coord(a)}`)].join('\n'));
  } catch (e) { rapport.erreurs.push(`${ref.entreprise} : ${e.message}`); }
}
for (const r of rapport.referents) for (const x of r.retires) partis.add(x.id);
agents = agents.filter((a) => !partis.has(a.id));

// --- 3. Un seul analyste ---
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
const log = JSON.parse(fs.readFileSync('exports-prives/doublons-agents-twenty-2026-12-10T11h37.json'));
const vers = new Map(); for (const g of log.rapport) for (const r of g.retirees) vers.set(r.id, g.garde.id);
const parId = new Map(agents.map((a) => [a.id, a]));
const index = (cle) => { const m = new Map(); for (const a of agents) for (const k of cle(a)) if (k) m.set(k, m.has(k) && m.get(k) !== a.id ? null : a.id); return m; };
const parTel = index((a) => [a.telephone?.primaryPhoneNumber, ...(a.telephone?.additionalPhones || []).map((p) => p.number)].map(tel9));
const parMail = index((a) => [a.eMail?.primaryEmail, ...(a.eMail?.additionalEmails || [])].map((m) => String(m || '').toLowerCase()));
const parNom = index((a) => [norm(a.name) && norm(a.name) !== norm(a.entreprise) ? `${norm(a.name)}|${norm(a.entreprise)}` : null]);
const premier = new Map();
for (const a of appels) {
  let id = a.agent_twenty_id && (vers.get(a.agent_twenty_id) || a.agent_twenty_id);
  if (!parId.has(id)) { id = null;
    const lis = (c) => { try { return JSON.parse(a[c] || '[]'); } catch { return []; } };
    for (const t of [a.appel_numero, ...lis('agent_telephones')]) { id = parTel.get(tel9(t)); if (id) break; }
    if (!id) for (const m of lis('agent_emails')) { id = parMail.get(String(m).toLowerCase()); if (id) break; }
    if (!id) id = parNom.get(`${norm(a.agent_nom_crm || a.agent_nom)}|${norm(a.agent_agence)}`);
  }
  if (id && !premier.has(id)) premier.set(id, PAR_MAIL[a.appel_par]);
}
const jonctions = await tw.lister(JONCTION);
for (const a of agents) {
  if (essai(a)) continue;
  const liste = noms(a.spoc), appelant = premier.get(a.id);
  let choix = null, source = null;
  if (appelant) { choix = appelant; source = 'premier appel'; }
  else if (liste.length >= 4) { rapport.equipe_laissee.push(libelle(a)); continue; }
  else if (liste.length > 1) { choix = liste[0]; source = 'premier inscrit'; }
  if (!choix || (liste.length === 1 && liste[0] === choix)) continue;
  rapport.analystes.push({ id: a.id, nom: libelle(a), entreprise: a.entreprise || '', avant: a.spoc || '', apres: choix, source });
  if (!ecrire) continue;
  try {
    await tw.modifier(AGENTS, a.id, { spoc: choix });
    const siens = jonctions.filter((j) => j.ficheId === a.id);
    const membre = MEMBRES[choix];
    let garde = false;
    for (const j of siens) { if (j.membreId === membre && !garde) garde = true; else await tw.supprimer(JONCTION, j.id); }
    if (membre && !garde) await tw.creer(JONCTION, { ficheId: a.id, membreId: membre });
  } catch (e) { rapport.erreurs.push(`${libelle(a)} : ${e.message}`); }
}

const fichier = `exports-prives/nettoyage-agents-twenty-${new Date().toISOString().slice(0, 16).replace(':', 'h')}${ecrire ? '' : '-plan'}.json`;
fs.writeFileSync(fichier, JSON.stringify(rapport, null, 2));
const n = (o) => { const c = {}; for (const x of o) c[x] = (c[x] || 0) + 1; return c; };
console.log(`1. Retirés : ${rapport.retires.length}`, n(rapport.retires.map((r) => r.pourquoi)));
for (const r of rapport.retires) console.log(`   - ${r.nom} (${r.entreprise || '-'}) : ${r.pourquoi}`);
console.log(`2. Agences à plusieurs agents : ${rapport.referents.length}, collègues retirés : ${rapport.referents.reduce((s, r) => s + r.retires.length, 0)}`);
for (const r of rapport.referents) console.log(`   - ${r.agence} (${r.ville}) : ${r.referent}${r.retires.length ? ` ; retirés ${r.retires.map((x) => x.nom).join(', ')}` : ''}${r.gardes.length ? ` ; gardés ${r.gardes.join(', ')}` : ''}`);
console.log(`3. Analyste changé : ${rapport.analystes.length}`, n(rapport.analystes.map((r) => r.source)), `; équipe entière laissée : ${rapport.equipe_laissee.length}`);
console.log(`Erreurs : ${rapport.erreurs.length}${rapport.erreurs.length ? '\n' + rapport.erreurs.join('\n') : ''}. Détail : ${fichier}${ecrire ? '' : ' (à blanc)'}`);
process.exit(0);
