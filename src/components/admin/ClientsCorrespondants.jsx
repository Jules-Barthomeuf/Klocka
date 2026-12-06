import React from "react";
import { kEuros } from "@/lib/clients-commerces";

// Les clients du CRM qui correspondent à un projet, sous sa carte de la page Projets.

const somme = (n) => (typeof n === "number" ? kEuros(n) : null);
const initiales = (nom) => (String(nom || "").match(/\p{L}+/gu) || []).slice(0, 2).map((m) => m[0]).join("").toUpperCase() || "?";
const ROND = "box-border flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 border-panel-solid bg-encre/[0.14] text-[11px] font-semibold";

// À la maquette Projets (4 déc. 2026, Jules, Klocka-page-projets.html) : les initiales des deux premiers clients en ronds
// de 30 px qui se chevauchent, « +N » pour les autres, puis « N clients possibles » à l'encre ; le nom, le budget et le
// pourquoi au survol de chaque rond. Sans client : « Aucun client positionné » en `ardoise`. Rien pendant le
// rapprochement, quand le CRM ne répond pas ou n'est pas branché.
export default function ClientsCorrespondants({ clients, chargement, configure, erreur }) {
  if (erreur || chargement || configure === false) return null;
  if (!clients?.length) return <p className="m-0 truncate pl-2 text-ardoise">Aucun client positionné</p>;
  const visibles = clients.slice(0, 2);
  const reste = clients.length - visibles.length;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="inline-flex flex-none">
        {visibles.map((c, i) => (
          <span key={c.nom} title={[c.nom, somme(c.budget), c.statut, ...(c.raisons || [])].filter(Boolean).join(" · ")}
            className={`${ROND} text-encre ${i ? "-ml-2" : ""}`}>{initiales(c.nom)}</span>
        ))}
        {reste > 0 && <span title={`${reste} autre${reste > 1 ? "s" : ""} client${reste > 1 ? "s" : ""}`} className={`${ROND} -ml-2 text-ardoise`}>+{reste}</span>}
      </span>
      <span className="min-w-0 truncate text-encre" title={clients.map((c) => c.nom).join(", ")}>
        {clients.length} client{clients.length > 1 ? "s" : ""} possible{clients.length > 1 ? "s" : ""}
      </span>
    </div>
  );
}
