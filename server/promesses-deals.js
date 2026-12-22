// Les promesses d'un deal (20 déc. 2026, Jules : l'onglet Transactions du Dashboard, « Priorités : à sauver, on attend,
// dans les temps ; elle répond à "je fais quoi maintenant ?" »). Une promesse, c'est ce qu'un côté a dit qu'il ferait, et
// pour quand : « Nous » (l'équipe : envoyer le compromis, rappeler la banque) ou « Eux » (le vendeur, l'agent, le
// notaire, le client : les PV d'AG, la réponse à l'offre). La priorité d'un deal se calcule à partir d'elles, sans IA :
//   - à sauver : une promesse ouverte a passé sa date, d'un côté ou de l'autre ;
//   - on attend : la prochaine promesse est la leur, dans les temps ;
//   - dans les temps : la prochaine promesse est la nôtre, dans les temps ;
//   - rien de prévu : aucune promesse ouverte (à poser).
// Qui a la balle : le côté de la prochaine promesse (la plus en retard d'abord, puis la plus proche).
//
// Les échanges : le journal court du deal (un appel, un mail, une visite racontés en une phrase), le plus récent d'abord.
// Rien de tout cela ne part dans Twenty : clé « objet:id » de la transaction, comme SuiviDeal (server/suivi-deals.js).

import { Records } from './db.js';
import { COTES, jourIso, ordonner, prioriteDe } from './promesses-calcul.js';
import { derniersContacts, joursPerdusParNous } from './fiche-deal-calcul.js';

export const PROMESSE = 'PromesseDeal';
export const ECHANGE = 'EchangeDeal';
export { COTES, GROUPES, messagePret, ordonner, ouverte, prioriteDe } from './promesses-calcul.js';

const erreur = (message) => Object.assign(new Error(message), { status: 400 });

// ---------------------------------------------------------------------------
// Lecture et écriture
// ---------------------------------------------------------------------------

const cleDeal = (objet, id) => {
  if (!objet || !id) throw erreur('Transaction inconnue.');
  return `${objet}:${id}`;
};

/** Toutes les promesses, rangées par deal. */
export function promessesParCle() {
  const m = new Map();
  for (const p of Records.list(PROMESSE)) {
    if (!m.has(p.cle)) m.set(p.cle, []);
    m.get(p.cle).push(p);
  }
  return m;
}

/** Pure : les valeurs reçues de l'écran pour une promesse. `neuve` : texte et côté obligatoires. */
export function valeursPromesse(v = {}, { neuve = false } = {}) {
  const out = {};
  if (neuve || 'cote' in v) {
    if (!COTES.includes(v.cote)) throw erreur('Dites qui promet : Nous ou Eux.');
    out.cote = v.cote;
  }
  if (neuve || 'texte' in v) {
    const t = String(v.texte || '').trim().slice(0, 300);
    if (!t) throw erreur('Écrivez la promesse.');
    out.texte = t;
  }
  if ('qui' in v) out.qui = String(v.qui || '').trim().slice(0, 80) || null;
  if ('echeance' in v) out.echeance = jourIso(v.echeance);
  // Sans date (21 déc. 2026) : le jour où relancer, ou la promesse à attendre avant de commencer celle-ci.
  if ('relance_le' in v) out.relance_le = jourIso(v.relance_le);
  if ('apres_id' in v) out.apres_id = String(v.apres_id || '').trim().slice(0, 60) || null;
  if ('faite' in v) out.faite_le = v.faite ? new Date().toISOString().slice(0, 10) : null;
  if ('annulee' in v) out.annulee = !!v.annulee;
  return out;
}

const sansAccents = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Les appels du client d'un deal (21 déc. 2026, Jules : « on va pouvoir accéder aux transcriptions des appels » sur la
 * fiche du deal) : ceux enregistrés ou collés sur sa fiche client (AppelClient), retrouvée par son nom tel que Twenty le
 * donne sur la transaction. Sans IA, le plus récent d'abord.
 */
export function appelsDuClient(nom) {
  const n = sansAccents(nom);
  if (!n) return [];
  const ids = new Set(Records.list('DemandeClient').filter((d) => sansAccents(d.client_nom) === n).map((d) => d.id));
  if (!ids.size) return [];
  return Records.list('AppelClient').filter((a) => ids.has(a.client_id) && !a.annule_le && a.le)
    .sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 20)
    .map((a) => ({ id: a.id, le: a.le, par: a.par || null, source: a.source || null, duree_s: a.duree_s || null, resume: a.resume || null, transcription: a.transcription || a.resume_colle || null }));
}

/**
 * Les appels avec l'agent d'un deal (22 déc. 2026, Jules : les appels enregistrés par la notification du portable, comme
 * ceux du mode appel, se voient dans l'historique du deal), par son nom ; sans les essais, le plus récent d'abord.
 */
export function appelsDeLAgent(nom) {
  const n = sansAccents(nom);
  if (!n) return [];
  const fiches = new Set(Records.list('AgentImmo').filter((f) => sansAccents(f.nom) === n).map((f) => f.id));
  return Records.list('AppelAgent').filter((a) => !a.essai && !a.annule_le && a.le && (sansAccents(a.agent) === n || fiches.has(a.agent_id)))
    .sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 20)
    .map((a) => ({ id: a.id, le: a.le, par: a.par || null, sens: a.sens || null, duree_s: a.duree_s || null, resume: a.resume || null, transcription: a.transcription_gardee || a.transcription || null }));
}

/** Le dernier appel passé à l'agent d'un deal (mode appel de la Prospection), par son nom ; sans les essais. */
export function dernierAppelAgent(nom) {
  const n = sansAccents(nom);
  if (!n) return null;
  return Records.list('AppelAgent').filter((a) => !a.essai && !a.annule_le && a.le && sansAccents(a.agent) === n)
    .map((a) => String(a.le)).sort().pop() || null;
}

/**
 * La fiche de suite d'un deal : ses promesses (ouvertes d'abord), ses derniers échanges, les appels de son client, les
 * étapes passées, et ce que Klocka retient (prêt, apport, banques, personnes : SuiviDeal, jamais écrit dans Twenty).
 */
export function suiteDuDeal({ objet, id, client = null, agent = null, aujourdhui = new Date().toISOString().slice(0, 10) }) {
  const cle = cleDeal(objet, id);
  const promesses = Records.filter(PROMESSE, { cle }).filter((p) => !p.annulee);
  const ouvertes = ordonner(promesses);
  const tenues = promesses.filter((p) => p.faite_le).sort((a, b) => String(b.faite_le).localeCompare(String(a.faite_le))).slice(0, 10);
  const tous = Records.filter(ECHANGE, { cle }).sort((a, b) => String(b.le || b.created_date).localeCompare(String(a.le || a.created_date)));
  const appels = appelsDuClient(client);
  const etape = Records.findBy('SuiviTransactionEtape', 'cle', cle);
  const suivi = Records.findBy('SuiviDeal', 'cle', cle);
  const vivants = (l) => (Array.isArray(l) ? l.filter((x) => !x.retire) : []);
  return {
    cle, ouvertes, tenues, echanges: tous.slice(0, 20), appels, appels_agent: appelsDeLAgent(agent), priorite: prioriteDe(promesses, aujourdhui),
    perdus_par_nous: joursPerdusParNous(promesses, aujourdhui),
    dernier_echange: [tous[0]?.le || tous[0]?.created_date, appels[0]?.le].filter(Boolean).sort().pop() || null,
    contacts: derniersContacts({ echanges: tous, appels, agent: dernierAppelAgent(agent) }),
    etapes: etape ? [...(etape.passages || []), { statut: etape.statut, depuis: etape.depuis }] : [],
    suivi: {
      pret: suivi?.pret || null, apport: suivi?.apport || null, financement: suivi?.financement || null,
      limite_pret: suivi?.echeances?.pret || null, banques: vivants(suivi?.banques), personnes: vivants(suivi?.personnes),
    },
  };
}

/** Une promesse posée sur un deal (à la main, ou par la carte de fin d'appel : `source`). */
export function creerPromesse({ objet, id, valeurs, par = null, source = 'main' }) {
  const cle = cleDeal(objet, id);
  const v = valeursPromesse(valeurs, { neuve: true });
  return { ok: true, promesse: Records.create(PROMESSE, { cle, ...v, source, par }) };
}

export function modifierPromesse({ pid, valeurs, par = null }) {
  const vu = Records.get(PROMESSE, pid);
  if (!vu) throw Object.assign(new Error('Promesse introuvable.'), { status: 404 });
  const v = valeursPromesse(valeurs);
  if (!Object.keys(v).length) throw erreur('Rien à écrire.');
  return { ok: true, promesse: Records.update(PROMESSE, pid, { ...v, maj_par: par }) };
}

/** Retirer une promesse posée par erreur : marquée annulée, jamais effacée. */
export function retirerPromesse({ pid, par = null }) {
  return modifierPromesse({ pid, valeurs: { annulee: true }, par });
}

/** Un échange raconté en une phrase (un appel, un mail, une visite). */
export function ajouterEchange({ objet, id, texte, par = null, source = 'main' }) {
  const cle = cleDeal(objet, id);
  const t = String(texte || '').trim().slice(0, 1000);
  if (!t) throw erreur("Écrivez l'échange.");
  return { ok: true, echange: Records.create(ECHANGE, { cle, texte: t, le: new Date().toISOString(), par, source }) };
}
