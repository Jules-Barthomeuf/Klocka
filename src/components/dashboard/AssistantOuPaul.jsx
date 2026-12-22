import React, { Suspense, lazy } from "react";
import { useSearchParams } from "react-router-dom";
import AdminDashboardView from "@/components/dashboard/AdminDashboardView";
import { ReglagesAcces, usePartiesCachees } from "@/components/ReglagesParties";
import { ChoixSimple } from "@/components/suivi/TableauTransactions";

const PaulAI = lazy(() => import("@/components/dashboard/PaulAI"));

// Paul AI sur la page Assistant (20 déc. 2026, Jules : « mets Paul AI dans la page assistant ; on va avoir une option pour y
// accéder, et un réglage pour toujours mettre l'accès à certaines personnes ou pas »). Il quitte le Dashboard de l'équipe
// (`?vue=paul` y mène ici). En haut à gauche, Assistant / Paul AI, montré seulement à qui a l'accès (server/parties-cachees.js,
// « paul ») ; à côté, « Accès » pour Jules seul (ReglagesAcces). Le choix se garde dans l'adresse : `?paul=1`.
// Masqué le 22 déc. 2026 (Jules : « Paul AI, masque-le ») : le choix Assistant / Paul AI et « Accès » ne s'affichent plus ;
// le code reste, et `?paul=1` ouvre toujours Paul AI pour qui a l'accès. Remettre MONTRER_CHOIX à true pour le revoir.
const MONTRER_CHOIX = false;

export default function AssistantOuPaul({ user }) {
  const { acces, peutModifier } = usePartiesCachees();
  const [params, setParams] = useSearchParams();
  const peutPaul = !!acces.paul;
  const paul = peutPaul && params.get("paul") === "1";
  const choisir = (v) => {
    const p = new URLSearchParams(params);
    if (v === "paul") p.set("paul", "1"); else p.delete("paul");
    setParams(p, { replace: true });
  };
  return (
    <div className="relative">
      {MONTRER_CHOIX && (peutPaul || peutModifier) && (
        // À droite de la recherche « Adresse, agent, ville » de l'Assistant (45 px du bord, 320 px de large), sur sa ligne ;
        // en mode Paul AI, sans recherche, au bord des titres de page.
        <div className={`absolute z-30 flex items-center gap-1.5 max-md:left-4 max-md:top-14 ${paul ? "left-[45px] top-[27px]" : "left-[377px] top-[27px]"}`}>
          {peutPaul && <ChoixSimple label="Assistant ou Paul AI" choix={[["assistant", "Assistant"], ["paul", "Paul AI"]]} valeur={paul ? "paul" : "assistant"} onChoisir={choisir} />}
          <ReglagesAcces vue="paul" mot="Paul AI" />
        </div>
      )}
      {paul
        ? <Suspense fallback={null}><div key="paul" className="k-doux"><PaulAI /></div></Suspense>
        : <AdminDashboardView user={user} />}
    </div>
  );
}
