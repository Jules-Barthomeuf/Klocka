// « Où on en est » dans le résumé d'un client (18 déc. 2026, Jules : « le résumé résume le call ; il faut aussi où on en
// est : on lui a présenté des biens, est-ce qu'il y a eu une offre ou pas » ; « s'il n'a pas de budget défini, mettre
// environ le montant du projet qu'on lui a présenté »).
//
// Écrit par le code, sans IA, à chaque ouverture : ses rendez-vous (SeanceVisio), les projets qui lui sont assignés et
// ceux dont on a parlé en rendez-vous (FicheDossier.dits.projets), ses transactions de Twenty (les offres : LOI, offre
// acceptée ou refusée, compromis…). Rien n'est écrit, ni sur la fiche ni dans Twenty.

import { Records } from '../db.js';
import { montant } from '../montants.js';

const jourLong = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
const bas = (e) => String(e || '').toLowerCase().trim();
const prixDuProjet = (p) => Number(p?.prix_acquisition) || Number(p?.sim_prix_bien_fai) || Number(p?.sim_prix_bien_negocie) || null;
const liste = (mots, n = 4) => (mots.length <= n ? mots : [...mots.slice(0, n), `${mots.length - n} autre${mots.length - n > 1 ? 's' : ''}`]).join(', ').replace(/, ([^,]*)$/, ' et $1');

/**
 * Pure : les phrases de « Où on en est » et le budget estimé.
 * `seances` : [{ debut, type }] ; `projets` : [{ nom, prix }] (assignés) ; `dits` : [{ nom, avis, projet_id }] (dits en
 * rendez-vous) ; `transactions` : [{ statut, bien, nom, prix, en_cours, finie, arretee }] ; `budget` : celui de sa fiche.
 */
export function ouOnEnEst({ seances = [], projets = [], dits = [], transactions = [], budget = null } = {}) {
  const lignes = [];
  const rdv = [...seances].filter((s) => s?.debut).sort((a, b) => String(b.debut).localeCompare(String(a.debut)));
  if (rdv.length) {
    const presentations = rdv.filter((s) => s.type === 'presentation').length;
    const sorte = rdv[0].type === 'presentation' ? 'une présentation' : 'un appel de stratégie';
    lignes.push(`${rdv.length} rendez-vous${presentations ? ` dont ${presentations} présentation${presentations > 1 ? 's' : ''}` : ''} ; le dernier le ${jourLong(rdv[0].debut)}, ${sorte}.`);
  } else lignes.push('Aucun rendez-vous enregistré.');

  // Les projets : ceux qui lui sont assignés, puis ceux dont on a parlé en rendez-vous, chacun une fois ; sous chacun, son
  // avis et ce qu'il en a dit, avec le rendez-vous et le moment (18 déc. 2026, Jules : « sous les projets présentés,
  // pouvoir voir leur avis et voir la transcription »).
  const ditsDe = (nom, id) => dits.filter((d) => (id && d.projet_id === id) || bas(d.nom) === bas(nom));
  const vus = new Set();
  const projets_presentes = [];
  for (const p of [...projets, ...dits.map((d) => ({ id: d.projet_id || null, nom: d.nom, prix: null }))]) {
    const k = bas(p.nom);
    if (!k || vus.has(k) || (p.id && vus.has(`id:${p.id}`))) continue;
    vus.add(k); if (p.id) vus.add(`id:${p.id}`);
    const siens = ditsDe(p.nom, p.id);
    const avis = siens.map((d) => d.avis).find((a) => a && !/^(neutre|inconnu|non dit)$/i.test(a)) || null;
    projets_presentes.push({ id: p.id || null, nom: p.nom, prix: p.prix ? montant(p.prix) : null, avis, dits: siens });
  }
  lignes.push(projets_presentes.length
    ? `Projet${projets_presentes.length > 1 ? 's' : ''} présenté${projets_presentes.length > 1 ? 's' : ''} : ${liste(projets_presentes.map((p) => `${p.nom}${p.prix ? ` (${p.prix})` : ''}${p.avis ? `, ${String(p.avis).toLowerCase()}` : ''}`))}.`
    : 'Aucun projet présenté pour l\'instant.');

  // Les offres : ses transactions de Twenty, en cours d'abord.
  if (transactions.length) {
    const dites = transactions.slice(0, 3).map((t) => `${t.statut || 'transaction ouverte'}${t.bien || t.nom ? ` sur ${t.bien || t.nom}` : ''}${t.prix ? `, ${t.prix}` : ''}`);
    const enCours = transactions.filter((t) => t.en_cours).length;
    lignes.push(`Offre${transactions.length > 1 ? 's' : ''} : ${liste(dites, 3)}${enCours ? '' : ' ; aucune en cours'}.`);
  } else lignes.push('Pas d\'offre pour l\'instant.');

  // Le budget estimé, d'après les projets présentés : montré par l'écran quand la case Budget de sa fiche est vide.
  const prix = projets.map((p) => p.prix).filter((x) => x > 0).sort((a, b) => a - b);
  const budget_estime = !(Number(budget) > 0) && prix.length ? { min: prix[0], max: prix[prix.length - 1], texte: prix.length > 1 && prix[0] !== prix[prix.length - 1] ? `entre ${montant(prix[0])} et ${montant(prix[prix.length - 1])}` : `environ ${montant(prix[prix.length - 1])}`, projets: prix.length } : null;
  return { lignes, projets_presentes, budget_estime };
}

/** Les projets assignés à cette adresse, avec leur prix. */
export function projetsAssignes(email) {
  const e = bas(email);
  if (!e) return [];
  return Records.list('Project').filter((p) => !p.archived && [p.client_email, ...(p.client_emails || [])].some((x) => bas(x) === e))
    .map((p) => ({ id: p.id, nom: p.titre || String(p.adresse_complete || '').split(',')[0] || 'Projet', prix: prixDuProjet(p) }));
}

/** « Où on en est » d'une fiche client : `twentyId`, `email`, `transactions` (déjà lues par la route), `budget`. */
export function ouOnEnEstDuClient({ cle = null, twentyId = null, email = null, transactions = [], budget = null } = {}) {
  const seances = twentyId ? Records.filter('SeanceVisio', { client_twenty_id: twentyId }).filter((s) => !s.essai && s.etat !== 'abandonnee') : [];
  const f = cle ? Records.findBy('FicheDossier', 'cle', cle) : null;
  return ouOnEnEst({ seances, projets: projetsAssignes(email), dits: f?.dits?.projets || [], transactions, budget });
}

// Le Kanban des clients (18 déc. 2026, Jules : « mets ça dans un tableau comme le Kanban des transactions du Dashboard ») :
// une colonne par endroit où on en est avec le client. Écrit par le code, sans IA, à chaque lecture de la liste.
export const ETAPES_CLIENT = [
  ['nouveau', 'Pas encore rencontré'], ['rdv', 'Rendez-vous fait'], ['projet', 'Projet présenté'],
  ['offre', 'Offre en cours'], ['compromis', 'Compromis'], ['signe', 'Signé'],
];

/** Pure : où on en est avec un client, en un mot, et ce qui le dit. `transactions` : les siennes (transactionLisible). */
export function etapeClient({ rdv = 0, projets = [], transactions = [], groupe = null, budget = null } = {}) {
  const enCours = transactions.filter((t) => t.en_cours);
  const compromis = enCours.find((t) => /compromis/i.test(t.statut || ''));
  const etape = transactions.some((t) => t.finie) || groupe === 'signes' ? 'signe' : compromis ? 'compromis' : enCours.length ? 'offre'
    : projets.length ? 'projet' : rdv ? 'rdv' : 'nouveau';
  const t = compromis || enCours[0] || transactions.find((x) => x.finie) || null;
  const prix = projets.map((p) => p.prix).filter((x) => x > 0).sort((a, b) => a - b);
  return {
    etape, rdv, projets: projets.length,
    offre: t ? `${t.statut || 'Transaction'}${t.bien || t.nom ? ` · ${t.bien || t.nom}` : ''}` : null,
    budget_estime: !(Number(budget) > 0) && prix.length ? Math.round((prix[0] + prix[prix.length - 1]) / 2) : null,
  };
}

/** Les étapes de tous les clients de la liste du Dashboard ({ id, nom, email, budget, groupe }) : un passage par table. */
export async function etapesDesClients(clients = [], { transactions = null } = {}) {
  const rdv = new Map();
  for (const s of Records.list('SeanceVisio')) if (!s.essai && s.etat !== 'abandonnee' && s.client_twenty_id) rdv.set(s.client_twenty_id, (rdv.get(s.client_twenty_id) || 0) + 1);
  const projets = new Map();
  for (const p of Records.list('Project')) {
    if (p.archived) continue;
    for (const e of new Set([p.client_email, ...(p.client_emails || [])].map(bas).filter(Boolean))) {
      if (!projets.has(e)) projets.set(e, []);
      projets.get(e).push({ id: p.id, prix: prixDuProjet(p) });
    }
  }
  let lignes = transactions;
  if (!lignes) { try { lignes = await (await import('./transactions-client.js')).toutes(); } catch { lignes = []; } }
  const { siennes } = await import('./transactions-client.js');
  const out = new Map();
  for (const c of clients) {
    const f = Records.findBy('FicheDossier', 'cle', `twenty:clients:${c.id}`);
    const dits = (f?.dits?.projets || []).map((d) => ({ id: d.projet_id || `dit:${bas(d.nom)}`, prix: null }));
    const assignes = projets.get(bas(c.email)) || [];
    const tous = [...assignes, ...dits.filter((d) => !assignes.some((a) => a.id === d.id))];
    out.set(c.id, etapeClient({ rdv: rdv.get(c.id) || 0, projets: tous, transactions: siennes(lignes, { twentyId: c.id, nom: c.nom }), groupe: c.groupe, budget: c.budget }));
  }
  return out;
}
