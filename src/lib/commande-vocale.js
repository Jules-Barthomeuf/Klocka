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
  { cle: "Notes", nom: "les notes", mots: ["notes", "mes notes"] },
  { cle: "Semaine", nom: "l'agenda", mots: ["agenda", "semaine"] },
  { cle: "Offres", nom: "les offres", mots: ["offres"] },
  { cle: "Statistiques", nom: "les statistiques", mots: ["statistiques", "stats"] },
  { cle: "MemoireKlocka", nom: "la mémoire", mots: ["memoire"] },
  { cle: "Personnalisation", nom: "les paramètres", mots: ["parametres", "reglages"] },
];

// Les sites hors de Klocka qu'on ouvre à la voix (16 déc. 2026, Jules : « il faut aussi qu'on puisse ouvrir un mandat sur
// MyNotary », puis « aller sur Maps, sur les Gmail ; ouvre ça, trouve le mail de… ») : l'adresse d'accueil, celle d'une
// recherche, et les façons dont la dictée écrit le nom. Gmail, le Drive et l'Agenda s'ouvrent sur le compte Google de la
// personne, son adresse de connexion à Klocka (Jules : « avec notre compte, pas sourcing »), sauf une boîte nommée par
// son rang (« ma deuxième boîte » : /u/1).
const q = encodeURIComponent;
// Le compte : son rang s'il a été dit, sinon l'adresse de la personne (authuser), sinon le premier.
const chemin = (c) => (c?.rang != null ? `u/${c.rang}/` : c?.email ? "u/" : "u/0/");
const qui = (c, sep = "?") => (c?.rang == null && c?.email ? `${sep}authuser=${q(c.email)}` : "");
export const SITES_VOCAUX = [
  { cle: "mynotary", nom: "MyNotary", url: () => "https://app.mynotary.fr/application/operations", mots: ["mynotary", "my notary", "mi notary", "my notari", "mynotari", "my notaire", "mais notary", "mail notary", "my nautary", "mini notary"] },
  { cle: "gmail", nom: "Gmail", url: (r, c) => `https://mail.google.com/mail/${chemin(c)}${qui(c)}${r ? `#search/${q(r)}` : "#inbox"}`, mots: ["gmail", "g mail", "gmails", "gee mail", "mes mails", "ma boite mail", "ma boite", "boite mail", "la boite mail", "mes e mails", "boite de reception"] },
  { cle: "drive", nom: "le Drive", url: (r, c) => (r ? `https://drive.google.com/drive/${c?.rang != null ? `u/${c.rang}/` : ""}search?q=${q(r)}${qui(c, "&")}` : `https://drive.google.com/drive/${c?.rang != null ? `u/${c.rang}/` : ""}my-drive${qui(c)}`), mots: ["drive", "google drive", "draille", "draive", "le drive"] },
  { cle: "maps", nom: "Maps", url: (r) => (r ? `https://www.google.com/maps/search/${q(r)}` : "https://www.google.com/maps"), mots: ["maps", "google maps", "map", "mappe", "maps google", "google map"] },
  { cle: "agenda", nom: "Google Agenda", url: (r, c) => `https://calendar.google.com/calendar/${chemin(c)}r${qui(c)}`, mots: ["google agenda", "agenda google", "calendar", "google calendar", "calendrier google", "mon calendrier"] },
  { cle: "whatsapp", nom: "WhatsApp", url: () => "https://web.whatsapp.com/", mots: ["whatsapp", "whats app", "watsap", "watsapp", "wattsapp", "what s app", "ouatsap"] },
  { cle: "chat", nom: "Google Chat", url: (r, c) => `https://mail.google.com/chat/${chemin(c)}${qui(c)}`, mots: ["google chat", "chat google", "gchat"] },
  { cle: "yousign", nom: "Yousign", url: () => "https://yousign.app/", mots: ["yousign", "you sign", "yu sign", "you signe", "yousigne"] },
  { cle: "google", nom: "Google", url: (r) => (r ? `https://www.google.com/search?q=${q(r)}` : "https://www.google.com/"), mots: ["google", "gougle"] },
];
const SITE = (cle) => SITES_VOCAUX.find((x) => x.cle === cle);
const enSite = (site, requete = "", compte = null) => ({ genre: "site", cle: site.cle, url: site.url(requete, compte), ...(requete ? { requete } : {}) });

/** Pure : l'adresse d'un site du catalogue (« gmail », « drive », « maps »…), avec sa recherche, ou null s'il est inconnu. */
export function adresseSite(cle, requete = "", compte = null) {
  const site = SITE(cle);
  return site ? enSite(site, requete, compte) : null;
}

/** Pure : le site nommé dans la phrase, avec un verbe d'ordre ou le mot « mandat » (« ouvre un mandat sur MyNotary »), ou null. */
export function siteNomme(texte) {
  const t = ` ${normaliser(texte)} `;
  // Le nom le plus long d'abord : « google drive » est le Drive, pas Google.
  const site = SITES_VOCAUX.flatMap((x) => x.mots.map((m) => ({ x, m }))).sort((a, b) => b.m.length - a.m.length).find(({ m }) => t.includes(` ${m} `))?.x;
  if (!site) return null;
  return new RegExp(`\\b${VERBE}\\b|\\bmandats?\\b`).test(t) ? site : null;
}

// La boîte Gmail nommée (« ma deuxième boîte », « l'autre Gmail ») : { rang } (0 pour la première) ; sinon le compte de la
// personne { email }. `compte` : { rang: la boîte où l'on est, email: l'adresse de connexion à Klocka }.
function compteDit(t, compte = {}) {
  const rang = rangDit(t, compte.rang ?? 0);
  if (rang != null) return { rang };
  // Sans adresse (déjà dans sa propre boîte) : la boîte où l'on est.
  return compte.email ? { email: compte.email } : { rang: compte.rang ?? null };
}
function rangDit(t, ici) {
  const m = t.match(/\b(premiere|deuxieme|seconde|troisieme|quatrieme|autre|1ere|2e|2eme|3e|3eme) (?:boite|gmail|adresse|compte)\b|\b(?:boite|gmail|compte) (?:numero )?(1|2|3|4|un|deux|trois)\b/);
  if (!m) return null;
  const mot = m[1] || m[2];
  if (mot === "autre") return ici === 0 ? 1 : 0;
  const rang = { premiere: 0, "1ere": 0, "1": 0, un: 0, deuxieme: 1, seconde: 1, "2e": 1, "2eme": 1, "2": 1, deux: 1, troisieme: 2, "3e": 2, "3eme": 2, "3": 2, trois: 2, quatrieme: 3, "4": 3 }[mot];
  return rang ?? null;
}

/**
 * Pure : une recherche dans un site (« trouve le mail de Paul », « cherche le bail du KFC dans le Drive », « montre 12 rue
 * de France à Nice sur Maps », « itinéraire vers Antibes »). Rend l'adresse à ouvrir { genre: "site", cle, url, requete },
 * ou null. `compte` : { rang: la boîte Gmail où l'on est, email: l'adresse de la personne }.
 */
export function rechercheDite(texte, compte = {}) {
  const t = normaliser(texte).replace(/^(?:(?:euh|heu|alors|bon|ok|dis|donc|tu peux|vous pouvez|peux tu|je veux|je voudrais|j aimerais) )+/, "");
  const CHERCHE = "(?:cherche|cherches|chercher|cherchez|recherche|trouve|trouves|trouver|trouvez|retrouve|retrouver|retrouvez|montre|montrer|montrez|affiche|afficher|ouvre|ouvrir|ouvrez)(?: moi| nous)?";
  const c = compteDit(t, compte);
  const nettoyer = (r) => r.replace(/^(?:le |la |les |l |du |de la |des )/, "").replace(/ (?:s il te plait|s il vous plait|stp|svp|merci)$/, "").replace(/ (?:dans|sur) (?:ma |la |mon |le )?(?:deuxieme|premiere|troisieme|autre|seconde) (?:boite|gmail|compte)$/, "").trim();
  // Les mails : « trouve le mail de Paul », « cherche les mails sur le KFC », « le dernier mail du notaire ».
  let m = t.match(new RegExp(`^(?:${CHERCHE} (?:le |les |la |un |des |mes |l )?|(?:le |les |mes )(?=dernier))(?:dernier |derniers |derniere )?(?:mails?|e mails?|emails?|courriels?|messages?|echanges?) (?:recus? |envoyes? )?(?:de la part de |de |du |d |des |avec |sur |a propos de |a propos du |concernant |pour |au sujet de |au sujet du |par )(.+)$`));
  if (m && nettoyer(m[1])) return enSite(SITE("gmail"), nettoyer(m[1]), c);
  // « cherche X dans Gmail / dans mes mails », « cherche X dans le Drive », « cherche X sur Maps / Google ».
  m = t.match(new RegExp(`^${CHERCHE} (.+?) (?:dans|sur|avec|en) (?:le |la |les |mes |ma |mon |l )?(gmail|mails|boite mail|boite|drive|google drive|maps|google maps|map|la carte|carte|google)$`));
  if (m) {
    const ou = m[2];
    const cle = /drive/.test(ou) ? "drive" : /map|carte/.test(ou) ? "maps" : ou === "google" ? "google" : "gmail";
    const r = nettoyer(m[1].replace(/^(?:le |la |les |l |un |une |des )?(?:document |documents |fichier |fichiers |adresse |l adresse )?/, ""));
    if (r) return enSite(SITE(cle), r, c);
  }
  // « ouvre Maps à Nice », « Maps 12 rue de France », « ouvre le Drive du KFC ».
  m = t.match(new RegExp(`^(?:${CHERCHE} )?(?:le |la )?(maps|google maps|map|drive|google drive) (?:a |au |sur |pour |de |du |d )?(.+)$`));
  if (m && nettoyer(m[2]) && !/^(?:s il|stp|svp|merci)/.test(m[2])) return enSite(SITE(/drive/.test(m[1]) ? "drive" : "maps"), nettoyer(m[2]), c);
  // L'itinéraire : Maps, chemin vers l'adresse.
  m = t.match(/^(?:(?:donne|montre|calcule|lance|ouvre|fais)(?: moi)? )?(?:l |un )?itineraire (?:vers |pour |jusqu a |a |au |pour aller a )(.+)$/) || t.match(/^(?:comment|emmene moi|amene moi) (?:aller |je vais )?(?:a |au |vers |chez )(.+)$/);
  if (m && nettoyer(m[1])) return { genre: "site", cle: "maps", url: `https://www.google.com/maps/dir/?api=1&destination=${q(nettoyer(m[1]))}`, requete: nettoyer(m[1]) };
  return null;
}

/**
 * Pure : la création d'un dossier (16 déc. 2026, Jules : « on doit pouvoir créer un dossier aussi ») : « crée un dossier pour
 * la boulangerie de Quimper », « nouveau dossier KFC Lyon ». Rend { nom } (vide : la fenêtre s'ouvre, le nom à écrire), ou null.
 */
export function creationDite(texte) {
  const t = normaliser(texte).replace(/^(?:(?:euh|heu|alors|bon|ok|dis|donc|tu peux|vous pouvez|peux tu|je veux|je voudrais|j aimerais|il faut) )+/, "").replace(/ (?:s il te plait|s il vous plait|stp|svp|merci)$/, "");
  const m = t.match(/^(?:(?:cree|crees|creer|creez|fais|faites|lance|lancez|demarre|demarrez|monte|montez|ajoute|ajoutez|commence|commencez)(?: moi| nous)? (?:un |une )?(?:nouveau |nouvelle )?(?:dossier|fiche dossier)|(?:ouvre|ouvrez|ouvrir)(?: moi)? (?:un )?nouveau dossier|(?:un )?nouveau dossier)(?: (?:pour|sur|de|du|d|des|a|au|nomme|appele|qui s appelle|intitule)(?: la| le| les| l)?)?(?: (.+))?$/);
  if (!m) return null;
  const nom = (m[1] || "").trim();
  // Le nom tel qu'il a été dit, majuscules et accents compris (« Boulangerie de Quimper », pas « boulangerie de quimper »).
  const mots = String(texte || "").trim().replace(/[\s.,;!?]+$/, "").replace(/[\s,]*(?:s['’ ]il (?:te|vous) pla[iî]t|stp|svp|merci)$/i, "").split(/\s+/);
  for (let i = 0; nom && i < mots.length; i += 1) {
    const fin = mots.slice(i).join(" ").replace(/^[«"'’(]+|[»"')]+$/g, "").replace(/^[ldLD]['’]/, "");
    if (normaliser(fin) === nom) return { nom: fin.charAt(0).toUpperCase() + fin.slice(1) };
  }
  return { nom: nom && nom.charAt(0).toUpperCase() + nom.slice(1) };
}

/**
 * Pure : une tâche à confier à l'assistant de l'extension, qui lit le mail ouvert (« mets les documents dans le Drive »,
 * « range les pièces dans la data room », « réponds à ce mail », « fais la pré-analyse »). Rend vrai ou faux. Rien ne part
 * sans un « Oui » : l'assistant le demande lui-même.
 */
export function missionDite(texte) {
  const t = normaliser(texte);
  const RANGER = "(?:mets|met|mettez|mettre|range|ranges|rangez|ranger|ajoute|ajoutez|enregistre|enregistrez|verse|versez|depose|deposez|sauvegarde|sauvegardez|classe|classez|telecharge|telechargez|importe|importez|glisse)";
  if (new RegExp(`\\b${RANGER}\\b.*\\b(?:dans|sur|vers|a) (?:le |la |mon |notre )?(?:google drive|drive|data room|dataroom|data rooms|klocka|plateforme)\\b`).test(t)) return true;
  if (/\b(?:reponds|repondez|repondre|redige|redigez|prepare|preparez|ecris|ecrivez)\b.*\b(?:reponse|mail|message|lui|leur|a ce|au mail)\b/.test(t) && /^(?:(?:euh|alors|bon|ok|tu peux|vous pouvez|peux tu) )*(?:reponds|repondez|redige|redigez|prepare|preparez|ecris|ecrivez)\b/.test(t)) return true;
  if (/\b(?:fais|faites|lance|lancez)\b.*\bpre ?analyse\b|^pre ?analyse (?:ce|le|ca)\b/.test(t)) return true;
  return false;
}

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
  // Sans verbe (« le dossier KFC »), seulement un nom court : « le dossier KFC, il faut que je rappelle l'agent » est une remarque.
  if (m && (verbe || m[2].trim().split(" ").length <= 3)) return { genre: m[1], nom: m[2].trim() };
  if (m) return null;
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
 * Rend { aller: { genre, page, params }, dire, sur, long, fin } (sur : s'ouvre sans attendre ; long : silence plus long ;
 * fin : la phrase finie) ; { choix, dire } ; { mission } ; { attendre } ;
 * ou { inconnu, dire }.
 */
export function comprendreCommande(texte, { cibles = [], final = false, compte = {} } = {}) {
  const brut = String(texte || "").trim();
  if (!normaliser(brut)) return final ? { inconnu: true, dire: "Je n'ai rien entendu." } : { attendre: true };
  // Une tâche pour l'assistant de l'extension (le Drive, une réponse) : seulement la phrase finie, elle coûte un appel.
  if (missionDite(brut)) return final ? { mission: { texte: brut }, dire: "Je m'en occupe." } : { attendre: true };
  // Créer un dossier : une écriture, donc la phrase finie (« crée un dossier pour la boulangerie » puis « de Quimper »).
  const creation = creationDite(brut);
  if (creation) {
    if (!final) return { attendre: true };
    return { aller: { genre: "creation", page: "Analyse", params: { creer: creation.nom || " " } }, dire: creation.nom ? `Je crée le dossier « ${creation.nom} ».` : "Dites le nom du dossier.", sur: true };
  }
  // Une recherche dans un site (Gmail, Drive, Maps, Google) : on attend la fin du nom (« Paul » puis « Paul Durand »).
  const recherche = rechercheDite(brut, compte);
  if (recherche) return { aller: recherche, dire: `Je cherche « ${recherche.requete} ».`, sur: false, long: true };
  // Un site hors de Klocka (MyNotary, Gmail, Maps…) : dans le même onglet, après un court silence (« ouvre Maps » puis « à Nice »).
  const site = siteNomme(brut);
  if (site) return { aller: enSite(site, "", compteDit(normaliser(brut), compte)), dire: `J'ouvre ${site.nom}.`, sur: false, long: true };
  // Un champ à modifier : on attend la fin du nombre (« 30 » puis « 30 000 »), comme pour une page.
  const champ = commandeChamp(brut);
  if (champ) return { modifier: champ, dire: `Je mets ${champ.champ} à ${champ.valeur.toLocaleString("fr-FR")}.`, sur: false };
  // « Modifie le loyer », sans valeur : le champ s'ouvre ; le nombre dit ensuite le remplit.
  const ouvrirChamp = commandeSansValeur(brut);
  if (ouvrirChamp) return { modifier: { ...ouvrirChamp, valeur: null }, dire: "", sur: false };
  // Sans nombre (« mets dans la note que le loyer est assujetti »), une fois la phrase finie : Haiku choisit le champ.
  if (final && demandeModification(brut)) return { modifier: { libre: true }, dire: "Je regarde l'écran.", sur: false };
  const page = pageNommee(brut);
  if (page) return { aller: { genre: "page", page: page.cle, params: {} }, dire: `J'ouvre ${page.nom}.`, sur: false };
  const cible = cibleDite(brut);
  if (cible) {
    // « le projet KFC » alors que KFC n'est qu'un dossier : on prend ce qui existe.
    let trouves = ciblesProches(cible.nom, cibles, cible.genre);
    if (!trouves.length && cible.genre) trouves = ciblesProches(cible.nom, cibles, null);
    const candidats = trouves.slice(0, 6).map((c) => ({ genre: c.genre, titre: c.titre }));
    if (trouves.length === 1) {
      const c = trouves[0];
      const aller = c.genre === "dossier"
        ? { genre: "dossier", page: "Analyse", params: { deal_id: c.id } }
        : { genre: "projet", page: "AdminProjets", params: { id: c.id } };
      // Plus d'ouverture au milieu de la phrase (16 déc. 2026, Jules : « il va dans un dossier au pif ») : la phrase finie d'abord.
      return { aller, dire: `J'ouvre ${c.genre === "dossier" ? "le dossier" : "le projet"} ${c.titre}.`, sur: false, fin: true, candidats };
    }
    // Plusieurs : la question, et la réponse suivante choisit (resoudreChoix).
    if (trouves.length > 1 && final) {
      const genres = new Set(trouves.map((c) => c.genre));
      const quoi = genres.size === 1 ? (genres.has("dossier") ? "Quel dossier" : "Quel projet") : "Lequel";
      return { choix: trouves.slice(0, 6), dire: `${quoi} ? Dites le numéro ou un mot de plus.`, candidats };
    }
  }
  if (!final) return { attendre: true };
  return { inconnu: true, dire: `Je n'ai pas compris « ${brut} ». Je sais ouvrir une page, un dossier, un projet ou un site (Gmail, Drive, Maps), chercher un mail, et modifier un champ visible (« modifie le loyer à 30 000 »).` };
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
/** Pure : défaire la dernière écriture (« annule », « remets comme avant ») : la phrase entière, rien d'autre. */
export function demandeAnnulation(texte) {
  const t = normaliser(texte).replace(/^(?:(?:non|euh|bon|ok|alors) )+/, "").replace(/ (?:s il te plait|s il vous plait|stp|svp|merci)$/, "");
  return /^(?:annule|annuler|annulez|annule ca|annule le|annule la|annule tout|annule la derniere action|remets comme avant|remets comme c etait|remettez comme avant|remets l ancienne valeur|reviens en arriere|revenez en arriere|defais|defaire|defaites|retour en arriere|non remets comme avant)$/.test(t);
}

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


// Les verbes d'une modification sans nombre : pas « mais » ici, qui ouvre aussi bien une phrase ordinaire.
const VERBE_MODIF = /^(?:modifie|modifier|modifiez|change|changer|changez|mets|mettez|remplis|remplissez|ecris|ecrivez|corrige|corrigez|indique|indiquez|note|notez|ajoute|ajoutez|coche|cochez|decoche|passe|passez) /;

/** Pure : une phrase qui commence par un verbe de modification (après « euh », « tu peux »…). */
export function demandeModification(texte) {
  return VERBE_MODIF.test(`${normaliser(texte).replace(AVANT, "")} `);
}

/**
 * Pure : le champ le plus probable parmi ceux de l'écran ({ libelle, verrouille }), sans IA (16 déc. 2026, Jules : « je
 * ne veux pas qu'il me pose de questions, je veux qu'il le fasse, le plus vite possible ; pas grave s'il se trompe au
 * départ »). Les champs modifiables seuls ; le libellé qui COMMENCE par le mot dit passe devant (« Loyer initial HC HT »
 * avant « Indexation annuelle du loyer ») ; puis celui qui porte tous les mots, puis celui qui sonne pareil ; à égalité,
 * le plus court. null si rien ne ressemble : Haiku prend le relais.
 */
export function meilleurChamp(nom, brut, champs = []) {
  const notes = candidatsChamp(nom, brut, champs);
  if (!notes.length) return null;
  const exacts = notes.filter((n) => n.exact);
  if (new Set(exacts.map((n) => n.cle)).size === 1) return exacts[0].c;
  // Plusieurs libellés différents aussi proches (« le prix » : Prix FAI, Prix AEM…) : on n'écrit pas au hasard, l'IA tranche.
  const tete = notes.filter((n) => n.classe === notes[0].classe);
  if (new Set(tete.map((n) => n.cle)).size > 1) {
    // Seul de ceux-là à montrer un chiffre : c'est celui qu'on règle (le simulateur à côté d'une case vide).
    const pleins = tete.filter((n) => /\d/.test(String(n.c.valeur || "")));
    return pleins.length === 1 ? pleins[0].c : null;
  }
  return notes[0].c;
}

/** Pure : les champs libres qui ressemblent au nom dit, notés, du meilleur au moins bon ({ c, note, classe, exact, cle }). */
export function candidatsChamp(nom, brut, champs = []) {
  const vides = new Set(["le", "la", "les", "l", "de", "du", "des", "d", "a", "au", "en", "et", "un", "une"]);
  const motsDe = (t) => normaliser(t).split(" ").filter((m) => m && !vides.has(m));
  const proche = (m, d) => d === m || (m.length > 2 && d.startsWith(m)) || (d.length > 3 && m.startsWith(d));
  const mots = motsDe(nom);
  if (!mots.length) return [];
  const libres = champs.filter((c) => !c.verrouille);
  const notes = [];
  for (const c of libres) {
    const dans = motsDe(c.libelle);
    if (!dans.length) continue;
    const tous = mots.every((m) => dans.some((d) => proche(m, d)));
    const debut = proche(mots[0], dans[0]);
    const son = !tous && sonneComme(c.libelle, [nom, brut || nom]);
    if (!tous && !son) continue;
    // Tous les mots du libellé ont été dits : c'est ce champ-là, pas un voisin plus long.
    const exact = tous && dans.every((d) => mots.some((m) => proche(m, d)));
    // Un champ qui montre déjà un chiffre est celui qu'on règle (le simulateur), plutôt qu'une case vide du même nom.
    const note = (debut ? 4 : 0) + (tous ? 2 : 1) - dans.length * 0.05 + (/\d/.test(String(c.valeur || "")) ? 0.3 : 0);
    notes.push({ c, note, classe: (debut ? 2 : 0) + (tous ? 1 : 0), exact, cle: dans.join(" ") });
  }
  return notes.sort((a, b) => b.note - a.note);
}

/** Pure : la famille d'une réponse de comprendreCommande, pour le journal. */
export function familleDe(r) {
  if (!r) return "rien";
  if (r.mission) return "tache";
  if (r.choix) return "choix";
  if (r.modifier) return "champ";
  if (r.aller) return { creation: "creation", site: r.aller.requete ? "recherche" : "site", page: "page", dossier: "dossier", projet: "projet" }[r.aller.genre] || r.aller.genre;
  if (r.attendre) return "attente";
  return "inconnu";
}

// Un verbe franc puis le champ, sans valeur (« modifie le loyer ») : le champ s'ouvre, le nombre dit ensuite le remplit.
const VERBE_OUVRIR_CHAMP = /^(?:modifie|modifier|modifiez|change|changer|changez|mets|met|mettez|corrige|corrigez|remplis|remplissez|indique|indiquez|regle|reglez) (?:moi )?/;

/** Pure : { champ, brut } d'après « modifie le loyer », ou null (une valeur dite passe par commandeChamp). */
export function commandeSansValeur(texte) {
  const t = normaliser(texte).replace(AVANT, "").replace(POLITESSE, "").trim();
  if (!VERBE_OUVRIR_CHAMP.test(`${t} `) || /\d/.test(t)) return null;
  const brut = t.replace(VERBE_OUVRIR_CHAMP, "").trim();
  if (!ARTICLE_CHAMP.test(`${brut} `)) return null;
  const champ = brut.replace(ARTICLE_CHAMP, "").trim();
  if (!champ || champ.split(" ").length > 5) return null;
  return { champ, brut };
}

// Un champ remis à zéro (22 déc. 2026, Jules : « enlève l'incentive Klocka et boum on voit directement ce que ça donne »).
const VERBE_RETRAIT = /^(?:enleve|enlevez|enlever|retire|retirez|retirer|supprime|supprimez|supprimer|vire|virez) (?:moi )?/;

/** Pure : { champ, brut } d'après « enlève l'incentive Klocka », sans nombre ; null sinon. Le champ passe à 0. */
export function commandeRetrait(texte) {
  const t = normaliser(texte).replace(AVANT, "").replace(POLITESSE, "").trim();
  if (!VERBE_RETRAIT.test(`${t} `) || /\d/.test(t)) return null;
  const brut = t.replace(VERBE_RETRAIT, "").trim();
  if (!ARTICLE_CHAMP.test(`${brut} `)) return null;
  const champ = brut.replace(ARTICLE_CHAMP, "").trim();
  if (!champ || champ.split(" ").length > 5) return null;
  return { champ, brut };
}

/** Pure : un nombre dit seul (« 50 000 € », « à 4,5 % »), pour le champ qu'on vient d'ouvrir ; null sinon. */
export function nombreSeul(texte) {
  const m = String(texte || "").trim().replace(/[.!?…]+$/, "").match(/^(?:(?:à|a|euh|alors|mets|met|mais)\s+)?(-?\d[\d\s  .,]*)\s*(k€|k|mille|millions?|m€|€|euros?|%|pour\s?cents?|ans?|mois)?$/i);
  return m ? nombreDit(m[1], m[2]) : null;
}

// --- L'aiguillage (16 déc. 2026, Jules : « le code garde les ordres évidents, Haiku comprend le reste ») -----------------
// Le code agit seul uniquement si TOUTE la phrase est expliquée : un verbe d'ordre en tête, une cible au nom exact et
// unique, une valeur en chiffres si besoin. Aucune ressemblance au son pour écrire. Sinon, Haiku, si la phrase contient
// un verbe d'action, le nom d'un champ, d'une page ou d'un dossier, ou si elle suit une action de moins de 10 s ; le reste
// est ignoré, sans réponse à l'écran.

const ORDRE_EN_TETE = new RegExp(`^(?:${VERBE}|modifie|modifier|modifiez|change|changer|changez|mets|met|mettez|mettre|corrige|corrigez|remplis|remplissez|indique|indiquez|regle|reglez|cree|crees|creer|creez|fais|faites|range|rangez|reponds|repondez|redige|redigez|prepare|preparez|ecris|ecrivez|nouveau dossier|itineraire)\\b`);
const VERBES_ACTION = /\b(?:ouvre|ouvres|ouvrir|ouvrez|va|vas|aller|allez|montre|montrez|affiche|affichez|cherche|cherchez|chercher|trouve|trouvez|retrouve|lance|lancez|mets|met|mettez|mettre|modifie|modifier|modifiez|change|changer|changez|corrige|corrigez|remplis|indique|regle|reglez|passe|passez|remets|remettez|annule|annuler|annulez|enleve|enlevez|supprime|ajoute|ajoutez|baisse|baissez|augmente|augmentez|monte|descends|calcule|calculez|prepare|preparez|redige|redigez|cree|creez|creer|fais|faites|ecris|ecrivez|note|notez|range|rangez|envoie|reponds|repondez|remplace|remplacez|double|divise)\b/;
const VIDES_NOMS = new Set([...MOTS_VIDES, "pour", "avec", "dans", "chez", "est", "sont", "the"]);
const motsExacts = (t) => normaliser(t).split(" ").filter((m) => m.length > 1 && !VIDES_NOMS.has(m)).map((m) => m.replace(/s$/, ""));

/** Pure : la phrase commence par un ordre (après « euh », « tu peux »…), pas par un récit (« Maxime m'a dit d'ouvrir… »). */
export function commenceParOrdre(texte) {
  return ORDRE_EN_TETE.test(normaliser(texte).replace(AVANT, ""));
}

/** Pure : les cibles dont le titre contient exactement chacun des mots dits (sans ressemblance ni début de mot). */
export function ciblesExactes(nom, cibles = [], genre = null) {
  const mots = motsExacts(nom);
  if (!mots.length) return [];
  return cibles.filter((c) => (!genre || c.genre === genre) && mots.every((m) => motsExacts(c.titre).includes(m)));
}

/**
 * Pure : le champ dont le libellé commence par le premier mot dit et contient tous les autres, exactement, s'il est seul
 * (« le loyer » → « Loyer annuel HT HC » ; « le prix » devant trois prix → aucun). Verrouillés compris : l'exécuteur dira
 * pourquoi il n'écrit pas.
 */
export function champExact(nom, champs = []) {
  const mots = motsExacts(nom);
  if (!mots.length) return null;
  const tels = champs.filter((c) => { const l = motsExacts(c.libelle); return l[0] === mots[0] && mots.every((m) => l.includes(m)); });
  const pareils = tels.filter((c) => motsExacts(c.libelle).length === mots.length);
  if (pareils.length === 1) return pareils[0];
  return tels.length === 1 ? tels[0] : null;
}

/** Pure : un site seul après le verbe (« ouvre Gmail », « va sur Maps », « ouvre un mandat sur MyNotary »). */
function siteSeul(texte) {
  const { verbe, t } = lire(texte);
  if (!verbe) return null;
  const nom = t.replace(/^(?:un |le )?mandats? (?:sur |dans )?/, "").replace(/^(?:le |la |les |l |mon |ma |mes )/, "");
  return SITES_VOCAUX.find((x) => x.mots.includes(nom) || x.mots.includes(t)) || null;
}

/**
 * Pure : qui traite la phrase finie. Rend { code: [actions], famille, candidats? } (le code agit seul), { ouvrirChamp: champ }
 * (« modifie le loyer » : le champ s'ouvre et attend son nombre), { haiku: raison } ou { ignorer: true }.
 * ctx : { cibles, champs, compte, depuisAction (ms depuis la dernière action, ou null) }.
 */
export function aiguiller(phrase, { cibles = [], champs = [], compte = {}, depuisAction = null } = {}) {
  const brut = String(phrase || "").trim();
  const t = normaliser(brut);
  if (!t) return { ignorer: true };
  if (demandeAnnulation(brut)) return { code: [{ type: "annuler" }], famille: "annuler" };
  // « Enlève l'incentive Klocka » : un champ de l'écran, au nom exact et seul, remis à zéro ; sinon la suite (Haiku).
  const retrait = commandeRetrait(brut);
  if (retrait) {
    const c = champExact(retrait.champ, champs);
    if (c) return { code: [{ type: "modifier_champ", id: c.id, valeur: 0 }], famille: "champ" };
  }
  if (commenceParOrdre(brut)) {
    // Une tâche pour l'assistant (le Drive, une réponse) et la création d'un dossier : leurs phrases ont une forme fixe.
    if (missionDite(brut)) return { code: [{ type: "confier_a_l_assistant", texte: brut }], famille: "tache" };
    const creation = creationDite(brut);
    if (creation) return { code: [{ type: "ouvrir_page", page: "Analyse", params: { creer: creation.nom || " " } }], famille: "creation" };
    const recherche = rechercheDite(brut, compte);
    if (recherche) return { code: [{ type: "rechercher", site: recherche.cle, requete: recherche.requete || "" }], famille: "recherche" };
    const site = siteSeul(brut);
    if (site) return { code: [{ type: "rechercher", site: site.cle, requete: "" }], famille: "site" };
    const page = pageNommee(brut);
    if (page) return { code: [{ type: "ouvrir_page", page: page.cle, params: {} }], famille: "page" };
    // Un champ, un verbe franc et une valeur en chiffres ; le nom du champ, exact et seul, sans reste (« 13 000, non »).
    const champ = commandeChamp(brut);
    if (champ?.verbe) {
      const c = champExact(champ.champ, champs);
      if (c) return { code: [{ type: "modifier_champ", id: c.id, valeur: champ.valeur }], famille: "champ" };
    }
    const sansValeur = commandeSansValeur(brut);
    if (sansValeur) {
      const c = champExact(sansValeur.champ, champs);
      if (c && !c.verrouille) return { ouvrirChamp: c, famille: "champ" };
    }
    // Un dossier ou un projet au nom exact et seul : tous les mots dits sont dans son titre, et lui seul les a.
    const cible = cibleDite(brut);
    if (cible) {
      let tels = ciblesExactes(cible.nom, cibles, cible.genre);
      if (!tels.length && cible.genre) tels = ciblesExactes(cible.nom, cibles, null);
      if (tels.length === 1) return { code: [{ type: tels[0].genre === "dossier" ? "ouvrir_dossier" : "ouvrir_projet", id: tels[0].id }], famille: tels[0].genre, candidats: tels.map((c) => ({ genre: c.genre, titre: c.titre })) };
    }
  }
  // Pas expliquée en entier : Haiku, si elle parle d'agir ou de ce qui est à l'écran.
  if (VERBES_ACTION.test(t)) return { haiku: "verbe d'action" };
  // La forme d'un réglage (« mais la porte à 80 000 » : « mets l'apport » mal entendu) : un champ et une valeur.
  if (commandeChamp(brut)) return { haiku: "une valeur pour un champ" };
  const mots = new Set(t.split(" "));
  const dit = (m) => m.length > 3 && mots.has(m);
  if (champs.some((c) => normaliser(c.libelle).split(" ").some(dit))) return { haiku: "nom d'un champ" };
  if (PAGES_VOCALES.some((p) => p.mots.some((m) => (m.includes(" ") ? ` ${t} `.includes(` ${m} `) : mots.has(m))))) return { haiku: "nom d'une page" };
  if (cibles.some((c) => motsUtiles(c.titre).some((m) => m.length > 2 && mots.has(m)))) return { haiku: "nom d'un dossier" };
  if (depuisAction !== null && depuisAction < 10000) return { haiku: "suit une action" };
  return { ignorer: true };
}

// Les mots d'un nombre dit en lettres : une phrase qui finit par l'un d'eux continue peut-être (« douze mille… cinq cents »).
const MOTS_NOMBRE = new Set(["zero", "un", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize", "vingt", "vingts", "trente", "quarante", "cinquante", "soixante", "cent", "cents", "mille", "million", "millions", "virgule", "et"]);
/** Pure : la phrase finit par un nombre en lettres (« mets le loyer à douze mille »). */
export function finitParNombreEnLettres(texte) {
  const mots = normaliser(texte).split(" ").filter(Boolean);
  if (mots.length < 2) return false;
  const dernier = mots[mots.length - 1];
  // « un », « une », « et » seuls sont des articles : ils ne comptent qu'après un autre mot de nombre.
  const avant = mots[mots.length - 2];
  if (dernier === "un" || dernier === "une") return MOTS_NOMBRE.has(avant) && avant !== "un" && avant !== "une";
  if (dernier === "et") return MOTS_NOMBRE.has(avant) && !["un", "une", "et"].includes(avant);
  return MOTS_NOMBRE.has(dernier);
}

/** Pure : le champ choisi parmi ceux surlignés (« le loyer », « le deuxième »), { annule: true }, ou null. */
export function choixDuChamp(texte, champs = []) {
  const liste = champs.map((c) => ({ ...c, titre: c.libelle }));
  const exact = champExact(texte.replace(/^\s*(?:dans |sur )?/i, ""), champs);
  if (exact) return exact;
  return resoudreChoix(texte, liste);
}

// --- Les nombres dits (16 déc. 2026, Jules : « le nombre écrit doit avoir été dit dans la phrase, en chiffres ou en
// lettres ; sinon, n'écris rien ») : vérifié par le serveur (server/voix-comprendre.js) et par l'exécuteur.
const UNITES_LETTRES = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };

/** Pure : les nombres dits en lettres (« douze mille cinq cents » → 12500, « trois virgule huit » → 3.8). */
function nombresEnLettres(texte) {
  const mots = normaliser(texte).replace(/-/g, " ").split(" ").filter(Boolean);
  const trouves = [];
  let total = 0; let courant = 0; let dedans = false; let decimales = null; let precedent = "";
  const finir = () => {
    if (dedans) {
      const entier = total + courant;
      trouves.push(decimales ? Number(`${entier}.${decimales}`) : entier);
    }
    total = 0; courant = 0; dedans = false; decimales = null;
  };
  for (const m of mots) {
    if (decimales !== null && m in UNITES_LETTRES) { decimales += String(UNITES_LETTRES[m]); precedent = m; continue; }
    if (m in UNITES_LETTRES) {
      // « quatre vingt » : 80 ; sinon les mots s'ajoutent (« soixante dix » = 70, « vingt cinq » = 25).
      if ((m === "vingt" || m === "vingts") && precedent === "quatre") courant += 76;
      else courant += UNITES_LETTRES[m];
      dedans = true;
    } else if (m === "cent" || m === "cents") {
      // « deux pour cent » : « cent » derrière « pour » est l'unité, pas un nombre.
      if (precedent === "pour") { precedent = m; continue; }
      courant = (courant || 1) * 100; dedans = true;
    } else if (m === "mille") { total += (courant || 1) * 1000; courant = 0; dedans = true;
    } else if (m === "million" || m === "millions") { total += (courant || 1) * 1e6; courant = 0; dedans = true;
    } else if (m === "virgule" && dedans) { decimales = "";
    } else if (m === "et" && dedans) { /* « vingt et un » */
    } else finir();
    precedent = m;
  }
  finir();
  return trouves;
}

/** Pure : tous les nombres dits dans la phrase, en chiffres (« 12 500 », « 3,8 », « 50 k ») ou en lettres. */
export function nombresDits(texte) {
  const t = String(texte || "");
  const trouves = [];
  for (const m of t.matchAll(/-?\d[\d\s\u00a0\u202f.,]*\s*(k€|k|mille|millions?|m€)?/gi)) {
    const brut = m[0].replace(/(k€|k|mille|millions?|m€)$/i, "").trim().replace(/[.,]$/, "");
    const n = nombreDit(brut, m[1] || "");
    if (n !== null) trouves.push(n);
    // Chaque groupe seul aussi (« 13 000, non, 14 000 », « le 3 12 500 ») : on ne refuse pas un nombre bien dit.
    for (const g of brut.split(/[\s\u00a0\u202f]+/)) { const x = nombreDit(g, ""); if (x !== null) trouves.push(x); }
  }
  return [...new Set([...trouves, ...nombresEnLettres(t)])];
}

/** Pure : ce nombre a bien été dit dans la phrase. */
export function nombreBienDit(valeur, phrase) {
  if (typeof valeur !== "number" || !Number.isFinite(valeur)) return false;
  return nombresDits(phrase).some((n) => Math.abs(n - valeur) < 1e-6);
}

// --- Le double verrou des écritures de Haiku (16 déc. 2026, Jules : « À 400 000 le prix est correct » écrivait le prix).
// Haiku doit voir un ordre ET la phrase doit avoir la forme d'un ordre d'écriture ; sinon l'écran propose sans écrire.
const VERBE_CHANGEMENT = /^(?:mets|mettez|met|remets|remettez|passe|passez|change|changez|baisse|baissez|monte|montez|augmente|augmentez|diminue|diminuez|reduis|reduisez|corrige|corrigez|remplace|remplacez|modifie|modifiez|fixe|fixez|ajuste|ajustez|remplis|remplissez|indique|indiquez|ecris|ecrivez)\b/;
const LIANTS = new Set(["maintenant", "en fait", "du coup"]);
const UNITE_FIN = /\s*(?:€|euros?|k€|k|%|pour cent|ans?|mois)$/;

/** Pure : le reste n'est qu'un nombre (en chiffres ou en lettres), avec son unité éventuelle. */
function nombreSeulDit(reste) {
  const r = reste.replace(UNITE_FIN, "").trim();
  if (!r) return false;
  if (/^-?\d[\d\s.,]*$/.test(r)) return true;
  return r.split(" ").every((m) => m in UNITES_LETTRES || ["cent", "cents", "mille", "million", "millions", "et", "virgule"].includes(m));
}

/**
 * Pure : la phrase a la forme d'un ordre d'écriture : un verbe de changement à l'impératif en tête d'une proposition
 * (« mets… », « ouvre Antibes et mets… »), ou « [champ] est de / est à / c'est [nombre] », avec seulement « maintenant »,
 * « en fait » ou « du coup » autour ; [champ] : les mots d'un libellé visible, rien d'autre.
 */
export function ecritureDirecte(phrase, champs = []) {
  const t = normaliser(phrase);
  if (!t) return false;
  // Chaque proposition (« ouvre Antibes et mets le loyer à 13 000 ») ; une négation juste avant le verbe l'annule.
  for (const p of t.split(/\s*(?:,|;|\bet\b|\bpuis\b|\bensuite\b)\s*/)) {
    const q = p.replace(AVANT, "");
    if (VERBE_CHANGEMENT.test(q)) return true;
  }
  // « le loyer est de 12 500 », « le loyer c'est 11 500 maintenant », « en fait le loyer est à 12 000 ».
  let s = t;
  for (let i = 0; i < 3; i += 1) {
    for (const l of LIANTS) { s = s.replace(new RegExp(`^${l} `), "").replace(new RegExp(` ${l}$`), ""); }
  }
  const m = s.match(/^(?:le |la |les |l |mon |ma |notre )?([a-z ]{2,40}?) (?:est de|est a|est a hauteur de|c est|ca fait|fait) (.+)$/);
  if (!m || /\b(?:si|un|une|pas|plus|trop|ne|n)\b/.test(m[1])) return false;
  // [champ] : rien que le nom d'un champ visible (« Paul pense que le loyer » n'en est pas un).
  const mots = motsExacts(m[1]);
  if (!mots.length || !champs.some((c) => mots.every((x) => motsExacts(c.libelle).includes(x)))) return false;
  return nombreSeulDit(m[2]);
}

/** Pure : « oui », « ok », « vas-y » : la proposition affichée est acceptée. */
export function accordDit(texte) {
  return /^(?:oui|ok|okay|d accord|vas y|allez y|valide|c est bon|oui vas y|oui oui|parfait|applique)$/.test(normaliser(texte).replace(/^(?:euh |bon |alors )+/, ""));
}

/**
 * Pure : les champs entre lesquels le mot dit ne tranche pas (16 déc. 2026, Jules : n° 5, « le prix » devant trois prix,
 * Haiku en choisissait un). Les mots dits qui sont dans le libellé du champ choisi désignent les champs qui les ont tous ;
 * ceux dont le libellé commence par un de ces mots passent devant. Plus d'un : rend la liste ; sinon null. Rien de dit du
 * libellé (« la porte » pour « l'apport ») : null, Haiku a jugé.
 */
export function champsAmbigus(phrase, champ, champs = []) {
  if (!champ) return null;
  const dits = new Set(motsExacts(phrase));
  const W = motsExacts(champ.libelle).filter((m) => dits.has(m));
  if (!W.length) return null;
  const tels = champs.filter((c) => !c.verrouille && W.every((m) => motsExacts(c.libelle).includes(m)));
  const devant = tels.filter((c) => W.includes(motsExacts(c.libelle)[0]));
  const liste = devant.length ? devant : tels;
  return liste.length > 1 && liste.some((c) => c.id === champ.id) ? liste : null;
}

// --- Négation et bon dossier (16 déc. 2026, Jules : « N'ouvre pas Antibes » ouvrait Antibes une fois sur trois) ---------
const VERBE_ORDRE_MOT = new RegExp(`^(?:${VERBES_ACTION.source.replace(/^\\b\(\?:/, "").replace(/\)\\b$/, "")})$`);
/** Pure : le verbe de l'ordre est nié (« n'ouvre pas », « ne mets surtout pas », « ouvre pas »). */
export function ordreNie(phrase) {
  const mots = normaliser(phrase).split(" ").filter(Boolean);
  const i = mots.findIndex((m) => VERBE_ORDRE_MOT.test(m));
  if (i < 0) return false;
  return mots.slice(Math.max(0, i - 3), i).some((m) => m === "ne" || m === "n") || ["pas", "jamais", "surtout"].includes(mots[i + 1]);
}

// Les mots en capitale qui ne sont pas des noms de dossier : sigles et outils.
const NOMS_OUTILS = new Set(["klocka", "gmail", "drive", "google", "maps", "whatsapp", "yousign", "mynotary", "chat", "agenda", "fai", "ht", "hc", "aem", "loi", "tva", "dpe", "ok", "oui", "non"]);
/**
 * Pure : le dossier ou projet que la phrase nomme, s'il n'est pas celui qui est ouvert. Rend null (aucun autre nom, ou le
 * dossier ouvert), { autre: cible } (un seul autre, connu), { ambigu: [cibles] } ou { inconnu: mot } (un nom propre dit
 * que ne porte aucun dossier ni projet : « le loyer de Toulouse »).
 */
export function dossierNomme(phrase, { cibles = [], ouvert = null, champs = [] } = {}) {
  const brut = String(phrase || "").trim();
  const mots = new Set(normaliser(brut).split(" ").filter((m) => m.length > 2 && !MOTS_VIDES.has(m)));
  const nommes = cibles.filter((c) => motsUtiles(c.titre).some((m) => m.length > 2 && mots.has(m)));
  const autres = nommes.filter((c) => c.id !== ouvert);
  // Un mot qui désigne aussi le dossier ouvert ne vise pas ailleurs (« le loyer du KFC » depuis KFC Lyon).
  const titreOuvert = new Set(motsUtiles(cibles.find((c) => c.id === ouvert)?.titre || ""));
  const vraisAutres = autres.filter((c) => motsUtiles(c.titre).some((m) => m.length > 2 && mots.has(m) && !titreOuvert.has(m)));
  if (vraisAutres.length === 1) return { autre: vraisAutres[0] };
  if (vraisAutres.length > 1) return { ambigu: vraisAutres };
  // Un nom propre (capitale hors début de phrase) que ne porte aucun dossier, ni un libellé, ni un outil : inconnu.
  const libelles = new Set(champs.flatMap((c) => normaliser(c.libelle).split(" ")));
  const titres = new Set(cibles.flatMap((c) => motsUtiles(c.titre)));
  const jetons = brut.split(/[\s,;:.!?]+/).filter(Boolean);
  for (let i = 1; i < jetons.length; i += 1) {
    if (!/^\p{Lu}/u.test(jetons[i])) continue;
    const n = normaliser(jetons[i]).replace(/^(?:l|d) /, "");
    if (!n || n.length < 3 || NOMS_OUTILS.has(n) || libelles.has(n) || titres.has(n)) continue;
    // Un prénom suivi d'un verbe (« Paul pense ») n'est pas un lieu : seuls comptent les noms derrière de, du, pour, à, chez, dans.
    if (!/^(?:de|du|des|pour|a|à|chez|dans|sur|d)$/i.test(jetons[i - 1].replace(/^d'$/i, "d"))) continue;
    return { inconnu: jetons[i] };
  }
  return null;
}
