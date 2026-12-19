// Les projets assignés aux clients, période par période (11 déc. 2026, Jules : « savoir combien de projets on a présenté
// ou assigné à un client ce mois-ci ; on clique, on voit tous les projets assignés ; on peut régler la date, d'une date
// à une autre »).
//
// Un projet est présenté à un client quand son compte entre dans Project.client_email ou client_emails. Jusqu'ici le lien
// n'était pas daté : chaque écriture d'un projet (la fenêtre d'assignation, la fiche projet, l'assistant) passe désormais
// par noterAssignations, qui garde une ligne AssignationProjet par client ajouté ou retiré, datée, avec son auteur.
// Pour les assignations d'avant ce journal, la date est estimée sans rien écrire : la première visite du client sur ce
// projet, sinon la création du projet ; la ligne le dit (estimee).
//
// Les comptes de l'équipe (admins, mandataires, adresses Klocka) ne sont pas des clients : un projet créé porte souvent
// ses admins dans client_emails.

import db, { Records, ecouterProjets } from './db.js';
import { projetsLegers } from './lectures-legeres.js';
import { noterBriefs } from './brief-presentation.js';

const bas = (t) => String(t || '').trim().toLowerCase();
const JOUR = 86400000;

let auteur = null;
/** Écrit un projet au nom de quelqu'un : ses assignations portent son adresse. */
export function avecAuteur(email, faire) {
  const avant = auteur;
  auteur = bas(email) || null;
  try { return faire(); } finally { auteur = avant; }
}

/** Pure : les adresses de clients d'un projet, sans l'équipe. */
export function clientsDuProjet(p, estEquipe = () => false) {
  if (!p) return [];
  return [...new Set([p.client_email, ...(Array.isArray(p.client_emails) ? p.client_emails : [])].map(bas).filter(Boolean))]
    .filter((e) => !/@klocka\.immo$/.test(e) && !estEquipe(e));
}

/** Pure : qui entre, qui sort, entre deux états d'un projet. */
export function difference(avant, apres, estEquipe = () => false) {
  const a = new Set(clientsDuProjet(avant, estEquipe));
  const b = new Set(clientsDuProjet(apres, estEquipe));
  return { ajoutes: [...b].filter((e) => !a.has(e)), retires: [...a].filter((e) => !b.has(e)) };
}

function equipeSelonLesComptes() {
  const roles = new Map(db.prepare("SELECT LOWER(json_extract(data, '$.email')) AS e, json_extract(data, '$.role') AS r FROM records WHERE entity = 'User'").all().map((x) => [x.e, x.r]));
  return (e) => ['admin', 'mandataire'].includes(roles.get(e));
}

/** Garde une ligne par client ajouté ou retiré. Ne lève jamais : l'enregistrement du projet passe avant. */
export function noterAssignations(avant, apres, par = auteur, { le = new Date().toISOString() } = {}) {
  try {
    if (!apres?.id) return 0;
    const { ajoutes, retires } = difference(avant, apres, equipeSelonLesComptes());
    for (const email of ajoutes) Records.create('AssignationProjet', { projet_id: apres.id, email, action: 'ajoute', par: par || null, le });
    for (const email of retires) Records.create('AssignationProjet', { projet_id: apres.id, email, action: 'retire', par: par || null, le });
    // Le brief avant la présentation, pour celui qui assigne (19 déc. 2026, Jules) : server/brief-presentation.js.
    if (ajoutes.length) noterBriefs(apres, ajoutes, par, { le });
    return ajoutes.length + retires.length;
  } catch (e) {
    console.warn('[assignations] note impossible :', e?.message || e);
    return 0;
  }
}

ecouterProjets((avant, apres, par) => noterAssignations(avant, apres, par || auteur));

/** Pure : le premier et le dernier jour d'une période, en bornes ISO (le dernier jour compris). */
export function bornes(du, au, maintenant = new Date()) {
  const jour = (t) => (/^\d{4}-\d{2}-\d{2}$/.test(String(t || '')) ? String(t) : null);
  const debutMois = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const d = jour(du) || debutMois;
  const a = jour(au) || maintenant.toISOString().slice(0, 10);
  const [x, y] = d <= a ? [d, a] : [a, d];
  return { du: x, au: y, depuis: `${x}T00:00:00.000Z`, jusqua: new Date(Date.parse(`${y}T00:00:00.000Z`) + JOUR).toISOString() };
}

/** La première visite de chaque client sur chaque projet : « email|projet » → date. */
function premieresVisites(emails) {
  const vues = new Map();
  if (!emails.length) return vues;
  const lignes = db.prepare(`SELECT LOWER(json_extract(data, '$.par')) AS e, json_extract(data, '$.url') AS u, json_extract(data, '$.le') AS le FROM records
    WHERE entity = 'VisitePage' AND LOWER(json_extract(data, '$.par')) IN (${emails.map(() => '?').join(',')})`).all(...emails);
  for (const l of lignes) {
    let id = null;
    try { id = new URL(l.u, 'https://x').searchParams.get('id'); } catch { /* adresse illisible */ }
    if (!id || !l.le) continue;
    const k = `${l.e}|${id}`;
    if (!vues.has(k) || l.le < vues.get(k)) vues.set(k, l.le);
  }
  return vues;
}

/**
 * Les assignations d'une période : une ligne par projet et par client, datée, la plus récente d'abord, avec les totaux
 * (assignations, projets, clients). Une assignation retirée ensuite reste comptée : le projet a été présenté.
 */
export function assignationsDeLaPeriode({ du, au, maintenant = new Date() } = {}) {
  const b = bornes(du, au, maintenant);
  const { lignes, projets, retireLe, noms } = toutesLesAssignations();
  const dans = lignes.filter((l) => l.le && l.le >= b.depuis && l.le < b.jusqua).map((l) => {
    const p = projets.get(l.projet_id);
    const retire = retireLe.get(`${l.email}|${l.projet_id}`);
    return {
      ...l,
      titre: p?.titre || p?.adresse_complete || 'Projet supprimé',
      ville: p?.ville || null,
      existe: !!p,
      client: noms.get(l.email) || l.email,
      encore: !!p && clientsDuProjet(p).includes(l.email),
      retire_le: retire && retire > l.le ? retire : null,
    };
  }).sort((x, y) => String(y.le).localeCompare(String(x.le)));

  return {
    du: b.du,
    au: b.au,
    nb_assignations: dans.length,
    nb_projets: new Set(dans.map((l) => l.projet_id)).size,
    nb_clients: new Set(dans.map((l) => l.email)).size,
    estimees: dans.filter((l) => l.estimee).length,
    lignes: dans,
  };
}

// Toutes les assignations, toutes dates, gardées tant qu'aucun projet, assignation ni compte n'est écrit, dix minutes au
// plus pour les premières visites (18 déc. 2026, Jules : « lecture des projets, beaucoup trop long ») : la fiche d'un client
// les demande toutes, et chaque appel décodait tous les projets entiers et relisait toutes les visites (1 s en local).
export const toutesLesAssignations = () => Records.garde('assignations:toutes', ['Project', 'AssignationProjet', 'User'], calculerAssignations);

function calculerAssignations() {
  const estEquipe = equipeSelonLesComptes();
  const projets = new Map(projetsLegers().map((p) => [p.id, p]));
  const journal = Records.list('AssignationProjet');
  const dejaDatees = new Set(journal.filter((j) => j.action === 'ajoute').map((j) => `${j.email}|${j.projet_id}`));
  const retireLe = new Map();
  for (const j of journal) if (j.action === 'retire') retireLe.set(`${j.email}|${j.projet_id}`, j.le);

  const lignes = journal.filter((j) => j.action === 'ajoute' && !estEquipe(j.email)).map((j) => ({ projet_id: j.projet_id, email: j.email, le: j.le, par: j.par || null, estimee: false }));
  // Les assignations d'avant le journal : estimées, jamais écrites.
  const anciennes = [];
  for (const p of projets.values()) for (const email of clientsDuProjet(p, estEquipe)) if (!dejaDatees.has(`${email}|${p.id}`)) anciennes.push({ p, email });
  const vues = premieresVisites([...new Set(anciennes.map((x) => x.email))]);
  for (const { p, email } of anciennes) lignes.push({ projet_id: p.id, email, le: vues.get(`${email}|${p.id}`) || p.created_date, par: null, estimee: true });

  const noms = new Map(db.prepare("SELECT LOWER(json_extract(data, '$.email')) AS e, json_extract(data, '$.full_name') AS n FROM records WHERE entity = 'User'").all().map((x) => [x.e, x.n]));
  return { lignes, projets, retireLe, noms };
}
