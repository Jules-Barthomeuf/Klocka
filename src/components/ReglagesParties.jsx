import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff, SlidersHorizontal } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Cacher des parties de l'écran à toute l'équipe (18 déc. 2026, Jules : « un truc de paramètres où je cache les parties que
// je veux ; Projets en cours, je ne veux pas le supprimer, juste le cacher à tout le monde, à moi aussi »). La liste vit sur
// le serveur (server/parties-cachees.js) ; chaque écran la relit chaque minute : une partie cachée disparaît chez tous.

const CLE = ["parties-cachees"];

export function usePartiesCachees() {
  const q = useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/parties-cachees"), staleTime: 30_000, refetchInterval: 60_000, retry: false });
  const cachees = new Set(q.data?.cachees || []);
  // L'accès aux vues par personne (19 déc. 2026, Paul AI) : `acces.paul` pour soi ; pour Jules, l'équipe et ses accès.
  return { cachee: (id) => cachees.has(id), peutModifier: !!q.data?.peut_modifier, parties: q.data?.parties || [], cachees,
    acces: q.data?.acces || {}, vuesAcces: q.data?.vues_acces || [], equipe: q.data?.equipe || [], charge: !!q.data };
}

/** Le bouton « Parties » et sa liste : un interrupteur par partie, Visible ou Cachée. Rien pour qui n'est pas super admin. */
export function ReglagesParties() {
  const { peutModifier, parties, cachees } = usePartiesCachees();
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (ref.current && !ref.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  if (!peutModifier) return null;
  const basculer = async (id) => {
    const cachee = !cachees.has(id);
    setErreur(null);
    qc.setQueryData(CLE, (d) => d && { ...d, cachees: cachee ? [...d.cachees, id] : d.cachees.filter((x) => x !== id) });
    try { const r = await base44.request("PUT", "/api/parties-cachees", { body: { id, cachee } }); qc.setQueryData(CLE, (d) => d && { ...d, cachees: r.cachees }); }
    catch (e) { setErreur(e?.message || "Impossible."); qc.invalidateQueries({ queryKey: CLE }); }
  };
  const groupes = [...new Set(parties.map((p) => p.groupe))];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} title="Cacher ou montrer des parties, pour toute l'équipe"
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
        <SlidersHorizontal className="h-3.5 w-3.5" />Parties{cachees.size ? <span className="text-brume"> · {cachees.size} cachée{cachees.size > 1 ? "s" : ""}</span> : null}
      </button>
      {ouvert && (
        <div className="absolute right-0 top-11 z-50 flex max-h-[70vh] w-[340px] flex-col gap-4 overflow-y-auto rounded-[18px] border border-bord-doux bg-panel-solid p-4 shadow-[0_24px_60px_-18px_rgb(0_0_0/0.6)]">
          <p className="m-0 text-[12.5px] leading-[1.5] text-ardoise">Une partie cachée disparaît pour toute l'équipe, vous compris. Rien n'est supprimé : un clic la fait revenir.</p>
          {groupes.map((g) => (
            <div key={g} className="flex flex-col">
              <span className="mb-1 text-[12px] text-brume">{g}</span>
              {parties.filter((p) => p.groupe === g).map((p) => {
                const cachee = cachees.has(p.id);
                return (
                  <button key={p.id} type="button" role="switch" aria-checked={!cachee} onClick={() => basculer(p.id)}
                    className="flex items-center justify-between gap-3 rounded-[10px] px-2 py-2 text-left text-[13.5px] transition-colors hover:bg-ctl" style={{ background: "transparent" }}>
                    <span className={`flex min-w-0 items-center gap-2 ${cachee ? "text-brume" : "text-encre"}`}>{cachee && <EyeOff className="h-3.5 w-3.5 flex-none" />}<span className="truncate">{p.mot}</span></span>
                    <span aria-hidden className={`relative h-5 w-9 flex-none rounded-full transition-colors ${cachee ? "bg-encre/[0.14]" : "bg-menthe"}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-fond transition-[left] ${cachee ? "left-0.5" : "left-[18px]"}`} />
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {/* L'accès à Paul AI a quitté ce menu pour la page Assistant (20 déc. 2026) : ReglagesAcces, plus bas. */}
          {erreur && <p className="m-0 text-[12.5px] text-alerte">{erreur}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * L'accès à une vue, personne par personne (19 déc. 2026 dans « Parties » du Dashboard ; sur la page Assistant depuis le
 * 20 déc. 2026, Jules : « un réglage pour toujours mettre l'accès à certaines personnes ou pas »). Un interrupteur par
 * membre de l'équipe ; un super admin a toujours accès, son interrupteur est figé. Rien pour qui n'est pas super admin.
 */
export function ReglagesAcces({ vue, mot }) {
  const { peutModifier, equipe } = usePartiesCachees();
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (ref.current && !ref.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  if (!peutModifier) return null;
  const donnerAcces = async (email, oui) => {
    setErreur(null);
    qc.setQueryData(CLE, (d) => d && { ...d, equipe: d.equipe.map((m) => (m.email === email ? { ...m, acces: { ...m.acces, [vue]: oui } } : m)) });
    try { await base44.request("PUT", "/api/parties-cachees/acces", { body: { vue, email, oui } }); }
    catch (e) { setErreur(e?.message || "Impossible."); }
    qc.invalidateQueries({ queryKey: CLE });
  };
  const avec = equipe.filter((m) => m.acces?.[vue]).length;
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} title={`Qui a accès à ${mot}`}
        className="inline-flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
        <SlidersHorizontal className="h-3.5 w-3.5" />Accès<span className="text-brume"> · {avec}</span>
      </button>
      {ouvert && (
        <div className="absolute left-0 top-10 z-50 flex max-h-[70vh] w-[320px] flex-col overflow-y-auto rounded-[18px] border border-bord-doux bg-panel-solid p-4 shadow-[0_24px_60px_-18px_rgb(0_0_0/0.6)]">
          <p className="m-0 mb-2 text-[12.5px] leading-[1.5] text-ardoise">Qui voit {mot} sur la page Assistant. Gardé tant que vous ne le changez pas.</p>
          {equipe.map((m) => {
            const oui = !!m.acces?.[vue];
            return (
              <button key={m.email} type="button" role="switch" aria-checked={oui} disabled={m.super_admin} onClick={() => donnerAcces(m.email, !oui)}
                title={m.super_admin ? "Toujours accès (super admin)" : undefined}
                className="flex items-center justify-between gap-3 rounded-[10px] px-2 py-2 text-left text-[13.5px] transition-colors enabled:hover:bg-ctl disabled:cursor-default" style={{ background: "transparent" }}>
                <span className={`min-w-0 truncate ${oui ? "text-encre" : "text-brume"}`}>{m.nom}</span>
                <span aria-hidden className={`relative h-5 w-9 flex-none rounded-full transition-colors ${oui ? "bg-menthe" : "bg-encre/[0.14]"} ${m.super_admin ? "opacity-50" : ""}`}>
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-fond transition-[left] ${oui ? "left-[18px]" : "left-0.5"}`} />
                </span>
              </button>
            );
          })}
          {erreur && <p className="m-0 mt-2 text-[12.5px] text-alerte">{erreur}</p>}
        </div>
      )}
    </div>
  );
}
