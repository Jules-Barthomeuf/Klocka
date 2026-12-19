// Les fiches promises et pas reçues (18 déc. 2026, Jules : « à partir des appels qu'on a faits, tous les agents qui ont
// promis une fiche, ou qui sont intéressés, qui ont dit "je vais regarder ce que j'ai et je vous envoie", et qui n'ont au
// final rien envoyé : c'est eux qu'on va relancer »). Calculé à chaque lecture, sans IA et sans rien écrire.
// Revu le même jour (Jules : « c'est l'inverse : tu prends ceux à qui c'est nous qui avons promis le mail ; il faut que
// ce soit eux qui disent "je vais regarder ce que j'ai et je vous envoie" ; demander un mail décrivant ce que Klocka
// recherche, c'est normal, ça ne veut pas dire qu'il a des choses ») :
//   - Promis : une phrase où c'est l'agent qui envoie une fiche, un dossier, un bien, ou qui va regarder ce qu'il a. Une
//     phrase où l'équipe envoie (un mail, une présentation, nos critères, ce que Klocka recherche) ou où l'agent demande
//     un mail ne compte jamais ;
//   - Intéressé : l'appel a noté un bien qu'il a ou qu'il aura (issue « A un bien intéressant », ou un bien cité) ;
//     demander un mail seul n'en fait pas un intéressé ;
//   - la fiche reçue vient de la Mémoire (la même règle que le Dashboard : l'adresse ou le nom de l'agent sur le bien)
//     et de la date de dernière fiche de sa fiche agent ;
//   - reste sur la liste : sa dernière promesse n'a été suivie d'aucune fiche, et aucun appel plus récent ne l'a fermé
//     (pas intéressé, que du résidentiel, mauvais numéro), ni « Ne plus appeler ».

import { Records } from '../db.js';
import { EQUIPE, prenomDe } from './equipe.js';
import { derniereFicheDe } from './niveaux.js';

const DIACRITIQUES = /[̀-ͯ]/g;
const normer = (s) => String(s || '').toLowerCase().normalize('NFD').replace(DIACRITIQUES, '').replace(/[’'`-]/g, ' ').replace(/\s+/g, ' ').trim();
const nomCle = (s) => normer(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const jourDe = (iso) => (iso ? String(iso).slice(0, 10) : null);

const ENVOI = '(envoie|envoies|enverrai|enverrais|envoierai|vais (vous |te |lui )?envoyer|transmets|transmettrai|vais (vous )?transmettre|fais passer|ferai passer|vais (vous )?faire passer|fais parvenir|ferai parvenir|fais suivre|ferai suivre)';
// Ce qu'un agent envoie : un bien et ses pièces ; jamais « tout ça » ni un mail, que l'équipe dit autant que lui.
const OBJET = '(fiches?|dossiers?|biens?|annonces?|plaquettes?|photos|plans|baux|bail|locaux|local|murs|affaires?|opportunites?)';
// Une phrase où c'est l'équipe qui envoie, ou l'agent qui demande un mail : jamais une promesse de sa part.
const COTE_EQUIPE = /\b(presentation|criteres|notre activite|ce que (nous|klocka|on) (recherch|cherch)|ce qu on (recherch|cherch)|nos recherches|nos clients|vos criteres|envoyez moi|envoyez nous|m envoyer (un|vos|votre)|lui envoyer (un|nos|notre)|recevoir (un|nos|vos)|demande (un|qu on|a recevoir|d abord)|veut (d abord )?(un|recevoir)|souhaite (un|recevoir))\b/;
const CONTACT = /\b(fiches? (de )?contact|carte de visite|ma carte|mes coordonnees|ses coordonnees|vos coordonnees)\b/;
const PRENOMS = [...new Set([...EQUIPE.map((m) => normer(m.prenom || String(m.email || '').split(/[.@]/)[0])), 'paul', 'hugo', 'klocka'].filter(Boolean))];
const EQUIPE_ENVOIE = new RegExp(`\\b(${PRENOMS.join('|')})\\b.{0,40}\\b(envoi|envoy|enverr|transmet|promis|propose|fera parvenir)`);

// Les motifs, sur une phrase sans accents. `strict` : ce qui reste sûr dans une transcription brute, où l'analyste parle
// aussi et où l'on ne sait pas qui dit quoi.
const MOTIFS = [
  { re: new RegExp(`\\b(je|on) (vous |te |lui )?(l |les |la |le )?${ENVOI}\\b.{0,40}\\b${OBJET}\\b`), strict: true },
  { re: new RegExp(`\\b${OBJET}\\b.{0,30}\\ba (m |me |nous |vous |te )?(envoyer|transmettre|faire passer|faire parvenir)\\b`), strict: true },
  { re: /\b(regarde|regarder|voir|verifie|verifier|checke|checker) (ce que j ai|ce que j aurais|si j ai|si j aurais|dans (mon|mes) (portefeuille|stock|mandats|fichier|biens|base))\b(?!.{0,30}\b(clients?|acquereurs?|investisseurs?)\b)/, strict: true },
  { re: new RegExp(`\\b(l agent|l agente|l agence|le mandataire|son interlocuteur|son interlocutrice|il|elle|ils|elles) (((va|vont|doit|doivent|devrait|promet|a promis|propose|s engage|compte|prevoit|pense)( de| d| a)? (nous |vous |lui |nous les |nous la |lui les |lui la )?(envoyer|transmettre|faire passer|faire parvenir|adresser))|((nous |vous |lui )?(les |la |le )?(enverra|enverront|transmettra|transmettront|envoie|envoient|fera parvenir|fera passer)))\\b.{0,40}\\b${OBJET}\\b`) },
  { re: /\b(l agent|l agente|l agence|le mandataire|il|elle) (va|doit|compte|a promis de|promet de|propose de|s engage a|prevoit de)? ?(regarder|voir|verifier|checker|regardera|verifiera) (ce qu (il|elle|ils) a|ce qu (il|elle) aurait|s (il|elle) a|dans (son|ses|leur|leurs) (portefeuille|stock|mandats|fichier|biens))\b/ },
  { re: /\b(en attente (de |d )?(la |sa |ses |des )?fiches?|fiches? (promises?|a venir|attendues?))\b/, strict: true },
];

/** Pure : la phrase où l'agent promet une fiche (ou de regarder ce qu'il a), ou null. `strict` pour une transcription brute. */
export function phrasePromesse(texte, { strict = false } = {}) {
  const phrases = String(texte || '').split(/(?<=[.!?…;])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
  for (const p of phrases) {
    // Membre par membre (« elle a des fiches à m'envoyer, elle veut un mail » : la première moitié est une promesse).
    const membres = normer(p).split(/\s*[,:]\s*|\s+mais\s+/);
    // Sa fiche contact, sa carte ou ses coordonnées ne sont pas une fiche de bien (19 déc. 2026, Jules).
    const tenue = membres.some((n) => !COTE_EQUIPE.test(n) && !EQUIPE_ENVOIE.test(n) && !CONTACT.test(n) && MOTIFS.some((m) => (!strict || m.strict) && m.re.test(n)));
    if (tenue) return p.length > 260 ? `${p.slice(0, 257)}…` : p;
  }
  return null;
}

const FERME = new Set(['pas_interesse', 'residentiel', 'invalide']);
const LIBELLE_ISSUE = { a_des_murs: 'A un bien intéressant', interesse: 'Intéressé', veut_mail: 'Veut d\'abord un mail' };

/** Pure : ce qu'un appel dit d'une fiche à venir : { genre: 'promis' | 'interesse', phrase } ou null. */
export function promesseDe(x) {
  if (!x || FERME.has(x.issue)) return null;
  const c = x.citations && typeof x.citations === 'object' ? x.citations : {};
  // Ses mots d'abord (les phrases citées), puis le résumé, puis la transcription.
  const sources = [c.prochaine_etape, c.biens, c.mandat, c.date, ...Object.values(c).filter((v) => typeof v === 'string'), x.resume, x.passe];
  for (const s of sources) {
    const phrase = typeof s === 'string' ? phrasePromesse(s) : null;
    if (phrase) return { genre: 'promis', phrase };
  }
  const brute = x.transcription_gardee || x.transcription || x.recit;
  const phrase = typeof brute === 'string' ? phrasePromesse(brute.slice(0, 60000), { strict: true }) : null;
  if (phrase) return { genre: 'promis', phrase };
  // Intéressé : il a (ou aura) un bien, dit pendant l'appel. Demander un mail seul ne suffit pas.
  const biens = (Array.isArray(x.biens) ? x.biens : []).map((b) => (typeof b === 'string' ? b : b?.titre || b?.description || '')).filter((b) => String(b).trim());
  if (x.issue === 'a_des_murs' || biens.length) {
    const dit = typeof c.biens === 'string' && c.biens.trim() ? c.biens.trim() : biens[0] || String(x.resume || '').trim();
    return { genre: 'interesse', phrase: String(dit).slice(0, 260) || LIBELLE_ISSUE[x.issue] || 'A un bien' };
  }
  return null;
}

// « Peut-être » (19 déc. 2026, Jules : « il te dit "oui, j'ai peut-être des murs, envoyez-moi un mail et je vous envoie ce
// que j'ai" ; on envoie le mail et au final on n'a rien : des cibles faciles ») : l'appel s'est fini sur « Veut d'abord un
// mail », « À rappeler » ou « Autre », mais l'agent y dit en avoir, en avoir de temps en temps, ou aller regarder. Une
// phrase de l'équipe (« Maxime a présenté… », « notre portefeuille d'investisseurs ») ne compte pas. Seulement dans la boîte
// des fiches promises (`avecPeutEtre`) : la liste et la fiche de l'agent gardent leur règle.
const EN_A = /\b(j en ai|on en a|nous en avons|j en rentre|on en rentre|de temps en temps|regulierement|ponctuel\w*|occasionnellement|parfois des (locaux|murs)|si un bien (correspondant )?rentre|il faut que je regarde|il faudrait que je regarde|je (vais )?regarde(r)? (ce que j|si j|dans)|va regarder|doit regarder|fai\w* le tour|quelques (dossiers|opportunites|biens|locaux|produits)|plusieurs (biens|locaux|dossiers)|a des dossiers|dispose de dossiers|connait quelqu un qui vend|fai\w* (de la vente de |des )murs|propose(r)? ses biens|ca nous arrive d en avoir|portefeuille(?! (de clients|d investisseurs?|d investissement|investisseurs?)))\b/;
const PAS_LUI = /\b(clients?|acquereurs?|investisseurs?) (qui )?(cherch|recherch)|\bne connait pas\b/;
const ISSUES_PEUT_ETRE = new Set(['veut_mail', 'autre', 'a_rappeler', 'interesse']);

/** Pure : l'appel dit-il qu'il a peut-être quelque chose ? `{ genre: 'peut_etre', phrase }` ou null. */
export function peutEtreDe(x) {
  if (!x || !ISSUES_PEUT_ETRE.has(x.issue)) return null;
  const c = x.citations && typeof x.citations === 'object' ? x.citations : {};
  const equipe = new RegExp(`^(${PRENOMS.join('|')})\\b`);
  for (const s of [...Object.values(c).filter((v) => typeof v === 'string'), x.resume, x.passe]) {
    if (typeof s !== 'string') continue;
    for (const p of s.split(/(?<=[.!?…;])\s+|\n+/)) {
      const n = normer(p);
      if (EN_A.test(n) && !equipe.test(n) && !PAS_LUI.test(n)) return { genre: 'peut_etre', phrase: p.trim().slice(0, 260) };
    }
  }
  return null;
}

const reel = (x) => !x.essai && !x.essai_archive && !x.faux && !x.simulation && x.etat !== 'remplace' && !x.annule_le && x.le;
const prenomMaj = (e) => { const p = String(prenomDe(e) || e || '').split(/[._@-]/)[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : null; };

/**
 * Pure : la liste. `appels` : AppelAgent ; `carnet` : AgentImmo ; `fiches` : [{ jour, agent_email, agent_nom }] (la
 * Mémoire). Rend les agents dont la dernière promesse (ou marque d'intérêt) n'a été suivie d'aucune fiche.
 */
export function fichesPromises({ appels = [], carnet = [], fiches = [], jour = new Date().toISOString().slice(0, 10), avecPeutEtre = false } = {}) {
  const parId = new Map(carnet.map((a) => [a.id, a]));
  const parNom = new Map();
  for (const a of carnet) { const k = nomCle(a.nom); if (k && !parNom.has(k)) parNom.set(k, a); }
  const parMail = new Map();
  for (const a of carnet) for (const m of a.emails || []) if (m) parMail.set(String(m).trim().toLowerCase(), a);

  // Les fiches reçues, par agent (son id quand on le retrouve, sinon son nom).
  const recues = new Map();
  const noter = (cle, j) => { if (cle && j && (!recues.get(cle) || j > recues.get(cle))) recues.set(cle, j); };
  for (const f of fiches) {
    const mail = String(f.agent_email || '').trim().toLowerCase();
    const a = (mail && parMail.get(mail)) || parNom.get(nomCle(f.agent_nom));
    noter(a ? `id:${a.id}` : nomCle(f.agent_nom) ? `nom:${nomCle(f.agent_nom)}` : null, jourDe(f.jour));
  }
  for (const a of carnet) noter(`id:${a.id}`, derniereFicheDe(a));

  // Les appels, par agent.
  const groupes = new Map();
  for (const x of appels) {
    if (!reel(x)) continue;
    const a = parId.get(x.agent_id) || (!x.agent_id ? parNom.get(nomCle(x.agent)) : null);
    const cle = a ? `id:${a.id}` : nomCle(x.agent) ? `nom:${nomCle(x.agent)}` : null;
    if (!cle) continue;
    if (!groupes.has(cle)) groupes.set(cle, { a, appels: [] });
    groupes.get(cle).appels.push(x);
  }

  const lignes = [];
  for (const [cle, { a, appels: les }] of groupes) {
    if (a && (a.essai || a.ne_plus_appeler || a.statut === 'archive')) continue;
    les.sort((x, y) => String(y.le).localeCompare(String(x.le)));
    // Les appels depuis sa dernière fiche, jusqu'au plus récent qui ferme la porte (pas intéressé, résidentiel…).
    const derniere = recues.get(cle) || (a ? recues.get(`nom:${nomCle(a.nom)}`) : null) || null;
    const depuis = [];
    for (const x of les) {
      if (FERME.has(x.issue) || (derniere && derniere >= jourDe(x.le))) break;
      const p = promesseDe(x) || (avecPeutEtre ? peutEtreDe(x) : null);
      if (p) depuis.push({ p, x });
    }
    if (!depuis.length) continue;
    // La phrase la plus récente où il promet ; sinon sa dernière marque d'intérêt.
    const choisie = depuis.find((d) => d.p.genre === 'promis') || depuis.find((d) => d.p.genre === 'interesse') || depuis[0];
    const promesse = choisie.p;
    const appel = choisie.x;
    const le = jourDe(appel.le);
    const nom = String(a?.nom || appel.agent || '').replace(/\s+/g, ' ').trim() || 'Agent';
    lignes.push({
      cle: a ? `agent:${a.id}` : null, agent_id: a?.id || null, nom, agence: a?.agence && a.agence !== nom ? a.agence : null, ville: a?.ville || null,
      telephone: (a?.telephones || [])[0] || null, genre: promesse.genre, phrase: promesse.phrase, issue: LIBELLE_ISSUE[appel.issue] || null,
      le, jours: Math.max(0, Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${le}T12:00:00Z`)) / 86400000)),
      par: prenomMaj(appel.par), derniere_fiche: derniere, dernier_appel: jourDe(les[0].le), appels: les.length,
      appel_id: appel.id || null,
    });
  }
  const rang = { promis: 0, interesse: 1, peut_etre: 2 };
  lignes.sort((x, y) => (rang[x.genre] - rang[y.genre]) || y.le.localeCompare(x.le) || x.nom.localeCompare(y.nom, 'fr'));
  return {
    promis: lignes.filter((l) => l.genre === 'promis').length, interesses: lignes.filter((l) => l.genre === 'interesse').length,
    ...(avecPeutEtre ? { peut_etre: lignes.filter((l) => l.genre === 'peut_etre').length } : {}), lignes,
  };
}

/** La liste en direct, d'après la base. */
export async function fichesPromisesEnDirect({ maintenant = new Date() } = {}) {
  let fiches = [];
  try {
    const { lignesDeLaMemoire } = await import('../memoire/record-memoire.js');
    const { ENTITE } = await import('../memoire/memoire.js');
    const biens = new Map(Records.list(ENTITE).map((b) => [b.id, b]));
    fiches = lignesDeLaMemoire().map((l) => {
      const b = biens.get(String(l.id).split('#')[0]) || {};
      return { jour: l.jour, agent_email: b.agent_email || b.agent?.email || null, agent_nom: b.agent?.nom || null };
    });
  } catch (e) { console.warn('[fiches promises] Mémoire :', e?.message || e); }
  const r = fichesPromises({ appels: Records.list('AppelAgent'), carnet: Records.list('AgentImmo'), fiches, jour: maintenant.toISOString().slice(0, 10) });
  return { ok: true, ...r };
}
