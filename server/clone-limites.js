// Les limites de Klock, le clone qui traite le Feedback seul (22 déc. 2026, Jules : « qu'il soit complètement autonome ;
// un document où je coche oui ou non à ce qu'il a le droit de faire ; il reste dans ses limites, et s'il a besoin de
// toucher à quelque chose, il met un message sur l'app locale »).
//
// Une liste fixe de gestes, chacun Oui (il le fait seul) ou Non (il demande d'abord, dans la carte du clone). Jules coche
// sur la page /LimitesKlock (super admin seul) ; Claude Code les lit par la clé du clone (GET /api/clone/limites) avant
// chaque remarque. Les gestes « verrouillés » restent Non quoi qu'on coche : ce sont les règles de CLAUDE.md (argent,
// données supprimées, mise en ligne sans l'accord de Jules). Sans IA.
import { Records } from './db.js';

const ENTITE = 'LimitesClone';

/** Les gestes, dans l'ordre de la page. `defaut` : ce qui vaut tant que Jules n'a rien coché. */
export const GESTES = [
  { id: 'textes', groupe: "L'écran", texte: 'Changer un texte, un libellé, une couleur, un espacement', defaut: true },
  { id: 'bug_affichage', groupe: "L'écran", texte: "Corriger un bug d'affichage (quelque chose qui déborde, se cache, ne s'ouvre pas)", defaut: true },
  { id: 'petite_option', groupe: "L'écran", texte: 'Ajouter un petit bouton ou une petite option dans une page qui existe', defaut: true },
  { id: 'nouvelle_page', groupe: "L'écran", texte: 'Créer une nouvelle page', defaut: false },
  { id: 'retirer', groupe: "L'écran", texte: 'Retirer une page, un bouton ou une fonction', defaut: false },
  { id: 'menu', groupe: "L'écran", texte: 'Changer le menu (entrées, ordre, noms)', defaut: false },
  { id: 'vue_client', groupe: 'Qui voit quoi', texte: 'Changer ce que voient les clients', defaut: false },
  { id: 'vue_mandataire', groupe: 'Qui voit quoi', texte: 'Changer ce que voient les mandataires', defaut: false },
  { id: 'droits', groupe: 'Qui voit quoi', texte: "Changer les droits d'accès (qui peut voir ou modifier quoi)", defaut: false },
  { id: 'calculs', groupe: 'Les chiffres', texte: 'Toucher aux calculs du simulateur (rendement, crédit, frais, fiscalité)', defaut: false },
  { id: 'honoraires', groupe: 'Les chiffres', texte: 'Toucher aux honoraires, fees et incentive Klocka', defaut: false },
  { id: 'estimation', groupe: 'Les chiffres', texte: "Changer les règles d'estimation, de verdict ou de score", defaut: false },
  { id: 'nouvelle_donnee', groupe: 'Les données', texte: 'Ajouter une nouvelle information enregistrée (un champ, un journal)', defaut: true },
  { id: 'modifier_donnees', groupe: 'Les données', texte: 'Modifier en masse des données déjà enregistrées', defaut: false },
  { id: 'serveur', groupe: 'Le code', texte: 'Corriger le serveur pour une petite chose (une route, une vérification)', defaut: true },
  { id: 'securite', groupe: 'Le code', texte: 'Toucher à la connexion, aux mots de passe, à la sécurité', defaut: false },
  { id: 'services', groupe: 'Le code', texte: 'Toucher aux liens avec Twenty, Google, Drive, Gmail, Yousign, MyNotary', defaut: false },
  { id: 'extension', groupe: 'Le code', texte: "Toucher à l'extension du navigateur", defaut: false },
  { id: 'assistant', groupe: 'Le code', texte: "Changer ce que dit ou fait l'assistant (Klock, ses règles, ses outils)", defaut: false },
  { id: 'bibliotheque', groupe: 'Le code', texte: 'Ajouter une bibliothèque au projet', defaut: false },
  { id: 'gros_chantier', groupe: 'Le code', texte: "Un gros changement (plus de cinq fichiers, ou plus d'une heure de travail)", defaut: false },
  { id: 'messages', groupe: 'Les messages', texte: "Envoyer un mail, un SMS ou une notification à quelqu'un", defaut: false },
  { id: 'modeles_mails', groupe: 'Les messages', texte: "Changer les modèles de mails et l'emailing", defaut: false },
  { id: 'repondre_auteur', groupe: 'Les messages', texte: "Répondre lui-même à l'auteur d'une remarque dans l'app", defaut: false },
  { id: 'remarques_equipe', groupe: 'Les remarques', texte: "Traiter seul les remarques de toute l'équipe, pas seulement les miennes", defaut: true },
  { id: 'classer_vagues', groupe: 'Les remarques', texte: 'Classer sans rien faire une remarque illisible ou sans détail', defaut: true },
  { id: 'fait_auteur', groupe: 'Les remarques', texte: "Passer la remarque à « Fait » une fois en ligne (l'auteur est remercié)", defaut: true },
  { id: 'payant', groupe: 'Toujours non', texte: "Appeler un service payant ou ajouter un appel à l'IA", defaut: false, verrouille: true },
  { id: 'supprimer', groupe: 'Toujours non', texte: 'Supprimer une donnée', defaut: false, verrouille: true },
  { id: 'en_ligne_seul', groupe: 'Toujours non', texte: "Mettre en ligne ce qu'il a fait seul, sans ton accord", defaut: false, verrouille: true },
];

const enregistrement = () => Records.list(ENTITE)[0] || null;

/** Pure : les gestes avec leur valeur, celle de Jules si cochée, sinon le défaut ; les verrouillés restent Non. */
export function gestesAvecChoix(choix = {}) {
  return GESTES.map((g) => ({ ...g, permis: g.verrouille ? false : typeof choix[g.id] === 'boolean' ? choix[g.id] : g.defaut, coche: !g.verrouille && typeof choix[g.id] === 'boolean' }));
}

/** Les limites telles qu'elles valent maintenant. */
export function limites() {
  const r = enregistrement();
  return { gestes: gestesAvecChoix(r?.choix || {}), maj_le: r?.maj_le || null, par: r?.par || null };
}

/** Jules coche : { id: true|false } ; un geste inconnu ou verrouillé est ignoré. */
export function cocher(choix = {}, user = null) {
  const r = enregistrement();
  const garde = { ...(r?.choix || {}) };
  for (const [id, v] of Object.entries(choix || {})) {
    const g = GESTES.find((x) => x.id === id);
    if (g && !g.verrouille && typeof v === 'boolean') garde[id] = v;
  }
  const patch = { choix: garde, maj_le: new Date().toISOString(), par: user?.email || null };
  if (r) Records.update(ENTITE, r.id, patch); else Records.create(ENTITE, patch);
  return limites();
}
