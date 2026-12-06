import React, { Fragment, createElement, useEffect, useReducer, useRef } from "react";

// La maquette Tokimo Admin (5 déc. 2026, Jules : « il faut pas que ça fonctionne réellement, c'est juste une maquette »).
// Les écrans viennent de Claude Design au format .dc.html (src/tokimo-maquette/dc) et sont gardés tels quels : ce moteur
// les lit et les rend en React, sans les réécrire. Il comprend ce que ces fichiers emploient, et rien de plus :
//   {{a.b}} dans le texte et les attributs, <sc-for list as>, <sc-if value>, <dc-import name …props>,
//   <helmet> (styles et police, posés dans <head> tant que la maquette est ouverte),
//   et la classe `Component extends DCLogic` (state, setState, renderVals, cycle de vie).
// Aucune donnée ne sort du navigateur : tout est fictif, gardé dans le localStorage par les écrans eux-mêmes.

const SOURCES = import.meta.glob("./dc/*.dc.html", { query: "?raw", import: "default", eager: true });
const PREFIXE_IMAGES = "/tokimo-maquette/";

// --- Lecture du gabarit -------------------------------------------------------------------------------------------

const VIDES = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const TEXTE_BRUT = new Set(["style", "script"]);
const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decoder = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  return ENTITES[e.toLowerCase()] ?? m;
});

/** Un analyseur HTML minimal : il garde la casse (viewBox, onClick) et ne déplace rien hors des tableaux. */
function analyser(html) {
  const racine = { tag: "#racine", attrs: [], enfants: [] };
  const pile = [racine];
  let i = 0;
  const n = html.length;
  const courant = () => pile[pile.length - 1];
  while (i < n) {
    if (html.startsWith("<!--", i)) {
      const fin = html.indexOf("-->", i + 4);
      i = fin < 0 ? n : fin + 3;
      continue;
    }
    if (html[i] === "<" && html[i + 1] === "/") {
      const fin = html.indexOf(">", i);
      const tag = html.slice(i + 2, fin).trim();
      for (let k = pile.length - 1; k > 0; k--) {
        if (pile[k].tag === tag) { pile.length = k; break; }
      }
      i = fin + 1;
      continue;
    }
    if (html[i] === "<" && /[A-Za-z]/.test(html[i + 1] || "")) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9:-]/.test(html[j])) j++;
      const tag = html.slice(i + 1, j);
      const attrs = [];
      let autoFerme = false;
      for (;;) {
        while (j < n && /\s/.test(html[j])) j++;
        if (html[j] === ">") { j++; break; }
        if (html[j] === "/" && html[j + 1] === ">") { autoFerme = true; j += 2; break; }
        let k = j;
        while (k < n && !/[\s=>]/.test(html[k]) && !(html[k] === "/" && html[k + 1] === ">")) k++;
        const nom = html.slice(j, k);
        j = k;
        while (j < n && /\s/.test(html[j])) j++;
        let valeur = null;
        if (html[j] === "=") {
          j++;
          while (j < n && /\s/.test(html[j])) j++;
          const q = html[j];
          if (q === '"' || q === "'") {
            const fin = html.indexOf(q, j + 1);
            valeur = decoder(html.slice(j + 1, fin));
            j = fin + 1;
          } else {
            let f = j;
            while (f < n && !/[\s>]/.test(html[f])) f++;
            valeur = decoder(html.slice(j, f));
            j = f;
          }
        }
        if (nom) attrs.push([nom, valeur]);
        else j++;
      }
      const noeud = { tag, attrs, enfants: [] };
      courant().enfants.push(noeud);
      if (TEXTE_BRUT.has(tag)) {
        const fin = html.indexOf("</" + tag, j);
        noeud.enfants.push({ texte: html.slice(j, fin < 0 ? n : fin) });
        i = fin < 0 ? n : html.indexOf(">", fin) + 1;
        continue;
      }
      if (!autoFerme && !VIDES.has(tag)) pile.push(noeud);
      i = j;
      continue;
    }
    let f = html.indexOf("<", i + 1);
    if (f < 0) f = n;
    const texte = html.slice(i, f);
    // Les blancs qui ne servent qu'à la mise en page du fichier (retours à la ligne) ne s'affichent pas.
    if (texte.trim() || !/\n/.test(texte)) courant().enfants.push({ texte: decoder(texte) });
    i = f;
  }
  return racine.enfants;
}

// --- Évaluation des valeurs ---------------------------------------------------------------------------------------

const SEUL = /^\{\{\s*([^}]*?)\s*\}\}$/;
const TOUS = /\{\{\s*([^}]*?)\s*\}\}/g;

function lire(chemin, portees) {
  if (chemin === "true") return true;
  if (chemin === "false") return false;
  if (chemin === "null" || chemin === "") return null;
  if (/^-?\d+(\.\d+)?$/.test(chemin)) return Number(chemin);
  const morceaux = chemin.split(".");
  let v;
  for (let k = portees.length - 1; k >= 0; k--) {
    const p = portees[k];
    if (p && Object.prototype.hasOwnProperty.call(p, morceaux[0])) { v = p[morceaux[0]]; break; }
  }
  for (let k = 1; k < morceaux.length; k++) v = v == null ? undefined : v[morceaux[k]];
  return v;
}

/** Une valeur entière ({{x}}) garde son type (fonction, nombre, objet) ; un texte mêlé devient une chaîne. */
function valeurDe(brut, portees) {
  if (brut == null) return true;
  const seul = brut.match(SEUL);
  if (seul) return lire(seul[1], portees);
  if (!brut.includes("{{")) return brut;
  return brut.replace(TOUS, (m, c) => { const v = lire(c, portees); return v == null ? "" : String(v); });
}

// --- Attributs vers React -----------------------------------------------------------------------------------------

const ATTRIBUTS = { class: "className", for: "htmlFor", tabindex: "tabIndex", inputmode: "inputMode", readonly: "readOnly", colspan: "colSpan", rowspan: "rowSpan", maxlength: "maxLength", autocomplete: "autoComplete", autofocus: "autoFocus", crossorigin: "crossOrigin", srcset: "srcSet" };
const enCamel = (s) => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());

/** « a: b; c: d » vers { a: "b", c: "d" }, en respectant les parenthèses (dégradés, url). */
function styleDe(texte) {
  const o = {};
  let prof = 0;
  let debut = 0;
  const poser = (bloc) => {
    const k = bloc.indexOf(":");
    if (k < 0) return;
    const prop = bloc.slice(0, k).trim();
    const val = bloc.slice(k + 1).trim();
    if (!prop || val === "") return;
    if (prop.startsWith("--")) o[prop] = val;
    else o[prop.startsWith("-") ? enCamel(prop.slice(1)).replace(/^./, (c) => c.toUpperCase()) : enCamel(prop)] = val;
  };
  for (let k = 0; k < texte.length; k++) {
    const c = texte[k];
    if (c === "(") prof++;
    else if (c === ")") prof--;
    else if (c === ";" && prof <= 0) { poser(texte.slice(debut, k)); debut = k + 1; }
  }
  poser(texte.slice(debut));
  return o;
}

function propsDe(noeud, portees) {
  const props = {};
  const champ = noeud.tag === "input" || noeud.tag === "textarea";
  for (const [nom, brut] of noeud.attrs) {
    if (nom.startsWith("hint-")) continue;
    let v = valeurDe(brut, portees);
    if (/^on[A-Z]/.test(nom)) {
      if (typeof v !== "function") continue;
      props[nom === "onInput" && champ ? "onChange" : nom] = v;
      continue;
    }
    if (nom === "style") { props.style = styleDe(String(v ?? "")); continue; }
    if (nom === "src" && typeof v === "string" && v.startsWith("assets/")) v = PREFIXE_IMAGES + v.slice(7);
    if (nom === "value" && v == null) v = "";
    if (nom.startsWith("aria-") || nom.startsWith("data-")) { props[nom] = v == null ? undefined : v; continue; }
    const cle = ATTRIBUTS[nom] || (nom.includes("-") ? enCamel(nom) : nom);
    if (v === undefined || v === null) continue;
    props[cle] = v;
  }
  // Un lien « # » ne doit pas changer l'adresse de Klocka : la maquette ne navigue que par ses propres boutons.
  if (noeud.tag === "a" && props.href === "#") {
    const f = props.onClick;
    props.onClick = (e) => { e.preventDefault(); if (f) f(e); };
  }
  return props;
}

// --- Rendu --------------------------------------------------------------------------------------------------------

function rendreEnfants(enfants, portees) {
  // Une branche fermée (sc-if faux) garde sa place, vide : sans elle, React prendrait l'écran suivant pour le même
  // et lui laisserait l'état du précédent (le Tableau de bord sous la page Projets).
  return enfants.map((e) => {
    const r = rendre(e, portees);
    return r === false || r === undefined ? null : r;
  });
}

function rendre(noeud, portees, cle) {
  if (noeud.texte != null) return valeurDe(noeud.texte, portees);
  const attr = (nom) => (noeud.attrs.find(([n]) => n === nom) || [])[1];
  switch (noeud.tag) {
    case "helmet":
      return null;
    case "sc-if":
      return valeurDe(attr("value"), portees) ? createElement(Fragment, { key: cle }, ...rendreEnfants(noeud.enfants, portees)) : null;
    case "sc-for": {
      const liste = valeurDe(attr("list"), portees);
      const nom = attr("as") || "item";
      if (!Array.isArray(liste) || !liste.length) return null;
      return liste.map((item, k) => createElement(Fragment, { key: k }, ...rendreEnfants(noeud.enfants, portees.concat({ [nom]: item }))));
    }
    case "dc-import": {
      const props = {};
      for (const [nom, brut] of noeud.attrs) {
        if (nom === "name" || nom.startsWith("hint-")) continue;
        props[enCamel(nom)] = valeurDe(brut, portees);
      }
      return createElement(Ecran, { key: cle ?? attr("name"), nom: attr("name"), props });
    }
    default:
      return createElement(noeud.tag, propsDe(noeud, portees), ...rendreEnfants(noeud.enfants, portees));
  }
}

// --- Les écrans ---------------------------------------------------------------------------------------------------

/** La photo d'un projet : la principale, sinon la première de sa galerie ; « » s'il n'en a aucune. Quand elle existe,
 * les écrans la montrent à la place du dessin 3D (5 déc. 2026, Jules : « si on a importé une photo, on ne doit plus
 * voir les petits dessins »). */
function photoDuProjet(cle) {
  if (!cle) return "";
  try {
    const p = window.localStorage.getItem("tokimo-project-photo-" + cle);
    if (p) return p;
    const g = JSON.parse(window.localStorage.getItem("tokimo-project-gallery-" + cle) || "[]");
    return (Array.isArray(g) && g[0] && g[0].src) || "";
  } catch { return ""; }
}

class DCLogic {
  constructor(props) { this.props = props; this.state = {}; }
  setState(patch) {
    const p = typeof patch === "function" ? patch(this.state, this.props) : patch;
    if (!p) return;
    this.state = { ...this.state, ...p };
    if (this.__monte && this.__rafraichir) this.__rafraichir();
  }
  renderVals() { return {}; }
}

const definitions = new Map();
const stylesPoses = new Map();

function definition(nom) {
  if (definitions.has(nom)) return definitions.get(nom);
  const source = SOURCES[`./dc/${nom}.dc.html`];
  if (!source) throw new Error(`Écran de maquette introuvable : ${nom}`);
  const script = source.match(/<script type="text\/x-dc"([^>]*)>([\s\S]*?)<\/script>/);
  const props = (script && script[1].match(/data-props='([^']*)'/)) || null;
  const defauts = {};
  if (props) {
    try {
      const d = JSON.parse(props[1]);
      for (const [k, v] of Object.entries(d)) if (!k.startsWith("$") && v && "default" in v) defauts[k] = v.default;
    } catch { /* des valeurs par défaut illisibles ne bloquent pas l'écran */ }
  }
  // La classe de l'écran, écrite par Claude Design : évaluée une fois, dans le navigateur, sans réseau.
  const Classe = script ? new Function("DCLogic", "photoDuProjet", `${script[2]}\n;return typeof Component !== "undefined" ? Component : null;`)(DCLogic, photoDuProjet) : null;
  const corps = (source.match(/<x-dc>([\s\S]*)<\/x-dc>/) || [])[1] || "";
  const arbre = analyser(corps);
  const casque = arbre.find((e) => e.tag === "helmet");
  const def = { Classe: Classe || DCLogic, arbre: arbre.filter((e) => e.tag !== "helmet"), defauts, casque };
  definitions.set(nom, def);
  return def;
}

/** Les styles et la police de l'écran, posés une fois dans <head> ; retirés quand on quitte la maquette. */
function poserStyles(nom, casque) {
  if (!casque || stylesPoses.has(nom) || typeof document === "undefined") return;
  const poses = [];
  for (const e of casque.enfants) {
    if (e.tag === "style") {
      const s = document.createElement("style");
      s.setAttribute("data-tokimo-maquette", nom);
      s.textContent = (e.enfants[0] && e.enfants[0].texte) || "";
      document.head.appendChild(s);
      poses.push(s);
    } else if (e.tag === "link") {
      const href = (e.attrs.find(([n]) => n === "href") || [])[1];
      if (!href || document.head.querySelector(`link[data-tokimo-maquette][href="${href}"]`)) continue;
      const l = document.createElement("link");
      for (const [n, v] of e.attrs) l.setAttribute(n, v ?? "");
      l.setAttribute("data-tokimo-maquette", nom);
      document.head.appendChild(l);
      poses.push(l);
    }
  }
  stylesPoses.set(nom, poses);
}

export function retirerStyles() {
  for (const poses of stylesPoses.values()) for (const e of poses) e.remove();
  stylesPoses.clear();
}

/** Un écran de la maquette : la classe de son fichier, son gabarit, ses props (valeurs par défaut comprises). */
export function Ecran({ nom, props = {} }) {
  const def = definition(nom);
  poserStyles(nom, def.casque);
  const complets = { ...def.defauts };
  for (const [k, v] of Object.entries(props)) if (v !== undefined) complets[k] = v;
  const [, rafraichir] = useReducer((x) => x + 1, 0);
  const instance = useRef(null);
  const precedentes = useRef(null);
  if (!instance.current) {
    instance.current = new def.Classe(complets);
    instance.current.__rafraichir = rafraichir;
  }
  const inst = instance.current;
  inst.props = complets;

  useEffect(() => {
    inst.__monte = true;
    if (inst.componentDidMount) inst.componentDidMount();
    return () => {
      inst.__monte = false;
      if (inst.componentWillUnmount) inst.componentWillUnmount();
    };
  }, [inst]);
  useEffect(() => {
    const avant = precedentes.current;
    precedentes.current = inst.props;
    if (avant && inst.componentDidUpdate) inst.componentDidUpdate(avant);
  });

  const valeurs = inst.renderVals() || {};
  return createElement(Fragment, null, ...rendreEnfants(def.arbre, [valeurs]));
}
