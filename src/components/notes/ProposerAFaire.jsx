import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// « Je le mets dans À faire ? » (2 déc. 2026, Jules : « on met nos notes et ça va dans À faire ; une fois qu'on a écrit
// la note, je le mets en rappel pour que vous n'oubliiez pas ? Oui Non ») : six secondes après la dernière frappe, le
// dernier paragraphe écrit est proposé, une fois ; Oui le pose dans À faire, Non ne le redemande plus. Partagé par la
// colonne Note de l'assistant et la page Notes (21 déc. 2026).
const CLE = "klocka.note.traites";
const lireTraites = () => { try { return new Set(JSON.parse(localStorage.getItem(CLE) || "[]")); } catch { return new Set(); } };

export default function ProposerAFaire({ texte, actif = true, cache = false, className = "" }) {
  const qc = useQueryClient();
  const [proposition, setProposition] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const longueurAvant = useRef(null);
  const [traites] = useState(lireTraites);
  useEffect(() => {
    if (!actif) return undefined;
    const avant = longueurAvant.current;
    longueurAvant.current = texte.length;
    if (avant === null || texte.length <= avant) return undefined;
    const t = setTimeout(() => {
      const blocs = texte.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
      let dernier = blocs[blocs.length - 1] || "";
      if (dernier.length > 300) dernier = dernier.split("\n").map((x) => x.trim()).filter(Boolean).pop() || "";
      if (dernier.length >= 12 && !traites.has(dernier)) setProposition(dernier);
    }, 6000);
    return () => clearTimeout(t);
  }, [texte, actif]);
  const repondre = async (oui) => {
    const p = proposition;
    setProposition(null);
    if (!p) return;
    traites.add(p);
    try { localStorage.setItem(CLE, JSON.stringify([...traites].slice(-80))); } catch { /* sans mémoire */ }
    if (!oui) return;
    setEnvoi(true);
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/a-faire", { body: { texte: p } });
      toast.success(`Dans À faire : ${r.action?.titre || "noté"}${r.fiche?.nom ? `, sur ${r.fiche.nom}` : ""}`);
      qc.invalidateQueries({ queryKey: ["fiche-dossier-mes-actions"] });
    } catch (e) {
      toast.error(e?.message || "Pas mis dans À faire.");
    } finally {
      setEnvoi(false);
    }
  };
  if (!proposition || cache) return null;
  return (
    <div className={className}>
      <p className="m-0 text-[13px] leading-[1.45] text-craie">« {proposition.length > 90 ? `${proposition.slice(0, 90)}…` : proposition} » : je le mets dans À faire pour ne pas l'oublier ?</p>
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={() => repondre(false)} className="h-8 rounded-full px-3 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
        <button type="button" onClick={() => repondre(true)} disabled={envoi} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">Oui</button>
      </div>
    </div>
  );
}
