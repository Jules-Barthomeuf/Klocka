import React, { useEffect, useState } from "react";
import { Copy, X } from "lucide-react";

// Le réglage du halo, posé sur la vraie page (5 déc. 2026, Jules : « une page sample où je peux modifier la couleur du
// halo, et copier les paramètres pour toi »). S'ouvre par ?reglage-halo dans l'adresse et suit la navigation jusqu'à la
// croix. Rien n'est enregistré : les variables sont posées sur la racine, à l'essai, et retirées à la fermeture.

const CLE = "k-reglage-halo";
const VARIABLES = ["--k-halo-rgb", "--k-halo-force", "--k-halo-l", "--k-halo-h"];
const DEPART = { force: 1, largeur: 980, hauteur: 560 };

export function reglageHaloOuvert(search) {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(search).has("reglage-halo")) sessionStorage.setItem(CLE, "1");
  return sessionStorage.getItem(CLE) === "1";
}

const versHex = (t) => "#" + t.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0")).join("");
const depuisHex = (h) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
};
const lireTriplet = () => {
  const brut = getComputedStyle(document.documentElement).getPropertyValue("--k-halo-rgb").trim();
  const t = brut.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
  return t.length === 3 ? t : [46, 46, 40];
};

function Curseur({ libelle, valeur, min, max, pas, unite = "", onChange }) {
  return (
    <label className="grid grid-cols-[72px_1fr_52px] items-center gap-2 text-[12px] text-craie">
      <span>{libelle}</span>
      <input type="range" min={min} max={max} step={pas} value={valeur} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-current" />
      <span className="text-right tabular-nums text-brume">{valeur}{unite}</span>
    </label>
  );
}

export default function ReglageHalo({ onFermer }) {
  const racine = document.documentElement;
  const theme = racine.dataset.theme === "clair" ? "clair" : "sombre";
  const teinte = racine.dataset.haloTeinte || "sauge";
  const [rgb, setRgb] = useState(lireTriplet);
  const [hex, setHex] = useState(() => versHex(lireTriplet()));
  const [force, setForce] = useState(DEPART.force);
  const [largeur, setLargeur] = useState(DEPART.largeur);
  const [hauteur, setHauteur] = useState(DEPART.hauteur);
  const [copie, setCopie] = useState(false);

  useEffect(() => {
    racine.style.setProperty("--k-halo-rgb", rgb.join(" "));
    racine.style.setProperty("--k-halo-force", String(force));
    racine.style.setProperty("--k-halo-l", `${largeur}px`);
    racine.style.setProperty("--k-halo-h", `${hauteur}px`);
  }, [racine, rgb, force, largeur, hauteur]);
  useEffect(() => () => VARIABLES.forEach((v) => racine.style.removeProperty(v)), [racine]);

  const changerRgb = (t) => { setRgb(t); setHex(versHex(t)); };
  const parametres = [
    `Halo (thème ${theme}, teinte de départ « ${teinte} »)`,
    `couleur : ${hex} (rgb ${rgb.join(" ")})`,
    `force : ${force}`,
    `ellipse : ${largeur} × ${hauteur} px`,
    `css : --k-halo-rgb: ${rgb.join(" ")}; --k-halo-force: ${force}; --k-halo-l: ${largeur}px; --k-halo-h: ${hauteur}px;`,
  ].join("\n");
  const copier = async () => {
    try { await navigator.clipboard.writeText(parametres); setCopie(true); setTimeout(() => setCopie(false), 1500); } catch { /* le texte reste lisible dans le panneau */ }
  };
  const fermer = () => { sessionStorage.removeItem(CLE); onFermer?.(); };

  return (
    <div className="fixed bottom-4 right-4 z-[200] flex w-[300px] flex-col gap-3 rounded-[16px] bg-surface-pleine p-4 text-encre shadow-[var(--k-pop-shadow)]">
      <div className="flex items-center justify-between">
        <p className="m-0 text-[14px] font-medium">Couleur du halo</p>
        <button type="button" onClick={fermer} aria-label="Fermer" className="grid h-7 w-7 place-items-center rounded-full text-brume hover:bg-relief hover:text-encre"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex items-center gap-2">
        <input type="color" value={hex} onChange={(e) => changerRgb(depuisHex(e.target.value))} className="h-9 w-12 cursor-pointer rounded-[9px] border-0 bg-transparent p-0" aria-label="Couleur" />
        <input value={hex} onChange={(e) => { setHex(e.target.value); const t = depuisHex(e.target.value); if (t) setRgb(t); }}
          className="h-9 min-w-0 flex-1 rounded-[9px] bg-relief px-2.5 text-[13px] tabular-nums text-encre outline-none" />
      </div>
      {["R", "V", "B"].map((l, i) => (
        <Curseur key={l} libelle={l} valeur={rgb[i]} min={0} max={255} pas={1} onChange={(n) => changerRgb(rgb.map((x, j) => (j === i ? n : x)))} />
      ))}
      <Curseur libelle="Force" valeur={force} min={0} max={2.5} pas={0.05} onChange={setForce} />
      <Curseur libelle="Largeur" valeur={largeur} min={300} max={2400} pas={20} unite=" px" onChange={setLargeur} />
      <Curseur libelle="Hauteur" valeur={hauteur} min={150} max={1400} pas={20} unite=" px" onChange={setHauteur} />
      <pre className="m-0 whitespace-pre-wrap rounded-[9px] bg-relief p-2.5 text-[11px] leading-[1.45] text-craie">{parametres}</pre>
      <div className="flex gap-2">
        <button type="button" onClick={copier} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-full bg-inverse text-[13px] font-medium text-on-inverse">
          <Copy className="h-4 w-4" />{copie ? "Copié" : "Copier les paramètres"}
        </button>
        <button type="button" onClick={() => { changerRgb(lireTripletSansEssai()); setForce(DEPART.force); setLargeur(DEPART.largeur); setHauteur(DEPART.hauteur); }}
          className="h-9 rounded-full bg-relief px-3 text-[13px] text-craie hover:text-encre">Départ</button>
      </div>
    </div>
  );
}

// La couleur de la teinte choisie, sans l'essai en cours : on retire la variable posée, on lit, on laisse l'effet la reposer.
function lireTripletSansEssai() {
  const racine = document.documentElement;
  const avant = racine.style.getPropertyValue("--k-halo-rgb");
  racine.style.removeProperty("--k-halo-rgb");
  const t = lireTriplet();
  if (avant) racine.style.setProperty("--k-halo-rgb", avant);
  return t;
}
