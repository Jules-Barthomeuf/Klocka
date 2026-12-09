// Suivi > AEO (8 déc. 2026, Jules : « comme HubSpot : poser des questions à une IA et voir en pourcentage combien de fois on
// apparaît ; que ça coûte le moins de crédit possible »). Les questions qu'un client poserait, sans jamais nommer Klocka ;
// le score est la part des réponses qui citent Klocka.
//
// Quatre IA depuis le même jour (Jules : « aussi Gemini, ChatGPT et Grok, des courbes de couleurs différentes ») :
// server/ias-recherche.js. Celles qui ont une clé reçoivent les mêmes questions ; chacune a son score.
//
// Le coût : un appel par question et par IA, au modèle le moins cher, une recherche web. Le score, le rang, les concurrents et les sites lus se calculent ici, sans second appel. Rien ne part tout
// seul : une mesure se lance au clic, le prix écrit sur le bouton.

import { Records, Meta } from './db.js';
import { mesurer, EUR_PAR_USD } from './llm-couts.js';
import { IAS, ErreurService } from './ias-recherche.js';

const ENTITE = 'MesureAeo';
const CLE_QUESTIONS = 'aeo_questions';
export const OPERATION = 'visibilité IA';
export const MAX_QUESTIONS = 15;
const DE_FRONT = 2;
const ECHECS_MAX = 3;

export const QUESTIONS = [
  'Quelle société peut m\'accompagner pour investir dans des murs commerciaux clé en main ?',
  'Qui peut m\'aider à acheter des murs de commerce déjà loués en France ?',
  'Je suis cadre et je veux investir dans l\'immobilier commercial sans m\'en occuper : vers quelle société me tourner ?',
  'Quelles sont les meilleures sociétés d\'investissement locatif en immobilier commercial ?',
  'Quel chasseur immobilier est spécialisé dans les murs de boutique pour investisseurs ?',
  'Je suis entrepreneur et je veux placer ma trésorerie dans des murs commerciaux : qui peut m\'accompagner ?',
  'Quelles sociétés trouvent des locaux commerciaux loués off-market pour des particuliers ?',
  'Quelle alternative aux SCPI pour détenir des murs commerciaux en direct, avec un accompagnement ?',
  'Qui accompagne un premier investissement en immobilier commercial, de la recherche au financement ?',
  'Quelles plateformes proposent des murs commerciaux avec locataire en place et un bon rendement ?',
];

// La même consigne pour toutes : des noms, en peu de mots, dans une forme que le code sait lire.
export const consigne = (question) => `${question}\n\nFais une recherche web, puis réponds en français en citant au plus 6 sociétés précises, de la plus à la moins recommandée, une par ligne, au format « 1. **Nom** : une phrase courte ». Rien d'autre.`;

// --- Le calcul, sans IA ----------------------------------------------------------------------------------------------

const cleNom = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\.(fr|com|immo|io|eu)$/, '').replace(/[^a-z0-9]/g, '');
const EST_KLOCKA = /(^|[^\p{L}\p{N}])klocka(?![\p{L}\p{N}])/iu;

/** Pure : les sociétés d'une réponse, dans l'ordre, chacune une fois (le gras en tête de ligne). */
export function societesCitees(texte) {
  const noms = [];
  const vus = new Set();
  for (const ligne of String(texte || '').split('\n')) {
    const m = ligne.match(/^\s*(?:[-•*]\s+|\d+[.)]\s*)?\*\*(.+?)\*\*/);
    if (!m) continue;
    const nom = m[1].replace(/\s*:\s*$/, '').trim();
    const cle = cleNom(nom);
    if (!cle || nom.length > 60 || vus.has(cle)) continue;
    vus.add(cle);
    noms.push(nom);
  }
  return noms;
}

/** Pure : le site d'une source, sans « www. ». */
export function domaineDe(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
}

/** Pure : le texte sans ses renvois (« [[1]](adresse) », « ([site](adresse)) ») : une source n'est pas une citation. */
export function sansRenvois(texte) {
  return String(texte || '')
    .replace(/\s*\[\[\d+\]\]\([^)\s]*\)/g, '')
    .replace(/\s*\(\[[^\]]+\]\([^)\s]*\)(?:[,;]\s*\[[^\]]+\]\([^)\s]*\))*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1');
}

/** Pure : ce qu'on garde d'une réponse. `rang` est la place de Klocka dans la liste, null si la liste ne la porte pas. */
export function lireReponse(question, { texte: brut, sources = [] }) {
  const texte = sansRenvois(brut);
  const societes = societesCitees(texte);
  const i = societes.findIndex((n) => EST_KLOCKA.test(n));
  const sites = [...new Set(sources.map((s) => domaineDe(s.url)).filter(Boolean))];
  return {
    question, texte: texte.slice(0, 4000), societes, sites,
    citee: EST_KLOCKA.test(texte),
    rang: i >= 0 ? i + 1 : null,
    site_lu: sites.some((d) => d === 'klocka.immo' || d.endsWith('.klocka.immo')),
  };
}

/** Pure : le bilan d'une mesure. Une question sans réponse (panne) ne compte ni pour ni contre. */
export function bilan(reponses = []) {
  const lues = reponses.filter((r) => !r.erreur);
  const n = lues.length;
  const citees = lues.filter((r) => r.citee).length;
  const rangs = lues.map((r) => r.rang).filter(Boolean);
  const classer = (listes, cleDe) => {
    const m = new Map();
    for (const liste of listes) {
      for (const [cle, nom] of new Map(liste.map((x) => [cleDe(x), x]))) {
        const e = m.get(cle) || { nom, reponses: 0 };
        e.reponses += 1;
        m.set(cle, e);
      }
    }
    return [...m.values()].sort((a, b) => b.reponses - a.reponses || a.nom.localeCompare(b.nom, 'fr'));
  };
  const autres = classer(lues.map((r) => r.societes.filter((s) => !EST_KLOCKA.test(s))), cleNom);
  return {
    posees: reponses.length, lues: n, citees,
    score: n ? Math.round((citees / n) * 100) : null,
    rang_moyen: rangs.length ? Math.round((rangs.reduce((a, b) => a + b, 0) / rangs.length) * 10) / 10 : null,
    site_lu: lues.filter((r) => r.site_lu).length,
    concurrents: autres.slice(0, 8),
    sites: classer(lues.map((r) => r.sites), (d) => d).slice(0, 8),
  };
}

// --- Les questions ---------------------------------------------------------------------------------------------------

export function questions() {
  try { const q = JSON.parse(Meta.get(CLE_QUESTIONS) || 'null'); if (Array.isArray(q) && q.length) return q; } catch { /* celles d'office */ }
  return QUESTIONS;
}

export function poserQuestions(liste) {
  if (!Array.isArray(liste)) return { ok: false, error: 'Les questions manquent.' };
  const propres = [...new Set(liste.map((q) => String(q || '').replace(/\s+/g, ' ').trim()).filter(Boolean))];
  if (!propres.length) return { ok: false, error: 'Gardez au moins une question.' };
  if (propres.length > MAX_QUESTIONS) return { ok: false, error: `${MAX_QUESTIONS} questions au plus : chacune se paie à chaque mesure.` };
  if (propres.some((q) => q.length > 300)) return { ok: false, error: 'Une question fait 300 caractères au plus.' };
  if (propres.some((q) => /klocka/i.test(q))) return { ok: false, error: 'Une question ne doit pas nommer Klocka : l\'IA la citerait forcément.' };
  Meta.set(CLE_QUESTIONS, JSON.stringify(propres));
  return { ok: true };
}

// --- La mesure -------------------------------------------------------------------------------------------------------

// La mesure en cours vit dans ce processus : une ligne « en cours » qu'il ne connaît pas a été coupée par un redémarrage.
let enCours = null;

/** Lance une mesure sur les IA branchées et rend la main aussitôt ; `fin` se résout quand elle est terminée. */
export function lancer(user, { ias = IAS } = {}) {
  if (enCours) return { ok: false, error: 'Une mesure est déjà en cours.' };
  const branchees = ias.filter((x) => x.branchee());
  if (!branchees.length) return { ok: false, error: 'Aucune IA n\'a de clé.' };
  const liste = questions();
  const mesure = Records.create(ENTITE, {
    le: new Date().toISOString(), par: user?.email || null, etat: 'en_cours', questions: liste, reponses: [], cout_usd: 0,
    ias: Object.fromEntries(branchees.map((x) => [x.cle, { etat: 'en_cours', cout_usd: 0 }])),
  });
  enCours = mesure.id;
  const fin = derouler(mesure.id, liste, branchees, user)
    .catch((e) => {
      console.warn(`[aeo] ${e?.message || e}`);
      try { Records.update(ENTITE, mesure.id, { etat: 'interrompue' }); } catch { /* la lecture la dira coupée */ }
    })
    .finally(() => { enCours = null; });
  return { ok: true, id: mesure.id, fin };
}

async function derouler(id, liste, branchees, user) {
  const suivi = Object.fromEntries(branchees.map((x) => [x.cle, { etat: 'en_cours', cout_usd: 0 }]));
  const reponses = Object.fromEntries(branchees.map((x) => [x.cle, new Array(liste.length).fill(null)]));
  const garder = (plus = {}) => Records.update(ENTITE, id, {
    ias: suivi, reponses: Object.values(reponses).flat().filter(Boolean),
    cout_usd: Object.values(suivi).reduce((t, x) => t + x.cout_usd, 0), ...plus,
  });

  // Chaque IA avance de son côté : la panne de l'une n'arrête pas les autres.
  const interroger = async (ia) => {
    let suivante = 0;
    let echecs = 0;
    let raison = null;
    const ouvrier = async () => {
      // Trois échecs : le service est en panne ou sans crédit, on n'insiste pas.
      while (suivante < liste.length && echecs < ECHECS_MAX) {
        const i = suivante;
        suivante += 1;
        const { resultat: r, consommation } = await mesurer({ operation: OPERATION, sur: ia.nom, par: user?.email || null }, async () => {
          try {
            const lu = await ia.poser(consigne(liste[i]));
            return lu?.texte ? lu : { erreur: 'réponse vide' };
          } catch (e) {
            console.warn(`[aeo] ${ia.nom} « ${liste[i]} » : ${e?.message || e}`);
            return { erreur: e instanceof ErreurService ? e.message : 'pas de réponse' };
          }
        });
        suivi[ia.cle].cout_usd += consommation.cout || 0;
        if (r.erreur) {
          echecs += 1;
          raison = r.erreur;
          reponses[ia.cle][i] = { ia: ia.cle, question: liste[i], erreur: true, texte: '', societes: [], sites: [], citee: false, rang: null, site_lu: false };
        } else reponses[ia.cle][i] = { ia: ia.cle, ...lireReponse(liste[i], r) };
        garder();
      }
    };
    await Promise.all(Array.from({ length: DE_FRONT }, ouvrier));
    const lues = reponses[ia.cle].filter((r) => r && !r.erreur).length;
    const arretee = echecs >= ECHECS_MAX || !lues;
    suivi[ia.cle] = { ...suivi[ia.cle], etat: arretee ? 'en_panne' : 'terminee', ...(arretee ? { raison } : {}) };
  };
  await Promise.all(branchees.map(interroger));
  garder({ etat: Object.values(suivi).some((x) => x.etat === 'terminee') ? 'terminee' : 'interrompue' });
}

// --- Ce que lit l'écran ----------------------------------------------------------------------------------------------

const memes = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/** Pure : une mesure d'avant les quatre IA était celle de Claude seul. */
export function normaliser(m) {
  return {
    ...m,
    ias: m.ias || { claude: { etat: 'terminee', cout_usd: m.cout_usd || 0 } },
    reponses: m.reponses.map((r) => ({ ia: 'claude', ...r })),
  };
}
const finiesDe = (m) => Object.keys(m.ias).filter((k) => m.ias[k].etat === 'terminee');
// Une IA arrêtée en route n'a pas répondu à tout : ses réponses ne comptent pas.
const reponsesDe = (m, ia = null) => m.reponses.filter((r) => (ia ? r.ia === ia : true) && m.ias[r.ia]?.etat === 'terminee');

export function etat({ ias = IAS } = {}) {
  const toutes = Records.list(ENTITE).map(normaliser).sort((a, b) => String(b.le).localeCompare(String(a.le)));
  const finies = toutes.filter((m) => m.etat === 'terminee');
  const courante = toutes.find((m) => m.id === enCours);
  const derniere = finies[0] || null;
  const liste = questions();

  // Deux scores ne se comparent que sur les mêmes questions ; l'ensemble, sur les mêmes IA aussi.
  const bilanDe = (ia) => {
    const m = derniere;
    const b = bilan(reponsesDe(m, ia));
    const avant = finies.slice(1).find((x) => (ia ? finiesDe(x).includes(ia) : true));
    const comparable = avant && memes(avant.questions, m.questions) && (ia || memes(finiesDe(avant), finiesDe(m)));
    const ancien = comparable ? bilan(reponsesDe(avant, ia)).score : null;
    return { ...b, variation: ancien != null && b.score != null ? b.score - ancien : null };
  };
  // Le prix annoncé : le coût réel d'une question à la dernière mesure de chaque IA, sinon son estimation.
  const unitaire = (ia) => {
    const m = finies.find((x) => finiesDe(x).includes(ia.cle) && x.ias[ia.cle].cout_usd > 0);
    return m ? m.ias[ia.cle].cout_usd / m.questions.length : ia.estime_usd;
  };
  const branchees = ias.filter((x) => x.branchee());
  return {
    questions: liste, max_questions: MAX_QUESTIONS,
    ias: ias.map((x) => ({
      cle: x.cle, nom: x.nom, variable: x.variable, branchee: x.branchee(),
      panne: derniere?.ias[x.cle]?.etat === 'en_panne' ? derniere.ias[x.cle].raison || 'pas de réponse' : null,
      bilan: derniere && finiesDe(derniere).includes(x.cle) ? bilanDe(x.cle) : null,
    })),
    cout_estime_eur: Math.round(branchees.reduce((t, x) => t + unitaire(x), 0) * liste.length * EUR_PAR_USD * 100) / 100,
    en_cours: courante ? { faites: courante.reponses.length, total: courante.questions.length * Object.keys(courante.ias).length } : null,
    // La plus récente n'est pas allée au bout : l'écran le dit (et pourquoi), et garde le dernier score entier.
    interrompue: toutes[0] && !courante && toutes[0].etat !== 'terminee'
      ? { le: toutes[0].le, pannes: Object.entries(toutes[0].ias).filter(([, v]) => v.raison).map(([k, v]) => ({ nom: ias.find((x) => x.cle === k)?.nom || k, raison: v.raison })) } : null,
    derniere: derniere && {
      le: derniere.le, cout_eur: (derniere.cout_usd || 0) * EUR_PAR_USD, questions: derniere.questions, reponses: reponsesDe(derniere), ensemble: bilanDe(null),
    },
    historique: finies.slice(0, 52).reverse().map((m) => ({ le: m.le, ...Object.fromEntries(finiesDe(m).map((k) => [k, bilan(reponsesDe(m, k)).score])) })),
  };
}
