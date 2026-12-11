import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Les objectifs (11 déc. 2026, Jules : « le but, c'est que notre équipe fasse plus de projets » ; « une page suivi
// complète ») : l'objectif en euros de primes sur 12 mois devient des projets, puis des transactions, des fiches et des
// appels par semaine ; Aujourd'hui dit où on en est ; les primes acquises et en cours ; l'objectif de l'équipe. Sans IA
// (server/objectifs.js). Privé : chacun ses chiffres ; Jules choisit la personne.

const TRANSPARENT = { background: "transparent" };
const euros = (n) => (n == null ? "—" : `${Math.round(n).toLocaleString("fr-FR")} €`);
const unChiffre = (n) => (n == null ? "—" : n >= 10 ? Math.round(n).toLocaleString("fr-FR") : String(Math.round(n * 10) / 10).replace(".", ","));
const pct = (x) => (x == null ? "—" : `${Math.round(x * 1000) / 10} %`.replace(".", ","));
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

function Carte({ titre, info = null, children, className = "" }) {
  return (
    <section className={`flex flex-col gap-4 rounded-[28px] border border-bord-doux bg-surface p-6 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="k-section-titre m-0">{titre}</h2>
        {info && <span className="text-[13px] text-ardoise">{info}</span>}
      </div>
      {children}
    </section>
  );
}

function Chiffre({ mot, valeur, note = null, fort = false }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] uppercase tracking-[0.12em] text-brume">{mot}</span>
      <span className={`font-titre tabular-nums ${fort ? "text-[32px] leading-none text-encre" : "text-[22px] leading-tight text-encre"}`}>{valeur}</span>
      {note && <span className="text-[12.5px] text-ardoise">{note}</span>}
    </div>
  );
}

/** Une jauge « fait sur cible » : vert quand c'est tenu, clair sinon. */
function Jauge({ fait, cible }) {
  const r = cible ? Math.min(1, fait / cible) : 0;
  return (
    <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-relief" aria-hidden>
      <span className={`h-full ${r >= 1 ? "bg-menthe" : "bg-craie"}`} style={{ width: `${r * 100}%` }} />
    </span>
  );
}

function Objectif({ d, onPoser, enCours }) {
  const [valeur, setValeur] = useState(d.objectif ?? "");
  useEffect(() => { setValeur(d.objectif ?? ""); }, [d.email, d.objectif]);
  const p = d.primes;
  const mix = p.mix.connu
    ? [p.mix.seul && `${Math.round(p.mix.seul * 100)} % seul`, p.mix.leader && `${Math.round(p.mix.leader * 100)} % leader`, p.mix.coleader && `${Math.round(p.mix.coleader * 100)} % co-leader`].filter(Boolean).join(", ")
    : "seul, faute d'historique";
  return (
    <Carte titre="L'objectif" info="Primes sur 12 mois">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); onPoser(valeur); }}>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-[0.12em] text-brume">{d.moi ? "Mon objectif" : `Objectif de ${d.nom.split(" ")[0]}`}</span>
          <span className="flex items-baseline gap-1.5">
            <input type="number" min="0" step="100" value={valeur} onChange={(e) => setValeur(e.target.value)} placeholder="6000"
              className="w-[160px] rounded-[14px] border border-trait bg-fond px-3 py-2 font-titre text-[28px] tabular-nums text-encre outline-none focus:border-bord-vif" />
            <span className="font-titre text-[22px] text-ardoise">€</span>
          </span>
        </label>
        <button type="submit" disabled={enCours || String(valeur) === String(d.objectif ?? "")}
          className="h-10 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">Enregistrer</button>
      </form>
      {d.objectif == null ? (
        <p className="m-0 text-[14px] text-ardoise">Posez un montant : il devient un nombre de projets à l'acte, puis de projets présentés, de dossiers et de fiches sur l'année.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Chiffre mot="Acquis" valeur={euros(p.acquis_12_mois)} fort note="actes des 12 derniers mois" />
            <Chiffre mot="En cours" valeur={euros(p.en_cours)} fort note={pluriel(p.projets_en_cours, "projet pas encore à l'acte", "projets pas encore à l'acte")} />
            <Chiffre mot="Reste" valeur={euros(d.reste)} fort />
            <Chiffre mot="Projets à mener" valeur={d.projets_necessaires ?? "—"} fort note="au bout, jusqu'à l'acte" />
          </div>
          <p className="m-0 text-[13px] text-ardoise">Calculé sur votre façon de travailler : {mix}. Le 6e projet et les suivants rapportent plus (palier).</p>
        </>
      )}
    </Carte>
  );
}

// L'entonnoir en totaux sur 12 mois (11 déc. 2026, Jules : « un objectif au total : le nombre de fiches que je devrais
// recevoir, pareil pour les projets présentés ; des trucs au global »), puis celui de l'équipe seulement (même jour :
// « au lieu que ce soit individuel, un truc d'équipe ; chacun met son objectif, et ça calcule l'objectif au total ») :
// fait sur 12 mois / objectif de l'année.
function Etapes({ ent }) {
  const nb = (n) => Math.round(n).toLocaleString("fr-FR");
  return (
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
      {ent.etapes.map((e) => {
        const bloque = ent.blocage === e.cle;
        return (
          <div key={e.cle} className="flex flex-col gap-2">
            <span className={`text-[12px] uppercase tracking-[0.12em] ${bloque ? "text-alerte" : "text-brume"}`}>{e.mot}</span>
            <span className="font-titre text-[36px] leading-none tabular-nums text-encre">{nb(e.fait)}<span className="text-[22px] text-ardoise"> / {nb(e.objectif)}</span></span>
            <Jauge fait={e.fait} cible={e.objectif} />
            {bloque && <span className="text-[12.5px] text-alerte">Ça bloque ici</span>}
          </div>
        );
      })}
    </div>
  );
}

function Equipe({ e, taux, hyp }) {
  return (
    <Carte titre="L'équipe" info={`${e.personnes_avec_objectif} sur ${e.personnes} avec un objectif · fait sur 12 mois / objectif de l'année`}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Chiffre mot="Objectif commun" valeur={euros(e.objectif)} fort note="la somme des objectifs de chacun" />
        <Chiffre mot="Acquis 12 mois" valeur={euros(e.acquis_12_mois)} fort />
        <Chiffre mot="Projets en cours" valeur={e.projets_en_cours} fort note="pas encore à l'acte" />
      </div>
      {e.entonnoir ? <Etapes ent={e.entonnoir} /> : <p className="m-0 text-[14px] text-ardoise">Dès qu'une personne pose son objectif, l'objectif de l'équipe se calcule : fiches, dossiers, projets présentés, actes.</p>}
      {e.blocage_phrase && <p className="m-0 rounded-[14px] bg-relief px-4 py-3 text-[14px] text-encre">{e.blocage_phrase}</p>}
      <p className="m-0 text-[12.5px] text-ardoise">
        Sur les moyennes de l'équipe par mois : {hyp.moyennes.fiches} fiches reçues, {hyp.moyennes.dossiers} dossiers pré-analysés, {hyp.moyennes.projets} projets présentés ;
        {hyp.acte_mesure ? ` ${pct(taux.acte_par_projet)} des projets présentés vont à l'acte (${hyp.actes_12_mois} actes sur 12 mois).` : " un projet présenté sur quinze va à l'acte (pas encore assez d'actes pour le mesurer)."}
      </p>
    </Carte>
  );
}

export default function Objectifs() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["objectifs", email],
    queryFn: () => base44.request("GET", `/api/objectifs${email ? `?email=${encodeURIComponent(email)}` : ""}`),
    staleTime: 60_000, placeholderData: (avant) => avant,
  });
  const poser = useMutation({
    mutationFn: (montant) => base44.request("PUT", "/api/objectifs", { body: { montant: Number(montant), email: data?.detail?.email || null } }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["objectifs"] }); toast.success("Objectif enregistré"); },
    onError: (e) => toast.error(e?.message || "L'objectif n'a pas été enregistré."),
  });
  const d = data?.detail;
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 px-6 py-6 max-md:px-4">
      <h1 className="k-titre-page k-titre-degrade m-0">Objectifs</h1>
      {isLoading && !data && <p className="py-10 text-center text-[14px] text-ardoise">Chargement…</p>}
      {(error || (data && !data.ok)) && <p className="py-10 text-center text-[14px] text-ardoise">La page ne se charge pas. Réessayez dans un instant.</p>}
      {data?.ok && (
        <>
          <Equipe e={data.equipe} taux={data.taux} hyp={data.hypotheses} />
          <h2 className="k-section-titre m-0 mt-3">{data.tout ? "L'objectif de chacun" : "Mon objectif"}</h2>
          {data.tout && data.personnes.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="La personne">
              {data.personnes.map((p) => (
                <button key={p.email} type="button" onClick={() => setEmail(p.email)} aria-pressed={d?.email === p.email}
                  className={`h-8 rounded-full px-3.5 text-[13px] transition-colors ${d?.email === p.email ? "bg-relief text-encre" : "border border-trait text-ardoise hover:text-encre"}`} style={d?.email === p.email ? undefined : TRANSPARENT}>
                  {p.nom.split(" ")[0]}
                </button>
              ))}
            </div>
          )}
          {!data.twenty && <p className="m-0 text-[13px] text-ardoise">Les transactions de Twenty ne se lisent pas : primes et projets à zéro.</p>}
          {d ? (
            <>
              <Objectif d={d} onPoser={(v) => poser.mutate(v)} enCours={poser.isPending} />
            </>
          ) : <p className="m-0 text-[14px] text-ardoise">Votre compte n'est pas dans l'équipe du Suivi des transactions : seul l'objectif commun s'affiche.</p>}
        </>
      )}
    </div>
  );
}
