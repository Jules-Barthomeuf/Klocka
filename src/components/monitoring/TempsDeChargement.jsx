import React from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { libellePage } from "@/components/monitoring/UsagePlateforme";
import { TABLEAU, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// Les temps de chargement (11 nov. 2026, Jules) : par page, ce que vit la personne (mesuré par son navigateur) ; par
// route de l'API, ce que le serveur met à répondre depuis son dernier démarrage. Le calcul vit dans
// server/temps-chargement.js.

const duree = (ms) => (ms == null ? "—" : ms >= 1000 ? `${(ms / 1000).toFixed(1).replace(".", ",")} s` : `${ms} ms`);
// Lent passé 2 s, à surveiller passé 1 s : la couleur sur le temps des 10 % les plus lents seulement. `neg` et
// `statut-ambre` (6 déc. 2026) : lisibles en clair comme en sombre.
const teinte = (ms) => (ms >= 2000 ? "!text-neg" : ms >= 1000 ? "!text-statut-ambre" : "");
function ecart(m, avant) {
  if (m == null || !avant) return "—";
  const e = Math.round(((m - avant) / avant) * 100);
  return e === 0 ? "=" : e > 0 ? `+${e} %` : `${e} %`;
}

// Au dessin des tableaux de l'Analyse (6 déc. 2026) : sans carte ni contour, en-têtes en `ardoise`, un filet `divider`
// par ligne, une sur deux sur le voile `encre/0.03` (de longues listes de chiffres), le survol à 0.05.
function Tableau({ colonnes, largeurs, lignes }) {
  return (
    <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <table className={`${TABLEAU.table} min-w-[640px] table-fixed`}>
        <colgroup>{largeurs.map((l, i) => <col key={i} style={l ? { width: l } : undefined} />)}</colgroup>
        <thead><tr>{colonnes.map((c, i) => <th key={c} className={`${TABLEAU.th} ${i ? "text-right" : "text-left"}`}>{c}</th>)}</tr></thead>
        <tbody className="tabular-nums [&>tr:nth-child(even)]:bg-encre/[0.03]">{lignes}</tbody>
      </table>
    </div>
  );
}
const TD = `${TABLEAU.td} text-right`;
const TD1 = `${TABLEAU.td} truncate text-left !text-[15px]`;

export default function TempsDeChargement({ jours }) {
  const { data } = useQuery({
    queryKey: ["monitoring-chargements", jours],
    queryFn: () => base44.request("GET", `/api/monitoring/chargements?jours=${jours}`),
    placeholderData: (prev) => prev,
  });
  if (!data) return null;
  return (
    <section className="mb-8 flex flex-col gap-3" aria-label="Temps de chargement">
      <h2 className={TITRE_SECTION}>Temps de chargement</h2>
      {data.pages.length ? (
        <Tableau
          colonnes={["Page", "Ouvertures", "Utilisable", "À jour", "10 % les plus lents", "Période d'avant"]}
          largeurs={[null, "110px", "110px", "110px", "150px", "130px"]}
          lignes={data.pages.map((p) => (
            <tr key={p.page} className={TABLEAU.ligne}>
              <td className={TD1}>{libellePage(p.page)}</td>
              <td className={TD}>{p.n}</td>
              <td className={TD}>{duree(p.utile)}</td>
              <td className={TD}>{duree(p.mediane)}</td>
              <td className={`${TD} ${teinte(p.p90)}`}>{duree(p.p90)}</td>
              <td className={`${TD} !text-ardoise`}>{ecart(p.mediane, p.mediane_avant)}</td>
            </tr>
          ))}
        />
      ) : (
        <p className="m-0 text-[13.5px] text-ardoise">Aucun chargement mesuré sur la période : la mesure a commencé le 11 novembre 2026.</p>
      )}
      {data.routes.length > 0 && (
        <>
          <h3 className={`${TITRE_SECTION} mt-8`}>Temps de réponse du serveur</h3>
          <p className="m-0 -mt-2 text-[12.5px] text-ardoise">Ce que le serveur met à répondre, route par route, depuis son dernier démarrage</p>
          <Tableau
            colonnes={["Route", "Appels", "Habituel", "10 % les plus lents", "Le plus long"]}
            largeurs={[null, "90px", "110px", "150px", "120px"]}
            lignes={data.routes.map((r) => (
              <tr key={r.route} className={TABLEAU.ligne}>
                <td className={`${TD1} font-mono !text-[13px]`} title={r.route}>{r.route}</td>
                <td className={TD}>{r.n}</td>
                <td className={TD}>{duree(r.mediane)}</td>
                <td className={`${TD} ${teinte(r.p90)}`}>{duree(r.p90)}</td>
                <td className={TD}>{duree(r.max)}</td>
              </tr>
            ))}
          />
        </>
      )}
      <p className="m-0 text-[12.5px] leading-[1.6] text-ardoise">
        Utilisable : la liste est à l'écran, sur Dossiers, Projets et Assistant ; les autres pages y comptent leur temps « à jour ».
        À jour : plus aucune donnée n'est en route ; la première page d'une visite compte aussi le chargement du site.
        Les deux sont habituels : la moitié des chargements vont plus vite. En ambre au-delà d'une seconde, en rouge au-delà de deux.
      </p>
    </section>
  );
}
