// Le mode démo de la page Dossiers (4 déc. 2026, Jules : « remplis les cartes, de fausses enseignes dans de fausses
// villes, mais de vrais commerces, comme si c'était en ligne ; que je voie ce que ça rendrait »). /Dossiers?demo=1 montre
// ces dossiers fictifs à la place des vrais : rien n'est lu ni écrit en base. Mêmes champs que la liste du serveur
// (routes/preanalyse.js, /api/preanalyse/pipeline), pour que cartes, liste, filtres et tris marchent tels quels.

const MIN = 60 * 1000;

// [nom, ville fictive, adresse, prix FAI, loyer annuel, étape, responsables, il y a (minutes), à traiter]
const LIGNES = [
  ["Boulangerie Marcel & Fils", "Valmont-sur-Loire", "14 rue des Halles", 410000, 26000, "preanalyse", ["Coralie"], 10, false],
  ["Pharmacie du Vieux-Pont", "Saint-Aubin-les-Prés", "2 place du Marché", 1850000, 102000, "analyse", ["Nora"], 25, true],
  ["Optique Lumen", "Montfleury", "37 avenue de la Gare", 540000, 35100, "analyse", ["Maxime", "Coralie"], 120, false],
  ["Burger Atelier", "Bellerive-en-Vexin", "8 rue Nationale", 1450000, 92000, "propose", ["Maxime"], 300, false],
  ["Café des Tilleuls", "Port-Saint-Hilaire", "1 quai des Tilleuls", 320000, 21600, "preanalyse", [], 600, true],
  ["Maison Verlaine", "Castelnau-d'Aric", "22 rue du Commerce", 960000, 58000, "analyse", ["Jules"], 1500, false],
  ["Tabac Presse de la Halle", "Villemarais", "5 place de la Halle", 285000, 19200, "preanalyse", ["Paul"], 2000, false],
  ["Le Comptoir Basque", "Les Hauts-de-Brune", "48 cours Victor-Hugo", 780000, 46800, "propose", ["Jules"], 2900, false],
  ["Fleurs d'Aubrac", "Rochefoucault-la-Vigne", "3 rue Saint-Jacques", 198000, 13800, "preanalyse", ["Coralie"], 4300, true],
  ["Primeur Les Vergers", "Lancelieu", "61 rue de Paris", 1120000, 63800, "analyse", ["Maxime"], 5800, false],
  ["Studio 9 Coiffure", "Sainte-Ombeline", "16 boulevard Carnot", 365000, 24500, "propose", ["Nora"], 8600, false],
  ["Pressing Clair Net", "Mirevaux", "9 avenue Jean-Moulin", 245000, 17100, "analyse", [], 12000, false],
];

/** Les dossiers fictifs, datés par rapport à `maintenant`. */
export function dossiersDemo(maintenant = Date.now()) {
  return LIGNES.map(([nom, ville, adresse, prix, loyer, etape, responsables, minutes, aTraiter], i) => ({
    deal_id: `demo-${i + 1}`,
    demo: true,
    titre: nom,
    statut: "analyse",
    etape_max: etape === "preanalyse" ? 2 : 3,
    // Ce qui range le dossier dans son étape (src/lib/dossiers-architecture.js, etapeAuto) : des pièces pour l'Analyse,
    // un projet pour « Proposé ».
    nb_pieces: etape === "preanalyse" ? 0 : 3,
    projet_id: etape === "propose" ? `demo-projet-${i + 1}` : null,
    nb_offres: 0,
    responsables,
    maj_le: new Date(maintenant - minutes * MIN).toISOString(),
    a_relancer: aTraiter,
    fil_non_lus: 0,
    lots: [{ index: 0, ville, adresse, prix_fai: prix, loyer_annuel: loyer }],
  }));
}
