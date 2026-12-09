// Couche IA de l'application, avec deux fournisseurs interchangeables.
//
// Choix du fournisseur :
//   - LLM_PROVIDER=gemini|anthropic force explicitement ;
//   - sans consigne, Anthropic l'emporte si sa clé est là ;
//   - sinon, la première clé présente gagne (GEMINI_API_KEY puis
//     ANTHROPIC_API_KEY) ;
//   - sans aucune clé, chaque appel renvoie une réponse factice pour que
//     l'application reste utilisable hors ligne.

// Chargé ici aussi pour que les modules restent utilisables hors du serveur
// (scripts, tests) sans dépendre de l'ordre des imports.
import 'dotenv/config';
import { corrigerKlocka, VOCABULAIRE } from './klocka-nom.js';
import Anthropic from '@anthropic-ai/sdk';
import { enregistrerUsage, mesurer } from './llm-couts.js';
import { createHash } from 'node:crypto';
import { Records } from './db.js';
import { MODELE_LEGER } from './modeles.js';

// Les tests ne parlent jamais à un vrai modèle (6 déc. 2026) : `dotenv/config` leur donnait les clés de .env, et chaque
// `npm test` envoyait une vingtaine d'appels payés ; le samedi 5 déc., ~80 lancements par les sessions de développement
// ont fait les 17 $ de la facture. TEST_IA_REELLE=1 rouvre les modèles pour un essai voulu.
const SANS_IA_EN_TEST = !!process.env.NODE_TEST_CONTEXT && process.env.TEST_IA_REELLE !== '1';
const cleHorsTest = (v) => (SANS_IA_EN_TEST ? '' : v || '');
const GEMINI_KEY = cleHorsTest(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY);
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
const ANTHROPIC_KEY = cleHorsTest(process.env.ANTHROPIC_API_KEY);
// Sonnet par défaut : Opus coûtait deux fois et demie plus cher au jeton, décidé le 24 septembre.
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';

function pickProvider() {
  const forced = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  if (forced === 'gemini') return GEMINI_KEY ? 'gemini' : 'none';
  if (forced === 'anthropic' || forced === 'claude') return ANTHROPIC_KEY ? 'anthropic' : 'none';
  // Anthropic l'emporte quand les deux clés sont présentes. L'inverse était un
  // piège : ajouter une clé Anthropic sans toucher à LLM_PROVIDER ne changeait
  // rien, et le service continuait d'appeler Gemini jusqu'à épuiser son quota.
  if (ANTHROPIC_KEY) return 'anthropic';
  if (GEMINI_KEY) return 'gemini';
  return 'none';
}

export const provider = pickProvider();
export const llmEnabled = provider !== 'none';
export const llmModel = provider === 'gemini' ? GEMINI_MODEL : provider === 'anthropic' ? ANTHROPIC_MODEL : null;

export function llmStatus() {
  return {
    enabled: llmEnabled,
    provider,
    model: llmModel,
    label: llmEnabled ? `${provider === 'gemini' ? 'Gemini' : 'Claude'} (${llmModel})` : 'désactivée',
  };
}

const anthropic =
  provider === 'anthropic'
    ? // Le SDK réessaie lui-même les 429, les 5xx et les coupures réseau ; on
      // lui laisse plus de tentatives que les deux par défaut, l'extraction
      // arrivant par rafales. Le délai couvre les réponses longues.
      new Anthropic({ apiKey: ANTHROPIC_KEY, maxRetries: 4, timeout: 10 * 60 * 1000 })
    : null;


/** Pure : un résultat d'outil qui est un échec (refus ok:false, erreur levée, champ error ou erreur). */
const estResultatEnEchec = (r) => !!(r && typeof r === 'object' && (r.ok === false || r.error || r.erreur));

// Les tests de la boucle d'outils remplacent le client (12 oct. 2026) : seulement sous `node --test`.
let clientAgentDeTest = null;
export function brancherClientAgentPourTests(client) { clientAgentDeTest = process.env.NODE_TEST_CONTEXT ? client : null; }
// Les tests qui ont besoin d'une vraie lecture remplacent invokeLLM (6 déc. 2026) : seulement sous `node --test` ;
// la fonction rend undefined pour laisser la valeur de remplissage.
let lectureDeTest = null;
export function brancherLecturePourTests(fn) { lectureDeTest = process.env.NODE_TEST_CONTEXT ? fn : null; }
/** Une lecture de test est-elle branchée ? (les gardes « sans IA » la laissent passer). */
export const lectureBranchee = () => !!lectureDeTest;

// ---------------------------------------------------------------------------
// Utilitaires communs
// ---------------------------------------------------------------------------

// Parse a JSON object out of a model reply, tolerating ```json fences and prose.
function parseJsonLoose(text) {
  if (!text) return null;
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const first = t.indexOf('{');
    const last = t.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(t.slice(first, last + 1));
      } catch {
        /* fall through */
      }
    }
  }
  // Deux objets à la suite, le second corrigé (« {…}\n\nCorrection : … {…} », 20 nov. 2026, rangement d'une note) :
  // le dernier objet complet qui se lit.
  const objets = objetsDe(t);
  for (let i = objets.length - 1; i >= 0; i--) {
    try { return JSON.parse(objets[i]); } catch { /* le précédent */ }
  }
  return null;
}

/** Les objets JSON de premier niveau d'un texte, accolades comptées hors des chaînes. */
function objetsDe(t) {
  const out = [];
  let prof = 0; let debut = -1; let chaine = false; let echappe = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (chaine) {
      if (echappe) echappe = false;
      else if (c === '\\') echappe = true;
      else if (c === '"') chaine = false;
      continue;
    }
    if (c === '"' && prof > 0) chaine = true;
    else if (c === '{') { if (prof === 0) debut = i; prof++; }
    else if (c === '}' && prof > 0) { prof--; if (prof === 0) out.push(t.slice(debut, i + 1)); }
  }
  return out;
}

// Placeholder value generator matching a Base44 response_json_schema shape.
function stubFromSchema(schema) {
  if (!schema || typeof schema !== 'object') return '[réponse IA indisponible : aucune clé API configurée]';
  const type = schema.type;
  if (type === 'object') {
    const out = {};
    for (const [key, prop] of Object.entries(schema.properties || {})) {
      out[key] = stubFromSchema(prop);
    }
    return out;
  }
  if (type === 'array') return [];
  if (type === 'number' || type === 'integer') return 0;
  if (type === 'boolean') return false;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  return '[IA non configurée]';
}

function jsonSystemPrompt(schema) {
  return (
    'Tu réponds UNIQUEMENT avec un objet JSON valide correspondant exactement au schéma fourni. ' +
    'Aucun texte hors du JSON, aucune balise de code.\n\nSchéma:\n' +
    JSON.stringify(schema)
  );
}

// ---------------------------------------------------------------------------
// Gemini (API Google AI — endpoint generateContent)
// ---------------------------------------------------------------------------

const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
// Le quota gratuit de Gemini se compte par modèle (26 nov. 2026 : gemini-3.6-flash épuisé pour la journée, gemini-2.5-flash
// encore libre, Mistral sans budget) : un modèle épuisé passe la main à celui de secours jusqu'à l'heure dite par Google.
const GEMINI_MODEL_SECOURS = (process.env.GEMINI_MODEL_SECOURS || 'gemini-2.5-flash').trim();
const urlGemini = (modele) => `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`;
const epuiseJusqua = new Map();
const modeleGeminiLibre = () => (GEMINI_MODEL_SECOURS && (epuiseJusqua.get(GEMINI_MODEL) || 0) > Date.now() ? GEMINI_MODEL_SECOURS : GEMINI_MODEL);

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Délai conseillé par Google dans une erreur 429 (RetryInfo), sinon null.
const DELAI_MAX_ATTENTE_MS = 60_000;

function delaiRetryDe(data) {
  const details = data?.error?.details || [];
  for (const d of details) {
    const m = String(d?.retryDelay || '').match(/^(\d+(?:\.\d+)?)s$/);
    if (m) return Math.ceil(Number(m[1]) * 1000);
  }
  return null;
}

async function geminiGenerate({ systemInstruction, contents, tools, json, tentatives = null }) {
  const body = {
    contents,
    ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
    ...(tools?.length ? { tools: [{ functionDeclarations: tools }] } : {}),
    generationConfig: {
      maxOutputTokens: 8192,
      // On demande du JSON par le type MIME plutôt que par responseSchema : les
      // schémas de l'app viennent de Base44 et ne respectent pas toujours le
      // sous-ensemble OpenAPI strict qu'exige responseSchema (qui répond 400).
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };

  // Le palier gratuit de Gemini plafonne à ~20 requêtes/minute : un dépôt de
  // plusieurs documents les enchaîne et tombe vite en 429. Plutôt que de faire
  // échouer le document, on attend et on réessaie (délai conseillé par Google,
  // sinon backoff progressif). Les 5xx passagers profitent du même filet.
  // `tentatives: 1` : les usages interactifs (la dictée) préfèrent échouer
  // tout de suite et garder le texte brut plutôt qu'attendre un palier 429.
  const MAX_TENTATIVES = tentatives || 4;
  let derniereErreur = null;

  let modele = modeleGeminiLibre();
  for (let tentative = 1; tentative <= MAX_TENTATIVES; tentative++) {
    const resp = await fetch(urlGemini(modele), {
      method: 'POST',
      headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      compter(modele, data?.usageMetadata);
      return data;
    }

    derniereErreur = new Error(data?.error?.message || `Gemini a répondu ${resp.status}`);
    const retryable = resp.status === 429 || resp.status >= 500;
    if (!retryable || tentative === MAX_TENTATIVES) break;

    const delai = delaiRetryDe(data) ?? [3000, 12000, 30000][tentative - 1];
    // Un quota du jour épuisé (26 nov. 2026 : « nouvel essai dans 59926 s ») : Gemini demande d'attendre des heures, la
    // requête restait suspendue et chaque morceau d'appel avec elle. Au-delà d'une minute, on renonce tout de suite.
    if (delai > DELAI_MAX_ATTENTE_MS && resp.status === 429 && modele !== GEMINI_MODEL_SECOURS && GEMINI_MODEL_SECOURS) {
      epuiseJusqua.set(modele, Date.now() + delai);
      console.warn(`[llm] Gemini ${modele} : quota épuisé, ${GEMINI_MODEL_SECOURS} prend le relais`);
      modele = GEMINI_MODEL_SECOURS;
      tentative -= 1;
      continue;
    }
    if (delai > DELAI_MAX_ATTENTE_MS) {
      derniereErreur = new Error(`Gemini : quota épuisé, de nouveau disponible dans ${Math.round(delai / 3600000)} h environ.`);
      console.warn(`[llm] Gemini ${resp.status} : quota épuisé (attente demandée ${Math.round(delai / 1000)} s), abandon`);
      break;
    }
    console.warn(
      `[llm] Gemini ${resp.status} (tentative ${tentative}/${MAX_TENTATIVES}) — nouvel essai dans ${Math.round(delai / 1000)} s`
    );
    await attendre(delai);
  }

  throw derniereErreur;
}

function geminiParts(data) {
  return data?.candidates?.[0]?.content?.parts || [];
}

// ---------------------------------------------------------------------------
// Génération avec recherche web (grounding Google Search).
//
// Les deux fournisseurs savent chercher, chacun avec son outil : Google Search
// côté Gemini, l'outil de recherche hébergé côté Anthropic. La réponse est du
// texte libre accompagné des sources consultées — jamais du JSON strict, que
// la recherche interdit des deux côtés. Renvoie null si aucun fournisseur
// n'est configuré : l'appelant traite l'étape comme simplement absente.
// ---------------------------------------------------------------------------

// Le nombre de recherches d'un appel : 5 par défaut (RECHERCHE_WEB_MAX), moins quand l'appelant le dit (3 déc. 2026 :
// la préparation des cartes de la Prospection en demande 2 ; le 2 déc., 1 245 recherches en ligne, 12,45 $ à elles seules).
// Deux par défaut depuis le 3 déc. 2026 au soir (Jules : « que l'application marche avec 10 $ par jour ») : une recherche
// de plus, ce sont ses pages lues qui entrent dans la question.
function plafondRecherches(voulu) {
  const defaut = Math.max(1, Number(process.env.RECHERCHE_WEB_MAX) || 2);
  const n = Number(voulu);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), defaut) : defaut;
}

// La recherche légère (3 déc. 2026, Jules : « le max utile sans être aussi coûteux ») : les cartes de la Prospection
// (noms, photos, page de la personne, site d'une agence) cherchent avec Haiku 5.5, vingt fois moins cher au jeton que
// Sonnet. Essayé le même jour : Haiku 5.5 accepte la version actuelle de l'outil mais n'y lance aucune recherche ; avec
// la version de base (web_search_20250305), il cherche et répond. RECHERCHE_LEGERE_MODELE règle le modèle.
export const MODELE_RECHERCHE_LEGERE = (process.env.RECHERCHE_LEGERE_MODELE || 'claude-haiku-5-5').trim();
// Le modèle des tâches mécaniques : server/modeles.js.
export { MODELE_LEGER };
const outilRecherche = (modele) => (/haiku/.test(modele) ? 'web_search_20250305' : 'web_search_20260209');

/** Recherche web côté Anthropic : outil serveur, exécuté chez eux. */
async function rechercheAnthropic(prompt, { recherches = null, modele = null } = {}) {
  // Toutes les recherches sur le modèle léger (3 déc. 2026) : les pages lues entrent dans la question, vingt fois moins
  // chères qu'avec Sonnet. Un appelant peut encore demander un autre modèle.
  const choisi = modele || MODELE_RECHERCHE_LEGERE;
  const message = await anthropic.messages.create({
    model: choisi,
    max_tokens: 16000,
    // Cinq recherches au plus par appel (3 déc. 2026) : sans limite, le modèle cherchait tant qu'il voulait et chaque
    // page lue entrait dans la question (90 000 jetons par appel le 18 novembre). RECHERCHE_WEB_MAX règle le nombre.
    tools: [{ type: outilRecherche(choisi), name: 'web_search', max_uses: plafondRecherches(recherches) }],
    messages: [{ role: 'user', content: prompt }],
  });
  compter(choisi, message.usage);

  const blocs = message.content || [];
  const text = blocs
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();

  // Les résultats arrivent dans des blocs dédiés. En cas d'échec, `content`
  // est un objet d'erreur et non une liste : on ne l'indexe pas à l'aveugle.
  const sources = [];
  for (const bloc of blocs) {
    if (bloc.type !== 'web_search_tool_result' || !Array.isArray(bloc.content)) continue;
    for (const r of bloc.content) {
      if (r?.url) sources.push({ titre: r.title || r.url, url: r.url });
    }
  }

  if (!text) return null;
  // La réponse seule, sans ce que le modèle dit avant ses recherches (« Je vais chercher… ») : les textes d'après le
  // dernier résultat de recherche.
  const dernier = blocs.map((b) => b.type).lastIndexOf('web_search_tool_result');
  // Les morceaux d'un texte cité se suivent : recollés bout à bout, pas à la ligne.
  const final = blocs.slice(dernier + 1).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return {
    text,
    final: final || text,
    // Dédoublonné par URL : une même source revient souvent plusieurs fois.
    sources: sources.filter((s, i, arr) => arr.findIndex((x) => x.url === s.url) === i),
  };
}

/** Recherche web côté Gemini : la recherche Google intégrée (google_search). */
async function rechercheGemini(prompt) {
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { maxOutputTokens: 8192 },
  };
  const resp = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: { 'x-goog-api-key': GEMINI_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini a répondu ${resp.status}`);
  }
  compter(GEMINI_MODEL, data?.usageMetadata);

  const meta = data?.candidates?.[0]?.groundingMetadata;
  const sources = (meta?.groundingChunks || [])
    .map((c) => c?.web)
    .filter(Boolean)
    // Gemini donne une adresse de redirection Google et, en titre, le site lu : le titre sert de nom.
    .map((w) => ({ titre: w.title || w.uri, url: w.uri }))
    // Dédupliqué par URL : un même site est souvent cité plusieurs fois.
    .filter((s, i, arr) => arr.findIndex((x) => x.url === s.url) === i);

  const text = geminiText(data);
  if (!text) return null;
  return { text, sources, via: 'gemini' };
}

/**
 * La recherche web, à part du reste (16 nov. 2026, Jules : « connecter Gemini pour cette recherche ») : RECHERCHE_WEB=gemini
 * l'envoie à Gemini et sa recherche Google, quel que soit LLM_PROVIDER ; si Gemini ne répond pas (panne, quota), elle repasse
 * par Claude. `via` force un fournisseur (comparaison).
 */
// `operation` (3 déc. 2026) : la recherche écrit sa propre ligne au journal des coûts, sous ce nom, au lieu de se
// fondre dans la requête qui l'a lancée (ou de se perdre quand elle finit après la réponse).
export async function invokeLLMGrounded({ operation = null, sur = null, ...opts } = {}) {
  if (!operation) return rechercheWeb(opts);
  return (await mesurer({ operation, sur }, () => rechercheWeb(opts))).resultat;
}

// Une même question cherchée deux fois en un mois rend la réponse gardée (3 déc. 2026) : avis, société, presse, liens
// d'un locataire se redemandaient à chaque ouverture. RECHERCHE_WEB_GARDE_JOURS=0 la coupe.
const GARDE_RECHERCHE_JOURS = Number(process.env.RECHERCHE_WEB_GARDE_JOURS ?? 30);
function cleRecherche(prompt, recherches, modele, via) {
  return createHash('sha256').update(JSON.stringify([String(prompt || ''), recherches || null, modele || null, via || null])).digest('hex').slice(0, 40);
}

// `fraiche` (8 déc. 2026) : sans la réponse gardée, pour une mesure qui se répète (Suivi > AEO).
async function rechercheWeb(opts = {}) {
  if (opts.fraiche || !GARDE_RECHERCHE_JOURS || process.env.NODE_TEST_CONTEXT) return rechercheWebFraiche(opts);
  const cle = cleRecherche(opts.prompt, opts.recherches, opts.modele, opts.via);
  try {
    const garde = Records.findBy('RechercheWeb', 'cle', cle);
    if (garde?.resultat && Date.now() - Date.parse(garde.le || 0) < GARDE_RECHERCHE_JOURS * 86400000) return { ...garde.resultat, garde: true };
  } catch { /* la garde ne doit jamais empêcher de chercher */ }
  const r = await rechercheWebFraiche(opts);
  if (r?.text) {
    try {
      Records.create('RechercheWeb', { cle, resultat: r, le: new Date().toISOString() });
      Records.elaguer('RechercheWeb', 3000);
    } catch { /* idem */ }
  }
  return r;
}

async function rechercheWebFraiche({ prompt, via = null, recherches = null, modele = null } = {}) {
  const voulu = String(via || process.env.RECHERCHE_WEB || provider || '').trim().toLowerCase();
  if (voulu === 'gemini' && GEMINI_KEY) {
    try {
      return await rechercheGemini(prompt);
    } catch (e) {
      if (via || !ANTHROPIC_KEY) throw e;
      console.warn(`[recherche web] Gemini : ${e?.message || e} ; repli sur Claude.`);
      return { ...(await rechercheAnthropic(prompt, { recherches, modele })), via: 'anthropic' };
    }
  }
  if ((voulu === 'anthropic' || voulu === 'claude' || provider === 'anthropic') && ANTHROPIC_KEY) {
    const r = await rechercheAnthropic(prompt, { recherches, modele });
    return r ? { ...r, via: 'anthropic' } : r;
  }
  if (GEMINI_KEY) return rechercheGemini(prompt);
  return null;
}

// La consommation, ramenée à un vocabulaire commun aux deux fournisseurs.
function compter(modele, usage) {
  if (!usage) return;
  enregistrerUsage(modele, {
    entree: usage.input_tokens ?? usage.promptTokenCount ?? 0,
    sortie: usage.output_tokens ?? usage.candidatesTokenCount ?? 0,
    cache_lecture: usage.cache_read_input_tokens ?? usage.cachedContentTokenCount ?? 0,
    cache_ecriture: usage.cache_creation_input_tokens ?? 0,
    // Une écriture gardée une heure coûte deux fois l'entrée, pas 1,25 fois (3 déc. 2026) : le compteur sous-estimait.
    cache_ecriture_1h: usage.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    recherches: usage.server_tool_use?.web_search_requests ?? 0,
  });
}

function geminiText(data) {
  return geminiParts(data)
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();
}

// Anthropic tool defs ({name, description, input_schema}) -> Gemini
// functionDeclarations ({name, description, parameters}). Gemini rejects the
// JSON-Schema keywords below, so they are stripped.
function toGeminiTools(tools = []) {
  const clean = (schema) => {
    if (!schema || typeof schema !== 'object') return undefined;
    const { $schema, additionalProperties, ...rest } = schema;
    if (rest.properties) {
      rest.properties = Object.fromEntries(
        Object.entries(rest.properties).map(([k, v]) => [k, clean(v) ?? v])
      );
    }
    if (rest.items) rest.items = clean(rest.items) ?? rest.items;
    return rest;
  };
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: clean(t.input_schema || t.parameters) || { type: 'object', properties: {} },
  }));
}

// ---------------------------------------------------------------------------
// InvokeLLM
// ---------------------------------------------------------------------------

/**
 * Core LLM call used by InvokeLLM.
 * @param {object} opts
 * @param {string} opts.prompt
 * @param {object} [opts.response_json_schema] - when present, returns a parsed object
 * @param {string[]} [opts.file_urls] - resolved to text and appended to the prompt
 * @param {function} [opts.resolveFileText] - async (url) => string
 */
/**
 * Une réponse du modèle inutilisable (12 oct. 2026, phase 0) : plus de valeurs
 * vides rendues en silence (« [IA non configurée] », 0, []) ; l'erreur est
 * dite, gardée dans le journal des échanges (Suivi > Chat, « Appels directs »),
 * et l'appelant la reçoit.
 */
export class ErreurIA extends Error {
  constructor(message, details = {}) { super(message); this.name = 'ErreurIA'; Object.assign(this, details); }
}
async function signalerErreurIA(message, { prompt = '', texte = '', modele = null } = {}) {
  console.error(`[ia] ${message}`);
  try {
    const { noterEchange } = await import('./ak/journal-echanges.js');
    noterEchange({ chat: 'modele', messages: [{ role: 'user', content: String(prompt || '').slice(0, 6000) }], reponse: String(texte || '').slice(0, 4000), erreur: message, modele });
  } catch { /* le journal ne doit pas masquer l'erreur */ }
  return new ErreurIA(message);
}

// L'effort « low » par défaut (3 déc. 2026, Jules : « le plus lean possible ») : la réflexion se paie au prix de la
// sortie, et la plupart des appels mettent en forme, trient ou résument. Une lecture de pièce demande « high ».
export async function invokeLLM({ prompt, response_json_schema, file_urls, resolveFileText, effort = 'low', modele = null, max_tokens = 16000, reflexion = true } = {}) {
  const wantsJson = !!response_json_schema;

  if (lectureDeTest) { const r = await lectureDeTest({ prompt, response_json_schema, file_urls, modele }); if (r !== undefined) return r; }
  if (!llmEnabled) {
    // Les tests tournent sans clé et lisent ces valeurs de remplissage ; ailleurs, c'est une configuration manquante.
    if (process.env.NODE_TEST_CONTEXT) return wantsJson ? stubFromSchema(response_json_schema) : stubFromSchema(null);
    throw await signalerErreurIA("Aucune clé IA configurée (ANTHROPIC_API_KEY ou GEMINI_API_KEY) : rien n'a été demandé au modèle.", { prompt });
  }

  let fullPrompt = prompt || '';

  if (Array.isArray(file_urls) && file_urls.length && resolveFileText) {
    for (const url of file_urls) {
      try {
        const text = await resolveFileText(url);
        if (text) fullPrompt += `\n\n--- Contenu du fichier (${url}) ---\n${text}`;
      } catch {
        /* ignore unreadable files */
      }
    }
  }

  const system = wantsJson ? jsonSystemPrompt(response_json_schema) : undefined;
  let text;

  if (provider === 'gemini') {
    const data = await geminiGenerate({
      systemInstruction: system,
      contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
      json: wantsJson,
    });
    text = geminiText(data);
  } else {
    // `modele` : un modèle plus rapide pour une lecture courte où l'attente se voit (le mode appel).
    const choisi = modele || ANTHROPIC_MODEL;
    const demander = (plafond) => anthropic.messages.create({
      model: choisi,
      // `max_tokens` : 16 000 d'ordinaire ; plus pour une longue synthèse, où la réflexion seule peut tout prendre (le récap du matin).
      max_tokens: plafond,
      // `effort` règle la profondeur de réflexion du modèle, donc les jetons de
      // sortie — les plus chers. « low » sur un geste mécanique : mettre en
      // forme une valeur déjà lue, trier un mail, ranger une phrase. Jamais sur
      // une lecture de pièce, où le raisonnement est le travail.
      ...(effort ? { output_config: { effort } } : {}),
      // `reflexion: false` (7 déc. 2026) : une lecture de deux mots pendant l'appel. Avec un petit plafond, la réflexion
      // prenait toute la place : 102 réponses coupées dans la journée, payées deux fois et perdues. Haiku 5.5 seul
      // accepte qu'on la coupe ; un autre modèle la garde.
      ...(!reflexion && /haiku-5-5/.test(choisi) ? { thinking: { type: 'disabled' } } : {}),
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: fullPrompt }],
    });
    const lireTexte = (m) => (m.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    let message = await demander(max_tokens);
    compter(choisi, message.usage);
    text = lireTexte(message);
    // Coupé au plafond avant d'avoir fini son JSON (la réflexion a tout pris) : une seconde fois, avec deux fois plus de place.
    if (wantsJson && message.stop_reason === 'max_tokens' && parseJsonLoose(text) == null) {
      message = await demander(Math.min(64000, max_tokens * 2));
      compter(choisi, message.usage);
      text = lireTexte(message);
    }
    if (wantsJson && parseJsonLoose(text) == null) {
      throw await signalerErreurIA(`Le modèle n'a pas rendu de JSON lisible${message.stop_reason === 'max_tokens' ? ` : coupé à ${Math.min(64000, max_tokens * 2)} jetons` : message.stop_reason ? ` (arrêt : ${message.stop_reason})` : ''}.`, { prompt: fullPrompt, texte: text, modele: choisi });
    }
  }

  if (wantsJson) {
    const parsed = parseJsonLoose(text);
    if (parsed != null) return parsed;
    throw await signalerErreurIA("Le modèle n'a pas rendu de JSON lisible.", { prompt: fullPrompt, texte: text, modele: provider === 'gemini' ? GEMINI_MODEL : modele || ANTHROPIC_MODEL });
  }
  return text;
}

// ---------------------------------------------------------------------------
// Lecture de document (PDF / image)
// ---------------------------------------------------------------------------

/**
 * Envoie un document binaire au modèle et renvoie sa réponse texte.
 * Sert à transcrire les fiches scannées : les deux fournisseurs acceptent
 * nativement les PDF et les images, ce qui évite un moteur d'OCR séparé.
 * @param {object} opts
 * @param {Buffer} opts.buffer
 * @param {string} opts.mimetype - ex. application/pdf, image/jpeg
 * @param {string} opts.prompt
 */
// Ce que le modèle lit tel quel : le PDF et les images courantes. Tout le
// reste — texte, mail .eml, Word, RTF — passe d'abord par le convertisseur de
// la pré-analyse (ingest.js) et arrive au modèle comme du texte. Sans cela, un
// bail en .docx partait comme « image » et l'API le refusait : « Échec » sans
// explication pour la personne qui l'avait déposé.
const LISIBLE_NATIF = (m) => m === 'application/pdf' || /^image\/(jpeg|png|gif|webp)$/.test(String(m || ''));

// Le cache de prompt : un document déjà envoyé est relu à un dixième du prix
// pendant une heure. La condition est que le bloc marqué soit en TÊTE de la
// requête et identique au caractère près — d'où l'ordre document puis consigne
// partout ici. L'écriture coûte un quart de plus que l'envoi normal : on ne
// marque que les pièces, jamais une consigne de quelques lignes.
// Un PDF envoyé tel quel voit chacune de ses pages rendue en image, en plus de
// son texte : trois fois plus de jetons pour la même lecture. Quand la couche
// texte est dense — un bail, un PV d'AG, un règlement — on envoie le texte,
// borné page par page pour que les citations gardent leur « p. 12 ». Un scan
// n'a pas de couche texte : il repart en image, comme avant.
// KLOCKA_PDF_NATIF=1 rétablit l'ancien comportement partout.
const PDF_TOUJOURS_NATIF = process.env.KLOCKA_PDF_NATIF === '1';
async function texteDuPdf(buffer, mimetype) {
  if (PDF_TOUJOURS_NATIF || mimetype !== 'application/pdf' || !buffer?.length) return null;
  try {
    const { coucheTexteDuPdf } = await import('./deal/ingest.js');
    return await coucheTexteDuPdf(buffer);
  } catch {
    return null;
  }
}

// Le cache d'une heure coûte deux fois l'entrée ; celui de cinq minutes, 1,25 fois, et chaque relecture le prolonge
// (3 déc. 2026). Une pièce lue par plusieurs grilles à la suite tient en cinq minutes ; l'heure reste au chat des
// documents, où l'on revient poser une question.
const CACHE = { type: 'ephemeral' };
const CACHE_LONG = { type: 'ephemeral', ttl: '1h' };
const enCache = (bloc) => ({ ...bloc, cache_control: CACHE });
const enCacheLong = (bloc) => ({ ...bloc, cache_control: CACHE_LONG });

async function texteDeLaPiece({ buffer, mimetype, nom }) {
  // Import différé : ingest.js dépend de vision.js, qui dépend de ce fichier.
  const { ingerer } = await import('./deal/ingest.js');
  const lu = await ingerer({ buffer, filename: nom || 'document', mimetype });
  const texte = String(lu?.texte || '').trim();
  if (!texte) throw new Error(`« ${nom || 'ce document'} » ne contient pas de texte lisible (${mimetype || 'format inconnu'}).`);
  return texte;
}

/**
 * Transcrit un enregistrement du micro, mot pour mot. Sert à la dictée dans
 * les navigateurs qui n'ont pas la reconnaissance vocale (Firefox) : ils
 * enregistrent, on transcrit ici. Gemini lit l'audio ; Claude non.
 * @param {{buffer: Buffer, mimetype?: string}} audio
 * @returns {Promise<string>}
 */
const MISTRAL_KEY = cleHorsTest(process.env.MISTRAL_API_KEY).trim();
const VOXTRAL_MODEL = (process.env.VOXTRAL_MODEL || 'voxtral-mini-latest').trim();

/** L'audio transcrit par Voxtral (Mistral) : rapide, français, déjà ponctué. */
// Les noms de Klocka et de l'équipe, reconnus dès la transcription (16 oct. 2026) : `context_bias` de Voxtral,
// un mot par entrée, séparés par des virgules (vérifié en réel : « Coralie Guillot » devient « Coralie Guillaud »).
// Un modèle qui ne le prend pas renvoie 400 : on retranscrit sans, et la correction d'après fait le reste.
let biaisRefuse = false;
async function voxtralTranscrire({ buffer, mimetype, biais = !biaisRefuse }) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), mimetype.includes('wav') ? 'audio.wav' : 'audio');
  form.append('model', VOXTRAL_MODEL);
  form.append('language', 'fr');
  if (biais) form.append('context_bias', VOCABULAIRE.join(','));
  const r = await fetch('https://api.mistral.ai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${MISTRAL_KEY}` },
    body: form,
    signal: AbortSignal.timeout(60000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok && biais && r.status === 400 && /context.?bias/i.test(JSON.stringify(data))) {
    biaisRefuse = true;
    console.warn(`[voxtral] ${VOXTRAL_MODEL} refuse context_bias : transcription sans`);
    return voxtralTranscrire({ buffer, mimetype, biais: false });
  }
  if (!r.ok) throw Object.assign(new Error(data?.message || `Voxtral a répondu ${r.status}.`), { statut: r.status });
  if (data?.usage?.prompt_audio_seconds) console.log(`[voxtral] ${data.usage.prompt_audio_seconds} s d'audio transcrits (${VOXTRAL_MODEL})`);
  return String(data?.text || '').trim();
}

/**
 * Les voix d'un enregistrement (16 oct. 2026) : Voxtral sépare les locuteurs (`diarize`) et date chaque
 * segment ; `speaker_id` reste le même sur tout l'enregistrement. Vérifié en réel sur deux voix.
 * @returns {Promise<{start:number, end:number, speaker_id:string}[]>}
 */
export async function voxtralLocuteurs({ buffer, mimetype = 'audio/wav' }) {
  if (!MISTRAL_KEY) throw new Error('Voxtral (MISTRAL_API_KEY) est nécessaire pour séparer les voix.');
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), 'audio.wav');
  form.append('model', VOXTRAL_MODEL);
  form.append('language', 'fr');
  form.append('diarize', 'true');
  form.append('timestamp_granularities', 'segment');
  const r = await fetch('https://api.mistral.ai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${MISTRAL_KEY}` }, body: form, signal: AbortSignal.timeout(180000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data?.message || `Voxtral a répondu ${r.status}.`), { statut: r.status });
  return (data?.segments || []).map((s) => ({ start: s.start, end: s.end, speaker_id: s.speaker_id }));
}

/**
 * @param {{buffer: Buffer, mimetype?: string, rapide?: boolean}} o - `rapide` :
 *   la dictée en direct préfère rendre la main tout de suite (un seul essai
 *   par service) plutôt qu'attendre un palier de quota.
 */
// Mistral refuse pour la facturation (402, 26 nov. 2026 : « You need a subscription », aucun budget API) : il est sauté
// dix minutes, chaque morceau d'appel ne l'essaie plus en vain, et la dictée passe par Gemini.
let mistralCoupeJusqua = 0;
const DUREE_COUPURE_MISTRAL_MS = 10 * 60_000;

export async function transcrireAudio({ buffer, mimetype = 'audio/wav', rapide = false } = {}) {
  if (!buffer?.length) return '';
  // Voxtral d'abord. Mistral répond parfois 429 « pas assez de capacité »
  // quelques secondes : on réessaie avant de renoncer.
  if (MISTRAL_KEY && Date.now() > mistralCoupeJusqua) {
    for (const attente of [0, 700, 1800]) {
      if (attente) await new Promise((f) => setTimeout(f, attente));
      try {
        return corrigerKlocka(await voxtralTranscrire({ buffer, mimetype }));
      } catch (e) {
        console.warn(`[voxtral] ${e?.message || e}`);
        if (e?.statut === 402) { mistralCoupeJusqua = Date.now() + DUREE_COUPURE_MISTRAL_MS; console.warn('[voxtral] facturation Mistral refusée : Gemini seul pendant dix minutes'); break; }
        if (!(e?.statut === 429 || e?.statut >= 500 || e?.name === 'TimeoutError')) break;
      }
    }
    // La dictée ne passe jamais par Gemini : son quota gratuit tombe vite. Sauf Mistral coupé pour la facturation.
    if (rapide && Date.now() > mistralCoupeJusqua) throw new Error('La dictée (Mistral) est saturée pour le moment : réessayez dans quelques secondes.');
    if (GEMINI_KEY) console.warn('[voxtral] Gemini prend le relais');
  }
  if (!GEMINI_KEY) throw new Error('La transcription demande une clé Voxtral (MISTRAL_API_KEY) ou Gemini (GEMINI_API_KEY).');
  const data = await geminiGenerate({
    systemInstruction: "Tu transcris un enregistrement en français, mot pour mot. Tu rends le texte seul : pas de guillemets, pas de commentaire, pas d'horodatage. Ponctue normalement. Si l'enregistrement est vide ou inaudible, rends une chaîne vide.",
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mimetype, data: buffer.toString('base64') } }, { text: 'Transcris.' }] }],
    ...(rapide ? { tentatives: 1 } : {}),
  });
  return corrigerKlocka((data?.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim());
}

/**
 * Reponctue une dictée du navigateur : mêmes mots, majuscules et ponctuation.
 * Sans clé Gemini, le texte revient tel quel — jamais une erreur pour ça.
 */
const CONSIGNE_PONCTUATION = "On te donne une dictée vocale en français, sans ponctuation. Rends EXACTEMENT les mêmes mots, dans le même ordre : ajoute seulement la ponctuation, les majuscules et les apostrophes, et écris les nombres en chiffres. Un numéro de téléphone garde exactement les chiffres dits, ni plus ni moins, par paires (06 64 97 18 81). Ne corrige rien d'autre, ne reformule pas, ne commente pas.";

// Les noms connus proches de ce qui a été dit (28 nov. 2026, Jules : « Christophe Lepas est devenu Microsoft Lepas ») : la
// relecture peut rendre à un nom mal entendu son orthographe, et seulement à lui.
const consignePonctuation = (noms = []) => (noms.length ? `${CONSIGNE_PONCTUATION}

Seule exception, les noms propres. La reconnaissance vocale écorche les noms des personnes et des lieux que l'équipe cite ; voici ceux que le texte semble citer : ${noms.join(' ; ')}.
- Quand le nom de famille d'une de ces personnes est dit, précédé d'un mot qui n'est pas son prénom mais qui lui ressemble à l'oreille (« Microsoft Lepas » pour Christophe Lepas, « Cristal Lepas »), écris son prénom et son nom tels qu'ils sont dans la liste.
- Quand un lieu de la liste est déformé (« L'Orient » pour Lorient), écris-le comme dans la liste.
- Ne remplace jamais un mot qui ne ressemble pas à un nom de la liste, et n'en ajoute aucun qui n'a pas été dit.` : CONSIGNE_PONCTUATION);

export async function ponctuerDictee(texte, { noms = [] } = {}) {
  const brut = String(texte || '').trim();
  if (brut.length < 20) return brut;
  // Mistral (la même clé que Voxtral), un seul essai : au pire, le brut revient tout de suite.
  if (MISTRAL_KEY) {
    try {
      const r = await fetch('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${MISTRAL_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'mistral-small-latest', temperature: 0, messages: [{ role: 'system', content: consignePonctuation(noms) }, { role: 'user', content: brut }] }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await r.json().catch(() => ({}));
      const propre = String(data?.choices?.[0]?.message?.content || '').trim();
      if (r.ok && propre) return propre;
    } catch { /* le brut revient */ }
    // La dictée ne passe jamais par Gemini : au pire, le texte non ponctué.
    return brut;
  }
  if (!GEMINI_KEY) return brut;
  try {
    const data = await geminiGenerate({
      systemInstruction: consignePonctuation(noms),
      contents: [{ role: 'user', parts: [{ text: brut }] }],
      tentatives: 1,
    });
    const propre = (data?.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
    return propre || brut;
  } catch {
    return brut;
  }
}

// `relue: false` (7 déc. 2026) : une pièce lue une seule fois (une photo de rue, un scan dont on garde la transcription) ne
// paie plus le quart en plus de la mise en cache, qui ne resservait pas.
export async function generateFromDocument({ buffer, mimetype, prompt, nom, modele = null, relue = true } = {}) {
  const garder = relue ? enCache : (bloc) => bloc;
  // `modele` : un modèle moins cher pour une lecture simple (le rangement d'une data room dans le Drive, 2 déc. 2026).
  const choisi = modele || ANTHROPIC_MODEL;
  if (!llmEnabled) throw new Error('Aucune clé IA configurée : impossible de lire un document scanné.');
  if (!buffer?.length) throw new Error('Document vide.');

  if (!LISIBLE_NATIF(mimetype)) {
    // Une image que le modèle ne lit pas ne repart pas au convertisseur, qui la renverrait ici : c'était une boucle sans fin.
    if (/^image\//i.test(String(mimetype || ''))) throw new Error(`Format d'image non lu (${mimetype}) : envoyez-la en JPEG ou en PNG.`);
    const texte = await texteDeLaPiece({ buffer, mimetype, nom });
    if (provider === 'gemini') {
      const corps = `Document${nom ? ` « ${nom} »` : ''} :\n${texte.slice(0, 120000)}\n\n${prompt}`;
      const resp = await geminiGenerate({ contents: [{ role: 'user', parts: [{ text: corps }] }] });
      return geminiText(resp);
    }
    const message = await anthropic.messages.create({
      model: choisi,
      max_tokens: 16000,
      messages: [{ role: 'user', content: [garder({ type: 'text', text: texte.slice(0, 120000) }), { type: 'text', text: prompt }] }],
    });
    compter(choisi, message.usage);
    return (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  }

  // Le PDF a une couche texte exploitable : on l'envoie, trois fois moins cher.
  const couche = await texteDuPdf(buffer, mimetype);
  if (couche && provider === 'anthropic') {
    const corps = `Document${nom ? ` « ${nom} »` : ''} — ${couche.pages} page(s), texte du PDF, les marques « --- page N --- » donnent la page :\n${couche.texte.slice(0, 400000)}`;
    const message = await anthropic.messages.create({
      model: choisi,
      max_tokens: 16000,
      messages: [{ role: 'user', content: [garder({ type: 'text', text: corps }), { type: 'text', text: prompt }] }],
    });
    compter(choisi, message.usage);
    return (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
  }

  const data = Buffer.from(buffer).toString('base64');

  if (provider === 'gemini') {
    const resp = await geminiGenerate({
      contents: [
        {
          role: 'user',
          parts: [{ inlineData: { mimeType: mimetype, data } }, { text: prompt }],
        },
      ],
    });
    return geminiText(resp);
  }

  const isPdf = mimetype === 'application/pdf';
  const message = await anthropic.messages.create({
    model: choisi,
    max_tokens: 16000,
    messages: [
      {
        role: 'user',
        content: [
          // La pièce d'abord, mise en cache : la même sera relue par les autres
          // grilles et à la relance, sans être refacturée au prix plein.
          garder({
            type: isPdf ? 'document' : 'image',
            source: { type: 'base64', media_type: mimetype, data },
          }),
          { type: 'text', text: prompt },
        ],
      },
    ],
  });
  compter(choisi, message.usage);
  return (message.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Agent (boucle d'appel d'outils)
// ---------------------------------------------------------------------------

// 20 tours de modèle (12 oct. 2026 ; 6 coupaient les demandes en plusieurs étapes). Au-delà, un dernier tour sans
// outil fait dire au modèle ce qui est fait et ce qui reste, au lieu d'un message fixe.
const MAX_TOOL_ROUNDS = 20;
const MAX_REPRISES = 2;

/**
 * Runs a tool-use loop for the local agents implementation.
 * @param {object} opts
 * @param {string} opts.system
 * @param {Array} opts.messages - [{role, content}]
 * @param {Array} opts.tools - [{name, description, input_schema}]
 * @param {function} opts.onTool - async ({name, input}) => resultObject
 * @param {string} [opts.model] - un autre modèle que celui de la configuration (un agent bavard sur un modèle moins cher)
 * @param {boolean} [opts.cache] - mettre la consigne et les outils en cache chez Anthropic : ils sont identiques
 *   d'un appel à l'autre, et un jeton relu du cache coûte un dixième
 */
export async function runAgent({ system, messages, tools = [], onTool, model = null, cache = false, journal = null, signal = null, effort = null, surTexte = null, serveurs = [], cacheLong = false }) {
  if (!llmEnabled && !clientAgentDeTest) {
    return {
      text:
        "L'assistant IA n'est pas configuré (aucune clé API). " +
        'Ajoutez GEMINI_API_KEY (ou ANTHROPIC_API_KEY) dans .env pour activer les réponses.',
    };
  }
  // Le journal des échanges (12 oct. 2026) : `journal` = { chat, par, page }. Chaque outil appelé,
  // chaque tour du modèle et l'erreur éventuelle sont gardés, et lus dans Suivi > Chat.
  const debut = Date.now();
  const appels = [];
  const notes = { tours: [], usage: { entree: 0, sortie: 0, cache_lecture: 0, cache_ecriture: 0 } };
  const { resultatGarde, enEchec } = await import('./ak/trace.js');
  const onToolNote = onTool ? async (appel) => {
    const t0 = Date.now();
    try {
      const r = await onTool(appel);
      appels.push({ outil: appel.name, arguments: appel.input || {}, resultat: resultatGarde(r), echec: enEchec(r), duree_ms: Date.now() - t0 });
      return r;
    } catch (e) {
      appels.push({ outil: appel.name, arguments: appel.input || {}, resultat: null, echec: true, erreur: String(e?.message || e).slice(0, 500), duree_ms: Date.now() - t0 });
      throw e;
    }
  } : onTool;
  const modele = model || (provider === 'gemini' ? GEMINI_MODEL : ANTHROPIC_MODEL);
  const systemeTexte = Array.isArray(system) ? system.map((b) => b?.texte || '').join('') : system || '';
  let res = null;
  let erreur = null;
  try {
    res = provider === 'gemini' && !clientAgentDeTest
      ? await runAgentGemini({ system: systemeTexte, messages, tools, onTool: onToolNote })
      : await runAgentAnthropic({ system, messages, tools, onTool: onToolNote, model, cache, notes, signal, effort, surTexte, serveurs, cacheLong });
  } catch (e) { erreur = e; }
  if (journal) {
    const { noterEchange } = await import('./ak/journal-echanges.js');
    const { coutDe } = await import('./llm-couts.js');
    noterEchange({
      ...journal, systeme: systemeTexte, messages, outils_declares: tools.length, tours: notes.tours, appels,
      reponse: res?.text || '', erreur: erreur ? erreur?.message || String(erreur) : null, limite: !!res?.limite,
      cout_usd: coutDe(modele, notes.usage), modele, duree_ms: Date.now() - debut,
    });
  }
  if (erreur) throw erreur;
  return res;
}

async function runAgentGemini({ system, messages, tools, onTool }) {
  const declarations = toGeminiTools(tools);
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content ?? '') }],
  }));

  for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
    const data = await geminiGenerate({ systemInstruction: system, contents, tools: declarations });
    const parts = geminiParts(data);
    const calls = parts.filter((p) => p.functionCall);

    if (!calls.length) return { text: geminiText(data) };

    contents.push({ role: 'model', parts });

    const results = [];
    for (const part of calls) {
      const { name, args } = part.functionCall;
      let result;
      try {
        result = onTool ? await onTool({ name, input: args || {} }) : {};
      } catch (e) {
        result = { error: String(e) };
      }
      results.push({
        functionResponse: {
          name,
          // La réponse doit être un objet JSON.
          response: result && typeof result === 'object' ? result : { result: String(result) },
        },
      });
    }
    contents.push({ role: 'user', parts: results });
  }

  return { text: 'Désolé, je n’ai pas pu terminer l’analyse (trop d’étapes).' };
}

// La réflexion du modèle (12 oct. 2026, vérifié dans la doc d'Anthropic) : sur Opus 5.5 et Sonnet 5.5 elle est
// adaptative et déjà active, mais cachée (« omitted »). On la demande en résumé pour la lire dans Suivi > Chat ;
// les blocs repartent intacts au tour suivant, comme l'API l'exige pendant une boucle d'outils. Elle compte dans
// max_tokens : 32 000 laissent la place à la réflexion et à la réponse.
const REFLEXION = { type: 'adaptive', display: 'summarized' };
const MAX_TOKENS_AGENT = 32000;

// --- L'exécution de code d'Anthropic (13 oct. 2026) ------------------------------------
// Le bac à sable est chez Anthropic (Python, pandas, openpyxl, matplotlib…, sans internet) :
// rien à héberger. Gratuit jusqu'à 1 550 heures par mois et par organisation, puis 0,05 $ l'heure.

/** L'outil à déclarer dans `serveurs` pour donner l'exécution de code à un chat. */
export const OUTIL_CODE = { type: 'code_execution_20260521', name: 'code_execution' };

/** Pure : les fichiers qu'une réponse a écrits dans le bac à sable (leurs file_id). */
export function fichiersProduits(contenu = []) {
  const ids = [];
  for (const b of contenu || []) {
    if (b?.type !== 'bash_code_execution_tool_result') continue;
    for (const f of b.content?.content || []) if (f?.type === 'bash_code_execution_output' && f.file_id) ids.push(f.file_id);
  }
  return ids;
}

/** Les fichiers produits, rapatriés dans uploads/ak : [{ nom, url, taille }]. Un fichier illisible est passé. */
async function recupererFichiers(client, ids) {
  const fs = await import('fs');
  const path = await import('path');
  const { CHEMIN_UPLOADS } = await import('./db.js');
  const dossier = path.join(CHEMIN_UPLOADS, 'ak');
  fs.mkdirSync(dossier, { recursive: true });
  const sortie = [];
  for (const id of [...new Set(ids)]) {
    try {
      const meta = await client.files.retrieveMetadata(id);
      const nom = path.basename(String(meta?.filename || 'fichier')).replace(/[^\w.\- ]+/g, '_') || 'fichier';
      if (nom === '.' || nom === '..') continue;
      const octets = Buffer.from(await (await client.files.download(id)).arrayBuffer());
      const disque = `${id.slice(-10)}-${nom}`;
      fs.writeFileSync(path.join(dossier, disque), octets);
      sortie.push({ nom, url: `/uploads/ak/${encodeURIComponent(disque)}`, taille: octets.length });
    } catch (e) {
      console.warn('[code] fichier produit non rapatrié :', e?.message || e);
    }
  }
  return sortie;
}

/** Dépose un fichier du disque dans le bac à sable : le bloc à mettre dans le message (container_upload), ou null. */
export async function deposerPourCode(chemin, nom, type = 'application/octet-stream') {
  if (!anthropic) return null;
  try {
    const fs = await import('fs');
    const { toFile } = await import('@anthropic-ai/sdk');
    const fichier = await anthropic.files.upload({ file: await toFile(fs.createReadStream(chemin), nom, { type }) });
    return { type: 'container_upload', file_id: fichier.id };
  } catch (e) {
    console.warn('[code] dépôt impossible :', e?.message || e);
    return null;
  }
}

async function runAgentAnthropic({ system, messages, tools, onTool, model = null, cache = false, notes = null, signal = null, effort = null, surTexte = null, serveurs = [], cacheLong = false }) {
  const client = clientAgentDeTest || anthropic;
  const convo = messages.map((m) => ({ role: m.role, content: m.content }));
  // La demande elle-même en cache (13 oct. 2026) : un PDF joint de seize pages était renvoyé plein tarif à
  // chaque tour de la boucle ; avec ce point (le quatrième, après les outils et les deux blocs de consigne),
  // les tours suivants le relisent au dixième du prix.
  if (cache && convo.length) {
    const d = convo[convo.length - 1];
    const blocs = typeof d.content === 'string' ? [{ type: 'text', text: d.content }] : Array.isArray(d.content) ? [...d.content] : null;
    if (blocs?.length) {
      const i = blocs.length - 1;
      if (blocs[i] && typeof blocs[i] === 'object' && String(blocs[i].text ?? 'x').length) blocs[i] = { ...blocs[i], cache_control: { type: 'ephemeral' } };
      d.content = blocs;
    }
  }
  const modele = model || ANTHROPIC_MODEL;
  // Le cache se pose sur le dernier bloc stable : tout ce qui précède (les
  // outils, puis la consigne) est relu au dixième du prix pendant cinq
  // minutes. Les messages, eux, changent à chaque tour.
  // La consigne peut venir en blocs (12 oct. 2026) : [{ texte, cache }], la partie stable d'abord. Chaque bloc
  // marqué `cache` pose un point de cache : changer de page ou ajouter une leçon ne refait plus payer le reste.
  // `cacheLong` (7 déc. 2026) : les outils et la consigne de l'assistant (51 000 jetons, les mêmes pour toute l'équipe) gardés
  // une heure au lieu de cinq minutes. L'écriture coûte deux fois l'entrée au lieu de 1,25, mais une conversation ouverte dans
  // l'heure les relit presque pour rien : 19 à 60 % de moins, rejoué sur les conversations du 23 nov. au 7 déc. Le message
  // garde cinq minutes (l'API veut les durées longues d'abord).
  const marque = cacheLong ? CACHE_LONG : CACHE;
  const blocs = Array.isArray(system) ? system.filter((b) => b && String(b.texte || '').trim()) : null;
  const systeme = blocs
    ? blocs.map((b) => ({ type: 'text', text: b.texte, ...(cache && b.cache ? { cache_control: marque } : {}) }))
    : cache && system ? [{ type: 'text', text: system, cache_control: marque }] : system;
  const outils = cache && tools.length ? tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: marque } : t)) : tools;

  // Les outils d'Anthropic (exécution de code, 13 oct. 2026) passent devant : le point de cache reste sur le dernier outil maison.
  const tousOutils = [...(serveurs || []), ...outils];
  // Le bac à sable de l'exécution de code : le même d'un tour à l'autre, ses fichiers et ses variables restent.
  let bac = null;
  const produits = [];
  const conclure = async (r) => ({ ...r, ...(produits.length ? { fichiers: await recupererFichiers(client, produits) } : {}) });

  let reprises = 0;
  for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
    // Stop (12 oct. 2026) : la personne est partie, on ne relance pas le modèle et la requête en cours est coupée.
    if (signal?.aborted) return { text: 'Arrêté.', tours: i, arrete: true };
    const corps = {
      model: modele,
      max_tokens: MAX_TOKENS_AGENT,
      thinking: REFLEXION,
      ...(effort ? { output_config: { effort } } : {}),
      ...(systeme ? { system: systeme } : {}),
      ...(tousOutils.length ? { tools: tousOutils } : {}),
      ...(bac ? { container: bac } : {}),
      messages: convo,
    };
    // Quelqu'un lit la réponse au fil de l'eau : le texte part morceau par morceau, la réponse entière arrive à la fin.
    const tour = i;
    const resp = surTexte && client.messages.stream
      ? await (() => { const flot = client.messages.stream(corps, signal ? { signal } : undefined); flot.on('text', (morceau) => { try { surTexte(morceau, tour); } catch { /* l'écran est parti */ } }); return flot.finalMessage(); })()
      : await client.messages.create(corps, signal ? { signal } : undefined);
    compter(modele, resp.usage);
    if (resp.container?.id) bac = resp.container.id;
    produits.push(...fichiersProduits(resp.content));
    if (notes) {
      const u = resp.usage || {};
      notes.usage.entree += u.input_tokens || 0; notes.usage.sortie += u.output_tokens || 0;
      notes.usage.cache_lecture += u.cache_read_input_tokens || 0; notes.usage.cache_ecriture += u.cache_creation_input_tokens || 0;
      notes.tours.push({
        stop_reason: resp.stop_reason || null,
        texte: (resp.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').slice(0, 4000),
        reflexion: (resp.content || []).filter((b) => b.type === 'thinking' && b.thinking).map((b) => b.thinking).join('\n').slice(0, 4000) || null,
        // Les outils maison et ceux d'Anthropic (exécution de code), pour savoir dans Suivi > Chat ce qui a tourné.
        outils: (resp.content || []).filter((b) => b.type === 'tool_use' || b.type === 'server_tool_use').map((b) => b.name),
        jetons: { entree: u.input_tokens || 0, sortie: u.output_tokens || 0, reflexion: u.output_tokens_details?.thinking_tokens || 0, cache_lecture: u.cache_read_input_tokens || 0, cache_ecriture: u.cache_creation_input_tokens || 0 },
      });
    }

    // Une pause côté serveur (outils d'Anthropic) : on renvoie le tour tel quel, il reprend où il en était.
    if (resp.stop_reason === 'pause_turn') {
      convo.push({ role: 'assistant', content: resp.content });
      continue;
    }
    // Coupé par la limite de longueur : le tour repart tel quel (la doc d'Anthropic), chaque appel d'outil inachevé
    // reçoit un refus, et le modèle est prié de continuer, plus court. Deux reprises au plus.
    if (resp.stop_reason === 'max_tokens' && reprises < MAX_REPRISES) {
      reprises += 1;
      convo.push({ role: 'assistant', content: resp.content });
      convo.push({ role: 'user', content: [
        ...(resp.content || []).filter((b) => b.type === 'tool_use').map((b) => ({ type: 'tool_result', tool_use_id: b.id, is_error: true, content: 'Non exécuté : ta réponse a été coupée avant la fin de cet appel.' })),
        { type: 'text', text: 'Ta réponse a été coupée par la limite de longueur. Continue là où tu t’es arrêté, plus court.' },
      ] });
      continue;
    }

    if (resp.stop_reason === 'tool_use') {
      convo.push({ role: 'assistant', content: resp.content });
      const toolResults = [];
      for (const block of resp.content) {
        if (block.type === 'tool_use') {
          let result;
          try {
            result = onTool ? await onTool({ name: block.name, input: block.input }) : {};
          } catch (e) {
            result = { error: String(e) };
          }
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: typeof result === 'string' ? result : JSON.stringify(result),
            // Un refus ou une erreur se dit comme tel au modèle (12 oct. 2026) : il ne le lit plus comme un résultat.
            ...(estResultatEnEchec(result) ? { is_error: true } : {}),
          });
        }
      }
      convo.push({ role: 'user', content: toolResults });
      continue;
    }

    return conclure({
      text: (resp.content || [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim(),
      tours: i + 1,
    });
  }

  // La limite atteinte : un dernier tour, sans outil, pour dire où on en est.
  const derniere = convo[convo.length - 1];
  const consigneFin = { type: 'text', text: 'Limite d’étapes atteinte : n’appelle plus aucun outil. Dis en quelques lignes ce qui est fait, ce qui ne l’est pas encore, et ce qu’il faut te redemander pour finir.' };
  if (derniere?.role === 'user' && Array.isArray(derniere.content)) derniere.content = [...derniere.content, consigneFin];
  else convo.push({ role: 'user', content: [consigneFin] });
  try {
    const fin = await client.messages.create({
      model: modele, max_tokens: 8000, thinking: REFLEXION, ...(effort ? { output_config: { effort } } : {}),
      ...(systeme ? { system: systeme } : {}), ...(tousOutils.length ? { tools: tousOutils, tool_choice: { type: 'none' } } : {}), ...(bac ? { container: bac } : {}), messages: convo,
    }, signal ? { signal } : undefined);
    compter(modele, fin.usage);
    const texte = (fin.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
    if (notes) notes.tours.push({ stop_reason: fin.stop_reason || null, texte: texte.slice(0, 4000), outils: [], jetons: { entree: fin.usage?.input_tokens || 0, sortie: fin.usage?.output_tokens || 0 } });
    if (texte) return conclure({ text: texte, tours: MAX_TOOL_ROUNDS + 1, limite: true });
  } catch (e) { if (signal?.aborted) throw e; }
  return conclure({ text: 'Je me suis arrêté à la limite d’étapes sans avoir pu conclure : redemande-moi la suite, en plus petit.', tours: MAX_TOOL_ROUNDS, limite: true });
}

/**
 * Conversation sur des documents : l'historique des tours et les pièces
 * jointes (PDF, images, textes) partent ensemble au modèle. Gemini lit les
 * fichiers nativement ; les autres fournisseurs reçoivent le texte extrait
 * quand il existe, sinon le nom du document.
 *
 * @param {object} p
 * @param {string} p.system            consigne système
 * @param {Array<{role:'user'|'assistant', contenu:string}>} p.messages
 * @param {Array<{nom:string, buffer?:Buffer, mimetype?:string, texte?:string}>} p.documents
 * @returns {Promise<string>} la réponse
 */
// Rapidité : une sortie courte et un effort de réflexion bas ; Réflexion :
// la pleine mesure. L'effort est un réglage du modèle (output_config), vérifié
// accepté par claude-opus-5 et claude-sonnet-5 ; le plafond de jetons n'est qu'un filet.
const REGLAGES_PROFONDEUR = {
  rapide: { max_tokens: 2500, output_config: { effort: 'low' } },
  reflexion: { max_tokens: 16000, output_config: { effort: 'high' } },
};
const reglagesDe = (p) => REGLAGES_PROFONDEUR[p === 'reflexion' ? 'reflexion' : 'rapide'];

export async function chatDocuments({ system, messages = [], documents = [], profondeur = 'reflexion', signal = null } = {}) {
  if (!llmEnabled) throw new Error('Aucune clé IA configurée.');
  const derniers = messages.slice(-12); // fenêtre de contexte raisonnable

  // Les pièces que le modèle ne lit pas telles quelles deviennent du texte,
  // au lieu d'être annoncées « contenu non lisible ».
  documents = await Promise.all(documents.map(async (d) => {
    // Les PDF à couche texte deviennent du texte : même contenu, trois fois
    // moins de jetons, et les pages restent citables.
    if (!d.texte && d.buffer?.length && d.mimetype === 'application/pdf') {
      const couche = await texteDuPdf(d.buffer, d.mimetype);
      if (couche) return { ...d, texte: `${couche.pages} page(s), texte du PDF, les marques « --- page N --- » donnent la page :\n${couche.texte}`, buffer: null };
    }
    if (d.texte || !d.buffer?.length || LISIBLE_NATIF(d.mimetype)) return d;
    try { return { ...d, texte: await texteDeLaPiece({ buffer: d.buffer, mimetype: d.mimetype, nom: d.nom }), buffer: null }; }
    catch { return d; }
  }));

  if (provider === 'gemini') {
    const pieces = documents.flatMap((d) => {
      if (d.buffer?.length && d.mimetype) {
        return [{ text: `Document « ${d.nom} » :` }, { inlineData: { mimeType: d.mimetype, data: Buffer.from(d.buffer).toString('base64') } }];
      }
      if (d.texte) return [{ text: `Document « ${d.nom} » :\n${String(d.texte).slice(0, 120000)}` }];
      return [{ text: `Document « ${d.nom} » (contenu non lisible).` }];
    });
    const contents = derniers.map((m, i) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      // Les pièces accompagnent le dernier message de l'utilisateur.
      parts: i === derniers.length - 1 && m.role === 'user' ? [...pieces, { text: m.contenu }] : [{ text: m.contenu }],
    }));
    const data = await geminiGenerate({ systemInstruction: system, contents });
    const texte = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!texte.trim()) throw new Error('Réponse vide du modèle.');
    return texte.trim();
  }

  // Claude lit les PDF et les images nativement. Sans ce chemin, on repliait
  // sur `d.texte` — que l'appelant ne fournit pas : chaque pièce était annoncée
  // « contenu non lisible » alors que le fichier était bien là.
  const pieces = documents.flatMap((d) => {
    const estPdf = d.mimetype === 'application/pdf';
    const lisible = estPdf || String(d.mimetype || '').startsWith('image/');
    if (d.buffer?.length && lisible) {
      return [
        { type: 'text', text: `Document « ${d.nom} » :` },
        {
          type: estPdf ? 'document' : 'image',
          source: { type: 'base64', media_type: d.mimetype, data: Buffer.from(d.buffer).toString('base64') },
        },
      ];
    }
    if (d.texte) return [{ type: 'text', text: `Document « ${d.nom} » :\n${String(d.texte).slice(0, 120000)}` }];
    return [{ type: 'text', text: `Document « ${d.nom} » (contenu non lisible).` }];
  });
  // La dernière pièce porte la marque du cache : tout ce qui la précède est
  // gardé une heure. Les pièces sont donc placées en TÊTE de la conversation
  // et n'en bougent plus — attachées au dernier message, elles changeaient de
  // place à chaque tour et le cache ne retenait jamais rien.
  if (pieces.length) pieces[pieces.length - 1] = enCacheLong(pieces[pieces.length - 1]);

  // La conversation doit commencer par un message utilisateur.
  const fenetre = [...derniers];
  while (fenetre.length && fenetre[0].role === 'assistant') fenetre.shift();

  const convo = fenetre.map((m, i) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: i === 0 && m.role !== 'assistant' ? [...pieces, { type: 'text', text: m.contenu }] : m.contenu,
  }));

  const message = await anthropic.messages.create({
    model: ANTHROPIC_MODEL,
    ...reglagesDe(profondeur),
    ...(system ? { system } : {}),
    messages: convo.length ? convo : [{ role: 'user', content: [...pieces, { type: 'text', text: '?' }] }],
  }, signal ? { signal } : undefined);
  compter(ANTHROPIC_MODEL, message.usage);
  // Une réponse coupée par le plafond : on le note, pour régler le filet.
  if (message.stop_reason === 'max_tokens') console.warn(`[chat] réponse coupée au plafond (${profondeur}, ${reglagesDe(profondeur).max_tokens} jetons)`);
  const texte = (message.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  if (!texte) throw new Error('Réponse vide du modèle.');
  return texte;
}

/**
 * Extraction structurée d'un document : renvoie des lignes « libellé / valeur »
 * accompagnées de leur source (page et citation), pour qu'on puisse remonter
 * à l'endroit exact du document. Le modèle répond en JSON.
 *
 * @param {{nom:string, buffer?:Buffer, mimetype?:string, texte?:string}} doc
 * @returns {Promise<{lignes: Array<{libelle:string, valeur:string, page:number|null, citation:string|null}>}>}
 */
/**
 * Ce qu'une lecture coûtera, avant de la lancer : le compteur de jetons de
 * l'API, facturé zéro. Renvoie null si le fournisseur n'est pas Anthropic ou
 * si le comptage échoue — une estimation absente ne doit jamais bloquer.
 * @param {{buffer?:Buffer, mimetype?:string, texte?:string}} piece
 */
export async function compterJetons({ buffer, mimetype, texte, consigne = '' } = {}) {
  const cle = cleHorsTest(process.env.ANTHROPIC_API_KEY).trim();
  if (provider !== 'anthropic' || !cle) return null;
  try {
    const content = buffer?.length && LISIBLE_NATIF(mimetype)
      ? [{
          type: mimetype === 'application/pdf' ? 'document' : 'image',
          source: { type: 'base64', media_type: mimetype, data: Buffer.from(buffer).toString('base64') },
        }, { type: 'text', text: consigne }]
      : [{ type: 'text', text: `${String(texte || '').slice(0, 120000)}\n\n${consigne}` }];
    // Le SDK embarqué (0.32) ne connaît pas encore ce point d'entrée : on
    // l'appelle directement. Il ne facture rien.
    const resp = await fetch('https://api.anthropic.com/v1/messages/count_tokens', {
      method: 'POST',
      headers: { 'x-api-key': cle, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: ANTHROPIC_MODEL, messages: [{ role: 'user', content }] }),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok) throw new Error(data?.error?.message || `comptage refusé (${resp.status})`);
    return data?.input_tokens ?? null;
  } catch (e) {
    console.warn('[llm] comptage impossible :', e?.message || e);
    return null;
  }
}

export const modeleCourant = () => (provider === 'anthropic' ? ANTHROPIC_MODEL : provider === 'gemini' ? GEMINI_MODEL : null);

export async function extraireDonneesDocument(doc = {}) {
  if (!llmEnabled) throw new Error('Aucune clé IA configurée.');

  // Avec une grille, le modèle répond élément par élément, dans l'ordre, sans
  // en inventer ni en omettre. Sans grille (document non classé), il relève
  // librement ce que la pièce contient.
  const grille = Array.isArray(doc.elements) && doc.elements.length ? doc.elements : null;
  const statuts = (doc.statuts || ['Conforme', 'À vérifier', 'Point de vigilance', 'Non renseigné'])
    .map((s) => `"${s}"`)
    .join(', ');

  // Par bloc (PV d'AG) : le document se lit résolution par résolution. Une
  // ligne par décision, rangée dans un bloc, avec ce qui décide — qui paie,
  // combien, quand — et le drapeau quand il faut s'arrêter dessus.
  const parBloc = !!doc.parBloc && Array.isArray(doc.groupes) && doc.groupes.length;
  const consigne = parBloc
    ? `Tu lis un procès-verbal d'assemblée générale de copropriété pour un investisseur qui achète des murs commerciaux dans l'immeuble (il deviendra copropriétaire bailleur : les charges et travaux non récupérables lui incomberont).\n\n` +
      `Lis le document RÉSOLUTION PAR RÉSOLUTION. Produis UNE LIGNE PAR RÉSOLUTION ou décision (et une par impayé, procédure ou point d'information notable), rangée dans l'un de ces blocs, dans cet ordre :\n` +
      doc.groupes.map((g, i) => `${i + 1}. ${g}`).join('\n') +
      `\n\nTermine par un bloc « Synthèse » de deux à quatre lignes : total des travaux votés, appels de fonds à prévoir pour le lot, points de friction dans la copropriété, ce qu'il faut demander (devis, PV suivant, état daté).\n\n` +
      `Réponds UNIQUEMENT en JSON :\n` +
      `{"synthese":"...","lignes":[{"bloc":"...","element":"...","constat":"...","statut":"...","commentaire":"...","page":1,"citation":"..."}]}\n` +
      `— "synthese" : deux ou trois phrases, ce qu'un acquéreur doit retenir de ce PV (ce qui pèse, ce qui rassure, ce qu'il faut demander).\n` +
      `— "bloc" : repris mot pour mot de la liste ci-dessus (ou « Synthèse »).\n` +
      `— "element" : « Résolution n°X — objet en quelques mots » (ou l'intitulé du point).\n` +
      `— "constat" : la décision (adoptée / rejetée / reportée, avec la majorité si dite), le montant, qui paie (copropriété, bailleur, preneur, quote-part du lot si connue), l'échéance. Tel qu'écrit, unités comprises.\n` +
      `— "statut" : un seul parmi ${statuts}. « Point de vigilance » = drapeau rouge : travaux votés ou annoncés à la charge des copropriétaires (appels de fonds), ravalement, toiture, étanchéité, ascenseur, mise en conformité (amiante, électricité, accessibilité), procédure ou contentieux, impayés (locataire ou copropriétaires), résolution repoussée d'année en année (passif latent), changement de syndic conflictuel, fonds travaux insuffisant, sinistre. « À vérifier » = demande une pièce ou une confirmation (devis, appel de fonds, PV suivant, répartition des tantièmes). « Conforme » = décision courante sans incidence. « Non renseigné » seulement pour la synthèse quand le document ne permet pas de conclure.\n` +
      `— "commentaire" : pourquoi c'est un point de vigilance ou ce qu'il faut regarder, en une phrase ; sinon chaîne vide.\n` +
      `— "page" : la page, ou null. — "citation" : la phrase exacte, tronquée à 200 caractères, ou null.\n` +
      `N'invente rien : pas de résolution qui n'est pas dans le document.`
    : grille
    ? `Tu extraits un document d'un dossier d'investissement en murs commerciaux, ` +
      `selon une grille de lecture imposée.\n\n` +
      `Réponds pour CHACUN de ces éléments, dans cet ordre exact, sans en ajouter ni en retirer :\n` +
      grille.map((e, i) => `${i + 1}. ${e}`).join('\n') +
      `\n\nRéponds UNIQUEMENT en JSON :\n` +
      `{"synthese":"...","lignes":[{"element":"...","constat":"...","statut":"...","commentaire":"...","page":1,"citation":"..."}]}\n` +
      `— "synthese" : deux ou trois phrases, ce qu'un investisseur doit retenir de ce document — ce qui pèse, ce qui rassure, ce qui manque.\n` +
      `— "element" : repris mot pour mot de la liste ci-dessus.\n` +
      `— "constat" : la valeur relevée dans le document, telle qu'écrite (unités comprises). ` +
      `Chaîne vide si l'élément n'est pas traité par ce document.\n` +
      `— "statut" : un seul parmi ${statuts}. « Non renseigné » quand le document ne dit rien ; ` +
      `« Point de vigilance » quand la clause est défavorable ou inhabituelle ; ` +
      `« À vérifier » quand elle demande une confirmation ailleurs.\n` +
      `— "commentaire" : une phrase courte, seulement si elle apporte quelque chose (sinon chaîne vide).\n` +
      `— "page" : la page où figure l'information, ou null.\n` +
      `— "citation" : la phrase exacte du document, tronquée à 200 caractères, ou null.\n` +
      `N'invente rien : un élément absent du document reçoit un constat vide et le statut « Non renseigné ».`
    : `Tu extraits un document d'un dossier d'investissement en murs commerciaux.\n` +
      `Relève les données factuelles utiles : parties, surfaces, loyers, charges, taxes, dates, ` +
      `durées, prix, clauses notables, diagnostics, décisions.\n\n` +
      `Réponds UNIQUEMENT en JSON :\n` +
      `{"synthese":"...","lignes":[{"element":"...","constat":"...","statut":"...","commentaire":"","page":1,"citation":"..."}]}\n` +
      `— "synthese" : deux ou trois phrases, ce qu'un investisseur doit retenir de ce document.\n` +
      `— "element" : le nom de la donnée, court et explicite.\n` +
      `— "constat" : la valeur telle qu'écrite (unités comprises).\n` +
      `— "statut" : un seul parmi ${statuts}.\n` +
      `— "page" : la page, ou null. — "citation" : la phrase exacte, ou null.\n` +
      `N'invente rien. Pas de commentaire hors du JSON.`;

  let brut = '';
  if (provider === 'gemini') {
    const texteConverti = doc.buffer?.length && doc.mimetype && !LISIBLE_NATIF(doc.mimetype) ? await texteDeLaPiece({ buffer: doc.buffer, mimetype: doc.mimetype, nom: doc.nom }) : null;
    const parts = doc.buffer?.length && doc.mimetype && !texteConverti
      ? [{ inlineData: { mimeType: doc.mimetype, data: Buffer.from(doc.buffer).toString('base64') } }, { text: consigne }]
      : [{ text: `Document « ${doc.nom} » :\n${String(texteConverti || doc.texte || '').slice(0, 120000)}\n\n${consigne}` }];
    const data = await geminiGenerate({ contents: [{ role: 'user', parts }], json: true });
    brut = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  } else if (doc.buffer?.length && doc.mimetype) {
    // Claude lit le PDF ou l'image nativement. Sans ce chemin, on n'envoyait
    // que `doc.texte` — que l'appelant ne fournit pas : le modèle recevait un
    // document vide et rendait des constats vides, sans la moindre erreur.
    brut = await generateFromDocument({ buffer: doc.buffer, mimetype: doc.mimetype, prompt: consigne, nom: doc.nom });
  } else {
    const r = await invokeLLM({
      prompt: `Document « ${doc.nom} » :\n${String(doc.texte || '').slice(0, 60000)}\n\n${consigne}`,
    });
    brut = typeof r === 'string' ? r : JSON.stringify(r);
  }

  // Le modèle encadre parfois le JSON de balises ou de texte : on isole l'objet.
  const debut = brut.indexOf('{');
  const fin = brut.lastIndexOf('}');
  if (debut === -1 || fin <= debut) throw new Error('Le modèle n’a pas renvoyé de JSON exploitable.');
  const objet = JSON.parse(brut.slice(debut, fin + 1));

  const normaliser = (l) => ({
    ...(l.bloc ? { bloc: String(l.bloc).slice(0, 120) } : {}),
    element: String(l.element || l.libelle || '').slice(0, 140),
    constat: l.constat == null ? (l.valeur == null ? '' : String(l.valeur)) : String(l.constat),
    statut: String(l.statut || 'Non renseigné').slice(0, 40),
    commentaire: l.commentaire ? String(l.commentaire).slice(0, 300) : '',
    page: Number.isFinite(Number(l.page)) && Number(l.page) > 0 ? Number(l.page) : null,
    citation: l.citation ? String(l.citation).slice(0, 220) : null,
  });

  const rendues = (Array.isArray(objet?.lignes) ? objet.lignes : []).map(normaliser).filter((l) => l.element);
  const synthese = typeof objet?.synthese === 'string' ? objet.synthese.trim().slice(0, 900) : '';

  // Par bloc : toutes les lignes comptent, rangées dans l'ordre des blocs ; la
  // synthèse ferme la marche. Un bloc inconnu va dans « Autres décisions ».
  if (parBloc) {
    const ordre = [...doc.groupes, 'Autres décisions', 'Synthèse'];
    const rang = (b) => {
      const i = ordre.findIndex((g) => g.toLowerCase() === String(b || '').toLowerCase().trim());
      return i === -1 ? ordre.length - 2 : i;
    };
    const lignes = rendues.map((l) => ({ ...l, bloc: ordre[rang(l.bloc)] , constat: String(l.constat).slice(0, 700) }));
    lignes.sort((a, b) => rang(a.bloc) - rang(b.bloc));
    return { synthese, lignes };
  }

  // Avec une grille, la liste fait foi : on remet les éléments dans l'ordre et
  // on complète ceux que le modèle aurait omis.
  if (!grille) return { synthese, lignes: rendues };
  const parElement = new Map(rendues.map((l) => [l.element.toLowerCase().trim(), l]));
  return {
    synthese,
    lignes: grille.map((e) => {
      const trouve = parElement.get(e.toLowerCase().trim());
      return trouve
        ? { ...trouve, element: e, constat: String(trouve.constat).slice(0, 600) }
        : { element: e, constat: '', statut: 'Non renseigné', commentaire: '', page: null, citation: null };
    }),
  };
}
