// Klock, le personnage de la page Feedback (18 déc. 2026, Jules, klock/KLOCK.md partie 8) : avant d'enregistrer une
// remarque, il dit si elle est assez claire pour qu'on agisse dessus, sinon il pose UNE question (deux au plus).
//
// Sans IA : la maquette prévoyait une lecture par un modèle, payante à chaque envoi ; les règles ci-dessous la
// remplacent tant que Jules n'a pas dit oui à ce coût. Dans le doute, c'est clair : le but est d'obtenir plus de
// remarques, pas d'en bloquer.

// Les pages de l'app, nommées comme on les dit ; une remarque qui en nomme une dit déjà où ça se passe.
const PAGES = [
  'dashboard', 'tableau de bord', 'dossier', 'projet', 'crm', 'prospection', 'assistant', 'haka', 'appel', 'relance',
  'statistique', 'emailing', 'mail', 'simulateur', 'agenda', 'mémoire', 'memoire', 'tokimo', 'off-market', 'outil',
  'vacance', 'feedback', 'analyse', 'data room', 'fiche', 'client', 'agent', 'mandat', 'offre', 'nouveaut', 'ruche',
  'menu', 'extension', 'portable', 'téléphone', 'notification', 'compte', 'réglage', 'personnalisation', 'connexion',
];
export const Q_PAGE = "C'est sur quelle page ?";
export const Q_QUOI = "Qu'est-ce qui cloche ?";
const CHOIX_PAGE = ['Dashboard', 'Dossiers', 'CRM', 'Prospection', 'Assistant'];
const CHOIX_QUOI = ['Un bug', "C'est lent", 'Pas clair', 'Il manque un truc'];

const mots = (t) => String(t || '').toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(Boolean);
const nommeUnePage = (t) => { const s = String(t || '').toLowerCase(); return PAGES.some((p) => s.includes(p)); };
const vide = (r) => !String(r || '').trim() || /^je ne sais pas$/i.test(String(r).trim());

/**
 * La remarque est-elle claire ? `precisions` : les réponses déjà données, `questions` : les questions déjà posées,
 * `page` : la page d'où vient la personne (null si on ne sait pas).
 * @returns {{ clair: true } | { clair: false, question: string, choix: string[] }}
 */
export function analyser({ texte = '', precisions = [], questions = [], page = null } = {}) {
  const deja = new Set((Array.isArray(questions) ? questions : []).map(String));
  if (deja.size >= 2) return { clair: true };
  const reponses = (Array.isArray(precisions) ? precisions : []).filter((r) => !vide(r)).map(String);
  const nMots = mots(texte).length;
  const tout = [texte, ...reponses].join(' ');

  // Où : la page d'origine, une page nommée dans le texte, ou une réponse donnée. Demandé seulement à une remarque courte.
  const pageConnue = (page && !/feedback/i.test(page)) || nommeUnePage(tout) || deja.has(Q_PAGE);
  if (!pageConnue && nMots < 8) return { clair: false, question: Q_PAGE, choix: CHOIX_PAGE };

  // Quoi : moins de quatre mots (« Bof », « ça marche pas ») ne dit pas ce qui ne va pas.
  if (nMots < 4 && !deja.has(Q_QUOI) && mots(reponses.join(' ')).length < 3) return { clair: false, question: Q_QUOI, choix: CHOIX_QUOI };

  return { clair: true };
}
