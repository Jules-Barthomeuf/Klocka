import { useEffect } from "react";
import { useMap } from "react-leaflet";

/**
 * La carte suit la largeur de sa case (7 déc. 2026) : ouvrir ou fermer les étapes du dossier l'élargit, et Leaflet laissait
 * une bande vide à droite tant qu'on ne la bougeait pas.
 */
export default function AjusterCarte() {
  const map = useMap();
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return undefined;
    let t = null;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => map.invalidateSize({ animate: false }), 60); });
    ro.observe(map.getContainer());
    return () => { clearTimeout(t); ro.disconnect(); };
  }, [map]);
  return null;
}
