// Les relances de chacun (1er déc. 2026, Jules). Remplace la liste partagée de la page Relances (spec du 8 oct.) :
//
// - Un agent, un analyste : celui qui l'a appelé le premier le garde, ses relances aussi. Personne d'autre ne les
//   prend, même longtemps après (« Coralie ne peut pas prendre un agent qu'a appelé Maxime »). L'analyste est le
//   référent de la fiche de l'agent (AgentImmo.referent), ou celui de l'agence quand elle n'a pas de fiche.
// - Quand l'historique ne le dit pas (deux analystes l'ont appelé, ou un ancien de l'équipe), on demande à ceux
//   qui l'ont eu : « Est-ce à toi ? ». Oui : l'agent est à lui, ses relances passent dans les siennes. Non : on ne
//   le lui redemande plus.
// - Cinq relances par jour, dans « À faire » : le lot du jour se fige à la première lecture ; ce qui est fait reste
//   coché, et rien ne vient le remplacer. Les cinq faites : « Bravo », et « 5 de plus » en ajoute. Rien ne s'accumule :
//   après une absence, c'est cinq, pas dix ; ce qui a été fait en avance fait avancer la file des jours suivants.
// - L'ordre : un engagement daté d'abord (« vous m'aviez dit en septembre »), puis un bien jugé à annoncer, une
//   fiche promise, un agent qui n'a pas décroché, le point mensuel ; à motif égal, la plus ancienne.
// - Chaque relance a, dans le mode appel, le dernier échange résumé, le mail parti ou non, et la façon de
//   reprendre (reprise()) : écrit une fois par l'IA, gardé tant que rien ne change.

import { Records } from '../db.js';
import * as R from './regles.js';
import { EQUIPE, prenomDe } from './equipe.js';
import { MODELE_LEGER } from '../modeles.js';
import { SANS_RELANCES } from './niveaux.js';

// Quinze par jour (10 déc. 2026, Jules : « liste du jour, 15 appels maximum par analyste »).
export const PAR_JOUR = 15;
const LOT = 'LotRelances';
const APPEL = 'AppelAgent';
const AGENCE = 'AgenceProspect';
const MODELE_RAPIDE = MODELE_LEGER;
/** L'ordre des cinq du jour (1er déc. 2026). */
// Depuis le 10 déc. 2026 : fiches sans réponse, puis clients de la zone, puis relances dues, puis agents A.
export const ORDRE = ['bien_retenu', 'bien_refuse', 'fiche_sans_reponse', 'reponse_mail', 'recherche_client', 'engagement', 'fiche_non_recue', 'retenter', 'point_mensuel', 'agent_a', 'point_b'];

const bas = (e) => String(e || '').trim().toLowerCase();
const DE_L_EQUIPE = new Set(EQUIPE.map((m) => m.email));
const deLEquipe = (e) => DE_L_EQUIPE.has(bas(e));
const prenomMaj = (e) => { const p = String(prenomDe(e) || ''); return p.charAt(0).toUpperCase() + p.slice(1); };

/** Pure : l'ordre des relances d'un analyste. */
export function ordonner(lignes) {
  const rang = (l) => { const i = ORDRE.indexOf(l.motif?.cle); return i < 0 ? ORDRE.length : i; };
  return [...lignes].sort((x, y) => rang(x) - rang(y) || String(x.le || '9').localeCompare(String(y.le || '9')) || String(x.nom || x.agence || '').localeCompare(String(y.nom || y.agence || ''), 'fr'));
}

/**
 * Pure : à qui est l'agent d'une ligne. `qui` : l'analyste ; sinon `candidats` : ceux à qui demander « Est-ce à
 * toi ? ». Un référent de l'équipe fait foi ; sinon, ceux de l'équipe qui l'ont appelé (ou à qui la ligne est
 * associée, qui l'ont envoyée en relance, ou que Twenty CRM nomme sûrement), moins ceux qui ont dit non. Un seul : il est à lui. Personne (un ancien
 * de l'équipe, rien de noté) : on le demande à toute l'équipe.
 */
export function proprietaireDe({ fiche = null, agence = null, appels = [], destinataires = [] } = {}) {
  // Les agents de Paul restent à lui, sans relances (10 déc. 2026, Jules : « si c'est à lui, c'est à lui »).
  if ([fiche?.referent, agence?.referent].map(bas).some((e) => SANS_RELANCES.has(e))) return { qui: null, candidats: [], sans_relances: true };
  const non = new Set([...(fiche?.pas_a_moi || []), ...(agence?.pas_a_moi || [])].map(bas));
  // Un référent qui a dit « Pas à moi » ne fait plus foi (2 déc. 2026, Jules).
  const ref = [fiche?.referent, agence?.referent].map(bas).find((e) => deLEquipe(e) && !non.has(e));
  if (ref) return { qui: ref, candidats: [ref] };
  const mc = agence?.monday_connu;
  const vus = [...appels].sort((x, y) => String(x.le).localeCompare(String(y.le))).map((x) => x.par);
  const sur = mc && (mc.confiance === 'sure' || ['téléphone', 'mail', 'un de ses agents'].includes(mc.par)) ? [mc.qui] : [];
  const parmi = [...new Set([...vus, ...(agence?.pour || []), agence?.en_relance?.par, ...sur].map(bas).filter(deLEquipe))].filter((e) => !non.has(e));
  if (parmi.length === 1) return { qui: parmi[0], candidats: parmi };
  if (parmi.length > 1) return { qui: null, candidats: parmi };
  if (sur.map(bas).some((e) => SANS_RELANCES.has(e))) return { qui: null, candidats: [], sans_relances: true };
  // Ceux de l'équipe à qui il écrit (15 déc. 2026, Jules : « on n'a pas les bonnes personnes : Coralie a Sébastien
  // Robic », un agent A d'un ancien de l'équipe, jamais appelé, qui envoie ses fiches à Jules) : en dernier recours,
  // avant de le donner à tout le monde. Un seul : il est à lui ; plusieurs : on leur demande.
  const ecrit = [...new Set(destinataires.map(bas).filter(deLEquipe))].filter((e) => !non.has(e));
  if (ecrit.length === 1) return { qui: ecrit[0], candidats: ecrit };
  if (ecrit.length > 1) return { qui: null, candidats: ecrit };
  // Personne de l'équipe ne l'a eu : il est à tout le monde (`personne`), le premier qui l'appelle le prend.
  return { qui: null, candidats: [...DE_L_EQUIPE].filter((e) => !non.has(e)), personne: true };
}

/** Ce qu'il faut pour juger les lignes : fiches, agences, appels validés par agent et par agence. */
function contexte() {
  const fiches = new Map(Records.list('AgentImmo').filter((x) => !x.essai).map((x) => [x.id, x]));
  const agences = new Map(Records.list(AGENCE).map((x) => [x.id, x]));
  const parAgent = new Map();
  const parAgence = new Map();
  const ajouter = (m, k, x) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
  for (const x of Records.list(APPEL)) {
    if (x.essai || x.essai_archive || x.etat !== 'valide') continue;
    ajouter(parAgent, x.agent_id, x);
    ajouter(parAgence, x.agence_id, x);
  }
  return { fiches, agences, parAgent, parAgence, boites: boitesParExpediteur() };
}

// Qui, dans l'équipe, reçoit les mails de chaque adresse (MailRecu : la boîte relue `compte`, l'expéditeur `de_email`) et
// les fiches de chaque agent (le dossier créé par un analyste depuis le mail d'un agent). Relu toutes les dix minutes au
// plus : la liste des relances revient toutes les deux minutes.
let boitesGardees = null;
export const oublierBoites = () => { boitesGardees = null; };
function boitesParExpediteur() {
  if (boitesGardees && Date.now() - boitesGardees.le < 600000) return boitesGardees.m;
  const m = new Map();
  const ajouter = (de, a) => { const k = bas(de); if (!k || !deLEquipe(a)) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(bas(a)); };
  for (const x of Records.champs('MailRecu', ['compte', 'de_email'])) ajouter(x.de_email, x.compte);
  for (const x of Records.champs('Deal', ['contact_agent_email', 'cree_par'])) ajouter(x.contact_agent_email, x.cree_par);
  boitesGardees = { le: Date.now(), m };
  return m;
}

/** Ceux de l'équipe qui reçoivent ses mails ou ses fiches, par les adresses de sa fiche (ou de l'agence). */
function destinatairesDe(l, ctx) {
  const f = ctx.fiches.get(l.agent_id) || null;
  const a = ctx.agences.get(l.agence_id) || null;
  const adresses = [...(f?.emails || []), ...(a?.emails || []), a?.email].filter(Boolean);
  return [...new Set(adresses.flatMap((e) => [...(ctx.boites.get(bas(e)) || [])]))];
}

function appelsDeLaLigne(l, ctx) {
  const vus = new Set();
  return [...(ctx.parAgent.get(l.agent_id) || []), ...(ctx.parAgence.get(l.agence_id) || [])].filter((x) => (vus.has(x.id) ? false : vus.add(x.id)));
}

const instantane = (l) => ({ decale_au: l.decale_au || null, cle: l.cle, agence_id: l.agence_id || null, agent_id: l.agent_id || null, nom: l.nom || null, agence: l.agence || null, ville: l.ville || null, telephone: l.telephone || null, motif: l.motif || null, le: l.le || null, niveau: l.niveau || null, raison: l.raison || null, partagee: !!l.partagee });

/** Pure : une relance du lot est faite si l'analyste a appelé l'agent ce jour-là, ou si elle n'est plus due. */
export function estFaite(item, { appelsDuJour = [], duesCles = new Set() } = {}) {
  // « Fait » à la main (4 déc. 2026, maquette Klocka-page-relances) : la relance faite autrement qu'au téléphone.
  if (item?.faite_main) return true;
  if (appelsDuJour.some((x) => (item.agent_id && x.agent_id === item.agent_id) || (item.agence_id && x.agence_id === item.agence_id))) return true;
  return !duesCles.has(item.cle);
}

/**
 * Pure : le lot du jour mis à jour. `lot` : celui déjà figé (ou null) ; `miennes` : mes relances dues, dans l'ordre ;
 * `cible` : combien le lot doit compter (cinq, plus cinq par « 5 de plus »). On complète seulement : rien ne sort.
 */
export function completerLot(items = [], miennes = [], cible = PAR_JOUR) {
  const dedans = new Set(items.map((x) => x.cle));
  const out = [...items];
  for (const l of miennes) {
    if (out.length >= cible) break;
    if (!dedans.has(l.cle)) { out.push(instantane(l)); dedans.add(l.cle); }
  }
  return out;
}

/**
 * Pure : les relances d'après, jour par jour (7 déc. 2026, Jules : « on voit les cinq du jour, et en dessous celles de
 * demain ; c'est toujours complet »). `lignes` : dans l'ordre, les dues d'abord ; chacune va au premier jour ouvré après
 * `jour` qui a encore de la place, jamais avant sa date. Rend les lignes avec `prevu`, dans l'ordre des jours.
 */
export function repartirParJour(lignes = [], jour, parJour = PAR_JOUR) {
  const pris = new Map();
  const demain = R.plusJoursOuvres(jour, 1);
  return lignes.map((l, i) => {
    let j = l.le && l.le > demain ? R.ouvre(l.le) : demain;
    while ((pris.get(j) || 0) >= parJour) j = R.plusJoursOuvres(j, 1);
    pris.set(j, (pris.get(j) || 0) + 1);
    return { ...l, prevu: j, i };
  }).sort((x, y) => x.prevu.localeCompare(y.prevu) || x.i - y.i).map(({ i, ...l }) => l);
}

/** Mes relances du jour (le lot figé, ce qui est fait), ce qui reste, et les agents dont on me demande s'ils sont à moi. */
/**
 * Décaler une relance (11 déc. 2026, Jules : « on a pris un jour de congé : on glisse le nom dans le jour qu'on veut ») :
 * un report noté à part (RelanceDecalee), relu par le lot du jour, le calendrier et le mode appel ; la relance vient au
 * jour choisi, plus avant. Un report passé ne compte plus : non faite, elle revient avec sa date d'origine.
 */
const DECALEE = 'RelanceDecalee';
export function decalages(moi, jour) {
  const out = new Map();
  const tous = Records.list(DECALEE).filter((x) => bas(x.par) === moi && x.jour >= jour).sort((x, y) => String(x.le).localeCompare(String(y.le)));
  for (const x of tous) { if (x.cle) out.set(`c:${x.cle}`, x.jour); if (x.agent_id) out.set(`a:${x.agent_id}`, x.jour); }
  return out;
}
const jourDecale = (d, l) => d.get(`c:${l.cle}`) || (l.agent_id ? d.get(`a:${l.agent_id}`) : null) || null;

export function decalerRelance({ cle = null, agent_id = null, jour = null } = {}, user, { maintenantD = new Date() } = {}) {
  const moi = bas(user?.email);
  const auj = R.jourDe(maintenantD);
  if (!cle && !agent_id) return { ok: false, error: 'Quelle relance ?' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jour || ''))) return { ok: false, error: 'Le jour est illisible.' };
  if (jour < auj) return { ok: false, error: 'On ne décale pas une relance dans le passé.' };
  if (R.ouvre(jour) !== jour) return { ok: false, error: 'Pas de relance le week-end.' };
  const x = Records.create(DECALEE, { cle: cle ? String(cle) : null, agent_id: agent_id ? String(agent_id) : null, jour, par: moi, le: maintenantD.toISOString() });
  return { ok: true, id: x.id, jour };
}

export function annulerDecalage(id, user) {
  const x = Records.get(DECALEE, String(id || ''));
  if (!x || bas(x.par) !== bas(user?.email)) return { ok: false, error: 'Report introuvable.' };
  Records.delete(DECALEE, x.id);
  return { ok: true };
}

export async function mesRelances(user, { maintenantD = new Date(), plus = false, tout = false } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const { relances } = await import('./relances.js');
  const r = await relances({ maintenantD });
  const ctx = contexte();
  const miennes = [];
  const partagees = [];
  const questions = [];
  const aQui = new Map();
  for (const l of r.lignes) {
    const p = proprietaireDe({ fiche: ctx.fiches.get(l.agent_id) || null, agence: ctx.agences.get(l.agence_id) || null, appels: appelsDeLaLigne(l, ctx), destinataires: destinatairesDe(l, ctx) });
    if (p.qui) aQui.set(l.cle, p.qui);
    if (p.qui === moi) miennes.push(l);
    // Un agent A sans analyste : en tête de la liste de tous (10 déc. 2026, Jules), le premier qui l'appelle le prend.
    else if (!p.qui && p.personne && l.niveau === 'A' && p.candidats.includes(moi)) partagees.push({ ...l, partagee: true });
    else if (!p.qui && p.candidats.includes(moi)) {
      const autres = p.candidats.filter((e) => e !== moi).map(prenomMaj);
      const appels = appelsDeLaLigne(l, ctx).filter((x) => deLEquipe(x.par)).sort((x, y) => String(y.le).localeCompare(String(x.le)));
      questions.push({ ...instantane(l), autres: autres.length <= 3 ? autres : [], toute_l_equipe: autres.length > 3, appels: appels.slice(0, 3).map((x) => ({ le: x.le, par: prenomMaj(x.par), issue: R.ISSUES[x.issue] || x.issue || null })) });
    }
  }
  const dec = decalages(moi, jour);
  const auJour = (l) => { const j = jourDecale(dec, l); return j ? { ...l, le: j, decale_au: j } : l; };
  const ordre0 = [...ordonner(partagees), ...ordonner(miennes)].map(auJour);
  const aVenir0 = (r.a_venir || []).filter((l) => proprietaireDe({ fiche: ctx.fiches.get(l.agent_id) || null, agence: ctx.agences.get(l.agence_id) || null, appels: appelsDeLaLigne(l, ctx), destinataires: destinatairesDe(l, ctx) }).qui === moi).map(auJour);
  // Une relance décalée à plus tard quitte les dues ; décalée à aujourd'hui, elle y entre.
  const ordre = [...ordre0.filter((l) => !l.decale_au || l.decale_au <= jour), ...aVenir0.filter((l) => l.decale_au && l.decale_au <= jour)];
  const aVenir = [...aVenir0.filter((l) => !(l.decale_au && l.decale_au <= jour)), ...ordre0.filter((l) => l.decale_au && l.decale_au > jour)];
  // Le lot du jour se remplit une fois, à la première lecture, puis seulement par « 5 de plus » (1er déc. 2026, Jules :
  // « si on l'a fait, on n'a pas une autre directe qui se remplace ; sinon c'est pas motivant ») : une relance faite ou
  // supprimée n'est jamais remplacée.
  let lot = Records.filter(LOT, { par: moi, jour })[0] || null;
  if (!lot) {
    lot = Records.create(LOT, { par: moi, jour, items: completerLot([], ordre, PAR_JOUR), plus: 0, cree_le: maintenantD.toISOString() });
    // Les mails Gmail des agents du jour relus en arrière-plan (11 déc. 2026) : un échange d'un collègue décale la
    // relance, une réponse la remet en tête. Jamais pendant les tests, et sans attendre.
    if (!process.env.NODE_TEST_CONTEXT) {
      const ids = (lot.items || []).map((x) => x.agent_id).filter(Boolean);
      import('./fil-gmail.js').then((G) => G.rafraichirAgents(ids)).catch(() => {});
    }
  }
  else if (plus || lot.a_completer > 0) {
    // « Pas à moi » libère sa place : la suivante la prend (2 déc. 2026), en plus de « 5 de plus ».
    const avant = (lot.items || []).length;
    const items = completerLot(lot.items || [], ordre, avant + (lot.a_completer || 0) + (plus ? PAR_JOUR : 0));
    const comble = Math.min(lot.a_completer || 0, items.length - avant);
    // Rien à écrire quand aucune relance n'attend (la lecture revient toutes les deux minutes).
    if (plus || items.length !== avant) lot = Records.update(LOT, lot.id, { items, a_completer: (lot.a_completer || 0) - comble, plus: (lot.plus || 0) + (plus ? 1 : 0) });
  }
  const items = lot.items || [];
  const duJour = Records.list(APPEL).filter((x) => !x.essai && x.etat === 'valide' && x.le && R.jourDe(new Date(x.le)) === jour);
  const appelsDuJour = duJour.filter((x) => bas(x.par) === moi);
  const duesCles = new Set(r.lignes.map((l) => l.cle));
  const dansLeLot = new Set(items.filter((x) => !((jourDecale(dec, x) || jour) > jour)).map((x) => x.cle));
  // Une relance supprimée reste comptée dans le lot (elle ne se remplace pas), sans se montrer.
  // Un agent partagé appelé par un autre aujourd'hui : il est pris, la ligne compte comme faite.
  // Une relance du lot décalée à un autre jour sort de la liste d'aujourd'hui (sans être remplacée, comme une supprimée).
  // Un agent partagé qui a trouvé son analyste depuis le tirage du lot, sans être appelé aujourd'hui (15 déc. 2026 :
  // ses mails vont à un seul de l'équipe), quitte le lot des autres ; appelé par un autre, il y reste, fait.
  const lignes = items.filter((x) => !x.supprimee && !((jourDecale(dec, x) || jour) > jour)).map((x) => ({ ...x, fait: estFaite(x, { appelsDuJour: x.partagee ? duJour : appelsDuJour, duesCles }) }))
    .filter((x) => !(x.partagee && !x.fait && aQui.get(x.cle) && aQui.get(x.cle) !== moi));
  const faites = lignes.filter((x) => x.fait).length;
  // Les questions : d'abord les plus urgentes, comme les relances.
  const qs = ordonner(questions);
  return {
    ok: true,
    jour,
    par_jour: PAR_JOUR,
    lot: lignes,
    faites,
    // Toutes celles du jour faites (ou supprimées) : « Bravo » et, s'il en reste, « 5 de plus ».
    terminees: items.length > 0 && faites === lignes.length,
    restantes: ordre.filter((l) => !dansLeLot.has(l.cle)).length,
    // Celles d'après, sous les relances du jour (colonne de la Prospection) : les dues hors du lot puis celles qui arrivent,
    // chacune avec le jour où elle viendra (`prevu`).
    suivantes: repartirParJour([...ordre, ...aVenir].filter((l) => !dansLeLot.has(l.cle)).map(instantane), jour).slice(0, 20),
    // Pour le calendrier : tout ce qui reste, avec sa date d'échéance, avant répartition.
    ...(tout ? { reste: [...ordre, ...aVenir].filter((l) => !dansLeLot.has(l.cle)).map(instantane) } : {}),
    questions: qs.slice(0, 5),
    questions_total: qs.length,
  };
}

/** « 5 de plus » : cinq relances de plus pour aujourd'hui, prises dans l'ordre. */
export async function cinqDePlus(user, { maintenantD = new Date() } = {}) {
  return mesRelances(user, { maintenantD, plus: true });
}

/**
 * « Est-ce à toi ? » : oui, l'agent devient le sien (référent de sa fiche, ou de l'agence sans fiche) ; non, on ne
 * le lui redemande plus. Rend { ok, avant } pour « Annuler ».
 */
export function repondreAMoi({ agent_id = null, agence_id = null, oui }, user) {
  const moi = bas(user?.email);
  if (!deLEquipe(moi)) return { ok: false, error: 'Réservé à l\'équipe de prospection.' };
  const fiche = agent_id ? Records.get('AgentImmo', agent_id) : null;
  const agence = agence_id ? Records.get(AGENCE, agence_id) : null;
  const cible = fiche ? ['AgentImmo', fiche] : agence ? [AGENCE, agence] : null;
  if (!cible) return { ok: false, error: 'Agent introuvable.' };
  const [entite, x] = cible;
  const avant = { entite, id: x.id, referent: x.referent || null, pas_a_moi: x.pas_a_moi || [] };
  if (oui) Records.update(entite, x.id, { referent: moi, referent_le: new Date().toISOString(), pas_a_moi: (x.pas_a_moi || []).filter((e) => bas(e) !== moi) });
  else Records.update(entite, x.id, { pas_a_moi: [...new Set([...(x.pas_a_moi || []), moi])], ...(bas(x.referent) === moi ? { referent: null } : {}) });
  return { ok: true, avant };
}

/**
 * « Pas à moi » sur une relance de mon lot (2 déc. 2026, Jules : « on peut juste dire Pas à moi à une relance, ça va
 * l'enlever de la personne ») : l'agent n'est plus à moi (comme « Non » à « Est-ce à toi ? »), la relance sort de mon
 * lot et sa place se remplit de la suivante. Elle va à l'autre analyste qui l'a appelé, sinon « Est-ce à toi ? » est
 * posé aux autres. Rend { ok, avant } pour « Annuler ».
 */
export function pasAMoi(cle, user, { maintenantD = new Date() } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const lot = Records.filter(LOT, { par: moi, jour })[0];
  const place = (lot?.items || []).findIndex((x) => x.cle === cle && !x.supprimee);
  if (place < 0) return { ok: false, error: 'Cette relance n\'est pas dans les tiennes du jour.' };
  const item = lot.items[place];
  const r = repondreAMoi({ agent_id: item.agent_id || null, agence_id: item.agence_id || null, oui: false }, user);
  if (!r.ok) return r;
  Records.update(LOT, lot.id, { items: lot.items.filter((_, i) => i !== place), a_completer: (lot.a_completer || 0) + 1 });
  return { ok: true, avant: { ...r.avant, lot_id: lot.id, item, place } };
}

/** « Annuler » après « Pas à moi » : l'agent redevient le mien et la relance revient à sa place dans le lot. */
export function annulerPasAMoi(avant, user = null) {
  const r = annulerReponse(avant);
  const lot = avant?.lot_id ? Records.get(LOT, avant.lot_id) : null;
  if (lot && avant.item?.cle && (!user || lot.par === bas(user.email)) && !(lot.items || []).some((x) => x.cle === avant.item.cle)) {
    const items = [...(lot.items || [])];
    items.splice(Math.min(Number(avant.place) || 0, items.length), 0, avant.item);
    Records.update(LOT, lot.id, { items, a_completer: Math.max(0, (lot.a_completer || 0) - 1) });
  }
  return r;
}

/** « Annuler » après une réponse : la fiche revient comme avant. */
export function annulerReponse(avant) {
  if (!avant?.entite || !['AgentImmo', AGENCE].includes(avant.entite) || !Records.get(avant.entite, avant.id)) return { ok: false };
  Records.update(avant.entite, avant.id, { referent: avant.referent || null, pas_a_moi: Array.isArray(avant.pas_a_moi) ? avant.pas_a_moi : [] });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Pour reprendre : le dernier échange, le mail, la façon d'ouvrir l'appel
// ---------------------------------------------------------------------------

const jourLong = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : '');

const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string', description: 'le dernier échange en deux phrases au plus : quand, ce qui s’est dit, ce qui était convenu' },
    angle: { type: 'string', description: 'une ou deux phrases que l’analyste peut dire pour ouvrir l’appel, au vouvoiement' },
    situation: { type: 'string', description: 'trois ou quatre phrases courtes : où on en est avec cet agent (le dernier appel, sa date, qui l’a eu, ce qui s’est dit ; ce qui était convenu ; le mail parti ou non) et pourquoi on le rappelle aujourd’hui' },
  },
  required: ['resume', 'angle', 'situation'],
};

/** Pure : ce qu'on sait de l'agent pour reprendre : les appels, les mails partis, ce qui était convenu. */
export function faitsDeReprise({ appels = [], mails = [], fiche = null, motif = null, crm = null, recuLe = null } = {}) {
  const tries = [...appels].sort((x, y) => String(y.le).localeCompare(String(x.le)));
  const mail = [...mails].sort((x, y) => String(y.envoye_le).localeCompare(String(x.envoye_le)))[0] || null;
  const reponse = (fiche?.journal || []).find((j) => j.type === 'reponse') || null;
  const sansReponse = !!mail && ![reponse?.le, recuLe].some((le) => le && String(le) > String(mail.envoye_le));
  return {
    appels: tries.slice(0, 3).map((x) => ({ le: x.le, par: prenomMaj(x.par), issue: R.ISSUES[x.issue] || x.issue || null, resume: x.resume || null, notes: x.notes ? String(x.notes).slice(0, 600) : null })),
    mail: mail ? { le: mail.envoye_le, objet: mail.objet || null, sans_reponse: sansReponse } : null,
    convenu: fiche?.prochaine?.quoi ? { quoi: fiche.prochaine.quoi, le: fiche.prochaine.le || null } : null,
    // Le dernier contact noté dans le CRM (Twenty), quand la plateforme n'a pas d'appel : sa date et qui l'a eu, jamais
    // sa colonne de priorité (« Élevée ») prise pour une issue (1er déc. 2026 : « Jamais eu au téléphone » contre
    // « Dernier appel : 20 oct. »).
    crm: !tries.length && crm?.date && /^\d{4}-\d{2}-\d{2}/.test(String(crm.date)) ? { le: `${String(crm.date).slice(0, 10)}T12:00:00Z`, par: crm.qui ? prenomMaj(crm.qui) : null } : null,
    motif,
  };
}

/** Pure : la façon de reprendre sans l'IA, quand il n'y a rien à résumer. */
export function angleSimple(faits) {
  if (faits.mail?.sans_reponse) return `Je vous ai envoyé un mail le ${jourLong(faits.mail.le)}${faits.mail.objet ? ` (« ${faits.mail.objet} »)` : ''} ; beaucoup partent dans les indésirables, je voulais savoir si vous l'aviez bien reçu.`;
  if (faits.convenu) return `Vous m'aviez dit : ${faits.convenu.quoi}. Je reviens vers vous comme convenu.`;
  return 'Je reviens vers vous pour savoir si vous avez rentré des murs de commerce ou un local occupé depuis notre dernier échange.';
}

/**
 * Pure : où on en est, sans l'IA, quand il n'y a rien à résumer (1er déc. 2026, Jules : « un texte qui résume à chaque
 * fois où on en est, quand on les a appelés la dernière fois »). `raison` : pourquoi on rappelle aujourd'hui.
 */
export function situationSimple(faits, raison = null) {
  const d = faits.appels[0];
  const morceaux = [
    d ? `Dernier appel le ${jourLong(d.le)}${d.par ? ` (${d.par})` : ''} : ${String(d.issue || 'appel').toLowerCase()}.`
      : faits.crm ? `Dernier contact le ${jourLong(faits.crm.le)}${faits.crm.par ? ` (${faits.crm.par})` : ''}, noté dans le CRM.` : 'Jamais eu au téléphone.',
    faits.convenu ? `Convenu : ${faits.convenu.quoi}.` : null,
    faits.mail ? `Mail envoyé le ${jourLong(faits.mail.le)}${faits.mail.objet ? ` (« ${faits.mail.objet} »)` : ''}${faits.mail.sans_reponse ? ', resté sans réponse.' : ', il a répondu.'}` : 'Aucun mail envoyé.',
    raison ? `Aujourd'hui : ${String(raison).replace(/^[^:]{2,30}:\s*/, '').replace(/\.$/, '')}.` : null,
  ];
  return morceaux.filter(Boolean).join(' ');
}

/** Pure : la consigne du modèle. */
export function consigneReprise(faits, { agent = null, agence = null, raison = null } = {}) {
  return [
    "Tu prépares une relance téléphonique d'un analyste de Klocka (investissement en murs de commerce) vers un agent immobilier qu'il a déjà eu. Trois sorties :",
    "0) « situation » : trois ou quatre phrases courtes qui disent où on en est avec cet agent : le dernier appel (sa date, le prénom de qui l'a eu, ce qui s'est dit), ce qui était convenu, le mail parti ou non et s'il a répondu, puis pourquoi on le rappelle aujourd'hui. Seulement les faits ci-dessous ; rien d'inventé ; dates en toutes lettres (« le 20 octobre »).",
    "1) « resume » : le dernier échange, en deux phrases au plus : la date, ce qui s'est dit, ce qui était convenu. Seulement ce que disent les notes ci-dessous ; rien d'inventé ; pas de nom de collègue.",
    "2) « angle » : une ou deux phrases que l'analyste peut dire pour ouvrir l'appel, au vouvoiement, naturelles et courtes. Exemples du ton voulu : « Je vous ai envoyé un mail le 12 novembre ; beaucoup partent dans les indésirables, je voulais savoir si vous l'aviez bien reçu. » ; « Vous m'aviez dit en septembre que vous alliez rentrer un local à Antibes ; je reviens vers vous comme convenu. » Appuie-toi sur le fait le plus utile : un engagement daté, un mail resté sans réponse, un bien évoqué. Pas d'emoji, pas de tiret long.",
    agent || agence ? `L'agent : ${[agent, agence].filter(Boolean).join(', ')}.` : '',
    faits.motif ? `Le motif de la relance : ${faits.motif}.` : '',
    raison ? `Pourquoi on le rappelle aujourd'hui : ${raison}` : '',
    faits.convenu ? `Ce qui était convenu : ${faits.convenu.quoi}${faits.convenu.le ? ` (relance prévue le ${jourLong(`${faits.convenu.le}T12:00:00Z`)})` : ''}.` : '',
    faits.mail ? `Le dernier mail envoyé : le ${jourLong(faits.mail.le)}${faits.mail.objet ? `, « ${faits.mail.objet} »` : ''}${faits.mail.sans_reponse ? ', sans réponse' : ', il a répondu depuis'}.` : 'Aucun mail envoyé.',
    faits.appels.length ? `Les derniers appels, du plus récent au plus ancien :\n${faits.appels.map((x) => `- ${jourLong(x.le)}${x.par ? ` (${x.par})` : ''} : ${x.issue || 'appel'}${x.resume ? `. ${x.resume}` : ''}${x.notes ? `. Notes : ${x.notes}` : ''}`).join('\n')}`
      : faits.crm ? `Aucun appel noté dans la plateforme ; dernier contact noté dans le CRM le ${jourLong(faits.crm.le)}${faits.crm.par ? ` (${faits.crm.par})` : ''}, sans détail.` : 'Aucun appel noté.',
  ].filter(Boolean).join('\n\n');
}

/**
 * Pour reprendre une relance : { situation, resume, mail, angle } ; `situation` dit où on en est (1er déc. 2026). L'IA n'écrit qu'une fois par état de l'agent (dernier appel,
 * dernier mail, ce qui était convenu, motif) ; le texte se garde sur l'agence. `motif` : le libellé de la relance ;
 * `lire` : l'appel au modèle (tests).
 */
export async function reprise(agenceId, { motif = null, raison = null, lire = null, agentId = null } = {}) {
  // Depuis l'agent aussi (13 déc. 2026, page Relances en boîte de réception) : beaucoup d'agents du carnet n'ont pas
  // d'agence de prospection ; on prend la sienne s'il en a une, sinon la fiche seule, sans rien créer.
  let ag = agenceId ? Records.get(AGENCE, agenceId) : null;
  if (!ag && agentId) ag = Records.list(AGENCE).find((a) => a.carnet_id === agentId) || null;
  const fiche = ag?.carnet_id ? Records.get('AgentImmo', ag.carnet_id) : agentId ? Records.get('AgentImmo', agentId) : null;
  if (!ag && !fiche) return { ok: false, error: 'Agence introuvable.' };
  const appels = Records.list(APPEL).filter((x) => !x.essai && !x.essai_archive && x.etat === 'valide' && ((fiche && x.agent_id === fiche.id) || (ag && x.agence_id === ag.id)));
  // Tous les mails de l'agence (7 déc. 2026), pour que « où on en est » et les échanges montrés dessous disent la même chose.
  const echanges = ag ? (await import('./mails-agence.js')).mailsDeLAgence(ag) : null;
  const mails = echanges?.dernier_envoi ? [{ envoye_le: echanges.dernier_envoi.le, objet: echanges.dernier_envoi.objet }] : [];
  const faits = faitsDeReprise({ appels, mails, fiche, motif: motif ? String(motif).slice(0, 60) : null, crm: ag?.monday_connu || null, recuLe: echanges?.dernier_recu || null });
  // La reprise se garde sur l'agence, ou sur la fiche de l'agent quand il n'en a pas.
  const [ENT, idCache] = ag ? [AGENCE, ag.id] : ['AgentImmo', fiche.id];
  const cache = (ag || fiche).reprise_relance;
  const sig = ['v3', faits.crm?.le || '', faits.motif || '', String(raison || '').slice(0, 200), faits.appels[0]?.le || '', faits.mail?.le || '', faits.mail?.sans_reponse ? 1 : 0, faits.convenu?.quoi || '', faits.convenu?.le || ''].join('|');
  const mail = faits.mail ? { le: faits.mail.le, objet: faits.mail.objet, sans_reponse: faits.mail.sans_reponse } : null;
  if (cache?.sig === sig) return { ok: true, ...cache.texte, mail };
  let texte;
  if (!faits.appels.some((x) => x.resume || x.notes) && !faits.convenu) {
    texte = { resume: null, angle: angleSimple(faits), situation: situationSimple(faits, raison) };
  } else {
    const prompt = consigneReprise(faits, { agent: fiche?.nom || null, agence: ag?.nom || fiche?.agence || null, raison });
    const appeler = lire || (async (p) => {
      const { invokeLLM } = await import('../llm.js');
      const { mesurer } = await import('../llm-couts.js');
      return (await mesurer({ operation: 'reprise de relance', sur: ag ? `agence:${ag.id}` : `agent:${fiche.id}` }, () => invokeLLM({ prompt: p, response_json_schema: SCHEMA, modele: MODELE_RAPIDE, max_tokens: 600 }))).resultat;
    });
    let r = null;
    try { r = await appeler(prompt); } catch { r = null; }
    const propre = (t) => String(t || '').replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').trim() || null;
    texte = { resume: propre(r?.resume), angle: propre(r?.angle) || angleSimple(faits), situation: propre(r?.situation) || situationSimple(faits, raison) };
    if (!r) return { ok: true, ...texte, mail };
  }
  Records.update(ENT, idCache, { reprise_relance: { sig, texte, le: new Date().toISOString() } });
  return { ok: true, ...texte, mail };
}

// ---------------------------------------------------------------------------
// Supprimer une relance de la carte (1er déc. 2026, Jules : « un bouton supprimer dans la carte »)
// ---------------------------------------------------------------------------

/**
 * Une relance de mon lot supprimée : elle sort des relances (comme « Supprimer » de l'ancienne liste : plus de relance
 * prévue, jusqu'au prochain appel) et du lot affiché, sans être remplacée. Rend { ok, avant } pour « Annuler ».
 */
export async function supprimerRelance(cle, user, { maintenantD = new Date() } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const lot = Records.filter(LOT, { par: moi, jour })[0];
  const i = (lot?.items || []).findIndex((x) => x.cle === cle && !x.supprimee);
  if (i < 0) return { ok: false, error: 'Cette relance n\'est pas dans les tiennes du jour.' };
  const item = lot.items[i];
  const agence = String(cle).startsWith('ag:') ? Records.get(AGENCE, String(cle).slice(3)) : Records.list(AGENCE).find((x) => x.carnet_id === cle) || null;
  const fiche = agence?.carnet_id ? Records.get('AgentImmo', agence.carnet_id) : Records.get('AgentImmo', cle);
  const avant = {
    cle, item, place: i, lot_id: lot.id,
    agence: agence ? { id: agence.id, hors_relances: agence.hors_relances || null, en_relance: agence.en_relance || null } : null,
    fiche: fiche ? { id: fiche.id, hors_relances: fiche.hors_relances || null, prochaine: fiche.prochaine || null, relances_suivantes: fiche.relances_suivantes || [] } : null,
  };
  const { retirerDesRelances } = await import('./relances.js');
  retirerDesRelances([cle], user, { maintenantD });
  Records.update(LOT, lot.id, { items: lot.items.map((x) => (x.cle === cle ? { ...x, supprimee: true } : x)) });
  return { ok: true, avant };
}

/** « Fait » : la relance compte comme faite dans le lot du jour, sans appel (un mail, un message, fait ailleurs). */
export function marquerFaite(cle, user, { maintenantD = new Date() } = {}) {
  const moi = bas(user?.email);
  const lot = Records.filter(LOT, { par: moi, jour: R.jourDe(maintenantD) })[0];
  if (!(lot?.items || []).some((x) => x.cle === cle && !x.supprimee)) return { ok: false, error: 'Cette relance n\'est pas dans les tiennes du jour.' };
  Records.update(LOT, lot.id, { items: lot.items.map((x) => (x.cle === cle ? { ...x, faite_main: true } : x)) });
  return { ok: true };
}

/** « Annuler » : la relance revient comme avant, dans le lot du jour. */
export function remettreRelance(avant, user = null) {
  if (!avant?.cle) return { ok: false };
  if (avant.agence && Records.get(AGENCE, avant.agence.id)) Records.update(AGENCE, avant.agence.id, { hors_relances: avant.agence.hors_relances || null, en_relance: avant.agence.en_relance || null });
  const f = avant.fiche ? Records.get('AgentImmo', avant.fiche.id) : null;
  if (f) {
    // La ligne « Retiré des relances » posée par la suppression s'en va, la plus récente seulement.
    const journal = [...(f.journal || [])];
    const k = journal.findIndex((j) => j.type === 'note' && j.texte === 'Retiré des relances');
    if (k >= 0) journal.splice(k, 1);
    Records.update('AgentImmo', f.id, { hors_relances: avant.fiche.hors_relances || null, prochaine: avant.fiche.prochaine || null, relances_suivantes: Array.isArray(avant.fiche.relances_suivantes) ? avant.fiche.relances_suivantes : [], journal });
  }
  const lot = avant.lot_id ? Records.get(LOT, avant.lot_id) : null;
  if (lot && (!user || lot.par === bas(user.email))) Records.update(LOT, lot.id, { items: (lot.items || []).map((x) => (x.cle === avant.cle ? { ...x, supprimee: false } : x)) });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// La page Relances (11 déc. 2026, Jules) : la vue d'ensemble en calendrier, et Aujourd'hui en cartes
// ---------------------------------------------------------------------------

/** Pure : le groupe d'un motif, pour la couleur du calendrier : sous 24 h, client de la zone, dues, rythme A et B. */
export function groupeDuMotif(motif) {
  if (['bien_retenu', 'bien_refuse', 'fiche_sans_reponse', 'reponse_mail'].includes(motif)) return 'urgent';
  if (motif === 'recherche_client') return 'client';
  if (['agent_a', 'point_b'].includes(motif)) return 'rythme';
  return 'dues';
}

/**
 * Le calendrier de mes relances (11 déc. 2026, Jules : « une vue globale de toutes les relances, un mois à l'avance ») :
 * aujourd'hui, le lot du jour ; ensuite, ce qui reste dû et ce qui vient (dates convenues, rythme des A et des B), réparti
 * jour ouvré par jour ouvré au plafond, jamais avant sa date : une relance qui ne rentre pas passe au lendemain (`decalee`).
 * Les jours passés du mois disent combien d'appels ont été faits.
 */
export async function calendrier(user, { maintenantD = new Date(), jours = 62, mois = null } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const m = await mesRelances(user, { maintenantD, tout: true });
  const { niveauxDesAgents } = await import('./niveaux.js');
  const niveaux = niveauxDesAgents({ maintenantD });
  const vus = new Set([...(m.lot || []), ...(m.reste || [])].map((x) => x.agent_id).filter(Boolean));
  const dec = decalages(moi, jour);
  // Le rythme des niveaux à venir pour mes agents (référent), absent de la liste des dues.
  const venir = [];
  for (const f of Records.list('AgentImmo')) {
    if (bas(f.referent) !== moi || vus.has(f.id)) continue;
    const s = niveaux.get(f.id)?.suivante;
    if (!s || s.le > R.plusJours(jour, jours)) continue;
    const d = jourDecale(dec, { cle: f.id, agent_id: f.id });
    venir.push({ cle: f.id, agence_id: null, agent_id: f.id, nom: f.nom || null, agence: f.agence || null, ville: f.ville || null, telephone: (f.telephones || [])[0] || null,
      motif: { cle: s.motif, libelle: s.motif === 'agent_a' ? 'Agent A' : s.motif === 'point_b' ? 'Point de suivi' : 'Engagement' }, le: d || s.le, decale_au: d || null, niveau: niveaux.get(f.id)?.niveau || null, raison: s.raison || null });
  }
  // Une relance décalée tient son jour : elle ne passe pas par la répartition (qui pourrait la pousser plus loin).
  const tout = [...(m.reste || []), ...venir];
  const fixes = tout.filter((x) => x.decale_au && x.decale_au > jour);
  const reparties = [...repartirParJour(tout.filter((x) => !(x.decale_au && x.decale_au > jour)), jour, PAR_JOUR), ...fixes.map((x) => ({ ...x, prevu: x.decale_au }))];
  const parJour = new Map();
  const ajouter = (j, x) => { if (!parJour.has(j)) parJour.set(j, []); parJour.get(j).push(x); };
  const miennes = { moi: true, par: prenomMaj(moi) };
  for (const x of m.lot || []) ajouter(jour, { ...x, ...miennes, groupe: groupeDuMotif(x.motif?.cle) });
  // Décalée : elle arrive plus tard que le jour où elle était attendue, faute de place.
  const demain = R.plusJoursOuvres(jour, 1);
  for (const x of reparties) {
    const attendu = x.le && x.le > demain ? R.ouvre(x.le) : demain;
    ajouter(x.prevu, { ...x, ...miennes, groupe: groupeDuMotif(x.motif?.cle), decalee: !x.decale_au && x.prevu > attendu });
  }
  // Les relances des autres, en lecture (11 déc. 2026, Jules : « toutes les relances de l'équipe ce jour-là ; trier les
  // siennes ou toute l'équipe ») : aujourd'hui leur lot déjà tiré (jamais tiré pour eux ici), ensuite le rythme des
  // niveaux de leurs agents, au jour prévu.
  for (const l of Records.list(LOT)) {
    if (l.jour !== jour || bas(l.par) === moi) continue;
    for (const x of l.items || []) {
      if (x.supprimee) continue;
      ajouter(jour, { ...x, moi: false, par: prenomMaj(l.par), fait: !!x.faite_main, groupe: groupeDuMotif(x.motif?.cle) });
      if (x.agent_id) vus.add(x.agent_id);
    }
  }
  for (const f of Records.list('AgentImmo')) {
    if (!f.referent || bas(f.referent) === moi || vus.has(f.id)) continue;
    const s = niveaux.get(f.id)?.suivante;
    if (!s || s.le <= jour || s.le > R.plusJours(jour, jours)) continue;
    ajouter(R.ouvre(s.le), { cle: f.id, agence_id: null, agent_id: f.id, nom: f.nom || null, agence: f.agence || null, ville: f.ville || null, moi: false, par: prenomMaj(f.referent),
      motif: { cle: s.motif, libelle: s.motif === 'agent_a' ? 'Agent A' : s.motif === 'point_b' ? 'Point de suivi' : 'Engagement' }, le: s.le, niveau: niveaux.get(f.id)?.niveau || null, raison: s.raison || null, groupe: groupeDuMotif(s.motif) });
  }
  // Les appels faits, jour par jour, depuis le début du mois montré (on remonte jusqu'à un an) : les miens et ceux de
  // l'équipe, chacun avec l'agent appelé (11 déc. 2026, Jules : « appelé quelqu'un le 30 novembre, je sais plus qui : on
  // doit facilement retomber dessus ; les appels qu'on a faits, ainsi que ceux des autres »).
  const debutMois = `${jour.slice(0, 8)}01`;
  const unAn = `${R.plusJours(jour, -366).slice(0, 8)}01`;
  const debut = /^\d{4}-\d{2}$/.test(String(mois || '')) && `${mois}-01` < debutMois ? (`${mois}-01` < unAn ? unAn : `${mois}-01`) : debutMois;
  const parNom = new Map();
  for (const f of Records.list('AgentImmo')) { const k = bas(f.nom).replace(/\s+/g, ' ').trim(); if (k && !parNom.has(k)) parNom.set(k, f); }
  const faits = new Map();
  const appelsDuJour = new Map();
  for (const x of Records.list(APPEL)) {
    if (x.essai || x.essai_archive || x.etat !== 'valide' || !x.le) continue;
    const j = R.jourDe(new Date(x.le));
    if (j < debut || j > jour) continue;
    const mien = bas(x.par) === moi;
    if (mien && j < jour) faits.set(j, (faits.get(j) || 0) + 1);
    // L'agent appelé : sa fiche, sinon celle de l'agence appelée (carnet), sinon son nom.
    const ag0 = x.agence_id ? Records.get(AGENCE, x.agence_id) : null;
    const f = (x.agent_id && Records.get('AgentImmo', x.agent_id)) || (ag0?.carnet_id && Records.get('AgentImmo', ag0.carnet_id)) || parNom.get(bas(x.agent).replace(/\s+/g, ' ').trim()) || null;
    const ag = f ? null : ag0;
    if (!appelsDuJour.has(j)) appelsDuJour.set(j, []);
    appelsDuJour.get(j).push({ id: x.id, le: x.le, par: prenomMaj(x.par), moi: mien, nom: f?.nom || x.agent || ag?.nom || null, agence: f?.agence || ag?.nom || null, ville: f?.ville || ag?.ville || null,
      agent_id: f?.id || null, agence_id: f ? null : ag?.id || null, issue: R.ISSUES[x.issue] || x.issue || null, niveau: f ? niveaux.get(f.id)?.niveau || null : null });
  }
  const fin = R.plusJours(jour, jours);
  const out = [];
  for (let j = debut; j <= fin; j = R.plusJours(j, 1)) {
    const items = parJour.get(j) || [];
    const compte = (g) => items.filter((x) => x.groupe === g).length;
    const appels = (appelsDuJour.get(j) || []).sort((x, y) => String(y.le).localeCompare(String(x.le)));
    out.push({ jour: j, passe: j < jour, faits: faits.get(j) || 0, n: items.length, decalees: items.filter((x) => x.decalee).length, appels,
      groupes: { urgent: compte('urgent'), client: compte('client'), dues: compte('dues'), rythme: compte('rythme') },
      items: items.map((x) => ({ cle: x.cle, agent_id: x.agent_id || null, agence_id: x.agence_id || null, nom: x.nom || null, agence: x.agence || null, ville: x.ville || null,
        motif: x.motif || null, niveau: x.niveau || null, raison: x.raison || null, groupe: x.groupe, fait: !!x.fait, decalee: !!x.decalee, decale_au: x.decale_au || null, moi: x.moi !== false, par: x.par || null })) });
  }
  return { ok: true, jour, debut, par_jour: PAR_JOUR, jours: out };
}

/**
 * Aujourd'hui (11 déc. 2026, Jules : « une liste à gauche avec les cartes de chaque agent ; on clique, à droite le mail
 * qu'on peut modifier, et au-dessus, si c'est un A, l'appel ») : une carte par agent, avec l'appel du jour s'il en a un
 * (le lot du jour) et le mail préparé pour lui s'il y en a un (recherches clients, fiche non reçue…), jamais envoyé seul.
 * Les mails d'agents sans analyste sont à part (`sans_analyste`), repliés en bas de la liste : à tous, sans noyer les siens.
 */
export async function aujourdhui(user, { maintenantD = new Date() } = {}) {
  const moi = bas(user?.email);
  const m = await mesRelances(user, { maintenantD });
  const { mailsAValider } = await import('./relances.js');
  const fiches = new Map(Records.list('AgentImmo').map((f) => [f.id, f]));
  const tous = mailsAValider();
  // L'analyste d'un mail : le référent de l'équipe, sinon le seul de l'équipe à qui l'agent écrit (15 déc. 2026).
  const ctx = { fiches, agences: new Map(), boites: boitesParExpediteur() };
  const refDe = (x) => {
    const r = bas(fiches.get(x.agent_id)?.referent);
    // Les agents de Paul restent à lui, sans relances.
    if (deLEquipe(r) || SANS_RELANCES.has(r)) return r;
    const d = destinatairesDe({ agent_id: x.agent_id }, ctx);
    return d.length === 1 ? d[0] : '';
  };
  const mails = tous.filter((x) => refDe(x) === moi);
  const orphelins = deLEquipe(moi) ? tous.filter((x) => !refDe(x)) : [];
  const mailDe = new Map();
  for (const x of mails) if (x.agent_id && !mailDe.has(x.agent_id)) mailDe.set(x.agent_id, x);
  const carteMail = (x) => { const f = fiches.get(x.agent_id); return { cle: `mail:${x.id}`, agent_id: x.agent_id || null, agence_id: null, nom: x.nom || f?.nom || null, agence: x.agence || f?.agence || null, ville: f?.ville || null, photo: f?.photo || null, niveau: x.niveau || null, motif: { cle: x.sous_genre, libelle: x.motif }, raison: null, email: x.a, appel: false, fait: false, mail: x }; };
  const cartes = [];
  const vus = new Set();
  // Le dernier appel où on l'a eu (14 déc. 2026) : il remplit {mois} des canevas, et son résumé aide à écrire {détail de l'appel}.
  const { dernierAppelJoint } = await import('./modele-relance.js');
  const appelsDe = new Map();
  for (const x of Records.list(APPEL)) if (x.agent_id) appelsDe.set(x.agent_id, [...(appelsDe.get(x.agent_id) || []), x]);
  const avecAppel = (c) => ({ ...c, dernier_appel: c.agent_id ? dernierAppelJoint(appelsDe.get(c.agent_id) || []) : null });
  for (const x of m.lot || []) {
    const f = fiches.get(x.agent_id);
    cartes.push({ ...x, email: (f?.emails || [])[0] || null, photo: f?.photo || null, appel: true, mail: (x.agent_id && mailDe.get(x.agent_id)) || null });
    if (x.agent_id) vus.add(x.agent_id);
  }
  for (const x of mails) {
    if (x.agent_id && vus.has(x.agent_id)) continue;
    cartes.push(carteMail(x));
    if (x.agent_id) vus.add(x.agent_id);
  }
  const sansAnalyste = orphelins.filter((x) => !x.agent_id || !vus.has(x.agent_id)).map(carteMail);
  // Les garde-fous de la file (19 déc. 2026, Jules : quand s'arrêter, une ligne par agent, une agence par jour, l'objectif
  // de cinq) : la page filtre sa file avec (server/prospection/file-relances-regles.js).
  const { gardeFous } = await import('./garde-fous-relances.js');
  const { OBJECTIF_JOUR } = await import('./file-relances-regles.js');
  const gardes = await gardeFous(user, { maintenantD, lot: m.lot || [] });
  return { ok: true, jour: m.jour, par_jour: m.par_jour, faites: m.faites, restantes: m.restantes, terminees: m.terminees, cartes: cartes.map(avecAppel), sans_analyste: sansAnalyste.map(avecAppel), recap: recapDuJour(moi, m, fiches, maintenantD), garde_fous: gardes, objectif: { cible: OBJECTIF_JOUR, faites: gardes.faits_jour } };
}

const objetNu = (o) => { let t = String(o || '').trim().toLowerCase(); for (;;) { const u = t.replace(/^(re|tr|fwd?|fw)\s*:\s*/i, ''); if (u === t) return t; t = u; } };

/** Pure : ce mail est-il déjà dans le fil (même message ; même sens à moins de 10 min ; même sens et même objet à moins de 36 h) ? */
export function dejaDansLeFil(mails, x) {
  return mails.some((m) => (x.id && m.id === x.id) || (x.rfc && m.rfc === x.rfc)
    || (m.type === x.type && Math.abs(Date.parse(m.le) - Date.parse(x.le)) < 10 * 60 * 1000)
    || (m.type === x.type && objetNu(m.objet) && objetNu(m.objet) === objetNu(x.objet) && Math.abs(Date.parse(m.le) - Date.parse(x.le)) < 36 * 3600 * 1000));
}

/** Les mails d'un agent que Klocka a gardés : nos envois, les mails reçus par la veille (retenus ou écartés), les réponses notées. */
export function mailsGardesParKlocka(f) {
  const out = [];
  const siennes = new Set((f.emails || []).map(bas).filter(Boolean));
  for (const m of Records.list('ProspectionMail')) {
    if (m.agent_id !== f.id || m.essai || m.genre === 'sms' || m.etat !== 'envoye') continue;
    out.push({ type: 'mail', le: m.envoye_le || m.cree_le, objet: m.objet || null, texte: m.corps || '', par: m.par ? prenomMaj(m.par) : null, id: m.gmail_message_id || null, rfc: null });
  }
  if (siennes.size) {
    for (const m of Records.list('MailRecu')) {
      if (m.essai || !siennes.has(bas(m.de_email)) || !m.date) continue;
      out.push({ type: 'reponse', le: m.date, objet: m.objet || null, texte: String(m.texte || m.extrait || '').slice(0, 8000), pieces: (m.pieces_jointes || []).length, id: m.gmail_message_id || null, rfc: m.message_id_rfc || null });
    }
    // Les mails que la veille n'a pas retenus pour un dossier : on n'en a que l'objet et le jour, c'est un échange quand même.
    for (const m of Records.list('MailEcarte')) {
      if (!siennes.has(bas(m.de_email)) || !m.le) continue;
      out.push({ type: 'reponse', le: m.le, objet: m.objet || null, texte: '', id: m.gmail_message_id || null, rfc: null });
    }
  }
  for (const e of f.journal || []) {
    if (e.type !== 'reponse' || !e.le) continue;
    out.push({ type: 'reponse', le: e.le, objet: String(e.texte || '').replace(/^Réponse : /, ''), texte: '', id: null, rfc: null });
  }
  // Sans doublon entre eux non plus (le même mail retenu et noté au journal).
  const uniques = [];
  for (const x of out.sort((a, b) => String(a.le).localeCompare(String(b.le)))) if (!dejaDansLeFil(uniques, x)) uniques.push(x);
  return uniques;
}

/**
 * Le fil d'un agent (11 déc. 2026, Jules : « dans tous les cas l'historique de toutes nos conversations, de tous les mails
 * qu'ils nous envoient ») : nos appels résumés, les mails échangés en entier (boîtes Gmail de l'équipe, fil-gmail.js), les
 * fiches reçues et les notes, du plus ancien au plus récent ; et le mail préparé pour lui, s'il y en a un.
 */
export async function filAgent(agentId, { frais = false, lireGmail = null } = {}) {
  const f = agentId ? Records.get('AgentImmo', agentId) : null;
  if (!f) return { ok: false, error: 'Agent introuvable.' };
  const fil = [];
  for (const e of f.journal || []) {
    if (!['appel', 'fiche', 'note'].includes(e.type) || !e.le) continue;
    fil.push({ type: e.type, le: e.le, texte: String(e.texte || ''), par: e.par ? prenomMaj(e.par) : null, lien: e.lien || null });
  }
  // Les mails : ceux des boîtes Gmail de l'équipe, en entier, dans les deux sens (11 déc. 2026, Jules : « tout
  // l'historique des conversations »), PLUS ce que Klocka a gardé de son côté (nos envois, les mails reçus par la veille,
  // retenus ou écartés, et l'objet des autres réponses), sans doublon. Avant, une seule boîte lisible faisait ignorer le
  // reste : un mail reçu dans une boîte que le fil ne lit pas disparaissait (11 déc. 2026, Jules : « Sébastien Robic m'a
  // envoyé un mail hier et ça me met que le dernier échange était en novembre »).
  const { mailsGmailDe } = await import('./fil-gmail.js');
  const g = await mailsGmailDe(f, { frais, lire: lireGmail });
  const mails = [];
  if (g.ok) {
    for (const m of g.mails) mails.push({ type: m.sens === 'recu' ? 'reponse' : 'mail', le: m.le, objet: m.objet, texte: m.texte, par: m.sens === 'envoye' ? prenomMaj(m.de_email || m.compte) : null, pieces: m.pieces || 0, id: m.id || null, rfc: m.rfc || null });
  }
  for (const x of mailsGardesParKlocka(f)) if (!dejaDansLeFil(mails, x)) mails.push(x);
  for (const m of mails) { const { id: _i, rfc: _r, ...e } = m; fil.push(e); }
  fil.sort((x, y) => String(x.le).localeCompare(String(y.le)));
  const brouillon = Records.list('ProspectionMail').filter((m) => m.agent_id === f.id && !m.essai && m.etat === 'pret' && m.genre !== 'sms')
    .sort((x, y) => String(y.cree_le).localeCompare(String(x.cree_le)))[0] || null;
  const appelsAgent = Records.list(APPEL).filter((x) => x.agent_id === f.id);
  const nosMails = fil.filter((e) => e.type === 'mail');
  return {
    ok: true,
    source: g.ok ? 'gmail' : 'klocka',
    promesses: promessesDe(f, { appels: appelsAgent, mails: nosMails }),
    agent: { id: f.id, nom: f.nom || null, agence: f.agence || null, ville: f.ville || null, emails: f.emails || [], telephones: f.telephones || [], photo: f.photo || null, referent: f.referent ? prenomMaj(f.referent) : null, resume: f.resume_dernier_appel || null, remarques: f.remarques || null, statut: f.statut || null },
    fil,
    brouillon: brouillon ? { id: brouillon.id, a: brouillon.a || (f.emails || [])[0] || '', objet: brouillon.objet || '', corps: brouillon.corps || '', motif: brouillon.sous_genre || null } : null,
  };
}

const SANS_REPONSE_ISSUES = new Set(['pas_de_reponse', 'repondeur', 'invalide']);

/**
 * Le récap du jour en trois lignes (11 déc. 2026, relecture « un vrai assistant ») : mes appels, combien joints, les fiches
 * promises et reçues aujourd'hui, et ce qui attend demain (relances, dont fiches promises à surveiller). Rien que des faits.
 */
export function recapDuJour(moi, m, fiches, maintenantD = new Date()) {
  const jour = R.jourDe(maintenantD);
  const appels = Records.list(APPEL).filter((x) => bas(x.par) === moi && !x.essai && x.etat === 'valide' && x.le && R.jourDe(new Date(x.le)) === jour);
  const joints = appels.filter((x) => !SANS_REPONSE_ISSUES.has(x.issue)).length;
  const promises = appels.filter((x) => x.issue === 'a_des_murs').length;
  const recues = [...fiches.values()].filter((f) => bas(f.referent) === moi && String(f.derniere_fiche_le || '').slice(0, 10) === jour).length;
  const demain = R.plusJoursOuvres(jour, 1);
  const pourDemain = (m.suivantes || []).filter((x) => x.prevu === demain);
  return { appels: appels.length, joints, fiches_promises: promises, fiches_recues: recues, demain, relances_demain: pourDemain.length, fiches_a_surveiller: pourDemain.filter((x) => x.motif?.cle === 'fiche_non_recue').length };
}

/** Pure : de quel côté est une promesse (« Coralie envoie… » : nous ; « Il envoie la fiche… » : lui). */
export function promesseDeNous(texte) {
  const t = String(texte || '').trim();
  if (/^(il|elle|l['’]agent|l['’]agence|le monsieur|la dame|ils|elles)\b/i.test(t)) return false;
  return /^(on |nous |klocka|envoyer|lui envoyer|rappeler|coralie|maxime|nora|jules|paul)/i.test(t) || /\b(on|nous) (lui )?(envoie|envoyons|rappelle)/i.test(t);
}

/**
 * Les promesses des derniers appels, dans les deux sens (11 déc. 2026) : « on devait lui envoyer nos critères : c'est
 * fait ? », « il devait envoyer la fiche : pas reçue ». Tenue : un mail parti après l'appel pour les nôtres, une fiche
 * reçue après pour les siennes qui parlent de fiche ou de dossier ; sinon on ne sait pas (null).
 */
export function promessesDe(f, { appels = [], mails = [] } = {}) {
  const fiche = String(f?.derniere_fiche_le || '');
  return appels
    .filter((x) => x.etat === 'valide' && !x.essai && x.compris?.champs?.prochaine_etape?.valeur)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))
    .slice(0, 3)
    .map((x) => {
      const texte = String(x.compris.champs.prochaine_etape.valeur).trim();
      const nous = promesseDeNous(texte);
      const envoye = mails.some((m) => String(m.le || '') > String(x.le));
      const tenue = nous ? (/(envoi|envoy|mail|présentation|critères|cahier)/i.test(texte) ? envoye : null) : (/(fiche|dossier|document|bail|plaquette)/i.test(texte) ? fiche > String(x.le) : null);
      return { le: x.le, texte, nous, tenue };
    });
}
