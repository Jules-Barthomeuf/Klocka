// Les entrées du menu, par nom : ce que la barre latérale dessine et ce que la
// page Personnalisation laisse masquer et réordonner. Le lien, l'icône et la
// pastille de chaque entrée restent dans Layout ; ici seulement la liste et
// son ordre d'origine (celui de la maquette).

export const ENTREES_ADMIN = [
  // Le Dashboard de l'équipe (12 déc. 2026, Jules) : quoi faire maintenant et les derniers clients.
  { cle: "DashboardEquipe", label: "Dashboard" },
  { cle: "Dashboard", label: "Assistant" },
  // L'Agenda de l'équipe (16 oct. 2026) : qui est là, les briefings d'un jour, le résumé du retour.
  { cle: "Semaine", label: "Agenda" },
  { cle: "AdminProjets", label: "Projets" },
  { cle: "Analyse", label: "Dossiers" },
  // La Mémoire Klocka (30 oct. 2026) : les fiches des biens gardées, hors menu (un lien depuis Dossiers), avec son cadenas.
  { cle: "MemoireKlocka", label: "Mémoire" },
  // Haka (17 oct. 2026) : la file À valider ; visible quand HAKA_FILE est allumé.
  { cle: "AValider", label: "À valider" },
  { cle: "Offres", label: "Offres" },
  { cle: "Prospection", label: "Prospection" },
  { cle: "Jeux", label: "Jeux" },
  // Agents (16 oct. 2026, Jules) : tous les agents immobiliers, et tout ce qui s'est dit avec chacun.
  { cle: "Agents", label: "Agents" },
  { cle: "OffMarket", label: "Off-market" },
  { cle: "Emailing", label: "Emailing" },
  { cle: "ALX", label: "ALX" },
  { cle: "Monitoring", label: "Suivi" },
  // Statistiques (20 nov. 2026, Jules : « ajoute un menu Statistiques ») : les fiches reçues, global et par analyste.
  { cle: "Statistiques", label: "Statistiques" },
  { cle: "SuiviActivite", label: "Tableau de bord" },
  // L'Intelligence (14 oct. 2026) : ce qui a été dit, décidé, promis ; les faits à valider.
  { cle: "Cerveau", label: "Intelligence" },
  { cle: "AdminSuggestions", label: "Feedback" },
  { cle: "SimulateurRentabilite", label: "Simulateur" },
  { cle: "Vision", label: "Vision" },
  // Clients (16 oct. 2026, Jules) : les fiches clients nourries par les appels ; les comptes de la plateforme passent dans Utilisateurs.
  { cle: "AdminClients", label: "Clients" },
  { cle: "AdminUtilisateurs", label: "Utilisateurs" },
  // Les automatismes de Haka (17 oct. 2026) : ce qu'il fait seul ; troisième onglet d'Administration.
  { cle: "Automatismes", label: "Automatismes" },
  // Modèles (26 oct. 2026, Jules) : la lettre d'intention et l'avis de valeur, en Klocka et en K Partners.
  { cle: "AdminModeles", label: "Modèles" },
];

/**
 * Les piliers du menu de l'équipe, en tête du panneau des accès (14 nov. 2026, Jules : « je veux voir d'abord Assistant,
 * Projets, Dossiers, Appels, Simulateur, Outils, CRM, Feedback, Présentations, Offres, Dossier bancaire ; ensuite tout le
 * reste »), sous leur nom dans la barre. Chacun se cache à un admin d'un clic, et quitte alors sa barre.
 */
export const PILIERS_ACCES = [
  { cle: "DashboardEquipe", label: "Dashboard" }, { cle: "Dashboard", label: "Assistant" }, { cle: "AdminProjets", label: "Projets" }, { cle: "Analyse", label: "Dossiers" },
  { cle: "Prospection", label: "Relation" }, { cle: "Objectifs", label: "Objectifs" }, { cle: "Statistiques", label: "Statistiques" }, { cle: "SimulateurRentabilite", label: "Simulateur" }, { cle: "KData", label: "Outils" },
  { cle: "CRM", label: "CRM" }, { cle: "AdminSuggestions", label: "Feedback" }, { cle: "AdminPresentations", label: "Présentations" },
  { cle: "Offres", label: "Offres" }, { cle: "AdminBanque", label: "Dossier bancaire" },
  // Tokimo et Emailing, à la suite (même jour, Jules).
  { cle: "Tokimo", label: "Tokimo" }, { cle: "Emailing", label: "Emailing" },
];

export const ENTREES_AUTRE = [
  { cle: "AdminPresentations", label: "Présentations" },
  { cle: "AdminLeadMagnets", label: "Lead magnets" },
  { cle: "AdminRessources", label: "Ressources" },
  { cle: "AdminPortail", label: "Portails" },
  { cle: "AdminMandataires", label: "Mandataires" },
  // Les dossiers bancaires des clients (présentations aux banques), page d'admin (26 oct. 2026, Jules : de retour dans Autre).
  { cle: "AdminBanque", label: "Dossier bancaire" },
  // Tokimo (6 nov. 2026, Jules) : l'analyse des opérations présentées à Tokimo, à part de tout le reste.
  { cle: "Tokimo", label: "Tokimo" },
  // Par défaut en bas de « Autre » ; déplaçable comme toutes les autres.
  { cle: "Personnalisation", label: "Paramètres" },
];

export const ENTREES_CLIENT = [
  { cle: "Dashboard", label: "Dashboard" },
  { cle: "MesProjets", label: "Mes projets" },
  { cle: "MesPresentations", label: "Présentations" },
  // Toujours dans le menu du client (10 déc. 2026, Jules) : une ancienne préférence qui le masquait ne le cache plus.
  { cle: "SimulateurRentabilite", label: "Simulateur", fixe: true },
  // Vision et Se former quittent le menu du client (13 déc. 2026, Jules) : les exercices de Se former sont dans Ressources ;
  // le plan patrimoine prend la place de Vision.
  // Patrimoine caché aux clients pour l'instant (16 déc. 2026, Jules) : la page reste ouverte à l'équipe (/Patrimoine).
  { cle: "Ressources", label: "Ressources" },
  { cle: "Personnalisation", label: "Personnalisation" },
];

// L'espace mandataire K Partners. Les autres pages (Prospection, Clients,
// Estimation, Mandat, Dossier, Mise en marché) s'y ajoutent au fil de la
// spécification.
export const ENTREES_MANDATAIRE = [
  { cle: "Dashboard", label: "Dashboard" },
  { cle: "MandataireTableauDeBord", label: "Tableau de bord" },
  { cle: "MandataireProspection", label: "Prospection" },
  { cle: "MandataireClients", label: "Clients" },
  { cle: "MandataireDocuments", label: "Bibliothèque" },
  { cle: "MandataireBiens", label: "Mes biens" },
  { cle: "MandataireEstimation", label: "Estimation" },
  { cle: "MandataireMandat", label: "Mandat" },
  { cle: "MandataireDossier", label: "Dossiers" },
  { cle: "MandataireMarche", label: "Commercialisation" },
  { cle: "MandataireOffMarket", label: "Off-market" },
  { cle: "MandataireProjets", label: "Projets" },
  { cle: "SimulateurRentabilite", label: "Simulateur" },
  { cle: "Feedback", label: "Feedback" },
  { cle: "Personnalisation", label: "Compte" },
];

/**
 * Le menu de l'équipe (17 oct. 2026, Jules) : Haka (l'ancien Dashboard), Projets, Dossiers,
 * Appels ; « Relations » (Clients, Agents) ; « Administration » (Intelligence,
 * Utilisateurs, Automatismes, Suivi) ; Paramètres en bas de la barre. L'Agenda
 * quitte le menu (la pastille du Dashboard y mène). Le reste passe dans « Autre ».
 * ENTREES_ADMIN reste la liste des pages de l'équipe (les accès en dépendent).
 */
export const MENU_ADMIN = [
  // Le Dashboard en tête (12 déc. 2026, Jules : « mets une page Dashboard ») : quoi faire maintenant, les derniers
  // clients rentrés (visio, chiffres, objectif) et le chiffre de la semaine. L'Assistant reste juste dessous.
  { cle: "DashboardEquipe", label: "Dashboard" },
  { cle: "Dashboard", label: "Assistant" },
  // Le tableau de bord quitte le menu de l'équipe (3 nov. 2026, Jules) ; sa page reste, et celui des mandataires aussi.
  // Projets quitte la barre (26 nov. 2026, Jules : « projets et dossiers dans le même truc ») : « Dossiers » mène aux
  // deux listes (le titre bascule de l'une à l'autre), et un projet est l'étape Projet de son dossier.
  { cle: "Analyse", label: "Dossiers" },
  // À valider quitte le menu (26 oct. 2026, Jules) : la page reste ouverte par la cloche et les dossiers.
  // « Agents » (11 déc. 2026, Jules : « à la place d'Appels, Agents ; tu gardes le téléphone ; ça regroupe tout ») : une
  // entrée pour la Prospection, les Relances et le Tableau de bord, qui passent de l'un à l'autre par leurs titres.
  // Relances quitte la barre ; sa page reste (/Relances).
  // Le nom « Appels » revient (11 déc. 2026, Jules : « remets le nom comme avant ») ; l'entrée garde la maison, la
  // Prospection et les Relances.
  // « Relation » (13 déc. 2026, Jules : « ce n'est pas de la prospection, c'est de la création de relations ; c'est mieux
  // pour eux, et c'est important sur les mots »).
  { cle: "Prospection", label: "Relation" },
  // Objectifs, une page à part dans la barre (11 déc. 2026, Jules : « objectif, tu mets une autre page séparée ») ; elle
  // quitte la barre le 12 déc. 2026 (Jules, Dashboard refait) : le chiffre Présentations du Dashboard y mène, l'adresse reste.
  // Statistiques quitte la barre (25 nov. 2026, Jules : « je veux que ce soit visible, mais c'est en trop dans la barre de
  // navigation ») : elle s'ouvre depuis la carte du compte en haut à droite et l'onglet Suivi des Paramètres.
  // Le Simulateur dans le menu de gauche (18 oct. 2026, Jules) : toujours là, même masqué dans d'anciennes préférences.
  { cle: "SimulateurRentabilite", label: "Simulateur", fixe: true },
  // Outils dans le menu (9 nov. 2026, Jules), à la place de la bascule Klocka | Outils en haut de la barre.
  { cle: "KData", label: "Outils", fixe: true },
  // Jeux quitte la barre (27 nov. 2026, Jules : « garde le truc Jeux mais rien dans la barre de nav à gauche ») : la page
  // /Jeux reste ouverte, sans entrée.
  // Un groupe est une seule entrée du menu (17 oct. 2026, Jules : « pas un truc déroulant ») : un clic ouvre sa
  // première page, et des onglets en tête de page passent de l'une à l'autre.
  // Relations quitte le menu (6 nov. 2026, Jules) : ses fiches s'ouvrent depuis le CRM (Agent immobilier, Clients) ;
  // les pages restent à leur adresse.
  // Le CRM (27 oct. 2026, Jules) : Twenty, hébergé à part, s'ouvre dans un nouvel onglet ; il remplace Monday.
  { cle: "CRM", label: "Twenty CRM", fixe: true },
  // Plus d'Administration dans le menu (14 nov. 2026, Jules : « une page Paramètres, pas de page Administration ») : ses
  // pages passent sous Paramètres (GROUPE_PARAMETRES), en onglets ; l'Accès est la section « Accès de l'équipe ».
];
/**
 * Le menu des mandataires, sur la structure de celui de l'équipe (18 oct. 2026, Jules) : des entrées simples et
 * des groupes (une entrée, des onglets en tête de page), « Autre » pour le reste, Paramètres en bas de la barre.
 * Un bien se suit au même endroit de l'estimation à la mise en marché ; la prospection et l'off-market se
 * rejoignent.
 */
export const MENU_MANDATAIRE = [
  // Haka, comme pour l'équipe (19 oct. 2026, Jules).
  { cle: "Dashboard", label: "Assistant" },
  // Le tableau de bord du mandataire, sur ses seuls biens (2 nov. 2026, Jules).
  { cle: "MandataireTableauDeBord", label: "Tableau de bord" },
  // La Prospection reprend l'Off-market (23 oct. 2026, Jules) : une seule entrée, Commerces et Rues dans la page.
  { cle: "MandataireProspection", label: "Prospection" },
  // Biens, une seule entrée (24 oct. 2026, Jules) : tous les biens en cartes, puis un bien suivi comme un dossier de
  // l'équipe, ses étapes à droite (Estimation, Mandat, Analyse, Mise en marché, Offre, Vente).
  { cle: "MandataireBiens", label: "Mes biens" },
  { cle: "MandataireClients", label: "Clients" },
  // Bibliothèque retirée du menu (4 nov. 2026, Jules) : la page reste à son adresse, les documents se voient dans chaque bien.
  // Projets retiré (31 oct. 2026, Jules, PLAN.md 0.3) : son adresse mène à Biens.
  { cle: "SimulateurRentabilite", label: "Simulateur", fixe: true },
  // Twenty CRM aussi chez les mandataires (30 oct. 2026, Jules) : la même entrée externe que l'équipe.
  { cle: "CRM", label: "Twenty CRM", fixe: true },
];
// Off-market n'est plus une page à part pour un mandataire (23 oct. 2026) : son adresse mène à la Prospection.
// Les quatre pages d'étape restent ouvertes par leur adresse (notifications, liens) ; elles vivent dans Biens.
// Projets aussi (31 oct. 2026) : l'adresse mène à Biens, l'entrée ne passe pas dans « Autre ».
// La Bibliothèque aussi (4 nov. 2026, Jules) : ni au menu, ni dans « Autre ».
const HORS_MENU_MANDATAIRE = ["Feedback", "Personnalisation", "MandataireOffMarket", "MandataireEstimation", "MandataireMandat", "MandataireDossier", "MandataireMarche", "MandataireProjets", "MandataireDocuments"];

/** Pure : le groupe du menu (équipe ou mandataires) auquel une page appartient, ou null. */
/**
 * Paramètres et ce qui était Administration (14 nov. 2026, Jules) : une seule entrée en bas de la barre, et ces onglets en
 * tête de ses pages : les réglages (l'Accès de l'équipe y est une section), les Modèles, le Suivi et ses pages de détail,
 * l'Intelligence, les Automatismes.
 */
export const GROUPE_PARAMETRES = { groupe: "Paramètres", cle: "Parametres", label: "Paramètres", entrees: [
  { cle: "Personnalisation", label: "Paramètres" },
  { cle: "AdminModeles", label: "Modèles" },
  { cle: "Monitoring", label: "Suivi", aussi: ["SuiviHaka", "CoutsIA", "Statistiques", "SuiviAppels", "SuiviMandataires", "SuiviTesteur", "SuiviChat"] },
  { cle: "Cerveau", label: "Intelligence" },
  { cle: "Automatismes", label: "Automatismes" },
  // La sauvegarde de Monday (25 nov. 2026, Jules : « pour couper Monday une fois pour toutes ») : chaque tableau gardé.
  { cle: "SauvegardeMonday", label: "Monday" },
] };

export const groupeDe = (page, vue = "admin") => (vue === "mandataire" ? MENU_MANDATAIRE : [...MENU_ADMIN, GROUPE_PARAMETRES])
  .find((x) => x.groupe && x.entrees.some((e) => e.cle === page || e.aussi?.includes(page))) || null;

/** Pure : le menu des mandataires, ses groupes, et « Autre » (ce qui reste de leurs pages). */
// `fermees` : les pages que Jules a fermées à ce mandataire (3 déc. 2026) ; elles quittent le menu, même fixes.
export function menuMandataire(masques = [], { fermees = [] } = {}) {
  const garde = (e) => !fermees.includes(e.cle) && (e.fixe || !masques.includes(e.cle));
  const places = new Set(HORS_MENU_MANDATAIRE);
  const principal = MENU_MANDATAIRE.map((x) => {
    if (x.groupe) { x.entrees.forEach((e) => places.add(e.cle)); return { ...x, entrees: x.entrees.filter(garde) }; }
    places.add(x.cle);
    return x;
  }).filter((x) => (x.groupe ? x.entrees.length : garde(x)));
  const autre = ENTREES_MANDATAIRE.filter((e) => !places.has(e.cle) && garde(e));
  return { principal, autre };
}

/** Hors du menu : l'Agenda (pastille du Dashboard), Paramètres (en bas de la barre). Le Suivi est dans Administration depuis le 18 oct. 2026. */
const HORS_MENU_ADMIN = ["Semaine", "Personnalisation", ...GROUPE_PARAMETRES.entrees.map((e) => e.cle)];

/**
 * Ce que « Autre » montre à l'équipe (19 oct. 2026, Jules : « masque Offres, Emailing, Présentations… laisse
 * juste Feedback »). Les autres pages restent là, par leur adresse et leurs accès ; elles ne sont plus dans le menu.
 */
// Offres et le Dossier bancaire y reviennent le 26 oct. 2026 (Jules), puis les Présentations bancaires (chat à gauche, diapositives à droite).
// Feedback en tête, les Présentations et Offres dessous (26 oct. 2026, Jules).
// Tokimo y entre le 6 nov. 2026 (Jules).
// L'Emailing y revient le 8 nov. 2026 (Jules), devenu un module entier.
// Feedback quitte la barre (25 nov. 2026, Jules : « enlève la page Feedback de la barre de navigation ») : il s'ouvre depuis la
// carte du compte en haut à droite, pour l'équipe comme pour les mandataires.
// Offres et le Dossier bancaire quittent la barre (25 nov. 2026, Jules : « tout le monde y a accès, mais on ne doit pas les
// voir dans la barre, même si j'autorise l'accès ») : ils s'ouvrent depuis les raccourcis de l'Assistant (« Préparer une
// LOI », « Dossier bancaire ») et par leur adresse ; l'accès ne change pas.
// Les Présentations bancaires aussi (même jour) : le raccourci « Dossier bancaire » de l'Assistant y mène.
const AUTRE_VISIBLE_ADMIN = ["Tokimo", "Emailing"];

/**
 * Pure : le menu de l'équipe, ses groupes, et « Autre » (Feedback seulement).
 * Les pages masquées dans Paramètres disparaissent, un groupe vide aussi.
 */
// Des raccourcis propres à une personne, ajoutés en bas du menu principal (30 oct. 2026, Jules : Utilisateurs pour Paul).
// La page reste aussi dans son groupe ; le raccourci n'ouvre aucun accès de plus.
// Productivité (28 nov. 2026, Jules : « un autre onglet juste pour moi ») : retirée de la barre de navigation le même
// jour (Jules : « ne mets pas le menu Productivité dans la barre de navigation ») ; la page reste à son adresse,
// /Productivite, et son entrée ci-dessous sert si on la remet.
const RACCOURCIS_PAR_PERSONNE = {
  "paul.dz@klocka.immo": ["AdminUtilisateurs"],
};
// Les pages d'une seule personne : hors des accès de l'équipe et de Personnalisation, elles n'ont que leur raccourci.
const ENTREES_PERSONNELLES = [{ cle: "Productivite", label: "Productivité" }];
// Des pages qu'une personne ne voit plus dans son menu (6 nov. 2026, Jules : Intelligence et Automatismes, pour lui seul).
// Leur adresse reste ouverte ; les autres membres de l'équipe les gardent.
const MASQUES_PAR_PERSONNE = {
  "jules.b@klocka.immo": ["Cerveau", "Automatismes"],
};
/** Pure : les pages qu'une personne ne voit pas dans son menu. */
export const masquesDe = (email) => MASQUES_PAR_PERSONNE[String(email || "").toLowerCase()] || [];

export function menuAdmin(masques = [], { email = null, gereAcces = false, fermees = [] } = {}) {
  const caches = masquesDe(email);
  // Une page que Jules a fermée à la personne n'est plus dans son menu (14 nov. 2026, Jules : « cacher les pages ») ;
  // l'onglet Accès n'est qu'à celui qui gère les accès.
  const garde = (e) => (!e.gereLesAcces || gereAcces) && !fermees.includes(e.cle) && (e.fixe || (!masques.includes(e.cle) && !caches.includes(e.cle)));
  const places = new Set(HORS_MENU_ADMIN);
  const principal = MENU_ADMIN.map((x) => {
    if (x.groupe) { x.entrees.forEach((e) => places.add(e.cle)); return { ...x, entrees: x.entrees.filter(garde) }; }
    places.add(x.cle);
    return x;
  }).filter((x) => (x.groupe ? x.entrees.length : garde(x)));
  // Les entrées d'Autre ne se masquent plus (26 oct. 2026, Jules) : d'anciens masques de Paramètres les cachaient.
  // « Autre » cache aussi les pages fermées à la personne (14 nov. 2026, Jules : « Feedback a un cadenas et je le vois
  // toujours ») ; elle ignorait les accès.
  const autre = [...ENTREES_ADMIN, ...ENTREES_AUTRE].filter((e) => AUTRE_VISIBLE_ADMIN.includes(e.cle) && !places.has(e.cle) && !fermees.includes(e.cle))
    .sort((x, y) => AUTRE_VISIBLE_ADMIN.indexOf(x.cle) - AUTRE_VISIBLE_ADMIN.indexOf(y.cle));
  const raccourcis = (RACCOURCIS_PAR_PERSONNE[String(email || "").toLowerCase()] || [])
    .filter((cle) => !fermees.includes(cle))
    .map((cle) => [...ENTREES_ADMIN, ...ENTREES_AUTRE, ...ENTREES_PERSONNELLES].find((e) => e.cle === cle))
    .filter((e) => e && !principal.some((x) => x.cle === e.cle));
  return { principal: [...principal, ...raccourcis], autre };
}

/** Les pages qu'on peut choisir comme page d'ouverture : [nom de page, libellé]. */
export const PAGES_OUVERTURE_ADMIN = [
  ["DashboardEquipe", "Dashboard"], ["Dashboard", "Assistant"], ["AdminProjets", "Projets"], ["Analyse", "Dossiers"],
  ["Prospection", "Prospection"], ["OffMarket", "Off-market"], ["ALX", "ALX"], ["Monitoring", "Suivi"], ["AdminClients", "Clients"], ["AdminUtilisateurs", "Utilisateurs"], ["SimulateurRentabilite", "Simulateur"],
];
export const PAGES_OUVERTURE_CLIENT = [
  ["Dashboard", "Dashboard"], ["MesProjets", "Mes projets"], ["SimulateurRentabilite", "Simulateur"], ["Ressources", "Ressources"],
];

/**
 * Pure : les entrées visibles, dans l'ordre choisi. Une entrée absente de
 * l'ordre garde sa place d'origine, après celles qui ont été placées.
 */
export function ordonner(entrees, ordre = [], masques = []) {
  const rang = new Map(ordre.map((cle, i) => [cle, i]));
  const place = (e) => (rang.has(e.cle) ? rang.get(e.cle) : 1000 + entrees.indexOf(e));
  return entrees.filter((e) => !masques.includes(e.cle)).sort((a, b) => place(a) - place(b));
}

/**
 * Pure : le menu en deux groupes, le principal et « Autre ». Chaque entrée
 * part de son groupe d'origine ; `menuAutre` (les clés rangées dans Autre par
 * la personne) l'emporte dès qu'il existe. Une entrée apparue depuis (absente
 * de l'ordre enregistré) garde son groupe d'origine.
 *
 * @returns {{principal: Array, autre: Array}}
 */
export function repartir(principales, autres, { ordre = [], masques = [], menuAutre = null } = {}) {
  const connues = new Set(ordre);
  const toutes = [
    ...principales.map((e) => ({ ...e, origine: "principal" })),
    ...autres.map((e) => ({ ...e, origine: "autre" })),
  ];
  const dansAutre = (e) => (Array.isArray(menuAutre) && connues.has(e.cle) ? menuAutre.includes(e.cle) : e.origine === "autre");
  return {
    principal: ordonner(toutes.filter((e) => !dansAutre(e)), ordre, masques),
    autre: ordonner(toutes.filter(dansAutre), ordre, masques),
  };
}

/** La page qu'on ne peut pas masquer : sans elle, plus moyen de revenir en arrière. */
export const TOUJOURS_VISIBLE = "Personnalisation";
