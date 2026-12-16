// Le catalogue des actions de la voix et leur seul exécuteur (16 déc. 2026, Jules : « toute action passe par un seul
// exécuteur ; modifier_champ garde l'ancienne valeur et vérifie les bornes ; après une écriture, « Loyer : 12 000 € →
// 12 500 € · Annuler » »). Le code et Haiku rendent les mêmes actions ; ici seulement elles touchent l'écran.
//   ouvrir_dossier { id }   ouvrir_projet { id }   ouvrir_page { page, params? }
//   modifier_champ { id, valeur, dit }   rechercher { site, requete }   confier_a_l_assistant { texte }   annuler {}
// env : cibles(), compte(), champs(), ouvrir(aller), ecrire(champ, valeur), confier(texte)
import { PAGES_VOCALES, adresseSite, nombreBienDit } from "./commande-vocale.js";

export const CATALOGUE = ["ouvrir_dossier", "ouvrir_projet", "ouvrir_page", "modifier_champ", "rechercher", "confier_a_l_assistant", "annuler"];
// Les pages qu'une action peut ouvrir : celles du menu, plus la création d'un dossier (Analyse avec ?creer=).
export const PAGES_ACTIONS = PAGES_VOCALES.map((p) => p.cle);

/** Pure : le nombre que montre un champ (« 12 000 € » → 12000, « 1,5 % » → 1.5), ou null. */
export function valeurNumerique(texte) {
  if (typeof texte === "number") return Number.isFinite(texte) ? texte : null;
  const m = String(texte ?? "").replace(/[\s  ]/g, "").match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : null;
}

/** Pure : la valeur montrée avec son unité (« 12 500 € », « 1,5 % », « 20 ans »). */
export function montrerValeur(v, unite = "") {
  if (v === null || v === undefined || v === "") return "vide";
  const n = typeof v === "number" ? v : valeurNumerique(v);
  if (n === null || typeof v === "string" && !/^\s*-?[\d\s  .,]+\s*(?:€|%|ans?|mois|m²|m2)?\s*$/.test(v)) return String(v).trim();
  const u = unite || (typeof v === "string" ? (v.match(/(€|%|ans?|mois|m²)/) || [])[1] || "" : "");
  return `${n.toLocaleString("fr-FR")}${u ? (u === "€" || u === "%" ? ` ${u}` : ` ${u}`) : ""}`;
}

// L'unité du champ : celle que le pilote a lue, sinon celle de la valeur affichée.
const uniteDuChamp = (champ) => champ?.unite || (String(champ?.valeur || "").match(/(€|%|ans?|mois)/) || [])[1] || "";

/** Pure : la valeur refusée pour ce champ, avec la raison, ou null si elle passe (vérifiée ici et dans server/voix-comprendre.js). */
export function horsBornes(champ, valeur) {
  if (typeof valeur !== "number") return null; // un texte (une note) passe tel quel
  if (!Number.isFinite(valeur)) return "ce n'est pas un nombre";
  const unite = uniteDuChamp(champ);
  if (unite === "%" && Math.abs(valeur) > 100) return `${valeur} % n'est pas un pourcentage possible`;
  if (/^ans?$/.test(unite) && (valeur < 0 || valeur > 99)) return `${valeur} ans n'est pas une durée possible`;
  if (unite === "mois" && (valeur < 0 || valeur > 1200)) return `${valeur} mois n'est pas une durée possible`;
  if (unite === "€" && valeur < 0) return "un montant ne peut pas être négatif";
  return null;
}

/**
 * Pure : la valeur refusée pour ce champ, ou null (16 déc. 2026, Jules : « dans le code, pas dans les consignes »).
 * Un champ en €, %, ans ou mois n'accepte qu'un nombre ; un nombre écrit doit avoir été dit dans la phrase `dit`, en
 * chiffres ou en lettres ; puis les bornes. Le même contrôle au serveur (server/voix-comprendre.js) et ici.
 */
export function valeurRefusee(champ, valeur, dit) {
  const numerique = /^(?:€|%|ans?|mois)$/.test(uniteDuChamp(champ));
  if (numerique && typeof valeur !== "number") return "ce champ n'accepte qu'un nombre";
  if (typeof valeur === "number" && !nombreBienDit(valeur, dit)) return `${valeur} n'a pas été dit`;
  return horsBornes(champ, valeur);
}

/**
 * L'exécuteur : chaque action, vérifiée, faite, gardée. Rend { ok, texte, annulable?, fait } ou { ok: false, texte }.
 * Les écritures vont sur une pile : « annuler » remet la dernière valeur d'avant.
 */
/** Pure : le texte d'une écriture, « Loyer annuel HT HC : 12 000 € → 12 500 € ». */
export function texteEcriture(champ, valeur) {
  return `${champ.libelle} : ${montrerValeur(champ.valeur ?? "", champ.unite)} → ${montrerValeur(valeur, champ.unite)}`;
}

export function creerExecuteur(env) {
  const pile = []; // { id, libelle, unite, avant, apres }
  const historique = []; // les dernières actions faites : { type, resume, a }
  const garder = (type, resume) => { historique.push({ type, resume, a: Date.now() }); if (historique.length > 20) historique.shift(); };
  const cible = (genre, id) => env.cibles().find((c) => c.genre === genre && c.id === id);

  async function executer(action) {
    const type = action?.type;
    if (!CATALOGUE.includes(type)) return { ok: false, texte: `Action inconnue : ${type}` };
    if (type === "ouvrir_dossier" || type === "ouvrir_projet") {
      const genre = type === "ouvrir_dossier" ? "dossier" : "projet";
      const c = cible(genre, action.id);
      if (!c) return { ok: false, texte: `Je ne trouve pas ce ${genre}.` };
      env.ouvrir(genre === "dossier" ? { genre, page: "Analyse", params: { deal_id: c.id } } : { genre, page: "AdminProjets", params: { id: c.id } });
      garder(type, `${genre} ${c.titre}`);
      return { ok: true, texte: `J'ouvre le ${genre} ${c.titre}.`, fait: `ouvre ${genre} ${c.titre}` };
    }
    if (type === "ouvrir_page") {
      if (!PAGES_ACTIONS.includes(action.page) && !(action.page === "Analyse" && action.params?.creer !== undefined)) return { ok: false, texte: `Page inconnue : ${action.page}` };
      env.ouvrir({ genre: action.params?.creer !== undefined ? "creation" : "page", page: action.page, params: action.params || {} });
      const nom = PAGES_VOCALES.find((p) => p.cle === action.page)?.nom || action.page;
      garder(type, nom);
      return { ok: true, texte: action.params?.creer?.trim() ? `Je crée le dossier « ${action.params.creer.trim()} ».` : `J'ouvre ${nom}.`, fait: `ouvre page ${action.page}${action.params && Object.keys(action.params).length ? ` ${JSON.stringify(action.params)}` : ""}` };
    }
    if (type === "rechercher") {
      const aller = adresseSite(action.site, String(action.requete || "").trim(), env.compte());
      if (!aller) return { ok: false, texte: `Site inconnu : ${action.site}` };
      env.ouvrir(aller);
      garder(type, `${action.site}${action.requete ? ` « ${action.requete} »` : ""}`);
      return { ok: true, texte: action.requete ? `Je cherche « ${action.requete} ».` : "J'ouvre.", fait: `ouvre ${aller.url}` };
    }
    if (type === "confier_a_l_assistant") {
      const r = await env.confier(String(action.texte || ""));
      garder(type, String(action.texte || "").slice(0, 80));
      return { ok: !!r?.ok, texte: r?.texte || "", fait: `tâche : ${r?.fait || "confiée"}` };
    }
    if (type === "modifier_champ") {
      const champ = env.champs().find((c) => c.id === action.id);
      if (!champ) return { ok: false, texte: "Ce champ n'est plus à l'écran." };
      if (champ.verrouille) return { ok: false, texte: `« ${champ.libelle} » est verrouillé ici : il vient du projet, modifiez-le dans le projet.` };
      const refus = valeurRefusee(champ, action.valeur, action.dit);
      if (refus) return { ok: false, texte: `Je n'écris pas : ${refus}.` };
      const avant = champ.valeur ?? "";
      // La valeur déjà affichée : rien n'est écrit (16 déc. 2026, Jules, n° 33).
      if (typeof action.valeur === "number" && valeurNumerique(avant) === action.valeur) {
        return { ok: true, texte: `${champ.libelle} : déjà ${montrerValeur(avant, champ.unite)}`, fait: `déjà ${champ.libelle} : ${avant}` };
      }
      await env.ecrire(champ, action.valeur);
      pile.push({ id: champ.id, libelle: champ.libelle, unite: champ.unite || "", avant, apres: action.valeur });
      garder(type, `${champ.libelle} : ${montrerValeur(avant, champ.unite)} → ${montrerValeur(action.valeur, champ.unite)}`);
      return { ok: true, annulable: true, texte: `${champ.libelle} : ${montrerValeur(avant, champ.unite)} → ${montrerValeur(action.valeur, champ.unite)}`, fait: `écrit ${champ.libelle} : ${avant} → ${action.valeur}`, champ: { libelle: champ.libelle, avant, apres: action.valeur } };
    }
    // annuler : la dernière écriture, remise à sa valeur d'avant.
    const derniere = pile.pop();
    if (!derniere) return { ok: false, texte: "Rien à annuler." };
    const champ = env.champs().find((c) => c.id === derniere.id);
    if (!champ) return { ok: false, texte: `« ${derniere.libelle} » n'est plus à l'écran : rien n'a été remis.` };
    const avant = valeurNumerique(derniere.avant);
    const remise = avant === null ? String(derniere.avant) : avant;
    await env.ecrire(champ, remise);
    garder(type, `${derniere.libelle} remis à ${montrerValeur(derniere.avant, derniere.unite)}`);
    return { ok: true, texte: `${derniere.libelle} : ${montrerValeur(derniere.apres, derniere.unite)} → ${montrerValeur(derniere.avant, derniere.unite)} (annulé)`, fait: `écrit ${derniere.libelle} : ${derniere.apres} → ${remise} (annulé)`, champ: { libelle: derniere.libelle, avant: derniere.apres, apres: remise } };
  }

  return {
    executer,
    /** Les 5 dernières actions, pour Haiku et pour savoir si une phrase suit une action. */
    dernieres: (n = 5) => historique.slice(-n),
    get peutAnnuler() { return pile.length > 0; },
  };
}
