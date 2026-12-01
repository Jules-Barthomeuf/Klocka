import React, { useState } from "react";
import { Check, Mic, Phone } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import FondHalo from "@/components/projet/FondHalo";

// La planche des cartes (1er déc. 2026, Jules : « une planche avec le fond halo mais les cards comme sans halo, donc
// grises, style Revolut ; c'est ça que j'appelle une carte »). Le halo est posé ici quel que soit le réglage du compte,
// et les cartes sont pleines (`surface-pleine`, rayon 16, sans bord ni ombre ni flou) ; « Verre » montre les mêmes en
// verre pour comparer. Des données d'exemple, au dessin du mode appel et de « À faire ». Réservée à l'équipe, hors menu.

const PLEINE = "rounded-[16px] bg-surface-pleine";
const VERRE = "rounded-[16px] border border-bord-doux bg-[var(--k-surface)] shadow-lg backdrop-blur-xl";

const ENSUITE = [
  ["Cabinet Kermarrec", "Relance", "bg-statut-ambre-fond text-statut-ambre", "Appelé il y a 32 jours, avait évoqué un local rue de Saint-Malo"],
  ["Rennes Commerces & Bureaux", "Premier appel", "bg-statut-bleu-fond text-statut-bleu", "Fait surtout du commerce en centre-ville"],
  ["Bretagne Entreprises", "Relance", "bg-statut-ambre-fond text-statut-ambre", "Le gérant a demandé qu'on rappelle aujourd'hui"],
  ["Ouest Immo Pro", "Premier appel", "bg-statut-bleu-fond text-statut-bleu", "4 collaborateurs, locaux commerciaux à Vitré"],
];
const CLIENTS = [["Anne Roux", "Murs de commerce, 300 k€ à 600 k€", "Investisseur privé"], ["Paul Martin", "Murs de pharmacie, jusqu'à 1,2 M€, Bretagne", "Family office"]];
const AFAIRE = [["En retard", [["Rappeler Nora Benali", "28 nov."], ["Envoyer le bail à Paul", "29 nov."]]], ["Aujourd'hui", [["Point avec Coralie", "Aujourd'hui"]]]];

export default function PlancheCartes() {
  const user = useUser();
  const [style, setStyle] = useState("pleine");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const C = style === "pleine" ? PLEINE : VERRE;
  const Titre = ({ children, droite = null }) => (
    <div className="flex items-baseline justify-between gap-3 px-1">
      <h3 className="m-0 text-[17px] font-medium text-encre">{children}</h3>
      {droite}
    </div>
  );

  return (
    <div className="relative min-h-screen">
      <FondHalo />
      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-6 py-8 max-md:px-4">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="m-0 flex-1 text-[26px] font-normal text-encre">Planche des cartes</h1>
          <div className={`flex h-9 items-center gap-0.5 p-[3px] ${style === "pleine" ? "rounded-[12px] bg-surface-pleine" : "rounded-[12px] border border-bord-doux bg-[var(--k-surface)] backdrop-blur-xl"}`} role="group" aria-label="Style des cartes">
            {[["pleine", "Cartes pleines"], ["verre", "Verre"]].map(([v, mot]) => (
              <button key={v} type="button" onClick={() => setStyle(v)} aria-pressed={style === v}
                className={`inline-flex h-[30px] items-center rounded-[9px] px-3 text-[13.5px] transition-colors ${style === v ? "bg-pervenche/30 text-encre" : "text-craie hover:text-encre"}`} style={style === v ? undefined : { background: "transparent" }}>
                {mot}
              </button>
            ))}
          </div>
        </div>
        <p className="m-0 -mt-2 text-[13.5px] text-ardoise">Le fond halo est toujours posé ici. Les données sont des exemples.</p>

        {/* La journée */}
        <div className={`${C} flex flex-wrap items-center gap-x-9 gap-y-4 px-6 py-4`}>
          <div className="flex min-w-[240px] flex-1 flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[14px] text-craie">Aujourd'hui</span>
              <span className="text-[14px] tabular-nums text-ardoise"><span className="font-medium text-encre">6</span> / 15 appels</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-relief"><div className="h-full w-[40%] rounded-full bg-menthe" /></div>
          </div>
          {[[2, "agents intéressés"], [1, "fiche promise"], [3, "relances dues"]].map(([n, mot]) => (
            <span key={mot} className="flex items-baseline gap-1.5"><span className="text-[22px] font-medium tabular-nums leading-none text-encre">{n}</span><span className="text-[14.5px] text-craie">{mot}</span></span>
          ))}
        </div>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* La carte d'appel */}
          <div className={`${C} flex flex-col`}>
            <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-5">
              <p className="m-0 text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Agence du Port</p>
              <div className="flex items-center gap-2.5">
                <button type="button" className="inline-flex h-10 items-center gap-2 rounded-full bg-menthe px-5 text-[14.5px] text-sur-menthe"><Phone className="h-4 w-4" strokeWidth={1.8} />Appeler</button>
                <button type="button" className="h-10 rounded-full border border-bord-doux px-5 text-[14.5px] text-craie" style={{ background: "transparent" }}>Passer</button>
              </div>
            </div>
            <div className="grid gap-4 border-t border-trait px-6 py-5 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <span className="grid h-16 w-16 flex-none place-items-center rounded-full bg-rail-actif text-[18px] text-craie">AM</span>
                <span className="flex flex-col gap-1"><span className="text-[17px] text-encre">Alexis Martin</span><span className="text-[13.5px] text-ardoise">Gérant</span><span className="text-[14px] tabular-nums text-encre">06 12 34 56 78</span></span>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12.5px] text-ardoise">Déjà en contact</span>
                <span className="text-[14.5px] leading-[1.5] text-craie">12/10 · Coralie · Pas de bien pour l'instant. Rappeler début décembre pour un local quai Duguay-Trouin.</span>
              </div>
            </div>
          </div>

          {/* Ensuite */}
          <aside className="flex flex-col gap-3">
            <Titre droite={<span className="text-[13.5px] tabular-nums text-ardoise">81 restantes</span>}>Ensuite</Titre>
            {ENSUITE.map(([nom, badge, teinte, phrase]) => (
              <div key={nom} className={`${C} flex flex-col gap-1.5 px-4 py-3.5`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[15.5px] leading-[1.3] text-encre">{nom}</span>
                  <span className={`flex-none rounded-full px-2.5 py-1 text-[12px] leading-none ${teinte}`}>{badge}</span>
                </div>
                <span className="text-[13.5px] leading-[1.45] text-craie">{phrase}</span>
              </div>
            ))}
          </aside>
        </div>

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="flex flex-col gap-3">
            <Titre>Recherches clients</Titre>
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
              {CLIENTS.map(([nom, recherche, profil]) => (
                <li key={nom} className={`${C} flex items-start gap-3 px-4 py-3.5`}>
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-menthe/15 text-[13.5px] font-medium text-menthe">{nom.split(" ").map((m) => m[0]).join("")}</span>
                  <span className="flex flex-col gap-0.5"><span className="text-[15px] font-medium text-encre">{nom}</span><span className="text-[13.5px] text-craie">{recherche}</span><span className="text-[12.5px] text-ardoise">{profil}</span></span>
                </li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3">
            <Titre>Relances faites aujourd'hui</Titre>
            <div className={`${C} flex flex-col gap-3 px-5 py-4`}>
              <span className="flex items-baseline gap-1.5"><span className="text-[30px] font-medium tabular-nums leading-none text-encre">2</span><span className="text-[16px] tabular-nums text-ardoise">/ 5</span></span>
              <div className="h-1.5 overflow-hidden rounded-full bg-relief"><div className="h-full w-[40%] rounded-full bg-menthe" /></div>
            </div>
          </section>
        </div>

        {/* « À faire » et le sélecteur du coin */}
        <div className="grid items-start gap-4 md:grid-cols-[360px_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <Titre>À faire</Titre>
            <section className={`${C} px-4 pb-2 pt-3`}>
              <div className="flex items-center gap-2 pb-1"><h4 className="m-0 flex-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">Relances</h4><span className="text-[13.5px] tabular-nums text-ardoise">2 / 5</span></div>
              {[["Nice Port", true], ["Nicolas Parroche", true], ["Agence De St Malo Blot Commerce", false]].map(([nom, fait]) => (
                <div key={nom} className="flex items-start gap-3 py-[7px]">
                  <span className={`mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] ${fait ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent"}`}><Check className="h-3 w-3" strokeWidth={3} /></span>
                  <span className={`text-[15px] leading-[1.4] ${fait ? "text-ardoise line-through" : "text-encre"}`}>{nom}</span>
                </div>
              ))}
            </section>
            {AFAIRE.map(([titre, lignes]) => (
              <section key={titre} className={`${C} px-4 pb-2 pt-3`}>
                <h4 className="m-0 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">{titre}</h4>
                {lignes.map(([t, d]) => (
                  <div key={t} className="flex items-start gap-3 py-[7px]">
                    <span className="mt-[3px] h-[17px] w-[17px] flex-none rounded-[5px] border-[1.5px] border-bord-vif" />
                    <span className="min-w-0 flex-1 text-[15px] leading-[1.4] text-encre">{t}</span>
                    <span className={`text-[13.5px] tabular-nums ${titre === "En retard" ? "text-menthe" : "text-ardoise"}`}>{d}</span>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <div className="flex flex-col gap-3">
            <Titre>Le coin de l'assistant</Titre>
            <div className={`flex h-9 items-center gap-0.5 self-start p-[3px] ${style === "pleine" ? "rounded-[12px] bg-surface-pleine" : "rounded-[12px] border border-bord-doux bg-[var(--k-surface)] backdrop-blur-xl"}`}>
              <span className="grid h-[30px] w-[34px] place-items-center text-craie"><Mic className="h-4 w-4" strokeWidth={1.8} /></span>
              <span className="inline-flex h-[30px] items-center rounded-[9px] px-3 text-[13.5px] text-craie">Note</span>
              <span className="inline-flex h-[30px] items-center rounded-[9px] px-3 text-[13.5px] text-craie">Fiches</span>
              <span className="inline-flex h-[30px] items-center gap-1.5 rounded-[9px] bg-pervenche/30 px-3 text-[13.5px] text-encre">À faire <span className="text-menthe">3</span></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
