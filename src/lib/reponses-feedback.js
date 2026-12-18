import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Les réponses de l'équipe à mes remarques (12 déc. 2026, Jules : « ils le voient dans une notification dans leur
// app ») : à l'ouverture, au retour sur l'onglet et toutes les deux minutes, chaque réponse pas encore vue s'annonce une
// fois en avis, « Voir » ouvre la page Feedback ; puis elle est marquée vue. Rien d'autre ne s'y branche.
const TOUTES_LES_MS = 2 * 60000;

export function useReponsesFeedback(actif) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!actif) return undefined;
    let fini = false;
    const regarder = async () => {
      if (document.visibilityState === "hidden") return;
      const r = await base44.request("GET", "/api/feedback/reponses").catch(() => null);
      const liste = r?.reponses || [];
      if (fini || !liste.length) return;
      for (const x of liste) {
        // Une remarque passée à « Fait » (18 déc. 2026, Jules) : un mot de remerciement, dans l'app seulement.
        if (x.genre === "fait") toast("C'est fait : votre remarque a été prise en compte", { description: `« ${x.remarque} » Merci de nous l'avoir signalé !`, duration: 15000, action: { mot: "Voir", faire: () => navigate("/Feedback") } });
        else toast(`${x.nom || "L'équipe"} a répondu à votre remarque`, { description: x.reponse, duration: 15000, action: { mot: "Voir", faire: () => navigate("/Feedback") } });
      }
      base44.request("POST", "/api/feedback/reponses/vues", { body: { ids: liste.map((x) => x.id) } }).catch(() => {});
    };
    regarder();
    const t = setInterval(regarder, TOUTES_LES_MS);
    const auRetour = () => { if (document.visibilityState === "visible") regarder(); };
    document.addEventListener("visibilitychange", auRetour);
    return () => { fini = true; clearInterval(t); document.removeEventListener("visibilitychange", auRetour); };
  }, [actif]);
}
