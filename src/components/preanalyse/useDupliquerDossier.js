import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Dupliquer un dossier (30 nov. 2026, Jules) : la copie (pièces, analyse, simulateur, sans projet, Drive ni mandataire)
// se fait au serveur (server/duplication.js), puis elle s'ouvre. Depuis le « ⋯ » de la liste et celui du dossier ouvert.
export default function useDupliquerDossier() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (dealId) => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/dupliquer`),
    onSuccess: (r) => {
      ["preanalyse-pipeline", "dossiers"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      toast.success(`Dossier dupliqué : ${r.nom}`);
      navigate(`/Dossiers?deal_id=${encodeURIComponent(r.deal_id)}`);
    },
    onError: (e) => toast.error(e?.message || "Duplication impossible"),
  });
}
