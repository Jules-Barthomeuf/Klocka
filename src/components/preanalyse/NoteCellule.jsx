import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import TexteEnPlace from "@/components/ui/texte-en-place";

// La colonne Notes des tableaux du dossier (19 oct. 2026, Jules : « dans chaque tableau, une colonne Notes ») :
// un commentaire libre par ligne, pour l'équipe. Les grilles gardent leur note ; Bien et les croisements de la
// Synthèse écrivent au même endroit, sous leur nom de tableau.

/** Les notes de tous les tableaux du dossier, par « tableau.ligne ». */
export function useNotesTableaux(dealId) {
  const q = useQuery({ queryKey: ["notes-tableaux", dealId], queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/notes-tableaux`), enabled: !!dealId, staleTime: 60_000, retry: false });
  return q.data?.notes || {};
}

// `detail` (7 déc. 2026, Jules : « pas possible de modifier les notes dans le tableau de l'analyse ») : le détail lu dans la
// pièce, montré dans la même case. Un clic ouvre tout le texte de la case, détail compris ; corrigé, il devient la note.
// `ouvrir` : la case s'ouvre déjà en écriture (« Ajouter une note » du tableau des pièces) ; `onFerme` : on l'a quittée.
export default function NoteCellule({ dealId, tableau, ligne, note = null, lectureSeule = false, noteIA = null, grande = false, ouvrir = false, onFerme = null, detail: detailLu = null }) {
  const queryClient = useQueryClient();
  const noter = useMutation({
    mutationFn: (corps) => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/grille/${encodeURIComponent(tableau)}/note/${encodeURIComponent(ligne)}`, { body: corps }),
    // La case garde ce qu'on vient d'écrire, sans attendre la relecture.
    onMutate: (corps) => queryClient.setQueryData(["notes-tableaux", dealId], (d) => (d ? { ...d, notes: { ...d.notes, [`${tableau}.${ligne}`]: { ...d.notes?.[`${tableau}.${ligne}`], ...corps } } } : d)),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["notes-tableaux", dealId] });
      queryClient.invalidateQueries({ queryKey: ["grille"] });
    },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });
  const modifiable = !lectureSeule && !!dealId;
  // La note de l'IA est une note comme une autre (30 oct. 2026, Jules) : elle s'écrit dans la case, se modifie ou
  // s'efface ; effacée, elle ne revient pas. Rien de tout cela ne touche à l'état de la ligne.
  // Sa forme (fiche de Jules, 30 oct. 2026) : le texte en sable (`lu-ia`), 13,5 px, interligne 1,55 ; une note de l'IA
  // porte « IA » en exposant après son dernier caractère (9 px, `encre`) ; une case sans note reste vide, sans rien.
  const [edition, setEdition] = useState(!!ouvrir);
  const ia = !note?.texte && !note?.ia_retiree && noteIA ? noteIA : null;
  const detail = detailLu && note?.detail_repris !== String(detailLu).slice(0, 2000) ? detailLu : null;
  const texte = note?.texte || ia || "";
  const enregistrer = (t) => noter.mutate({ texte: t, ...(!t && noteIA ? { ia_retiree: true } : {}), ...(detailLu ? { detail_repris: String(detailLu).slice(0, 2000) } : {}) });
  useEffect(() => { if (ouvrir) setEdition(true); }, [ouvrir]);
  // `grande` : les tableaux de l'Analyse à la maquette « Bail » (5 déc. 2026, Jules) : 14 px, la note en `ardoise`, celle de
  // l'IA (un point à vérifier) en `alerte` ; une case vide montre un tiret.
  const style = grande ? `text-[14px] font-normal leading-[22px] ${ia ? "text-alerte" : "text-ardoise"}` : "text-[12.5px] font-normal leading-[1.4] text-lu-ia";
  if (edition && modifiable) {
    return <TexteEnPlace libre valeur={[detail, texte].filter(Boolean).join("\n")} autoFocus onQuitter={() => { setEdition(false); onFerme?.(); }} onEnregistrer={enregistrer} className={`${style} max-md:text-[16px]`} />;
  }
  return (
    <div className={`h-full min-w-0 ${modifiable ? "cursor-text" : ""}`} onClick={(e) => { e.stopPropagation(); if (modifiable) setEdition(true); }}
      title={note?.texte && note?.par ? `Note de ${note.par.split("@")[0]}` : undefined}>
      {detail && <p className="m-0 whitespace-pre-line text-[14px] leading-[22px] text-ardoise">{detail}</p>}
      {texte && (
        <p className={`${detail ? "mb-0 mt-1" : "m-0"} whitespace-pre-line ${style}`}>
          {texte}
          {ia && <sup className="ml-[3px] text-[9px] tracking-[.04em] text-encre">IA</sup>}
        </p>
      )}
      {!texte && !detail && grande && <p className={`m-0 ${style}`}>—</p>}
    </div>
  );
}
