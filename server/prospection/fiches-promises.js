// Les fiches promises et pas reçues (18 déc. 2026, Jules : « à partir des appels qu'on a faits, tous les agents qui ont
// promis une fiche, ou qui sont intéressés, qui ont dit "je vais regarder ce que j'ai et je vous envoie", et qui n'ont au
// final rien envoyé : c'est eux qu'on va relancer »). Calculé à chaque lecture, sans IA et sans rien écrire :
//   - la promesse vient des appels de toute l'équipe : la phrase de l'agent (résumé, phrases citées, transcription
//     gardée) quand il dit qu'il envoie une fiche ou qu'il regarde ce qu'il a ; sinon, l'issue notée « A un bien
//     intéressant », « Intéressé » ou « Veut d'abord un mail » le compte comme intéressé ;
//   - la fiche reçue vient de la Mémoire (la même règle que le Dashboard : l'adresse ou le nom de l'agent sur le bien)
//     et de la date de dernière fiche de sa fiche agent ;
//   - reste sur la liste : sa dernière promesse n'a été suivie d'aucune fiche, et aucun appel plus récent ne l'a fermé
//     (pas intéressé, que du résidentiel, mauvais numéro), ni « Ne plus appeler ».

import { Records } from '../db.js';
import { prenomDe } from './equipe.js';
import { derniereFicheDe } from './niveaux.js';

const DIACRITIQUES = /[̀-ͯ]/g;
const normer = (s) => String(s || '').toLowerCase().normalize('NFD').replace(DIACRITIQUES, '').replace(/[’'`]/g, ' ').replace(/\s+/g, ' ').trim();
const nomCle = (s) => normer(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const jourDe = (iso) => (iso ? String(iso).slice(0, 10) : null);

const ENVOI = '(envoie|envoi|envoies|enverrai|enverrais|envoierai|vais (vous |te |lui )?envoyer|transmets|transmettrai|vais (vous )?transmettre|fais passer|ferai passer|vais (vous )?faire passer|fais parvenir|ferai parvenir)';
// Ce qu'un agent envoie ; jamais ce que l'équipe envoie (présentation, critères, un mail).
const OBJET_FICHE = '(fiches?|dossiers?|biens?|infos|informations|elements|documents?|annonces?|photos|plans?|baux|bail|mandats?|affaires?|opportunites?)';
const OBJET_LARGE = `(${OBJET_FICHE.slice(1, -1)}|tout|ca|cela|le tout|les details)`;
const DE_L_EQUIPE = /\b(presentation|criteres|activite|notre mail|un mail|un sms|lien|invitation)\b/;

// Les motifs, sur une phrase sans accents. `strict` : ce qui reste sûr dans une transcription brute, où l'analyste parle
// aussi (« je vais regarder ça » peut y être de lui).
const MOTIFS = [
  { re: new RegExp(`\\b(je|on) (vous |te |lui )?(l |les |la |le )?${ENVOI}\\b(.{0,40})`), objet: OBJET_LARGE, strictObjet: OBJET_FICHE },
  { re: new RegExp(`\\b${OBJET_FICHE}\\b.{0,30}\\ba (m |me |nous |vous |te )?(envoyer|transmettre|faire passer|faire parvenir)\\b`), strict: true },
  { re: /\b(regarde|regarder|voir|verifie|verifier) (ce que j ai|ce qu on a|ce que nous avons|ce que j aurais|dans (mon|notre|nos|mes) (portefeuille|stock|mandats|fichier|biens))\b/, strict: true },
  { re: /\b(je|on) (vais|va) (regarder|checker|verifier|fouiller|jeter un oeil)\b/ },
  { re: new RegExp(`\\b(il|elle|l agent|l agente|l agence|ils|elles) (va|vont|doit|doivent|devrait|promet|a promis|propose|s engage|compte|prevoit|pense)( de| d| a)? (nous |vous |lui |m |me |nous les |nous la )?(envoyer|transmettre|faire passer|faire parvenir|adresser)\\b(.{0,40})`), objet: OBJET_LARGE },
  { re: /\b(il|elle|l agent|l agente|l agence) (va|doit|a promis de|promet de|s engage a) (regarder|voir) (ce qu|dans|son|ses|leur|leurs)\b/ },
  { re: /\b(en attente (de |d )?(la |sa |ses |des )?fiches?|fiches? (promises?|a venir|attendues?))\b/, strict: true },
];

/** Pure : la phrase d'une promesse de fiche dans un texte, ou null. `strict` pour une transcription brute. */
export function phrasePromesse(texte, { strict = false } = {}) {
  const phrases = String(texte || '').split(/(?<=[.!?…])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
  for (const p of phrases) {
    const n = normer(p);
    for (const m of MOTIFS) {
      if (strict && !m.strict && !m.strictObjet) continue;
      const r = n.match(m.re);
      if (!r) continue;
      if (m.objet) {
        const suite = r[r.length - 1] || '';
        const objet = strict && m.strictObjet ? m.strictObjet : m.objet;
        if (!new RegExp(`\\b${objet}\\b`).test(suite)) continue;
        const avantObjet = suite.split(new RegExp(`\\b${objet}\\b`))[0];
        if (DE_L_EQUIPE.test(avantObjet)) continue;
      }
      return p.length > 260 ? `${p.slice(0, 257)}…` : p;
    }
  }
  return null;
}

const INTERESSE = new Set(['a_des_murs', 'interesse', 'veut_mail']);
const FERME = new Set(['pas_interesse', 'residentiel', 'invalide']);
const LIBELLE_ISSUE = { a_des_murs: 'A un bien intéressant', interesse: 'Intéressé', veut_mail: 'Veut d\'abord un mail' };

/** Pure : ce qu'un appel dit d'une fiche à venir : { genre: 'promis' | 'interesse', phrase } ou null. */
export function promesseDe(x) {
  if (!x) return null;
  const c = x.citations && typeof x.citations === 'object' ? x.citations : {};
  const sources = [c.prochaine_etape, x.resume, x.passe, c.biens, c.mandat, ...Object.values(c).filter((v) => typeof v === 'string'), x.notes];
  for (const s of sources) {
    const phrase = typeof s === 'string' ? phrasePromesse(s) : null;
    if (phrase) return { genre: 'promis', phrase };
  }
  const brute = x.transcription_gardee || x.transcription || x.recit;
  const phrase = typeof brute === 'string' ? phrasePromesse(brute.slice(0, 60000), { strict: true }) : null;
  if (phrase) return { genre: 'promis', phrase };
  if (INTERESSE.has(x.issue)) return { genre: 'interesse', phrase: String(x.resume || c.prochaine_etape || '').trim().slice(0, 260) || LIBELLE_ISSUE[x.issue] };
  return null;
}

const reel = (x) => !x.essai && !x.essai_archive && !x.faux && !x.simulation && x.etat !== 'remplace' && !x.annule_le && x.le;
const prenomMaj = (e) => { const p = String(prenomDe(e) || e || '').split(/[._@-]/)[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : null; };

/**
 * Pure : la liste. `appels` : AppelAgent ; `carnet` : AgentImmo ; `fiches` : [{ jour, agent_email, agent_nom }] (la
 * Mémoire). Rend les agents dont la dernière promesse (ou marque d'intérêt) n'a été suivie d'aucune fiche.
 */
export function fichesPromises({ appels = [], carnet = [], fiches = [], jour = new Date().toISOString().slice(0, 10) } = {}) {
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
      const p = promesseDe(x);
      if (p) depuis.push({ p, x });
    }
    if (!depuis.length) continue;
    // La phrase la plus récente où il promet ; sinon sa dernière marque d'intérêt.
    const choisie = depuis.find((d) => d.p.genre === 'promis') || depuis[0];
    const promesse = choisie.p;
    const appel = choisie.x;
    const le = jourDe(appel.le);
    const nom = String(a?.nom || appel.agent || '').replace(/\s+/g, ' ').trim() || 'Agent';
    lignes.push({
      cle: a ? `agent:${a.id}` : null, agent_id: a?.id || null, nom, agence: a?.agence && a.agence !== nom ? a.agence : null, ville: a?.ville || null,
      telephone: (a?.telephones || [])[0] || null, genre: promesse.genre, phrase: promesse.phrase, issue: LIBELLE_ISSUE[appel.issue] || null,
      le, jours: Math.max(0, Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${le}T12:00:00Z`)) / 86400000)),
      par: prenomMaj(appel.par), derniere_fiche: derniere, dernier_appel: jourDe(les[0].le), appels: les.length,
    });
  }
  lignes.sort((x, y) => (x.genre === y.genre ? 0 : x.genre === 'promis' ? -1 : 1) || y.le.localeCompare(x.le) || x.nom.localeCompare(y.nom, 'fr'));
  return { promis: lignes.filter((l) => l.genre === 'promis').length, interesses: lignes.filter((l) => l.genre === 'interesse').length, lignes };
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
