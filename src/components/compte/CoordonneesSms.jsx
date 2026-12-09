import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Groupe } from "@/components/compte/Reglages";
import { coordonneesAuPortable } from "@/lib/portable";

// Les coordonnées envoyées par SMS après un appel (9 déc. 2026, Jules : « quand la transcription entend « envoyez-moi vos
// coordonnées », le téléphone reçoit une notification à la fin de l'appel ; un tap ouvre le SMS déjà rempli ; mets un mode
// essai pour tester sans simuler un appel »). Sa carte de contact, le SMS tel qu'il partira, et l'essai sur son portable.
const CHAMPS = [["nom", "Nom"], ["fonction", "Fonction"], ["societe", "Société"], ["telephone", "Téléphone"], ["email", "Mail"]];

export default function CoordonneesSms() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["carte-sms"], queryFn: () => base44.request("GET", "/api/portable/carte") });
  const [carte, setCarte] = useState(null);
  const [apercu, setApercu] = useState("");
  const [enCours, setEnCours] = useState(false);
  useEffect(() => { if (data && !carte) { setCarte(data.carte); setApercu(data.apercu); } }, [data, carte]);
  const garder = async () => {
    try {
      const r = await base44.request("PUT", "/api/portable/carte", { body: carte });
      setCarte(r.carte); setApercu(r.apercu);
      queryClient.setQueryData(["carte-sms"], { carte: r.carte, apercu: r.apercu });
    } catch (e) { toast.error(e?.message || "Pas enregistré."); }
  };
  const essai = async () => { setEnCours(true); await garder(); await coordonneesAuPortable(carte?.telephone || "", "Agent d'essai", { essai: true }); setEnCours(false); };
  if (!carte) return null;
  return (
    <Groupe titre="Coordonnées par SMS" note="Quand un agent vous demande vos coordonnées pendant un appel, votre portable propose, à la fin de l'appel, ce SMS déjà écrit à son numéro.">
      <div className="grid gap-3 p-4 sm:grid-cols-2">
        {CHAMPS.map(([cle, mot]) => (
          <label key={cle} className="flex flex-col gap-1 text-[12.5px] text-ardoise">
            {mot}
            <input id={`carte-${cle}`} value={carte[cle] || ""} onChange={(e) => setCarte((c) => ({ ...c, [cle]: e.target.value }))} onBlur={garder}
              inputMode={cle === "telephone" ? "tel" : cle === "email" ? "email" : undefined}
              className="h-10 rounded-[10px] border border-bord-doux bg-transparent px-3 text-[14px] text-encre outline-none focus:border-bord-vif" />
          </label>
        ))}
      </div>
      <div className="flex flex-col gap-3 p-4">
        <p className="m-0 text-[12.5px] text-ardoise">Le SMS, tel qu'il partira (le lien ajoute votre carte aux contacts de l'agent en un tap) :</p>
        <p className="m-0 whitespace-pre-line rounded-[12px] bg-ctl px-4 py-3 text-[14px] leading-[1.5] text-encre">{apercu}</p>
        <div>
          <button type="button" onClick={essai} disabled={enCours} className="inline-flex h-10 items-center rounded-full bg-menthe px-5 text-[14px] text-sur-menthe disabled:opacity-60">
            {enCours ? "Envoi…" : "M'envoyer un essai sur mon portable"}
          </button>
        </div>
      </div>
    </Groupe>
  );
}
