import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileText, Loader2, MessageSquare, MoreHorizontal, Pencil, Plus, RefreshCw, Redo2, Trash2, Undo2, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import TexteEnPlace from "@/components/ui/texte-en-place";
import NoteCellule, { useNotesTableaux } from "@/components/preanalyse/NoteCellule";
import { valeurCourte } from "../../../server/socle/valeur-courte.js";
import { SourceSeule, Visionneuse, nomLisible } from "@/components/preanalyse/AnalyseDocuments";
import ResolutionsAG from "@/components/preanalyse/ResolutionsAG";
import Immeuble3D from "@/components/preanalyse/Immeuble3D";
import { VERRE } from "@/lib/verre";
import { useDireIA } from "@/lib/nom-assistant";
import { colonnesVisibles, deplacerColonne, useColonnesAnalyse } from "@/lib/colonnes-analyse";
import MiniaturePiece, { DocumentClassique } from "@/components/preanalyse/MiniaturePiece";

// L'analyse pièce par pièce (29 oct. 2026, Jules) : les pièces se déposent dans la Data Room, une zone par
// type (DepotsDossier.jsx) ; les onglets Bail, Quittances, Copropriété et
// Diagnostics montrent les grilles case par case. Un clic sur une case ouvre à droite la pièce à la
// page, le passage surligné, et ce que l'analyste peut faire de la case. Voir server/deal/analyse-pieces.js.

const cle = (dealId) => ["analyse-pieces", dealId];

export function useAnalysePieces(dealId, { enabled = true } = {}) {
  return useQuery({
    queryKey: cle(dealId),
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces`),
    enabled: !!dealId && enabled,
    // Tant qu'une pièce se lit, l'écran se met à jour seul.
    // Et pendant que Klock dessine l'immeuble (28 déc. 2026) : il apparaît sans recharger.
    refetchInterval: (q) => (q.state.data?.en_lecture ? 3000 : q.state.data?.immeuble?.demande?.statut === "en_attente" ? 20000 : false),
    staleTime: 30 * 1000,
  });
}

export function useGeste(dealId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ chemin, corps, form }) =>
      base44.request("POST", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/${chemin}`, form ? { body: form, isForm: true } : { body: corps || {} }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: cle(dealId) });
      queryClient.invalidateQueries({ queryKey: ["bien-analyse", dealId] });
      queryClient.invalidateQueries({ queryKey: ["versions-dossier", dealId] });
    },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });
}

/**
 * Retour et Avant d'un dossier (29 oct. 2026, Jules) : à droite de « Tous les dossiers », ils défont et refont les
 * versions du dossier (chaque geste sur une case du tableau), comme Annuler et Rétablir ; ⌘Z et ⇧⌘Z aussi.
 */
export function FlechesVersions({ dealId }) {
  const q = useQuery({
    queryKey: ["versions-dossier", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/versions`),
    enabled: !!dealId,
  });
  const geste = useGeste(dealId);
  const n = q.data || { annuler: 0, retablir: 0 };
  const changer = (sens) => { if (!geste.isPending && n[sens]) geste.mutate({ chemin: `versions/${sens}` }); };
  useEffect(() => {
    const touche = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const cible = e.target;
      if (cible?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(cible?.tagName)) return;
      e.preventDefault();
      changer(e.shiftKey ? "retablir" : "annuler");
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });
  // À la hauteur de la recherche de l'en-tête, 44 px (5 déc. 2026, Jules : « tous les boutons de la même hauteur que la barre de recherche »).
  const rond = "k-btn k-btn--verre k-btn--rond text-encre disabled:pointer-events-none disabled:opacity-35";
  return (
    <div className="flex flex-none items-center gap-1.5">
      <button type="button" onClick={() => changer("annuler")} disabled={!n.annuler || geste.isPending} aria-label="Annuler" title="Annuler (⌘Z)" className={rond}>
        <Undo2 className="h-4 w-4" />
      </button>
      <button type="button" onClick={() => changer("retablir")} disabled={!n.retablir || geste.isPending} aria-label="Rétablir" title="Rétablir (⇧⌘Z)" className={rond}>
        <Redo2 className="h-4 w-4" />
      </button>
    </div>
  );
}

// --- Une case modifiable et son état à trois choix (29 oct. 2026, Jules : « tout dans le tableau doit être modifiable ;
// l'état change en modifié par Nora ; il y en a trois, lue par l'IA, modifié par et OK »). Partagé par les grilles et
// l'onglet Bien (TableauBienAnalyse.jsx).
export const prenom = (email) => { const t = String(email || "").split("@")[0].split(/[._-]/)[0]; return t ? t[0].toUpperCase() + t.slice(1) : "l'équipe"; };

/** La valeur d'une case : on écrit directement dedans (29 oct. 2026, Jules), Entrée ou quitter la case enregistre. */
export function ValeurModifiable({ valeur, vide = "Non trouvé", onEnregistrer, occupe = false, apres = null, bande = null, grande = false }) {
  return (
    <div className={`min-w-0 ${bande ? "relative pr-5" : ""}`}>
      {/* Une case vidée s'enregistre aussi (3 déc. 2026, Jules : « l'IA avait scrapé quelque chose et je veux vider la case,
          elle ne me laisse pas faire ») : TexteEnPlace n'appelle que si le texte a changé. */}
      <TexteEnPlace valeur={valeur || ""} placeholder={vide} onEnregistrer={onEnregistrer}
        className={`whitespace-pre-line text-encre placeholder:text-brume max-md:text-[16px] ${grande ? "text-[15px] leading-[22px]" : "text-[13.5px] leading-[1.4]"}`} />
      {apres}
      {bande}
    </div>
  );
}

/**
 * L'état d'une case, deux seulement (29 oct. 2026, Jules) : grise « Lu par l'IA », verte « OK ». Une valeur modifiée
 * passe en OK ; un clic sur la case fait passer de l'un à l'autre, sans menu. Toute la case prend la couleur (jeton
 * fixe `vert`, qui ne suit pas l'accent choisi dans Compte). Une case sans valeur ne tourne pas ; une case « corrigée »
 * d'avant se lit OK. `defaut` : le mot et la teinte d'une case sans valeur (Non trouvé, Pièce absente).
 */
export const SUIVANT = { ia: "verifie", corrige: "ia", verifie: "ia" };
export function EtatTrois({ etat, par, valeur, defaut, onChoix, occupe = false }) {
  const dire = useDireIA();
  const tourne = ["ia", "corrige", "verifie"].includes(etat) && !!valeur;
  const [mot, classe] = etat === "verifie" || etat === "corrige" ? ["OK", "bg-vert/15 text-vert"]
    : etat === "ia" ? [dire("Lu par l'IA"), "bg-rail-actif text-encre"]
    : [defaut[0], String(defaut[1] || "").split(" ").filter((c) => !c.startsWith("bg-")).join(" ")];
  const suivant = () => { if (tourne && !occupe) onChoix(SUIVANT[etat]); };
  return (
    <div role={tourne ? "button" : undefined} tabIndex={tourne ? 0 : undefined} aria-disabled={occupe || undefined}
      title={tourne ? `Cliquer : ${SUIVANT[etat] === "ia" ? dire("Lu par l'IA") : "OK"}` : undefined}
      onClick={(e) => { e.stopPropagation(); suivant(); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); suivant(); } }}
      className={`select-none text-[13px] transition-colors max-lg:rounded-[10px] max-lg:px-3 max-lg:py-2 ${tourne ? "cursor-pointer hover:brightness-110" : ""} ${occupe ? "opacity-70" : ""} ${classe}`}>
      {mot}
    </div>
  );
}

/**
 * La case du nom de la ligne porte l'état (30 oct. 2026, Jules : « gris si c'est lu par l'IA, vert si c'est vérifié,
 * on clique et c'est simple ») : toute la case en sable `lu-ia/25` (lu par l'IA) ou `menthe/15` (vérifié : l'accent choisi
 * dans Compte, à la place du vert fixe depuis le 3 nov. 2026, Jules), un clic fait passer
 * de l'un à l'autre ; sans valeur, la case reste neutre et ne se clique pas. La source s'ouvre par sa vignette.
 */
export function CaseNom({ libelle, etat, par, valeur, onChoix, occupe = false }) {
  const dire = useDireIA();
  const tourne = !!valeur && ["ia", "corrige", "verifie"].includes(etat);
  const ok = etat === "verifie" || etat === "corrige";
  const mot = dire(!tourne ? null : ok ? `Vérifié${par ? ` par ${prenom(par)}` : ""} · cliquer pour revenir à « lu par l'IA »` : "Lu par l'IA · cliquer quand c'est vérifié");
  return (
    <button type="button" disabled={!tourne || occupe} title={mot || undefined} aria-pressed={tourne ? ok : undefined}
      onClick={(e) => { e.stopPropagation(); if (tourne) onChoix(SUIVANT[etat]); }}
      className={`m-0 select-none text-left text-[13.5px] leading-[1.4] text-encre transition-colors max-lg:rounded-[10px] max-lg:px-3 max-lg:py-2 disabled:cursor-default ${!tourne ? "" : ok ? "bg-menthe/15 hover:bg-menthe/25" : "bg-lu-ia/25 hover:bg-lu-ia/35"}`}
      style={tourne ? undefined : { background: "transparent" }}>
      {libelle}
    </button>
  );
}

/** Le geste d'un choix d'état ou d'une saisie, en appel à la case. */
// Revenir à OK remet la valeur saisie à la main s'il y en a une ; modifier une valeur la met en OK (`main`).
export const corpsDuChoix = (id, valeur, valeurMain = null) => (id === "ia" ? { action: "reinitialiser" } : { action: "verifier", valeur: valeurMain || valeur });
// Vide : la personne dit qu'il n'y a rien (« introuvable », signé), la lecture de l'IA ne revient pas.
export const corpsDeLaSaisie = (valeur) => (String(valeur ?? "").trim() ? { action: "verifier", valeur, main: true } : { action: "introuvable" });

const date = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
const qui = (email) => (email ? email.split("@")[0] : "l'équipe");

// --- Les grilles d'un onglet ------------------------------------------------------------------------------
export const ETAT = {
  ia: ["Lu par l'IA", "bg-rail-actif text-encre", true],
  verifie: ["Vérifiée", "text-menthe", false],
  corrige: ["Corrigée", "text-menthe", false],
  introuvable: ["Introuvable", "text-encre", false],
  manquant: ["Pièce absente", "text-encre", false],
  lecture: ["Lecture…", "text-encre", false],
  non_lu: ["Pas encore lue", "text-encre", false],
};
// La colonne Notes, en dernier (29 oct. 2026, Jules : « une nouvelle colonne dans les tableaux », pas un onglet).
export const COLONNES = "grid-cols-[minmax(0,2fr)_minmax(130px,0.8fr)_minmax(150px,0.9fr)_minmax(120px,0.8fr)]";
// Le volet de la pièce ouvert, le tableau se range à sa gauche sans la colonne Notes (26 nov. 2026, Jules : « ça cache le
// tableau ») : la case, sa valeur, ses sources ; les notes reviennent à la fermeture.
export const COLONNES_VOLET = "grid-cols-[minmax(0,2fr)_minmax(110px,0.8fr)_minmax(120px,0.9fr)]";
// La largeur du volet sur ordinateur (sm:w-[clamp(440px,38vw,640px)]) : plus étroit depuis que le tableau se range à côté
// (5 déc. 2026) : 640 px sur un grand écran, 38 % en dessous, 440 au moins.
const largeurVolet = (w) => Math.min(640, Math.max(440, w * 0.38));

/** La marge à droite qui garde le tableau hors du volet ouvert (ordinateur seulement ; au téléphone, le volet couvre tout). */
function useMargeVolet(ouvert) {
  const ref = useRef(null);
  const [marge, setMarge] = useState(0);
  useLayoutEffect(() => {
    if (!ouvert) { setMarge(0); return undefined; }
    const mesurer = () => {
      const el = ref.current;
      const w = window.innerWidth;
      if (!el || w < 1024) { setMarge(0); return; }
      // Le bord droit sans la marge déjà posée : la mesure ne dépend pas d'elle-même.
      const droite = el.getBoundingClientRect().right + (parseFloat(el.style.marginRight) || 0);
      setMarge(Math.max(0, Math.round(droite - (w - largeurVolet(w)) + 24)));
    };
    mesurer();
    window.addEventListener("resize", mesurer);
    return () => window.removeEventListener("resize", mesurer);
  }, [ouvert]);
  return [ref, marge];
}
// Des traits verticaux entre les colonnes (29 oct. 2026, Jules) ; au téléphone, une colonne, sans trait.
// Le remplissage est dans les cellules, pas dans la ligne : les traits courent d'une ligne à l'autre sans coupure.
// Des traits un peu plus marqués que le filet courant (29 oct. 2026, Jules) : `bord-doux`.
// Le dessin commun des tableaux de l'Analyse (5 déc. 2026, Jules : « tous les tableaux de l'analyse, le même design, le
// nouveau ») : celui de la maquette « Bail » ; carte `k-card` de 28 px, en-tête 12 px `ardoise`, lignes 15/22 px avec un
// filet `trait` en haut, `px-[22px] py-3.5`, sans traits verticaux ni cases teintées. Les PV d'AG, le Marché et les
// outils le prennent par ces quatre classes ; les grilles des pièces l'écrivent en direct (GRILLE_PIECES).
export const CELLULES = "gap-4 px-[22px] max-lg:gap-y-1.5";
export const CADRE_GRILLE = "k-card relative";
export const ENTETE_GRILLE = "pb-2.5 pt-4 text-[12px] text-ardoise max-lg:hidden";
export const LIGNE_GRILLE = "items-start border-t border-trait py-3.5 text-[15px] leading-[22px] transition-colors hover:bg-encre/[0.025] max-lg:grid-cols-1";
// La source se nomme par sa pièce, pas par son fichier (« Bail p. 4 », pas « doc0165…pdf »).
const TYPE_COURT = { bail: "Bail", avenants: "Avenant", quittances: "Quittance", pv_ag: "PV d'AG", rcp: "Règlement", diagnostics: "Diagnostic", taxe_fonciere: "Taxe foncière", kbis: "Kbis" };

/** Une source sur une ligne (9 nov. 2026, Jules) : une petite icône, le nom de la pièce et sa page ; un clic ouvre le passage. */
export function LigneSource({ titre, page, alerte = false, onClick, grande = false }) {
  if (grande) {
    // À la maquette « Bail » (5 déc. 2026, Jules) : l'icône et la page en `ardoise`, le nom de la pièce en `encre`, 14 px.
    return (
      <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick(); }} title={`${titre}${page ? ` · page ${page}` : ""}`} aria-label={`Ouvrir ${titre}${page ? `, page ${page}` : ""}`}
        className="group/source flex w-full min-w-0 items-center gap-1.5 text-left text-[14px] leading-[22px] text-ardoise" style={{ background: "transparent" }}>
        <FileText className={`h-3.5 w-3.5 flex-none ${alerte ? "text-ambre" : ""}`} strokeWidth={1.7} />
        <span className="min-w-0 truncate text-encre group-hover/source:underline">{titre}</span>
        {page ? <span className="flex-none">· p. {page}</span> : null}
      </button>
    );
  }
  return (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick(); }} title={`${titre}${page ? ` · page ${page}` : ""}`} aria-label={`Ouvrir ${titre}${page ? `, page ${page}` : ""}`}
      className="flex w-full min-w-0 items-center gap-1.5 text-left text-[12.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>
      <FileText className={`h-3.5 w-3.5 flex-none ${alerte ? "text-ambre" : ""}`} strokeWidth={1.7} />
      <span className="min-w-0 truncate">{titre}{page ? ` · p. ${page}` : ""}</span>
    </button>
  );
}

function Sources({ sources, retenue, onOuvrir, grande = false }) {
  const [tout, setTout] = useState(false);
  if (!sources.length) return grande ? <span className="text-[14px] leading-[22px] text-ardoise">—</span> : <div />;
  const ordre = [...sources].sort((a, b) => (b.document_id === retenue) - (a.document_id === retenue));
  const titre = (x) => x.document_titre || TYPE_COURT[x.type] || "Pièce";
  const vues = tout ? ordre : ordre.slice(0, 1);
  return (
    <div className="min-w-0 space-y-1">
      {vues.map((x) => <LigneSource key={x.document_id} grande={grande} titre={titre(x)} page={x.page} alerte={x.verifiee === false} onClick={() => onOuvrir(x)} />)}
      {ordre.length > 1 && <button type="button" onClick={(ev) => { ev.stopPropagation(); setTout((v) => !v); }} className="text-[12px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>{tout ? "Moins" : `+ ${ordre.length - 1}`}</button>}
    </div>
  );
}

// La note de l'IA (30 oct. 2026, Jules) : ce que la règle ou la relecture signale ne s'écrit plus en orange sous la
// valeur ; il passe dans la colonne Notes. Elle ne se montre que sur une ligne lue par l'IA (sable) : dès que la ligne
// est verte (vérifiée, ou valeur modifiée), elle disparaît ; revenue en sable, elle revient (30 oct. 2026, Jules).
const noteIA = (l) => (["verifie", "corrige"].includes(l.statut) ? null : [
  l.alerte?.motif,
  l.a_choisir ? "Les pièces ne disent pas la même chose : choisissez celle à retenir." : null,
  l.relue ? `La relecture lit autre chose : « ${String(l.relue).slice(0, 80)} ».` : null,
].filter(Boolean).join(" ") || null);

/** Le bloc Note de l'analyste et Sources hors des grilles (Sommaire, Marché…) : il ouvre lui-même la pièce cliquée. */
export function NoteDeLaPartie({ dossier, partie, pieces = [], placeholder = null, videSources }) {
  const [ouverte, setOuverte] = useState(null);
  if (!dossier?.deal_id) return null;
  return (
    <>
      <NotesEtSources dossier={dossier} onglet={partie} pieces={pieces} placeholder={placeholder} videSources={videSources}
        onOuvrir={(x) => setOuverte({ seul: true, doc: { id: x.document_id, nom: x.document_nom, url: x.document_url, mime: x.mime } })} />
      {ouverte && <PanneauPiece dealId={dossier.deal_id} ouverte={ouverte} onChange={setOuverte} onFermer={() => setOuverte(null)} />}
    </>
  );
}

/**
 * « Ajouter une pièce » (30 oct. 2026, Jules : « sans être obligé d'aller dans la Data Room ») : la pièce se range
 * d'elle-même dans l'emplacement de la grille (le bail dans « Bail », l'avis dans « Avis de taxe foncière »…), puis se lit.
 */
export function AjouterPiece({ dealId, type }) {
  const queryClient = useQueryClient();
  const ref = useRef(null);
  const [occupe, setOccupe] = useState(false);
  const importer = async (fichiers) => {
    if (!fichiers.length) return;
    setOccupe(true);
    try {
      const form = new FormData();
      for (const f of fichiers) { form.append("fichiers", f); form.append("noms", f.name); }
      const url = (chemin) => `/api/preanalyse/dossiers/${dealId}/analyse-pieces/${chemin}`;
      const r = await base44.request("POST", url(`emplacements/${type}`), { body: form, isForm: true });
      for (const id of r?.documents || []) await base44.request("POST", url(`documents/${id}/relire`), { body: {} });
      toast.success(fichiers.length > 1 ? `${fichiers.length} pièces ajoutées, lecture en cours` : "Pièce ajoutée, lecture en cours");
      queryClient.invalidateQueries({ queryKey: cle(dealId) });
      queryClient.invalidateQueries({ queryKey: ["depots", dealId] });
    } catch (e) { toast.error(e?.message || "Import impossible"); }
    setOccupe(false);
  };
  return (
    <>
      <input ref={ref} type="file" multiple className="hidden" onChange={(ev) => { importer([...ev.target.files]); ev.target.value = ""; }} />
      <button type="button" onClick={() => ref.current?.click()} disabled={occupe}
        // Le fond de la barre de recherche (5 déc. 2026, Jules) : le verre `k-btn--verre`.
        className="k-btn k-btn--verre !h-9 flex-none !gap-1.5 !px-3.5 !text-[13.5px] disabled:opacity-60 max-md:!h-10">
        {occupe ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Ajouter une pièce
      </button>
    </>
  );
}

const MOT_PARTIE = { bail: "du bail", quittances: "des quittances", copropriete: "de la copropriété", diagnostics: "des diagnostics", sommaire: "du dossier", marche: "du marché" };
/** La clé d'une partie pour sa note (« libre:ab-12 » → « libre_ab-12 ») : le serveur n'accepte que lettres, chiffres, _ et -. */
export const clePartie = (id) => String(id || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 60);

/**
 * Les notes de l'analyse et les sources, en tête de la partie (16 déc. 2026, Jules : « dans l'analyse, un truc en haut comme
 * dans la préanalyse, avec les notes de l'analyste, et à droite les sources ») : à gauche un texte libre, signé et daté,
 * gardé par partie sur le dossier (notes_analyse) ; à droite la première page de chaque pièce de la partie, un clic l'ouvre.
 */
// Le même bloc dans toutes les parties de l'Analyse (28 déc. 2026, Jules : « il faut que ce soit tous comme Diagnostics :
// Note de l'analyste, et en dessous le champ, pareil pour Sources ») : exporté, `placeholder` et `videSources` au choix.
export function NotesEtSources({ dossier, onglet, pieces, onOuvrir, placeholder = null, videSources = "Pas encore de pièce dans la Data Room" }) {
  const queryClient = useQueryClient();
  const note = dossier?.notes_analyse?.[onglet] || null;
  const initial = note?.texte || "";
  const [texte, setTexte] = useState(initial);
  useEffect(() => { setTexte(initial); }, [initial]);
  const donner = (t) => {
    const avant = texte;
    setTexte(t);
    base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/verdict`, { body: { note_analyse: { partie: onglet, texte: t } } })
      .then((r) => {
        // Le dossier ouvert est gardé par la page (Analyse.jsx), pas relu ici : la note y est posée pour qu'elle reste
        // quand on change de partie et qu'on revient.
        if (r?.notes_analyse) dossier.notes_analyse = r.notes_analyse;
        queryClient.invalidateQueries({ queryKey: ["preanalyse-pipeline"] });
      })
      .catch((e) => { setTexte(avant); toast.error(e?.message || "Note non enregistrée"); });
  };
  const signe = note?.par && texte ? `${note.par.split("@")[0]}, le ${new Date(note.le).toLocaleDateString("fr-FR")}` : "";
  // L'interrupteur « Notes et Sources » des Réglages vaut pour toutes les parties.
  const reglage = useColonnesAnalyse();
  if (!reglage.bandeau) return null;
  return (
    <section aria-label="Note de l'analyste et sources" className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(200px,auto)]">
      {/* Le titre dehors, au dessin des titres des tableaux, et le contenu dans sa carte (23 déc. 2026, Jules : « une card
          autour des documents de sources et de ce que tu retiens du bail, juste le titre en dehors »). */}
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="k-section-titre m-0 px-1">Note de l'analyste</h3>
        <div className={`${VERRE} flex min-h-[150px] flex-1 flex-col p-5`}>
        <TexteEnPlace valeur={texte} disabled={!dossier?.deal_id} libre placeholder={placeholder || `Ce que tu retiens ${MOT_PARTIE[onglet] || "de cette partie"}`}
          onEnregistrer={donner}
          className="min-h-[100px] whitespace-pre-line text-[15px] leading-[22px] text-encre placeholder:text-brume max-md:text-[16px]" />
        {signe && <p className="m-0 mt-auto pt-2 text-[12.5px] text-brume">{signe}</p>}
        </div>
      </div>
      <div className="flex min-w-0 max-w-[520px] flex-col gap-3">
        <h3 className="k-section-titre m-0 px-1">Sources</h3>
        <div className={`${VERRE} flex min-h-[150px] flex-1 items-start p-5`}>
        {pieces.length ? (
          <div className="flex gap-4 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {pieces.map((d) => {
              const nom = d.titre || nomLisible(d.nom) || "Pièce";
              return (
                <button key={d.id} type="button" disabled={!d.url} onClick={() => onOuvrir({ document_id: d.id, document_nom: d.nom, document_url: d.url, mime: d.mime })}
                  title={`Ouvrir ${nom}`} aria-label={`Ouvrir la source : ${nom}`}
                  className="group flex w-[96px] flex-none flex-col items-center gap-2 rounded-[8px] transition-transform duration-200 hover:-translate-y-0.5 disabled:cursor-default disabled:hover:translate-y-0" style={{ background: "transparent" }}>
                  {d.url ? <MiniaturePiece url={d.url} largeur={84} /> : <DocumentClassique taille={64} />}
                  <span className="w-full truncate text-center text-[12.5px] text-ardoise group-hover:text-encre">{nom}</span>
                </button>
              );
            })}
          </div>
        ) : <span className="text-[12.5px] text-brume">{videSources}</span>}
        </div>
      </div>
    </section>
  );
}

export function GrillesPieces({ dossier, onglet, apercu = false }) {
  const dealId = dossier?.deal_id;
  const { data, isLoading, isError } = useAnalysePieces(dealId, { enabled: !apercu });
  const geste = useGeste(dealId);
  const [ouverte, setOuverte] = useState(null);
  const notes = useNotesTableaux(dealId);
  const reglage = useColonnesAnalyse();
  // La pièce ouverte ne déplace plus le tableau (5 déc. 2026, Jules : « ça ne doit pas déplacer le tableau, je ne veux pas
  // qu'il se réduise ») : elle se pose par-dessus, à droite ; le tableau garde ses colonnes, et un clic dedans la garde ouverte.
  // Puis côte à côte (5 déc. 2026, Jules : « le panneau ne passe pas par-dessus le tableau, il prend sa place ; la zone du
  // tableau rétrécit, rien n'est caché, rien à faire défiler sur le côté ») : le tableau se range à gauche du volet,
  // resserré, toutes ses colonnes gardées.
  // La fermeture en douceur (5 déc. 2026, Jules : « on ferme le document, c'est beaucoup trop brusque ») : la pièce glisse et
  // s'efface (420 ms) pendant que le tableau se réélargit (560 ms) ; il ne reprend ses colonnes larges qu'une fois
  // l'élargissement fini, et ses lignes ouvertes se replient ensuite.
  const [sortie, setSortie] = useState(false);
  const minuterieSortie = useRef(null);
  useEffect(() => () => clearTimeout(minuterieSortie.current), []);
  const fermer = () => {
    if (sortie) return;
    setSortie(true);
    clearTimeout(minuterieSortie.current);
    minuterieSortie.current = setTimeout(() => { setOuverte(null); setSortie(false); }, 420);
  };
  const changer = (o) => { clearTimeout(minuterieSortie.current); setSortie(false); setOuverte(o); };
  const [refGrilles, marge] = useMargeVolet(!!ouverte && !sortie);
  const [serre, setSerre] = useState(false);
  useEffect(() => {
    if (marge > 0) { setSerre(true); return undefined; }
    const t = setTimeout(() => setSerre(false), 580);
    return () => clearTimeout(t);
  }, [marge]);
  const colonnes = serre ? COLONNES_VOLET : COLONNES;

  if (apercu) return <p className="m-0 py-8 text-[13.5px] text-brume">Les grilles se lisent sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="Les grilles" etats={["Les pièces rangées", "Les valeurs relevées", "Les écarts"]} />;
  if (isError || !data) return <p className="m-0 py-8 text-[13.5px] text-alerte">Les grilles ne se chargent pas. Rechargez la page.</p>;

  const grilles = data.grilles.filter((g) => g.onglet === onglet);
  // La case ouverte suit les données : après un geste, le panneau montre l'état nouveau.
  const caseOuverte = ouverte?.case ? grilles.find((g) => g.id === ouverte.case.grille)?.lignes.find((l) => l.id === ouverte.case.id) : null;

  const ouvrirSource = (s) => setOuverte({ seul: true, doc: { id: s.document_id, nom: s.document_nom, url: s.document_url, mime: s.mime }, page: s.page, citation: s.citation });
  // Plus de filtres Tous, Lu par l'IA, OK ni de consigne au-dessus des cases (16 nov. 2026, Jules : « enlève ça »).
  // À la maquette « Bail » (5 déc. 2026, Jules : « le type de tableau de la fiche du bien ») : le titre en `.k-section-titre`
  // et le nombre de lignes à droite, une carte `k-card` de 28 px sans traits verticaux, une pastille d'état devant
  // l'intitulé, la source en nom de pièce et page ; ce que les pièces ne disent pas part dans « Non trouvé dans les
  // pièces », une ligne par case avec « Renseigner ».
  const piecesPartie = grilles.flatMap((g) => g.pieces || []).filter((d, i, t) => t.findIndex((x) => x.id === d.id) === i);
  return (
    <div ref={refGrilles} data-garde-volet={ouverte ? true : undefined} className="space-y-8" style={{ marginRight: marge || 0, transition: "margin-right 560ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
      {reglage.bandeau && dossier?.deal_id && <NotesEtSources dossier={dossier} onglet={onglet} pieces={piecesPartie} onOuvrir={ouvrirSource} />}
      {/* L'immeuble en 3D en tête de la Copropriété (22 déc. 2026, Jules) : Immeuble3D.jsx, nourri par les PV d'AG. */}
      {onglet === "copropriete" && data.immeuble && <Immeuble3D dealId={dealId} immeuble={data.immeuble} />}
      {grilles.map((g) => {
        // Plus de carte « Non trouvé dans les pièces » (5 déc. 2026, Jules : « ça, pas besoin ») : les cases que les pièces ne
        // disent pas restent dans le tableau, à leur place, la valeur « Non trouvé dans les pièces » à renseigner sur place.
        // Un titre changé à la main l'emporte ; sinon « Détail du bail » pour le bail (même jour, Jules : « Extrait du bail,
        // c'est juste Détail du bail »), le nom de la grille ailleurs.
        const titre = g.titre !== (g.titre_defaut || g.titre) ? g.titre : g.id === "bail" ? "Détail du bail" : g.titre;
        const renommer = (t) => geste.mutate({ chemin: `cases/${g.id}/titre`, corps: { titre: t } });
        return (
        <React.Fragment key={g.id}>
        <div className="flex flex-col gap-8">
          <TableauPieces g={g} titre={titre} lignes={g.lignes} renommer={renommer} serre={serre} dealId={dealId} notes={notes}
            geste={geste} ouverte={ouverte} ouvrirSource={ouvrirSource} contexte={`${titre} · ${dossier?.titre || dossier?.nom || dealId}`} />
          {!g.pieces.length && (
            <div className="-mt-5 flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-[13px] text-ardoise">Pas encore de pièce dans la Data Room</span>
              <AjouterPiece dealId={dealId} type={g.id} />
            </div>
          )}
        </div>
        {/* Sous la grille des PV, un onglet par assemblée et ses résolutions (30 oct. 2026, Jules). */}
        {g.id === "pv_ag" && <ResolutionsAG dealId={dealId} assemblees={data.assemblees || []} serre={serre} onOuvrir={ouvrirSource} ouverte={ouverte} />}
        </React.Fragment>
        );
      })}
      {ouverte && <PanneauPiece dealId={dealId} ouverte={ouverte} caseOuverte={caseOuverte} onChange={changer} onFermer={fermer} sortie={sortie} />}
    </div>
  );
}

// Les colonnes de la maquette « Bail » : intitulé, valeur (le double), source, notes ; sans les notes quand la pièce est ouverte.
export const GRILLE_PIECES = "minmax(170px,1fr) minmax(0,2fr) minmax(150px,0.9fr) minmax(120px,0.8fr)";
export const GRILLE_VOLET = "minmax(140px,1fr) minmax(0,2fr) minmax(120px,0.9fr)";

// --- Le tableau des pièces (5 déc. 2026, Jules) : parti de la maquette « Positions », puis du tableau des actifs d'un
// compte de courtage ; sans carte, un filet par ligne, ni rond à initiales, ni colonne Type, ni recherche, ni export.
// L'intitulé, la valeur, la source, l'état (un point de couleur et le mot ; un clic le fait tourner), les notes,
// « voir dans la pièce » ; un en-tête se clique pour trier ; « Tout afficher » passé dix lignes.

/** Pure : l'état d'une ligne pour sa pastille et le tri (0 à vérifier, 1 lu par l'IA, 2 vérifié). */
export function etatLigne(l, alerte) {
  if (["verifie", "corrige"].includes(l.statut)) return { rang: 2, mot: l.statut === "corrige" ? "Corrigée" : "Vérifiée", ton: "pos" };
  // Rien dans les pièces, et la personne l'a confirmé d'un clic sur le trait (9 déc. 2026) : vérifiée aussi.
  if (l.statut === "introuvable" && l.introuvable_par) return { rang: 2, mot: "Vérifiée : rien dans les pièces", ton: "pos" };
  if (l.statut === "lecture") return { rang: 1, mot: "Lecture…", ton: "gris" };
  if (l.statut === "non_lu") return { rang: 1, mot: "Pas encore lue", ton: "gris" };
  if (alerte) return { rang: 0, mot: "À vérifier", ton: "neg" };
  return { rang: 1, mot: "Lu par l'IA", ton: "gris" };
}
const sansAccent = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const GRILLE_TABLEAU = "minmax(210px,0.85fr) minmax(400px,1.5fr) minmax(460px,1.7fr) 76px";
const GRILLE_TABLEAU_SERRE = "minmax(110px,0.8fr) minmax(0,1.1fr) minmax(0,1.4fr) 76px";
// Une colonne Sources, l'icône et la pièce (16 déc. 2026, Jules : « mettre une colonne sources avec l'icône dans les
// tableaux dans l'analyse ») : elle remplace l'œil de la colonne fixe, qui ne garde que « ··· ». Les colonnes suivent le
// réglage (src/lib/colonnes-analyse.js) : leur ordre, celles qui sont masquées. [largeur, minimum en px].
const LARGEURS_COLONNES = {
  large: { intitule: ["minmax(210px,0.85fr)", 210], valeur: ["minmax(360px,1.4fr)", 360], notes: ["minmax(400px,1.5fr)", 400], sources: ["minmax(170px,0.6fr)", 170] },
  serre: { intitule: ["minmax(110px,0.8fr)", 110], valeur: ["minmax(0,1.1fr)", 0], notes: ["minmax(0,1.2fr)", 0], sources: ["minmax(90px,0.6fr)", 90] },
};
const LARGEUR_FIXE_REGLABLE = 44;
const LIMITE_LIGNES = 10;

// Les intitulés trop longs, raccourcis à l'écran seulement (5 déc. 2026) : la grille garde son libellé (le modèle et
// l'assistant le lisent), le nom entier reste au survol.
const INTITULE_COURT = {
  "Conditions financières — loyer de signature": "Loyer de signature",
  "Conditions financières exceptionnelles": "Franchise et paliers",
  "Charges et travaux restant au bailleur": "Charges du bailleur",
};

/**
 * La valeur d'une case, la réponse courte seule (5 déc. 2026, Jules : « la valeur, un truc concis, et les notes plus
 * détaillées ») : le court en `encre`, chiffres alignés ; le reste de la phrase passe dans la colonne Notes
 * (server/socle/valeur-courte.js, par le code). Un clic ouvre la valeur entière en écriture ; une valeur qui tient d'un
 * trait s'écrit en place, comme avant.
 */
function ValeurLue({ valeur, vide, occupe, onEnregistrer, reduite = false }) {
  const [edition, setEdition] = useState(false);
  const { court, detail } = valeurCourte(valeur);
  if (!detail && !reduite) return <div className="min-w-0 tabular-nums"><ValeurModifiable grande valeur={valeur} vide={vide} occupe={occupe} onEnregistrer={onEnregistrer} /></div>;
  if (edition) {
    return <TexteEnPlace valeur={valeur || ""} autoFocus onQuitter={() => setEdition(false)} onEnregistrer={onEnregistrer} disabled={occupe}
      className="whitespace-pre-line text-[15px] leading-[22px] text-encre placeholder:text-brume max-md:text-[16px]" />;
  }
  return (
    <button type="button" onClick={() => setEdition(true)} title="Cliquer pour modifier" className="block w-full min-w-0 cursor-text text-left" style={{ background: "transparent" }}>
      <span className={`block text-[15px] leading-[22px] tabular-nums ${court ? "text-encre" : "text-brume"} ${reduite ? "truncate" : ""}`}>{court || vide}</span>
    </button>
  );
}

/**
 * Le menu « ··· » d'une ligne (5 déc. 2026, Jules : « on peut supprimer la ligne, modifier la source, modifier la page
 * source, donner un feedback, la réduire ») : posé par-dessus la page (le tableau défile à l'horizontale et rognerait un
 * menu dedans), il garde la pièce ouverte à droite. `entrees` : celles du tableau ({ mot, icone, onClick, vue, disabled,
 * title, danger }) ; « Donner un feedback » et « Réduire la ligne » s'ajoutent toujours. Le feedback s'enregistre comme
 * une remarque de la page Feedback, rien de plus.
 */
function MenuLigne({ ancre, libelle, entrees = [], reduite, onReduire, onFermer, contexte }) {
  const user = useUser();
  const boite = useRef(null);
  const [vue, setVue] = useState(null);
  const [texte, setTexte] = useState("");
  const qc = useQueryClient();
  useEffect(() => {
    const ailleurs = (e) => { if (!boite.current?.contains(e.target) && !ancre?.contains(e.target)) onFermer(); };
    const touche = (e) => { if (e.key === "Escape") { e.stopPropagation(); onFermer(); } };
    document.addEventListener("pointerdown", ailleurs);
    window.addEventListener("keydown", touche, true);
    return () => { document.removeEventListener("pointerdown", ailleurs); window.removeEventListener("keydown", touche, true); };
  }, [ancre, onFermer]);
  const feedback = useMutation({
    mutationFn: () => base44.entities.Suggestion.create({
      contenu: `${contexte} · ${libelle} : ${texte.trim()}`,
      statut: "nouveau",
      page: window.location.pathname + window.location.search,
      client_email: user?.email || "admin@klocka.fr",
      client_name: user?.full_name || user?.email || "Admin Klocka",
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["all-suggestions"] }); toast.success("Remarque envoyée"); onFermer(); },
    onError: (e) => toast.error(e?.message || "Envoi impossible"),
  });
  const r = ancre?.getBoundingClientRect();
  if (!r) return null;
  const haut = Math.min(r.bottom + 6, window.innerHeight - 320);
  const entree = "flex h-10 w-full items-center gap-2.5 rounded-[12px] px-3 text-left text-[14px] text-encre transition-colors hover:bg-ctl disabled:opacity-40 disabled:hover:bg-transparent";
  const ouverte = typeof vue === "number" ? entrees[vue] : null;
  const toutes = [
    ...entrees.filter((e) => !e.danger).map((e, i) => ({ ...e, i })),
    { mot: "Donner un feedback", icone: MessageSquare, onClick: () => setVue("feedback") },
    { mot: reduite ? "Déplier la ligne" : "Réduire la ligne", icone: reduite ? ChevronsUpDown : ChevronsDownUp, onClick: () => { onReduire(); onFermer(); } },
  ];
  const dangers = entrees.map((e, i) => ({ ...e, i })).filter((e) => e.danger);
  return createPortal(
    <div ref={boite} role="menu" data-garde-volet className="fixed z-[70] w-[260px] rounded-[18px] border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0 zoom-in-95"
      style={{ top: haut, left: Math.max(12, r.right - 260) }}>
      {ouverte ? ouverte.vue(onFermer) : vue === "feedback" ? (
        <form className="flex flex-col gap-2 p-1.5" onSubmit={(e) => { e.preventDefault(); if (texte.trim()) feedback.mutate(); }}>
          <label className="text-[13px] text-ardoise" htmlFor="fb-ligne">Ce qui ne va pas sur cette ligne</label>
          <textarea id="fb-ligne" autoFocus rows={3} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="La valeur lue est fausse, la page n'est pas la bonne…"
            className="w-full resize-none rounded-[12px] bg-ctl px-3 py-2.5 text-[14px] leading-[20px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          <button type="submit" disabled={!texte.trim() || feedback.isPending} className="k-btn k-btn--principal !h-10 !text-[14px]">{feedback.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Envoyer"}</button>
        </form>
      ) : (
        <>
          {toutes.map((e) => {
            const Icone = e.icone;
            return (
              <button key={e.mot} type="button" role="menuitem" disabled={e.disabled} title={e.title} className={entree} style={{ background: "transparent" }}
                onClick={() => { if (e.vue) setVue(e.i); else if (e.i != null) { e.onClick(); onFermer(); } else e.onClick(); }}>
                <Icone className="h-4 w-4 text-ardoise" strokeWidth={1.8} />{e.mot}
              </button>
            );
          })}
          {dangers.length > 0 && <span aria-hidden className="mx-2 my-1 block h-px bg-trait" />}
          {dangers.map((e) => {
            const Icone = e.icone;
            return (
              <button key={e.mot} type="button" role="menuitem" disabled={e.disabled} onClick={() => { e.onClick(); onFermer(); }} className={`${entree} !text-alerte`} style={{ background: "transparent" }}>
                <Icone className="h-4 w-4" strokeWidth={1.8} />{e.mot}
              </button>
            );
          })}
        </>
      )}
    </div>,
    document.body,
  );
}

const plat = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Pure : deux textes qui disent la même chose (l'un contient l'autre, sans accents ni ponctuation). */
const memeIdee = (a, b) => { const x = plat(a), y = plat(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };

// La colonne de droite, fixe (5 déc. 2026, Jules : « une colonne avec l'œil et les trois petits points, sans intitulé ;
// le texte passe derrière quand on fait défiler le tableau »).
// Sans fond (5 déc. 2026, Jules : « pas de fond noir derrière la colonne de droite, transparent ») : le texte passe dessous.
const COLONNE_FIXE = "sticky right-0 z-[2] self-stretch";
// Deux lignes de texte au plus par case ; au survol de la ligne, ou pendant qu'on y écrit, elle s'ouvre en entier
// (5 déc. 2026, Jules : « deux lignes au maximum ; on passe la souris sur une ligne, ça ouvre ce qui reste »).
// Puis plus doux (« ça s'ouvre et se ferme trop brutalement ») : la case anime sa vraie hauteur, mesurée, et plus une
// hauteur maximale lointaine ; même courbe lente au départ et à l'arrivée, à l'ouverture et à la fermeture, 650 ms.
const HAUT_DEUX_LIGNES = 44;
// « Tout le texte » (`libre`) : aucune hauteur imposée. Sinon la hauteur ouverte suit le contenu à chaque changement de
// taille (22 déc. 2026, Jules : « ce paramétrage ne fonctionne pas partout ») : mesurée une seule fois, elle coupait les
// notes arrivées après coup (NoteCellule les charge elle-même) et le texte d'un tableau rétréci.
function DeuxLignes({ ouvert, libre = false, className = "", style, children, ...reste }) {
  const ref = useRef(null);
  const contenu = useRef(null);
  const [plein, setPlein] = useState(null);
  useLayoutEffect(() => {
    const el = contenu.current;
    if (!el) return undefined;
    const mesurer = () => setPlein(el.offsetHeight || null);
    mesurer();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    // La transition en style direct : `duration-[…]` sur mesure ne se génère pas ici (le plugin d'animation la rend ambiguë).
    <div ref={ref} {...reste} className={`overflow-hidden ${className}`}
      style={{ ...style, maxHeight: libre ? "none" : ouvert ? (plein || 600) : HAUT_DEUX_LIGNES, transition: libre ? undefined : "max-height 650ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
      <div ref={contenu} className="flow-root">{children}</div>
    </div>
  );
}
const MASQUE_NOTES = "linear-gradient(to right, black calc(var(--k-coupe, 9999px) - 20px), transparent var(--k-coupe, 9999px))";
const MASQUE_SOURCES = "linear-gradient(to right, black calc(var(--k-coupe-src, 9999px) - 20px), transparent var(--k-coupe-src, 9999px))";

/**
 * Le tableau de l'Analyse (5 déc. 2026, Jules : « c'est le nouveau style de tableau, mets-le partout dans les tableaux de
 * l'analyse ») : le Bail, les Quittances, la Copropriété, les Diagnostics, les onglets libres (ETC…) et les résolutions des
 * PV d'AG le dessinent tous ici. Sans carte ni contour, un filet par ligne, une ligne sur deux teintée ; Intitulé (un trait
 * d'état devant), Valeur (la réponse courte), Notes (le reste de la phrase lue ou le passage de la pièce, puis les notes),
 * et la colonne fixe à droite, l'œil et « ··· » ; deux lignes par case, le reste au survol ; « Tout afficher » passé
 * `limite` lignes. Chaque tableau donne ses lignes déjà faites :
 *   { id, intitule, intituleTitre, onIntitule, valeur, vide, onValeur, citation, notes(ouvrir, fermer, detail),
 *     repere: { ton: "ia" | "neg" | "pos" | "vide", mot, title, onClick }, source: { titre, onOuvrir, ouverte },
 *     menu: [{ mot, icone, onClick, vue, disabled, title, danger }], choisie, reduireDefaut }
 */
// Pour la Fiche du bien (5 déc. 2026) : `valeurNode` (une valeur riche : champs, marché, liens) à la place de `valeur`,
// `sousLigne` (un bloc pleine largeur sous la ligne), `pied` (une ligne en bas du tableau, le Verdict), `avecSource`
// (sans pièce derrière, pas de case pour l'œil).
export function TableauAnalyse({ titre, onRenommer = null, lignes, serre = false, garderOuvertes = false, contexte = "", onAjouter = null, ajoutOccupe = false, limite = LIMITE_LIGNES, enTete = null, colonnes = ["Intitulé", "Valeur", "Notes"], pied = null, avecSource = true }) {
  const [tri, setTri] = useState(null);
  const [tout, setTout] = useState(false);
  const reglage = useColonnesAnalyse();
  const [colTenue, setColTenue] = useState(null);
  const [colVisee, setColVisee] = useState(null);
  const [noteOuverte, setNoteOuverte] = useState(null);
  const [menu, setMenu] = useState(null);
  const [reduites, setReduites] = useState(() => new Set());
  // La ligne ouverte : au survol (après 120 ms, la souris qui passe n'ouvre rien) ou pendant qu'on y écrit.
  const [survol, setSurvol] = useState(null);
  const [ecrit, setEcrit] = useState(null);
  const minuterie = useRef(null);
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const entrer = (id) => { clearTimeout(minuterie.current); minuterie.current = setTimeout(() => setSurvol(id), 120); };
  const sortir = () => { clearTimeout(minuterie.current); setSurvol(null); };
  // La pièce ouverte à droite, une ligne survolée reste ouverte quand la souris s'en va ; la pièce fermée, tout revient à
  // deux lignes (5 déc. 2026, Jules : « uniquement lorsque le document est ouvert »).
  const [gardees, setGardees] = useState(() => new Set());
  useEffect(() => { if (!garderOuvertes) setGardees((g) => (g.size ? new Set() : g)); }, [garderOuvertes]);
  useEffect(() => { if (garderOuvertes && survol) setGardees((g) => (g.has(survol) ? g : new Set(g).add(survol))); }, [garderOuvertes, survol]);
  // Les notes passent sous la colonne fixe sans qu'elle ait de fond (5 déc. 2026, Jules : « comme s'il n'y avait pas de
  // fond, sauf que l'écriture des notes passe quand même derrière ») : la case Notes s'efface d'un masque à l'endroit de
  // la colonne fixe, recalculé à chaque défilement (--k-coupe, en pixels dans la case).
  const defile = useRef(null);
  useLayoutEffect(() => {
    const el = defile.current;
    if (!el) return undefined;
    const fixe = (avecSource ? LARGEUR_FIXE_REGLABLE : 76) + 8;
    const caler = () => {
      const case0 = el.querySelector("[data-col=notes]");
      if (!case0) return;
      el.style.setProperty("--k-coupe", `${el.scrollLeft + el.clientWidth - fixe - case0.offsetLeft}px`);
      const caseSrc = el.querySelector("[data-col=sources]");
      if (caseSrc) el.style.setProperty("--k-coupe-src", `${el.scrollLeft + el.clientWidth - fixe - caseSrc.offsetLeft}px`);
    };
    caler();
    el.addEventListener("scroll", caler, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(caler);
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", caler); ro?.disconnect(); };
  });
  // Les tableaux des pièces (avec leur source) suivent le réglage ; la Fiche du bien garde ses trois colonnes.
  const cols = avecSource ? colonnesVisibles(reglage) : ["intitule", "valeur", "notes"];
  // Le style, la densité et le texte entier suivent le même réglage (16 déc. 2026, Jules). Le texte entier vaut aussi pour
  // la Fiche du bien (22 déc. 2026, Jules : « partout »).
  // Partout depuis le 28 déc. 2026 (Jules : « lorsqu'on modifie, ça modifie partout pareil ») : la Fiche du bien et les
  // autres tableaux sans pièce prennent aussi le style et la densité ; seules leurs colonnes restent les leurs.
  const style = reglage.style;
  const compacte = reglage.densite === "compacte";
  const texteEntier = reglage.texte_entier;
  const enCartes = style === "cartes";
  const largeurs = LARGEURS_COLONNES[serre ? "serre" : "large"];
  const grille = avecSource ? `${cols.map((k) => largeurs[k][0]).join(" ")} ${LARGEUR_FIXE_REGLABLE}px` : (serre ? GRILLE_TABLEAU_SERRE : GRILLE_TABLEAU);
  const largeurMin = avecSource ? cols.reduce((t, k) => t + LARGEURS_COLONNES.large[k][1], 0) + cols.length * 20 + LARGEUR_FIXE_REGLABLE + 8 : 1260;
  const rangs = new Map(lignes.map((l, i) => [l.id, i]));
  let vues = [...lignes];
  if (tri) {
    const val = { intitule: (l) => sansAccent(l.intitule), valeur: (l) => sansAccent(l.valeur) }[tri.col];
    vues.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : rangs.get(a.id) - rangs.get(b.id)) * tri.sens; });
  }
  const total = vues.length;
  if (!tout && limite) vues = vues.slice(0, limite);
  // Un clic trie, un deuxième inverse, un troisième rend l'ordre d'origine.
  const trier = (col) => setTri((t) => (!t || t.col !== col ? { col, sens: 1 } : t.sens === 1 ? { col, sens: -1 } : null));
  const reduire = (id) => setReduites((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const entete = (col, mot) => (
    <button type="button" onClick={() => trier(col)} aria-sort={tri?.col === col ? (tri.sens === 1 ? "ascending" : "descending") : undefined}
      className={`inline-flex items-center gap-1 justify-self-start text-left text-[15px] transition-colors hover:text-encre ${tri?.col === col ? "text-encre" : "text-ardoise"}`} style={{ background: "transparent" }}>
      {mot}{tri?.col === col && (tri.sens === 1 ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
    </button>
  );

  return (
    <section aria-label={titre}>
      {(titre || enTete) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 pb-3">
          {titre ? (onRenommer ? <TitreTableau titre={titre} onRenommer={onRenommer} /> : <h3 className="k-section-titre min-w-0 truncate">{titre}</h3>) : <span />}
          {enTete}
        </div>
      )}

      {/* Sans barre de défilement visible (5 déc. 2026, Jules). */}
      <div ref={defile} className="overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="min-w-0" style={serre ? undefined : { minWidth: largeurMin }}>
      {/* L'en-tête resserré, sans intitulé au-dessus de la colonne fixe. */}
      <div className="grid items-center gap-5 py-2.5 pl-2 max-lg:hidden" style={{ gridTemplateColumns: grille }}>
        {/* Les en-têtes se glissent l'un sur l'autre pour changer l'ordre des colonnes (16 déc. 2026, Jules). */}
        {cols.map((k) => (
          <span key={k} draggable={avecSource || undefined} title={avecSource ? "Glisser pour déplacer la colonne" : undefined}
            onDragStart={avecSource ? (e) => { setColTenue(k); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", k); } : undefined}
            onDragOver={avecSource ? (e) => { if (!colTenue) return; e.preventDefault(); if (colVisee !== k) setColVisee(k); } : undefined}
            onDrop={avecSource ? (e) => { e.preventDefault(); if (colTenue) deplacerColonne(colTenue, k); setColTenue(null); setColVisee(null); } : undefined}
            onDragEnd={avecSource ? () => { setColTenue(null); setColVisee(null); } : undefined}
            className={`rounded-[8px] transition-[background-color,opacity] ${avecSource ? "cursor-grab active:cursor-grabbing" : ""} ${colTenue === k ? "opacity-40" : ""} ${colVisee === k && colTenue && colTenue !== k ? "bg-ctl" : ""} ${{ intitule: "pl-[18px]", valeur: "pr-10", notes: "", sources: "" }[k]}`}>
            {{
              intitule: entete("intitule", colonnes[0]),
              valeur: entete("valeur", colonnes[1]),
              notes: <span className="text-[15px] text-ardoise">{colonnes[2]}</span>,
              sources: <span className="text-[15px] text-ardoise">{colonnes[3] || "Sources"}</span>,
            }[k]}
          </span>
        ))}
        <span aria-hidden className="sticky right-0" />
      </div>

      {vues.map((l, rang) => {
        const reduite = reduites.has(l.id) || (l.reduireDefaut && !reduites.has(`!${l.id}`));
        const ouvert = !reduite && (texteEntier || survol === l.id || ecrit === l.id || gardees.has(l.id));
        // Les notes détaillent la valeur (5 déc. 2026, Jules) : le reste de la phrase lue, sinon le passage de la pièce.
        const { detail: resteValeur } = valeurCourte(l.valeur);
        const passage = l.citation && !memeIdee(l.citation, l.valeur) ? `« ${String(l.citation).trim()} »` : null;
        const detail = l.detail !== undefined ? l.detail : resteValeur || passage;
        // Une ligne sur deux sur le fond du survol (5 déc. 2026, Jules) ; survolée, elle s'éclaire un peu plus.
        // Filets : sans rayures ; Cartes : chaque ligne sur une carte pleine grise, sans bord (16 déc. 2026, Jules).
        const fond = l.choisie || l.source?.ouverte ? "bg-encre/[0.06]"
          : enCartes ? "bg-encre/[0.04] group-hover/ligne:bg-encre/[0.06]"
          : style === "raye" && rang % 2 ? "bg-encre/[0.03] group-hover/ligne:bg-encre/[0.05]" : "group-hover/ligne:bg-encre/[0.03]";
        // Le repère d'état, une petite ligne (5 déc. 2026, Jules) : `ardoise` lu par l'IA, `neg` à vérifier, `pos` vérifié.
        const rep = l.repere || { ton: "vide" };
        // Plus grand et plus visible (6 déc. 2026, Jules : « la ligne rouge plus grande, sans prendre toute la hauteur ; on n'y
        // voit pas assez en clair ») : 20 px de haut au lieu de 14, 3 px d'épaisseur au lieu de 2.
        // Vert ou rouge, jamais gris (9 déc. 2026, Jules : « tout est rouge quand on arrive, et ensuite on passe chaque ligne en
        // vert ») : seule une ligne vérifiée est verte.
        const trait = `h-5 w-[3px] rounded-full ${rep.ton === "pos" ? "bg-pos" : "bg-neg"}`;
        const notes = l.notes ? l.notes(noteOuverte === l.id, () => setNoteOuverte(null), detail) : null;
        const cases = {
          intitule: (
            <div className="relative flex min-w-0 items-start gap-2.5">
              <button type="button" disabled={!rep.onClick} aria-label={rep.mot} title={rep.title || rep.mot} onClick={rep.onClick}
                className="group/etat -mx-2 -my-1 grid h-[30px] w-6 flex-none cursor-pointer place-items-center rounded-md disabled:cursor-default" style={{ background: "transparent" }}>
                {/* Un clic suffit, sur une zone de 24 × 30 px autour du trait (même jour, Jules : « juste un clic pour mettre le rouge, le
                    vert ») : le texte ne bouge pas (marges négatives). */}
                <span aria-hidden className={`transition-transform duration-300 ${trait} ${rep.onClick ? "group-hover/etat:scale-x-150 group-hover/etat:scale-y-110" : ""}`} />
              </button>
              <DeuxLignes ouvert={ouvert} libre={texteEntier && !reduite} className="min-w-0 flex-1">
                {l.onIntitule ? (
                  <TexteEnPlace valeur={l.intitule} placeholder="Intitulé" onEnregistrer={l.onIntitule}
                    className="text-[15px] leading-[22px] text-encre placeholder:text-brume max-md:text-[16px]" />
                ) : <span className={`block text-encre ${reduite ? "truncate" : ""}`} title={l.intituleTitre}>{l.intitule}</span>}
              </DeuxLignes>
            </div>
          ),
          valeur: (
            <React.Fragment>
            {/* Plus d'écart entre la valeur et les notes (5 déc. 2026, Jules) : 40 px de plus à droite de la valeur. */}
            <DeuxLignes ouvert={ouvert || l.sansLimite} libre={texteEntier && !reduite} className="relative min-w-0 pr-10">
              {l.valeurNode !== undefined ? l.valeurNode : l.onValeur
                ? <ValeurLue valeur={l.valeur} vide={l.vide} reduite={reduite} onEnregistrer={l.onValeur} />
                : <span className={`block text-[15px] leading-[22px] tabular-nums ${l.valeur ? "text-encre" : "text-brume"} ${reduite ? "truncate" : ""}`}>{valeurCourte(l.valeur).court || l.vide}</span>}
            </DeuxLignes>
            </React.Fragment>
          ),
          notes: (
            <React.Fragment>
            {/* Les notes : le détail de la valeur lue (en gris), puis celles du tableau ; un clic dans la case l'ouvre, tout son
                texte se modifie (7 déc. 2026, NoteCellule).
                Réduite, la ligne les cache. */}
            <DeuxLignes ouvert={ouvert || l.sansLimite} libre={texteEntier && !reduite} data-col="notes" className={`relative min-w-0 ${l.notes ? "cursor-text" : ""}`} onClick={() => { if (l.notes) setNoteOuverte(l.id); }}
              style={{ WebkitMaskImage: MASQUE_NOTES, maskImage: MASQUE_NOTES }}>
              {!reduite && (
                <>
                  {notes || (detail ? <p className="m-0 text-[14px] leading-[22px] text-ardoise">{detail}</p> : <p className="m-0 text-[14px] leading-[22px] text-ardoise">—</p>)}
                </>
              )}
            </DeuxLignes>
            </React.Fragment>
          ),
          // La source : l'icône, la pièce et sa page ; un clic ouvre le passage à droite.
          sources: (
              <div data-col="sources" className="relative min-w-0" style={{ WebkitMaskImage: MASQUE_SOURCES, maskImage: MASQUE_SOURCES }}>
                {l.source ? (
                  <button type="button" onClick={l.source.onOuvrir} aria-pressed={!!l.source.ouverte} aria-label={`Voir la source${l.source.titre ? `, ${l.source.titre}` : ""}`} title={`Voir la source${l.source.titre ? ` : ${l.source.titre}` : ""}`}
                    className={`group/source flex w-full min-w-0 ${texteEntier ? "items-start" : "items-center"} gap-1.5 text-left text-[14px] leading-[22px] transition-colors ${l.source.ouverte ? "text-encre" : "text-ardoise hover:text-encre"}`} style={{ background: "transparent" }}>
                    <FileText className="h-4 w-4 flex-none" strokeWidth={1.7} />
                    <span className={`min-w-0 group-hover/source:underline ${texteEntier ? "[overflow-wrap:anywhere]" : "truncate"}`}>{l.source.titre || "Voir la pièce"}</span>
                  </button>
                ) : <span className="text-[14px] leading-[22px] text-brume" title="Sans source">—</span>}
              </div>
          ),
        };
        return (
          <React.Fragment key={l.id}>
          <div data-ligne={l.id} style={{ "--k-grille": grille }} onMouseEnter={() => entrer(l.id)} onMouseLeave={sortir}
            onFocus={() => setEcrit(l.id)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEcrit((x) => (x === l.id ? null : x)); }}
            className={`group/ligne relative grid items-start gap-5 pl-2 text-[15px] leading-[22px] max-lg:grid-cols-1 max-lg:gap-2 lg:[grid-template-columns:var(--k-grille)] ${enCartes ? "mt-2 rounded-[16px] pl-3" : "border-t border-divider"} ${compacte ? "py-2" : "py-[15px]"} ${reduite ? "!py-2.5" : ""}`}>
            <span aria-hidden className={`pointer-events-none absolute inset-0 transition-colors ${enCartes ? "rounded-[16px]" : ""} ${fond}`} />
            {cols.map((k) => <React.Fragment key={k}>{cases[k]}</React.Fragment>)}
            <span className={`${COLONNE_FIXE} flex items-start justify-end gap-0.5 pr-1 ${compacte ? "-my-2 py-1" : "-my-[15px] py-[11px]"} ${reduite ? "!-my-2.5 !py-1.5" : ""}`}>
              <button type="button" onClick={(e) => setMenu(menu?.id === l.id ? null : { id: l.id, ancre: e.currentTarget })} aria-haspopup="menu" aria-expanded={menu?.id === l.id} aria-label="Plus d'actions sur la ligne" title="Plus d'actions"
                className={`relative grid h-8 w-8 place-items-center rounded-full transition-colors ${menu?.id === l.id ? "bg-ctl text-encre" : "text-craie hover:bg-ctl hover:text-encre"}`} style={menu?.id === l.id ? undefined : { background: "transparent" }}>
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menu?.id === l.id && (
                <MenuLigne ancre={menu.ancre} libelle={l.intituleTitre || l.intitule} entrees={l.menu || []} reduite={reduite} contexte={contexte}
                  onReduire={() => (l.reduireDefaut ? setReduites((s) => { const n = new Set(s); const k = `!${l.id}`; if (n.has(k)) n.delete(k); else n.add(k); return n; }) : reduire(l.id))} onFermer={() => setMenu(null)} />
              )}
            </span>
          </div>
          {l.sousLigne || null}
          </React.Fragment>
        );
      })}
      {pied}
      </div>
      </div>
      {!vues.length && <p className="m-0 px-2 py-5 text-[14px] text-ardoise">Aucune ligne.</p>}

      {/* Sans filet sous le tableau (5 déc. 2026, Jules). */}
      {(onAjouter || (limite && total > limite)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-3 text-[14px]">
          {onAjouter ? (
            <button type="button" onClick={onAjouter} disabled={ajoutOccupe}
              className="inline-flex items-center gap-1.5 text-ardoise transition-colors hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
              <Plus className="h-3.5 w-3.5" /> Ajouter une ligne
            </button>
          ) : <span />}
          {limite && total > limite && (
            <button type="button" onClick={() => setTout((v) => !v)} className="transition-opacity hover:opacity-80" style={{ background: "transparent", color: "rgb(var(--k-couleur-rgb))" }}>
              {tout ? "Afficher moins" : `Tout afficher (${total})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** La page de la source : un numéro, vide pour revenir à la page lue (menu « ··· » des grilles des pièces). */
function FormPage({ depart, onEnregistrer, onFermer }) {
  const [page, setPage] = useState(String(depart || ""));
  return (
    <form className="flex flex-col gap-2 p-1.5" onSubmit={(e) => { e.preventDefault(); onEnregistrer(page); onFermer(); }}>
      <label className="text-[13px] text-ardoise" htmlFor="page-source">Page de la source</label>
      <input id="page-source" autoFocus inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Vide : la page lue"
        className="h-10 w-full rounded-[12px] bg-ctl px-3 text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      <button type="submit" className="k-btn k-btn--principal !h-10 !text-[14px]">Enregistrer</button>
    </form>
  );
}

/** Les grilles des pièces (Bail, Quittances…) dans le tableau de l'Analyse. */
function TableauPieces({ g, titre, lignes, renommer, serre, dealId, notes, geste, ouverte, ouvrirSource, contexte }) {
  const dire = useDireIA();
  const titreSource = (x) => x.document_titre || TYPE_COURT[x.type] || "Pièce";
  const rangees = lignes.map((l) => {
    const alerte = !!noteIA(l);
    const brut = etatLigne(l, alerte);
    const etat = { ...brut, mot: dire(brut.mot) };
    const s = [...l.sources].sort((a, b) => (b.document_id === l.retenue) - (a.document_id === l.retenue))[0];
    const sourceOuverte = !!s && ouverte?.seul && ouverte?.doc?.id === s.document_id && ouverte?.page === s.page && (ouverte?.citation || null) === (s.citation || null);
    const tourne = !!l.valeur && ["ia", "corrige", "verifie"].includes(l.statut);
    const vide = !l.valeur && !["lecture", "non_lu"].includes(l.statut);
    const note = notes[`pieces-${g.id}.${l.id}`];
    const ia = noteIA(l);
    const corps = (c) => geste.mutate({ chemin: `cases/${g.id}/${l.id}`, corps: c });
    return {
      id: l.id,
      intitule: INTITULE_COURT[l.libelle] || l.libelle,
      intituleTitre: INTITULE_COURT[l.libelle] ? l.libelle : undefined,
      onIntitule: l.perso ? (t) => geste.mutate({ chemin: `cases/${g.id}/lignes/${l.id}`, corps: { libelle: t } }) : null,
      valeur: l.valeur,
      vide: l.perso ? "À compléter" : l.statut === "lecture" ? "En cours de lecture" : l.statut === "non_lu" ? "Pièce pas encore lue" : "Non trouvé dans les pièces",
      onValeur: (t) => corps(corpsDeLaSaisie(t)),
      citation: s?.citation || null,
      notes: (ouvrir, fermer, detail) => <NoteCellule grande dealId={dealId} tableau={`pieces-${g.id}`} ligne={l.id} note={note} noteIA={ia} detail={detail} ouvrir={ouvrir} onFerme={fermer} />,
      repere: {
        ton: etat.ton === "pos" ? "pos" : etat.ton === "neg" ? "neg" : tourne ? "ia" : "vide",
        mot: etat.mot,
        title: etat.rang === 2 ? `${etat.mot}${l.par || l.introuvable_par ? ` par ${prenom(l.par || l.introuvable_par)}` : ""} · cliquer pour la remettre à vérifier` : vide ? `${etat.mot} · cliquer pour confirmer qu'il n'y a rien` : tourne ? `${etat.mot} · cliquer quand c'est vérifié` : etat.mot,
        // Une ligne vide se vérifie aussi (9 déc. 2026) : « rien dans les pièces », confirmé ; un second clic la remet à vérifier.
        onClick: geste.isPending ? null : tourne ? () => corps(corpsDuChoix(SUIVANT[l.statut], l.valeur, l.valeur_main))
          : vide ? () => corps(l.statut === "introuvable" && l.introuvable_par ? { action: "reinitialiser" } : { action: "introuvable" }) : null,
      },
      source: s ? { titre: `${titreSource(s)}${s.page ? `, page ${s.page}` : ""}`, onOuvrir: () => ouvrirSource(s), ouverte: sourceOuverte } : null,
      choisie: ouverte?.case?.grille === g.id && ouverte?.case?.id === l.id,
      menu: [
        { mot: "Modifier la page source", icone: FileText, disabled: !l.sources.length,
          vue: (fermer) => <FormPage depart={l.sources.find((x) => x.document_id === l.retenue)?.page} onEnregistrer={(p) => corps({ action: "page", valeur: p })} onFermer={fermer} /> },
        { mot: "Changer de source", icone: RefreshCw, disabled: l.sources.length < 2, title: l.sources.length < 2 ? "Une seule pièce dit cette ligne" : undefined,
          vue: (fermer) => (
            <div className="flex flex-col p-0.5">
              <p className="m-0 px-3 pb-1 pt-1.5 text-[13px] text-ardoise">La pièce retenue</p>
              {l.sources.map((x) => (
                <button key={x.document_id} type="button" role="menuitemradio" aria-checked={x.document_id === l.retenue} onClick={() => { if (x.document_id !== l.retenue) corps({ action: "retenir", source: x.document_id }); fermer(); }}
                  className="flex h-10 w-full items-center gap-2.5 rounded-[12px] px-3 text-left text-[14px] text-encre transition-colors hover:bg-ctl" style={{ background: "transparent" }}>
                  <FileText className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.8} />
                  <span className="min-w-0 flex-1 truncate">{titreSource(x)}{x.page ? ` · p. ${x.page}` : ""}</span>
                  {x.document_id === l.retenue && <Check className="h-4 w-4 flex-none" strokeWidth={2.2} />}
                </button>
              ))}
            </div>
          ) },
        { mot: "Supprimer la ligne", icone: Trash2, danger: true,
          onClick: () => { geste.mutate({ chemin: l.perso ? `cases/${g.id}/lignes/${l.id}/supprimer` : `cases/${g.id}/${l.id}`, corps: l.perso ? undefined : { action: "masquer" } }); toast.success("Ligne retirée", { description: l.perso ? undefined : "Annuler (⌘Z) la remet." }); } },
      ],
    };
  });
  return <TableauAnalyse titre={titre} onRenommer={renommer} lignes={rangees} serre={serre} contexte={contexte} garderOuvertes={!!ouverte}
    onAjouter={() => geste.mutate({ chemin: `cases/${g.id}/lignes` })} ajoutOccupe={geste.isPending} />;
}

/**
 * L'intitulé et sa pastille d'état (maquette « Bail », 5 déc. 2026), à la place de la case teintée : vert plein vérifié,
 * contour vert lu par l'IA, rouge plein quand l'IA signale un point à vérifier ; un clic fait passer de « lu par l'IA »
 * à « vérifié » et retour, comme avant. Sans valeur, la pastille est grise et ne se clique pas.
 */
export function IntituleEtat({ libelle, etat, par, valeur, alerte = false, onChoix, occupe = false }) {
  const dire = useDireIA();
  const tourne = !!valeur && ["ia", "corrige", "verifie"].includes(etat);
  const ok = etat === "verifie" || etat === "corrige";
  const point = !tourne ? "border-[1.5px] border-brume" : ok ? "bg-pos" : alerte ? "bg-alerte" : "border-[1.5px] border-pos";
  const mot = !tourne ? null : ok ? dire(`Vérifié${par ? ` par ${prenom(par)}` : ""} · cliquer pour revenir à « lu par l'IA »`) : `${alerte ? "À vérifier" : "Trouvé dans les pièces"} · cliquer quand c'est vérifié`;
  return (
    <button type="button" disabled={!tourne || occupe} title={mot || undefined} aria-pressed={tourne ? ok : undefined}
      onClick={(e) => { e.stopPropagation(); if (tourne) onChoix(SUIVANT[etat]); }}
      className="group/etat flex min-w-0 items-baseline gap-2.5 text-left text-[15px] leading-[22px] text-encre disabled:cursor-default" style={{ background: "transparent" }}>
      <span aria-hidden className={`h-2 w-2 flex-none -translate-y-px rounded-full transition-transform ${point} ${tourne ? "group-hover/etat:scale-125" : ""}`} />
      <span className="min-w-0">{libelle}</span>
    </button>
  );
}

/**
 * Le titre d'un tableau, modifiable (5 déc. 2026, Jules : « on doit pouvoir modifier le titre d'un tableau, enlever ce
 * qu'on veut et mettre juste Procès-verbal ») : `.k-section-titre` ; un clic l'ouvre en champ (un crayon au survol),
 * Entrée ou quitter enregistre, Échap annule ; vide, le titre d'origine revient.
 */
export function TitreTableau({ titre, onRenommer, className = "" }) {
  const [edition, setEdition] = useState(false);
  const [texte, setTexte] = useState(titre);
  useEffect(() => { if (!edition) setTexte(titre); }, [titre, edition]);
  const fini = (garder) => { setEdition(false); const t = texte.trim(); if (garder && t !== titre) onRenommer(t); };
  if (edition) {
    return (
      <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === "Enter") fini(true); if (e.key === "Escape") { setTexte(titre); setEdition(false); } }}
        onBlur={() => fini(true)} aria-label="Titre du tableau"
        className={`k-section-titre min-w-0 flex-1 rounded-[10px] bg-ctl px-2 py-0.5 -mx-2 outline-none max-md:text-[16px] ${className}`} />
    );
  }
  return (
    <button type="button" onClick={() => setEdition(true)} title="Cliquer pour renommer le tableau"
      className={`group/titre flex min-w-0 items-center gap-2 text-left ${className}`} style={{ background: "transparent" }}>
      <h3 className="k-section-titre min-w-0 truncate">{titre}</h3>
      <Pencil className="h-3.5 w-3.5 flex-none text-ardoise opacity-0 transition-opacity group-hover/titre:opacity-100" strokeWidth={1.8} />
    </button>
  );
}

/** Une case que les pièces ne disent pas : son nom, « Renseigner » ouvre un champ sur la ligne ; Entrée enregistre, Échap ferme. */
export function LigneARenseigner({ libelle, premiere, occupe, onEnregistrer }) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const valider = () => { const t = texte.trim(); if (t) onEnregistrer(t); setOuvert(false); setTexte(""); };
  return (
    <div className={`flex min-h-[58px] items-center gap-4 px-[22px] py-3.5 text-[15px] leading-[22px] ${premiere ? "" : "border-t border-trait"}`}>
      <span className="min-w-0 flex-1 text-encre">{libelle}</span>
      {ouvert ? (
        <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ce que dit la pièce"
          onKeyDown={(e) => { if (e.key === "Enter") valider(); if (e.key === "Escape") { setOuvert(false); setTexte(""); } }}
          onBlur={valider} aria-label={libelle}
          className="h-[30px] w-[min(360px,50%)] rounded-full bg-ctl px-3.5 text-[14px] text-encre outline-none placeholder:text-brume duration-200 animate-in fade-in max-md:text-[16px]" />
      ) : (
        <button type="button" onClick={() => setOuvert(true)} disabled={occupe}
          className="h-[30px] flex-none rounded-full bg-ctl px-3 text-[13px] text-encre transition-colors hover:brightness-125 disabled:opacity-50">
          Renseigner
        </button>
      )}
    </div>
  );
}

function docDe(data, id) {
  const d = [...data.a_ranger, ...data.emplacements.flatMap((e) => e.documents)].find((x) => x.id === id);
  return d ? { id: d.id, nom: d.nom, url: d.url, mime: d.mime } : null;
}

// --- Le panneau de droite : la case, la pièce surlignée, une question libre ---------------------------------
export function PanneauPiece({ dealId, ouverte, caseOuverte = null, onChange, onFermer, sortie = false }) {
  // Échap ferme, et un clic ailleurs dans la page aussi (29 oct. 2026, Jules) ; un clic sur une autre source
  // ferme celle-ci et ouvre l'autre. Le tableau rangé à gauche du volet (26 nov. 2026) ne le ferme pas : on y écrit,
  // on y choisit une autre source, la pièce reste à côté.
  const zone = useRef(null);
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onFermer(); };
    const ailleurs = (e) => { if (zone.current && !zone.current.contains(e.target) && !e.target.closest?.("[role=dialog], [data-sonner-toaster], [data-garde-volet]")) onFermer(); };
    window.addEventListener("keydown", k);
    document.addEventListener("pointerdown", ailleurs);
    return () => { window.removeEventListener("keydown", k); document.removeEventListener("pointerdown", ailleurs); };
  }, [onFermer]);
  const doc = ouverte.doc;
  // Un clic sur une source : la page et son passage surligné, rien d'autre (29 oct. 2026, Jules).
  if (ouverte.seul && doc) {
    return createPortal(
      // Sur un fond transparent (5 déc. 2026, Jules : « le document arrive sur un fond transparent ») : la page seule, posée
      // par-dessus le tableau, qui ne bouge pas.
      <div ref={zone} className="k-volet-droit animate-in slide-in-from-right duration-300 ease-out fixed inset-y-0 right-0 z-[60] flex w-full flex-col bg-fond sm:top-[72px] sm:w-[clamp(440px,38vw,640px)] sm:bg-transparent"
        style={{ opacity: sortie ? 0 : 1, transform: sortie ? "translateX(48px)" : "none", transition: "opacity 420ms cubic-bezier(0.45, 0, 0.25, 1), transform 420ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
        <SourceSeule dealId={dealId} doc={doc} page={ouverte.page} citation={ouverte.citation} transparent onFermer={onFermer} />
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div ref={zone} className="k-volet-droit k-volet-pousse animate-in slide-in-from-right duration-300 ease-out fixed inset-y-0 right-0 z-[60] flex w-full flex-col gap-3 overflow-y-auto overscroll-contain border-l border-bord bg-fond p-4 shadow-[-24px_0_60px_rgba(0,0,0,.6)] sm:w-[clamp(440px,38vw,640px)] max-md:p-3 max-md:pt-[max(12px,env(safe-area-inset-top))]"
      style={{ opacity: sortie ? 0 : 1, transform: sortie ? "translateX(48px)" : "none", transition: "opacity 420ms cubic-bezier(0.45, 0, 0.25, 1), transform 420ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
      {caseOuverte && ouverte.case && <EditeurCase dealId={dealId} grille={ouverte.case} l={caseOuverte} docOuvert={doc?.id} onSource={(s) => onChange({ ...ouverte, doc: { id: s.document_id, nom: s.document_nom, url: s.document_url, mime: s.mime }, page: s.page, citation: s.citation })} onFermer={onFermer} />}
      {doc ? (
        <>
          <Visionneuse key={`${doc.id}:${ouverte.page}:${ouverte.citation}`} dealId={dealId} hauteur="min-h-[420px] flex-1"
            extraction={{ document_id: doc.id, document_url: doc.url, document_mime: doc.mime || null, document_nom: doc.nom }}
            ligne={{ page: ouverte.page, citation: ouverte.citation, element: ouverte.libelle }} onFermer={onFermer} />
        </>
      ) : (
        <p className="m-0 py-6 text-center text-[13.5px] text-brume">Aucune pièce pour cette grille : déposez-la dans la Data Room.</p>
      )}
    </div>,
    document.body,
  );
}

function EditeurCase({ dealId, grille, l, docOuvert, onSource, onFermer }) {
  const geste = useGeste(dealId);
  const [texte, setTexte] = useState(l.valeur || "");
  const [note, setNote] = useState(l.note || "");
  useEffect(() => { setTexte(l.valeur || ""); setNote(l.note || ""); }, [l.cle, l.valeur, l.note]);
  const chemin = `cases/${grille.grille}/${l.id}`;
  const change = texte.trim() !== String(l.valeur || "").trim();
  const decide = ["verifie", "corrige", "introuvable"].includes(l.statut) || !!l.introuvable_par;
  const envoyer = (corps, message) => geste.mutate({ chemin, corps }, { onSuccess: () => message && toast.success(message) });

  return (
    <div className={`${VERRE} p-4`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[11px] uppercase tracking-[.16em] text-brume">{grille.titre}</p>
          <p className="m-0 mt-0.5 text-[16px] text-encre">{l.libelle}</p>
          <p className="m-0 mt-0.5 text-[12.5px] leading-[1.45] text-brume">{l.format}</p>
        </div>
        <button type="button" onClick={onFermer} className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label="Fermer" title="Fermer (Échap)"><X className="h-4 w-4" /></button>
      </div>

      <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={Math.min(6, Math.max(2, texte.split("\n").length))} placeholder="La valeur, telle que vous la retenez"
        className="mt-3 w-full resize-y rounded-[10px] border border-trait bg-surface px-3 py-2 text-[14px] leading-[1.5] text-encre outline-none focus:border-menthe max-md:text-[16px]" />
      {l.alerte && <p className="m-0 mt-1 text-[13px] text-ambre">{l.alerte.motif}</p>}
      {l.relue && <p className="m-0 mt-1 text-[12.5px] text-ambre">La relecture lit : « {l.relue} ». Votre valeur reste ; « Revenir à la lecture » la remplace.</p>}
      {decide && <p className="m-0 mt-1 text-[12.5px] text-brume">{ETAT[l.statut]?.[0] || "Décidée"} par {qui(l.par || l.introuvable_par)}{l.le ? ` le ${date(l.le)}` : ""} : aucune relecture ne la change.</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={geste.isPending || !texte.trim()} onClick={() => envoyer({ action: change ? "corriger" : "verifier", valeur: texte }, change ? "Correction enregistrée" : "Case vérifiée")}
          className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
          {change ? "Enregistrer la correction" : "C'est juste"}
        </button>
        <button type="button" disabled={geste.isPending} onClick={() => envoyer({ action: "introuvable" }, "Notée introuvable")}
          className="inline-flex h-9 items-center rounded-full border border-trait px-4 text-[13px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Introuvable</button>
        <button type="button" disabled={geste.isPending} onClick={() => geste.mutate({ chemin: `${chemin}/relire` }, { onSuccess: () => toast.success("Relecture lancée sur les pièces de cette grille") })}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-trait px-4 text-[13px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }} title="Relit ce seul critère ; votre décision, s'il y en a une, reste"><RefreshCw className="h-3.5 w-3.5" /> Relire</button>
        {decide && <button type="button" disabled={geste.isPending} onClick={() => envoyer({ action: "reinitialiser" }, "Retour à la lecture")} className="ml-auto text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Revenir à la lecture</button>}
      </div>

      {l.sources.length > 0 && (
        <div className="mt-4">
          <p className="m-0 mb-1 text-[11px] uppercase tracking-[.16em] text-brume">Ce que disent les pièces</p>
          <ul className="m-0 list-none p-0">
            {l.sources.map((s) => (
              <li key={s.document_id} className={`flex items-start gap-3 border-t border-trait py-2 first:border-t-0 ${docOuvert === s.document_id ? "" : "opacity-90"}`}>
                <button type="button" onClick={() => onSource(s)} className="min-w-0 flex-1 text-left" style={{ background: "transparent" }}>
                  <span className="block text-[12.5px] text-brume">
                    {nomLisible(s.document_nom)}{s.page ? ` · page ${s.page}` : ""}
                    {s.verifiee === true && <span className="text-menthe"> · passage retrouvé</span>}
                    {s.verifiee === false && <span className="text-ambre"> · passage non retrouvé mot pour mot</span>}
                  </span>
                  <span className="block whitespace-pre-line text-[13.5px] text-craie hover:text-encre">{s.valeur}</span>
                </button>
                {l.sources.length > 1 && (s.document_id === l.retenue
                  ? <span className="flex-none text-[12px] text-menthe">Retenue</span>
                  : <button type="button" onClick={() => envoyer({ action: "retenir", source: s.document_id })} className="flex-none text-[12px] text-ardoise hover:text-menthe" style={{ background: "transparent" }}>Retenir</button>)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <input value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note.trim() !== (l.note || "") && envoyer({ action: "noter", note })} placeholder="Une note sur cette ligne"
        className="mt-3 h-9 w-full rounded-[10px] border border-trait bg-transparent px-3 text-[13.5px] text-craie outline-none focus:border-menthe max-md:text-[16px]" />
    </div>
  );
}
