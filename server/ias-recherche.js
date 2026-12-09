// Les quatre IA de Suivi > AEO (8 déc. 2026, Jules : « que ça mesure aussi Gemini, ChatGPT et Grok »). Chacune reçoit une
// question et rend { texte, sources } après une recherche web, sur son modèle le moins cher. Une IA sans clé n'est pas
// appelée. Modèles, réglages et prix lus dans la documentation de chaque fournisseur le 8 déc. 2026.

import { enregistrerUsage } from './llm-couts.js';

// Les tests n'appellent jamais un vrai service (voir llm.js).
const cle = (nom) => (process.env.NODE_TEST_CONTEXT ? '' : (process.env[nom] || '').trim());
const DELAI_MS = 120_000;

export class ErreurService extends Error {}

async function envoyer(nom, url, entetes, corps) {
  const resp = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps), signal: AbortSignal.timeout(DELAI_MS) });
  const data = await resp.json().catch(() => ({}));
  if (resp.ok) return data;
  // Le message du fournisseur va au journal ; l'écran en lit le sens.
  console.warn(`[aeo] ${nom} ${resp.status} : ${String(data?.error?.message || data?.error || '').slice(0, 300)}`);
  if (resp.status === 401 || resp.status === 403) throw new ErreurService('clé refusée');
  if (resp.status === 402 || resp.status === 429) throw new ErreurService('quota ou crédit épuisé');
  throw new ErreurService(`erreur ${resp.status} du service`);
}

/** Pure : le texte et les sources d'une réponse au format Responses (OpenAI et xAI). */
export function lireResponses(data) {
  const sorties = data?.output || [];
  const textes = sorties.filter((o) => o.type === 'message').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text');
  const urls = [
    ...sorties.filter((o) => o.type === 'web_search_call').flatMap((o) => o.action?.sources || []).map((s) => s.url),
    ...textes.flatMap((t) => t.annotations || []).map((a) => a.url),
    ...(Array.isArray(data?.citations) ? data.citations : []),
  ];
  return { texte: textes.map((t) => t.text).join('\n').trim(), sources: urls.filter((u) => typeof u === 'string').map((url) => ({ url })) };
}

/** Pure : Gemini donne une adresse de redirection Google et, en titre, le site lu. */
export function lireGemini(data) {
  const c = data?.candidates?.[0];
  return {
    texte: (c?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim(),
    sources: (c?.groundingMetadata?.groundingChunks || []).map((g) => g.web?.title).filter((t) => /^[\w-]+(\.[\w-]+)+$/.test(t || '')).map((t) => ({ url: `https://${t}` })),
  };
}

const MODELE_CHATGPT = (process.env.AEO_CHATGPT_MODELE || 'gpt-6-luna').trim();
async function chatgpt(prompt) {
  const data = await envoyer('ChatGPT', 'https://api.openai.com/v1/responses', { Authorization: `Bearer ${cle('OPENAI_API_KEY')}` }, {
    model: MODELE_CHATGPT, input: prompt, store: false, reasoning: { effort: 'low' }, max_output_tokens: 4000,
    tools: [{ type: 'web_search', search_context_size: 'low' }], max_tool_calls: 1, include: ['web_search_call.action.sources'],
  });
  const u = data.usage || {};
  const recherches = (data.output || []).filter((o) => o.type === 'web_search_call').length;
  // 0,10 $ et 0,50 $ le million de jetons, 10 $ les 1 000 recherches.
  enregistrerUsage(MODELE_CHATGPT, { entree: u.input_tokens || 0, sortie: u.output_tokens || 0, recherches, cout_usd: ((u.input_tokens || 0) * 0.1 + (u.output_tokens || 0) * 0.5) / 1e6 + recherches * 0.01 });
  return lireResponses(data);
}

const MODELE_GEMINI = (process.env.AEO_GEMINI_MODELE || 'gemini-3.5-flash-lite').trim();
async function gemini(prompt) {
  const data = await envoyer('Gemini', `https://generativelanguage.googleapis.com/v1beta/models/${MODELE_GEMINI}:generateContent`, { 'x-goog-api-key': cle('GEMINI_API_KEY') || cle('GOOGLE_AI_API_KEY') }, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 4000 },
  });
  const u = data.usageMetadata || {};
  const entree = (u.promptTokenCount || 0) + (u.toolUsePromptTokenCount || 0);
  const sortie = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0);
  // 0,30 $ et 2,50 $ le million de jetons ; les 5 000 premières recherches du mois sont offertes, donc comptées à zéro.
  enregistrerUsage(MODELE_GEMINI, { entree, sortie, cout_usd: (entree * 0.3 + sortie * 2.5) / 1e6 });
  return lireGemini(data);
}

const MODELE_GROK = (process.env.AEO_GROK_MODELE || 'grok-4.3').trim();
async function grok(prompt) {
  const data = await envoyer('Grok', 'https://api.x.ai/v1/responses', { Authorization: `Bearer ${cle('XAI_API_KEY')}` }, {
    // Un seul tour de recherche ; Grok peut y lancer plusieurs recherches de front.
    model: MODELE_GROK, input: [{ role: 'user', content: prompt }], store: false, reasoning: { effort: 'low' }, max_output_tokens: 2000, tools: [{ type: 'web_search' }], max_turns: 1,
  });
  const u = data.usage || {};
  const recherches = u.server_side_tool_usage_details?.web_search_calls || 0;
  // xAI donne le coût exact (10 milliards de « ticks » par dollar) ; sinon 1,25 $ et 2,50 $ le million, 5 $ les 1 000 recherches.
  const cout = u.cost_in_usd_ticks != null ? u.cost_in_usd_ticks / 1e10 : ((u.input_tokens || 0) * 1.25 + (u.output_tokens || 0) * 2.5) / 1e6 + recherches * 0.005;
  enregistrerUsage(MODELE_GROK, { entree: u.input_tokens || 0, sortie: u.output_tokens || 0, recherches, cout_usd: cout });
  return lireResponses(data);
}

async function claude(prompt) {
  const { invokeLLMGrounded } = await import('./llm.js');
  // `fraiche` : la réponse gardée un mois figerait le score.
  const r = await invokeLLMGrounded({ prompt, via: 'anthropic', recherches: 1, fraiche: true });
  return { texte: r?.final || r?.text || '', sources: r?.sources || [] };
}

// `estime_usd` : le prix d'une question avant la première mesure. Relevé pour Claude ; calculé sur les tarifs pour les
// autres, jamais mesuré. Ensuite l'écran prend le coût réel de la dernière mesure.
export const IAS = [
  { cle: 'chatgpt', nom: 'ChatGPT', variable: 'OPENAI_API_KEY', branchee: () => !!cle('OPENAI_API_KEY'), estime_usd: 0.012, poser: chatgpt },
  { cle: 'gemini', nom: 'Gemini', variable: 'GEMINI_API_KEY', branchee: () => !!(cle('GEMINI_API_KEY') || cle('GOOGLE_AI_API_KEY')), estime_usd: 0.003, poser: gemini },
  { cle: 'claude', nom: 'Claude', variable: 'ANTHROPIC_API_KEY', branchee: () => !!cle('ANTHROPIC_API_KEY'), estime_usd: 0.012, poser: claude },
  { cle: 'grok', nom: 'Grok', variable: 'XAI_API_KEY', branchee: () => !!cle('XAI_API_KEY'), estime_usd: 0.03, poser: grok },
];
