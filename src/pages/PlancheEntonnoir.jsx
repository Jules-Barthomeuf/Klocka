import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";

// La planche de l'entonnoir des Statistiques (13 déc. 2026, Jules : « fais des designs pour le funnel dans statistiques »).
// Six façons de dessiner les mêmes chiffres (server/statistiques-avancees.js, sans IA) : l'actuel pour comparer, puis cinq
// autres. Les vraies données quand elles se lisent, sinon un exemple inventé, dit comme tel. Réservée à l'équipe, hors
// menu (adresse /PlancheEntonnoir). Rien n'est enregistré.

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
const PRECEDENTE = { dossiers: "des fiches", projets: "des dossiers", lois: "des projets", actes: "des projets" };
// L'accent du système, de plus en plus léger d'une étape à l'autre (13 déc. 2026, Jules : « des variantes de la couleur
// choisie, pas différentes couleurs »).
const FORCES = [1, 0.78, 0.6, 0.45, 0.34];
const coul = (i, a = FORCES[Math.min(i, FORCES.length - 1)]) => `rgb(var(--k-couleur-rgb) / ${a})`;

// L'exemple inventé, à la forme de /api/statistiques/avancees.
const etape = (cle, mot, nombre, de = null, taux = null) => ({ cle, mot, nombre, de, taux });
const EXEMPLE = {
  exemple: true, jours: 30, depuis: null,
  equipe: {
    global: 0.11,
    etapes: [etape("fiches", "Fiches reçues", 132), etape("dossiers", "Dossiers pré-analysés", 48, "fiches", 0.36), etape("projets", "Projets présentés", 15, "dossiers", 0.31), etape("lois", "Offres (LOI)", 6, "projets", 0.4), etape("actes", "Actes", 2, "projets", 0.13)],
  },
  personnes: [
    ["Maxime", [44, 18, 6, 3, 1]], ["Coralie", [38, 12, 4, 1, 0]], ["Nora", [29, 11, 3, 1, 1]], ["Hugo", [21, 7, 2, 1, 0]],
  ].map(([prenom, n]) => ({
    email: prenom, prenom, global: n[2] / n[0],
    etapes: [etape("fiches", "Fiches", n[0]), etape("dossiers", "Dossiers", n[1], "fiches", n[1] / n[0]), etape("projets", "Projets", n[2], "dossiers", n[2] / (n[1] || 1)), etape("lois", "LOI", n[3], "projets", n[3] / (n[2] || 1)), etape("actes", "Actes", n[4], "projets", n[4] / (n[2] || 1))],
  })),
};

// ———————————————————————— A · l'actuel (trapèzes centrés), pour comparer
function VersionA({ d }) {
  const e = d.equipe.etapes;
  const max = Math.max(1, ...e.map((x) => x.nombre));
  const l = (n) => 0.16 + 0.84 * (n / max);
  return (
    <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)_132px] p-0">
      {e.map((x, i) => {
        const g = (1 - l(x.nombre)) * 50, dr = (1 - l(e[i + 1]?.nombre ?? x.nombre * 0.8)) * 50;
        return (
          <li key={x.cle} className="contents">
            <div className="relative h-[76px]">
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 76" preserveAspectRatio="none" aria-hidden>
                <polygon points={`${g},0 ${100 - g},0 ${100 - dr},73 ${dr},73`} style={{ fill: coul(i) }} />
              </svg>
              <div className="relative flex h-full flex-col items-center justify-center text-center">
                <span className="font-titre text-[26px] leading-8 tabular-nums text-encre">{x.nombre}</span>
                <span className="text-[13px] text-encre/80">{x.mot}</span>
              </div>
            </div>
            <div className="flex h-[76px] items-center pl-5 text-[15px] tabular-nums">{x.de ? <span><span className="text-encre">{pct(x.taux)}</span> <span className="text-[13px] text-ardoise">{PRECEDENTE[x.cle]}</span></span> : <span className="text-[13px] text-ardoise">le départ</span>}</div>
          </li>
        );
      })}
    </ol>
  );
}

// ———————————————————————— B · barres alignées à gauche, le passage entre deux étapes dit en clair
function VersionB({ d }) {
  const e = d.equipe.etapes;
  const max = Math.max(1, ...e.map((x) => x.nombre));
  return (
    <div className="flex flex-col">
      {e.map((x, i) => (
        <React.Fragment key={x.cle}>
          {x.de && (
            <div className="flex items-center gap-3 py-2 pl-[200px] text-[13px] max-md:pl-0">
              <span className="h-5 w-px bg-encre/20" />
              <span className="tabular-nums text-encre">{pct(x.taux)}</span><span className="text-ardoise">passent</span>
              <span className="text-brume">·</span>
              <span className="tabular-nums text-ardoise">{(e[i - 1]?.nombre || 0) - x.nombre} s'arrêtent</span>
            </div>
          )}
          <div className="grid grid-cols-[200px_minmax(0,1fr)] items-center gap-4 max-md:grid-cols-1 max-md:gap-1.5">
            <span className="text-[14px] text-craie">{x.mot}</span>
            <div className="relative h-11 overflow-hidden rounded-[12px] bg-relief">
              <div className="absolute inset-y-0 left-0 rounded-[12px]" style={{ width: `${Math.max(3, (x.nombre / max) * 100)}%`, background: coul(i) }} />
              <span className="relative flex h-full items-center px-4 font-titre text-[20px] tabular-nums text-encre">{x.nombre}</span>
            </div>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

// ———————————————————————— C · un entonnoir lisse, d'une seule forme, les chiffres à gauche
function VersionC({ d }) {
  const e = d.equipe.etapes;
  const max = Math.max(1, ...e.map((x) => x.nombre));
  const H = 92, W = 100;
  const demi = (n) => 4 + 46 * Math.sqrt(n / max); // la racine : les petites étapes restent visibles
  const pts = e.map((x, i) => ({ y: i * H + H / 2, r: demi(x.nombre) }));
  const haut = `M ${50 - pts[0].r} 0 L ${50 + pts[0].r} 0`;
  let droite = "", gauche = "";
  pts.forEach((p, i) => {
    const prev = i ? pts[i - 1] : { y: 0, r: p.r };
    const ym = (prev.y + p.y) / 2;
    droite += ` C ${50 + prev.r} ${ym}, ${50 + p.r} ${ym}, ${50 + p.r} ${p.y}`;
  });
  const fin = e.length * H;
  droite += ` L ${50 + pts.at(-1).r} ${fin}`;
  gauche = ` L ${50 - pts.at(-1).r} ${fin} L ${50 - pts.at(-1).r} ${pts.at(-1).y}`;
  [...pts].reverse().forEach((p, k, l) => {
    const suiv = l[k + 1] || { y: 0, r: p.r };
    const ym = (p.y + suiv.y) / 2;
    gauche += ` C ${50 - p.r} ${ym}, ${50 - suiv.r} ${ym}, ${50 - suiv.r} ${suiv.y}`;
  });
  return (
    <div className="grid grid-cols-[220px_minmax(0,1fr)_150px] max-md:grid-cols-[120px_minmax(0,1fr)_90px]">
      <div className="flex flex-col">
        {e.map((x) => (
          <div key={x.cle} className="flex flex-col justify-center border-t border-encre/[0.08] first:border-t-0" style={{ height: H }}>
            <span className="font-titre text-[28px] leading-8 tabular-nums text-encre">{x.nombre}</span>
            <span className="text-[13px] text-ardoise">{x.mot}</span>
          </div>
        ))}
      </div>
      <div className="relative">
        <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${fin}`} preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id="entonnoir-lisse" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--k-menthe-rgb))" stopOpacity="0.6" />
              <stop offset="100%" stopColor="rgb(var(--k-menthe-rgb))" stopOpacity="0.12" />
            </linearGradient>
          </defs>
          <path d={`${haut}${droite}${gauche} Z`} fill="url(#entonnoir-lisse)" />
          {e.slice(1).map((x, i) => <line key={x.cle} x1="0" x2={W} y1={(i + 1) * H} y2={(i + 1) * H} stroke="rgb(var(--k-encre-rgb) / 0.08)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </div>
      <div className="flex flex-col">
        {e.map((x) => (
          <div key={x.cle} className="flex flex-col items-end justify-center border-t border-encre/[0.08] text-right first:border-t-0" style={{ height: H }}>
            {x.de ? <><span className="text-[17px] tabular-nums text-encre">{pct(x.taux)}</span><span className="text-[12.5px] text-ardoise">{PRECEDENTE[x.cle]}</span></> : <span className="text-[12.5px] text-ardoise">le départ</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ———————————————————————— D · colonnes côte à côte, la perte grisée, le taux entre deux colonnes
function VersionD({ d }) {
  const e = d.equipe.etapes;
  const max = Math.max(1, ...e.map((x) => x.nombre));
  const H = 280;
  return (
    <div className="flex items-end gap-2 overflow-x-auto pb-1">
      {e.map((x, i) => {
        const prev = e[i - 1];
        return (
          <React.Fragment key={x.cle}>
            {prev && (
              <div className="flex w-[72px] flex-none flex-col items-center justify-end gap-1 pb-[60px]" style={{ height: H + 96 }}>
                <span className="rounded-full bg-relief px-2.5 py-1 text-[13px] tabular-nums text-encre">{pct(x.taux)}</span>
                <ArrowRight className="h-4 w-4 text-brume" />
              </div>
            )}
            <div className="flex min-w-[96px] flex-1 flex-col gap-2">
              <div className="relative mt-9 rounded-[14px]" style={{ height: H }}>
                {/* La perte : ce qui ne passe pas de l'étape d'avant, en hachures légères. */}
                {prev && <div className="absolute inset-x-0 bottom-0 rounded-[14px]" style={{ height: `${(prev.nombre / max) * 100}%`, background: `repeating-linear-gradient(135deg, ${coul(i, 0.2)} 0 6px, transparent 6px 12px)` }} />}
                <div className="absolute inset-x-0 bottom-0 rounded-[14px]" style={{ height: `${Math.max(2, (x.nombre / max) * 100)}%`, background: coul(i) }} />
                <span className={`absolute inset-x-0 text-center font-titre text-[24px] leading-7 tabular-nums text-encre`} style={{ bottom: `calc(${Math.min(100, ((prev ? prev.nombre : x.nombre) / max) * 100)}% + 8px)` }}>{x.nombre}</span>
              </div>
              <span className="text-center text-[13px] leading-[17px] text-ardoise">{x.mot}</span>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ———————————————————————— E · les étapes en cartes, une flèche et le taux entre elles, la proportion en bande dessous
function VersionE({ d }) {
  const e = d.equipe.etapes;
  const total = e.reduce((a, x) => a + x.nombre, 0) || 1;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
        {e.map((x, i) => (
          <React.Fragment key={x.cle}>
            {i > 0 && (
              <div className="flex w-[64px] flex-none flex-col items-center justify-center gap-1">
                <ArrowRight className="h-4 w-4 text-brume" />
                <span className="text-[13px] tabular-nums text-encre">{pct(x.taux)}</span>
              </div>
            )}
            <div className="flex min-w-[140px] flex-1 flex-col gap-1 rounded-[18px] bg-relief px-5 py-4">
              <span className="font-titre text-[30px] leading-9 tabular-nums text-encre">{x.nombre}</span>
              <span className="text-[13px] text-ardoise">{x.mot}</span>
            </div>
          </React.Fragment>
        ))}
      </div>
      <div className="flex h-2.5 w-full gap-1 overflow-hidden rounded-full" aria-hidden>
        {e.map((x, i) => <span key={x.cle} className="h-full rounded-full" style={{ width: `${(x.nombre / total) * 100}%`, minWidth: 6, background: coul(i) }} />)}
      </div>
      <p className="m-0 text-[13.5px] text-ardoise">De la fiche reçue au projet présenté : <span className="text-encre">{pct(d.equipe.global)}</span>.</p>
    </div>
  );
}

// ———————————————————————— F · un petit entonnoir par personne, l'équipe en tête
function MiniEntonnoir({ etapes, max }) {
  return (
    <div className="flex flex-col gap-1">
      {etapes.map((x, i) => (
        <div key={x.cle} className="flex items-center gap-2">
          <div className="flex h-5 flex-1 justify-center">
            <span className="h-full rounded-[5px]" style={{ width: `${Math.max(4, (x.nombre / max) * 100)}%`, background: coul(i) }} />
          </div>
          <span className="w-8 text-right text-[13px] tabular-nums text-craie">{x.nombre}</span>
        </div>
      ))}
    </div>
  );
}
function VersionF({ d }) {
  const tous = [{ email: "equipe", prenom: "L'équipe", global: d.equipe.global, etapes: d.equipe.etapes }, ...d.personnes];
  const max = Math.max(1, ...d.equipe.etapes.map((x) => x.nombre));
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-[13px] text-brume">De haut en bas : {d.equipe.etapes.map((x) => x.mot.toLowerCase()).join(", ")}. Même échelle pour tous.</p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
        {tous.map((p, k) => (
          <div key={p.email} className={`flex flex-col gap-3 rounded-[18px] px-5 py-4 ${k === 0 ? "bg-encre/[0.1]" : "bg-relief"}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] text-encre">{p.prenom}</span>
              <span className="text-[12.5px] tabular-nums text-ardoise">{pct(p.global)} <span className="text-brume">fiche → projet</span></span>
            </div>
            <MiniEntonnoir etapes={p.etapes} max={max} />
          </div>
        ))}
      </div>
    </div>
  );
}

const VERSIONS = [
  ["a", "A · L'actuel", "L'entonnoir d'aujourd'hui, pour comparer : trapèzes centrés, la part gardée à droite.", VersionA],
  ["b", "B · Barres", "Des barres alignées à gauche, plus faciles à comparer entre elles ; entre deux étapes, combien passent et combien s'arrêtent, en clair.", VersionB],
  ["c", "C · Lisse", "Un seul entonnoir aux bords courbes, qui se lit d'un coup d'œil ; les nombres à gauche, la part gardée à droite.", VersionC],
  ["d", "D · Colonnes", "Les étapes en colonnes, de gauche à droite ; la perte de l'étape d'avant en hachures, le taux entre deux colonnes.", VersionD],
  ["e", "E · Cartes", "Une carte par étape, une flèche et le taux entre elles ; dessous, une bande qui montre les proportions. Le plus compact.", VersionE],
  ["f", "F · Par personne", "Un petit entonnoir par personne, à la même échelle, l'équipe en tête : on voit qui perd où.", VersionF],
];

export default function PlancheEntonnoir() {
  const user = useUser();
  const [v, setV] = useState("b");
  const [voirExemple, setVoirExemple] = useState(false);
  const { data, error } = useQuery({ queryKey: ["statistiques-avancees", 30], queryFn: () => base44.request("GET", "/api/statistiques/avancees?jours=30"), staleTime: 30_000, retry: false });
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const vraies = data?.equipe?.etapes?.length ? data : null;
  const d = voirExemple || !vraies ? EXEMPLE : vraies;
  const [, , phrase, V] = VERSIONS.find(([c]) => c === v);
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-6 pb-16 pt-6 max-md:px-4">
      <div className="flex flex-wrap items-center gap-3 md:pr-16">
        <h1 className="k-titre-page m-0 flex-1">L'entonnoir</h1>
        {d.exemple
          ? <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé{!vraies && error ? " : les vraies données ne se lisent pas" : ""}</span>
          : <span className="text-[13px] text-brume">Les vraies données, 30 jours</span>}
        {vraies && <button type="button" onClick={() => setVoirExemple((x) => !x)} className="k-pastille-ronde">{voirExemple ? "Les vraies données" : "Voir l'exemple"}</button>}
      </div>
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Les versions">
        {VERSIONS.map(([c, nom]) => <button key={c} type="button" role="tab" aria-selected={c === v} onClick={() => setV(c)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{nom}</button>)}
      </div>
      <p className="m-0 -mt-1 text-[14px] text-ardoise">{phrase}</p>
      <div className="pt-4"><V key={v} d={d} /></div>
    </div>
  );
}
