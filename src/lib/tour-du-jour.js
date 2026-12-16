// Le tour du jour (13 déc. 2026, Jules : « chaque jour, une pop-up qui fait un tour d'horizon en plusieurs slides, on clique
// sur Suivant, et on voit les changements ; que les admins ; en 30 secondes ; j'en veux faire une tradition »).
//
// Un tour par jour de nouveautés, le plus récent en dernier. Il s'ouvre une fois, à la première arrivée des admins sur la
// plateforme, à partir de sa date et pendant JOURS_VISIBLE jours ; ensuite il ne revient plus (src/components/TourDuJour.jsx).
// Pour le tour suivant : ajouter une entrée datée à la fin, 4 à 8 slides, une ou deux phrases chacune, les mots de l'équipe
// (« relation », jamais « prospection »). `icone` : un nom de ICONES (TourDuJour.jsx) ; `lien` : la page que « Voir » ouvre.

export const JOURS_VISIBLE = 3;

export const TOURS = [
  {
    id: "2026-12-14",
    date: "2026-12-14",
    titre: "Ce qui change aujourd'hui",
    slides: [
      { icone: "dashboard", titre: "Nouveau : le Dashboard",
        texte: "En tête du menu, une page pour voir d'un coup d'œil où vous en êtes : vos honoraires, votre objectif, les deals en cours et nos clients.",
        lien: "/Dashboard" },
      { icone: "honoraires", titre: "Vos honoraires",
        texte: "La première case montre vos primes sur chaque deal, si tout va au bout, et ce qui est déjà acquis. Un clic détaille le calcul, deal par deal.",
        lien: "/Dashboard" },
      { icone: "objectif", titre: "Votre objectif",
        texte: "En arrivant sur le Dashboard, vous choisissez votre objectif de commissions. La case Objectif montre où vous en êtes du palier en cours, et avant quelle date.",
        lien: "/Dashboard" },
      { icone: "kanban", titre: "Le kanban des deals",
        texte: "Tous les deals en cours, de la LOI à l'acte, une colonne par étape ; les points rouges disent ce qui bloque. « Grand écran » l'ouvre en entier, un clic ouvre la fiche du deal.",
        lien: "/Dashboard" },
      { icone: "clients", titre: "Nos clients",
        texte: "Une carte par client, avec le résumé de ses appels et de ses échanges, pour le connaître dans les moindres détails. Vous le comprenez mieux, et vous lui présentez les bons projets.",
        lien: "/Dashboard" },
      { icone: "ruche", titre: "La Ruche",
        texte: "Qui est sur la plateforme en ce moment, clients et équipe, et ce que chacun regarde. Plus un client est près du centre, plus sa dernière visite est récente.",
        lien: "/Dashboard?vue=ruche" },
      { icone: "ecran", titre: "Revoir l'écran d'un client",
        texte: "Dans la Ruche, cliquez sur un client puis « Voir son écran d'aujourd'hui » : sa visite rejouée, page par page. Vous savez ce qui l'intéresse avant de l'appeler.",
        lien: "/Dashboard?vue=ruche" },
      { icone: "relation", titre: "Appels devient Relation",
        texte: "On ne prospecte pas, on crée des relations. Dans le mode Relation, 5 agents à recontacter par mail chaque jour, prêts en 30 secondes ; « Personnaliser mes relances » pour écrire vos modèles.",
        lien: "/Relances" },
    ],
  },
  {
    // Le tutoriel de mise à jour de l'extension (15 déc. 2026, Jules : « qu'ils aillent dans le Drive, qu'ils téléchargent
    // en dézippant, qu'ils suppriment leur extension sur chrome://extensions, puis qu'ils chargent le dossier dézippé »).
    id: "2026-12-15",
    date: "2026-12-15",
    titre: "Mettre à jour l'extension",
    slides: [
      { icone: "telecharger", titre: "1. Télécharger la nouvelle version",
        texte: "Dans le Drive, dossier « Outils et documents », puis « Klocka extensions » : téléchargez le fichier .zip. Double-cliquez dessus pour le dézipper (sur PC : clic droit, « Extraire tout »)." },
      { icone: "dossier", titre: "2. Rangez le dossier dézippé",
        texte: "Mettez-le dans un endroit où il restera, par exemple Documents. Chrome lit l'extension dans ce dossier : s'il est supprimé ou déplacé, l'extension s'arrête." },
      { icone: "supprimer", titre: "3. Supprimez l'ancienne extension",
        texte: "Tapez chrome://extensions dans la barre d'adresse. Sur la carte Klocka, cliquez sur « Supprimer »." },
      { icone: "developpeur", titre: "4. Activez le mode développeur",
        texte: "Toujours sur chrome://extensions, en haut à droite, activez « Mode développeur » s'il ne l'est pas déjà." },
      { icone: "charger", titre: "5. Chargez le dossier",
        texte: "En haut à gauche, cliquez sur « Charger l'extension non empaquetée », puis choisissez le dossier dézippé (celui qui contient manifest.json)." },
      { icone: "epingler", titre: "6. Épinglez-la et rechargez vos pages",
        texte: "Pièce de puzzle en haut à droite de Chrome, puis l'épingle à côté de Klocka. Rechargez Gmail : si l'extension le demande, autorisez à nouveau la lecture de vos boîtes." },
    ],
  },
];

const jour = (d) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }); // AAAA-MM-JJ

/** Le tour à montrer aujourd'hui : le plus récent déjà daté, s'il a moins de JOURS_VISIBLE jours. */
export function tourDuJour(maintenant = Date.now(), tours = TOURS) {
  const aujourdhui = jour(maintenant);
  const passes = tours.filter((t) => t.date <= aujourdhui);
  const t = passes[passes.length - 1];
  if (!t) return null;
  const ecart = Math.round((Date.parse(`${aujourdhui}T12:00:00Z`) - Date.parse(`${t.date}T12:00:00Z`)) / 864e5);
  return ecart < JOURS_VISIBLE ? t : null;
}
