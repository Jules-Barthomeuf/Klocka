import React, { useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bulle, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { TitrePage } from "@/components/mandataire/elements";
import { useUser } from "@/components/providers/UserProvider";
import { ChevronRight, Clock, Cpu, Download, Feather, Gauge, Gem, Loader2, Moon, RefreshCw, Search, Sparkles, TrendingUp, Wallet } from "lucide-react";

// La page Coûts IA, ouverte depuis la carte du profil (super admins). Le 3 déc. 2026, Jules retire « Ce que coûte
// chaque geste » (le journal de ce serveur, ses gestes, ses leviers) : la page ne montre plus que la facture Anthropic.
// Le journal reste lu par l'état de la plateforme (docs/etat-plateforme.md) et par /api/monitoring/couts-par-action.

// La facture Anthropic (3 déc. 2026, Jules : « mets ce tableau dans la partie coûts, accessible depuis la carte du
// profil », puis deux captures : « voici le design que je veux pour cette page »). En tête, la dépense moyenne par jour
// en grand, centrée, et son évolution face à la période d'avant ; trois gestes en ronds ; à gauche, la dépense par poste
// et la journée en cours ; à droite, la courbe jour par jour. En dollars, comme la console. La journée en cours est
// incomplète (4 à 24 h de retard) et sort des moyennes.
const nombreFr = (n, d = 2) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n || 0);
const dollars = (n) => (n == null ? "—" : `${nombreFr(n)} $`);
const eurosBudget = (n) => `${nombreFr(n)} €`;
const jourCourt = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const jourAxe = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
const PERIODES = [[7, "7J"], [14, "14J"], [30, "30J"]];
const PRIX_RECHERCHE = 0.01;
const CONSOLE_LIMITES = "https://platform.claude.com/usage/limits";

const iconeDuPoste = (nom) => (/recherche/i.test(nom) ? Search : /haiku/i.test(nom) ? Feather : /opus|fable/i.test(nom) ? Gem : /sonnet/i.test(nom) ? Sparkles : Cpu);

/** Un montant en grand, les centimes plus petits (comme la maquette). */
function Montant({ valeur, taille = "text-[44px]", petit = "text-[26px]", unite = "$" }) {
  if (valeur == null) return <span className={`${taille} font-normal leading-none tracking-[-0.03em] text-encre`}>—</span>;
  const [ent, dec] = nombreFr(valeur).split(",");
  return (
    <span className={`${taille} font-normal leading-none tracking-[-0.035em] tabular-nums text-encre`}>
      {ent}<span className={petit}>,{dec} {unite}</span>
    </span>
  );
}

/** L'évolution face à la période d'avant : une dépense qui monte est une mauvaise nouvelle. */
function Evolution({ variation, jours, className = "" }) {
  if (variation == null) return <p className={`m-0 text-[15px] text-brume ${className}`}>pas encore de période à comparer</p>;
  const monte = variation > 0;
  return (
    <p className={`m-0 text-[15px] ${className}`}>
      <span className={monte ? "text-alerte" : "text-menthe"}>{monte ? "▲" : "▼"} {nombreFr(Math.abs(variation) * 100, 0)} %</span>
      <span className="text-ardoise"> sur {jours} jours</span>
    </p>
  );
}

function BoutonRond({ Icone, mot, plein = false, onClick = null, href = null, occupe = false }) {
  const rond = `grid h-[70px] w-[70px] place-items-center rounded-full transition-transform group-hover:scale-[1.04] ${plein ? "bg-encre text-fond" : "bg-surface-pleine text-encre"}`;
  const corps = (
    <>
      <span className={rond}>{occupe ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icone className="h-5 w-5" strokeWidth={1.8} />}</span>
      <span className="max-w-[120px] text-center text-[15px] leading-[1.35] text-encre">{mot}</span>
    </>
  );
  const cls = "group flex w-[120px] flex-col items-center gap-2.5";
  return href
    ? <a href={href} target="_blank" rel="noreferrer" className={cls}>{corps}</a>
    : <button type="button" onClick={onClick} className={cls} style={{ background: "transparent" }}>{corps}</button>;
}

function EnteteBloc({ titre, droite = null }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
      <h2 className="m-0 text-[24px] font-normal tracking-[-0.01em] text-encre">{titre}</h2>
      {droite && <span className="text-[15px] text-ardoise">{droite}</span>}
    </div>
  );
}

function Ligne({ Icone, titre, detail, valeur, alerte = false }) {
  return (
    <div className="flex items-center gap-4 px-6 py-4">
      <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-relief text-encre"><Icone className="h-[18px] w-[18px]" strokeWidth={1.7} /></span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[16px] leading-[1.3] text-encre">{titre}</p>
        {detail && <p className={`m-0 mt-0.5 text-[13.5px] leading-[1.4] ${alerte ? "text-alerte" : "text-ardoise"}`}>{detail}</p>}
      </div>
      <span className="flex-none text-[18px] tabular-nums text-encre">{valeur}</span>
    </div>
  );
}

const CARTE = "rounded-[16px] bg-surface-pleine";

const qui = (email) => (!email ? null : email === "tâche de fond" ? "en tâche de fond" : `surtout ${String(email).split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}`);

/** Les cinq plus gros postes d'un jour, chacun avec ce qu'il est, lus dans le journal du serveur. */
function DetailJour({ jour, facture }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["couts-jour", jour],
    queryFn: () => base44.request("GET", `/api/monitoring/couts-jour?jour=${jour}`),
    staleTime: 5 * 60 * 1000,
  });
  if (isLoading) return <p className="m-0 px-4 py-4 text-[13.5px] text-ardoise inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Lecture du journal…</p>;
  if (isError || !data) return <p className="m-0 px-4 py-4 text-[13.5px] text-alerte">Journal illisible.</p>;
  if (!data.postes?.length) return <p className="m-0 px-4 py-4 text-[13.5px] text-brume">Rien de mesuré par l'app ce jour-là.</p>;
  return (
    <div className="rounded-[14px] bg-fond/60 py-1">
      {data.postes.map((p, i) => (
        <div key={p.cle} className="flex items-start gap-4 px-4 py-3">
          <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-relief text-[13.5px] tabular-nums text-ardoise">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[15px] leading-[1.35] text-encre">{p.libelle}</p>
            <p className="m-0 mt-0.5 text-[13.5px] leading-[1.45] text-ardoise">{p.description}</p>
            <p className="m-0 mt-1 text-[12.5px] text-brume">{nombreFr(p.fois, 0)} fois ({p.unite}){qui(p.surtout) ? ` · ${qui(p.surtout)}` : ""}</p>
          </div>
          <div className="flex-none text-right">
            <p className="m-0 text-[16px] tabular-nums text-encre">{dollars(p.cout)}</p>
            <p className="m-0 text-[12.5px] tabular-nums text-brume">{nombreFr(p.part * 100, 0)} %</p>
          </div>
        </div>
      ))}
      <p className="m-0 px-4 pb-2 pt-1 text-[12.5px] leading-[1.5] text-brume">
        Mesuré par l'app : {dollars(data.total)} sur les {dollars(facture)} de la facture{data.reste > 0.005 ? `, dont ${dollars(data.reste)} hors de ces cinq postes` : ""}.
        {facture - data.total > 0.5 ? " L'écart vient de l'app sur le poste de Jules (développement) ou de ce qui n'était pas encore mesuré." : ""}
      </p>
    </div>
  );
}

// La prévision du soir (3 déc. 2026, Jules : « calculé par rapport à notre utilisation, pas aux 24 heures » ; « à
// 9 heures, on sait combien on va faire à peu près »). Elle se lit sur la facture (même chiffre que la dépense du jour,
// pas le seul compteur de ce serveur), heure par heure, à l'heure où la facture a été lue.
const heureLue = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
function detailPrevision(p) {
  const base = p.methode === "rythme"
    ? `À ce rythme, d'après nos ${p.jours} dernières journées`
    : `Trop tôt pour le rythme du jour : ce qui est dépensé, plus une journée habituelle (${dollars(p.habituelle)})`;
  return p.lue_a ? `${base} · facture lue à ${heureLue(p.lue_a)}` : base;
}

function exporterCsv(f) {
  const tete = ["Jour", ...f.colonnes, "Total"];
  const lignes = f.jours.map((j) => [j.jour, ...f.colonnes.map((c) => (j.montants[c] || 0).toFixed(2)), j.total.toFixed(2)]);
  const csv = [tete, ...lignes].map((l) => l.join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `couts-ia-${f.jours[0]?.jour || ""}-${f.jours.at(-1)?.jour || ""}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function FactureAnthropic() {
  const [periode, setPeriode] = useState(7);
  // En tête, la moyenne par jour ou la journée en cours (3 déc. 2026, Jules : « on doit voir aujourd'hui aussi, avec un
  // toggle simple pour naviguer entre les deux »).
  const [vue, setVue] = useState("moyenne");
  const [ouvert, setOuvert] = useState(null);
  const qc = useQueryClient();
  const c = useCouleurs();
  const cle = ["couts-anthropic", periode];
  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: cle,
    queryFn: () => base44.request("GET", `/api/monitoring/couts-anthropic?jours=${periode * 2}`),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
  const actualiser = async () => {
    const frais = await base44.request("GET", `/api/monitoring/couts-anthropic?jours=${periode * 2}&forcer=1`);
    qc.setQueryData(cle, frais);
  };
  const f = data?.facture;
  const b = data?.budget;
  const prevision = f?.prevision?.prevue != null ? f.prevision : null;
  // L'heure où le plafond de ce serveur coupera, d'après son propre compteur.
  const coupeVers = b?.prevision?.plafond_vers && b.prevision.plafond_vers !== "atteint" ? b.prevision.plafond_vers : null;
  const lue = f?.configure && !f?.erreur && f?.jours;

  // La période et celle d'avant, en jours complets.
  const calc = useMemo(() => {
    if (!lue) return null;
    const complets = f.jours.filter((j) => !j.en_cours);
    const courant = complets.slice(-periode);
    const avant = complets.slice(-periode * 2, -periode);
    const moy = (l) => (l.length ? l.reduce((s, j) => s + j.total, 0) / l.length : null);
    const moyenne = moy(courant);
    const moyAvant = moy(avant);
    const total = courant.reduce((s, j) => s + j.total, 0);
    const postes = f.colonnes.map((col) => ({ col, parJour: courant.length ? courant.reduce((s, j) => s + (j.montants[col] || 0), 0) / courant.length : 0 }))
      .filter((p) => p.parJour > 0).sort((x, y) => y.parJour - x.parJour);
    const pire = courant.reduce((m, j) => (!m || j.total > m.total ? j : m), null);
    const recherches = postes.find((p) => /recherche/i.test(p.col));
    return {
      courant, moyenne, total, postes, pire,
      variation: moyenne != null && moyAvant ? (moyenne - moyAvant) / moyAvant : null,
      recherchesParJour: recherches ? recherches.parJour / PRIX_RECHERCHE : 0,
      enCours: f.jours.find((j) => j.en_cours) || null,
    };
  }, [lue, f, periode]);

  return (
    <>
      {/* La dépense moyenne par jour, ou celle d'aujourd'hui, en grand, au centre. */}
      <section className="flex flex-col items-center pb-14 pt-12 text-center max-md:pt-8">
        <div className="mb-6 inline-flex rounded-full bg-relief p-1">
          {[["moyenne", "Moyenne"], ["aujourdhui", "Aujourd'hui"]].map(([v, mot]) => (
            <button key={v} type="button" onClick={() => setVue(v)} aria-pressed={vue === v}
              className={`h-8 rounded-full px-4 text-[14px] transition-colors ${vue === v ? "bg-surface-pleine text-encre shadow-sm" : "text-ardoise hover:text-encre"}`}
              style={vue === v ? undefined : { background: "transparent" }}>{mot}</button>
          ))}
        </div>
        {vue === "moyenne" ? (
          <>
            <p className="m-0 text-[17px] text-ardoise">Dépense moyenne par jour</p>
            <p className="m-0 mt-3"><Montant valeur={calc?.moyenne ?? null} taille="text-[clamp(64px,9vw,112px)]" petit="text-[clamp(34px,4.4vw,56px)]" /></p>
            {calc && <Evolution variation={calc.variation} jours={periode} className="mt-5" />}
          </>
        ) : (
          <>
            <p className="m-0 text-[17px] text-ardoise">Dépense d'aujourd'hui</p>
            <p className="m-0 mt-3"><Montant valeur={calc ? (calc.enCours?.total || 0) : null} taille="text-[clamp(64px,9vw,112px)]" petit="text-[clamp(34px,4.4vw,56px)]" /></p>
            <p className="m-0 mt-5 text-[15px] text-ardoise">
              {f?.a_jour_au ? `facture à jour à ${new Date(f.a_jour_au).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "facture en retard de 4 à 24 h"}
              {b ? <> · <span className={b.depense >= b.plafond * 0.8 ? "text-alerte" : ""}>plafond : {eurosBudget(b.depense)} dépensés sur {b.plafond} €</span></> : null}
            </p>
            {prevision && (
              <p className="m-0 mt-2 text-[17px] text-encre">
                Prévu ce soir : <span className="tabular-nums">{dollars(prevision.prevue)}</span>
                <span className="text-ardoise">{prevision.methode === "rythme" ? " à ce rythme" : " pour une journée habituelle"}</span>
              </p>
            )}
          </>
        )}
        <div className="mt-12 flex flex-wrap justify-center gap-x-6 gap-y-5">
          <BoutonRond Icone={RefreshCw} mot="Actualiser" plein onClick={actualiser} occupe={isFetching} />
          <BoutonRond Icone={Download} mot="Exporter" onClick={() => lue && exporterCsv(f)} />
          <BoutonRond Icone={Gauge} mot="Limite de dépense" href={CONSOLE_LIMITES} />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]">
        {/* À gauche : par poste, puis la journée en cours. */}
        <div className="min-w-0">
          <EnteteBloc titre="Par poste" droite={calc ? `${calc.postes.length} poste${calc.postes.length > 1 ? "s" : ""}` : null} />
          <div className={`${CARTE} py-2`}>
            {!calc ? (
              <p className="m-0 px-6 py-5 text-[13.5px] text-brume">{isLoading ? "Lecture de la facture…" : "La facture n'est pas lue."}</p>
            ) : calc.postes.map((p) => (
              <Ligne key={p.col} Icone={iconeDuPoste(p.col)} titre={p.col}
                detail={/recherche/i.test(p.col) ? `≈ ${nombreFr(calc.recherchesParJour, 0)} recherches par jour` : `${nombreFr(calc.moyenne ? (p.parJour / calc.moyenne) * 100 : 0, 0)} % de la dépense`}
                valeur={dollars(p.parJour)} />
            ))}
          </div>

          <div className="mt-8">
            <EnteteBloc titre="Aujourd'hui" droite="plafond" />
            <div className={`${CARTE} py-2`}>
              {b && (
                <>
                  <Ligne Icone={Wallet} titre="Compteur du plafond" detail={b.depense >= b.plafond ? "Plafond atteint : l'IA reprend à minuit" : `${b.facture && b.facture >= (b.compteur || 0) ? "D'après la facture, toute l'app" : "En direct, l'app en ligne"} · plafond ${b.plafond} € par jour${coupeVers ? `, atteint vers ${coupeVers}` : ""}`}
                    alerte={b.depense >= b.plafond * 0.8} valeur={eurosBudget(b.depense)} />
                  <Ligne Icone={Moon} titre="Dont tâches de fond" detail={b.fond >= b.plafond_fond ? "Arrêtées jusqu'à minuit" : `Arrêtées à ${b.plafond_fond} €`}
                    alerte={b.fond >= b.plafond_fond} valeur={eurosBudget(b.fond)} />
                </>
              )}
              {prevision && <Ligne Icone={TrendingUp} titre="Prévu ce soir" detail={detailPrevision(prevision)} valeur={dollars(prevision.prevue)} />}
              {calc?.enCours && <Ligne Icone={Clock} titre="Facture du jour" detail="Incomplète : 4 à 24 h de retard" valeur={dollars(calc.enCours.total)} />}
            </div>
          </div>
        </div>

        {/* À droite : la dépense jour par jour. */}
        <div className="min-w-0">
          <EnteteBloc titre="Dépense" droite="facture Anthropic" />
          <div className={`${CARTE} p-7 max-md:p-5`}>
            {isLoading ? (
              <p className="m-0 py-10 text-[13.5px] text-ardoise inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Lecture de la facture…</p>
            ) : isError ? (
              <p className="m-0 py-6 text-[13.5px] text-alerte">{error?.message || "Facture illisible."}</p>
            ) : f && !f.configure ? (
              <p className="m-0 py-6 text-[15px] leading-[1.6] text-ardoise max-w-[60ch]">
                La facture se lit avec une clé d'administration Anthropic. Créez-la dans la Console (Settings, Admin keys), puis
                posez-la en <code className="text-menthe">ANTHROPIC_ADMIN_KEY</code> sur le serveur. Elle ne sert qu'à lire les coûts.
              </p>
            ) : f?.erreur ? (
              <p className="m-0 py-6 text-[13.5px] text-alerte">{f.erreur}</p>
            ) : calc && (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <Montant valeur={calc.total} />
                    <Evolution variation={calc.variation} jours={periode} className="mt-2.5" />
                  </div>
                  <div className="inline-flex rounded-full bg-relief p-1">
                    {PERIODES.map(([n, mot]) => (
                      <button key={n} type="button" onClick={() => setPeriode(n)} aria-pressed={periode === n}
                        className={`h-9 rounded-full px-4 text-[14px] transition-colors ${periode === n ? "bg-surface-pleine text-encre shadow-sm" : "text-ardoise hover:text-encre"}`}
                        style={periode === n ? undefined : { background: "transparent" }}>{mot}</button>
                    ))}
                  </div>
                </div>
                <div className="mt-6 h-[300px]">
                  <ResponsiveContainer>
                    <AreaChart data={calc.courant} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                      <defs>
                        <linearGradient id="k-couts-degrade" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={c.menthe} stopOpacity={0.28} />
                          <stop offset="100%" stopColor={c.menthe} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="jour" tickFormatter={jourAxe} tick={{ fill: c.ardoise, fontSize: 13 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} dy={8} />
                      <YAxis hide domain={[0, "auto"]} />
                      <Tooltip cursor={{ stroke: c.ardoise, strokeWidth: 1 }}
                        content={({ active, payload }) => active && payload?.length ? <Bulle titre={jourCourt(payload[0].payload.jour)} lignes={[{ nom: "Dépense", valeur: dollars(payload[0].payload.total), couleur: c.menthe }]} /> : null} />
                      {calc.moyenne != null && <ReferenceLine y={calc.moyenne} stroke={c.brume} strokeDasharray="4 4" />}
                      <Area dataKey="total" type="monotone" stroke={c.menthe} strokeWidth={2} fill="url(#k-couts-degrade)" isAnimationActive={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    ["Moyenne par jour", dollars(calc.moyenne)],
                    ["Jour le plus cher", calc.pire ? `${dollars(calc.pire.total)} · ${jourAxe(calc.pire.jour)}` : "—"],
                    ["Recherches web", `≈ ${nombreFr(calc.recherchesParJour, 0)} / jour`],
                  ].map(([l, v]) => (
                    <div key={l} className="rounded-[14px] bg-relief px-4 py-3">
                      <p className="m-0 text-[13.5px] text-ardoise">{l}</p>
                      <p className="m-0 mt-1 text-[18px] tabular-nums text-encre">{v}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Le détail jour par jour, poste par poste. */}
      {calc && (
        <section className="mt-12">
          <EnteteBloc titre="Jour par jour" droite={`${calc.courant.length} jours complets`} />
          <div className={`${CARTE} overflow-x-auto`}>
            <table className="w-full min-w-[640px] border-collapse text-[14px]">
              <thead>
                <tr>
                  <th className="px-6 pb-2 pt-5 text-left text-[13.5px] font-normal text-ardoise">Jour</th>
                  {f.colonnes.map((col) => <th key={col} className="px-4 pb-2 pt-5 text-right text-[13.5px] font-normal text-ardoise">{col}</th>)}
                  <th className="px-6 pb-2 pt-5 text-right text-[13.5px] font-normal text-ardoise">Total</th>
                </tr>
              </thead>
              <tbody>
                {/* Chaque jour s'ouvre d'un clic sur ses cinq plus gros postes (3 déc. 2026, Jules). */}
                {[...(calc.enCours ? [calc.enCours] : []), ...[...calc.courant].reverse()].map((j) => (
                  <React.Fragment key={j.jour}>
                    <tr onClick={() => setOuvert((o) => (o === j.jour ? null : j.jour))} aria-expanded={ouvert === j.jour}
                      className={`cursor-pointer border-t border-trait transition-colors hover:bg-relief ${ouvert === j.jour ? "bg-relief" : ""}`}>
                      <td className="whitespace-nowrap px-6 py-3 text-encre">
                        <ChevronRight className={`mr-2 inline h-4 w-4 text-ardoise transition-transform ${ouvert === j.jour ? "rotate-90" : ""}`} strokeWidth={1.8} />
                        {jourCourt(j.jour)}{j.en_cours && <span className="ml-2 text-[12.5px] text-brume">en cours</span>}
                      </td>
                      {f.colonnes.map((col) => <td key={col} className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ardoise">{j.montants[col] ? dollars(j.montants[col]) : "–"}</td>)}
                      <td className="whitespace-nowrap px-6 py-3 text-right tabular-nums text-encre">{dollars(j.total)}</td>
                    </tr>
                    {ouvert === j.jour && (
                      <tr><td colSpan={f.colonnes.length + 2} className="px-3 pb-4 pt-1"><DetailJour jour={j.jour} facture={j.total} /></td></tr>
                    )}
                  </React.Fragment>
                ))}
                <tr className="border-t border-bord-doux">
                  <td className="whitespace-nowrap px-6 pb-5 pt-3 text-encre">Moyenne par jour</td>
                  {f.colonnes.map((col) => <td key={col} className="whitespace-nowrap px-4 pb-5 pt-3 text-right tabular-nums text-encre">{dollars(calc.courant.reduce((s, j) => s + (j.montants[col] || 0), 0) / (calc.courant.length || 1))}</td>)}
                  <td className="whitespace-nowrap px-6 pb-5 pt-3 text-right tabular-nums text-encre">{dollars(calc.moyenne)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export default function CoutsIA() {
  const user = useUser();
  if (user && user.role !== "admin") {
    return <div className="min-h-screen px-6 py-16 text-center text-[13.5px] text-ardoise">Réservé aux administrateurs.</div>;
  }
  return (
    <div className="min-h-screen text-encre">
      <div className="mx-auto max-w-[1500px] px-5 py-[22px] md:px-8">
        <TitrePage titre="Coûts IA" />
        <FactureAnthropic />
      </div>
    </div>
  );
}
