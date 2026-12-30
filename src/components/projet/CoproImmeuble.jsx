import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Loader2, X } from "lucide-react";

// L'immeuble et ses assemblées (29 déc. 2026, Jules, d'après sa maquette : « on a le bâtiment à gauche en 3D et à droite
// les AG avec leurs résolutions »). Un onglet par assemblée, la liste des résolutions qui comptent, puis une résolution à
// la fois : son issue, ce qu'elle coûte au lot, le vote, où elle en est aujourd'hui, son texte dans le PV. La résolution
// ouverte éclaire sa partie de l'immeuble (src/lib/copro-3d-moteur.js) ; un clic sur l'immeuble ouvre la sienne.
// Tout vient de Project.copro_3d : { exemple, lot, scene | immeuble, assemblees }. `exemple` : des PV inventés, dit à l'écran.
// `scene` : la page 3D que Claude a écrite pour cet immeuble (server/scene-3d/kit.js), dans un cadre isolé qui ne voit ni
// la session ni cette page ; on se parle par messages : { klocka: 'pret' | 'zone' } d'elle, { klocka: 'choisir' } de nous.

const ISSUES = {
  vote: ["Voté", "bg-statut-menthe-fond text-statut-menthe"],
  reporte: ["Reporté", "bg-statut-ambre-fond text-statut-ambre"],
  refuse: ["Refusé", "bg-statut-corail-fond text-statut-corail"],
  information: ["Information", "bg-statut-gris-fond text-statut-gris"],
};
const euros = (n) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} €`;
const nombre = (n) => n.toLocaleString("fr-FR");
const jour = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const webgl = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };

/** Ce que la résolution coûte au lot : seulement si elle est votée, sur les tantièmes, sauf mention contraire. */
export function coutLot(r, lot) {
  if (r.cout_texte) return { texte: r.cout_texte, montant: null };
  // Voté sans montant lu : on le dit, au lieu d'annoncer « aucun coût ».
  if (r.issue === "vote" && r.montant == null) return { texte: "Montant non dit", montant: null };
  if (r.issue !== "vote" || !r.montant) return { texte: "Aucun coût", montant: 0 };
  if (!(lot?.total > 0) || lot.tantiemes == null) return { texte: "Quote-part du lot à renseigner", montant: null };
  const m = Math.round((r.montant * lot.tantiemes * 100) / lot.total) / 100;
  return { texte: euros(m), montant: m };
}

export default function CoproImmeuble({ copro }) {
  const { immeuble, scene: page, lot, exemple } = copro;
  const assemblees = useMemo(() => [...(copro.assemblees || [])].sort((a, b) => b.date.localeCompare(a.date)), [copro.assemblees]);
  const [ag, setAg] = useState(0);
  const [ouverte, setOuverte] = useState(null); // l'indice dans les résolutions qui comptent, ou null pour la liste
  const [pv, setPv] = useState(null);
  const [etat, setEtat] = useState("charge");
  const scene = useRef(null), etiquette = useRef(null), moteur = useRef(null), panneau = useRef(null), surZone = useRef(() => {}), cadre = useRef(null);
  const a = assemblees[ag] || null;
  const annee = a?.date.slice(0, 4);
  const cles = useMemo(() => (a?.resolutions || []).filter((r) => r.zone), [a]);
  const r = ouverte != null ? cles[ouverte] : null;
  const zone = r && immeuble ? immeuble.zones.find((z) => z.id === r.zone) : null;

  surZone.current = (ids) => {
    for (const id of ids) { const i = cles.findIndex((x) => x.zone === id); if (i >= 0) { setOuverte(i); return; } }
  };
  // La scène écrite par Claude : elle seule se dessine ; on lui dit quelle zone montrer.
  useEffect(() => {
    if (!page) return undefined;
    if (!webgl()) { setEtat("sans"); return undefined; }
    const ecoute = (e) => {
      if (!cadre.current || e.source !== cadre.current.contentWindow) return;
      if (e.data?.klocka === "pret") setEtat("pret");
      else if (e.data?.klocka === "zone" && typeof e.data.id === "string") surZone.current([e.data.id]);
    };
    window.addEventListener("message", ecoute);
    // Une scène qui ne répond pas : on la montre quand même au bout de 20 s.
    const t = setTimeout(() => setEtat((x) => (x === "charge" ? "pret" : x)), 20000);
    return () => { window.removeEventListener("message", ecoute); clearTimeout(t); };
  }, [page]);
  useEffect(() => {
    if (!immeuble || page) return undefined;
    if (!webgl()) { setEtat("sans"); return undefined; }
    let fini = false;
    import("@/lib/copro-3d-moteur").then(({ monterCopro }) => {
      if (fini || !scene.current) return;
      moteur.current = monterCopro(scene.current, { immeuble, etiquette: etiquette.current, onZone: (ids) => surZone.current(ids), onPret: () => !fini && setEtat("pret") });
    }).catch(() => !fini && setEtat("sans"));
    return () => { fini = true; moteur.current?.detruire(); moteur.current = null; };
  }, [immeuble, page]);
  useEffect(() => {
    if (etat !== "pret") return;
    if (page) cadre.current?.contentWindow?.postMessage({ klocka: "choisir", id: r?.zone || null }, "*");
    else moteur.current?.choisir(r?.zone || null);
  }, [r?.zone, etat, page]);
  useEffect(() => { panneau.current?.scrollTo({ top: 0 }); }, [ag, ouverte]);

  const changerAg = (i) => { setAg(i); setOuverte(null); };
  return (
    <section className="mb-5 grid overflow-hidden rounded-bloc bg-relief lg:h-[min(82vh,820px)] lg:min-h-[600px] lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" aria-label="L'immeuble et ses assemblées générales">
      <div ref={scene} className="relative h-[58vh] min-h-[340px] cursor-grab select-none overflow-hidden active:cursor-grabbing lg:h-auto">
        {page && etat !== "sans" && <iframe ref={cadre} src={page.url} title="L'immeuble en 3D" sandbox="allow-scripts" loading="lazy" referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-500 ${etat === "pret" ? "opacity-100" : "opacity-0"}`} />}
        <div ref={etiquette} style={{ visibility: "hidden" }} className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-full bg-menthe px-3.5 py-1.5 text-[14px] font-medium text-sur-menthe shadow-lg">{zone?.nom}</div>
        {etat === "charge" && <div className="absolute inset-0 grid place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ardoise" aria-label="Chargement de l'immeuble" /></div>}
        {etat === "sans" && <p className="absolute inset-0 m-0 grid place-items-center px-8 text-center text-[14px] text-ardoise">La 3D ne s'ouvre pas dans ce navigateur. Les résolutions restent lisibles à côté.</p>}
        {etat === "pret" && <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-surface-pleine/90 px-3.5 py-2 text-[13px] text-craie">Glissez pour tourner</span>}
      </div>

      <div className="flex min-h-0 flex-col bg-surface-pleine">
        {a && <div role="tablist" aria-label="Assemblées générales" className="flex flex-none border-b border-trait">
          {assemblees.map((x, i) => (
            <button key={x.date} type="button" role="tab" aria-selected={i === ag} onClick={() => changerAg(i)}
              className={`h-[58px] flex-1 border-0 border-b-[3px] border-solid bg-transparent text-[15px] font-medium transition-colors ${i === ag ? "border-menthe text-encre" : "border-transparent text-ardoise hover:text-encre"}`}>
              AG {x.date.slice(0, 4)}
            </button>
          ))}
        </div>}

        <div ref={panneau} className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5 max-md:px-5">
          {!a ? (
            <>
              <h3 className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.01em] text-encre">Assemblées générales</h3>
              <p className="m-0 mt-3 text-[15px] leading-relaxed text-craie">Aucun PV d'assemblée n'est encore relié à l'immeuble. Les résolutions apparaîtront ici, chacune sur sa partie du bâtiment.</p>
            </>
          ) : !r ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h3 className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.01em] text-encre">PV de l'AG du {jour(a.date)}</h3>
                {exemple && <span className="rounded-full bg-statut-ambre-fond px-2.5 py-0.5 text-[12px] text-statut-ambre">PV d'exemple</span>}
              </div>
              <p className="m-0 mt-2 text-[14px] text-ardoise">{[a.presents && a.coproprietaires ? `${a.presents} copropriétaires sur ${a.coproprietaires}` : null, a.tantiemes && lot?.total ? `${nombre(a.tantiemes)} / ${nombre(lot.total)} tantièmes` : null, `${a.resolutions.length} résolutions`].filter(Boolean).join(" · ")}</p>
              <p className="m-0 mb-4 mt-4 text-[15px] text-encre">{cles.length > 1 ? `Voici les ${cles.length} résolutions qui comptent pour l'immeuble et pour le lot.` : cles.length ? "Voici la résolution qui compte pour l'immeuble et pour le lot." : "Aucune résolution ne touche l'immeuble ou le lot cette année-là."}</p>
              {cles.map((x, i) => (
                <button key={x.n} type="button" onClick={() => setOuverte(i)} className="group flex w-full items-start gap-3.5 border-0 border-t border-solid border-trait bg-transparent py-3.5 text-left">
                  <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-encre text-[13px] font-semibold tabular-nums text-fond">{x.n}</span>
                  <span className="min-w-0">
                    <span className="block text-[16px] font-medium leading-snug text-encre underline-offset-4 group-hover:underline">{x.titre}</span>
                    <span className="mt-1 block text-[14px] text-ardoise">{ISSUES[x.issue][0]} · {coutLot(x, lot).montant ? `${coutLot(x, lot).texte} pour le lot` : coutLot(x, lot).texte}</span>
                  </span>
                </button>
              ))}
            </>
          ) : (
            <Resolution r={r} lot={lot} annee={annee} rang={`${ouverte + 1} / ${cles.length}`} onRetour={() => setOuverte(null)} onPv={() => setPv(r.n)} />
          )}
        </div>

        {r && (
          <div className="flex flex-none gap-2.5 px-6 pb-5 pt-2 max-md:px-5">
            <button type="button" className="k-btn k-btn--verre flex-1" disabled={ouverte === 0} onClick={() => setOuverte(ouverte - 1)}>Précédente</button>
            <button type="button" className="k-btn k-btn--principal flex-1" onClick={() => setOuverte(ouverte + 1 < cles.length ? ouverte + 1 : null)}>{ouverte + 1 < cles.length ? "Suivante" : "Toutes les résolutions"}</button>
          </div>
        )}
      </div>
      {pv != null && <LePv a={a} lot={lot} exemple={exemple} copropriete={copro.copropriete} n={pv} onFermer={() => setPv(null)} />}
    </section>
  );
}

function Resolution({ r, lot, annee, rang, onRetour, onPv }) {
  const [nom, teinte] = ISSUES[r.issue];
  const v = r.votes;
  const total = v ? v.pour + v.contre + v.abstention : 0;
  const ligne = "flex items-baseline justify-between gap-4 border-0 border-t border-solid border-trait py-4";
  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <button type="button" onClick={onRetour} className="k-btn k-btn--verre !h-9 !px-3.5 !text-[14px]"><ArrowLeft className="h-4 w-4" strokeWidth={2} />Résolutions</button>
        <span className="text-[14px] tabular-nums text-ardoise">{rang}</span>
      </div>
      <p className="m-0 text-[14px] text-ardoise">Résolution n° {r.n} · AG {annee}</p>
      <h3 className="m-0 mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.01em] text-encre">{r.titre}</h3>
      <span className={`mt-2.5 inline-block rounded-full px-3 py-1 text-[13px] font-medium ${teinte}`}>{nom}</span>
      <p className="m-0 mb-5 mt-3 text-[15px] leading-relaxed text-encre">{r.resume}</p>
      <div className={ligne}>
        <span className="text-[14px] text-ardoise">Pour le lot</span>
        <span className="text-right">
          <b className="block text-[24px] font-semibold tabular-nums leading-tight text-encre">{coutLot(r, lot).texte}</b>
          {r.montant > 0 && <span className="text-[13px] text-ardoise">{r.issue === "vote" ? "sur" : "devis de"} {euros(r.montant)} pour l'immeuble</span>}
        </span>
      </div>
      {v && (
        <div className="border-0 border-t border-solid border-trait py-4">
          <p className="m-0 text-[14px] text-ardoise">Vote : {nombre(v.pour)} pour, {nombre(v.contre)} contre, {nombre(v.abstention)} abstentions</p>
          <div className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {[[v.pour, "bg-vert"], [v.contre, "bg-alerte"], [v.abstention, "bg-brume"]].map(([n, c]) => (n ? <i key={c} className={`block h-full ${c}`} style={{ width: `${(n / total) * 100}%` }} /> : null))}
          </div>
        </div>
      )}
      <div className={ligne}>
        <span className="text-[14px] text-ardoise">Aujourd'hui</span>
        <b className="text-right text-[15px] font-semibold text-encre">{r.aujourdhui || "À demander au syndic"}</b>
      </div>
      {r.pv && <div className="border-0 border-t border-solid border-trait pt-4">
        <button type="button" onClick={onPv} className="border-0 bg-transparent p-0 text-[14px] text-encre underline underline-offset-4 hover:text-craie">Lire la résolution dans le PV</button>
      </div>}
    </>
  );
}

// Le PV, en page de papier : tout son texte, la résolution demandée surlignée et amenée à l'écran.
function LePv({ a, lot, exemple, copropriete, n, onFermer }) {
  const cible = useRef(null), fermer = useRef(null);
  useEffect(() => {
    cible.current?.scrollIntoView({ block: "center" });
    fermer.current?.focus();
    const t = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", t);
    return () => window.removeEventListener("keydown", t);
  }, [onFermer]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Procès-verbal de l'assemblée" onClick={onFermer} className="fixed inset-0 z-[80] overflow-y-auto bg-black/70 p-6 max-md:p-3">
      <button ref={fermer} type="button" onClick={onFermer} aria-label="Fermer" className="k-btn k-btn--principal k-btn--rond fixed right-5 top-5 z-10"><X className="h-5 w-5" /></button>
      <article onClick={(e) => e.stopPropagation()} className="mx-auto max-w-[760px] bg-white px-14 py-12 text-[14px] leading-relaxed text-black max-md:px-5 max-md:py-8">
        {exemple && <p className="m-0 mb-6 border border-solid border-black/40 px-3 py-2 text-center text-[13px]">Document d'exemple, inventé pour la démonstration. Ce n'est pas un procès-verbal réel.</p>}
        <h2 className="m-0 text-center text-[19px] font-semibold text-black">Procès-verbal de l'assemblée générale ordinaire</h2>
        <p className="m-0 mt-1 text-center">{copropriete}</p>
        <p className="mb-6 mt-6">L'an {a.date.slice(0, 4)}, le {jour(a.date)}, les copropriétaires se sont réunis en assemblée générale sur convocation du syndic. {a.presents && a.tantiemes && lot?.total ? `Sont présents ou représentés ${a.presents} copropriétaires sur ${a.coproprietaires}, totalisant ${nombre(a.tantiemes)} tantièmes sur ${nombre(lot.total)}.` : null}</p>
        {a.resolutions.map((r) => (
          <section key={r.n} ref={r.n === n ? cible : null} className={`-mx-3 mb-2 px-3 py-2 ${r.n === n ? "bg-yellow-200" : ""}`}>
            <h3 className="m-0 text-[14px] font-semibold text-black">Résolution n° {r.n} : {r.titre}{r.majorite ? ` (${r.majorite})` : ""}</h3>
            <p className="m-0 mt-1">{r.pv}</p>
            {r.votes
              ? <p className="m-0 mt-1">Pour : {nombre(r.votes.pour)}. Contre : {nombre(r.votes.contre)}. Abstention : {nombre(r.votes.abstention)}. {r.issue === "vote" ? "La résolution est adoptée." : r.issue === "refuse" ? "La résolution est rejetée." : "Le report est adopté."}</p>
              : <p className="m-0 mt-1">Point d'information, sans vote.</p>}
          </section>
        ))}
        <p className="m-0 mt-6">L'ordre du jour étant épuisé, la séance est levée.</p>
      </article>
    </div>
  );
}
