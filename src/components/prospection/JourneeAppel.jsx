import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Check, Mail, Phone, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { useMesRelances } from "@/components/dashboard/RelancesDuJour";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { teteEssai, tetesEssai } from "@/lib/tetes-essai";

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

/** La ville d'une agence de la file (« Toulon » dans « Toulon · 83000 »). */
const villeDe = (x) => x.ville || String(x.lieu || "").split(" · ")[0] || null;

// La carte des tableaux du dossier (`k-card`, 6 déc. 2026, Jules : « le design du simulateur et du dossier ») : lignes
// 15/22 à 22 px des bords, filet `trait` entre elles, survol à peine marqué.
const CARTE = "k-card";

/**
 * « Ensuite », à droite de la carte (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) : les
 * trois agences suivantes en lignes numérotées (leur rang dans la ville, `rang` étant celui de l'agence ouverte), le nom
 * en 15 et dessous « ville · ce qu'on en sait » en 13 gris ; « Tout voir » déplie toute la file dans la même carte.
 */
// `restantes` : ce qui reste dans la ville après l'agence ouverte ; la file en compte parfois moins (passées à demain,
// tenues par un collègue, déjà en contact sans relance due) : l'écart se dit (4 déc. 2026, Jules : « 77 au lieu de 80 »).
// `etire` : la carte descend jusqu'au bas de sa rangée (pendant l'appel, alignée sur la transcription).
export function Ensuite({ agences = [], rang = null, restantes = null, etire = false }) {
  const [tout, setTout] = useState(false);
  const file = agences.slice(1);
  const reste = file.length;
  // Seulement quand il reste quelque chose (1er déc. 2026, Jules).
  if (!reste) return null;
  const montrees = tout ? file : file.slice(0, 3);
  const ecart = restantes != null ? Math.max(0, restantes - reste) : 0;
  return (
    <section className={`flex flex-col gap-3 ${etire ? "flex-auto" : ""}`} aria-label="Les prochains appels">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Ensuite</h3>
        <span className="k-section-info tabular-nums" title={ecart > 0 ? `${ecart} ${pl(ecart, "agence")} de côté pour l'instant : passée${ecart > 1 ? "s" : ""} à demain, tenue${ecart > 1 ? "s" : ""} par un collègue ou déjà en contact sans relance due` : undefined}>
          {reste} à appeler{ecart > 0 && <> · {ecart} de côté</>}
        </span>
      </div>
      <div className={`${CARTE} ${etire ? "flex flex-auto flex-col" : ""}`}>
        <ul className={`m-0 list-none p-0 ${etire ? "flex-auto" : ""} ${tout ? "max-h-[520px] overflow-y-auto [scrollbar-width:none]" : ""}`}>
          {montrees.map((x, k) => {
            const [mot] = badgeDe(x.badge);
            // Un premier appel : « jamais appelée » ; une relance ou une tentative : sa raison.
            const phrase = mot === "Premier appel" ? "jamais appelée" : phraseDe(x);
            return (
              <li key={x.id} className={`flex items-center gap-3 px-[22px] py-3.5 transition-colors hover:bg-encre/[0.025] ${k ? "border-t border-trait" : ""}`}>
                <span className="w-[22px] flex-none font-titre text-[13px] tabular-nums text-ardoise">{rang ? rang + k + 1 : k + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-[22px] text-encre">{x.nom}</span>
                  <span className="block truncate text-[13px] leading-[18px] text-ardoise">{[villeDe(x), phrase].filter(Boolean).join(" · ")}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {reste > 3 && (
          <button type="button" onClick={() => setTout((v) => !v)} aria-expanded={tout}
            className="w-full border-t border-trait px-[22px] pb-4 pt-3.5 text-left text-[14px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            {tout ? "Replier" : `Tout voir · ${reste}`}
          </button>
        )}
      </div>
    </section>
  );
}

/** Pure : une recherche client en deux parts, ce qu'elle cherche et le budget (« 200 k€ à 250 k€ »), pour les anciennes données. */
function enDeux(recherche) {
  const parts = String(recherche || "").split(/,\s+/).map((x) => x.trim()).filter(Boolean);
  const i = parts.findIndex((x) => /€/.test(x));
  return { quoi: parts.filter((_, k) => k !== i).join(", "), budget: i >= 0 ? parts[i].replace(/^de\s+/, "") : null };
}

const entier = (n) => Math.round(n).toLocaleString("fr-FR");
const enM = (n) => (Math.round(n / 1e5) / 10).toLocaleString("fr-FR");
/**
 * Pure : le budget d'un client en { nombre, unite } (4 déc. 2026, Jules : « 450 000 – 600 000 € », les euros complets
 * sous le million ; au-delà la règle des millions, « 1,1 – 1,7 M€ », « 850 000 € – 1,2 M€ »). Rien sans budget.
 */
export function budgetLisible({ budget_min: lo = null, budget_max: hi = null, budget = null } = {}) {
  const ecrire = (n) => (n >= 1e6 ? { nombre: enM(n), unite: "M€" } : { nombre: entier(n), unite: "€" });
  if (lo && hi) {
    if (lo >= 1e6 || hi < 1e6) { const u = ecrire(hi).unite; return { nombre: `${ecrire(lo).nombre} – ${ecrire(hi).nombre}`, unite: u }; }
    return { nombre: `${entier(lo)} € – ${enM(hi)}`, unite: "M€" };
  }
  if (hi) { const x = ecrire(hi); return { nombre: `jusqu'à ${x.nombre}`, unite: x.unite }; }
  if (lo || budget) return ecrire(lo || budget);
  return null;
}

/** Pure : le nom montré d'un client ; pour un couple (« Davy Rocher & Sandrine Martin »), le premier seul. */
export const nomCourt = (nom) => String(nom || "").split(/\s+(?:&|et)\s+/i)[0].trim();

// Le contour de la France, simplifié, en longitude et latitude : la vignette et la grande carte le projettent de la même
// façon, si bien qu'une ville géocodée tombe à sa place.
const CONTOUR = [[2.55, 51.09], [3.15, 50.78], [4.15, 50.25], [4.8, 50.15], [5.4, 49.6], [6.36, 49.46], [7.0, 49.15], [8.2, 48.97], [7.6, 47.6], [7.0, 47.45], [6.1, 46.15], [6.8, 45.9], [7.1, 45.2], [7.0, 44.2], [7.53, 43.78], [7.25, 43.7], [6.6, 43.15], [5.9, 43.1], [5.35, 43.3], [4.65, 43.35], [4.0, 43.55], [3.1, 43.1], [3.15, 42.43], [2.2, 42.4], [1.4, 42.6], [0.7, 42.8], [-0.3, 42.85], [-1.4, 43.25], [-1.8, 43.38], [-1.45, 44.0], [-1.25, 44.65], [-1.15, 45.6], [-1.2, 46.15], [-2.15, 46.85], [-2.2, 47.25], [-3.0, 47.5], [-4.35, 47.8], [-4.75, 48.35], [-4.0, 48.7], [-3.0, 48.8], [-2.0, 48.65], [-1.55, 48.65], [-1.6, 49.2], [-1.9, 49.7], [-1.25, 49.7], [-1.1, 49.35], [0.1, 49.45], [1.2, 49.95], [1.6, 50.4], [1.6, 50.9], [2.37, 51.05]];
const CORSE = [[9.4, 43.0], [9.55, 42.6], [9.4, 41.4], [8.8, 41.6], [8.6, 42.3], [9.0, 42.8]];
/** Pure : un point (longitude, latitude) dans le carré 0-100 de la carte. */
export const projeter = (lon, lat) => [(lon + 5.3) * 6.9, (51.4 - lat) * 9.6];
const chemin = (pts) => `M${pts.map(([lo, la]) => projeter(lo, la).map((v) => v.toFixed(1)).join(" ")).join(" L")} Z`;
const FRANCE = chemin(CONTOUR);
const FRANCE_CORSE = chemin(CORSE);

function DessinFrance({ trait = 3, plein = false }) {
  return (
    <>
      <path d={FRANCE} fill={plein ? "currentColor" : "none"} fillOpacity={plein ? 0.14 : 0} stroke="currentColor" strokeWidth={trait} strokeLinejoin="round" />
      <path d={FRANCE_CORSE} fill={plein ? "currentColor" : "none"} fillOpacity={plein ? 0.14 : 0} stroke="currentColor" strokeWidth={trait} strokeLinejoin="round" />
    </>
  );
}

/**
 * La carte d'un client, au-dessus de la vignette (4 déc. 2026, Jules : « on clique sur la petite carte de France, on voit
 * la carte au-dessus, là où il vit si on le sait, et un cercle là où il cherche ; toute la France : le cercle partout »).
 * En portail, pour sortir de la carte du client ; se ferme d'un clic dehors ou d'Échap.
 */
function CarteDuClient({ c, ancre, onFermer }) {
  const ref = useRef(null);
  const q = useQuery({ queryKey: ["carte-client", c.id], queryFn: () => base44.request("GET", `/api/prospection/mode-appel/clients/${encodeURIComponent(c.id)}/carte`), staleTime: 3600_000, retry: false });
  useEffect(() => {
    const fermer = (e) => { if (!ref.current?.contains(e.target) && !ancre?.contains(e.target)) onFermer(); };
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("keydown", echap);
    window.addEventListener("scroll", onFermer, true);
    return () => { document.removeEventListener("mousedown", fermer); document.removeEventListener("keydown", echap); window.removeEventListener("scroll", onFermer, true); };
  }, []);
  const r = ancre?.getBoundingClientRect();
  if (!r) return null;
  const d = q.data;
  const ici = c.partout ? "Toute la France" : c.zone || c.correspond || null;
  return createPortal(
    <div ref={ref} role="dialog" aria-label={`Où cherche ${c.nom}`}
      className="fixed z-[80] w-[340px] rounded-[24px] border border-card-border bg-panel-solid p-5 text-encre shadow-[0_24px_60px_rgb(0_0_0/0.55)] duration-200 animate-in fade-in-0 slide-in-from-bottom-2"
      style={{ left: Math.min(window.innerWidth - 352, Math.max(12, r.left + r.width / 2 - 170)), bottom: window.innerHeight - r.top + 12 }}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[12px] text-ardoise">Vit à</div>
          <div className="truncate font-titre text-[22px] font-medium leading-7 tracking-[-0.02em]">{d?.lieu_vie || "Pas connu"}</div>
        </div>
        <div className="min-w-0 text-right text-[13px] leading-[18px] text-ardoise">Cherche à<br /><span className="text-encre">{ici || "—"}</span></div>
      </div>
      <svg viewBox="0 0 106 102" className="mt-3 h-[260px] w-full text-encre" aria-hidden>
        {d?.partout || (!d && c.partout)
          ? <><DessinFrance trait={0.8} plein /><circle cx={52} cy={50} r={47} fill="none" stroke="currentColor" strokeWidth="0.8" strokeDasharray="2 2" opacity=".7" /></>
          : <DessinFrance trait={0.8} />}
        {(d?.zones || []).map((z) => { const [x, y] = projeter(z.lon, z.lat); return <g key={z.nom}><circle cx={x} cy={y} r={5} fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeWidth="0.8" /></g>; })}
        {d?.domicile && (() => { const [x, y] = projeter(d.domicile.lon, d.domicile.lat); return <circle cx={x} cy={y} r={1.8} fill="currentColor" />; })()}
      </svg>
      <div className="mt-2 flex gap-4 text-[12px] text-ardoise">
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-encre" />Domicile</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-ardoise" />Zone recherchée</span>
        {q.isLoading && <span className="ml-auto">…</span>}
      </div>
    </div>, document.body);
}

/**
 * La France au milieu d'un client ouvert, entre la photo et le texte (4 déc. 2026, Jules : « juste la forme blanche, sans
 * rien autour ; on passe la souris dessus et ça affiche ce qu'on voit au clic ») : le survol ouvre la carte du client
 * au-dessus, un clic la garde ouverte.
 */
function VignetteFrance({ c, className = "" }) {
  const [survol, setSurvol] = useState(false);
  const [epinglee, setEpinglee] = useState(false);
  const ref = useRef(null);
  const ouverte = survol || epinglee;
  return (
    <>
      <button ref={ref} type="button" aria-expanded={ouverte} aria-label={`Où vit et où cherche ${c.nom}`}
        onMouseEnter={() => setSurvol(true)} onMouseLeave={() => setSurvol(false)} onFocus={() => setSurvol(true)} onBlur={() => setSurvol(false)}
        onClick={(e) => { e.stopPropagation(); setEpinglee((v) => !v); }}
        className={`grid h-[76px] w-[76px] place-items-center p-0 text-encre transition-[opacity,transform] duration-300 hover:scale-105 ${ouverte ? "opacity-100" : "opacity-80"} ${className}`} style={{ background: "transparent" }}>
        <svg viewBox="0 0 106 102" className="h-full w-full" aria-hidden><DessinFrance trait={2.6} /></svg>
      </button>
      {ouverte && <CarteDuClient c={c} ancre={ref.current} onFermer={() => { setSurvol(false); setEpinglee(false); }} />}
    </>
  );
}

/** Le budget : « 800 000 € – 1,5 M€ », le tiret bien détaché, l'unité petite et grise. */
function Budget({ b }) {
  const [de, a] = b.nombre.split(" – ");
  const petit = (t) => String(t).replace(/ (€|M€)$/, "");
  const uniteDe = / €$/.test(de || "") ? "€" : null;
  return (
    <span className="whitespace-nowrap font-titre text-[19px] text-encre">
      {a != null ? (
        <>{petit(de)}{uniteDe && <span className="ml-[0.18em] text-[0.6em] text-ardoise">{uniteDe}</span>}<span className="mx-2.5 text-ardoise">–</span>{a}</>
      ) : b.nombre}
      <span className="ml-[0.18em] text-[0.6em] text-ardoise">{b.unite}</span>
    </span>
  );
}

/** Un client de l'accordéon : fermé, son rang en filigrane et son nom en vertical ; ouvert, sa recherche à droite. */
function ClientAccordeon({ c, rang, on }) {
  const ancien = enDeux(c.recherche);
  const quoi = c.quoi || ancien.quoi || "Murs de commerce";
  const budget = budgetLisible(c);
  const nom = nomCourt(c.nom);
  const [prenom, ...reste] = nom.split(/\s+/);
  const ouvrir = c.fiche ? () => ouvrirFiche(c.fiche, { nom: c.nom }) : undefined;
  const filigrane = { backgroundImage: "var(--k-ghost-grad)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" };
  // La photo à gauche, pleine, qui se fond dans le fond sombre de la carte vers la droite (4 déc. 2026, Jules) : un dégradé
  // posé dessus, pas une photo rendue transparente (ce qui la grisait) ; sans photo, les initiales sur le même panneau.
  return (
    <li className={`k-acc-item ${on ? "on" : ""}`} data-fiche={c.fiche ? "" : undefined} onClick={ouvrir}>
      <div className="absolute inset-0 overflow-hidden rounded-[23px]">
        {/* Fermé : la photo en gris à 30 %, le rang, le nom de bas en haut. */}
        <div className="k-acc-ferme absolute inset-0">
          {c.photo && (
            <>
              <img src={c.photo} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[50%_25%] opacity-30" />
              {/* Le voile de la maquette : le nom reste lisible sur la photo. */}
              <div aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(rgb(var(--k-fond-rgb) / .25), rgb(var(--k-fond-rgb) / .8))" }} />
            </>
          )}
          <span aria-hidden className="pointer-events-none absolute left-2.5 top-[-8px] select-none font-titre text-[84px] font-medium leading-none tracking-[-0.06em]" style={filigrane}>{rang}</span>
          <div className="k-acc-vertical absolute bottom-5 left-5 max-h-[150px] font-titre text-[14px] font-medium uppercase leading-[19px] tracking-[0.14em] text-encre" title={c.nom}>
            <span className="block overflow-hidden text-ellipsis whitespace-nowrap">{prenom}</span>
            {reste.length > 0 && <span className="block overflow-hidden text-ellipsis whitespace-nowrap">{reste.join(" ")}</span>}
          </div>
        </div>
        {/* Ouvert : la photo (ou les initiales) à gauche, la recherche à droite. */}
        <div className="k-acc-ouvert absolute inset-0 md:min-w-[500px]">
          {c.photo
            ? (
              <div aria-hidden className="absolute inset-y-0 left-0 w-[min(360px,58%)] [mask-image:linear-gradient(90deg,#000_0%,#000_62%,transparent_100%)]">
                <img src={c.photo} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_22%]" />
                {/* Assombrie vers la droite puis effacée : elle se fond dans le noir, sans trait ni voile gris. */}
                <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgb(var(--k-surface-pleine-rgb) / 0) 0%, rgb(var(--k-surface-pleine-rgb) / 0) 35%, rgb(var(--k-surface-pleine-rgb) / .6) 65%, rgb(var(--k-surface-pleine-rgb) / .9) 100%)" }} />
              </div>
            )
            : (
              <div aria-hidden className="absolute inset-y-0 left-0 grid w-[min(340px,55%)] place-items-center" style={{ background: "linear-gradient(90deg, var(--k-ctl) 0%, var(--k-ctl) 45%, transparent 100%)" }}>
                <span className="select-none font-titre text-[96px] font-medium leading-none tracking-[-0.04em] text-ardoise">{initiales(nom)}</span>
              </div>
            )}
          {/* La France au milieu, entre la photo et le texte. */}
          <div className="absolute left-1/2 top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 max-md:hidden"><VignetteFrance c={c} /></div>
          <div className="k-acc-texte absolute inset-y-0 left-[min(280px,45%)] right-0 flex min-w-0 flex-col items-end px-[22px] py-5 text-right">
            <div style={{ "--k-rang": 0 }} className="min-w-0 max-w-full">
              <div className="truncate font-titre text-[22px] font-medium leading-[27px] tracking-[-0.02em] text-encre" title={c.nom}>{nom}</div>
              <div className="mt-0.5 text-[13px] text-ardoise">{c.profil || "Client"}</div>
            </div>
            <div style={{ "--k-rang": 1 }} className="mt-auto text-[12px] text-ardoise">Recherche</div>
            <div style={{ "--k-rang": 2 }} className="mt-0.5 line-clamp-2 text-[16px] leading-[21px] text-encre">{quoi}</div>
            {(c.zone || c.correspond) && <div style={{ "--k-rang": 3 }} className="mt-px text-[13px] text-ardoise">{c.zone || c.correspond}</div>}
            {(budget || c.rendement_min) && (
              <div style={{ "--k-rang": 4 }} className="mt-2.5 flex items-baseline justify-end gap-3.5">
                {c.rendement_min && <span className="whitespace-nowrap text-[13px] text-ardoise">≥ {String(c.rendement_min).replace(".", ",")} %</span>}
                {budget && <Budget b={budget} />}
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * Les clients qui cherchent dans la ville (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) :
 * en accordéon, une carte étroite par client, la première ouverte, celle survolée s'ouvre. `etroit` (la colonne de
 * droite d'une relance) : une carte, un client par ligne.
 */
export function ClientsDeLaZone({ clients = [], recherches = [], etroit = false }) {
  // Toujours huit, déjà triés par le serveur (4 déc. 2026, Jules) : la ville, la région, ceux qui cherchent partout (ils
  // cherchent ici), puis ceux d'ailleurs. Plus de ligne repliée « cherchent partout en France ».
  // En local, des têtes d'essai sur les clients sans photo (src/lib/tetes-essai.js).
  const montres = tetesEssai() ? clients.map((c, k) => (c.photo ? c : { ...c, photo: teteEssai(k) })) : clients;
  if (!clients.length && !recherches.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Recherches clients</h3>
        {clients.length > 0 && <span className="k-section-info">{montres.length} active{montres.length > 1 ? "s" : ""}</span>}
      </div>
      {clients.length ? (
        <>
          {etroit ? (
            <ul className={`m-0 list-none p-0 ${CARTE}`}>
              {montres.map((c, k) => {
                const quoi = c.quoi || enDeux(c.recherche).quoi;
                const b = budgetLisible(c);
                const budget = b ? `${b.nombre} ${b.unite}` : enDeux(c.recherche).budget;
                return (
                  <li key={c.id} onClick={c.fiche ? () => ouvrirFiche(c.fiche, { nom: c.nom }) : undefined}
                    className={`flex items-center gap-3 px-[22px] py-3.5 ${k ? "border-t border-trait" : ""} ${c.fiche ? "cursor-pointer" : ""}`}>
                    <span aria-hidden className="grid h-[38px] w-[38px] flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[13px] text-craie">{c.photo ? <img src={c.photo} alt="" className="h-full w-full object-cover" /> : initiales(nomCourt(c.nom))}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] leading-[22px] text-encre">{nomCourt(c.nom)}</span>
                      <span className="block truncate text-[13px] leading-[18px] text-ardoise">{[quoi, c.zone || c.correspond].filter(Boolean).join(" · ")}</span>
                    </span>
                    {budget && <span className="flex-none font-titre text-[14px] text-encre">{budget}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="k-acc m-0 list-none p-0">
              {montres.map((c, k) => <ClientAccordeon key={c.id} c={c} rang={k + 1} on={k === 0} />)}
            </ul>
          )}
        </>
      ) : (
        <ul className={`m-0 flex list-none flex-col gap-1.5 px-[22px] py-4 ${CARTE}`}>
          {recherches.map((r) => <li key={r} className="text-[14px] leading-5 text-encre">{r}</li>)}
        </ul>
      )}
    </section>
  );
}

/**
 * Les relances du jour (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) : le titre et le
 * compte au-dessus (« 0 / 4 », au-delà le compte continue), puis une carte, une relance par ligne : ses initiales, son
 * nom, « agence · motif », un rond à droite (une flèche, une coche quand elle est faite, grisée). Un clic ouvre le mode
 * appel sur mes relances, sur celle-ci.
 */
const OBJECTIF_RELANCES = 3;

export function RelancesFaites({ courante = null }) {
  const navigate = useNavigate();
  const [tout, setTout] = useState(false);
  const { data: d } = useQuery({ queryKey: ["mode-appel-aujourdhui"], queryFn: () => base44.request("GET", `${API}/aujourdhui`), refetchInterval: 60_000, retry: false });
  const { data: mr } = useMesRelances();
  if (!d && !mr) return null;
  // Trois relances montrées, l'objectif à trois (4 déc. 2026, Jules : « s'il y en a 5, tu gardes 3 et tu mets 3 sur 3 ;
  // après on peut continuer, 5 sur 3 ») : celles qui restent d'abord, puis les faites ; le compte dit toutes les faites du lot.
  const lot = mr?.lot || [];
  const faites = lot.filter((x) => x.fait).length;
  const sur = OBJECTIF_RELANCES;
  const montrees = [...lot.filter((x) => !x.fait), ...lot.filter((x) => x.fait)].slice(0, OBJECTIF_RELANCES);
  const ouvrir = (cle) => navigate(`${createPageUrl("Prospection")}?relances=1${cle ? `&cle=${encodeURIComponent(cle)}` : ""}`);
  const autres = lot.length - montrees.length + (mr?.restantes || 0);
  // La carte descend jusqu'au bas des cartes de gauche (4 déc. 2026, Jules : « prolongée juste en dessous, sur la même
  // ligne que les deux de gauche ») ; « Tout voir » en pied ouvre toutes les relances dans une fenêtre.
  return (
    <section className="flex flex-auto flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Relances du jour</h3>
        <span className="k-section-info tabular-nums"><span className="font-titre text-encre">{faites}</span> / {sur}</span>
      </div>
      <div className={`${CARTE} flex flex-auto flex-col`}>
        {montrees.length ? montrees.map((x, k) => <LigneRelance key={x.cle} x={x} k={k} courante={courante} onOuvrir={ouvrir} />) : (
          <p className="m-0 px-[22px] py-4 text-[14px] text-ardoise">Aucune relance au programme aujourd'hui.</p>
        )}
        {faites > sur && <span className="border-t border-trait px-[22px] py-3 text-[13px] text-pos">{faites - sur} de plus que l'objectif</span>}
        <span aria-hidden className="flex-auto" />
        <button type="button" onClick={() => setTout(true)}
          className="w-full border-t border-trait px-[22px] pb-4 pt-3.5 text-left text-[14px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
          Tout voir{autres > 0 ? ` · ${lot.length + (mr?.restantes || 0)}` : ""}
        </button>
      </div>
      {tout && <FenetreRelances mr={mr} courante={courante} onOuvrir={(cle) => { setTout(false); ouvrir(cle); }} onFermer={() => setTout(false)} />}
    </section>
  );
}

/** Une relance en ligne : sa tête, son nom, « agence · motif », le rond du geste (téléphone, e-mail, coche si faite). */
function LigneRelance({ x, k, courante = null, onOuvrir, avenir = false }) {
  const motif = typeof x.motif === "string" ? x.motif : x.motif?.libelle || null;
  const enCours = courante && x.cle === courante && !x.fait;
  // Le rond dit le geste (4 déc. 2026, maquette) : l'e-mail pour une relance par mail, le téléphone sinon.
  const parMail = /mail/i.test(motif || "");
  // Sa photo, sinon en local une tête d'essai (en partant de la fin, pour ne pas reprendre celles des clients).
  const photo = x.photo || (tetesEssai() ? teteEssai(7 - k) : null);
  const contenu = (
    <>
      <span aria-hidden className={`grid h-[38px] w-[38px] flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[13px] ${x.fait ? "text-ardoise opacity-60" : "text-craie"}`}>
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover object-[50%_18%]" /> : initiales(x.nom || x.agence)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[15px] leading-[22px] ${x.fait ? "text-ardoise line-through decoration-ardoise" : "text-encre"}`}>{x.nom || x.agence}</span>
        <span className="block truncate text-[13px] leading-[18px] text-ardoise">{[x.agence && x.agence !== x.nom ? x.agence : null, motif ? String(motif).toLowerCase() : null].filter(Boolean).join(" · ")}</span>
      </span>
      {/* Celle qu'on a ouverte : « En cours » en pastille blanche (maquette Klocka-page-relances, 4 déc. 2026). */}
      {enCours && <span className="inline-flex h-6 flex-none items-center rounded-full bg-encre px-2.5 text-[12px] text-on-inverse">En cours</span>}
      {!avenir && !enCours && (
        <span className={`grid h-8 w-8 flex-none place-items-center rounded-full ${x.fait ? "bg-[var(--k-pos-tint)] text-pos" : "bg-ctl text-encre"}`}>
          {x.fait ? <Check className="h-4 w-4" strokeWidth={2} /> : parMail ? <Mail className="h-4 w-4" strokeWidth={1.8} /> : <Phone className="h-4 w-4" strokeWidth={1.8} />}
        </span>
      )}
    </>
  );
  const classe = `flex h-[74px] w-full flex-none items-center gap-3 px-[22px] text-left ${k ? "border-t border-trait" : ""} ${enCours ? "!bg-encre/[0.05]" : ""}`;
  if (avenir) return <div className={`${classe} opacity-70`}>{contenu}</div>;
  return (
    <button type="button" onClick={() => onOuvrir(x.cle)} title="Ouvrir la relance" className={`${classe} transition-colors hover:bg-encre/[0.025]`} style={{ background: "transparent" }}>
      {contenu}
    </button>
  );
}

/**
 * La page Relances, à droite (maquette Klocka-page-relances, 4 déc. 2026) : « Relances restantes », les relances du lot
 * du jour, celle ouverte en tête marquée « En cours », puis les autres à faire, puis les faites (barrées) ; le compte dit
 * combien il en reste sur le lot. Un clic ouvre la relance. `etire` : la carte prend la hauteur qui reste.
 */
export function RelancesRestantes({ courante = null, etire = false, sansTitre = false }) {
  const navigate = useNavigate();
  const { data: mr } = useMesRelances();
  if (!mr) return null;
  const lot = mr.lot || [];
  const ouverte = lot.filter((x) => x.cle === courante && !x.fait);
  const ordre = [...ouverte, ...lot.filter((x) => !x.fait && x.cle !== courante), ...lot.filter((x) => x.fait)];
  const reste = lot.filter((x) => !x.fait).length;
  const ouvrir = (cle) => navigate(`${createPageUrl("Prospection")}?relances=1${cle ? `&cle=${encodeURIComponent(cle)}` : ""}`);
  const carte = (
    <div className={`${CARTE} ${etire ? "flex flex-auto flex-col" : ""}`}>
      {ordre.length ? ordre.map((x, k) => <LigneRelance key={x.cle} x={x} k={k} courante={courante} onOuvrir={ouvrir} />)
        : <p className="m-0 px-[22px] py-4 text-[14px] text-ardoise">Aucune relance au programme aujourd'hui.</p>}
    </div>
  );
  if (sansTitre) return carte;
  return (
    <section className={`flex flex-col gap-3 ${etire ? "flex-auto" : ""}`} aria-label="Relances restantes">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Relances restantes</h3>
        <span className="k-section-info tabular-nums">{reste} sur {lot.length}</span>
      </div>
      {carte}
    </section>
  );
}

/** Pure : un échange du journal en titre et texte (la première phrase, puis la suite). */
export function enTitre(texte) {
  const t = String(texte || "").trim();
  if (!t) return { titre: null, suite: null };
  const ligne = t.indexOf("\n");
  if (ligne > 0) return { titre: t.slice(0, ligne).trim(), suite: t.slice(ligne + 1).trim() || null };
  const m = t.match(/^(.{8,110}?[.!?])\s+(.+)$/s);
  return m ? { titre: m[1].replace(/\.$/, ""), suite: m[2] } : { titre: t, suite: null };
}

/**
 * L'historique d'une relance en frise (maquette Klocka-page-relances, 4 déc. 2026) : une pastille par échange (l'e-mail
 * ou le téléphone) reliée aux autres par un trait, la date, qui et quoi en petit, puis le titre et le détail. La carte
 * prend la hauteur qui reste et défile dedans. `lignes` : [{ quand, qui, quoi, texte }]. `sansTitre` : la carte seule.
 */
export function HistoriqueRelance({ lignes = [], sansTitre = false }) {
  const carte = (
    <div className="relative min-h-[220px] flex-auto">
      <div className={`${CARTE} absolute inset-0 overflow-y-auto px-[22px] pb-2 pt-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
        {lignes.length ? (
          <ol className="m-0 list-none p-0">
            {lignes.map((h, k) => {
              const { titre, suite } = enTitre(h.texte);
              const Icone = /mail/i.test(String(h.quoi || "")) ? Mail : Phone;
              return (
                <li key={k} className="relative flex gap-3.5 pb-5">
                  {k < lignes.length - 1 && <span aria-hidden className="absolute bottom-0 left-[13px] top-[30px] w-px bg-divider" />}
                  <span className="grid h-[27px] w-[27px] flex-none place-items-center rounded-full bg-ctl text-encre"><Icone className="h-[13px] w-[13px]" strokeWidth={1.8} /></span>
                  <div className="min-w-0 flex-1 pt-[3px]">
                    <div className="text-[12px] leading-4 text-ardoise">{[h.quand, h.qui, h.quoi ? String(h.quoi).toLowerCase() : null].filter(Boolean).join(" · ")}</div>
                    {titre && <div className="mt-[3px] text-[15px] leading-5 text-encre [text-wrap:pretty]">{titre}</div>}
                    {suite && <div className="mt-[3px] text-[14px] leading-5 text-ardoise [text-wrap:pretty]">{suite}</div>}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : <p className="m-0 pb-3 text-[14px] text-ardoise">Premier échange : rien de noté avant.</p>}
      </div>
    </div>
  );
  if (sansTitre) return carte;
  return (
    <section className="flex flex-auto flex-col gap-3" aria-label="Historique">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Historique</h3>
        <span className="k-section-info tabular-nums">{lignes.length} échange{lignes.length > 1 ? "s" : ""}</span>
      </div>
      {carte}
    </section>
  );
}

/**
 * Toutes les relances, en fenêtre (4 déc. 2026, Jules : « on clique sur Tout voir et on voit toutes les relances sur une
 * pop-up bien classe, d'autres relances qu'on peut faire ») : celles du jour, puis celles qui suivent ; « Ajouter 5 » les
 * fait entrer dans le jour (mes-relances.js, cinqDePlus).
 */
function FenetreRelances({ mr, courante, onOuvrir, onFermer }) {
  const queryClient = useQueryClient();
  const plus = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/mes-relances/plus"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["mes-relances"] }),
  });
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, []);
  const lot = mr?.lot || [];
  const jour = [...lot.filter((x) => !x.fait), ...lot.filter((x) => x.fait)];
  const suivantes = mr?.suivantes || [];
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-fond/60 p-4 backdrop-blur-sm duration-200 animate-in fade-in-0" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div role="dialog" aria-label="Toutes mes relances" className="flex max-h-[min(720px,90vh)] w-[min(520px,100%)] flex-col overflow-hidden rounded-carte border border-card-border bg-panel-solid shadow-[0_24px_60px_rgb(0_0_0/0.55)] duration-200 animate-in zoom-in-95">
        <div className="flex items-center justify-between gap-3 px-[22px] pb-3 pt-5">
          <div>
            <h3 className="k-section-titre">Mes relances</h3>
            <div className="k-section-info mt-0.5">{lot.filter((x) => x.fait).length} faite{lot.filter((x) => x.fait).length > 1 ? "s" : ""} aujourd'hui · {mr?.restantes || 0} à venir</div>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}><X className="h-[18px] w-[18px]" strokeWidth={1.8} /></button>
        </div>
        <div className="min-h-0 flex-auto overflow-y-auto [scrollbar-width:none]">
          <div className="px-[22px] pb-1 pt-2 text-[12px] text-ardoise">Aujourd'hui</div>
          {jour.length ? jour.map((x, k) => <LigneRelance key={x.cle} x={x} k={k} courante={courante} onOuvrir={onOuvrir} />)
            : <p className="m-0 px-[22px] py-3 text-[14px] text-ardoise">Aucune relance aujourd'hui.</p>}
          {suivantes.length > 0 && (
            <>
              <div className="mt-2 flex items-center justify-between border-t border-trait px-[22px] pb-1 pt-4">
                <span className="text-[12px] text-ardoise">Ensuite</span>
                <button type="button" onClick={() => plus.mutate()} disabled={plus.isPending} className="k-btn k-btn--verre !h-8 !px-3.5 !text-[13px] disabled:opacity-50">{plus.isPending ? "Ajout…" : "Ajouter 5 à aujourd'hui"}</button>
              </div>
              {suivantes.map((x, k) => <LigneRelance key={x.cle} x={x} k={k} avenir onOuvrir={onOuvrir} />)}
            </>
          )}
        </div>
      </div>
    </div>, document.body);
}
