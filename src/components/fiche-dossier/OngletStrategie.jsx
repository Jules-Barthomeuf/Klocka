import React, { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

// L'onglet Stratégie de la fiche d'un client (13 déc. 2026, Jules : « la transcription complète à gauche, qu'on peut voir,
// où on peut naviguer, scroller ; à droite un encart détaillé avec le résumé détaillé de l'interaction ») : l'appel de
// stratégie le plus récent (server/visio/strategie-client.js). Un clic sur une citation de l'encart amène la transcription
// à la réplique d'où elle vient. Un exemple inventé le dit en tête.

const CARTE = "rounded-[20px] bg-relief";
const norme = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const dateLongue = (v) => (v ? new Date(v).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }) : null);
const minute = (t, debut) => { if (!t || !debut) return null; const s = Math.max(0, Math.round((Date.parse(t) - Date.parse(debut)) / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

function Bloc({ titre, children }) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="m-0 text-[13px] font-medium uppercase tracking-[0.08em] text-brume">{titre}</h4>
      {children}
    </section>
  );
}

export default function OngletStrategie({ v }) {
  const q = useQuery({ queryKey: ["fiche-strategie", v.cle], queryFn: () => base44.request("GET", `/api/fiche-dossier/strategie?cle=${encodeURIComponent(v.cle)}&nom=${encodeURIComponent(v.nom || "")}`), staleTime: 60_000 });
  const fil = useRef(null);
  const [vue, setVue] = useState(null);
  if (q.isLoading) return <p className="m-0 px-1 text-[14px] text-brume">Lecture de l'appel de stratégie…</p>;
  if (q.isError) return <p className="m-0 px-1 text-[14px] text-alerte">{q.error?.message || "La stratégie ne se lit pas."}</p>;
  const s = q.data?.seance;
  if (!s) {
    return (
      <section className={`${CARTE} px-5 py-5`}>
        <p className="m-0 text-[15px] text-encre">Pas encore d'appel de stratégie pour ce client.</p>
        <p className="m-0 mt-1 text-[14px] text-ardoise">Il s'enregistre en visio avec l'extension, ou s'importe depuis le CRM (Clients, Importer un transcript).</p>
      </section>
    );
  }
  const prenomClient = String(s.client || "").split(/\s+/)[0] || "Le client";
  // Une citation de l'encart : la réplique qui la contient, mise en avant au centre de la transcription.
  const allerA = (citation) => {
    const c = norme(citation);
    const r = c && s.repliques.find((x) => norme(x.texte).includes(c));
    if (!r) return;
    setVue(r.n);
    fil.current?.querySelector(`[data-n="${r.n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const Citation = ({ texte }) => (texte ? (
    <button type="button" onClick={() => allerA(texte)} className="m-0 block text-left text-[13px] italic leading-[18px] text-brume hover:text-ardoise" style={{ background: "transparent" }} title="Voir dans la transcription">
      « {texte} »
    </button>
  ) : null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <h3 className="m-0 text-[20px] font-normal text-encre">Appel de stratégie</h3>
        <span className="text-[14px] text-ardoise">{[dateLongue(s.le), s.duree_min ? `${s.duree_min} min` : null, `avec ${s.par}`].filter(Boolean).join(" · ")}</span>
        {s.exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}
        {q.data.autres > 0 && <span className="text-[13px] text-brume">{q.data.autres} appel{q.data.autres > 1 ? "s" : ""} plus ancien{q.data.autres > 1 ? "s" : ""}</span>}
      </div>
      {/* Les deux colonnes à la même largeur (13 déc. 2026, Jules : « la transcription est trop large »). */}
      <div className="flex min-h-0 gap-3 max-md:flex-col">
        {/* La transcription, complète, qu'on fait défiler. */}
        <section ref={fil} aria-label="Transcription" className={`${CARTE} flex min-w-0 flex-1 basis-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-4 md:max-h-[calc(100dvh-330px)]`}>
          {s.repliques.map((r) => (
            <div key={r.n} data-n={r.n} className={`flex flex-col gap-1 rounded-[12px] transition-colors ${vue === r.n ? "-mx-2 bg-menthe/10 px-2 py-1.5" : ""}`}>
              <span className="flex items-baseline gap-2 text-[13px]">
                <span className={r.qui === "client" ? "text-encre" : "text-pervenche"}>{r.qui === "client" ? prenomClient : s.par}</span>
                {minute(r.t, s.le) && <span className="tabular-nums text-brume">{minute(r.t, s.le)}</span>}
              </span>
              <p className={`m-0 text-[15px] leading-[1.55] [text-wrap:pretty] ${r.qui === "client" ? "text-encre" : "text-ardoise"}`}>{r.texte}</p>
            </div>
          ))}
        </section>
        {/* L'encart : le résumé détaillé de l'appel. */}
        <aside aria-label="Résumé de l'appel" className={`${CARTE} flex min-w-0 flex-1 basis-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 py-4 md:max-h-[calc(100dvh-330px)]`}>
          {s.resume && <Bloc titre="Le résumé"><p className="m-0 text-[15px] leading-[1.6] text-encre [text-wrap:pretty]">{s.resume}</p></Bloc>}
          {s.fiche.length > 0 && (
            <Bloc titre="Sa stratégie">
              <dl className="m-0 flex flex-col">
                {s.fiche.map((x) => (
                  <div key={x.libelle} className="flex gap-3 border-t border-trait py-2 first:border-t-0 first:pt-0">
                    <dt className="w-[42%] flex-none text-[13.5px] text-ardoise">{x.libelle}</dt>
                    <dd className="m-0 min-w-0 text-[14px] text-encre">{x.valeur}</dd>
                  </div>
                ))}
              </dl>
            </Bloc>
          )}
          {s.ressenti && <Bloc titre={`Ce que ${s.par} a ressenti`}><p className="m-0 text-[14.5px] leading-[1.55] text-encre">{s.ressenti}</p></Bloc>}
          {s.raisonnement.length > 0 && (
            <Bloc titre="Ce qu'on en retient">
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {s.raisonnement.map((x, i) => <li key={i} className="flex gap-2 text-[14px] leading-[1.5] text-encre"><span className="mt-[8px] h-1 w-1 flex-none rounded-full bg-brume" />{x}</li>)}
              </ul>
            </Bloc>
          )}
          {s.a_completer.length > 0 && <Bloc titre="À compléter"><p className="m-0 text-[14px] text-alerte">{s.a_completer.join(" · ")}</p></Bloc>}
          {s.pour_mandataires && <Bloc titre="Pour les mandataires"><p className="m-0 text-[14px] leading-[1.55] text-ardoise">{s.pour_mandataires}</p></Bloc>}
          {s.sections.map((sec) => (
            <Bloc key={sec.titre} titre={sec.titre}>
              <div className="flex flex-col gap-2.5">
                {sec.lignes.map((l) => (
                  <div key={l.titre} className="flex flex-col gap-0.5">
                    <span className="text-[13px] text-ardoise">{l.titre}</span>
                    <span className="text-[14px] leading-[1.5] text-encre">{l.valeur}</span>
                    <Citation texte={l.citation} />
                  </div>
                ))}
              </div>
            </Bloc>
          ))}
        </aside>
      </div>
    </div>
  );
}
