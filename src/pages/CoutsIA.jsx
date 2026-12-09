import React, { useMemo, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TitrePage } from "@/components/mandataire/elements";
import { useUser } from "@/components/providers/UserProvider";
import { ChevronRight, Download, Gauge, Loader2, RefreshCw } from "lucide-react";
import { Kpi, Ligne, Somme, TitreSection, dollars, jourCourt, nombreFr } from "@/components/monitoring/DessinCouts";
import { PAGE_SUIVI } from "@/components/monitoring/DessinSuivi";
import ChoixPeriode from "@/components/monitoring/ChoixPeriode";
import { ajouterJours, projeter } from "@/lib/projection-couts";
import GrapheDepense from "@/components/monitoring/GrapheDepense";
import PrevisionsCouts from "@/components/monitoring/PrevisionsCouts";

// La page Coûts IA, ouverte depuis la carte du profil (super admins). Le 3 déc. 2026, Jules retire « Ce que coûte
// chaque geste » (le journal de ce serveur, ses gestes, ses leviers) : la page ne montre plus que la facture Anthropic.
// Le journal reste lu par l'état de la plateforme (docs/etat-plateforme.md) et par /api/monitoring/couts-par-action.

// La facture Anthropic (3 déc. 2026, Jules : « mets ce tableau dans la partie coûts, accessible depuis la carte du
// profil »). Depuis le 6 déc. 2026, au dessin du Simulateur et de l'Analyse d'un dossier : périodes et gestes en
// pastilles sur la ligne du titre, quatre chiffres clés en petites cartes, à gauche la dépense par poste et ce que l'app
// a compté, à droite la courbe jour par jour, puis le tableau. En dollars, comme la console. La journée en cours est
// incomplète (4 à 24 h de retard) et sort des moyennes.
const PERIODES = [[7, "7J"], [14, "14J"], [30, "30J"]];
const PRIX_RECHERCHE = 0.01;
const CONSOLE_LIMITES = "https://platform.claude.com/usage/limits";


// Le dessin du 6 déc. 2026 (Jules : « redesigne la partie Coûts IA ») : celui du Simulateur et de l'Analyse d'un dossier.
// Plus de grand chiffre au centre ni de cartes pleines : les chiffres clés en petites cartes (`k-kpi-carte`, comme les
// indicateurs du Simulateur), les titres en DM Sans 17 medium, les listes et le tableau sans carte, à filets `divider`,
// chiffres en `encre`, l'unité plus petite en `ardoise`, survol `encre/0.05` ; périodes et gestes en `k-pastille-ronde`.

/** L'évolution face à la période d'avant : une dépense qui monte est une mauvaise nouvelle. */
function Evolution({ variation, jours }) {
  if (variation == null) return <>pas encore de période à comparer</>;
  const monte = variation > 0;
  return (
    <>
      <span className={monte ? "text-neg" : "text-pos"}>{monte ? "▲" : "▼"} {nombreFr(Math.abs(variation) * 100, 0)} %</span>
      {` face ${jours > 1 ? `aux ${jours} jours` : "au jour"} d'avant`}
    </>
  );
}

const qui = (email) => (!email ? null : email === "tâche de fond" ? "en tâche de fond" : `surtout ${String(email).split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}`);

/** Les cinq plus gros postes d'un jour, chacun avec ce qu'il est, lus dans le journal du serveur. */
function DetailJour({ jour, facture }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["couts-jour", jour],
    queryFn: () => base44.request("GET", `/api/monitoring/couts-jour?jour=${jour}`),
    staleTime: 5 * 60 * 1000,
  });
  // Le journal du jour sous sa ligne, sans carte : les postes en lignes à filets, au retrait de la date.
  if (isLoading) return <p className="m-0 inline-flex items-center gap-2 py-3 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Lecture du journal…</p>;
  if (isError || !data) return <p className="m-0 py-3 text-[13.5px] text-alerte">Journal illisible.</p>;
  if (!data.postes?.length) return <p className="m-0 py-3 text-[13.5px] text-ardoise">Rien de mesuré par l'app ce jour-là.</p>;
  return (
    <div>
      {data.postes.map((p, i) => (
        <div key={p.cle} className="flex items-start gap-3 border-b border-divider py-[10px]">
          <span className="w-4 flex-none text-[12.5px] leading-5 tabular-nums text-ardoise">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[13.5px] font-medium leading-5 text-encre">{p.libelle}</p>
            <p className="m-0 text-[12.5px] leading-[18px] text-ardoise">{p.description}</p>
            <p className="m-0 mt-0.5 text-[12.5px] leading-[18px] text-ardoise">{nombreFr(p.fois, 0)} fois ({p.unite}){qui(p.surtout) ? ` · ${qui(p.surtout)}` : ""}</p>
          </div>
          <div className="flex-none text-right">
            <p className="m-0 text-[13.5px] leading-5 text-encre"><Somme valeur={p.cout} /></p>
            <p className="m-0 text-[12.5px] leading-[18px] tabular-nums text-ardoise">{nombreFr(p.part * 100, 0)} %</p>
          </div>
        </div>
      ))}
      <p className="m-0 pb-1 pt-2.5 text-[12.5px] leading-[18px] text-ardoise">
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
  const [jours, setJours] = useState(7);
  // Une période choisie au calendrier ({ de, a }) l'emporte sur 7J, 14J et 30J (8 déc. 2026).
  const [perso, setPerso] = useState(null);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const ecart = (de, a) => Math.round((Date.parse(a) - Date.parse(de)) / 86400000);
  const periode = perso ? ecart(perso.de, perso.a) + 1 : jours;
  // La facture se lit depuis le début de la période d'avant, de même longueur.
  const aLire = perso ? ecart(perso.de, aujourdhui) + periode : jours * 2;
  // La moyenne par jour et la journée en cours (3 déc. 2026, Jules : « on doit voir aujourd'hui aussi ») : depuis le
  // 6 déc., côte à côte en chiffres clés, plus de bascule entre les deux.
  const [ouvert, setOuvert] = useState(null);
  const qc = useQueryClient();
  const cle = ["couts-anthropic", aLire];
  const { data, isLoading, isError, error, isFetching, isPlaceholderData } = useQuery({
    queryKey: cle,
    // La page garde ses chiffres, pâlis, le temps de lire une autre période.
    placeholderData: (avant) => avant,
    queryFn: () => base44.request("GET", `/api/monitoring/couts-anthropic?jours=${aLire}`),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
  const actualiser = async () => {
    const frais = await base44.request("GET", `/api/monitoring/couts-anthropic?jours=${aLire}&forcer=1`);
    qc.setQueryData(cle, frais);
  };
  const f = data?.facture;
  const b = data?.budget;
  const prevision = f?.prevision?.prevue != null ? f.prevision : null;
  const lue = f?.configure && !f?.erreur && f?.jours;

  // La période et celle d'avant, en jours complets.
  const calc = useMemo(() => {
    if (!lue) return null;
    const complets = f.jours.filter((j) => !j.en_cours);
    const entre = (de, a) => complets.filter((j) => j.jour >= de && j.jour <= a);
    const courant = perso ? entre(perso.de, perso.a) : complets.slice(-periode);
    const avant = perso ? entre(ajouterJours(perso.de, -periode), ajouterJours(perso.de, -1)) : complets.slice(-periode * 2, -periode);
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
  }, [lue, f, periode, perso]);

  // Les prévisions, et les jours choisis pour elles : le grand graphique (le mois face au précédent) les suit.
  const [choisis, setChoisis] = useState(null);
  const projection = useMemo(() => (lue && f.historique?.length ? projeter({ historique: f.historique, aujourdhui: f.aujourdhui, choisis }) : null), [lue, f, choisis]);

  const aJourA = f?.a_jour_au ? `facture à jour à ${new Date(f.a_jour_au).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "incomplète : 4 à 24 h de retard";

  return (
    <>
      {/* Les périodes et les gestes en pastilles rondes séparées, sur la ligne du titre. */}
      <TitrePage titre="Coûts IA" actions={(
        <>
          <div className="flex items-center gap-1.5" role="group" aria-label="Période">
            <ChoixPeriode valeur={perso} onChoisir={setPerso} aujourdhui={aujourdhui} />
            {PERIODES.map(([n, mot]) => (
              <button key={n} type="button" onClick={() => { setJours(n); setPerso(null); }} aria-pressed={!perso && jours === n} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
            ))}
          </div>
          <div className="ml-3 flex items-center gap-1.5">
            <button type="button" onClick={actualiser} className="k-pastille-ronde">
              {isFetching ? <Loader2 className="animate-spin" strokeWidth={2.4} /> : <RefreshCw strokeWidth={2.4} />}Actualiser
            </button>
            <button type="button" onClick={() => lue && exporterCsv(f)} className="k-pastille-ronde"><Download strokeWidth={2.4} />Exporter</button>
            <a href={CONSOLE_LIMITES} target="_blank" rel="noreferrer" className="k-pastille-ronde no-underline"><Gauge strokeWidth={2.4} />Limite de dépense</a>
          </div>
        </>
      )} />

      {/* Les chiffres clés, en petites cartes comme les indicateurs du Simulateur. */}
      {calc && (
        <section aria-label="Chiffres clés" className={`mt-8 grid grid-cols-4 gap-2 transition-opacity max-lg:grid-cols-2 ${isPlaceholderData ? "opacity-50" : ""}`}>
          <Kpi libelle="Moyenne par jour" valeur={calc.moyenne} sous={<Evolution variation={calc.variation} jours={periode} />} />
          <Kpi libelle="Aujourd'hui" valeur={calc.enCours?.total || 0} sous={aJourA} />
          <Kpi libelle="Prévu ce soir" valeur={prevision?.prevue ?? null} sous={prevision ? detailPrevision(prevision) : "pas encore de prévision"} />
          <Kpi libelle="Jour le plus cher" valeur={calc.pire?.total ?? null} sous={calc.pire ? `${jourCourt(calc.pire.jour)}, sur ${periode} jour${periode > 1 ? "s" : ""}` : null} />
        </section>
      )}

      {/* La dépense de la période sur toute la largeur, tout de suite sous les chiffres clés (8 déc. 2026, Jules). */}
      <div className={`mt-10 transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}>
        {isLoading ? (
          <p className="m-0 inline-flex items-center gap-2 px-1 py-10 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Lecture de la facture…</p>
        ) : isError ? (
          <p className="m-0 px-1 py-6 text-[13.5px] text-alerte">{error?.message || "Facture illisible."}</p>
        ) : f && !f.configure ? (
          <p className="m-0 max-w-[60ch] px-1 py-6 text-[14px] leading-[1.6] text-ardoise">
            La facture se lit avec une clé d'administration Anthropic. Créez-la dans la Console (Settings, Admin keys), puis
            posez-la en <code className="text-encre">ANTHROPIC_ADMIN_KEY</code> sur le serveur. Elle ne sert qu'à lire les coûts.
          </p>
        ) : f?.erreur ? (
          <p className="m-0 px-1 py-6 text-[13.5px] text-alerte">{f.erreur}</p>
        ) : calc && <GrapheDepense calc={calc} p={projection} />}
      </div>

      {/* La semaine prochaine, le mois, l'écart avec le mois dernier (8 déc. 2026). */}
      {projection && <PrevisionsCouts p={projection} historique={f.historique} produit={data.produit} choisis={choisis} setChoisis={setChoisis} />}

      {/* La dépense par poste, et ce que l'app a compté aujourd'hui. */}
      <div className={`mt-12 grid grid-cols-1 gap-x-12 gap-y-10 transition-opacity lg:grid-cols-2 ${isPlaceholderData ? "opacity-50" : ""}`}>
        {calc && (
          <div className="min-w-0">
            <TitreSection titre="Par poste" droite={`par jour, ${calc.postes.length} poste${calc.postes.length > 1 ? "s" : ""}`} />
            <div className="border-t border-divider">
              {calc.postes.map((p) => (
                <Ligne key={p.col} titre={p.col}
                  detail={/recherche/i.test(p.col) ? `≈ ${nombreFr(calc.recherchesParJour, 0)} recherches par jour` : `${nombreFr(calc.moyenne ? (p.parJour / calc.moyenne) * 100 : 0, 0)} % de la dépense`}
                  valeur={p.parJour} />
              ))}
            </div>
          </div>
        )}
        {b && (
          <div className="min-w-0">
            <TitreSection titre="Aujourd'hui" droite="mesuré par l'app" />
            <div className="border-t border-divider">
              <Ligne titre="Mesuré par l'app" detail="En direct, ce que ce serveur a compté aujourd'hui" valeur={b.depense} unite="€" />
              <Ligne titre="Dont tâches de fond" detail="Ce que personne n'attendait : veille, Mémoire, Cerveau" valeur={b.fond} unite="€" />
            </div>
          </div>
        )}
      </div>


      {/* Le détail jour par jour, poste par poste, au dessin des tableaux de l'Analyse : sans carte, à filets. */}
      {calc && (
        <section aria-label="Jour par jour" className={`mt-12 transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}>
          <TitreSection titre="Jour par jour" droite={`${calc.courant.length} jour${calc.courant.length > 1 ? "s complets" : " complet"}`} />
          <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full min-w-[640px] border-collapse text-[13.5px] leading-5">
              <thead>
                <tr className="border-b border-divider">
                  <th className="px-2 py-2 text-left text-[12.5px] font-normal text-ardoise">Jour</th>
                  {f.colonnes.map((col) => <th key={col} className="px-4 py-2 text-right text-[12.5px] font-normal text-ardoise">{col}</th>)}
                  <th className="px-2 py-2 text-right text-[12.5px] font-normal text-ardoise">Total</th>
                </tr>
              </thead>
              <tbody>
                {/* Chaque jour s'ouvre d'un clic sur ses cinq plus gros postes (3 déc. 2026, Jules). */}
                {[...(calc.enCours && (!perso || perso.a === ajouterJours(aujourdhui, -1)) ? [calc.enCours] : []), ...[...calc.courant].reverse()].map((j) => (
                  <React.Fragment key={j.jour}>
                    <tr onClick={() => setOuvert((o) => (o === j.jour ? null : j.jour))} aria-expanded={ouvert === j.jour}
                      className={`cursor-pointer border-b border-divider transition-colors hover:bg-encre/[0.05] ${ouvert === j.jour ? "bg-encre/[0.05]" : ""}`}>
                      <td className="whitespace-nowrap px-2 py-[10px] font-medium text-encre">
                        <ChevronRight className={`mr-2 inline h-4 w-4 align-[-3px] text-ardoise transition-transform ${ouvert === j.jour ? "rotate-90" : ""}`} strokeWidth={1.8} />
                        {jourCourt(j.jour)}{j.en_cours && <span className="ml-2 text-[12.5px] font-normal text-ardoise">en cours</span>}
                      </td>
                      {f.colonnes.map((col) => <td key={col} className="whitespace-nowrap px-4 py-[10px] text-right text-encre">{j.montants[col] ? <Somme valeur={j.montants[col]} /> : <span className="text-ardoise">–</span>}</td>)}
                      <td className="whitespace-nowrap px-2 py-[10px] text-right font-medium text-encre"><Somme valeur={j.total} /></td>
                    </tr>
                    {ouvert === j.jour && (
                      <tr className="border-b border-divider bg-encre/[0.03]"><td colSpan={f.colonnes.length + 2} className="pb-2 pl-8 pr-2 pt-0.5"><DetailJour jour={j.jour} facture={j.total} /></td></tr>
                    )}
                  </React.Fragment>
                ))}
                <tr className="transition-colors hover:bg-encre/[0.05]">
                  <td className="whitespace-nowrap px-2 py-[10px] pl-8 font-medium text-encre">Moyenne par jour</td>
                  {f.colonnes.map((col) => <td key={col} className="whitespace-nowrap px-4 py-[10px] text-right text-encre"><Somme valeur={calc.courant.reduce((s, j) => s + (j.montants[col] || 0), 0) / (calc.courant.length || 1)} /></td>)}
                  <td className="whitespace-nowrap px-2 py-[10px] text-right font-medium text-encre"><Somme valeur={calc.moyenne} /></td>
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
    <div className={`min-h-screen text-encre ${PAGE_SUIVI}`}>
      <div className="mx-auto max-w-[1500px] px-5 py-[22px] md:px-8">
        <FactureAnthropic />
      </div>
    </div>
  );
}
