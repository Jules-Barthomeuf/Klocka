// La nouvelle barre du dossier (1er déc. 2026, Jules, planche /PlancheDossier). Essayée d'abord sur le seul dossier KFC,
// puis mise en place pour tous les dossiers et tous les projets liés à un dossier (même jour, Jules : « mets ceci en place
// pour tous les projets »).
//
// Dans un dossier ou le projet d'un dossier :
//   - la barre de l'application se réduit à six icônes (Dashboard, Assistant, Dossiers, Appels, Simulateur, CRM), le nom dans une
//     bulle à droite au survol, ouvrable par le bouton du bas (Layout.jsx) ;
//   - la barre du dossier, à gauche, porte les étapes (Pré-analyse, Analyse, Projet, Vidéo, Offre, Dossier bancaire) et,
//     sous l'Analyse ouverte, ses parties ; le menu des étapes de droite disparaît (WorkflowDeal.jsx) ;
//   - la Pré-analyse s'ouvre sur la case « Fiche du bien » de la Data Room, au-dessus du résultat ; un dossier sans fiche
//     garde l'import qui pré-analyse, et la fiche importée se range aussi dans cette case.
// Un projet sans dossier n'a pas d'étapes : il garde la page d'avant.
//
// Revenir en arrière : NOUVELLE_BARRE à false. Rien n'est changé sur le serveur.

export const NOUVELLE_BARRE = true;

/** La largeur de la barre du dossier, gardée par Jules sur la planche le 1er déc. 2026. */
// 184 depuis la maquette Pré-analyse (4 déc. 2026).
export const LARGEUR_BARRE_DOSSIER = 184;
/** L'écart entre le menu en icônes et la barre du dossier. */
export const MARGE_BARRE_DOSSIER = 24;
// La barre est fixe, collée au menu en icônes, au même endroit à toutes les étapes (1er déc. 2026, Jules : « ces menus
// bougent lorsqu'on va dans Projet, mets-les tout le temps fixes, comme dans Projet ») : le Layout compte ses 178 px
// (24 + 154) dans la largeur de la navigation (--k-barre-largeur) et dans la marge de la page.

/** Les entrées de la barre de l'application dans un tel dossier, dans cet ordre. */
// Le Dashboard en tête, comme dans le menu de l'équipe (16 déc. 2026, Jules : « dans un dossier je ne vois pas l'icône du
// dashboard »).
export const ENTREES_DOSSIER = [
  { cle: "DashboardEquipe", label: "Dashboard" },
  { cle: "Dashboard", label: "Assistant" },
  { cle: "Analyse", label: "Dossiers" },
  { cle: "Prospection", label: "Relation" },
  { cle: "SimulateurRentabilite", label: "Simulateur" },
  { cle: "CRM", label: "Twenty CRM" },
];

/**
 * Les parties de l'Analyse quand le dossier ne les a pas encore dites à la barre : un projet ouvert depuis la liste des
 * projets, sans passer par son dossier (2 déc. 2026, Jules : « laisse toujours ouverte la partie Analyse ; dans Projet on la
 * voit quand même »). Les onglets de GRILLES_ANALYSE (WorkflowDeal.jsx) sans les types ajoutés ni les analyses K, que le
 * dossier ajoute dès qu'on y passe ; le Simulateur à part, en dessous.
 */
export const GROUPES_ANALYSE_PAR_DEFAUT = [
  [["data_room", "Data room"], ["bail", "Bail"], ["quittances", "Quittances"], ["copropriete", "Copropriété"], ["diagnostics", "Diagnostics"], ["fiche", "Bien et contexte"], ["marche", "Marché"], ["presse", "Presse"]],
  [["simulateur", "Simulateur"]],
].map((g) => g.map(([cle, titre]) => ({ cle, titre })));
