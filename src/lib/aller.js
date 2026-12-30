import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { cheminInterne } from "@/lib/chemin-interne";
import { EN_APERCU } from "@/lib/apercu";

// Aller à une page de Klocka sans relancer l'application (29 déc. 2026, Jules : « je veux que ce soit hyper rapide ») : un
// lien simple (<a href="/Brief">) ou une adresse posée à la main rechargeait tout, une demi-seconde au lieu de rien.
// Restent au navigateur : un nouvel onglet, un autre site, un fichier, et la page déjà ouverte (plusieurs lisent leur
// adresse à l'arrivée seulement : elles se rechargent, comme avant).
let naviguer = null;

/** Ouvre ce lien dans l'application quand c'est une de ses pages, sinon par le navigateur. */
export function allerA(lien) {
  const chemin = naviguer ? cheminInterne(lien, window.location.href) : null;
  if (chemin) naviguer(chemin); else window.location.assign(lien);
}

/** À poser une fois sous le routeur, dans l'application connectée. */
export function LiensInternes({ publique }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const ici = publique(pathname);
  useEffect(() => {
    if (EN_APERCU || ici) return undefined;
    naviguer = navigate;
    const clic = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const chemin = cheminInterne(a.href, window.location.href);
      if (!chemin || publique(new URL(a.href).pathname)) return;
      e.preventDefault();
      navigate(chemin);
    };
    document.addEventListener("click", clic);
    return () => { document.removeEventListener("click", clic); naviguer = null; };
  }, [navigate, ici, publique]);
  return null;
}
