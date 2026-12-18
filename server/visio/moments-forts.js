// Les moments forts d'un rendez-vous (18 déc. 2026, Jules : « voir les moments chauds, les highlights, naviguer avec des
// flèches, le passage encadré ; au clic, à gauche une interprétation à la place du résumé, comme une analyse de bail » ;
// version A de /PlancheMomentsForts choisie, « mets ça en local avec les vrais trucs »).
// Haiku lit la transcription une fois par rendez-vous, à la première ouverture (environ 1 centime, accord de Jules le
// 18 déc. 2026), et rend 3 à 8 moments : la sorte, un titre, les répliques encadrées, la phrase exacte, ce que ça veut
// dire, comment y répondre. Gardé sur la séance (`moments`), jamais relu. Plafond : 3 $ en tout (Meta), puis plus rien.

import { Records, Meta } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'SeanceVisio';
export const SORTES = ['crainte', 'objection', 'interet', 'chiffre', 'question', 'etape'];
export const CLE_COUT = 'rendez-vous.moments_forts';
export const PLAFOND = 3;
const MAX_TEXTE = 90000;

export const SCHEMA = {
  type: 'object',
  properties: {
    moments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sorte: { type: 'string', enum: SORTES },
          titre: { type: 'string', description: 'Le moment en une phrase courte, le client pour sujet (ex. : « Il a peur de… »)' },
          de: { type: 'integer', description: 'Numéro de la première réplique du passage' },
          a: { type: 'integer', description: 'Numéro de la dernière réplique du passage' },
          citation: { type: 'string', description: 'La phrase la plus parlante du passage, mot pour mot' },
          lecture: { type: 'string', description: 'Ce que ça veut dire : ce qu’il pense vraiment, 1 à 3 phrases' },
          reponse: { type: 'string', description: 'Comment y répondre ou quoi faire, 1 à 2 phrases' },
        },
        required: ['sorte', 'titre', 'de', 'a', 'citation', 'lecture', 'reponse'],
      },
    },
  },
  required: ['moments'],
};

const hms = (s) => { const x = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };
const propre = (v, max = 600) => (typeof v === 'string' && v.trim() ? v.replace(/\s*—\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max) : null);

/** Pure : la transcription numérotée, une réplique par ligne (le numéro est sa place dans la liste). */
export function transcriptionNumerotee(s, max = MAX_TEXTE) {
  const debut = Date.parse(s?.debut);
  const lignes = (s?.repliques || []).map((r, i) => {
    const sec = Number.isFinite(r.s) ? r.s : (Number.isFinite(debut) && Date.parse(r.t) ? (Date.parse(r.t) - debut) / 1000 : null);
    const nom = r.nom || (r.qui === 'client' ? s.client_nom || 'Client' : 'Klocka');
    return `[${i}]${sec != null ? ` ${hms(sec)}` : ''} ${nom}: ${r.texte}`;
  });
  let t = lignes.join('\n');
  if (t.length > max) t = `${t.slice(0, Math.round(max * 0.6))}\n[…]\n${t.slice(-Math.round(max * 0.4))}`;
  return t;
}

/** Pure : la consigne de Haiku. */
export function consigneMoments(s) {
  const sorte = s.type === 'presentation' ? 'une présentation de projets immobiliers' : 'un appel de stratégie (découverte)';
  return `Tu lis un rendez-vous de Klocka (conseil en investissement dans les murs de commerce) avec le client ${s.client_nom || ''} : ${sorte}.
Trouve ses moments forts : ceux qu'un conseiller doit relire avant de le rappeler. Entre 3 et 8, les plus importants seulement.
Sortes :
- crainte : une peur, une inquiétude du client
- objection : une raison de dire non, une réserve sur un bien ou sur la démarche
- interet : ce qui lui plaît, ce qui le fait avancer
- chiffre : un montant, un budget, un apport, un rendement qu'il pose
- question : une vraie question qui attend une réponse
- etape : ce qui a été convenu pour la suite

La transcription (chaque ligne : [numéro] moment, qui, texte) :
${transcriptionNumerotee(s)}

Pour chaque moment : de et a, les numéros de la première et de la dernière réplique du passage (court : 1 à 6 répliques) ;
titre : une phrase courte, le client pour sujet ; citation : sa phrase la plus parlante, mot pour mot ; lecture : ce que ça
veut dire vraiment ; reponse : comment y répondre ou quoi faire. Dans l'ordre du rendez-vous. Français simple, sans tiret
long. N'invente rien.`;
}

/** Pure : les moments rendus, vérifiés et rattachés aux répliques (`de` et `a` deviennent leurs numéros `n`). */
export function momentsPropres(lus = [], repliques = []) {
  const N = repliques.length;
  const out = [];
  for (const m of Array.isArray(lus) ? lus : []) {
    if (!m || !SORTES.includes(m.sorte)) continue;
    let de = Math.round(Number(m.de)), a = Math.round(Number(m.a));
    if (!Number.isFinite(de) || de < 0 || de >= N) continue;
    if (!Number.isFinite(a) || a < de) a = de;
    a = Math.min(a, N - 1, de + 12);
    const titre = propre(m.titre, 160);
    if (!titre) continue;
    out.push({ sorte: m.sorte, titre, de: repliques[de].n ?? de, a: repliques[a].n ?? a, i: de, citation: propre(m.citation, 400), lecture: propre(m.lecture), reponse: propre(m.reponse, 400) });
  }
  // Dans l'ordre, sans deux passages qui se chevauchent.
  out.sort((x, y) => x.i - y.i);
  const gardes = [];
  let fin = -1;
  for (const m of out) {
    const ia = repliques.findIndex((r, k) => (r.n ?? k) === m.a);
    if (m.i <= fin) continue;
    fin = ia;
    const { i: _i, ...reste } = m;
    gardes.push(reste);
  }
  return gardes.slice(0, 8);
}

export const coutTotal = () => Number(JSON.parse(Meta.get(CLE_COUT) || '{}').cout) || 0;

/**
 * Lit les moments forts d'un rendez-vous, une seule fois. `lire(prompt)` rend `{ r, cout }` (tests).
 * Rend `{ ok, fait, moments, raison? }`.
 */
export async function lireMomentsForts(id, user = null, { lire = null, maintenant = new Date() } = {}) {
  const s = Records.get(ENTITE, String(id || ''));
  if (!s || s.essai || s.etat === 'abandonnee') return { ok: false, error: 'Rendez-vous introuvable.' };
  if (Array.isArray(s.moments)) return { ok: true, fait: false, raison: 'deja', moments: s.moments };
  if ((s.repliques || []).length < 6) return { ok: true, fait: false, raison: 'vide', moments: null };
  const total = coutTotal();
  if (total >= PLAFOND) return { ok: true, fait: false, raison: 'plafond', moments: null };
  const appeler = lire || (async (p) => {
    const { invokeLLM } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    const m = await mesurer({ operation: 'moments forts d’un rendez-vous (Haiku)', par: user?.email || null, sur: s.id },
      () => invokeLLM({ prompt: p, response_json_schema: SCHEMA, modele: MODELE_LEGER, max_tokens: 3000 }));
    return { r: m.resultat, cout: m.consommation?.cout || 0 };
  });
  const { r, cout } = await appeler(consigneMoments(s));
  const moments = momentsPropres(r?.moments, s.repliques || []);
  Records.update(ENTITE, s.id, { moments, moments_lus_le: maintenant.toISOString() }, { garderDate: true });
  Meta.set(CLE_COUT, JSON.stringify({ cout: Math.round((total + (cout || 0)) * 10000) / 10000, le: maintenant.toISOString() }));
  return { ok: true, fait: true, moments, cout };
}

/** Les rendez-vous dont les moments forts restent à lire, du plus récent au plus ancien. */
export function aLire(seances = Records.list(ENTITE)) {
  return seances.filter((s) => !s.essai && s.etat !== 'abandonnee' && !Array.isArray(s.moments) && (s.repliques || []).length >= 6)
    .sort((a, b) => String(b.debut || '').localeCompare(String(a.debut || '')));
}

// Tous les rendez-vous lus d'un coup, une fois, en ligne (18 déc. 2026, Jules : « vas-y oui », pour « ce qui le bloque »
// et « sa prochaine étape » sur chaque fiche client ; environ 300 à 0,4 centime). Un à la fois, une pause entre deux ;
// le plafond de 3 $ (CLE_COUT, partagé avec les ouvertures) arrête tout.
export const CLE_TOUS = 'rendez-vous.moments_tous_18dec';
export async function lireTous({ pause = 800, lire = null } = {}) {
  let faits = 0, sautes = 0, cout = 0, arrete = false;
  const liste = aLire();
  for (const s of liste) {
    try {
      const r = await lireMomentsForts(s.id, null, { lire });
      if (r.raison === 'plafond') { arrete = true; break; }
      if (r.fait) { faits++; cout += r.cout || 0; } else sautes++;
    } catch (e) { sautes++; console.warn('[moments forts]', s.id, e?.message || e); }
    if (pause) await new Promise((ok) => setTimeout(ok, pause));
  }
  return { faits, sautes, cout: Math.round(cout * 10000) / 10000, arrete, total: liste.length };
}
export function lancerLectureDeTousUneFois() {
  if (process.env.NODE_TEST_CONTEXT || !process.env.RENDER || Meta.get(CLE_TOUS)) return false;
  Meta.set(CLE_TOUS, JSON.stringify({ lance_le: new Date().toISOString() }));
  setTimeout(() => {
    lireTous()
      .then((r) => { Meta.set(CLE_TOUS, JSON.stringify({ ...r, fini_le: new Date().toISOString() })); console.log('[moments forts] lecture de tous', JSON.stringify(r)); })
      .catch((e) => console.error('[moments forts] lecture de tous', e?.message || e));
  }, 150_000);
  return true;
}
