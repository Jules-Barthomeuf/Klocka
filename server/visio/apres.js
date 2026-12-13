// Le chat d'après la visio (29 nov. 2026, Jules : « une fois qu'on termine, je veux le chat, exactement comme le mode
// appel : le raisonnement, la fiche, les actions proposées ; on coche, on décoche, on voit avec l'œil, on valide »).
// Ce que Paul écrit ou dicte ici (une précision, son ressenti, « pas de mail », « relance plutôt lundi ») change les
// actions et la fiche avant le OK ; rien ne part d'ici. Comme l'assistant de l'écran d'après l'appel du mode appel
// (server/prospection/assistant-appel.js), en plus court : un modèle rapide, une décision structurée.

import { Records } from '../db.js';
import { FICHE_SORTIE } from './questionnaire.js';
import { jourDit } from './seance.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'SeanceVisio';
const MODELE_RAPIDE = MODELE_LEGER;
export const ACTIONS = ['twenty', 'mail', 'relance'];
const texte = (v, max = 2000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export const SCHEMA_ASSISTANT = {
  type: 'object',
  properties: {
    reponse: { type: 'string', description: 'ta réponse à Paul, une à trois phrases, tutoiement, ce que tu as changé' },
    cocher: { type: 'array', items: { type: 'string', enum: ACTIONS } },
    decocher: { type: 'array', items: { type: 'string', enum: ACTIONS } },
    fiche: { type: 'array', items: { type: 'object', properties: { cle: { type: 'string', enum: FICHE_SORTIE.map((f) => f.cle) }, valeur: { type: 'string', description: 'la nouvelle valeur ; vide pour retirer le champ' } }, required: ['cle', 'valeur'] } },
    mail: { type: 'object', properties: { a: { type: 'string' }, objet: { type: 'string' }, corps: { type: 'string' } }, description: 'seulement les parties du mail qui changent' },
    relance: { type: 'object', properties: { titre: { type: 'string' }, echeance: { type: 'string', description: 'AAAA-MM-JJ' } }, description: 'seulement ce qui change' },
    projets: { type: 'array', description: "une présentation : les projets dont Paul corrige l'avis ou le ressenti, nommés comme dans la liste", items: { type: 'object', properties: { nom: { type: 'string' }, avis: { type: 'string', enum: ['intéressé', 'à creuser', 'pas intéressé'] }, ressenti: { type: 'string' } }, required: ['nom'] } },
    client_nom: { type: 'string', description: 'le nom du client si Paul le donne ou le corrige, sinon vide' },
    ressenti: { type: 'string', description: "ce que Paul dit de son ressenti sur le client (maturité, confiance, ce qui l'a animé, ses doutes), repris fidèlement ; vide sinon" },
    valider: { type: 'boolean', description: 'vrai seulement si Paul demande de valider, envoyer ou ranger maintenant' },
  },
  required: ['reponse'],
};

const enLigne = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v));

export function consigneAssistant({ seance: s, etat = {}, message, historique = [], aujourdhui = new Date() }) {
  const fiche = { ...(s.fiche || {}) };
  for (const [k, v] of Object.entries(etat.corrections || {})) fiche[k] = { valeur: v };
  const lignes = FICHE_SORTIE.map((f) => `${f.cle} (${f.libelle}${f.options ? ` ; l'une de : ${f.options.join(' / ')}` : ''}) = ${enLigne(fiche[f.cle]?.valeur) || '—'}`).join('\n');
  const coches = new Set(etat.coches || []);
  const mail = etat.mail || s.propositions?.mail || null;
  const relance = etat.relance || s.propositions?.relance || null;
  const projets = Array.isArray(etat.projets) ? etat.projets : s.projets || [];
  const fil = (historique || []).slice(-8).map((h) => `${h.qui === 'moi' ? 'Paul' : 'Toi'} : ${h.texte}`).join('\n');
  return `Tu es l'assistant de Klocka (investissement en murs commerciaux loués). Paul sort ${s.type === 'presentation' ? 'd\'une présentation de projets' : 'd\'un appel de stratégie'} avec ${s.client_nom || 'un investisseur'}. Tu as préparé la fiche et des actions ; il les relit avec toi avant de valider. Nous sommes le ${jourDit(aujourdhui)}.

Résumé de la visio : ${s.resume || '(aucun)'}

${s.type === 'presentation' ? `C'était une présentation de projets. Les projets et l'avis du client :\n${projets.map((p) => `- ${p.nom} : ${p.avis}${p.ressenti ? ` (${p.ressenti})` : ''}`).join('\n') || '(aucun)'}` : `La fiche de sortie (cle (libellé) = valeur) :\n${lignes}`}

Les actions, cochées ou non :
- twenty (le contact et la note dans Twenty CRM) : ${coches.has('twenty') ? 'cochée' : 'décochée'}
- mail (le mail de suite au client) : ${coches.has('mail') ? 'coché' : 'décoché'}${mail ? ` ; à ${mail.a || '(adresse manquante)'} ; objet « ${mail.objet || ''} » ; texte :\n${mail.corps || ''}` : ' ; aucun mail préparé'}
- relance (la prochaine action de Paul) : ${coches.has('relance') ? 'cochée' : 'décochée'}${relance ? ` ; « ${relance.titre} » le ${relance.echeance || '?'}` : ''}
La fiche client dans Klocka se crée toujours : elle ne se décoche pas.

${fil ? `Ce que vous vous êtes déjà dit :\n${fil}\n\n` : ''}Paul te dit maintenant : « ${message} »

Fais ce qu'il demande, rien de plus : coche ou décoche, corrige un champ de la fiche (valeur exacte ; une liste fermée prend l'une de ses options), réécris le mail (garde « Bien à vous, » puis {signature} à la fin), change la relance. S'il parle de son ressenti (« il est prêt », « confiance 4 sur 5 », « il hésite »), reprends-le dans « ressenti » et mets à jour maturite et confiance. S'il demande de valider ou d'envoyer, mets valider à vrai. Réponds en une à trois phrases, sans répéter tout ce qui est fait.`;
}

/** Pure : la décision du modèle, réduite à ce que le panneau sait appliquer. */
export function nettoyerDecision(d = {}) {
  const liste = (v) => [...new Set((Array.isArray(v) ? v : []).filter((x) => ACTIONS.includes(x)))];
  const fiche = {};
  for (const l of Array.isArray(d.fiche) ? d.fiche : []) {
    if (!FICHE_SORTIE.some((f) => f.cle === l?.cle)) continue;
    fiche[l.cle] = typeof l.valeur === 'string' ? l.valeur.trim().slice(0, 400) : '';
  }
  const partie = (o, cles, max) => {
    const x = {};
    for (const k of cles) { const v = texte(o?.[k], max); if (v) x[k] = v; }
    return Object.keys(x).length ? x : null;
  };
  const relance = partie(d.relance, ['titre', 'echeance'], 200);
  if (relance?.echeance && !/^\d{4}-\d{2}-\d{2}$/.test(relance.echeance)) delete relance.echeance;
  return {
    reponse: texte(d.reponse, 800) || "C'est noté.",
    cocher: liste(d.cocher), decocher: liste(d.decocher), fiche,
    mail: partie(d.mail, ['a', 'objet', 'corps'], 8000), relance: relance && Object.keys(relance).length ? relance : null,
    projets: (Array.isArray(d.projets) ? d.projets : []).map((p) => ({ nom: texte(p?.nom, 160), ...(['intéressé', 'à creuser', 'pas intéressé'].includes(p?.avis) ? { avis: p.avis } : {}), ...(texte(p?.ressenti, 600) ? { ressenti: texte(p.ressenti, 600) } : {}) })).filter((p) => p.nom),
    client_nom: texte(d.client_nom, 120), ressenti: texte(d.ressenti, 2000), valider: d.valider === true,
  };
}

/** Un message de Paul dans le chat d'après la visio : la décision, et le ressenti gardé sur la séance. */
export async function repondre(s, user, { message, historique = [], etat = {}, maintenant = new Date(), lire = null } = {}) {
  if (s.etat !== 'a_valider') return { ok: false, error: s.etat === 'validee' ? 'Cette visio est déjà rangée.' : "La fiche n'est pas encore prête." };
  const m = texte(message, 4000);
  if (!m) return { ok: false, error: 'Le message est vide.' };
  const appeler = lire || (async () => {
    const { invokeLLM } = await import('../llm.js');
    return invokeLLM({ prompt: consigneAssistant({ seance: s, etat, message: m, historique, aujourdhui: maintenant }), response_json_schema: SCHEMA_ASSISTANT, modele: MODELE_RAPIDE, max_tokens: 3000 });
  });
  const { mesurer } = await import('../llm-couts.js');
  const { resultat } = await mesurer({ operation: 'chat après une visio', par: user?.email || null, sur: s.id }, appeler);
  const decision = nettoyerDecision(resultat || {});
  let seance = s;
  // Le ressenti dit dans le chat rejoint celui de la séance : il part avec la découverte sur la fiche du client.
  if (decision.ressenti) seance = Records.update(ENTITE, s.id, { ressenti: [s.ressenti, decision.ressenti].filter(Boolean).join('\n') });
  if (decision.client_nom) seance = Records.update(ENTITE, s.id, { client_nom: decision.client_nom });
  return { ok: true, decision, seance };
}
