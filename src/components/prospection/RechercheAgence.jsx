import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { base44 } from "@/api/base44Client";

// La recherche de l'en-tête de la Prospection (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection :
// « Agence, agent, ville ») : une agence retrouvée par son nom, celui d'un de ses agents ou son numéro, dans toutes les
// villes (server/prospection/mode-appel.js, `chercher`) ; un clic l'ouvre dans le mode appel.

/** Pure : la ligne grise d'un résultat (« Rennes · agent : Ronan Bernaud »). */
export function sousLigne(x) {
  if (x.par === "ville") return "Ville · ouvrir sa file";
  return [x.ville, x.par === "agent" && x.qui ? `agent : ${x.qui}` : null, x.par === "numéro" ? x.telephone : null].filter(Boolean).join(" · ");
}

export default function RechercheAgence({ onChoisir }) {
  const [q, setQ] = useState("");
  const [cle, setCle] = useState("");
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef(null);
  // Une demande au serveur quand la frappe s'arrête (250 ms).
  useEffect(() => { const t = setTimeout(() => setCle(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    return () => document.removeEventListener("mousedown", fermer);
  }, [ouvert]);
  const r = useQuery({
    queryKey: ["mode-appel-chercher", cle],
    queryFn: () => base44.request("GET", `/api/prospection/mode-appel/chercher?q=${encodeURIComponent(cle)}`),
    enabled: cle.length >= 2, staleTime: 30_000, retry: false,
  });
  const resultats = r.data?.resultats || [];
  const choisir = (x) => { setOuvert(false); setQ(""); onChoisir(x); };
  return (
    <div ref={ref} className="relative min-w-[180px] flex-[0_1_300px] max-md:flex-1">
      <label className="flex h-11 items-center gap-2.5 rounded-full bg-panel px-[18px] text-ardoise shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px]">
        <Search className="h-[17px] w-[17px] flex-none" strokeWidth={1.8} />
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setOuvert(true); }} onFocus={() => setOuvert(true)}
          onKeyDown={(e) => { if (e.key === "Escape") setOuvert(false); if (e.key === "Enter" && resultats[0]) choisir(resultats[0]); }}
          placeholder="Agence, agent, ville" aria-label="Rechercher une agence"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-ardoise max-md:text-[16px]" />
      </label>
      {ouvert && cle.length >= 2 && (
        <div role="listbox" aria-label="Agences trouvées" className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[60vh] overflow-y-auto rounded-[18px] border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0">
          {r.isLoading ? <p className="m-0 px-3 py-2.5 text-[14px] text-ardoise">Recherche…</p>
            : resultats.length ? resultats.map((x) => (
              <button key={x.agence_id} type="button" role="option" aria-selected={false} onClick={() => choisir(x)}
                className="flex w-full flex-col rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-ctl" style={{ background: "transparent" }}>
                <span className="truncate text-[15px] leading-5 text-encre">{x.nom}</span>
                <span className="truncate text-[13px] leading-[18px] text-ardoise">{sousLigne(x)}</span>
              </button>
            )) : <p className="m-0 px-3 py-2.5 text-[14px] text-ardoise">Aucune agence trouvée.</p>}
        </div>
      )}
    </div>
  );
}
