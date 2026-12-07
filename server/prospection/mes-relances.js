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

export const PAR_JOUR = 5;
const LOT = 'LotRelances';
const APPEL = 'AppelAgent';
const AGENCE = 'AgenceProspect';
const MODELE_RAPIDE = MODELE_LEGER;
/** L'ordre des cinq du jour (1er déc. 2026). */
export const ORDRE = ['engagement', 'bien_retenu', 'bien_refuse', 'fiche_non_recue', 'retenter', 'point_mensuel'];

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
export function proprietaireDe({ fiche = null, agence = null, appels = [] } = {}) {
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
  return { qui: null, candidats: [...DE_L_EQUIPE].filter((e) => !non.has(e)) };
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
  return { fiches, agences, parAgent, parAgence };
}

function appelsDeLaLigne(l, ctx) {
  const vus = new Set();
  return [...(ctx.parAgent.get(l.agent_id) || []), ...(ctx.parAgence.get(l.agence_id) || [])].filter((x) => (vus.has(x.id) ? false : vus.add(x.id)));
}

const instantane = (l) => ({ cle: l.cle, agence_id: l.agence_id || null, agent_id: l.agent_id || null, nom: l.nom || null, agence: l.agence || null, ville: l.ville || null, motif: l.motif || null, le: l.le || null });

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
export async function mesRelances(user, { maintenantD = new Date(), plus = false } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const { relances } = await import('./relances.js');
  const r = await relances({ maintenantD });
  const ctx = contexte();
  const miennes = [];
  const questions = [];
  for (const l of r.lignes) {
    const p = proprietaireDe({ fiche: ctx.fiches.get(l.agent_id) || null, agence: ctx.agences.get(l.agence_id) || null, appels: appelsDeLaLigne(l, ctx) });
    if (p.qui === moi) miennes.push(l);
    else if (!p.qui && p.candidats.includes(moi)) {
      const autres = p.candidats.filter((e) => e !== moi).map(prenomMaj);
      const appels = appelsDeLaLigne(l, ctx).filter((x) => deLEquipe(x.par)).sort((x, y) => String(y.le).localeCompare(String(x.le)));
      questions.push({ ...instantane(l), autres: autres.length <= 3 ? autres : [], toute_l_equipe: autres.length > 3, appels: appels.slice(0, 3).map((x) => ({ le: x.le, par: prenomMaj(x.par), issue: R.ISSUES[x.issue] || x.issue || null })) });
    }
  }
  const ordre = ordonner(miennes);
  const aVenir = (r.a_venir || []).filter((l) => proprietaireDe({ fiche: ctx.fiches.get(l.agent_id) || null, agence: ctx.agences.get(l.agence_id) || null, appels: appelsDeLaLigne(l, ctx) }).qui === moi);
  // Le lot du jour se remplit une fois, à la première lecture, puis seulement par « 5 de plus » (1er déc. 2026, Jules :
  // « si on l'a fait, on n'a pas une autre directe qui se remplace ; sinon c'est pas motivant ») : une relance faite ou
  // supprimée n'est jamais remplacée.
  let lot = Records.filter(LOT, { par: moi, jour })[0] || null;
  if (!lot) lot = Records.create(LOT, { par: moi, jour, items: completerLot([], ordre, PAR_JOUR), plus: 0, cree_le: maintenantD.toISOString() });
  else if (plus || lot.a_completer > 0) {
    // « Pas à moi » libère sa place : la suivante la prend (2 déc. 2026), en plus de « 5 de plus ».
    const avant = (lot.items || []).length;
    const items = completerLot(lot.items || [], ordre, avant + (lot.a_completer || 0) + (plus ? PAR_JOUR : 0));
    const comble = Math.min(lot.a_completer || 0, items.length - avant);
    // Rien à écrire quand aucune relance n'attend (la lecture revient toutes les deux minutes).
    if (plus || items.length !== avant) lot = Records.update(LOT, lot.id, { items, a_completer: (lot.a_completer || 0) - comble, plus: (lot.plus || 0) + (plus ? 1 : 0) });
  }
  const items = lot.items || [];
  const appelsDuJour = Records.list(APPEL).filter((x) => bas(x.par) === moi && !x.essai && x.etat === 'valide' && x.le && R.jourDe(new Date(x.le)) === jour);
  const duesCles = new Set(r.lignes.map((l) => l.cle));
  const dansLeLot = new Set(items.map((x) => x.cle));
  // Une relance supprimée reste comptée dans le lot (elle ne se remplace pas), sans se montrer.
  const lignes = items.filter((x) => !x.supprimee).map((x) => ({ ...x, fait: estFaite(x, { appelsDuJour, duesCles }) }));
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
export async function reprise(agenceId, { motif = null, raison = null, lire = null } = {}) {
  const ag = Records.get(AGENCE, agenceId);
  if (!ag) return { ok: false, error: 'Agence introuvable.' };
  const fiche = ag.carnet_id ? Records.get('AgentImmo', ag.carnet_id) : null;
  const appels = Records.list(APPEL).filter((x) => !x.essai && !x.essai_archive && x.etat === 'valide' && ((fiche && x.agent_id === fiche.id) || x.agence_id === ag.id));
  // Tous les mails de l'agence (7 déc. 2026), pour que « où on en est » et les échanges montrés dessous disent la même chose.
  const echanges = (await import('./mails-agence.js')).mailsDeLAgence(ag);
  const mails = echanges?.dernier_envoi ? [{ envoye_le: echanges.dernier_envoi.le, objet: echanges.dernier_envoi.objet }] : [];
  const faits = faitsDeReprise({ appels, mails, fiche, motif: motif ? String(motif).slice(0, 60) : null, crm: ag.monday_connu || null, recuLe: echanges?.dernier_recu || null });
  const sig = ['v3', faits.crm?.le || '', faits.motif || '', String(raison || '').slice(0, 200), faits.appels[0]?.le || '', faits.mail?.le || '', faits.mail?.sans_reponse ? 1 : 0, faits.convenu?.quoi || '', faits.convenu?.le || ''].join('|');
  const mail = faits.mail ? { le: faits.mail.le, objet: faits.mail.objet, sans_reponse: faits.mail.sans_reponse } : null;
  if (ag.reprise_relance?.sig === sig) return { ok: true, ...ag.reprise_relance.texte, mail };
  let texte;
  if (!faits.appels.some((x) => x.resume || x.notes) && !faits.convenu) {
    texte = { resume: null, angle: angleSimple(faits), situation: situationSimple(faits, raison) };
  } else {
    const prompt = consigneReprise(faits, { agent: fiche?.nom || null, agence: ag.nom || null, raison });
    const appeler = lire || (async (p) => {
      const { invokeLLM } = await import('../llm.js');
      const { mesurer } = await import('../llm-couts.js');
      return (await mesurer({ operation: 'reprise de relance', sur: `agence:${ag.id}` }, () => invokeLLM({ prompt: p, response_json_schema: SCHEMA, modele: MODELE_RAPIDE, max_tokens: 600 }))).resultat;
    });
    let r = null;
    try { r = await appeler(prompt); } catch { r = null; }
    const propre = (t) => String(t || '').replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').trim() || null;
    texte = { resume: propre(r?.resume), angle: propre(r?.angle) || angleSimple(faits), situation: propre(r?.situation) || situationSimple(faits, raison) };
    if (!r) return { ok: true, ...texte, mail };
  }
  Records.update(AGENCE, ag.id, { reprise_relance: { sig, texte, le: new Date().toISOString() } });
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
