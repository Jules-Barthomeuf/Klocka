import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import Loader from "@/components/ui/Loader";
import { CLASSE_TABLE, CLASSE_TABLEAU, CLASSE_TD, CLASSE_TH, classeCase } from "@/components/mandataire/elements";
import { ETAPES_BIEN, etapesVisibles, rangValide, rangVisible } from "@/lib/biens-mandataire";

// Les propriétaires vendeurs du mandataire (4 nov. 2026, Jules : « un onglet Mes vendeurs ») : chaque propriétaire d'un
// bien de Mes biens, avec son bien, son contact et l'étape où en est le bien. Le même tableau que Mes acquéreurs.
// Le dessin des Acquéreurs (3 déc. 2026, Jules : « pas le bon format de tableau ») : une ligne de 36 px, colonnes
// centrées, téléphone et mail chacun dans sa colonne, l'étape qui colore toute sa case, comme Mes acquéreurs et Mandats.
// Une teinte par moment du bien : avant le mandat, le mandat, la mise en vente, la fin.
const COULEUR_ETAPE = { Visite: "gris", "Avis de valeur": "lavande", Mandat: "bleu", "Data room": "turquoise", "Mise en vente": "turquoise", Commercialisation: "turquoise", Offres: "ambre", Vente: "menthe", Location: "menthe" };
const EN_COURS = new Set(["rdv_pris", "mandat_signe"]);

/** Pure : les vendeurs, depuis les fiches (un bien en cours, ni retiré, ni de test, avec un propriétaire). */
export function vendeursDe(proprietaires = []) {
  return proprietaires
    .filter((p) => EN_COURS.has(p.statut) && !p.retire_le && !p.test && !p.essai_bien && (p.nom || p.telephone || p.email))
    .map((p) => ({
      id: p.id, nom: p.nom || "Propriétaire", telephone: p.telephone || null, email: p.email || null,
      bien: p.nom_bien || [p.adresse, p.ville].filter(Boolean).join(", ") || p.commerce || "Bien",
      // L'étape visible (7 nov. 2026) : la Data room et la Commercialisation se disent « Mise en vente ».
      etape: etapesVisibles(p)[rangVisible(Math.min(ETAPES_BIEN.length, rangValide(p.biens?.validee) + 2)) - 1]?.label || "",
    }));
}

export default function MesVendeurs() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["m-proprietaires"], queryFn: () => base44.request("GET", "/api/mandataire/proprietaires") });
  const tous = vendeursDe(data?.proprietaires || []);
  const t = q.trim().toLowerCase();
  const lignes = t ? tous.filter((v) => [v.nom, v.telephone, v.email, v.bien].filter(Boolean).join(" ").toLowerCase().includes(t)) : tous;
  if (isLoading) return <Loader titre="Vos vendeurs" />;
  return (
    <section data-zone="vendeurs">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-8 w-[320px] items-center gap-2 rounded-full bg-relief px-3.5 focus-within:ring-1 focus-within:ring-bord-doux max-md:h-10 max-md:w-full">
          <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, bien, téléphone…"
            className="w-full border-none bg-transparent text-[13.5px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        </div>
        <span className="ml-auto text-[13.5px] text-ardoise max-md:ml-0"><span className="tabular-nums text-menthe">{lignes.length}</span> vendeur{lignes.length > 1 ? "s" : ""}</span>
      </div>
      <div className={`mt-4 ${CLASSE_TABLEAU}`}>
        <table className={`${CLASSE_TABLE} min-w-[860px]`}>
          <colgroup><col style={{ width: "22%" }} /><col style={{ width: "16%" }} /><col style={{ width: "22%" }} /><col style={{ width: "24%" }} /><col style={{ width: "16%" }} /></colgroup>
          <thead><tr>{["Vendeur", "Téléphone", "Mail", "Bien", "Étape"].map((h) => <th key={h} className={CLASSE_TH}>{h}</th>)}</tr></thead>
          <tbody>
            {lignes.map((v) => (
              <tr key={v.id} className="transition-colors hover:bg-relief/30">
                <td className={CLASSE_TD} title={v.nom}>{v.nom}</td>
                <td className={CLASSE_TD}>
                  {v.telephone ? <a href={`tel:${String(v.telephone).replace(/[^\d+]/g, "")}`} className="text-encre hover:text-menthe" style={{ fontVariantNumeric: "tabular-nums" }}>{v.telephone}</a> : <span className="text-brume">—</span>}
                </td>
                <td className={CLASSE_TD} title={v.email || undefined}>
                  {v.email ? <a href={`mailto:${v.email}`} className="text-craie hover:text-encre">{v.email}</a> : <span className="text-brume">—</span>}
                </td>
                <td className={CLASSE_TD} title={v.bien}>
                  <Link to={`/MandataireBiens?bien=proprietaire:${v.id}&etape=ensemble`} className="text-encre hover:text-menthe">{v.bien}</Link>
                </td>
                <td className={`${CLASSE_TD} ${v.etape ? classeCase(COULEUR_ETAPE[v.etape] || "gris") : ""}`}>{v.etape || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lignes.length && <p className="m-0 py-10 text-center text-[13.5px] text-brume">{tous.length ? "Aucun vendeur ne correspond." : "Vos vendeurs arrivent ici avec vos biens."}</p>}
      </div>
    </section>
  );
}
