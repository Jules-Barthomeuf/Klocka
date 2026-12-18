import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Quote } from "lucide-react";
import { BarreMoments } from "@/components/crm/MomentsForts";
import { CLIENT, EQUIPIER, LE, MOMENTS, PROJET, REPLIQUES, RESUME, SORTES } from "@/pages/moments-exemple";

// La planche des moments forts d'un rendez-vous (18 déc. 2026, Jules : « voir les moments chauds, les highlights, naviguer
// avec des flèches, le passage encadré ; au clic sur un moment, à gauche une interprétation à la place du résumé, comme une
// analyse de bail : la clause à gauche, le document à droite »). Quatre versions sur la même présentation inventée, pour
// choisir. Rien n'est lu par l'IA ici : les moments sont écrits à la main dans moments-exemple.js.
// Réservée à l'équipe, hors menu (adresse /PlancheMomentsForts).

const VERSIONS = [
  ["A", "Analyse de bail", "Choisie le 18 déc. : flèches en haut à gauche, on passe d'un moment à l'autre sans revenir au résumé."],
  ["B", "Frise", "Une ligne du temps au-dessus de la transcription, un point par moment."],
  ["C", "Notes en marge", "Chaque moment posé dans la marge, en face de son passage, comme un commentaire."],
  ["D", "Lecture guidée", "On lit moment par moment, avec une barre de lecture en bas ; le résumé reste en haut."],
];

const heure = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const jour = new Date(LE).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const DUREE = REPLIQUES[REPLIQUES.length - 1].s + 10;
const momentDe = (n) => MOMENTS.findIndex((m) => n >= m.de && n <= m.a);

/** Le moment choisi, et les flèches du clavier pour passer au suivant ou au précédent. */
function useMoment(depart = null) {
  const [i, setI] = useState(depart);
  useEffect(() => {
    const k = (e) => {
      if (/input|textarea/i.test(e.target?.tagName)) return;
      if (e.key === "ArrowRight") { e.preventDefault(); setI((x) => (x == null ? 0 : Math.min(MOMENTS.length - 1, x + 1))); }
      if (e.key === "ArrowLeft") { e.preventDefault(); setI((x) => (x == null ? 0 : Math.max(0, x - 1))); }
      if (e.key === "Escape") setI(depart);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [depart]);
  return [i, setI];
}

function Pastille({ sorte, petite = false }) {
  const s = SORTES[sorte];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full ${s.fond} ${petite ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-1 text-[12.5px]"} ${s.texte}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.point}`} />{s.mot}
    </span>
  );
}

function Fleches({ i, setI, large = false }) {
  const m = i == null ? null : MOMENTS[i];
  return (
    <div className={`flex items-center gap-2 ${large ? "w-full" : ""}`}>
      <button type="button" aria-label="Moment précédent" disabled={i == null || i === 0} onClick={() => setI((x) => Math.max(0, (x ?? 0) - 1))}
        className="grid h-8 w-8 place-items-center rounded-full bg-ctl text-encre disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[64px] text-center text-[13px] tabular-nums text-ardoise">{i == null ? `${MOMENTS.length} moments` : `${i + 1} / ${MOMENTS.length}`}</span>
      <button type="button" aria-label="Moment suivant" disabled={i === MOMENTS.length - 1} onClick={() => setI((x) => (x == null ? 0 : Math.min(MOMENTS.length - 1, x + 1)))}
        className="grid h-8 w-8 place-items-center rounded-full bg-ctl text-encre disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
      {large && m && <span className="ml-2 flex min-w-0 items-center gap-2"><Pastille sorte={m.sorte} petite /><span className="truncate text-[13.5px] text-encre">{m.titre}</span></span>}
    </div>
  );
}

/** La transcription : chaque moment encadré de sa couleur, celui qui est choisi plus franc et ramené au milieu. */
function Transcription({ actif, onChoisir, marge = false, enTete = null, pied = null }) {
  const boite = useRef(null);
  const lignes = useRef({});
  useEffect(() => {
    if (actif == null || !boite.current) return;
    const el = lignes.current[MOMENTS[actif].de];
    if (el) boite.current.scrollTo({ top: el.offsetTop - boite.current.clientHeight / 3, behavior: "smooth" });
  }, [actif]);
  const blocs = [];
  for (let n = 0; n < REPLIQUES.length; n++) {
    const k = momentDe(n);
    if (k < 0) { blocs.push({ n, k: -1, repliques: [REPLIQUES[n]] }); continue; }
    const m = MOMENTS[k];
    blocs.push({ n, k, repliques: REPLIQUES.slice(m.de, m.a + 1) });
    n = m.a;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-3 px-6 pb-2 pt-5">
        <span className="inline-flex items-center gap-2 text-[15px] font-medium text-encre"><FileText className="h-4 w-4 text-ardoise" />Transcription <span className="font-normal text-ardoise">· {REPLIQUES.length} répliques</span></span>
      </div>
      {enTete}
      <div ref={boite} className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-6 pt-2">
        {blocs.map((b) => {
          const m = b.k >= 0 ? MOMENTS[b.k] : null;
          const s = m && SORTES[m.sorte];
          const choisi = b.k >= 0 && b.k === actif;
          const texte = (
            <div ref={(el) => { lignes.current[b.n] = el; }}
              onClick={m ? () => onChoisir(b.k) : undefined}
              className={`flex flex-col gap-3 ${m ? `-mx-3 cursor-pointer rounded-[12px] px-3 py-2 ring-1 transition-colors ${choisi ? `${s.fond} ring-2 ${s.anneau}` : "ring-trait hover:bg-carte"}` : ""}`}>
              {b.repliques.map((x) => (
                <div key={x.n} className="flex flex-col gap-0.5">
                  <span className="flex items-baseline gap-2 text-[12.5px]">
                    <span className={x.qui === "client" ? "text-encre" : "text-ardoise"}>{x.nom}</span>
                    <span className="tabular-nums text-brume">{heure(x.s)}</span>
                    {m && x.n === m.de && !marge && <span className="ml-auto"><Pastille sorte={m.sorte} petite /></span>}
                  </span>
                  <p className="m-0 text-[14px] leading-[1.55] text-craie">{x.texte}</p>
                </div>
              ))}
            </div>
          );
          if (!marge) return <React.Fragment key={b.n}>{texte}</React.Fragment>;
          return (
            <div key={b.n} className="grid grid-cols-[minmax(0,1fr)_230px] gap-5">
              {texte}
              {m ? (
                <button type="button" onClick={() => onChoisir(b.k)}
                  className={`flex h-fit flex-col gap-1.5 rounded-[12px] border-l-2 px-3 py-2 text-left transition-colors ${choisi ? `${s.fond} border-current ${s.texte}` : "border-trait bg-carte hover:bg-ctl"}`}>
                  <Pastille sorte={m.sorte} petite />
                  <span className="text-[13px] leading-[1.4] text-encre">{m.titre}</span>
                  {choisi && <span className="text-[12.5px] leading-[1.5] text-craie">{m.lecture}</span>}
                  {choisi && <span className="text-[12.5px] leading-[1.5] text-encre">À faire : <span className="text-craie">{m.reponse}</span></span>}
                </button>
              ) : <span />}
            </div>
          );
        })}
      </div>
      {pied}
    </div>
  );
}

/** L'explication d'un moment : ce qu'il a dit, ce que ça veut dire, comment y répondre. */
function Explication({ i, setI, retour = true }) {
  const m = MOMENTS[i];
  return (
    <div className="flex flex-col gap-6">
      {retour && (
        <button type="button" onClick={() => setI(null)} className="inline-flex w-fit items-center gap-1.5 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          <ArrowLeft className="h-3.5 w-3.5" />Résumé
        </button>
      )}
      <div className="flex flex-col gap-3">
        <span className="flex items-center gap-2"><Pastille sorte={m.sorte} /><span className="text-[12.5px] tabular-nums text-brume">à {heure(REPLIQUES[m.de].s)}</span></span>
        <h3 className="m-0 text-[20px] font-medium leading-[1.3] text-encre">{m.titre}</h3>
      </div>
      <blockquote className="m-0 flex gap-2.5 rounded-[14px] bg-carte px-4 py-3">
        <Quote className="h-4 w-4 flex-none text-brume" />
        <span className="text-[14px] italic leading-[1.55] text-craie">« {m.citation} »<span className="not-italic text-ardoise"> · {CLIENT.split(" ")[0]}</span></span>
      </blockquote>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-ardoise">Ce que ça veut dire</span>
        <p className="m-0 text-[15px] leading-[1.6] text-encre">{m.lecture}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12.5px] text-ardoise">Comment y répondre</span>
        <p className="m-0 text-[14px] leading-[1.6] text-craie">{m.reponse}</p>
      </div>
    </div>
  );
}

function Resume() {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12.5px] text-ardoise">Résumé</span>
      <p className="m-0 text-[15px] leading-[1.6] text-encre">{RESUME}</p>
    </div>
  );
}

function ListeMoments({ i, setI }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12.5px] text-ardoise">Moments forts · {MOMENTS.length}</span>
      <div className="flex flex-col gap-1.5">
        {MOMENTS.map((m, k) => (
          <button key={k} type="button" onClick={() => setI(k)}
            className={`flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors ${k === i ? "bg-ctl" : "bg-carte hover:bg-ctl"}`}>
            <span className={`h-2 w-2 flex-none rounded-full ${SORTES[m.sorte].point}`} />
            <span className="min-w-0 flex-1 text-[14px] leading-[1.4] text-encre">{m.titre}</span>
            <span className="flex-none text-[12px] tabular-nums text-brume">{heure(REPLIQUES[m.de].s)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const Gauche = ({ children }) => <div className="flex min-h-0 flex-col gap-7 overflow-y-auto border-r border-trait px-6 py-5">{children}</div>;

function VersionA() {
  const [i, setI] = useMoment(null);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Gauche>
        <BarreMoments nb={MOMENTS.length} i={i} setI={setI} />
        {i == null ? <><Resume /><ListeMoments i={i} setI={setI} /></> : <Explication i={i} setI={setI} />}
      </Gauche>
      <Transcription actif={i} onChoisir={setI} />
    </div>
  );
}

function Frise({ i, setI }) {
  return (
    <div className="px-6 pb-3 pt-1">
      <div className="relative h-9">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-trait" />
        {MOMENTS.map((m, k) => {
          const g = (REPLIQUES[m.de].s / DUREE) * 100;
          return (
            <button key={k} type="button" title={m.titre} aria-label={m.titre} onClick={() => setI(k)}
              className={`absolute top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-all ${k === i ? `h-6 w-6 ring-2 ${SORTES[m.sorte].anneau} bg-panel-solid` : "h-4 w-4 hover:scale-125"}`}
              style={{ left: `${g}%` }}>
              <span className={`rounded-full ${SORTES[m.sorte].point} ${k === i ? "h-3 w-3" : "h-full w-full"}`} />
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-[11.5px] tabular-nums text-brume"><span>0:00</span><span>{heure(DUREE)}</span></div>
    </div>
  );
}

function VersionB() {
  const [i, setI] = useMoment(null);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Gauche>
        {i == null ? (
          <>
            <Resume />
            <div className="flex flex-wrap gap-1.5">{Object.keys(SORTES).filter((k) => MOMENTS.some((m) => m.sorte === k)).map((k) => <Pastille key={k} sorte={k} petite />)}</div>
            <p className="m-0 text-[13px] text-brume">Touchez un point de la frise, ou les flèches du clavier.</p>
          </>
        ) : <Explication i={i} setI={setI} />}
      </Gauche>
      <Transcription actif={i} onChoisir={setI}
        enTete={<div className="flex items-end gap-3"><div className="min-w-0 flex-1"><Frise i={i} setI={setI} /></div><div className="pb-5 pr-6"><Fleches i={i} setI={setI} /></div></div>} />
    </div>
  );
}

function VersionC() {
  const [i, setI] = useMoment(null);
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.7fr)_minmax(0,1.6fr)]">
      <Gauche>
        <Resume />
        <div className="flex flex-col gap-2">
          <span className="text-[12.5px] text-ardoise">Moments forts</span>
          {MOMENTS.map((m, k) => (
            <button key={k} type="button" onClick={() => setI(k)} className={`flex items-center gap-2 text-left text-[13.5px] ${k === i ? "text-encre" : "text-craie hover:text-encre"}`} style={{ background: "transparent" }}>
              <span className={`h-2 w-2 flex-none rounded-full ${SORTES[m.sorte].point}`} /><span className="truncate">{m.titre}</span>
            </button>
          ))}
        </div>
        <Fleches i={i} setI={setI} />
      </Gauche>
      <Transcription actif={i} onChoisir={setI} marge />
    </div>
  );
}

function VersionD() {
  const [i, setI] = useMoment(0);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Gauche>
          <div className="rounded-[14px] bg-carte px-4 py-3"><span className="text-[12.5px] text-ardoise">En bref · </span><span className="text-[13.5px] leading-[1.55] text-craie">{RESUME}</span></div>
          {i != null && <Explication i={i} setI={setI} retour={false} />}
        </Gauche>
        <Transcription actif={i} onChoisir={setI} />
      </div>
      <div className="flex items-center gap-4 border-t border-trait bg-carte px-6 py-3">
        <div className="min-w-0 flex-1"><Fleches i={i} setI={setI} large /></div>
        <div className="flex flex-none gap-1">
          {MOMENTS.map((m, k) => (
            <button key={k} type="button" aria-label={m.titre} title={m.titre} onClick={() => setI(k)}
              className={`h-1.5 rounded-full transition-all ${SORTES[m.sorte].point} ${k === i ? "w-8" : "w-3 opacity-40 hover:opacity-80"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}

const RENDUS = { A: VersionA, B: VersionB, C: VersionC, D: VersionD };

export default function PlancheMomentsForts() {
  const [v, setV] = useState("A");
  const Rendu = RENDUS[v];
  const choix = VERSIONS.find((x) => x[0] === v);
  return (
    <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-6 py-8">
      <div className="flex flex-col gap-1">
        <h1 className="k-section-titre m-0">Moments forts d'un rendez-vous</h1>
        <p className="m-0 text-[14px] text-ardoise">Planche : une présentation inventée, quatre façons de lire ses moments forts. Flèches ← → du clavier pour passer d'un moment à l'autre, Échap pour revenir.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {VERSIONS.map(([k, mot]) => (
          <button key={k} type="button" onClick={() => setV(k)} aria-pressed={v === k}
            className={`rounded-full px-4 py-1.5 text-[13.5px] transition-colors ${v === k ? "bg-encre text-fond" : "bg-ctl text-craie hover:text-encre"}`}>{k} · {mot}</button>
        ))}
        <span className="ml-2 text-[13px] text-brume">{choix[2]}</span>
      </div>
      <div className="flex h-[780px] flex-col overflow-hidden rounded-[22px] border border-card-border bg-panel-solid">
        <div className="flex items-start justify-between gap-4 border-b border-trait px-6 pb-4 pt-5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] text-ardoise">{jour} · présentation · 7 min</span>
            <h2 className="k-section-titre m-0 truncate">{PROJET}</h2>
            <span className="truncate text-[13px] text-ardoise">Avec {CLIENT}, {EQUIPIER}</span>
          </div>
        </div>
        <Rendu key={v} />
      </div>
    </div>
  );
}
