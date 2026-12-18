import React, { useEffect } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, Quote } from "lucide-react";
import { SORTES } from "@/lib/moments-forts";

// Les moments forts d'un rendez-vous (18 déc. 2026, Jules, version A de /PlancheMomentsForts) : à gauche le résumé et les
// moments, comme les clauses d'une analyse de bail ; un clic met l'explication à la place du résumé ; les flèches en haut
// de la colonne (et ← → du clavier) passent d'un moment à l'autre sans revenir au résumé.

export const heureCourte = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "");

/** ← → passent d'un moment à l'autre, Échap revient au résumé. */
export function useFlechesMoments(nb, setI, { actif = true } = {}) {
  useEffect(() => {
    if (!actif || !nb) return undefined;
    const k = (e) => {
      if (/input|textarea|select/i.test(e.target?.tagName) || e.target?.isContentEditable) return;
      if (e.key === "ArrowRight") { e.preventDefault(); setI((x) => (x == null ? 0 : Math.min(nb - 1, x + 1))); }
      if (e.key === "ArrowLeft") { e.preventDefault(); setI((x) => (x == null ? 0 : Math.max(0, x - 1))); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [nb, setI, actif]);
}

export function Pastille({ sorte, petite = false }) {
  const s = SORTES[sorte] || SORTES.question;
  return (
    <span className={`inline-flex flex-none items-center gap-1.5 rounded-full ${s.fond} ${petite ? "px-2 py-0.5 text-[11.5px]" : "px-2.5 py-1 text-[12.5px]"} ${s.texte}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.point}`} />{s.mot}
    </span>
  );
}

/** La barre du haut de la colonne de gauche : « Moments forts », puis ‹ 2 / 6 ›. */
export function BarreMoments({ nb, i, setI, lecture = false }) {
  if (lecture) return <div className="flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture des moments forts…</div>;
  if (!nb) return null;
  const bouton = "grid h-8 w-8 place-items-center rounded-full bg-ctl text-encre transition-opacity hover:bg-carte disabled:opacity-35";
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px] text-ardoise">Moments forts</span>
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label="Moment précédent" disabled={i == null || i === 0} onClick={() => setI((x) => Math.max(0, (x ?? 0) - 1))} className={bouton}><ChevronLeft className="h-4 w-4" /></button>
        <span className="min-w-[54px] text-center text-[13px] tabular-nums text-encre">{i == null ? `${nb}` : `${i + 1} / ${nb}`}</span>
        <button type="button" aria-label="Moment suivant" disabled={i === nb - 1} onClick={() => setI((x) => (x == null ? 0 : Math.min(nb - 1, x + 1)))} className={bouton}><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

/** La liste des moments, sous le résumé. `secondes(m)` : le moment de son début. */
export function ListeMoments({ moments, i, setI, secondes }) {
  return (
    <div className="flex flex-col gap-1.5">
      {moments.map((m, k) => (
        <button key={k} type="button" onClick={() => setI(k)}
          className={`flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors ${k === i ? "bg-ctl" : "bg-carte hover:bg-ctl"}`}>
          <span className={`h-2 w-2 flex-none rounded-full ${(SORTES[m.sorte] || SORTES.question).point}`} />
          <span className="min-w-0 flex-1 text-[14px] leading-[1.4] text-encre">{m.titre}</span>
          <span className="flex-none text-[12px] tabular-nums text-brume">{heureCourte(secondes(m))}</span>
        </button>
      ))}
    </div>
  );
}

/** L'explication d'un moment, à la place du résumé : ce qu'il a dit, ce que ça veut dire, comment y répondre. */
export function Explication({ m, qui, debut, onResume }) {
  return (
    <div className="flex flex-col gap-6">
      {onResume && (
        <button type="button" onClick={onResume} className="inline-flex w-fit items-center gap-1.5 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          <ArrowLeft className="h-3.5 w-3.5" />Résumé
        </button>
      )}
      <div className="flex flex-col gap-3">
        <span className="flex items-center gap-2"><Pastille sorte={m.sorte} />{Number.isFinite(debut) && <span className="text-[12.5px] tabular-nums text-brume">à {heureCourte(debut)}</span>}</span>
        <h3 className="m-0 text-[20px] font-medium leading-[1.3] text-encre">{m.titre}</h3>
      </div>
      {m.citation && (
        <blockquote className="m-0 flex gap-2.5 rounded-[14px] bg-carte px-4 py-3">
          <Quote className="h-4 w-4 flex-none text-brume" />
          <span className="text-[14px] italic leading-[1.55] text-craie">« {m.citation} »{qui && <span className="not-italic text-ardoise"> · {qui}</span>}</span>
        </blockquote>
      )}
      {m.lecture && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-ardoise">Ce que ça veut dire</span>
          <p className="m-0 text-[15px] leading-[1.6] text-encre">{m.lecture}</p>
        </div>
      )}
      {m.reponse && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] text-ardoise">Comment y répondre</span>
          <p className="m-0 text-[14px] leading-[1.6] text-craie">{m.reponse}</p>
        </div>
      )}
    </div>
  );
}
