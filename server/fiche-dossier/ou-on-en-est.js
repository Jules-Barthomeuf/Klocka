// « Où on en est » dans le résumé d'un client (18 déc. 2026, Jules : « le résumé résume le call ; il faut aussi où on en
// est : on lui a présenté des biens, est-ce qu'il y a eu une offre ou pas » ; « s'il n'a pas de budget défini, mettre
// environ le montant du projet qu'on lui a présenté »).
//
// Écrit par le code, sans IA, à chaque ouverture : ses rendez-vous (SeanceVisio), les projets qui lui sont assignés et
// ceux dont on a parlé en rendez-vous (FicheDossier.dits.projets), ses transactions de Twenty (les offres : LOI, offre
// acceptée ou refusée, compromis…). Rien n'est écrit, ni sur la fiche ni dans Twenty.

import { Records } from '../db.js';
import { montant } from '../montants.js';
import { projetsLegers } from '../lectures-legeres.js';

const jourLong = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' }) : null);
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
  for (const p of [...projets, ...dits.map((d) => ({ id: d.projet_id || null, nom: d.nom, prix: null, pourquoi: [] }))]) {
    const k = bas(p.nom);
    if (!k || vus.has(k) || (p.id && vus.has(`id:${p.id}`))) continue;
    vus.add(k); if (p.id) vus.add(`id:${p.id}`);
    const siens = ditsDe(p.nom, p.id);
    const avis = siens.map((d) => d.avis).find((a) => a && !/^(neutre|inconnu|non dit)$/i.test(a)) || null;
    // D'où on le sait (18 déc. 2026, Jules : « comment tu sais ce qu'on a présenté à qui ? »).
    const enRdv = [...new Set(siens.map((d) => d.le).filter(Boolean).map((le) => `en rendez-vous le ${jourCourt(le)}`))];
    const pourquoi = [...(p.pourquoi || []), ...(enRdv.length ? enRdv : siens.length ? ['dit en rendez-vous'] : [])];
    projets_presentes.push({ id: p.id || null, nom: p.nom, prix: p.prix ? montant(p.prix) : null, avis, dits: siens, pourquoi });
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

// Ce qu'on a présenté à qui (18 déc. 2026, Jules : « comment tu sais ce qu'on a présenté à qui ? règle ça »). Quatre
// sources, chacune dite sur la ligne du projet :
//   1. les projets assignés à l'une de ses adresses (Project.client_email, client_emails) ;
//   2. le journal des assignations (AssignationProjet) : un projet retiré ensuite a quand même été présenté ;
//   3. ses offres de Twenty : une transaction dont le bien a l'adresse d'un projet de la plateforme ;
//   4. les rendez-vous lus par Haiku : les projets dont il a parlé (dits).
// Ses adresses : toutes celles de sa ligne Twenty, son compte de la plateforme retrouvé (FicheDossier.compte_email, par
// l'adresse ou le même nom), celle de sa demande ; jamais une adresse de l'équipe.
const estEquipe = (e) => /@klocka\.immo$/.test(e) || ['admin', 'mandataire'].includes(Records.findBy('User', 'email', e)?.role);

/** Les adresses d'un client, sans l'équipe. */
export function adressesDuClient({ cle = null, twentyId = null, emails = [] } = {}) {
  const f = cle ? Records.findBy('FicheDossier', 'cle', cle) : null;
  const d = twentyId ? Records.filter('DemandeClient', { twenty_id: twentyId }) : [];
  return [...new Set([...emails, f?.compte_email, ...d.map((x) => x.client_email)].map(bas).filter(Boolean))].filter((e) => !estEquipe(e));
}

/** Pure : un projet a-t-il l'adresse du bien d'une transaction ? */
async function rapprocheurAdresses() {
  const { cleAdresse, memeAdresse } = await import('../suivi-transactions.js');
  return (bien, projet) => {
    const a = cleAdresse(bien);
    if (!a || !projet.adresse_complete) return false;
    const ville = String(projet.adresse_complete).split(',').pop().replace(/\d{5}/, '').trim();
    return memeAdresse(a, cleAdresse(projet.adresse_complete, ville));
  };
}

/**
 * Les projets présentés à un client : `emails` (adressesDuClient), `transactions` (les siennes, lisibles). Rend
 * [{ id, nom, prix, le, pourquoi: [« assigné le 3 déc. 2026 », « offre : LOI en cours »…] }], le plus récent d'abord.
 */
export async function projetsDuClient({ emails = [], transactions = [] } = {}) {
  const es = new Set(emails.map(bas).filter(Boolean));
  // Les projets d'essai (« Essai comparaison · MACSF ») ne sont présentés à personne.
  // En quelques champs, gardés tant qu'aucun projet n'est écrit (18 déc. 2026, Jules : « lecture des projets, beaucoup trop
  // long ») : chaque fiche client, et chaque client des étapes du Dashboard, décodait tous les projets entiers.
  const tous = projetsLegers().filter((p) => !p.essai && !p.test && !/^essai\b/i.test(String(p.titre || '').trim()));
  const parId = new Map(tous.map((p) => [p.id, p]));
  const out = new Map();
  const ajouter = (p, pourquoi, le = null) => {
    if (!p) return;
    const x = out.get(p.id) || { id: p.id, nom: p.titre || String(p.adresse_complete || '').split(',')[0] || 'Projet', prix: prixDuProjet(p), le: null, pourquoi: [] };
    if (!x.pourquoi.includes(pourquoi)) x.pourquoi.push(pourquoi);
    if (le && (!x.le || le > x.le)) x.le = le;
    out.set(p.id, x);
  };
  if (es.size) {
    const journal = Records.list('AssignationProjet').filter((j) => es.has(bas(j.email)));
    const ajoutLe = new Map();
    for (const j of journal) if (j.action === 'ajoute' && (!ajoutLe.has(j.projet_id) || j.le < ajoutLe.get(j.projet_id))) ajoutLe.set(j.projet_id, j.le);
    for (const p of tous) {
      if (![p.client_email, ...(p.client_emails || [])].some((e) => es.has(bas(e)))) continue;
      const le = ajoutLe.get(p.id) || null;
      ajouter(p, le ? `assigné le ${jourCourt(le)}` : 'assigné sur la plateforme', le || p.created_date || null);
    }
    for (const j of journal.filter((x) => x.action === 'retire')) {
      if (out.has(j.projet_id)) continue;
      ajouter(parId.get(j.projet_id), `assigné puis retiré le ${jourCourt(j.le)}`, ajoutLe.get(j.projet_id) || j.le);
    }
  }
  const avecBien = transactions.filter((t) => t.bien);
  if (avecBien.length) {
    const meme = await rapprocheurAdresses();
    for (const t of avecBien) for (const p of tous) if (!p.archived && meme(t.bien, p)) ajouter(p, `offre : ${String(t.statut || 'transaction ouverte').toLowerCase()}`, t.jalons?.[0]?.le ? `${t.jalons[0].le}T12:00:00.000Z` : null);
  }
  return [...out.values()].sort((a, b) => String(b.le || '').localeCompare(String(a.le || '')));
}

/** Compatibilité : les projets assignés à une adresse (sans journal ni offres). */
export function projetsAssignes(email) {
  const e = bas(email);
  if (!e) return [];
  return projetsLegers().filter((p) => !p.archived && [p.client_email, ...(p.client_emails || [])].some((x) => bas(x) === e))
    .map((p) => ({ id: p.id, nom: p.titre || String(p.adresse_complete || '').split(',')[0] || 'Projet', prix: prixDuProjet(p) }));
}

/** « Où on en est » d'une fiche client : `twentyId`, `emails` (ou `email`), `transactions` (déjà lues par la route). */
export async function ouOnEnEstDuClient({ cle = null, twentyId = null, email = null, emails = [], transactions = [], budget = null } = {}) {
  const seances = twentyId ? Records.filter('SeanceVisio', { client_twenty_id: twentyId }).filter((s) => !s.essai && s.etat !== 'abandonnee') : [];
  const f = cle ? Records.findBy('FicheDossier', 'cle', cle) : null;
  const projets = await projetsDuClient({ emails: adressesDuClient({ cle, twentyId, emails: [email, ...emails] }), transactions });
  return ouOnEnEst({ seances, projets, dits: f?.dits?.projets || [], transactions, budget });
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

/** Les étapes de tous les clients de la liste du Dashboard ({ id, nom, emails, budget, groupe }). */
export async function etapesDesClients(clients = [], { transactions = null } = {}) {
  const rdv = new Map();
  for (const s of Records.list('SeanceVisio')) if (!s.essai && s.etat !== 'abandonnee' && s.client_twenty_id) rdv.set(s.client_twenty_id, (rdv.get(s.client_twenty_id) || 0) + 1);
  let lignes = transactions;
  if (!lignes) { try { lignes = await (await import('./transactions-client.js')).toutes(); } catch { lignes = []; } }
  const { siennes } = await import('./transactions-client.js');
  const out = new Map();
  for (const c of clients) {
    const cle = `twenty:clients:${c.id}`;
    const f = Records.findBy('FicheDossier', 'cle', cle);
    const siennesT = siennes(lignes, { twentyId: c.id, nom: c.nom });
    const projets = await projetsDuClient({ emails: adressesDuClient({ cle, twentyId: c.id, emails: c.emails || [c.email] }), transactions: siennesT });
    const vus = new Set(projets.map((p) => p.id));
    const dits = (f?.dits?.projets || []).filter((d) => !d.projet_id || !vus.has(d.projet_id)).map((d) => ({ id: d.projet_id || `dit:${bas(d.nom)}`, prix: null }));
    const tous = [...projets, ...dits.filter((d, i, l) => l.findIndex((x) => x.id === d.id) === i)];
    out.set(c.id, etapeClient({ rdv: rdv.get(c.id) || 0, projets: tous, transactions: siennesT, groupe: c.groupe, budget: c.budget }));
  }
  return out;
}
