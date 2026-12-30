// L'onglet Stratégie de la fiche d'un client (13 déc. 2026, Jules : « un onglet Stratégie à droite de Résumé : la
// transcription complète à gauche, qu'on peut faire défiler, et à droite un encart détaillé avec le résumé de
// l'interaction ; on y accède depuis Nos clients du Dashboard »). La matière : la séance de l'appel de stratégie
// (SeanceVisio : répliques, réponses au questionnaire, fiche de sortie, résumé, ressenti), enregistrée en direct ou
// importée. Rien n'est relu par l'IA ici : on montre ce que la séance garde.

import { Records } from '../db.js';
import { PAR_CODE, SECTIONS, FICHE_SORTIE } from './questionnaire.js';

const norme = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const prenom = (email) => { const p = String(email || '').split('@')[0].split(/[._-]/)[0]; return p ? p[0].toUpperCase() + p.slice(1) : null; };
const euros = (n) => `${Math.round(n).toLocaleString('fr-FR').replace(/\u202f/g, ' ')} €`;

/** Pure : la valeur d'un champ de la fiche de sortie, lisible. */
export function valeurLisible(champ, v) {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (Array.isArray(v)) return v.join(', ');
  if (champ.type === 'nombre' && /€/.test(champ.libelle)) return euros(Number(v));
  if (champ.cle === 'rendement_min') return `${String(v).replace('.', ',')} %`;
  if (champ.cle === 'bail_min') return `${v} ans`;
  if (champ.cle === 'confiance') return `${v} / 5`;
  return String(v);
}

/** Pure : les séances d'un client, désigné par ses clés (id de Twenty, ids de ses demandes) ou, à défaut, son nom. */
export function seancesDe(seances, { twentyId = null, demandes = [], nom = null } = {}) {
  const ids = new Set(demandes);
  const n = norme(nom);
  return seances
    .filter((s) => ((s.repliques || []).length || s.resume) && s.etat !== 'abandonnee')
    .filter((s) => (twentyId && s.client_twenty_id === twentyId) || (s.client_id && ids.has(s.client_id)) || (n && norme(s.client_nom) === n))
    .sort((a, b) => String(b.debut || '').localeCompare(String(a.debut || '')));
}

// Le titre d'un appel sur la fiche ; une découverte d'avant le 12 déc. 2026 se lit comme l'appel de stratégie qui l'a remplacée.
const TITRES = { decouverte: 'Appel de stratégie', presentation: 'Présentation', enregistrement: 'Appel enregistré' };

/** Pure : une ligne de la liste des appels d'un client (14 déc. 2026, onglet Appels) : date, sorte, durée, premiers mots. */
export function ligneDAppel(s) {
  const debut = Date.parse(s.debut);
  const fin = Date.parse(s.fin) || Date.parse((s.repliques || []).at(-1)?.t);
  const apercu = s.resume || (s.repliques || []).filter((r) => r.qui !== 'paul').map((r) => r.texte).join(' ') || (s.repliques || []).map((r) => r.texte).join(' ');
  return {
    id: s.id, type: s.type || 'decouverte', titre: TITRES[s.type || 'decouverte'] || 'Appel', le: s.debut || null, par: prenom(s.par) || 'Klocka',
    duree_min: Number.isFinite(debut) && Number.isFinite(fin) ? Math.max(1, Math.round((fin - debut) / 60000)) : null,
    apercu: String(apercu || '').replace(/\s+/g, ' ').trim().slice(0, 240) || null, resume: !!s.resume, exemple: !!s.exemple,
  };
}

/** Pure : une séance mise en forme pour l'onglet. */
export function vueDeLaSeance(s) {
  const paul = prenom(s.par) || 'Klocka';
  const reponses = s.reponses || {};
  const sections = SECTIONS.map((sec) => ({
    titre: sec.titre,
    lignes: sec.questions.map((q) => ({ code: q.code, titre: q.titre, ...(reponses[q.code] || {}) }))
      .filter((r) => r.etat === 'repondu' && r.valeur)
      .map((r) => ({ titre: r.titre, valeur: r.valeur, citation: r.citation || null })),
  })).filter((sec) => sec.lignes.length);
  const fiche = FICHE_SORTIE.map((c) => ({ libelle: c.libelle.replace(/\s*\((€|%|années)\)$/, ''), valeur: valeurLisible(c, s.fiche?.[c.cle]?.valeur ?? s.fiche?.[c.cle]) })).filter((x) => x.valeur);
  const debut = Date.parse(s.debut), fin = Date.parse(s.fin);
  return {
    id: s.id, type: s.type || 'decouverte', titre: TITRES[s.type || 'decouverte'] || 'Appel', exemple: !!s.exemple, le: s.debut || null, duree_min: Number.isFinite(debut) && Number.isFinite(fin) ? Math.max(1, Math.round((fin - debut) / 60000)) : null,
    par: paul, client: s.client_nom || 'Le client',
    repliques: (s.repliques || []).map((r) => ({ n: r.n, qui: r.qui === 'client' ? 'client' : 'equipe', texte: r.texte, t: r.t || null })),
    resume: s.resume || null, ressenti: s.ressenti || null, raisonnement: s.raisonnement || [], pour_mandataires: s.pour_mandataires || null,
    a_completer: (s.a_completer || []).map((c) => PAR_CODE[c]?.titre || c),
    fiche, sections,
  };
}

/** La stratégie d'un client, par la clé de sa fiche (`twenty:clients:<id>` ou `client:<id>`). */
export function strategieDuClient(cle, { nom = null, id = null } = {}) {
  const c = String(cle || '');
  let twentyId = null;
  let demandes = [];
  if (c.startsWith('twenty:clients:')) {
    twentyId = c.slice('twenty:clients:'.length);
    demandes = Records.filter('DemandeClient', { twenty_id: twentyId }).map((d) => d.id);
  } else if (c.startsWith('client:')) {
    const d = Records.get('DemandeClient', c.slice(7));
    demandes = [c.slice(7)];
    twentyId = d?.twenty_id || null;
    nom = nom || d?.client_nom || null;
  } else return { ok: true, seance: null, autres: 0, appels: [] };
  const l = seancesDe(Records.list('SeanceVisio'), { twentyId, demandes, nom });
  // Tous ses appels en liste (le plus récent d'abord) ; `id` choisit celui qu'on ouvre, sinon le plus récent.
  const vu = (id && l.find((x) => x.id === id)) || l[0] || null;
  return { ok: true, seance: vu ? vueDeLaSeance(vu) : null, autres: Math.max(0, l.length - 1), appels: l.map(ligneDAppel) };
}

/** Pour les cartes de Nos clients : id de Twenty, ou `nom:<nom normé>`, → sa dernière stratégie (la plus récente gagne). */
// Gardée tant qu'aucune séance ni demande n'est écrite, et lue en quelques champs (29 déc. 2026) : chaque séance porte toute
// la transcription de l'appel, décodée à chaque ouverture du Dashboard (1,4 s de serveur figé en ligne).
export function strategiesParClient(seances = null, demandes = null) {
  if (seances || demandes) return dernieresStrategies(seances || Records.list('SeanceVisio'), demandes || Records.list('DemandeClient'));
  return Records.garde('strategies-par-client', ['SeanceVisio', 'DemandeClient'], () => {
    const paroles = Records.longueurs('SeanceVisio', 'repliques');
    const legeres = Records.champs('SeanceVisio', ['resume', 'debut', 'client_twenty_id', 'client_id', 'client_nom', 'exemple'], { colonnes: true })
      .map((s) => ({ ...s, repliques: { length: paroles.get(s.id) || 0 } }))
      .sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')));
    return dernieresStrategies(legeres, Records.champs('DemandeClient', ['twenty_id']));
  });
}
function dernieresStrategies(seances, demandes) {
  const m = new Map();
  const twentyDe = new Map(demandes.map((d) => [d.id, d.twenty_id || null]));
  const l = seances.filter((s) => (s.repliques || []).length || s.resume).sort((a, b) => String(b.debut || '').localeCompare(String(a.debut || '')));
  for (const s of l) {
    const cles = [s.client_twenty_id, twentyDe.get(s.client_id), s.client_nom ? cleNom(s.client_nom) : null].filter(Boolean);
    for (const k of cles) if (!m.has(k)) m.set(k, { resume: s.resume || null, le: s.debut || null, exemple: !!s.exemple });
  }
  return m;
}
export const cleNom = (nom) => `nom:${norme(nom)}`;
