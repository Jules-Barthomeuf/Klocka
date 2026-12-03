import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

// Écrire directement dans la case (29 oct. 2026, Jules : « quand on clique dans une case, ça ne doit pas mettre le
// champ, je veux qu'on écrive direct dans la case ») : un texte qui se modifie sur place, sans cadre ni bouton.
// Il grandit avec ce qu'on écrit ; Entrée enregistre (Maj+Entrée va à la ligne), Échap rend le texte d'avant,
// quitter la case enregistre. Un clic n'importe où dans la case y place le curseur.
// `libre` : une note (3 déc. 2026, Jules : « ne pas faire Entrée dans les notes, juste on met ce qu'on veut, ça
// enregistre ») : Entrée va à la ligne, le texte s'enregistre tout seul une seconde après la dernière frappe, et Échap
// quitte sans rien défaire.
export default function TexteEnPlace({ valeur = "", placeholder = "", onEnregistrer, disabled = false, className = "", classeCase = "", autoFocus = false, onQuitter = null, libre = false }) {
  const zone = useRef(null);
  const [texte, setTexte] = useState(valeur || "");
  const [actif, setActif] = useState(false);
  const annule = useRef(false);
  // Le dernier texte envoyé : quitter la case n'envoie pas deux fois ce que la frappe a déjà enregistré.
  const envoye = useRef(String(valeur || "").trim());
  useEffect(() => { if (!actif) { setTexte(valeur || ""); envoye.current = String(valeur || "").trim(); } }, [valeur, actif]);
  useEffect(() => {
    if (!libre || !actif) return undefined;
    const t = setTimeout(() => {
      const v = texte.trim();
      if (v !== envoye.current) { envoye.current = v; onEnregistrer?.(v); }
    }, 1000);
    return () => clearTimeout(t);
  }, [texte, libre, actif]);
  useLayoutEffect(() => {
    const el = zone.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [texte]);
  // La case change de largeur (une pièce ouverte à droite resserre le tableau, 26 nov. 2026 ; la fenêtre) : la hauteur
  // suit, sinon le texte passé à la ligne est coupé.
  useEffect(() => {
    const el = zone.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    let largeur = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === largeur) return;
      largeur = el.clientWidth;
      el.style.height = "0px";
      el.style.height = `${el.scrollHeight}px`;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (autoFocus) zone.current?.focus(); }, [autoFocus]);
  const quitter = () => {
    setActif(false);
    onQuitter?.();
    if (annule.current) { annule.current = false; setTexte(valeur || ""); return; }
    const t = texte.trim();
    if (t !== envoye.current) { envoye.current = t; onEnregistrer?.(t); }
  };
  return (
    <div className={`min-w-0 cursor-text ${classeCase}`} onClick={(e) => { e.stopPropagation(); if (!disabled) zone.current?.focus(); }}>
      <textarea ref={zone} rows={1} value={texte} disabled={disabled} placeholder={placeholder} spellCheck
        onFocus={() => setActif(true)} onBlur={quitter} onChange={(e) => setTexte(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !libre) { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape") { if (!libre) annule.current = true; e.currentTarget.blur(); }
        }}
        className={`block w-full resize-none overflow-hidden border-0 bg-transparent p-0 outline-none focus:ring-0 disabled:cursor-default ${className}`} />
    </div>
  );
}
