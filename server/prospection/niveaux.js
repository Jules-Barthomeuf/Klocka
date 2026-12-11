// Le niveau de chaque agent et sa relance (10 déc. 2026, Jules : « classer chaque agent en A, B ou C », « une règle de
// relance par niveau », « chaque agent a toujours une date de prochaine relance, recalculée après chaque appel, mail ou
// fiche »). Rien n'est stocké : tout se recalcule à la lecture, d'après la fiche de l'agent (AgentImmo).
//
//   A : a envoyé au moins une fiche ces six derniers mois (date des fiches reçues dans Klocka) ;
//   B : fait du commercial et s'est montré intéressé, mais n'a encore rien envoyé ;
//   C : ceux qu'on a eus et qui sont tièdes ;
//   N : les nouveaux, jamais appelés ni écrits : ils relèvent de la Prospection, sans mail avant un premier appel.
//
// Un rappel promis (« rappelez-moi le 15 janvier », ou une date choisie) suspend le rythme jusqu'à sa date.
// Relances : A, un appel chaque semaine (toutes les deux semaines quand sa dernière fiche a plus d'un mois) et le mail des
// recherches clients toutes les deux semaines, envoyé ou non au choix ; B, un appel
// de suivi tous les trois mois sans déclencheur, et un mail de recherches clients toutes les deux semaines, un appel si un
// client cherche dans sa zone ; C, ce mail une fois par mois. Pour tous : une fiche reçue a une réponse sous 24 h, un
// agent qui a répondu à un mail est rappelé sous 24 h. Les mails restent en brouillon jusqu'au clic (Jules, 10 déc.).

import { Records } from '../db.js';
import * as R from './regles.js';
import { clientsDeLaZone } from './mode-appel.js';
import { EQUIPE, prenomDe } from './equipe.js';

export const SIX_MOIS_JOURS = 182;
export const A_JOURS = 7;
/** Un A dont la dernière fiche a plus d'un mois : un appel toutes les deux semaines (11 déc. 2026, Jules). */
export const A_RECENT_JOURS = 30;
export const A_ESPACE_JOURS = 14;
/** Un A reçoit aussi le mail des recherches clients toutes les deux semaines, en brouillon : on choisit de l'envoyer ou non. */
export const A_MAIL_JOURS = 14;
/** Un B sans déclencheur : un appel de suivi tous les trois mois, pour que la relation ne refroidisse pas. */
export const B_SUIVI_JOURS = 90;
export const B_MAIL_JOURS = 14;
export const C_MAIL_JOURS = 30;
/** Les analystes qui ont des agents sans relances (10 déc. 2026, Jules : « Paul garde ses agents, il n'a pas de relance »). */
export const SANS_RELANCES = new Set(['paul.dz@klocka.immo']);

const bas = (e) => String(e || '').trim().toLowerCase();
const jourDe = (iso) => (iso ? R.jourDe(new Date(iso)) : null);
const plusTard = (...x) => x.filter(Boolean).sort().pop() || null;
const RESIDENTIEL = /r[ée]sidenti/i;
const STATUTS_B = new Set(['en_discussion', 'envoie_des_fiches']);
const ISSUES_B = new Set(['a_des_murs', 'veut_mail']);
// Ce que l'agent a lui-même daté (« rappelez-moi le 15 janvier ») ou que l'analyste a choisi : le même motif que
// l'engagement des relances (relances.js).
const PROMIS = /(mandat|échéance qu'il a donnée|comme convenu|il a répondu|suite de notre échange)/i;

/** Pure : le rappel promis (AAAA-MM-JJ) : une date que l'agent a donnée ou que l'analyste a choisie, sinon null. */
export function rappelPromisDe(f) {
  const p = f?.prochaine;
  return p?.le && (p.date_choisie || PROMIS.test(p.quoi || '')) ? String(p.le).slice(0, 10) : null;
}

/** Pure : la dernière fiche reçue d'un agent (AAAA-MM-JJ), d'après sa fiche ou son journal. */
export function derniereFicheDe(f) {
  const journal = (f?.journal || []).filter((e) => e.type === 'fiche').map((e) => e.le);
  return jourDe(plusTard(f?.derniere_fiche_le, ...journal));
}

/** Pure : le dernier contact de Klocka avec l'agent : un appel, un mail parti, une relance par mail. */
export function dernierContactDe(f) {
  const journal = (f?.journal || []).filter((e) => ['appel', 'mail'].includes(e.type)).map((e) => e.le);
  return jourDe(plusTard(f?.dernier_contact_le, f?.dernier_mail_le, f?.dernier_envoi_gmail_le, ...journal));
}

/** Pure : le dernier appel à l'agent (le rythme des appels se compte de là, pas des mails). */
export function dernierAppelDe(f) {
  return jourDe(plusTard(f?.dernier_contact_le, ...(f?.journal || []).filter((e) => e.type === 'appel').map((e) => e.le)));
}

/** Pure : le dernier mail parti vers l'agent. */
export function dernierMailDe(f) {
  return jourDe(plusTard(f?.dernier_mail_le, f?.dernier_envoi_gmail_le, ...(f?.journal || []).filter((e) => e.type === 'mail').map((e) => e.le)));
}

/** Pure : sa dernière réponse à un de nos mails. */
export function derniereReponseDe(f) {
  return jourDe(plusTard(f?.derniere_reponse_le, f?.derniere_reponse_gmail_le, ...(f?.journal || []).filter((e) => e.type === 'reponse').map((e) => e.le)));
}

/**
 * Pure : A, B, C, ou N (nouveau : jamais appelé ni écrit, sans fiche ; il relève de la Prospection, pas des relances,
 * et ne reçoit aucun mail avant un premier appel). `issue` : l'issue de son dernier appel validé, s'il y en a un.
 */
export function niveauDe(f, { jour, issue = null } = {}) {
  const fiche = derniereFicheDe(f);
  if (fiche && fiche >= R.plusJours(jour, -SIX_MOIS_JOURS)) return 'A';
  // N seulement quand rien ne dit qu'on l'a eu : ni appel, ni contact, ni statut, ni analyste, ni relance prévue, ni
  // historique repris de Monday ou de Twenty (des agents travaillés avant Klocka n'ont pas de date de contact ici).
  const jamais = !fiche && !issue && !dernierContactDe(f) && !f?.prochaine?.le && !f?.referent && (!f?.statut || f.statut === 'nouveau') && !/monday|twenty/i.test(String(f?.source || ''));
  if (jamais) return 'N';
  const residentiel = RESIDENTIEL.test(`${f?.remarques || ''} ${f?.specialite || ''} ${f?.resume_dernier_appel || ''}`);
  if (!residentiel && (STATUTS_B.has(f?.statut) || ISSUES_B.has(issue))) return 'B';
  return 'C';
}

/**
 * Pure : ce qui est dû pour un agent, dans l'ordre d'urgence de la liste du jour. Rend la relance la plus urgente
 * { motif, le, canal, raison } ou null, et `prochaine` : la date de la prochaine relance quelle qu'elle soit.
 * `recherches` : les recherches clients de sa zone apparues depuis le dernier contact.
 */
export function relanceDuNiveau(f, { niveau, jour, recherches = [] } = {}) {
  const contact = dernierContactDe(f);
  const appele = dernierAppelDe(f);
  const fiche = derniereFicheDe(f);
  const reponse = derniereReponseDe(f);
  const dues = [];
  // Un rappel promis à venir suspend le rythme du niveau (appels et mails) jusqu'à sa date ; échu, c'est l'engagement
  // des relances qui le porte. Seul ce que l'agent fait lui-même (une fiche, une réponse) passe devant.
  const promis = rappelPromisDe(f);
  const suspendu = !!promis && promis > jour;
  // Pour tous : une fiche reçue a sa réponse sous 24 h ; un agent qui a répondu est rappelé sous 24 h.
  if (fiche && (!contact || fiche > contact)) dues.push({ motif: 'fiche_sans_reponse', le: R.plusJours(fiche, 1), canal: 'appel', raison: `Il a envoyé une fiche le ${R.dateCourte(fiche)} : lui répondre.` });
  if (reponse && (!contact || reponse > contact)) dues.push({ motif: 'reponse_mail', le: R.plusJours(reponse, 1), canal: 'appel', raison: `Il a répondu à notre mail le ${R.dateCourte(reponse)} : le rappeler.` });
  if (!suspendu && (niveau === 'A' || niveau === 'B') && recherches.length) dues.push({ motif: 'recherche_client', le: jour, canal: 'appel', raison: `Nouveau client dans sa zone : ${recherches[0]}.` });
  if (!suspendu && niveau === 'A') {
    // Chaque semaine tant que sa dernière fiche a moins d'un mois, sinon toutes les trois semaines.
    const recent = fiche && fiche >= R.plusJours(jour, -A_RECENT_JOURS);
    const pas = recent ? A_JOURS : A_ESPACE_JOURS;
    dues.push({ motif: 'agent_a', le: appele ? R.plusJours(appele, pas) : jour, canal: 'appel', raison: recent ? 'Agent A : l\'appel de la semaine.' : 'Agent A : l\'appel des deux semaines.' });
  }
  if (!suspendu && niveau === 'B') dues.push({ motif: 'point_b', le: appele ? R.plusJours(appele, B_SUIVI_JOURS) : jour, canal: 'appel', raison: 'Agent B : le point de suivi, trois mois sans appel.' });
  const mail = dernierMailDe(f) || contact;
  if (!suspendu && niveau === 'A') dues.push({ motif: 'mail_a', le: mail ? R.plusJours(mail, A_MAIL_JOURS) : jour, canal: 'mail', raison: 'Mail des recherches clients de sa zone (toutes les deux semaines, envoi au choix).' });
  if (!suspendu && niveau === 'B') dues.push({ motif: 'mail_b', le: mail ? R.plusJours(mail, B_MAIL_JOURS) : jour, canal: 'mail', raison: 'Mail des recherches clients de sa zone (toutes les deux semaines).' });
  if (!suspendu && niveau === 'C') dues.push({ motif: 'mail_c', le: mail ? R.plusJours(mail, C_MAIL_JOURS) : jour, canal: 'mail', raison: 'Mail des recherches clients de sa zone (une fois par mois).' });
  // Un nouveau (N) n'a ni rythme ni mail : son premier appel se fait depuis la Prospection.
  const convenue = f?.prochaine?.le || null;
  const prochaine = [suspendu ? promis : convenue, ...dues.map((d) => d.le)].filter(Boolean).sort()[0] || null;
  const appel = dues.filter((d) => d.canal === 'appel' && d.le <= jour)[0] || null;
  // La prochaine relance par appel (dans le calendrier) : la plus proche des dues à venir, ou le rappel promis.
  const aVenir = [...(suspendu ? [{ motif: 'engagement', le: promis, canal: 'appel', raison: 'Le rappel qu\'il a demandé.' }] : []), ...dues.filter((d) => d.canal === 'appel' && d.le > jour)]
    .sort((x, y) => x.le.localeCompare(y.le));
  return { appel, mail: dues.find((d) => d.canal === 'mail' && d.le <= jour) || null, prochaine, suivante: aVenir[0] || null };
}

/** Les recherches clients actives, une fois par lecture. */
const demandesActives = () => Records.list('DemandeClient').filter((d) => d.active && d.visible !== false && !d.test);

/** Pure : les recherches de la zone d'un agent apparues après une date (texte court de chacune). */
// « Nouvelle » : posée depuis moins de deux semaines, et après le dernier contact avec l'agent (sinon on lui en a parlé).
export const NOUVELLE_JOURS = 14;
export function recherchesNouvelles(demandes, ville, depuis, { jour = R.jourDe(new Date()) } = {}) {
  if (!ville) return [];
  const limite = [depuis, R.plusJours(jour, -NOUVELLE_JOURS)].filter(Boolean).sort().pop();
  const recentes = (demandes || []).filter((d) => String(d.created_date || d.cree_le || '') > `${limite}T23:59:59`);
  return clientsDeLaZone(recentes, ville).filter((c) => !c.ailleurs && !c.partout).map((c) => c.recherche || c.nom).filter(Boolean);
}

/** L'issue du dernier appel validé de chaque agent. */
function dernieresIssues() {
  const m = new Map();
  for (const x of Records.list('AppelAgent')) {
    if (x.essai || x.essai_archive || x.etat !== 'valide' || !x.agent_id) continue;
    const p = m.get(x.agent_id);
    if (!p || String(x.le) > String(p.le)) m.set(x.agent_id, x);
  }
  return m;
}

/** Le niveau et la relance d'un seul agent (la fiche de relance du mode appel). */
export function niveauDUnAgent(f, { maintenantD = new Date() } = {}) {
  if (!f || f.essai || f.statut === 'archive' || f.ne_plus_appeler) return null;
  const jour = R.jourDe(maintenantD);
  const issue = Records.list('AppelAgent').filter((x) => x.agent_id === f.id && x.etat === 'valide' && !x.essai && !x.essai_archive)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))[0]?.issue || null;
  const niveau = niveauDe(f, { jour, issue });
  const recherches = niveau === 'A' || niveau === 'B' ? recherchesNouvelles(demandesActives(), f.ville, dernierContactDe(f), { jour }) : [];
  return { niveau, ...relanceDuNiveau(f, { niveau, jour, recherches }), recherches };
}

/** Le niveau et la relance de chaque agent du carnet (hors essais, archives, « Ne plus appeler »). */
export function niveauxDesAgents({ maintenantD = new Date() } = {}) {
  const jour = R.jourDe(maintenantD);
  const issues = dernieresIssues();
  const demandes = demandesActives();
  const out = new Map();
  for (const f of Records.list('AgentImmo')) {
    if (f.essai || f.statut === 'archive' || f.ne_plus_appeler) continue;
    const niveau = niveauDe(f, { jour, issue: issues.get(f.id)?.issue || null });
    const recherches = niveau === 'A' || niveau === 'B' ? recherchesNouvelles(demandes, f.ville, dernierContactDe(f), { jour }) : [];
    out.set(f.id, { niveau, ...relanceDuNiveau(f, { niveau, jour, recherches }), recherches });
  }
  return out;
}

const DE_L_EQUIPE = new Set(EQUIPE.map((m) => m.email));
const prenomMaj = (e) => { const p = String(prenomDe(e) || e || '').split(/[._@-]/)[0]; return p.charAt(0).toUpperCase() + p.slice(1); };

/**
 * La vue Agents, pour piloter : chaque agent avec son niveau, ses fiches envoyées, le dernier contact, la prochaine
 * relance et son analyste (« Sans analyste » : le premier qui l'appelle le prend).
 */
export function vueAgents({ maintenantD = new Date() } = {}) {
  const niveaux = niveauxDesAgents({ maintenantD });
  const lignes = [];
  for (const f of Records.list('AgentImmo')) {
    const n = niveaux.get(f.id);
    if (!n) continue;
    const ref = bas(f.referent);
    lignes.push({
      id: f.id, nom: f.nom || null, agence: f.agence || null, ville: f.ville || null, telephone: (f.telephones || [])[0] || null,
      niveau: n.niveau, fiches: Number(f.fiches) || (f.fiches_ids || []).length || 0, derniere_fiche: derniereFicheDe(f),
      dernier_contact: dernierContactDe(f), prochaine: n.prochaine,
      analyste: ref ? prenomMaj(ref) : null, sans_relances: SANS_RELANCES.has(ref), de_l_equipe: DE_L_EQUIPE.has(ref),
    });
  }
  const rang = { A: 0, B: 1, C: 2, N: 3 };
  lignes.sort((x, y) => rang[x.niveau] - rang[y.niveau] || String(x.prochaine || '9').localeCompare(String(y.prochaine || '9')) || String(x.nom || '').localeCompare(String(y.nom || ''), 'fr'));
  const compte = (niv) => lignes.filter((l) => l.niveau === niv).length;
  return { ok: true, total: lignes.length, niveaux: { A: compte('A'), B: compte('B'), C: compte('C'), N: compte('N') }, lignes };
}

/**
 * Ce que la fiche unique montre des relances d'un agent (11 déc. 2026, Jules : « dans la fiche, son niveau, quand on l'a
 * appelé, quand la relance est prévue ») : son niveau, son dernier appel (et qui), son prochain appel et son prochain mail.
 */
export function relancesDeLaFiche(f, { maintenantD = new Date() } = {}) {
  if (!f) return null;
  const jour = R.jourDe(maintenantD);
  const nv = niveauDUnAgent(f, { maintenantD });
  const nom = String(f.nom || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const appel = Records.list('AppelAgent')
    .filter((x) => x.etat === 'valide' && !x.essai && !x.essai_archive && x.le && (x.agent_id === f.id || (!x.agent_id && nom && String(x.agent || '').toLowerCase().replace(/\s+/g, ' ').trim() === nom)))
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))[0] || null;
  const dernier = dernierAppelDe(f);
  const dernierLe = appel && (!dernier || R.jourDe(new Date(appel.le)) >= dernier) ? R.jourDe(new Date(appel.le)) : dernier;
  const prochain = nv?.appel || nv?.suivante || null;
  const prochainMail = nv?.mail || null;
  return {
    niveau: nv?.niveau || null,
    dernier_appel: dernierLe ? { le: dernierLe, par: appel && R.jourDe(new Date(appel.le)) === dernierLe ? prenomDe(appel.par) || null : null } : null,
    prochain_appel: prochain ? { le: prochain.le < jour ? jour : prochain.le, en_retard: prochain.le < jour, raison: prochain.raison || null } : null,
    prochain_mail: prochainMail ? { le: prochainMail.le < jour ? jour : prochainMail.le } : null,
  };
}
