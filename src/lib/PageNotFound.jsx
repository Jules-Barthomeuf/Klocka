import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Devanture from "@/components/Devanture";

// La page 404 (17 déc. 2026, Jules : « design une page d'erreur 404 ») : à la place de la page anglaise de Base44. Une
// boutique au rideau baissé, numéro 404, « Local vacant » sur le rideau ; l'adresse demandée, et deux chemins : revenir
// en arrière, ou l'accueil. Hors du cadre de l'application : le fond et le halo du thème, rien d'autre.
export default function PageNotFound() {
  const location = useLocation();
  const navigate = useNavigate();
  const adresse = decodeURIComponent(location.pathname);
  const retour = typeof window !== "undefined" && window.history.length > 1;
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-fond px-6 py-10 text-encre">
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(60% 50% at 50% 30%, rgb(var(--k-halo-rgb) / 0.55), transparent 70%)" }} />
      <div className="relative flex w-full max-w-[520px] flex-col items-center text-center">
        <Devanture numero="404" affiche={["LOCAL VACANT", "Page introuvable"]} className="w-full max-w-[340px]" />
        <p className="m-0 mt-8 text-[11px] uppercase tracking-[.18em] text-brume">Erreur 404</p>
        <h1 className="k-titre-page m-0 mt-3">Cette page n'existe pas, ou plus.</h1>
        <p className="m-0 mt-3 max-w-[420px] text-[15px] leading-[1.55] text-ardoise">
          L'adresse <span className="break-all rounded-full bg-ctl px-2.5 py-0.5 text-[13.5px] text-craie">{adresse}</span> ne mène nulle part.
          Elle a peut-être changé de nom ; tout le reste est à sa place.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {retour && <button type="button" onClick={() => navigate(-1)} className="k-btn k-btn--verre"><ArrowLeft className="h-4 w-4" />Revenir en arrière</button>}
          <button type="button" onClick={() => navigate("/")} className="k-btn k-btn--principal">Aller à l'accueil</button>
        </div>
      </div>
    </main>
  );
}
