// Les gestes que la caméra fait à l'écran (18 déc. 2026, Jules : « naviguer, faire des tâches, en silence »). Les
// pages et les sites passent par l'exécuteur de la voix (src/lib/actions-vocales.js) ; ici, ce qui touche la page
// ouverte : cliquer un onglet par son nom, ouvrir ce qu'on regarde, défiler, fermer, la recherche, le micro, et une
// phrase passée à la voix. Rien de ce qui efface, envoie ou signe n'est jamais cliqué au regard (GESTE_RISQUE).
import { GESTE_RISQUE, cibleProche } from "./regard-ecran.js";

const sansAccent = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const texteDe = (el) => (el.getAttribute("aria-label") || el.innerText || el.textContent || "").trim();
const ailleurs = (el) => el.closest("[data-voix],[data-camera]");

function visible(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) return false;
  const st = getComputedStyle(el);
  return st.visibility !== "hidden" && st.display !== "none" && st.pointerEvents !== "none";
}

/** Le bouton, l'onglet ou le lien visible qui porte ce texte (le texte exact d'abord, puis celui qui commence ainsi). */
export function cliquerTexte(texte) {
  const cible = sansAccent(texte);
  const els = [...document.querySelectorAll('button, [role="tab"], [role="button"], a')].filter((el) => !ailleurs(el) && !el.disabled && visible(el));
  const el = els.find((e) => sansAccent(texteDe(e)) === cible) || els.find((e) => sansAccent(texteDe(e)).startsWith(cible));
  if (!el) return null;
  halo(el.getBoundingClientRect());
  el.click();
  return el;
}

// Ce qu'on peut ouvrir du regard : liens, boutons, onglets, lignes et cartes cliquables.
function cliquables() {
  const els = [...document.querySelectorAll('a[href], button, [role="button"], [role="tab"], [role="link"], [role="row"], [role="option"], tr, li, [tabindex="0"]')];
  return els.filter((el) => {
    if (ailleurs(el) || el.disabled || !visible(el)) return false;
    if (/^(TR|LI)$/.test(el.tagName) && getComputedStyle(el).cursor !== "pointer") return false;
    return !GESTE_RISQUE.test(texteDe(el).slice(0, 80));
  });
}

/** Les cibles possibles du regard, avec leur rectangle (calculées à l'appui sur Ctrl, pas à chaque image). */
export const rectsCliquables = () => cliquables().map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, el }; });

/** « Ouvre » : l'élément cliquable le plus proche du point regardé (en pixels), entouré un instant puis cliqué. */
export function ouvrirRegarde(point) {
  const rects = cliquables().map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, el }; });
  const c = cibleProche(point, rects, 140);
  if (!c) return null;
  halo({ left: c.x, top: c.y, width: c.w, height: c.h });
  c.el.click();
  return c.el;
}

/** Un contour menthe d'un instant autour de ce qui est cliqué : on voit ce que la caméra a compris. */
export function halo(r) {
  const d = document.createElement("div");
  d.setAttribute("data-camera", "");
  Object.assign(d.style, {
    position: "fixed", left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px`,
    borderRadius: "12px", boxShadow: "0 0 0 2px rgb(var(--k-menthe-rgb))", pointerEvents: "none", zIndex: 95, transition: "opacity .5s",
  });
  document.body.appendChild(d);
  setTimeout(() => { d.style.opacity = "0"; }, 450);
  setTimeout(() => d.remove(), 1000);
}

// Ce qui défile au milieu de l'écran (la page, ou la colonne qui a sa propre barre).
function defilant() {
  let el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  while (el && el !== document.body) {
    const st = getComputedStyle(el);
    if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
    el = el.parentElement;
  }
  return null;
}

/** Les gestes : rend le texte à montrer, ou null si rien n'a été fait. */
export function faireGeste(geste, { point = null } = {}) {
  const zone = defilant();
  const hauteur = zone ? zone.clientHeight : window.innerHeight;
  if (geste === "retour") { window.history.back(); return "Retour."; }
  if (geste === "descends" || geste === "monte") {
    const dy = (geste === "descends" ? 1 : -1) * hauteur * 0.7;
    if (zone) zone.scrollBy({ top: dy, behavior: "smooth" }); else window.scrollBy({ top: dy, behavior: "smooth" });
    return null;
  }
  if (geste === "haut") {
    if (zone) zone.scrollTo({ top: 0, behavior: "smooth" }); else window.scrollTo({ top: 0, behavior: "smooth" });
    return null;
  }
  if (geste === "ferme") {
    const ev = { key: "Escape", code: "Escape", bubbles: true, cancelable: true };
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", ev));
    return null;
  }
  if (geste === "cherche") { window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true })); return null; }
  if (geste === "micro") { window.dispatchEvent(new Event("klocka-micro")); return null; }
  if (geste === "ouvre") {
    if (!point) return "Réglez d'abord le regard, sur la page Lèvres.";
    return ouvrirRegarde(point) ? null : "Je ne vois rien à ouvrir là où vous regardez.";
  }
  return null;
}

/** Une phrase passée à la voix, comme si on l'avait dite (src/components/pilote/CommandeVocale.jsx l'écoute). */
export const direALaVoix = (texte) => window.dispatchEvent(new CustomEvent("klocka-dire", { detail: { texte } }));
