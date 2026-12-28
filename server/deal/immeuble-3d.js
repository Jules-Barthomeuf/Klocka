// L'immeuble en 3D de l'onglet Copropriété (22 déc. 2026, Jules, d'après son prototype « Analyse experte du dossier »).
//
// Deux étages, choisis avec Jules le même jour :
//   1. Pour tous les dossiers, sans IA : un immeuble type, nourri par les PV d'AG déjà lus. Chaque résolution est rangée
//      sur sa partie de l'immeuble (façade, toiture, cave, colonnes d'eau, ascenseur) par des mots, notre part se calcule
//      avec la quote-part du règlement, le conseil vient de règles.
//   2. Sur demande : l'équipe dépose des captures Google Earth du bien puis clique « Lancer » (28 déc. 2026), la veille du clone écrit `MODELE_3D <dealId>`, et
//      Claude Code (l'abonnement de Jules, aucune facture) écrit une fiche de l'immeuble de quelques Ko : étages, travées,
//      couleurs, toit, vitrine. Le même moteur la dessine. Jules ne voulait « pas un truc aussi bien, plus léger » que le
//      modèle de 30 Mo de la Place Nationale.
// Rien ici n'appelle un service payant.

import fs from 'fs';
import path from 'path';
import { CHEMIN_UPLOADS, Meta, Records } from '../db.js';
import { notifier } from '../notifications.js';
import { quotePart } from './grille-bail.js';

export const PARTIES = {
  facade: 'Façade',
  toit: 'Toiture',
  cave: 'Cave et structure',
  cana: "Colonnes d'eau",
  asc: 'Ascenseur',
  parties_communes: 'Parties communes',
};

// L'ordre compte : « étanchéité de la toiture terrasse » est la toiture, « réfection de la cage d'escalier » les
// parties communes. Les mots sont cherchés sans accents ni majuscules.
const MOTS = [
  ['asc', /ascenseur|elevateur/],
  ['toit', /toit|toiture|couverture|charpente|terrasse|etancheite|zinguerie|gouttiere|cheneau|cheminee|lucarne/],
  ['facade', /facade|ravalement|enduit|menuiseries? exterieures?|garde[- ]corps|balcon|pierre de taille|devanture/],
  ['cana', /colonnes?|canalisation|plomberie|eaux? (usees|pluviales|vannes)|evacuation|fuite|tuyau|descente|assainissement|reseau d'eau|egout/],
  ['cave', /cave|sous[- ]sol|plancher|fondation|structure|poutre|pilier|fissure|mur porteur|confortement|reprise en sous/],
  ['parties_communes', /cage d'escalier|escalier|hall|parties communes|interphone|digicode|porte d'entree|portail|eclairage|peinture|electricite|desenfumage|local poubelle/],
];

// Les résolutions de gestion : elles ne portent sur aucune partie de l'immeuble et n'ont pas de montant de travaux.
const GESTION = /approbation des comptes|quitus|syndic|conseil syndical|budget previsionnel|fonds de travaux|mandat|honoraires|assurance|secretaire|scrutateur|president de seance|bureau/;

const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** La partie de l'immeuble d'une résolution, d'après son intitulé ; null pour la gestion ou ce qu'on ne sait pas ranger. */
export function partieDe(nom) {
  const t = sansAccents(nom);
  for (const [partie, re] of MOTS) if (re.test(t)) return partie;
  return null;
}

/** La quote-part du lot, lue dans la case du règlement (« 8,97 % (910/10 150) ») : { pct, detail } ou null. */
export function partDuLot(texte) {
  const q = quotePart(texte);
  return q && q.pct > 0 && q.pct < 100 ? { pct: Math.round(q.pct * 100) / 100, detail: q.detail || null } : null;
}

const euros = (n) => `${Math.round(n).toLocaleString('fr-FR')} €`;

/** Ce qu'il faut faire d'une résolution, par règles : son issue, sa partie, son montant. */
export function conseilDe({ issue, partie, montant, notre_part }) {
  const sansMontant = montant == null;
  if (issue === 'adoptee' && !sansMontant && montant > 0) {
    return `Votée : les appels de fonds tombent sur le propriétaire du moment. Demander que le vendeur garde ${notre_part != null ? `notre part (${euros(notre_part)})` : 'les appels'} à sa charge, écrit dans l'offre.`;
  }
  if (issue === 'rejetee' || issue === 'ajournee') {
    if (partie === 'toit' || partie === 'cave') return 'Refusée ou reportée sur une partie qui protège le local : elle reviendra, souvent plus chère. À chiffrer dans le prix.';
    if (partie === 'cana') return 'Refusée ou reportée : une fuite dans la boutique coûterait plus que notre part. Voter pour une fois propriétaire.';
    return 'Refusée ou reportée : elle reviendra à une prochaine assemblée. À garder en tête dans le prix.';
  }
  if (partie === 'asc') return "Vérifier dans le règlement si les lots du rez-de-chaussée paient l'ascenseur : souvent, non.";
  if (sansMontant && partie) return 'Le PV ne dit pas le montant : demander le devis au syndic.';
  return null;
}

/**
 * L'immeuble d'un dossier, tel que l'onglet Copropriété le dessine : notre quote-part, les résolutions de travaux (une
 * par ligne, rangées par argent en jeu), la fiche de l'immeuble si Claude l'a écrite, la demande en cours.
 * `assemblees` : celles de assembleesAG ; `quotePartTexte` : la case « Quote-part & tantièmes » du règlement.
 */
export function immeubleDe({ assemblees = [], quotePartTexte = null, brut = null } = {}) {
  const part = partDuLot(quotePartTexte);
  const resolutions = [];
  for (const a of assemblees) {
    for (const r of a.resolutions || []) {
      if (r.cachee) continue;
      const t = sansAccents(r.nom);
      const partie = partieDe(r.nom);
      if (!partie && (GESTION.test(t) || !(r.montant > 0))) continue;
      const notre_part = r.montant != null && part ? Math.round((r.montant * part.pct) / 100) : null;
      const ligne = { cle: r.cle, nom: r.nom, annee: a.annee || null, issue: r.issue || null, montant: r.montant ?? null, partie: partie || 'parties_communes', notre_part, page: r.page || null, document_id: a.document_id || null };
      resolutions.push({ ...ligne, conseil: conseilDe(ligne) });
    }
  }
  // Par argent en jeu pour nous, puis pour l'immeuble ; les montants inconnus à la fin.
  resolutions.sort((x, y) => (y.notre_part ?? -1) - (x.notre_part ?? -1) || (y.montant ?? -1) - (x.montant ?? -1));
  const i3d = brut?.immeuble_3d || {};
  return {
    part,
    resolutions,
    annees: [...new Set(resolutions.map((r) => r.annee).filter(Boolean))].sort(),
    modele: ficheValide(i3d.modele) ? i3d.modele : null,
    // Le local, pour y entrer (23 déc. 2026, Jules) : la surface et l'activité de la fiche du bien, et l'intérieur
    // que Claude a lu sur les photos s'il y en a.
    local: localDe(brut),
    interieur: interieurValide(i3d.interieur) ? i3d.interieur : null,
    captures: (i3d.captures || []).map((c) => ({ url: c.url, nom: c.nom, le: c.le })),
    demande: i3d.demande || null,
    attente_estimee_s: attenteEstimee(),
  };
}

// --- Le local : on y entre (23 déc. 2026, Jules : « cliquer à l'intérieur du local », « tu inventes, je te dis la
// surface », « copie la déco que tu peux voir ») ----------------------------------------------------------------------

export const ACTIVITES = ['boutique', 'restaurant', 'cafe', 'bureau', 'vide'];
const SOLS = ['parquet', 'carrelage', 'beton', 'moquette', 'tomettes'];
export const ELEMENTS = ['comptoir', 'bar', 'etageres', 'presentoir', 'tables', 'banquette', 'canape', 'bureaux', 'salle_reunion', 'cuisine', 'vitrine_refrigeree', 'cabine', 'miroir', 'tapis', 'plantes', 'cartons'];

/** L'activité du local, d'après les mots de la fiche du bien. */
export function activiteDe(texte) {
  const t = sansAccents(texte);
  if (!t.trim()) return 'boutique';
  if (/restaura|brasserie|pizz|sushi|kebab|burger|traiteur|snack/.test(t)) return 'restaurant';
  if (/\bcafe|\bbar\b|salon de the|coffee|tabac|pmu/.test(t)) return 'cafe';
  if (/bureau|assuranc|mutuel|banque|agence|cabinet|notair|expert|conseil|medical|medecin|dentist|kine|laboratoir|immobili|avocat|comptab/.test(t)) return 'bureau';
  if (/vide|libre|vacant/.test(t)) return 'vide';
  return 'boutique';
}

const valeurDe = (champ) => (champ && typeof champ === 'object' && 'valeur' in champ ? champ.valeur : champ);

/** Ce que la fiche du bien dit du local : sa surface, son activité. */
export function localDe(brut) {
  const lot = brut?.lots?.[0]?.lot || {};
  const surface = Number(valeurDe(lot.surface_m2)) || null;
  const metier = valeurDe(lot.locataire_activite) || null;
  return { surface: surface > 0 ? Math.round(surface) : null, activite: activiteDe(metier), metier: metier ? String(metier).slice(0, 80) : null, locataire: valeurDe(lot.locataire_nom) ? String(valeurDe(lot.locataire_nom)).slice(0, 80) : null };
}

/** L'intérieur lu sur les photos se dessine si chaque valeur tient dans ses bornes. */
export function interieurValide(x) {
  if (!x || typeof x !== 'object') return false;
  if (x.activite != null && !ACTIVITES.includes(x.activite)) return false;
  if (x.surface_m2 != null && !entre(x.surface_m2, 8, 3000)) return false;
  if (x.sol != null && !SOLS.includes(x.sol)) return false;
  for (const c of ['sol_couleur', 'murs', 'mobilier', 'accent']) if (x[c] != null && !couleur(x[c])) return false;
  if (x.eclairage != null && !['chaud', 'froid'].includes(x.eclairage)) return false;
  if (x.elements != null && (!Array.isArray(x.elements) || x.elements.length > 16 || x.elements.some((e) => !ELEMENTS.includes(e)))) return false;
  return true;
}

function interieurNet(x) {
  const c = (v) => (v ? String(v).toLowerCase() : null);
  return {
    activite: x.activite || null, surface_m2: x.surface_m2 != null ? Math.round(x.surface_m2) : null, sol: x.sol || null,
    sol_couleur: c(x.sol_couleur), murs: c(x.murs), mobilier: c(x.mobilier), accent: c(x.accent), eclairage: x.eclairage || null,
    elements: x.elements ? [...new Set(x.elements)] : null, note: typeof x.note === 'string' ? x.note.slice(0, 300) : null,
  };
}

// --- Étage 2 : la fiche de l'immeuble, écrite par Claude Code d'après les captures ---------------------------------

const TOITS = ['ardoise', 'tuiles', 'zinc', 'terrasse'];
// Le parement de la façade (23 déc. 2026) : pierre de taille à joints, enduit lisse, ou brique.
const PAREMENTS = ['pierre', 'enduit', 'brique'];
const couleur = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const entre = (v, a, b) => Number.isFinite(Number(v)) && Number(v) >= a && Number(v) <= b;

/** Une fiche se dessine si chaque valeur tient dans ses bornes : le moteur ne doit jamais recevoir n'importe quoi. */
export function ficheValide(f) {
  if (!f || typeof f !== 'object') return false;
  if (!entre(f.etages, 1, 12) || !entre(f.travees, 1, 20) || !entre(f.largeur_m, 4, 60) || !entre(f.profondeur_m, 4, 30)) return false;
  if (!couleur(f.facade) || (f.volets != null && !couleur(f.volets))) return false;
  if (!f.toit || !TOITS.includes(f.toit.type) || !couleur(f.toit.couleur)) return false;
  if (f.vitrine && (!couleur(f.vitrine.couleur) || (f.vitrine.store != null && !couleur(f.vitrine.store)))) return false;
  if (f.balcons != null && (!Array.isArray(f.balcons) || f.balcons.some((e) => !entre(e, 1, 12)))) return false;
  if (f.balcons_filants != null && (!Array.isArray(f.balcons_filants) || f.balcons_filants.some((e) => !entre(e, 1, 12)))) return false;
  if (f.parement != null && !PAREMENTS.includes(f.parement)) return false;
  if (f.rdc != null && !['vitrine', 'fenetres'].includes(f.rdc)) return false;
  if (f.voisins != null && (!Array.isArray(f.voisins) || f.voisins.some((v) => !['gauche', 'droite'].includes(v?.cote) || !entre(v.etages, 1, 12) || !couleur(v.couleur) || (v.toit != null && !TOITS.includes(v.toit))))) return false;
  return true;
}

/** La fiche gardée : seulement les champs connus, arrondis. */
function ficheNette(f) {
  return {
    etages: Math.round(f.etages), travees: Math.round(f.travees),
    largeur_m: Math.round(f.largeur_m * 10) / 10, profondeur_m: Math.round(f.profondeur_m * 10) / 10,
    facade: f.facade.toLowerCase(), volets: f.volets ? f.volets.toLowerCase() : null,
    toit: { type: f.toit.type, couleur: f.toit.couleur.toLowerCase(), mansarde: !!f.toit.mansarde },
    vitrine: f.vitrine ? { couleur: f.vitrine.couleur.toLowerCase(), store: f.vitrine.store ? f.vitrine.store.toLowerCase() : null } : null,
    corniche: !!f.corniche,
    parement: f.parement || null,
    // `rdc` : une vitrine de boutique, ou des fenêtres et une porte comme aux étages (bureaux, ancien bâtiment).
    rdc: f.rdc || null,
    // `garde_corps` : des fenêtres hautes à garde-corps de fer, comme à Paris ou Nice ; sinon des fenêtres à allège.
    garde_corps: !!f.garde_corps,
    balcons: (f.balcons || []).map((e) => Math.round(e)),
    balcons_filants: (f.balcons_filants || []).map((e) => Math.round(e)),
    voisins: (f.voisins || []).map((v) => ({ cote: v.cote, etages: Math.round(v.etages), couleur: v.couleur.toLowerCase(), toit: v.toit || null })),
    note: typeof f.note === 'string' ? f.note.slice(0, 300) : null,
  };
}

const dealDe = (dealId) => Records.findBy('Deal', 'deal_id', dealId) || null;

// Le temps d'attente estimé (28 déc. 2026, Jules : « qu'on voie le temps d'attente estimé avec un petit chronomètre ;
// quand c'est fini, on reçoit une notification ») : la médiane des dix derniers dessins, de « Lancer » à la fiche posée ;
// dix minutes tant qu'il n'y en a pas eu.
const CLE_DUREES = 'immeuble3d.durees';
const ATTENTE_DEFAUT_S = 600;
const lireDurees = () => { try { const d = JSON.parse(Meta.get(CLE_DUREES) || '[]'); return Array.isArray(d) ? d.filter((x) => Number.isFinite(x) && x > 0) : []; } catch { return []; } };
/** Pure : la médiane de durées en secondes, arrondie à la minute, ou la valeur par défaut. */
export function medianeAttente(durees = []) {
  if (!durees.length) return ATTENTE_DEFAUT_S;
  const t = [...durees].sort((a, b) => a - b);
  const m = t.length % 2 ? t[(t.length - 1) / 2] : (t[t.length / 2 - 1] + t[t.length / 2]) / 2;
  return Math.max(60, Math.round(m / 60) * 60);
}
export const attenteEstimee = () => medianeAttente(lireDurees());
function noterDuree(s) {
  // Une demande restée des jours sans session ne dit rien du temps de dessin : au-delà de six heures, on ne la compte pas.
  if (!(s > 0 && s < 6 * 3600)) return;
  try { Meta.set(CLE_DUREES, JSON.stringify([...lireDurees(), Math.round(s)].slice(-10))); } catch { /* sans mémoire */ }
}
function maj(dealId, fn) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const i3d = structuredClone(brut.immeuble_3d || {});
  fn(i3d);
  Records.update('Deal', brut.id, { immeuble_3d: i3d });
  return i3d;
}

// Ajouter, retirer, puis lancer (28 déc. 2026, Jules : « ouvrir un truc d'import pour mettre les photos qu'on veut et
// aussi supprimer ce qu'on veut ; ensuite on fait Lancer, ça ne lance pas automatiquement ») : déposer ne demande plus
// rien ; seule « Lancer » pose la demande que la veille du clone lit.
export const CAPTURES_MAX = 12;

/** L'équipe ajoute des photos au bien. Rien n'est demandé à Klock : il faut « Lancer ». */
export function ajouterCaptures(dealId, fichiers, user) {
  if (!fichiers?.length) return { ok: false, error: 'Aucune photo' };
  const images = fichiers.filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.mime));
  if (!images.length) return { ok: false, error: 'Des images seulement (PNG, JPEG, WebP)' };
  const avant = (dealDe(dealId)?.immeuble_3d?.captures || []).length;
  if (avant + images.length > CAPTURES_MAX) return { ok: false, error: `${CAPTURES_MAX} photos au plus : retirez-en avant d'en ajouter` };
  const le = new Date().toISOString();
  const i3d = maj(dealId, (e) => {
    e.captures = [...(e.captures || []), ...images.map((f) => ({ url: f.url, nom: f.nom, le, par: user?.email || null }))];
  });
  if (!i3d) return { ok: false, error: 'Dossier introuvable', statut: 404 };
  return { ok: true, captures: i3d.captures.length };
}

/** Retirer une photo de la liste ; le fichier reste dans les dépôts, rien n'est effacé du disque. */
export function retirerCapture(dealId, url) {
  let trouve = false;
  const i3d = maj(dealId, (e) => {
    const n = (e.captures || []).length;
    e.captures = (e.captures || []).filter((c) => c.url !== url);
    trouve = e.captures.length < n;
  });
  if (!i3d) return { ok: false, error: 'Dossier introuvable', statut: 404 };
  return trouve ? { ok: true, captures: i3d.captures.length } : { ok: false, error: 'Photo introuvable' };
}

/** « Lancer » : la demande attend la veille du clone, avec les photos de ce moment. */
export function lancerModele(dealId, user) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, error: 'Dossier introuvable', statut: 404 };
  if (!(brut.immeuble_3d?.captures || []).length) return { ok: false, error: 'Ajoutez au moins une photo' };
  const le = new Date().toISOString();
  const i3d = maj(dealId, (e) => { e.demande = { statut: 'en_attente', le, par: user?.email || null }; });
  return { ok: true, demande: i3d.demande };
}

/** Ajouter et lancer d'un geste (gardé pour les essais et les anciens appels). */
export function demanderModele(dealId, fichiers, user) {
  const a = ajouterCaptures(dealId, fichiers, user);
  if (!a.ok) return a;
  const l = lancerModele(dealId, user);
  return l.ok ? { ...l, captures: a.captures } : l;
}

/** Les demandes qui attendent, pour la veille du clone. */
export function demandesEnAttente() {
  return Records.list('Deal')
    .filter((d) => d.immeuble_3d?.demande?.statut === 'en_attente')
    .map((d) => ({ deal_id: d.deal_id, titre: d.titre || d.nom || null, le: d.immeuble_3d.demande.le, captures: (d.immeuble_3d.captures || []).map((c) => c.url) }));
}

/** Le fichier d'une capture sur le disque, pour la route du clone ; null si le nom sort du dossier des dépôts. */
export function cheminCapture(dealId, n) {
  const c = (dealDe(dealId)?.immeuble_3d?.captures || [])[n];
  if (!c?.url?.startsWith('/uploads/')) return null;
  const nom = path.basename(c.url);
  const chemin = path.join(CHEMIN_UPLOADS, nom);
  return fs.existsSync(chemin) ? path.resolve(chemin) : null;
}

/** Claude Code pose la fiche : elle remplace l'immeuble type. Une fiche hors bornes est refusée, rien ne change. */
// La fiche peut ne dire que l'intérieur (des photos du local seules) : `interieur` se pose à part de l'immeuble.
export function poserModele(dealId, fiche) {
  const facade = ficheValide(fiche);
  const dedans = fiche?.interieur != null && interieurValide(fiche.interieur);
  if (fiche?.interieur != null && !dedans) return { ok: false, error: "Intérieur hors bornes" };
  if (!facade && !dedans) return { ok: false, error: 'Fiche incomplète ou hors bornes' };
  const le = new Date().toISOString();
  const avant = dealDe(dealId);
  const demande = avant?.immeuble_3d?.demande || null;
  const i3d = maj(dealId, (e) => {
    if (facade) e.modele = { ...ficheNette(fiche), le };
    if (dedans) e.interieur = { ...interieurNet(fiche.interieur), le };
    e.demande = { ...(e.demande || {}), statut: 'fait', fait_le: le };
  });
  if (!i3d) return { ok: false, error: 'Dossier introuvable', statut: 404 };
  // Fini : la durée sert l'estimation suivante, et la personne qui a lancé reçoit sa notification (« C'est prêt : »
  // est une notification gardée, montrée en avis avec « Voir »).
  if (demande?.statut === 'en_attente') {
    noterDuree((Date.parse(le) - Date.parse(demande.le)) / 1000);
    const titre = avant.titre || avant.nom || 'ce dossier';
    notifier({
      pour: demande.par || null, titre: `C'est prêt : l'immeuble de ${titre} est dessiné`,
      texte: "Klock l'a dessiné d'après vos photos, dans la Copropriété.",
      lien: `/Analyse?deal_id=${encodeURIComponent(dealId)}&partie=copropriete`, action: 'Voir',
      cle: `immeuble-3d:${dealId}:${demande.le}`,
    });
  }
  return { ok: true, modele: i3d.modele || null, interieur: i3d.interieur || null };
}

/** Revenir à l'immeuble type (la fiche est gardée à côté, rien n'est supprimé). */
export function retirerModele(dealId) {
  const i3d = maj(dealId, (e) => {
    if (e.modele) e.modele_retire = e.modele;
    delete e.modele;
    if (e.demande) e.demande = { ...e.demande, statut: 'retire' };
  });
  return i3d ? { ok: true } : { ok: false, error: 'Dossier introuvable', statut: 404 };
}
