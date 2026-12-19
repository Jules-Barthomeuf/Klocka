// Les garde-fous de la file des relances (19 déc. 2026, Jules : « cinq choses manquent ; après, j'arrête d'ajouter »).
// Pur, sans base : lu par le serveur (garde-fous-relances.js) et par la page Relances, qui filtre sa file avec.
//
// 1. Quand s'arrêter. Deux messages de relance sans réponse : l'agent quitte les relances et retourne à l'emailing
//    habituel. Une seule relance tous les quatorze jours par agent, sauf s'il a répondu depuis ou si c'est nous qui lui
//    devons quelque chose (un bien jugé, sa fiche sans réponse, sa réponse à un mail) ou la date qu'il a donnée lui-même.
//    « Ne plus appeler » ou une désinscription bloque tout.
// 2. L'objectif : cinq par jour ; atteint, on peut continuer, rien ne l'oblige.
// 3. Une ligne par agent : s'il a trois raisons d'être là, la plus urgente seule (la file est déjà dans l'ordre). Et pas
//    deux analystes sur la même agence le même jour : une agence qu'un collègue a appelée ou écrite aujourd'hui sort.
// 4. Une raison quand on passe, en un geste : « Déjà envoyé », « Pas maintenant » (avec une date), « Mauvais agent ».
//    C'est là qu'on verra les erreurs de détection.

export const OBJECTIF_JOUR = 5;
export const ESPACE_JOURS = 14;
export const SANS_REPONSE_MAX = 2;

export const RAISONS_PASSER = [
  ["deja_envoye", "Déjà envoyé"],
  ["pas_maintenant", "Pas maintenant"],
  ["mauvais_agent", "Mauvais agent"],
];
export const LIBELLE_PASSER = Object.fromEntries(RAISONS_PASSER);

export const LIBELLE_BLOCAGE = {
  ne_plus_appeler: "Ne plus appeler",
  desinscrit: "Désinscrit",
  deux_sans_reponse: "Deux messages sans réponse : retour à l'emailing",
  espace: "Déjà relancé il y a moins de quatorze jours",
};

// Ce que nous lui devons : ces relances passent malgré les quatorze jours.
export const MOTIFS_QUI_PASSENT = new Set(["bien_retenu", "bien_refuse", "fiche_sans_reponse", "reponse_mail"]);

const jour10 = (d) => (d ? String(d).slice(0, 10) : null);
const plusJours = (jour, n) => { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const plusTard = (xs) => xs.filter(Boolean).map(jour10).sort().pop() || null;

/** Pure : la clé d'une agence par son nom (« Agence Cascino - Daugareil » = « agence cascino daugareil »). */
export function cleAgence(nom) {
  const t = String(nom || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return t.replace(/ /g, "").length >= 3 ? `nom:${t}` : null;
}

/**
 * Pure : pourquoi un agent ne doit pas être relancé aujourd'hui, ou null. `envois` : les jours de nos mails de relance
 * partis ; `touches` : les jours de toute relance (mail, appel d'une relance, « Déjà envoyé ») ; `reponse` : le jour de sa
 * dernière réponse.
 */
export function blocageDeLAgent({ nePlus = false, desinscrit = false, envois = [], touches = [], reponse = null, jour }) {
  if (nePlus) return { raison: "ne_plus_appeler" };
  if (desinscrit) return { raison: "desinscrit" };
  const rep = jour10(reponse);
  const sansReponse = envois.map(jour10).filter((d) => d && (!rep || d > rep)).length;
  if (sansReponse >= SANS_REPONSE_MAX) return { raison: "deux_sans_reponse" };
  const derniere = plusTard(touches);
  if (derniere && (!rep || rep < derniere) && derniere > plusJours(jour, -ESPACE_JOURS)) return { raison: "espace", jusqu_au: plusJours(derniere, ESPACE_JOURS) };
  return null;
}

const motifDe = (f) => (f.type === "promesse" ? "promesse" : f.x?.motif?.cle || null);
const agentDe = (f) => f.x?.agent_id || null;
const clesAgenceDe = (f) => [f.x?.agence_id ? `id:${f.x.agence_id}` : null, cleAgence(f.x?.agence), agentDe(f) ? `agent:${agentDe(f)}` : null].filter(Boolean);

/**
 * Pure : la file du jour après les garde-fous. `file` : [{ cle, type: appel | mail | promesse, x }], déjà dans l'ordre
 * (la plus urgente d'abord) ; `gardes` : { bloques: { agent_id: { raison, jusqu_au } }, agences_prises: [clé],
 * passees: [{ cle_file, agent_id, raison, jusqu_au }] }. Rend { file, ecartes: { raison: n } }.
 */
export function filtrerLaFile(file = [], gardes = {}, { jour } = {}) {
  const bloques = gardes?.bloques || {};
  const prises = new Set(gardes?.agences_prises || []);
  const passees = (gardes?.passees || []).filter((p) => !p.jusqu_au || p.jusqu_au > jour);
  const ecartes = {};
  const ecarter = (r) => { ecartes[r] = (ecartes[r] || 0) + 1; return false; };
  const vus = new Set();
  const out = file.filter((f) => {
    const agent = agentDe(f);
    // « Pas maintenant » vaut pour l'agent entier ; « Déjà envoyé » et « Mauvais agent », pour cette ligne.
    if (passees.some((p) => p.cle_file === f.cle || (agent && p.agent_id === agent && p.raison === "pas_maintenant"))) return ecarter("passee");
    const b = agent ? bloques[agent] : null;
    if (b) {
      const passe = b.raison === "espace" && (MOTIFS_QUI_PASSENT.has(motifDe(f)) || (motifDe(f) === "engagement" && jour10(f.x?.le) === jour));
      if (!passe) return ecarter(b.raison);
    }
    if (clesAgenceDe(f).some((k) => prises.has(k))) return ecarter("agence_prise");
    // Une ligne par agent (et par agence quand l'agent n'est pas connu) : la première, la plus urgente.
    const qui = agent ? `agent:${agent}` : f.x?.agence_id ? `id:${f.x.agence_id}` : null;
    if (qui && vus.has(qui)) return ecarter("doublon");
    if (qui) vus.add(qui);
    return true;
  });
  return { file: out, ecartes };
}
