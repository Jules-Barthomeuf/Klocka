import React, { useEffect, useMemo, useRef, useState } from "react";
import { Filigrane } from "@/components/ui/Filigrane";
import { createPortal } from "react-dom";
import CeQueKlockaSait from "@/components/layer/CeQueKlockaSait";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Briefcase, Building2, Check, ChevronDown, ExternalLink, Link2, Loader2, Mail, Mic, MoreHorizontal, PanelRight, Phone, PhoneMissed, PhoneOff, Sparkles, Square, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { coordonneesAuPortable, demandeCoordonnees, numeroAuPortable, smsSansReponseAuPortable } from "@/lib/portable";
import { toast } from "@/components/ui/avis";
import { useDictee, versWav } from "@/lib/dictee";
import { garder, enAttente, retirer, erreurReseau } from "@/lib/file-hors-ligne";
import SequenceActions from "@/components/prospection/SequenceActions";
import BoutonPasDeReponse from "@/components/prospection/BoutonPasDeReponse";
import ToutPrepare, { lignesDuRecu } from "@/components/prospection/ToutPrepare";
import { ChaineEtapes, ChaineRepliee, useEtapesVives } from "@/components/prospection/ChaineEtapes";
import { GROUPES_ESSAI, SCENARIOS_ESSAI, scenarioEssai } from "@/components/prospection/scenarios-essai";
import { ETIQUETTE } from "@/components/prospection/StyleAppel";
import EcranApresAppel, { BoutonTranscription } from "@/components/prospection/EcranApresAppel";
import CarteEnLigne from "@/components/prospection/CarteEnLigne";
import { CalculatriceEnLigne } from "@/components/prospection/EcranEnLigne";
import LieuEnLigne from "@/components/prospection/LieuEnLigne";
import { avecPhotos } from "@/lib/interlocuteurs";
import { useAuth } from "@/lib/AuthContext";
import * as Ecran from "@/lib/enregistrement-ecran";
import { fusionnerWav, OCTETS_MAX } from "@/lib/parole";
import { clipAutour, morceauDeLaPhrase } from "@/lib/clip-objection";
import { Statut } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";
import { usePageUtilisable } from "@/lib/page-utilisable";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ouvrirTranscriptionDirecte, enPhrases } from "@/lib/transcription-directe";
import { objectionEntendue } from "@/lib/objections";
import TranscriptionParVoix from "@/components/prospection/TranscriptionParVoix";
import ActionRonde from "@/components/prospection/ActionRonde";
import BoutonPasser from "@/components/prospection/PasserRelance";
import RechercheAgence from "@/components/prospection/RechercheAgence";
import MaSession from "@/components/prospection/MaSession";
import AppelsTranscrits from "@/components/prospection/AppelsTranscrits";
import { BlocsResume, blocsDuResume, ColonneDroite, Ensuite, FriseHistorique, HistoriqueRelance, RelancesRestantes, TeteResumeHisto, TitreDeCarte } from "@/components/prospection/JourneeAppel";
import { useMesRelances } from "@/components/dashboard/RelancesDuJour";
import { useActivite } from "@/lib/activite";

// Ma session cachée du mode appel (27 nov. 2026, Jules : « pour l'instant on cache, juste la carte d'appel normale ;
// je vais revoir ça ») : le composant et le serveur restent, il suffit de repasser à true.
const MA_SESSION_VISIBLE = false;
import { niveauEntre, phrasesEtTours, seuilDeuxVoix, texteNormal, voixDe, voixParLesMots } from "@/lib/qui-parle";

// Le mode appel (maquette de Jules, spec du 7 oct. 2026). Un onglet par
// ville, puis une agence à la fois, tenue pour soi tant qu'elle est à
// l'écran : la fiche (badge, ce qu'on sait, le cahier des charges), le
// numéro, le micro. Au raccrochage, cinq issues en deux groupes : les non
// abouties se valident d'un geste ; les abouties ouvrent « Ce qui a été
// compris » et les actions cochées. Une seule validation, puis le reçu relu
// (Monday, le mail retrouvé dans les envoyés) et dix secondes pour annuler.
// Rien ne se perd : un envoi sans réseau attend dans le téléphone, un appel
// resté sans issue est redemandé à la réouverture.
// `relances` (page Relances, spec du 8 oct. 2026) : le même écran, ouvert sur
// une seule ligne prise dans la liste partagée (`relance` : sa clé et son
// agence). Pas d'onglets de ville : en tête de la fiche, pourquoi on relance.
// L'écran garde la ligne tant que l'analyste s'en sert (`garder`, toutes les
// minutes s'il a bougé, ou pendant l'appel) ; après l'issue, « Relance
// suivante » (`onSuivante`) ou « Retour à la liste » (`onRetour`).

const API = "/api/prospection/mode-appel";
// L'équipe et le résumé d'une agence, mêmes clés pour la carte ouverte et pour les suivantes chargées d'avance.
const requeteEquipe = (x) => {
  const ville = String(x?.lieu || "").split(" · ")[0] || "";
  return {
    queryKey: ["equipe-apollo", x.id],
    queryFn: () => base44.request("GET", `${API}/agences/${encodeURIComponent(x.id)}/equipe?${new URLSearchParams({ ...(ville ? { ville } : {}), ...(x.place != null ? { place: String(x.place) } : {}) })}`),
  };
};
const requeteResume = (id, siteLe) => ({
  queryKey: ["mode-appel", "resume", id, siteLe || ""],
  queryFn: () => base44.request("GET", `${API}/agences/${encodeURIComponent(id)}/resume`),
});
const ESSAI = "essai";
const CLE_EN_COURS = "klocka.mode-appel.en-cours";
const telLien = (t) => `tel:${String(t).replace(/\s/g, "")}`;
const jourLong = (j) => (j ? new Date(`${String(j).slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "");
const duree = (debut, maintenant) => {
  const min = Math.max(0, Math.round((maintenant - Date.parse(debut)) / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
};
const pl = (n, mot, mots = `${mot}s`) => `${n} ${n > 1 ? mots : mot}`;
const etiquette = "m-0 text-[12.5px] text-ardoise";
const bouton = "h-8 rounded-full border border-trait px-3.5 text-[13.5px] text-encre transition-colors hover:bg-relief disabled:opacity-50 max-md:h-10";
const nouvelleCle = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const lireLocal = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const poserLocal = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée */ } };

// Une conversation d'exemple pour l'appel simulé : AK la lit comme un vrai appel.
// Le cas joué quand on touche le micro sans en avoir choisi (mode Essai).
const SCENARIO_DEFAUT = "date_dite";
// L'appel libre du mode Essai (15 nov. 2026, Jules : « une pill libre où je fais comme si c'était un vrai appel, donc ça
// écoute vraiment ») : sur l'agence d'essai, le micro et la transcription pour de vrai ; rien ne part (essai).
const LIBRE = "libre";
// Les cartes de conseils sur les objections, retirées pour l'instant (15 nov. 2026, Jules : « enlève les cards qui
// donnent des conseils ») : leur repérage (src/lib/objections.js) et leur pop-up restent, éteints.
const CARTES_OBJECTION = false;
const MOTIFS_ESSAI = { bien_retenu: "Bien retenu", bien_refuse: "Bien refusé", point_mensuel: "Point mensuel" };

/** Le mode Essai : les cas de figure, par groupe ; un clic joue l'appel. */
function ChoixScenario({ choisi, onJouer, relancesDabord = false, monday = true, setMonday = null }) {
  const groupes = relancesDabord ? [...GROUPES_ESSAI.filter(([k]) => k === "relance"), ...GROUPES_ESSAI.filter(([k]) => k !== "relance")] : GROUPES_ESSAI;
  const sc = scenarioEssai(choisi);
  return (
    <div className="flex flex-col gap-4 rounded-[12px] border border-trait p-5 max-md:p-4">
      <div className="flex flex-col gap-1">
        <span className="text-[11px] tracking-[.16em] text-brume">Mode essai · cas de figure</span>
        <span className="text-[14px] leading-[1.5] text-craie">Choisissez un cas : l'appel se joue tout seul, AK le lit pour de vrai et propose ses actions. Aucun mail ne part, rien ne compte dans les statistiques.</span>
      </div>
      {setMonday && (
        <label className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-trait px-4 py-3">
          <input type="checkbox" checked={monday} onChange={(e) => setMonday(e.target.checked)} className="mt-1 h-4 w-4 accent-[rgb(var(--k-menthe-rgb))]" />
          <span className="flex flex-col gap-0.5">
            <span className="text-[14.5px] text-encre">Écrire pour de vrai dans Twenty CRM</span>
            <span className="text-[13px] leading-[1.45] text-ardoise">{monday ? "La ligne de l'agence fictive est créée ou mise à jour dans « Agent immobilier », marquée « (Essai) », remarque « Essai · … ». Annuler la remet comme avant." : "Twenty CRM n'est pas touché : l'écran montre seulement ce qui y serait écrit."}</span>
          </span>
        </label>
      )}
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] text-ardoise">Appel libre</span>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onJouer({ cle: LIBRE })} aria-pressed={choisi === LIBRE}
            className={`h-9 rounded-full border px-3.5 text-[13.5px] transition-colors ${choisi === LIBRE ? "border-menthe bg-menthe/10 text-encre" : "border-trait text-craie hover:border-menthe hover:text-encre"}`}
            style={choisi === LIBRE ? undefined : { background: "transparent" }}>Libre · le micro écoute pour de vrai</button>
          {choisi === LIBRE && <span className="text-[13px] text-ardoise">Touchez Appeler, puis parlez : jouez l'agent vous-même, ou à deux en haut-parleur.</span>}
        </div>
      </div>
      {groupes.map(([g, titre]) => (
        <div key={g} className="flex flex-col gap-2">
          <span className="text-[12.5px] text-ardoise">{titre}</span>
          <div className="flex flex-wrap gap-2">
            {SCENARIOS_ESSAI.filter((x) => x.groupe === g).map((x) => (
              <button key={x.cle} type="button" onClick={() => onJouer(x)} aria-pressed={choisi === x.cle}
                className={`h-9 rounded-full border px-3.5 text-[13.5px] transition-colors ${choisi === x.cle ? "border-menthe bg-menthe/10 text-encre" : "border-trait text-craie hover:border-menthe hover:text-encre"}`}
                style={choisi === x.cle ? undefined : { background: "transparent" }}>{x.titre}</button>
            ))}
          </div>
        </div>
      ))}
      {sc && <p className="m-0 text-[13px] leading-[1.5] text-ardoise"><span className="text-menthe">Attendu :</span> {sc.attendu}</p>}
    </div>
  );
}
// « Message laissé » ouvre les actions proposées (13 oct. 2026, Jules) ; les deux autres se valident d'office.
const ISSUES_NON_ABOUTIES = [["pas_de_reponse", "Pas de réponse", true], ["repondeur", "Message laissé", false], ["invalide", "Mauvais numéro", true]];
const CHAMPS_COMPRIS = [["interlocuteur", "Interlocuteur"], ["fonction", "Fonction"], ["telephone", "Téléphone"], ["email", "Email"], ["biens", "Biens évoqués"], ["mandat", "Mandat à venir"], ["prochaine_etape", "Prochaine étape"], ["date", "Date dite"]];
const MODIFIABLES = ["interlocuteur", "telephone", "email"];
// Relances « Bien retenu » et « Bien refusé » : les quatre issues de la spec du 8 oct. 2026.
const ISSUES_BIEN = [["agent_prevenu", "Agent prévenu", true], ["pas_de_reponse", "Pas de réponse", true], ["a_des_murs", "A un autre bien", false], ["pas_interesse", "Pas intéressé", false]];
const RELANCES = "relances";
// La liste des relances dues, dans le menu des villes (15 nov. 2026) : pas de session, la liste partagée à la place de la carte.
const DUES = "relances-dues";
const MINUTE = 60_000;
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
/** L'historique d'une relance en lignes de frise : { quand, qui, quoi, texte }, le journal de l'agent d'abord. */
const lignesHisto = (a) => (a?.relance?.historique?.length
  ? a.relance.historique.map((h) => ({ quand: h.le ? jourCourt(h.le) : h.quand || null, qui: h.par, quoi: h.type, texte: h.texte }))
  : (a?.historique_detail || []).map((h) => ({ quand: dateLisible(h.quand) || h.quand, qui: h.qui, quoi: h.quoi, texte: h.resume || "" })));

/**
 * Pour reprendre une relance (1er déc. 2026, Jules) : ce qu'on s'est dit la dernière fois (résumé par l'IA), le mail
 * parti ou non, et une phrase pour ouvrir l'appel (« je vous ai envoyé un mail, beaucoup partent dans les
 * indésirables… », « vous m'aviez dit en septembre… »). Écrit une fois par état de l'agent, gardé ensuite.
 */
function PourReprendre({ a }) {
  const r = a.relance;
  const essai = String(r?.phrase || "").startsWith("Essai");
  const q = useQuery({
    queryKey: ["reprise-relance", a.id, r?.motif?.libelle],
    queryFn: () => base44.request("GET", `/api/prospection/mes-relances/reprise?agence=${encodeURIComponent(a.id)}&motif=${encodeURIComponent(r?.motif?.libelle || "")}`),
    enabled: !!a.id && !essai, staleTime: 10 * MINUTE, retry: false,
  });
  if (essai || q.isError) return null;
  const etiq = "text-[12.5px] text-ardoise";
  if (q.isLoading) return <span className="inline-flex items-center gap-1.5 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Je prépare la reprise…</span>;
  const d = q.data || {};
  const m = d.mail;
  return (
    <div className="flex flex-col gap-3">
      {d.angle && (
        <div className="flex flex-col gap-1">
          <span className={etiq}>Pour reprendre</span>
          <span className="text-[15.5px] leading-[1.5] text-encre [text-wrap:pretty]">{d.angle}</span>
        </div>
      )}
      {d.resume && (
        <div className="flex flex-col gap-1">
          <span className={etiq}>Ce qu'on s'est dit</span>
          <span className="text-[14.5px] leading-[1.5] text-craie [text-wrap:pretty]">{d.resume}</span>
        </div>
      )}
      <span className="text-[13.5px] text-craie">
        {m ? <>Mail{m.objet ? ` « ${m.objet} »` : ""} envoyé le {jourCourt(m.le)}{m.sans_reponse ? <span className="text-ambre"> · sans réponse</span> : <span className="text-ardoise"> · il a répondu</span>}</> : <span className="text-ardoise">Aucun mail envoyé</span>}
      </span>
    </div>
  );
}


/**
 * À gauche du corps (1er déc. 2026, maquette de Jules) : pour une relance, « Pour reprendre » (ce qu'on dit à voix
 * haute) puis « Résumé » (la phrase de la relance, ce qu'on s'est dit, le mail) ; pour une agence, « Résumé » (le
 * résumé IA). Les deux sur le fond pervenche du résumé de la fiche, leur titre au-dessus ; en pied du résumé, le
 * standard et le dernier appel.
 */
// `historique` (19 déc. 2026, page Relances) : la carte porte aussi l'historique, Résumé IA ou Historique en tête.
function ResumeEtReprise({ a, resume, historique = null }) {
  const [enGrand, setEnGrand] = useState(false);
  const [vue, setVue] = useState("resume");
  const r = a.relance;
  const essai = String(r?.phrase || "").startsWith("Essai");
  // Pour une relance, un seul texte qui dit où on en est (1er déc. 2026, Jules : « au lieu de tout ça, un texte qui
  // résume à chaque fois où on en est, quand on les a appelés la dernière fois ») : le dernier appel, ce qui était
  // convenu, le mail, et pourquoi on rappelle aujourd'hui (server/prospection/mes-relances.js, `situation`).
  const q = useQuery({
    queryKey: ["reprise-relance", a.id, r?.motif?.libelle, "situation"],
    queryFn: () => base44.request("GET", `/api/prospection/mes-relances/reprise?agence=${encodeURIComponent(a.id)}&motif=${encodeURIComponent(r?.motif?.libelle || "")}&raison=${encodeURIComponent(r?.phrase || "")}`),
    enabled: !!r && !!a.id && !essai, staleTime: 10 * MINUTE, retry: false,
  });
  const chargement = (
    <div aria-label="En cours" className="flex flex-col gap-2 pt-1">
      <span className="h-3 w-[92%] animate-pulse rounded-full bg-rail-actif" />
      <span className="h-3 w-[80%] animate-pulse rounded-full bg-rail-actif" />
      <span className="h-3 w-[60%] animate-pulse rounded-full bg-rail-actif" />
    </div>
  );
  // Le résumé de l'agence en parties (4 déc. 2026, Jules : « structuré comme la capture, tout le temps ») : la phrase
  // d'ouverture, puis Secteur, Activité, Pourquoi l'appeler, Meilleur contact (server/prospection/resume-agence.js).
  // Une relance garde la même forme (maquette Klocka-page-relances, 4 déc. 2026) : « Pourquoi l'appeler » dit alors où
  // on en est avec lui (la situation de la reprise) ; sans résumé d'agence, la situation seule.
  const p = resume.data?.parties || null;
  const situation = r ? (q.data?.situation || r.phrase || null) : null;
  const texte = r ? (p ? resume.data?.texte || null : situation) : resume.data?.texte || null;
  // Au dessin du « Fil d'actu » de la capture de Jules (6 déc. 2026, planche, R1) : « Résumé IA › » dans la carte, puis
  // des blocs, une phrase en 17 `encre` et son détail en 15 `ardoise` juste dessous : l'agence, pourquoi l'appeler, qui
  // demander. La carte a la hauteur des collaborateurs, quelle que soit la longueur du texte, qui défile dedans.
  const mails = resume.data?.mails || null;
  const blocs = p || mails ? blocsDuResume({ texte, parties: p && { ...p, pourquoi: r ? situation : p.pourquoi }, mails }) : [];
  const enCours = r ? q.isLoading || resume.isLoading : resume.isLoading;
  const contenu = enCours ? chargement : !texte ? <p className="m-0 text-[14px] text-ardoise">Pas encore de résumé pour cette agence.</p>
    : !blocs.length ? <p className="k-entree m-0 whitespace-pre-line text-[15px] leading-[22px] text-encre [text-wrap:pretty]">{texte}</p>
      : <BlocsResume blocs={blocs} />;
  // Sous l'historique, ses appels : le résumé complet et la transcription au clic (20 déc. 2026, Jules, AppelsTranscrits).
  const histoEtAppels = historique ? (
    <>
      <FriseHistorique lignes={historique} />
      {a.id && <div className="border-t border-trait pt-3"><AppelsTranscrits agenceId={a.id} /></div>}
    </>
  ) : null;
  return (
    // Hors du flux à partir de md : ce sont les collaborateurs qui donnent la hauteur. Dans la file de Relances (la carte
    // porte l'historique), la même hauteur que dans l'écran du mail (19 déc. 2026, Jules : « le résumé IA tout le temps la
    // même taille ; dans un mail, c'est la taille parfaite ») : 408 px à l'écran, la page de l'appel étant à 90 %.
    <section className={`relative min-w-0 flex-[35_1_0] max-md:min-w-full md:min-w-[250px] ${historique ? "md:min-h-[453px]" : "md:min-h-[260px]"}`} aria-label="Résumé de Klock">
      <div className="k-card flex flex-col md:absolute md:inset-0">
        {historique
          ? <TeteResumeHisto vue={vue} setVue={setVue} nb={historique.length} onAgrandir={() => setEnGrand(true)} />
          : <TitreDeCarte onClick={() => setEnGrand(true)}>Résumé de Klock</TitreDeCarte>}
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-[22px] pb-5 pt-1 [scrollbar-width:none]">{historique && vue === "historique" ? histoEtAppels : contenu}</div>
      </div>
      {enGrand && <FenetreResume nom={nomLisible(a.nom)} onFermer={() => setEnGrand(false)}>{historique && vue === "historique" ? histoEtAppels : contenu}</FenetreResume>}
    </section>
  );
}

/** Le résumé en grand, ouvert par son chevron : le même texte, en entier, dans une fenêtre (Échap, la croix ou un clic dehors). */
function FenetreResume({ nom, onFermer, children }) {
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[80] grid place-items-center bg-fond/60 p-4 backdrop-blur-sm duration-200 animate-in fade-in-0" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div role="dialog" aria-label={`Résumé de Klock pour ${nom}`} className="flex max-h-[min(720px,90vh)] w-[min(520px,100%)] flex-col overflow-hidden rounded-[22px] border border-card-border bg-panel-solid shadow-[0_24px_60px_rgb(0_0_0/0.55)] duration-200 animate-in zoom-in-95">
        <div className="flex items-center justify-between gap-3 px-6 pb-3 pt-5">
          <div className="min-w-0">
            <div className="k-section-info">Résumé de Klock</div>
            <h3 className="k-section-titre truncate">{nom}</h3>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}><X className="h-[18px] w-[18px]" strokeWidth={1.8} /></button>
        </div>
        <div className="min-h-0 flex-auto overflow-y-auto px-6 pb-6 pt-1 [scrollbar-width:none]">{children}</div>
      </div>
    </div>, document.body);
}

/**
 * La machine à écrire (9 oct. 2026) : la transcription s'écrit quand on l'ouvre.
 * Au plus deux secondes et demie, quelle que soit sa longueur ; tout de suite
 * si le système demande moins d'animations.
 */
function useTape(paragraphes, actif) {
  const total = paragraphes.reduce((n, t) => n + t.length, 0);
  const [n, setN] = useState(actif ? 0 : Infinity);
  useEffect(() => {
    if (!actif) { setN(Infinity); return undefined; }
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setN(Infinity); return undefined; }
    setN(0);
    const pas = Math.max(1, Math.ceil(total / 150));
    let vu = 0, id = 0;
    const avancer = () => { vu += pas; if (vu >= total) { setN(Infinity); return; } setN(vu); id = requestAnimationFrame(avancer); };
    id = requestAnimationFrame(avancer);
    return () => cancelAnimationFrame(id);
  // Relancée à l'ouverture seulement, pas à chaque morceau qui arrive.
  }, [actif]);
  let reste = n;
  return paragraphes.map((t) => { const vu = t.slice(0, Math.max(0, reste)); reste -= t.length; return vu; });
}

/** La transcription : en direct pendant l'appel, puis relue à côté des actions. Jamais gardée sur le serveur. */
// Partagé avec « Il me rappelle » (13 oct. 2026, Jules : « comme dans l'appel normal »).
export function PanneauTranscription({ direct, notes, fin, enDirect = false, replie = false, tape = false, nu = false, vif = "" }) {
  const [ouvert, setOuvert] = useState(!replie);
  // En direct, la dernière phrase reste en vue (15 nov. 2026, Jules) : le panneau descend seul, sauf si on est remonté lire.
  const zone = useRef(null);
  const colle = useRef(true);
  useEffect(() => {
    const el = zone.current;
    if (enDirect && el && colle.current) el.scrollTop = el.scrollHeight;
  });
  const textes = direct.filter((x) => x.texte);
  const tapes = useTape(textes.map((x) => x.texte), tape);
  const enCours = direct.some((x) => x.etat === "envoi");
  const rates = direct.filter((x) => x.etat === "echec").length;
  return (
    <div className={`flex min-w-0 flex-col gap-3 ${nu ? "" : "rounded-[12px] border border-bord-doux bg-transparent p-6"}`}>
      <div className="flex items-center justify-between gap-3">
        <span className={ETIQUETTE}>{enDirect ? "Transcription en direct" : "Transcription"}</span>
        {replie ? <button type="button" onClick={() => setOuvert((x) => !x)} className="p-0 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>{ouvert ? "Replier" : "Afficher"}</button>
          : enCours && <Loader2 className="h-3.5 w-3.5 animate-spin text-menthe" />}
      </div>
      {ouvert && (
        <div ref={zone} onScroll={(e) => { const el = e.currentTarget; colle.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
          className={`flex flex-col gap-2 overflow-y-auto pr-1 text-[15px] leading-[1.55] text-encre ${replie ? "max-h-[260px]" : nu ? "min-h-[180px] max-h-[360px]" : "max-h-[420px]"}`}>
          {!textes.length && !vif && <p className="m-0 text-[14px] text-brume">{!notes ? "Appel sans notes : rien n'est transcrit." : enDirect ? "La transcription apparaît ici, quelques secondes après chaque phrase." : "Rien n'a été entendu."}</p>}
          {textes.map((x, k) => (tapes[k] ? <p key={x.i} className="m-0 [text-wrap:pretty]">{tapes[k]}</p> : null))}
          {/* Les mots tout juste dits, en gris : l'écoute en direct, avant que la transcription fidèle les remplace. */}
          {vif && <p className="m-0 text-ardoise [text-wrap:pretty]">{vif}</p>}
          {rates > 0 && <p className="m-0 text-[13px] text-ambre">{rates} passage{rates > 1 ? "s" : ""} pas encore transcrit{rates > 1 ? "s" : ""} : nouvel essai au raccrochage.</p>}
          {fin && <span ref={fin} />}
        </div>
      )}
    </div>
  );
}

/** La fiche de l'agence, en pile : deux cartes devinées derrière, comme une file. */
function CarteAgence({ a, recherches, cahier }) {
  return (
    <div className="relative min-w-0">
      <div className="relative flex flex-col gap-5 rounded-[12px] border border-trait bg-transparent p-4">
        <div className="flex items-center justify-between gap-3">
          <Statut couleur={a.badge === "Jamais contactée" ? "gris" : "ambre"}>{a.badge || a.statut?.libelle}</Statut>
          <span className="min-w-0 truncate text-[14px] text-ardoise">{a.lieu}</span>
        </div>
        <p className="m-0 break-words text-[32px] leading-[1.15] tracking-[-0.02em] text-encre [text-wrap:balance] max-md:text-[26px]">{a.nom}</p>
        {a.interlocuteurs?.[0] && <p className="m-0 text-[16px] text-craie">{a.interlocuteurs[0]}</p>}
        {a.reseau && <p className="m-0 rounded-[12px] border border-ambre/40 px-3.5 py-2.5 text-[14px] leading-[1.45] text-ambre">{a.reseau}</p>}
        <div className="flex flex-col gap-1.5 border-t border-trait pt-4">
          {a.raison && <span className="text-[15px] leading-[1.5] text-ambre">{a.raison}</span>}
          {(a.historique?.length ? a.historique : ["Aucun appel"]).map((h) => <span key={h} className="text-[14px] text-ardoise">{h}</span>)}
        </div>
        {cahier?.length > 0 && (
          <div className="flex flex-col gap-1.5 border-t border-trait pt-4">
            <span className={etiquette}>Cahier des charges</span>
            {cahier.map((q) => <span key={q} className="text-[15px] leading-[1.4] text-encre">{q}</span>)}
          </div>
        )}
        {recherches?.length > 0 && (
          <div className="flex flex-col gap-2 border-t border-trait pt-4">
            <span className={etiquette}>Recherches de clients</span>
            {recherches.map((q) => <span key={q} className="text-[15px] leading-[1.4] text-encre">{q}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

// « À suivre » et « Toute la ville » retirés (16 nov. 2026, Jules : « le mode appel, juste un mode où on voit une après
// l'autre ; les listes complètes sont dans la page Agences ») : on ne voit que l'agence à appeler.

/** Les notes de l'appel, sous la transcription : ce que le micro capte mal. Elles l'emportent sur ce qu'AK a entendu. */
/** Une ligne du reçu : vert vérifié, orange en cours ou à faire, rouge raté. Jamais de coche sans relecture. */
function LigneRecu({ l, lien = null, detail = null, children = null }) {
  const [ouvert, setOuvert] = useState(false);
  if (!l) return null;
  const orange = ["attente", "brouillon", "doute"].includes(l.etat);
  const ton = l.etat === "ok" ? "text-menthe" : orange ? "text-ambre" : l.etat === "echec" ? "text-alerte" : "text-ardoise";
  const contenu = (
    <span className="flex items-start gap-3.5 text-[16px] leading-[1.45]">
      <span className={`flex-none ${ton}`}>{l.etat === "ok" ? "✓" : l.etat === "attente" ? <Loader2 className="mt-1 h-4 w-4 animate-spin" /> : l.etat === "echec" ? <X className="mt-1 h-4 w-4" /> : orange ? "!" : "·"}</span>
      <span className={`min-w-0 break-words ${orange ? "text-ambre" : "text-encre"}`}>{l.texte}{detail && <span className="text-menthe"> · voir le mail</span>}</span>
    </span>
  );
  return (
    <li>
      {lien ? <a href={lien} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 hover:opacity-80">{contenu}<ExternalLink className="h-3.5 w-3.5 flex-none text-brume" /></a>
        : detail ? <button type="button" onClick={() => setOuvert((o) => !o)} className="w-full text-left" style={{ background: "transparent" }}>{contenu}</button> : contenu}
      {ouvert && detail && (
        <div className="mt-2 rounded-[12px] border border-trait bg-fond p-3 text-[13px] leading-[1.55] text-craie">
          <p className="m-0 text-ardoise">À {detail.a || "(sans adresse)"} · {detail.objet}</p>
          <p className="m-0 mt-2 whitespace-pre-line">{detail.corps}</p>
        </div>
      )}
      {children}
    </li>
  );
}

/** « C'est bien cette ligne ? » : les lignes Monday possibles, et la nouvelle. */
function ChoixLigne({ candidates, onChoisir, occupe }) {
  return (
    <div className="ml-7 mt-2 flex flex-col gap-1.5">
      {candidates.map((c) => (
        <button key={c.id} type="button" disabled={occupe} onClick={() => onChoisir(c.id)} className="rounded-[12px] border border-trait px-3 py-2 text-left text-[14px] text-encre hover:bg-relief disabled:opacity-50" style={{ background: "transparent" }}>
          {c.nom} <span className="text-ardoise">· {[c.entreprise, c.ville, c.telephone].filter(Boolean).join(" · ")}</span>
        </button>
      ))}
      <button type="button" disabled={occupe} onClick={() => onChoisir("nouvelle")} className="rounded-[12px] border border-trait px-3 py-2 text-left text-[14px] text-craie hover:bg-relief disabled:opacity-50" style={{ background: "transparent" }}>Aucun : nouveau contact</button>
    </div>
  );
}


/**
 * La fiche avant l'appel (maquette de Jules, 7 oct. 2026), la même en mode
 * appel et en relances : les interlocuteurs et l'historique à gauche, la fiche
 * de l'agence au centre, le micro et le numéro à droite. On compose le
 * numéro sur son téléphone, puis on touche le micro quand l'agent décroche.
 */
/** Pure : un nom tout en capitales remis en casse normale (« PETROVA INVESTISSEMENT » → « Petrova Investissement ») ; les sigles courts restent. */
const PETITS_MOTS = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "au", "aux", "d", "l", "sur"]);
function nomLisible(nom) {
  const t = String(nom || "").trim();
  if (!t || /[a-zà-ÿ]/.test(t)) return t;
  return t.toLowerCase().split(/(\s+|-|')/).map((m, k) => {
    if (!/\p{L}/u.test(m)) return m;
    if (k > 0 && PETITS_MOTS.has(m)) return m;
    if (m.length <= 3 && !PETITS_MOTS.has(m) && !/[aeiouyàâéèêëîïôöûü]/.test(m)) return m.toUpperCase();
    return m.charAt(0).toUpperCase() + m.slice(1);
  }).join("");
}

/** Pure : une recherche client en deux parts, ce qu'elle cherche à gauche, le budget à droite (« Murs de commerce · PACA » / « 200 k€ à 250 k€ »). */
export function ligneRecherche(q) {
  const parts = String(q || "").split(/,\s+/).map((x) => x.trim()).filter(Boolean);
  const i = parts.findIndex((x) => /€/.test(x));
  const droite = i >= 0 ? parts[i].replace(/^de\s+/, "") : null;
  const gauche = parts.filter((_, k) => k !== i).join(" · ");
  return { gauche: gauche.charAt(0).toUpperCase() + gauche.slice(1), droite };
}

function FicheAppel({ a, relances, essai, choisi, onChoisir, onMicro, resumeEnCours, onPasser, passerEnCours, onSupprimer = null, onRetour = null, onSupprimerRelance = null, onFait = null, enLigne = null, onSansConversation = null, siteLe = null, droite = null, rang = null }) {
  const contacts = (a.contacts || []).filter((x) => !x.standard);
  const standard = (a.contacts || []).find((x) => x.standard)?.telephone || a.telephone;
  const personne = choisi && !choisi.standard ? choisi : null;
  const histo = a.historique_detail || [];
  // La fiche d'avant l'appel (maquette de Jules, 21 oct. 2026 ; refaite le 15 nov. 2026) : une carte ; en tête l'origine
  // et l'état, le nom, la personne et son numéro, à droite le micro, Appeler et Passer.
  // Pendant l'appel (21 oct. 2026, Jules : « comme dans la liste ») : la carte en ligne, Raccrocher à la place d'Appeler,
  // la transcription, les notes et la calculatrice.
  if (!enLigne) return <CarteAvantAppel a={a} contacts={contacts} standard={standard} choisi={choisi} onChoisir={onChoisir} histo={histo} essai={essai} onMicro={onMicro} onPasser={onPasser} passerEnCours={passerEnCours} onSupprimer={onSupprimer} onRetour={onRetour} onSupprimerRelance={onSupprimerRelance} onFait={onFait} onSansConversation={onSansConversation} occupe={resumeEnCours} siteLe={siteLe} droite={droite} rang={rang} />;
  // Pendant l'appel : la carte en ligne, partagée avec l'appel enregistré depuis l'assistant (CarteEnLigne, 2 déc. 2026).
  return (
    <CarteEnLigne titre={nomLisible(a.titre || a.nom)} sur={relances ? `Relances${a.ville ? ` · ${a.ville}` : ""}` : null}
      personne={personne?.nom ? `${nomLisible(personne.nom)}${personne.fonction ? `, ${personne.fonction.charAt(0).toLowerCase()}${personne.fonction.slice(1)}` : ""}` : null}
      alertes={[a.raison, a.reseau].filter(Boolean)} duree={enLigne?.duree || 0} onRaccrocher={enLigne.onRaccrocher} onAnnuler={enLigne.onAnnuler}
      milieu={enLigne.milieu} droite={enLigne.droite} pied={enLigne.pied} />
  );
}

/**
 * Pure : un nom de personne écrit normalement (4 déc. 2026, Jules : « Ronan BERNAUD » → « Ronan Bernaud », « Arthur LE
 * MOIGNE » → « Arthur Le Moigne ») : chaque mot tout en capitales reprend une seule majuscule ; le reste ne bouge pas.
 */
export function nomPropre(nom) {
  return String(nomLisible(nom) || "").split(/(\s+|-|'|’)/).map((m) => (/^\p{Lu}{2,}$/u.test(m) ? m.charAt(0) + m.slice(1).toLocaleLowerCase("fr-FR") : m)).join("");
}

/** Pure : un lien sûr à ouvrir (« agence.fr » → « https://agence.fr »), ou null. */
const lienWeb = (u) => { const t = String(u || "").trim(); return t ? (/^https?:\/\//i.test(t) ? t : `https://${t}`) : null; };

/** Pure : l'effectif dit en clair (« 10 » → « 10 salariés » ; une tranche reste telle quelle). */

/** La page d'une personne : son LinkedIn s'il est connu, sinon la recherche LinkedIn sur son nom et l'agence. */
const pageDe = (x, agence) => lienWeb(x.linkedin) || `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([nomLisible(x.nom), nomLisible(agence)].filter(Boolean).join(" "))}`;

/** Le gérant, à demander au standard : mis en avant en tête du tableau. */
const estDirigeant = (x) => /g[ée]rant|dirigeant|directeur|directrice|pr[ée]sident|fondat/i.test(x?.fonction || "");

/**
 * Une personne en ligne du tableau « Collaborateurs » (18 nov. 2026, Jules, sur sa capture ; sans cases à cocher, même
 * jour) : le nom et le poste, le mail, le numéro (le sien, sinon le standard en `ardoise`), le lien vers sa page. Un clic
 * sur la ligne la choisit (celle à demander), sur fond `relief`.
 */
/** Pure : les initiales d'un nom (« Sophie Le Gall » → « SL »). */
function initiales(nom) {
  const mots = String(nom || "").split(/[\s-]+/).filter((m) => /\p{L}/u.test(m));
  return ((mots[0]?.[0] || "") + (mots.length > 1 ? mots[1][0] : "")).toUpperCase() || "?";
}

// Les biens d'un collaborateur (25 nov. 2026, Jules : « voir leurs biens directement, pour cibler celui qu'on appelle ») :
// ses annonces de commerce Equimmox et les fiches qu'il nous a envoyées, lues dans la Mémoire
// (server/prospection/biens-collaborateurs.js). Une ligne par bien : où, ce que c'est, le montant.
const kEuros = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M€` : `${Math.round(n / 1000).toLocaleString("fr-FR")} k€`);
const moisAnnee = (j) => { const d = j ? new Date(`${j}T12:00:00Z`) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("fr-FR", { month: "short", year: "numeric" }) : null; };

function ListeBiens({ biens }) {
  return (
    <ul className="m-0 list-none divide-y divide-trait border-y border-trait p-0">
      {biens.map((b) => {
        const montant = b.prix ? kEuros(b.prix) : b.loyer ? `${kEuros(b.loyer)} / an` : null;
        const quoi = [b.genre === "annonce" ? `Annonce ${b.transaction === "location" ? "à louer" : "à vendre"}` : "Fiche envoyée", b.activite, b.surface ? `${Math.round(b.surface)} m²` : null, b.rendement ? `${String(b.rendement).replace(".", ",")} %` : null, moisAnnee(b.le)].filter(Boolean).join(" · ");
        const ligne = (
          <>
            <span className="flex min-w-0 flex-col">
              <span className={`truncate text-[13.5px] ${b.retiree ? "text-ardoise" : "text-encre"}`}>{b.titre}</span>
              <span className="truncate text-[12px] text-ardoise">{quoi}{b.retiree && " · retirée"}</span>
            </span>
            <span className={`flex flex-none items-center gap-1.5 text-[13.5px] tabular-nums ${b.retiree ? "text-ardoise" : "text-encre"}`}>
              {montant || <span className="text-brume">—</span>}
              {b.lien && <ExternalLink className="h-3.5 w-3.5 text-ardoise" strokeWidth={1.8} />}
            </span>
          </>
        );
        return (
          <li key={b.id}>
            {b.lien
              ? <a href={b.lien} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Voir l'annonce sur Equimmox" className="flex items-center justify-between gap-3 py-2 transition-colors hover:bg-relief/60">{ligne}</a>
              : <span className="flex items-center justify-between gap-3 py-2">{ligne}</span>}
          </li>
        );
      })}
    </ul>
  );
}

// Les biens montrés sur la page de la personne : une ligne chacun (quoi, où, le prix), le lien de l'annonce s'il y est.
function BiensDeSaPage({ biens }) {
  return (
    <ul className="m-0 list-none divide-y divide-trait border-y border-trait p-0">
      {biens.map((b, i) => {
        const quoi = [b.type, b.surface ? `${b.surface} m²` : null].filter(Boolean).join(" · ");
        const ligne = (
          <>
            <span className="flex min-w-0 flex-col">
              <span className={`truncate text-[13.5px] ${b.vendu ? "text-ardoise" : "text-encre"}`}>{quoi || "Bien"}</span>
              <span className="truncate text-[12px] text-ardoise">{[b.ville, b.vendu ? "vendu" : null].filter(Boolean).join(" · ")}</span>
            </span>
            <span className={`flex flex-none items-center gap-1.5 text-[13.5px] tabular-nums ${b.vendu ? "text-ardoise" : "text-encre"}`}>
              {b.prix ? kEuros(b.prix) : <span className="text-brume">—</span>}
              {b.lien && <ExternalLink className="h-3.5 w-3.5 text-ardoise" strokeWidth={1.8} />}
            </span>
          </>
        );
        return (
          <li key={`${b.lien || b.type}-${i}`}>
            {b.lien
              ? <a href={b.lien} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Voir l'annonce" className="flex items-center justify-between gap-3 py-2 transition-colors hover:bg-relief/60">{ligne}</a>
              : <span className="flex items-center justify-between gap-3 py-2">{ligne}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Une personne de « Collaborateurs » (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) : la
 * tête de 44 px, le nom en 15, sa fonction en 13 gris et « À demander » pour le décideur ; puis son mail (14) et sa
 * ligne directe (13, gris) ; à droite, des ronds de 34 px : écrire, sa page. La ligne s'éclaire au survol ; un clic la
 * choisit et l'ouvre en grand (photo, ce qu'on sait, ses biens), un second la referme.
 */
// Le tableau de l'Analyse (6 déc. 2026, Jules : « le même style de tableau que dans l'analyse ») : Collaborateur, Mail,
// Ligne directe, puis les gestes en ronds sans fond ; une ligne sur deux teintée, filet entre les lignes, texte en 15/22.
const COLONNES_COLLABORATEURS = "grid-cols-[minmax(0,42fr)_minmax(0,34fr)_minmax(0,24fr)_76px] max-md:grid-cols-[minmax(0,1fr)_76px]";

/**
 * Ce qui se déplie sous une ligne (7 déc. 2026, Jules : « quand ça s'ouvre, il faut que ce soit beaucoup plus smooth ») :
 * la hauteur grandit et le contenu arrive ensemble, en 500 ms ; à la fermeture, il reste là jusqu'au bout. Une fois
 * ouvert, la liste glisse juste ce qu'il faut pour le montrer en entier.
 */
const DOUX = "[transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
function Deplie({ ouvert, children }) {
  const ref = useRef(null);
  const [garde, setGarde] = useState(ouvert);
  if (ouvert && !garde) setGarde(true);
  useEffect(() => {
    if (ouvert) return undefined;
    const t = setTimeout(() => setGarde(false), 520);
    return () => clearTimeout(t);
  }, [ouvert]);
  const fini = (e) => {
    if (e.target !== ref.current || !ouvert) return;
    const liste = ref.current.closest(".overflow-y-auto");
    if (!liste || liste.scrollHeight <= liste.clientHeight) return;
    const bas = ref.current.getBoundingClientRect().bottom - liste.getBoundingClientRect().bottom;
    if (bas > 0) liste.scrollBy({ top: bas + 8, behavior: "smooth" });
  };
  return (
    <div ref={ref} onTransitionEnd={fini} aria-hidden={!ouvert} className={`relative grid transition-[grid-template-rows] duration-500 ${DOUX} ${ouvert ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className={`min-h-0 overflow-hidden transition-[opacity,transform] ${DOUX} ${ouvert ? "translate-y-0 opacity-100 duration-500" : "-translate-y-1.5 opacity-0 duration-300"}`}>{(ouvert || garde) && children}</div>
    </div>
  );
}

function LigneCollaborateur({ x, actif, ouvert, agence, onClic, biens = null, dirigeant = false, premier = false, rang = 0 }) {
  // Sa ligne directe seule : le standard est dans l'en-tête de l'agence (1er déc. 2026, Jules).
  const tel = x.telephone || null;
  // Le mail de chacun (18 nov. 2026, Jules : « à chaque fois ») : le connu, sinon celui déduit du format de l'agence.
  const mail = x.email || x.email_deduit || null;
  const titreMail = x.email ? undefined : "Déduit du format des mails de l'agence, pas vérifié";
  const nbBiens = (biens?.length || 0) + (x.biens_page?.length || 0);
  const nom = nomPropre(x.nom);
  const tete = x.photo ? <img src={x.photo} alt="" className="h-full w-full object-cover object-[50%_18%]" loading="lazy" /> : initiales(nom);
  // Les gestes de l'Analyse (l'œil, « ··· ») : des ronds sans fond, éclairés au survol.
  const rond = "grid h-8 w-8 place-items-center rounded-full text-craie transition-colors hover:bg-ctl hover:text-encre";
  // Une ligne sur deux sur le fond du survol, comme l'Analyse ; choisie, un cran plus clair.
  const fond = actif ? "bg-encre/[0.06]" : rang % 2 ? "bg-encre/[0.03] group-hover/ligne:bg-encre/[0.05]" : "group-hover/ligne:bg-encre/[0.03]";
  // Téléphone : on compose sur son téléphone (pas de lien tel:, 7 oct. 2026) ; le rond copie le numéro et choisit la personne.
  const copierTel = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(tel).then(() => toast.success(`${tel} copié : compose-le sur ton téléphone`)).catch(() => toast(tel));
    if (!actif) onClic();
  };
  return (
    // Le dessin des tableaux du dossier (Bail, fiche du bien ; 6 déc. 2026, Jules : « comme dans la partie dossier ») :
    // lignes 15/22 à 22 px des bords, filet `trait` en haut, sans case teintée ; le survol à peine marqué.
    <div className={`relative ${premier ? "" : "border-t border-divider"}`}>
    <span aria-hidden className={`pointer-events-none absolute inset-0 transition-colors duration-500 ${fond}`} />
    <div role="row" aria-selected={actif} aria-expanded={ouvert} onClick={onClic} title={ouvert ? "Refermer" : "Choisir et voir en grand"}
      className={`group/ligne relative grid cursor-pointer ${COLONNES_COLLABORATEURS} items-center gap-5 px-3 py-[13px] text-[15px] leading-[22px] max-md:px-2`}>
      {/* La tête de chacun (18 nov. 2026, Jules) : la photo de la page équipe, ses initiales à défaut. */}
      <span className="flex min-w-0 items-center gap-3.5">
        <span className="grid h-8 w-8 flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[12px] text-craie">{tete}</span>
        <span className="min-w-0">
          <span className="flex min-w-0 items-center gap-2 whitespace-nowrap">
            <span className="truncate text-[15px] leading-[22px] text-encre">{nom}</span>
            {/* Le nombre de ses biens, pour savoir qui demander d'un coup d'œil. */}
            {nbBiens > 0 && <span className="inline-flex h-5 flex-none items-center rounded-full bg-ctl px-2 text-[11px] tabular-nums text-encre" title="Ses biens : sur sa page, ses annonces de commerce et les fiches qu'il nous a envoyées">{nbBiens} bien{nbBiens > 1 ? "s" : ""}</span>}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-2 whitespace-nowrap text-[13px] leading-[18px] text-ardoise">
            {x.fonction && <span className="truncate">{x.fonction}</span>}
            {dirigeant && <span className="inline-flex h-5 flex-none items-center gap-[5px] rounded-full bg-[var(--k-pos-tint)] px-2 text-[11px] text-pos" title="Le décideur : à demander au standard"><span className="h-[5px] w-[5px] rounded-full bg-pos" />À demander</span>}
          </span>
        </span>
      </span>
      {/* Le mail et la ligne directe chacun dans sa colonne (6 déc. 2026) ; « — » en `brume` quand on ne l'a pas. */}
      <span className="min-w-0 max-md:hidden">
        {mail ? <span className="block truncate text-[15px] leading-[22px] text-encre" title={titreMail}><span className="select-all" onClick={(e) => e.stopPropagation()}>{mail}</span>{!x.email && <span className="ml-1.5 text-[12px] text-brume">déduit</span>}</span>
          : <span className="text-[15px] text-brume">—</span>}
      </span>
      <span className="min-w-0 max-md:hidden">
        {tel ? <span className="block truncate text-[15px] leading-[22px] tabular-nums text-encre"><span className="select-all" onClick={(e) => e.stopPropagation()}>{tel}</span></span>
          : <span className="text-[15px] text-brume">—</span>}
      </span>
      <span className="flex justify-end gap-0.5">
        {tel && <button type="button" onClick={copierTel} title={`Appeler : copier ${tel}`} aria-label="Appeler" className={rond}><Phone className="h-4 w-4" strokeWidth={1.8} /></button>}
        {mail && <a href={`mailto:${mail}`} onClick={(e) => e.stopPropagation()} title="Écrire" aria-label="Écrire" className={rond}><Mail className="h-4 w-4" strokeWidth={1.8} /></a>}
        {/* Sa page, seulement quand on n'a ni mail ni numéro. */}
        {!tel && !mail && (
          <a href={x.page || pageDe(x, agence)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={x.page ? "Sa page" : x.linkedin ? "Son LinkedIn" : "Le chercher sur LinkedIn"} aria-label="Sa page" className={rond}>
            <Link2 className="h-4 w-4" strokeWidth={1.8} />
          </a>
        )}
      </span>
    </div>
    {/* La personne en grand (18 nov. 2026, Jules : « cliquables, et la photo s'agrandit ») : un clic la choisit et
        l'ouvre sous sa ligne, la photo en 4/5 sur 160 px (une tête ronde de 64 px sans photo), puis ce qu'on sait
        d'elle ; un second clic la referme. */}
    <Deplie ouvert={ouvert}>
      <div className="flex gap-5 px-3 pb-4 pt-1 max-md:flex-col max-md:px-2">
        {x.photo
          ? <span className="aspect-[4/5] w-[160px] flex-none overflow-hidden rounded-[18px] bg-ctl">{tete}</span>
          : <span className="grid h-16 w-16 flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[18px] text-craie">{tete}</span>}
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-titre text-[19px] font-medium leading-6 text-encre">{nom}</span>
          {x.fonction && <span className="text-[13px] text-ardoise">{x.fonction}</span>}
          {tel && <span className="select-all pt-1 font-titre text-[14px] tabular-nums text-encre">{tel}</span>}
          <span className="select-all break-all text-[14px] text-encre">{mail || <span className="text-ardoise">Mail non trouvé</span>}</span>
          {/* Ce que dit sa page (28 nov. 2026) : la note, la spécialité, le secteur, et le lien de la page. */}
          {(x.note || x.specialite || x.secteur) && <span className="pt-1 text-[14px] leading-5 text-encre">{[x.note ? `${String(x.note).replace(".", ",")} / ${x.note > 5 ? 10 : 5}${x.nb_avis ? ` · ${x.nb_avis} avis` : ""}` : null, x.specialite, x.secteur].filter(Boolean).join(" · ")}</span>}
          {x.page && <a href={x.page} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 pt-0.5 text-[13px] text-encre underline-offset-2 hover:underline"><ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />Sa page</a>}
          {x.source && x.source !== "Apollo" && <span className="pt-0.5 text-[12px] text-ardoise">{x.source}</span>}
          {/* Plus de champ « Lire la page » dans la page d'appel (1er déc. 2026, Jules) : le lien se donne depuis le CRM ou la fiche. */}
        </span>
        {(biens?.length > 0 || x.biens_page?.length > 0) && (
          <div className="flex min-w-0 flex-1 flex-col gap-3" onClick={(e) => e.stopPropagation()}>
            {x.biens_page?.length > 0 && (
              <div>
                <p className="m-0 pb-1.5 text-[12px] text-ardoise">Sur sa page · {x.biens_page.length}</p>
                <BiensDeSaPage biens={x.biens_page} />
              </div>
            )}
            {biens?.length > 0 && (
              <div>
                <p className="m-0 pb-1.5 text-[12px] text-ardoise">Ses biens · {biens.length}</p>
                <ListeBiens biens={biens} />
              </div>
            )}
          </div>
        )}
      </div>
    </Deplie>
    </div>
  );
}

/**
 * La carte d'avant l'appel (18 nov. 2026, Jules, sur sa capture « Richard Gilmore - Réseau 3C ») : le nom de l'agence,
 * Appeler et Passer en tête. Dessous, à gauche (380 px), « Résumé IA » puis, en bas, Dernier appel, Création, Effectif
 * et Liens (le site, le LinkedIn de l'agence) ; à droite, « Collaborateurs · n » en tableau (case, nom et poste, mail,
 * numéro, lien), puis « Pas de réponse » (son triangle ouvre « Message laissé »). Pendant et après l'appel, rien ne change.
 */
// Le filigrane vit dans components/ui/Filigrane.jsx depuis le 17 déc. 2026 (repris par le Dashboard).
export { Filigrane } from "@/components/ui/Filigrane";

/** Une pastille de l'en-tête de l'agence : 36 px, texte 15, sur `ctl`. */
export const PASTILLE_AGENCE = "inline-flex h-9 items-center rounded-full bg-ctl px-4 text-[15px] text-encre";

// Le dernier appel, sa date seule (« 20 oct. ») : son « quoi » pouvait être une priorité du CRM (« Élevée · 20/10 »).
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateLisible = (q) => { const m = /^(\d{1,2})\/(\d{1,2})/.exec(String(q || "")); return m ? `${Number(m[1])} ${MOIS_COURTS[Number(m[2]) - 1] || ""}`.trim() : q || null; };

/**
 * L'en-tête de l'agence (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) : une carte du
 * design system, alignée à gauche. En petit « Agence 34 sur 207 · Toulon », le nom en DM Sans 46 et ses liens, les
 * le standard à leur droite, les pastilles (collaborateurs, état ou dernier appel) ; à droite les actions en ronds. Le rang en
 * filigrane de 190 px. `rang` : { n, total } (null pour une relance). `actions` remplace les ronds (pendant l'appel),
 * `pastillesEnPlus` s'ajoute devant les pastilles (la personne en ligne, la durée).
 */
// `onFermer` : la croix en haut à droite pendant l'appel (4 déc. 2026, Jules : « comme avant ») : l'appel s'annule, rien
// n'est noté, on revient à la carte d'avant l'appel.
// `compacte` (19 déc. 2026, page Relances, Jules : « la carte est trop haute, un peu trop grosse ») : moins de marge, le nom
// à 34 px, et pas de ligne vide sous le nom quand il n'y a pas de standard.
export function EnteteAgence({ a, standard = null, nbContacts = 0, rang = null, sur = null, actions, pastillesEnPlus = null, pastillesFin = null, dernierAppel = undefined, sansPastilles = false, alertes = [], onFermer = null, compacte = false }) {
  const [nomAgence, ...activite] = String(nomLisible(a.nom) || "").split(/\s+-\s+/);
  // Une relance porte le nom de l'agent qu'on appelle, pas celui de son agence (11 déc. 2026, Jules : « j'ai cliqué sur
  // François et la carte titre c'est son agence ; on appelle des agents ») ; l'agence passe dans la ligne du haut.
  const nom = nomLisible(a.titre) || nomAgence;
  const agenceEnPlus = a.titre && nomLisible(a.titre) !== nomAgence ? nomAgence : null;
  // Le niveau d'une relance en filigrane, à la place du rang (11 déc. 2026, Jules : « remplace le chiffre derrière dans la
  // carte par A, B ou C »).
  const niveau = ["A", "B", "C"].includes(a.niveau || a.relance?.niveau) ? (a.niveau || a.relance?.niveau) : null;
  const ville = a.ville || String(a.lieu || "").split(" · ")[0] || null;
  // L'état, sauf « Déjà en contact » (1er déc. 2026, Jules : « enlève le truc Déjà en contact »).
  const etat0 = a.statut?.libelle || a.badge || null;
  const etat = /^d[ée]j[àa] en contact$/i.test(String(etat0 || "")) ? null : etat0;
  const dernier = (a.historique_detail || [])[0];
  const quand = dernierAppel !== undefined ? dernierAppel : dernier ? `Appelée le ${dateLisible(dernier.quand) || "?"}` : null;
  // Les pastilles sur une ligne (4 déc. 2026, Jules) : les collaborateurs, l'état (à défaut, le dernier appel) ; la spécialité passe dans la ligne du haut (« Agence 18 sur 98 · Rennes · Immobilier d'entreprise »).
  const pastilles = [nbContacts ? `${nbContacts} collaborateur${nbContacts > 1 ? "s" : ""}` : null, etat || quand].filter(Boolean);
  const specialite = activite.join(" - ") || null;
  const ligneHaut = [sur || (rang ? `Agence ${rang.n} sur ${rang.total}` : null), sur ? null : ville, sur ? null : specialite, agenceEnPlus].filter(Boolean).join(" · ");
  return (
    <section aria-label="Agence en cours" className={`k-entree relative z-[5] flex flex-wrap items-center justify-between rounded-carte border border-card-border bg-panel max-md:px-5 max-md:py-6 ${compacte ? "gap-5 px-7 py-[22px]" : "gap-7 px-8 py-[34px]"}`}>
      {onFermer && (
        <button type="button" onClick={onFermer} aria-label="Annuler l'appel" title="Annuler : rien n'est noté, retour à la carte"
          className="absolute right-4 top-4 z-[2] grid h-9 w-9 place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <X className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
      )}
      <div className="relative z-[1] min-w-0 flex-1">
        {ligneHaut && <div className="text-[14px] text-ardoise">{ligneHaut}</div>}
        <div className={`flex flex-wrap items-center gap-3.5 ${compacte ? "mt-1" : "mt-2"}`}>
          <h2 className={`m-0 min-w-0 break-words font-titre font-medium tracking-[-0.03em] text-encre max-md:text-[28px] max-md:leading-[34px] ${compacte ? "text-[34px] leading-[40px]" : "text-[46px] leading-[52px]"}`}>{nom}</h2>
          {/* Le standard en simple texte, à droite des icônes et à leur taille (6 déc. 2026, Jules : « pas dans une
              pastille ; un chiffre normal, à droite du lien et du bâtiment ») ; les autres pastilles prennent sa place. Toujours
              sous le nom (7 déc. 2026) : ouvrir ou fermer la colonne de droite ne le fait pas sauter de ligne. */}
          {(!compacte || standard) && <span className="flex flex-none items-center gap-2.5 md:basis-full">
            <LiensAgence a={a} />
            {standard && <span title="Le standard de l'agence" className="select-all whitespace-nowrap font-titre text-[20px] leading-8 tabular-nums text-encre">{standard}</span>}
          </span>}
        </div>
        <div className={`flex flex-wrap gap-2 whitespace-nowrap empty:hidden ${compacte ? "mt-2.5" : "mt-3.5"}`}>
          {pastillesEnPlus}
          {!sansPastilles && pastilles.map((p) => <span key={p} className={PASTILLE_AGENCE}>{p}</span>)}
          {pastillesFin}
        </div>
        {alertes.length > 0 && <div className="mt-3 flex flex-col gap-1">{alertes.map((t) => <span key={t} className="text-[14px] leading-5 text-ambre">{t}</span>)}</div>}
      </div>
      {/* Le rang en filigrane à 40 % de la carte, comme la maquette (4 déc. 2026, Jules : « remets le chiffre comme avant ») ;
          seul lui est rogné par la carte, le menu « Plus » peut en sortir. */}
      {/* Toute la hauteur de la carte (6 déc. 2026, Jules : « le chiffre prend toute la hauteur de sa carte ») : la carte
          est un conteneur, le corps fait 143 % de sa hauteur et l'interligne 0,7 (la hauteur d'un chiffre en DM Sans), si
          bien que le chiffre va du haut au bas de la carte. */}
      {(niveau || rang) && <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-carte max-md:hidden" style={{ containerType: "size" }}><Filigrane className={compacte ? "left-1/2 top-0 -translate-x-1/2" : "left-[40%] top-0"} style={{ fontSize: "143cqh", lineHeight: 0.7 }}>{niveau || rang.filigrane || rang.n}</Filigrane></span>}
      <div className="relative z-[1] flex flex-wrap items-end gap-2.5 max-md:w-full max-md:flex-nowrap max-md:justify-between max-md:gap-0">{actions}</div>
    </section>
  );
}

/**
 * La colonne de droite s'ouvre et se ferme (7 déc. 2026, Jules : « qu'on puisse ouvrir et fermer la partie de droite ») :
 * le rond de l'en-tête de la page (#prospection-droite), là seulement tant qu'il y a une colonne à fermer. Fermée, la
 * carte principale, le résumé et les collaborateurs prennent sa place ; le choix est gardé dans le navigateur et vaut
 * aussi pour Relances. Sous xl la colonne est sous le corps : elle reste ouverte et le rond n'est pas montré.
 */
const CLE_DROITE = "prospection.droite-fermee";
function BoutonDroite({ ferme, onBasculer }) {
  const [place, setPlace] = useState(null);
  useEffect(() => { setPlace(document.getElementById("prospection-droite")); }, []);
  const mot = ferme ? "Ouvrir la colonne de droite" : "Fermer la colonne de droite";
  return place && createPortal(
    <button type="button" onClick={onBasculer} aria-expanded={!ferme} aria-label={mot} title={mot} className={`k-btn k-btn--verre k-btn--rond relative flex-none max-xl:!hidden ${ferme ? "text-ardoise" : "text-encre"}`}>
      <PanelRight className="h-[18px] w-[18px]" strokeWidth={1.7} />
    </button>, place);
}
// Le contenu garde ses 340 px pendant que la colonne se ferme : il glisse et s'efface, sans se resserrer.
const GRILLE_DROITE = "grid items-stretch xl:overflow-x-clip xl:transition-[grid-template-columns,column-gap] xl:duration-500 xl:[transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
const colonnes = (ferme) => (ferme ? "gap-x-5 xl:gap-x-0 xl:grid-cols-[minmax(0,1fr)_0px]" : "gap-x-5 xl:grid-cols-[minmax(0,1fr)_340px]");
const voletDroit = (ferme) => `flex min-w-0 flex-col xl:w-[340px] xl:transition-[opacity,visibility] xl:duration-300 ${ferme ? "xl:invisible xl:opacity-0" : ""}`;

/**
 * L'agence avant l'appel : l'en-tête (EnteteAgence) et ses actions en ronds (Appeler, Passer, Absent, Historique pour
 * une relance, Plus avec Message laissé et Supprimer), puis le corps de la carte (résumé IA et collaborateurs). À
 * droite (`droite`), « À suivre » ou « Relances », en colonne de 340 px.
 */
function EnteteEtCorps({ a, contacts, standard, choisi, onChoisir, histo, essai, onMicro, onPasser, passerEnCours, onSupprimer, onSansConversation, occupe, siteLe, onSupprimerRelance = null, onFait = null, droite = null, rang = null }) {
  const [plus, setPlus] = useState(false);
  const [ferme, setFerme] = useState(() => !!lireLocal(CLE_DROITE));
  const bouton = <BoutonDroite ferme={ferme} onBasculer={() => { poserLocal(CLE_DROITE, ferme ? null : true); setFerme(!ferme); }} />;
  // Une relance (maquette Klocka-page-relances, 4 déc. 2026) : Appeler, Fait, Passer, Plus ; l'historique passe à droite,
  // sous les relances restantes, et « Pas de réponse » dans Plus.
  const relance = !!a.relance;
  useEffect(() => { setPlus(false); }, [a.id]);
  const choixPlus = [
    relance && onSansConversation ? ["Pas de réponse", () => onSansConversation("pas_de_reponse")] : null,
    onSansConversation ? ["Message laissé", () => onSansConversation("repondeur")] : null,
    onSupprimerRelance ? ["Supprimer la relance", onSupprimerRelance, true] : !essai && onSupprimer ? ["Supprimer", onSupprimer, true] : null,
  ].filter(Boolean);
  const actions = (
    <>
      <ActionRonde icone={Phone} mot="Appeler" accent onClick={onMicro} titre={essai ? "Simuler l'appel" : "Composez le numéro sur votre téléphone : l'écoute démarre"} />
      {relance && onFait && <ActionRonde icone={Check} mot="Fait" onClick={onFait} disabled={occupe} titre="Faite autrement qu'au téléphone : elle compte, la suivante s'ouvre" />}
      {/* Dans la file de Relances, Passer demande pourquoi (19 déc. 2026, Jules : déjà envoyé, pas maintenant, mauvais agent). */}
      {relance && droite?.passer
        ? <BoutonPasser onChoisir={droite.passer} disabled={passerEnCours} />
        : <ActionRonde icone={ArrowRight} mot="Passer" onClick={() => onPasser("plus_tard")} disabled={passerEnCours} titre={relance ? "La relance suivante" : "L'agence suivante ; celle-ci revient demain"} />}
      {!relance && onSansConversation && <ActionRonde icone={PhoneMissed} mot="Absent" titre="Pas de réponse : il n'a pas décroché" onClick={() => onSansConversation("pas_de_reponse")} disabled={occupe} />}
      {choixPlus.length > 0 && (
        <div className="relative">
          <ActionRonde icone={MoreHorizontal} mot="Plus" onClick={() => setPlus((v) => !v)} pressed={plus} />
          {plus && <MenuPlus choix={choixPlus} onFermer={() => setPlus(false)} />}
        </div>
      )}
    </>
  );
  // Une relance : « Relance 1 sur 4 · Toulon » en haut, le standard puis le motif en pastilles.
  const surRelance = relance ? [rang ? `Relance ${rang.n} sur ${rang.total}` : "Relance", a.ville || String(a.lieu || "").split(" · ")[0] || null].filter(Boolean).join(" · ") : null;
  const motif = relance ? a.relance?.motif?.libelle || null : null;
  const entete = <EnteteAgence a={a} standard={standard} nbContacts={contacts.length} rang={rang} sur={surRelance} actions={actions} compacte={!!droite?.compacte}
    sansPastilles={relance} pastillesFin={motif ? <span className={PASTILLE_AGENCE}>{motif}</span> : null} />;
  // Le corps prend toute la hauteur qui reste : le bas de Résumé et de Collaborateurs tombe sur celui de Relances du jour.
  const corps = (
    <div className="flex flex-auto flex-col gap-4">
      <CorpsAgence a={a} contacts={contacts} standard={standard} choisi={choisi} onChoisir={onChoisir} histo={histo} essai={essai} occupe={occupe} siteLe={siteLe} sansLiens historiqueACote={droite?.historiqueACote || null} historiqueDansResume={droite?.historiqueDansResume || null} />
    </div>
  );
  if (!droite || droite.historiqueACote) return <div className="flex flex-col gap-8">{entete}{corps}</div>;
  // Hors relances (7 déc. 2026, Jules : « une colonne », deux listes) : la colonne a la hauteur de la carte principale et du
  // corps réunis, jamais l'inverse (elle est hors du flux) ; sous xl, elle passe après le corps.
  if (droite.seule) {
    return (
      <div className={`${GRILLE_DROITE} gap-y-8 ${colonnes(ferme)}`}>
        {bouton}
        <div className="flex min-w-0 flex-col gap-8">{entete}{corps}</div>
        <aside className={`relative ${voletDroit(ferme)}`}>{droite.seule}</aside>
      </div>
    );
  }
  // Deux colonnes (maquette du 4 déc. 2026) : à gauche l'en-tête puis le corps, à droite « Ensuite » puis « Relances du
  // jour », 340 px ; sous xl, la colonne de droite passe après le corps.
  return (
    <div className={`${GRILLE_DROITE} gap-y-5 ${colonnes(ferme)}`}>
      {bouton}
      <div className="flex min-w-0 flex-col gap-8">{entete}{corps}</div>
      <aside className={`gap-8 ${voletDroit(ferme)}`}>
        {droite.haut}
        {droite.bas && <div className="flex flex-auto flex-col">{droite.bas}</div>}
      </aside>
    </div>
  );
}

/**
 * Pendant l'appel (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection, seconde image) : le même
 * en-tête, la personne en ligne et la durée en pastilles, les actions Raccrocher, Calculatrice, Plan et Plus (Annuler
 * l'appel, Pas de réponse, Message laissé) ; dessous la transcription en direct, en grand ; à droite les notes, puis
 * Historique ou Ensuite. La calculatrice et le plan s'ouvrent comme avant, d'eux-mêmes ou d'un clic.
 */
// `apres` (4 déc. 2026, Jules : « pas d'historique dans la prospection, on n'a pas encore échangé avec eux ») : sous les
// notes, Ensuite seul (les relances du jour restent sur la carte d'avant l'appel) ; une relance garde son historique.
function AppelEnCours({ a, rang = null, relances = false, courante = null, apres = null, personne = null, duree = 0, onRaccrocher, onAnnuler, onPasDeReponse, onMessageLaisse, onIssue = null, occupe = false, transcription, mots = 0, enregistrement, notes, setNotes, outils, agences = [] }) {
  const [plus, setPlus] = useState(false);
  const [vue, setVue] = useState("historique");
  const standard = (a.contacts || []).find((x) => x.standard)?.telephone || a.telephone;
  const nbContacts = (a.contacts || []).filter((x) => !x.standard).length;
  const minutes = `${Math.floor((duree || 0) / 60)}:${String((duree || 0) % 60).padStart(2, "0")}`;
  const tete = personne?.photo ? <img src={personne.photo} alt="" className="h-full w-full object-cover object-[50%_18%]" /> : initiales(nomPropre(personne?.nom));
  const pastilles = (
    <>
      {personne?.nom && (
        <span className={`${PASTILLE_AGENCE} gap-2 !pl-1`}>
          <span className="grid h-7 w-7 flex-none place-items-center overflow-hidden rounded-full bg-ctl text-[11px] text-craie">{tete}</span>
          {nomPropre(personne.nom)}
        </span>
      )}
      <span className={PASTILLE_AGENCE} aria-label="Durée de l'appel"><span className="mr-1.5 text-ardoise">Durée</span><span className="font-titre tabular-nums">{minutes}</span></span>
    </>
  );
  // « Plus » : l'issue de l'appel (capture de Jules, 4 déc. 2026), puis Annuler l'appel à part.
  const choixPlus = [
    onPasDeReponse ? ["Pas de réponse", onPasDeReponse] : null,
    onMessageLaisse ? ["Répondeur", onMessageLaisse] : null,
    onIssue ? ["À rappeler", () => onIssue("a_rappeler")] : null,
    onIssue ? ["Mauvais numéro", () => onIssue("invalide")] : null,
  ].filter(Boolean);
  const actions = (
    <>
      <ActionRonde icone={PhoneOff} mot="Raccrocher" accent onClick={onRaccrocher} disabled={occupe} />
      {outils}
      {choixPlus.length > 0 && (
        <div className="relative">
          <ActionRonde icone={MoreHorizontal} mot="Plus" onClick={() => setPlus((v) => !v)} pressed={plus} disabled={occupe} />
          {plus && <MenuPlus titre="Issue de l'appel" choix={choixPlus} onFermer={() => setPlus(false)} />}
        </div>
      )}
    </>
  );
  const histo = a.relance?.historique?.length ? a.relance.historique.map((h) => ({ quand: h.le ? jourCourt(h.le) : h.quand, qui: h.par, quoi: h.type, resume: h.texte })) : (a.historique_detail || []);
  const suivantes = relances ? [] : agences.slice(1, 6);
  // La mise en page de la carte d'avant l'appel (4 déc. 2026, Jules, sur sa capture) : à gauche la carte titre puis la
  // transcription ; à droite les Notes puis Ensuite. Ensuite garde sa taille (comme avant l'appel) et les Notes prennent
  // seulement l'espace qui reste (même soir : « c'est la note qui comble, pour que tout soit aligné en bas »).
  return (
    <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-8">
        <EnteteAgence a={a} standard={standard} nbContacts={nbContacts} rang={rang} sansPastilles pastillesEnPlus={pastilles} actions={actions} onFermer={onAnnuler}
          sur={relances ? [rang ? `Relance ${rang.n} sur ${rang.total}` : "Relance", a.ville || String(a.lieu || "").split(" · ")[0] || null].filter(Boolean).join(" · ") : null} alertes={[a.raison, a.reseau].filter(Boolean)} />
        <section className="flex min-w-0 flex-auto flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h3 className="k-section-titre">Transcription en direct</h3>
            <span className="k-section-info tabular-nums">{mots} mot{mots > 1 ? "s" : ""} transcrit{mots > 1 ? "s" : ""}{enregistrement ? ` · ${enregistrement}` : ""}</span>
          </div>
          <div className="flex min-h-[420px] flex-auto flex-col rounded-carte border border-card-border bg-panel px-7 pb-5 pt-6 max-md:px-5">{transcription}</div>
        </section>
      </div>
      <aside className="flex min-w-0 flex-col gap-8">
        <section className="flex min-h-0 flex-auto flex-col gap-3">
          <h3 className="k-section-titre px-1">Notes</h3>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Notes de l'appel"
            placeholder="Email, numéro, nom, date : elles passent avant la transcription"
            className="min-h-[140px] w-full flex-auto resize-none rounded-carte border border-card-border bg-panel px-[22px] py-[18px] text-[15px] leading-[22px] text-encre outline-none transition-colors placeholder:text-ardoise focus:border-bord-vif max-md:text-[16px]" />
        </section>
          {/* Une relance (maquette Klocka-page-relances, 4 déc. 2026, Jules : « à droite de Ensuite, un toggle pour voir
              l'historique ; on arrive dans l'appel sur Historique ») : Historique ou Ensuite (les relances restantes). */}
          {relances && <section className="flex flex-col gap-3">
            <div className="k-seg self-start" role="group" aria-label="Historique ou À suivre">
              <button type="button" aria-pressed={vue === "historique"} onClick={() => setVue("historique")}>Historique</button>
              <button type="button" aria-pressed={vue === "ensuite"} onClick={() => setVue("ensuite")}>À suivre</button>
            </div>
            {vue === "historique"
              ? <div className="flex h-[270px] flex-col"><HistoriqueRelance lignes={lignesHisto(a)} sansTitre /></div>
              : <RelancesRestantes courante={courante} sansTitre enAppel />}
          </section>}
          {!relances && (apres || <section className="flex flex-col gap-3">
            <div className="k-seg self-start" role="group" aria-label="Historique ou À suivre">
              <button type="button" aria-pressed={vue === "historique"} onClick={() => setVue("historique")}>Historique</button>
              <button type="button" aria-pressed={vue === "ensuite"} onClick={() => setVue("ensuite")}>À suivre<span className="k-seg-compte">{Math.max(0, agences.length - 1)}</span></button>
            </div>
            <div className="overflow-hidden rounded-carte border border-card-border bg-panel">
              {vue === "ensuite" && !relances ? (
                suivantes.length ? suivantes.map((x, k) => (
                  <div key={x.id} className={`flex items-center gap-3 px-[22px] py-3.5 ${k ? "border-t border-divider" : ""}`}>
                    <span className="w-[22px] flex-none font-titre text-[13px] tabular-nums text-ardoise">{rang ? rang.n + k + 1 : k + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] leading-5 text-encre">{x.nom}</span>
                      <span className="block truncate text-[13px] leading-[18px] text-ardoise">{x.ville || String(x.lieu || "").split(" · ")[0] || ""}</span>
                    </span>
                  </div>
                )) : <p className="m-0 px-[22px] py-4 text-[14px] text-ardoise">Plus personne après celle-ci.</p>
              ) : histo.length ? (
                <ol className="m-0 list-none p-0">
                  {histo.map((h, k) => (
                    <li key={k} className={`flex flex-col gap-0.5 px-[22px] py-3.5 ${k ? "border-t border-divider" : ""}`}>
                      <span className="text-[13px] text-ardoise">{[dateLisible(h.quand), h.qui, h.quoi].filter(Boolean).join(" · ")}</span>
                      {h.resume && <span className="text-[14px] leading-5 text-encre [text-wrap:pretty]">{h.resume}</span>}
                    </li>
                  ))}
                </ol>
              ) : <p className="m-0 px-[22px] py-4 text-[14px] text-ardoise">Premier appel : rien de noté avant.</p>}
            </div>
          </section>)}
      </aside>
    </div>
  );
}

/** Le menu « Plus » sous son rond : une carte pleine, les choix en lignes, Supprimer en `alerte`. */
// `titre` : une petite étiquette grise en tête (« Issue de l'appel ») ; un choix `separe` passe sous un trait.
export function MenuPlus({ choix, onFermer, titre = null }) {
  return (
    <div role="menu" aria-label={titre || "Plus"} className="absolute right-0 top-[84px] z-30 flex min-w-[220px] flex-col rounded-[18px] border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0">
      {titre && <span className="px-3 pb-1 pt-2 text-[12px] text-ardoise">{titre}</span>}
      {choix.map(([mot, faire, rouge, separe]) => (
        <button key={mot} type="button" role="menuitem" onClick={() => { onFermer(); faire(); }}
          className={`rounded-[12px] px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-ctl ${rouge ? "text-alerte" : separe ? "text-ardoise" : "text-encre"} ${separe ? "mt-1 rounded-t-none border-t border-divider pt-3" : ""}`} style={{ background: "transparent" }}>
          {mot}
        </button>
      ))}
    </div>
  );
}

/** Les liens d'une agence (son site, son LinkedIn) en petites icônes rondes, comme dans le corps de la carte. */
export function LiensAgence({ a, avecMots = false }) {
  // La fiche entreprise (4 déc. 2026, maquette Klocka-page-prospection : l'icône bâtiment à côté du lien du site) :
  // l'Annuaire des entreprises par le SIREN s'il est connu, sinon la recherche sur le nom et la ville.
  const siren = String(a?.siren || a?.siret || "").replace(/\D/g, "").slice(0, 9);
  const ville = a?.ville || String(a?.lieu || "").split(" · ")[0] || "";
  const fiche = siren.length === 9 ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}`
    : a?.nom ? `https://annuaire-entreprises.data.gouv.fr/rechercher?terme=${encodeURIComponent([nomLisible(a.nom), ville].filter(Boolean).join(" "))}` : null;
  const liens = [[lienWeb(a?.site), "Site de l'agence", Link2, "Site"], [fiche, "Fiche entreprise", Building2, "Fiche"], [lienWeb(a?.linkedin), "LinkedIn de l'agence", Briefcase, "LinkedIn"]].filter(([u]) => u);
  if (!liens.length) return null;
  // `avecMots` : l'icône et son mot (« Site », « LinkedIn »), pour qu'on sache à quoi elles servent (1er déc. 2026, Jules).
  return (
    <span className="flex flex-none items-center gap-1.5">
      {liens.map(([u, titre, Icone, mot]) => (
        <a key={titre} href={u} target="_blank" rel="noreferrer" title={titre} aria-label={titre}
          className={avecMots ? "inline-flex h-8 items-center gap-1.5 rounded-full bg-relief px-3 text-[13px] text-craie transition-colors hover:text-encre" : "grid h-8 w-8 place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre"}>
          <Icone className={avecMots ? "h-4 w-4" : "h-5 w-5"} strokeWidth={1.7} />{avecMots && mot}
        </a>
      ))}
    </span>
  );
}

/**
 * Le corps de la carte d'une agence : à gauche le résumé IA, les faits et les liens ; à droite le tableau des
 * collaborateurs, chacun ouvrable avec ses biens. Sorti de la carte d'avant l'appel le 1er déc. 2026 pour servir aussi
 * à la planche de la nouvelle page Prospection (Jules : « résumé IA et collaborateurs dans la même carte, présentés
 * comme dans la prospection actuellement »).
 */
export function CorpsAgence({ a, contacts, standard = null, choisi = null, onChoisir = () => {}, histo = [], essai = false, onSansConversation = null, occupe = false, siteLe = null, sansLiens = false, resumeRemplace = null, historiqueACote = null, historiqueDansResume = null }) {
  const resume = useQuery({
    // Relu quand le site de l'agence vient d'être lu : le résumé dit alors ses villes, sa taille, ses offres.
    ...requeteResume(a.id, siteLe),
    enabled: !!a.id, staleTime: 10 * 60000, retry: false,
    // Le résumé reste affiché pendant qu'il se refait (17 nov. 2026, Jules : « il disparaît et réapparaît ») : quand le
    // site vient d'être lu, la clé change ; l'ancien texte reste jusqu'au nouveau, jamais celui d'une autre agence.
    placeholderData: (avant, q) => (q?.queryKey?.[2] === a.id ? avant : undefined),
  });
  // Les biens de chacun, lus dans la Mémoire (25 nov. 2026) ; sans réponse, la carte reste telle quelle.
  const personnes = contacts.filter((x) => !x.standard).map((x) => ({ id: x.id, nom: x.nom, email: x.email || null, email_deduit: x.email_deduit || null, telephone: x.telephone || null }));
  const biens = useQuery({
    queryKey: ["mode-appel-biens", a.id, personnes.map((x) => `${x.id}:${x.nom}:${x.email || x.email_deduit || ""}`).join("|")],
    queryFn: () => base44.request("POST", `/api/prospection/mode-appel/agences/${encodeURIComponent(a.id)}/biens`, { body: { contacts: personnes } }),
    enabled: !!a.id && !essai, staleTime: 5 * 60000, retry: false,
  });
  const [autresOuverts, setAutresOuverts] = useState(false);
  const autresBiens = biens.data?.agence || [];
  const contactsTries = [...contacts.filter(estDirigeant), ...contacts.filter((x) => !estDirigeant(x))];
  const dernier = histo[0];
  // La personne ouverte en grand : aucune à l'arrivée sur l'agence.
  const [ouvertId, setOuvertId] = useState(null);
  useEffect(() => { setOuvertId(null); setAutresOuverts(false); }, [a.id]);
  const liens = [[lienWeb(a.site), "Site de l'agence", Link2], [lienWeb(a.linkedin), "LinkedIn de l'agence", Briefcase]].filter(([u]) => u);
  // Le dernier appel, sa date seule (« 20 oct. ») : son « quoi » pouvait être une priorité du CRM (« Élevée · 20/10 ») ;
  // plus de Création ni d'Effectif, inutiles pendant un appel et contredits par le nombre de collaborateurs (1er déc. 2026, Jules).
  const faits = [
    ["Dernier appel", dernier ? dateLisible(dernier.quand) || "Date inconnue" : "Jamais appelée"],
  ].filter(([, v]) => v);
  // La nouvelle page (Prospection et Relances, 1er déc. 2026, maquette de Jules) : deux cartes côte à côte, leur titre
  // au-dessus. À gauche « Pour reprendre » (une relance) et « Résumé », sur le fond pervenche du résumé de la fiche, le
  // standard et le dernier appel en pied ; à droite « Collaborateurs », sans ligne d'en-tête. `sansLiens` la désigne.
  if (sansLiens) {
    // Refonte « tableau de bord » (4 déc. 2026, maquette Klocka-page-prospection) : « Résumé IA » (35 %) et
    // « Collaborateurs » (65 %), deux cartes du design system, leur titre au-dessus ; le résumé prend la hauteur des
    // collaborateurs et défile dedans. Les pastilles et le dernier appel sont passés dans l'en-tête.
    // La page Relances (11 déc. 2026, Jules : « le résumé IA et l'historique sur la même ligne, sous la carte du titre ») :
    // `historiqueACote` pose l'historique à côté du résumé, et les collaborateurs passent dessous.
    const collaborateurs = (
        <section className="flex min-w-0 flex-[65_1_0] flex-col gap-3 max-md:min-w-full md:min-w-[440px]">
          <div className="flex items-baseline justify-between px-1">
            <h3 className="k-section-titre m-0">Collaborateurs</h3>
            {contacts.length > 0 && <span className="k-section-info tabular-nums">{contacts.length} {contacts.length > 1 ? "personnes" : "personne"}</span>}
          </div>
          {/* Sans carte ni contour (6 déc. 2026, Jules : « enlève complètement l'outline, un tableau exactement comme
              l'analyse du bail ») : le tableau posé sur la page. */}
          <div className="min-h-0 flex-auto overflow-y-auto pb-1 lg:max-h-[520px] [scrollbar-width:none]">
            {/* L'en-tête des colonnes, comme les tableaux du dossier (6 déc. 2026, Jules). */}
            {contacts.length > 0 && (
              <div className={`grid ${COLONNES_COLLABORATEURS} items-center gap-5 px-3 py-2.5 text-[15px] text-ardoise max-md:px-2`}>
                {/* « Nom », sur les noms et pas sur les têtes (6 déc. 2026, Jules) : la tête (32 px) et son écart (14 px). */}
                <span className="pl-[46px]">Nom</span><span className="max-md:hidden">Mail</span><span className="max-md:hidden">Ligne directe</span><span />
              </div>
            )}
            {contactsTries.map((x, i) => <LigneCollaborateur key={x.id} x={x} rang={i} premier={false} dirigeant={estDirigeant(x)} actif={choisi?.id === x.id} ouvert={ouvertId === x.id} standard={standard} agence={a.nom} agenceId={essai ? null : a.id} biens={biens.data?.par_contact?.[x.id] || null}
              onClic={() => { if (choisi?.id === x.id) setOuvertId((o) => (o === x.id ? null : x.id)); else { onChoisir(x.id); setOuvertId(x.id); } }} />)}
            {autresBiens.length > 0 && (
              <div className="border-t border-trait">
                <button type="button" onClick={() => setAutresOuverts((o) => !o)} aria-expanded={autresOuverts}
                  className="flex w-full items-center justify-between gap-3 px-3 py-3.5 text-left text-[14px] text-ardoise transition-colors hover:bg-encre/[0.03] hover:text-encre" style={{ background: "transparent" }}>
                  <span>Autres biens de l'agence, sans agent connu · <span className="tabular-nums">{autresBiens.length}</span></span>
                  <ChevronDown className={`h-4 w-4 flex-none transition-transform ${autresOuverts ? "rotate-180" : ""}`} strokeWidth={1.8} />
                </button>
                {autresOuverts && <div className="px-3 pb-3"><ListeBiens biens={autresBiens} /></div>}
              </div>
            )}
            {/* Personne de connu : la phrase au milieu de la carte (4 déc. 2026, Jules). */}
            {!contacts.length && (
              <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-1.5 px-8 text-center">
                <span className="font-titre text-[19px] font-medium leading-6 text-encre">Personne de connu</span>
                <span className="max-w-[340px] text-[14px] leading-5 text-ardoise">Demandez le responsable commerce au standard.</span>
              </div>
            )}
          </div>
        </section>
    );
    if (historiqueACote) {
      return (
        <div className="flex flex-auto flex-col gap-6">
          <div className="flex flex-wrap items-stretch gap-4">
            <ResumeEtReprise a={a} resume={resume} />
            {/* Le résumé et l'historique à la même largeur (11 déc. 2026, Jules : « historique beaucoup trop large »). */}
            <div className="flex min-w-0 flex-[35_1_0] flex-col max-md:min-w-full md:min-w-[250px]">{historiqueACote}</div>
          </div>
          {collaborateurs}
        </div>
      );
    }
    return (
      <div className="flex flex-auto flex-wrap items-stretch gap-4">
        <ResumeEtReprise a={a} resume={resume} historique={historiqueDansResume} />
        {collaborateurs}
      </div>
    );
  }
  return (
    <>
        {/* Un filet en fond, pas en bordure : la grille de points efface les bordures horizontales (index.css). */}
        <div aria-hidden className="h-px bg-trait" />
        {/* Toujours la même hauteur (17 nov. 2026, Jules) : 400 px sur ordinateur, chaque colonne défile si elle déborde. */}
        <div className="grid min-h-[360px] md:h-[400px] md:min-h-0 md:grid-cols-[380px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
          <div className="flex flex-col justify-between gap-6 px-5 py-5 max-md:px-4 md:overflow-y-auto md:border-r md:border-trait">
            {/* `resumeRemplace` : le résumé d'une relance à la place de celui de l'agence (1er déc. 2026). */}
            {resumeRemplace || (!resume.isError ? (
              <div className="flex flex-col gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] text-menthe"><Sparkles className="h-3.5 w-3.5" strokeWidth={1.8} />Résumé de Klock</span>
                {resume.isLoading ? (
                  <div aria-label="Résumé en cours" className="flex flex-col gap-2 pt-1">
                    <span className="h-3 w-[92%] animate-pulse rounded-full bg-rail-actif" />
                    <span className="h-3 w-[80%] animate-pulse rounded-full bg-rail-actif" />
                    <span className="h-3 w-[60%] animate-pulse rounded-full bg-rail-actif" />
                  </div>
                ) : <p className="m-0 text-[15px] leading-[1.6] text-encre [text-wrap:pretty]">{resume.data?.texte}</p>}
              </div>
            ) : <span />)}
            <div className="flex flex-col gap-3">
              {faits.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[118px_minmax(0,1fr)] items-baseline gap-3 text-[14px]">
                  <span className="text-[13px] text-ardoise">{k}</span>
                  <span className="min-w-0 text-encre">{v}</span>
                </div>
              ))}
              {/* `sansLiens` : les liens sont posés à droite du nom (planche de la nouvelle page, 1er déc. 2026, Jules). */}
            {!sansLiens && !!liens.length && (
                <div className="grid grid-cols-[118px_minmax(0,1fr)] items-center gap-3">
                  <span className="text-[13px] text-ardoise">Liens</span>
                  <span className="flex items-center gap-1">
                    {liens.map(([u, titre, Icone]) => (
                      <a key={titre} href={u} target="_blank" rel="noreferrer" title={titre} aria-label={titre}
                        className="grid h-8 w-8 place-items-center rounded-full text-craie transition-colors hover:bg-relief hover:text-encre">
                        <Icone className="h-4 w-4" strokeWidth={1.8} />
                      </a>
                    ))}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div aria-hidden className="h-px bg-trait md:hidden" />
          <div className="flex min-w-0 flex-col md:min-h-0">
            <div className="flex-1 md:min-h-0 md:overflow-y-auto">
              {/* Le standard une seule fois, en haut, plus sur chaque ligne (1er déc. 2026, Jules : « le même standard répété
                  cinq fois ») ; le gérant à demander en tête ; la colonne Emails seulement si un mail est connu. */}
              <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pb-3 pt-4 text-[13px] text-ardoise max-md:px-4">
                <span>Collaborateurs · {contacts.length}</span>
                {standard && <span className="inline-flex items-center gap-1.5 text-[13.5px] text-encre"><span className="text-ardoise">Standard</span><Phone className="h-3.5 w-3.5" strokeWidth={1.8} /><span className="select-all tabular-nums">{standard}</span></span>}
              </p>
              {contacts.length ? (
                <div role="table" aria-label="Collaborateurs">
                  {contactsTries.map((x, k) => <LigneCollaborateur key={x.id} x={x} rang={k} premier={k === 0} dirigeant={estDirigeant(x)} actif={choisi?.id === x.id} ouvert={ouvertId === x.id} standard={standard} agence={a.nom} agenceId={essai ? null : a.id} biens={biens.data?.par_contact?.[x.id] || null}
                    onClic={() => { if (choisi?.id === x.id) setOuvertId((o) => (o === x.id ? null : x.id)); else { onChoisir(x.id); setOuvertId(x.id); } }} />)}
                </div>
              ) : null}
              {/* Les biens de l'agence qui ne sont à personne de la liste (une annonce au standard, un agent pas encore connu). */}
              {autresBiens.length > 0 && (
                <div className="border-t border-trait">
                  <button type="button" onClick={() => setAutresOuverts((o) => !o)} aria-expanded={autresOuverts}
                    className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-[13.5px] text-craie transition-colors hover:bg-relief/50 hover:text-encre max-md:px-4" style={{ background: "transparent" }}>
                    <span>Autres biens de l'agence, sans agent connu · <span className="tabular-nums">{autresBiens.length}</span></span>
                    <ChevronDown className={`h-4 w-4 flex-none transition-transform ${autresOuverts ? "rotate-180" : ""}`} strokeWidth={1.8} />
                  </button>
                  {autresOuverts && <div className="px-5 pb-3 max-md:px-4"><ListeBiens biens={autresBiens} /></div>}
                </div>
              )}
              {!contacts.length && (
                <p className="m-0 border-t border-trait px-5 py-4 text-[14px] text-ardoise max-md:px-4">
                  Personne de connu : demandez le responsable commerce{standard && <> · <span className="select-all tabular-nums text-encre">{standard}</span></>}
                </p>
              )}
            </div>
            {/* Pas de réponse, aussi avant l'appel (16 nov. 2026, Jules) : on a composé sans lancer l'écoute, personne ou un répondeur. */}
            {onSansConversation && (
              <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-3 max-md:px-4">
                {/* Un seul bouton (24 nov. 2026, Jules) : « Pas de réponse », le triangle ouvre « Message laissé ». */}
                <BoutonPasDeReponse onPasDeReponse={() => onSansConversation("pas_de_reponse")} onMessageLaisse={() => onSansConversation("repondeur")} disabled={occupe} />
              </div>
            )}
          </div>
        </div>
    </>
  );
}

function CarteAvantAppel({ a, contacts, standard = null, choisi, onChoisir, histo, essai, onMicro, onPasser, passerEnCours, onSupprimer = null, onRetour, onSupprimerRelance = null, onFait = null, onSansConversation = null, occupe = false, siteLe = null, droite = null, rang = null }) {
  const bouton = "h-9 max-md:h-10 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre transition-colors hover:border-bord-vif disabled:opacity-50";
  // La nouvelle page Prospection (1er déc. 2026, Jules : sa planche, depuis retirée, « mets ça en place dans la
  // prospection ») : hors relances, l'agence en deux cartes, l'en-tête (le nom au centre, ses liens à droite, ses
  // pastilles, les actions en ronds) puis le corps (résumé IA et collaborateurs). Les relances gardent la carte d'avant.
  // Une relance aussi, depuis le 1er déc. 2026 (Jules : « exactement comme une prospection normale ; juste le résumé
  // change, et une action de plus en haut, Historique ») : Passer mène à la relance suivante, Supprimer est dans Plus.
  if (!onRetour || onSupprimerRelance) {
    return <EnteteEtCorps a={a} contacts={contacts} standard={standard} choisi={choisi} onChoisir={onChoisir} histo={histo} essai={essai}
      onMicro={onMicro} onPasser={onPasser} passerEnCours={passerEnCours} onSupprimer={onSupprimer} onSansConversation={onSansConversation} occupe={occupe} siteLe={siteLe}
      onSupprimerRelance={onSupprimerRelance} onFait={onFait} droite={droite} rang={rang} />;
  }
  return (
    <div className="overflow-hidden k-verre">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-5 max-md:px-4">
        <p className="m-0 min-w-0 break-words text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">{nomLisible(a.nom)}</p>
        <div className="flex flex-none items-center gap-2.5">
          {/* Appeler : composer sur son téléphone, l'écoute part (pas de lien tel:, 7 oct. 2026) ; en essai, l'appel se joue. */}
          <button type="button" onClick={onMicro} title={essai ? "Simuler l'appel" : "Composez le numéro sur votre téléphone : l'écoute démarre"}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-menthe px-5 text-[14.5px] text-sur-menthe transition-colors hover:bg-menthe-survol">
            <Phone className="h-4 w-4" strokeWidth={1.8} />Appeler
          </button>
          {/* Une relance : « Supprimer » à la place de « Retour » (1er déc. 2026, Jules) ; elle sort des relances, la suivante s'ouvre. */}
          {onSupprimerRelance
            ? <button type="button" onClick={onSupprimerRelance} className="h-10 rounded-full border border-bord-doux px-5 text-[14.5px] text-craie transition-colors hover:border-alerte hover:text-alerte" style={{ background: "transparent" }}>Supprimer</button>
            : onRetour
            ? <button type="button" onClick={onRetour} className="h-10 rounded-full border border-bord-doux px-5 text-[14.5px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Retour</button>
            // Passer d'un clic (13 oct. 2026, Jules) : l'agence suivante, sans raison à donner ; celle-ci revient demain.
            : <button type="button" onClick={() => onPasser("plus_tard")} disabled={passerEnCours} className="h-10 rounded-full border border-bord-doux px-5 text-[14.5px] text-craie transition-colors hover:border-bord-vif hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>Passer</button>}
          {!onRetour && !essai && onSupprimer && <button type="button" onClick={onSupprimer} className="h-10 rounded-full border border-bord-doux px-5 text-[14.5px] text-craie transition-colors hover:border-alerte hover:text-alerte" style={{ background: "transparent" }}>Supprimer</button>}
        </div>
      </div>
      <CorpsAgence a={a} contacts={contacts} standard={standard} choisi={choisi} onChoisir={onChoisir} histo={histo} essai={essai} onSansConversation={onSansConversation} occupe={occupe} siteLe={siteLe} />
    </div>
  );
}

/** La carte de réponse à une objection entendue, en pop-up (15 nov. 2026, Jules : « en pop-up, pas au-dessus ») : en bas
 * au centre de l'écran, par-dessus tout, la phrase à dire en grand ; ce qui a été entendu dessous. */
function CarteObjection({ carte, onFermer }) {
  return createPortal(
    <div key={carte.le} role="status" aria-live="assertive"
      className="k-verre fixed bottom-8 left-1/2 z-[70] flex w-[min(680px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2 !rounded-[22px] !border-menthe/50 px-6 py-5 shadow-[0_18px_40px_rgb(0_0_0/0.28)] duration-200 animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-4 md:left-[calc(50%+var(--k-barre-largeur,0px)/2)]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-menthe">{carte.titre}</span>
        <button type="button" onClick={onFermer} aria-label="Fermer la carte" className="grid h-7 w-7 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      <p className="m-0 text-[19px] leading-[1.45] text-encre">« {carte.reponse} »</p>
      {carte.extrait && <p className="m-0 truncate text-[12.5px] text-ardoise">Entendu : « {carte.extrait} »</p>}
    </div>,
    document.body,
  );
}

// Le choix de la ville (15 nov. 2026, Jules : « au lieu de toutes les villes comme ça, juste un menu drop-down ») :
// le nom de la ville ouverte et un chevron ; la liste des villes dessous, Essai en dernier.
function ChoixVille({ villes, valeur, onChoisir, essai, dues = null, nbDues = 0 }) {
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const fermer = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", fermer); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const nom = valeur === essai ? "Essai" : valeur === dues ? "Relances dues" : villes.find((l) => l.id === valeur)?.ville || "Choisir une ville";
  // Les relances dues en premier (15 nov. 2026) : elles n'avaient plus d'entrée depuis le retrait des intercalaires.
  const options = [...(dues ? [[dues, "Relances dues", nbDues]] : []), ...villes.map((l) => [l.id, l.ville]), [essai, "Essai"]];
  return (
    <div ref={ref} className="relative">
      <button type="button" data-pilote="villes" onClick={() => setOuvert((x) => !x)} aria-haspopup="listbox" aria-expanded={ouvert}
        className="inline-flex h-11 items-center gap-2 rounded-full bg-panel pl-4 pr-3.5 text-[15px] text-encre shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px] transition-colors hover:bg-ctl">
        {nom}<ChevronDown className={`h-4 w-4 text-ardoise transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div role="listbox" aria-label="Les villes" className="absolute left-0 top-[calc(100%+6px)] z-30 max-h-[60vh] min-w-[220px] overflow-y-auto rounded-[14px] border border-bord-doux bg-rail p-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.18)] duration-150 animate-in fade-in-0">
          {options.map(([id, mot, n]) => (
            <button key={id} data-liste={id} type="button" role="option" aria-selected={valeur === id} onClick={() => { setOuvert(false); if (valeur !== id) onChoisir(id); }}
              className={`flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left text-[14px] transition-colors hover:bg-relief ${valeur === id ? "text-encre" : "text-craie"} ${id === essai ? "mt-1 border-t border-trait pt-2.5" : ""} ${id === dues ? "mb-1 border-b border-trait pb-2.5" : ""}`} style={{ background: "transparent" }}>
              <span className="truncate">{mot}{n ? <span className="ml-2 tabular-nums text-ambre">{n}</span> : null}</span>
              {valeur === id && <Check className="h-4 w-4 flex-none text-menthe" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// `listeInitiale` : la ville ouverte d'abord (la ville proposée du tableau de bord), sinon la dernière choisie.
// `relancesDues()` : prend la première relance due libre et l'ouvre.
// `aRelancer` : l'onglet « À relancer » à droite des villes (18 nov. 2026, Jules) : { actif, ouvrir(), fermer(), contenu }.
/**
 * « Supprimer ? » (24 nov. 2026, Jules : « un bouton supprimer qui demande pourquoi on supprime ») : le pourquoi est
 * obligatoire, dit en quelques mots ; un genre d'agence (« promoteur », « que de la location saisonnière ») apprend à
 * écarter les autres cartes du même genre, un cas isolé (« numéro faux ») ne vaut que pour celle-ci.
 */
function FenetreSupprimer({ nom, onFermer, onConfirmer }) {
  const [pourquoi, setPourquoi] = useState("");
  // Le pourquoi se dit aussi au micro (24 nov. 2026, Jules) : la dictée s'ajoute à ce qui est déjà tapé.
  const base = useRef("");
  const dictee = useDictee({ onTexte: (t) => setPourquoi(`${base.current}${t}`), onFin: (t) => setPourquoi(`${base.current}${t}`) });
  const micro = () => {
    if (dictee.ecoute) { dictee.arreter(); return; }
    base.current = pourquoi.trim() ? `${pourquoi.trim()} ` : "";
    dictee.demarrer();
  };
  const pret = pourquoi.trim().length > 1 && !dictee.ecoute && !dictee.finalisation;
  return (
    <AlertDialog open onOpenChange={(o) => { if (!o) { if (dictee.ecoute) dictee.arreter(); onFermer(); } }}>
      <AlertDialogContent className="border-bord-vif bg-surface-pleine sm:rounded-bloc">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-encre">Supprimer {nom} ?</AlertDialogTitle>
          <AlertDialogDescription className="text-ardoise">
            Elle sort de la file pour toute l'équipe. Dis pourquoi : si c'est un genre d'agence (promoteur, syndic, que du saisonnier…), les cartes du même genre seront écartées d'office.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex items-start gap-2 rounded-[10px] border border-trait bg-surface px-3 py-2 focus-within:border-menthe">
          <textarea autoFocus value={pourquoi} onChange={(e) => setPourquoi(e.target.value)} rows={2} placeholder={dictee.ecoute ? "Je t'écoute…" : "Pourquoi, en quelques mots, ou dis-le au micro"}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && pret) { e.preventDefault(); onConfirmer(pourquoi); } }}
            className="min-w-0 flex-1 resize-y border-0 bg-transparent py-0.5 text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" style={{ background: "transparent" }} />
          {dictee.supporte && (
            <button type="button" onClick={micro} aria-label={dictee.ecoute ? "Arrêter la dictée" : "Dire pourquoi au micro"} aria-pressed={dictee.ecoute}
              className={`grid h-9 w-9 flex-none place-items-center rounded-full transition-colors ${dictee.ecoute ? "k-anneau text-menthe" : "text-ardoise hover:bg-relief hover:text-encre"}`} style={{ background: "transparent" }}>
              {dictee.finalisation ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-[18px] w-[18px]" strokeWidth={1.8} />}
            </button>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction disabled={!pret} onClick={() => onConfirmer(pourquoi)} className="bg-alerte text-fond hover:bg-alerte/90">Supprimer</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// `restantes` (19 déc. 2026, page Relances) : la colonne de droite n'a plus que cette liste (la file qui mêle appels et
// mails, FileDesRelances) ; l'historique passe dans la carte Résumé IA (Jules : « juste Résumé IA, et on change sur la
// même carte pour voir l'historique ; toutes les relances restantes à droite »).
export default function ModeAppel({ relances = false, relance = null, onSuivante = null, onRetour = null, onSupprimerRelance = null, essaiSeul = false, entete = null, listeInitiale = null, relancesDues = null, onApresAppel = null, aRelancer = null, pageRelances = false, onEcran = null, demarrer = false, restantes = null, onPasserRaison = null }) {
  // `essaiSeul` (page Relances, 8 oct. 2026) : seulement le mode Essai, sans les villes, les relances d'abord.
  const [scenario, setScenario] = useState(null);
  // En essai, écrire pour de vrai dans Monday (8 oct. 2026) : oui par défaut, retenu dans le navigateur.
  const [mondayEssai, setMondayEssaiBrut] = useState(() => lireLocal("klocka.essai.monday") !== false);
  const setMondayEssai = (v) => { setMondayEssaiBrut(v); poserLocal("klocka.essai.monday", v); };
  const queryClient = useQueryClient();
  const [onglet, setOnglet] = useState(null);
  const nbDues = useQuery({ queryKey: ["relances"], queryFn: () => base44.request("GET", "/api/prospection/relances"), enabled: !!relancesDues || !!aRelancer, refetchInterval: 60_000 }).data?.lignes?.length || 0;
  const [sessions, setSessions] = useState({}); // onglet → { id, liste_id, ville, essai, debut }
  const [ecran, setEcran] = useState("fiche");
  // La page Relances retire « À faire » pendant l'appel et la note d'après (11 déc. 2026, Jules).
  const onEcranRef = useRef(onEcran);
  onEcranRef.current = onEcran;
  useEffect(() => { onEcranRef.current?.(ecran); }, [ecran]);
  const [passees, setPassees] = useState(() => new Set());
  const [prise, setPrise] = useState(null); // { agence_id, agent_id }
  const [rappel, setRappel] = useState(null); // l'agence d'un appel entrant, ou d'un appel resté sans issue
  const [secondes, setSecondes] = useState(0);
  const [notes, setNotes] = useState(true);
  const [simule, setSimule] = useState(false);
  const [simulerApres, setSimulerApres] = useState(false);
  const [issue, setIssue] = useState(null);
  const [appel, setAppel] = useState(null);
  const [coches, setCoches] = useState(() => new Set());
  const [mail, setMail] = useState(null);
  const [relanceLe, setRelanceLe] = useState(null);
  const [relance2Le, setRelance2Le] = useState(null);
  const [ligneMonday, setLigneMonday] = useState(null);
  const [note, setNote] = useState("");
  // Les notes tapées pendant l'appel (8 oct. 2026) : email, numéro, nom, date ; elles font foi sur la transcription.
  const [notesAppel, setNotesAppel] = useState("");
  // Qui parle (16 nov. 2026) : le niveau du micro, gardé hors de React (src/lib/qui-parle.js) ; `parle` pour l'écran.
  const voix = useRef({ niveau: 0, qui: null, historique: [], seuil: null, arrivees: [], derniere: null });
  const [parle, setParle] = useState(null);
  const [voixCorrigees, setVoixCorrigees] = useState({});
  // Les étiquettes lues au sens par l'IA (16 nov. 2026, Jules), arrivées après la phrase.
  const [voixIA, setVoixIA] = useState({});
  const nouvellesVoix = () => { voix.current = { niveau: 0, qui: null, historique: [], seuil: null, arrivees: [], derniere: null }; setParle(null); setVoixCorrigees({}); setVoixIA({}); dejaRelu.current = ""; personne.current = { nom: null, par: null, envoi: false }; setPersonneAppel(null); };
  // L'assistant d'après l'appel (9 nov. 2026) : « valide » lui fait lancer le bouton ; `annonce` lui fait dire pourquoi il ne peut pas.
  const [annonce, setAnnonce] = useState(null);
  const [voirTranscription, setVoirTranscription] = useState(false);
  const [lancement, setLancement] = useState(0);
  // La chaîne de raisonnement d'AK pendant la lecture, puis repliée à l'écran d'actions (8 oct. 2026).
  const chaine = useEtapesVives();
  const [etapesFinies, setEtapesFinies] = useState([]);
  const [edits, setEdits] = useState({});
  const [cle, setCle] = useState(null);
  const [recu, setRecu] = useState(null);
  const [annulerDans, setAnnulerDans] = useState(0);
  const [passerOuvert, setPasserOuvert] = useState(false);
  const [message, setMessage] = useState(null);
  const [reserveeJusqu, setReserveeJusqu] = useState(null);
  const [choisi, setChoisi] = useState(null);
  const [horloge, setHorloge] = useState(Date.now());
  const [horsLigne, setHorsLigne] = useState(0);
  const [enCours, setEnCours] = useState(() => lireLocal(CLE_EN_COURS));
  const chrono = useRef(null);
  const rec = useRef(null);
  // La transcription en direct : un morceau toutes les quelques secondes, transcrit à la volée.
  const morceaux = useRef([]); // [{ i, texte: string|null, wav: Blob|null, etat: 'envoi'|'ok'|'echec' }]
  const [direct, setDirect] = useState([]);
  // L'audio entier de l'appel (16 oct. 2026) : les morceaux gardés, recollés au raccrochage pour la part de parole.
  const audios = useRef([]);
  const parole = useRef(new Set());
  const compte = useRef(null);
  const messageT = useRef(null);

  const [fait, setFait] = useState(null); // relances : ce qui vient d'être noté, avant « Relance suivante »
  const listes = useQuery({ queryKey: ["agent-ia-listes"], queryFn: () => base44.request("GET", "/api/prospection/agent-ia/listes"), enabled: !relances && !essaiSeul });
  const villes = relances || essaiSeul ? [] : (listes.data?.listes || []).filter((l) => l.agences > 0);
  const session = onglet ? sessions[onglet] : null;

  const ouvrir = useMutation({
    mutationFn: (k) => (k === ESSAI ? base44.request("POST", `${API}/essai`) : k === RELANCES ? base44.request("POST", "/api/prospection/relances/session") : base44.request("POST", `${API}/sessions`, { body: { liste_id: k } })),
    onSuccess: (r, k) => {
      setSessions((s) => ({ ...s, [k]: { id: r.session.id, liste_id: r.session.liste_id, ville: r.session.ville, essai: !!r.session.essai, debut: r.session.debut } }));
      if (k === ESSAI) queryClient.removeQueries({ queryKey: ["mode-appel-file", r.session.liste_id] });
    },
    onError: (e) => toast.error(e?.message || "Session impossible"),
  });
  const choisir = (k) => {
    arreterTout();
    if (k !== ESSAI && k !== RELANCES && k !== DUES) poserLocal("prospection.ville", k);
    // Les relances dues une après l'autre (16 nov. 2026, Jules) : la première libre s'ouvre, plus de liste.
    if (k === DUES) { relancesDues?.(); return; }
    setOnglet(k); setEcran("fiche"); setPassees(new Set()); setPrise(null); setRappel(null);
    if (!sessions[k] || k === ESSAI) ouvrir.mutate(k);
  };
  useEffect(() => { if (!onglet && essaiSeul) choisir(ESSAI); else if (!onglet && relances) choisir(RELANCES); else if (!onglet && villes.length) { const derniere = lireLocal("prospection.ville"); const voulue = [listeInitiale, derniere].find((id) => id && villes.some((l) => l.id === id)); choisir(voulue || (villes.find((l) => l.source !== "extension") || villes[0]).id); } }, [villes.length]);
  useEffect(() => { const t = setInterval(() => setHorloge(Date.now()), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => () => { clearInterval(chrono.current); clearInterval(compte.current); clearTimeout(messageT.current); rec.current?.flux?.getTracks().forEach((t) => t.stop()); }, []);

  // La file d'une ville part dès qu'on la choisit, en même temps que la session (15 nov. 2026) : elle ne l'attend plus.
  const listeDeLaFile = session?.liste_id || (onglet && ![ESSAI, DUES, RELANCES].includes(onglet) ? onglet : null);
  const file = useQuery(relances
    ? { queryKey: ["relance-fiche", relance?.agence_id], queryFn: () => base44.request("GET", `/api/prospection/relances/fiche?agence=${relance.agence_id}`), enabled: !!session && !!relance?.agence_id }
    : { queryKey: ["mode-appel-file", listeDeLaFile], queryFn: () => base44.request("GET", `${API}/file?liste=${listeDeLaFile}`), enabled: !!listeDeLaFile, staleTime: 30_000 });
  // La page Prospection peut servir : la file de la ville est là, session ouverte (29 déc. 2026).
  usePageUtilisable(!relances && !essaiSeul && !!session && !!file.data);
  const recap = useQuery({ queryKey: ["mode-appel-recap", session?.id], queryFn: () => base44.request("GET", `${API}/sessions/${session.id}`), enabled: !!session?.id, refetchInterval: ecran === "fin" ? 5000 : false });
  const agences = useMemo(() => (file.data?.file || []).filter((x) => relances || !passees.has(x.id)), [file.data, passees]);
  // L'agence de l'appel en cours est figée dès qu'on quitte la fiche (12 oct. 2026) : une file rechargée pendant
  // l'appel ne la décale plus, et c'est bien elle qui passe à la validation, pas la suivante.
  const [figee, setFigee] = useState(null);
  const enTete = agences[0] || null;
  useEffect(() => { if (ecran === "fiche") setFigee(null); else if (enTete) setFigee((f) => f || enTete.id); }, [ecran, enTete?.id]);
  const a0 = rappel || (figee && (file.data?.file || []).find((x) => x.id === figee)) || enTete;
  // La file reprend après mon dernier appel de cette liste (12 oct. 2026), sans plus le dire : la notification « Reprise
  // après … » est retirée (25 nov. 2026, Jules : « enlève les notifications reprise après »).
  // En essai, un cas joué comme une relance (ou l'essai de la page Relances) : la fiche porte son motif, comme une vraie relance.
  const scJoue = session?.essai ? scenarioEssai(scenario) : null;
  const motifEssai = session?.essai && a0 && !a0.relance ? (scJoue?.motif || (essaiSeul ? "point_mensuel" : null)) : null;
  const a = motifEssai ? { ...a0, relance: { motif: { cle: motifEssai, libelle: MOTIFS_ESSAI[motifEssai] }, phrase: `Essai : ${scJoue?.titre || "relance fictive"}.`, dernier: null, bien: null, historique: [] } } : a0;
  // Une nouvelle agence : les actions seules à nouveau.
  useEffect(() => { setAnnonce(null); setVoirTranscription(false); }, [a?.id]);
  // Une autre agence : le chrono repart de zéro, la durée de l'appel d'avant ne la suit pas (26 nov. 2026).
  useEffect(() => { clearInterval(chrono.current); setSecondes(0); }, [a?.id]);
  const surUnBien = ["bien_retenu", "bien_refuse"].includes(a?.relance?.motif?.cle);
  const c = file.data?.chiffres;
  const recherches = file.data?.recherches || [];
  const cahier = file.data?.cahier || [];

  const dire = (texte) => { setMessage(texte); clearTimeout(messageT.current); messageT.current = setTimeout(() => setMessage(null), 5000); };
  function arreterTout() {
    clearInterval(chrono.current); clearInterval(compte.current);
    couperMicro(true);
    morceaux.current = []; setDirect([]);
  }
  function couperMicro(jeter = false) {
    const r0 = rec.current;
    if (!r0) return;
    r0.actif = false;
    if (jeter) r0.jeter = true;
    clearInterval(r0.minuterie); clearInterval(r0.echantillons);
    voix.current.niveau = 0; voix.current.qui = null; setParle(null);
    try { r0.audio?.close(); } catch { /* déjà fermé */ }
    if (jeter && tempsReel.current) { tempsReel.current.arreter(); tempsReel.current = null; tempsReelOk.current = false; }
    if (r0.m?.state === "recording") r0.m.stop(); else r0.flux?.getTracks().forEach((t) => t.stop());
  }
  // Relances : rien ne s'enchaîne seul ; ce qui est noté s'affiche, avec « Relance suivante » et « Retour à la liste ».
  const suivante = (texte = null) => {
    if (relances) {
      arreterTout();
      setFait(texte || "Issue notée"); setEcran("fait");
      queryClient.invalidateQueries({ queryKey: ["relances"] });
      queryClient.invalidateQueries({ queryKey: ["mode-appel-recap", session?.id] }); queryClient.invalidateQueries({ queryKey: ["ma-session"] });
      return;
    }
    arreterTout();
    if (a && !rappel) setPassees((s) => new Set(s).add(a.id));
    setRappel(null); setEcran("fiche"); setPrise(null); setIssue(null); setAppel(null); setRecu(null); setEdits({});
    setSimule(false); setRelanceLe(null); setRelance2Le(null); setLigneMonday(null); setNote(""); setCle(null); setPasserOuvert(false); setNotesAppel(""); setAnnonce(null); setVoirTranscription(false);
    if (texte) dire(texte);
    queryClient.invalidateQueries({ queryKey: ["mode-appel-recap", session?.id] }); queryClient.invalidateQueries({ queryKey: ["ma-session"] });
    queryClient.invalidateQueries({ queryKey: ["agent-ia-liste"] });
    queryClient.invalidateQueries({ queryKey: ["relances"] });
    queryClient.invalidateQueries({ queryKey: ["mode-appel-file", session?.liste_id] });
  };

  // Relances : une nouvelle ligne prise, l'écran repart de la fiche.
  useEffect(() => {
    if (!relances || !relance?.agence_id) return;
    arreterTout();
    setRappel(null); setEcran("fiche"); setPrise(null); setIssue(null); setAppel(null); setRecu(null); setEdits({}); setFait(null);
    setSimule(false); setRelanceLe(null); setRelance2Le(null); setLigneMonday(null); setNote(""); setCle(null); setNotesAppel(""); setAnnonce(null); setVoirTranscription(false);
  }, [relance?.agence_id]);
  // Relances : la ligne reste à moi tant que je m'en sers (j'ai bougé dans la dernière minute, ou l'appel est en cours).
  const activite = useRef(Date.now());
  const ecranRef = useRef(ecran);
  useEffect(() => { ecranRef.current = ecran; }, [ecran]);
  // L'enregistrement d'écran (14 oct. 2026, Jules) : de l'appel décroché à sa validation, pour l'équipe seulement,
  // jamais sur un appel simulé. Il part rattaché à l'appel ; un appel annulé ne laisse rien.
  const { user: moi } = useAuth();
  const appelRef = useRef(null);
  useEffect(() => { appelRef.current = appel; }, [appel]);
  useEffect(() => {
    if (ecran === "appel" && !simule && moi?.role === "admin") { Ecran.demarrer(); return; }
    if (!Ecran.enCours()) return;
    if (["recu", "fait", "prepare"].includes(ecran)) {
      const a = appelRef.current;
      Ecran.terminer({ appel_id: a?.id || null, agence_id: a?.agence_id || null, agent: a?.agent || null });
    } else if (ecran === "fiche") {
      // Revenu à la fiche : annulé avant toute issue, rien n'est gardé ; sinon l'appel noté garde son écran.
      const a = appelRef.current;
      if (a?.id) Ecran.terminer({ appel_id: a.id, agence_id: a.agence_id || null, agent: a.agent || null }); else Ecran.abandonner();
    }
  }, [ecran, simule, moi?.role]);
  useEffect(() => () => { if (Ecran.enCours()) Ecran.abandonner(); }, []);
  useEffect(() => {
    if (!relances || !relance?.cle) return undefined;
    const bouger = () => { activite.current = Date.now(); };
    const evts = ["pointerdown", "keydown", "touchstart", "scroll"];
    evts.forEach((e) => window.addEventListener(e, bouger, { passive: true }));
    const t = setInterval(() => {
      const enAppel = ["appel", "raccroche", "analyse"].includes(ecranRef.current);
      if (!enAppel && Date.now() - activite.current > MINUTE) return;
      base44.request("POST", "/api/prospection/relances/garder", { body: { cle: relance.cle } }).then((r) => {
        if (r?.perdue) { toast.error(`${r.prise_par || "Un collègue"} a repris cette relance`); onRetour?.({ deja_lachee: true }); }
      }).catch(() => { /* sans réseau, la ligne reste prise jusqu'à quinze minutes */ });
    }, MINUTE);
    return () => { clearInterval(t); evts.forEach((e) => window.removeEventListener(e, bouger)); };
  }, [relance?.cle]);

  // --- La réservation : l'agence à l'écran est à moi -------------------------
  useEffect(() => {
    if (!a?.id || ecran !== "fiche" || session?.essai || rappel || relances) return undefined;
    let fini = false;
    const tenir = () => base44.request("POST", `${API}/reserver`, { body: { agence_id: a.id } }).catch((e) => {
      if (!fini && /l'a à l'écran/.test(String(e?.message || ""))) { setPassees((s) => new Set(s).add(a.id)); dire(`${a.nom} : ${e.message}`); }
    });
    // Réservée cinq minutes, sans compte à rebours à l'écran (il stressait) ; renouvelée seule à une minute de la fin.
    const tenirEtCompter = () => tenir().then((r) => { if (!fini && r?.jusqu) setReserveeJusqu(r.jusqu); });
    tenirEtCompter();
    const t = setInterval(() => { if (Date.parse(reserveeRef.current || 0) - Date.now() < 60_000) tenirEtCompter(); }, 5_000);
    return () => { fini = true; clearInterval(t); setReserveeJusqu(null); };
  }, [a?.id, ecran, session?.essai]);
  const reserveeRef = useRef(null);
  useEffect(() => { reserveeRef.current = reserveeJusqu; }, [reserveeJusqu]);
  // L'interlocuteur choisi : le premier de la liste à chaque nouvelle agence.
  useEffect(() => { setChoisi(null); }, [a?.id]);
  // L'équipe Apollo de l'agence (17 nov. 2026, Jules : « l'interlocuteur probable, puis les personnes d'Apollo, pas
  // ceux de la location ; pas leurs numéros, sinon ça consomme trop de crédits ») : la recherche gratuite, lue à
  // l'ouverture de la carte et gardée 90 jours ; prénom, initiale et poste, sans numéro.
  const equipe = useQuery({
    ...(a?.id ? requeteEquipe(a) : { queryKey: ["equipe-apollo", null], queryFn: () => null }),
    // Chargée d'avance (les agences suivantes) : affichée tout de suite, relue derrière si elle a plus de 15 s.
    enabled: !!a?.id && !session?.essai, staleTime: 15_000, retry: false,
    // Les noms complets et le site de l'agence se lisent en tâche de fond : relue toutes les six secondes tant qu'ils tournent.
    refetchInterval: (q) => (q.state.data?.noms_en_cours || q.state.data?.site_en_cours || q.state.data?.photos_en_cours ? 6000 : false),
  });
  // Les trois agences suivantes préparées pendant celle-ci (17 nov. 2026, Jules : « que les photos arrivent en même
  // temps que le reste ») : équipe, site, photos et résumé sont prêts quand leur carte s'ouvre.
  const preparees = useRef(new Set());
  useEffect(() => {
    if (!a?.id || session?.essai || relances) return;
    const ids = agences.map((x) => x.id).filter((id) => id !== a.id && !preparees.current.has(id)).slice(0, 3);
    if (!ids.length) return;
    ids.forEach((id) => preparees.current.add(id));
    base44.request("POST", `${API}/preparer`, { body: { ids } }).catch(() => ids.forEach((id) => preparees.current.delete(id)));
  }, [a?.id, agences, session?.essai, relances]);
  // Et l'écran les charge d'avance, toutes les 15 s tant que la carte est ouverte (17 nov. 2026, Jules : « quand on arrive
  // dessus, aucune attente ») : l'équipe, les photos (téléchargées dans le cache du navigateur) et le résumé, une fois le
  // site lu, sous la clé que la carte demandera.
  const suivantesIds = agences.filter((x) => x.id !== a?.id).slice(0, 3).map((x) => x.id).join(",");
  useEffect(() => {
    if (!a?.id || session?.essai || relances || ecran !== "fiche") return undefined;
    const suivantes = agences.filter((x) => x.id !== a.id).slice(0, 3);
    const vues = new Set();
    const chauffer = () => suivantes.forEach((x) => {
      queryClient.fetchQuery({ ...requeteEquipe(x), staleTime: 10_000 }).then((d) => {
        for (const url of [...(d?.contacts || []).map((c) => c.photo), ...Object.values(d?.photos || {})].filter(Boolean)) {
          if (vues.has(url)) continue;
          vues.add(url);
          const img = new Image(); img.src = url;
        }
        if (!d?.site_en_cours && !d?.noms_en_cours) queryClient.prefetchQuery({ ...requeteResume(x.id, d?.site_le), staleTime: 10 * 60000 });
      }).catch(() => {});
    });
    const t0 = setTimeout(chauffer, 1500);
    const t = setInterval(chauffer, 15_000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [a?.id, suivantesIds, session?.essai, relances, ecran]);
  // Les interlocuteurs recalculés par le serveur à l'ouverture de la carte (toute l'équipe du site, Apollo, les noms
  // complets) ; ceux de la file en attendant. La photo de la page équipe se pose sur chacun.
  const contacts = useMemo(() => avecPhotos(equipe.data?.contacts || a?.contacts || [], equipe.data?.photos || {}), [a?.contacts, equipe.data]);
  // La carte d'avant l'appel montre ces interlocuteurs ; pendant l'appel, la fiche reste celle de la file (17 nov. 2026).
  // Le nom de l'agent appelé en titre d'une relance (11 déc. 2026, Jules) : celui de la ligne cliquée, sinon celui de sa fiche.
  const titreRelance = relances ? (relance?.nom || a?.relance?.agent || null) : null;
  const enPlusRelance = useMemo(() => (relances ? { ...(titreRelance ? { titre: titreRelance } : {}), ...(relance?.niveau ? { niveau: relance.niveau } : {}) } : {}), [relances, titreRelance, relance?.niveau]);
  const aCarte = useMemo(() => (a ? { ...a, contacts, ...enPlusRelance } : a), [a, contacts, enPlusRelance]);
  const contactChoisi = contacts.find((x) => x.id === choisi) || contacts.find((x) => !x.standard) || contacts[0] || null;
  // Le nom de l'autre voix dans la transcription : la personne choisie, sinon « Interlocuteur ».
  const nomAutre = (contactChoisi && !contactChoisi.standard && nomLisible(contactChoisi.nom)) || "Interlocuteur";
  // Le plateau du Dashboard (13 déc. 2026, Jules : « Coralie est en train de passer un appel avec machin à Nancy »).
  const villeAppel = String(a?.lieu || "").split(" · ")[0].trim();
  const avecQui = a ? `${nomAutre !== "Interlocuteur" ? `${nomAutre} (${a.nom})` : a.nom}${villeAppel ? ` à ${villeAppel}` : ""}` : "";
  useActivite(simule || !a ? null
    : ecran === "appel" ? `est en train de passer un appel avec ${avecQui}`
    : ["issue", "analyse", "actions", "recu"].includes(ecran) ? `est en train de noter la suite de son appel avec ${avecQui}`
    : null);
  const standard = contacts.find((x) => x.standard)?.telephone || a?.telephone || null;
  const numeroAppel = contactChoisi?.telephone || standard;

  // --- Les envois gardés hors ligne -------------------------------------------
  const vider = async () => {
    const liste = await enAttente();
    setHorsLigne(liste.length);
    for (const x of liste) {
      try {
        let r;
        if (x.genre === "issue") {
          const f = new FormData();
          for (const [k, v] of Object.entries(x.champs)) if (v != null) f.append(k, v);
          if (x.audio) f.append("audio", x.audio, "appel.wav");
          (x.audios || []).forEach((w, k) => f.append("audio", w, `m${k}.wav`));
          r = await base44.request("POST", `${API}/issue`, { body: f, isForm: true });
        } else r = await base44.request("POST", x.url, { body: x.champs });
        await retirer(x.id);
        if (x.genre === "issue" && !r?.simple) queryClient.invalidateQueries({ queryKey: ["mode-appel-suspens"] });
      } catch (e) {
        if (erreurReseau(e)) break;
        await retirer(x.id);
        toast.error(`Un envoi gardé hors ligne a été refusé : ${e?.message || "erreur"}`);
      }
    }
    setHorsLigne((await enAttente()).length);
    queryClient.invalidateQueries({ queryKey: ["mode-appel-recap", session?.id] }); queryClient.invalidateQueries({ queryKey: ["ma-session"] });
  };
  useEffect(() => {
    vider();
    const f = () => vider();
    window.addEventListener("online", f);
    const t = setInterval(f, 30_000);
    return () => { window.removeEventListener("online", f); clearInterval(t); };
  }, []);

  // --- L'appel -------------------------------------------------------------
  const prendre = useMutation({
    mutationFn: (agenceId) => base44.request("POST", `${API}/prendre`, { body: { agence_id: agenceId } }),
    onSuccess: (r, agenceId) => setPrise({ agence_id: agenceId, agent_id: r.agent_id }),
    onError: (e) => { if (!erreurReseau(e)) toast.error(e?.message || "Un collègue l'appelle déjà"); },
  });
  const lancerChrono = (depart = 0) => { clearInterval(chrono.current); setSecondes(depart); chrono.current = setInterval(() => setSecondes((s) => s + 1), 1000); };
  const montrer = () => setDirect(morceaux.current.map((x) => ({ i: x.i, texte: x.texte, etat: x.etat, niveau: x.niveau ?? null, qui: x.qui ?? null })));
  const transcrireMorceau = async (x) => {
    try {
      const f = new FormData();
      f.append("i", String(x.i));
      f.append("audio", x.wav, `m${x.i}.wav`);
      const r = await base44.request("POST", `${API}/morceau`, { body: f, isForm: true });
      x.texte = r.texte || ""; x.etat = "ok"; x.wav = null;
    } catch { x.etat = "echec"; }
    montrer();
  };
  // Enregistre par morceaux, chacun lisible seul, transcrit pendant que l'appel continue. Coupés aux silences depuis le
  // 15 nov. 2026 (Jules : « pas des blocs de 8 secondes ») : dès 2 s de parole et 0,6 s de silence, au plus tard à 6 s ;
  // un morceau sans parole n'est pas envoyé à la transcription (son audio reste pour la part de parole).
  const enregistrer = async () => {
    let flux;
    try { flux = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      setNotes(false); dire("Micro indisponible ou pris par l'appel : appel sans notes, vous taperez l'issue.");
      return;
    }
    const r0 = { flux, actif: true, jeter: false, m: null, minuterie: null, audio: null, debutTour: null };
    rec.current = r0;
    // La transcription en temps réel (15 nov. 2026) sur le même micro : prête, elle remplace les morceaux transcrits ;
    // tombée, les morceaux reprennent.
    tempsReelOk.current = false; tempsReelServi.current = false; setTexteDirect(""); voix.current.arrivees = [];
    tempsReel.current = ouvrirTranscriptionDirecte(flux, {
      onTexte: (t) => {
        const v = voix.current;
        v.arrivees.push({ fin: texteNormal(t).length, t: Date.now() });
        v.derniere = Date.now();
        setTexteDirect(t);
      },
      onEtat: (etat) => {
        if (etat === "pret") { tempsReelOk.current = true; tempsReelServi.current = true; }
        else if (tempsReelOk.current) { tempsReelOk.current = false; dire("Transcription en direct coupée : elle reprend par morceaux."); }
      },
    });
    // Le niveau du son, pour couper aux silences : le bruit de fond se mesure seul, le seuil est trois fois au-dessus.
    let analyse = null;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      ctx.createMediaStreamSource(flux).connect(an);
      r0.audio = ctx;
      const buf = new Float32Array(an.fftSize);
      let bruit = 0.01;
      let sonne = false;
      // Toutes les 50 ms : le niveau pour les rubans, les instants de parole pour savoir qui parle (16 nov. 2026).
      r0.echantillons = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let somme = 0; for (const x of buf) somme += x * x;
        const n = Math.sqrt(somme / buf.length);
        bruit = n < bruit ? n : bruit + (n - bruit) * 0.001;
        sonne = n > Math.max(0.008, bruit * 3);
        const v = voix.current;
        const t = Date.now();
        v.niveau = n; v.simule = false;
        if (sonne) { v.historique.push({ t, n }); v.dernierSon = t; if (v.historique.length > 12000) v.historique.splice(0, 2000); }
        if (t - (v.calcule || 0) > 2000) { v.calcule = t; v.seuil = seuilDeuxVoix(v.historique.slice(-6000).map((x) => x.n)); }
        const qui = t - (v.dernierSon || 0) < 400 ? voixDe(niveauEntre(v.historique, t - 500, t), v.seuil) : null;
        if (qui !== v.qui) { v.qui = qui; setParle(qui); }
      }, 50);
      analyse = () => sonne;
    } catch { /* sans analyse : des morceaux de 6 s */ }
    const tour = () => {
      if (!r0.actif) { flux.getTracks().forEach((t) => t.stop()); return; }
      const bouts = [];
      const debut = Date.now();
      r0.debutTour = debut;
      let dernierSon = debut;
      let parle = !analyse;
      const m = new MediaRecorder(flux);
      r0.m = m;
      m.ondataavailable = (e) => { if (e.data?.size) bouts.push(e.data); };
      m.onstop = async () => {
        const encore = r0.actif;
        if (encore) tour(); else flux.getTracks().forEach((t) => t.stop());
        if (r0.jeter || !bouts.length) return;
        const x = { i: morceaux.current.length, texte: null, wav: null, etat: "envoi", debut, niveau: niveauEntre(voix.current.historique, debut, Date.now()) };
        morceaux.current.push(x); montrer();
        try { x.wav = await versWav(new Blob(bouts, { type: m.mimeType || "audio/webm" }), 16000); } catch { x.etat = "echec"; montrer(); return; }
        audios.current[x.i] = x.wav;
        if (!parle) { x.texte = ""; x.etat = "ok"; x.wav = null; montrer(); return; }
        // En temps réel, le texte vient déjà du flux : le morceau ne garde que son son (part de parole).
        if (tempsReelOk.current) { x.texte = ""; x.etat = "son"; montrer(); return; }
        transcrireMorceau(x);
      };
      m.start();
      r0.minuterie = setInterval(() => {
        const t = Date.now();
        if (analyse && analyse()) { dernierSon = t; parle = true; }
        const age = t - debut;
        if (m.state === "recording" && ((parle && age >= 2000 && t - dernierSon >= 600) || age >= 6000)) { clearInterval(r0.minuterie); m.stop(); }
      }, 100);
    };
    tour();
  };
  // Attend la fin des morceaux en cours (au plus vingt secondes), puis réessaie une fois ceux qui ont raté.
  const morceauxPrets = async () => {
    // Le texte final du temps réel, s'il a servi : les phrases deviennent les morceaux de la transcription.
    if (tempsReel.current) {
      const fin = await tempsReel.current.arreter();
      tempsReel.current = null;
      if (tempsReelServi.current && fin?.trim()) {
        const { phrases, enCours } = enPhrases(fin);
        const sons = morceaux.current.filter((x) => x.etat !== "son" && x.texte);
        morceaux.current = [...sons, ...[...phrases, enCours].filter(Boolean).map((t) => ({ texte: t, etat: "ok" }))].map((x, i) => ({ ...x, i }));
        tempsReelOk.current = false;
        montrer();
      }
    }
    const t0 = Date.now();
    while (morceaux.current.some((x) => x.etat === "envoi") && Date.now() - t0 < 20000) await new Promise((ok) => setTimeout(ok, 250));
    await Promise.all(morceaux.current.filter((x) => x.etat === "echec" && x.wav).map(transcrireMorceau));
  };
  // La lecture en avance (9 oct. 2026) : pendant l'appel, AK lit la transcription du moment, au plus toutes
  // les 25 secondes et une à la fois. Au raccrochage, si la fin n'y change rien, l'écran d'actions s'ouvre aussitôt.
  const preLecture = useRef({ dernier: 0, sig: "", enCours: false });
  useEffect(() => {
    if (ecran !== "appel" || !notes || !a || prise?.agence_id !== a.id || !prise?.agent_id) return;
    const textes = morceaux.current.filter((x) => x.etat === "ok" && x.texte).map((x) => x.texte);
    const sig = `${textes.join("\n")}\n--\n${notesAppel.trim()}`;
    const pl = preLecture.current;
    if (pl.enCours || textes.join("\n").length < 80 || sig === pl.sig || Date.now() - pl.dernier < 25000) return;
    pl.enCours = true; pl.dernier = Date.now(); pl.sig = sig;
    base44.request("POST", `${API}/pre-lecture`, { body: { agent_id: prise.agent_id, agence_id: a.id, morceaux: JSON.stringify(textes), notes: notesAppel.trim() || null } })
      .catch(() => {}).finally(() => { pl.enCours = false; });
  }, [direct, ecran, notesAppel, prise?.agent_id]);
  const retenirEnCours = (x) => { poserLocal(CLE_EN_COURS, x); setEnCours(x); };
  const micro = () => {
    if (session?.essai && scenario !== LIBRE) { simuler(); return; }
    if (!prise || prise.agence_id !== a.id) prendre.mutate(a.id);
    retenirEnCours({ agence: { id: a.id, nom: a.nom, telephone: numeroAppel, lieu: a.lieu, badge: a.badge, historique: a.historique, interlocuteurs: a.interlocuteurs }, onglet, le: new Date().toISOString() });
    preLecture.current = { dernier: 0, sig: "", enCours: false };
    audios.current = [];
    nouvellesVoix();
    setNotes(true); setSimule(false); setEcran("appel"); lancerChrono(); enregistrer();
    // Le numéro part sur le portable (9 déc. 2026, Jules : « on n'a plus besoin de taper le numéro soi-même ; le reste ne change rien »).
    numeroAuPortable(numeroAppel, contactChoisi && !contactChoisi.standard ? contactChoisi.nom || a.nom : a.nom);
  };
  // L'appel lancé d'office (13 déc. 2026, Jules : la page Relances montre d'abord le résumé et ce qu'il faut dire ; son
  // « Appeler » ouvre le mode appel déjà en appel, sans redemander « Appeler »). Une seule fois, dès que la fiche est là.
  const demarre = useRef(false);
  useEffect(() => {
    if (!demarrer || demarre.current || ecran !== "fiche" || !a?.id || !numeroAppel) return;
    demarre.current = true;
    micro();
  }, [demarrer, ecran, a?.id, numeroAppel]);
  // Les cartes de réponse pendant l'appel (15 nov. 2026) : l'écoute en direct du navigateur (quelques centaines de
  // millisecondes) et les morceaux transcrits ; la tournure repérée montre sa carte, une à la fois, qui s'efface seule.
  // Le temps réel (15 nov. 2026) : ses phrases finies s'affichent comme la transcription, la phrase en cours en gris.
  const tempsReel = useRef(null);
  const tempsReelOk = useRef(false);
  const tempsReelServi = useRef(false);
  const [texteDirect, setTexteDirect] = useState("");
  const directTempsReel = useMemo(() => enPhrases(texteDirect), [texteDirect]);
  const motsEnDirect = tempsReelOk.current ? directTempsReel.enCours : "";
  // La transcription par interlocuteur (16 nov. 2026, Jules : « la transcription normale, puis toutes les trois secondes
  // ça étiquette ») : la phrase s'affiche sans nom ; le nom vient de l'étiquetage au sens par l'IA (voixIA), ou d'une
  // correction à la main, qui l'emporte. En temps réel, les phrases du flux ; sinon, les morceaux transcrits.
  const lignesVoix = (() => {
    if (tempsReelOk.current) {
      // Coupées à la ponctuation et aux silences, clées par leur position : une correction plus loin ne les décale pas.
      const { phrases, enCours: bout } = phrasesEtTours(texteDirect, voix.current.arrivees);
      return {
        lignes: phrases.map((p) => ({ cle: p.cle, texte: p.texte, qui: voixCorrigees[p.cle] ?? voixIA[p.cle] ?? null, main: !!voixCorrigees[p.cle] })),
        enCours: bout.texte ? { texte: bout.texte, qui: null } : null,
      };
    }
    return { lignes: direct.filter((x) => x.texte).map((x) => ({ cle: `m${x.i}`, texte: x.texte, qui: voixCorrigees[`m${x.i}`] ?? voixIA[`m${x.i}`] ?? null, main: !!voixCorrigees[`m${x.i}`] })), enCours: null };
  })();
  // Toutes les trois secondes, les phrases finies sans nom partent à l'étiquetage, avec la conversation pour contexte.
  const lignesVoixRef = useRef(lignesVoix);
  lignesVoixRef.current = lignesVoix;
  const etiquetage = useRef(false);
  const dejaRelu = useRef("");
  useEffect(() => {
    if (ecran !== "appel" || !notes) return undefined;
    const id = setInterval(() => {
      const toutes = lignesVoixRef.current.lignes;
      const sansNom = toutes.filter((l) => !l.qui).length;
      // À une pause (plus d'une seconde sans mot) ou quand trois phrases attendent : pas en pleine phrase.
      const der = voix.current.arrivees[voix.current.arrivees.length - 1];
      const pause = !tempsReelOk.current || !der || Date.now() - der.t > 1100;
      // Rien de nouveau depuis la dernière relecture : on n'appelle pas le modèle pour rien.
      const signature = toutes.map((l) => `${l.cle}:${l.texte.length}`).join("|");
      if (etiquetage.current || !sansNom || signature === dejaRelu.current || (!pause && sansNom < 3)) return;
      dejaRelu.current = signature;
      // Toute la conversation récente est relue à chaque passage (16 nov. 2026, essais sur l'appel MACSF : figer les phrases
      // après quatre autres en laissait cinq fausses sur 32, relire tout n'en laisse que les deux vraiment ambiguës) ; une
      // correction à la main reste figée.
      const lignes = toutes.map((l) => (l.main ? l : { ...l, qui: null }));
      etiquetage.current = true;
      base44.request("POST", "/api/prospection/mode-appel/etiqueter", { body: { lignes, analyste: String(moi?.full_name || moi?.email || "").split(/[ .@]/)[0] || null, interlocuteur: nomAutre } })
        .then((r) => { if (r?.etiquettes) setVoixIA((v) => ({ ...v, ...r.etiquettes })); })
        .catch(() => {})
        .finally(() => { etiquetage.current = false; });
    }, 3000);
    return () => clearInterval(id);
  }, [ecran, notes]);
  // La personne de l'agence, cherchée pendant l'appel (16 nov. 2026, Jules : « dès qu'il dit son nom, ou qu'on le tape dans
  // les notes, ça lance la recherche en parallèle ; dès qu'on ferme, c'est instantané ») : toutes les cinq secondes, tant
  // que la conversation n'a pas dit son nom, la transcription et les notes partent au serveur, qui y lit le nom et lance
  // la recherche de sa page sans attendre ; une fois le nom dit, seules les notes changées repartent.
  const personne = useRef({ nom: null, par: null, envoi: false });
  const [personneAppel, setPersonneAppel] = useState(null);
  const notesRef = useRef("");
  notesRef.current = notesAppel;
  const nomAutreRef = useRef(nomAutre);
  nomAutreRef.current = nomAutre;
  const agentPris = prise?.agence_id === a?.id ? prise?.agent_id : null;
  useEffect(() => {
    if (ecran !== "appel" || !agentPris || session?.essai) return undefined;
    const envoyer = () => {
      const p = personne.current;
      if (p.envoi) return;
      const lignes = [...lignesVoixRef.current.lignes, ...(lignesVoixRef.current.enCours ? [lignesVoixRef.current.enCours] : [])];
      const texte = lignes.map((l) => `${l.qui === "vous" ? "Analyste : " : l.qui === "autre" ? "Agent : " : ""}${l.texte}`).join("\n");
      const notesNow = notesRef.current.trim();
      // Le nom déjà dit : on ne relit que si les notes changent ; sinon, à chaque nouveau bout de conversation.
      const notesChangees = notesNow !== (p.notes ?? null);
      const nouveauTexte = texte.length - (p.longueur || 0) >= 60;
      if (p.par === "appel" ? !notesChangees : (!notesChangees && !nouveauTexte && p.longueur !== undefined)) return;
      p.envoi = true; p.notes = notesNow; p.longueur = texte.length;
      base44.request("POST", `${API}/personne`, { body: { agent_id: agentPris, texte, notes: notesNow, connu: nomAutreRef.current !== "Interlocuteur" ? nomAutreRef.current : null, analyste: String(moi?.full_name || moi?.email || "").split(/[ .@]/)[0] || null } })
        .then((r) => { if (r?.nom) { p.nom = r.nom; p.par = r.par; setPersonneAppel(r.nom); } })
        .catch(() => {})
        .finally(() => { p.envoi = false; });
    };
    envoyer();
    const id = setInterval(envoyer, 5000);
    return () => clearInterval(id);
  }, [ecran, agentPris, session?.essai]);
  const motsTranscrits = [...lignesVoix.lignes.map((l) => l.texte), lignesVoix.enCours?.texte || ""].join(" ").split(/\s+/).filter(Boolean).length;
  const [carteObjection, setCarteObjection] = useState(null);
  const objectionsVues = useRef(new Map());
  const texteMorceaux = tempsReelOk.current ? directTempsReel.phrases.join(" ") : direct.filter((x) => x.texte).map((x) => x.texte).join(" ");
  useEffect(() => {
    if (!CARTES_OBJECTION || ecran !== "appel") { setCarteObjection(null); objectionsVues.current = new Map(); return; }
    const maintenant = Date.now();
    const recentes = new Set([...objectionsVues.current].filter(([, le]) => maintenant - le < 60_000).map(([k]) => k));
    const o = objectionEntendue(`${texteMorceaux.slice(-600)} ${motsEnDirect}`, recentes);
    if (!o) return;
    objectionsVues.current.set(o.cle, maintenant);
    setCarteObjection({ ...o, le: maintenant });
  }, [texteDirect, texteMorceaux, ecran]);
  useEffect(() => {
    if (!carteObjection) return undefined;
    const t = setTimeout(() => setCarteObjection((c) => (c?.le === carteObjection.le ? null : c)), 30_000);
    return () => clearTimeout(t);
  }, [carteObjection?.le]);
  // Le temps après l'appel (13 oct. 2026, Jules) : depuis le raccrochage jusqu'aux actions prêtes, à la validation, à « Tout est préparé ».
  const finAppel = useRef(null);
  const noterTemps = (etape, id) => {
    if (!finAppel.current || !id) return;
    base44.request("POST", `${API}/appels/${id}/temps`, { body: { etape, ms: Date.now() - finAppel.current } }).catch(() => {});
  };
  // Au raccrochage : avec la transcription, AK lit l'appel et l'écran d'actions s'ouvre ; sans notes, l'issue se tape.
  const raccrocher = () => {
    finAppel.current = Date.now();
    clearInterval(chrono.current);
    couperMicro(false);
    // « Envoyez-moi vos coordonnées » entendu (9 déc. 2026, Jules) : la notification du SMS part sur le portable.
    if (!session?.essai && demandeCoordonnees(`${texteDirect} ${texteMorceaux} ${notesAppel}`)) coordonneesAuPortable(numeroAppel, contactChoisi && !contactChoisi.standard ? contactChoisi.nom || a.nom : a.nom);
    if (!notes) { setEcran("issue"); return; }
    // Plus de note d'après l'appel (9 nov. 2026, Jules), ni de transition « Appel terminé » (retirée le 15 nov. 2026,
    // Jules) : la lecture de l'assistant s'ouvre aussitôt, et la lecture faite pendant l'appel resert.
    setEcran("analyse");
    noter.mutate({ issue: "auto" });
  };
  // Message laissé (13 oct. 2026, Jules) : rien à lire, l'issue est posée et les actions proposées s'ouvrent.
  const messageLaisse = () => {
    smsSansReponse();
    finAppel.current = Date.now();
    clearInterval(chrono.current);
    couperMicro(false);
    setIssue("repondeur");
    setEcran("analyse");
    noter.mutate({ issue: "repondeur", simple: false });
  };
  // Avant l'appel (16 nov. 2026, Jules) : composé sans écoute, personne ou un répondeur ; l'agence est prise, l'issue posée.
  // Il n'a pas décroché (11 déc. 2026, Jules) : le SMS « j'ai essayé de vous joindre » part en notification sur le portable,
  // prêt à envoyer d'un tap ; rien ne part seul.
  const smsSansReponse = () => { if (!session?.essai && numeroAppel) smsSansReponseAuPortable(numeroAppel, contactChoisi && !contactChoisi.standard ? contactChoisi.nom || a.nom : a.nom); };
  const sansConversation = (is) => {
    if (is === "pas_de_reponse" || is === "repondeur") smsSansReponse();
    if (!prise || prise.agence_id !== a.id) prendre.mutate(a.id);
    finAppel.current = Date.now();
    clearInterval(chrono.current);
    setSecondes(0);
    setNotes(false);
    if (is === "repondeur") { setIssue("repondeur"); setEcran("analyse"); noter.mutate({ issue: "repondeur", simple: false, duree: null }); return; }
    choisirIssue(is, true, { duree: null });
  };
  // Pas de réponse (16 nov. 2026, maquette de Jules : « Rappeler plus tard ») : l'écoute s'efface, la relance se planifie.
  const pasDeReponse = () => {
    smsSansReponse();
    finAppel.current = Date.now();
    clearInterval(chrono.current);
    couperMicro(true);
    choisirIssue("pas_de_reponse", true);
  };
  // Une issue choisie dans « Plus » pendant l'appel (4 déc. 2026, capture de Jules « Issue de l'appel ») : l'appel s'arrête ;
  // sans conversation (mauvais numéro), le son est jeté ; « À rappeler » garde la transcription et passe à la lecture.
  const issueEnLigne = (is) => {
    finAppel.current = Date.now();
    clearInterval(chrono.current);
    const simple = is === "invalide";
    couperMicro(simple);
    choisirIssue(is, simple);
  };
  const annulerAppel = () => { arreterTout(); retenirEnCours(null); setNotes(true); setSimule(false); setEcran("fiche"); };
  const rappeler = () => { setEcran("appel"); lancerChrono(secondes); if (notes && !simule) enregistrer(); };
  // L'appel simulé : la conversation d'exemple défile phrase par phrase, comme une vraie transcription.
  // Un cas de figure du mode Essai : ses phrases défilent comme une vraie transcription, ses notes se posent.
  const simuler = (cas = null) => {
    const sc = cas || scenarioEssai(scenario) || scenarioEssai(SCENARIO_DEFAUT);
    setScenario(sc.cle);
    if (!session?.essai) { setSimulerApres(true); choisir(ESSAI); return; }
    if (!a) return;
    prendre.mutate(a.id);
    morceaux.current = []; setDirect([]);
    preLecture.current = { dernier: 0, sig: "", enCours: false };
    nouvellesVoix();
    setNotesAppel(sc.notes || "");
    setNotes(true); setSimule(true); setEcran("appel"); setSecondes(0);
    let n = 0;
    clearInterval(chrono.current);
    chrono.current = setInterval(() => {
      setSecondes((s0) => s0 + 4);
      if (n < sc.phrases.length) {
        const qui = voixParLesMots(sc.phrases[n]);
        morceaux.current.push({ i: n, texte: sc.phrases[n], etat: "ok", qui }); n += 1; montrer();
        Object.assign(voix.current, { niveau: 0.15, simule: true, qui, derniere: Date.now() }); setParle(qui);
      } else if (voix.current.qui) { voix.current.qui = null; setParle(null); }
    }, 900);
  };
  useEffect(() => { if (simulerApres && session?.essai && a && ecran === "fiche") { setSimulerApres(false); simuler(); } });

  // --- Passer, avec sa raison --------------------------------------------------
  const passer = useMutation({
    mutationFn: (raison) => base44.request("POST", `${API}/passer`, { body: { agence_id: a.id, raison } }),
    onSuccess: (_r, raison) => suivante({ fermee: "Marquée fermée · sortie de la ville", pas_pertinente: "Pas pertinente · sortie de la cible", plus_tard: "Passée · elle revient demain" }[raison]),
    onError: (e) => toast.error(e?.message || "Impossible de passer"),
  });

  // --- Supprimer, avec son pourquoi (24 nov. 2026, Jules) --------------------
  // La carte sort pour toute l'équipe ; le pourquoi peut devenir une règle qui écarte les cartes du même genre
  // (server/prospection/ecarter-agences.js). « Annuler » pendant dix secondes rend la carte et éteint la règle née ici.
  const [aSupprimer, setASupprimer] = useState(null);
  const annulerSuppression = useMutation({
    mutationFn: ({ id, regle_id }) => base44.request("POST", `${API}/supprimer/annuler`, { body: { agence_id: id, regle_id } }),
    onSuccess: (_r, v) => { setPassees((s) => { const n = new Set(s); n.delete(v.id); return n; }); queryClient.invalidateQueries({ queryKey: ["mode-appel-file"] }); dire(`${v.nom} est revenue.`); },
    onError: (e) => toast.error(e?.message || "La suppression n'a pas été annulée."),
  });
  const supprimer = useMutation({
    mutationFn: ({ id, pourquoi }) => base44.request("POST", `${API}/supprimer`, { body: { agence_id: id, pourquoi } }),
    onSuccess: (r, v) => {
      queryClient.invalidateQueries({ queryKey: ["mode-appel-file"] });
      const autres = r?.regle?.active && r.ecartees ? ` J'écarte aussi ${r.ecartees} agence${r.ecartees > 1 ? "s" : ""} du même genre : ${r.regle.libelle.charAt(0).toLowerCase()}${r.regle.libelle.slice(1)}.` : "";
      toast.success(`${v.nom} supprimée.${autres}`, { duration: 10000, action: { mot: "Annuler", faire: () => annulerSuppression.mutate({ id: v.id, nom: v.nom, regle_id: r?.regle?.id || null }) } });
    },
    onError: (e, v) => { setPassees((s) => { const n = new Set(s); n.delete(v.id); return n; }); toast.error(e?.message || "La carte n'a pas été supprimée."); },
  });
  const confirmerSuppression = (pourquoi) => {
    const v = aSupprimer;
    setASupprimer(null);
    if (!v || !pourquoi.trim()) return;
    supprimer.mutate({ ...v, pourquoi: pourquoi.trim() });
    if (a?.id === v.id) suivante();
  };

  // --- L'issue -------------------------------------------------------------
  const ouvrirActions = (ap, is) => {
    noterTemps("pret", ap.id);
    const props = ap.propositions || [];
    setAppel(ap); setIssue(is); setCle(nouvelleCle());
    setCoches(new Set(props.filter((p) => p.coche !== false).map((p) => p.id)));
    const pm = props.find((p) => p.type === "mail");
    setMail(pm ? { a: pm.a || "", objet: pm.objet, corps: pm.corps, modele: pm.modele } : null);
    setRelanceLe(null); setRelance2Le(null); setLigneMonday(null); setNote(""); setEdits({});
    setEcran("actions");
  };
  // Le clip d'objection (16 oct. 2026, Jules) : AK a relevé une objection non levée ; quinze secondes
  // autour de sa phrase partent à l'équipe (Dashboard), après coup, sans rien attendre. Jamais en essai.
  const objectionEnvoyee = useRef(new Set());
  const envoyerObjection = (ap) => {
    const phrase = ap?.objection?.phrase;
    // En temps réel, les phrases ne suivent plus les morceaux de son : l'extrait serait faux, il n'est pas envoyé.
    if (!phrase || !ap.id || session?.essai || simule || tempsReelServi.current || objectionEnvoyee.current.has(ap.id)) return;
    const i = morceauDeLaPhrase(morceaux.current.map((x) => x.texte || ""), phrase);
    if (i < 0 || !audios.current[i]) return;
    objectionEnvoyee.current.add(ap.id);
    clipAutour(audios.current, i).then((clip) => {
      if (!clip) return null;
      const f = new FormData();
      f.append("audio", clip, "objection.wav");
      return base44.request("POST", `${API}/appels/${ap.id}/objection`, { body: f, isForm: true });
    }).then((r) => { if (r?.objection && !r.deja) toast("Objection envoyée à l'équipe", { description: `« ${phrase.slice(0, 90)} » : quinze secondes à écouter sur la page Assistant.` }); }).catch(() => {});
  };
  // La part de parole : l'audio entier part après coup, sans rien attendre ; jamais sur un appel simulé ni sans transcription gardée.
  const envoyerParole = (id) => {
    if (!id || session?.essai || simule || parole.current.has(id)) return;
    const wavs = audios.current.filter(Boolean);
    if (!wavs.length || wavs.reduce((t, b) => t + b.size, 0) > OCTETS_MAX) return;
    parole.current.add(id);
    fusionnerWav(wavs).then((wav) => {
      if (!wav) return null;
      const f = new FormData();
      f.append("audio", wav, "appel.wav");
      return base44.request("POST", `${API}/appels/${id}/parole`, { body: f, isForm: true });
    }).catch(() => {});
  };
  const noter = useMutation({
    mutationFn: async ({ issue: is, simple = false, remplace = null, notes: notesDites = null, duree = undefined }) => {
      const notesAEnvoyer = notesDites ?? notesAppel;
      const champs = { agence_id: a.id, agent_id: prise?.agence_id === a.id ? prise.agent_id : null, issue: is, session_id: session?.id || null, numero: numeroAppel || a.telephone || null, remplace, motif: a.relance?.motif?.cle || null, notes: notesAEnvoyer.trim() || null, monday_essai: session?.essai && mondayEssai ? "1" : null,
        // Le suivi de l'usage (9 oct. 2026) : la durée de l'appel et le mode d'où il part.
        // `duree: null` : un appel sans chrono (posé avant l'appel) n'a pas de durée ; sans cela, il reprenait celle de l'appel
        // d'avant (26 nov. 2026, Jules : trois fois « 4 min 33 », quatre fois « 1 min 39 »).
        duree_s: duree === null ? null : secondes > 0 ? String(secondes) : null, source: session?.essai ? "essai" : relances ? "relances" : "prospection" };
      let wavs = [];
      if (is === "auto" || remplace) {
        await morceauxPrets();
        // Le texte de chaque morceau ; ceux restés sans texte partent en audio, à leur place.
        champs.morceaux = JSON.stringify(morceaux.current.map((x) => (x.etat === "ok" ? x.texte || "" : x.wav ? null : "")));
        wavs = morceaux.current.filter((x) => x.etat !== "ok" && x.wav).map((x) => x.wav);
      }
      const f = new FormData();
      for (const [k, v] of Object.entries(champs)) if (v != null) f.append(k, v);
      wavs.forEach((w, k) => f.append("audio", w, `m${k}.wav`));
      try {
        chaine.reinitialiser();
        const r = await base44.flux(`${API}/issue?flux=1`, { body: f, isForm: true, surEtape: chaine.pousser });
        await chaine.vider();
        setEtapesFinies(chaine.lire());
        return r;
      } catch (e) {
        // Sans réseau, la transcription et les morceaux restent dans le téléphone.
        if (!erreurReseau(e)) throw e;
        await garder({ id: nouvelleCle(), genre: "issue", champs, audios: wavs });
        setHorsLigne((n) => n + 1);
        return { hors_ligne: true, simple };
      }
    },
    onSuccess: (r, v) => {
      retenirEnCours(null);
      if (r.hors_ligne) return suivante(v.simple ? "Hors ligne : l'issue est gardée et partira au retour du réseau" : "Hors ligne : l'appel et sa transcription sont gardés ; les actions s'ouvriront au retour du réseau");
      // « Que du résidentiel », « Il rappelle tout de suite » (16 oct. 2026) : validés d'office, sans relance ni Monday.
      if (r.simple && r.issue === "residentiel") return suivante("Que du résidentiel · noté, sorti de la file, ni relance ni Twenty CRM");
      if (r.simple && r.issue === "rappelle_bientot") return suivante("Il rappelle tout de suite · l'appel est noté ; quand il rappelle, touchez « Rappel »");
      if (r.simple) return suivante(`${v.issue === "repondeur" ? "Message laissé" : v.issue === "agent_prevenu" ? "Agent prévenu" : "Pas de réponse"} · ${r.recu?.relance?.texte?.toLowerCase() || "relance planifiée"}`);
      envoyerParole(r.appel.id);
      envoyerObjection(r.appel);
      ouvrirActions(r.appel, r.appel.issue_tapee || v.issue);
    },
    onError: (e) => { toast.error(e?.message || "L'appel n'a pas pu être lu"); setEcran(direct.length ? "appel" : "issue"); },
  });
  // Déjà appelé, sans enregistrer : le résumé dit ou écrit tient lieu de notes, AK en déduit tout (9 oct. 2026).
  const analyserResume = (texte) => {
    if (!prise || prise.agence_id !== a.id) prendre.mutate(a.id);
    morceaux.current = []; setDirect([]); setSecondes(0);
    setNotesAppel(texte); setNotes(false);
    setEcran("analyse");
    noter.mutate({ issue: "auto", notes: texte });
  };
  // Sans transcription (appel sans notes), l'issue se tape encore.
  const choisirIssue = (is, simple, { duree = undefined } = {}) => {
    if (!finAppel.current) finAppel.current = Date.now();
    setIssue(is);
    if (!simple) setEcran("analyse");
    noter.mutate({ issue: is, simple, duree });
  };
  // AK s'est trompé d'issue : on la change, les actions se refont sur la même transcription.
  const changerIssue = (is) => { setEcran("analyse"); noter.mutate({ issue: is, remplace: appel.id }); };
  // L'assistant a appris qu'il fallait relire : une autre issue, ou un fait nouveau qui rejoint les notes.
  const refaireActions = ({ issue: is, precision }) => {
    const avec = precision ? [notesAppel.trim(), `Précision après l'appel : ${precision}`].filter(Boolean).join("\n") : notesAppel;
    if (precision) setNotesAppel(avec);
    setEcran("analyse");
    noter.mutate({ issue: is, remplace: appel.id, notes: avec });
  };

  // --- Ce qui a été compris ----------------------------------------------------
  const compris = appel?.compris?.champs || {};
  const faits = useMemo(() => CHAMPS_COMPRIS.map(([k, libelle]) => {
    const x = compris[k];
    const valeur = !x ? "" : k === "date" ? `${jourLong(x.valeur)}${x.mots ? ` (« ${x.mots} »)` : ""}` : k === "mandat" && x.date ? `${x.valeur} · ${jourLong(x.date)}` : Array.isArray(x.valeur) ? x.valeur.join(" ; ") : String(x.valeur);
    // Le numéro appelé n'a pas de phrase : il est sûr, on le dit sans lien « d'où ça vient ».
    return { cle: k, libelle: x?.appele ? "Téléphone (numéro appelé)" : libelle, valeur, citation: x?.appele ? null : x?.source || null, incertain: x?.incertain || null };
  }), [appel]);

  // --- Valider, une fois ; le reçu ; annuler dix secondes -----------------------
  const corpsValidation = () => ({
    choix: [...coches], mail: coches.has("mail") ? mail : null, relance_le: relanceLe, relance2_le: relance2Le, monday_ligne: ligneMonday, note: String(edits.note || note).trim(), sms: coches.has("sms") ? edits.sms ?? null : null, sms_a: coches.has("sms") ? edits.sms_a ?? null : null, cle,
    session_id: session?.id || null, issue, depuis_fenetre: depuisFenetre.current, etapes_vues: etapesVues.current,
    passe: edits.passe ?? null,
    // Les cases Monday corrigées à l'écran d'actions (16 oct. 2026) : elles partent telles quelles.
    monday_cases: edits.monday && Object.keys(edits.monday).length ? edits.monday : null,
    sans_twenty: !!edits.sans_twenty,
    // « Qui a décroché ? » (24 nov. 2026) : la personne choisie a sa ligne Twenty à elle.
    contact_choisi: !!edits.decroche && edits.decroche !== "standard",
    corrections: faits.filter((f) => MODIFIABLES.includes(f.cle) && edits[f.cle] != null && edits[f.cle].trim() !== f.valeur).map((f) => ({ cle: f.cle, libelle: f.libelle, valeur: edits[f.cle].trim() })),
  });
  // Valider depuis la fenêtre des actions (8 oct. 2026) : elle reste ouverte et suit l'envoi, puis « Tout préparé ».
  const depuisFenetre = useRef(false);
  const etapesVues = useRef([]);
  const valider = useMutation({
    mutationFn: async () => {
      const url = `${API}/appels/${appel.id}/valider`;
      const body = corpsValidation();
      // Plafond de 30 s (12 oct. 2026, « Validation… » qui tournait) : le serveur finit seul, une seule fois (même clé).
      const lente = new Promise((ok) => setTimeout(() => ok({ lente: true }), 30000));
      try { return await Promise.race([base44.request("POST", url, { body }), lente]); } catch (e) {
        if (!erreurReseau(e)) throw e;
        await garder({ id: body.cle, genre: "valider", url, champs: body });
        setHorsLigne((n) => n + 1);
        return { hors_ligne: true };
      }
    },
    onMutate: () => noterTemps("valide", appel?.id),
    onSuccess: (r) => {
      if (r.hors_ligne) return suivante("Hors ligne : la validation est gardée et partira une seule fois au retour du réseau");
      if (r.lente) return suivante("La validation est enregistrée, Twenty CRM suit : le reçu sera dans le Suivi");
      setRecu(r.recu);
      const smsR = (r.recu?.extras || []).find((x) => x.quoi === "sms");
      if (smsR) (smsR.etat === "ok" ? toast.success : toast)(smsR.texte);
      if (!depuisFenetre.current) setEcran("recu");
      queryClient.invalidateQueries({ queryKey: ["mode-appel-suspens"] });
      if (relances) queryClient.invalidateQueries({ queryKey: ["relances"] });
      const fin = Date.parse(r.recu?.annulable_jusqu || 0);
      clearInterval(compte.current);
      const tic = () => setAnnulerDans(Math.max(0, Math.ceil((fin - Date.now()) / 1000)));
      tic();
      compte.current = setInterval(tic, 250);
    },
    onError: (e) => { toast.error(e?.message || "Validation impossible"); setEcran("actions"); },
  });
  const annuler = useMutation({
    mutationFn: () => base44.request("POST", `${API}/appels/${appel.id}/annuler`),
    onSuccess: (r) => { clearInterval(compte.current); setRecu(null); setCle(nouvelleCle()); setEcran("actions"); dire(`Annulé : ${(r.fait || []).join(", ") || "rien n'était encore fait"}`); },
    onError: (e) => toast.error(e?.message || "Trop tard pour annuler"),
  });
  const recuFrais = useQuery({
    queryKey: ["mode-appel-recu", appel?.id],
    queryFn: () => base44.request("GET", `${API}/appels/${appel.id}/recu`),
    enabled: (ecran === "recu" || (ecran === "actions" && !!recu)) && !!appel?.id,
    refetchInterval: 2500,
  });
  const r = recuFrais.data?.recu || recu;
  // Un mail en échec retient le reçu à l'écran, en rouge : on ne passe pas à « Tout est préparé » (24 nov. 2026, Jules).
  const aFaire = r && (r.mail?.etat === "brouillon" || r.mail?.etat === "echec" || r.monday?.etat === "doute");
  // Le mail part juste après les dix secondes : on attend de savoir s'il est retrouvé dans les envoyés.
  // On ne retient pas l'analyste plus de six secondes après la fenêtre d'annulation (16 oct. 2026) : le mail finit de partir seul.
  const [envoiLong, setEnvoiLong] = useState(false);
  // Vingt secondes pour savoir s'il est parti (six avant le 24 nov. 2026 : on passait à la suite sans le savoir).
  // Le mail part dès la validation (26 nov. 2026) : on n'attend plus les dix secondes d'« Annuler », seulement de le savoir parti.
  useEffect(() => { setEnvoiLong(false); if (!recu) return undefined; const t = setTimeout(() => setEnvoiLong(true), 20000); return () => clearTimeout(t); }, [!!recu]);
  const mailEnRoute = r?.mail?.etat === "attente" && /part dans|en cours d'envoi/.test(r.mail.texte || "") && !envoiLong;
  // Le mail parti, « Tout est préparé ! » (8 oct. 2026 ; sans les dix secondes depuis le 26 nov.), puis la suivante ; un brouillon à ouvrir ou une ligne à choisir attendent un geste.
  const [bilan, setBilan] = useState("");
  useEffect(() => {
    if (!(ecran === "recu" || (ecran === "actions" && recu)) || !r || aFaire || mailEnRoute || annuler.isPending) return;
    clearInterval(compte.current);
    // Le SMS dit où il en est (11 déc. 2026) : prêt sur le portable, ou aucun portable relié.
    const ok = [r.monday, r.mail, r.diffusion, r.relance, ...(r.extras || []).filter((x) => x.quoi === "sms")].filter(Boolean);
    setBilan(ok.map((x) => x.texte).join(" · "));
    noterTemps("prepare", appel?.id);
    finAppel.current = null;
    setEcran("prepare");
  }, [annulerDans, ecran, aFaire, mailEnRoute]);
  const apresPrepare = () => { if (relances) onSuivante?.(); else suivante(bilan); };
  // Ce que « Tout préparé » récapitule : le prochain appel, puis ce que le reçu a vérifié.
  const prRelance = (appel?.propositions || []).find((x) => x.type === "relance");
  const dateProchain = relanceLe || prRelance?.prochaine?.le || null;
  const nomProchain = (edits?.interlocuteur || "").trim() || appel?.compris?.champs?.interlocuteur?.valeur || a?.nom || "";
  const phrasePrepare = issue === "pas_interesse" ? `${a?.nom || "L'agence"} ne sera plus appelée.` : dateProchain ? `Prochain appel à ${nomProchain} le ${jourLong(dateProchain)}.` : null;
  const lignesPrepare = lignesDuRecu(r, { issue, dateRelance: dateProchain, jourLong });

  const ligne = useMutation({
    mutationFn: ({ id, choix }) => base44.request("POST", `${API}/appels/${id}/ligne-monday`, { body: { ligne_id: choix } }),
    onSuccess: (x) => { if (ecran === "recu") setRecu(x.recu); recap.refetch(); queryClient.invalidateQueries({ queryKey: ["mode-appel-recu"] }); },
    onError: (e) => toast.error(e?.message || "Twenty CRM n'a pas répondu"),
  });
  const renvoyer = useMutation({
    mutationFn: (id) => base44.request("POST", `${API}/appels/${id}/renvoyer`),
    onSuccess: (x) => { if (x.ok) toast.success("Mail envoyé"); else toast.error(x.error || "Le mail n'est pas parti"); recap.refetch(); },
    onError: (e) => toast.error(e?.message || "Le mail n'est pas parti"),
  });
  const reessayer = useMutation({
    mutationFn: (id) => base44.request("POST", `${API}/appels/${id}/reessayer`),
    onSuccess: () => recap.refetch(),
  });
  const ouvrirBrouillon = (id, mailto) => {
    if (mailto) window.location.href = mailto;
    base44.request("POST", `${API}/appels/${id}/brouillon`).then((x) => { if (ecran === "recu") setRecu(x.recu); recap.refetch(); }).catch(() => {});
  };

  // Une agence trouvée par la recherche de l'en-tête (4 déc. 2026) : celle de la file si elle y est, sinon sa fiche lue à
  // part ; elle s'ouvre comme un rappel (Passer revient à la file). Une ville trouvée ouvre sa file.
  const ouvrirTrouvee = async (x) => {
    if (x.par === "ville") { if (x.liste_id && x.liste_id !== onglet) choisir(x.liste_id); return; }
    if (ecran !== "fiche") { toast("Termine d'abord l'appel en cours."); return; }
    const dans = (file.data?.file || []).find((y) => y.id === x.agence_id);
    if (dans) { setRappel(dans); return; }
    try {
      const r = await base44.request("GET", `/api/prospection/relances/fiche?agence=${encodeURIComponent(x.agence_id)}`);
      const f = r?.file?.[0];
      if (!f) { toast.error("Cette agence ne s'ouvre pas."); return; }
      if (x.liste_id && x.liste_id !== onglet && villes.some((l) => l.id === x.liste_id)) choisir(x.liste_id);
      setRappel({ ...f, relance: undefined });
    } catch (e) { toast.error(e?.message || "Cette agence ne s'ouvre pas."); }
  };

  // --- Rendu ---------------------------------------------------------------
  // Après l'appel (15 nov. 2026, Jules, maquette 1) : la page n'est plus que le chat ; le nom de l'appel prend la place
  // du titre et des villes, qui reviennent après la validation.
  // Dès le raccrochage (la lecture) : la page s'épure déjà.
  const apresAppel = ((ecran === "actions" || ecran === "analyse") && !!appel) || (ecran === "analyse" && !!a);
  useEffect(() => { onApresAppel?.(apresAppel); }, [apresAppel]);
  useEffect(() => () => onApresAppel?.(false), []);
  // Mes relances du jour (page Relances, maquette du 4 déc. 2026) : « Relance 1 sur 4 », « 0 / 4 faites », Fait.
  const mesRel = useMesRelances({ enabled: relances }).data || null;
  const lotRel = mesRel?.lot || [];
  const faitesRel = lotRel.filter((x) => x.fait).length;
  const rangRelance = relances && lotRel.length ? (() => {
    const i = lotRel.findIndex((x) => x.cle === relance?.cle);
    const n = i >= 0 && lotRel[i].fait ? i + 1 : Math.min(lotRel.length, faitesRel + 1);
    return { n, total: lotRel.length, filigrane: String(n).padStart(2, "0") };
  })() : null;
  const faitRelance = async () => {
    if (!relance?.cle) return;
    try {
      await base44.request("POST", "/api/prospection/mes-relances/faite", { body: { cle: relance.cle } });
      queryClient.invalidateQueries({ queryKey: ["mes-relances"] });
      onSuivante?.();
    } catch (e) { toast.error(e?.message || "La relance n'a pas pu être notée faite."); }
  };
  // La place du menu des villes à côté du titre de la page, quand elle existe (Prospection.jsx).
  const [placeVille, setPlaceVille] = useState(null);
  useEffect(() => { setPlaceVille(document.getElementById("prospection-ville")); }, []);
  // Sous le nom : la personne jointe (sa fonction), puis la durée de l'appel.
  const sousTitreAppel = (() => {
    const ch = appel?.compris?.champs || {};
    const qui = (edits?.interlocuteur || "").trim() || ch.interlocuteur?.valeur || null;
    const fonction = ch.fonction?.valeur || null;
    const d = secondes > 0 ? (secondes < 60 ? `${secondes} s` : `${Math.floor(secondes / 60)} min ${String(secondes % 60).padStart(2, "0")}`) : null;
    return [qui ? [qui, fonction ? String(fonction).toLowerCase() : null].filter(Boolean).join(", ") : null, d].filter(Boolean).join(" · ") || null;
  })();
  const enCoursSansIssue = enCours && ecran === "fiche" && !rappel && Date.now() - Date.parse(enCours.le) < 86400000 ? enCours : null;
  return (
    // La page Appels suit le halo (1er déc. 2026, Jules) : pleine sans halo, en verre avec (.k-page-appels, index.css).
    <div className={`k-page-appels w-full ${apresAppel ? "" : "pb-16"}`}>
      {aSupprimer && <FenetreSupprimer nom={aSupprimer.nom} onFermer={() => setASupprimer(null)} onConfirmer={confirmerSuppression} />}
      {CARTES_OBJECTION && ecran === "appel" && carteObjection && <CarteObjection carte={carteObjection} onFermer={() => setCarteObjection(null)} />}
      {/* La ville dans un menu déroulant (15 nov. 2026, Jules) ; plus d'onglets de classeur. */}
      {!relances && !essaiSeul && !apresAppel && (() => {
        const ville = (
          <span className="flex w-full flex-wrap items-center gap-y-2">
            {/* Avec l'onglet « À relancer », les relances quittent le menu des villes : la liste dit qui relancer. */}
            <ChoixVille villes={villes} valeur={aRelancer?.actif ? null : onglet} onChoisir={(k) => { aRelancer?.fermer(); if (k !== onglet) choisir(k); }} essai={ESSAI} dues={relancesDues && !aRelancer ? DUES : null} nbDues={nbDues} />
            {/* « À relancer » à droite des villes (18 nov. 2026, Jules : « c'est là où on voit qui relancer ») : la liste
                partagée des relances dues ; un clic sur une ligne ouvre l'appel. */}
            {aRelancer && (
              <button type="button" onClick={() => (aRelancer.actif ? aRelancer.fermer() : aRelancer.ouvrir())} aria-pressed={aRelancer.actif}
                className={`ml-2.5 inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[14px] transition-colors max-md:h-10 ${aRelancer.actif ? "border-bord-vif bg-relief text-encre" : "border-bord-doux text-craie hover:border-bord-vif hover:text-encre"}`}
                style={aRelancer.actif ? undefined : { background: "transparent" }}>
                À relancer{nbDues ? <span className="tabular-nums text-ambre">{nbDues}</span> : null}
              </button>
            )}
            {/* L'avancement de la ville, à côté de son nom : on le voit monter en appelant. */}
            {/* Refonte du 4 déc. 2026 : une barre de 100 px, puis « 33 / 207 · 16 % », le compte en blanc. */}
            {c && !aRelancer?.actif && onglet !== ESSAI && onglet !== DUES && (
              <span className="ml-5 inline-flex items-center gap-2.5 max-md:hidden" title={`${c.appelees} agences appelées sur ${c.agences - c.mortes}`}>
                <span className="h-1.5 w-[100px] overflow-hidden rounded-full bg-ctl"><span className="block h-full rounded-full bg-encre" style={{ width: `${Math.min(100, c.fait_pourcent || 0)}%` }} /></span>
                <span className="whitespace-nowrap text-[14px] text-ardoise"><span className="font-titre tabular-nums text-encre">{c.appelees}</span> / {c.agences - c.mortes} · {c.fait_pourcent} %</span>
              </span>
            )}
            {/* La recherche (4 déc. 2026, maquette) : à droite de l'avancement, une agence ou une ville de toutes les listes. */}
            <span aria-hidden className="min-w-3 flex-1 max-md:hidden" />
            <RechercheAgence onChoisir={ouvrirTrouvee} />
          </span>
        );
        // Sur la ligne du titre « Prospection » quand la page lui fait une place (17 nov. 2026, Jules), sinon ici.
        return (
          <>
            {placeVille ? createPortal(ville, placeVille) : null}
            {(!placeVille || entete) && <div className="flex flex-wrap items-center gap-y-2">
              {!placeVille && ville}
              <span aria-hidden className="min-w-3 flex-1" />
              {entete && <span className="ml-3 flex-none self-center pb-1">{entete}</span>}
            </div>}
          </>
        );
      })()}

      {/* La page Relances (maquette du 4 déc. 2026) : sur la ligne du titre, la barre « 0 / 4 faites » puis la recherche. */}
      {relances && !apresAppel && placeVille && createPortal(
        <span className="flex w-full flex-wrap items-center gap-y-2">
          {lotRel.length > 0 && (
            <span className="inline-flex items-center gap-2.5 max-md:hidden" title={`${faitesRel} relances faites sur ${lotRel.length}`}>
              <span className="h-1.5 w-[100px] overflow-hidden rounded-full bg-ctl"><span className="block h-full rounded-full bg-pos transition-[width] duration-500" style={{ width: `${Math.round((faitesRel / lotRel.length) * 100)}%` }} /></span>
              <span className="whitespace-nowrap text-[14px] text-ardoise"><span className="font-titre tabular-nums text-encre">{faitesRel}</span> / {lotRel.length} faites</span>
            </span>
          )}
          <span aria-hidden className="min-w-3 flex-1 max-md:hidden" />
          <RechercheAgence onChoisir={ouvrirTrouvee} />
        </span>, placeVille)}

      {/* Tous les écrans, raisonnement et actions proposées compris, sur le fond des listes : la couleur de la barre choisie dans Compte, et ses points (9 oct. 2026). */}
      {aRelancer?.actif && <div className="pt-3">{aRelancer.contenu}</div>}
      {/* La file de la ville reste montée sous la liste « À relancer » : on la retrouve telle quelle en revenant. */}
      <div data-zone="listes" className={`flex flex-col gap-3 pt-3 ${aRelancer?.actif ? "hidden" : ""}`}>
        {/* La barre « Aujourd'hui » retirée (1er déc. 2026, Jules, sur la planche de la nouvelle page) : BarreDuJour reste. */}
        {(!relances && listes.isLoading) || ouvrir.isPending || (session && file.isLoading) ? <Chargement taille="grand" /> : null}
        {!relances && !listes.isLoading && !villes.length && onglet !== ESSAI && <p className="m-0 py-12 text-center text-[14px] text-brume">Aucune ville encore : lancez l'agent IA sur une ville, ou ouvrez l'onglet Essai.</p>}
        {relances && file.isError && <p className="m-0 py-12 text-center text-[14px] text-alerte">Cette relance n'a pas pu s'ouvrir : {file.error?.message || "erreur"}.</p>}

        {horsLigne > 0 && <p className="m-0 flex items-center gap-2 rounded-[12px] border border-ambre/40 px-4 py-2.5 text-[14px] text-ambre"><Loader2 className="h-3.5 w-3.5 animate-spin" />{pl(horsLigne, "envoi gardé", "envois gardés")} dans le téléphone : ils partent au retour du réseau.</p>}
        {enCoursSansIssue && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-ambre/40 px-4 py-3">
            <span className="text-[15px] text-ambre">Dernier appel sans issue : {enCoursSansIssue.agence.nom}</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => { setRappel({ ...enCoursSansIssue.agence }); setNotes(false); setEcran("issue"); }} className="rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre" style={{ background: "transparent" }}>Taper l'issue</button>
              <button type="button" onClick={() => retenirEnCours(null)} className="rounded-full border border-trait px-3.5 py-1.5 text-[13px] text-ardoise" style={{ background: "transparent" }}>Ignorer</button>
            </span>
          </div>
        )}

        {session && (c || relances) && (
          <>

            {session.essai && ecran === "fiche" && a && <ChoixScenario choisi={scenario} onJouer={(sc) => (sc.cle === LIBRE ? setScenario(LIBRE) : simuler(sc))} relancesDabord={essaiSeul} monday={mondayEssai} setMonday={setMondayEssai} />}
            {session.essai && ecran === "fiche" && !a && (
              <div className="flex flex-col items-center gap-3 py-12 text-center">
                <p className="m-0 text-[14px] text-craie">Les agences d'essai sont toutes appelées.</p>
                <button type="button" onClick={() => choisir(ESSAI)} className="h-8 max-md:h-10 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol">Recommencer l'essai</button>
              </div>
            )}
            {message && <p className="m-0 flex items-start gap-2.5 px-1 text-[14px] text-ardoise"><span className="text-menthe">✓</span><span className="min-w-0 break-words">{message}</span></p>}

            {/* Chaque écran entre en fondu, avec une légère montée (8 oct. 2026) : la clé change, l'animation rejoue. */}
            <div key={ecran === "analyse" && appel ? "actions" : ecran} className="flex flex-col gap-4 duration-500 ease-out animate-in fade-in-0 slide-in-from-bottom-2">
            {/* Ma session en haut (27 nov. 2026, Jules : « on arrive, en haut déjà Ma session, la carte on la voit en bas ») :
                la ligne, Commencer et les records ; les chiffres d'une session en cours restent sous la carte. */}
            {MA_SESSION_VISIBLE && ecran === "fiche" && !relances && !session.essai && (
              <MaSession session={session} ville={session.ville} progression={c ? { appelees: c.appelees, agences: c.agences - c.mortes } : null}
                onNouvelle={(sn) => setSessions((x) => ({ ...x, [onglet]: { id: sn.id, liste_id: sn.liste_id, ville: sn.ville, essai: !!sn.essai, debut: sn.debut } }))} />
            )}
            {/* La fiche et le panneau d'appel. */}
            {ecran === "fiche" && !a && !relances && !session.essai && <p className="m-0 py-12 text-center text-[14px] text-craie">Plus personne à appeler ici pour l'instant.</p>}
            {/* La carte d'appel à gauche, « Ensuite » à droite (1er déc. 2026, maquette de Jules).
                Une relance (mes relances) : le même dessin, « Relances du jour » à droite. */}
            {ecran === "fiche" && a && (
              <div className="contents">
                <div className="flex min-w-0 flex-col gap-4">
                  {ecran === "fiche" && a && (
                    <FicheAppel a={aCarte} siteLe={equipe.data?.site_le || null} relances={relances} recherches={recherches} essai={!!session.essai && scenario !== LIBRE}
                      choisi={contactChoisi} onChoisir={setChoisi}
                      onMicro={micro} onSansNotes={() => { setNotes(false); setEcran("issue"); }}
                      onResume={analyserResume} resumeEnCours={noter.isPending}
                      passerOuvert={passerOuvert} setPasserOuvert={setPasserOuvert} raisons={file.data?.raisons_passer} onPasser={(k) => (relances ? onSuivante?.() : rappel ? suivante() : passer.mutate(k))} passerEnCours={passer.isPending}
                      onSupprimer={rappel || relances ? null : () => setASupprimer({ id: a.id, nom: a.nom })}
                      onRetour={relances ? () => onRetour?.() : null}
                      onSupprimerRelance={relances && onSupprimerRelance ? () => onSupprimerRelance() : null}
                      onFait={relances && onSupprimerRelance && !session.essai ? faitRelance : null}
                      onSansConversation={session.essai && scenario !== LIBRE ? null : sansConversation}
                      rang={relances ? rangRelance : !rappel && c && onglet !== ESSAI ? { n: c.appelees + 1, total: c.agences - c.mortes } : null}
                      droite={relances && restantes ? { haut: restantes, bas: null, historiqueDansResume: lignesHisto(a), compacte: true, passer: onPasserRaison } : relances && pageRelances ? { historiqueACote: <HistoriqueRelance lignes={lignesHisto(a)} enCarte nom={nomLisible(a.nom)} /> } : relances ? { haut: <RelancesRestantes courante={relance?.cle || null} />, bas: <HistoriqueRelance lignes={lignesHisto(a)} /> } : { seule: <ColonneDroite agences={agences} rang={c && onglet !== ESSAI && !rappel ? c.appelees + 1 : null} restantes={c && onglet !== ESSAI && !rappel ? Math.max(0, c.agences - c.mortes - c.appelees - 1) : null} /> }} />
                  )}
                  {/* Le paquet de cartes (17 nov. 2026) laisse la place à « Ensuite », à droite (1er déc. 2026). */}
                </div>
                {/* Une relance, exactement comme une agence (1er déc. 2026, Jules : « on doit aussi avoir Passer et Ensuite ») :
                    à droite, les relances qui suivent dans mon lot, puis les relances du jour. */}
                {/* Un seul bloc pour une relance (1er déc. 2026, Jules : « fusionne Ensuite avec Relances du jour ») : les
                    relances du jour, celle ouverte marquée « En cours », les suivantes dessous. */}

              </div>
            )}
            {/* Les chiffres d'une session en cours (17 nov. 2026, maquette de Jules) : sous la carte, qui reste à portée. */}
            {MA_SESSION_VISIBLE && ecran === "fiche" && !relances && !session.essai && (
              <MaSession partie="bas" session={session} ville={session.ville} progression={c ? { appelees: c.appelees, agences: c.agences - c.mortes } : null}
                onNouvelle={(sn) => setSessions((x) => ({ ...x, [onglet]: { id: sn.id, liste_id: sn.liste_id, ville: sn.ville, essai: !!sn.essai, debut: sn.debut } }))} />
            )}

            {/* Pendant l'appel et la note d'après (21 oct. 2026, Jules) : la fiche de la liste, à l'identique, en ligne. */}
            {/* Pendant l'appel (refonte « tableau de bord », 4 déc. 2026, maquette de Jules) : l'en-tête de l'agence avec
                Raccrocher, la calculatrice et le plan ; la transcription en grand ; les notes, l'historique et la suite à
                droite. Rien ne change dans ce que fait l'appel. */}
            {ecran === "appel" && a && (
              <>
                <AppelEnCours a={a ? { ...a, ...enPlusRelance } : a} relances={relances} courante={relance?.cle || null} apres={relances ? null : <><Ensuite agences={agences} rang={c && onglet !== ESSAI && !rappel ? c.appelees + 1 : null} restantes={c && onglet !== ESSAI && !rappel ? Math.max(0, c.agences - c.mortes - c.appelees - 1) : null} /></>} personne={contactChoisi && !contactChoisi.standard ? contactChoisi : null}
                  rang={relances ? rangRelance : !rappel && c && onglet !== ESSAI ? { n: c.appelees + 1, total: c.agences - c.mortes } : null}
                  duree={secondes} onRaccrocher={raccrocher} onAnnuler={annulerAppel} onPasDeReponse={pasDeReponse} onMessageLaisse={messageLaisse} onIssue={issueEnLigne} occupe={noter.isPending}
                  agences={agences} notes={notesAppel} setNotes={setNotesAppel} mots={notes ? motsTranscrits : 0}
                  enregistrement={!notes ? "Sans enregistrement" : !simule && moi?.role === "admin" ? "Appel et écran enregistrés" : simule ? "Essai, rien n'est enregistré" : "Appel enregistré"}
                  transcription={<TranscriptionParVoix grand lignes={lignesVoix.lignes} enCours={lignesVoix.enCours} nomAutre={nomAutre}
                    onCorriger={(cles, qui) => setVoixCorrigees((v) => ({ ...v, ...Object.fromEntries(cles.map((k) => [k, qui])) }))}
                    notes={notes} rates={direct.filter((x) => x.etat === "echec").length} voix={voix} />}
                  // En temps réel, le texte vient du flux, pas des morceaux (16 nov. 2026, Jules : « la calculatrice quand on parle de prix ») ;
                  // le lieu à côté de la calculatrice (17 nov. 2026, Jules) : la carte s'ouvre dès qu'une adresse est dite.
                  outils={<CalculatriceEnLigne rond textes={[...lignesVoix.lignes.map((l) => l.texte), lignesVoix.enCours?.texte || "", notesAppel]}
                    avant={<LieuEnLigne rond textes={[...lignesVoix.lignes.map((l) => l.texte), notesAppel]} ville={String(a?.lieu || "").split(" · ")[0] || null} />} />} />
              </>
            )}

            {/* Au raccrochage : l'issue, tapée par l'analyste. */}
            {ecran === "issue" && a && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] items-stretch gap-5">
                <CarteAgence a={a} recherches={[]} cahier={[]} />
                <div className="flex flex-col gap-3 rounded-[12px] border border-trait bg-transparent p-6">
                  <div className="flex items-baseline justify-between"><span className="text-[15px] text-encre">Appel terminé</span></div>
                  {notes ? <span className="text-[13px] text-menthe">✓ Notes enregistrées</span> : <span className="text-[13px] text-ardoise">Sans notes : l'issue suffit</span>}
                  {!rappel && <button type="button" onClick={rappeler} className="self-start p-0 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>L'appel a coupé ? Rappeler</button>}
                  {surUnBien ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {ISSUES_BIEN.map(([k, l, simple]) => (
                        <button key={k} type="button" disabled={noter.isPending} onClick={() => choisirIssue(k, simple)}
                          className={k === "agent_prevenu" ? "col-span-2 h-8 max-md:h-[72px] rounded-full bg-menthe text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50" : bouton} style={k === "agent_prevenu" ? undefined : { background: "transparent" }}>{l}</button>
                      ))}
                    </div>
                  ) : (<>
                  <span className={`${etiquette} mt-3`}>Personne au bout du fil</span>
                  <div className="grid grid-cols-2 gap-2">
                    {ISSUES_NON_ABOUTIES.map(([k, l, simple]) => <button key={k} type="button" disabled={noter.isPending} onClick={() => choisirIssue(k, simple)} className={bouton} style={{ background: "transparent" }}>{l}</button>)}
                  </div>
                  <span className={`${etiquette} mt-3`}>On s'est parlé</span>
                  <button type="button" disabled={noter.isPending} onClick={() => choisirIssue("pas_de_murs", false)} className="h-8 max-md:h-[72px] rounded-full bg-menthe text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">Pas de bien pour l'instant</button>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" disabled={noter.isPending} onClick={() => choisirIssue("a_des_murs", false)} className="h-8 max-md:h-14 rounded-full border border-menthe/60 text-[13.5px] text-menthe hover:bg-menthe/10 disabled:opacity-50" style={{ background: "transparent" }}>A un bien intéressant</button>
                    <button type="button" disabled={noter.isPending} onClick={() => choisirIssue("pas_interesse", false)} className="h-8 max-md:h-14 rounded-full border border-trait text-[13.5px] text-encre hover:bg-relief disabled:opacity-50" style={{ background: "transparent" }}>Pas intéressé</button>
                  </div>
                  </>)}
                  {noter.isPending && <p className="m-0 flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Je note…</p>}
                </div>
              </div>
            )}

            {/* AK lit l'appel : sa chaîne de raisonnement, étape par étape, au moment où il la fait. */}
            {/* L'écran de raisonnement (9 oct. 2026) : le raisonnement seul, au milieu, sur le fond des listes ; pas de transcription. */}

            {/* Après l'appel (9 nov. 2026, Jules) : le vrai chat à gauche, les actions à droite ; il reste ouvert pendant que les actions se refont. */}
            {/* Dès le raccrochage (15 nov. 2026, Jules) : le chat, titré de l'appel ; la lecture s'y déroule, étapes et balayage
                dans le message de l'assistant, avant même que l'appel soit noté ; puis les actions prennent sa place. */}
            {((ecran === "actions" && appel) || ecran === "analyse") && a && (
              <EcranApresAppel key={a.id} appel={appel} personneAppel={personneAppel} issue={issue} coches={coches} setCoches={setCoches} mail={mail} setMail={setMail}
                relanceLe={relanceLe} setRelanceLe={setRelanceLe} relance2Le={relance2Le} setRelance2Le={setRelance2Le} edits={edits} setEdits={setEdits} voirTranscription={voirTranscription} enRelecture={ecran === "analyse"}
                annonce={annonce} onRefaire={refaireActions} onLancer={() => setLancement((n) => n + 1)}
                titre={nomLisible(enPlusRelance.titre || a.nom)} sousTitre={sousTitreAppel} onTranscription={() => setVoirTranscription((x) => !x)}
                transcription={<div className="flex flex-col gap-4"><ChaineRepliee etapes={etapesFinies} /><PanneauTranscription direct={direct} notes={!appel?.sans_details} fin={null} nu /></div>}>
                {ecran === "analyse" || !appel ? <ChaineEtapes etapes={chaine.etapes} nu /> : (
                  <SequenceActions appel={appel} agence={a} issue={issue} coches={coches} setCoches={setCoches} mail={mail} setMail={setMail}
                    personnes={contacts} choisiAvant={contactChoisi && !contactChoisi.standard ? contactChoisi.id : null} entendu={personneAppel}
                    relanceLe={relanceLe} setRelanceLe={setRelanceLe} relance2Le={relance2Le} setRelance2Le={setRelance2Le} ligneMonday={ligneMonday} setLigneMonday={setLigneMonday}
                    edits={edits} setEdits={setEdits} lancement={lancement} onLancementRefuse={(contenu) => setAnnonce({ id: Date.now(), contenu })} onChangerIssue={changerIssue} changementEnCours={noter.isPending} issuesEnPlus={surUnBien ? { agent_prevenu: "Agent prévenu" } : null}
                    onLancer={(o) => { depuisFenetre.current = !!o?.depuisFenetre; etapesVues.current = o?.vues || []; valider.mutate(); }} envoi={valider.isPending}
                    envoiFenetre={recu ? { recu: r, annulerDans, onAnnuler: () => annuler.mutate(), annulation: annuler.isPending, onBrouillon: () => ouvrirBrouillon(appel.id, r?.mail?.mailto), onChoisirLigne: (choix) => ligne.mutate({ id: appel.id, choix }) } : null}
                    onQuitterEnvoi={() => { depuisFenetre.current = false; setEcran("recu"); }} />
                )}
              </EcranApresAppel>
            )}

            {/* Le reçu : chaque coche est une relecture. Dix secondes pour annuler. */}
            {ecran === "recu" && r && (
              <div className="flex w-full max-w-[620px] flex-col gap-3.5 self-center rounded-[12px] border border-trait bg-transparent p-4">
                <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
                  <LigneRecu l={r.monday ? { ...r.monday, texte: r.monday.etat === "ok" ? `Twenty CRM : ${r.monday.texte}` : r.monday.texte } : null} lien={r.monday?.etat === "ok" ? r.monday.lien : null}>
                    {r.monday?.etat === "doute" && <ChoixLigne candidates={r.monday.candidates || []} occupe={ligne.isPending} onChoisir={(choix) => ligne.mutate({ id: appel.id, choix })} />}
                  </LigneRecu>
                  <LigneRecu l={r.mail} detail={r.mail?.detail || null}>
                    {r.mail?.etat === "brouillon" && <button type="button" onClick={() => ouvrirBrouillon(appel.id, r.mail.mailto)} className="ml-7 mt-2 rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre" style={{ background: "transparent" }}>Ouvrir le brouillon</button>}
                  </LigneRecu>
                  <LigneRecu l={r.diffusion} />
                  <LigneRecu l={r.relance} />
                  {(r.extras || []).map((x, i) => <LigneRecu key={i} l={x} />)}
                </ul>
                <div className="mt-1.5 flex items-center justify-between gap-3 border-t border-trait pt-4">
                  {annulerDans > 0 ? <button type="button" onClick={() => annuler.mutate()} disabled={annuler.isPending} className="rounded-full border border-trait px-[18px] py-2.5 text-[14px] text-encre hover:bg-surface disabled:opacity-50" style={{ background: "transparent" }}>{annuler.isPending ? "Annulation…" : `Annuler · ${annulerDans} s`}</button> : <span />}
                  {relances ? (
                    <span className="flex flex-wrap items-center justify-end gap-2">
                      <button type="button" onClick={() => { clearInterval(compte.current); onRetour?.(); }} className="h-8 max-md:h-10 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Retour à la liste</button>
                      <button type="button" onClick={() => { clearInterval(compte.current); onSuivante?.(); }} className="h-8 max-md:h-10 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol">Relance suivante</button>
                    </span>
                  ) : <button type="button" onClick={() => { clearInterval(compte.current); suivante(); }} className="p-0 text-[14px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Agence suivante →</button>}
                </div>
              </div>
            )}

            {/* Tout est envoyé : la ligne fait le tour du texte en cinq secondes, puis on passe à la suivante. */}
            {ecran === "prepare" && <ToutPrepare phrase={phrasePrepare} lignes={lignesPrepare} onSuivant={apresPrepare} />}

            {/* Relances : l'issue est notée (sans réponse, hors ligne) ; on enchaîne ou on revient à la liste. */}
            {ecran === "fait" && relances && (
              <div className="flex w-full max-w-[620px] flex-col gap-5 self-center rounded-[12px] border border-trait bg-transparent p-4">
                <p className="m-0 flex items-start gap-3 text-[16px] leading-[1.45] text-encre"><span className="text-menthe">✓</span><span className="min-w-0 break-words">{fait}</span></p>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-trait pt-4">
                  <button type="button" onClick={() => onRetour?.()} className="h-8 max-md:h-10 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Retour à la liste</button>
                  <button type="button" onClick={() => onSuivante?.()} className="h-8 max-md:h-10 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol">Relance suivante</button>
                </div>
              </div>
            )}

            {/* La fin de session. */}
            {ecran === "fin" && recap.data && (
              <div className="flex flex-col gap-[18px] rounded-[12px] border border-trait bg-transparent p-4">
                <p className="m-0 text-[26px] text-encre">Session {recap.data.ville} · {duree(session.debut, horloge)}</p>
                <p className="m-0 text-[16px] leading-[1.7] text-craie">
                  {pl(recap.data.appels, "appel")} · {recap.data.par_issue?.pas_de_reponse ?? 0} sans réponse · {recap.data.par_issue?.repondeur ?? 0} répondeur · {recap.data.pas_de_bien} pas de bien pour l'instant · {recap.data.a_un_bien} avec un bien · {recap.data.pas_interesses} pas intéressé{recap.data.pas_interesses > 1 ? "s" : ""}<br />
                  {pl(recap.data.mails_envoyes, "mail envoyé", "mails envoyés")} · {pl(recap.data.diffusion, "ajout à la liste", "ajouts à la liste")} · {pl(recap.data.relances, "relance planifiée", "relances planifiées")}
                </p>
                {recap.data.progression && (
                  <div className="flex flex-col gap-2">
                    <p className="m-0 text-[15px] text-encre">{recap.data.progression.texte}</p>
                    <span className="h-[5px] overflow-hidden rounded-full bg-encre/[0.12]"><span className="block h-full bg-menthe" style={{ width: `${recap.data.progression.agences ? Math.round((recap.data.progression.contactees / recap.data.progression.agences) * 100) : 0}%` }} /></span>
                  </div>
                )}
                {(recap.data.echecs || []).map((x) => (
                  <div key={`${x.appel_id}-${x.quoi}`} className="flex flex-col gap-2 rounded-[12px] border border-ambre/40 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="min-w-0 break-words text-[15px] text-ambre">{x.texte}</span>
                      {x.quoi === "mail" && <button type="button" onClick={() => renvoyer.mutate(x.appel_id)} disabled={renvoyer.isPending} className="rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre disabled:opacity-50" style={{ background: "transparent" }}>Renvoyer</button>}
                      {x.quoi === "brouillon" && <button type="button" onClick={() => ouvrirBrouillon(x.appel_id, x.mailto)} className="rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre" style={{ background: "transparent" }}>Ouvrir le brouillon</button>}
                      {x.quoi === "monday" && <button type="button" onClick={() => reessayer.mutate(x.appel_id)} disabled={reessayer.isPending} className="rounded-full border border-ambre/40 px-3.5 py-1.5 text-[13px] text-ambre disabled:opacity-50" style={{ background: "transparent" }}>{reessayer.isPending ? "…" : "Réessayer"}</button>}
                    </div>
                    {x.quoi === "monday_ligne" && <ChoixLigne candidates={x.candidates || []} occupe={ligne.isPending} onChoisir={(choix) => ligne.mutate({ id: x.appel_id, choix })} />}
                  </div>
                ))}
                <p className="m-0 flex gap-2.5 text-[15px] text-craie">
                  <span className={recap.data.monday_a_jour ? "text-menthe" : "text-ambre"}>{recap.data.monday_a_jour ? "✓" : "!"}</span>
                  {session.essai ? (mondayEssai ? "Essai : Twenty CRM écrit sur les lignes « (Essai) », aucun mail n'est parti." : "Essai : rien n'a été écrit dans Twenty CRM, aucun mail n'est parti.") : recap.data.monday_a_jour ? "Tout est à jour dans Twenty CRM" : `${pl(recap.data.monday_en_attente, "ligne Twenty CRM", "lignes Twenty CRM")} en attente : nouvel essai automatique`}
                </p>
                <button type="button" onClick={() => setEcran("fiche")} className="self-start rounded-full border border-trait px-[18px] py-2.5 text-[14px] text-encre hover:bg-surface" style={{ background: "transparent" }}>Reprendre la session</button>
              </div>
            )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
