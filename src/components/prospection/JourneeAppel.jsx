import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Mail, Phone } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { useMesRelances } from "@/components/dashboard/RelancesDuJour";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { relancesEssai, teteEssai, tetesEssai } from "@/lib/tetes-essai";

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
 * « À suivre », à droite de la carte principale (6 déc. 2026, Jules, planche des parties, E3 allégée : « juste À suivre ;
 * enlève 25 à appeler, la colonne Équipe et le mot Agence ; Tout voir au niveau du bas de la carte principale ») : les
 * quatre agences suivantes en tableau posé sur la page, au dessin des Collaborateurs (filet, une ligne sur deux teintée),
 * leur rang dans la ville puis leur nom ; pourquoi on l'appelle se lit au survol. « Tout voir · n » en pied ouvre toute la
 * file par-dessus, sans rien pousser (Échap, un clic dehors ou « Replier » la referment).
 */
// `restantes` : ce qui reste dans la ville après l'agence ouverte ; la file en compte parfois moins (passées à demain,
// tenues par un collègue, déjà en contact sans relance due) : l'écart se dit au survol de « Tout voir ».
// Pendant l'appel seulement depuis le 7 déc. 2026 ; avant l'appel, ColonneDroite.
const SUIVANTES = 4;
export function Ensuite({ agences = [], rang = null, restantes = null }) {
  const [tout, setTout] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!tout) return undefined;
    const dehors = (e) => { if (!ref.current?.contains(e.target)) setTout(false); };
    const echap = (e) => { if (e.key === "Escape") setTout(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [tout]);
  const file = agences.slice(1);
  const reste = file.length;
  // Seulement quand il reste quelque chose (1er déc. 2026, Jules).
  if (!reste) return null;
  const ecart = restantes != null ? Math.max(0, restantes - reste) : 0;
  const ligne = (x, k) => {
    const [mot] = badgeDe(x.badge);
    const phrase = mot === "Premier appel" ? "jamais appelée" : phraseDe(x);
    return (
      <li key={x.id} title={[x.nom, villeDe(x), phrase].filter(Boolean).join(" · ")}
        className={`flex items-baseline gap-3 border-t border-divider px-3 py-2.5 text-[15px] leading-[22px] transition-colors ${k % 2 ? "hover:bg-encre/[0.03]" : "bg-encre/[0.03] hover:bg-encre/[0.05]"}`}>
        <span className="w-6 flex-none font-titre tabular-nums text-ardoise">{rang ? rang + k + 1 : k + 1}</span>
        <span className="min-w-0 flex-1 truncate text-encre">{x.nom}</span>
      </li>
    );
  };
  const geste = "block w-full px-3 text-left text-[14px] leading-5 text-ardoise transition-colors hover:text-encre";
  return (
    <section ref={ref} className="relative flex flex-col gap-3" aria-label="Les prochains appels">
      <h3 className="k-section-titre px-1">À suivre</h3>
      <ul className={`m-0 list-none p-0 ${tout ? "invisible" : ""}`}>{file.slice(0, SUIVANTES).map(ligne)}</ul>
      {reste > SUIVANTES && (
        <button type="button" onClick={() => setTout(true)} aria-expanded={tout} className={`${geste} mt-auto`} style={{ background: "transparent" }}
          title={ecart > 0 ? `${ecart} ${pl(ecart, "agence")} de côté pour l'instant : passée${ecart > 1 ? "s" : ""} à demain, tenue${ecart > 1 ? "s" : ""} par un collègue ou déjà en contact sans relance due` : undefined}>
          Tout voir · <span className="tabular-nums">{reste}</span>
        </button>
      )}
      {tout && (
        <div className="absolute inset-x-0 top-9 z-20 flex max-h-[560px] flex-col overflow-hidden rounded-[20px] border border-card-border bg-panel-solid shadow-[0_24px_60px_rgb(0_0_0/0.45)] duration-200 animate-in fade-in-0">
          <ul className="m-0 min-h-0 flex-auto list-none overflow-y-auto p-0 [scrollbar-width:none] [&>li:first-child]:border-t-0">{file.map(ligne)}</ul>
          <button type="button" onClick={() => setTout(false)} className={`${geste} flex-none border-t border-divider py-3`} style={{ background: "transparent" }}>Replier</button>
        </div>
      )}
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

/** Le budget : « 800 000 € – 1,5 M€ », le tiret bien détaché, l'unité petite et grise. */
function Budget({ b }) {
  const [de, a] = b.nombre.split(" – ");
  const petit = (t) => String(t).replace(/ (€|M€)$/, "");
  const uniteDe = / €$/.test(de || "") ? "€" : null;
  return (
    <span className="whitespace-nowrap font-titre text-[17px]">
      {a != null ? (
        <>{petit(de)}{uniteDe && <span className="ml-[0.18em] text-[0.66em] opacity-70">{uniteDe}</span>}<span className="mx-1.5 opacity-60">–</span>{a}</>
      ) : b.nombre}
      <span className="ml-[0.18em] text-[0.66em] opacity-70">{b.unite}</span>
    </span>
  );
}

// Le carrousel : la largeur d'une carte, son pas, et la lumière selon la distance au centre (au-delà de trois, éteinte).
const CARTE_CLIENT = 230;
const PAS_CLIENT = CARTE_CLIENT + 14;
// Le centre à peine plus clair que ses voisines (7 déc. 2026, Jules : « je veux pas qu'elle soit autant illuminée », « encore moins »).
const LUMIERE = [0.62, 0.44, 0.26, 0.12];
// Assez de clients pour faire le tour : celle qui passe d'un bord à l'autre est alors éteinte.
const TOUR_DES = 8;

/** Pure : la place d'une carte par rapport au centre (0), de -n/2 à n/2 quand le carrousel tourne en rond. */
export function placeAuCarrousel(k, centre, n) {
  if (n < TOUR_DES) return k - centre;
  const d = (((k - centre) % n) + n) % n;
  return d > n / 2 ? d - n : d;
}

/**
 * Les recherches clients en carrousel de portraits (7 déc. 2026, Jules, planche, C6 : « tu mets un carrousel, la carte du
 * centre normale, et plus les cartes sont loin du centre, moins elles sont allumées ») : la photo, le nom, où il cherche, son
 * budget. Les flèches du titre, celles du clavier, un glissé ou un balayage de côté font tourner ; un clic sur une carte de
 * côté l'amène au centre, sur celle du centre il ouvre sa fiche.
 */
function CarrouselClients({ clients, centre, onCentre }) {
  const n = clients.length;
  const zone = useRef(null);
  const [tire, setTire] = useState(null);
  // Celle qui fait le tour change de bord sans traverser l'écran.
  const places = useRef({});
  useEffect(() => { places.current = Object.fromEntries(clients.map((c, k) => [c.id, placeAuCarrousel(k, centre, n)])); });
  const geste = useRef({ x0: 0, dx: 0, bouge: false, roue: 0, repos: 0 });
  // Le balayage à deux doigts : un cran à la fois ; écouté à la main pour que le navigateur ne revienne pas en arrière.
  const aller = useRef(onCentre);
  aller.current = onCentre;
  useEffect(() => {
    const el = zone.current;
    if (!el) return undefined;
    const roue = (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const g = geste.current;
      const t = Date.now();
      if (t < g.repos) return;
      g.roue += e.deltaX;
      if (Math.abs(g.roue) > 40) { const s = Math.sign(g.roue); g.roue = 0; g.repos = t + 380; aller.current((x) => x + s); }
    };
    el.addEventListener("wheel", roue, { passive: false });
    return () => el.removeEventListener("wheel", roue);
  }, []);
  const prendre = (e) => { if (e.button > 0) return; const l = e.currentTarget; Object.assign(geste.current, { x0: e.clientX, dx: 0, bouge: false, pris: true, echelle: l.getBoundingClientRect().width / l.offsetWidth || 1 }); };
  const tirer = (e) => {
    const g = geste.current;
    if (!g.pris) return;
    // La page est à 90 % (Prospection) : la carte suit la souris au pixel.
    g.dx = (e.clientX - g.x0) / g.echelle;
    if (!g.bouge && Math.abs(g.dx) > 6) { g.bouge = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
    if (g.bouge) setTire(g.dx);
  };
  const lacher = () => {
    const g = geste.current;
    if (!g.pris) return;
    g.pris = false;
    if (g.bouge) { const crans = Math.round(-g.dx / PAS_CLIENT) || (Math.abs(g.dx) > 50 ? -Math.sign(g.dx) : 0); if (crans) onCentre((x) => x + crans); }
    setTire(null);
  };
  return (
    <ul ref={zone} role="listbox" aria-label="Les clients" tabIndex={0} onPointerDown={prendre} onPointerMove={tirer} onPointerUp={lacher} onPointerCancel={lacher}
      onKeyDown={(e) => { const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (s) { e.preventDefault(); onCentre((x) => x + s); } }}
      className="relative m-0 h-[264px] cursor-grab touch-pan-y select-none list-none overflow-hidden rounded-[22px] p-0 outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--k-bord-doux)] active:cursor-grabbing">
      {clients.map((c, k) => {
        const place = placeAuCarrousel(k, centre, n);
        const d = Math.abs(place);
        const b = budgetLisible(c);
        const nom = nomCourt(c.nom);
        const auCentre = d === 0;
        return (
          <li key={c.id} role="option" aria-selected={auCentre} aria-hidden={d > 3 || undefined} title={auCentre ? (c.fiche ? "Ouvrir sa fiche" : c.recherche || undefined) : `Voir ${nom}`}
            onClick={() => { if (geste.current.bouge) return; if (!auCentre) onCentre((x) => x + place); else if (c.fiche) ouvrirFiche(c.fiche, { nom: c.nom }); }}
            className={`k-client absolute left-1/2 top-0 h-full overflow-hidden rounded-carte border border-card-border bg-panel ${auCentre && !c.fiche ? "" : "cursor-pointer"} ${d > 3 ? "pointer-events-none" : ""}`}
            style={{ width: CARTE_CLIENT, marginLeft: -CARTE_CLIENT / 2, transform: `translate3d(${place * PAS_CLIENT + (tire || 0)}px, 0, 0)`, opacity: LUMIERE[d] ?? 0, transitionDuration: tire != null || Math.abs(place - (places.current[c.id] ?? place)) > n / 2 ? "0s" : undefined }}>
            {c.photo
              ? <img src={c.photo} alt="" draggable={false} loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[50%_20%]" />
              : <span aria-hidden className="absolute inset-x-0 top-0 grid h-[68%] place-items-center font-titre text-[64px] font-medium leading-none tracking-[-0.04em] text-ardoise">{initiales(nom)}</span>}
            {/* Le voile du bas : le texte reste lisible sur la photo. */}
            <div className={`absolute inset-x-0 bottom-0 px-4 pb-3.5 pt-16 ${c.photo ? "k-sur-photo text-white" : "text-encre"}`} style={c.photo ? { background: "linear-gradient(transparent, rgb(0 0 0 / .86) 62%)" } : undefined}>
              <div className="truncate text-[16px] leading-[22px]">{nom}</div>
              <div className={`truncate text-[13px] leading-[18px] ${c.photo ? "text-white/70" : "text-ardoise"}`}>{c.partout ? "Toute la France" : c.zone || c.correspond || c.quoi || "Murs de commerce"}</div>
              <div className="mt-1.5 whitespace-nowrap leading-[22px]">{b ? <Budget b={b} /> : <span className={`text-[14px] ${c.photo ? "text-white/70" : "text-ardoise"}`}>Budget à préciser</span>}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Les clients qui cherchent dans la ville (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) :
 * en carrousel depuis le 7 déc. 2026 (CarrouselClients). `etroit` (la colonne de droite d'une relance) : une carte, un
 * client par ligne.
 */
export function ClientsDeLaZone({ clients = [], recherches = [], etroit = false }) {
  // Toujours huit, déjà triés par le serveur (4 déc. 2026, Jules) : la ville, la région, ceux qui cherchent partout (ils
  // cherchent ici), puis ceux d'ailleurs. Plus de ligne repliée « cherchent partout en France ».
  // En local, des têtes d'essai sur les clients sans photo (src/lib/tetes-essai.js).
  const montres = tetesEssai() ? clients.map((c, k) => (c.photo ? c : { ...c, photo: teteEssai(k) })) : clients;
  const n = montres.length;
  const [choisi, setCentre] = useState(0);
  // D'une agence à l'autre la liste peut raccourcir : le centre reste dedans.
  const centre = n ? Math.min(choisi, n - 1) : 0;
  const tourne = n >= TOUR_DES;
  const bouger = (f) => setCentre((x) => { const v = f(Math.min(x, Math.max(0, n - 1))); return tourne ? ((v % n) + n) % n : Math.max(0, Math.min(n - 1, v)); });
  if (!clients.length && !recherches.length) return null;
  const fleche = (sens, Icone, mot) => (
    <button type="button" onClick={() => bouger((x) => x + sens)} disabled={!tourne && (sens < 0 ? centre === 0 : centre === n - 1)} aria-label={mot} title={mot}
      className="grid h-8 w-8 place-items-center rounded-full bg-ctl text-encre transition-colors hover:bg-seg-on disabled:opacity-35"><Icone className="h-4 w-4" strokeWidth={1.8} /></button>
  );
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 px-1">
        <h3 className="k-section-titre">Recherches clients</h3>
        {n > 1 && !etroit
          ? <span className="flex items-center gap-1.5"><span className="k-section-info mr-1.5 tabular-nums"><span className="text-encre">{centre + 1}</span> / {n}</span>{fleche(-1, ArrowLeft, "Client précédent")}{fleche(1, ArrowRight, "Client suivant")}</span>
          : clients.length > 0 && <span className="k-section-info">{n} active{n > 1 ? "s" : ""}</span>}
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
            <CarrouselClients clients={montres} centre={centre} onCentre={bouger} />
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
 * Le titre d'une carte, dedans, en gris avec son chevron (6 déc. 2026, Jules, d'après sa capture « Fil d'actu › ») : un
 * clic ouvre la carte en grand. `droite` : ce qui se lit au bout de la ligne (un compte).
 */
export function TitreDeCarte({ children, onClick, droite = null }) {
  return (
    <div className="flex flex-none items-center justify-between gap-3 px-[22px] pb-3 pt-4">
      <h3 className="m-0">
        <button type="button" onClick={onClick} className="group/titre inline-flex items-center gap-1.5 text-[17px] font-normal leading-6 text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
          {children}<ChevronRight aria-hidden className="h-4 w-4 transition-transform duration-300 group-hover/titre:translate-x-0.5" strokeWidth={2.4} />
        </button>
      </h3>
      {droite}
    </div>
  );
}

const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const deuxTemps = (t) => { const i = String(t || "").indexOf(", "); return i > 0 ? [t.slice(0, i), majuscule(t.slice(i + 2).replace(/\.$/, ""))] : [t, null]; };
/** Pure : le résumé d'une agence en blocs [phrase, détail] : ce qu'elle est, pourquoi l'appeler, qui demander. */
export const blocsDuResume = ({ texte = null, parties: p = null } = {}) => [
  [texte, [p?.secteur?.length ? p.secteur.join(", ") : null, p?.activite].filter(Boolean).join(" · ") || null],
  p?.pourquoi ? ["Pourquoi l'appeler", p.pourquoi] : null,
  p?.contact ? deuxTemps(p.contact) : null,
].filter((x) => x && x[0]);
/** Les blocs du résumé : la phrase en 17 `encre`, son détail en 15 `ardoise` (la carte Résumé IA et l'aperçu d'une ligne). */
export function BlocsResume({ blocs, rythme = 0.2, depart = 0.15 }) {
  return blocs.map(([phrase, detail], k) => (
    <div key={phrase} className={`k-entree [text-wrap:pretty] ${k ? "mt-5" : ""}`} style={{ "--k-delai": `${depart + k * rythme}s` }}>
      <p className="m-0 text-[17px] leading-6 text-encre">{phrase}</p>
      {detail && <p className="m-0 mt-[3px] text-[15px] leading-[22px] text-ardoise">{detail}</p>}
    </div>
  ));
}

/**
 * L'aperçu d'une agence (7 déc. 2026, Jules, d'après sa capture de Revolut : « quand on passe la souris sur une ligne, une
 * carte prend la place de toute la partie À suivre et Relances, avec le résumé de l'agence ») : la carte au voile clair, la
 * flèche et le nom en tête, le résumé, ce qu'on sait d'autre en pastilles. Le survol lit ce qui est déjà écrit et n'appelle
 * jamais l'IA ; sans résumé, un bouton le fait écrire. Pour une relance du jour, le bouton blanc l'ouvre.
 */
function ApercuAgence({ x, onFermer, onOuvrir = null }) {
  const client = useQueryClient();
  const cle = ["apercu-agence", x.agence_id];
  const q = useQuery({ queryKey: cle, queryFn: () => base44.request("GET", `${API}/agences/${encodeURIComponent(x.agence_id)}/apercu`), staleTime: 60_000, retry: false });
  const ecrire = useMutation({
    mutationFn: () => base44.request("GET", `${API}/agences/${encodeURIComponent(x.agence_id)}/resume`),
    onSuccess: (r) => client.setQueryData(cle, (d) => ({ ...d, ecrit: true, texte: r.texte, parties: r.parties })),
  });
  const d = q.data;
  const pourquoi = x.relance ? d?.situation || null : d?.parties?.pourquoi || null;
  const blocs = d ? blocsDuResume({ texte: d.texte, parties: { ...d.parties, pourquoi } }) : [];
  const infos = [x.ville, d?.collaborateurs ? `${d.collaborateurs} ${pl(d.collaborateurs, "collaborateur")}` : null, x.etat].filter(Boolean);
  return (
    <div role="region" aria-label={`Aperçu de ${x.nom}`} className="k-card k-carte-voile absolute inset-0 z-10 flex flex-col duration-300 animate-in fade-in-0 slide-in-from-right-2">
      <div className="flex flex-none items-center gap-3 px-4 pb-2 pt-4">
        <button type="button" onClick={onFermer} aria-label="Revenir à la liste" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-ctl text-encre transition-colors hover:bg-seg-on"><ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.8} /></button>
        <h3 className="m-0 min-w-0 flex-1 truncate text-center text-[16px] font-medium leading-6 text-encre" title={x.nom}>{x.nom}</h3>
        <span aria-hidden className="w-9 flex-none" />
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-[22px] pb-5 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {q.isLoading ? (
          <div aria-label="En cours" className="flex flex-col gap-2 pt-1">{["92%", "80%", "60%"].map((l) => <span key={l} className="h-3 animate-pulse rounded-full bg-rail-actif" style={{ width: l }} />)}</div>
        ) : (
          <>
            {blocs.length ? <BlocsResume blocs={blocs} depart={0.05} rythme={0.06} /> : <p className="m-0 text-[15px] leading-[22px] text-ardoise">{q.isError ? "L'aperçu n'a pas pu être lu." : "On ne sait encore rien de cette agence."}</p>}
            {d?.telephone && <p className="m-0 mt-5 select-all font-titre text-[17px] leading-6 tabular-nums text-encre">{d.telephone}</p>}
            {infos.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{infos.map((t) => <span key={t} className="inline-flex h-7 items-center rounded-full bg-ctl px-3 text-[13px] text-encre">{t}</span>)}</div>}
          </>
        )}
      </div>
      {(onOuvrir || (d && !d.ecrit)) && (
        <div className="flex flex-none flex-col gap-2 px-4 pb-4">
          {d && !d.ecrit && <button type="button" onClick={() => ecrire.mutate()} disabled={ecrire.isPending} className="k-btn k-btn--verre w-full">{ecrire.isPending ? "Écriture…" : ecrire.isError ? "Réessayer" : "Écrire le résumé"}</button>}
          {onOuvrir && <button type="button" onClick={onOuvrir} className="k-btn k-btn--principal w-full">Ouvrir la relance</button>}
        </div>
      )}
    </div>
  );
}

// L'aperçu ne s'ouvre qu'une fois la souris posée : on traverse la liste, ou on la fait défiler, sans rien ouvrir.
const POSE_MS = 350;
const SORTIE_MS = 150;
function useApercu() {
  const [vu, setVu] = useState(null);
  const t = useRef({ ouvre: null, ferme: null, sur: null, defile: 0 });
  const oublier = () => { clearTimeout(t.current.ouvre); t.current.sur = null; };
  useEffect(() => () => { clearTimeout(t.current.ouvre); clearTimeout(t.current.ferme); }, []);
  useEffect(() => {
    if (!vu) return undefined;
    const echap = (e) => { if (e.key === "Escape") setVu(null); };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, [vu]);
  return {
    vu,
    fermer: () => { oublier(); setVu(null); },
    // Sur une ligne : seule une vraie souris qui bouge compte (ni le doigt, ni la liste qui défile sous elle).
    ligne: (x) => (x.agence_id ? {
      onPointerMove: (e) => {
        if (e.pointerType !== "mouse" || t.current.sur === x.cle || Date.now() - t.current.defile < 200) return;
        oublier();
        t.current.sur = x.cle;
        t.current.ouvre = setTimeout(() => setVu(x), POSE_MS);
      },
      onPointerLeave: oublier,
    } : {}),
    liste: { onScroll: () => { t.current.defile = Date.now(); oublier(); } },
    zone: {
      onPointerEnter: () => clearTimeout(t.current.ferme),
      onPointerLeave: () => { oublier(); clearTimeout(t.current.ferme); t.current.ferme = setTimeout(() => setVu(null), SORTIE_MS); },
    },
  };
}

/** Pure : le jour d'une relance à venir, vu d'aujourd'hui : « Demain », « Lundi » dans la semaine, « Jeudi 14 janvier » après. */
export function motDuJour(prevu, jour) {
  const ecart = Math.round((Date.parse(`${prevu}T12:00:00Z`) - Date.parse(`${jour}T12:00:00Z`)) / 86400000);
  if (ecart === 1) return "Demain";
  return majuscule(new Date(`${prevu}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", timeZone: "UTC", ...(ecart > 6 ? { day: "numeric", month: "long" } : {}) }));
}
/** Pure : les relances d'après en groupes [mot du jour, lignes, combien avant elles]. */
export function groupesParJour(lignes = [], jour, depuis = 0) {
  const out = [];
  lignes.forEach((x, i) => {
    const mot = motDuJour(x.prevu, jour);
    if (out.at(-1)?.[0] === mot) out.at(-1)[1].push(x); else out.push([mot, [x], depuis + i]);
  });
  return out;
}

/**
 * La colonne de droite d'avant l'appel (7 déc. 2026, Jules, planche de la colonne, T4 et S2 : « à suivre, on voit que ça ;
 * à droite il y a Relances, on clique dessus et on voit les relances à faire ») : deux listes au même dessin, leurs titres
 * côte à côte, le compte de la liste ouverte au bout (les agences qui restent, ou les relances faites sur celles du jour).
 * Les relances : celles du jour qui restent, puis celles d'après sous un intercalaire, pour que la liste reste pleine
 * (« il n'y a pas que les cinq ») ; le lot du jour, lui, ne se remplit pas (mes-relances.js). Un clic sur une relance du
 * jour l'ouvre. La colonne a la hauteur de la partie gauche et défile dedans.
 */
// La liste ouverte se garde d'une agence à l'autre, le temps de la page ; on arrive sur « À suivre ».
let vueGardee = "suivre";
const ligneColonne = (k) => `flex w-full items-baseline gap-3 border-t border-divider px-3 py-2.5 text-left text-[15px] leading-[22px] transition-colors ${k % 2 ? "hover:bg-encre/[0.03]" : "bg-encre/[0.03] hover:bg-encre/[0.05]"}`;
const FONDU_BAS = "linear-gradient(#000 calc(100% - 36px), transparent)";

export function ColonneDroite({ agences = [], rang = null, restantes = null }) {
  const navigate = useNavigate();
  const [vue, setVue] = useState(vueGardee);
  const { data: mr } = useMesRelances();
  const file = agences.slice(1);
  const ecart = restantes != null ? Math.max(0, restantes - file.length) : 0;
  const lot = mr?.lot || [];
  const faites = lot.filter((x) => x.fait).length;
  const jour = lot.filter((x) => !x.fait);
  // Celles d'après, jour par jour ; sans aucune en vue, l'écran le dit (en local, des exemples montrent le dessin).
  const apres = mr?.suivantes?.length ? mr.suivantes : relancesEssai(mr?.jour);
  const groupes = groupesParJour(apres, mr?.jour, jour.length);
  const choisir = (v) => { vueGardee = v; setVue(v); };
  const apercu = useApercu();
  const ouvrir = (cle) => navigate(`${createPageUrl("Prospection")}?relances=1&cle=${encodeURIComponent(cle)}`);
  const relance = (x, n, k, { aVenir = false } = {}) => {
    const motif = typeof x.motif === "string" ? x.motif : x.motif?.libelle || null;
    const titre = [x.nom || x.agence, x.agence !== x.nom && x.nom ? x.agence : null, x.ville, motif ? String(motif).toLowerCase() : null].filter(Boolean).join(" · ");
    const contenu = (
      <>
        <span className="w-6 flex-none font-titre tabular-nums text-ardoise">{n}</span>
        <span className="min-w-0 flex-1 truncate text-encre">{x.nom || x.agence}</span>
      </>
    );
    return (
      <li key={x.cle} title={x.agence_id ? undefined : titre} className={aVenir ? ligneColonne(k) : undefined}
        {...apercu.ligne({ cle: x.cle, agence_id: x.agence_id, nom: x.nom || x.agence, ville: String(x.ville || "").replace(/ \d+$/, "") || null, etat: motif, relance: true, duJour: !aVenir })}>
        {aVenir ? contenu : <button type="button" onClick={() => ouvrir(x.cle)} className={ligneColonne(k)}>{contenu}</button>}
      </li>
    );
  };
  // Sous l'aperçu, la liste s'efface en gardant sa place et son défilement.
  const voile = `transition-[opacity,visibility] duration-200 ${apercu.vu ? "invisible opacity-0" : ""}`;
  const vide = (texte) => <p className="m-0 border-t border-divider px-3 py-2.5 text-[14px] leading-[22px] text-ardoise">{texte}</p>;
  return (
    <section className="relative flex min-h-0 flex-col max-xl:max-h-[520px] xl:absolute xl:inset-0" aria-label="À suivre et relances" {...apercu.zone}>
      {apercu.vu && <ApercuAgence key={apercu.vu.cle} x={apercu.vu} onFermer={apercu.fermer} onOuvrir={apercu.vu.duJour ? () => ouvrir(apercu.vu.cle) : null} />}
      <div className={`flex flex-none items-baseline gap-[18px] px-1 pb-3 ${voile}`}>
        <div role="tablist" aria-label="La liste montrée" className="flex items-baseline gap-[18px]">
          {[["suivre", "À suivre"], ["relances", "Relances"]].map(([v, mot]) => (
            <button key={v} type="button" role="tab" aria-selected={vue === v} onClick={() => choisir(v)} className={`k-section-titre whitespace-nowrap p-0 ${vue === v ? "k-titre-degrade" : "k-titre-degrade--autre"}`}>{mot}</button>
          ))}
        </div>
        {vue === "suivre"
          ? <span className="k-section-info ml-auto tabular-nums" title={ecart > 0 ? `${ecart} ${pl(ecart, "agence")} de côté pour l'instant : passée${ecart > 1 ? "s" : ""} à demain, tenue${ecart > 1 ? "s" : ""} par un collègue ou déjà en contact sans relance due` : undefined}>{file.length}</span>
          : lot.length > 0 && <span className="k-section-info ml-auto tabular-nums" title="Faites aujourd'hui, sur les relances du jour"><span className={faites >= lot.length ? "text-pos" : "text-encre"}>{faites}</span> / {lot.length}</span>}
      </div>
      <div key={vue} role="tabpanel" aria-label={vue === "suivre" ? "À suivre" : "Relances"} {...apercu.liste} className={`min-h-0 flex-auto overflow-y-auto overscroll-contain pb-8 duration-300 animate-in fade-in-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${voile}`} style={{ maskImage: FONDU_BAS, WebkitMaskImage: FONDU_BAS }}>
        {vue === "suivre" ? (
          file.length ? (
            <ul className="m-0 list-none p-0">
              {file.map((x, k) => {
                const [mot] = badgeDe(x.badge);
                return (
                  <li key={x.id} className={ligneColonne(k)} {...apercu.ligne({ cle: x.id, agence_id: x.id, nom: x.nom, ville: villeDe(x), etat: mot === "Premier appel" ? "Jamais contactée" : mot })}>
                    <span className="w-6 flex-none font-titre tabular-nums text-ardoise">{rang ? rang + k + 1 : k + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-encre">{x.nom}</span>
                  </li>
                );
              })}
            </ul>
          ) : vide("Plus personne après celle-ci.")
        ) : !mr ? null : (
          <>
            {jour.length ? <ul className="m-0 list-none p-0">{jour.map((x, k) => relance(x, k + 1, k))}</ul>
              : vide(faites ? "Les relances du jour sont faites." : "Aucune relance au programme aujourd'hui.")}
            {groupes.map(([mot, lignes, depuis]) => (
              <React.Fragment key={mot}>
                <h4 className="m-0 px-3 pb-2 pt-5 text-[13px] font-normal leading-[18px] text-ardoise">{mot}</h4>
                <ul className="m-0 list-none p-0">{lignes.map((x, k) => relance(x, depuis + k + 1, depuis + k, { aVenir: true }))}</ul>
              </React.Fragment>
            ))}
            {!groupes.length && <><h4 className="m-0 px-3 pb-2 pt-5 text-[13px] font-normal leading-[18px] text-ardoise">Ensuite</h4>{vide("Aucune autre relance prévue pour l'instant.")}</>}
          </>
        )}
      </div>
    </section>
  );
}

/** Une relance en ligne : sa tête, son nom, « agence · motif », le rond du geste (téléphone, e-mail, coche si faite). */
function LigneRelance({ x, k, courante = null, onOuvrir }) {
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
      {!enCours && (
        <span className={`grid h-8 w-8 flex-none place-items-center rounded-full ${x.fait ? "bg-[var(--k-pos-tint)] text-pos" : "bg-ctl text-encre"}`}>
          {x.fait ? <Check className="h-4 w-4" strokeWidth={2} /> : parMail ? <Mail className="h-4 w-4" strokeWidth={1.8} /> : <Phone className="h-4 w-4" strokeWidth={1.8} />}
        </span>
      )}
    </>
  );
  const classe = `flex w-full flex-none items-center gap-3 px-[22px] text-left h-[74px] ${k ? "border-t border-trait" : ""} ${enCours ? "!bg-encre/[0.05]" : ""}`;
  if (!onOuvrir) return <div className={classe}>{contenu}</div>;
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
// `enAppel` : les lignes ne s'ouvrent pas, changer de relance couperait l'appel en cours.
export function RelancesRestantes({ courante = null, etire = false, sansTitre = false, enAppel = false }) {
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
      {ordre.length ? ordre.map((x, k) => <LigneRelance key={x.cle} x={x} k={k} courante={courante} onOuvrir={enAppel ? null : ouvrir} />)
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
