import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { base44 } from "@/api/base44Client";
import OngletsSuivi from "@/components/OngletsSuivi";
import RetoursAnalystes from "@/components/monitoring/RetoursAnalystes";
import LecteurEcran from "@/components/monitoring/LecteurEcran";
import { useAuth } from "@/lib/AuthContext";
import { Navigate } from "react-router-dom";
import { useUser } from "@/components/providers/UserProvider";
import { TempsPostAppel, TempsEtAppels, AppelsParJour, BarresHorizontales, Chiffre, ChiffreCourbe, CarteSemaine, ClassementAnalystes, CourbesAnalystes, Cumul, Cadre, DureeParJour, Durees, ParHeure, PetitsMultiples, TauxJoints, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { BoutonOutil, TitrePage } from "@/components/mandataire/elements";
import { FiltresSuivi, PAGE_SUIVI, TABLEAU, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";
import Chargement from "@/components/ui/Chargement";
import { FRAIS_SUIVI_APPELS, cleSuiviAppels, lireSuiviAppels } from "@/lib/suivi-appels-requete";

// Le Suivi des appels (9 oct. 2026) : l'usage de chacun en Prospection, en
// Relances et au Rappel, pour voir qui appelle, combien, comment, et faire en
// sorte que l'outil serve de plus en plus. L'équipe d'abord, puis chaque
// analyste, la courbe par jour, les heures, les issues, et le journal de
// chaque appel (résumé, phrases exactes, ce qui a été compris, notes,
// validation, corrections d'AK, reçu).

// « Aujourd'hui » (14 oct. 2026, Jules) : la journée en cours, depuis minuit.
// « Tout » à la place de « 90 jours » (26 nov. 2026, Jules) : le serveur va jusqu'à un an et part du début des mesures.
const PERIODES = [[1, "Aujourd'hui"], [7, "7 jours"], [30, "30 jours"], [365, "Tout"]];
// « Retours » (16 oct. 2026, Jules) : les réponses des analystes aux questions d'AK sur leurs appels (hors de la Prospection : Jules seul).
// « Fiches reçues » (15 nov. 2026, Jules) : les biens reçus par analyste, dans le Suivi seulement, jamais dans la Prospection.
// Le 20 nov. 2026 (Jules), « Fiches reçues » part dans le menu Statistiques (src/pages/Statistiques.jsx).
const VUES = [["ensemble", "Vue d'ensemble"], ["analystes", "Par analyste"], ["moi", "Mes appels"], ["journal", "Journal des appels"], ["retours", "Retours"]];
// Les titres et les filtres au dessin du simulateur (6 déc. 2026) : DM Sans 17 px, pastilles rondes séparées.
const titreCase = `${TITRE_SECTION} mb-3`;
// Les grandes rangées de blocs : plus d'air entre eux, puisqu'ils n'ont plus de carte (6 déc. 2026).
const RANGEE = "grid grid-cols-1 gap-x-12 gap-y-10";
const dureeLisible = (s) => (s == null ? "—" : s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`);
const p100 = (v) => (v == null ? "—" : `${v} %`);
const quand = (iso) => (iso ? new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const SOURCES = { prospection: "Prospection", relances: "Relances", rappel: "Rappel", essai: "Essai", carnet: "Ancien carnet" };


// Les colonnes du tableau par analyste : [clé, titre, mise en forme].
const COLONNES = [
  ["appels", "Appels", (v) => v],
  ["par_jour_actif", "Par jour actif", (v) => v ?? "—"],
  ["joints_pct", "Joints", p100],
  ["enregistres_pct", "Enregistrés", p100],
  ["notes_pct", "Avec notes", p100],
  ["duree_moyenne_s", "Durée moy.", dureeLisible],
  ["duree_totale_s", "Au téléphone", dureeLisible],
  ["parole_pct", "Part de parole", p100],
  ["temps_mode_appel_s", "En mode appel", dureeLisible],
  ["valides", "Validés", (v) => v],
  ["oublies", "Non validés", (v) => v],
  ["fenetre_pct", "Validés depuis la fenêtre", p100],
  ["etapes_vues_pct", "Étapes ouvertes", p100],
  ["sans_correction_pct", "Sans correction AK", p100],
  ["issue_changee", "Issue changée", (v) => v],
  ["annulations", "Annulations", (v) => v],
  ["mails_partis", "Mails partis", (v) => v],
  ["biens", "Biens", (v) => v],
  ["nouvelles_agences", "Agences appelées", (v) => v],
  ["envoyees_en_relance", "Envoyées en relance", (v) => v],
  ["dernier", "Dernier appel", quand],
];

/** « 42 s », « 2 min 05 ». */
const secondesLisibles = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`; };

function DetailAppel({ x, modifiable = true, base = "/api/monitoring/appels" }) {
  // Validé ou non, à la main (13 oct. 2026, Jules) : seul l'état change, rien n'est envoyé ni écrit ailleurs.
  const queryClient = useQueryClient();
  // Supprimer l'appel du journal (21 oct. 2026, Jules) : son auteur, ou Jules ; ce qui est déjà parti reste parti.
  const supprimer = useMutation({
    mutationFn: () => base44.request("DELETE", `${base}/${encodeURIComponent(x.id)}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["suivi-appels"] }); toast.success("Appel supprimé du journal"); },
    onError: (e) => toast.error(e?.message || "Suppression impossible"),
  });
  const marquer = useMutation({
    mutationFn: (valide) => base44.request("POST", `/api/monitoring/appels/${x.id}/validation`, { body: { valide } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["suivi-appels"] }),
  });
  const valide = x.etat === "valide";
  const ligne = "grid grid-cols-[minmax(0,150px)_minmax(0,1fr)] gap-4 border-t border-divider py-2.5 text-[14px] leading-[22px] max-md:grid-cols-1 max-md:gap-1";
  const v = x.validation;
  const m = x.mesure_ak;
  return (
    <div className="flex flex-col bg-encre/[0.03] px-4 pb-3 pt-1">
      {x.rappel ? (
        <div className={ligne}><span className="text-ardoise">État</span><span className="text-ambre">{x.issue} · aucun appel n'a été créé, donc rien à valider</span></div>
      ) : <div className={ligne}><span className="text-ardoise">État</span>
        <span className="flex flex-wrap items-center gap-3">
          <span className={valide ? "text-craie" : "text-ambre"}>{valide ? "Validé" : "Pas validé"}{x.validation_main ? <span className="text-brume"> · à la main par {String(x.validation_main.par || "").split("@")[0]} le {new Date(x.validation_main.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</span> : null}</span>
          {modifiable && <button type="button" onClick={() => marquer.mutate(!valide)} disabled={marquer.isPending}
            className="k-pastille-ronde k-pastille-ronde--texte disabled:opacity-50">
            {marquer.isPending && <Loader2 className="h-3 w-3 animate-spin" />}{valide ? "Marquer non validé" : "Marquer validé"}
          </button>}
          {modifiable && <span className="text-[12px] text-brume">Seul l'état change : rien n'est envoyé ni écrit dans Twenty CRM.</span>}
        </span>
      </div>}
      <div className={ligne}><span className="text-ardoise">Résumé</span><span className="text-encre">{x.resume || "—"}</span></div>
      {x.issue_proposee && x.issue_proposee !== x.issue && <div className={ligne}><span className="text-ardoise">Issue</span><span className="text-encre">AK proposait « {x.issue_proposee} », changée en « {x.issue} »</span></div>}
      {x.citations.length > 0 && (
        <div className={ligne}><span className="text-ardoise">Phrases exactes</span>
          <span className="flex flex-col gap-1">{x.citations.map((c) => <span key={c.cle} className="text-craie"><span className="text-brume">{c.cle} · </span>« {c.phrase} »</span>)}</span>
        </div>
      )}
      {Object.entries(x.champs).filter(([, val]) => val).length > 0 && (
        <div className={ligne}><span className="text-ardoise">Compris</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1">{Object.entries(x.champs).filter(([, val]) => val).map(([k, val]) => <span key={k} className="text-craie"><span className="text-brume">{k} : </span>{String(val)}</span>)}</span>
        </div>
      )}
      {x.pourquoi_relance && <div className={ligne}><span className="text-ardoise">Pourquoi la relance</span><span className="text-craie">{x.pourquoi_relance}</span></div>}
      {x.notes && <div className={ligne}><span className="text-ardoise">Notes tapées</span><span className="whitespace-pre-line text-craie">{x.notes}</span></div>}
      <div className={ligne}><span className="text-ardoise">Enregistrement</span>
        <span className="text-craie">{x.rappel ? (x.enregistre ? "Enregistré" : "Pas de transcription gardée") : x.enregistre == null ? "Non mesuré (avant le 9 oct.)" : x.enregistre ? "Enregistré" : "Sans enregistrement"}{x.duree_s ? ` · ${dureeLisible(x.duree_s)}` : ""}{x.lecture_ms ? ` · lu par AK en ${(x.lecture_ms / 1000).toFixed(1)} s` : ""}.</span>
      </div>
      {/* La transcription, gardée avec l'appel depuis le 13 oct. 2026 (avant, elle ne l'était pas). */}
      <div className={ligne}><span className="text-ardoise">Transcription</span>
        {x.transcription ? <span className="max-h-[320px] overflow-y-auto whitespace-pre-line text-craie">{x.transcription}</span> : <span className="text-brume">{x.enregistre ? "Pas gardée (appel d'avant le 13 octobre)" : "Pas d'enregistrement"}</span>}
      </div>
      {/* Le retour d'AK (15 nov. 2026, Jules : « je veux voir les retours aussi ») : ce qu'il a dit à l'analyste, tel quel. */}
      <div className={ligne}><span className="text-ardoise">Retour d'AK</span>
        {x.retour ? <span className="whitespace-pre-line text-craie">{x.retour.message}</span> : <span className="text-brume">Pas demandé</span>}
      </div>
      {/* L'écran de l'analyste pendant l'appel (14 oct. 2026) : rejoué d'un clic, gardé 30 jours. */}
      {x.ecran_id && <BoutonEcran id={x.ecran_id} ligne={ligne} titre={`Écran de ${String(x.par || "l'analyste").split("@")[0]} · ${x.agence || x.agent || "appel"}`} />}
      {x.temps && <div className={ligne}><span className="text-ardoise">Après l'appel</span><span className="text-craie">{[["pret_ms", "actions prêtes"], ["valide_ms", "validé"], ["prepare_ms", "tout préparé"]].filter(([k]) => x.temps[k] != null).map(([k, t]) => `${t} en ${secondesLisibles(x.temps[k])}`).join(" · ")}, depuis le raccrochage</span></div>}
      {v && <div className={ligne}><span className="text-ardoise">Validation</span><span className="text-craie">{v.depuis_fenetre ? "Depuis la fenêtre des actions" : "Depuis la page"} · {v.vues ?? "?"} étape{(v.vues || 0) > 1 ? "s" : ""} ouverte{(v.vues || 0) > 1 ? "s" : ""} sur {v.etapes}{v.retirees?.length ? ` · retirées : ${v.retirees.join(", ")}` : ""}{v.ajoutees?.length ? ` · ajoutées : ${v.ajoutees.join(", ")}` : ""}{x.annulations ? ` · annulé ${x.annulations} fois` : ""}</span></div>}
      {m && <div className={ligne}><span className="text-ardoise">Corrections d'AK</span><span className="text-craie">{!m.propose_par_ak ? "Issue tapée à la main : AK n'a rien proposé" : !m.corrige ? "Aucune" : [m.issue && "issue changée", m.champs?.length && `champs : ${m.champs.join(", ")}`, m.date && "date retouchée", m.mail && "mail retouché"].filter(Boolean).join(" · ")}</span></div>}
      {x.recu && <div className={ligne}><span className="text-ardoise">Reçu</span><span className="flex flex-col gap-0.5 text-craie">{x.recu.monday && <span>Twenty CRM : {x.recu.monday.texte}</span>}{x.recu.mail && <span>Mail : {x.recu.mail.texte}</span>}{x.recu.relance && <span>{x.recu.relance}</span>}</span></div>}
      <div className="flex justify-end border-t border-divider pt-2.5">
        <button type="button" onClick={() => { if (window.confirm("Supprimer cet appel du journal ? Ce qui est déjà parti (Twenty CRM, mail) n'est pas défait.")) supprimer.mutate(); }} disabled={supprimer.isPending}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border-0 px-3 text-[13.5px] text-ardoise transition-colors hover:text-neg disabled:opacity-50" style={{ background: "transparent" }}>
          {supprimer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Supprimer l'appel
        </button>
      </div>
    </div>
  );
}

/**
 * Mes appels (16 oct. 2026, Jules) : à la place de « Contexte », chacun voit ses
 * propres chiffres et, comme la vue d'ensemble, ses graphiques : les mêmes
 * calculs, sur ses seuls appels (« ?moi=1 »). En tête, cinq chiffres avec leur
 * courbe, dont la part de parole ; puis tous ses chiffres, puis les graphiques.
 */
function VueMesAppels({ base, jours, c, onJournal }) {
  const { user } = useAuth();
  const email = String(user?.email || "").toLowerCase();
  const { data, isLoading } = useQuery({
    queryKey: ["suivi-appels-moi", jours, base],
    queryFn: () => base44.request("GET", `${base}?jours=${jours}&moi=1`),
    placeholderData: (prev) => prev,
    refetchOnWindowFocus: true,
  });
  if (isLoading || !data) return <Chargement taille="grand" />;
  const moi = data.analystes.find((a) => a.email === email);
  if (!moi?.appels) return <p className="m-0 py-10 text-center text-[13.5px] text-ardoise">Aucun appel à votre nom sur la période.</p>;
  const unJour = jours === 1;
  const serie = data.par_jour.map((j) => ({
    jour: j.jour, appels: j.appels, parole: j.parole_pct,
    joints: j.appels ? Math.round((j.aboutis / j.appels) * 100) : null,
    minutes: j.duree_totale_s ? Math.round(j.duree_totale_s / 60) : 0,
    post: j.apres_appel?.valide?.mediane_ms != null ? Math.round(j.apres_appel.valide.mediane_ms / 1000) : null,
  }));
  const post = moi.apres_appel?.valide;
  const issues = Object.entries(moi.issues || data.equipe.issues || {}).sort((x, y) => y[1] - x[1]).map(([k, n]) => ({ nom: ISSUES_MOTS[k] || k, valeur: n }));
  const modes = data.sources.map((x) => ({ nom: x.libelle, valeur: x.appels }));
  return (
    <div className="k-monte flex flex-col gap-10">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        <ChiffreCourbe valeur={moi.appels} libelle="Appels" note={`${moi.jours_actifs} jour${moi.jours_actifs > 1 ? "s" : ""} actif${moi.jours_actifs > 1 ? "s" : ""}`} serie={serie} cle="appels" c={c} />
        <ChiffreCourbe valeur={p100(moi.joints_pct)} libelle="Joints" note={`${moi.aboutis} conversation${moi.aboutis > 1 ? "s" : ""}`} serie={serie} cle="joints" c={c} format={(v) => `${v} %`} />
        <ChiffreCourbe valeur={dureeLisible(moi.duree_totale_s)} libelle="Au téléphone" note={`${dureeLisible(moi.duree_moyenne_s)} en moyenne`} serie={serie} cle="minutes" c={c} format={(v) => `${v} min`} />
        <ChiffreCourbe valeur={p100(moi.parole_pct)} libelle="Part de parole" note={moi.parole_pct == null ? "mesurée sur les prochains appels" : "votre temps de parole sur l'appel"} serie={serie} cle="parole" c={c} format={(v) => `${v} %`} />
        <ChiffreCourbe valeur={post?.moyenne_ms != null ? secondesLisibles(post.moyenne_ms) : "—"} libelle="Post-appel" note="raccroché → validé, moyenne" serie={serie} cle="post" c={c} format={(v) => secondesLisibles(v * 1000)} />
      </div>

      {unJour ? (
        <ParHeure heures={data.heures} c={c} titre="Mes appels heure par heure, aujourd'hui" />
      ) : (
        <>
          <div className={`${RANGEE} lg:grid-cols-2`}>
            <AppelsParJour parJour={data.par_jour} c={c} />
            <TauxJoints parJour={data.par_jour} c={c} />
          </div>
          <TempsEtAppels parJour={data.par_jour} c={c} />
          <TempsPostAppel parJour={data.par_jour} c={c} />
          <div className={`${RANGEE} lg:grid-cols-2`}>
            <Cumul parJour={data.par_jour} c={c} />
            <DureeParJour parJour={data.par_jour} c={c} />
          </div>
          <div className={`${RANGEE} lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`}>
            <CarteSemaine semaine={data.semaine || []} c={c} />
            <ParHeure heures={data.heures} c={c} />
          </div>
        </>
      )}

      <div className={`${RANGEE} md:grid-cols-3`}>
        <BarresHorizontales titre="Mes issues" lignes={issues} c={c} vide="Aucun appel sur la période." />
        <BarresHorizontales titre="Par mode" lignes={modes} c={c} />
        <Durees durees={data.durees || []} c={c} />
      </div>

      <Cadre titre="Tous mes chiffres">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4 xl:grid-cols-5">
          {COLONNES.map(([k, titre, f]) => (
            <div key={k} className="flex flex-col gap-0.5 border-t border-divider pt-2.5">
              <span className="text-[14px] text-ardoise">{titre}</span>
              <span className="font-titre text-[20px] leading-7 tabular-nums text-encre">{f(moi[k])}</span>
            </div>
          ))}
        </div>
      </Cadre>
      <div>
        <button type="button" onClick={() => onJournal(moi.prenom)} className="k-pastille-ronde k-pastille-ronde--texte">Voir mes appels, un par un</button>
      </div>
    </div>
  );
}

const ISSUES_MOTS = { pas_de_reponse: "Pas de réponse", repondeur: "Répondeur", pas_de_murs: "Pas de bien pour l'instant", a_des_murs: "A un bien", veut_mail: "Veut d'abord un mail", invalide: "Mauvais numéro", pas_interesse: "Pas intéressé", agent_prevenu: "Agent prévenu", rien_de_nouveau: "Rien de nouveau", interesse: "Intéressé" };

/**
 * La vue d'ensemble, redessinée en graphiques (14 oct. 2026, Jules : « plein de
 * courbes, des graphiques »). En tête les chiffres ; puis la période jour par
 * jour (ou heure par heure sur une seule journée) ; puis les répartitions.
 */
function VueEnsemble({ data, jours, c, onChoisir }) {
  const e = data.equipe;
  const unJour = jours === 1;
  const issues = Object.entries(e.issues || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ nom: ISSUES_MOTS[k] || k, valeur: n }));
  const modes = data.sources.map((x) => ({ nom: x.libelle, valeur: x.appels }));
  const apres = e.apres_appel || {};
  return (
    <div className="k-monte flex flex-col gap-10">
      {/* Deux chiffres seulement (6 nov. 2026, Jules) : Joints, Enregistrés, Post-appel moyen, Sans correction AK et Non
          validés sont retirés. */}
      <div className="grid grid-cols-2 gap-2">
        <Chiffre valeur={e.appels} libelle="Appels" note={`${e.jours_actifs} jour${e.jours_actifs > 1 ? "s" : ""} actif${e.jours_actifs > 1 ? "s" : ""}`} />
        <Chiffre valeur={dureeLisible(e.duree_moyenne_s)} libelle="Durée moyenne" note={`${dureeLisible(e.duree_totale_s)} au téléphone`} />
      </div>

      {unJour ? (
        <div className={`${RANGEE} lg:grid-cols-2`}>
          <ClassementAnalystes analystes={data.analystes} c={c} titre="Appels par analyste aujourd'hui" onChoisir={onChoisir} />
          <ParHeure heures={data.heures} c={c} titre="Appels heure par heure, aujourd'hui" />
        </div>
      ) : (
        <>
          <div className={`${RANGEE} lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`}>
            <AppelsParJour parJour={data.par_jour} c={c} />
            <ClassementAnalystes analystes={data.analystes} c={c} titre="Appels par analyste" onChoisir={onChoisir} />
          </div>
          {/* Le temps d'appel et le nombre d'appels, avec la croissance sur la veille (16 oct. 2026, Jules). */}
          <TempsEtAppels parJour={data.par_jour} c={c} />
          {/* Le temps après l'appel, jour par jour (16 oct. 2026, Jules). */}
          <TempsPostAppel parJour={data.par_jour} c={c} />
          <div className={`${RANGEE} lg:grid-cols-2`}>
            <CourbesAnalystes parJour={data.par_jour} analystes={data.analystes} c={c} />
            <TauxJoints parJour={data.par_jour} c={c} />
          </div>
          <div className={`${RANGEE} lg:grid-cols-2`}>
            <Cumul parJour={data.par_jour} c={c} />
            <DureeParJour parJour={data.par_jour} c={c} />
          </div>
          <div className={`${RANGEE} lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]`}>
            <CarteSemaine semaine={data.semaine || []} c={c} />
            <ParHeure heures={data.heures} c={c} />
          </div>
        </>
      )}

      <div className={`${RANGEE} md:grid-cols-2 xl:grid-cols-4`}>
        <BarresHorizontales titre="Issues" lignes={issues} c={c} vide="Aucun appel sur la période." />
        <BarresHorizontales titre="Par mode" lignes={modes} c={c} />
        <Durees durees={data.durees || []} c={c} />
        <Cadre titre="Après l'appel" aide="Depuis le raccrochage, mesuré depuis le 13 octobre.">
          {[["pret", "Actions prêtes"], ["valide", "Validé"], ["prepare", "Tout préparé"]].map(([k, t]) => {
            const x = apres[k];
            const max = Math.max(1, ...["pret", "valide", "prepare"].map((y) => apres[y]?.moyenne_ms || 0));
            return (
              <div key={k} className="mb-3 text-[14px] leading-5 last:mb-0" title={x?.n ? `Médiane ${secondesLisibles(x.mediane_ms)}, moyenne ${secondesLisibles(x.moyenne_ms)}, sur ${x.n} appels` : "Pas encore mesuré"}>
                <div className="flex justify-between"><span className="text-encre">{t}</span><span className="tabular-nums text-encre">{x?.moyenne_ms != null ? secondesLisibles(x.moyenne_ms) : "—"}{x?.n ? <span className="text-ardoise"> · médiane {secondesLisibles(x.mediane_ms)}</span> : null}</span></div>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full" style={{ background: c.trait }}><span className="block h-full rounded-full" style={{ width: `${((x?.moyenne_ms || 0) / max) * 100}%`, background: c.menthe }} /></span>
              </div>
            );
          })}
        </Cadre>
      </div>
    </div>
  );
}

// `dansProspection` (13 oct. 2026, Jules) : la même page dans l'onglet Suivi de la Prospection, ouverte à
// toute l'équipe : les trois vues, sans le titre ni la remise à zéro ni la validation à la main (réservées au Suivi).
// Les Appels sont rangés dans les Statistiques (13 déc. 2026, Jules : « mettre dedans usage et appels ») : /SuiviAppels y
// mène (sa vue gardée), sauf à qui les Statistiques sont fermées. `integre` : le contenu seul, dans la page Statistiques.
export default function SuiviAppels({ dansProspection = false, integre = false }) {
  const user = useUser();
  if (!dansProspection && !integre && !(user?.pages_fermees || []).includes("Statistiques")) {
    const vue = new URLSearchParams(window.location.search).get("vue");
    return <Navigate to={`/Statistiques?partie=appels${vue ? `&vue=${encodeURIComponent(vue)}` : ""}`} replace />;
  }
  return <SuiviAppelsContenu dansProspection={dansProspection} integre={integre} />;
}

function SuiviAppelsContenu({ dansProspection, integre }) {
  const base = dansProspection ? "/api/prospection/suivi-appels" : "/api/monitoring/appels";
  const [jours, setJours] = useState(30);
  const [ouvert, setOuvert] = useState(null);
  const [qui, setQui] = useState("");
  // La colonne des prénoms ne prend le fond de la page qu'une fois le tableau défilé (6 déc. 2026) : au repos, pas de
  // bloc plus sombre posé sur le halo.
  const [defile, setDefile] = useState(false);
  // `?vue=retours` : la notification d'une question posée à un analyste ouvre l'onglet Retours (16 oct. 2026).
  const [vue, setVue] = useState(() => { try { const v = new URLSearchParams(window.location.search).get("vue"); return VUES.some(([k]) => k === v) ? v : "ensemble"; } catch { return "ensemble"; } });
  const voirJournalDe = (prenom) => { setQui(prenom); setVue("journal"); };
  const c = useCouleurs();
  // Remettre à zéro (9 oct. 2026) : le suivi compte à partir de maintenant ; rien ne s'efface, « Tout afficher » revient en arrière.
  const queryClient = useQueryClient();
  const zero = useMutation({
    mutationFn: (quoi) => base44.request("POST", `/api/monitoring/appels/${quoi}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["suivi-appels"] }),
  });
  // L'onglet Retours : Jules seul (le serveur le dit, avec les questions de son Dashboard).
  const qa = useQuery({ queryKey: ["questions-appels"], queryFn: () => base44.request("GET", "/api/questions-appels"), retry: false, staleTime: 60000 });
  const retoursOuverts = !!qa.data?.jules;
  const { data, isLoading, error } = useQuery({
    queryKey: cleSuiviAppels(jours, dansProspection),
    queryFn: () => lireSuiviAppels(jours, dansProspection),
    staleTime: FRAIS_SUIVI_APPELS,
    placeholderData: (prev) => prev,
    refetchOnWindowFocus: true,
  });
  if (error) return <div className="p-8"><p className="text-[13.5px] text-ardoise">{error.message || "Accès réservé."}</p></div>;
  const journal = (data?.journal || []).filter((x) => !qui || x.par === qui);

  return (
    <div className={`${dansProspection || integre ? "text-encre" : "min-h-screen text-encre"} ${PAGE_SUIVI}`}>
      <div className={dansProspection || integre ? "" : "mx-auto max-w-[1500px] px-5 py-[22px] md:px-8"}>
        {integre && (
          <div className="mb-4 flex flex-wrap justify-end gap-2">
            <BoutonOutil onClick={() => { window.location.href = "/api/monitoring/appels/csv"; }} title="Tous les appels, toutes leurs données : transcription, mails, SMS, fiche de l'agent…">Télécharger le CSV</BoutonOutil>
            <BoutonOutil disabled={zero.isPending} onClick={() => { if (window.confirm("Remettre le suivi des appels à zéro ? Il comptera à partir de maintenant. Rien n'est effacé : « Tout afficher » revient en arrière.")) zero.mutate("remettre-a-zero"); }}>Remettre à zéro</BoutonOutil>
          </div>
        )}
        {!dansProspection && !integre && <>
          <TitrePage titre="Appels et relances" className="mb-3 md:!pr-[112px]" actions={<><BoutonOutil onClick={() => { window.location.href = "/api/monitoring/appels/csv"; }} title="Tous les appels, toutes leurs données : transcription, mails, SMS, fiche de l'agent…">Télécharger le CSV</BoutonOutil><BoutonOutil disabled={zero.isPending} onClick={() => { if (window.confirm("Remettre le suivi des appels à zéro ? Il comptera à partir de maintenant. Rien n'est effacé : « Tout afficher » revient en arrière.")) zero.mutate("remettre-a-zero"); }}>Remettre à zéro</BoutonOutil></>} />
          <OngletsSuivi className="mb-4" />
        </>}

        {data?.remise_a_zero && (
          <div className="k-voile-carte mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] px-4 py-2.5">
            <span className="text-[13.5px] text-craie">Compté depuis la remise à zéro du {new Date(data.remise_a_zero.le).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}{data.remise_a_zero.par ? ` par ${data.remise_a_zero.par.split("@")[0].split(".")[0].replace(/^./, (c) => c.toUpperCase())}` : ""}.</span>
            <button type="button" disabled={zero.isPending} onClick={() => zero.mutate("tout-afficher")} className="k-pastille-ronde k-pastille-ronde--texte disabled:opacity-50">Tout afficher</button>
          </div>
        )}

        {/* Avant le 13 octobre, c'était de l'essai (16 oct. 2026, Jules) : rien n'est compté avant. */}
        {data?.debut_mesures && !data?.remise_a_zero && <p className="m-0 mb-4 text-[12.5px] text-ardoise">Compté à partir du 13 octobre : avant, les appels étaient des essais.</p>}
        {/* Les vues en intercalaires de classeur, comme les listes de la Prospection (17 oct. 2026, Jules) : l'ouvert raccordé au panneau à points. */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <FiltresSuivi label="Les vues du suivi" valeur={vue} onChange={setVue} options={VUES.filter(([k]) => (k !== "retours" || (!dansProspection && retoursOuverts))).map(([k, mot]) => [k, mot])} />
          <FiltresSuivi label="Période" valeur={jours} onChange={setJours} options={PERIODES.map(([j, mot]) => [j, mot])} />
        </div>
        <div data-zone="listes" className="pt-6">
        {isLoading || !data ? <Chargement taille="grand" /> : (
          <>
            {vue === "ensemble" && <VueEnsemble data={data} jours={jours} c={c} onChoisir={voirJournalDe} />}

            {vue === "analystes" && <div className="mb-8 k-monte">
              <h2 className={titreCase}>Par analyste</h2>
              <div className="mb-8"><PetitsMultiples analystes={data.analystes} parJour={data.par_jour} c={c} onChoisir={voirJournalDe} /></div>
              {/* Au dessin des tableaux de l'Analyse (6 déc. 2026) : plus de petites capitales, un filet `divider` par ligne,
                  la colonne des prénoms fixe sur le fond de la page. */}
              <div onScroll={(e) => setDefile(e.currentTarget.scrollLeft > 0)} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <table className={`${TABLEAU.table} min-w-[1500px]`}>
                  <thead>
                    <tr>
                      <th className={`${TABLEAU.th} sticky left-0 z-[1] pl-2 pr-3 text-left ${defile ? "bg-fond" : ""}`}>Analyste</th>
                      {COLONNES.map(([k, t]) => <th key={k} className={`${TABLEAU.th} text-right`}>{t}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {data.analystes.map((a) => (
                      <tr key={a.email} onClick={() => voirJournalDe(a.prenom)} className={`group/ligne cursor-pointer ${TABLEAU.ligne}`} title="Voir les appels de cette personne">
                        <td className={`sticky left-0 z-[1] py-3 pl-2 pr-3 text-[15px] text-encre ${defile ? "bg-fond" : ""}`}>{a.prenom}</td>
                        {COLONNES.map(([k, , f]) => <td key={k} className={`whitespace-nowrap px-2 py-3 text-right text-[14px] tabular-nums ${a.appels ? "text-encre" : "text-ardoise"}`}>{f(a[k])}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="m-0 mt-3 text-[12.5px] text-ardoise">Durée, enregistrement, notes, validation depuis la fenêtre, étapes ouvertes et corrections d'AK sont mesurés depuis le 9 octobre 2026 : avant, « — ». Un clic sur une personne ouvre ses appels.</p>
            </div>}

            {vue === "moi" && <VueMesAppels base={base} jours={jours} c={c} onJournal={voirJournalDe} />}
            {vue === "retours" && !dansProspection && <RetoursAnalystes jours={jours} />}

            {vue === "journal" && <div className="k-monte">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className={`${titreCase} !mb-0`}>Journal des appels</h2>
                <FiltresSuivi label="Les appels de" valeur={qui} onChange={setQui} options={["", ...data.analystes.filter((a) => a.appels).map((a) => a.prenom)].map((p) => [p, p || "Tout le monde"])} />
                <span className="text-[13px] text-ardoise">{journal.length} appel{journal.length > 1 ? "s" : ""}</span>
              </div>
              <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="min-w-[980px]">
                  <div className="grid grid-cols-[110px_80px_100px_minmax(0,1.4fr)_minmax(0,1fr)_70px_80px_110px_110px_20px] gap-3 px-2 py-2.5 text-[13px] text-ardoise">
                    <span>Quand</span><span>Qui</span><span>Mode</span><span>Agence</span><span>Issue</span><span>Durée</span><span>Enreg.</span><span>Validation</span><span>AK</span><span />
                  </div>
                  {journal.map((x) => (
                    <div key={x.id} className="border-t border-divider">
                      <button type="button" onClick={() => setOuvert(ouvert === x.id ? null : x.id)} aria-expanded={ouvert === x.id} className={`grid w-full grid-cols-[110px_80px_100px_minmax(0,1.4fr)_minmax(0,1fr)_70px_80px_110px_110px_20px] items-center gap-3 rounded-none border-0 px-2 py-3 text-left text-[14px] transition-colors hover:!bg-encre/[0.05] ${ouvert === x.id ? "!bg-encre/[0.05]" : ""}`} style={{ background: "transparent" }}>
                        <span className="tabular-nums text-ardoise">{quand(x.le)}</span>
                        <span className="text-encre">{x.par}</span>
                        <span className="text-ardoise">{SOURCES[x.source] || x.source}</span>
                        <span className="min-w-0 truncate text-[15px] text-encre">{x.agence || "—"}{x.ville ? <span className="text-ardoise"> · {x.ville}</span> : null}</span>
                        <span className="min-w-0 truncate text-encre">{x.issue}{x.issue_proposee && x.issue_proposee !== x.issue ? <span className="text-ambre"> (changée)</span> : null}</span>
                        <span className="tabular-nums text-ardoise">{x.duree_s ? dureeLisible(x.duree_s) : "—"}</span>
                        <span className="text-ardoise">{x.enregistre == null ? "—" : x.enregistre ? "Oui" : "Non"}{x.notes ? " · notes" : ""}</span>
                        <span className={x.etat === "valide" ? "text-encre" : "text-ambre"}>{x.rappel ? "Sans appel" : x.etat === "valide" ? (x.validation_main?.a === "valide" ? "À la main" : x.validation ? (x.validation.depuis_fenetre ? "Fenêtre" : "Page") : "Validé") : "Pas validé"}</span>
                        <span className="text-ardoise">{!x.mesure_ak ? "—" : !x.mesure_ak.propose_par_ak ? "Tapée" : x.mesure_ak.corrige ? <span className="text-ambre">Corrigé</span> : "Juste"}</span>
                        <ChevronDown className={`h-3.5 w-3.5 text-ardoise transition-transform ${ouvert === x.id ? "rotate-180" : ""}`} />
                      </button>
                      {ouvert === x.id && <DetailAppel x={x} modifiable={!dansProspection} base={base} />}
                    </div>
                  ))}
                  {!journal.length && <p className="m-0 py-8 text-center text-[13.5px] text-ardoise">Aucun appel sur la période.</p>}
                </div>
              </div>
            </div>}
          </>
        )}
        </div>
      </div>
    </div>
  );
}

/** « Voir l'écran » : la page de l'analyste pendant l'appel, rejouée. */
function BoutonEcran({ id, ligne, titre }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className={ligne}><span className="text-ardoise">Écran</span>
      <span>
        <button type="button" onClick={() => setOuvert(true)} className="k-pastille-ronde k-pastille-ronde--texte">Voir l'écran pendant l'appel</button>
        {ouvert && <LecteurEcran id={id} titre={titre} onFermer={() => setOuvert(false)} />}
      </span>
    </div>
  );
}
