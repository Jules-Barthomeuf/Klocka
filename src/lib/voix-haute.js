import { useSyncExternalStore } from "react";
import { sansMarkdown } from "./sans-markdown.js";
import { decouperLiens } from "./liens-message.js";

// Klock répond à voix haute (21 déc. 2026, Jules : « je veux qu'il réponde à voix haute »). La voix est celle du navigateur :
// gratuite, aucun service appelé. Une question dictée reçoit sa réponse à voix haute ; le haut-parleur de la saisie coupe
// ou remet la voix (choix gardé dans le navigateur) ; sous chaque réponse, un haut-parleur la lit ou l'arrête.

const CLE = "klocka.voix-klock.v1";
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

/** Lit une réponse ; une nouvelle lecture remplace celle en cours. */
export function lireAVoixHaute(contenu) {
  if (!voixPossible()) return;
  taire();
  const phrases = enPhrases(texteALire(contenu));
  if (!phrases.length) return;
  const moi = tour;
  const voix = (synthese().getVoices() || []).filter((v) => /^fr/i.test(v.lang));
  const choisie = voix.find((v) => /fr[-_]FR/i.test(v.lang)) || voix[0] || null;
  enLecture = contenu;
  prevenir();
  const finir = () => { if (moi === tour && enLecture !== null) { enLecture = null; prevenir(); } };
  phrases.forEach((p, i) => {
    const u = new window.SpeechSynthesisUtterance(p);
    u.lang = "fr-FR";
    if (choisie) u.voice = choisie;
    u.rate = 1.05;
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
