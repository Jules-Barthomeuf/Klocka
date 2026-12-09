// Le résumé IA de la carte d'appel (15 nov. 2026, maquette de Jules : « Giboire Entreprise Rennes », « Résumé IA », trois
// phrases sous le nom). Ce que l'agence fait, ce qu'elle a en ligne, où on en est avec elle, et qui demander. Écrit d'après
// ce que Klocka sait déjà (Apollo, annonces Equimmox, registre du commerce, nos appels, le CRM), sans recherche web.
// Gardé avec l'agence (`resume_ia`) et refait seulement quand ce qu'on sait d'elle change : une agence revue ne coûte rien.

import { villeDeLAgence } from './ville-agence.js';
import { createHash } from 'node:crypto';
import { Records } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';

const AGENCE = 'AgenceProspect';
const APPEL = 'AppelAgent';
const MODELE_RAPIDE = MODELE_LEGER;

// Le résumé en parties (4 déc. 2026, Jules : « beaucoup plus ordonné, structuré comme la capture, tout le temps ») : une
// phrase d'ouverture, puis Secteur (les villes, une par ligne), Activité, Pourquoi l'appeler, Meilleur contact.
// `FORME` : un résumé gardé d'une forme plus ancienne (le texte seul) est réécrit à la première lecture.
// Forme 3 (même jour, Jules : « le paragraphe répète l'en-tête ») : ni nombre de collaborateurs ni « jamais appelée ».
const FORME = 4;
const SCHEMA = {
  type: 'object',
  properties: {
    texte: { type: 'string' },
    secteur: { type: 'array', items: { type: 'string' } },
    activite: { type: 'string' },
    pourquoi: { type: 'string' },
    contact: { type: 'string' },
  },
  required: ['texte'],
};

const propre = (t, n = 240) => String(t || '').replace(/\s*—\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);

/** Pure : les parties du résumé, nettoyées ; une partie vide ne se montre pas. */
export function partiesDuResume(brut) {
  const secteur = (Array.isArray(brut?.secteur) ? brut.secteur : []).map((x) => propre(x, 60)).filter(Boolean).slice(0, 5);
  return { secteur, activite: propre(brut?.activite) || null, pourquoi: propre(brut?.pourquoi) || null, contact: propre(brut?.contact) || null };
}

/** Pure : ce que le résumé peut dire de l'agence, rien d'autre. */
export function faitsDeLAgence(a, { fiche = null, appels = [], ville = null, pertinence = null, contacts = [] } = {}) {
  const derniers = [...appels].sort((x, y) => String(y.le).localeCompare(String(x.le))).slice(0, 3);
  return {
    nom: a?.nom || null,
    ville: ville || a?.ville || null,
    adresse: a?.adresse || null,
    specialite: pertinence?.specialite || null,
    indices: pertinence?.motifs || [],
    description: a?.apollo_description || null,
    mots_cles: (a?.apollo_mots || []).slice(0, 12),
    effectif: a?.effectif || null,
    // Plus le nombre d'annonces (17 nov. 2026, Jules : « je ne veux plus que tu mentionnes combien ils ont d'annonces »).
    interlocuteurs: contacts.filter((x) => !x.standard).map((x) => [x.nom, x.fonction, x.source].filter(Boolean).join(', ')),
    appels: derniers.map((x) => ({ le: String(x.le || '').slice(0, 10), issue: x.issue || null, resume: x.resume || null })),
    crm: a?.monday_connu ? [a.monday_connu.statut, a.monday_connu.date].filter(Boolean).join(', ') || null : null,
    notes: fiche?.remarques ? String(fiche.remarques).slice(0, 500) : null,
    prochaine: fiche?.prochaine?.quoi || null,
    // Ce que dit son site (17 nov. 2026, Jules : « nous intervenons sur Nice, Antibes, Cannes », « 11 collaborateurs »,
    // ce qu'ils ont dans leurs offres), lu par site-agence.js.
    site: a?.site_lu && !a.site_lu.illisible ? {
      specialite: a.site_lu.specialite || null,
      zones: a.site_lu.zones || [],
      collaborateurs: a.site_lu.collaborateurs || null,
      offres: a.site_lu.offres || null,
      faits: a.site_lu.faits || [],
    } : null,
  };
}

/** Pure : l'empreinte des faits ; le résumé gardé vaut tant qu'elle ne change pas. */
export const cleDesFaits = (faits) => createHash('sha1').update(JSON.stringify(faits)).digest('hex').slice(0, 16);

/** Pure : la consigne donnée au modèle. */
export function construirePrompt(faits) {
  return `Tu prépares un appel de prospection de Klocka. Klocka cherche, pour des investisseurs financés, des murs commerciaux loués à acheter, et appelle les agences immobilières pour recevoir leurs biens avant la mise en ligne.

Écris le résumé de l'agence ci-dessous pour la personne qui va l'appeler, en français, en parties courtes, avec ce qui est utile à savoir avant de décrocher :
- texte : une phrase d'ouverture, 12 mots au plus : le genre d'agence (indépendante, réseau, franchise) et sa spécialité (« Agence indépendante, tournée vers le commerce et les bureaux. ») ;
- secteur : les villes ou quartiers où elle dit intervenir, un élément par ville, quatre au plus ;
- activite : une phrase sur ce qu'elle fait et a en offre d'après son site (vente ou location, types de biens), le commerce surtout, sans jamais de nombre d'annonces ;
- pourquoi : une phrase, ce qui rend l'appel utile (un indice de commerce, de murs, une annonce de local) ; si elle a déjà été appelée, ce que le dernier appel a donné ; vide si rien de tel ;
- contact : une phrase, qui demander (« Appeler en priorité Prénom Nom, sa fonction. ») ; si aucun interlocuteur n'est connu, demander le responsable commerce.

Règles : n'invente rien qui ne soit dans les faits ; une partie sans fait se laisse vide (chaîne vide ou liste vide), jamais « aucune information disponible » ni « aucun appel enregistré ». L'en-tête de l'écran dit déjà le nombre de collaborateurs, le numéro et si l'agence a été appelée : ne les répète nulle part (ni « 7 collaborateurs », ni « jamais appelée », ni « jamais contactée »). Ne dis jamais ce que Klocka cherche ni quoi leur proposer (partenariat, recevoir des murs, biens avant mise en ligne) : l'appelant le sait. Phrases simples, ton neutre, pas de tiret cadratin, pas le nom de l'agence en tête. Les noms de personnes en casse normale (« Charles Caunegre », jamais « Charles CAUNEGRE »).

Faits (JSON) :
${JSON.stringify(faits, null, 1)}

Rends un JSON { "texte": "...", "secteur": ["..."], "activite": "...", "pourquoi": "...", "contact": "..." }.`;
}

/**
 * L'aperçu d'une agence, au survol de sa ligne (7 déc. 2026, Jules : « il va y avoir le résumé de cette agence ») : le
 * résumé déjà écrit, même un peu ancien, sinon ce que son site ou Apollo disent d'elle. Jamais d'appel au modèle : passer
 * la souris sur une liste ne coûte rien. `situation` : où on en est, si la reprise d'une relance l'a déjà écrit.
 */
export async function apercuDeLAgence(agenceId) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  const MA = await import('./mode-appel.js');
  const fiche = a.carnet_id ? Records.get('AgentImmo', a.carnet_id) : null;
  const contacts = MA.contactsDe(a, fiche);
  const gens = contacts.filter((x) => !x.standard);
  const garde = a.resume_ia?.texte ? a.resume_ia : null;
  const site = a.site_lu && !a.site_lu.illisible ? a.site_lu : null;
  return {
    ok: true,
    ecrit: !!garde,
    texte: garde ? garde.texte : propre(site?.specialite || a.apollo_description, 400) || null,
    parties: garde ? garde.parties || null : { secteur: (site?.zones || []).slice(0, 4), activite: propre((site?.faits || []).slice(0, 2).join(' '), 300) || null, pourquoi: null, contact: gens[0] ? [gens[0].nom, gens[0].fonction].filter(Boolean).join(', ') : null },
    situation: a.reprise_relance?.texte?.situation || null,
    mails: (await import('./mails-agence.js')).mailsDeLAgence(a),
    telephone: contacts.find((x) => x.standard)?.telephone || a.telephone || null,
    collaborateurs: gens.length,
  };
}

const enCours = new Map();

/**
 * Le résumé de l'agence : le gardé si les faits n'ont pas bougé, sinon écrit (une demande à la fois par agence).
 * `lire(prompt)` remplace le modèle dans les tests.
 */
export async function resumeDeLAgence(agenceId, { lire = null, refaire = false } = {}) {
  const a = Records.get(AGENCE, agenceId);
  if (!a) return { ok: false, error: 'Agence introuvable.' };
  const MA = await import('./mode-appel.js');
  const fiche = a.carnet_id ? Records.get('AgentImmo', a.carnet_id) : null;
  const appels = a.carnet_id ? Records.list(APPEL).filter((x) => x.agent_id === a.carnet_id && x.etat === 'valide' && !x.essai_archive) : [];
  const ville = a.liste_id ? villeDeLAgence(a, Records.get('ListeAgences', a.liste_id)) : null;
  const faits = faitsDeLAgence(a, { fiche, appels, ville: ville === 'Essai' ? null : ville, pertinence: MA.pertinence(a), contacts: MA.contactsDe(a, fiche) });
  const cle = cleDesFaits(faits);
  if (!refaire && a.resume_ia?.cle === cle && a.resume_ia.texte && a.resume_ia.forme === FORME) return { ok: true, texte: a.resume_ia.texte, parties: a.resume_ia.parties || null, le: a.resume_ia.le };
  if (enCours.has(agenceId)) return enCours.get(agenceId);
  const p = (async () => {
    const prompt = construirePrompt(faits);
    let brut;
    if (lire) brut = await lire(prompt);
    else {
      const { invokeLLM } = await import('../llm.js');
      const { mesurer } = await import('../llm-couts.js');
      brut = (await mesurer({ operation: 'résumé agence', sur: agenceId }, () => invokeLLM({ prompt, response_json_schema: SCHEMA, modele: MODELE_RAPIDE, max_tokens: 900 }))).resultat;
    }
    const texte = propre(brut?.texte, 600);
    if (!texte) return { ok: false, error: "Le résumé n'a pas abouti." };
    const parties = partiesDuResume(brut);
    const le = new Date().toISOString();
    Records.update(AGENCE, agenceId, { resume_ia: { texte, parties, cle, le, forme: FORME } });
    return { ok: true, texte, parties, le };
  })().finally(() => enCours.delete(agenceId));
  enCours.set(agenceId, p);
  return p;
}
