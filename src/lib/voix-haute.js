import { useSyncExternalStore } from "react";
import { sansMarkdown } from "./sans-markdown.js";
import { decouperLiens } from "./liens-message.js";

// Klock répond à voix haute (21 déc. 2026, Jules : « je veux qu'il réponde à voix haute »). La voix est celle du navigateur :
// gratuite, aucun service appelé. Une question dictée reçoit sa réponse à voix haute ; le haut-parleur de la saisie coupe
// ou remet la voix (choix gardé dans le navigateur) ; sous chaque réponse, un haut-parleur la lit ou l'arrête.

// Quelle voix, à quelle vitesse et à quelle hauteur : chacun le choisit dans les Réglages du Klock du coin (ReglagesKlock).

const CLE = "klocka.voix-klock.v1";
const CLE_REGLAGES = "klocka.voix-klock.reglages.v1";
export const VOIX_DEPART = { voix: "", vitesse: 1.05, hauteur: 1 };
export const VITESSE = { min: 0.7, max: 1.6, pas: 0.05 };
export const HAUTEUR = { min: 0.5, max: 1.6, pas: 0.05 };
const LONGUEUR_MAX = 220;

/** Pure : ce qui se lit d'une réponse, sans mise en forme, adresses web ni pictogrammes. */
export function texteALire(contenu) {
  const texte = decouperLiens(sansMarkdown(String(contenu || ""))).map((x) => (x.lien === undefined ? x.texte : /^https?:|^www\./i.test(x.libelle || "") ? "" : x.libelle)).join("");
  return texte
    .replace(/https?:\/\/[^\s)]+/g, "").replace(/\(\s*\)/g, "")
    .replace(/[\p{Extended_Pictographic}️]/gu, "")
    .replace(/^\s*[-•–]\s+/gm, "")
    .replace(/\s*€\s*\/\s*m²/g, " euros par mètre carré").replace(/m²/g, "mètres carrés")
    .replace(/\bM€/g, "millions d'euros").replace(/\bk€/g, "mille euros")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

/** Pure : le texte en phrases courtes (Chrome coupe une lecture trop longue). */
export function enPhrases(texte, max = LONGUEUR_MAX) {
  const sortie = [];
  for (const phrase of String(texte || "").split(/\n+|(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean)) {
    let reste = phrase;
    while (reste.length > max) {
      const coupe = Math.max(reste.lastIndexOf(", ", max), reste.lastIndexOf(" ; ", max));
      const ou = coupe > 40 ? coupe + 1 : reste.lastIndexOf(" ", max) > 0 ? reste.lastIndexOf(" ", max) : max;
      sortie.push(reste.slice(0, ou).trim());
      reste = reste.slice(ou).trim();
    }
    if (reste) sortie.push(reste);
  }
  return sortie;
}

const borner = (v, { min, max }, depart) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : depart);

/** Pure : des réglages lus du navigateur, remis dans leurs bornes. */
export function reglagesVoixPropres(brut) {
  return {
    voix: typeof brut?.voix === "string" ? brut.voix : VOIX_DEPART.voix,
    vitesse: borner(brut?.vitesse, VITESSE, VOIX_DEPART.vitesse),
    hauteur: borner(brut?.hauteur, HAUTEUR, VOIX_DEPART.hauteur),
  };
}

const enFrance = (v) => /fr[-_]FR/i.test(v.lang);
const soignee = (v) => /premium|enhanced|améliorée|natural/i.test(v.name);

/** Pure : les voix françaises de la machine, celles de France d'abord, les plus soignées en tête. */
export function voixFrancaises(toutes) {
  return (toutes || []).filter((v) => /^fr/i.test(v.lang))
    .sort((a, b) => enFrance(b) - enFrance(a) || soignee(b) - soignee(a) || a.name.localeCompare(b.name, "fr"));
}

/** Pure : le nom d'une voix sans sa langue, et ce qu'il faut en savoir. */
export function direVoix(v) {
  const nom = v.name.replace(/^Microsoft\s+/i, "").replace(/\s+-\s+(?:French|Français).*$/i, "")
    .replace(/\s*\((?:French|Français)\b[^()]*(?:\([^()]*\))?[^()]*\)/i, "")
    .replace(/\s*\((?:premium|enhanced|améliorée|natural)\)/i, "").replace(/\s+Online$/i, "").trim();
  const detail = [soignee(v) && "Voix soignée", /fr[-_]CA/i.test(v.lang) && "Accent canadien", v.localService === false && "Texte envoyé au service du navigateur"].filter(Boolean).join(" · ");
  return { nom, detail };
}

/** Pure : la voix choisie si la machine l'a encore, sinon la première de France. */
export function voixRetenue(toutes, choix) {
  const fr = (toutes || []).filter((v) => /^fr/i.test(v.lang));
  return fr.find((v) => choix && v.voiceURI === choix) || fr.find(enFrance) || fr[0] || null;
}

const synthese = () => (typeof window === "undefined" ? null : window.speechSynthesis || null);
export const voixPossible = () => !!synthese() && typeof window.SpeechSynthesisUtterance === "function";

const abonnes = new Set();
const prevenir = () => abonnes.forEach((f) => f());
const abonner = (f) => { abonnes.add(f); return () => abonnes.delete(f); };

let enLecture = null; // le contenu lu en ce moment
let tour = 0;
let allumee = null;

const estAllumee = () => {
  if (allumee === null) { try { allumee = localStorage.getItem(CLE) !== "non"; } catch { allumee = true; } }
  return allumee;
};

export function taire() {
  tour += 1;
  synthese()?.cancel();
  if (enLecture !== null) { enLecture = null; prevenir(); }
}

export function reglerVoix(oui) {
  allumee = !!oui;
  try { localStorage.setItem(CLE, oui ? "oui" : "non"); } catch { /* navigateur sans stockage */ }
  if (!oui) taire();
  prevenir();
}

let reglages = null;
const lesReglages = () => {
  if (!reglages) { try { reglages = reglagesVoixPropres(JSON.parse(localStorage.getItem(CLE_REGLAGES) || "null")); } catch { reglages = VOIX_DEPART; } }
  return reglages;
};

/** Change la voix, la vitesse ou la hauteur ; gardé dans le navigateur. */
export function changerReglagesVoix(changement) {
  reglages = reglagesVoixPropres({ ...lesReglages(), ...changement });
  try { localStorage.setItem(CLE_REGLAGES, JSON.stringify(reglages)); } catch { /* navigateur sans stockage */ }
  prevenir();
}

/** Lit une réponse ; une nouvelle lecture remplace celle en cours. */
export function lireAVoixHaute(contenu) {
  if (!voixPossible()) return;
  taire();
  const phrases = enPhrases(texteALire(contenu));
  if (!phrases.length) return;
  const moi = tour;
  const { voix, vitesse, hauteur } = lesReglages();
  const choisie = voixRetenue(synthese().getVoices(), voix);
  enLecture = contenu;
  prevenir();
  const finir = () => { if (moi === tour && enLecture !== null) { enLecture = null; prevenir(); } };
  phrases.forEach((p, i) => {
    const u = new window.SpeechSynthesisUtterance(p);
    u.lang = choisie?.lang || "fr-FR";
    if (choisie) u.voice = choisie;
    u.rate = vitesse;
    u.pitch = hauteur;
    u.onerror = finir;
    if (i === phrases.length - 1) u.onend = finir;
    synthese().speak(u);
  });
}

/** Ce qui est lu en ce moment, et si la voix est allumée. */
export function useVoixHaute() {
  const lu = useSyncExternalStore(abonner, () => enLecture, () => null);
  const active = useSyncExternalStore(abonner, estAllumee, () => true);
  return { lu, active };
}

// Chrome donne ses voix un peu après le chargement de la page : la liste se relit à `voiceschanged`.
let liste = null;
const lireListe = () => (liste ||= voixFrancaises(synthese()?.getVoices()));
const abonnerListe = (f) => {
  const relire = () => { liste = null; f(); };
  relire();
  synthese()?.addEventListener?.("voiceschanged", relire);
  return () => synthese()?.removeEventListener?.("voiceschanged", relire);
};
const AUCUNE = [];

/** Les voix à proposer, celle qui parle, et les réglages en cours. */
export function useReglagesVoix() {
  const voix = useSyncExternalStore(abonnerListe, lireListe, () => AUCUNE);
  const choix = useSyncExternalStore(abonner, lesReglages, () => VOIX_DEPART);
  return { voix, reglages: choix, retenue: voixPossible() ? voixRetenue(synthese().getVoices(), choix.voix) : null };
}
