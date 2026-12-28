import React, { useEffect, useRef } from "react";

// Le cercle autour du pointeur (22 déc. 2026, Jules : « ajoute un petit point autour du pointeur de la souris » ; oui à la
// proposition, l'option prudente : pour lui seul, avec un réglage dans Paramètres > Apparence) : un cercle fin, centré sur
// le pointeur, qui se resserre au clic. Sur ordinateur seulement (pointeur fin), jamais au téléphone. Il ne prend aucun
// clic et suit la souris sans rendu React (une seule mise à jour de style par image).
export default function PointSouris() {
  const rond = useRef(null);
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: fine)").matches) return undefined;
    let x = -100, y = -100, raf = 0;
    // `translate` et non `transform` : le resserrement au clic (`scale`) se fait alors sur place, pas vers le coin de
    // l'écran (26 déc. 2026) ; `transform` vidé, au cas où une ancienne version l'aurait laissé sur le cercle.
    const poser = () => { raf = 0; if (rond.current) { rond.current.style.transform = ""; rond.current.style.translate = `${x - 14}px ${y - 14}px`; } };
    const bouger = (e) => { x = e.clientX; y = e.clientY; if (rond.current) rond.current.style.opacity = "1"; if (!raf) raf = requestAnimationFrame(poser); };
    const quitter = () => { if (rond.current) rond.current.style.opacity = "0"; };
    const appui = () => rond.current?.classList.add("k-point-souris--appui");
    const relache = () => rond.current?.classList.remove("k-point-souris--appui");
    window.addEventListener("pointermove", bouger, { passive: true });
    window.addEventListener("pointerdown", appui, { passive: true });
    window.addEventListener("pointerup", relache, { passive: true });
    document.documentElement.addEventListener("mouseleave", quitter);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerdown", appui);
      window.removeEventListener("pointerup", relache);
      document.documentElement.removeEventListener("mouseleave", quitter);
    };
  }, []);
  return <div ref={rond} aria-hidden className="k-point-souris" />;
}
