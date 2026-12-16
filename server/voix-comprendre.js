// Ce que Haiku comprend d'une phrase dite que le code n'explique pas (16 déc. 2026, Jules : « le code garde les ordres
// évidents, Haiku comprend le reste »). L'écran envoie la phrase, la page, le dossier ouvert, les champs visibles, les
// dossiers proches et les 5 dernières actions ; le modèle rend des actions du catalogue (src/lib/actions-vocales.js), ce
// qui reste à faire après une ouverture, une hésitation entre deux champs, ou « rien ». Le code vérifie tout ensuite :
// une réponse hors du catalogue, un id inconnu, un champ verrouillé, une valeur hors bornes : rien n'est écrit.
// Un appel court, effort bas, compté sous « voix comprendre » (llm-couts.js).
import { CATALOGUE, PAGES_ACTIONS, horsBornes } from '../src/lib/actions-vocales.js';
import { SITES_VOCAUX, normaliser } from '../src/lib/commande-vocale.js';

const SITES = SITES_VOCAUX.map((s) => s.cle);
const OUVERTURES = ['ouvrir_dossier', 'ouvrir_projet', 'ouvrir_page'];

export const SCHEMA_VOIX = {
  type: 'object',
  properties: {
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
  required: ['actions', 'rien'],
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
export function consigneVoix({ phrase, page = '', dossier = '', champs = [], cibles = [], dernieres = [], suite = '' } = {}) {
  const lignesChamps = champs.slice(0, 60).map((c) => `${c.id} | ${coupe(c.libelle, 50)} | ${coupe(c.valeur, 30) || 'vide'}${c.verrouille ? ' | verrouillé' : ''}`);
  const lignesCibles = ciblesProchesVoix(phrase, cibles).map((c) => `${c.id} | ${c.genre} | ${coupe(c.titre, 60)}`);
  const lignesActions = dernieres.slice(-5).map((a) => `- ${coupe(a.resume || a.type, 100)}`);
  return [
    "Tu comprends une phrase dite à voix haute à l'application Klocka (immobilier commercial). La dictée peut être mal transcrite (« mais » pour « mets », « la porte » pour « l'apport »).",
    `Phrase : « ${coupe(phrase, 300)} »${suite ? `\n(Suite d'une phrase déjà commencée : « ${coupe(suite, 300)} » ; ce qui précède est fait.)` : ''}`,
    `Page : ${coupe(page, 80) || 'inconnue'}${dossier ? ` · dossier ouvert : ${coupe(dossier, 80)}` : ''}`,
    lignesChamps.length ? `Champs visibles (id | libellé | valeur) :\n${lignesChamps.join('\n')}` : 'Aucun champ visible.',
    lignesCibles.length ? `Dossiers et projets (id | genre | titre) :\n${lignesCibles.join('\n')}` : '',
    lignesActions.length ? `Dernières actions :\n${lignesActions.join('\n')}` : '',
    `Pages : ${PAGES_ACTIONS.join(', ')}. Sites : ${SITES.join(', ')}.`,
    'Règles :',
    '- Une action seulement si la personne la demande. Un récit (« Maxime m\'a parlé du dossier »), une négation (« n\'ouvre pas »), une question sans ordre : rien.',
    '- Nombres en lettres en chiffres (douze mille cinq cents → 12500 ; 3,8 → 3.8). Une correction (« 13 000, non, 14 000 ») : la dernière valeur seule.',
    '- Un champ seulement parmi les visibles, jamais un verrouillé. Si deux champs vont autant l\'un que l\'autre (« le prix » devant plusieurs prix) : aucune action, hesite = { ids, valeur }.',
    '- Après ouvrir_dossier, ouvrir_projet ou ouvrir_page, plus aucune action : ce qui suit va dans reste, en mots.',
    "- « annule », « remets comme avant » : annuler. Une tâche à rédiger ou à préparer (LOI, mail, réponse) : confier_a_l_assistant avec texte.",
    'JSON seul : { "actions": [...], "reste": "", "hesite": null, "rien": false }.',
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
export function verifierVoix(brut, { champs = [], cibles = [] } = {}) {
  const invalide = (raison) => ({ actions: [], reste: '', hesite: null, rien: true, invalide: raison });
  if (!brut || typeof brut !== 'object' || !Array.isArray(brut.actions)) return invalide('réponse illisible');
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
      const hors = horsBornes(c, typeof valeur === 'number' ? valeur : null);
      if (hors) return invalide(`${c.libelle} : ${hors}`);
      actions.push({ type: a.type, id: c.id, valeur });
    }
    // Après une ouverture, la page change : la suite sera relue avec les nouveaux champs (reste).
    if (OUVERTURES.includes(a.type)) break;
  }
  const ids = Array.isArray(brut.hesite?.ids) ? [...new Set(brut.hesite.ids)].filter((id) => champs.some((c) => c.id === id && !c.verrouille)) : [];
  // Une hésitation : rien n'est écrit, même si le modèle a aussi proposé une écriture.
  if (ids.length >= 2) return { actions: actions.filter((a) => a.type !== 'modifier_champ'), reste: '', hesite: { ids: ids.slice(0, 4), valeur: nombre(brut.hesite.valeur) ?? coupe(brut.hesite.valeur, 200) }, rien: false };
  const reste = actions.some((a) => OUVERTURES.includes(a.type)) ? coupe(brut.reste, 300) : '';
  return { actions, reste, hesite: null, rien: !actions.length };
}

/** L'appel : la phrase et l'écran, une réponse vérifiée. */
export async function comprendreVoix(demande = {}) {
  const { invokeLLM, MODELE_RECHERCHE_LEGERE } = await import('./llm.js');
  const champs = (Array.isArray(demande.champs) ? demande.champs : []).filter((c) => c && c.id).slice(0, 60);
  const cibles = (Array.isArray(demande.cibles) ? demande.cibles : []).filter((c) => c && c.id).slice(0, 400);
  const brut = await invokeLLM({ prompt: consigneVoix({ ...demande, champs, cibles }), response_json_schema: SCHEMA_VOIX, modele: MODELE_RECHERCHE_LEGERE, effort: 'low', max_tokens: 400, reflexion: false });
  return verifierVoix(brut, { champs, cibles });
}
