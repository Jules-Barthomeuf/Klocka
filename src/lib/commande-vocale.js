// La commande à la voix (16 déc. 2026, Jules : « naviguer dans l'application juste en parlant », puis « que ce soit
// instantané : ouvre le dossier du KFC, ça l'ouvre direct, sans relâcher Option »). Pure, sans IA : la phrase entendue
// au fil de la parole se compare aux pages du menu, aux dossiers et aux projets. Un dossier ou un projet trouvé seul
// s'ouvre aussitôt ; une page attend un court silence (« les dossiers » peut devenir « les dossiers du KFC »).
// Lancée par src/components/pilote/CommandeVocale.jsx ; testée dans server/commande-vocale.test.js.

/** Pure : minuscules, sans accents ni ponctuation ; les lettres épelées se recollent (« K F C » → « kfc »). */
export function normaliser(texte) {
  const t = String(texte || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[’'`´-]/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t.replace(/\b[a-z](?: [a-z]\b)+/g, (m) => m.replace(/ /g, ""));
}

// Les pages qu'on nomme : la clé de la page (src/lib/adresses.js) et les mots qui y mènent.
export const PAGES_VOCALES = [
  { cle: "DashboardEquipe", nom: "le Dashboard", mots: ["dashboard", "tableau de bord", "accueil"] },
  { cle: "Dashboard", nom: "l'assistant", mots: ["assistant", "chat", "haka"] },
  { cle: "Analyse", nom: "les dossiers", mots: ["dossiers", "pre analyse", "pre analyses"] },
  { cle: "AdminProjets", nom: "les projets", mots: ["projets", "liste des projets"] },
  { cle: "Prospection", nom: "Relation", mots: ["relation", "relations", "prospection", "appels"] },
  { cle: "Relances", nom: "les relances", mots: ["relances"] },
  { cle: "SimulateurRentabilite", nom: "le simulateur", mots: ["simulateur"] },
  { cle: "KData", nom: "les outils", mots: ["outils"] },
  { cle: "CrmTwenty", nom: "le CRM", mots: ["crm", "twenty"] },
  { cle: "Semaine", nom: "l'agenda", mots: ["agenda", "semaine"] },
  { cle: "Offres", nom: "les offres", mots: ["offres"] },
  { cle: "Statistiques", nom: "les statistiques", mots: ["statistiques", "stats"] },
  { cle: "MemoireKlocka", nom: "la mémoire", mots: ["memoire"] },
  { cle: "Personnalisation", nom: "les paramètres", mots: ["parametres", "reglages"] },
];

const VERBE = "(?:ouvre|ouvres|ouvrir|ouvrez|va|vas|allez|aller|montre|montrer|montrez|affiche|afficher|affichez|emmene|amene|passe|retourne|reviens|cherche|trouve|lance)";
const DEBUT = new RegExp(`^(?:${VERBE}(?: moi| nous)?(?: sur| dans| a| au| aux| vers| voir)?(?: la page)? )`);
const ARTICLE = /^(?:le |la |les |l |mon |ma |mes |notre |nos |un |une )/;
const POLITESSE = /(?: s il te plait| s il vous plait| stp| svp| merci)$/;
const MOTS_VIDES = new Set(["le", "la", "les", "l", "de", "du", "des", "d", "a", "au", "aux", "sur", "en", "et", "un", "une", "rue", "avenue", "boulevard", "place", "projet", "projets", "dossier", "dossiers", "murs", "mur", "commercial", "commerciaux", "local", "fiche"]);

// Ce qu'on dit avant l'ordre, à l'oral (« euh », « tu peux », « je voudrais ») : on le saute.
const AVANT = /^(?:(?:euh|heu|alors|bon|ok|okay|hey|dis|klocka|donc|et|s il te plait|s il vous plait|tu peux|vous pouvez|peux tu|pouvez vous|est ce que tu peux|est ce que vous pouvez|je veux|je voudrais|j aimerais|il faut|faut) )+/;
const VERBE_DEDANS = new RegExp(`\\b${VERBE}\\b`);

/** Pure : { verbe: un verbe d'ordre a été dit, t: la phrase sans ce qui précède l'ordre, politesse, verbe ni article }. */
function lire(texte) {
  let t = normaliser(texte).replace(POLITESSE, "").replace(AVANT, "").trim();
  // Le verbe peut venir après quelques mots (« alors là ouvre le dossier… ») : la phrase part de lui.
  if (!DEBUT.test(t)) { const m = t.match(VERBE_DEDANS); if (m && m.index > 0 && m.index < 40) t = t.slice(m.index); }
  const verbe = DEBUT.test(t);
  t = t.replace(DEBUT, "").replace(ARTICLE, "").replace(/^page /, "").replace(POLITESSE, "").trim();
  return { verbe, t };
}

/** Pure : la page nommée par la phrase entière (« va sur le CRM », pas « le CRM de Paul »), ou null. */
export function pageNommee(texte) {
  const { t } = lire(texte);
  return PAGES_VOCALES.find((p) => p.mots.includes(t)) || null;
}

/** Pure : { genre: "projet" | "dossier" | null, nom } d'après « ouvre le dossier du KFC », « ouvre KFC », ou null. */
export function cibleDite(texte) {
  const { verbe, t } = lire(texte);
  const m = t.match(/^(?:fiche )?(projet|dossier)s? (?:de |du |d |des |a |au |sur |rue )?(.+)$/);
  if (m) return { genre: m[1], nom: m[2].trim() };
  if (verbe && t && !PAGES_VOCALES.some((p) => p.mots.includes(t))) return { genre: null, nom: t };
  return null;
}

const motsUtiles = (nom) => normaliser(nom).split(" ").filter((m) => m.length > 1 && !MOTS_VIDES.has(m));

const motsDe = (c) => normaliser(`${c.titre || ""} ${c.detail || ""}`).split(" ");
const proche = (m, d) => d === m || (d.length > 3 && m.length > 3 && (d.startsWith(m) || m.startsWith(d)));

/**
 * Pure : les cibles ({ genre, id, titre, detail }) que vise le nom dit. D'abord celles qui portent tous les mots dits ;
 * à défaut (des mots en trop à l'oral), celles dont un mot du titre est dit, les plus couvertes d'abord. À égalité,
 * le titre dit tel quel passe devant (« KFC » avant « Essai comparaison · KFC »).
 */
export function ciblesProches(nom, cibles = [], genre = null) {
  const mots = motsUtiles(nom);
  if (!mots.length) return [];
  const parmi = cibles.filter((c) => !genre || c.genre === genre);
  let trouves = parmi.filter((c) => { const dans = motsDe(c); return mots.every((m) => dans.some((d) => proche(m, d))); });
  if (!trouves.length) {
    const notes = parmi.map((c) => {
      const titre = motsUtiles(c.titre).filter((m) => m.length > 2);
      return { c, n: titre.filter((m) => mots.some((x) => proche(x, m))).length };
    }).filter((x) => x.n > 0);
    const max = Math.max(0, ...notes.map((x) => x.n));
    trouves = notes.filter((x) => x.n === max).map((x) => x.c);
  }
  if (trouves.length > 1) {
    const dit = mots.join(" ");
    const tels = trouves.filter((c) => motsUtiles(c.titre).join(" ") === dit);
    if (tels.length === 1) return tels;
  }
  return trouves;
}

/**
 * Pure : ce que fait la phrase. `cibles` : les dossiers et projets visibles ; `final` : Option lâchée.
 * Rend { aller: { genre, page, params }, dire, sur } (sur : s'ouvre sans attendre) ; { choix, dire } ; { attendre } ;
 * ou { inconnu, dire }.
 */
export function comprendreCommande(texte, { cibles = [], final = false } = {}) {
  const brut = String(texte || "").trim();
  if (!normaliser(brut)) return final ? { inconnu: true, dire: "Je n'ai rien entendu." } : { attendre: true };
  // Un champ à modifier : on attend la fin du nombre (« 30 » puis « 30 000 »), comme pour une page.
  const champ = commandeChamp(brut);
  if (champ) return { modifier: champ, dire: `Je mets ${champ.champ} à ${champ.valeur.toLocaleString("fr-FR")}.`, sur: false };
  const page = pageNommee(brut);
  if (page) return { aller: { genre: "page", page: page.cle, params: {} }, dire: `J'ouvre ${page.nom}.`, sur: false };
  const cible = cibleDite(brut);
  if (cible) {
    // « le projet KFC » alors que KFC n'est qu'un dossier : on prend ce qui existe.
    let trouves = ciblesProches(cible.nom, cibles, cible.genre);
    if (!trouves.length && cible.genre) trouves = ciblesProches(cible.nom, cibles, null);
    if (trouves.length === 1) {
      const c = trouves[0];
      const aller = c.genre === "dossier"
        ? { genre: "dossier", page: "Analyse", params: { deal_id: c.id } }
        : { genre: "projet", page: "AdminProjets", params: { id: c.id } };
      return { aller, dire: `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`, sur: true };
    }
    // Plusieurs : la question, et la réponse suivante choisit (resoudreChoix).
    if (trouves.length > 1 && final) {
      const genres = new Set(trouves.map((c) => c.genre));
      const quoi = genres.size === 1 ? (genres.has("dossier") ? "Quel dossier" : "Quel projet") : "Lequel";
      return { choix: trouves.slice(0, 6), dire: `${quoi} ? Dites le numéro ou un mot de plus.` };
    }
  }
  if (!final) return { attendre: true };
  return { inconnu: true, dire: `Je n'ai pas compris « ${brut} ». Je sais ouvrir une page, un dossier ou un projet, et modifier un champ visible (« modifie le loyer à 30 000 »).` };
}

const RANGS = [
  ["premier", "premiere", "un", "une", "1", "1er", "1ere"],
  ["deuxieme", "second", "seconde", "deux", "2", "2e", "2eme"],
  ["troisieme", "trois", "3", "3e", "3eme"],
  ["quatrieme", "quatre", "4", "4e", "4eme"],
  ["cinquieme", "cinq", "5", "5e", "5eme"],
  ["sixieme", "six", "6", "6e", "6eme"],
];

/**
 * Pure : la réponse à « Quel dossier ? ». Rend la cible choisie, { annule: true }, ou null (pas encore compris).
 * Le numéro (« le deuxième », « numéro 2 »), « le dernier », ou les mots du titre parmi la liste proposée.
 */
export function resoudreChoix(texte, liste = []) {
  const t = normaliser(texte);
  if (!t || !liste.length) return null;
  if (/\b(?:aucun|aucune|annule|laisse tomber|rien|non merci)\b/.test(t)) return { annule: true };
  const mots = t.split(" ");
  if (mots.includes("dernier") || mots.includes("derniere")) return liste[liste.length - 1];
  const rang = RANGS.findIndex((r) => r.some((m) => mots.includes(m)));
  // « un » seul est un article : il ne vaut 1 que s'il est presque seul (« le un », « numéro un »).
  const vraiRang = rang === 0 && !mots.some((m) => ["premier", "premiere", "1", "1er", "1ere"].includes(m)) ? (mots.length <= 3 ? 0 : -1) : rang;
  if (vraiRang >= 0 && vraiRang < liste.length) return liste[vraiRang];
  const trouves = ciblesProches(t, liste);
  return trouves.length === 1 ? trouves[0] : null;
}

/** Pure : « arrête d'écouter », « coupe le micro », « stop » : le micro se coupe. */
export function demandeArret(texte) {
  const t = normaliser(texte);
  return /^(?:stop|arrete|arrete toi|arrete d ecouter|arrete le micro|coupe le micro|ferme le micro|c est bon merci|merci c est tout)$/.test(t);
}

// « Modifie le loyer à 30 000 », « mets l'apport à 50 k », « passe le taux à 4,5 % » : un champ visible à l'écran reçoit
// une valeur (16 déc. 2026, Jules). Sans IA : le champ se cherche par son libellé (src/lib/pilote-champ.js).
// Les verbes, et ce que la dictée en fait (16 déc. 2026, Jules : « mets » arrivé « mais ») ; puis l'article, gardé à part
// pour la comparaison au son (« la porte » pour « l'apport », src/lib/pilote-champ.js).
const VERBE_CHAMP = /^(?:modifie|modifier|modifiez|change|changer|changez|mets|met|mes|mais|mai|m est|mettre|mettez|metre|passe|passer|passez|ecris|remplis|corrige|fixe|indique|regle|pose)(?: moi)? /;
const ARTICLE_CHAMP = /^(?:le |la |les |l |mon |ma |du |de la |des )/;
const VALEUR = /^(.*?)(?:\s+(?:à|a|en|sur|par|pour|de|=))?\s+(-?\d[\d\s  .,]*)\s*(k€|k|mille|millions?|m€|€|euros?|%|pour\s?cents?|ans?|mois|m2|m²)?\s*[.!?…]*$/i;

/** Pure : un nombre dit (« 30 000 », « 4,5 », « 50 » + « k ») en nombre. */
export function nombreDit(chiffres, unite = "") {
  let t = String(chiffres || "").replace(/[\s  ]/g, "");
  // « 30.000 » : un point suivi de trois chiffres est un séparateur de milliers ; sinon, virgule ou point décimal.
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(",", ".").replace(/[.,]$/, "");
  let n = Number(t);
  if (!Number.isFinite(n)) return null;
  const u = String(unite || "").toLowerCase();
  if (u === "k" || u === "k€" || u === "mille") n *= 1000;
  if (u.startsWith("million") || u === "m€") n *= 1e6;
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Pure : { champ, brut, valeur, verbe } d'après « modifie le loyer à 30 000 € », ou null. `brut` garde l'article
 * (« la porte ») pour la comparaison au son. Sans verbe (« le loyer à 50 000 »), ce n'est un ordre que si le champ
 * existe à l'écran : c'est l'écran qui tranche.
 */
export function commandeChamp(texte) {
  const brut = String(texte || "").trim().replace(/[.!?…]+$/, "");
  const m = brut.match(VALEUR);
  if (!m) return null;
  const tete = normaliser(m[1]).replace(AVANT, "");
  const verbe = VERBE_CHAMP.test(tete);
  let sansVerbe = tete.replace(VERBE_CHAMP, "").replace(/ (?:a|en|sur|par|pour|de)$/, "").trim();
  // Un mot inconnu devant l'article est un verbe mal entendu (« mé la durée… ») : on le saute.
  if (!verbe && !ARTICLE_CHAMP.test(`${sansVerbe} `)) {
    const reste = sansVerbe.replace(/^\S+ /, "");
    const premier = sansVerbe.split(" ")[0];
    if (reste !== sansVerbe && ARTICLE_CHAMP.test(`${reste} `) && !new RegExp(`^${VERBE}$`).test(premier)) sansVerbe = reste;
  }
  const champ = sansVerbe.replace(ARTICLE_CHAMP, "").trim();
  const valeur = nombreDit(m[2], m[3]);
  if (!champ || valeur === null) return null;
  if (!verbe && (!ARTICLE_CHAMP.test(`${sansVerbe} `) || champ.split(" ").length > 5)) return null;
  return { champ, brut: sansVerbe, valeur, verbe };
}

/**
 * Pure : la clé « au son » d'un mot dit (16 déc. 2026, Jules : « l'apport » transcrit « la porte », « mets » « mais ») :
 * sans espaces, lettres doublées simples, sons voisins confondus, lettres muettes de fin retirées. « la porte » et
 * « l'apport » donnent la même clé, « lapor ».
 */
export function cleSon(texte) {
  let t = normaliser(texte).replace(/ /g, "")
    .replace(/ph/g, "f").replace(/qu/g, "k").replace(/ck/g, "k").replace(/c(?=[aou])/g, "k")
    .replace(/eau/g, "o").replace(/au/g, "o").replace(/ai|ei/g, "e").replace(/y/g, "i").replace(/h/g, "")
    .replace(/(.)\1+/g, "$1");
  for (let i = 0; i < 2; i += 1) t = t.replace(/[estxd]$/, "");
  return t;
}

/** Pure : deux clés à une lettre près au plus (au-delà de quatre lettres). */
function voisines(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

/** Pure : le libellé sonne comme ce qui a été dit (ses premiers mots, avec ou sans article collé devant). */
export function sonneComme(libelle, dits) {
  const mots = normaliser(libelle).split(" ").filter(Boolean);
  const cles = dits.map(cleSon).filter((c) => c.length >= 3);
  for (let k = 1; k <= Math.min(3, mots.length); k += 1) {
    const debut = mots.slice(0, k).join(" ");
    for (const art of ["", "l", "la", "le", "les"]) if (cles.some((c) => voisines(c, cleSon(`${art}${debut}`)))) return true;
  }
  return false;
}

