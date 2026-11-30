// La presse d'un dossier, onglet Presse de l'Analyse (30 nov. 2026, Jules : « voir ce qui est dit dans la presse, par
// exemple pour K-Way à Quimper : un article sur le magasin qui s'est fait piller ; juste des liens sur ce que ça a trouvé »).
//   - Une recherche web sur le locataire à cette adresse et dans cette ville : articles de presse (locale surtout) qui
//     parlent du commerce, du local, de la rue. Seules les adresses que la recherche a réellement vues sont gardées.
//   - Lancée à la première ouverture de l'onglet par l'équipe, gardée trente jours par dossier (PresseDossier), même vide ;
//     « Relancer » la refait. Changer le locataire ou la ville la rend caduque.

import { Records } from '../db.js';

const GARDE = 'PresseDossier';
const JOURS = 30;
const enCours = new Map();
const erreurs = new Map();

const hote = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; } };
const propre = (url) => { try { const u = new URL(String(url).trim()); u.hash = ''; return u.toString().replace(/\/$/, ''); } catch { return null; } };
const sansRequete = (url) => { try { const u = new URL(url); return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`; } catch { return null; } };

// Ce qui n'est pas de la presse : annonces, registres, réseaux, fiches de commerce.
const PAS_DE_LA_PRESSE = /(^|\.)(pappers|societe|infogreffe|annuaire-entreprises\.data\.gouv|verif|manageo|pagesjaunes|yelp|facebook|instagram|linkedin|google|tripadvisor|tiktok|youtube|twitter|x|bodacc|data\.gouv|mappy|leboncoin|seloger|bureauxlocaux|logic-immo|bienici|geolocaux|cessionpme|k-way|kway)\./i;

/** Pure : la consigne de la recherche. */
export function consignePresse({ locataire, ville, adresse = null }) {
  return [
    `Cherche dans la presse (presse locale d'abord : Ouest-France, Le Télégramme, quotidiens régionaux, puis nationale) les articles qui parlent du commerce « ${locataire} » à ${ville}${adresse ? `, ${adresse}` : ''}.`,
    'Tout ce qui peut compter pour un investisseur qui achète les murs : ouverture, fermeture, déménagement, travaux, cambriolage, pillage, incendie, dégradations, procédure collective, conflit, vie de la rue ou du quartier autour du magasin. Seulement des articles sur CE magasin dans CETTE ville (pas l\'enseigne en général, sauf si l\'article parle aussi de ce magasin).',
    'Réponds par une ligne par article, au format exact « date | média | titre | lien | une phrase sur ce que dit l\'article », où lien est l\'URL de l\'article (https://…), recopiée telle que la recherche l\'a donnée. La date au format AAAA-MM-JJ (ou AAAA-MM si le jour manque). Aucun article trouvé : réponds « aucun ». N\'invente aucun article ni aucun lien.',
  ].join('\n');
}

/**
 * Pure : les articles d'une réponse, gardés seulement si la recherche a vu leur adresse (parmi ses sources, à la requête
 * près) et si ce n'est ni un réseau ni une annonce. Un par adresse, du plus récent au plus ancien.
 */
export function articlesDeLaReponse(texte, sources = []) {
  const vus = new Map(sources.map((s) => [sansRequete(s.url), s]).filter(([k]) => k));
  const sortie = [];
  for (const ligne of String(texte || '').split('\n')) {
    const champs = ligne.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').split('|').map((x) => x.trim());
    const iUrl = champs.findIndex((c) => /^<?https?:\/\//i.test(c));
    if (iUrl < 0) continue;
    const url = propre(champs[iUrl].replace(/^<|>$/g, '').replace(/[.,;]+$/, ''));
    const h = url && hote(url);
    if (!h || PAS_DE_LA_PRESSE.test(`${h}.`)) continue;
    const source = vus.get(sansRequete(url));
    if (!source || sortie.some((a) => sansRequete(a.url) === sansRequete(url))) continue;
    const avant = champs.slice(0, iUrl);
    const date = avant.find((c) => /^\d{4}(-\d{2}){0,2}$/.test(c)) || null;
    const restes = avant.filter((c) => c !== date);
    sortie.push({
      url,
      date,
      media: restes.length > 1 ? restes[0] : h,
      titre: restes[restes.length - 1] || source.titre || h,
      resume: champs.slice(iUrl + 1).join(' ').trim() || null,
    });
  }
  return sortie.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

/** Pure : le locataire, la ville et l'adresse d'un dossier, d'après son premier lot. */
export function sujetDuDossier(deal) {
  const val = (x) => (x && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
  const entree = deal?.lots?.[0];
  const lot = entree?.lot || {};
  const a = val(lot.adresse) || {};
  const locataire = String(val(lot.locataire_nom) || '').trim() || null;
  const ville = String(a.ville || entree?.enrichissement?.commune?.nom || '').trim() || null;
  const adresse = [a.rue, [a.code_postal, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null;
  return { locataire, ville, adresse };
}
const cleDe = (s) => `${String(s.locataire || '').toLowerCase()}|${String(s.ville || '').toLowerCase()}`;

/** Cherche la presse sur ce locataire dans cette ville. `chercher` : la recherche web (remplacée dans les tests). */
export async function chercherPresse(sujet, { chercher = null, sur = null } = {}) {
  const appeler = chercher || (async (prompt) => {
    const { invokeLLMGrounded } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    // Claude : ses sources sont les vraies adresses des articles (Gemini ne donne que des redirections Google).
    return (await mesurer({ operation: 'presse du dossier', sur }, () => invokeLLMGrounded({ prompt, via: 'anthropic' }))).resultat;
  });
  const r = await appeler(consignePresse(sujet));
  if (!r) return { ok: false, error: 'La recherche web ne répond pas.' };
  return { ok: true, articles: articlesDeLaReponse(r.final || r.text, r.sources || []) };
}

/**
 * La presse d'un dossier : gardée, sinon cherchée une fois (`lancer` faux : seulement ce qui est gardé ; `relancer` :
 * cherchée à nouveau même si elle est gardée). La recherche prend une à trois minutes : elle tourne en fond et la réponse
 * dit `en_cours` ; l'écran redemande jusqu'à ce qu'elle soit finie. `attendre` : la réponse attend la fin (tests).
 */
export async function presseDuDossier(dealId, { lancer = false, relancer = false, attendre = false, chercher = null } = {}) {
  const deal = Records.findBy('Deal', 'deal_id', dealId);
  if (!deal) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  const sujet = sujetDuDossier(deal);
  const garde = Records.filter(GARDE, { deal_id: dealId })[0] || null;
  const aJour = !!garde && garde.cle === cleDe(sujet);
  const vu = { ok: true, locataire: sujet.locataire, ville: sujet.ville, articles: aJour ? avecMasques(garde.articles, garde.masques) : [], le: aJour ? garde.le : null };
  if (!sujet.locataire || !sujet.ville) return { ...vu, articles: [], le: null, manque: !sujet.locataire ? 'le nom du locataire' : 'la ville' };
  if (enCours.has(dealId)) return attendre ? enCours.get(dealId) : { ...vu, en_cours: true };
  // L'échec de la dernière recherche, dit une fois.
  const echec = erreurs.get(dealId);
  if (echec) { erreurs.delete(dealId); if (!relancer) return { ...vu, error: echec }; }
  if (aJour && !relancer && Date.now() - Date.parse(garde.le) < JOURS * 86400000) return vu;
  if (!lancer && !relancer) return vu;
  const travail = (async () => {
    try {
      const r = await chercherPresse(sujet, { chercher, sur: `deal:${dealId}` });
      if (!r.ok) { erreurs.set(dealId, r.error); return { ...vu, ok: false, error: r.error }; }
      const donnees = { deal_id: dealId, cle: cleDe(sujet), articles: r.articles, le: new Date().toISOString() };
      if (garde) Records.update(GARDE, garde.id, donnees); else Records.create(GARDE, donnees);
      return { ...vu, articles: avecMasques(r.articles, garde?.masques), le: donnees.le };
    } catch (e) {
      const error = `La recherche n'a pas abouti : ${e?.message || e}`;
      erreurs.set(dealId, error);
      return { ...vu, ok: false, error };
    } finally { enCours.delete(dealId); }
  })();
  enCours.set(dealId, travail);
  return attendre ? travail : { ...vu, en_cours: true };
}

/** Pure : les articles, chacun avec `masque` (masqué article par article par l'équipe, 30 nov. 2026, Jules). */
export const avecMasques = (articles = [], masques = []) => {
  const m = new Set(masques || []);
  return (articles || []).map((a) => ({ ...a, masque: m.has(a.url) }));
};

/** Les articles gardés et montrés d'un dossier, sans rien lancer (le client, le lien public d'un projet). */
export function presseGardee(dealId) {
  if (!dealId) return [];
  const g = Records.filter(GARDE, { deal_id: dealId })[0];
  return avecMasques(g?.articles, g?.masques).filter((a) => !a.masque).map(({ masque, ...a }) => a);
}

/** Masque ou remontre un article du dossier (par son adresse). La liste survit aux relances de la recherche. */
export function masquerArticle(dealId, url, masque = true) {
  const g = Records.filter(GARDE, { deal_id: dealId })[0];
  if (!g) return { ok: false, statut: 404, error: 'Aucune presse pour ce dossier.' };
  if (!(g.articles || []).some((a) => a.url === url)) return { ok: false, statut: 404, error: 'Article introuvable.' };
  const masques = new Set(g.masques || []);
  if (masque) masques.add(url); else masques.delete(url);
  Records.update(GARDE, g.id, { masques: [...masques] });
  return { ok: true, articles: avecMasques(g.articles, [...masques]) };
}
