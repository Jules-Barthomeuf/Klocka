// Le chat qui précède une note (30 nov. 2026, Jules : « rédige-moi un mail à Jordan Gali pour ce bien », écrit juste après
// l'analyse de 2 rue Biscarra, est parti sur KOKOON Mandelieu, le dossier de l'agent) : les dossiers que l'assistant vient
// de consulter, lus dans la mémoire de ses outils (`etat_dossier({"deal_id":…})`), et les derniers échanges. « Ce bien »
// désigne alors le dossier de la conversation, pas celui que le nom d'une personne évoque.

import { cleDuBien, lienPropre } from './modele.js';

const ID = /"(deal_id|projet_id|project_id|dossier_id)"\s*:\s*"?([A-Za-z0-9_-]{1,80})"?/g;

/** Pure : les identifiants de dossier des appels d'outils d'une mémoire, du plus récent au plus ancien (arguments seuls). */
export function idsDeLaMemoire(memoire) {
  const ids = [];
  for (const ligne of String(memoire || '').split('\n')) {
    const args = ligne.split(' → ')[0];
    for (const m of args.matchAll(ID)) ids.push(m[1] === 'deal_id' || m[1] === 'dossier_id' ? { deal_id: m[2] } : { projet_id: m[2] });
  }
  return ids.reverse();
}

/**
 * Les dossiers dont parle le chat maintenant : ceux du dernier message qui en désigne un (les outils de la dernière
 * réponse de l'assistant, ou les fiches liées à un message), au plus `limite`.
 * @param {Array<{role:string, memoire?:string, liens?:Array}>} fil les derniers messages, du plus ancien au plus récent
 * @returns {Array<{cle:string, genre:string, nom:string}>}
 */
export function dossiersDuFil(fil, { limite = 2, cleDe = cleDuBien, propre = lienPropre } = {}) {
  const messages = Array.isArray(fil) ? fil.slice(-12) : [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] || {};
    const cles = [];
    if (m.role === 'assistant' && typeof m.memoire === 'string') for (const id of idsDeLaMemoire(m.memoire)) { const c = cleDe(id); if (c) cles.push(c); }
    if (m.role === 'user' && Array.isArray(m.liens)) for (const l of m.liens) if (/^(deal|projet):/.test(String(l?.cle || ''))) cles.push(String(l.cle));
    const liens = [...new Set(cles)].map((cle) => propre({ cle })).filter((l) => l && l.genre === 'bien');
    const uniques = liens.filter((l, j) => liens.findIndex((x) => x.cle === l.cle) === j);
    if (uniques.length) return uniques.slice(0, limite);
  }
  return [];
}

/** Pure : les derniers échanges du chat, lisibles, au plus `max` signes en partant de la fin. */
export function texteDuFil(fil, { max = 3000, auteur = 'Moi' } = {}) {
  const lignes = [];
  let total = 0;
  for (const m of (Array.isArray(fil) ? fil : []).slice(-6).reverse()) {
    if (m?.role !== 'user' && m?.role !== 'assistant') continue;
    const c = String(m.contenu || '').replace(/\s+\n/g, '\n').trim();
    if (!c) continue;
    const l = `${m.role === 'user' ? auteur : 'Assistant'} : ${c.length > 900 ? `${c.slice(0, 900)}…` : c}`;
    if (total + l.length > max) break;
    lignes.unshift(l);
    total += l.length;
  }
  return lignes.join('\n\n');
}

/** Pure : le fil reçu de l'écran, réduit à ce qui sert (rôle, texte, mémoire des outils, fiches liées). */
export function filPropre(fil) {
  if (!Array.isArray(fil)) return [];
  return fil.slice(-12).filter((m) => m && (m.role === 'user' || m.role === 'assistant')).map((m) => ({
    role: m.role,
    contenu: String(m.contenu ?? '').slice(0, 2000),
    ...(typeof m.memoire === 'string' ? { memoire: m.memoire.slice(0, 9000) } : {}),
    ...(Array.isArray(m.liens) ? { liens: m.liens.slice(0, 8).map((l) => ({ cle: String(l?.cle || '').slice(0, 200), nom: String(l?.nom || '').slice(0, 160) })) } : {}),
  }));
}

const GENERIQUES = new Set(['rue', 'avenue', 'boulevard', 'place', 'chemin', 'route', 'allee', 'impasse', 'quai', 'cours', 'local', 'locaux', 'commerce', 'commercial', 'murs', 'projet', 'dossier', 'centre', 'ville', 'france', 'saint', 'sainte']);
const simple = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Pure : la note nomme-t-elle ce bien (un mot distinctif de son nom : enseigne, rue, ville) ? */
export function nommeDans(texte, nom) {
  const mots = new Set(simple(texte).split(' '));
  return simple(nom).split(' ').some((m) => m.length >= 4 && !GENERIQUES.has(m) && !/^\d+$/.test(m) && mots.has(m));
}
