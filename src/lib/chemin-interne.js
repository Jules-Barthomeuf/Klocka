import { estUnePage } from "./adresses.js";

// Trois pages gardent leur nom interne pour adresse : elles manquent à la liste des adresses traduites. Les fenêtres d'appel et
// d'enregistrement n'y sont pas exprès, elles se rechargent comme avant.
const SANS_TRADUCTION = /^\/(Brief|LimitesKlock|ProspectionMandataires)\/?$/i;
const pageConnue = (chemin) => estUnePage(chemin) || SANS_TRADUCTION.test(chemin);

/** Pure : le chemin à ouvrir dans l'application, ou null si c'est au navigateur de le faire. */
export function cheminInterne(lien, ici, connue = pageConnue) {
  let u;
  try { u = new URL(lien, ici); } catch { return null; }
  const l = new URL(ici);
  if (u.origin !== l.origin || u.pathname === l.pathname || u.hash.includes("session=")) return null;
  if (/^\/(api|uploads|assets)\//.test(u.pathname) || !connue(u.pathname)) return null;
  return u.pathname + u.search + u.hash;
}
