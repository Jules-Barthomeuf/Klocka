import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";

// Le chiffre de la semaine : les présentations (11 déc. 2026, Jules : « un seul chiffre hebdomadaire pour tout le monde ;
// 2 par semaine chacun ; un compteur visible le lundi matin ; un rituel asynchrone, porté par la plateforme plutôt que
// par une réunion »). La carte en tête de la page Objectifs, et une fenêtre à la première ouverture de chaque semaine :
// la semaine passée de chacun, puis l'objectif de la nouvelle. Lu sans IA (server/objectifs.js).

const jourCourt = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
const usePresentations = (actif = true) => useQuery({
  queryKey: ["objectifs-presentations"],
  queryFn: () => base44.request("GET", "/api/objectifs/presentations"),
  staleTime: 60_000, enabled: actif,
});

/** Les points d'une personne : un par présentation attendue, vert quand elle est faite ; au-delà, « +1 ». */
function Points({ fait, cible }) {
  return (
    <span className="flex items-center gap-1.5" aria-label={`${fait} sur ${cible}`}>
      {Array.from({ length: cible }, (_, i) => <span key={i} className={`h-3 w-3 rounded-full ${i < fait ? "bg-menthe" : "bg-relief"}`} />)}
      {fait > cible && <span className="text-[12.5px] text-menthe">+{fait - cible}</span>}
    </span>
  );
}

function Lignes({ personnes, cle, cible }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {personnes.map((p) => (
        <li key={p.email} className="flex items-center justify-between gap-4 border-t border-trait py-2.5">
          <span className="text-[14.5px] text-encre">{p.prenom}</span>
          <span className="flex items-center gap-3">
            <Points fait={p[cle]} cible={cible} />
            <span className="w-10 text-right font-titre text-[18px] tabular-nums text-encre">{p[cle]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** La carte de la page Objectifs : cette semaine, chacun, et la semaine d'avant en une ligne. */
export function CartePresentations() {
  const { data } = usePresentations();
  if (!data?.ok) return null;
  const e = data.equipe;
  return (
    <section className="flex flex-col gap-4 rounded-[28px] border border-bord-doux bg-surface p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="k-section-titre m-0">Les présentations de la semaine</h2>
        <span className="text-[13px] text-ardoise">{data.cible} par personne · depuis le lundi {jourCourt(data.lundi)}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-titre text-[44px] leading-none tabular-nums text-encre">{e.cette_semaine}</span>
        <span className="font-titre text-[22px] text-ardoise">/ {e.cible}</span>
        <span className="ml-2 text-[13.5px] text-ardoise">pour l'équipe · la semaine dernière : {e.semaine_derniere}</span>
      </div>
      <Lignes personnes={data.personnes} cle="cette_semaine" cible={data.cible} />
    </section>
  );
}

const CLE_VU = "klocka:presentations-vu";

/** La fenêtre du lundi : une fois par semaine, à la première ouverture, aux membres de l'équipe. */
export function PresentationsDuLundi() {
  const user = useUser();
  const equipe = user?.role === "admin";
  // Un instant après l'arrivée, comme le record de l'équipe : la page se charge d'abord.
  const [pret, setPret] = useState(false);
  useEffect(() => { const t = setTimeout(() => setPret(true), 2500); return () => clearTimeout(t); }, []);
  const { data } = usePresentations(equipe && pret);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    if (!data?.ok) return;
    let vu = null;
    try { vu = localStorage.getItem(CLE_VU); } catch { /* sans stockage : on ne montre pas */ return; }
    if (vu !== data.lundi) setOuvert(true);
  }, [data?.ok, data?.lundi]);
  if (!equipe || !ouvert || !data?.ok) return null;
  const fermer = () => { try { localStorage.setItem(CLE_VU, data.lundi); } catch { /* rien */ } setOuvert(false); };
  const e = data.equipe;
  const tenu = e.semaine_derniere >= e.cible;
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Les présentations de la semaine" onClick={fermer}>
      <div className="flex w-full max-w-[460px] flex-col gap-5 rounded-[28px] border border-bord-doux bg-surface p-7" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-[0.12em] text-brume">La semaine dernière</span>
          <span className="flex items-baseline gap-2">
            <span className="font-titre text-[48px] leading-none tabular-nums text-encre">{e.semaine_derniere}</span>
            <span className="font-titre text-[22px] text-ardoise">/ {e.cible} présentations</span>
          </span>
          <span className={`text-[14px] ${tenu ? "text-menthe" : "text-craie"}`}>{tenu ? "Objectif tenu. Bravo à l'équipe." : `Il en a manqué ${e.cible - e.semaine_derniere}.`}</span>
        </div>
        <Lignes personnes={data.personnes} cle="semaine_derniere" cible={data.cible} />
        <p className="m-0 text-[15px] text-encre">Cette semaine : {data.cible} présentations chacun, {e.cible} pour l'équipe.</p>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={fermer} className="h-10 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol">C'est parti</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
