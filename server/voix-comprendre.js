// Ce que Haiku comprend d'une phrase dite que le code n'explique pas (16 déc. 2026, Jules : « le code garde les ordres
// évidents, Haiku comprend le reste »). L'écran envoie la phrase, la page, le dossier ouvert, les champs visibles, les
// dossiers proches et les 5 dernières actions ; le modèle rend des actions du catalogue (src/lib/actions-vocales.js), ce
// qui reste à faire après une ouverture, une hésitation entre deux champs, ou « rien ». Le code vérifie tout ensuite :
// une réponse hors du catalogue, un id inconnu, un champ verrouillé, une valeur hors bornes : rien n'est écrit.
// Un appel court, effort bas, compté sous « voix comprendre » (llm-couts.js).
import { CATALOGUE, PAGES_ACTIONS, valeurRefusee } from '../src/lib/actions-vocales.js';
import { SITES_VOCAUX, champsAmbigus, normaliser } from '../src/lib/commande-vocale.js';

const SITES = SITES_VOCAUX.map((s) => s.cle);
const OUVERTURES = ['ouvrir_dossier', 'ouvrir_projet', 'ouvrir_page'];

export const SCHEMA_VOIX = {
  type: 'object',
  properties: {
    genre: { type: 'string', enum: ['ordre', 'remarque', 'question'], description: "d'abord : la phrase est-elle un ordre donné maintenant à l'application, une remarque ou une question ?" },
    actions: {
      type: 'array',
      description: "les actions à faire tout de suite, dans l'ordre ; [] si rien",
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: CATALOGUE },
          id: { type: 'string', description: "l'id du dossier, du projet ou du champ" },
          valeur: { type: ['number', 'string'], description: "modifier_champ : la valeur en chiffres, dans l'unité du champ" },
          page: { type: 'string', enum: PAGES_ACTIONS },
          site: { type: 'string', enum: SITES },
          requete: { type: 'string' },
          texte: { type: 'string', description: "confier_a_l_assistant : la tâche, dans les mots de la personne" },
        },
        required: ['type'],
      },
    },
    reste: { type: 'string', description: "ce qu'il restera à faire une fois la page ouverte (les champs de la nouvelle page ne sont pas encore connus) ; vide sinon" },
    hesite: {
      type: ['object', 'null'],
      description: 'deux champs (ou plus) également possibles pour une valeur : rien ne sera écrit, la personne choisira',
      properties: { ids: { type: 'array', items: { type: 'string' } }, valeur: { type: ['number', 'string'] } },
    },
    rien: { type: 'boolean', description: "true si la phrase ne demande rien (récit, négation, bruit)" },
  },
  required: ['genre', 'actions', 'rien'],
};

/** Pure : les dossiers et projets à montrer au modèle : ceux dont un mot est dans la phrase d'abord, puis les premiers. */
export function ciblesProchesVoix(phrase, cibles = [], n = 20) {
  const mots = new Set(normaliser(phrase).split(' ').filter((m) => m.length > 2));
  const score = (c) => normaliser(c.titre).split(' ').filter((m) => mots.has(m)).length;
  return cibles.filter((c) => c && c.id && c.titre)
    .map((c, i) => ({ c, s: score(c), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, n).map((x) => x.c);
}

const coupe = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Pure : la consigne, aussi courte que possible (le modèle est payé au mot). */
export function consigneVoix({ phrase, page = '', dossier = '', champs = [], cibles = [], dernieres = [], faites = [] } = {}) {
  const lignesChamps = champs.slice(0, 60).map((c) => `${c.id} | ${coupe(c.libelle, 50)} | ${coupe(c.valeur, 30) || 'vide'}${c.verrouille ? ' | verrouillé' : ''}`);
  const lignesCibles = ciblesProchesVoix(phrase, cibles).map((c) => `${c.id} | ${c.genre} | ${coupe(c.titre, 60)}`);
  const lignesActions = dernieres.slice(-5).map((a) => `- ${coupe(a.resume || a.type, 100)}`);
  return [
    "Tu comprends une phrase dite à voix haute à l'application Klocka (immobilier commercial). La dictée peut être mal transcrite (« mais » pour « mets », « la porte » pour « l'apport »).",
    `Phrase : « ${coupe(phrase, 300)} »`,
    faites.length ? `Déjà fait pour cette phrase (ne le refais pas ; donne seulement ce qui reste, ou aucune action) :\n${faites.slice(0, 6).map((f) => `- ${coupe(f.resume ?? f, 120)}`).join('\n')}` : '',
    `Page : ${coupe(page, 80) || 'inconnue'}${dossier ? ` · dossier ouvert : ${coupe(dossier, 80)}` : ''}`,
    lignesChamps.length ? `Champs visibles (id | libellé | valeur) :\n${lignesChamps.join('\n')}` : 'Aucun champ visible.',
    lignesCibles.length ? `Dossiers et projets (id | genre | titre) :\n${lignesCibles.join('\n')}` : '',
    lignesActions.length ? `Dernières actions :\n${lignesActions.join('\n')}` : '',
    `Pages : ${PAGES_ACTIONS.join(', ')}. Sites : ${SITES.join(', ')}.`,
    'Règles :',
    "- D'abord genre : « ordre » si la personne demande maintenant à l'application de faire quelque chose (« le loyer c'est 11 500 maintenant » est un ordre) ; « remarque » pour un constat, un avis, le passé, une supposition (« si… »), un propos rapporté (« Paul pense que… »), une négation (« ne mets pas ») ; « question » pour une question. Seul un ordre a des actions.",
    '- Nombres en lettres en chiffres (douze mille cinq cents → 12500 ; 3,8 → 3.8). Une correction (« 13 000, non, 14 000 ») : la dernière valeur seule.',
    '- Un champ seulement parmi les visibles, jamais un verrouillé. Si deux champs vont autant l\'un que l\'autre (« le prix » devant plusieurs prix) : aucune action, hesite = { ids, valeur }.',
    "- Après ouvrir_dossier, ouvrir_projet ou ouvrir_page, arrête-toi : tu seras rappelé avec les champs de la nouvelle page.",
    "- « annule », « remets comme avant » : annuler. Une tâche à rédiger ou à préparer (LOI, mail, réponse) : confier_a_l_assistant avec texte.",
    'JSON seul : { "genre": "ordre", "actions": [...], "reste": "", "hesite": null, "rien": false }.',
  ].filter(Boolean).join('\n');
}

const nombre = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v ?? '').replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.');
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};

/**
 * Pure : la réponse du modèle vérifiée. Rend { actions, reste, hesite, rien } ; une seule faute (type inconnu, id absent,
 * champ verrouillé, valeur hors bornes, réponse illisible) et rien n'est gardé : { actions: [], rien: true, invalide }.
 */
export function verifierVoix(brut, { champs = [], cibles = [], phrase = '', faites = [] } = {}) {
  const invalide = (raison) => ({ actions: [], reste: '', hesite: null, rien: true, invalide: raison });
  if (!brut || typeof brut !== 'object' || !Array.isArray(brut.actions)) return invalide('réponse illisible');
  // Seul un ordre agit (16 déc. 2026, Jules) : une remarque ou une question ne fait rien, quoi que proposent ses actions.
  if (!['ordre', 'remarque', 'question'].includes(brut.genre)) return invalide('phrase non classée');
  if (brut.genre !== 'ordre') return { actions: [], reste: '', hesite: null, rien: true, genre: brut.genre };
  const actions = [];
  for (const a of brut.actions) {
    if (!a || !CATALOGUE.includes(a.type)) return invalide(`action inconnue : ${a?.type}`);
    if (a.type === 'ouvrir_dossier' || a.type === 'ouvrir_projet') {
      const genre = a.type === 'ouvrir_dossier' ? 'dossier' : 'projet';
      if (!cibles.some((c) => c.genre === genre && c.id === a.id)) return invalide(`${genre} inconnu : ${a.id}`);
      actions.push({ type: a.type, id: a.id });
    } else if (a.type === 'ouvrir_page') {
      if (!PAGES_ACTIONS.includes(a.page)) return invalide(`page inconnue : ${a.page}`);
      actions.push({ type: a.type, page: a.page, params: {} });
    } else if (a.type === 'rechercher') {
      if (!SITES.includes(a.site)) return invalide(`site inconnu : ${a.site}`);
      actions.push({ type: a.type, site: a.site, requete: coupe(a.requete, 200) });
    } else if (a.type === 'confier_a_l_assistant') {
      if (!coupe(a.texte, 10)) return invalide('tâche vide');
      actions.push({ type: a.type, texte: coupe(a.texte, 500) });
    } else if (a.type === 'annuler') {
      actions.push({ type: 'annuler' });
    } else {
      const c = champs.find((x) => x.id === a.id);
      if (!c) return invalide(`champ inconnu : ${a.id}`);
      if (c.verrouille) return invalide(`champ verrouillé : ${c.libelle}`);
      const n = nombre(a.valeur);
      const valeur = n ?? coupe(a.valeur, 200);
      if (valeur === '') return invalide(`valeur vide pour ${c.libelle}`);
      // Un champ chiffré n'accepte qu'un nombre, et ce nombre doit avoir été dit (le même contrôle que l'exécuteur).
      const refus = valeurRefusee(c, valeur, phrase);
      if (refus) return invalide(`${c.libelle} : ${refus}`);
      actions.push({ type: a.type, id: c.id, valeur });
    }
    // Après une ouverture, la page change : Haiku sera rappelé avec les nouveaux champs. Une ouverture déjà faite pour
    // cette phrase (redemandée au tour suivant) n'arrête rien : elle est retirée, la suite est gardée.
    if (OUVERTURES.includes(a.type)) {
      const derniere = actions[actions.length - 1];
      if (faites.some((f) => f.type === derniere.type && f.id === (derniere.id ?? derniere.page))) { actions.pop(); continue; }
      break;
    }
  }
  // Le mot dit ne tranche pas entre plusieurs champs (« le prix » devant trois prix) : une hésitation, même si Haiku en a
  // choisi un (16 déc. 2026, Jules, n° 5).
  for (const a of actions.filter((x) => x.type === 'modifier_champ')) {
    const ambigus = champsAmbigus(phrase, champs.find((c) => c.id === a.id), champs);
    if (ambigus) { brut = { ...brut, hesite: { ids: ambigus.map((c) => c.id), valeur: a.valeur } }; break; }
  }
  const ids = Array.isArray(brut.hesite?.ids) ? [...new Set(brut.hesite.ids)].filter((id) => champs.some((c) => c.id === id && !c.verrouille)) : [];
  // Une hésitation : rien n'est écrit, même si le modèle a aussi proposé une écriture.
  const valeurHesite = nombre(brut.hesite?.valeur) ?? coupe(brut.hesite?.valeur, 200);
  // Une hésitation aussi : la valeur doit avoir été dite, pour chacun des champs possibles.
  if (ids.length >= 2 && ids.some((id) => valeurRefusee(champs.find((c) => c.id === id), valeurHesite, phrase))) return invalide('valeur de l’hésitation non dite');
  if (ids.length >= 2) return { actions: actions.filter((a) => a.type !== 'modifier_champ'), reste: '', hesite: { ids: ids.slice(0, 4), valeur: valeurHesite }, rien: false, genre: 'ordre' };
  const reste = actions.some((a) => OUVERTURES.includes(a.type)) ? coupe(brut.reste, 300) : '';
  return { actions, reste, hesite: null, rien: !actions.length, genre: 'ordre' };
}

/**
 * L'appel : la phrase et l'écran, une réponse vérifiée. `brut` (les tests seulement, scripts/scenarios-voix.mjs ; la
 * route ne le passe jamais) : la réponse du modèle telle quelle, en plus.
 */
export async function comprendreVoix(demande = {}, { brut: garderBrut = false } = {}) {
  const { invokeLLM, MODELE_RECHERCHE_LEGERE } = await import('./llm.js');
  const champs = (Array.isArray(demande.champs) ? demande.champs : []).filter((c) => c && c.id).slice(0, 60);
  const cibles = (Array.isArray(demande.cibles) ? demande.cibles : []).filter((c) => c && c.id).slice(0, 400);
  const faites = (Array.isArray(demande.faites) ? demande.faites : []).slice(0, 8)
    .map((f) => ({ type: String(f?.type || ''), id: String(f?.id ?? ''), resume: String(f?.resume || f?.type || '') }));
  const brut = await invokeLLM({ prompt: consigneVoix({ ...demande, champs, cibles, faites }), response_json_schema: SCHEMA_VOIX, modele: MODELE_RECHERCHE_LEGERE, effort: 'low', max_tokens: 400, reflexion: false });
  // La phrase dite en entier : un nombre écrit doit y être.
  const r = verifierVoix(brut, { champs, cibles, phrase: String(demande.phrase || ''), faites });
  return garderBrut ? { ...r, brut } : r;
}
