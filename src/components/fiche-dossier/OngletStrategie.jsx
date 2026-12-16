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

// L'onglet devient « Appels » (14 déc. 2026, Jules : « un truc simple, avec les fiches qui ont tout le contexte ») : la liste
// de tous les appels du client en tête (stratégie, présentations, appels enregistrés d'un clic), puis l'appel choisi.

/** La liste des appels du client : une ligne par appel, le choisi éclairé. */
function ListeAppels({ appels, choisi, onChoisir }) {
  return (
    <section aria-label="Ses appels" className="flex flex-col">
      <h4 className="m-0 mb-1 px-1 text-[13px] font-medium uppercase tracking-[0.08em] text-brume">Ses appels · {appels.length}</h4>
      <div className="flex flex-col border-y border-trait">
        {appels.map((a) => (
          <button key={a.id} type="button" onClick={() => onChoisir(a.id)} aria-current={a.id === choisi}
            className={`flex min-w-0 flex-col gap-0.5 border-t border-trait px-1 py-2.5 text-left transition-colors first:border-t-0 hover:bg-encre/[0.04] ${a.id === choisi ? "bg-encre/[0.06]" : ""}`} style={a.id === choisi ? undefined : { background: "transparent" }}>
            <span className="flex flex-wrap items-baseline gap-x-2 text-[14px]">
              <span className="text-encre">{(dateLongue(a.le) || "").replace(/^./, (c) => c.toUpperCase())}</span>
              <span className="text-ardoise">{[a.titre, a.duree_min ? `${a.duree_min} min` : null, a.par].filter(Boolean).join(" · ")}</span>
            </span>
            {a.apercu && <span className="truncate text-[13.5px] text-brume">{a.apercu}</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

export default function OngletStrategie({ v }) {
  const [choisi, setChoisi] = useState(null);
  const q = useQuery({ queryKey: ["fiche-strategie", v.cle, choisi], queryFn: () => base44.request("GET", `/api/fiche-dossier/strategie?cle=${encodeURIComponent(v.cle)}&nom=${encodeURIComponent(v.nom || "")}${choisi ? `&id=${encodeURIComponent(choisi)}` : ""}`), staleTime: 60_000, placeholderData: (avant) => avant });
  const fil = useRef(null);
  const [vue, setVue] = useState(null);
  if (q.isLoading) return <p className="m-0 px-1 text-[14px] text-brume">Lecture des appels…</p>;
  if (q.isError) return <p className="m-0 px-1 text-[14px] text-alerte">{q.error?.message || "Les appels ne se lisent pas."}</p>;
  const s = q.data?.seance;
  const appels = q.data?.appels || [];
  if (!s) {
    return (
      <section className={`${CARTE} px-5 py-5`}>
        <p className="m-0 text-[15px] text-encre">Pas encore d'appel enregistré pour ce client.</p>
        <p className="m-0 mt-1 text-[14px] text-ardoise">En visio, l'extension Klocka l'enregistre d'un clic (« Enregistrer ») ; un ancien transcript s'importe depuis le CRM (Clients, Importer un transcript).</p>
      </section>
    );
  }
  // Un appel enregistré d'un clic n'a que sa transcription : elle prend toute la largeur.
  const encart = !!(s.resume || s.fiche.length || s.ressenti || s.raisonnement.length || s.a_completer.length || s.pour_mandataires || s.sections.length);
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
      {appels.length > 1 && <ListeAppels appels={appels} choisi={s.id} onChoisir={(id) => { setChoisi(id); setVue(null); }} />}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <h3 className="m-0 text-[20px] font-normal text-encre">{s.titre || "Appel de stratégie"}</h3>
        <span className="text-[14px] text-ardoise">{[dateLongue(s.le), s.duree_min ? `${s.duree_min} min` : null, `avec ${s.par}`].filter(Boolean).join(" · ")}</span>
        {s.exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}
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
        {encart && <aside aria-label="Résumé de l'appel" className={`${CARTE} flex min-w-0 flex-1 basis-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 py-4 md:max-h-[calc(100dvh-330px)]`}>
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
        </aside>}
      </div>
    </div>
  );
}
