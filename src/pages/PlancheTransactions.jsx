import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import TableauTransactions, { Alerte, Couloirs, EnTeteLignes, LigneDeal, LignesParEtape, MOTS, ORDRE, Suiveurs, dossierDe, duree, etapeDe, etatTransaction, joursDepuis, nomDe, pointDe, poidsDe, ton } from "@/components/suivi/TableauTransactions";
import { montant } from "../../server/montants.js";

// Planche : les dispositions possibles des transactions de la Vue d'ensemble (17 déc. 2026, Jules : « explore différents
// layouts pour montrer ces offres ; peut-être un truc en lignes »). Les vraies transactions en cours de Twenty, posées à la
// largeur qu'elles auront à gauche de la colonne de droite (300 px). Rien ne s'enregistre ; un clic ne fait rien.

const VERSIONS = [
  ["A", "A · Lignes par étape"],
  ["B", "B · Lignes avec la frise"],
  ["C", "C · Couloirs"],
  ["D", "D · Par personne"],
  ["E", "E · Kanban actuel"],
];
const AIDE = {
  A: "Une section par étape (titre, nombre, honoraires), une ligne par deal. Le plus lisible pour savoir où en est chaque étape.",
  B: "Une seule liste, du plus avancé au moins avancé ; la frise des cinq étapes sur chaque ligne dit d'un coup d'œil où il en est.",
  C: "Une rangée par étape, les cartes du kanban côte à côte qu'on fait défiler de gauche à droite : le kanban couché.",
  D: "Une section par personne qui suit : qui porte quoi, et où en sont ses deals.",
  E: "Le kanban d'aujourd'hui, chaque colonne en entier, pour comparer.",
};

/** La frise des cinq étapes, en petit. */
function Frise({ statut, large = false }) {
  const rang = ORDRE.indexOf(statut);
  return (
    <span className={`flex items-center ${large ? "w-full" : "w-[120px]"}`} aria-label={rang >= 0 ? `Étape ${rang + 1} sur ${ORDRE.length}` : "Sans statut"}>
      {ORDRE.map((e, k) => (
        <React.Fragment key={e}>
          {k > 0 && <span className={`h-[2px] flex-1 ${k <= rang ? "bg-menthe" : "bg-encre/[0.10]"}`} />}
          <span title={MOTS[e]} className={`h-2 w-2 flex-none rounded-full ${k < rang ? "bg-menthe" : k === rang ? "bg-menthe ring-[3px] ring-menthe/25" : "bg-encre/[0.14]"}`} />
        </React.Fragment>
      ))}
    </span>
  );
}

/** B : une liste, la frise sur chaque ligne. */
const GRILLE_B = "minmax(170px,1.1fr) minmax(160px,1.2fr) 150px 90px 110px 70px";
function VersionB({ cartes }) {
  const l = [...cartes].sort((a, b) => poidsDe(a) - poidsDe(b) || String(b.depuis || "").localeCompare(String(a.depuis || "")));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid items-center gap-4 px-3 pb-1 text-[13px] text-ardoise" style={{ gridTemplateColumns: GRILLE_B }}>
        <span>Client</span><span>Dossier</span><span>Où il en est</span><span>Depuis</span><span className="text-right">Prix</span><span>Suivi</span>
      </div>
      {l.map((c) => {
        const j = joursDepuis(c.depuis);
        return (
          <div key={`${c.objet}:${c.id}`} className="flex flex-col gap-1 rounded-[14px] bg-encre/[0.04] px-3 py-2.5 transition-colors hover:bg-encre/[0.06]">
            <div className="grid items-center gap-4 text-[14.5px] text-encre" style={{ gridTemplateColumns: GRILLE_B }}>
              <span className="min-w-0 truncate">{nomDe(c)}</span>
              <span className="min-w-0 truncate text-ardoise">{dossierDe(c)}</span>
              <span className="flex flex-col gap-1"><Frise statut={c.statut} /><span className="text-[12px] text-ardoise">{etapeDe(c)}</span></span>
              <span className={`whitespace-nowrap tabular-nums ${ton(j, poidsDe(c) >= 4)}`}>{duree(j) || ""}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{c.prix ? montant(c.prix) : ""}</span>
              <Suiveurs noms={c.suivi_par} taille="h-6 w-6 text-[10px]" />
            </div>
            {c.deal?.alertes?.length > 0 && <span className="pl-0"><Alerte c={c} /></span>}
          </div>
        );
      })}
    </div>
  );
}

/** D : une section par personne qui suit (un deal suivi à deux apparaît chez les deux). */
function VersionD({ cartes }) {
  const noms = [...new Set(cartes.flatMap((c) => c.suivi_par || []))].sort((a, b) => cartes.filter((c) => c.suivi_par?.includes(b)).length - cartes.filter((c) => c.suivi_par?.includes(a)).length);
  const sans = cartes.filter((c) => !c.suivi_par?.length);
  return (
    <div className="flex flex-col gap-7">
      <EnTeteLignes />
      {[...noms.map((n) => [n, cartes.filter((c) => c.suivi_par?.includes(n))]), ...(sans.length ? [["Personne", sans]] : [])].map(([n, l]) => (
        <section key={n} className="flex flex-col gap-1.5">
          <h3 className="m-0 flex items-baseline gap-2 px-1 text-[15px] font-normal text-encre">{n}<span className="tabular-nums text-brume">{l.length}</span></h3>
          {[...l].sort((a, b) => poidsDe(a) - poidsDe(b)).map((c) => <LigneDeal key={`${c.objet}:${c.id}`} c={c} avecEtape onOuvrir={() => {}} />)}
        </section>
      ))}
    </div>
  );
}

export default function PlancheTransactions() {
  const user = useUser();
  const [version, setVersion] = useState("A");
  const { data, isLoading } = useQuery({ queryKey: ["suivi-transactions", ""], queryFn: () => base44.request("GET", "/api/suivi-transactions"), staleTime: 60_000, retry: false });
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const cartes = (data?.cartes || []).filter((c) => etatTransaction(c) === "en_cours");
  const etapes = data?.etapes || [];
  return (
    <div className="flex w-full flex-col gap-6 px-6 py-6 max-md:px-4">
      <header>
        <h1 className="k-titre-page m-0">Transactions : dispositions</h1>
        <p className="m-0 mt-1 text-[14px] text-ardoise">Les vraies transactions en cours ({cartes.length}), à la largeur qu'elles auront à gauche de la colonne de 300 px.</p>
      </header>
      <div role="tablist" aria-label="Les dispositions" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VERSIONS.map(([v, mot]) => <button key={v} type="button" role="tab" aria-selected={v === version} onClick={() => setVersion(v)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{mot}</button>)}
      </div>
      <p className="m-0 max-w-[760px] text-[14.5px] leading-[1.55] text-craie">{AIDE[version]}</p>
      <div className="flex items-stretch">
        <section className="min-w-0 flex-1 pr-6">
          {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
            : !data || data.configure === false ? <p className="m-0 py-6 text-[14px] text-ardoise">Twenty ne répond pas.</p>
            : version === "A" ? <LignesParEtape cartes={cartes} etapes={etapes} onOuvrir={() => {}} />
            : version === "B" ? <VersionB cartes={cartes} />
            : version === "C" ? <Couloirs cartes={cartes} etapes={etapes} onOuvrir={() => {}} />
            : version === "D" ? <VersionD cartes={cartes} />
            : <TableauTransactions compact entier colonnes={etapes} cartes={cartes} parColonne={data.totaux?.par_colonne || {}} survol={null} zone={() => ({})} onGlisser={() => {}} onOuvrir={() => {}} onNouvelle={() => {}} />}
        </section>
        {/* La place de la colonne de droite, pour juger à la vraie largeur. */}
        <aside aria-hidden className="w-[300px] flex-none border-l border-trait pl-6 max-lg:hidden">
          <div className="sticky top-6 flex flex-col gap-3">
            <div className="h-[200px] rounded-[18px] bg-ctl" />
            <div className="h-[120px] rounded-[18px] bg-ctl" />
          </div>
        </aside>
      </div>
    </div>
  );
}
