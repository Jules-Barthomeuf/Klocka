import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { useMesRelances } from "@/components/dashboard/RelancesDuJour";
import { ouvrirFiche } from "@/lib/fiche-dossier";

// Le mode appel des villes, sur la maquette de Jules (1er déc. 2026 : « en haut, le résumé de la session, juste sous le
// titre ; à droite de la carte d'appel actuelle, les prochains appels ; en bas, les recherches clients avec la tête du
// client, et les relances faites aujourd'hui, 0 sur 5, 10 sur 5 si on en fait dix »). Pas pour les relances : elles ont
// leur propre déroulé.
// Tout en cartes pleines (1er déc. 2026, Jules : « tout dans le même style, le truc Revolut, les cards pleines ») : fond
// `surface-pleine` arrondi à 16 px, sans verre ni bord ; les titres des parties posés sur la page, au-dessus.

const API = "/api/prospection/mode-appel";
const pl = (n, mot, mots = `${mot}s`) => (n > 1 ? mots : mot);

/** La journée, en haut : les appels sur l'objectif avec sa barre, puis les intéressés, les fiches promises, les relances dues. */
export function BarreDuJour() {
  const { data: d } = useQuery({ queryKey: ["mode-appel-aujourdhui"], queryFn: () => base44.request("GET", `${API}/aujourdhui`), refetchInterval: 60_000, retry: false });
  if (!d) return null;
  const part = d.objectif ? Math.min(1, d.appels / d.objectif) : 0;
  const Chiffre = ({ n, mot }) => (
    <span className="flex flex-none items-baseline gap-1.5">
      <span className="text-[22px] font-medium tabular-nums leading-none text-encre">{n}</span>
      <span className="text-[14.5px] text-craie">{mot}</span>
    </span>
  );
  return (
    <div className="rounded-[16px] k-carte-fond flex flex-wrap items-center gap-x-9 gap-y-4 px-6 py-4 max-md:px-4">
      <div className="flex min-w-[240px] flex-1 flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] text-craie">Aujourd'hui</span>
          <span className="text-[14px] tabular-nums text-ardoise"><span className="font-medium text-encre">{d.appels}</span> / {d.objectif} appels</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-relief" role="progressbar" aria-valuemin={0} aria-valuemax={d.objectif} aria-valuenow={d.appels} aria-label="Appels du jour">
          <div className="h-full rounded-full bg-menthe transition-[width] duration-500" style={{ width: `${Math.round(part * 100)}%` }} />
        </div>
      </div>
      <Chiffre n={d.interesses} mot={`${pl(d.interesses, "agent intéressé", "agents intéressés")}`} />
      <Chiffre n={d.fiches_promises} mot={pl(d.fiches_promises, "fiche promise", "fiches promises")} />
      <Chiffre n={d.relances_dues} mot={pl(d.relances_dues, "relance due", "relances dues")} />
    </div>
  );
}

// Le badge d'une agence de la file, à la couleur de son statut (une couleur, un sens : ambre = relancer, bleu = en cours).
const BADGE = {
  Relance: ["Relance", "bg-statut-ambre-fond text-statut-ambre"],
  "Contact donné": ["Contact donné", "bg-statut-ambre-fond text-statut-ambre"],
  "Jamais contactée": ["Premier appel", "bg-statut-bleu-fond text-statut-bleu"],
};
const badgeDe = (b) => BADGE[b] || (/tentative/i.test(b || "") ? [b, "bg-statut-gris-fond text-statut-gris"] : [b || "Premier appel", "bg-statut-bleu-fond text-statut-bleu"]);

/** Ce qu'on dit d'une agence en une ligne : la raison de la relance, le dernier échange, sinon ce qu'elle fait. */
function phraseDe(x) {
  if (x.raison) return x.raison.replace(/^Relance : /, "");
  if (x.historique?.[0]) return x.historique[0];
  if (x.annonces?.commerce) return `${x.annonces.commerce} annonce${x.annonces.commerce > 1 ? "s" : ""} de commerce`;
  const sp = { commerce: "Fait surtout du commerce", residentiel: "Surtout du résidentiel" }[x.pertinence?.specialite];
  if (sp) return [sp, x.secteur].filter(Boolean).join(" · ");
  return x.secteur || x.lieu || null;
}

const initiales = (nom) => String(nom || "").replace(/^Essai\s*·\s*/i, "").split(/[\s-]+/).filter((m) => /\p{L}/u.test(m)).slice(0, 2).map((m) => m[0].toUpperCase()).join("") || "?";

/** « Ensuite », à droite de la carte : les agences suivantes de la file, et combien il en reste. Une seule carte pleine
 * (1er déc. 2026, Jules : « mets juste dans une card deux trois et ensuite Tout voir, là ça se déplie complètement ») :
 * les trois suivantes en lignes, puis « Tout voir » déplie toute la file dans la même carte. */
export function Ensuite({ agences = [], remplir = false }) {
  const [tout, setTout] = useState(false);
  const file = agences.slice(1);
  const reste = file.length;
  // Seulement quand il reste quelque chose (1er déc. 2026, Jules).
  if (!reste) return null;
  const montrees = tout ? file : file.slice(0, 3);
  return (
    // `remplir` : sur ordinateur, la carte prend la hauteur de l'en-tête de l'agence, à sa gauche, sans la pousser ;
    // dépliée, la file défile dans la carte (1er déc. 2026, Jules).
    <aside className={`flex flex-col gap-3 ${remplir ? "xl:absolute xl:inset-0" : ""}`} aria-label="Les prochains appels">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="m-0 text-[17px] font-medium text-encre">Ensuite</h3>
        <span className="text-[13.5px] tabular-nums text-ardoise">{reste} {pl(reste, "restante")}</span>
      </div>
      <div className={`overflow-hidden rounded-[16px] k-carte-fond ${remplir ? "xl:flex xl:min-h-0 xl:flex-1 xl:flex-col" : ""}`}>
        {/* Repliée, les trois lignes se partagent la hauteur de la carte, à parts égales (2 déc. 2026, Jules : « les trois
            lignes doivent faire la même taille ») ; dépliée, chacune reprend sa hauteur et la file défile. */}
        <ul className={`m-0 list-none divide-y divide-trait p-0 ${remplir ? `xl:min-h-0 xl:flex-1 xl:overflow-y-auto ${tout ? "" : "xl:flex xl:flex-col"}` : ""}`}>
          {montrees.map((x) => {
            const [mot, teinte] = badgeDe(x.badge);
            // Un premier appel n'a ni badge ni ligne dessous (1er déc. 2026, Jules : « enlève Premier appel et le truc
            // dessous ») : le nom seul ; une relance ou une tentative garde son badge et sa raison.
            const premier = mot === "Premier appel";
            const phrase = premier ? null : phraseDe(x);
            return (
              <li key={x.id} className={`flex flex-col gap-1 px-4 py-3 ${remplir && !tout ? "xl:flex-1 xl:basis-0 xl:justify-center" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 break-words text-[15px] leading-[1.3] text-encre">{x.nom}</span>
                  {!premier && <span className={`flex-none rounded-full px-2.5 py-1 text-[12px] leading-none ${teinte}`}>{mot}</span>}
                </div>
                {phrase && <span className="line-clamp-2 text-[13.5px] leading-[1.45] text-craie">{phrase}</span>}
              </li>
            );
          })}
        </ul>
        {reste > 3 && (
          <button type="button" onClick={() => setTout((v) => !v)} aria-expanded={tout}
            className="w-full border-t border-trait px-4 py-3 text-left text-[13.5px] text-craie transition-colors hover:bg-relief/50 hover:text-encre" style={{ background: "transparent" }}>
            {tout ? "Replier" : `Tout voir · ${reste}`}
          </button>
        )}
      </div>
    </aside>
  );
}

/** Les clients qui cherchent dans la ville, chacun avec sa tête et sa recherche ; sans le profil (1er déc. 2026, Jules :
 * « c'est toujours la même chose »). */
export function ClientsDeLaZone({ clients = [], recherches = [], colonnes = "sm:grid-cols-2" }) {
  // Triés pour l'appel (1er déc. 2026, Jules : « on lit 8 cartes pour en utiliser 2 ») : ceux de la ville et de la région
  // d'abord, avec leur repère « Correspond à Nice » ; ceux qui cherchent partout en France repliés derrière une ligne.
  const [partout, setPartout] = useState(false);
  const proches = clients.filter((c) => !c.partout);
  const loin = clients.filter((c) => c.partout);
  const montres = partout || !proches.length ? clients : proches;
  if (!clients.length && !recherches.length) return null;
  const Carte = ({ c }) => (
    <li className={`flex items-start gap-3 rounded-[16px] k-carte-fond px-4 py-3.5 ${c.fiche ? "cursor-pointer transition-opacity hover:opacity-90" : ""}`} onClick={c.fiche ? () => ouvrirFiche(c.fiche, { nom: c.nom }) : undefined}>
      {c.photo
        ? <img src={c.photo} alt="" loading="lazy" className="h-10 w-10 flex-none rounded-full bg-relief object-cover object-[50%_25%]" />
        : <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-full bg-menthe/15 text-[13.5px] font-medium text-menthe">{initiales(c.nom)}</span>}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-[15px] font-medium text-encre">{c.nom}</span>
        <span className="text-[13.5px] leading-[1.45] text-craie">{c.recherche}</span>
        {c.correspond && <span className="mt-1 self-start rounded-full bg-menthe/15 px-2 py-0.5 text-[12px] text-menthe">Correspond à {c.correspond}</span>}
      </span>
    </li>
  );
  return (
    <section className="flex flex-col gap-3">
      <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Recherches clients</h3>
      {clients.length ? (
        <>
          <ul className={`m-0 grid list-none gap-3 p-0 ${colonnes}`}>
            {montres.map((c) => <Carte key={c.id} c={c} />)}
          </ul>
          {proches.length > 0 && loin.length > 0 && (
            <button type="button" onClick={() => setPartout((v) => !v)} className="self-start px-1 text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>
              {partout ? "Ne garder que ceux de la zone" : `${loin.length} autre${loin.length > 1 ? "s" : ""} client${loin.length > 1 ? "s" : ""} cherche${loin.length > 1 ? "nt" : ""} partout en France`}
            </button>
          )}
        </>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 rounded-[16px] k-carte-fond px-4 py-3.5">
          {recherches.map((r) => <li key={r} className="text-[14px] leading-[1.45] text-craie">{r}</li>)}
        </ul>
      )}
    </section>
  );
}

/**
 * En bas, à droite : les relances du jour (redessinées le 1er déc. 2026, Jules : « j'aime pas comment c'est »). Une carte,
 * au dessin de « À faire » : le titre et le compte posés au-dessus, comme « Ensuite » (« 2 / 5 », au-delà le compte
 * continue, 10 / 5) ; cinq segments qui se remplissent ; dessous, les relances du lot, cochées quand elles sont faites. Un clic
 * ouvre le mode appel sur les miennes.
 */
export function RelancesFaites({ courante = null }) {
  const navigate = useNavigate();
  const { data: d } = useQuery({ queryKey: ["mode-appel-aujourdhui"], queryFn: () => base44.request("GET", `${API}/aujourdhui`), refetchInterval: 60_000, retry: false });
  const { data: mr } = useMesRelances();
  if (!d && !mr) return null;
  // Le compte suit la liste montrée (1er déc. 2026, Jules : « 2 / 5 alors que la liste en montre 3 ») : les relances du lot
  // du jour, faites sur toutes ; cinq segments seulement quand le lot en compte cinq.
  const lot = mr?.lot || [];
  const faites = lot.filter((x) => x.fait).length;
  const sur = lot.length || d?.relances_objectif || 5;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="m-0 text-[17px] font-medium text-encre">Relances du jour</h3>
        <span className="text-[13.5px] tabular-nums text-ardoise"><span className="text-encre">{faites}</span> / {sur}</span>
      </div>
    <button type="button" onClick={() => navigate(`${createPageUrl("Prospection")}?relances=1`)} aria-label="Ouvrir mes relances du jour"
      className="k-carte-fond flex w-full flex-col gap-3 rounded-[16px] px-4 pb-3 pt-4 text-left transition-opacity hover:opacity-95">
      <span className="flex w-full gap-1.5" aria-hidden>
        {Array.from({ length: sur }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < faites ? "bg-menthe" : "bg-relief"}`} />)}
      </span>
      {lot.length > 0 && (
        <span className="flex w-full flex-col">
          {lot.map((x) => (
            <span key={x.cle} className="flex items-start gap-3 py-[5px]">
              <span className={`mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] ${x.fait ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent"}`}>
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className={`min-w-0 flex-1 truncate text-[14.5px] leading-[1.4] ${x.fait ? "text-ardoise line-through decoration-ardoise" : "text-encre"}`}>{[x.nom, x.agence && x.agence !== x.nom ? x.agence : null].filter(Boolean).join(" · ")}</span>
              {/* La relance ouverte dans le mode appel (1er déc. 2026). */}
              {courante && x.cle === courante && !x.fait && <span className="flex-none rounded-full bg-menthe/15 px-2 py-0.5 text-[12px] text-menthe">En cours</span>}
            </span>
          ))}
        </span>
      )}
      {faites > sur && <span className="text-[13px] text-menthe">{faites - sur} de plus que l'objectif</span>}
    </button>
    </section>
  );
}
