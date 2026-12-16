// Modifier un champ visible à la voix (16 déc. 2026, Jules : « modifie le loyer, ça va dans le simulateur, hop, ça
// modifie le loyer »). Sans IA : le champ se trouve par son libellé à l'écran (« Loyer initial HC HT » pour « loyer »),
// puis le pilote clique et écrit comme une personne. Vaut pour le simulateur, le projet, les paramètres avancés : tout
// ce qui montre un libellé et un champ à côté.
import { normaliser, sonneComme } from "@/lib/commande-vocale";
import { visible } from "@/lib/pilote-gestes";

const VIDES = new Set(["le", "la", "les", "l", "de", "du", "des", "d", "a", "au", "en", "et", "un", "une"]);
const motsDe = (t) => normaliser(t).split(" ").filter((m) => m && !VIDES.has(m));
const proche = (m, d) => d === m || (m.length > 2 && d.startsWith(m)) || (d.length > 3 && m.startsWith(d));

const EDITABLES = [
  ["input", 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea'],
  ["bouton", 'button[aria-label="Cliquer pour modifier"], button[title="Cliquer pour modifier"], [data-editable], [role="button"][title*="odifier"]'],
  ["editable", '[contenteditable="true"]'],
  ["curseur", "input[type=range]"],
];

/** Ce qui se modifie près d'un libellé : on remonte de quelques parents jusqu'à en trouver un, pas une page entière. */
function editableProche(libelle) {
  let p = libelle.parentElement;
  for (let i = 0; p && i < 5; i += 1, p = p.parentElement) {
    for (const [genre, sel] of EDITABLES) {
      const tous = [...p.querySelectorAll(sel)].filter((el) => visible(el) && !el.closest("[data-voix]"));
      if (tous.length > 3) return null; // un bloc avec plusieurs champs : ce libellé n'est pas celui d'un seul champ
      if (tous.length) return { genre, el: tous[0], bloc: p };
    }
  }
  return null;
}

/** Le curseur de la même ligne (un parent au plus au-dessus du bloc, et seul) est désactivé. */
function curseurVerrouille(bloc) {
  for (let p = bloc, i = 0; p && i < 2; i += 1, p = p.parentElement) {
    const curseurs = p.querySelectorAll("input[type=range]");
    if (curseurs.length === 1) return curseurs[0].disabled;
    if (curseurs.length > 1) return false;
  }
  return false;
}

/**
 * Le champ que nomme la phrase (« loyer », « durée du crédit »), parmi ce qui est affiché : { libelle, genre, el, bloc }
 * ou null. Le libellé doit porter tous les mots dits ; le plus court l'emporte (« Loyer » avant « Loyer net moyen »).
 */
export function trouverChamp(nom, brut = nom) {
  if (typeof document === "undefined") return null;
  // Le mot de tête est peut-être un verbe mal entendu (« mé le loyer ») : on réessaie sans lui, deux fois au plus.
  const essais = [nom];
  const mots0 = normaliser(nom).split(" ");
  for (let i = 1; i <= 2 && i < mots0.length; i += 1) essais.push(mots0.slice(i).join(" "));
  for (const essai of essais) {
    const t = chercher(essai, essai === nom ? [nom, brut] : [essai]);
    if (t) return t;
  }
  return null;
}

function chercher(nom, dits) {
  const mots = motsDe(nom);
  if (!mots.length) return null;
  const libelles = [];
  for (const el of document.querySelectorAll("label, span, p, div, dt, dd, th, td, h3, h4, legend, strong")) {
    if (el.children.length > 2 || el.closest("[data-voix], [aria-hidden=true], .k-pilote")) continue;
    const texte = (el.textContent || "").trim();
    if (texte.length < 2 || texte.length > 60) continue;
    libelles.push({ el, texte, dans: motsDe(texte) });
  }
  // D'abord les libellés qui portent tous les mots dits ; à défaut, ceux qui sonnent pareil.
  const exacts = libelles.filter((l) => mots.every((m) => l.dans.some((d) => proche(m, d))));
  const candidats = (exacts.length ? exacts : libelles.filter((l) => sonneComme(l.texte, dits)))
    .filter((l) => visible(l.el))
    .map((l) => ({ ...l, note: mots.length / Math.max(1, l.dans.length) }));
  candidats.sort((a, b) => b.note - a.note || a.texte.length - b.texte.length);
  for (const c of candidats) {
    const e = editableProche(c.el);
    // Verrouillé : le champ ou son curseur est désactivé (le loyer qui vient du projet, dans le simulateur).
    if (e) return { libelle: c.texte, ...e, verrouille: !!(e.el.disabled || e.el.getAttribute("aria-disabled") === "true" || curseurVerrouille(e.bloc)) };
  }
  return null;
}

const uniteDe = (texte) => {
  const t = String(texte || "");
  if (/%/.test(t)) return "%";
  if (/€/.test(t)) return "€";
  if (/(?:\d|\b)ans?\b/.test(t)) return "ans";
  if (/(?:\d|\b)mois\b/.test(t)) return "mois";
  if (/m²|m2\b/.test(t)) return "m²";
  return "";
};

/**
 * Les champs modifiables affichés, pour Haiku (src/components/pilote/CommandeVocale.jsx) : { id, libelle, valeur,
 * unite, verrouille } et, gardés ici, l'élément à modifier. Un libellé court, un champ à côté ; chacun une fois.
 */
export function listerChamps() {
  if (typeof document === "undefined") return [];
  const vus = new Set();
  const champs = [];
  for (const el of document.querySelectorAll("label, span, p, div, dt, dd, th, td, h3, h4, legend, strong")) {
    if (champs.length >= 80) break;
    if (el.children.length > 2 || el.closest("[data-voix], [aria-hidden=true], .k-pilote, button, input, textarea, [contenteditable=true]")) continue;
    const texte = (el.textContent || "").trim();
    if (texte.length < 2 || texte.length > 60 || !/[a-zA-Zéèà]/.test(texte) || !visible(el)) continue;
    // Un libellé ne contient ni champ, ni bouton, ni lien : sinon c'est la ligne entière (« Apport96 437€ ») ou un menu.
    if (el.querySelector("button, input, textarea, a, select, [contenteditable=true]")) continue;
    const e = editableProche(el);
    if (!e || vus.has(e.el) || e.el.contains(el)) continue;
    vus.add(e.el);
    const brut = e.genre === "input" || e.genre === "curseur" ? e.el.value : (e.el.innerText || e.el.textContent || "");
    const unite = uniteDe(e.genre === "input" ? e.bloc.innerText.replace(texte, "") : brut);
    champs.push({
      id: `c${champs.length + 1}`, libelle: texte, valeur: String(brut).replace(/\s+/g, " ").trim().slice(0, 40), unite,
      verrouille: !!(e.el.disabled || e.el.getAttribute("aria-disabled") === "true" || curseurVerrouille(e.bloc)),
      el: e.el, genre: e.genre, bloc: e.bloc,
    });
  }
  return champs;
}

const enFrancais = (n) => Number(n).toLocaleString("fr-FR").replace(/[  ]/g, " ");

/** La tâche du pilote « champ » : { champ, valeur } ; le champ est recherché au moment d'écrire. */
export async function modifierChamp(plan, { gestes }) {
  // Le champ choisi par Haiku (plan.cible), s'il est encore à l'écran ; sinon recherché par son nom.
  const t = plan.cible?.el?.isConnected ? plan.cible : trouverChamp(plan.champ, plan.brut || plan.champ);
  if (!t) throw new Error(`Je ne vois pas le champ « ${plan.champ || plan.libelle} » sur cet écran.`);
  if (t.verrouille) throw new Error(`« ${t.libelle} » est verrouillé ici.`);
  const valeur = String(plan.valeur);
  if (t.genre === "input" || t.genre === "editable") {
    await gestes.ecrire(t.el, valeur);
    t.el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  else if (t.genre === "bouton") {
    // Le chiffre affiché devient un champ au clic (le simulateur) : on écrit dans celui qui s'ouvre.
    await gestes.cliquer(t.el);
    const champ = await gestes.attendre(() => {
      const actif = document.activeElement;
      if (actif && t.bloc.contains(actif) && /^(INPUT|TEXTAREA)$/.test(actif.tagName)) return actif;
      return [...t.bloc.querySelectorAll("input:not([type=range]):not([type=hidden]), textarea")].find(visible) || null;
    }, 2000);
    if (!champ) throw new Error(`« ${t.libelle} » ne s'est pas ouvert.`);
    await gestes.ecrire(champ, valeur);
  } else {
    await gestes.viser(t.el);
    const poser = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    poser.call(t.el, valeur);
    t.el.dispatchEvent(new Event("input", { bubbles: true }));
    t.el.dispatchEvent(new Event("change", { bubbles: true }));
    gestes.lacher();
  }
  return `${t.libelle} : ${typeof plan.valeur === "number" ? enFrancais(plan.valeur) : plan.valeur}.`;
}

const prochaineImage = () => new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });
const poserValeur = (el, v) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
};
/** Un éclair doux sur la ligne modifiée : on voit où c'est allé, sans curseur ni prise de contrôle. */
const eclairer = (bloc) => bloc?.animate?.([{ backgroundColor: "rgb(var(--k-menthe-rgb) / 0.28)" }, { backgroundColor: "rgb(var(--k-menthe-rgb) / 0)" }], { duration: 1100, easing: "ease-out" });

/** Le champ texte du chiffre cliquable (simulateur) : celui qui a le focus dans la ligne, sinon le premier. */
const champOuvert = (cible) => {
  const actif = document.activeElement;
  if (actif && cible.bloc.contains(actif) && /^(INPUT|TEXTAREA)$/.test(actif.tagName)) return actif;
  return [...cible.bloc.querySelectorAll("input:not([type=range]):not([type=hidden]), textarea")].find(visible) || null;
};

/**
 * Écrit tout de suite, sans le pilote (16 déc. 2026, Jules : « ça ne prend pas le contrôle, ça le fait instantanément ») :
 * la valeur posée comme si on l'avait tapée, validée, la ligne éclairée. Rend le libellé, ou lève une erreur.
 */
export async function ecrireDirect(cible, valeur) {
  const v = String(valeur);
  if (cible.genre === "bouton") {
    cible.el.click();
    await prochaineImage();
    const champ = champOuvert(cible);
    if (!champ) throw new Error(`« ${cible.libelle} » ne s'est pas ouvert.`);
    poserValeur(champ, v);
    champ.blur();
  } else if (cible.genre === "input") {
    poserValeur(cible.el, v);
    cible.el.dispatchEvent(new Event("change", { bubbles: true }));
    cible.el.blur();
  } else if (cible.genre === "editable") {
    cible.el.textContent = v;
    cible.el.dispatchEvent(new Event("input", { bubbles: true }));
    cible.el.blur();
  } else {
    poserValeur(cible.el, v);
    cible.el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  eclairer(cible.bloc);
  return cible.libelle;
}

/** Ouvre le champ sans valeur (« modifie le loyer ») : le curseur de saisie y est, le nombre dit ensuite le remplit. Rend le champ texte ouvert, s'il y en a un. */
export async function ouvrirDirect(cible) {
  let ouvert = null;
  if (cible.genre === "bouton") { cible.el.click(); await prochaineImage(); ouvert = champOuvert(cible); ouvert?.focus(); }
  else if (cible.genre !== "curseur") cible.el.focus();
  (ouvert || cible.el).scrollIntoView?.({ block: "nearest" });
  eclairer(cible.bloc);
  return ouvert;
}
