import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";

// La recherche de dossiers des en-têtes (5 déc. 2026, Jules : « à la place de Voir la fiche, une barre de recherche, comme
// dans le mode appel avec le micro et Notes ») : le même verre que la recherche de la page Dossiers et du mode appel
// (« Adresse, agent, ville ») ; la liste se lit sur le serveur (/api/preanalyse/pipeline, la recherche de Dossiers), un
// quart de seconde après la dernière touche ; un clic, ou Entrée sur le premier, ouvre le dossier. Aucun appel au modèle.

/** Pure : la ligne grise d'un dossier trouvé (« 12 rue de la République · Lyon »). */
export function sousLigneDossier(d) {
  const lot = d?.lots?.[0] || {};
  return [lot.adresse, lot.ville && !String(lot.adresse || "").includes(lot.ville) ? lot.ville : null].filter(Boolean).join(" · ") || "Dossier";
}

export default function RechercheDossiers({ className = "", placeholder = "Adresse, agent, ville" }) {
  const [q, setQ] = useState("");
  const [cle, setCle] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef(null);
  const naviguer = useNavigate();
  useEffect(() => { const t = setTimeout(() => setCle(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    return () => document.removeEventListener("mousedown", fermer);
  }, [ouvert]);
  const r = useQuery({
    queryKey: ["recherche-dossiers", cle],
    queryFn: () => base44.request("GET", `/api/preanalyse/pipeline?page=1&q=${encodeURIComponent(cle)}&groupe=tous&tri=activite`),
    enabled: cle.length >= 2, staleTime: 30_000, retry: false,
  });
  const resultats = (r.data?.dossiers || []).slice(0, 8);
  const choisir = (d) => { setOuvert(false); setQ(""); naviguer(`${createPageUrl("Analyse")}?deal_id=${d.deal_id}`); };
  return (
    <div ref={ref} className={`relative min-w-[180px] flex-[0_1_300px] max-md:flex-1 ${className}`}>
      <label className="flex h-11 items-center gap-2.5 rounded-full bg-panel px-[18px] text-ardoise shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px]">
        <Search className="h-[17px] w-[17px] flex-none" strokeWidth={1.8} />
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setOuvert(true); }} onFocus={() => setOuvert(true)}
          onKeyDown={(e) => { if (e.key === "Escape") setOuvert(false); if (e.key === "Enter" && resultats[0]) choisir(resultats[0]); }}
          placeholder={placeholder} aria-label="Rechercher un dossier"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-ardoise max-md:text-[16px]" />
      </label>
      {ouvert && cle.length >= 2 && (
        <div role="listbox" aria-label="Dossiers trouvés" className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[60vh] overflow-y-auto rounded-[18px] border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0">
          {r.isLoading ? <p className="m-0 px-3 py-2.5 text-[14px] text-ardoise">Recherche…</p>
            : resultats.length ? resultats.map((d) => (
              <button key={d.deal_id} type="button" role="option" aria-selected={false} onClick={() => choisir(d)}
                className="flex w-full flex-col rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-ctl" style={{ background: "transparent" }}>
                <span className="truncate text-[15px] leading-5 text-encre">{d.titre || d.nom_fichier || "Dossier"}</span>
                <span className="truncate text-[13px] leading-[18px] text-ardoise">{sousLigneDossier(d)}</span>
              </button>
            )) : <p className="m-0 px-3 py-2.5 text-[14px] text-ardoise">Aucun dossier trouvé.</p>}
        </div>
      )}
    </div>
  );
}
