// Un résumé pour chaque agent appelé (17 déc. 2026, Jules : « toutes les agences doivent avoir un résumé ; oui, fais-le
// avec Haiku », pour moins de 1 $, accord donné pour ce passage seul).
//
// Une seule fois, en ligne seulement (les appels sont sur Render) : pour chaque agent du carnet qui a au moins un appel
// où l'on a parlé et dont la fiche n'a pas encore de résumé, Haiku lit ses appels (résumés, notes, transcriptions) et
// rend un résumé de quelques phrases et ses trois ou quatre points. Rien n'est réécrit : une fiche qui a déjà un résumé
// garde le sien. Un plafond arrête le passage au-delà de PLAFOND_USD. Le passage est marqué fait dans Meta : un redémarrage
// ne le relance pas. Sans IA, la fiche montre déjà un résumé tiré des appels (FicheNouvelle, resumeDesAppels).

import { Records, Meta } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';
import { appelParle, texteDesAppels } from './appels-fiche.js';
import { fiche, ficheVue } from './modele.js';
import { nettoyerPoints } from './planche.js';

export const CLE_FAIT = 'fiche.resumes_agents_haiku_17dec';
export const PLAFOND_USD = 1.5;
const PAUSE_MS = 400;

const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string' },
    points: {
      type: 'array', maxItems: 4,
      items: { type: 'object', properties: { titre: { type: 'string' }, texte: { type: 'string' } }, required: ['titre', 'texte'] },
    },
  },
  required: ['resume', 'points'],
};

/** Pure : la consigne pour un agent et le texte de ses appels. */
export function consigneResume(agent, texte) {
  return [
    `Tu écris pour l'équipe de Klocka (achat de murs de commerce loués) le résumé de l'agent immobilier « ${agent.nom} »${agent.agence ? `, agence ${agent.agence}` : ''}${agent.ville ? ` (${agent.ville})` : ''}, d'après nos appels avec lui ci-dessous.`,
    "Le résumé : trois à cinq phrases courtes, en français simple, sans tiret long ni emoji : qui il est, ce qu'il a ou peut avoir comme biens, où on en est avec lui, la suite à donner.",
    "Puis trois ou quatre points, chacun avec un titre d'un à trois mots (« Qui », « Ses biens », « Où on en est », « La suite ») et un texte de 12 mots au plus.",
    "N'invente rien : seulement ce que disent les appels. Pas de point vide.",
    `Les appels :\n${texte}`,
  ].join('\n\n');
}

/** Les agents à résumer : appelés avec une vraie conversation, sans résumé sur leur fiche ; les plus récents d'abord. */
export function agentsAResumer({ agents = Records.list('AgentImmo'), appels = Records.list('AppelAgent'), fiches = Records.list('FicheDossier') } = {}) {
  const avecResume = new Set(fiches.filter((f) => String(f.resume || '').trim()).map((f) => f.cle));
  const parAgent = new Map();
  for (const a of appels) {
    if (!appelParle(a)) continue;
    if (!parAgent.has(a.agent_id)) parAgent.set(a.agent_id, []);
    parAgent.get(a.agent_id).push(a);
  }
  return agents.filter((g) => !g.essai && parAgent.has(g.id) && !avecResume.has(`agent:${g.id}`))
    .map((g) => ({ agent: g, appels: parAgent.get(g.id) }))
    .sort((x, y) => String(y.appels.map((a) => a.le).sort().at(-1)).localeCompare(String(x.appels.map((a) => a.le).sort().at(-1))));
}

/** Écrit le résumé et ses points sur la fiche de l'agent (créée au besoin), les points marqués à jour pour ce résumé. */
export async function ecrireResume(agent, { resume, points }) {
  const cle = `agent:${agent.id}`;
  const f = fiche(cle, { genre: 'agent', nom: agent.nom });
  if (String(f.resume || '').trim()) return false;
  Records.update('FicheDossier', f.id, { resume, resume_source: 'haiku-appels', maj_le: new Date().toISOString() });
  const vue = ficheVue(cle);
  const propres = nettoyerPoints(points);
  if (vue?.resume && propres.length) {
    const { createHash } = await import('crypto');
    const sig = createHash('sha1').update(`${vue.resume}|${vue.derniere?.le || ''}|${vue.prochaine?.id || ''}`).digest('hex').slice(0, 16);
    Records.update('FicheDossier', f.id, { resume_points: { sig, points: propres, le: new Date().toISOString() } });
  }
  return true;
}

/**
 * Le passage : un agent après l'autre, une pause entre deux (le serveur reste libre), arrêt au plafond. `lire` : le modèle
 * (tests). Rend { faits, sautes, cout, arrete }.
 */
export async function resumerAgents({ lire = null, plafond = PLAFOND_USD, pause = PAUSE_MS, liste = null } = {}) {
  const aFaire = liste || agentsAResumer();
  const appeler = lire || (async (prompt, sur) => {
    const { invokeLLM } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    const m = await mesurer({ operation: "résumé d'agent (rattrapage Haiku)", sur, fond: true }, () => invokeLLM({ prompt, response_json_schema: SCHEMA, modele: MODELE_LEGER, max_tokens: 700 }));
    return { r: m.resultat, cout: m.consommation?.cout || 0 };
  });
  let cout = 0, faits = 0, sautes = 0, arrete = false;
  for (const { agent, appels } of aFaire) {
    if (cout >= plafond) { arrete = true; break; }
    try {
      const { r, cout: c } = await appeler(consigneResume(agent, texteDesAppels(appels, 12000)), `agent:${agent.id}`);
      cout += c || 0;
      const resume = String(r?.resume || '').replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').trim();
      if (resume && await ecrireResume(agent, { resume, points: r?.points })) faits++; else sautes++;
    } catch (e) {
      sautes++;
      console.warn('[resumes-agents]', agent.id, e?.message || e);
    }
    if (pause) await new Promise((ok) => setTimeout(ok, pause));
  }
  return { faits, sautes, cout: Math.round(cout * 10000) / 10000, arrete, total: aFaire.length };
}

/** Au démarrage, en ligne seulement et une seule fois : lancé en fond, le résultat gardé dans Meta. */
export function lancerUneFois() {
  if (process.env.NODE_TEST_CONTEXT || !process.env.RENDER || Meta.get(CLE_FAIT)) return false;
  Meta.set(CLE_FAIT, JSON.stringify({ lance_le: new Date().toISOString() }));
  setTimeout(() => {
    resumerAgents()
      .then((r) => { Meta.set(CLE_FAIT, JSON.stringify({ ...r, fini_le: new Date().toISOString() })); console.log('[resumes-agents]', JSON.stringify(r)); })
      .catch((e) => console.error('[resumes-agents]', e?.message || e));
  }, 90_000);
  return true;
}
