import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { MOT_BALLE, MOTS, dossierDe, nomDe } from "@/components/suivi/TableauTransactions";
import { Priorites, parPriorite } from "@/components/suivi/VueTransactions";
import PanneauDeal from "@/components/suivi/PanneauDeal";
import { CarteDeal, PrioritesParDate as VersionD, PrioritesParResponsable as VersionE, jour } from "@/components/suivi/PrioritesVues";
import { GROUPES, messagePret, prioriteDe } from "../../server/promesses-calcul.js";

// Planche : les façons de montrer la vue Priorités de l'onglet Transactions (20 déc. 2026, Jules : « au lieu de voir juste
// des lignes pour les trucs de priorité, je veux que ce soit différent ; qu'on explore différentes possibilités »). Les
// vrais deals en cours ; « Avec des exemples » ajoute des deals INVENTÉS (marqués « exemple »), jamais enregistrés, pour
// voir chaque version remplie. Un clic sur un vrai deal ouvre son panneau ; un exemple ne s'ouvre pas.

const VERSIONS = [
  ["A", "A · Lignes (actuel)"],
  ["B", "B · Colonnes"],
  ["C", "C · Maintenant d'abord"],
  ["D", "D · Par date"],
  ["E", "E · Par responsable"],
];
const AIDE = {
  A: "Ce qui est dans l'onglet aujourd'hui : quatre groupes l'un sous l'autre, un deal par ligne.",
  B: "Quatre colonnes côte à côte, comme un kanban, mais rangées par urgence et non par étape : tout se voit sans défiler.",
  C: "Les deals à sauver en grandes cartes, chacune avec son message prêt et Copier : on agit sans ouvrir. Le reste en petit dessous.",
  D: "Une frise du temps : en retard, aujourd'hui, cette semaine, plus tard, sans date. Répond à « qu'est-ce qui tombe quand ? ».",
  E: "Une rangée par responsable, ses deals du plus urgent au moins urgent : chacun voit d'un coup d'œil ce qu'il porte.",
};

// Les exemples inventés : des promesses posées par rapport à aujourd'hui.
const EXEMPLES = [
  ["Marc Delorme", "Pharmacie - Annecy", "OFFRE_ACCEPTEE", "Paul", [["eux", "le notaire", "le projet de compromis", -6]]],
  ["Sophie Ravel", "Boulangerie - Nantes", "FINANCEMENT_OK", "Nora", [["nous", "Nora", "envoyer l'accord de la banque", -2]]],
  ["Karim Benali", "Monoprix - Lyon 3", "LOI_EN_COURS", "JulesB", [["eux", "le vendeur", "sa réponse à l'offre", 0]]],
  ["Hélène Mercier", "Opticien - Rennes", "COMPROMIS", "Paul", [["eux", "la banque", "l'offre de prêt", 4]]],
  ["Thomas Garnier", "Murs de santé - Lyon", "OFFRE_ACCEPTEE", "Coralie", [["nous", "Coralie", "relancer le syndic pour les PV d'AG", 2]]],
  ["Lucie Arnaud", "Tabac - Bordeaux", "LOI_EN_COURS", "Nora", [["nous", "Nora", "rappeler l'agent", 12]]],
  ["Paul Vidal", "Restaurant - Nice", "FINANCEMENT_OK", "JulesB", []],
].map(([clients, dossier, statut, qui, ps], i) => ({
  objet: "exemple", id: String(i), exemple: true, clients, dossier, statut, suivi_par: [qui],
  priorite: prioriteDe(ps.map(([cote, q, texte, n], k) => ({ id: `${i}-${k}`, cote, qui: q, texte, echeance: jour(n), created_date: "2026-12-01" })), jour(0)),
}));

const prenom = (nom) => String(nom || "").trim().split(/\s+/)[0] || "";
const POINT = { a_sauver: "bg-alerte", on_attend: "bg-statut-bleu", dans_les_temps: "bg-menthe", rien_de_prevu: "bg-statut-gris" };
const cle = (c) => `${c.objet}:${c.id}`;

function EnTete({ mot, n, point }) {
  return (
    <div className="mb-2 flex items-baseline gap-2">
      {point && <span aria-hidden className={`h-2 w-2 flex-none translate-y-[-2px] rounded-full ${point}`} />}
      <h2 className="k-section-titre">{mot}</h2>
      <span className="text-[15px] tabular-nums text-brume">{n}</span>
    </div>
  );
}

function VersionB({ cartes, onOuvrir }) {
  const l = parPriorite(cartes);
  return (
    <div className="grid grid-cols-4 gap-0 max-lg:grid-cols-2">
      {GROUPES.map(([k, mot], i) => {
        const g = l.filter((c) => c.priorite.groupe === k);
        return (
          <section key={k} className={`flex min-w-0 flex-col px-4 ${i ? "border-l border-trait" : "pl-0"}`}>
            <EnTete mot={mot} n={g.length} point={POINT[k]} />
            <div className="flex flex-col gap-2.5">{g.length ? g.map((c) => <CarteDeal key={cle(c)} c={c} onOuvrir={onOuvrir} />) : <p className="m-0 py-3 text-[12.5px] text-brume">Rien ici.</p>}</div>
          </section>
        );
      })}
    </div>
  );
}

function VersionC({ cartes, onOuvrir, signature }) {
  const l = parPriorite(cartes);
  const urgents = l.filter((c) => c.priorite.groupe === "a_sauver");
  const reste = l.filter((c) => c.priorite.groupe !== "a_sauver");
  return (
    <div className="flex flex-col gap-8">
      <section>
        <EnTete mot={urgents.length ? "À faire maintenant" : "Rien d'urgent"} n={urgents.length} />
        <div className="grid grid-cols-2 gap-3 max-lg:grid-cols-1">
          {urgents.map((c) => (
            <article key={cle(c)} className="flex flex-col gap-3 rounded-[18px] bg-carte p-4">
              <button type="button" onClick={() => onOuvrir(c)} className="text-left" style={{ background: "transparent" }}>
                <span className="block text-[17px] text-encre">{nomDe(c)}{c.exemple && <span className="ml-2 text-[11px] text-brume">exemple</span>}</span>
                <span className="block text-[13px] text-ardoise">{MOTS[c.statut]} · {dossierDe(c)} · {prenom(c.suivi_par?.[0])}</span>
                <span className="mt-1.5 block text-[14px] leading-[1.4] text-alerte">{c.priorite.raison}</span>
              </button>
              <p className="m-0 line-clamp-4 whitespace-pre-line rounded-[12px] bg-encre/[0.04] px-3 py-2.5 text-[13px] leading-[1.5] text-craie">{messagePret({ carte: c, priorite: c.priorite, signature })}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => navigator.clipboard?.writeText(messagePret({ carte: c, priorite: c.priorite, signature }))} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe"><Copy className="h-3.5 w-3.5" />Copier le message</button>
                <button type="button" onClick={() => onOuvrir(c)} className="h-9 rounded-full border border-trait px-4 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Ouvrir</button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section>
        <EnTete mot="Le reste" n={reste.length} />
        <div className="grid grid-cols-3 gap-2.5 max-lg:grid-cols-2">{reste.map((c) => <CarteDeal key={cle(c)} c={c} onOuvrir={onOuvrir} avecGroupe />)}</div>
      </section>
    </div>
  );
}

export default function PlanchePriorites() {
  const user = useUser();
  const [version, setVersion] = useState("B");
  const [exemples, setExemples] = useState(true);
  const [ouvert, setOuvert] = useState(null);
  const { data, isLoading } = useQuery({ queryKey: ["suivi-transactions", ""], queryFn: () => base44.request("GET", "/api/suivi-transactions"), staleTime: 60_000, retry: false });
  const vrais = useMemo(() => (data?.cartes || []).filter((c) => c.priorite), [data]);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const cartes = exemples ? [...vrais, ...EXEMPLES] : vrais;
  const onOuvrir = (c) => { if (!c.exemple) setOuvert(cle(c)); };
  const carteOuverte = ouvert ? vrais.find((c) => cle(c) === ouvert) : null;
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 py-6 max-md:px-4">
      <header>
        <h1 className="k-titre-page m-0">Priorités : dispositions</h1>
        <p className="m-0 mt-1 text-[14px] text-ardoise">Les vrais deals en cours ({vrais.length}){exemples ? `, et ${EXEMPLES.length} exemples inventés pour voir chaque version remplie` : ""}. Rien ne s'enregistre ici.</p>
      </header>
      <div className="flex flex-wrap items-center gap-1.5">
        {VERSIONS.map(([v, mot]) => <button key={v} type="button" aria-pressed={v === version} onClick={() => setVersion(v)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{mot}</button>)}
        <span className="flex-1" />
        <button type="button" aria-pressed={exemples} onClick={() => setExemples((x) => !x)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">Avec des exemples</button>
      </div>
      <p className="m-0 max-w-[760px] text-[14.5px] leading-[1.55] text-craie">{AIDE[version]}</p>
      {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
        : version === "A" ? <Priorites cartes={cartes} ouvert={ouvert} onOuvrir={onOuvrir} />
        : version === "B" ? <VersionB cartes={cartes} onOuvrir={onOuvrir} />
        : version === "C" ? <VersionC cartes={cartes} onOuvrir={onOuvrir} signature={user?.full_name || ""} />
        : version === "D" ? <VersionD cartes={cartes} onOuvrir={onOuvrir} />
        : <VersionE cartes={cartes} onOuvrir={onOuvrir} />}
      {carteOuverte && <div className="fixed inset-y-0 right-0 z-[66] w-[520px] max-w-full"><PanneauDeal key={ouvert} carte={carteOuverte} onFermer={() => setOuvert(null)} onDetail={() => {}} /></div>}
    </div>
  );
}
