// « Il me rappelle » (spec du 8 oct. 2026) : un agent rappelle sur le
// téléphone de l'analyste. L'enregistrement démarre d'un seul tap, sans
// chercher qui appelle ; on l'identifie après, parmi trois candidats au plus
// (ses appels sans réponse des trois derniers jours, les noms entendus, un
// numéro tapé dans les notes), puis l'appel suit exactement le chemin d'un
// appel sortant du mode appel : AK lit l'appel, l'écran d'actions, la
// validation, le reçu relu. Rien n'est exécuté sans agent identifié et sans
// validation.
//
// Les notes de l'analyste font foi sur la transcription (email, numéro, nom,
// date). Comme les autres appels, l'audio ne se garde pas ; la transcription
// du rappel n'est gardée que jusqu'à la validation ou l'abandon.

import { villeDeLAgence } from './ville-agence.js';
import { Records } from '../db.js';
import { TRANSCRIPTION_MAX } from './aujourdhui.js';
import * as R from './regles.js';
import { prenomDe } from './equipe.js';

const ENTITE = 'RappelEntrant';
const AGENCE = 'AgenceProspect';
const LISTE = 'ListeAgences';
const APPEL = 'AppelAgent';
const SANS_REPONSE = ['pas_de_reponse', 'repondeur'];
const OUVERTS = ['enregistrement', 'a_identifier', 'identifie'];
const SEPT_JOURS = 7 * 86400000;

const maintenant = () => new Date().toISOString();
const moiDe = (user) => String(user?.email || '').toLowerCase();

// ---------------------------------------------------------------------------
// Les notes font foi
// ---------------------------------------------------------------------------

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const TEL = /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/;

/** Pure : l'email et le numéro tapés dans les notes, au format vérifié ; ce qui ressemble à un email sans en être un est signalé. */
export function lireNotes(notes) {
  const t = String(notes || '');
  const email = (t.match(EMAIL) || [])[0] || null;
  const tel = (t.match(TEL) || [])[0] || null;
  const presqueEmail = !email && /\S+@\S+/.test(t) ? (t.match(/\S+@\S+/) || [])[0] : null;
  return {
    email: email ? R.normEmail(email) : null,
    telephone: tel && R.normTel(tel) ? R.telAffiche(tel) : null,
    avertissements: [presqueEmail ? `« ${presqueEmail} » n'est pas une adresse valide` : null].filter(Boolean),
  };
}

/** Pure : ce qui a été compris, corrigé par les notes : leur email et leur numéro remplacent ceux entendus. */
export function notesFontFoi(compris, notes) {
  const n = lireNotes(notes);
  const champs = { ...(compris?.champs || {}) };
  if (n.email) champs.email = { valeur: n.email, source: 'Notes de l\'analyste', note: true };
  if (n.telephone) champs.telephone = { valeur: n.telephone, source: 'Notes de l\'analyste', note: true };
  return { ...(compris || {}), champs };
}

/** Pure : le texte qu'AK lit : la transcription, puis les notes, qui l'emportent en cas de désaccord. */
// Sans transcription (9 oct. 2026 : « Déjà appelé ? », un appel passé sans
// enregistrer), les notes sont le résumé de l'appel par l'analyste : AK le lit
// comme le seul récit de la conversation.
export const texteAAnalyser = (transcription, notes) => {
  const t = transcription ? String(transcription).trim() : '';
  const n = String(notes || '').trim();
  if (!t && n) return `Résumé de l'appel par l'analyste (l'appel n'a pas été enregistré ; ce résumé est le récit de la conversation) :\n${n}`;
  return [t || null, n ? `Notes de l'analyste (elles font foi sur la transcription : email, numéro, nom, date) :\n${n}` : null].filter(Boolean).join('\n\n');
};

/** Pure : un appel sans contenu utile (« Rien de nouveau ») : presque rien d'entendu, rien de noté. */
export const sansContenu = (transcription, notes) => String(transcription || '').trim().length < 40 && !String(notes || '').trim();

// ---------------------------------------------------------------------------
// Qui a appelé : trois candidats au plus
// ---------------------------------------------------------------------------

const MOTS_VIDES = new Set(['agence', 'agences', 'immobilier', 'immobiliere', 'immo', 'cabinet', 'groupe', 'transaction', 'transactions', 'commerce', 'commerces', 'entreprise', 'entreprises', 'conseil', 'gestion', 'monsieur', 'madame', 'real', 'estate', 'properties', 'france', 'bonjour', 'merci']);
const mots = (s) => R.norm(s).split(' ').filter((m) => m.length >= 4 && !MOTS_VIDES.has(m));

/** Pure : « aujourd'hui à 10 h 12 », « hier à 9 h 05 », « lundi à 16 h 40 ». */
export function quandDit(iso, maintenantD = new Date()) {
  const d = new Date(iso);
  const heure = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', minute: '2-digit' }).format(d).replace(':', ' h ');
  const j = R.jourDe(d);
  const auj = R.jourDe(maintenantD);
  if (j === auj) return `aujourd'hui à ${heure}`;
  if (j === R.plusJours(auj, -1)) return `hier à ${heure}`;
  return `${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long' }).format(d)} à ${heure}`;
}

// Les heures dites en lettres (« à dix heures ») : une à vingt-trois.
const HEURES_MOTS = { une: 1, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, midi: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, 'dix sept': 17, 'dix huit': 18, 'dix neuf': 19, vingt: 20, 'vingt et une': 21, 'vingt et un': 21, 'vingt deux': 22, 'vingt trois': 23 };

/**
 * Pure : l'heure et le jour de notre appel tels que dits (« vous m'avez
 * appelé à 10 h », « hier à dix heures », « ce matin »). L'heure en minutes
 * depuis minuit, ou null ; le jour : 'hier', 'aujourdhui' ou null.
 */
export function momentDit(texte) {
  const t = R.norm(String(texte || '').replace(/-/g, ' '));
  let minutes = null;
  const chiffres = t.match(/\b(\d{1,2})\s*(?:h|heures?)\s*(\d{2})?\b/);
  if (chiffres && Number(chiffres[1]) <= 23) minutes = Number(chiffres[1]) * 60 + Number(chiffres[2] || 0);
  if (minutes == null) {
    const mot = Object.keys(HEURES_MOTS).sort((x, y) => y.length - x.length).find((k) => new RegExp(`\\b${k}\\s+heures?\\b`).test(t) || (k === 'midi' && /\bmidi\b/.test(t)));
    if (mot) minutes = HEURES_MOTS[mot] * 60 + (new RegExp(`\\b${mot}\\s+heures?\\s+et\\s+demie`).test(t) ? 30 : 0);
  }
  const jour = /\bhier\b/.test(t) ? 'hier' : /\b(ce matin|cet apres midi|aujourd hui|tout a l heure|tout a l heure)\b/.test(t) ? 'aujourdhui' : null;
  return { minutes, jour };
}

const minutesParis = (iso) => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso));
  return (Number(p.find((x) => x.type === 'hour')?.value) % 24) * 60 + Number(p.find((x) => x.type === 'minute')?.value || 0);
};

/** Pure : un nom entendu dans le texte : tous ses mots qui comptent y sont (deux au moins pour une personne). */
export function entendu(nom, texteNorm, { personne = false } = {}) {
  const m = mots(nom);
  if (!m.length || (personne && m.length < 2 && m[0].length < 6)) return false;
  return m.every((x) => new RegExp(`\\b${x}\\b`).test(texteNorm));
}

/**
 * Pure : l'agence dans ce qui a été dit (19 oct. 2026, Jules : « Manon de l'agence Primo Immobilier » finissait en
 * nouveau contact). « présentée » quand la personne se présente par elle (« de l'agence Primo », « chez Primo ») :
 * elle pèse comme un nom entendu. Le nom de la ville de l'agence ne compte pas : « Lyon, comme la ville » dans une
 * adresse dictée ne désigne pas « Agence Lyon Immo ».
 */
export function agenceEntendue(nom, texteNorm, ville = null) {
  const villeMots = new Set(R.norm(ville || '').split(' ').filter(Boolean));
  const m = mots(nom).filter((x) => !villeMots.has(x));
  if (!m.length) return null;
  const t = String(texteNorm || '');
  if (!m.every((x) => new RegExp(`\\b${x}\\b`).test(t))) return null;
  const presente = new RegExp(`\\b(?:de|chez|du|d)\\s+(?:l\\s+)?(?:(?:agence|cabinet|groupe|immobiliere?)\\s+)?${m[0]}\\b`).test(t);
  return presente ? 'presentee' : 'entendue';
}

/** Pure : deux mots égaux, ou à une lettre près quand ils sont longs (« Dupond » pour « Dupont », la transcription). */
function procheDe(a, b) {
  if (a === b) return true;
  if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

/**
 * Pure : comment le nom d'une personne a été entendu (19 oct. 2026, Jules : « ça se trompe pour reconnaître qui a
 * appelé ») : 'complet' (tous ses mots, à une lettre près pour les longs), 'famille' (son nom de famille seul, cinq
 * lettres au moins), ou null.
 */
export function nomEntendu(nom, texteNorm) {
  const m = mots(nom);
  if (!m.length) return null;
  const jetons = String(texteNorm || '').split(' ').filter(Boolean);
  const vu = (x) => jetons.some((j) => procheDe(x, j));
  if (m.every(vu) && (m.length >= 2 || m[0].length >= 6)) return 'complet';
  const famille = m[m.length - 1];
  if (m.length >= 2 && famille.length >= 5 && vu(famille)) return 'famille';
  return null;
}

/**
 * Pure : les candidats, classés. Un numéro tapé dans les notes est une
 * preuve : il passe devant. Puis les appels sans réponse de l'analyste (les
 * plus récents d'abord), renforcés si le nom est aussi entendu, puis les noms
 * entendus seuls. Deux homonymes restent deux candidats, chacun avec son
 * agence et sa ville : jamais de choix automatique.
 */
export function classer({ sansReponse = [], agents = [], agences = [], texte = '', notes = '', maintenantD = new Date(), moi = null }) {
  const t = R.norm(`${texte} ${notes}`);
  const tel = lireNotes(notes).telephone ? R.normTel(lireNotes(notes).telephone) : null;
  const scores = new Map();
  const ajouter = (cle, base, points, raison) => {
    const x = scores.get(cle) || { ...base, score: 0, raisons: [] };
    x.score += points;
    if (raison && !x.raisons.includes(raison)) x.raisons.push(raison);
    scores.set(cle, x);
  };
  for (const a of agents) {
    const base = { cle: a.id, agent_id: a.id, agence_id: a.agence_id || null, nom: a.nom, agence: a.agence || null, ville: a.ville || null, telephone: (a.telephones || [])[0] || null, ne_plus_appeler: !!a.ne_plus_appeler || a.statut === 'archive' };
    if (tel && (a.telephones || []).some((x) => R.normTel(x) === tel)) ajouter(a.id, base, 100, 'numéro des notes');
    // Ce que la personne dit d'elle passe devant nos appels sans réponse (19 oct. 2026) : un nom entendu pèse plus
    // que la récence d'un appel ; le nom de famille seul, ou l'agence, un peu moins.
    const n = nomEntendu(a.nom, t);
    if (n === 'complet') ajouter(a.id, base, 60, 'nom entendu');
    else if (n === 'famille') ajouter(a.id, base, 30, 'nom de famille entendu');
    const ag = a.agence ? agenceEntendue(a.agence, t, a.ville) : null;
    if (ag === 'presentee') ajouter(a.id, base, 45, 'se présente de son agence');
    else if (ag === 'entendue') ajouter(a.id, base, 15, 'agence entendue');
  }
  // L'heure ou le jour de notre appel, s'ils ont été dits, départagent les sans-réponse ; un appel qui ne colle pas sort du lot.
  const dit = momentDit(`${texte} ${notes}`);
  const auj = R.jourDe(maintenantD);
  sansReponse.forEach((x, i) => {
    const a = agents.find((y) => y.id === x.agent_id);
    // Un appel sans fiche au carnet (une agence appelée pour la première fois) reste candidat par son agence (13 oct. 2026).
    const g = !a && x.agence_id ? agences.find((y) => y.id === x.agence_id) : null;
    if (!a && !g) return;
    const base = a
      ? { cle: a.id, agent_id: a.id, agence_id: x.agence_id || a.agence_id || null, nom: a.nom, agence: a.agence || null, ville: a.ville || null, telephone: (a.telephones || [])[0] || null, ne_plus_appeler: !!a.ne_plus_appeler || a.statut === 'archive' }
      : { cle: g.carnet_id || `ag:${g.id}`, agent_id: g.carnet_id || null, agence_id: g.id, nom: g.monday_connu?.nom || x.agent || null, agence: g.nom, ville: g.ville || null, telephone: x.numero || g.telephone || null, ne_plus_appeler: !!g.ne_plus_appeler };
    // La récence seule ne fait pas « Probablement » : elle départage, elle ne désigne pas.
    let points = 25 - i;
    let raison = `appelé ${quandDit(x.le, maintenantD)}${x.par && moi && String(x.par).toLowerCase() !== String(moi).toLowerCase() ? ` par ${prenomDe(x.par)}` : ''}`;
    if (dit.minutes != null) {
      const ecart = Math.abs(minutesParis(x.le) - dit.minutes);
      if (ecart <= 60) { points += 30; raison += ', l\'heure dite'; } else points -= 60;
    }
    if (dit.jour) {
      const j = R.jourDe(new Date(x.le));
      const attendu = dit.jour === 'hier' ? R.plusJours(auj, -1) : auj;
      if (j === attendu) points += 10; else points -= 30;
    }
    ajouter(base.cle, base, points, raison);
  });
  for (const g of agences) {
    if (g.carnet_id && scores.has(g.carnet_id)) continue;
    const base = { cle: g.carnet_id || `ag:${g.id}`, agent_id: g.carnet_id || null, agence_id: g.id, nom: g.monday_connu?.nom || null, agence: g.nom, ville: g.ville || null, telephone: g.telephone || null, ne_plus_appeler: !!g.ne_plus_appeler };
    if (tel && [g.telephone, ...(g.agents || []).map((x) => x.telephone)].some((x) => R.normTel(x) === tel)) ajouter(base.cle, base, 100, 'numéro des notes');
    else {
      const ag = agenceEntendue(g.nom, t, g.ville);
      if (ag === 'presentee') ajouter(base.cle, base, 45, 'se présente de son agence');
      else if (ag === 'entendue') ajouter(base.cle, base, 15, 'agence entendue');
    }
  }
  // Un candidat sans rien pour lui (un appel qui ne colle pas à l'heure dite) ne se propose pas.
  const t3 = [...scores.values()].filter((x) => x.score > 0).sort((x, y) => y.score - x.score).slice(0, 3);
  // « Probablement » seulement s'il se détache : sinon « Peut-être », et l'analyste choisit.
  return t3.map((x, i) => ({ ...x, raison: x.raisons.join(', '), probable: i === 0 && x.score >= 30 && (!t3[1] || x.score - t3[1].score >= 10) }));
}

/** Les candidats d'un rappel, lus dans la base. */
// ---------------------------------------------------------------------------
// La note vocale : on ne devine plus (21 oct. 2026, Jules)
// ---------------------------------------------------------------------------
// « Il ne faut pas que ça devine » : après l'appel, l'analyste dit en une quinzaine de secondes qui c'était et ce
// qu'il faut faire. La note fait foi : l'IA n'en tire que ce qui est dit (nom, agence, ville, numéro, email), puis
// on cherche ce contact dans le carnet, à l'identique. Trouvé une seule fois : l'appel est identifié et l'analyse
// part, la note en tête. Sinon : les fiches qui correspondent à la note, et un nouveau contact déjà rempli.

const SCHEMA_NOTE = {
  type: 'object',
  properties: {
    nom: { type: 'string', description: "le nom de la personne qui a appelé, tel que dit (prénom, nom, ou les deux) ; vide s'il n'est pas dit" },
    agence: { type: 'string', description: "son agence ou sa société, telle que dite ; vide si non dite" },
    ville: { type: 'string', description: 'la ville dite, vide sinon' },
    telephone: { type: 'string', description: 'un numéro dit, vide sinon' },
    email: { type: 'string', description: 'un email dit (épelé : « lyon arobase agence point com » → lyon@agence.com), vide sinon' },
  },
  required: ['nom', 'agence', 'ville', 'telephone', 'email'],
};

/** Ce que la note dit de la personne : l'IA lit la note seule, rien d'autre ; le numéro et l'email tapés l'emportent. */
export async function lireNote(note) {
  const tape = lireNotes(note);
  let lu = {};
  try {
    const { invokeLLM } = await import('../llm.js');
    lu = await invokeLLM({
      prompt: `Un analyste immobilier vient de raccrocher et dicte une note sur l'appel. Relève UNIQUEMENT ce que la note dit de la personne qui a appelé : son nom, son agence, sa ville, un numéro, un email. N'invente rien, ne complète rien : un champ non dit reste vide.

La note :
${String(note || '').slice(0, 2000)}`,
      response_json_schema: SCHEMA_NOTE, max_tokens: 400,
    }) || {};
  } catch { lu = {}; }
  const propre = (v) => String(v || '').trim() || null;
  return { nom: propre(lu.nom), agence: propre(lu.agence), ville: propre(lu.ville), telephone: tape.telephone || propre(lu.telephone), email: tape.email || propre(lu.email) };
}

// Les traits d'union séparent les mots : « Roche-Baron » au carnet, « Roche Baron » dicté (21 oct. 2026).
const motsDe = (s) => R.norm(s).replace(/-/g, ' ').split(' ').filter((m) => m.length >= 3 && !MOTS_VIDES.has(m));
/** Pure : la distance d'édition entre deux mots (lettres ajoutées, retirées ou changées). */
const distance = R.distanceEdition;
const colle = (s) => R.norm(s).replace(/[^a-z]/g, '');

/**
 * Pure : le nom dit désigne-t-il la fiche ? Tous les mots dits y sont (à une lettre près pour les longs), ou le nom
 * entier, collé, est le même à une ou deux lettres près : « Louis de la Roche-Baron » dicté, « Louis de LARROCHE
 * BARON » dans Monday (21 oct. 2026). Le nom de famille seul se compare aussi à la fiche sans son prénom.
 */
function ditDans(dit, nomFiche) {
  const a = motsDe(dit);
  const b = motsDe(nomFiche);
  if (a.length > 0 && b.length > 0 && a.every((x) => b.some((y) => procheDe(x, y)))) return true;
  const x = colle(dit);
  if (x.length < 8) return false;
  const tolere = Math.max(1, Math.floor(x.length / 8));
  const sansPrenom = R.norm(nomFiche).split(' ').slice(1).join(' ');
  const entier = colle(nomFiche);
  // Le nom de famille seul (« Roche Baron ») contre la fin du nom de la fiche, à la même longueur près.
  const fins = [x.length - 1, x.length, x.length + 1].filter((n) => n > 0 && n <= entier.length).map((n) => entier.slice(-n));
  return [entier, colle(sansPrenom), ...fins].some((y) => y.length >= 6 && distance(x, y) <= tolere);
}

/**
 * Pure : la personne de la note, cherchée dans le carnet sans rien deviner. Rend `{ agent_id }` quand une seule fiche
 * correspond, sinon `{ candidats, nouveau }` : les fiches qui correspondent à ce qui est dit (cinq au plus), et un
 * nouveau contact rempli avec la note (rattaché à l'agence si elle est connue).
 */
export function trouverDepuisNote(qui, { agents = [], agences = [] } = {}) {
  const tel = qui?.telephone ? R.normTel(qui.telephone) : null;
  const mail = qui?.email ? R.normEmail(qui.email) : null;
  const fiche = (a, raison) => ({ cle: a.id, agent_id: a.id, agence_id: a.agence_id || null, nom: a.nom, agence: a.agence || null, ville: a.ville || null, telephone: (a.telephones || [])[0] || null, raison, probable: false });
  const parCle = agents.filter((a) => (tel && (a.telephones || []).some((t) => R.normTel(t) === tel)) || (mail && (a.emails || []).some((e) => R.normEmail(e) === mail)));
  if (parCle.length === 1) return { agent_id: parCle[0].id, raison: tel && (parCle[0].telephones || []).some((t) => R.normTel(t) === tel) ? 'numéro de la note' : 'email de la note' };
  const agenceOk = (nomAgence) => !!qui?.agence && (ditDans(qui.agence, nomAgence) || ditDans(nomAgence, qui.agence));
  const villeOk = (v) => !qui?.ville || !v || ditDans(qui.ville, v);
  const nomOk = (n) => !!qui?.nom && ditDans(qui.nom, n);
  let lot = agents.filter((a) => nomOk(a.nom) && (qui.agence ? agenceOk(a.agence) : true) && villeOk(a.ville));
  if (lot.length === 1) return { agent_id: lot[0].id, raison: qui.agence ? 'nom et agence de la note' : 'nom de la note' };
  if (!lot.length) lot = agents.filter((a) => (qui?.nom && nomOk(a.nom)) || (qui?.agence && agenceOk(a.agence) && villeOk(a.ville)));
  const agence = qui?.agence ? agences.filter((g) => agenceOk(g.nom) && villeOk(g.ville)) : [];
  return {
    candidats: lot.slice(0, 5).map((a) => fiche(a, nomOk(a.nom) ? (agenceOk(a.agence) ? 'nom et agence de la note' : 'nom de la note') : 'agence de la note')),
    nouveau: { nom: qui?.nom || '', agence: agence[0]?.nom || qui?.agence || '', agence_id: agence.length === 1 ? agence[0].id : null, ville: qui?.ville || agence[0]?.ville || '', telephone: qui?.telephone || '', email: qui?.email || '' },
  };
}

/**
 * Pure : la personne de la note dans le tableau Monday « Agent immobilier » (21 oct. 2026, Jules : « il est dans
 * Monday, je ne vais pas créer un contact »). Le numéro ou l'email d'abord, puis le nom (avec l'agence si elle est
 * dite). Rend `{ ligne }` si une seule ligne correspond, sinon `{ lignes }` (cinq au plus).
 */
export function trouverDansMonday(qui, lignes = []) {
  const tel = qui?.telephone ? R.normTel(qui.telephone) : null;
  const mail = qui?.email ? R.normEmail(qui.email) : null;
  const parCle = lignes.filter((l) => (tel && String(l.telephone || '').split(/[,;/]/).some((t) => R.normTel(t) === tel)) || (mail && (l.emails || []).includes(mail)));
  if (parCle.length === 1) return { ligne: parCle[0] };
  if (!qui?.nom) return { lignes: [] };
  const nomOk = (l) => ditDans(qui.nom, nomMonday(l));
  const agenceOk = (l) => !qui.agence || !l.entreprise || ditDans(qui.agence, l.entreprise) || ditDans(l.entreprise, qui.agence);
  const villeOk = (l) => !qui.ville || !l.ville || ditDans(qui.ville, l.ville);
  const lot = lignes.filter((l) => nomOk(l) && agenceOk(l) && villeOk(l));
  return lot.length === 1 ? { ligne: lot[0] } : { lignes: lot.slice(0, 5) };
}

/** Pure : le nom d'une ligne Monday, le prénom devant s'il n'y est pas déjà. */
export const nomMonday = (l) => (l?.prenom && !R.norm(l.nom).includes(R.norm(l.prenom)) ? `${l.prenom} ${l.nom || ''}`.trim() : l?.nom || l?.entreprise || 'Agent');

/** La fiche locale d'une ligne Monday : reprise (par la ligne, le numéro ou l'email), sinon créée depuis Monday. */
async function ficheDeMonday(l) {
  const tels = String(l.telephone || '').split(/[,;/]/).map(R.normTel).filter(Boolean);
  const existante = Records.list('AgentImmo').find((a) => !a.essai && (a.monday_ligne_id === l.id
    || (a.telephones || []).some((t) => tels.includes(R.normTel(t)))
    || (a.emails || []).some((e) => (l.emails || []).includes(R.normEmail(e)))));
  if (existante) {
    if (!existante.monday_ligne_id) Records.update('AgentImmo', existante.id, { monday_ligne_id: l.id });
    return existante.id;
  }
  const C = await import('./carnet.js');
  const f = Records.create('AgentImmo', { ...C.ficheDuCandidat({ nom: nomMonday(l), agence: l.entreprise || null, ville: l.ville || null, telephone: tels[0] || null, email: (l.emails || [])[0] || null, source: 'Twenty CRM' }), monday_ligne_id: l.id });
  C.journal(f.id, { type: 'note', texte: 'Repris de Twenty CRM (Agent immobilier), depuis un rappel', par: null });
  return f.id;
}

/**
 * La personne dite dans le chat de l'assistant, cherchée dans Twenty CRM (24 nov. 2026, Jules : « Arthur Durançon, c'est
 * bien marqué dans le CRM ») : le nom à l'orthographe près, l'agence et la ville si elles sont dites, ou le numéro.
 * Rend `{ ligne }` (une seule) ou `{ lignes }` (cinq au plus), avec le nom, l'agence et la ville de chacune.
 */
export async function chercherDansTwenty(qui) {
  const m = trouverDansMonday(qui, await lignesMonday());
  const vue = (l) => ({ ligne_twenty_id: l.id, nom: nomMonday(l), agence: l.entreprise || null, ville: l.ville || null, telephone: String(l.telephone || '').split(/[,;/]/)[0] || null });
  return m.ligne ? { ligne: vue(m.ligne) } : { lignes: (m.lignes || []).map(vue) };
}

/** Les lignes Monday des agents, si Monday est branché ; une liste vide sinon (jamais d'erreur). */
async function lignesMonday() {
  try {
    const MA = await import('./monday-agents.js');
    if (!(await MA.mondayAgentsBranche())) return [];
    return await MA.lignes();
  } catch { return []; }
}

/** Le carnet où chercher qui a appelé : la liste fictive en essai, sinon les agents et les agences des listes réelles. */
function annuaireDe(rappel) {
  if (rappel.essai) {
    // Sans ville : « Essai » n'en est pas une, et la retirer des mots du nom effaçait « Agence Essai Commerces » (21 oct. 2026).
    const agencesEssai = Records.list(AGENCE).filter((g) => g.liste_id === rappel.essai_liste_id).map((g) => ({ ...g, ville: null }));
    const agentsEssai = agencesEssai.filter((g) => g.carnet_id).map((g) => Records.get('AgentImmo', g.carnet_id)).filter(Boolean)
      .map((a) => ({ ...a, agence_id: agencesEssai.find((g) => g.carnet_id === a.id)?.id || null }));
    return { agents: agentsEssai, agences: agencesEssai };
  }
  const listes = new Map(Records.list(LISTE).filter((l) => !l.essai).map((l) => [l.id, l]));
  const agencesTout = Records.list(AGENCE).filter((g) => (g.liste_id ? listes.has(g.liste_id) : g.hors_liste));
  const parCarnet = new Map(agencesTout.filter((g) => g.carnet_id).map((g) => [g.carnet_id, g]));
  const agents = Records.list('AgentImmo').filter((a) => !a.essai).map((a) => {
    const g = parCarnet.get(a.id);
    return { ...a, agence_id: g?.id || null, agence: a.agence || g?.nom || null, ville: a.ville || (g ? villeDeLAgence(g, listes.get(g.liste_id)) : null) };
  });
  return { agents, agences: agencesTout.map((g) => ({ ...g, ville: villeDeLAgence(g, listes.get(g.liste_id)) })) };
}

function candidatsDe(rappel, maintenantD = new Date()) {
  if (rappel.essai) {
    const { agents: agentsEssai, agences: agencesEssai } = annuaireDe(rappel);
    return classer({ sansReponse: [], agents: agentsEssai, agences: agencesEssai.filter((g) => !g.carnet_id), texte: rappel.transcription || '', notes: rappel.notes || '', maintenantD, moi: rappel.par });
  }
  const listes = new Map(Records.list(LISTE).filter((l) => !l.essai).map((l) => [l.id, l]));
  const agencesTout = Records.list(AGENCE).filter((g) => (g.liste_id ? listes.has(g.liste_id) : g.hors_liste));
  const parCarnet = new Map(agencesTout.filter((g) => g.carnet_id).map((g) => [g.carnet_id, g]));
  const agents = Records.list('AgentImmo').filter((a) => !a.essai).map((a) => {
    const g = parCarnet.get(a.id);
    return { ...a, agence_id: g?.id || null, agence: a.agence || g?.nom || null, ville: a.ville || (g ? villeDeLAgence(g, listes.get(g.liste_id)) : null) };
  });
  // Les appels manqués de toute l'équipe (19 oct. 2026, Jules) : l'agence rappelle souvent quelqu'un d'autre que celui qui l'a appelée.
  const depuis = new Date(maintenantD.getTime() - SEPT_JOURS).toISOString();
  const sansReponse = Records.list(APPEL)
    .filter((x) => SANS_REPONSE.includes(x.issue) && !x.essai && String(x.le) >= depuis)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))
    .filter((x, i, t) => t.findIndex((y) => y.agent_id === x.agent_id) === i);
  const agences = agencesTout.map((g) => ({ ...g, ville: villeDeLAgence(g, listes.get(g.liste_id)) }));
  return classer({ sansReponse, agents, agences, texte: rappel.transcription || '', notes: rappel.notes || '', maintenantD, moi: rappel.par });
}

/** Chercher l'agent : les 4 derniers chiffres de son numéro, son nom, ou son agence. */
export function chercher(q, { max = 8, essaiListeId = null } = {}) {
  const brut = String(q || '').trim();
  if (essaiListeId) return chercherEssai(brut, essaiListeId, max);
  const chiffres = brut.replace(/\D/g, '');
  const t = R.norm(brut);
  if (chiffres.length < 4 && t.length < 2) return [];
  const finit = (x) => chiffres.length >= 4 && R.normTel(x || '').endsWith(chiffres.slice(-Math.min(chiffres.length, 10)));
  // Plusieurs mots (« Valoris immobilier ») : chacun doit s'y trouver, les mots du métier (« immobilier », « agence ») ne comptent pas (13 oct. 2026).
  const voulus = t.split(' ').filter((m) => m.length >= 2 && !MOTS_VIDES.has(m));
  const contient = (...xs) => { const h = R.norm(xs.filter(Boolean).join(' ')); return (voulus.length ? voulus : [t]).every((m) => h.includes(m)); };
  const listes = new Map(Records.list(LISTE).filter((l) => !l.essai).map((l) => [l.id, l]));
  const out = [];
  const vus = new Set();
  for (const a of Records.list('AgentImmo')) {
    if (a.essai) continue;
    if ((a.telephones || []).some(finit) || (!chiffres.length && t.length >= 2 && contient(a.nom, a.agence))) {
      out.push({ cle: a.id, agent_id: a.id, agence_id: null, nom: a.nom, agence: a.agence || null, ville: a.ville || null, telephone: (a.telephones || [])[0] || null, ne_plus_appeler: !!a.ne_plus_appeler || a.statut === 'archive' });
      vus.add(a.id);
    }
  }
  for (const g of Records.list(AGENCE)) {
    if (!(g.liste_id ? listes.has(g.liste_id) : g.hors_liste) || (g.carnet_id && vus.has(g.carnet_id))) continue;
    if ([g.telephone, ...(g.agents || []).map((x) => x.telephone)].some(finit) || (!chiffres.length && t.length >= 2 && contient(g.nom, g.monday_connu?.nom))) {
      out.push({ cle: g.carnet_id || `ag:${g.id}`, agent_id: g.carnet_id || null, agence_id: g.id, nom: g.monday_connu?.nom || null, agence: g.nom, ville: villeDeLAgence(g, listes.get(g.liste_id)), telephone: g.telephone || null, ne_plus_appeler: !!g.ne_plus_appeler });
    }
    if (out.length >= max * 3) break;
  }
  return out.slice(0, max);
}

/** En essai : les agences de la liste fictive (et leurs fiches), rien du carnet réel. Sans texte : toutes. */
function chercherEssai(brut, listeId, max) {
  const t = R.norm(brut);
  const chiffres = brut.replace(/\D/g, '');
  return Records.list(AGENCE).filter((g) => g.liste_id === listeId)
    .map((g) => ({ g, f: g.carnet_id ? Records.get('AgentImmo', g.carnet_id) : null }))
    .filter(({ g, f }) => !t || (chiffres.length >= 4 ? [g.telephone, ...(f?.telephones || [])].some((x) => R.normTel(x || '').endsWith(chiffres.slice(-4))) : R.norm(`${g.nom} ${f?.nom || ''} ${(g.gerants || []).map((x) => x.nom).join(' ')}`).includes(t)))
    .slice(0, max)
    .map(({ g, f }) => ({ cle: f?.id || `ag:${g.id}`, agent_id: f?.id || null, agence_id: g.id, nom: f?.nom || g.gerants?.[0]?.nom || null, agence: g.nom, ville: 'Essai', telephone: g.telephone || null, ne_plus_appeler: false }));
}

/**
 * Les appels déjà faits par l'équipe (13 oct. 2026, Jules : « une recherche
 * d'appel qu'on a fait déjà ») : les trente derniers jours, le plus récent
 * d'abord, un par agent ou agence, avec qui a appelé, quand et l'issue. Une
 * recherche par nom (agent, agence, ville) ou par les derniers chiffres du
 * numéro. Un clic identifie celui qui rappelle.
 */
export function appelsFaits(q = '', { maintenantD = new Date(), max = 12 } = {}) {
  const brut = String(q || '').trim();
  const chiffres = brut.replace(/\D/g, '');
  const voulus = R.norm(brut).split(' ').filter((m) => m.length >= 2 && !MOTS_VIDES.has(m));
  const depuis = new Date(maintenantD.getTime() - 30 * 86400000).toISOString();
  const listes = new Map(Records.list(LISTE).map((l) => [l.id, l]));
  const vus = new Set();
  const out = [];
  const appels = Records.list(APPEL).filter((x) => !x.essai && String(x.le) >= depuis && !['remplace', 'abandonne'].includes(x.etat) && x.source !== 'rappel' && !x.rappel_entrant)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)));
  for (const x of appels) {
    const cle = x.agent_id || `ag:${x.agence_id}`;
    if (vus.has(cle)) continue;
    const a = x.agent_id ? Records.get('AgentImmo', x.agent_id) : null;
    const g = x.agence_id ? Records.get(AGENCE, x.agence_id) : null;
    if (!a && !g) continue;
    const ville = a?.ville || villeDeLAgence(g, g?.liste_id ? listes.get(g.liste_id) : null);
    const nom = a?.nom || x.agent || g?.monday_connu?.nom || null;
    const agence = a?.agence || g?.nom || null;
    const tels = [x.numero, ...(a?.telephones || []), g?.telephone].filter(Boolean);
    const ok = chiffres.length >= 4 ? tels.some((t) => R.normTel(t).endsWith(chiffres.slice(-10)))
      : !voulus.length || voulus.every((m) => R.norm(`${nom || ''} ${agence || ''} ${ville || ''}`).includes(m));
    if (!ok) continue;
    vus.add(cle);
    out.push({
      cle: a?.id || g?.carnet_id || `ag:${g.id}`, agent_id: a?.id || g?.carnet_id || null, agence_id: g?.id || null,
      nom, agence, ville, telephone: x.numero || tels[0] || null, ne_plus_appeler: !!a?.ne_plus_appeler || a?.statut === 'archive' || !!g?.ne_plus_appeler,
      raison: [`appelé par ${prenomDe(x.par) || 'l\'équipe'} ${quandDit(x.le, maintenantD)}`, R.ISSUES[x.issue] ? R.ISSUES[x.issue].toLowerCase() : null].filter(Boolean).join(' · '),
    });
    if (out.length >= max) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Le rappel, de l'enregistrement à la validation
// ---------------------------------------------------------------------------

/** Ce que l'écran reçoit d'un rappel : sans la transcription brute quand il est fini. */
function vue(r) {
  if (!r) return null;
  const agent = r.agent_id ? Records.get('AgentImmo', r.agent_id) : null;
  const agence = r.agence_id ? Records.get(AGENCE, r.agence_id) : null;
  return {
    id: r.id, etat: r.etat, sens: sensDe(r.sens), essai: !!r.essai, debut: r.debut, fin: r.fin || null, duree_s: r.duree_s || null,
    notes: r.notes || '', notes_analysees: r.notes_analysees ?? null, transcription: r.transcription || null, transcription_echec: r.transcription_echec || null,
    candidats: r.candidats || [], appel_id: r.appel_id || null, rien_de_nouveau: !!r.rien_de_nouveau, remplace_par: r.remplace_par || null,
    // La note vocale (21 oct. 2026) : ce qu'elle dit, ce qu'on en a lu, et le contact qu'elle remplit si personne ne correspond.
    note_vocale: r.note_vocale || null, qui_note: r.qui_note || null, nouveau_propose: r.nouveau_propose || null, identifie_par: r.identifie_par || null,
    agent: agent ? { id: agent.id, nom: agent.nom, agence: agent.agence || agence?.nom || null, telephone: (agent.telephones || [])[0] || null } : null,
    agence: agence ? { id: agence.id, nom: agence.nom } : null,
    avertissements: r.avertissements || [],
    notes_avertissements: lireNotes(r.notes).avertissements,
    // L'appel à valider, pour reprendre l'écran d'actions là où on l'avait laissé.
    appel: appelAValider(r, agence),
  };
}

function appelAValider(r, agence) {
  const a = r.appel_id ? Records.get(APPEL, r.appel_id) : null;
  if (!a || a.etat !== 'a_valider') return null;
  return { id: a.id, agent_id: a.agent_id, agence: agence?.nom || a.agent, issue: a.issue, issue_tapee: a.issue_tapee || a.issue, issue_deduite: true, resume: a.resume, compris: a.compris, propositions: a.propositions || [], biens: a.biens || [], citations: a.citations || null, rappel_entrant: true };
}

/**
 * Qui a parlé à qui (19 oct. 2026, Jules : « la différence entre rappel et appel rapide, c'est qui appelle ; ça doit
 * toujours donner la même chose »). entrant : l'agent rappelle ; sortant : l'appel rapide, on l'appelle pour un
 * dossier ou un point ; raconte : on raconte à Haka ce qu'il a dit, sans l'avoir eu au téléphone. Le reste du
 * chemin est le même : identifier l'agent, analyser, cocher les actions, valider (fiche agent, Monday, Intelligence).
 */
export const SENS = ['entrant', 'sortant', 'raconte'];
export const LIBELLE_SENS = { entrant: 'Rappel entrant', sortant: 'Appel rapide', raconte: 'Échange raconté' };
const sensDe = (x) => (SENS.includes(x) ? x : 'entrant');

export function ouvrir(user, { sens = 'entrant', notes = '' } = {}) {
  const r = Records.create(ENTITE, { par: moiDe(user), debut: maintenant(), etat: 'enregistrement', notes: String(notes || '').slice(0, 4000), sens: sensDe(sens) });
  return { ok: true, rappel: vue(r) };
}

/**
 * Un rappel ou un appel rapide pour s'entraîner (19 oct. 2026, Jules : « un mode pour tester sans passer d'appel
 * réel ») : la liste fictive du mode Essai (quatre agences), remise à zéro ; on cherche, on identifie et on crée des
 * contacts dans cette liste seulement, et la validation ne touche ni Monday, ni les mails, ni le carnet réel.
 */
export async function ouvrirEssaiRappel(user, { sens = 'entrant' } = {}) {
  const MA = await import('./mode-appel.js');
  MA.ouvrirEssai(user);
  const moi = moiDe(user);
  const liste = Records.list(LISTE).find((x) => x.essai && (x.essai_par || null) === moi);
  const r = Records.create(ENTITE, { par: moi, debut: maintenant(), etat: 'enregistrement', notes: '', sens: sensDe(sens), essai: true, essai_liste_id: liste?.id || null });
  return { ok: true, rappel: vue(r) };
}

/** Raconter à Haka ce qu'a dit un agent : le récit tient lieu d'appel, et la suite est celle d'un rappel. */
export async function raconter(texte, user) {
  const t = String(texte || '').trim();
  if (t.length < 10) return { ok: false, error: 'Racontez ce que l\'agent a dit, en une ou deux phrases au moins.' };
  const { rappel } = ouvrir(user, { sens: 'raconte', notes: t });
  return finir(rappel.id, { morceaux: [], audios: [], notes: t, duree_s: null }, user);
}

export function lire(id, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user)) return { ok: false, error: 'Rappel introuvable.' };
  return { ok: true, rappel: vue(reconcilier(r)) };
}

/** Un rappel dont l'appel a été validé (ailleurs, ou avant une coupure) est fini. */
function reconcilier(r) {
  if (!OUVERTS.includes(r.etat) || !r.appel_id) return r;
  const a = Records.get(APPEL, r.appel_id);
  if (a?.etat === 'valide') return Records.update(ENTITE, r.id, { etat: 'valide', transcription: null, termine_le: maintenant() });
  return r;
}

/** Les rappels de l'analyste pas encore terminés : le bandeau « Rappel à terminer ». */
export function enCours(user) {
  const moi = moiDe(user);
  return Records.list(ENTITE).filter((r) => r.par === moi && OUVERTS.includes(r.etat)).map(reconcilier).filter((r) => OUVERTS.includes(r.etat))
    .sort((x, y) => String(y.debut).localeCompare(String(x.debut)))
    .map((r) => ({ id: r.id, etat: r.etat, debut: r.debut, agent: r.agent_id ? Records.get('AgentImmo', r.agent_id)?.nom || null : null }));
}

export function noter(id, notes, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !OUVERTS.includes(r.etat)) return { ok: false, error: 'Rappel introuvable.' };
  const n = String(notes || '').slice(0, 4000);
  const r2 = Records.update(ENTITE, id, { notes: n, candidats: r.etat === 'a_identifier' ? candidatsDe({ ...r, notes: n }) : r.candidats });
  return { ok: true, rappel: vue(r2) };
}

/**
 * Stop : la transcription se termine (les morceaux déjà transcrits pendant
 * l'appel, et ceux qui ne l'étaient pas encore), puis les candidats.
 */
export async function finir(id, { morceaux = [], audios = [], notes = null, duree_s = null, note_vocale = null }, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user)) return { ok: false, error: 'Rappel introuvable.' };
  let k = 0;
  const textes = [];
  let echec = null;
  const { transcrire } = await import('./appel.js');
  for (const m of morceaux) {
    if (typeof m === 'string') { textes.push(m); continue; }
    const b = audios[k++];
    if (b) { try { textes.push(await transcrire(b)); } catch (e) { echec = String(e?.message || e).slice(0, 200); } }
  }
  const transcription = textes.filter(Boolean).join('\n').trim() || null;
  // La note vocale passe en tête des notes : elles font foi sur la transcription, pour l'identité comme pour les actions.
  const note = note_vocale ? String(note_vocale).trim().slice(0, 2000) : null;
  const notesSaisies = notes != null ? String(notes) : r.notes || '';
  const base = { ...r, transcription, notes: (note ? [note, notesSaisies].filter((x) => String(x || '').trim()).join('\n') : notesSaisies).slice(0, 4000) };
  // Identifié pendant l'appel (ou choisi avant, pour un appel rapide) : il le reste, l'analyse peut suivre.
  const deja = r.etat === 'identifie' && r.agent_id;
  if (note && !deja) {
    const qui = await lireNote(note);
    let t = trouverDepuisNote(qui, annuaireDe(r));
    // En essai (21 oct. 2026, Jules : « à chaque fois ça crée le contact ») : la liste fictive ne connaît personne.
    // On lit aussi le vrai carnet et Monday, sans rien y toucher ; la personne trouvée devient une copie d'essai.
    const copieEssai = async (c, raison) => {
      const ident = await identifier(id, { nouveau: { nom: c.nom, agence: c.agence || '', ville: c.ville || '', telephone: c.telephone || '', email: c.email || '' } }, user);
      return ident.ok ? { agent_id: ident.rappel?.agent?.id || Records.get(ENTITE, id)?.agent_id, raison, deja_identifie: true } : t;
    };
    if (!t.agent_id && r.essai) {
      const reel = trouverDepuisNote(qui, annuaireDe({ ...r, essai: false }));
      const a = reel.agent_id ? Records.get('AgentImmo', reel.agent_id) : null;
      if (a) t = await copieEssai({ nom: a.nom, agence: a.agence, ville: a.ville, telephone: (a.telephones || [])[0], email: (a.emails || [])[0] }, 'carnet (copie d\'essai)');
    }
    // Personne d'unique au carnet : on cherche dans Monday avant de proposer de créer quoi que ce soit.
    if (!t.agent_id) {
      const m = trouverDansMonday(qui, await lignesMonday());
      if (m.ligne) {
        t = r.essai
          ? await copieEssai({ nom: nomMonday(m.ligne), agence: m.ligne.entreprise, ville: m.ligne.ville, telephone: String(m.ligne.telephone || '').split(/[,;/]/)[0], email: (m.ligne.emails || [])[0] }, 'Twenty CRM (copie d\'essai)')
          : { agent_id: await ficheDeMonday(m.ligne), raison: 'fiche Twenty CRM' };
      } else if (m.lignes?.length) {
        const deMonday = m.lignes.map((l) => ({ cle: `monday:${l.id}`, agent_id: null, agence_id: null, monday_ligne_id: l.id, nom: nomMonday(l), agence: l.entreprise || null, ville: l.ville || null, telephone: l.telephone || null, raison: 'Twenty CRM', probable: false }));
        t = { ...t, candidats: [...(t.candidats || []), ...deMonday.filter((x) => !(t.candidats || []).some((c) => c.nom === x.nom && c.agence === x.agence))].slice(0, 5) };
      }
    }
    Records.update(ENTITE, id, { fin: maintenant(), duree_s, transcription, transcription_echec: echec, notes: base.notes, note_vocale: note, qui_note: qui });
    if (t.agent_id && t.deja_identifie) return { ok: true, rappel: vue(Records.update(ENTITE, id, { identifie_par: t.raison })) };
    if (t.agent_id) {
      const ident = await identifier(id, { agent_id: t.agent_id }, user);
      if (ident.ok) return { ...ident, rappel: vue(Records.update(ENTITE, id, { identifie_par: t.raison })) };
    }
    const r3 = Records.update(ENTITE, id, { etat: 'a_identifier', candidats: t.candidats || [], nouveau_propose: t.nouveau || null });
    return { ok: true, rappel: vue(r3) };
  }
  const r2 = Records.update(ENTITE, id, {
    etat: deja ? 'identifie' : 'a_identifier', fin: maintenant(), duree_s, transcription, transcription_echec: echec,
    notes: base.notes, candidats: deja ? r.candidats || [] : candidatsDe(base),
  });
  return { ok: true, rappel: vue(r2) };
}

/** L'agence d'un agent du carnet, ou une ligne hors des listes de villes pour pouvoir l'appeler. */
async function agenceDe(agentId) {
  const g = Records.list(AGENCE).filter((x) => x.carnet_id === agentId).sort((x, y) => (x.liste_id ? 0 : 1) - (y.liste_id ? 0 : 1))[0];
  if (g) return g;
  const f = Records.get('AgentImmo', agentId);
  return Records.create(AGENCE, { liste_id: null, hors_liste: true, nom: f.agence || f.nom, telephone: (f.telephones || [])[0] || null, email: (f.emails || [])[0] || null, ville: f.ville || null, carnet_id: f.id, sources: ['Carnet'], cree_pour: 'rappel', cree_le: maintenant() });
}

/**
 * L'agent est confirmé (un candidat, une recherche, ou un nouveau contact).
 * Avertissements : « Ne plus appeler » en rouge, et la relance qu'un collègue
 * avait prise, libérée : le rappel est prioritaire.
 */
export async function identifier(id, { agent_id = null, agence_id = null, nouveau = null, monday_ligne_id = null }, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !OUVERTS.includes(r.etat)) return { ok: false, error: 'Rappel introuvable.' };
  let agentId = agent_id;
  // Une ligne Monday choisie parmi celles de la note : sa fiche locale, reprise ou créée depuis Monday.
  if (!agentId && monday_ligne_id) {
    const l = (await lignesMonday()).find((x) => String(x.id) === String(monday_ligne_id));
    if (!l) return { ok: false, error: 'Cette ligne Twenty CRM est introuvable.' };
    // En essai, la ligne Monday choisie devient une copie d'essai : rien de réel n'est touché.
    if (r.essai) return identifier(id, { nouveau: { nom: nomMonday(l), agence: l.entreprise || '', ville: l.ville || '', telephone: String(l.telephone || '').split(/[,;/]/)[0] || '', email: (l.emails || [])[0] || '' } }, user);
    agentId = await ficheDeMonday(l);
  }
  let agence = agence_id ? Records.get(AGENCE, agence_id) : null;
  if (nouveau && r.essai) {
    // En essai : le contact et son agence naissent dans la liste fictive, jamais dans le carnet réel.
    const nom = String(nouveau.nom || '').trim();
    if (!nom) return { ok: false, error: 'Le nom du contact manque.' };
    const g = nouveau.agence_id ? Records.get(AGENCE, nouveau.agence_id) : Records.create(AGENCE, { liste_id: r.essai_liste_id, nom: String(nouveau.agence || '').trim() || nom, telephone: nouveau.telephone || null, email: nouveau.email || null, gerants: [], sources: ['Essai'], agents: [], cree_le: maintenant() });
    const fiche = Records.create('AgentImmo', { essai: true, nom, agence: g.nom, ville: 'Essai', telephones: [nouveau.telephone].filter(Boolean), emails: [nouveau.email].filter(Boolean), statut: 'nouveau', tentatives: 0, secteurs: [], journal: [], source: 'Mode essai', cree_le: maintenant() });
    if (!g.carnet_id) Records.update(AGENCE, g.id, { carnet_id: fiche.id });
    agentId = fiche.id;
    agence = Records.get(AGENCE, g.id);
  } else if (nouveau) {
    const nom = String(nouveau.nom || '').trim();
    if (!nom) return { ok: false, error: 'Le nom du contact manque.' };
    const g = nouveau.agence_id ? Records.get(AGENCE, nouveau.agence_id) : null;
    const notes = lireNotes(r.notes);
    const C = await import('./carnet.js');
    const c = { nom, agence: g?.nom || String(nouveau.agence || '').trim() || null, ville: nouveau.ville || g?.ville || null, telephone: nouveau.telephone || notes.telephone || null, email: nouveau.email || notes.email || null, source: 'Rappel entrant' };
    // Une fiche qui existe déjà (même numéro, même email, même nom dans la même agence) est reprise, jamais doublée.
    const connu = R.clesDe(c).length ? R.dejaConnu(R.indexer(C.agents()), c) : null;
    const integre = R.clesDe(c).length ? C.integrer([c]) : null;
    const fiche = (connu && Records.get('AgentImmo', connu.id)) || integre?.crees[0]
      || (integre ? C.agents().find((a) => (c.telephone && (a.telephones || []).map(R.normTel).includes(R.normTel(c.telephone))) || (c.email && (a.emails || []).includes(R.normEmail(c.email)))) : null)
      || Records.create('AgentImmo', C.ficheDuCandidat(c));
    agentId = fiche.id;
    agence = g || null;
    if (agence && !agence.carnet_id) Records.update(AGENCE, agence.id, { carnet_id: fiche.id });
    C.journal(fiche.id, { type: 'note', texte: 'Nouveau contact, depuis un rappel entrant', par: moiDe(user) });
  }
  if (!agentId && agence?.carnet_id) agentId = agence.carnet_id;
  if (!agentId && agence && r.essai) agentId = (await import('./mode-appel.js')).ficheEssai(agence).id;
  if (!agentId && agence) {
    // Une agence jamais appelée : elle entre au carnet, comme au premier appel sortant.
    const IA = await import('./agent-ia.js');
    const p = await IA.pourAppeler(agence.id, {}, user);
    if (!p.ok) return p;
    agentId = p.agent_id;
  }
  const f = agentId ? Records.get('AgentImmo', agentId) : null;
  if (!f) return { ok: false, error: 'Agent introuvable.' };
  if (!agence) agence = await agenceDe(f.id);
  const avertissements = [];
  if (f.ne_plus_appeler || f.statut === 'archive' || agence.ne_plus_appeler) {
    const le = f.ne_plus_appeler_le || (f.journal || []).find((j) => /ne plus appeler|pas intéressé/i.test(j.texte || ''))?.le || f.maj_le || null;
    avertissements.push({ genre: 'ne_plus_appeler', texte: `Ne plus appeler${le ? `, depuis le ${new Date(le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })}` : ''}` });
  }
  // Une relance prise par un collègue : le rappel passe devant, sa ligne est libérée.
  const RL = await import('./relances.js');
  const prise = RL.prises()[f.id] || RL.prises()[`ag:${agence.id}`];
  if (prise && prise.par !== moiDe(user)) {
    avertissements.push({ genre: 'pris', texte: `En cours chez ${prise.prenom} : sa relance est libérée, le rappel passe devant.` });
    RL.liberer(f.id);
    RL.liberer(`ag:${agence.id}`);
  }
  const r2 = Records.update(ENTITE, id, { etat: 'identifie', agent_id: f.id, agence_id: agence.id, avertissements });
  return { ok: true, rappel: vue(r2) };
}

/**
 * « Pas la bonne personne » (19 oct. 2026, Jules) : après l'analyse, on revient à l'identification sans perdre
 * l'appel ; la nouvelle analyse remplacera la précédente (même transcription, mêmes notes).
 */
export function reidentifier(id, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !OUVERTS.includes(r.etat)) return { ok: false, error: 'Rappel introuvable.' };
  const r2 = Records.update(ENTITE, id, { etat: 'a_identifier', agent_id: null, agence_id: null, avertissements: [], candidats: candidatsDe({ ...r }) });
  return { ok: true, rappel: vue(r2) };
}

/** Lever « Ne plus appeler » : l'agent est revenu de lui-même. Confirmation explicite demandée à l'écran. */
export async function lever(id, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !r.agent_id) return { ok: false, error: 'Rappel introuvable.' };
  const C = await import('./carnet.js');
  const f = Records.get('AgentImmo', r.agent_id);
  C.majAgent(f.id, { ne_plus_appeler: false, ne_plus_appeler_le: null, statut: f.statut === 'archive' ? 'a_rappeler' : f.statut });
  if (r.agence_id && Records.get(AGENCE, r.agence_id)?.ne_plus_appeler) Records.update(AGENCE, r.agence_id, { ne_plus_appeler: false });
  C.journal(f.id, { type: 'note', texte: '« Ne plus appeler » levé : il nous a rappelés de lui-même', par: moiDe(user) });
  const r2 = Records.update(ENTITE, id, { avertissements: (r.avertissements || []).filter((x) => x.genre !== 'ne_plus_appeler') });
  return { ok: true, rappel: vue(r2) };
}

/**
 * L'analyse, une fois l'agent identifié : le même chemin qu'un appel sortant
 * (noterIssue), sur la transcription et les notes. « Ne plus appeler » n'est
 * jamais coché d'office. Un appel sans contenu : « Rien de nouveau ».
 */
export async function analyser(id, { remplace = null, titre = null, issue = 'auto', surEtape = null } = {}, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || r.etat !== 'identifie') return { ok: false, error: r && r.etat === 'a_identifier' ? 'Identifiez d\'abord l\'agent.' : 'Rappel introuvable.' };
  if (sansContenu(r.transcription, r.notes)) {
    Records.update(ENTITE, id, { rien_de_nouveau: true, notes_analysees: r.notes || '' });
    return { ok: true, rien_de_nouveau: true, rappel: vue(Records.get(ENTITE, id)) };
  }
  const MA = await import('./mode-appel.js');
  const lu = await MA.noterIssue({
    // Une issue changée à la main (« changer ») : jamais un sans-réponse, l'agent a appelé.
    agence_id: r.agence_id, agent_id: r.agent_id, issue: SANS_REPONSE.includes(issue) ? 'auto' : issue, transcription: texteAAnalyser(r.transcription, r.notes),
    notes: r.notes || null, entrant: true, remplace: remplace || r.appel_id || null, surEtape, source: 'rappel', dureeS: r.duree_s || null, user,
  });
  if (!lu.ok) return lu;
  const propositions = (lu.appel.propositions || []).map((p) => (p.type === 'ne_plus_appeler' ? { ...p, coche: false, toujours: false } : p));
  Records.update(APPEL, lu.appel.id, { propositions, rappel_id: id, rappel_entrant: true, sens: sensDe(r.sens), transcription_gardee: String(r.transcription || '').trim().slice(0, TRANSCRIPTION_MAX) || null, ...(titre ? { resume: String(titre).slice(0, 600) } : {}) });
  Records.update(ENTITE, id, { appel_id: lu.appel.id, notes_analysees: r.notes || '', rien_de_nouveau: false });
  return { ok: true, appel: { ...lu.appel, propositions, rappel_entrant: true }, rappel: vue(Records.get(ENTITE, id)) };
}

/** « Compris : … » modifié à l'écran : c'est ce résumé qui part dans Monday. */
export function titrer(id, titre, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !r.appel_id) return { ok: false, error: 'Rappel introuvable.' };
  const a = Records.get(APPEL, r.appel_id);
  if (!a || a.etat !== 'a_valider') return { ok: false, error: 'Appel déjà validé.' };
  Records.update(APPEL, a.id, { resume: String(titre || '').trim().slice(0, 600) || a.resume });
  return { ok: true };
}

/**
 * « Rien de nouveau », validé : l'agent est joint, son dernier contact est
 * aujourd'hui, la retentative qui attendait tombe ; rien d'autre.
 */
export async function rienDeNouveau(id, user, { maintenantD = new Date() } = {}) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || r.etat !== 'identifie') return { ok: false, error: 'Identifiez d\'abord l\'agent.' };
  const C = await import('./carnet.js');
  const f = Records.get('AgentImmo', r.agent_id);
  const iso = maintenantD.toISOString();
  const retentative = f.prochaine && (/essai \d|sans réponse|message laissé/i.test(f.prochaine.quoi || '') || ['a_rappeler', 'nouveau'].includes(f.statut));
  C.majAgent(f.id, { dernier_contact_le: iso, tentatives: 0, ...(retentative ? { prochaine: { quoi: 'point du mois : a-t-il rentré des murs ?', le: R.ouvre(R.plusJours(R.jourDe(maintenantD), 30)) } } : {}), ...(['a_rappeler', 'nouveau'].includes(f.statut) ? { statut: 'en_discussion' } : {}) });
  C.journal(f.id, { type: 'appel', texte: `${LIBELLE_SENS[sensDe(r.sens)]} : rien de nouveau`, par: moiDe(user), le: iso });
  const appel = Records.create(APPEL, { transcription_gardee: String(r.transcription || '').trim().slice(0, TRANSCRIPTION_MAX) || null, agent_id: f.id, agence_id: r.agence_id, agent: f.nom, par: moiDe(user), le: iso, issue: 'rien_de_nouveau', issue_tapee: 'rien_de_nouveau', resume: 'Rappel entrant : rien de nouveau.', etat: 'valide', valide_le: iso, rappel_id: id, rappel_entrant: true, source: 'rappel', duree_s: r.duree_s || null, enregistre: !!String(r.transcription || '').trim(), notes: r.notes || null });
  await (await import('./relances.js')).apresAppel({ agent_id: f.id, agence_id: r.agence_id, issue: 'rien_de_nouveau', user, maintenantD });
  if (r.appel_id) { const a = Records.get(APPEL, r.appel_id); if (a?.etat === 'a_valider') Records.update(APPEL, a.id, { etat: 'remplace', remplace_par: appel.id }); }
  Records.update(ENTITE, id, { etat: 'valide', appel_id: appel.id, transcription: null, termine_le: iso });
  return { ok: true, texte: `${f.nom} : rien de nouveau, dernier contact aujourd'hui` };
}

/**
 * L'échange raconté juste avant, pas encore validé (24 nov. 2026, Jules corrige dans le chat : « je te dis qu'il vient
 * de me rappeler, j'ai déjà envoyé un mail », et l'assistant ajoutait une seconde note en disant de ne pas valider la
 * première). Une précision sur le même agent dans la demi-heure refait cette note au lieu d'en ajouter une.
 */
export function recitRecent(user, { maintenantD = new Date(), minutes = 30 } = {}) {
  const moi = moiDe(user);
  const depuis = new Date(maintenantD.getTime() - minutes * 60000).toISOString();
  return Records.list(ENTITE)
    .filter((r) => r.par === moi && sensDe(r.sens) === 'raconte' && r.etat === 'identifie' && !r.essai && r.agent_id && String(r.debut || '') >= depuis
      && r.appel_id && Records.get(APPEL, r.appel_id)?.etat === 'a_valider')
    .sort((x, y) => String(y.debut).localeCompare(String(x.debut)))[0] || null;
}

/** Pure : le récit refait avec la précision, qui l'emporte sur ce qui la contredit. */
export const recitPrecise = (ancien, precision) => {
  const a = String(ancien || '').trim();
  const p = String(precision || '').trim();
  if (!a || a.includes(p)) return p || a;
  if (p.includes(a)) return p;
  return `${a}\n\nPrécision donnée ensuite, qui l'emporte sur ce qui la contredit : ${p}`.slice(0, 4000);
};

/** L'ancienne note d'un échange refait : retirée, elle renvoie à la nouvelle. */
export function remplacerRecit(ancienId, nouveauId, user) {
  const r = Records.get(ENTITE, ancienId);
  if (!r || r.par !== moiDe(user) || !OUVERTS.includes(r.etat)) return { ok: false };
  if (r.appel_id) { const a = Records.get(APPEL, r.appel_id); if (a?.etat === 'a_valider') Records.update(APPEL, a.id, { etat: 'remplace', remplace_par: Records.get(ENTITE, nouveauId)?.appel_id || null }); }
  Records.update(ENTITE, ancienId, { etat: 'remplace', remplace_par: nouveauId, transcription: null, termine_le: maintenant() });
  return { ok: true };
}

/** L'appel a été validé dans l'écran d'actions : le rappel est fini, sa transcription s'efface. */
export function terminer(id, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user)) return { ok: false, error: 'Rappel introuvable.' };
  const r2 = reconcilier(r);
  return r2.etat === 'valide' ? { ok: true } : { ok: false, error: 'L\'appel n\'est pas encore validé.' };
}

/** Abandon explicite : rien n'est exécuté, la transcription s'efface. */
export function abandonner(id, user) {
  const r = Records.get(ENTITE, id);
  if (!r || r.par !== moiDe(user) || !OUVERTS.includes(r.etat)) return { ok: false, error: 'Rappel introuvable.' };
  if (r.appel_id) { const a = Records.get(APPEL, r.appel_id); if (a?.etat === 'a_valider') Records.update(APPEL, a.id, { etat: 'abandonne' }); }
  Records.update(ENTITE, id, { etat: 'abandonne', transcription: null, abandonne_le: maintenant() });
  return { ok: true, par: prenomDe(r.par) };
}
