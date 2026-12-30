import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { allerA } from "@/lib/aller";
import { avis } from "@/components/ui/avis";

// La notification du compte rendu d'un transfert à sourcing@ (23 nov. 2026, Jules : « une notification normale, pas un
// truc en bas à droite ; on clique dessus, on arrive sur la conversation ; si on va sur l'assistant, on voit la page
// normale ; quand on la ferme, c'est mis dans À faire, on clique dessus et ça ouvre la bonne conversation »). La même
// que « analyse terminée » (src/lib/notifications.js) : l'avis de l'application en haut au centre, ou la notification
// du système quand l'onglet est caché et qu'elle est autorisée. « Voir » ouvre la conversation ; fermée sans l'ouvrir
// (la croix, ou laissée filer), elle va dans « À faire ». Une fois par compte rendu. Les autres notifications gardées
// (server/notifications.js) passent par la même voie le même jour.
//
// Plus de notification pour un transfert à sourcing@ (2 déc. 2026, Jules : « enlève ces notifications, je ne veux plus
// les avoir ») : le compte rendu reste dans la conversation de l'assistant, sans avis ni « À faire ». Ne restent ici
// que les autres notifications gardées.

const DUREE = 15000;

export default function PopupTransfert() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const dits = useRef(new Set());
  // Les autres notifications gardées (server/notifications.js, GARDEES) : la même notification, « Voir » ouvre leur page.
  const { data: utiles } = useQuery({ queryKey: ["notifications-a-montrer"], queryFn: () => base44.request("GET", "/api/notifications/a-montrer"), refetchInterval: 60_000, retry: false, staleTime: 30_000 });
  useEffect(() => {
    for (const n of utiles?.notifications || []) {
      if (dits.current.has(`n:${n.id}`)) continue;
      dits.current.add(`n:${n.id}`);
      let ouvert = false;
      const rafraichir = () => qc.invalidateQueries({ queryKey: ["fiche-dossier-mes-actions"] });
      const ouvrir = () => {
        ouvert = true;
        base44.request("POST", `/api/notifications/${encodeURIComponent(n.id)}/lue`).catch(() => {}).then(rafraichir);
        if (n.lien) { if (/^https?:/.test(n.lien)) allerA(n.lien); else navigate(n.lien); }
      };
      const plusTard = () => { if (!ouvert) base44.request("POST", `/api/notifications/${encodeURIComponent(n.id)}/plus-tard`).catch(() => {}).then(rafraichir); };
      avis.information(n.titre, { description: n.texte || undefined, duration: DUREE, ...(n.lien ? { action: { label: n.action && n.action !== "Ouvrir" ? n.action : "Voir", onClick: ouvrir } } : {}), surFermeture: plusTard, surFin: plusTard });
    }
  }, [utiles, navigate, qc]);

  return null;
}
