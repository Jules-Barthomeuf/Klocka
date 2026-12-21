// Le tableau de bord des deals (12 déc. 2026, Jules : « un dashboard avec le suivi de tous les projets, les honoraires,
// tout ça pour un peu tout rassembler et vraiment pouvoir suivre facilement tous les deals qu'on fait » ; « mets ça dans
// le Kanban »). Posé en tête du Suivi des transactions, au-dessus du kanban. Sans IA.
//
// Pourquoi (même jour) : sur les transactions arrivées en LOI, 12 finalisées pour 29 arrêtées. Les causes, dites par
// Jules : le vendeur trop lent (Mina à Toulouse, Pierre Chatin), pas de financement, l'offre refusée, l'acheteur qui se
// retire sans raison, des travaux de copropriété découverts tard. La LOI de la maison écrit déjà ses échéances
// (validité à 7 jours, pièces à 9, exclusivité à 23 : ak/loi.js, echeances) et demande les trois derniers PV d'AG, mais
// personne ne les suivait une fois la lettre partie. Ici, chaque deal en cours dit ce qui le menace.
//
// Ce que Klocka retient d'un deal (SuiviDeal, une fiche par transaction, clé « objet:id ») : la cause d'un arrêt, le
// financement vérifié ou non, les PV d'AG reçus, les échéances retouchées, le client replacé. Rien de cela ne part dans
// Twenty (les champs de la transaction restent ceux de CHAMPS, server/suivi-transactions.js).
//
// Les échéances d'un deal : celles retouchées à la main, sinon celles de la LOI rédigée dans Klocka à la même adresse,
// sinon la règle de la maison comptée depuis la création de la transaction (dite « estimées »).

import { randomUUID } from 'node:crypto';
import { Records } from './db.js';
import { ARRETS, ETAPES, cleAdresse, memeAdresse } from './suivi-transactions.js';
import { echeances as echeancesDeLaMaison } from './ak/loi.js';
import { projetsLegers } from './lectures-legeres.js';

export const ENTITE = 'SuiviDeal';

/** Les causes d'un arrêt, dans les mots de Jules (12 déc. 2026). */
export const CAUSES = [
  ['vendeur_lent', 'Vendeur trop lent'],
  ['financement', 'Pas de financement'],
  ['offre_refusee', 'Offre refusée'],
  ['acheteur_retire', "L'acheteur s'est retiré"],
  ['travaux_copro', 'Travaux de copropriété'],
  ['preemption', 'Préemption'],
  ['autre', 'Autre'],
];
const CLES_CAUSES = new Set(CAUSES.map(([k]) => k));
// Un statut d'arrêt qui dit déjà sa cause ; « Avortée » ne dit rien : elle est à renseigner.
const CAUSE_DU_STATUT = { OFFRE_REFUSEE: 'offre_refusee', FINANCEMENT_OUT: 'financement', PREEMPTION: 'preemption' };

const EN_COURS = new Set(ETAPES.filter((e) => e.cle !== 'FINALISEE').map((e) => e.cle));
/** Les statuts d'un deal en cours (ni finalisé ni arrêté). */
export const EN_COURS_STATUTS = EN_COURS;
const estArret = (statut) => ARRETS.some((a) => a.cle === statut);
const cleDe = (c) => `${c.objet}:${c.id}`;

const jourIso = (t) => {
  const s = String(t || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const dateCourte = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

/** Pure : la cause d'un deal arrêté : celle choisie, sinon celle que dit son statut ; null quand il faut la renseigner. */
export function causeDe(carte, suivi) {
  if (!estArret(carte.statut)) return null;
  return (suivi?.raison_arret && CLES_CAUSES.has(suivi.raison_arret) ? suivi.raison_arret : null) || CAUSE_DU_STATUT[carte.statut] || null;
}

/** Pure : les échéances des LOI de Klocka, avec leur adresse ({ cle, date, validite, documents, exclusivite }). */
export function echeancesDesLettres(lettres) {
  const out = [];
  for (const l of lettres) {
    const c = l.champs || {};
    const cle = cleAdresse(c.adresse_bien);
    const date = jourIso(c.date) || jourIso(l.cree_le);
    if (!cle || !date) continue;
    const maison = echeancesDeLaMaison(date);
    out.push({
      cle, date,
      validite: jourIso(c.validite) || maison.validite,
      documents: jourIso(c.limite_documents) || maison.limite_documents,
      exclusivite: jourIso(c.fin_exclusivite) || maison.fin_exclusivite,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Pure : les échéances d'un deal. La base vient de la LOI de Klocka à la même adresse (`source: 'loi'`), sinon de la
 * règle de la maison depuis la création de la transaction (`'estimees'`) ; chaque date retouchée à la main remplace la
 * sienne (`saisies` : leurs noms).
 */
export function echeancesDe(carte, suivi, lettres = []) {
  const a = cleAdresse(carte.bien);
  const l = a && lettres.find((x) => memeAdresse(a, x.cle));
  let base = null;
  if (l) base = { validite: l.validite, documents: l.documents, exclusivite: l.exclusivite, date_loi: l.date, source: 'loi' };
  else {
    const depart = carte.cree_le || carte.depuis;
    if (depart) {
      const m = echeancesDeLaMaison(depart);
      base = { validite: m.validite, documents: m.limite_documents, exclusivite: m.fin_exclusivite, date_loi: depart, source: 'estimees' };
    }
  }
  const e = suivi?.echeances || {};
  const saisies = ['validite', 'documents', 'exclusivite'].filter((k) => jourIso(e[k]));
  if (!base && !saisies.length) return null;
  const out = { validite: null, documents: null, exclusivite: null, date_loi: null, source: 'saisies', ...(base || {}), saisies };
  for (const k of saisies) out[k] = jourIso(e[k]);
  return out;
}

/**
 * Pure : ce qui menace un deal en cours, le plus grave d'abord. Chaque alerte : { cle, niveau ('alerte' | 'attention'),
 * texte }. Rien pour un deal finalisé, arrêté ou sans statut.
 */
export function alertesDe(carte, info, aujourdhui) {
  const s = carte.statut;
  if (!EN_COURS.has(s)) return [];
  const { echeances: e, financement, pieces_copro: pieces } = info || {};
  const out = [];
  const avantOffre = s === 'LOI_EN_COURS';
  const avantFinancement = s === 'LOI_EN_COURS' || s === 'OFFRE_ACCEPTEE';
  const avantCompromis = avantFinancement || s === 'FINANCEMENT_OK';

  if (avantOffre && e?.validite) {
    const j = ecart(aujourdhui, e.validite);
    if (j < 0) out.push({ cle: 'validite', niveau: 'alerte', texte: `Pas de réponse du vendeur (offre valable au ${dateCourte(e.validite)})` });
    else if (j <= 2) out.push({ cle: 'validite', niveau: 'attention', texte: `Réponse du vendeur attendue le ${dateCourte(e.validite)}` });
  }
  if (avantFinancement && e?.exclusivite && ecart(aujourdhui, e.exclusivite) < 0) {
    out.push({ cle: 'exclusivite', niveau: 'alerte', texte: `Exclusivité finie le ${dateCourte(e.exclusivite)} : relancer ou lâcher` });
  }
  if (avantCompromis && !pieces) {
    if (avantFinancement && e?.documents && ecart(aujourdhui, e.documents) < 0) {
      out.push({ cle: 'pieces', niveau: 'alerte', texte: `PV d'AG en retard (dus le ${dateCourte(e.documents)})` });
    } else if (!avantOffre) {
      out.push({ cle: 'pieces', niveau: 'attention', texte: "PV d'AG à lire avant le compromis" });
    }
  }
  if (avantFinancement && financement !== 'verifie') {
    out.push({ cle: 'financement', niveau: 'attention', texte: 'Financement pas vérifié' });
  }
  // Le temps passé dans l'étape : le compromis attend le notaire, il a droit à trois mois.
  if (carte.depuis) {
    const j = ecart(carte.depuis, aujourdhui);
    const [attention, alerte] = s === 'COMPROMIS' ? [90, 120] : [30, 60];
    if (j > alerte) out.push({ cle: 'immobile', niveau: 'alerte', texte: `Sans bouger depuis ${j} jours` });
    else if (j > attention) out.push({ cle: 'immobile', niveau: 'attention', texte: `Sans bouger depuis ${j} jours` });
  }
  return out.sort((a, b) => (a.niveau === b.niveau ? 0 : a.niveau === 'alerte' ? -1 : 1));
}

/** Pure : ce que la carte porte en plus pour le tableau de bord et la fiche. */
export function infoDeal(carte, suivi, lettres, aujourdhui) {
  const echeances = EN_COURS.has(carte.statut) ? echeancesDe(carte, suivi, lettres) : null;
  const info = {
    financement: suivi?.financement || null,
    pieces_copro: !!suivi?.pieces_copro,
    echeances,
    cause: causeDe(carte, suivi),
    cause_note: suivi?.raison_note || '',
    replace_le: suivi?.replace_le || null,
  };
  return { ...info, alertes: alertesDe(carte, info, aujourdhui) };
}

const nomClient = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Pure : le tableau de bord. `cartes` : celles de l'année regardée, chacune avec son `deal` (infoDeal) ; `toutes` : les
 * deux années (l'entonnoir et les clients à replacer ne dépendent pas de l'année) ; `fait` : les projets présentés
 * des douze derniers mois.
 */
export function tableauDeBord({ cartes, toutes = cartes, fait = {}, aujourdhui }) {
  const somme = (l) => l.reduce((t, c) => t + (c.honoraires || 0), 0);
  const enCours = cartes.filter((c) => EN_COURS.has(c.statut));
  const finies = cartes.filter((c) => c.statut === 'FINALISEE');
  const arretees = cartes.filter((c) => estArret(c.statut));
  const termines = finies.length + arretees.length;
  const reussite = termines ? finies.length / termines : null;

  // À traiter : les deals en cours qui ont au moins une alerte ; le plus grave, puis les plus gros honoraires.
  const poids = (c) => c.deal.alertes.filter((a) => a.niveau === 'alerte').length * 10 + c.deal.alertes.length;
  const aTraiter = enCours.filter((c) => c.deal.alertes.length)
    .sort((a, b) => poids(b) - poids(a) || (b.honoraires || 0) - (a.honoraires || 0))
    .map((c) => ({ cle: cleDe(c), nom: c.nom, clients: c.clients, dossier: c.dossier || c.bien || null, statut: c.statut, honoraires: c.honoraires, alertes: c.deal.alertes }));

  // Pourquoi on perd : les arrêts par cause, et ceux dont la cause reste à dire.
  const parCause = new Map();
  for (const c of arretees) {
    const k = c.deal.cause || 'a_renseigner';
    const x = parCause.get(k) || { cause: k, nombre: 0, honoraires: 0 };
    x.nombre += 1;
    x.honoraires += c.honoraires || 0;
    parCause.set(k, x);
  }
  const pertes = [...parCause.values()].sort((a, b) => (a.cause === 'a_renseigner') - (b.cause === 'a_renseigner') || b.nombre - a.nombre);

  // Les clients à replacer : un deal arrêté depuis moins de 120 jours, un client qui n'a pas d'autre deal en cours,
  // pas encore marqué « replacé ». Un acheteur qui est allé jusqu'à la LOI est le plus chaud qu'on ait.
  const vivants = new Set(toutes.filter((c) => EN_COURS.has(c.statut) || c.statut === 'FINALISEE').map((c) => nomClient(c.clients)).filter(Boolean));
  const vus = new Set();
  const aReplacer = toutes
    .filter((c) => estArret(c.statut) && c.clients && !c.deal.replace_le && c.depuis && ecart(c.depuis, aujourdhui) <= 120)
    .sort((a, b) => String(b.depuis).localeCompare(String(a.depuis)))
    .filter((c) => { const n = nomClient(c.clients); if (vivants.has(n) || vus.has(n)) return false; vus.add(n); return true; })
    .map((c) => ({ cle: cleDe(c), clients: c.clients, dossier: c.dossier || c.bien || c.nom, cause: c.deal.cause, depuis: c.depuis, jours: ecart(c.depuis, aujourdhui) }));

  // L'entonnoir des douze derniers mois, toutes années : des projets présentés aux actes. Les fiches et les dossiers n'y
  // sont pas : ils ne se comptent que depuis la Mémoire et la refonte des dossiers (automne 2026), et leurs taux sur
  // douze mois passaient les 100 %. Ils restent sur les pages Statistiques et Objectifs.
  const debut = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - 365 * 86400000).toISOString().slice(0, 10);
  const lois = toutes.filter((c) => (c.cree_le || '') >= debut).length;
  const actes = toutes.filter((c) => c.statut === 'FINALISEE' && (c.date_acte || c.depuis || '') >= debut).length;
  const etapes = [
    ['projets', 'Projets présentés', fait.projets],
    ['lois', 'LOI', lois],
    ['actes', 'Actes', actes],
  ].filter(([, , n]) => n != null).map(([cle, mot, nombre]) => ({ cle, mot, nombre }));
  // Un taux au-dessus de 100 % ne dit rien (deux sources qui ne couvrent pas la même période) : il ne s'affiche pas.
  etapes.forEach((e, i) => { if (i > 0) { const t = etapes[i - 1].nombre ? e.nombre / etapes[i - 1].nombre : null; e.taux = t != null && t <= 1 ? t : null; } });

  return {
    chiffres: {
      encaisse: { honoraires: somme(finies), nombre: finies.length },
      en_cours: { honoraires: somme(enCours), nombre: enCours.length, probable: reussite == null ? null : Math.round(somme(enCours) * reussite) },
      reussite: { taux: reussite, finalisees: finies.length, terminees: termines },
      perdu: { honoraires: somme(arretees), nombre: arretees.length },
      a_traiter: aTraiter.length,
    },
    a_traiter: aTraiter,
    pertes,
    a_replacer: aReplacer,
    entonnoir: { depuis: debut, etapes },
    causes: CAUSES,
  };
}

// ---------------------------------------------------------------------------
// Lecture et écriture
// ---------------------------------------------------------------------------

export const suivisParCle = () => new Map(Records.list(ENTITE).map((r) => [r.cle, r]));

export async function lettresAvecEcheances() {
  try {
    const { ENTITE: LOI } = await import('./offres.js');
    return echeancesDesLettres(Records.list(LOI));
  } catch { return []; }
}

/** Les projets présentés des douze derniers mois (un projet créé, ni test ni essai, comme la page Statistiques). */
export async function faitSurDouzeMois(aujourdhui) {
  const debut = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - 365 * 86400000).toISOString().slice(0, 10);
  const jourDe = (v) => (v ? new Date(v).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' }) : '');
  return { projets: projetsLegers().filter((x) => !x.test && !x.essai && jourDe(x.created_date) >= debut).length };
}

/** Pure : les valeurs reçues de l'écran, ramenées à ce que SuiviDeal garde. Erreur 400 sur une cause inconnue. */
export function valeursDuSuivi(v = {}) {
  const out = {};
  if ('raison_arret' in v) {
    if (v.raison_arret && !CLES_CAUSES.has(v.raison_arret)) throw Object.assign(new Error('Cause inconnue.'), { status: 400 });
    out.raison_arret = v.raison_arret || null;
  }
  if ('raison_note' in v) out.raison_note = String(v.raison_note || '').trim().slice(0, 500);
  if ('financement' in v) out.financement = v.financement === 'verifie' ? 'verifie' : null;
  if ('pieces_copro' in v) out.pieces_copro = !!v.pieces_copro;
  if ('replace' in v) out.replace_le = v.replace ? new Date().toISOString().slice(0, 10) : null;
  if ('echeances' in v) {
    const e = v.echeances || {};
    out.echeances = { validite: jourIso(e.validite), documents: jourIso(e.documents), exclusivite: jourIso(e.exclusivite), ...('pret' in e ? { pret: jourIso(e.pret) } : {}) };
  }
  // Le financement de la fiche d'un deal (21 déc. 2026) : le prêt demandé et l'apport vérifié, en euros.
  for (const k of ['pret', 'apport']) if (k in v) out[k] = Math.max(0, Math.round(Number(String(v[k] ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.')) || 0)) || null;
  return out;
}

/** Où en est une banque consultée (21 déc. 2026). */
export const STATUTS_BANQUE = ['consultee', 'dossier', 'accord', 'offre', 'refus'];
const ROLES_PERSONNE = ['vendeur', 'notaire_acheteur', 'notaire_vendeur', 'banque', 'autre'];
const court = (t, n = 120) => String(t || '').trim().slice(0, n);

/**
 * Pure : une ligne d'une liste gardée sur le deal (`banques`, `personnes`), ajoutée ou changée par son `id`. Une ligne à
 * la fois : deux personnes sur le même deal ne s'effacent pas l'une l'autre. `retire` : marquée, jamais effacée.
 */
export function ligneChangee(liste, recue, { quoi, neufId }) {
  const l = Array.isArray(liste) ? liste : [];
  const vu = recue.id ? l.find((x) => x.id === recue.id) : null;
  if (recue.id && !vu) throw Object.assign(new Error('Ligne introuvable.'), { status: 404 });
  const x = { ...(vu || { id: neufId }) };
  if (!vu || 'nom' in recue) x.nom = court(recue.nom);
  if (!x.nom) throw Object.assign(new Error('Écrivez un nom.'), { status: 400 });
  if (quoi === 'banque') {
    if (!vu || 'statut' in recue) x.statut = STATUTS_BANQUE.includes(recue.statut) ? recue.statut : 'consultee';
  } else {
    if (!vu || 'role' in recue) x.role = ROLES_PERSONNE.includes(recue.role) ? recue.role : 'autre';
    for (const k of ['telephone', 'email']) if (!vu || k in recue) x[k] = court(recue[k]) || null;
  }
  if ('retire' in recue) x.retire = !!recue.retire;
  return vu ? l.map((y) => (y.id === vu.id ? x : y)) : [...l, x];
}

/** Ce qu'on retient d'un deal, écrit dans Klocka (pas dans Twenty). */
export function modifierSuiviDeal({ objet, id, valeurs, par = null }) {
  if (!objet || !id) throw Object.assign(new Error('Transaction inconnue.'), { status: 400 });
  const v = valeursDuSuivi(valeurs);
  if (!Object.keys(v).length && !valeurs?.banque && !valeurs?.personne) throw Object.assign(new Error('Rien à écrire.'), { status: 400 });
  const cle = `${objet}:${id}`;
  const vu = Records.findBy(ENTITE, 'cle', cle);
  const tout = { ...v, cle, par, maj_le: new Date().toISOString() };
  // Une date envoyée seule ne touche pas les autres : seules les clés reçues changent.
  if ('echeances' in v) {
    const recues = Object.keys(valeurs.echeances || {}).filter((k) => k in v.echeances);
    tout.echeances = { ...(vu?.echeances || {}), ...Object.fromEntries(recues.map((k) => [k, v.echeances[k] ?? null])) };
  }
  if (valeurs.banque) tout.banques = ligneChangee(vu?.banques, valeurs.banque, { quoi: 'banque', neufId: randomUUID() });
  if (valeurs.personne) tout.personnes = ligneChangee(vu?.personnes, valeurs.personne, { quoi: 'personne', neufId: randomUUID() });
  const r = vu ? Records.update(ENTITE, vu.id, tout) : Records.create(ENTITE, tout);
  return { ok: true, suivi: r };
}
