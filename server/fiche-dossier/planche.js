// La planche de la fiche (1er déc. 2026, Jules : « ce qu'on voit dès qu'on clique sur une fiche », sur sa capture
// « Sébastien Robic ») : la fiche telle qu'aujourd'hui (ficheVue), plus ce que la nouvelle présentation montre en tête :
// le téléphone et le mail de la personne, et les fiches qu'un agent nous a envoyées (les dossiers liés à sa fiche ou
// qui portent son mail), chacune avec son prix, son loyer, son rendement brut, sa date et l'analyste.

import { Records } from '../db.js';
import { ficheVue } from './modele.js';
import { prenomDe } from '../prospection/equipe.js';
import { MODELE_LEGER } from '../modeles.js';

const val = (x) => (x && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
const nombre = (x) => { const n = Number(String(val(x) ?? '').replace(/[^\d.,-]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };

/** Pure : une fiche envoyée, d'après son dossier : l'adresse (ou le titre), le prix, le loyer, le rendement brut. */
export function ficheEnvoyee(deal) {
  const lot = deal?.lots?.[0] || {};
  const x = lot.lot || lot.donnees || {};
  const ad = val(x.adresse) || {};
  const adresse = typeof ad === 'string' ? ad : [ad.rue, ad.ville].filter(Boolean).join(', ');
  const prix = nombre(x.prix_fai) || nombre(x.prix) || nombre(x.prix_net_vendeur);
  const loyer = nombre(x.loyer_annuel_ht_hc) || nombre(x.loyer_annuel_ht) || nombre(x.loyer_annuel);
  const annonce = nombre(x.rendement_annonce);
  const brut = annonce && annonce < 30 ? annonce : prix && loyer ? (loyer / prix) * 100 : null;
  const rendement = brut ? Math.round(brut * 10) / 10 : null;
  const titre = deal?.nom || lot.synthese?.titre || val(x.intitule_lot) || null;
  return {
    deal_id: deal.deal_id, titre: adresse && /\d/.test(adresse) ? adresse : titre || adresse || 'Dossier',
    prix, loyer, rendement, le: deal.created_date || deal.cree_le || null,
    par: (() => { const e = deal.analyste_email || deal.created_by || deal.cree_par || null; return e && /@klocka\.immo$/i.test(e) ? prenomDe(e) : null; })(),
  };
}

export function plancheDeLaFiche(cle) {
  const vue = ficheVue(cle);
  if (!vue) return { ok: false, error: 'Fiche introuvable.' };
  const [type, ...reste] = String(cle).split(':');
  const id = reste.join(':');
  const agent = type === 'agent' ? Records.get('AgentImmo', id) : null;
  const telephone = agent?.telephones?.[0] || null;
  const email = agent?.emails?.[0] || null;
  let envoyees = [];
  if (vue.genre === 'agent') {
    const ids = new Set((vue.liees || []).filter((l) => String(l.cle).startsWith('deal:')).map((l) => String(l.cle).slice(5)));
    const mails = (agent?.emails || []).map((e) => String(e).toLowerCase()).filter(Boolean);
    // Les dossiers liés à sa fiche, ou dont il est l'agent déclaré ; plus un mail seulement cité dans la source
    // (1er déc. 2026 : « Toute la nutrition, Paris 9 » chez un agent de Lorient).
    const deals = Records.list('Deal').filter((d) => ids.has(d.deal_id) || (mails.length && mails.includes(String(d.agent_email || '').toLowerCase())));
    envoyees = deals.map(ficheEnvoyee).sort((a, b) => String(b.le || '').localeCompare(String(a.le || '')));
  }
  // L'adresse ou la ville de chaque dossier lié, pour la ligne sous son nom (1er déc. 2026, Jules).
  const lieux = {};
  for (const l of vue.liees || []) {
    const [t, ...r] = String(l.cle).split(':');
    const idl = r.join(':');
    if (t === 'deal') {
      const dl = Records.findBy('Deal', 'deal_id', idl);
      const ad = val((dl?.lots?.[0]?.lot || dl?.lots?.[0]?.donnees || {}).adresse) || {};
      const lieu = typeof ad === 'string' ? ad : ad.rue ? ad.rue : ad.ville || null;
      if (lieu) lieux[l.cle] = lieu;
    } else if (t === 'projet') {
      const p = Records.get('Project', idl);
      const lieu = p?.adresse_complete ? String(p.adresse_complete).split(',')[0] : p?.ville || null;
      if (lieu) lieux[l.cle] = lieu;
    }
  }
  // Ce à quoi chaque note est liée, hors de cette fiche (les pastilles sous la note, capture de Jules du 1er déc. 2026).
  const liensDesNotes = {};
  for (const n of vue.notes || []) {
    const e = Records.get('EntreeDossier', n.id);
    const note = e?.note_id ? Records.get('NoteDossier', e.note_id) : null;
    const autres = (note?.liens || []).filter((l) => l.cle && l.cle !== cle && l.nom).map((l) => ({ cle: l.cle, genre: l.genre || null, nom: String(l.nom).split(/\s+-\s+/)[0] }));
    if (autres.length) liensDesNotes[n.id] = autres;
  }
  return { ok: true, vue, telephone, email, envoyees, lieux, liens_des_notes: liensDesNotes };
}

// ---------------------------------------------------------------------------
// Le résumé en points (1er déc. 2026, Jules : « le résumé IA plus court, avec plus de structure, moins un bloc »)
// ---------------------------------------------------------------------------

const MODELE_RAPIDE = MODELE_LEGER;
const SCHEMA = {
  type: 'object',
  properties: {
    points: {
      type: 'array', maxItems: 4,
      items: { type: 'object', properties: { titre: { type: 'string' }, texte: { type: 'string' } }, required: ['titre', 'texte'] },
    },
  },
  required: ['points'],
};

/** Pure : la consigne. */
export function consignePoints(vue) {
  return [
    `Tu résumes pour l'équipe de Klocka (investissement en murs de commerce) la fiche « ${vue.nom} » (${vue.genre}). Rends trois ou quatre points courts, chacun avec un titre d'un à trois mots (par exemple « Qui », « Ses dossiers », « Où on en est », « La suite ») et un texte de 12 mots au plus, en français simple, sans tiret long ni emoji.`,
    "N'invente rien : seulement ce que dit le résumé ou les dernières notes ci-dessous. Pas de point vide.",
    `Le résumé actuel : ${String(vue.resume || '').slice(0, 2500)}`,
    vue.derniere?.texte ? `La dernière note : ${String(vue.derniere.texte).slice(0, 800)}` : '',
    vue.prochaine?.titre ? `La prochaine action : ${vue.prochaine.titre}` : '',
  ].filter(Boolean).join('\n\n');
}

/** Pure : les points nettoyés (quatre au plus, titres et textes courts, sans tiret long). */
export function nettoyerPoints(points) {
  const propre = (t, n) => String(t || '').replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
  return (Array.isArray(points) ? points : []).map((p) => ({ titre: propre(p?.titre, 30), texte: propre(p?.texte, 140) })).filter((p) => p.titre && p.texte).slice(0, 4);
}

/** Le résumé en points d'une fiche, écrit une fois par état du résumé et gardé sur la fiche. `lire` : le modèle (tests). */
export async function resumeEnPoints(cle, { lire = null } = {}) {
  const vue = ficheVue(cle);
  if (!vue?.resume) return { ok: true, points: [] };
  const { createHash } = await import('crypto');
  const sig = createHash('sha1').update(`${vue.resume}|${vue.derniere?.le || ''}|${vue.prochaine?.id || ''}`).digest('hex').slice(0, 16);
  const f = Records.findBy('FicheDossier', 'cle', cle);
  // Un résumé écrit à la main se montre tel quel : pas de points, pas d'appel au modèle (17 déc. 2026).
  if (f?.resume_source === 'main') return { ok: true, points: [] };
  if (f?.resume_points?.sig === sig) return { ok: true, points: f.resume_points.points };
  const appeler = lire || (async (prompt) => {
    const { invokeLLM } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    return (await mesurer({ operation: 'résumé de fiche en points', sur: cle }, () => invokeLLM({ prompt, response_json_schema: SCHEMA, modele: MODELE_RAPIDE, max_tokens: 500 }))).resultat;
  });
  let r = null;
  try { r = await appeler(consignePoints(vue)); } catch { r = null; }
  const points = nettoyerPoints(r?.points);
  if (points.length && f) Records.update('FicheDossier', f.id, { resume_points: { sig, points, le: new Date().toISOString() } });
  return { ok: true, points };
}
