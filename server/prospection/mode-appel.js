// Le mode appel de la prospection (6 oct. 2026) : une ville, ses agences
// rangées par ce qui compte (relance due d'abord, les agences de commerce
// avant le résidentiel, les mortes en gris à la fin), puis une file d'appels
// pensée pour le téléphone. L'analyste appelle, tape l'issue en un geste, et
// ne dicte que pour les vraies conversations. La plateforme écrit dans
// Monday, puis RELIT Monday : le reçu dit ce qui y est réellement, pas ce qui
// a été demandé. Un échec reste orange et se réessaie seul.

import { horsVille, villeDeLAgence } from './ville-agence.js';
import { communeDeListe } from './liste-par-personnes.js';
import { avecPhotos, rangerInterlocuteurs } from '../../src/lib/interlocuteurs.js';
import { avecMailsDeduits } from './mails-deduits.js';
import { Records } from '../db.js';
import { TRANSCRIPTION_MAX } from './aujourdhui.js';
import * as R from './regles.js';
import { ligneDeRemarque } from './monday-agents.js';
import { estVilleCotee } from '../villes-cotees.js';
import { sessionEnCours } from './ma-session.js';
import { reglesActives, trier, supprimerAgence } from './ecarter-agences.js';

// Une durée qui ne peut pas être celle de l'appel ne s'enregistre pas (26 nov. 2026, Jules : « des répondeur, message
// laissé de 2 secondes, c'est impossible ») : laisser un message prend au moins dix secondes. Sans durée plutôt qu'une
// durée fausse : le Suivi juge la qualité des appels sur elle.
export const DUREE_MIN_MESSAGE_S = 10;
export function dureePlausible(issue, dureeS) {
  const d = Number(dureeS);
  if (!Number.isFinite(d) || d <= 0) return null;
  if (issue === 'repondeur' && d < DUREE_MIN_MESSAGE_S) return null;
  return Math.round(d);
}

const AGENCE = 'AgenceProspect';
const LISTE = 'ListeAgences';
const SESSION = 'SessionAppel';
const ATTENTE = 'MondayAttente';
const APPEL = 'AppelAgent';
const maintenant = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Ce qui fait remonter une agence : le commerce et l'entreprise
// ---------------------------------------------------------------------------

const COMMERCE = /\b(commerces?|commercial|commerciale|commerciaux|fonds|entreprises?|bureaux|locaux|murs|pro|professionnel|investissement|cessions?|tertiaire|retail|business|horeca|cbre|bnp|bnppre|arthur loyd|jll|cushman|knight frank|keops|ace)\b/i;
const RESIDENTIEL = /\b(locations?|gestion locative|syndic|saisonnieres?|vacances|residences?|logements?|habitat|appartements?|villas?|luxe|prestige|sotheby'?s?|viager)\b/i;

/**
 * Pure : la pertinence d'une agence pour Klocka. Le nom d'abord (« Azurea
 * Commerces & Entreprises », « Liberté Commerces »), puis ses annonces de
 * commerce chez Equimmox. Une agence qui ne parle que de location
 * résidentielle descend. C'est le tri que l'équipe faisait de tête.
 */
export function pertinence(a) {
  const nom = [a?.nom, a?.raison_sociale].filter(Boolean).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Ses spécialités chez Apollo (« immobilier commercial », « fonds de commerce »).
  const mots = (a?.apollo_mots || []).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const motifs = [];
  let score = 0;
  const commerce = COMMERCE.test(nom);
  if (commerce) { score += 5; motifs.push('commerce ou entreprise'); }
  if (!commerce && /(immobilier commercial|commercial real estate|commerces?|fonds de commerce|immobilier d.entreprise|bureaux|locaux commerciaux|retail)/i.test(mots)) { score += 3; motifs.push('spécialité commerce (Apollo)'); }
  const n = Number(a?.annonces_commerce) || 0;
  if (n) { score += Math.min(4, n); motifs.push(`${n} annonce${n > 1 ? 's' : ''} de commerce`); }
  const residentiel = (RESIDENTIEL.test(nom) || (/(luxe|location saisonniere|gestion locative|residentiel)/i.test(mots) && !/(commercial|commerce)/i.test(mots))) && !commerce;
  if (residentiel) { score -= 3; motifs.push('résidentiel'); }
  return { score, specialite: score >= 4 ? 'commerce' : residentiel ? 'residentiel' : 'generaliste', motifs };
}

// ---------------------------------------------------------------------------
// Le statut d'une agence, croisé avec Monday et nos appels
// ---------------------------------------------------------------------------

const MORT = /\b(mort|morte|ne plus|perdu|ferm|cess|liquid|blacklist|archiv)/i;
const INTERESSE = /(int[ée]ress|discussion|chaud|partenaire|envoie des fiches|contact r[ée]gulier|a des murs)/i;

/** Pure : le prénom d'une adresse de l'équipe. */
const prenom = (email) => {
  const p = String(email || '').split('@')[0].split(/[._-]/)[0];
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
};

/** Pure : une date Monday ou ISO en AAAA-MM-JJ, ou null. */
export function jourIso(v) {
  const t = String(v || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** Pure : « il y a 3 semaines », « hier », « aujourd'hui ». */
export function ilYa(jour, maintenantD = new Date()) {
  const j = jourIso(jour);
  if (!j) return null;
  const jours = Math.round((Date.parse(`${R.jourDe(maintenantD)}T12:00:00Z`) - Date.parse(`${j}T12:00:00Z`)) / 86400000);
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return 'hier';
  if (jours < 14) return `il y a ${jours} jours`;
  if (jours < 60) return `il y a ${Math.round(jours / 7)} semaines`;
  if (jours < 365) return `il y a ${Math.round(jours / 30)} mois`;
  const ans = Math.round(jours / 365);
  return `il y a ${ans} an${ans > 1 ? 's' : ''}`;
}

/**
 * Pure : où en est une agence. `etat` : jamais (jamais contactée), contact
 * (déjà en contact), relance (relance due, en haut), morte (en gris, à ne pas
 * rappeler). `probable` : Monday ne la reconnaît que par son nom ou son
 * domaine, l'écran le dit au lieu de trancher.
 */
export function statutDeLAgence(a, { fiche = null, appels = [], maintenantD = new Date() } = {}) {
  const jour = R.jourDe(maintenantD);
  // Les rapprochements d'avant le 6 oct. 2026 n'ont pas de confiance : elle se
  // déduit de ce qui a reconnu l'agence (le numéro ou le mail sont sûrs).
  const mc0 = a?.monday_connu || null;
  const mc = mc0 && !mc0.confiance ? { ...mc0, confiance: ['téléphone', 'mail', 'un de ses agents'].includes(mc0.par) ? 'sure' : 'probable' } : mc0;
  const dernier = [...appels].sort((x, y) => String(y.le).localeCompare(String(x.le)))[0] || null;
  const morte = !!(a?.fermee || a?.morte || fiche?.statut === 'archive' || (mc?.confiance === 'sure' && MORT.test(mc.statut || '')) || dernier?.issue === 'invalide');
  const relanceLe = fiche?.prochaine?.le || jourIso(mc?.relance) || null;
  const relanceDue = !morte && relanceLe && relanceLe <= jour;
  const contacte = !!(dernier || fiche?.dernier_contact_le || mc);
  const qui = dernier?.par || fiche?.referent || mc?.qui || null;
  const quand = dernier?.le || fiche?.dernier_contact_le || mc?.date || null;
  const dernierStatut = dernier ? (R.ISSUES[dernier.issue] || dernier.issue) : fiche?.statut && fiche.statut !== 'nouveau' ? R.STATUTS[fiche.statut] : mc?.statut || null;
  const etat = morte ? 'morte' : relanceDue ? 'relance' : contacte ? 'contact' : 'jamais';
  const probable = !dernier && !fiche?.dernier_contact_le && mc?.confiance === 'probable';
  const morceaux = [qui ? prenom(qui) : null, quand ? ilYa(quand, maintenantD) : null, dernierStatut ? String(dernierStatut).toLowerCase() : null].filter(Boolean);
  const libelle = {
    morte: 'Morte',
    relance: `Relance due${relanceLe ? ` depuis le ${R.dateCourte(relanceLe)}` : ''}`,
    contact: probable ? 'Correspondance probable' : 'Déjà en contact',
    jamais: 'Jamais contactée',
  }[etat];
  const interessee = !morte && (INTERESSE.test(dernierStatut || '') || ['en_discussion', 'envoie_des_fiches'].includes(fiche?.statut));
  const aRappeler = !morte && (relanceDue || fiche?.statut === 'a_rappeler');
  // À qui est l'agent : au premier de l'équipe qui l'a appelé (le référent de
  // la fiche, ou de l'agence sans fiche, 1er déc. 2026), sinon au SPOC de sa ligne Monday.
  const proprietaire = fiche?.referent || a?.referent || (mc?.confiance === 'sure' ? mc?.qui : null) || null;
  return { etat, libelle, detail: morceaux.join(', ') || null, probable, qui, quand, dernier_statut: dernierStatut, relance_le: relanceLe, interessee, a_rappeler: aRappeler, appelee: !!dernier, derniere_issue: dernier?.issue || null, tentatives: fiche?.tentatives || 0, proprietaire };
}

// Un agent immatriculé en nom propre (« Monsieur Nicolas Mouette ») : le code
// d'activité « agence immobilière » de Data-B compte aussi les mandataires
// indépendants. Un nom relevé sur des annonces, sans numéro ni site, n'est
// pas une agence qu'on appelle.
const PERSONNE = /^(monsieur|madame|mademoiselle|m\.|mme)\s+/i;

/** Pure : ce qu'est une ligne : une agence, un mandataire (23 oct. 2026), une société sans vitrine, ou un nom d'annonce. */
export function genreDe(a) {
  if (a?.genre === 'mandataire') return 'mandataire';
  // Un commerce envoyé depuis Off-market : on appelle son propriétaire, il compte comme une ligne à appeler.
  if (a?.genre === 'proprietaire' || a?.commerce_id) return 'agence';
  // Un agent immatriculé en nom propre : un mandataire (souvent d'un réseau), une personne à appeler.
  if (PERSONNE.test(String(a?.raison_sociale || '')) || PERSONNE.test(String(a?.nom || ''))) return 'mandataire';
  if (!a?.telephone && !a?.site && !(a?.agents || []).some((x) => x.telephone) && (a?.sources || []).every((x) => x === 'Equimmox')) return 'annonceur';
  // Une agence a une vitrine : une fiche Google Maps, ou des annonces publiées
  // sur Equimmox. Une société trouvée seulement au registre (Data-B) ou chez
  // Apollo, sans l'une ni l'autre, est mise à part (6 oct. 2026 : 1 060 lignes
  // à Nice, dont à peine plus de 550 agences réelles). Une ligne qu'on suit
  // (au carnet, associée à quelqu'un) reste une agence.
  const sources = a?.sources || [];
  // Une agence au code d'activité des agences chez Apollo, ou dont on a lu le site, a aussi une vitrine (15 nov. 2026).
  const vitrine = sources.includes('Google Maps') || sources.includes('Equimmox') || sources.includes('Site') || sources.includes('Extension') || !!a?.place_id || !!a?.apollo_id;
  const suivie = !!a?.carnet_id || (a?.pour || []).length > 0 || !!a?.monday_connu;
  if (sources.length && !vitrine && !suivie) return 'societe';
  return 'agence';
}

/** Pure : l'ordre de la ville. Relance due d'abord, puis le commerce avant le résidentiel, les jamais contactées avant les autres, les mortes à la fin. */
export function ordreDeLaVille(lignes) {
  const rang = (x) => (x.statut.etat === 'relance' ? 0 : x.statut.etat === 'morte' ? 2 : 1);
  // Les agences d'abord, puis les indépendants, puis les noms d'annonces.
  const genre = (x) => ({ agence: 0, societe: 1, mandataire: 2, annonceur: 3 })[x.genre || 'agence'] ?? 0;
  return [...lignes].sort((x, y) => rang(x) - rang(y)
    || genre(x) - genre(y)
    || y.pertinence.score - x.pertinence.score
    || (x.statut.etat === 'jamais' ? 0 : 1) - (y.statut.etat === 'jamais' ? 0 : 1)
    || (y.annonces || 0) - (x.annonces || 0)
    || String(x.nom).localeCompare(String(y.nom), 'fr'));
}

/**
 * Pure : l'ordre fixe d'une liste (12 oct. 2026, Jules : « la liste ne change
 * pas d'ordre en fonction des appels ») : le genre, la pertinence, les
 * annonces, le nom. Rien qui dépende d'un appel passé.
 */
export function ordreStable(lignes) {
  const genre = (x) => ({ agence: 0, societe: 1, mandataire: 2, annonceur: 3 })[x.genre || 'agence'] ?? 0;
  return [...lignes].sort((x, y) => genre(x) - genre(y)
    || (y.pertinence?.score || 0) - (x.pertinence?.score || 0)
    || (y.annonces || 0) - (x.annonces || 0)
    || String(x.nom).localeCompare(String(y.nom), 'fr')
    || String(x.id).localeCompare(String(y.id)));
}

/**
 * Pure : la file qui reprend juste après la dernière ligne que j'ai appelée,
 * dans l'ordre fixe de la liste ; on fait le tour, rien n'est perdu.
 * `dernierId` : l'agence de mon dernier appel ; sans lui, la file ne bouge pas.
 */
export function reprendreApres(file, ordre, dernierId) {
  const rang = new Map(ordre.map((a, i) => [a.id, i]));
  if (!dernierId || !rang.has(dernierId)) return file;
  const n = ordre.length;
  const d = rang.get(dernierId);
  const cle = (x) => { const r = rang.get(x.id); return r == null ? n : (r - d - 1 + n) % n; };
  // Seules les jamais appelées tournent (12 oct. 2026) : le contact donné et les relances dues gardent la tête de file.
  const tournent = (x) => x.place == null || x.place === 3;
  const devant = file.filter((x) => !tournent(x));
  return [...devant, ...file.filter(tournent).sort((x, y) => cle(x) - cle(y))];
}

/** Les fiches du carnet et les appels d'une liste, lus une fois. */
function contexte(agences) {
  const ids = new Set(agences.map((a) => a.carnet_id).filter(Boolean));
  const fiches = new Map(Records.list('AgentImmo').filter((x) => ids.has(x.id)).map((x) => [x.id, x]));
  const appels = new Map();
  // Un appel compte pour sa fiche, et pour son agence (13 oct. 2026 : une agence appelée par un de ses
  // agents, ou sans fiche reliée, restait « À appeler »).
  const agencesIds = new Set(agences.map((a) => a.id));
  const ranger = (cle, x) => { if (!appels.has(cle)) appels.set(cle, []); if (!appels.get(cle).includes(x)) appels.get(cle).push(x); };
  for (const x of Records.list(APPEL)) {
    if (x.essai_archive || ['remplace', 'abandonne'].includes(x.etat)) continue;
    if (ids.has(x.agent_id)) ranger(x.agent_id, x);
    if (x.agence_id && agencesIds.has(x.agence_id)) ranger(`ag:${x.agence_id}`, x);
  }
  return { fiches, appels };
}

/** Les lignes d'une ville, chacune avec son statut et sa pertinence, dans l'ordre. */
export function annoter(agences, maintenantD = new Date()) {
  const { fiches, appels } = contexte(agences);
  return ordreDeLaVille(agences.map((a) => ({
    ...a,
    statut: statutDeLAgence(a, { fiche: fiches.get(a.carnet_id) || null, appels: [...new Set([...(appels.get(a.carnet_id) || []), ...(appels.get(`ag:${a.id}`) || [])])], maintenantD }),
    pertinence: pertinence(a),
    genre: genreDe(a),
  })));
}

/**
 * Pure : la barre de la ville. Les agences seules sont comptées (pas les
 * mandataires indépendants ni les noms d'annonces, à part) ; « fait » est la
 * part des agences vivantes déjà contactées.
 */
export function chiffresDeLaVille(lignes) {
  const agences = lignes.filter((x) => (x.genre || 'agence') === 'agence');
  const vivantes = agences.filter((x) => x.statut.etat !== 'morte');
  const faites = vivantes.filter((x) => x.statut.appelee || x.statut.etat === 'contact' || x.statut.etat === 'relance').length;
  return {
    agences: agences.length,
    appelees: faites,
    fait_pourcent: vivantes.length ? Math.round((faites / vivantes.length) * 100) : 0,
    interessees: vivantes.filter((x) => x.statut.interessee).length,
    a_rappeler: vivantes.filter((x) => x.statut.a_rappeler).length,
    mortes: agences.length - vivantes.length,
    mandataires: lignes.filter((x) => x.genre === 'mandataire').length,
    mandataires_commerce: lignes.filter((x) => x.genre === 'mandataire' && (x.annonces_commerce || 0) > 0).length,
    annonceurs: lignes.filter((x) => x.genre === 'annonceur').length,
    societes: lignes.filter((x) => x.genre === 'societe').length,
  };
}

// ---------------------------------------------------------------------------
// Les recherches clients de la zone : ce qu'on pitche
// ---------------------------------------------------------------------------

const k = (n) => (n >= 1_000_000 ? `${String(Math.round(n / 100_000) / 10).replace('.', ',')} M€` : `${Math.round(n / 1000)} k€`);

// Les zones des recherches sont écrites à la main (« Est de la France en
// priorité », « Proche Bretagne », « Sud ») : on les rapproche de la ville par
// son département. Les régions, et les grands points cardinaux qu'emploient
// les clients.
const REGIONS = {
  'ile de france|paris|idf|region parisienne': ['75', '77', '78', '91', '92', '93', '94', '95'],
  'provence|paca|cote d azur|riviera|alpes maritimes|var|marseille|sud est': ['04', '05', '06', '13', '83', '84'],
  'occitanie|languedoc|toulouse|montpellier|sud ouest': ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'],
  'nouvelle aquitaine|aquitaine|bordeaux|sud ouest': ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'],
  'auvergne|rhone alpes|lyon|savoie|alpes': ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'],
  'grand est|alsace|lorraine|champagne|est de la france|strasbourg': ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'],
  'bourgogne|franche comte|dijon': ['21', '25', '39', '58', '70', '71', '89', '90'],
  'hauts de france|nord|picardie|lille': ['02', '59', '60', '62', '80'],
  'normandie|rouen|caen': ['14', '27', '50', '61', '76'],
  'bretagne|rennes|brest': ['22', '29', '35', '56'],
  'pays de la loire|nantes|angers|vendee': ['44', '49', '53', '72', '85'],
  'centre val de loire|tours|orleans': ['18', '28', '36', '37', '41', '45'],
  'corse': ['2A', '2B', '20'],
};
const SUD = ['04', '05', '06', '09', '11', '12', '13', '30', '31', '32', '34', '40', '46', '47', '48', '64', '65', '66', '81', '82', '83', '84'];
const PARTOUT = /(toute la france|france entiere|partout|toutes? regions?|peu importe|indifferent)/;

/** Pure : la zone écrite d'une recherche couvre-t-elle cette ville (son nom, ou son département) ? `partout` à part. */
export function zoneCouvre(zone, { ville = null, departement = null } = {}) {
  const z = R.norm(zone).replace(/[-']/g, ' ');
  if (!z) return null;
  // « Toute la France », c'est les villes cotées (6 nov. 2026, Jules) : ailleurs, la recherche ne compte pas.
  if (PARTOUT.test(z)) return ville && !estVilleCotee(ville) ? null : 'partout';
  const v = R.norm(ville).replace(/[-']/g, ' ');
  if (v && (z.includes(v) || v.includes(z))) return 'ville';
  if (!departement) return null;
  if (/\bsud\b/.test(z) && !/sud (est|ouest)/.test(z) && SUD.includes(departement)) return 'region';
  for (const [noms, deps] of Object.entries(REGIONS)) {
    if (noms.split('|').some((n) => new RegExp(`\\b${n}\\b`).test(z)) && deps.includes(departement)) return 'region';
  }
  if (new RegExp(`\\b${departement}\\b`).test(z)) return 'region';
  return null;
}

/**
 * Pure : les recherches actives qui portent sur la ville, en une ligne
 * chacune (« murs de commerce, 300 à 800 k€, Est de la France »), les plus
 * précises d'abord ; celles « toute la France » regroupées en une ligne.
 */
export function recherchesDeLaZone(demandes, ville, { departement = null } = {}) {
  const precises = [];
  const partout = [];
  for (const d of demandes || []) {
    if (!d.active || d.visible === false) continue;
    const zones = [...(d.zones || []), d.zone_libre].filter(Boolean);
    let portee = null;
    let zone = null;
    for (const z of zones) {
      const p = zoneCouvre(z, { ville, departement });
      if (p && (!portee || p === 'ville' || (p === 'region' && portee === 'partout'))) { portee = p; zone = z; }
    }
    if (!portee) continue;
    if (portee === 'partout') { partout.push(d); continue; }
    const prix = d.budget_min && d.budget_max ? `${k(d.budget_min)} à ${k(d.budget_max)}` : d.budget_max ? `jusqu'à ${k(d.budget_max)}` : null;
    // « Murs commerciaux » s'écrit tel quel, jamais « murs de Murs commerciaux » (1er déc. 2026, Jules : « ça fait IA bancale »).
    const type = String(d.type_commerce || '').trim();
    const quoi = !type ? 'murs de commerce' : /^murs\b/i.test(type) ? type.toLowerCase() : `murs de ${type}`;
    precises.push({ rang: portee === 'ville' ? 0 : 1, texte: [quoi, prix, R.norm(zone) === R.norm(ville) ? null : zone, d.rendement_min ? `rendement ${d.rendement_min} % mini` : null].filter(Boolean).join(', ') });
  }
  const lignes = [...new Set(precises.sort((a, b) => a.rang - b.rang).map((x) => x.texte))].slice(0, 4);
  if (partout.length) {
    const budgets = partout.flatMap((d) => [d.budget_min, d.budget_max]).filter((n) => n > 0);
    const fourchette = budgets.length ? `, de ${k(Math.min(...budgets))} à ${k(Math.max(...budgets))}` : '';
    lignes.push(`${partout.length} client${partout.length > 1 ? 's' : ''} sur les villes cotées${fourchette}`);
  }
  return lignes;
}

/** Pure : le département d'une liste, celui de la plupart de ses agences. */
export function departementDe(agences) {
  const compte = {};
  for (const a of agences || []) {
    const cp = String(a.code_postal || String(a.adresse || '').match(/\b\d{5}\b/)?.[0] || '');
    if (!/^\d{5}$/.test(cp)) continue;
    const dep = cp.startsWith('20') ? (Number(cp) < 20200 ? '2A' : '2B') : cp.slice(0, 2);
    compte[dep] = (compte[dep] || 0) + 1;
  }
  return Object.entries(compte).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

// ---------------------------------------------------------------------------
// La file
// ---------------------------------------------------------------------------

// Les mots qui ne disent pas le réseau d'une agence (« Agence », « Immobilier »).
const MOTS_GENERIQUES = new Set(['agence', 'agences', 'immobilier', 'immobiliere', 'immo', 'cabinet', 'groupe', 'transaction', 'transactions', 'commerce', 'commerces', 'entreprise', 'entreprises', 'conseil', 'gestion', 'monsieur', 'madame', 'real', 'estate', 'properties', 'immobilieres']);
const marquesDe = (nom, ville) => {
  const villeMot = R.norm(ville || '');
  return new Set(R.norm(nom).split(' ').filter((m) => m.length >= 4 && !MOTS_GENERIQUES.has(m) && m !== villeMot));
};

/** Pure : une agence du même réseau appelée ce dernier mois (« évitez de pitcher deux fois »), ou null. Un mot qui compte en commun suffit : c'est un avertissement, pas un tri. */
export function reseauDe(a, lignes, maintenantD = new Date(), ville = null, recentes = null) {
  const mots = marquesDe(a.nom, ville);
  if (!mots.size) return null;
  // `recentes` (15 nov. 2026) : les agences contactées dans le mois avec leurs marques, calculées une fois pour toute
  // la file ; sans elles, on les recalcule (même résultat).
  const candidates = recentes || agencesRecentes(lignes, maintenantD, ville);
  const autre = candidates.find((x) => x.a.id !== a.id && [...x.marques].some((m) => mots.has(m)))?.a;
  return autre ? `Même réseau que ${autre.nom}, contactée le ${R.dateCourte(String(autre.statut.quand).slice(0, 10))} : évitez de pitcher deux fois.` : null;
}

/** Les agences contactées depuis trente jours, chacune avec ses marques, dans l'ordre des lignes. */
export function agencesRecentes(lignes, maintenantD = new Date(), ville = null) {
  const ilYaUnMois = R.jourDe(new Date(maintenantD.getTime() - 30 * 86400000));
  return lignes.filter((x) => x.statut?.quand && String(x.statut.quand).slice(0, 10) >= ilYaUnMois).map((x) => ({ a: x, marques: marquesDe(x.nom, ville) }));
}

/** Le numéro à appeler : celui de l'agence, sinon celui d'un de ses agents. */
// Les numéros d'une agence (12 oct. 2026, « mauvais numéro » chez Lamotte à Lyon : un 02 pris sur une annonce) :
// le standard d'abord, puis ceux des agents ; un numéro écarté ne revient plus, et un fixe d'une autre région
// passe après les autres.
const ZONES_FIXES = {
  '01': ['75', '77', '78', '91', '92', '93', '94', '95'],
  '02': ['14', '18', '22', '27', '28', '29', '35', '36', '37', '41', '44', '45', '49', '50', '53', '56', '61', '72', '76', '85'],
  '03': ['02', '08', '10', '21', '25', '39', '51', '52', '54', '55', '57', '58', '59', '60', '62', '67', '68', '70', '71', '80', '88', '89', '90'],
  '04': ['01', '03', '04', '05', '06', '07', '11', '13', '15', '26', '30', '34', '38', '42', '43', '48', '63', '66', '69', '73', '74', '83', '84', '2A', '2B'],
  '05': ['09', '12', '16', '17', '19', '23', '24', '31', '32', '33', '40', '46', '47', '64', '65', '79', '81', '82', '86', '87'],
};
const enNational = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.startsWith('33') && d.length === 11 ? `0${d.slice(2)}` : d; };
/** Pure : un fixe (01 à 05) est-il de la région du département ? Portables et numéros spéciaux passent partout. */
export function indicatifCoherent(tel, dep) {
  const n = enNational(tel);
  const zone = n.slice(0, 2);
  if (!dep || !ZONES_FIXES[zone]) return true;
  return ZONES_FIXES[zone].includes(String(dep).padStart(2, '0'));
}
const depDe = (a) => { const cp = String(a?.code_postal || String(a?.adresse || '').match(/\b\d{5}\b/)?.[0] || ''); return /^\d{5}$/.test(cp) ? (cp.startsWith('20') ? (Number(cp) < 20200 ? '2A' : '2B') : cp.slice(0, 2)) : null; };
/** Pure : les numéros d'une agence, dans l'ordre où on les appelle, chacun avec sa source. */
export function numerosDe(a) {
  const ecartes = new Set((a?.numeros_ecartes || []).map((x) => R.normTel(x.telephone || x)));
  const dep = depDe(a);
  const tous = [
    ...(a?.telephone ? [{ telephone: a.telephone, source: "standard de l'agence" }] : []),
    ...(a?.agents || []).filter((x) => x.telephone).map((x) => ({ telephone: x.telephone, source: `${x.nom ? `${x.nom}, ` : ''}${x.source || "numéro d'une annonce Equimmox"}` })),
  ].filter((x, i, t) => !ecartes.has(R.normTel(x.telephone)) && t.findIndex((y) => R.normTel(y.telephone) === R.normTel(x.telephone)) === i)
    .map((x) => ({ ...x, autre_region: !indicatifCoherent(x.telephone, dep) }));
  return [...tous.filter((x) => !x.autre_region), ...tous.filter((x) => x.autre_region)];
}
export const numeroDe = (a) => numerosDe(a)[0]?.telephone || null;

const SANS_REPONSE = ['pas_de_reponse', 'repondeur'];
const RESERVATION_MS = 5 * 60 * 1000;

/** Pure : l'agence est-elle tenue à l'écran par un collègue ? */
export const reserveeParUnAutre = (a, moi, maintenantD = new Date()) => !!a?.reservee?.par && a.reservee.par !== moi && String(a.reservee.jusqu || '') > maintenantD.toISOString();

/**
 * Pure : la place d'une agence dans la file d'une personne, ou null si elle
 * n'y entre pas. 0 : un contact donné pendant un appel, à appeler en tête ;
 * 3 : les jamais appelées (1 et 2, relances et sans-réponse, passent aux
 * relances depuis le 7 oct. 2026). Hors de la file : les mortes (dont « Ne plus appeler »), les
 * agents d'un collègue, les agences appelées ou passées aujourd'hui, celles
 * qu'un collègue a à l'écran.
 */
/** Pure : l'agence a été renvoyée en prospection, et aucun appel ne l'a touchée depuis. */
export const remiseEnProspection = (a) => !!a?.remise_en_prospection?.le && !(a.statut?.quand && String(a.statut.quand) > a.remise_en_prospection.le);

export function placeDansLaFile(a, moi, { jour, fiche = null, maintenantD = new Date() } = {}) {
  if (a.statut.etat === 'morte' || !numeroDe(a) || a.genre === 'annonceur' || a.ne_plus_appeler) return null;
  const pour = a.pour || [];
  if (pour.length && !pour.includes(moi)) return null;
  const proprietaire = a.statut.proprietaire;
  if (proprietaire && proprietaire !== moi) return null;
  if (reserveeParUnAutre(a, moi, maintenantD)) return null;
  if (fiche && R.verrouTenu(fiche.verrou) && fiche.verrou.par !== moi) return null;
  // Le contact donné revient en tête à partir du lendemain (12 oct. 2026 : il revenait juste après l'appel), jusqu'à ce qu'on l'appelle.
  const appeleeDepuis = a.statut.quand && String(a.statut.quand).slice(0, 10) >= String(a.prioritaire?.le || '');
  if (a.prioritaire?.le && a.prioritaire.le <= jour && !appeleeDepuis && (!a.prioritaire.par || a.prioritaire.par === moi)) return 0;
  if (a.passee?.le === jour && a.passee.par === moi) return null;
  if (a.statut.quand && String(a.statut.quand).slice(0, 10) === jour) return null;
  // Envoyée dans Relances à la main : c'est là qu'elle s'appelle désormais.
  if (a.en_relance) return null;
  // Renvoyée en prospection depuis Relances (8 oct. 2026) : jamais vraiment démarchée,
  // elle revient comme une jamais contactée, jusqu'au prochain appel.
  if (remiseEnProspection(a)) return 3;
  // Le mode appel n'appelle que ceux qu'on n'a jamais appelés (7 oct. 2026) : dès
  // le premier appel, même sans réponse, l'agence passe aux relances.
  if (a.statut.etat === 'jamais' && !a.statut.appelee) return 3;
  return null;
}

/** Pure : le badge de la fiche : « Jamais contactée », « Relance », « 2e tentative ». */
export function badgeDe(place, tentatives = 0) {
  if (place === 0) return 'Contact donné';
  if (place === 1) return 'Relance';
  if (place === 2) return `${Math.max(2, (tentatives || 0) + 1)}e tentative`;
  return 'Jamais contactée';
}

/**
 * La file d'une ville pour une personne, dans l'ordre de la spec : ses
 * relances dues, les sans-réponse à retenter, puis les jamais contactées, les
 * plus pertinentes d'abord. Une agence par numéro.
 */
export function fileDAppel(listeId, user, { maintenantD = new Date() } = {}) {
  const l = Records.get(LISTE, listeId);
  if (!l) return { ok: false, error: 'Liste introuvable.' };
  const moi = String(user?.email || '').toLowerCase();
  const agences = Records.list(AGENCE).filter((a) => a.liste_id === listeId && !a.hors_cible);
  const lignes = annoter(agences, maintenantD);
  const jour = R.jourDe(maintenantD);
  const fiches = new Map(Records.list('AgentImmo').map((x) => [x.id, x]));
  // Les appels validés, rangés par agent, et les agences récentes du même réseau : une fois pour toute la file.
  const appelsParAgent = new Map();
  for (const x of Records.list(APPEL)) {
    if (!x.agent_id || x.etat !== 'valide' || x.essai_archive) continue;
    if (!appelsParAgent.has(x.agent_id)) appelsParAgent.set(x.agent_id, []);
    appelsParAgent.get(x.agent_id).push(x);
  }
  const recentes = agencesRecentes(lignes, maintenantD, l.ville);
  // Les cartes qu'on aurait supprimées de toute façon (24 nov. 2026, Jules) : écartées par les règles apprises des
  // suppressions (ecarter-agences.js) ; jamais une agence intéressée ou à rappeler.
  const regles = reglesActives();
  // Une agence ajoutée exprès (« À appeler », 8 déc. 2026) ne s'écarte pas.
  const { gardees, ecartees } = trier(lignes, horsVille(l) ? [] : regles);
  const demandes = Records.list('DemandeClient');
  // « Nice · Apollo » (15 nov. 2026) : une seconde liste de la même ville garde les recherches clients de la ville.
  const recherches = recherchesDeLaZone(demandes, communeDeListe(l), { departement: departementDe(agences) });
  const placees = gardees
    .map((a, rang) => ({ a, rang, place: placeDansLaFile(a, moi, { jour, fiche: fiches.get(a.carnet_id) || null, maintenantD }) }))
    .filter((x) => x.place != null)
    .sort((x, y) => x.place - y.place
      || (x.place === 1 || x.place === 2 ? String(x.a.statut.relance_le).localeCompare(String(y.a.statut.relance_le)) : 0)
      || x.rang - y.rang);
  const file = placees
    // Un même numéro ne passe qu'une fois dans la file : on n'appelle pas deux fois la même agence.
    .filter((x, i, t) => t.findIndex((y) => R.normTel(numeroDe(y.a)) === R.normTel(numeroDe(x.a))) === i)
    .map(({ a, place }) => elementDeFile(a, { place, fiche: fiches.get(a.carnet_id) || null, ville: horsVille(l) ? a.ville || null : communeDeListe(l), lignes, maintenantD, appelsParAgent, recentes }));
  const chiffres = chiffresDeLaVille(lignes);
  // Reprendre juste après mon dernier appel dans cette liste (12 oct. 2026) : Maxime retrouve la ligne qui suit.
  const ids = new Set(agences.map((a) => a.id));
  const dernier = Records.list(APPEL).filter((x) => x.agence_id && ids.has(x.agence_id) && String(x.par || '').toLowerCase() === moi && !x.essai && !x.essai_archive)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))[0] || null;
  const ordre = ordreStable(lignes);
  const repriseDe = dernier ? agences.find((a) => a.id === dernier.agence_id) : null;
  const parRegle = regles.map((r) => ({ id: r.id, libelle: r.libelle, n: ecartees.filter((x) => x.regle_id === r.id).length })).filter((r) => r.n);
  const clients = clientsDeLaZone(demandes, communeDeListe(l), { departement: departementDe(agences) });
  return { ok: true, ville: l.ville, chiffres, recherches, clients, file: reprendreApres(file, ordre, dernier?.agence_id || null), reprise: repriseDe ? { apres: repriseDe.nom, le: dernier.le } : null, ecartees: { n: ecartees.length, regles: parRegle } };
}

/**
 * Pure : les clients qui cherchent dans la zone, pour le bas du mode appel (1er déc. 2026, Jules : « recherche client,
 * avec la tête d'un client avec sa recherche ») : le nom, son profil, ce qu'il cherche ; d'abord ceux de la ville, puis
 * ceux du département ou de la région, puis ceux qui cherchent partout (« mets plus de recherches clients », même jour),
 * huit au plus. Jamais les demandes d'essai.
 */
// Toujours huit (4 déc. 2026, Jules : « t'en mets toujours 8 de base, les plus relevant en premier, et après les autres ») :
// la ville, la région, ceux qui cherchent partout (ou sans zone), puis ceux d'ailleurs pour compléter. « Toute la France »
// vaut pour chaque ville appelée, cotée ou non (même jour : « on appelle à Strasbourg, il recherche à Strasbourg ; le
// lendemain à Nice, il recherche à Nice ») ; la règle des villes cotées (zoneCouvre) reste pour le reste de la plateforme.
const RANG_PORTEE = { ville: 0, region: 1, partout: 2, ailleurs: 3 };
export function clientsDeLaZone(demandes, ville, { departement = null, limite = 8 } = {}) {
  const out = [];
  for (const d of demandes || []) {
    if (!d.active || d.visible === false || d.test || !d.client_nom) continue;
    let portee = null;
    let zone = null;
    const toutes = [...(d.zones || []), d.zone_libre].filter(Boolean);
    for (const z of toutes) {
      const p = PARTOUT.test(R.norm(z).replace(/[-']/g, ' ')) ? 'partout' : zoneCouvre(z, { ville, departement });
      if (p && (!portee || p === 'ville' || (p !== 'partout' && portee === 'partout'))) { portee = p; zone = z; }
    }
    if (!toutes.length) portee = 'partout';
    if (!portee) { portee = 'ailleurs'; zone = toutes[0] || null; }
    const prix = d.budget_min && d.budget_max ? `${k(d.budget_min)} à ${k(d.budget_max)}` : d.budget_max ? `jusqu'à ${k(d.budget_max)}` : d.budget ? `${k(d.budget)}` : null;
    // « Murs commerciaux » s'écrit tel quel, pas « Murs de Murs commerciaux » ; un nom en capitales se lit en minuscules.
    const type = String(d.type_commerce || '').trim();
    const quoi = !type ? 'Murs de commerce' : /^murs\b/i.test(type) ? type.charAt(0).toUpperCase() + type.slice(1) : `Murs de ${type}`;
    const nom = String(d.client_nom).trim().replace(/\b(\p{Lu})(\p{Lu}+)\b/gu, (_, a, b) => a + b.toLowerCase());
    // `correspond` : le repère de la carte (« Nice », « PACA ») ; rien pour un client d'ailleurs, venu compléter les huit.
    // Qui cherche partout cherche ici : la ville appelée lui sert de repère et de zone.
    const correspond = portee === 'ville' || portee === 'partout' ? (ville || zone) : portee === 'region' ? zone : null;
    // Les parts de la recherche à part (4 déc. 2026, maquette Prospection : le bien, dessous la zone en gris, le rendement
    // minimum puis le budget) ; `recherche` garde la phrase entière.
    const zonesDites = portee === 'partout' ? [ville].filter(Boolean) : toutes.map(String).slice(0, 3);
    out.push({
      id: d.id, rang: RANG_PORTEE[portee], correspond, partout: portee === 'partout', ailleurs: portee === 'ailleurs', nom, profil: d.profil || null,
      recherche: [quoi, prix, R.norm(zone) === R.norm(ville) ? null : zone].filter(Boolean).join(', '),
      quoi, zone: zonesDites.join(', ') || null,
      budget_min: Number(d.budget_min) || null, budget_max: Number(d.budget_max) || null, budget: Number(d.budget) || null,
      rendement_min: Number(d.rendement_min) || null,
    });
  }
  return out.sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, 'fr')).slice(0, limite).map(({ rang, ...x }) => { void rang; return x; });
}

/** L'objectif d'appels d'une journée, sur la barre « Aujourd'hui » du mode appel (maquette de Jules, 1er déc. 2026). */
export const OBJECTIF_APPELS_JOUR = 15;
const INTERESSE_ISSUES = new Set(['a_des_murs', 'interesse', 'veut_mail']);

/**
 * Pure : la journée d'un analyste, en haut du mode appel (1er déc. 2026, Jules : « en haut, le résumé de la session ») :
 * ses appels du jour (sur l'objectif), les agents intéressés, les fiches promises (« A un bien »). Les relances viennent
 * à part (mes-relances.js).
 */
export function journeeDe(appels, moi, jour) {
  const miens = (appels || []).filter((x) => x.etat === 'valide' && !x.essai && !x.essai_archive && String(x.par || '').toLowerCase() === moi && x.le && R.jourDe(new Date(x.le)) === jour);
  const agentsOu = (f) => new Set(miens.filter(f).map((x) => x.agent_id || x.agence_id || x.id)).size;
  return {
    appels: miens.length,
    objectif: OBJECTIF_APPELS_JOUR,
    interesses: agentsOu((x) => INTERESSE_ISSUES.has(x.issue)),
    fiches_promises: agentsOu((x) => x.issue === 'a_des_murs'),
  };
}

/** « Supprimer », avec son pourquoi (24 nov. 2026, Jules) : la carte sort, et le pourquoi peut devenir une règle. */
export async function supprimer(agenceId, pourquoi, user, { lire = null, maintenantD = new Date() } = {}) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  // La règle se mesure sur toutes les agences des listes réelles, annotées comme dans la file.
  const listes = new Set(Records.list(LISTE).filter((x) => !x.essai).map((x) => x.id));
  const toutes = annoter(Records.list(AGENCE).filter((x) => listes.has(x.liste_id) && !x.hors_cible), maintenantD);
  return supprimerAgence(agenceId, pourquoi, user, { toutes, specialite: pertinence(a).specialite, lire, maintenantD });
}

/**
 * Pure : les interlocuteurs d'une agence, du plus sûr au moins sûr : le contact
 * donné pendant un appel, le contact Monday, le dernier joint, les dirigeants du
 * registre, les agents qui publient, puis le standard. Chacun : nom, source,
 * fonction, numéro (le sien, sinon aucun : on appelle alors le standard).
 */
// Ce qu'une page lue dit d'une personne, porté jusqu'à la carte d'appel (28 nov. 2026, page-donnee.js).
const PROFIL = ['page', 'note', 'nb_avis', 'specialite', 'secteur', 'biens_page', 'page_lue_le'];

export function contactsDe(a, fiche = null, place = null) {
  const out = [];
  const ajouter = (x) => {
    const nom = String(x.nom || '').trim();
    if (!nom && !x.standard) return;
    // Le même nom dans un autre ordre (« Oliel David » et « David Oliel », 17 nov. 2026) est la même personne.
    const memeNom = (z) => R.norm(z.nom) === R.norm(nom) || String(R.norm(z.nom)).split(' ').sort().join(' ') === String(R.norm(nom)).split(' ').sort().join(' ');
    if (nom && out.some(memeNom)) {
      const y = out.find(memeNom);
      if (!y.telephone && x.telephone) y.telephone = x.telephone;
      if (!y.fonction && x.fonction) y.fonction = x.fonction;
      if (!y.email && x.email) y.email = x.email;
      if (!y.linkedin && x.linkedin) y.linkedin = x.linkedin;
      // Ce que dit la page de la personne, donnée par l'équipe (28 nov. 2026, server/prospection/page-donnee.js).
      for (const k of PROFIL) if (y[k] == null && x[k] != null) y[k] = x[k];
      return;
    }
    out.push({ id: `c${out.length}`, nom: nom || 'Standard', source: x.source, fonction: x.fonction || null, telephone: x.telephone || null, email: x.email || null, linkedin: x.linkedin || null, standard: !!x.standard, ...Object.fromEntries(PROFIL.filter((k) => x[k] != null).map((k) => [k, x[k]])) });
  };
  if (place === 0 && a.prioritaire?.nom) ajouter({ nom: a.prioritaire.nom, source: 'Contact donné', telephone: a.prioritaire.telephone });
  if (a.monday_connu?.nom) ajouter({ nom: a.monday_connu.nom, source: 'Contact Twenty CRM', telephone: a.monday_connu.telephone || null });
  // « Dernier interlocuteur » seulement si on lui a parlé (13 oct. 2026) : une fiche créée au premier appel porte le nom du gérant.
  if (fiche?.nom && fiche.dernier_contact_le && R.norm(fiche.nom) !== R.norm(a.nom)) ajouter({ nom: fiche.nom, source: 'Dernier interlocuteur', telephone: (fiche.telephones || []).find((t) => R.normTel(t) !== R.normTel(a.telephone)) || null });
  // L'équipe trouvée chez Apollo (17 nov. 2026, Jules : « l'interlocuteur probable ») : la recherche gratuite, prénom,
  // initiale et poste, sans la location ; rangée du plus probable (commerce, transaction) au moins probable.
  for (const x of (a.apollo_equipe?.gens || [])) ajouter({ nom: x.nom_complet || x.nom, source: 'Apollo', fonction: x.poste || null, linkedin: x.linkedin || null });
  for (const g of (a.gerants || []).slice(0, 2)) ajouter({ nom: g.nom, source: 'Registre du commerce', fonction: g.qualite || null });
  // Les personnes des pages équipe (15 nov. 2026) gardent leur fonction (« Co-fondateur », « Conseillère en immobilier »).
  // Toute l'équipe (17 nov. 2026, Jules : « je veux tous les gens »), chacun avec son numéro perso quand le site le donne.
  for (const x of (a.agents || []).filter((y) => y.nom)) ajouter({ nom: x.nom, source: x.source === 'donné pendant un appel' ? 'Contact donné' : x.source === 'page équipe du site' ? 'Site de l\'agence' : x.source === 'page du conseiller' ? 'Sa page' : 'Agent', fonction: x.fonction || null, telephone: x.telephone || null, email: x.email || null, linkedin: x.linkedin || null, ...Object.fromEntries(PROFIL.filter((k) => x[k] != null).map((k) => [k, x[k]])) });
  // Le standard : le numéro de l'agence, sinon un numéro sans nom ; jamais le portable d'une personne.
  // (17 nov. 2026 : le portable d'un agent nommé n'est plus pris pour le standard, Nice Homes montrait celui de Simon Crann.)
  const standard = a.telephone || (a.agents || []).find((x) => x.telephone && !x.nom)?.telephone || null;
  if (standard) ajouter({ standard: true, source: 'Standard', telephone: standard });
  // Dans l'ordre où les demander (17 nov. 2026) : les connus, puis les autres rangés par poste, sans la location.
  // Le nom de famille complet, toujours (17 nov. 2026, Jules : « Sandrine R. je ne veux plus ça du tout ») : un prénom
  // seul ou suivi d'une initiale (Apollo, un mail, une annonce) ne s'affiche plus ; un nom donné pendant un appel reste.
  const sansNom = (x) => !x.standard && ['Apollo', 'Agent', 'Site de l\'agence'].includes(x.source) && /^\S+(\s+\p{L}\.?)?$/u.test(String(x.nom || '').trim());
  // Le mail de chacun (18 nov. 2026, Jules : « leurs mails à chaque fois ») : déduit du format de l'agence quand il
  // manque, gardé à part (`email_deduit`) pour ne jamais partir pour un vrai.
  return avecMailsDeduits(avecPhotos(rangerInterlocuteurs(out, 40).filter((x) => !sansNom(x)), a.photos_equipe?.par_nom), a);
}

/**
 * Pure (lit les appels) : ce que la fiche du mode appel montre d'une agence :
 * le numéro, les interlocuteurs, les trois derniers appels, la raison d'un
 * rappel. Partagé par la file d'une ville et par la page Relances.
 */
// `appelsParAgent` et `recentes` (15 nov. 2026, « accélère le chargement ») : lus une fois pour toute la file, au lieu
// d'une fois par agence (4 s pour une ville de 577 agences). Sans eux, la fonction les lit elle-même.
export function elementDeFile(a, { place, badge = null, fiche: f = null, ville = null, lignes = [], maintenantD = new Date(), appelsParAgent = null, recentes = null } = {}) {
  const sesAppels = appelsParAgent ? (appelsParAgent.get(a.carnet_id) || []) : Records.list(APPEL).filter((x) => x.agent_id && x.agent_id === a.carnet_id && x.etat === 'valide' && !x.essai_archive);
  const derniers = [...sesAppels].sort((x, y) => String(y.le).localeCompare(String(x.le))).slice(0, 3);
  const telephone = place === 0 && a.prioritaire?.telephone ? a.prioritaire.telephone : numeroDe(a);
  return {
    id: a.id, nom: a.nom, adresse: a.adresse || null, telephone, place, badge: badge || badgeDe(place, a.statut?.tentatives),
    autres_numeros: numerosDe(a).map((x) => x.telephone).filter((t) => R.normTel(t) !== R.normTel(telephone)).slice(0, 3),
    // D'où vient le numéro, et s'il est d'une autre région que l'agence.
    telephone_source: place === 0 && a.prioritaire?.telephone ? 'contact donné pendant un appel' : numerosDe(a)[0]?.source || null,
    telephone_autre_region: place === 0 && a.prioritaire?.telephone ? false : !!numerosDe(a)[0]?.autre_region,
    email: a.email || (a.agents || []).find((x) => x.email)?.email || (f?.emails || [])[0] || null,
    interlocuteurs: [
      ...(place === 0 && a.prioritaire?.nom ? [`${a.prioritaire.nom}${a.prioritaire.telephone ? ` · ${a.prioritaire.telephone}` : ''} (contact donné)`] : []),
      ...(f?.nom && f.dernier_contact_le && f.nom !== a.nom ? [`${f.nom} (dernier interlocuteur)`] : []),
      ...(a.gerants || []).slice(0, 2).map((g) => `${g.nom}${g.qualite ? `, ${String(g.qualite).toLowerCase()}` : ''}`),
      ...(a.agents || []).filter((x) => x.nom).slice(0, 3).map((x) => `${x.nom}${x.telephone ? ` · ${x.telephone}` : ''}`),
      a.monday_connu?.nom ? `${a.monday_connu.nom} (dans Twenty CRM)` : null,
    ].filter(Boolean).filter((x, i, t) => t.indexOf(x) === i).slice(0, 5),
    statut: a.statut, pertinence: a.pertinence,
    historique: [
      ...derniers.map((x) => `${R.dateCourte(String(x.le).slice(0, 10))} · ${prenom(x.par)} · ${R.ISSUES[x.issue] || x.issue}${x.resume && !SANS_REPONSE.includes(x.issue) ? ` : ${x.resume}` : ''}`),
      ...(!derniers.length && f?.remarques ? [f.remarques] : []),
      ...(!derniers.length && a.monday_connu ? [`Twenty CRM : ${[a.monday_connu.statut, a.monday_connu.date].filter(Boolean).join(', ')}`] : []),
    ].slice(0, 3),
    site: a.site || null, maps_url: a.maps_url || null, linkedin: a.linkedin || null, siren: a.siren || null,
    // La carte d'avant l'appel (18 nov. 2026, Jules) : l'année de création et l'effectif, sous le résumé.
    creation: a.creation ? String(a.creation).slice(0, 4) : null, effectif: a.effectif || null,
    // Les annonces relevées de l'agence (la carte d'avant l'appel, 17 nov. 2026) : combien, dont en commerce.
    annonces: { total: Number(a.annonces) || 0, commerce: Number(a.annonces_commerce) || 0, publie_commerce: !!a.publie_commerce },
    lieu: [ville, a.adresse].filter(Boolean).join(' · '),
    // Au moment de rappeler : la raison de la relance et ce qu'a dit le dernier appel.
    raison: place === 1 && f?.prochaine?.quoi ? `Relance : ${f.prochaine.quoi}${derniers[0]?.resume ? `. Dernier appel : ${derniers[0].resume}` : ''}` : place === 2 ? `Retente : ${f?.prochaine?.quoi || 'pas de réponse la dernière fois'}` : null,
    reseau: lignes.length ? reseauDe(a, lignes, maintenantD, ville, recentes) : null,
    // La fiche de la maquette du 7 oct. 2026 : les interlocuteurs, chacun avec sa source et son numéro, et l'historique en lignes.
    ville,
    secteur: [ville, a.quartier || (a.code_postal || String(a.adresse || '').match(/\b\d{5}\b/)?.[0] || null)].filter(Boolean).join(' · '),
    contacts: contactsDe(a, f, place),
    historique_detail: [
      ...derniers.map((x) => ({ quoi: R.ISSUES[x.issue] || x.issue, quand: R.dateCourte(String(x.le).slice(0, 10)), qui: prenom(x.par), resume: x.resume && !SANS_REPONSE.includes(x.issue) ? x.resume : null })),
      ...(!derniers.length && a.monday_connu?.statut ? [{ quoi: a.monday_connu.statut, quand: a.monday_connu.date ? R.dateCourte(jourIso(a.monday_connu.date) || '') : null, qui: a.monday_connu.qui ? prenom(a.monday_connu.qui) : 'Twenty CRM', resume: null }] : []),
    ].slice(0, 4),
    // Les notes de la fiche (secteurs, mandats annoncés, biens évoqués), pour le contexte d'une relance.
    notes_avant: f?.remarques ? String(f.remarques).slice(0, 600) : null,
  };
}

/** L'agence à l'écran est tenue cinq minutes (renouvelées tant qu'elle y reste) : un collègue de la même ville ne la voit pas. */
export function reserver(agenceId, user, { maintenantD = new Date() } = {}) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  const moi = String(user?.email || '').toLowerCase();
  if (reserveeParUnAutre(a, moi, maintenantD)) return { ok: false, prise: true, error: `${prenom(a.reservee.par)} l'a à l'écran.` };
  const jusqu = new Date(maintenantD.getTime() + RESERVATION_MS).toISOString();
  Records.update(AGENCE, a.id, { reservee: { par: moi, jusqu } });
  return { ok: true, jusqu };
}

const liberer = (agenceId, moi) => {
  const a = agenceId ? Records.get(AGENCE, agenceId) : null;
  if (a?.reservee?.par === moi) Records.update(AGENCE, a.id, { reservee: null });
};

export const RAISONS_PASSER = { fermee: 'Fermée', pas_pertinente: 'Pas pertinente', plus_tard: 'Plus tard' };

/** « Passer » : fermée sort de la ville (morte), pas pertinente sort de la cible, plus tard revient demain. */
export function passer(agenceId, raison, user, { maintenantD = new Date() } = {}) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  if (!RAISONS_PASSER[raison]) return { ok: false, error: 'Raison inconnue.' };
  const moi = String(user?.email || '').toLowerCase();
  const le = maintenantD.toISOString();
  if (raison === 'fermee') Records.update(AGENCE, a.id, { morte: true, morte_le: le, morte_par: moi, morte_pourquoi: 'fermée (passée en mode appel)', reservee: null });
  else if (raison === 'pas_pertinente') Records.update(AGENCE, a.id, { hors_cible: true, hors_cible_le: le, hors_cible_par: moi, hors_cible_pourquoi: 'pas pertinente (passée en mode appel)', reservee: null });
  else Records.update(AGENCE, a.id, { passee: { par: moi, le: R.jourDe(maintenantD) }, reservee: null });
  return { ok: true, raison };
}

/** L'agent qui rappelle sur le portable : retrouver sa fiche par son nom ou son numéro. */
export function chercher(q, { max = 8 } = {}) {
  const t = R.norm(q);
  const tel = R.normTel(q);
  if (t.length < 2 && !tel) return { ok: true, resultats: [] };
  const listes = new Map(Records.list(LISTE).filter((l) => !l.essai).map((l) => [l.id, l]));
  // Une ville aussi (4 déc. 2026, recherche de l'en-tête « Agence, agent, ville ») : choisie, elle ouvre sa file.
  const villes = t.length >= 2 ? [...listes.values()].filter((l) => R.norm(l.ville).includes(t)).slice(0, 3).map((l) => ({ liste_id: l.id, nom: l.ville, ville: null, telephone: null, qui: null, par: 'ville' })) : [];
  const out = [];
  for (const a of Records.list(AGENCE)) {
    if (!listes.has(a.liste_id)) continue;
    const agents = a.agents || [];
    const parTel = tel && [a.telephone, ...agents.map((x) => x.telephone)].some((x) => R.normTel(x) === tel);
    const agent = !parTel && t.length >= 3 ? agents.find((x) => R.norm(x.nom).includes(t)) : null;
    if (parTel || agent || (t.length >= 3 && R.norm(a.nom).includes(t))) {
      out.push({ agence_id: a.id, liste_id: a.liste_id, nom: a.nom, ville: villeDeLAgence(a, listes.get(a.liste_id)), telephone: numeroDe(a), qui: agent?.nom || null, par: parTel ? 'numéro' : agent ? 'agent' : 'nom' });
      if (out.length >= max * 3) break;
    }
  }
  return { ok: true, resultats: [...villes, ...out.sort((x, y) => (x.par === 'numéro' ? 0 : 1) - (y.par === 'numéro' ? 0 : 1)).slice(0, max)] };
}

// ---------------------------------------------------------------------------
// La session
// ---------------------------------------------------------------------------

export function ouvrirSession(listeId, user, { demarrer = false } = {}) {
  const l = Records.get(LISTE, listeId);
  if (!l) return { ok: false, error: 'Liste introuvable.' };
  // « Ma session » (17 nov. 2026) : la session commencée aujourd'hui pour cette ville se reprend (page rechargée).
  const enCours = sessionEnCours(l.id, user);
  if (enCours) return { ok: true, session: enCours };
  return { ok: true, session: Records.create(SESSION, { liste_id: l.id, ville: l.ville, par: user?.email || null, debut: maintenant(), appels: [], ...(demarrer ? { demarree_le: maintenant() } : {}) }) };
}

function noterDansSession(sessionId, entree) {
  const s = sessionId ? Records.get(SESSION, sessionId) : null;
  if (!s) return;
  Records.update(SESSION, s.id, { appels: [...(s.appels || []).filter((x) => x.appel_id !== entree.appel_id), entree], fin: maintenant() });
}

const ligneAVerifier = (r) => r && !['ok', 'info'].includes(r.etat);

/**
 * Le récapitulatif : les appels par issue, les mails, les relances, la
 * progression de la ville, « Tout est à jour dans Monday », et ce qui n'est
 * pas allé au bout, chacun avec de quoi le régler.
 */
export function recapSession(sessionId) {
  const s = Records.get(SESSION, sessionId);
  if (!s) return { ok: false, error: 'Session introuvable.' };
  const entrees = (s.appels || []).filter((x) => !x.annule);
  const appelsDe = entrees.map((x) => ({ x, appel: Records.get(APPEL, x.appel_id) })).filter((y) => y.appel);
  const recus = appelsDe.map((y) => y.appel.recu).filter(Boolean);
  const parIssue = Object.fromEntries(Object.keys(ISSUES_APPEL).map((k) => [k, entrees.filter((x) => x.issue === k).length]));
  const echecs = [];
  for (const { x, appel } of appelsDe) {
    const r = appel.recu;
    if (!r) continue;
    const agence = (x.agence_id && Records.get(AGENCE, x.agence_id)?.nom) || appel.agent || '';
    if (r.mail && ['echec'].includes(r.mail.etat)) echecs.push({ appel_id: appel.id, quoi: 'mail', agence, texte: `Mail non parti · ${agence}`, bouton: 'Renvoyer' });
    if (r.mail?.etat === 'brouillon') echecs.push({ appel_id: appel.id, quoi: 'brouillon', agence, texte: `Mail à envoyer depuis votre téléphone · ${agence}`, bouton: 'Ouvrir le brouillon', mailto: r.mail.mailto || null });
    if (r.monday?.etat === 'doute') echecs.push({ appel_id: appel.id, quoi: 'monday_ligne', agence, texte: `Twenty CRM : quelle ligne pour ${agence} ?`, bouton: 'Choisir la ligne', candidates: r.monday.candidates || [] });
    else if (ligneAVerifier(r.monday)) echecs.push({ appel_id: appel.id, quoi: 'monday', agence, texte: `Twenty CRM en attente · ${agence}${r.monday.erreur ? ` (${r.monday.erreur})` : ''}`, bouton: 'Réessayer' });
    if (ligneAVerifier(r.diffusion)) echecs.push({ appel_id: appel.id, quoi: 'diffusion', agence, texte: `Liste de diffusion · ${agence} : ${r.diffusion.texte}`, bouton: null });
  }
  const mondayEnAttente = recus.filter((r) => ligneAVerifier(r.monday)).length;
  const l = Records.get(LISTE, s.liste_id);
  const chiffres = l ? chiffresDeLaVille(annoter(Records.list(AGENCE).filter((a) => a.liste_id === l.id && !a.hors_cible))) : null;
  return {
    ok: true, ville: s.ville, essai: !!s.essai, debut: s.debut, fin: s.fin || null,
    appels: entrees.length, par_issue: parIssue,
    sans_reponse: parIssue.pas_de_reponse + parIssue.repondeur,
    pas_de_bien: parIssue.pas_de_murs, a_un_bien: parIssue.a_des_murs, pas_interesses: parIssue.pas_interesse,
    echecs,
    mails_envoyes: recus.filter((r) => r.mail?.etat === 'ok').length,
    diffusion: recus.filter((r) => r.diffusion?.etat === 'ok').length,
    relances: recus.filter((r) => r.relance?.etat === 'ok').length,
    progression: chiffres ? { contactees: chiffres.appelees, agences: chiffres.agences - chiffres.mortes, texte: `${s.ville} : ${chiffres.appelees} / ${chiffres.agences - chiffres.mortes} agences contactées` } : null,
    monday_en_attente: mondayEnAttente,
    monday_a_jour: mondayEnAttente === 0,
  };
}

// ---------------------------------------------------------------------------
// Prendre, appeler, l'issue
// ---------------------------------------------------------------------------

// Les cinq issues, en deux groupes (spec du 7 oct. 2026). Les non abouties se
// valident d'un geste ; les abouties ouvrent l'écran d'actions, cases cochées.
export const ISSUES_APPEL = {
  pas_de_reponse: { cle: 'pas_de_reponse', titre: 'Pas de réponse', groupe: 'non_abouti', simple: true },
  repondeur: { cle: 'repondeur', titre: 'Répondeur, message laissé', groupe: 'non_abouti', simple: true },
  pas_de_murs: { cle: 'pas_de_murs', titre: "Pas de bien pour l'instant", groupe: 'abouti', principal: true },
  a_des_murs: { cle: 'a_des_murs', titre: 'A un bien intéressant', groupe: 'abouti' },
  pas_interesse: { cle: 'pas_interesse', titre: 'Pas intéressé', groupe: 'abouti' },
  // Mauvais numéro (12 oct. 2026) : ce numéro est écarté ; l'agence reste à appeler sur un autre, et ne meurt que sans aucun.
  invalide: { cle: 'invalide', titre: 'Mauvais numéro', groupe: 'non_abouti', simple: true },
  // Des issues qui n'enferment plus l'appel (12 oct. 2026) : la phrase libre d'AK se lit d'abord, ces cases servent aux relances.
  a_rappeler: { cle: 'a_rappeler', titre: 'À rappeler', groupe: 'abouti', statut: 'À rappeler' },
  interesse: { cle: 'interesse', titre: 'Intéressé', groupe: 'abouti', statut: 'Intéressé' },
  veut_mail: { cle: 'veut_mail', titre: "Veut d'abord un mail", groupe: 'abouti', statut: 'Intéressé' },
  autre: { cle: 'autre', titre: 'Autre', groupe: 'abouti', statut: 'À rappeler' },
  // Relances (8 oct. 2026) : on a dit à l'agent ce qu'on pense de son bien (retenu ou refusé).
  agent_prevenu: { cle: 'agent_prevenu', titre: 'Agent prévenu', groupe: 'abouti', simple: true },
  // 16 oct. 2026 (Jules) : validées d'office, même lues par AK (`direct`), sans aucune action proposée ni Monday.
  residentiel: { cle: 'residentiel', titre: 'Que du résidentiel', groupe: 'abouti', simple: true, direct: true },
  rappelle_bientot: { cle: 'rappelle_bientot', titre: 'Il rappelle tout de suite', groupe: 'abouti', simple: true, direct: true },
};

/** L'agence prise pour l'appeler : elle entre au carnet si besoin, et personne d'autre ne la prend pendant trente minutes. */
export async function prendre(agenceId, user) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  // Le mode essai : une fiche fictive, hors du carnet, sans verrou.
  if (Records.get(LISTE, a.liste_id)?.essai || estCommerces(a)) return { ok: true, agent_id: ficheEssai(a).id, essai: true };
  const IA = await import('./agent-ia.js');
  const parAgent = !a.telephone ? (a.agents || []).find((x) => x.telephone) : null;
  const p = await IA.pourAppeler(agenceId, { agent: parAgent ? parAgent.telephone : null }, user);
  if (!p.ok) return p;
  const { verrouiller } = await import('./carnet.js');
  const v = verrouiller(p.agent_id, String(user?.email || '').toLowerCase());
  if (!v.ok) return v;
  return { ok: true, agent_id: p.agent_id };
}

/** Le nom à mettre sur la ligne Monday : l'interlocuteur dit pendant l'appel (ou corrigé à la main), sinon rien : la ligne prend le nom de l'agence. */
const contactSur = (compris, corrige = {}) => {
  if (corrige.interlocuteur != null) return String(corrige.interlocuteur).trim() || null;
  const c = compris?.champs?.interlocuteur;
  // Un nom dit pendant l'appel l'emporte sur le nom de l'agence, même si son orthographe reste à vérifier
  // (13 oct. 2026, Jules) : il s'affiche dans la case Contact, corrigeable avant de valider.
  return c?.valeur ? String(c.valeur).split(/[,·(]/)[0].replace(/^(madame|monsieur|mme|m\.)\s+/i, '').trim() || null : null;
};
/** Pure : la note dit qu'un mail est déjà parti (« j'ai déjà envoyé un mail », « mail envoyé ce matin »). */
export const mailEnvoyeDans = (texte) => /\b(j'?\s?ai|on a|je lui ai|nous avons)\s+(d[ée]j[àa]\s+)?(envoy[ée]|laiss[ée]|écrit|transmis|fait)\s+(un|le|mon|son|notre)\s+(e-?mail|mail|courriel)|\b(e-?mail|mail|courriel)\s+(d[ée]j[àa]\s+)?(envoy[ée]|parti)/i.test(String(texte || ''));

const valeurSure = (compris, cle, corrige = {}) => {
  if (corrige[cle] != null) return String(corrige[cle]).trim() || null;
  const c = compris?.champs?.[cle];
  // Une adresse mal entendue (« contact@gence-du-6 ») n'est pas sûre : elle n'entre ni dans Twenty CRM ni dans le mail.
  if (cle === 'email') return c && !c.incertain ? R.normEmail(c.valeur) : null;
  return c && !c.incertain ? c.valeur : null;
};

/** Pure : une ligne Monday écrite depuis le mode Essai se reconnaît : « (Essai) » devant l'agence, « Essai » en tête de remarque. */
export const marquerEssai = (d) => ({ ...d, agence: /^\(Essai\)/.test(d.agence || '') ? d.agence : `(Essai) ${d.agence || ''}`.trim(), remarque: d.remarque ? `Essai · ${d.remarque}` : 'Essai' });

/** Ce que la ligne Monday doit recevoir pour cet appel. */
export function donneesMonday({ appel, agence, fiche, issue, user, relance, note = '', corrige = {}, email = null, diffusion = null }) {
  const compris = appel.compris || {};
  // L'adresse dite, lue comme celle qu'on a voulu dire parmi les connues ; une correction à l'écran l'emporte.
  const emailDit = corrige.email != null ? valeurSure(compris, 'email', corrige)
    : compris.champs?.email && !compris.champs.email.incertain ? R.adresseEntendue(compris.champs.email.valeur, [email, ...(fiche?.emails || []), agence.email]) : null;
  const ville = villeDeLAgence(agence, Records.get(LISTE, agence.liste_id)) || fiche?.ville || null;
  const resumeAppel = [appel.resume && !/^(pas de réponse|pas de bien|a un bien|pas intéressé)[^:]*\.$/i.test(appel.resume) ? appel.resume : null, note ? `Note : ${note}` : null].filter(Boolean).join(' ');
  return {
    contact: contactSur(compris, corrige), ville, agence: agence.nom,
    remarque: ligneDeRemarque({ jour: R.jourDe(new Date(appel.le || Date.now())), analyste: prenom(user?.email) || user?.full_name || '', issue: ISSUES_APPEL[issue]?.titre || R.ISSUES[issue], resume: [appel.passe ? `${String(appel.passe).replace(/\.$/, '')}.` : null, resumeAppel,
      // Le bien évoqué pendant l'appel, dans la remarque du contact (16 nov. 2026, Jules : « directement dans Twenty CRM »).
      (appel.biens || []).length ? `Bien évoqué : ${appel.biens.join(' ; ').replace(/\.$/, '')}.` : null, (fiche?.relances_suivantes || []).length ? `Relances : ${[fiche?.prochaine?.le, ...fiche.relances_suivantes.map((x) => x.le)].filter(Boolean).map(R.dateCourte).join(' puis ')}` : null].filter(Boolean).join(' '), ne_plus_appeler: issue === 'pas_interesse' }),
    relance: issue === 'pas_interesse' ? null : relance || null,
    telephone: valeurSure(compris, 'telephone', corrige) || appel.numero || numeroDe(agence),
    // L'adresse dite pendant l'appel, sinon celle à qui part le mail ou qui entre dans la liste.
    email: emailDit || R.normEmail(email),
    analyste_email: String(user?.email || '').toLowerCase() || null,
    analyste_nom: prenom(user?.email) || null,
    diffusion,
    issue: ISSUES_APPEL[issue]?.titre || null,
    statut: issue === 'pas_interesse' ? 'Ne plus appeler' : ISSUES_APPEL[issue]?.statut || ISSUES_APPEL[issue]?.titre || null,
    dernier_contact: R.jourDe(new Date(appel.le || Date.now())),
    // Un rappel entrant (13 oct. 2026, Jules) : celui qui rappelle n'est pas toujours celui qu'on avait
    // appelé. Son nom, son numéro et son email, sûrs (entendus ou notés), remplacent ceux de la ligne.
    ...(appel.rappel_entrant ? { remplacer: { contact: contactSur(compris, corrige), telephone: compris.champs?.telephone?.appele && corrige.telephone == null ? null : valeurSure(compris, 'telephone', corrige), email: emailDit } } : {}),
  };
}

/** Pure : le texte d'un bien évoqué au téléphone, lu comme une fiche (activité, adresse, prix, loyer tels que dits). */
export function texteDuBienEvoque(bien, { agent = null, agence = null, ville = null, le = null, analyste = null, resume = null, citation = null } = {}) {
  const quand = new Date(le || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return [
    `Bien proposé au téléphone par ${agent || 'un agent'}${agence ? ` (${agence}${ville ? `, ${ville}` : ''})` : ville ? ` (${ville})` : ''}, le ${quand}${analyste ? `, à ${analyste}` : ''}.`,
    '',
    `Le bien : ${bien}`,
    ville && !String(bien).toLowerCase().includes(String(ville).toLowerCase()) ? `Ville : ${ville}` : null,
    citation ? `Ce que l'agent a dit : « ${citation} »` : null,
    resume ? `Résumé de l'appel : ${resume}` : null,
  ].filter((l) => l !== null).join('\n');
}

/** Les biens évoqués pendant un appel (trois au plus), lus comme une fiche et posés dans la Mémoire. */
async function memoriserBiensDeLAppel(appel, { agence = null, analyste = null }) {
  const { extraire } = await import('../deal/extract.js');
  const { bienDepuisLot, ENTITE: MEMOIRE } = await import('../memoire/memoire.js');
  const agentFiche = appel.agent_id ? Records.get('AgentImmo', appel.agent_id) : null;
  const ville = villeDeLAgence(agence, Records.get(LISTE, agence?.liste_id));
  const faits = [];
  for (const bien of (appel.biens || []).slice(0, 3)) {
    try {
      const texte = texteDuBienEvoque(bien, { agent: agentFiche?.nom || appel.agent, agence: agence?.nom, ville, le: appel.le, analyste: prenom(analyste), resume: appel.resume, citation: appel.citations?.biens || null });
      const { lots = [] } = await extraire(texte);
      const b = bienDepuisLot(lots[0] || {}, null, {
        agent_nom: agentFiche?.nom || appel.agent || null, agent_email: (agentFiche?.emails || [])[0] || null,
        agent_telephone: (agentFiche?.telephones || [])[0] || null, agence: agence?.nom || agentFiche?.agence || null,
        recu_le: appel.le || new Date().toISOString(), origine: 'appel', statut: 'memoire',
      });
      if (!b.adresse?.ville && b.ville == null && ville) Object.assign(b, { ville, adresse: { ...(b.adresse || {}), ville } });
      if (!b.prix && !b.loyer_annuel && !b.cle_adresse && !b.locataire_activite) continue;
      const cree = Records.create(MEMOIRE, { ...b, appel_id: appel.id, texte_appel: bien, par: analyste || null }, analyste || null);
      faits.push(cree.id);
    } catch (e) {
      console.warn(`[mode appel] bien « ${String(bien).slice(0, 60)} » : ${e?.message || e}`);
    }
  }
  Records.update(APPEL, appel.id, { biens_memoire: { ids: faits, le: new Date().toISOString() } });
  return faits;
}

export const cibleMonday = (d, agence, fiche) => ({
  telephones: [d.telephone, numeroDe(agence), ...(fiche?.telephones || [])].filter(Boolean),
  emails: [d.email, ...(fiche?.emails || [])].filter(Boolean),
  agence: agence.nom, ville: d.ville, contact: d.contact,
});

/**
 * L'issue tapée. Les non abouties (pas de réponse, répondeur) se valident
 * d'office et rendent le reçu ; les abouties rendent l'écran d'actions : ce
 * qui a été compris (chaque info avec sa phrase), la ligne Monday et ce qui
 * va y changer, le mail du modèle, la liste de diffusion, la relance.
 * Une transcription ratée n'empêche rien : l'écran s'ouvre sur l'issue seule.
 */
// Le lien de la carte de l'analyste (créée au premier usage), pour l'image en fin de SMS.
async function carteDeLAnalyste(user) {
  try {
    const P = await import('../portable.js');
    let c = P.carteDe(user);
    if (!c.slug) c = P.poserCarte(user, {}).carte;
    return P.lienDeCarte(c);
  } catch { return null; }
}

/**
 * Pure : le SMS d'après-appel, au modèle de Jules (11 déc. 2026 : « Monsieur Pama, Je vous remercie pour la qualité de
 * notre échange… », les retours à la ligne compris). « Monsieur Pama » quand la civilité est dite, sinon « Bonjour » et le
 * nom ; les dossiers évoqués seulement s'il y en a eu.
 */
export function texteSmsApresAppel({ interlocuteur = '', biens = false, analyste = '', email = '', carte = null } = {}) {
  const nom = String(interlocuteur || '').split(/[,·(]/)[0].replace(/\s+/g, ' ').trim();
  const civ = (nom.match(/^(madame|monsieur|mme|m\.)\s+/i) || [])[1];
  const sansCiv = civ ? nom.slice(civ.length).trim() : nom;
  const famille = sansCiv.split(' ').filter(Boolean).at(-1) || '';
  const civilite = civ ? (/^m(adame|me)/i.test(civ) ? 'Madame' : 'Monsieur') : null;
  const appel = civilite && famille ? `${civilite} ${famille},` : sansCiv ? `Bonjour ${sansCiv},` : 'Bonjour,';
  const suite = biens ? 'reviendrai vers vous avec plus de précisions sur les dossiers évoqués.' : 'reste à votre écoute dès qu\'un bien correspondant à nos critères se présentera.';
  return [
    appel, '',
    `Je vous remercie pour la qualité de notre échange et ${suite}`, '',
    'Dans ce laps de temps vous pouvez consulter notre site internet afin de mieux nous connaître.', '',
    'Pour vous éviter de chercher :', 'klocka.immo', 'Passez une belle journée', '',
    'Bien à vous', '',
    ...[String(analyste || '').trim(), String(email || '').trim()].filter(Boolean),
    // La carte en dernier, seule sur sa ligne : Messages en montre l'image (11 déc. 2026, essai).
    ...(carte ? ['', carte] : []),
  ].join('\n').trim();
}

export async function noterIssue({ agence_id, agent_id, issue: issueDemandee, session_id = null, audio = null, recit = null, transcription = null, remplace = null, numero = null, motif = null, notes = null, entrant = false, surEtape = null, mondayEssai = false, dureeS = null, source = null, user }) {
  // Le suivi de l'usage (9 oct. 2026) : quand la lecture a commencé, pour mesurer son temps.
  const debutLecture = Date.now();
  // Les étapes, dites au moment où elles se font (8 oct. 2026) : l'écran les déroule au lieu d'un simple « AK lit l'appel ».
  const etape = (t) => { try { surEtape?.(t); } catch { /* l'écran est parti : rien ne bloque */ } };
  // « auto » (7 oct. 2026) : pas de bouton d'issue, AK la déduit de la
  // transcription faite en direct ; l'écran d'actions s'ouvre toujours.
  const auto = issueDemandee === 'auto';
  // Une issue changée à la main après coup garde l'écran d'actions, sur la même transcription.
  const surActions = auto || !!remplace;
  let issue = issueDemandee;
  let def0 = auto ? null : ISSUES_APPEL[issue];
  if (!auto && !def0) return { ok: false, error: 'Issue inconnue.' };
  let a = Records.get(AGENCE, agence_id);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  if (issue === 'invalide') {
    const ecarte = numero || numeroDe(a);
    if (ecarte) a = Records.update(AGENCE, a.id, { numeros_ecartes: [...(a.numeros_ecartes || []), { telephone: ecarte, le: new Date().toISOString(), par: String(user?.email || '').toLowerCase() }] }) || Records.get(AGENCE, a.id);
    // Un autre numéro reste : l'agence repasse comme un sans-réponse, sur ce numéro-là.
    if (numeroDe(a)) { issue = 'pas_de_reponse'; def0 = ISSUES_APPEL.pas_de_reponse; }
  }
  let agentId = agent_id;
  if (!agentId) { const p = await prendre(agence_id, user); if (!p.ok) return p; agentId = p.agent_id; }
  const A = await import('./appel.js');
  // Une relance « Bien retenu » ou « Bien refusé » : un appel abouti sans nouveau bien, c'est l'agent prévenu.
  const surUnBien = ['bien_retenu', 'bien_refuse'].includes(motif);
  etape(auto ? "Je lis l'appel et j'en déduis l'issue" : "Je lis l'appel");
  // Les notes tapées se lisent avec la transcription, et l'emportent (13 oct. 2026 : la ligne Monday se créait sans elles).
  const RP = await import('./rappels.js');
  const texteLu = !entrant && notes && String(notes).trim() ? RP.texteAAnalyser(transcription, notes) : transcription;
  const lu = await A.analyserAppel({ agent_id: agentId, audio: def0?.simple && !surActions ? null : audio, recit: recit || null, transcription_texte: texteLu, issue: auto ? 'auto' : def0.cle, par: user?.email, sans_reponse: !!def0?.simple && !transcription && def0.cle !== 'agent_prevenu', sur_un_bien: surUnBien, entrant });
  if (!lu.ok) return lu;
  if (auto) issue = lu.appel.issue;
  etape(`Issue : ${(ISSUES_APPEL[issue]?.titre || R.ISSUES[issue] || issue).toLowerCase()}`);
  const def = ISSUES_APPEL[issue];
  const essai = estEssai(a);
  // En essai, Monday peut être écrit pour de vrai (8 oct. 2026, Jules : « ça doit impacter Monday ») : ligne marquée « (Essai) ».
  const ecrireEssai = essai && !estCommerces(a) && !!mondayEssai;
  // Ce que le Suivi lit de chaque appel (9 oct. 2026) : d'où il vient, sa durée, s'il a été enregistré, les notes tapées, le temps de lecture d'AK.
  const usage = {
    source: estCommerces(a) ? 'off-market' : essai ? 'essai' : source || (entrant ? 'rappel' : Records.get(SESSION, session_id || '')?.relances ? 'relances' : 'prospection'),
    duree_s: dureePlausible(issue, Number.isFinite(Number(dureeS)) && Number(dureeS) > 0 ? Math.round(Number(dureeS)) : lu.appel.duree_s || null),
    enregistre: !!(String(transcription || '').trim() || audio?.length),
    notes: notes ? String(notes).slice(0, 2000) : null,
    lecture_ms: Date.now() - debutLecture,
  };
  // La transcription se garde avec l'appel (13 oct. 2026, Jules : « un journal d'appels par analyste, les notes, les transcriptions »).
  const transcriptionGardee = String(transcription || lu.appel.transcription || '').trim().slice(0, TRANSCRIPTION_MAX) || null;
  Records.update(APPEL, lu.appel.id, { agence_id: a.id, session_id, issue_tapee: issue, numero: numero || numeroDe(a), ...usage, transcription_gardee: transcriptionGardee, ...(essai ? { essai: true, monday_essai: ecrireEssai } : {}) });
  // Le coach (tuto après une objection non levée) retiré le 17 oct. 2026 (Jules) : server/coaching.js reste, rien ne l'appelle plus.
  if (remplace) { const ancien = Records.get(APPEL, remplace); if (ancien && ancien.etat === 'a_valider') Records.update(APPEL, ancien.id, { etat: 'remplace', remplace_par: lu.appel.id }); }
  // « Message laissé » (13 oct. 2026, Jules) : pas de lecture, l'écran des actions proposées s'ouvre aussitôt.
  if (def.simple && (!surActions || def.direct) && issue !== 'repondeur') {
    const choix = lu.appel.propositions.filter((p) => p.coche !== false && ['statut', 'relance'].includes(p.type)).map((p) => p.id);
    const r = await validerIssue({ appel_id: lu.appel.id, choix, session_id, agence_id, user, issue });
    return { ...r, issue, titre: def.titre };
  }
  const f = Records.get('AgentImmo', agentId);
  // Un rappel entrant (« Il me rappelle ») : l'email et le numéro tapés dans les notes l'emportent sur ceux entendus.
  const compris = notes ? (await import('./rappels.js')).notesFontFoi(lu.appel.compris || { champs: {} }, notes) : (lu.appel.compris || { champs: {} });
  const moi = String(user?.email || '').toLowerCase();
  const u = Records.filter('User', { email: moi })[0];
  const analyste = u?.full_name || user?.full_name || prenom(moi);
  // Les propositions d'AK gardées : le statut, la relance (date modifiable), la fiche. Le mail vient des modèles.
  const base = lu.appel.propositions.filter((p) => ['statut', 'relance', 'fiche'].includes(p.type));
  const actions = [];
  // La relance tombe pendant une absence de l'analyste (agenda de l'équipe) : elle passe au premier jour de son
  // retour, et c'est dit (22 oct. 2026, Jules : « des petits détails comme ça qui vont vraiment le bluffer »).
  const { premierJourPresent } = await import('../equipe-semaine.js');
  const prenomAnalyste = String(analyste || '').split(' ')[0] || 'Vous';
  const auRetour = async (prochaine) => {
    if (!prochaine?.le) return { prochaine, note: null };
    try {
      const p = await premierJourPresent(moi, prochaine.le);
      if (!p.absence || p.jour === prochaine.le) return { prochaine, note: null };
      const court = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
      const absence = p.absence.du === p.absence.au ? `le ${court(p.absence.du)}` : `du ${court(p.absence.du)} au ${court(p.absence.au)}`;
      const note = `${prenomAnalyste} n'est pas là ${absence} (${p.absence.libelle.toLowerCase()}) : la relance passe au ${jourLong(p.jour)}, le jour de son retour.`;
      return { prochaine: { ...prochaine, le: p.jour, date_avant_absence: prochaine.le }, note };
    } catch { return { prochaine, note: null }; }
  };
  const relance0 = base.find((p) => p.type === 'relance');
  const decalee = relance0 ? await auRetour(relance0.prochaine) : null;
  const relance = relance0 && decalee ? { ...relance0, prochaine: decalee.prochaine, ...(decalee.note ? { pourquoi: [relance0.pourquoi, decalee.note].filter(Boolean).join('\n\n'), parce_que: decalee.note } : {}) } : relance0;
  const appelPourMonday = { ...lu.appel, compris, rappel_entrant: !!entrant, numero: numero || numeroDe(a) };
  // L'adresse dictée, lue comme celle qu'on a voulu dire (24 nov. 2026) : complète, ou l'adresse connue du carnet, de
  // l'agence ou de son équipe qui lui ressemble ; une adresse incomplète sans ressemblance n'est jamais proposée.
  const emailDite = compris.champs?.email?.valeur || null;
  const emailLu = R.adresseEntendue(emailDite, [...(f?.emails || []), a.email, ...(a.agents || []).map((x) => x.email)]);
  const emailSur = valeurSure(compris, 'email') ? emailLu : emailLu && emailLu !== R.normEmail(emailDite) ? emailLu : null;
  const emailPrevu = emailSur || (f?.emails || [])[0] || a.email || null;
  const d0 = donneesMonday({ appel: appelPourMonday, agence: a, fiche: f, issue, user, relance: relance?.prochaine?.le || null, email: emailPrevu, diffusion: issue === 'pas_interesse' ? false : null });
  const d = ecrireEssai ? marquerEssai(d0) : d0;
  // Les sans-réponse restent dans la plateforme : pas de ligne Monday.
  const releve = [['interlocuteur', 'l\'interlocuteur'], ['email', 'l\'email'], ['telephone', 'le numéro'], ['biens', 'les biens évoqués'], ['mandat', 'le mandat à venir'], ['date', 'la date dite']].filter(([k]) => compris.champs?.[k] && !compris.champs[k].appele).map(([, m]) => m);
  if (releve.length && !def.simple) etape(`Je relève ${releve.length > 1 ? `${releve.slice(0, -1).join(', ')} et ${releve.at(-1)}` : releve[0]}${notes ? ', notes comprises' : ''}`);
  if (!def.simple && (!essai || ecrireEssai)) etape('Je cherche sa ligne dans Twenty CRM');
  // En essai, Monday n'est pas lu ni écrit, mais l'aperçu montre ce qui serait écrit sur une nouvelle ligne.
  const monday = def.simple || estCommerces(a) ? null : essai && !ecrireEssai ? { etat: 'info', texte: "Essai : rien n'est écrit dans Twenty CRM. Voici ce qui le serait, sur une nouvelle ligne", apercu: (await import('./monday-agents.js')).apercuSansMonday(d) } : await (await import('./monday-agents.js')).preparer(cibleMonday(d, a, f), d);
  if (monday && (!essai || ecrireEssai)) etape(monday.etat === 'trouvee' ? 'Je prépare les champs pour Twenty CRM : sa ligne est retrouvée' : monday.etat === 'doute' ? 'Plusieurs lignes possibles dans Twenty CRM : je vous demanderai la bonne' : monday.etat === 'nouvelle' ? 'Je prépare une nouvelle ligne Twenty CRM' : 'Je prépare les champs pour Twenty CRM');
  // « Contact modifié » : un rappel d'un autre interlocuteur, ses cases remplacent celles de la ligne.
  if (monday) actions.push({ id: 'monday', type: 'monday', titre: monday.contact_modifie ? 'Contact modifié' : 'Contact Twenty CRM', coche: true, toujours: true, ligne: monday });
  // Le mail : le modèle de l'issue, variables remplies, rien de réécrit.
  const MO = await import('./modeles-appel.js');
  // Un mail demandé dans les notes (« envoyer un mail ») : le mail de présentation est proposé, quelle que soit l'issue (13 oct. 2026).
  // Ou demandé pendant l'appel (19 oct. 2026, Jules : « envoyez-moi un mail, je le transmets aux commerciaux », l'adresse
  // dictée, et aucun mail proposé parce que l'issue était « à rappeler ») : le modèle l'a noté, ou une adresse a été dictée.
  const mailDemande = (/\b(e-?mail|mail|courriel)\b/i.test(String(notes || '')) && !/\b(pas|ne|sans)\b[^.]{0,20}\b(e-?mail|mail|courriel)/i.test(String(notes || '')))
    || lu.appel.canal_prefere === 'mail' || !!valeurSure(compris, 'email');
  const choixPropose = MO.MODELES_DE_L_ISSUE[issue] || (mailDemande && issue !== 'pas_interesse' ? { defaut: 'presentation-cahier' } : null);
  // Toujours à l'écran (21 oct. 2026, Jules : « on n'envoie pas de mail, ça met quand même Email, mais décoché ») : sans
  // mail prévu pour l'issue, le mail de présentation est là, décoché ; l'analyste le coche s'il le veut.
  const choixModele = choixPropose || { defaut: 'presentation-cahier' };
  const emailIncertain = !emailSur && emailLu ? emailLu : null;
  const destinataire = emailSur || (f?.emails || [])[0] || a.email || emailIncertain || null;
  const adresseMalEntendue = emailDite && !R.normEmail(emailDite) ? { dite: emailDite, lue: emailLu || null } : null;
  // Le mail déjà parti (« j'ai déjà envoyé un mail », 24 nov. 2026) : proposé, décoché.
  const mailDejaParti = mailEnvoyeDans(notes);
  if (choixModele) {
    const vars = { analyste, salutation: compris.salutation || 'Bonjour,', contexte: compris.contexte || null, type_bien: compris.bien?.type || null, ville: compris.bien?.ville || null };
    const variantes = [];
    // A un bien : la fiche commerciale seule, sauf si les pièces du dossier ont été demandées.
    const ordre = compris.demande === 'documents' && choixModele.si_documents ? [choixModele.si_documents, choixModele.defaut] : [choixModele.defaut, choixModele.variante];
    for (const slug of [...new Set(ordre.filter(Boolean))]) {
      // Ses propres mails d'abord (Compte > Mails, 13 oct. 2026), sinon ceux de l'équipe.
      const t = await MO.modele(slug, { par: moi });
      // La signature se voit dès l'aperçu : nom, Klocka, adresse.
      // Le mail s'arrête à la formule de politesse (8 oct. 2026) : la signature (la bannière de la boîte) s'ajoute à l'envoi.
      // Plus de phrase de contexte glissée (13 oct. 2026) : les trois modèles disent le bien par {{type_bien}} et {{ville}}.
      if (t) { const m = MO.remplirModele(t, { ...vars, contexte: null }); variantes.push({ ...m, corps: sansJetonSignature(m.corps) }); }
    }
    if (variantes.length) {
      const m = variantes[0];
      actions.push({ id: 'mail', type: 'mail', titre: 'Email', depuis: await expediteurDe(moi), a: destinataire, ...(destinataire && destinataire === emailIncertain ? { a_incertain: compris.champs.email.incertain } : {}), objet: m.objet, corps: m.corps, contexte: m.contexte, modele: m.slug, variantes, coche: !!choixPropose && !!destinataire && !mailDejaParti, prevu: !!choixPropose && !mailDejaParti, ...(adresseMalEntendue ? { adresse_dite: adresseMalEntendue } : {}), ...(mailDejaParti ? { deja_parti: true } : {}) });
    }
    // « Ajouter à la liste de diffusion agents » n'est plus proposé (16 nov. 2026, Jules) ; ajouterALaDiffusion reste.
    if (variantes.length && choixPropose) etape(destinataire ? `Je prépare l'email pour ${destinataire}` : 'Je prépare l\'email (il manque son adresse)');
  }
  // Il veut un SMS, pas un mail (16 oct. 2026, Jules) : le mail proposé devient un SMS, envoyé depuis le téléphone.
  const iMail = actions.findIndex((x) => x.type === 'mail');
  const telSms = valeurSure(compris, 'telephone') || numero || numeroDe(a) || null;
  const texteSms = texteSmsApresAppel({ interlocuteur: compris.champs?.interlocuteur?.valeur || [f?.prenom, f?.nom].filter(Boolean).join(' ') || f?.nom || '', biens: (lu.appel.biens || []).length > 0 || issue === 'a_des_murs', analyste, email: moi, carte: await carteDeLAnalyste(user) });
  if (lu.appel.canal_prefere === 'sms' && iMail >= 0) {
    actions.splice(iMail, 1, { id: 'sms', type: 'sms', titre: 'SMS', a: telSms, texte: texteSms, coche: true });
    etape(`Il préfère un SMS : je le prépare${telSms ? ` pour le ${telSms}` : ''}, il arrivera sur votre portable`);
  }
  if (relance) {
    actions.push({ ...relance, titre: 'Planifier la relance', coche: true });
    etape(decalee?.note || `Je mets la relance au ${jourLong(relance.prochaine.le)} dans le calendrier`);
  } else {
    // Pas de relance pour cette issue (pas intéressé, mauvais numéro, que du résidentiel, il rappelle) : elle reste
    // proposée, décochée, dans un mois ; la cocher la pose (21 oct. 2026, Jules).
    const mois = await auRetour({ quoi: 'rappeler', le: R.ouvre(R.plusJours(R.jourDe(new Date()), 30)) });
    actions.push({ id: 'relance', type: 'relance', titre: 'Planifier la relance', prochaine: mois.prochaine, coche: false, incertain: 'pas de relance prévue pour cette issue : à cocher si besoin', ...(mois.note ? { pourquoi: mois.note } : {}) });
  }
  // Un mandat annoncé en plus du bien : une seconde relance, pour faire le point, à l'échéance dite ou dans trois semaines.
  const mandat = compris.champs?.mandat;
  if (mandat && issue === 'a_des_murs') {
    const le = (await auRetour({ le: mandat.date && mandat.date > (relance?.prochaine?.le || '') ? mandat.date : R.plusJoursOuvres(R.jourDe(new Date()), 15) })).prochaine.le;
    etape(`Je prépare la seconde relance, le ${jourLong(le)}, pour faire le point sur le mandat`);
    actions.push({ id: 'relance_2', type: 'relance_suivante', titre: 'Planifier la seconde relance', prochaine: { quoi: `faire le point sur le mandat annoncé : ${mandat.valeur}`, le }, source: mandat.source, phrase: mandat.source || null, pourquoi: lu.appel.pourquoi_relance || null, ...(mandat.date ? {} : { incertain: 'date par défaut : trois semaines' }), coche: true });
  }
  if (issue === 'pas_interesse') { actions.push({ id: 'ne_plus_appeler', type: 'ne_plus_appeler', titre: 'Ne plus appeler', coche: true, toujours: true }); etape('Je note : ne plus appeler'); }
  const statut = base.find((p) => p.type === 'statut');
  if (statut) actions.push({ ...statut, cache: true });
  // La fiche de la plateforme (secteurs, mandats) se complète d'office, sans étape à l'écran.
  const fiche = base.find((p) => p.type === 'fiche');
  if (fiche) actions.push({ ...fiche, coche: true, toujours: true, cache: true });
  // Un bon contact donné pendant l'appel : proposé, et mis en tête de file.
  if (compris.nouveau_contact) actions.push({ id: 'nouveau_contact', type: 'nouveau_contact', titre: `Ajouter ${compris.nouveau_contact.nom || 'ce contact'}${compris.nouveau_contact.telephone ? ` (${compris.nouveau_contact.telephone})` : ''} et l'appeler demain en tête de file`, contact: compris.nouveau_contact, source: compris.nouveau_contact.source, ...(compris.nouveau_contact.incertain ? { incertain: compris.nouveau_contact.incertain } : {}), coche: false });
  const autres = (a.pour || []).filter((e) => e !== moi);
  if (autres.length) actions.push({ id: 'prevenir', type: 'prevenir', titre: `Prévenir ${autres.map(prenom).join(', ')} : la ligne est aussi à eux`, pour: autres, coche: false });
  // Un SMS sous les actions, à chaque appel abouti (11 déc. 2026, Jules : « en dessous, juste un truc SMS ; on valide, une
  // notification arrive sur l'application Klocka, on clique, on est direct dans les messages avec le numéro de l'agent ») :
  // décoché ; coché, la validation pousse le SMS rempli sur le portable (server/portable.js), il part de là.
  if (!actions.some((x) => x.type === 'sms') && telSms && !ISSUES_APPEL[issue]?.simple && issue !== 'pas_interesse') {
    actions.push({ id: 'sms', type: 'sms', titre: 'SMS', a: telSms, texte: texteSms, coche: false, parce_que: 'Coché, il arrive prêt sur votre portable à la validation.' });
  }
  // « Noter le bien évoqué » n'est plus proposé (16 nov. 2026, Jules) : le bien part dans la remarque du contact Twenty CRM
  // (donneesMonday). Son exécution reste pour les appels déjà préparés.
  // Le téléphone : le direct s'il a été dit, sinon le numéro appelé.
  if (!compris.champs?.telephone && (numero || numeroDe(a))) compris.champs = { ...(compris.champs || {}), telephone: { valeur: numero || numeroDe(a), source: 'Numéro appelé', appele: true } };
  // Le « parce que » des actions que le code décide (APPELS_V2) : jamais une action sans raison à l'écran.
  if (lu.appel.lecture_v2) {
    const V2 = await import('./appels-v2.js');
    for (const p of actions) if (!p.parce_que && V2.PARCE_QUE_REGLE[p.type]) p.parce_que = V2.PARCE_QUE_REGLE[p.type](p);
  }
  // Les étapes que cette personne a retirées une fois ne reviennent plus, dans aucune ville (19 oct. 2026, Jules).
  {
    const P = await import('./preferences-appel.js');
    const gardees = P.sansRetirees(actions, P.retirees(moi));
    actions.splice(0, actions.length, ...gardees);
  }
  Records.update(APPEL, lu.appel.id, { propositions: actions, monday_prevu: monday, compris });
  etape('Tout est prêt : à vous de vérifier et valider');
  const avant = f ? { statut: R.STATUTS[f.statut] || null, interlocuteur: f.nom || null, email: (f.emails || [])[0] || null, prochaine: f.prochaine || null, dernier_contact_le: f.dernier_contact_le || null, referent: f.referent || null } : null;
  return {
    ok: true, simple: false,
    appel: { ...lu.appel, propositions: actions, agence: a.nom, issue_tapee: issue, issue_deduite: auto, avant, compris, transcription_echec: lu.appel.transcription_echec || null, sans_details: !audio?.length && !recit && !transcription },
  };
}

// ---------------------------------------------------------------------------
// Valider, une seule fois ; annuler pendant dix secondes
// ---------------------------------------------------------------------------

export const LISTE_DIFFUSION = 'Agents immobiliers';
export const DELAI_MONDAY_MS = Number(process.env.DELAI_MONDAY_MS) || 15000;
const DELAI_ANNULER_MS = 10000;
const enCours = new Map();

/** Valider : une validation par appel, quel que soit le nombre de taps ou de nouveaux essais (identifiant unique). */
export async function validerIssue(x) {
  const appel = Records.get(APPEL, x.appel_id);
  if (!appel) return { ok: false, error: 'Appel introuvable.' };
  if (appel.etat === 'valide' && appel.recu) return { ok: true, deja: true, simple: !!ISSUES_APPEL[x.issue || appel.issue_tapee]?.simple, recu: appel.recu };
  if (enCours.has(appel.id)) return enCours.get(appel.id);
  const p = validerUneFois(x).finally(() => enCours.delete(appel.id));
  enCours.set(appel.id, p);
  return p;
}

async function validerUneFois({ appel_id, sans_twenty = false, passe = null, choix = [], mail = null, relance_le = null, relance2_le = null, monday_ligne = null, monday_cases = null, note = '', sms = null, sms_a = null, corrections = [], contact_choisi = false, cle = null, session_id = null, agence_id = null, user, issue = null, depuisFenetre = false, etapesVues = null, maintenantD = new Date() }) {
  // « Ce qui s'est passé », réécrit par l'analyste : c'est sa phrase qui part dans Monday et le journal.
  const passeTapee = passe != null ? String(passe).trim() : null;
  const passeAvant = Records.get(APPEL, appel_id)?.passe ?? null;
  if (passeTapee != null && passeTapee !== String(Records.get(APPEL, appel_id)?.passe || '')) Records.update(APPEL, appel_id, { passe: passeTapee || null, passe_corrigee: true });
  const appel = Records.get(APPEL, appel_id);
  const A = await import('./appel.js');
  const agenceId = agence_id || appel.agence_id || null;
  const ag = agenceId ? Records.get(AGENCE, agenceId) : null;
  const issueTapee = issue || appel.issue_tapee || Object.keys(ISSUES_APPEL).find((k) => ISSUES_APPEL[k].cle === appel.issue) || appel.issue;
  const def = ISSUES_APPEL[issueTapee] || {};
  const essai = !!appel.essai || estEssai(ag);
  const moi = String(user?.email || '').toLowerCase();
  const pris = new Set(choix);
  const actions = appel.propositions || [];
  const action = (id) => (pris.has(id) || actions.find((p) => p.id === id)?.toujours ? actions.find((p) => p.id === id) : null);
  const corrige = {};
  for (const c of Array.isArray(corrections) ? corrections : []) if (c?.cle && ['interlocuteur', 'telephone', 'email'].includes(c.cle)) corrige[c.cle] = String(c.valeur ?? '').trim();
  // Gardé sur l'appel : « choisir la ligne Monday » après coup reprend le nom tapé (12 oct. 2026).
  if (Object.keys(corrige).length) Records.update(APPEL, appel_id, { corrige });
  // Les cases Monday corrigées à l'écran (16 oct. 2026) : gardées sur l'appel, pour un nouvel essai ou une ligne choisie après coup.
  const casesMonday = monday_cases && typeof monday_cases === 'object' ? Object.fromEntries(Object.entries(monday_cases).filter(([k]) => typeof k === 'string' && k.length < 60).slice(0, 20).map(([k, v]) => [k, String(v ?? '').slice(0, 1000)])) : null;
  if (casesMonday && Object.keys(casesMonday).length) Records.update(APPEL, appel_id, { monday_cases: casesMonday });
  // De quoi tout remettre comme avant (« Annuler ») : la fiche et l'agence telles qu'elles étaient.
  const ficheAvant = Records.get('AgentImmo', appel.agent_id);
  const agenceAvant = ag ? { morte: ag.morte ?? null, ne_plus_appeler: ag.ne_plus_appeler ?? null, prioritaire: ag.prioritaire ?? null, agents: ag.agents || [] } : null;

  // La fiche : statut, relance (à la date choisie), secteurs ; aucun mail par ce chemin.
  const choixFiche = [...pris, ...actions.filter((p) => p.toujours).map((p) => p.id)].filter((id, i, t) => t.indexOf(id) === i && ['statut', 'relance', 'fiche'].includes(actions.find((p) => p.id === id)?.type));
  if (!choixFiche.includes('statut') && actions.some((p) => p.type === 'statut')) choixFiche.push(actions.find((p) => p.type === 'statut').id);
  // Un appel resté « validé » sans reçu (une suite coupée en route) se termine au lieu de répondre « déjà validé ».
  const v = appel.etat === 'valide' ? { ok: true, reprise: true } : await A.validerAppel({ appel_id, choix: choixFiche, envoyer: false, user, maintenant: maintenantD });
  if (!v.ok) return v;
  const { majAgent, journal, agentDe } = await import('./carnet.js');
  const rel = actions.find((p) => p.type === 'relance');
  if (rel && pris.has(rel.id) && relance_le && /^\d{4}-\d{2}-\d{2}$/.test(relance_le) && relance_le !== rel.prochaine?.le) {
    majAgent(appel.agent_id, { prochaine: { ...rel.prochaine, le: relance_le, date_choisie: true } });
  }
  // La seconde relance attend derrière la première ; sans première, elle passe devant.
  const r2 = action('relance_2');
  const fiche0 = agentDe(appel.agent_id);
  if (r2) {
    const p2 = { ...r2.prochaine, ...(relance2_le && /^\d{4}-\d{2}-\d{2}$/.test(relance2_le) ? { le: relance2_le, date_choisie: true } : {}) };
    if (fiche0?.prochaine?.le) majAgent(appel.agent_id, { relances_suivantes: [p2] });
    else majAgent(appel.agent_id, { prochaine: p2, relances_suivantes: [] });
  } else if (!fiche0?.prochaine && (fiche0?.relances_suivantes || []).length) {
    const [p2, ...reste] = fiche0.relances_suivantes;
    majAgent(appel.agent_id, { prochaine: p2, relances_suivantes: reste });
  }
  // Que du résidentiel : l'agence sort de la file, comme « Pas pertinente » (16 oct. 2026, Jules).
  if (issueTapee === 'residentiel' && ag) Records.update(AGENCE, ag.id, { hors_cible: true, hors_cible_le: maintenantD.toISOString(), hors_cible_par: moi, hors_cible_pourquoi: 'que du résidentiel (lu dans l\'appel)', reservee: null });
  if (issueTapee === 'pas_interesse') {
    majAgent(appel.agent_id, { statut: 'archive', prochaine: null, relances_suivantes: [], ne_plus_appeler: true, ne_plus_appeler_le: maintenantD.toISOString() });
    if (ag) Records.update(AGENCE, ag.id, { ne_plus_appeler: true });
  }
  // Le SMS demandé part du téléphone de l'analyste : la plateforme le note au journal de l'agent.
  // Le SMS part du portable (11 déc. 2026) : la validation y pousse la notification, le texte tel que modifié à l'écran.
  const smsAct = action('sms');
  // Le numéro changé à l'écran l'emporte ; en essai aussi la notification part (11 déc. 2026, Jules : « le mode essai me
  // permet de réellement tester : je mets un numéro et ça m'envoie la notification sur mon téléphone ») : le SMS ne part
  // jamais seul, il faut encore toucher Envoyer dans Messages.
  const texteSmsFinal = String(sms || '').trim() || smsAct?.texte || '';
  const aSms = String(sms_a || '').trim() || smsAct?.a || null;
  let smsRecu = null;
  if (smsAct) {
    journal(appel.agent_id, { type: 'sms', texte: `SMS${aSms ? ` au ${aSms}` : ''}, envoyé depuis le téléphone : ${texteSmsFinal.slice(0, 400)}`, par: moi });
    if (aSms) {
      const quiSms = Records.get('AgentImmo', appel.agent_id)?.nom || appel.agent || null;
      const r = await (await import('../portable.js')).smsAuPortable(user, { telephone: aSms, qui: quiSms, texte: texteSmsFinal }).catch(() => null);
      smsRecu = r?.envoye ? { quoi: 'sms', etat: 'ok', texte: 'SMS prêt sur votre portable : touchez la notification' }
        : { quoi: 'sms', etat: 'attente', texte: 'SMS : aucun portable relié (Klocka sur l\'écran d\'accueil, « Recevoir les appels »)' };
    }
  }
  if (note && String(note).trim()) journal(appel.agent_id, { type: 'note', texte: `Note : ${String(note).trim().slice(0, 500)}`, par: moi });
  for (const c of (Array.isArray(corrections) ? corrections : []).slice(0, 8)) {
    if (c?.libelle && String(c.valeur || '').trim()) journal(appel.agent_id, { type: 'note', texte: `Corrigé à la validation · ${String(c.libelle).slice(0, 40)} : ${String(c.valeur).trim().slice(0, 300)}`, par: moi });
  }
  // L'interlocuteur corrigé (19 oct. 2026, Jules) : il ne renomme plus la fiche d'un agent nommé, il s'ajoute à ses
  // contacts ; seule une fiche qui portait le nom de l'agence (personne de connu) prend son nom.
  if (corrige.interlocuteur) {
    const f0 = Records.get('AgentImmo', appel.agent_id);
    const sansNom = !f0?.nom || R.norm(f0.nom) === R.norm(f0.agence || '') || R.norm(f0.nom) === R.norm(ag?.nom || '');
    if (sansNom) majAgent(appel.agent_id, { nom: corrige.interlocuteur });
    else if (f0 && !(f0.contacts || []).some((x) => R.norm(x.nom) === R.norm(corrige.interlocuteur))) majAgent(appel.agent_id, { contacts: [...(f0.contacts || []), { nom: corrige.interlocuteur, telephone: corrige.telephone || null, email: corrige.email || null, ajoute_le: maintenantD.toISOString(), par: moi }] });
  }
  const a = agentDe(appel.agent_id);

  const extras = [];
  if (smsRecu) extras.push(smsRecu);
  // Le nouveau contact : ajouté à l'agence, en tête de file dès demain.
  const nc = action('nouveau_contact');
  if (nc && ag) {
    const agents = [...(ag.agents || []).filter((x) => !(nc.contact.telephone && R.normTel(x.telephone) === R.normTel(nc.contact.telephone))), { nom: nc.contact.nom || null, telephone: nc.contact.telephone || null, email: nc.contact.email || null, source: 'donné pendant un appel' }];
    Records.update(AGENCE, ag.id, { agents, prioritaire: { le: R.jourDe(new Date(maintenantD.getTime() + 86400000)), par: moi, nom: nc.contact.nom || null, telephone: nc.contact.telephone || null } });
    extras.push({ quoi: 'contact', etat: 'ok', texte: `${nc.contact.nom || 'Le contact'} ajouté, en tête de file demain` });
  }
  // Un commerce décrit au téléphone entre dans la Mémoire, comme une fiche reçue (16 nov. 2026, Jules : « pas un dossier,
  // un truc à mettre dans la mémoire ») : le bien évoqué est lu comme une fiche (prix, loyer, adresse, activité), à plat,
  // avec l'agent qui l'a dit ; la Mémoire le pose ensuite dans Propriétés Klocka. Une fois par appel, en fond.
  if ((appel.biens || []).length && !essai && !appel.biens_memoire && !process.env.NODE_TEST_CONTEXT) {
    Records.update(APPEL, appel.id, { biens_memoire: { en_cours: true, le: new Date().toISOString() } });
    memoriserBiensDeLAppel(appel, { agence: ag, analyste: moi }).catch((e) => console.warn(`[mode appel] bien évoqué en Mémoire : ${e?.message || e}`));
    extras.push({ quoi: 'bien', etat: 'ok', texte: `${appel.biens.length > 1 ? `${appel.biens.length} biens évoqués` : 'Bien évoqué'} : en Mémoire, avec prix et loyer` });
  }
  const prevenir = action('prevenir');
  if (prevenir && !essai) {
    const { notifier } = await import('../notifications.js');
    for (const e of prevenir.pour) notifier({ pour: e, titre: `${prenom(moi)} a appelé ${ag?.nom || appel.agent}`, texte: `${def.titre || R.ISSUES[appel.issue]}${appel.resume ? ` : ${appel.resume}` : ''}`, lien: '/Prospection', genre: 'info' });
    extras.push({ quoi: 'collegue', etat: 'ok', texte: `${prevenir.pour.map(prenom).join(', ')} prévenu${prevenir.pour.length > 1 ? 's' : ''}` });
  }

  // La liste de diffusion : ajoutée, puis relue.
  let diffusion = null;
  const dif = null;
  const adresse = R.normEmail(corrige.email || mail?.a || dif?.a);
  if (dif) diffusion = essai ? { etat: 'info', texte: `Essai : ${adresse || 'l\'agent'} n'est pas ajouté à la liste` } : await ajouterALaDiffusion({ email: adresse, nom: contactSur(appel.compris, corrige) || a?.nom, agence: ag?.nom, ville: Records.get(LISTE, ag?.liste_id)?.ville || null, par: moi });

  // Monday : les appels aboutis seulement.
  let monday = null;
  let ecriture = null;
  // « Ne le mets pas sur Twenty », dit à l'assistant (9 nov. 2026, Jules) : la fiche de la plateforme suit, Twenty non.
  if (sans_twenty) Records.update(APPEL, appel_id, { sans_twenty: true });
  if (!def.simple && ag && !sans_twenty) {
    const emailUtilise = action('mail') ? R.normEmail(mail?.a ?? action('mail').a) : adresse;
    const dansLaListe = dif ? ['ok'].includes(diffusion?.etat) : issueTapee === 'pas_interesse' ? false : null;
    // La relance décochée (16 oct. 2026, Jules) : pas de relance dans Monday non plus, même si la fiche en garde une.
    const relanceDecochee = !!rel && !pris.has(rel.id) && !rel.toujours;
    if (relanceDecochee) Records.update(APPEL, appel_id, { relance_decochee: true });
    const d0 = donneesMonday({ appel, agence: ag, fiche: a, issue: issueTapee, user, relance: relanceDecochee ? null : a?.prochaine?.le || null, note, corrige, email: emailUtilise, diffusion: dansLaListe });
    const d1 = essai && appel.monday_essai ? marquerEssai(d0) : d0;
    const d = casesMonday && Object.keys(casesMonday).length ? { ...d1, forcees: casesMonday } : d1;
    if (essai && !appel.monday_essai) monday = { etat: 'info', texte: `Essai : Twenty CRM n'est pas touché (on y aurait écrit « ${[d.agence, d.contact || 'contact sans nom', d.issue].join(' · ')} »)` };
    else {
      // Monday ne retient plus la validation (12 oct. 2026, « Validation… » qui tournait) : au-delà de 15 s, on rend la main
      // avec « Monday : écriture en cours » ; l'écriture continue et pose son résultat sur le reçu quand elle finit.
      // La personne choisie dans « Qui a décroché ? » (24 nov. 2026) : sa ligne à elle, pas celle d'un collègue au même standard.
      const ecrit = ecrireMonday({ appel_id, cible: { ...cibleMonday(d, ag, a), contact_choisi: !!contact_choisi && !!d.contact }, donnees: d, ligne_id: monday_ligne });
      const r = await Promise.race([ecrit, new Promise((ok) => setTimeout(() => ok(null), DELAI_MONDAY_MS).unref?.())]);
      if (r) { monday = r.monday; ecriture = r.ecriture; }
      else {
        monday = { etat: 'attente', texte: 'Twenty CRM : écriture en cours, le reçu se met à jour' };
        ecrit.then((fin) => {
          const ap = Records.get(APPEL, appel_id);
          if (ap?.recu) Records.update(APPEL, appel_id, { recu: { ...ap.recu, monday: fin.monday }, annuler: { ...(ap.annuler || {}), ecriture: fin.ecriture } });
        }).catch(() => {});
      }
    }
  }

  // Le mail part dès la validation (26 nov. 2026, Jules : « pas besoin de faire attendre 10 secondes pour le mail ») ;
  // avant, il attendait la fin des dix secondes d'« Annuler », qui défait encore Twenty CRM et la liste.
  let mailRecu = null;
  let mailId = null;
  const pm = action('mail');
  if (pm) {
    const m = { a: R.normEmail(mail?.a ?? pm.a), objet: mail?.objet ?? pm.objet, corps: mail?.corps ?? pm.corps };
    const { mettreEnAttente } = await import('./mails.js');
    if (!m.a) mailRecu = { etat: 'echec', texte: "Mail non parti : il manque l'adresse" };
    else {
      const sansBoite = !essai && !(await boiteDEnvoi(moi));
      const cree = mettreEnAttente({ genre: 'agent', signature_auto: true, sous_genre: pm.modele, agent_id: appel.agent_id, nom: a?.nom, agence: a?.agence, a: m.a, objet: m.objet, corps: m.corps, appel_id, modele: pm.modele, etat: essai ? 'pret' : sansBoite ? 'brouillon' : 'differe', partir_le: maintenantD.toISOString(), ...(essai ? { essai: true } : {}) });
      mailId = cree.id;
      if (essai) mailRecu = { etat: 'info', texte: `Essai : le mail à ${m.a} est prêt, il ne part pas`, mail_id: cree.id };
      else if (sansBoite) mailRecu = { etat: 'brouillon', texte: 'Aucune boîte connectée : ouvrez le brouillon pour l\'envoyer', mail_id: cree.id, mailto: mailtoDe(m, user) };
      else mailRecu = { etat: 'attente', texte: `Mail à ${m.a} : en cours d'envoi`, mail_id: cree.id };
      if (mailRecu) mailRecu.detail = { a: m.a, objet: m.objet, corps: m.corps };
    }
  }

  // Le suivi de l'usage (9 oct. 2026) : validé depuis la fenêtre ou la page, les étapes ouvertes, celles retirées.
  try {
    const visibles = actions.filter((p) => !p.cache);
    Records.update(APPEL, appel.id, { validation_ui: {
      depuis_fenetre: !!depuisFenetre,
      etapes: visibles.length,
      vues: Array.isArray(etapesVues) ? [...new Set(etapesVues.map(String))].filter((k) => visibles.some((p) => p.id === k)).length : null,
      retirees: visibles.filter((p) => p.coche !== false && !p.toujours && !pris.has(p.id)).map((p) => p.type),
      ajoutees: visibles.filter((p) => p.coche === false && pris.has(p.id)).map((p) => p.type),
    } });
  } catch { /* le suivi ne bloque jamais une validation */ }

  // Le journal des corrections, complet (APPELS_V2, 19 oct. 2026) : quelle action décochée ou ajoutée, texte d'origine et
  // corrigé, raison donnée d'un clic.
  try {
    const V2 = await import('./appels-v2.js');
    if (V2.appelsV2Actif() && !essai) {
      const frais = Records.get(APPEL, appel.id);
      V2.noterCorrection(V2.journalDeCorrection({ appel: frais, actions, pris, mail, relanceChoisie: relance_le, passeAvant, passeApres: passeTapee, corrections, issueFinale: issueTapee, raisons: frais?.raisons || {} }));
    }
  } catch (e) { console.warn(`[appels-v2] journal des corrections non écrit : ${e?.message || e}`); }

  // La qualité d'AK (9 oct. 2026) : ce que l'analyste a corrigé de ce qu'AK proposait.
  try {
    const { mesureDeValidation } = await import('./controles.js');
    const pm0 = actions.find((p) => p.id === 'mail');
    const pr0 = actions.find((p) => p.type === 'relance');
    Records.update(APPEL, appel.id, { mesure_ak: mesureDeValidation({
      appel, remplace: Records.list(APPEL).find((x) => x.remplace_par === appel.id) || null, corrections,
      relanceProposee: pr0?.prochaine?.le || null, relanceChoisie: relance_le || null,
      mailPropose: pm0 ? { a: pm0.a || '', objet: pm0.objet, corps: pm0.corps } : null, mailEnvoye: mail && pris.has('mail') ? { a: mail.a || '', objet: mail.objet, corps: mail.corps } : null,
    }) });
  } catch { /* la mesure ne bloque jamais une validation */ }

  // La page Relances : l'agent joint est prévenu de ses biens jugés, et la ligne prise se libère.
  if (!essai) (await import('./relances.js')).apresAppel({ agent_id: appel.agent_id, agence_id: agenceId, issue: issueTapee, user, maintenantD });
  // Le module Emailing : un appel abouti peut lancer une séquence depuis la boîte de celui qui a appelé.
  if (!essai && def.groupe === 'abouti') {
    try {
      const J = await import('../emailing/journal.js');
      const email = a?.emails?.[0] || mail?.a || null;
      const c = email ? J.contactPour(email, { prenom: a?.prenom || '', nom: a?.nom_famille || '', entreprise: ag?.nom || '', ville: ag?.ville || '', type: 'mandataire', source: 'mode_appel', tags: ['Agent immobilier'], base_legale: 'interet_professionnel', suivi_par: moi || null }) : null;
      if (c) {
        J.emettre('appel_abouti', { email: c.email, contact_id: c.id, source: appel.id, cle: `appel:${appel.id}`, charge: { issue: issueTapee, par: moi || null, compte_rendu: String(Records.get(APPEL, appel.id)?.passe || '').slice(0, 1500) } });
        if (['interesse', 'a_des_murs'].includes(issueTapee)) J.emettre('appel_interesse', { email: c.email, contact_id: c.id, source: appel.id, cle: `appel-interesse:${appel.id}` });
        if (issueTapee === 'pas_interesse') J.emettre('desinteret', { email: c.email, contact_id: c.id, source: appel.id, cle: `appel-desinteret:${appel.id}` });
      }
    } catch (e) { console.warn(`[emailing] fait de l'appel : ${e?.message || e}`); }
  }
  // Un commerce d'Off-market : la réponse revient sur sa ligne du mode Simple.
  if (estCommerces(ag) && ag.commerce_id && Records.get('CommerceSimple', ag.commerce_id)) Records.update('CommerceSimple', ag.commerce_id, { appel_prospection: { issue: issueTapee, titre: def.titre || issueTapee, le: maintenantD.toISOString(), par: moi } });

  const suivantes = (a?.relances_suivantes || []).map((x) => `puis ${jourLong(x.le)} pour faire le point`).join(', ');
  const relance = a?.prochaine?.le ? { etat: 'ok', texte: `Relance ${jourLong(a.prochaine.le)}${a.prochaine.moment ? `, ${a.prochaine.moment}` : ''}${a.prochaine.si_fiche ? ', si la fiche n\'est pas arrivée' : ''}${suivantes ? ` ; ${suivantes}` : ''}` } : issueTapee === 'pas_interesse' ? { etat: 'ok', texte: 'Ne plus appeler : aucune relance' } : null;
  const recu = { monday, mail: mailRecu, diffusion, relance, extras, le: maintenantD.toISOString(), cle: cle || null, annulable_jusqu: new Date(maintenantD.getTime() + DELAI_ANNULER_MS).toISOString() };
  Records.update(APPEL, appel_id, { recu, validation_cle: cle || null, issue_tapee: issueTapee, annuler: { fiche: ficheAvant, agence: agenceAvant, ecriture, diffusion: diffusion?.annuler || null, mail_id: mailId } });
  if (mailId && mailRecu?.etat === 'attente') setTimeout(() => { envoyerMailDiffere(appel_id).catch(() => {}); }, 0).unref?.();
  liberer(agenceId, moi);
  noterDansSession(session_id || appel.session_id, { appel_id, agence_id: agenceId, issue: issueTapee, le: maintenant() });
  // L'Intelligence (14 oct. 2026) : la transcription de l'appel validé y entre, sans geste de l'analyste.
  if (!essai) import('../layer.js').then((C) => C.depuisAppel(Records.get(APPEL, appel_id), { par: moi, agence: ag })).catch(() => {});
  return { ok: true, simple: !!def.simple, recu };
}

/** Une boîte d'envoi rattachée par la personne (Gmail ou SMTP) : sans elle, le mail s'ouvre en brouillon. */
/** La boîte d'où partira le mail : celle par défaut de l'analyste, sinon la première qui sait envoyer. */
// Les tests posent les boîtes connectées (actions-proposees.test.js) ; jamais en dehors de node --test.
let boitesPourTests = null;
export function brancherBoitesPourTests(liste) { boitesPourTests = process.env.NODE_TEST_CONTEXT ? liste : null; }
const boitesDe = async (email) => (boitesPourTests || (await import('../email.js')).listAccounts(email));

async function expediteurDe(email) {
  try {
    const t = (await boitesDe(email)).filter((x) => x.peut_envoyer !== false && !x.needs_reconnect);
    return (t.find((x) => x.par_defaut) || t[0])?.email || null;
  } catch { return null; }
}

async function boiteDEnvoi(email) {
  try { return (await boitesDe(email)).some((x) => x.peut_envoyer !== false && !x.needs_reconnect); } catch { return false; }
}

/** Pure : le corps sans le jeton {signature} ni les blancs qu'il laisse : on le lit jusqu'à « Bien cordialement, ». */
export const sansJetonSignature = (corps) => String(corps || '').replace(/\n*\{signature\}\s*$/, '').replace(/\{signature\}/g, '').replace(/\s+$/, '');

const mailtoDe = (m, user) => {
  const signature = user?.full_name || prenom(user?.email);
  const corps = String(m.corps || '');
  return `mailto:${encodeURIComponent(m.a)}?subject=${encodeURIComponent(m.objet || '')}&body=${encodeURIComponent(corps.includes('{signature}') ? corps.replace(/\{signature\}/g, signature) : `${corps}\n${signature}`)}`;
};

/** Écrit dans Monday, relit ; un échec se met en attente (avec ce qu'il faut pour réessayer) et reste orange. */
// Exportée pour les relances par mail (relances-mail.js), qui écrivent la même ligne qu'un appel.
export async function ecrireMonday({ appel_id, cible, donnees, ligne_id = null, item_cree = null }) {
  const MA2 = await import('./monday-agents.js');
  let r;
  try {
    if (!(await MA2.mondayAgentsBranche())) r = { etat: 'attente', texte: "Twenty CRM n'est pas branché ici : rien n'a été écrit", erreur: 'non branché' };
    else r = await MA2.ecrire({ cible, donnees, ligne_id, item_cree });
  } catch (e) {
    r = { etat: 'attente', texte: 'Twenty CRM en attente, nouvel essai en cours', erreur: String(e?.message || e).slice(0, 200) };
  }
  const deja = Records.list(ATTENTE).find((x) => x.appel_id === appel_id && !x.fait_le);
  if (r.etat === 'attente' && r.erreur !== 'non branché') {
    const charge = { appel_id, cible, donnees, ligne_id, item_cree: r.item_id || item_cree || null };
    if (deja) Records.update(ATTENTE, deja.id, { ...charge, essais: (deja.essais || 0) + 1, dernier_essai_le: maintenant(), erreur: r.erreur || null });
    else Records.create(ATTENTE, { ...charge, essais: 1, dernier_essai_le: maintenant(), erreur: r.erreur || null });
  } else if (deja) Records.update(ATTENTE, deja.id, { fait_le: maintenant() });
  // La ligne de l'agent, gardée sur sa fiche : une relance annulée la videra.
  const ap = Records.get(APPEL, appel_id);
  if (r.etat === 'ok' && r.item_id && ap?.agent_id) {
    // Sa ligne de Twenty gardée aussi comme telle (19 déc. 2026, Jules : « est-ce que ça update bien la fiche agent et
    // Twenty ? ») : sans `twenty_id`, le Détails de sa fiche ne trouvait pas la ligne que l'appel venait d'écrire.
    const a = Records.get('AgentImmo', ap.agent_id);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(r.item_id));
    const patch = { monday_ligne_id: r.item_id, ...(uuid && a && !a.twenty_id ? { twenty_id: String(r.item_id) } : {}) };
    Records.update('AgentImmo', ap.agent_id, patch);
    if (patch.twenty_id) (await import('../fiche-dossier/une-cle.js')).fondre(`twenty:agentImmobilier:${patch.twenty_id}`, `agent:${ap.agent_id}`);
    else if (uuid && a?.twenty_id && a.twenty_id !== String(r.item_id)) console.warn(`[mode appel] l'agent ${ap.agent_id} a écrit sur la ligne ${r.item_id}, sa fiche garde ${a.twenty_id}`);
  }
  const monday = r.etat === 'ok'
    ? { etat: 'ok', texte: r.texte, lien: r.lien, relu_le: r.relu_le }
    : r.etat === 'doute' ? { etat: 'doute', texte: "C'est bien cette ligne ?", candidates: r.candidates }
      : { etat: 'attente', texte: r.texte, erreur: r.erreur || null };
  return { monday, ecriture: r.item_id ? { item_id: r.item_id, cree: r.cree, avant: r.avant, attendus: r.attendus } : null };
}

/** Le choix de la ligne Monday après coup (« C'est bien cette ligne ? » dans le reçu ou le récapitulatif). */
export async function choisirLigneMonday(appelId, ligneId) {
  const appel = Records.get(APPEL, appelId);
  if (!appel?.recu) return { ok: false, error: 'Appel introuvable.' };
  if (appel.essai && !appel.monday_essai) return { ok: false, error: 'Mode essai.' };
  const ag = Records.get(AGENCE, appel.agence_id);
  const { agentDe } = await import('./carnet.js');
  const a = agentDe(appel.agent_id);
  const user = { email: appel.par };
  const d0 = donneesMonday({ appel, agence: ag, fiche: a, issue: appel.issue_tapee, user, relance: appel.relance_decochee ? null : a?.prochaine?.le || null, corrige: appel.corrige || {}, email: appel.recu.mail?.detail?.a || null, diffusion: appel.recu.diffusion ? appel.recu.diffusion.etat === 'ok' : appel.issue_tapee === 'pas_interesse' ? false : null });
  const d1 = appel.essai ? marquerEssai(d0) : d0;
  const d = appel.monday_cases ? { ...d1, forcees: appel.monday_cases } : d1;
  const r = await ecrireMonday({ appel_id: appel.id, cible: cibleMonday(d, ag, a), donnees: d, ligne_id: ligneId || 'nouvelle' });
  const recu = { ...appel.recu, monday: r.monday };
  Records.update(APPEL, appel.id, { recu, annuler: { ...(appel.annuler || {}), ecriture: r.ecriture } });
  return { ok: true, recu };
}

/** L'agent dans la liste de diffusion « Agents immobiliers » de l'Emailing, puis relu. */
async function ajouterALaDiffusion({ email, nom, agence, ville, par }) {
  if (!email) return { etat: 'echec', texte: "Pas ajouté à la liste : il manque l'adresse" };
  try {
    const { listeDuNom, E } = await import('../emailing/schema.js');
    const C = await import('../emailing/contacts.js');
    const liste = listeDuNom(LISTE_DIFFUSION, par);
    const existant = Records.list(E.CONTACT).find((x) => x.email === email) || null;
    if (existant && existant.statut !== 'abonne') return { etat: 'attente', texte: `${email} s'est désinscrit des envois : pas ajouté` };
    if (existant && (existant.listes || []).includes(liste.id)) return { etat: 'ok', texte: 'Déjà dans la liste de diffusion agents' };
    const [prenomC, ...reste] = String(nom || '').trim().split(/\s+/);
    let contactId;
    let cree = false;
    if (existant) { Records.update(E.CONTACT, existant.id, { listes: [...new Set([...(existant.listes || []), liste.id])] }); contactId = existant.id; } else {
      const r = C.creerContact({ email, prenom: prenomC || '', nom: reste.join(' '), entreprise: agence || '', ville: ville || '', type: 'partenaire', listes: [liste.id], source: 'mode appel', tags: ['agent immobilier'] }, { par });
      if (!r.ok) return { etat: 'echec', texte: `Pas ajouté à la liste : ${r.error}` };
      contactId = r.contact.id;
      cree = true;
    }
    const relu = Records.get(E.CONTACT, contactId);
    if (!(relu?.listes || []).includes(liste.id)) return { etat: 'attente', texte: 'La liste ne montre pas le contact' };
    return { etat: 'ok', texte: 'Ajouté à la liste de diffusion agents', annuler: { contact_id: contactId, liste_id: liste.id, cree } };
  } catch (e) {
    return { etat: 'echec', texte: `Pas ajouté à la liste : ${String(e?.message || e).slice(0, 120)}` };
  }
}

/** Le mail différé part, s'il n'a pas été annulé ; le reçu dit s'il est retrouvé dans les envoyés. */
export async function envoyerMailDiffere(appelId, { envoyer = null } = {}) {
  const appel = Records.get(APPEL, appelId);
  const mailId = appel?.recu?.mail?.mail_id;
  const m = mailId ? Records.get('ProspectionMail', mailId) : null;
  if (!m || m.etat !== 'differe') return { ok: false, error: 'Rien à envoyer.' };
  // Un envoi qui plante (base pleine, réseau, boîte) se dit « échec » sur le reçu (24 nov. 2026, Jules : « quand un mail
  // ne part pas, il faut que ça mette échec, sinon on croit que ça a bien envoyé ») ; avant, l'erreur était avalée et le
  // reçu restait sur « le mail part ».
  let envoi;
  try {
    Records.update('ProspectionMail', m.id, { etat: 'pret' });
    const user = Records.filter('User', { email: appel.par })[0] || { email: appel.par };
    const envoyerMails = envoyer || (await import('./mails.js')).envoyerMails;
    envoi = await envoyerMails([m.id], user);
  } catch (e) {
    envoi = { resultats: [{ ok: false, error: e?.message || String(e) }] };
    try { Records.update('ProspectionMail', m.id, { etat: 'echec', erreur: String(e?.message || e).slice(0, 300) }); } catch { /* la base elle-même refuse : le reçu le dira s'il le peut */ }
  }
  const mail = etatDuMail(envoi?.resultats?.[0], m, appel.recu.mail);
  const a2 = Records.get(APPEL, appelId);
  Records.update(APPEL, appelId, { recu: { ...a2.recu, mail, annulable_jusqu: a2.recu.annulable_jusqu } });
  return { ok: mail.etat === 'ok', mail };
}

/** Pure : la ligne « mail » du reçu. « Mail envoyé » seulement si Gmail le range dans les envoyés. */
export function etatDuMail(r0, m, avant = {}) {
  if (r0?.ok && r0.dans_les_envoyes) return { ...avant, etat: 'ok', texte: `Mail envoyé à ${m?.a || ''}, retrouvé dans les envoyés` };
  if (r0?.ok && !r0.simule) return { ...avant, etat: 'attente', texte: `Mail remis au serveur d'envoi pour ${m?.a || ''}, pas retrouvé dans les envoyés : vérifiez votre boîte` };
  if (r0?.simule) return { ...avant, etat: 'brouillon', texte: "Aucune boîte connectée : ouvrez le brouillon pour l'envoyer" };
  return { ...avant, etat: 'echec', texte: `Mail non parti : ${r0?.error || 'erreur'}` };
}

/** Le brouillon a été ouvert depuis le reçu : le reçu le dit, sans affirmer d'envoi. */
export function brouillonOuvert(appelId) {
  const appel = Records.get(APPEL, appelId);
  if (!appel?.recu?.mail) return { ok: false, error: 'Pas de mail pour cet appel.' };
  if (appel.recu.mail.mail_id) Records.update('ProspectionMail', appel.recu.mail.mail_id, { etat: 'brouillon_ouvert', brouillon_ouvert_le: maintenant() });
  const recu = { ...appel.recu, mail: { ...appel.recu.mail, etat: 'info', texte: 'Brouillon ouvert : à envoyer depuis votre app mail' } };
  Records.update(APPEL, appel.id, { recu });
  return { ok: true, recu };
}

/**
 * « Annuler », dans les dix secondes : Monday reprend ses valeurs d'avant, le
 * mail ne part pas, l'agent sort de la liste, la fiche redevient ce qu'elle
 * était. L'appel revient à l'écran d'actions.
 */
export async function annulerValidation(appelId, user, { maintenantD = new Date() } = {}) {
  const appel = Records.get(APPEL, appelId);
  if (!appel?.recu) return { ok: false, error: 'Rien à annuler.' };
  if (!appel.recu.annulable_jusqu || maintenantD.toISOString() > new Date(Date.parse(appel.recu.annulable_jusqu) + 3000).toISOString()) return { ok: false, error: 'Trop tard pour annuler : tout est déjà fait.' };
  const an = appel.annuler || {};
  const fait = [];
  // Le mail d'abord : s'il n'est pas parti, il ne partira plus.
  if (an.mail_id) {
    const m = Records.get('ProspectionMail', an.mail_id);
    if (m && ['differe', 'pret', 'brouillon'].includes(m.etat)) { Records.update('ProspectionMail', m.id, { etat: 'ecarte', ecarte_le: maintenant(), ecarte_par: user?.email || null, raison: 'validation annulée' }); fait.push('mail retenu'); } else if (m) fait.push('le mail était déjà parti');
  }
  if (an.diffusion) {
    const { E } = await import('../emailing/schema.js');
    const c = Records.get(E.CONTACT, an.diffusion.contact_id);
    if (c && an.diffusion.cree) Records.delete(E.CONTACT, c.id);
    else if (c) Records.update(E.CONTACT, c.id, { listes: (c.listes || []).filter((x) => x !== an.diffusion.liste_id) });
    fait.push('retiré de la liste');
  }
  for (const x of Records.list(ATTENTE).filter((y) => y.appel_id === appelId && !y.fait_le)) Records.update(ATTENTE, x.id, { fait_le: maintenant(), annule: true });
  if (an.ecriture?.item_id) {
    try { await (await import('./monday-agents.js')).restaurer(an.ecriture); fait.push(an.ecriture.cree ? 'ligne Twenty CRM retirée' : 'Twenty CRM remis comme avant'); } catch (e) { return { ok: false, error: `Twenty CRM n'a pas pu être remis comme avant : ${e?.message || e}` }; }
  }
  if (an.fiche?.id) {
    const actuelle = Records.get('AgentImmo', an.fiche.id) || {};
    const { id, ...avant } = an.fiche;
    const nouveaux = Object.fromEntries(Object.keys(actuelle).filter((k) => !(k in an.fiche) && !['id', 'created_date', 'updated_date'].includes(k)).map((k) => [k, null]));
    Records.update('AgentImmo', id, { ...nouveaux, ...avant });
  }
  if (an.agence && appel.agence_id) Records.update(AGENCE, appel.agence_id, an.agence);
  Records.update(APPEL, appel.id, { etat: 'a_valider', recu: null, annule_le: maintenant(), annuler: null, validation_cle: null, annulations: (appel.annulations || 0) + 1 });
  const s = appel.session_id ? Records.get(SESSION, appel.session_id) : null;
  if (s) Records.update(SESSION, s.id, { appels: (s.appels || []).filter((x) => x.appel_id !== appel.id) });
  // Le module Emailing : la séquence lancée par cet appel s'arrête avec lui.
  { try { const J = await import('../emailing/journal.js'); const ag0 = (await import('./carnet.js')).agentDe(appel.agent_id); const em = ag0?.emails?.[0]; if (em) J.emettre('appel_annule', { email: em, source: appel.id }); } catch { /* l'annulation reste valable */ } }
  return { ok: true, fait, appel: { ...Records.get(APPEL, appel.id), agence: Records.get(AGENCE, appel.agence_id)?.nom || appel.agent } };
}

// ---------------------------------------------------------------------------
// Le reçu, vérifié
// ---------------------------------------------------------------------------

const jourLong = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });

/** Le reçu d'un appel, tel qu'il est maintenant (Monday et le mail ont pu avancer entre-temps). */
// Le mail différé part au plus tard à la lecture du reçu (16 oct. 2026, Jules : « ça prend parfois beaucoup
// de temps ») : si le serveur a redémarré pendant les dix secondes, sa minuterie est perdue ; l'écran, qui relit
// le reçu toutes les 2,5 s, le fait partir sans attendre la tournée de rattrapage.
const envoisLances = new Set();
export function recu(appelId) {
  const appel = Records.get(APPEL, appelId);
  if (!appel?.recu) return { ok: false, error: 'Pas de reçu pour cet appel.' };
  const m = appel.recu.mail?.mail_id ? Records.get('ProspectionMail', appel.recu.mail.mail_id) : null;
  if (m?.etat === 'differe' && String(m.partir_le || '') <= new Date().toISOString() && !envoisLances.has(m.id)) {
    envoisLances.add(m.id);
    envoyerMailDiffere(appelId).catch(() => {}).finally(() => setTimeout(() => envoisLances.delete(m.id), 60000).unref?.());
  }
  return { ok: true, recu: appel.recu };
}

/**
 * Le tour des écritures Monday en attente : chacune se réessaie avec ce
 * qu'elle devait écrire, et le reçu passe au vert dès que Monday a la bonne
 * ligne. Les mails différés oubliés (serveur relancé) partent aussi.
 */
export async function reessayerAttentes({ max = 20 } = {}) {
  const enAttente = Records.list(ATTENTE).filter((x) => !x.fait_le && x.donnees).slice(0, max);
  let faits = 0;
  for (const x of enAttente) {
    const appel = Records.get(APPEL, x.appel_id);
    if (!appel?.recu) { Records.update(ATTENTE, x.id, { fait_le: maintenant(), annule: true }); continue; }
    const r = await ecrireMonday({ appel_id: x.appel_id, cible: x.cible, donnees: x.donnees, ligne_id: x.ligne_id, item_cree: x.item_cree });
    Records.update(APPEL, appel.id, { recu: { ...appel.recu, monday: r.monday }, ...(r.ecriture && appel.annuler ? { annuler: { ...appel.annuler, ecriture: appel.annuler.ecriture || r.ecriture } } : {}) });
    if (r.monday.etat === 'ok') faits += 1;
  }
  // Les anciennes attentes (avant le 7 oct.) n'ont pas de quoi se rejouer : elles se ferment.
  for (const x of Records.list(ATTENTE).filter((y) => !y.fait_le && !y.donnees)) Records.update(ATTENTE, x.id, { fait_le: maintenant(), obsolete: true });
  const tard = new Date(Date.now() - 15000).toISOString();
  for (const m of Records.list('ProspectionMail').filter((y) => y.etat === 'differe' && String(y.partir_le || '') < tard && y.appel_id)) await envoyerMailDiffere(m.appel_id).catch(() => {});
  return { essayes: enAttente.length, faits };
}

// ---------------------------------------------------------------------------
// Le mode essai : tout le parcours, sans vrai appel ni effet réel
// ---------------------------------------------------------------------------
//
// Quatre agences fictives, remises à zéro à chaque essai. Leurs fiches, leurs
// appels et leurs mails portent `essai` : ni Monday, ni envoi, ni liste du
// jour, ni fiabilité d'AK ne les voient (carnet.js, mails.js, appel.js,
// monday.js). Tout le reste est le vrai circuit : la lecture par AK, les
// propositions, les relances, le reçu.

const AGENCES_ESSAI = [
  { nom: 'Agence Essai Commerces', telephone: '01 00 00 00 01', email: 'essai.commerces@exemple.invalid', adresse: '1 rue de l\'Essai', gerants: [{ nom: 'Sophie Essai', qualite: 'Gérante' }], sources: ['Essai'] },
  { nom: 'Riviera Test Immobilier', telephone: '01 00 00 00 02', email: 'contact@riviera-test.invalid', adresse: '2 avenue du Test', gerants: [{ nom: 'Marc Démo', qualite: 'Gérant' }], sources: ['Essai'] },
  { nom: 'Cabinet Démo Transactions', telephone: '01 00 00 00 03', email: 'transactions@cabinet-demo.invalid', adresse: '3 boulevard Fictif', gerants: [], sources: ['Essai'] },
  { nom: 'Agence Fictive du Port', telephone: '01 00 00 00 04', email: null, adresse: '4 quai Imaginaire', gerants: [], sources: ['Essai'] },
];

// Une liste de commerces (Off-market, 11 oct. 2026) : on appelle des propriétaires de murs, pas des agents.
// Comme l'essai, elle ne touche ni Monday, ni le carnet des agents, ni leurs mails ; la réponse revient sur le commerce.
const estCommerces = (agence) => !!agence && Records.get(LISTE, agence.liste_id)?.type === 'commerces';
const estEssai = (agence) => !!agence && (!!Records.get(LISTE, agence.liste_id)?.essai || estCommerces(agence));

/** La fiche fictive d'une agence d'essai : créée la première fois, hors du carnet. */
export function ficheEssai(a) {
  const deja = a.carnet_id ? Records.get('AgentImmo', a.carnet_id) : null;
  if (deja) return deja;
  const fiche = Records.create('AgentImmo', {
    essai: true, nom: a.gerants?.[0]?.nom || a.nom, agence: a.nom, ville: estCommerces(a) ? (a.ville || 'Off-market') : 'Essai', telephones: [a.telephone].filter(Boolean),
    emails: [a.email].filter(Boolean), statut: 'nouveau', tentatives: 0, secteurs: [], journal: [], source: estCommerces(a) ? 'Off-market' : 'Mode essai', cree_le: maintenant(),
  });
  Records.update(AGENCE, a.id, { carnet_id: fiche.id });
  return fiche;
}

/**
 * Ouvre un essai : la liste fictive, remise à zéro (les fiches reviennent à
 * « à appeler », les appels d'avant ne comptent plus), puis une session.
 */
// Un essai à chacun (16 oct. 2026, Jules : « ils doivent avoir le même écran que moi pour Essai ») : chaque
// personne a sa liste et ses quatre agences fictives. Partagées, elles se remettaient à zéro ou se trouvaient
// « toutes appelées » quand un collègue jouait les siennes.
export function ouvrirEssai(user) {
  const moi = String(user?.email || '').toLowerCase() || null;
  let l = Records.list(LISTE).find((x) => x.essai && (x.essai_par || null) === moi);
  if (!l) l = Records.create(LISTE, { ville: 'Essai', essai: true, essai_par: moi, etat: 'fini', journal: [], lancee_le: maintenant() });
  const existantes = Records.list(AGENCE).filter((a) => a.liste_id === l.id);
  for (const modele of AGENCES_ESSAI) {
    const a = existantes.find((x) => x.nom === modele.nom);
    if (!a) { Records.create(AGENCE, { liste_id: l.id, ...modele, agents: [], cree_le: maintenant() }); continue; }
    Records.update(AGENCE, a.id, { ...modele, morte: false, morte_le: null, pour: [], hors_cible: false, monday_connu: null });
    if (a.carnet_id) {
      Records.update('AgentImmo', a.carnet_id, { statut: 'nouveau', tentatives: 0, prochaine: null, dernier_contact_le: null, dernier_essai_le: null, referent: null, verrou: null });
      for (const x of Records.list(APPEL).filter((y) => y.agent_id === a.carnet_id && !y.essai_archive)) Records.update(APPEL, x.id, { essai_archive: true });
    }
  }
  const session = Records.create(SESSION, { liste_id: l.id, ville: 'Essai', essai: true, par: user?.email || null, debut: maintenant(), appels: [] });
  return { ok: true, session };
}

/** Renvoie le mail d'un appel qui n'est pas parti, et met le reçu à jour. */
export async function renvoyerMail(appelId, user) {
  const appel = Records.get(APPEL, appelId);
  const mailId = appel?.recu?.mail?.mail_id;
  if (!mailId) return { ok: false, error: 'Pas de mail pour cet appel.' };
  if (appel.essai) return { ok: false, error: 'Mode essai : le mail ne part pas.' };
  const m = Records.get('ProspectionMail', mailId);
  if (m && ['echec', 'brouillon', 'differe'].includes(m.etat)) Records.update('ProspectionMail', mailId, { etat: 'pret' });
  const { envoyerMails } = await import('./mails.js');
  const envoi = await envoyerMails([mailId], user);
  const mail = etatDuMail(envoi?.resultats?.[0] || null, m, appel.recu.mail);
  Records.update(APPEL, appel.id, { recu: { ...appel.recu, mail } });
  return { ok: mail.etat === 'ok', recu: { ...appel.recu, mail }, error: mail.etat === 'ok' ? null : mail.texte };
}
