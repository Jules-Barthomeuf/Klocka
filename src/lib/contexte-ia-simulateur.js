// Ce que l'IA du simulateur sait du projet pour répondre en conseiller (5 déc. 2026, Jules : « si les chiffres sont
// moins bons, on parle de l'emplacement, du locataire ; il faut aller regarder dans le projet qui est le locataire ; si tu
// ne trouves pas, demandez à votre conseiller »). Seulement ce qui est écrit dans le dossier ou le projet : rien d'inventé.

const val = (x) => (x && typeof x === "object" && "valeur" in x ? x.valeur : x);
const EMPLACEMENTS = { n1: "N°1, emplacement prime", n1_bis: "N°1 bis", intermediaire: "N°2, intermédiaire", secondaire: "secondaire" };
const garder = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== ""));

/** Pure : le contexte d'un lot de dossier (la fiche du bien et ce qu'en a tiré l'analyse). */
export function contexteDuLot(lot) {
  const l = lot?.lot || {};
  const a = val(l.adresse);
  return garder({
    locataire: val(l.locataire_nom),
    activite: val(l.locataire_activite),
    enseigne: val(l.qualite_enseigne) || lot?.evaluation?.contexte?.signature || null,
    adresse: a && typeof a === "object" ? [a.rue, a.code_postal, a.ville].filter(Boolean).join(", ") : a,
    emplacement: EMPLACEMENTS[lot?.enrichissement?.emplacement] || null,
    bail: [val(l.bail_type), val(l.bail_echeance) ? `échéance ${val(l.bail_echeance)}` : null].filter(Boolean).join(", "),
    surface: val(l.surface_m2) ? `${val(l.surface_m2)} m²` : null,
  });
}

/** Pure : le contexte d'un projet (page Simulateur, projet choisi). */
export function contexteDuProjet(p) {
  if (!p) return {};
  return garder({
    projet: p.titre,
    locataire: p.nom_locataire,
    activite: p.activite_locataire,
    adresse: p.adresse_complete || p.ville_secteur_champ1,
    bail: p.echeance_bail ? `échéance ${p.echeance_bail}` : null,
  });
}
