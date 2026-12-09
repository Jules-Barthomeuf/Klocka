// Les gestes du pilote (7 déc. 2026, Jules : « je veux le voir exécuter des tâches », « écris une offre, ça va se faire
// automatiquement, on voit l'écran ») : viser, cliquer, écrire dans la vraie page, comme une personne. Aucun appel à
// l'IA ici. Rien de propre à Klocka non plus : l'extension pourra reprendre ce fichier tel quel.

export class Arret extends Error { constructor() { super("Arrêté"); this.name = "Arret"; } }

const calme = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Un élément qu'une personne pourrait viser : affiché, avec une taille, pas dans une partie repliée. */
export function visible(el) {
  if (!el || !el.isConnected || el.closest("[inert]")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
}

/** Le premier élément visible d'un sélecteur, ou d'une fonction qui le rend. */
export function trouver(quoi) {
  if (typeof quoi === "function") return quoi() || null;
  return [...document.querySelectorAll(quoi)].find(visible) || null;
}

/** La colonne qui défile autour d'un élément ; null pour un en-tête fixe. */
function colonneDe(el) {
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.position === "fixed") return null;
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return document.scrollingElement;
}

/** La partie d'un élément qui se voit de gauche à droite : une ligne d'un large tableau s'arrête aux bords du tableau. */
function partieVue(el) {
  const r = el.getBoundingClientRect();
  let gauche = r.left; let droite = r.right;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (!/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) continue;
    const c = p.getBoundingClientRect();
    if (Math.min(droite, c.right) - Math.max(gauche, c.left) < 8) break;
    gauche = Math.max(gauche, c.left); droite = Math.min(droite, c.right);
  }
  return { left: gauche, top: r.top, width: droite - gauche, height: r.height };
}

/** Les gestes d'une tâche. `montrer` reçoit ce que le calque dessine ; `signal` arrête tout, entre deux gestes ou pendant. */
export function creerGestes({ signal, montrer }) {
  const verifier = () => { if (signal.aborted) throw new Arret(); };
  const pause = (ms) => new Promise((ok, non) => {
    if (signal.aborted) { non(new Arret()); return; }
    const fin = () => { clearTimeout(t); non(new Arret()); };
    const t = setTimeout(() => { signal.removeEventListener("abort", fin); ok(); }, ms);
    signal.addEventListener("abort", fin, { once: true });
  });

  /** Attend qu'un élément soit là ; null passé le délai. */
  const attendre = async (quoi, delai = 5000) => {
    const limite = Date.now() + delai;
    for (;;) {
      verifier();
      const el = trouver(quoi);
      if (el) return el;
      if (Date.now() > limite) return null;
      await pause(80);
    }
  };

  /** La place d'un élément une fois la page immobile (défilement, panneau qui s'ouvre). */
  const placeStable = async (el) => {
    let avant = null;
    for (let i = 0; i < 25; i += 1) {
      const r = el.getBoundingClientRect();
      if (avant && Math.abs(avant.top - r.top) < 1 && Math.abs(avant.left - r.left) < 1) return r;
      avant = r;
      await pause(60);
    }
    return el.getBoundingClientRect();
  };

  const viser = async (el) => {
    verifier();
    const r0 = el.getBoundingClientRect();
    // Seule la colonne qui contient l'élément défile, de haut en bas : `scrollIntoView` décalait aussi la page de côté
    // quand elle est étroite (le panneau de l'extension ouvert à droite).
    const colonne = colonneDe(el);
    if (colonne && (r0.top < 90 || r0.bottom > window.innerHeight - 110)) {
      const c = colonne === document.scrollingElement ? { top: 0, height: window.innerHeight } : colonne.getBoundingClientRect();
      colonne.scrollBy({ top: r0.top + r0.height / 2 - (c.top + c.height / 2), behavior: calme() ? "auto" : "smooth" });
    }
    await placeStable(el);
    const r = partieVue(el);
    // Un champ large se vise par son début, là où l'on écrit ; un bouton, au centre.
    const x = r.left + Math.min(r.width / 2, 130);
    const y = r.top + Math.min(r.height / 2, 28);
    montrer({ x, y, cadre: r });
    await pause(calme() ? 80 : 720);
  };

  const presser = async () => {
    montrer({ clic: true });
    await pause(150);
    montrer({ clic: false });
  };

  const cliquer = async (el) => {
    await viser(el);
    await presser();
    montrer({ cadre: null });
    verifier();
    el.click();
    await pause(120);
  };

  /** Écrit dans un champ ou un texte modifiable, lettre à lettre, à la place de ce qui y est ; sort ensuite du champ. */
  const ecrire = async (el, texte, { sortir = true } = {}) => {
    const t = String(texte ?? "");
    await viser(el);
    await presser();
    el.focus({ preventScroll: true });
    // Le clic a pu ouvrir un panneau qui déplace la page : on revise le champ.
    const r = await placeStable(el);
    montrer({ x: r.left + Math.min(r.width / 2, 130), y: r.top + Math.min(r.height / 2, 28), cadre: { left: r.left, top: r.top, width: r.width, height: r.height } });
    const champ = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    const poser = champ
      ? (v) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      : (v) => { el.textContent = v; };
    if (champ && el.type === "date") poser(t);
    else {
      poser("");
      // Une longue ligne s'écrit par paquets : le geste dure au plus une seconde et demie.
      const pas = Math.max(1, Math.ceil(t.length / 45));
      for (let i = pas; i < t.length + pas; i += pas) {
        poser(t.slice(0, i));
        await pause(calme() ? 0 : 32);
      }
    }
    await pause(220);
    if (sortir) el.blur();
    montrer({ cadre: null });
  };

  /** L'élément visé a quitté l'écran : son cadre aussi. */
  const lacher = () => montrer({ cadre: null });

  return { pause, attendre, viser, cliquer, ecrire, verifier, lacher };
}
