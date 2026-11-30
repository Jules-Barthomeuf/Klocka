// Corriger une carte par le chat (30 nov. 2026, Jules : « je veux qu'on puisse dire au chat enlève le dossier lié à … ou
// toute autre question sur les fiches, et que ça les update bien »). Le message tapé juste après une carte est lu avec elle :
// une correction (un dossier lié à tort, « pourquoi tu l'as liée à … », le mail à reprendre, une action en trop) refait la
// proposition avec les bons liens, la carte d'avant est remplacée ; une réponse à sa question, ou autre chose, repart
// comme avant. Une carte déjà validée est d'abord défaite (annulerNote), puis la nouvelle attend un OK.

import { Records } from '../db.js';
import { invokeLLM } from '../llm.js';
import { mesurer } from '../llm-couts.js';
import { annulerNote, lienPropre, prenomDe } from './modele.js';
import { dossiersDuFil, texteDuFil } from './fil-du-chat.js';
import { reglesPourConsigne } from '../ak/regles.js';
import { fichesDevinees, proposer } from './ranger.js';

const GENRE_LISIBLE = { bien: 'dossier', agent: 'agent', client: 'client', agence: 'agence' };
const propre = (t, n = 600) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

const SCHEMA = {
  type: 'object',
  properties: {
    genre: { type: 'string', enum: ['correction', 'reponse', 'autre'] },
    retirer: { type: 'array', items: { type: 'string' } },
    ajouter: { type: 'array', items: { type: 'string' } },
    mention: { type: 'string' },
    consigne: { type: 'string' },
    reponse: { type: 'string' },
  },
  required: ['genre', 'retirer', 'ajouter', 'consigne', 'reponse'],
};

/** Pure : ce que la carte propose, en quelques lignes (les actions, les messages préparés, les fiches touchées, les questions). */
export function resumeDeLaCarte(note) {
  const p = note?.proposition || {};
  const l = [];
  for (const a of p.actions || []) {
    const b = a.brouillon;
    l.push(`- action : ${a.titre}${b ? ` (${b.canal || a.genre}${b.a ? ` à ${b.a}` : ''}${b.objet ? `, objet « ${b.objet} »` : ''})` : ''}`);
    if (b?.texte) l.push(`  message préparé : ${propre(b.texte, 500)}`);
  }
  for (const f of p.fiches || []) if (f.elements?.length || f.etape) l.push(`- fiche « ${f.nom} » : ${(f.elements || []).map((e) => propre(e.texte, 140)).join(' ; ')}${f.etape ? ` ; étape ${f.etape}` : ''}`);
  for (const q of p.questions || []) l.push(`- question posée : ${q.texte}`);
  return l.join('\n') || '- rien à ranger';
}

/** La consigne du modèle qui lit le message tapé sous la carte. */
export function consigneCorrection({ auteur, note, liens, candidats, message, chat }) {
  return `Tu es l'assistant de l'équipe Klocka. ${auteur} t'a donné une note ; tu as proposé ce que tu en ranges sur les fiches (${note.etat === 'rangee' ? 'il a déjà validé' : 'pas encore validé'}). Il t'écrit maintenant un message, juste sous ta proposition. Dis s'il la corrige ou la commente, s'il répond à une question que tu as posée, ou s'il parle d'autre chose.${reglesPourConsigne()}

Sa note :
"""
${propre(note.texte, 4000)}
"""

Fiches liées à la note :
${liens.map((l, i) => `L${i + 1} : ${GENRE_LISIBLE[l.genre] || l.genre} « ${l.nom} »${l.detail ? ` (${l.detail})` : ''}`).join('\n') || '(aucune)'}

Ce que tu proposes :
${resumeDeLaCarte(note)}

Autres fiches possibles :
${candidats.map((c, i) => `C${i + 1} : ${GENRE_LISIBLE[c.genre] || c.genre} « ${c.nom} »${c.du_chat ? ' (le dossier dont parlait le chat)' : ''}`).join('\n') || '(aucune)'}
${chat ? `\nLe chat juste avant la note :\n"""\n${chat}\n"""\n` : ''}
Son message :
"""
${propre(message, 2000)}
"""

Rends :
- genre : « correction » s'il corrige ou commente ta proposition (un dossier ou une personne liés à tort, une fiche à retirer ou à ajouter, le message préparé à reprendre, une action en trop ou qui manque, un fait mal compris), ou s'il demande pourquoi elle est ainsi : « pourquoi tu l'as liée à X ? » veut dire que le lien à X est faux. « reponse » s'il répond seulement à une question que tu as posée, ou donne la date d'une action. « autre » s'il parle d'autre chose (une nouvelle demande, une question sans lien avec ta proposition).
- retirer : les fiches liées à délier (L1, L2…) : celles qu'il dit fausses ou à enlever, ou qu'il remplace par une autre.
- ajouter : les fiches à lier (C1, C2…) : celles qu'il nomme ou désigne. Quand il retire un dossier sans dire lequel est le bon, le dossier dont parlait le chat, s'il y en a un.
- mention : le nom d'un dossier ou d'une personne qu'il veut lier et qui n'est dans aucune liste ; sinon vide.
- consigne : sa correction, dite comme une instruction pour refaire ta proposition, avec ses mots et ses chiffres (« Le mail porte sur 2 rue Biscarra à Nice, pas sur KOKOON ; tutoie Jordan ») ; vide si seuls les liens changent.
- reponse : une phrase pour lui, au tutoiement, qui dit ce que tu changes (« Je retire KOKOON et je mets la note sur 2 rue Biscarra, Nice. »). À un « pourquoi », commence par la raison en quelques mots quand elle se voit (« Jordan Galy est l'agent de KOKOON, je l'y ai rattaché par son nom. »). Vide si genre n'est pas « correction ».`;
}

/** Pure : les repères rendus (L2, C1…) en fiches, sans doublon. */
export function lireReperes(reperes, liste, prefixe) {
  const vus = new Set();
  return (Array.isArray(reperes) ? reperes : []).map((r) => {
    const m = new RegExp(`^${prefixe}\\s*(\\d+)\\b`, 'i').exec(String(r || '').trim());
    return m ? liste[Number(m[1]) - 1] : null;
  }).filter((x) => x && !vus.has(x.cle) && vus.add(x.cle));
}

/**
 * Lit le message tapé sous une carte et, si c'est une correction, refait la proposition.
 * @returns {Promise<{ok:boolean, genre:string, reponse?:string, note_id?:string, liens?:Array, proposition?:object, remplace?:string, defaite?:boolean, error?:string}>}
 */
export async function corrigerNote(note, message, user, { fil = null, lire = null, refaire = proposer, devinees = fichesDevinees, chercher = null, surEtape = () => {} } = {}) {
  const t = String(message || '').trim();
  if (!note || !t) return { ok: true, genre: 'autre' };
  if (!['proposee', 'rangee'].includes(note.etat)) return { ok: true, genre: 'autre' };
  if (note.par && user?.email && note.par !== user.email) return { ok: true, genre: 'autre' };
  const auteur = prenomDe(user?.email) || 'La personne';
  const liens = (note.liens || []).map((l) => lienPropre(l) || l).filter((l) => l?.cle);
  surEtape('Je relis ma proposition avec ton message');
  // Les fiches qu'il pourrait vouloir : le dossier du chat, puis celles que son message nomme.
  let duChat = [];
  try { duChat = dossiersDuFil(fil || []); } catch { duChat = []; }
  let nommees = [];
  try { nommees = await devinees(t, user, { limite: 6 }); } catch { nommees = []; }
  const candidats = [...duChat.map((d) => ({ ...d, du_chat: true })), ...nommees]
    .filter((c, i, a) => !liens.some((l) => l.cle === c.cle) && a.findIndex((x) => x.cle === c.cle) === i).slice(0, 8);
  const prompt = consigneCorrection({ auteur, note, liens, candidats, message: t, chat: fil ? texteDuFil(fil, { auteur, max: 2000 }) : '' });
  const appeler = lire || (() => invokeLLM({ prompt, response_json_schema: SCHEMA, effort: 'low', max_tokens: 900 }));
  const { resultat: r } = await mesurer({ operation: 'ranger une note', par: user?.email || null }, appeler);
  const genre = ['correction', 'reponse', 'autre'].includes(r?.genre) ? r.genre : 'autre';
  if (genre !== 'correction') return { ok: true, genre };

  const retires = lireReperes(r.retirer, liens, 'L');
  let ajoutes = lireReperes(r.ajouter, candidats, 'C');
  // Un nom hors des listes : la première fiche qui lui répond.
  const mention = propre(r.mention, 120);
  if (mention && !ajoutes.length) {
    try {
      const trouve = await (chercher || (await import('./chercher.js')).chercher)(mention, user, { limite: 2 });
      const x = [...(trouve.biens || []), ...(trouve.agents || []), ...(trouve.clients || [])].map((y) => lienPropre(y)).find(Boolean);
      if (x) ajoutes = [x];
    } catch { /* sans elle, la correction se fait quand même */ }
  }
  const nouveaux = [...liens.filter((l) => !retires.some((x) => x.cle === l.cle)), ...ajoutes]
    .filter((l, i, a) => a.findIndex((x) => x.cle === l.cle) === i).slice(0, 8);
  const consigne = propre(r.consigne, 800);
  if (retires.length) surEtape(`Je retire ${retires.map((l) => `« ${l.nom} »`).join(', ')}`);
  if (ajoutes.length) surEtape(`Je lie ${ajoutes.map((l) => `« ${l.nom} »`).join(', ')}`);
  const defaite = note.etat === 'rangee';
  if (defaite) {
    const a = annulerNote(note, user);
    if (!a.ok) return { ok: false, genre, error: a.error };
    surEtape("Je défais ce qui avait été rangé, la nouvelle proposition attend ton OK");
  }
  const texte = [String(note.texte || ''), consigne ? `Précision de ${auteur} après ta première proposition : ${consigne}` : null, retires.length ? `Cette note ne concerne pas ${retires.map((l) => `« ${l.nom} »`).join(', ')}.` : null].filter(Boolean).join('\n\n');
  const p = await refaire({ texte, liens: nouveaux, libre: !nouveaux.length, fil, exclure: retires.map((l) => l.cle), forcerNote: true, action_id: note.action_id || null, transcription: !!note.transcription }, user, { surEtape });
  if (!p.ok) return { ok: false, genre, error: p.error || "Je n'ai pas pu refaire la proposition." };
  if (p.note_id) Records.update('NoteDossier', note.id, { ...(defaite ? {} : { etat: 'remplacee' }), remplacee_par: p.note_id, corrigee_par_message: t.slice(0, 2000) });
  return { ok: true, genre, reponse: propre(r.reponse, 400) || null, ...p, texte_note: texte, remplace: note.id, defaite };
}
