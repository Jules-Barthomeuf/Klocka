// La fiche d'un client remplie par ses rendez-vous (17 déc. 2026, Jules : « vas-y, oui » à la passe Haiku : « lit chaque
// rendez-vous et remplit les Détails du client et son résumé, environ 0,005 $ par appel »). Un rendez-vous importé des
// notes de Gemini et relié à un client de Twenty est lu une fois par Haiku, sur les notes seules (pas la transcription :
// les notes de Gemini disent déjà les chiffres, et coûtent dix fois moins). Ce qu'il en retient :
// - Twenty : budget, apport (fondPropre), ville cherchée, métier, patrimoine, seulement là où la case est vide ;
//   le revenu n'est pas écrit (Twenty le garde sans dire s'il est mensuel ou annuel) ;
// - la fiche du client : son résumé, refait avec l'ancien, sauf s'il a été écrit à la main ;
// - la séance : `extrait`, pour ne jamais relire deux fois le même rendez-vous.

import { Records } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'SeanceVisio';
const PLAFOND_NOTES = 9000;

export const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string', description: 'Le résumé du client, 3 à 5 phrases simples' },
    budget: { type: ['number', 'null'], description: "Budget total d'acquisition en euros" },
    apport: { type: ['number', 'null'], description: 'Apport ou épargne mobilisable en euros' },
    revenus_mensuels: { type: ['number', 'null'] },
    ville: { type: ['string', 'null'], description: 'Ville ou zone où il cherche' },
    metier: { type: ['string', 'null'] },
    patrimoine: { type: ['string', 'null'], description: 'Ce qu’il détient déjà, en une ligne' },
    objectif: { type: ['string', 'null'], description: 'Son objectif, en une ligne' },
    projets: { type: 'array', items: { type: 'object', properties: { nom: { type: 'string' }, avis: { type: 'string' } }, required: ['nom', 'avis'] } },
  },
  required: ['resume', 'budget', 'apport', 'revenus_mensuels', 'ville', 'metier', 'patrimoine', 'objectif', 'projets'],
};

/** Pure : les notes de Gemini d'une séance, en texte. */
export function texteDesNotes(s) {
  const n = s?.notes || {};
  const l = [
    n.accroche,
    ...(n.resume || []).map((r) => [r.titre, r.texte].filter(Boolean).join(' : ')),
    n.decisions?.length ? `Décisions : ${n.decisions.join(' ; ')}` : null,
    n.etapes?.length ? `Étapes suivantes : ${n.etapes.map((e) => `${e.qui ? `[${e.qui}] ` : ''}${e.texte}`).join(' ; ')}` : null,
    ...(n.details || []).map((d) => [d.titre, d.texte].filter(Boolean).join(' : ')),
  ].filter(Boolean).join('\n');
  return l.slice(0, PLAFOND_NOTES);
}

/** Pure : la consigne de Haiku. */
export function consigneFiche(s, { ancien = null } = {}) {
  const type = s.type === 'presentation' ? 'une présentation de projets immobiliers' : "un appel de stratégie (découverte)";
  return `Tu lis les notes d'un rendez-vous de Klocka (conseil en investissement dans les murs de commerce) avec le client ${s.client_nom || ''} : ${type}, le ${String(s.debut || '').slice(0, 10)}.

${ancien ? `Le résumé actuel du client, à garder et compléter (ne perds rien d'important) :\n${ancien}\n\n` : ''}Les notes :
${texteDesNotes(s)}

Rends :
- resume : le client en 3 à 5 phrases simples, en français, sans tiret long : qui il est, ce qu'il cherche, ses moyens, où on en est et la prochaine étape.
- budget, apport, revenus_mensuels : des nombres en euros, seulement s'ils sont dits clairement, sinon null. Une fourchette : la valeur haute pour le budget, la basse pour l'apport.
- ville, metier, patrimoine, objectif : une courte ligne, ou null si non dit.
- projets : pour une présentation, chaque projet présenté (nom ou ville et type) et son avis en quelques mots ; sinon [].
N'invente rien.`;
}

const vide = (v) => v == null || v === '' || v === 0 || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some((x) => x != null && x !== ''));
const nombre = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
const ligne = (v, max = 200) => (typeof v === 'string' && v.trim() ? v.replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').trim().slice(0, max) : null);

/** Pure : ce qu'on écrit sur la ligne de Twenty : les cases vides seulement. */
export function champsTwenty(extrait, t = {}) {
  const p = {};
  if (vide(t.budget) && nombre(extrait?.budget)) p.budget = nombre(extrait.budget);
  if (vide(t.fondPropre) && nombre(extrait?.apport)) p.fondPropre = nombre(extrait.apport);
  if (vide(t.lieuDeRecherche) && ligne(extrait?.ville)) p.lieuDeRecherche = ligne(extrait.ville);
  if (vide(t.fonction) && ligne(extrait?.metier)) p.fonction = ligne(extrait.metier);
  if (vide(t.patrimoine) && ligne(extrait?.patrimoine)) p.patrimoine = ligne(extrait.patrimoine, 400);
  return p;
}

/**
 * Lit un rendez-vous une fois et remplit la fiche de son client. `lire(prompt)` : le modèle (tests) ; `twenty` :
 * `{ lire(id), modifier(id, valeurs) }` (tests). Rend `{ ok, fait, cout, twenty: [champs écrits], resume }`.
 */
export async function remplirDepuisRendezVous(seanceId, user = null, { lire = null, twenty = null, maintenant = new Date() } = {}) {
  const s = Records.get(ENTITE, String(seanceId || ''));
  if (!s || s.source !== 'gemini') return { ok: false, error: 'Rendez-vous introuvable.' };
  if (s.extrait) return { ok: true, fait: false, raison: 'deja' };
  if (!s.client_twenty_id) return { ok: true, fait: false, raison: 'sans client' };
  if (!texteDesNotes(s)) return { ok: true, fait: false, raison: 'sans notes' };
  const { fiche } = await import('../fiche-dossier/modele.js');
  const cle = `twenty:clients:${s.client_twenty_id}`;
  const f = fiche(cle, { genre: 'client', nom: s.client_nom });
  const ancien = String(f.resume || '').trim() || null;
  const appeler = lire || (async (prompt) => {
    const { invokeLLM } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    const m = await mesurer({ operation: 'fiche client depuis un rendez-vous (Haiku)', par: user?.email || null, sur: s.id },
      () => invokeLLM({ prompt, response_json_schema: SCHEMA, modele: MODELE_LEGER, max_tokens: 1200 }));
    return { r: m.resultat, cout: m.consommation?.cout || 0 };
  });
  const { r, cout } = await appeler(consigneFiche(s, { ancien }));
  const extrait = {
    resume: ligne(r?.resume, 2000), budget: nombre(r?.budget), apport: nombre(r?.apport), revenus_mensuels: nombre(r?.revenus_mensuels),
    ville: ligne(r?.ville), metier: ligne(r?.metier), patrimoine: ligne(r?.patrimoine, 400), objectif: ligne(r?.objectif, 300),
    projets: (Array.isArray(r?.projets) ? r.projets : []).map((p) => ({ nom: ligne(p?.nom, 160), avis: ligne(p?.avis, 300) })).filter((p) => p.nom).slice(0, 12),
    le: maintenant.toISOString(), cout: Math.round((cout || 0) * 10000) / 10000,
  };
  Records.update(ENTITE, s.id, { extrait });
  // Le résumé de la fiche, sauf s'il a été écrit à la main.
  let resume = false;
  if (extrait.resume && f.resume_source !== 'main') {
    Records.update('FicheDossier', f.id, { resume: extrait.resume, resume_source: 'haiku-rendez-vous', resume_points: null, maj_le: maintenant.toISOString() });
    resume = true;
  }
  // Twenty : les cases vides seulement.
  let ecrits = [];
  try {
    const T = twenty || await (async () => { const m = await import('../twenty.js'); return { lire: (id) => m.lire('clientsListe', id), modifier: (id, v) => m.modifier('clientsListe', id, v) }; })();
    const ligneT = await T.lire(s.client_twenty_id);
    const p = champsTwenty(extrait, ligneT || {});
    if (Object.keys(p).length) { await T.modifier(s.client_twenty_id, p); ecrits = Object.keys(p); }
  } catch (e) { console.warn('[rendez-vous] Twenty', s.client_twenty_id, e?.message || e); }
  Records.update(ENTITE, s.id, { extrait: { ...extrait, twenty: ecrits } });
  return { ok: true, fait: true, cout: extrait.cout, twenty: ecrits, resume };
}
