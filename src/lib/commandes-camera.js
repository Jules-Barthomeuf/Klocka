// Ce que la caméra sait faire faire (18 déc. 2026, Jules : « plus de commandes et des phrases toutes faites », « que ce
// soit couplé au contexte », puis « dessiner un M et un N, ça veut dire MyNotary ; un G et un M, Gmail »).
// Pur : le catalogue des mots (lus sur les lèvres), les endroits où chacun a du sens, et les raccourcis en lettres
// dessinées dans l'air. L'écran (src/components/pilote/LecteurLevres.jsx) fait les actions.
//
// Une action :
//   { type: "page", page }             une page du menu (clé de src/lib/adresses.js)
//   { type: "site", site }             un site hors de Klocka (SITES_VOCAUX de la voix : gmail, drive, mynotary…)
//   { type: "geste", geste }           retour, haut, monte, descends, ferme, cherche, micro, ouvre (ce qu'on regarde)
//   { type: "cliquer", texte }         le bouton ou l'onglet visible qui porte ce texte (les onglets d'un dossier)
//   { type: "dire", texte }            la phrase passée à la voix, comme si on l'avait dite (src/lib/ecoute-vocale.js)
//
// Le contexte (Jules, même jour) : un mot n'est cherché que là où il a du sens. « partout » vaut sur toutes les pages,
// « dossier » seulement dans un dossier ouvert. Moins de mots possibles à la fois : moins de confusions.

export const COMMANDES_CAMERA = [
  // Les pages : partout.
  { cle: "simulateur", mot: "Simulateur", groupe: "pages", ou: ["partout"], action: { type: "page", page: "SimulateurRentabilite" } },
  { cle: "dossiers", mot: "Dossiers", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Analyse" } },
  { cle: "relances", mot: "Relances", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Relances" } },
  { cle: "crm", mot: "CRM", groupe: "pages", ou: ["partout"], action: { type: "page", page: "CrmTwenty" } },
  { cle: "statistiques", mot: "Statistiques", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Statistiques" } },
  { cle: "agenda", mot: "Agenda", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Semaine" } },
  { cle: "dashboard", mot: "Dashboard", groupe: "pages", ou: ["partout"], action: { type: "page", page: "DashboardEquipe" } },
  { cle: "projets", mot: "Projets", groupe: "pages", ou: ["partout"], action: { type: "page", page: "AdminProjets" } },
  { cle: "assistant", mot: "Assistant", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Dashboard" } },
  { cle: "prospection", mot: "Prospection", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Prospection" } },
  { cle: "memoire", mot: "Mémoire", groupe: "pages", ou: ["partout"], action: { type: "page", page: "MemoireKlocka" } },
  { cle: "offres", mot: "Offres", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Offres" } },
  { cle: "parametres", mot: "Paramètres", groupe: "pages", ou: ["partout"], action: { type: "page", page: "Personnalisation" } },

  // Les gestes : partout.
  { cle: "ouvre", mot: "Ouvre", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "ouvre" }, aide: "Ce que vous regardez (le regard doit être réglé)." },
  { cle: "retour", mot: "Retour", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "retour" } },
  { cle: "ferme", mot: "Ferme", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "ferme" }, aide: "La fenêtre ou le panneau ouvert (Échap)." },
  { cle: "descends", mot: "Descends", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "descends" } },
  { cle: "monte", mot: "Monte", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "monte" } },
  { cle: "en-haut", mot: "Tout en haut", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "haut" } },
  { cle: "cherche", mot: "Cherche", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "cherche" }, aide: "La recherche (⌘K)." },
  { cle: "micro", mot: "Micro", groupe: "gestes", ou: ["partout"], action: { type: "geste", geste: "micro" }, aide: "Allume ou coupe la voix." },
  { cle: "annule", mot: "Annule", groupe: "gestes", ou: ["partout"], action: { type: "dire", texte: "annule" }, aide: "La dernière valeur écrite à la voix." },

  // Les phrases toutes faites : partout. Une phrase longue se lit mieux qu'un mot court (plus de mouvements).
  { cle: "site-gmail", mot: "Ouvre Gmail", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "gmail" } },
  { cle: "site-drive", mot: "Ouvre le Drive", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "drive" } },
  { cle: "site-agenda", mot: "Ouvre mon agenda Google", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "agenda" } },
  { cle: "site-whatsapp", mot: "Ouvre WhatsApp", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "whatsapp" } },
  { cle: "site-mynotary", mot: "Ouvre MyNotary", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "mynotary" } },
  { cle: "site-yousign", mot: "Ouvre Yousign", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "yousign" } },
  { cle: "site-maps", mot: "Ouvre Google Maps", groupe: "phrases", ou: ["partout"], action: { type: "site", site: "maps" } },
  { cle: "nouveau-dossier", mot: "Nouveau dossier", groupe: "phrases", ou: ["partout"], action: { type: "page", page: "Analyse", params: { nouveau: "1" } } },

  // Dans un dossier ouvert : ses onglets (src/components/preanalyse/WorkflowDeal.jsx), cliqués par leur nom.
  { cle: "d-data-room", mot: "Data room", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Data room" } },
  { cle: "d-bail", mot: "Bail", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Bail" } },
  { cle: "d-quittances", mot: "Quittances", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Quittances" } },
  { cle: "d-copropriete", mot: "Copropriété", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Copropriété" } },
  { cle: "d-diagnostics", mot: "Diagnostics", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Diagnostics" } },
  { cle: "d-bien", mot: "Bien et contexte", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Bien et contexte" } },
  { cle: "d-marche", mot: "Marché", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Marché" } },
  { cle: "d-presse", mot: "Presse", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Presse" } },
  { cle: "d-simulateur", mot: "Simulateur", groupe: "dossier", ou: ["dossier"], action: { type: "cliquer", texte: "Simulateur" }, aide: "Dans un dossier, l'onglet du dossier plutôt que la page." },
];

export const GROUPES_CAMERA = [
  { cle: "pages", titre: "Les pages", detail: "Partout." },
  { cle: "gestes", titre: "Les gestes", detail: "Partout." },
  { cle: "phrases", titre: "Les phrases toutes faites", detail: "Partout. Une phrase se lit mieux qu'un mot court." },
  { cle: "dossier", titre: "Dans un dossier", detail: "Seulement quand un dossier est ouvert." },
  { cle: "perso", titre: "Mes phrases", detail: "Partout. Chacune est passée à la voix, comme si vous l'aviez dite." },
];

/** Le catalogue entier : celui de Klocka, plus les phrases de la personne ({ id, texte }), passées à la voix. */
export function catalogueCamera(phrases = []) {
  const perso = phrases
    .filter((p) => p?.id && String(p.texte || "").trim())
    .map((p) => ({ cle: `perso-${p.id}`, mot: String(p.texte).trim(), groupe: "perso", ou: ["partout"], action: { type: "dire", texte: String(p.texte).trim() } }));
  return [...COMMANDES_CAMERA, ...perso];
}

/** Les endroits où l'on est : la clé de la page (src/lib/adresses.js) et les paramètres de l'adresse. */
export function contextesIci(page, params = {}) {
  const ici = ["partout"];
  if (page === "Analyse" && params.deal_id) ici.push("dossier");
  return ici;
}

/**
 * Les mots qu'on peut lire ici : ceux qui ont du sens à cet endroit et qui ont assez d'exemples. Un mot du dossier
 * l'emporte sur un mot de partout qui s'écrit pareil (« Simulateur » dans un dossier = l'onglet du dossier).
 */
export function motsIci(catalogue, contextes, exemples = {}, min = 2) {
  const ici = catalogue.filter((c) => c.ou.some((o) => contextes.includes(o)) && (exemples[c.cle]?.length || 0) >= min);
  const precis = new Set(ici.filter((c) => !c.ou.includes("partout")).map((c) => c.mot.toLowerCase()));
  return ici.filter((c) => !(c.ou.includes("partout") && precis.has(c.mot.toLowerCase()))).map((c) => c.cle);
}

/** Les raccourcis en lettres (Jules : « M et N, MyNotary ; G et M, Gmail »), avant ceux que la personne ajoute. */
export const RACCOURCIS_DEFAUT = [
  { lettres: "MN", cle: "site-mynotary" },
  { lettres: "GM", cle: "site-gmail" },
  { lettres: "GD", cle: "site-drive" },
  { lettres: "WA", cle: "site-whatsapp" },
  { lettres: "YS", cle: "site-yousign" },
  { lettres: "S", cle: "simulateur" },
  { lettres: "D", cle: "dossiers" },
  { lettres: "R", cle: "relances" },
  { lettres: "C", cle: "crm" },
  { lettres: "A", cle: "agenda" },
];

/** « m n » → « MN ». Seules les lettres comptent. */
export const lettresPropres = (t) => String(t || "").toUpperCase().normalize("NFD").replace(/[^A-Z]/g, "");

/** Les lettres à apprendre : toutes celles des raccourcis, une fois chacune, dans l'ordre alphabétique. */
export function lettresUtiles(raccourcis = RACCOURCIS_DEFAUT) {
  return [...new Set(raccourcis.flatMap((r) => lettresPropres(r.lettres).split("")))].sort();
}

/**
 * Les lettres dessinées → la commande. exact : le raccourci est complet ; attendre : d'autres raccourcis commencent par
 * ces lettres (« G » attend, il peut devenir « GM ») ; inconnu : aucun raccourci ne commence ainsi.
 */
export function raccourciDe(lettres, raccourcis = RACCOURCIS_DEFAUT) {
  const l = lettresPropres(lettres);
  if (!l) return { etat: "vide" };
  const exact = raccourcis.find((r) => lettresPropres(r.lettres) === l) || null;
  const plusLongs = raccourcis.some((r) => lettresPropres(r.lettres).length > l.length && lettresPropres(r.lettres).startsWith(l));
  if (exact && !plusLongs) return { etat: "exact", cle: exact.cle };
  if (plusLongs) return { etat: "attendre", cle: exact?.cle || null };
  return { etat: "inconnu" };
}
