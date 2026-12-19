// Qui a vraiment appelé (19 déc. 2026, Jules : « il y a des appels où c'est marqué Jules et en fait c'est Coralie qui a
// appelé ; il faut que tu regardes la transcription »). Le compte qui a enregistré l'appel (`par`) n'est pas toujours
// celui qui parlait : on lit d'abord la transcription (présentation, adresse dictée, nom épelé, « Madame Guillaud »),
// puis le résumé (« Coralie a promis… »), et le compte en dernier recours, dit comme tel. Pur, sans IA.

import { EQUIPE } from './equipe.js';

const NOMS_DE_FAMILLE = { Jules: 'barthomeuf', Coralie: 'guillaud', Nora: 'lorinquer', Maxime: 'pama' };
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Les indices, pour chaque membre de l'équipe : ce qui ne peut venir que de lui ou d'elle.
const INDICES = EQUIPE.map(({ prenom, email }) => {
  const p = prenom.toLowerCase();
  const nom = NOMS_DE_FAMILLE[prenom] || null;
  const local = echapper(String(email).split('@')[0]);
  return {
    prenom,
    res: [
      new RegExp(`\\b${p}\\b(?:\\s+\\w+)?,?\\s+(?:de chez|de la soci[ée]t[ée]|chez|pour|de)\\s+(?:la soci[ée]t[ée]\\s+)?klocka`, 'i'),
      new RegExp(`\\b${local}\\b|\\b${p} point ${local.split('\\.')[1] || ''}\\b`, 'i'),
      new RegExp(`(?:je suis|je m'appelle|moi c'est|c'est)\\s+${p}\\b`, 'i'),
      ...(nom ? [new RegExp(`\\b${nom}\\b|\\b${nom.slice(0, 5).split('').join('-')}`, 'i')] : []),
    ],
  };
});

const prenomDuCompte = (par) => EQUIPE.find((m) => m.email === String(par || '').toLowerCase())?.prenom
  || (String(par || '').split('@')[0].split('.')[0].replace(/^./, (c) => c.toUpperCase()) || null);

/** Pure : les indices trouvés dans un texte, par prénom, avec un extrait autour. */
export function indicesAppelant(texte) {
  const t = String(texte || '');
  const out = {};
  for (const { prenom, res } of INDICES) {
    for (const re of res) {
      const m = t.match(re);
      if (m) (out[prenom] = out[prenom] || []).push(t.slice(Math.max(0, m.index - 70), m.index + m[0].length + 50).replace(/\s+/g, ' ').trim());
    }
  }
  return out;
}

/**
 * Pure : qui a appelé. `{ qui, comment, preuve, compte }` ; `comment` : transcription | résumé | douteux | compte |
 * pas_enregistre. `qui` est un prénom de l'équipe quand un indice le dit, sinon celui du compte.
 */
export function appelantDe(x = {}) {
  const compte = prenomDuCompte(x.par);
  const t = String(x.transcription_gardee || x.transcription || '');
  // Un récit tapé par l'analyste (« Résumé de l'appel par l'analyste… ») n'est pas un enregistrement.
  const enregistre = !!t.trim() && !/^Résumé de l'appel par l'analyste/.test(t);
  if (enregistre) {
    const i = indicesAppelant(t);
    const k = Object.keys(i).sort((a, b) => i[b].length - i[a].length);
    if (k.length === 1 || (k.length > 1 && i[k[0]].length > i[k[1]].length)) return { qui: k[0], comment: 'transcription', preuve: i[k[0]][0], compte };
    if (k.length > 1) return { qui: compte, comment: 'douteux', preuve: k.map((n) => `${n} : ${i[n][0]}`).join(' / '), compte };
  }
  const r = [x.resume, x.passe, typeof x.notes === 'string' ? x.notes : ''].filter(Boolean).join(' ');
  const prenoms = EQUIPE.map((m) => m.prenom).join('|');
  const m = r.match(new RegExp(`\\b(${prenoms})\\b(?: [A-Z][a-zé]+)?(?= (?:a |lui |l'a |doit |va |rappel|envoie|présente|explique|promet|précise|propose|demande|fait|pour Klocka))`))
    || r.match(new RegExp(`Appel de (${prenoms})\\b`));
  if (m) return { qui: m[1], comment: 'résumé', preuve: r.slice(Math.max(0, m.index - 30), m.index + 90).trim(), compte };
  return { qui: compte, comment: enregistre ? 'compte' : 'pas_enregistre', preuve: null, compte };
}
