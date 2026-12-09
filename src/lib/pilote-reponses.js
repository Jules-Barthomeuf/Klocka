// Ce que le pilote dit et écrit pour les tâches de l'extension (8 déc. 2026), à part des gestes : pur, testé sans écran.

const euros = (n) => `${Math.round(Number(n)).toLocaleString("fr-FR")} €`;
const val = (x) => (x && typeof x === "object" && "valeur" in x ? (x.absent ? null : x.valeur) : x);

/** Pure : ce que la pré-analyse a lu, en une réponse courte. */
export function phrasePreanalyse(dossier) {
  const l = dossier?.lots?.[0] || {};
  const lot = l.lot || {};
  const prix = Number(val(lot.prix_fai)); const loyer = Number(val(lot.loyer_annuel_ht_hc)); const surface = Number(val(lot.surface_m2));
  const a = val(lot.adresse);
  const lignes = [
    prix > 0 ? `Prix : ${euros(prix)}` : "Prix : pas dans la fiche",
    loyer > 0 ? `Loyer : ${euros(loyer)} par an${prix > 0 ? `, soit ${(loyer / prix * 100).toFixed(1).replace(".", ",")} % brut` : ""}` : "Loyer : pas dans la fiche",
    surface > 0 ? `Surface : ${String(surface).replace(".", ",")} m²` : null,
    val(lot.locataire_nom) ? `Locataire : ${val(lot.locataire_nom)}` : null,
    a && typeof a === "object" ? [a.rue, [a.code_postal, a.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null : null,
  ].filter(Boolean);
  const plus = (dossier?.lots?.length || 0) > 1 ? `\nLa fiche porte ${dossier.lots.length} biens, tous dans ce dossier.` : "";
  const memes = dossier?.memes?.length ? `\nAttention, ${dossier.memes.length > 1 ? "des dossiers ont" : "un dossier a"} la même adresse : ${dossier.memes.map((x) => `« ${x} »`).join(", ")}.` : "";
  return `« ${dossier?.nom || "Le dossier"} » est en pré-analyse.\n${lignes.map((x) => `- ${x}`).join("\n")}${plus}${memes}`;
}

/** Pure : ce qui reste entre crochets dans les diapositives visibles, une fois chacun. */
export function aRemplir(diapos = []) {
  const vus = new Set();
  // « [XX] % » et « [— €/m²] » ne disent rien une fois sortis de leur diapositive ; « [Légende : ce que…] » se dit « légende ».
  const noter = (x) => { const mot = /€/.test(x) ? "prix ou loyers du marché" : x.split(":")[0].trim().toLowerCase(); if (/[a-zà-ÿ]{3}/.test(mot) && mot !== "nom") vus.add(mot); };
  const lire = (v) => { if (typeof v === "string") for (const m of v.matchAll(/\[([^\][]{2,40})\]/g)) noter(m[1]); else if (v && typeof v === "object") Object.values(v).forEach(lire); };
  for (const d of diapos.filter((x) => !x.masquee)) { const { sources: _s, styles: _t, provenance: _p, libelles: _l, ...champs } = d; lire(champs); }
  return [...vus];
}

const COLONNES = [["name", "nom", "Son nom"], ["eMail", "email", "Son mail"], ["prenom", "prenom", "Son prénom"], ["telephone", "telephone", "Son téléphone"], ["ville", "ville", "Sa ville"], ["entreprise", "agence", "Son agence"], ["remarques", "remarque", "L'annonce où on l'a vu"]];

/** Pure : ce qui s'écrit dans le CRM pour cet agent, colonne par colonne. */
export function champsAgent(a) {
  const v = { ...a, nom: a.nom || a.complet, remarque: [a.remarque, a.lien].filter(Boolean).join("\n") };
  return COLONNES.filter(([, k]) => v[k]).map(([colonne, k, dire]) => ({ colonne, valeur: v[k], dire }));
}
