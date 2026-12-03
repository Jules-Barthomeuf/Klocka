import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Pages from "@/components/ui/Pages";
import { AnimatePresence, motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, LocateFixed, Redo2, Search, Trash2, Undo2, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import CarteGoogleSecteurs from "@/components/mandataire/CarteGoogleSecteurs";
import FicheMandataire from "@/components/mandataire/FicheMandataire";
import { JL } from "@/design/jetons";
import { CLASSES_STATUT } from "@/lib/couleur-statut";

const COULEUR_FILE = { contacte: "ambre", a_recontacter: "ambre", rdv_pris: "bleu", pas_vendeur: "corail" };
import { sourceLisible } from "@/lib/biens-mandataire";

// Une liste ouverte : la grille, comme la Prospection de l'admin — une ligne
// par commerce, les colonnes de la Sheet (propriétaire des murs, société,
// gérant, effectif…), le statut en pastille, « Appeler » et « Sans réponse »
// à même la ligne. Ici on appelle des particuliers, propriétaires de murs :
// pas d'attribution d'équipe ni de verrou, chaque mandataire a ses fiches.

const API = "/api/mandataire";

// D'où vient chaque donnée : la source écrite par le serveur devient le favicon
// du site interrogé, comme les pastilles de sources d'une réponse citée. Le
// libellé complet reste au survol.
// Chaque pastille se consulte : le lien mène à la fiche exacte quand on la
// connaît (le SIREN à l'Annuaire, l'adresse sur Maps, le nom aux Pages
// Blanches), à l'accueil du site sinon.
const SITES_SOURCES = [
  [/dgfip|personnes morales/i, [
    ["impots.gouv.fr", "DGFiP · locaux des personnes morales", () => "https://www.impots.gouv.fr/particulier/questions/comment-obtenir-un-releve-de-propriete"],
    ["cadastre.data.gouv.fr", "Cadastre (Etalab)", (p) => `https://cadastre.data.gouv.fr/map?adresse=${encodeURIComponent([p.adresse || p.cible?.adresse, p.ville].filter(Boolean).join(" "))}`],
  ]],
  [/data-b/i, [["data-b.com", "Data-B · Foncier", () => "https://data-b.com"]]],
  [/annuaire des entreprises/i, [["annuaire-entreprises.data.gouv.fr", "Annuaire des entreprises", (p) => {
    const siren = p.cible?.societe?.siren || p.cible?.proprietaire_siren;
    return siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${siren}` : `https://annuaire-entreprises.data.gouv.fr/rechercher?terme=${encodeURIComponent(p.cible?.societe?.nom || p.cible?.proprietaire || p.nom || "")}`;
  }]]],
  [/pages blanches|118000|annuaire universel/i, [["118000.fr", "Pages Blanches (118000)", (p) => `https://www.118000.fr/search?who=${encodeURIComponent(p.nom || p.cible?.proprietaire || "")}`]]],
  [/apollo/i, [["apollo.io", "Apollo", () => "https://app.apollo.io"]]],
  [/google maps|commerce/i, [["maps.google.com", "Google Maps", (p) => `https://www.google.com/maps/search/${encodeURIComponent([p.commerce || p.cible?.enseigne, p.adresse || p.cible?.adresse, p.ville].filter(Boolean).join(" "))}`]]],
  [/bodacc/i, [["bodacc.fr", "BODACC", () => "https://www.bodacc.fr"]]],
];

/**
 * Les sources, en gélules : le favicon et le nom du site dans une pastille
 * grise arrondie, cliquable, comme une citation de source.
 */
export function Sources({ textes, p }) {
  const sites = new Map();
  for (const t of (textes || []).filter(Boolean)) {
    for (const [motif, liste] of SITES_SOURCES) {
      if (motif.test(t)) for (const [domaine, nom, lien] of liste) sites.set(domaine, { nom, lien });
    }
  }
  if (!sites.size) return null;
  return (
    <span className="ml-1.5 inline-flex flex-none items-center gap-1">
      {[...sites.entries()].map(([domaine, { nom, lien }]) => (
        <a key={domaine} href={lien?.(p) || `https://${domaine}`} target="_blank" rel="noreferrer" title={`Consulter · ${nom}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 rounded-full bg-encre/[0.08] py-[2.5px] pl-[3px] pr-2 transition-colors hover:bg-encre/[0.14]">
          <img src={`https://www.google.com/s2/favicons?domain=${domaine}&sz=32`} alt="" width={13} height={13} loading="lazy"
            className="h-[13px] w-[13px] flex-none rounded-full"
            onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
          <span className="whitespace-nowrap text-[11px] leading-none text-craie">{domaine.replace(/\.data\.gouv\.fr$|\.gouv\.fr$/, "")}</span>
        </a>
      ))}
    </span>
  );
}
const dateCourte = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
const ROND = { 1: "N°1", 1.5: "N°1 bis", 2: "N°2" };

// Les teintes d'une pastille de statut, comme la grille admin.
const TEINTES_STATUT = {
  neutre: "bg-relief text-encre [--point:rgb(var(--k-encre-rgb))]",
  menthe: "bg-menthe/[0.14] text-menthe [--point:rgb(var(--k-menthe-rgb))]",
  ambre: "bg-ambre/[0.14] text-ambre [--point:currentColor]",
  alerte: "bg-alerte/[0.14] text-alerte [--point:currentColor]",
};
const TON_STATUT = { a_appeler: "neutre", contacte: "ambre", en_discussion: "menthe", rdv_pris: "menthe", mandat_signe: "menthe", pas_vendeur: "alerte", a_recontacter: "ambre" };

// Les colonnes. D'abord ce qui sert à l'appel, puis ce que la plateforme sait
// du propriétaire et de sa société, en défilant à droite. `cle` éditable :
// la cellule s'écrit, comme dans une Sheet.
// Ce qu'on prospectait en ajoutant à la liste (3 nov. 2026, Jules : « c'est labellisé fonds de commerce »).
const TYPES_BIEN = { murs_commerce: "Murs commerciaux", fonds_commerce: "Fonds de commerce", bureaux: "Bureaux" };
const COLONNES = [
  { cle: "type_bien", titre: "Type d'actif", largeur: 150, lire: (p) => TYPES_BIEN[p.type_bien] || TYPES_BIEN.murs_commerce },
  { cle: "activite", titre: "Type d'activité", largeur: 160, lire: (p) => p.cible?.activite || p.activite || "" },
  { cle: "appel", titre: "Appel", largeur: 200 },
  // Les clients Klocka (anonymisés) que ce commerce pourrait intéresser.
  { cle: "investisseurs", titre: "Investisseurs possibles", largeur: 200 },
  { cle: "statut", titre: "Statut", largeur: 170 },
  // Deux numéros, jamais mélangés : celui du PROPRIÉTAIRE (Apollo, ou saisi),
  // c'est lui qu'on appelle ; celui du commerce, à part, en dernier recours.
  { cle: "telephone", titre: "Numéro du propriétaire", largeur: 170, editable: true, lire: (p) => p.telephone || "", source: (p) => sourceLisible(p.telephone_source) || null, sources: (p) => [sourceLisible(p.telephone_source)] },
  // Les autres dirigeants de la société propriétaire des murs, chacun son numéro.
  { cle: "autres_tels", titre: "Autres numéros des murs", largeur: 230, lire: (p) => {
    const tous = p.telephones_proprietaire?.length ? p.telephones_proprietaire : p.cible?.murs_telephones || [];
    const principal = String(p.telephone || "").replace(/\D/g, "");
    return tous.filter((t) => String(t.telephone).replace(/\D/g, "") !== principal).map((t) => `${t.telephone}${t.nom ? ` (${t.nom})` : ""}`).join(" · ");
  }, sources: (p) => ((p.telephones_proprietaire || p.cible?.murs_telephones || []).length > 1 ? ["Pages Blanches (118000)"] : []) },
  // Le dirigeant du commerce (l'exploitant) : il connaît son bailleur. Jamais mêlé au propriétaire.
  { cle: "dirigeant", titre: "Dirigeant du commerce", largeur: 240, lire: (p) => {
    const tels = p.telephones_dirigeant?.length ? p.telephones_dirigeant : p.cible?.dirigeant?.telephones || [];
    if (tels.length) return tels.map((t) => `${t.nom ? `${t.nom} · ` : ""}${t.telephone}`).join(" · ");
    return (p.cible?.dirigeant?.personnes || []).join(", ");
  }, sources: (p) => ((p.telephones_dirigeant || p.cible?.dirigeant?.telephones || []).length ? ["Pages Blanches (118000)"] : p.cible?.dirigeant ? ["Annuaire des entreprises"] : []) },
  // Le serveur a déjà dédupliqué : le propriétaire porte son âge quand il est
  // son propre gérant, la société n'apparaît que différente de lui, le gérant
  // que différent du propriétaire.
  { cle: "nom", titre: "Propriétaire des murs", largeur: 200, editable: true, lire: (p) => { const n = p.nom || p.cible?.proprietaire || ""; return n && p.cible?.proprietaire_age ? `${n} · ${p.cible.proprietaire_age} ans` : n; }, sources: (p) => (p.cible?.proprietaire ? [p.cible?.proprietaire_source] : []) },
  { cle: "societe", titre: "Société", largeur: 170, lire: (p) => { const so = p.cible?.societe; if (!so) return ""; if (so.nom) return [so.nom, so.forme && so.nom !== so.forme ? `(${so.forme})` : null].filter(Boolean).join(" "); if (so.en_nom_propre) return "En nom propre"; return so.forme || ""; }, sources: (p) => [p.cible?.societe?.source] },
  { cle: "gerant", titre: "Gérant", largeur: 180, lire: (p) => (p.cible?.gerant ? `${p.cible.gerant.nom}${p.cible.gerant.tranche_age ? ` · ${p.cible.gerant.tranche_age} ans` : ""}` : ""), sources: (p) => [p.cible?.gerant && p.cible?.societe?.source] },
  { cle: "effectif", titre: "Effectif du commerce", largeur: 150, lire: (p) => p.cible?.effectif_commerce || "", sources: (p) => [p.cible?.effectif_commerce && "Data-B"] },
  { cle: "creation", titre: "Société créée", largeur: 120, lire: (p) => (p.cible?.societe?.creation || "").slice(0, 4), sources: (p) => [p.cible?.societe?.creation && p.cible?.societe?.source] },
  // L'adresse du propriétaire : celle de l'annuaire quand on l'a, sinon le
  // siège de sa société (presque toujours son domicile) — pour le courrier.
  { cle: "siege", titre: "Adresse du propriétaire", largeur: 240, lire: (p) => p.adresse_proprietaire || p.cible?.societe?.siege_adresse || p.cible?.societe?.siege_ville || "", sources: (p) => [p.adresse_proprietaire ? "Pages Blanches (118000)" : (p.cible?.societe?.siege_adresse || p.cible?.societe?.siege_ville) && p.cible?.societe?.source] },
  { cle: "adresse", titre: "Adresse", largeur: 240, lire: (p) => [p.adresse || p.cible?.adresse, p.cible?.arrondissement || p.cible?.ville || p.ville].filter(Boolean).join(", "), sources: (p) => [!p.adresse && p.cible?.adresse && p.cible?.source] },
  { cle: "emplacement", titre: "Emplacement", largeur: 110, lire: (p) => ROND[p.cible?.emplacement] || "" },
  { cle: "email", titre: "Email", largeur: 190, editable: true, lire: (p) => p.email || "" },
  { cle: "tentatives", titre: "Tentatives", largeur: 95, lire: (p) => String(p.tentatives || 0) },
  { cle: "prochaine", titre: "Prochaine action", largeur: 220, lire: (p) => [p.prochaine_action_le ? dateCourte(p.prochaine_action_le) : null, p.prochaine_action].filter(Boolean).join(" · ") },
  { cle: "remarque", titre: "Remarque", largeur: 260, editable: true, lire: (p) => p.remarque || "" },
  { cle: "tel_commerce", titre: "Numéro du commerce", largeur: 160, lire: (p) => p.telephone_commerce || p.cible?.telephone || "", sources: (p) => [p.cible?.telephone ? p.cible?.source : p.telephone_commerce ? "Data-B" : null] },
  { cle: "dernier", titre: "Dernier échange", largeur: 260, lire: (p) => { const h = [...(p.historique || [])].reverse().find((x) => x.type !== "creation"); return h ? `${dateCourte(h.le)} · ${h.texte}` : ""; } },
];


/**
 * La fiche d'un commerce de la liste (25 oct. 2026, Jules : « la liste devient une file, la fiche fait le reste ») : la
 * fiche commune, la même que sur la carte et dans « Mon secteur ». À l'ordinateur à droite, sur toute la hauteur ; au
 * téléphone au milieu de l'écran. Plus de vitrine ni de boutons à part : appeler, c'est toucher le numéro de la fiche.
 */
function PanneauCommerce({ p, onFermer }) {
  const large = typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
  // Dans le <body> (25 oct. 2026) : posé dans la page, il restait sous la cloche et la barre du haut, qui sont au-dessus du contenu.
  return createPortal(
    <motion.div className="fixed inset-0 z-[70] flex items-center justify-center bg-fond/60 p-3 backdrop-blur-sm md:items-stretch md:justify-end md:p-0" onClick={onFermer}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease: "easeInOut" }}>
      <motion.div className="flex w-full flex-col overflow-hidden bg-rail md:h-full md:max-w-[480px] md:border-l md:border-trait max-md:max-h-[86dvh] max-md:max-w-[440px] max-md:rounded-[12px]" onClick={(e) => e.stopPropagation()}
        initial={{ x: large ? 28 : 0, scale: large ? 1 : 0.96 }} animate={{ x: 0, scale: 1 }} exit={{ x: large ? 28 : 0, scale: large ? 1 : 0.96 }} transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <FicheMandataire id={p.id} onFermer={onFermer} repli={{ commerce: p.commerce || p.cible?.enseigne, adresse: [p.adresse || p.cible?.adresse, p.ville].filter(Boolean).join(", "), ou: p.ou }} />
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

// La case vide a le trait des lignes du tableau (31 oct. 2026, Jules : « trop blanc »).
const Case = ({ oui }) => (
  <span className="grid h-[18px] w-[18px] flex-none place-items-center rounded-[5px] border"
    style={{ borderColor: oui ? "rgb(var(--k-menthe-rgb))" : "var(--k-trait)", background: oui ? "rgb(var(--k-menthe-rgb))" : "transparent" }}>
    {oui && <Check className="h-3 w-3" style={{ color: "rgb(var(--k-sur-menthe-rgb))" }} />}
  </span>
);

function Cellule({ p, col, onEnregistrer }) {
  const valeur = col.lire ? col.lire(p) : p[col.cle] || "";
  const [edition, setEdition] = useState(false);
  const [texte, setTexte] = useState(valeur);
  useEffect(() => { if (!edition) setTexte(valeur); }, [valeur, edition]);
  const source = col.source?.(p) || null;
  const pastilles = valeur ? <Sources textes={col.sources?.(p)} p={p} /> : null;
  // Le texte et sa gélule se suivent et passent à la ligne ensemble : jamais
  // l'un par-dessus l'autre. Un numéro ne se coupe pas au milieu.
  const texteClasse = `${col.cle === "telephone" || col.cle === "tel_commerce" ? "whitespace-nowrap" : "truncate"} min-w-0 text-[13.5px] leading-[1.5]`;
  if (!col.editable) {
    return (
      <span className="flex min-w-0 items-center justify-center text-craie" title={source ? `${valeur} · ${source}` : valeur || undefined}>
        <span className={texteClasse}>{valeur || <span className="text-bord-vif">—</span>}</span>
        {pastilles}
      </span>
    );
  }
  if (edition) {
    const valider = () => { setEdition(false); if (texte !== valeur) onEnregistrer({ [col.cle]: texte }, { [col.cle]: p[col.cle] ?? "" }); };
    return <textarea autoFocus aria-label={col.titre} value={texte} onChange={(e) => setTexte(e.target.value)} onBlur={valider}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); valider(); } if (e.key === "Escape") { setTexte(valeur); setEdition(false); } }}
      rows={2} className="w-full resize-none rounded-md border border-menthe/60 bg-fond px-2 py-1 text-[13.5px] text-encre outline-none max-md:text-[16px]" />;
  }
  // Les pastilles suivent le texte, hors du bouton : leur clic consulte la
  // source sans ouvrir l'édition, et l'ensemble passe à la ligne proprement.
  return (
    <span className="flex w-full min-w-0 items-center justify-center">
      <button type="button" onClick={() => setEdition(true)} className={`border-0 p-0 text-left text-craie hover:text-encre ${texteClasse}`}
        style={{ background: "transparent", ...(col.cle === "telephone" ? { fontVariantNumeric: "tabular-nums" } : {}) }}
        title={valeur ? `${valeur}${source ? ` · ${source}` : ""} (clic pour modifier)` : "Clic pour remplir"}>
        {valeur || <span className="text-bord-vif">—</span>}
      </button>
      {pastilles}
    </span>
  );
}

// Les filtres de la liste, en pilule, comme ceux d'une ville de la Prospection de l'admin.
// Les fiches dans Biens (rendez-vous fixé) et celles sans intérêt sortent des listes à prospecter (24 oct. 2026) ;
// « Sorties » les retrouve.
const SORTIES = ["rdv_pris", "mandat_signe", "pas_vendeur"];
// Trois filtres, comptés (25 oct. 2026, Jules) : la file à contacter, ceux déjà contactés, et ceux qui sont sortis.
// « Tous » en premier et par défaut (31 oct. 2026, Jules : une seule liste, avec le statut, qu'on trie et qu'on filtre) :
// les commerces à contacter et ceux déjà contactés, ensemble ; les sorties restent à part.
const FILTRES = [
  ["tous", "Tous", (p) => !SORTIES.includes(p.statut)],
  ["a_appeler", "À contacter", (p) => ["a_appeler", "a_recontacter"].includes(p.statut)],
  ["en_cours", "Contacté", (p) => ["contacte", "en_discussion"].includes(p.statut)],
  ["rdv", "Sorties", (p) => SORTIES.includes(p.statut)],
];
// Les colonnes de la file : le statut, le numéro, la prochaine action, le dernier échange. Le reste est dans la fiche.
const VISIBLES = ["statut", "telephone", "prochaine", "dernier"];
const COLONNES_FILE = VISIBLES.map((k) => COLONNES.find((c) => c.cle === k)).filter(Boolean).map((c) => (c.cle === "telephone" ? { ...c, titre: "Numéro", largeur: 170 } : c));
// L'ordre de la file : les relances dues d'abord, puis les « à contacter », puis le reste ; à rang égal, la plus ancienne échéance.
const echeance = (p) => Date.parse(p.prochaine_action_le || "") || Infinity;
// Le titre d'une colonne, cliquable : un clic trie, le deuxième inverse, le troisième rend l'ordre de la file.
function TitreTri({ cle, mot, tri, setTri }) {
  const actif = tri?.cle === cle;
  return (
    <button type="button" onClick={() => setTri(!actif ? { cle, sens: 1 } : tri.sens === 1 ? { cle, sens: -1 } : null)}
      title={actif ? (tri.sens === 1 ? "Trié : cliquer pour inverser" : "Trié à l'envers : cliquer pour revenir à l'ordre de la file") : "Cliquer pour trier"}
      className="inline-flex items-center gap-1 whitespace-nowrap p-0 text-ardoise hover:text-encre" style={{ background: "transparent" }}>
      {mot}{actif && <ChevronDown className={`h-3 w-3 ${tri.sens < 0 ? "rotate-180" : ""}`} />}
    </button>
  );
}

// La valeur d'une colonne pour le tri : le texte affiché, ou la date pour la prochaine action.
const valeurTri = (p, cle, libelles) => {
  if (cle === "commerce") return p.commerce || p.nom || "";
  if (cle === "statut") return libelles?.[p.statut] || p.statut || "";
  if (cle === "prochaine") return echeance(p);
  const col = COLONNES.find((c) => c.cle === cle);
  return String(col?.lire?.(p) ?? "");
};
const rangFile = (p, maintenant) => (echeance(p) <= maintenant ? 0 : ["a_appeler", "a_recontacter"].includes(p.statut) ? 1 : 2);

/**
 * La fiche d'un point de la carte (maquette de Jules, 24 oct. 2026) : la fiche commune (FicheMandataire). À l'ordinateur,
 * à droite de la carte sur toute la hauteur ; au téléphone, au milieu de l'écran.
 */
// `centre` : la fiche au centre de l'écran, sur ordinateur comme au téléphone (le mode terrain, 25 oct. 2026, Jules).
export function FichePoint({ fiche: p, onFermer, centre = false }) {
  // Plus haute (1er nov. 2026, Jules : « elle ne prend pas assez de hauteur ») : 90 % de l'écran au centre et au téléphone,
  // quel que soit son contenu, au lieu de sa hauteur naturelle bornée à 82 %.
  const large = !centre && typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
  return (
    <>
      {/* Au téléphone (ou au centre), un voile derrière la fiche posée au milieu. */}
      <motion.div className={`absolute inset-0 z-10 bg-fond/40 ${centre ? "" : "md:hidden"}`} onClick={onFermer} aria-hidden
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease: "easeInOut" }} />
      {/* Elle glisse en entrant et en sortant, doucement (24 oct. 2026) : de la droite à l'ordinateur, du centre au téléphone. */}
      {/* Centrée par un conteneur flex, pas par un décalage CSS : l'animation (transform) l'écraserait. */}
      <div className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-3 ${centre ? "" : "md:inset-y-0 md:left-auto md:right-0 md:block md:p-0"}`}>
      <motion.aside initial={{ opacity: 0, x: large ? 28 : 0, scale: large ? 1 : 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: large ? 28 : 0, scale: large ? 1 : 0.96 }}
        transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
        className={`pointer-events-auto flex flex-col overflow-hidden border border-bord-doux bg-rail shadow-[0_12px_40px_rgb(0_0_0/0.3)] ${centre ? "h-[90dvh] w-full max-w-[460px] rounded-[18px]" : "md:h-full md:w-[420px] md:border-l md:border-trait max-md:h-[90dvh] max-md:w-full max-md:max-w-[440px] max-md:rounded-[18px]"}`}>
        {/* Le défilement dans un bloc intérieur (25 oct. 2026, Jules : « à droite la card a les coins carrés ») : la barre de
            défilement d'un bloc arrondi n'est pas coupée par ses coins ; ici le cadre arrondi la coupe. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <FicheMandataire id={p.id} onFermer={onFermer} repli={{ commerce: p.commerce || p.nom, adresse: p.adresse, ou: p.ou }} />
        </div>
      </motion.aside>
      </div>
    </>
  );
}

/**
 * La liste en grand écran (24 oct. 2026, Jules) : la carte Google en plein écran avec les commerces de la liste ; un
 * point touché dit seulement le nom du commerce ; une petite croix en haut à gauche ferme ; le bouton de localisation
 * pose « vous êtes ici » en temps réel, pour les trouver sur le terrain.
 */
function CarteListeGrandEcran({ fiches, onFermer }) {
  const [choisi, setChoisi] = useState(null);
  const [moi, setMoi] = useState(null);
  const [suivi, setSuivi] = useState(null); // l'identifiant de watchPosition
  const [centrer, setCentrer] = useState(false);
  const places = fiches.filter((p) => p.position);
  const marqueurs = useMemo(() => places.map((p) => ({ id: p.id, lat: p.position.lat, lon: p.position.lon, titre: p.commerce || p.nom || "", couleur: JL.menthe })), [places]);
  const fiche = places.find((p) => p.id === choisi) || null;
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", echap); document.body.style.overflow = avant; };
  }, [onFermer]);
  // La position suivie s'arrête en fermant.
  useEffect(() => () => { if (suivi != null) navigator.geolocation?.clearWatch(suivi); }, [suivi]);
  // La carte se cale sur la position une fois, à l'activation (ou à un nouvel appui), puis laisse la main.
  useEffect(() => { if (centrer && moi) { const t = setTimeout(() => setCentrer(false), 0); return () => clearTimeout(t); } return undefined; }, [centrer, moi]);
  const localiser = () => {
    if (!navigator.geolocation) { toast.error("La localisation n'est pas disponible sur cet appareil."); return; }
    setCentrer(true);
    if (suivi != null) return;
    const id = navigator.geolocation.watchPosition(
      (p) => setMoi({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy }),
      (e) => { toast.error(e?.code === 1 ? "Autorisez la localisation dans le navigateur pour vous voir sur la carte." : "Position introuvable pour l'instant."); navigator.geolocation.clearWatch(id); setSuivi(null); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    setSuivi(id);
  };
  return createPortal(
    <motion.div className="fixed inset-0 z-[90] bg-fond" role="dialog" aria-label="Carte de la liste"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: "easeInOut" }}>
      <CarteGoogleSecteurs secteurs={[]} marqueurs={marqueurs} marqueurActif={choisi} onMarqueur={setChoisi} moi={moi} suivreMoi={centrer} />
      <button type="button" onClick={onFermer} aria-label="Fermer la carte" title="Fermer"
        className="absolute left-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full border border-trait bg-surface-pleine text-ardoise shadow-[0_4px_14px_rgb(0_0_0/0.18)] hover:text-encre"
        style={{ marginTop: "env(safe-area-inset-top)" }}>
        <X className="h-4 w-4" />
      </button>
      <button type="button" onClick={localiser} aria-label="Me localiser" title="Me localiser"
        className={`absolute bottom-6 right-4 z-10 grid h-12 w-12 place-items-center rounded-full border shadow-[0_6px_18px_rgb(0_0_0/0.22)] ${fiche ? "md:right-[436px]" : ""} ${moi ? "border-pervenche bg-surface-pleine text-pervenche" : "border-trait bg-surface-pleine text-craie hover:text-encre"}`}
        style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <LocateFixed className="h-5 w-5" />
      </button>
      <AnimatePresence>{fiche && <FichePoint key={fiche.id} fiche={fiche} onFermer={() => setChoisi(null)} />}</AnimatePresence>
      {places.length < fiches.length && (
        <span className="absolute left-14 top-4 z-10 rounded-full bg-surface-pleine/90 px-3 py-1 text-[12px] text-ardoise backdrop-blur" style={{ marginTop: "env(safe-area-inset-top)" }}>
          {places.length} sur la carte · {fiches.length - places.length} sans position
        </span>
      )}
    </motion.div>,
    document.body,
  );
}

export default function TableauListe({ onglets = null, fiches, libelles, listeId = null, carteDemandee = false, onCarteVue = null, reste = null, onSupprimer = null, agent = false, chiffres = null }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState("tous");
  // Le tri d'une colonne, d'un clic sur son titre ; sans tri, l'ordre de la file (relances dues, puis à contacter).
  const [tri, setTri] = useState(null);
  const [retirer, setRetirer] = useState(false);
  // Les lignes cochées, pour agir en lot.
  const [coches, setCoches] = useState(() => new Set());
  // La bande des listes et de la recherche (3 déc. 2026, Jules : « règle les problèmes de la page Listes au niveau du
  // design », capture d'un rectangle noir posé sur le halo) : transparente tant qu'elle est à sa place, elle ne prend un
  // fond (celui de la page, flouté) que quand elle reste collée en haut pendant le défilement.
  const repere = useRef(null);
  const [colle, setColle] = useState(false);
  useEffect(() => {
    const el = repere.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const obs = new IntersectionObserver(([e]) => setColle(!e.isIntersecting), { threshold: 0 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const [ouvert, setOuvert] = useState(null); // la fiche ouverte, à droite
  const [grandEcran, setGrandEcran] = useState(false); // la carte des commerces de la liste, en plein écran
  // L'onglet « Carte » de la page (à droite de Listes) l'ouvre ; la demande est consommée aussitôt (24 oct. 2026).
  useEffect(() => {
    if (!carteDemandee) return;
    if ((fiches || []).some((p) => p.position)) setGrandEcran(true);
    else toast.error("Aucun commerce de cette liste n'a de position à montrer sur la carte.");
    onCarteVue?.();
  }, [carteDemandee, fiches, onCarteVue]);
  const basculer = (id) => setCoches((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // À l'ouverture, les propriétaires manquants se cherchent en fond (sources
  // ouvertes, gratuit) ; tant qu'il en manque, la liste se relit.
  // Ce que le serveur lui-même a encore à chercher (une fiche déjà cherchée ne compte plus) ; sans lui, rien n'est annoncé.
  const sansProprio = reste?.proprietaires || 0;
  const sansNumero = reste?.numeros || 0;
  const [recherche, setRecherche] = useState(false);
  useEffect(() => {
    if (!listeId) return;
    base44.request("POST", `${API}/listes/${listeId}/proprietaires`)
      .then((r) => setRecherche((r?.lancees || 0) > 0))
      .catch(() => {});
  }, [listeId]);
  // Bornée (1er nov. 2026) : un propriétaire introuvable laissait la page relire toutes les listes toutes les cinq
  // secondes, sans fin, et chargeait le serveur pour tous. Elle s'arrête après six relectures sans progrès.
  const restant = useRef(0);
  restant.current = sansProprio + sansNumero;
  useEffect(() => {
    if (!recherche) return undefined;
    if (!sansProprio && !sansNumero) { setRecherche(false); return undefined; }
    let avant = null, immobile = 0;
    const t = setInterval(() => {
      if (restant.current === avant) immobile += 1; else { avant = restant.current; immobile = 0; }
      if (immobile >= 6) { clearInterval(t); setRecherche(false); return; }
      queryClient.invalidateQueries({ queryKey: ["m-listes"] });
    }, 5000);
    return () => clearInterval(t);
  }, [recherche, sansProprio, sansNumero, queryClient]);
  const rafraichir = () => {
    for (const k of [["m-listes"], ["mandataire-proprietaires"], ["mandataire-jour"]]) queryClient.invalidateQueries({ queryKey: k });
  };
  const onErr = (e) => toast.error(e?.message || "Impossible");
  const modifier = useMutation({ mutationFn: ({ id, champs }) => base44.request("PATCH", `${API}/proprietaires/${id}`, { body: champs }), onSuccess: rafraichir, onError: onErr });
  // Pas d'intérêt : la fiche sort des listes, une relance dans six mois (24 oct. 2026).
  const statut = useMutation({ mutationFn: ({ id, statut: s }) => base44.request("POST", `${API}/proprietaires/${id}/statut`, { body: { statut: s, ...(s === "pas_vendeur" ? { rappel_dans_jours: 180, note: "Pas d'intérêt" } : {}) } }), onSuccess: rafraichir, onError: onErr });
  const supprimer = useMutation({ mutationFn: (id) => base44.request("DELETE", `${API}/proprietaires/${id}`), onSuccess: rafraichir, onError: onErr });

  // Retour en arrière et en avant sur les actions de la liste (1er nov. 2026, Jules : « on supprime un commerce, on
  // retourne en arrière ») : un retrait, un statut, une case modifiée. ⌘Z / Ctrl+Z et ⇧⌘Z marchent aussi.
  const [passe, setPasse] = useState([]);
  const [futur, setFutur] = useState([]);
  const [rejoue, setRejoue] = useState(false);
  const noter = (a) => { setPasse((x) => [...x.slice(-49), a]); setFutur([]); };
  const nomDe = (id) => { const p = (fiches || []).find((x) => x.id === id); return p?.commerce || p?.nom || "ce commerce"; };
  const jouer = async (a, sens) => {
    const avant = sens === "annuler";
    if (a.type === "retrait") {
      for (const id of a.ids) await (avant ? base44.request("POST", `${API}/proprietaires/${id}/restaurer`) : base44.request("DELETE", `${API}/proprietaires/${id}`));
    } else if (a.type === "statut") {
      const s = avant ? a.avant : a.apres;
      await base44.request("POST", `${API}/proprietaires/${a.id}/statut`, { body: { statut: s, ...(s === "pas_vendeur" ? { rappel_dans_jours: 180, note: "Pas d'intérêt" } : {}) } });
    } else if (a.type === "champs") {
      await base44.request("PATCH", `${API}/proprietaires/${a.id}`, { body: avant ? a.avant : a.apres });
    }
  };
  const bouger = async (sens) => {
    const pile = sens === "annuler" ? passe : futur;
    const a = pile[pile.length - 1];
    if (!a || rejoue) return;
    setRejoue(true);
    try {
      await jouer(a, sens);
      if (sens === "annuler") { setPasse((x) => x.slice(0, -1)); setFutur((x) => [...x, a]); } else { setFutur((x) => x.slice(0, -1)); setPasse((x) => [...x, a]); }
      toast.success(`${sens === "annuler" ? "Annulé" : "Rétabli"} : ${a.mot}`);
    } catch (e) { onErr(e); } finally { setRejoue(false); rafraichir(); }
  };
  const bougerRef = useRef(bouger);
  bougerRef.current = bouger;
  useEffect(() => {
    const k = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      e.preventDefault();
      bougerRef.current(e.shiftKey ? "retablir" : "annuler");
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const lignes = useMemo(() => {
    const t = q.trim().toLowerCase();
    const garde = (FILTRES.find(([k]) => k === filtre) || FILTRES[0])[2];
    const maintenant = Date.now();
    return (fiches || []).filter(garde).filter((p) => !t || `${p.commerce || ""} ${p.nom || ""} ${p.cible?.proprietaire || ""} ${p.cible?.societe?.nom || ""} ${p.adresse || p.cible?.adresse || ""} ${p.telephone || ""}`.toLowerCase().includes(t))
      .sort((a, b) => {
        if (!tri) return rangFile(a, maintenant) - rangFile(b, maintenant) || echeance(a) - echeance(b);
        const va = valeurTri(a, tri.cle, libelles);
        const vb = valeurTri(b, tri.cle, libelles);
        // Les cases vides toujours en bas, quel que soit le sens.
        const videA = va === "" || va === Infinity;
        const videB = vb === "" || vb === Infinity;
        if (videA !== videB) return videA ? 1 : -1;
        const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "fr", { numeric: true });
        return c * tri.sens || rangFile(a, maintenant) - rangFile(b, maintenant);
      });
  }, [fiches, q, filtre, tri, libelles]);
  const compte = (k) => (fiches || []).filter((FILTRES.find(([x]) => x === k) || FILTRES[0])[2]).length;
  // 15 commerces par page (3 nov. 2026, Jules : « trop longues à charger, je veux voir les 15 premières, après c'est sur
  // d'autres pages » ; 50 depuis le 30 oct.) : la recherche, les filtres, « tout cocher » et la carte portent sur toute
  // la liste ; seul le tableau n'en dessine que 15, et seules ces 15 lignes demandent leurs détails au serveur.
  const PAR_PAGE = 15;
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [q, filtre, listeId, tri]);
  const pageCourante = Math.min(page, Math.max(1, Math.ceil(lignes.length / PAR_PAGE)));
  const pageBrute = lignes.slice((pageCourante - 1) * PAR_PAGE, pageCourante * PAR_PAGE);
  // Plus de détails demandés par page : ils ne servaient qu'à lancer la photo de la fiche, retirée le 6 nov. 2026.
  const affichees = pageBrute;
  // Les cases suivent la liste : une fiche partie n'est plus cochée.
  useEffect(() => { setCoches((c) => new Set([...c].filter((id) => (fiches || []).some((p) => p.id === id)))); }, [fiches]);
  const tout = lignes.length > 0 && lignes.every((p) => coches.has(p.id));

  return (
    <div className="flex flex-col">
      {/* Les noms des listes et la ligne de la recherche restent en haut quand on fait défiler la liste (3 nov. 2026,
          Jules). Au téléphone, sous la barre du haut. */}
      <div ref={repere} aria-hidden="true" className="h-px" />
      <div className={`sticky top-[var(--k-haut-mobile,0px)] z-30 transition-colors md:top-0 ${colle ? "bg-fond/80 backdrop-blur-xl" : "bg-transparent"}`}>
      {onglets}
      <div data-zone="listes" className="pb-3 pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-8 w-[320px] items-center gap-2 rounded-full bg-relief px-3.5 focus-within:ring-1 focus-within:ring-bord-doux max-md:h-10 max-md:w-full">
          <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Commerce, propriétaire, numéro"
            className="w-full border-none bg-transparent text-[13.5px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        </div>
        {/* Au téléphone, la pilule défile sur une ligne. */}
        <div className="flex gap-0.5 max-md:max-w-full max-md:overflow-x-auto max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
          {FILTRES.map(([k, mot]) => (
            <button key={k} type="button" onClick={() => setFiltre(k)}
              className={`h-7 rounded-full px-3 text-[13px] max-md:h-10 max-md:flex-none max-md:whitespace-nowrap ${filtre === k ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`}
              style={filtre === k ? undefined : { background: "transparent" }}>{mot} <span className="tabular-nums text-brume">{compte(k)}</span></button>
          ))}
        </div>
        <span className="ml-auto text-[13.5px] text-ardoise max-md:ml-0">
          {/* La recherche des propriétaires et des numéros tourne en fond, sans compteur (30 oct. 2026, Jules). */}
          {chiffres ? (
            // Des flèches à la place de « n faits sur m · k RDV » (1er nov. 2026, Jules) : revenir sur la dernière action
            // (un retrait, un statut, une case), puis la refaire. Les pages se changent en bas de la liste.
            <span className="inline-flex items-center gap-1.5">
              <button type="button" onClick={() => bouger("annuler")} disabled={!passe.length || rejoue} aria-label={passe.length ? `Annuler : ${passe[passe.length - 1].mot}` : "Rien à annuler"} title={passe.length ? `Annuler : ${passe[passe.length - 1].mot}` : "Rien à annuler"}
                className="grid h-8 w-8 place-items-center rounded-full border border-trait text-encre hover:border-bord-vif disabled:opacity-35" style={{ background: "transparent" }}>
                {rejoue ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => bouger("retablir")} disabled={!futur.length || rejoue} aria-label={futur.length ? `Rétablir : ${futur[futur.length - 1].mot}` : "Rien à rétablir"} title={futur.length ? `Rétablir : ${futur[futur.length - 1].mot}` : "Rien à rétablir"}
                className="grid h-8 w-8 place-items-center rounded-full border border-trait text-encre hover:border-bord-vif disabled:opacity-35" style={{ background: "transparent" }}>
                <Redo2 className="h-4 w-4" />
              </button>
              <span className="ml-1 tabular-nums">{lignes.length} commerce{lignes.length > 1 ? "s" : ""}</span>
            </span>
          ) : `${lignes.length} commerce${lignes.length > 1 ? "s" : ""}${agent ? " · remplie par votre agent IA" : ""}`}
        </span>
        {onSupprimer && (
          // L'icône seule (25 oct. 2026, Jules), le mot au survol et pour les lecteurs d'écran.
          <button type="button" onClick={onSupprimer} aria-label="Supprimer la liste" title="Supprimer la liste"
            className="grid h-8 w-8 place-items-center rounded-full border border-trait text-alerte hover:border-alerte" style={{ background: "transparent" }}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      </div>
      </div>
      <div>

      {coches.size > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 k-verre px-4 py-2.5">
          <span className="text-[13.5px] text-encre">{coches.size} commerce{coches.size > 1 ? "s" : ""} coché{coches.size > 1 ? "s" : ""}</span>
          <button type="button" onClick={() => setRetirer(true)} disabled={supprimer.isPending}
            className="inline-flex h-8 max-md:h-10 items-center gap-2 rounded-full border border-trait px-4 text-[13.5px] text-alerte hover:border-alerte disabled:opacity-50" style={{ background: "transparent" }}>
            {supprimer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Retirer de la liste
          </button>
          <button type="button" onClick={() => setCoches(new Set())} className="text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Tout décocher</button>
        </div>
      )}

      <AnimatePresence>{grandEcran && <CarteListeGrandEcran key="carte" fiches={lignes} onFermer={() => setGrandEcran(false)} />}</AnimatePresence>

      {/* Pas de hauteur fixe : le tableau s'allonge avec ses lignes, la page défile.
          Seul le débord horizontal (colonnes sur un écran étroit) défile dans le cadre. */}
      {/* Au téléphone, plus de tableau (25 oct. 2026) : une ligne par commerce, le nom, la pastille du statut, la prochaine
          action ; un toucher ouvre la fiche au milieu de l'écran. */}
      <ul className="m-0 mt-4 list-none overflow-hidden k-verre p-0 md:hidden">
        {affichees.map((p) => (
          <li key={p.id} className="border-b border-trait last:border-b-0">
            <button type="button" onClick={() => setOuvert(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left" style={{ background: "transparent" }}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-encre">{p.commerce || p.cible?.enseigne || "Commerce"}</span>
                <span className="block truncate text-[12.5px] text-ardoise">{[p.prochaine_action_le ? dateCourte(p.prochaine_action_le) : null, p.prochaine_action].filter(Boolean).join(" · ") || p.ville || ""}</span>
              </span>
              <span className={`inline-flex h-7 flex-none items-center gap-1.5 rounded-full px-2.5 text-[12px] ${TEINTES_STATUT[TON_STATUT[p.statut] || "neutre"]}`}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--point)" }} />{libelles[p.statut] || p.statut}
              </span>
            </button>
          </li>
        ))}
        {!lignes.length && <li className="px-6 py-10 text-center text-[13.5px] text-brume">{q ? "Rien ne correspond à la recherche." : filtre === "a_appeler" ? "Plus personne à contacter dans cette liste." : "Rien ici."}</li>}
      </ul>
      {/* Le cadre a le trait des lignes, sans trait doublé à droite ni en bas (Jules, 31 oct. 2026). */}
      {/* Une seule surface, pleine (3 déc. 2026) : les colonnes figées (case, commerce) gardaient le fond de la barre,
          plus foncé que le verre des autres colonnes ; tout le tableau prend maintenant le même gris plein. */}
      <div className="mt-4 overflow-x-auto rounded-[12px] border border-trait bg-surface-pleine max-md:hidden">
        {/* Bordures séparées, pas fusionnées (25 oct. 2026, Jules : « on voit du texte passer derrière ») : fusionnées, les traits
            appartiennent au tableau et ne suivent pas les colonnes figées, le texte qui défile se voyait au travers ; séparées,
            chaque cellule porte les siens, peints sur son fond opaque. */}
        <table className="min-w-full border-separate border-spacing-0 text-[13.5px] [&_tr>*:last-child]:border-r-0 [&_tbody>tr:last-child>td]:border-b-0">
          <thead>
            <tr>
              <th className="sticky left-0 z-30 border-b border-r border-trait bg-surface-pleine px-0 h-[35px] py-0" style={{ width: 44, minWidth: 44, maxWidth: 44 }}>
                <button type="button" onClick={() => setCoches(tout ? new Set() : new Set(lignes.map((p) => p.id)))} disabled={!lignes.length}
                  aria-label={tout ? "Tout décocher" : "Tout cocher"} title={tout ? "Tout décocher" : "Tout cocher"}
                  className="grid w-full place-items-center disabled:opacity-40" style={{ background: "transparent" }}>
                  <Case oui={tout} />
                </button>
              </th>
              <th className="sticky left-[44px] z-30 min-w-[220px] max-md:min-w-[140px] border-b border-r border-trait bg-surface-pleine h-[35px] py-0 px-2.5 text-left text-[12.5px] font-normal text-ardoise"><TitreTri cle="commerce" mot="Commerce" tri={tri} setTri={setTri} /></th>
              {COLONNES_FILE.map((c) => (
                <th key={c.cle} className="border-b border-r border-trait bg-surface-pleine px-2.5 h-[35px] py-0 text-center text-[12.5px] font-normal text-ardoise" style={{ minWidth: c.largeur }}><TitreTri cle={c.cle} mot={c.titre} tri={tri} setTri={setTri} /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {affichees.map((p) => {
              // On appelle le propriétaire des murs, pas la boulangerie. Un
              // propriétaire-occupant se joint par le commerce : même numéro.
              const tel = p.telephone || (p.cible?.proprietaire_occupant ? p.cible?.telephone : null) || null;
              const enregistrer = (champs, avant) => {
                modifier.mutate({ id: p.id, champs });
                if (avant) noter({ type: "champs", id: p.id, avant, apres: champs, mot: `${Object.keys(champs).join(", ")} de ${p.commerce || p.nom || "ce commerce"}` });
              };
              // Le survol et la coche voilent chaque case, colonnes figées comprises (3 déc. 2026) : posés sur la ligne, ils
              // passaient sous le fond plein des colonnes figées et la ligne paraissait coupée en deux.
              const teinte = coches.has(p.id) ? "shadow-[inset_0_0_0_999px_rgb(var(--k-menthe-rgb)/0.07)]" : "group-hover:shadow-[inset_0_0_0_999px_rgb(var(--k-encre-rgb)/0.04)]";
              return (
                // Toute la ligne ouvre la fiche (26 oct. 2026, Jules) ; les cases, le statut, le numéro et les cellules à
                // modifier gardent leur geste.
                <tr key={p.id} onClick={(e) => { if (!e.target.closest("a, button, input, select, textarea, label, [role=button]")) setOuvert(p.id); }}
                  className="group cursor-pointer">
                  <td className={`sticky left-0 z-10 border-b border-r border-trait bg-surface-pleine px-0 h-[36px] py-0 align-middle ${teinte}`} style={{ width: 44, minWidth: 44, maxWidth: 44 }}>
                    <button type="button" onClick={() => basculer(p.id)} aria-label={`Cocher ${p.commerce || p.cible?.enseigne || "la ligne"}`}
                      className="grid w-full place-items-center" style={{ background: "transparent" }}>
                      <Case oui={coches.has(p.id)} />
                    </button>
                  </td>
                  <td className={`sticky left-[44px] z-10 border-b border-r border-trait bg-surface-pleine h-[36px] overflow-hidden whitespace-nowrap py-0 px-2.5 align-middle ${teinte}`}>
                    <button type="button" onClick={() => setOuvert(p.id)} title="Ouvrir la fiche"
                      className="block max-w-[340px] truncate border-0 p-0 text-left text-[13.5px]" style={{ background: "transparent" }}>
                      <span className="text-encre hover:text-menthe">{p.commerce || p.cible?.enseigne || "Commerce"}</span>
                      {(p.ville || p.cible?.ville) && <span className="text-ardoise"> · {p.ville || p.cible.ville}</span>}
                    </button>
                  </td>
                  {COLONNES_FILE.map((c) => (
                    <td key={c.cle} className={`relative h-[36px] overflow-hidden whitespace-nowrap border-b border-r border-trait px-2.5 py-0 text-center align-middle ${teinte} ${c.cle === "statut" ? CLASSES_STATUT[COULEUR_FILE[p.statut] || "gris"] : ""}`} style={{ minWidth: c.largeur, maxWidth: c.largeur + 80 }}>
                      {c.cle === "telephone" ? (
                        // Le numéro se touche pour appeler (25 oct. 2026) ; à défaut, celui du commerce, dit comme tel.
                        tel ? <a href={`tel:${String(tel).replace(/[^\d+]/g, "")}`} className="whitespace-nowrap text-[13.5px] text-encre hover:text-menthe" style={{ fontVariantNumeric: "tabular-nums" }}>{tel}</a>
                          : (p.telephone_commerce || p.cible?.telephone) ? <a href={`tel:${String(p.telephone_commerce || p.cible.telephone).replace(/[^\d+]/g, "")}`} className="whitespace-nowrap text-[13.5px] text-craie hover:text-encre" title="Le commerce, pas le propriétaire" style={{ fontVariantNumeric: "tabular-nums" }}>{p.telephone_commerce || p.cible.telephone} <span className="text-ardoise">(commerce)</span></a>
                          : <span className="text-[13.5px] text-brume">À trouver</span>
                      ) : c.cle === "statut" ? (
                        // La case entière colorée, comme les Acquéreurs (8 nov. 2026, Jules) : un clic ouvre toujours le choix.
                        <span className="block truncate">
                          {libelles[p.statut] || p.statut}
                          <select aria-label={`Statut de ${p.commerce || p.nom}`} value={p.statut} onChange={(e) => { noter({ type: "statut", id: p.id, avant: p.statut, apres: e.target.value, mot: `statut de ${p.commerce || p.nom || "ce commerce"}` }); statut.mutate({ id: p.id, statut: e.target.value }); }}
                            className="absolute inset-0 cursor-pointer opacity-0 max-md:text-[16px]">
                            {/* Deux statuts en Prospection, Pas d'intérêt pour sortir, et le rendez-vous qui fait passer dans Biens. */}
                            {[["a_appeler", "À contacter"], ["contacte", "Contacté"], ["rdv_pris", "Rendez-vous fixé (passe dans Biens)"], ["pas_vendeur", "Pas d'intérêt"]]
                              .concat(["a_appeler", "contacte", "rdv_pris", "pas_vendeur"].includes(p.statut) ? [] : [[p.statut, libelles[p.statut] || p.statut]])
                              .map(([k, mot]) => <option key={k} value={k}>{mot}</option>)}
                          </select>
                        </span>
                      ) : (
                        <Cellule p={p} col={c} onEnregistrer={enregistrer} />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
            {!lignes.length && <tr><td colSpan={COLONNES_FILE.length + 2} className="px-6 py-10 text-center text-[13.5px] text-brume">{q ? "Rien ne correspond à la recherche." : filtre === "a_appeler" ? "Plus personne à contacter dans cette liste." : "Rien ici."}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pages page={pageCourante} total={lignes.length} parPage={PAR_PAGE} onPage={setPage} />
      <AnimatePresence>
        {ouvert && (fiches || []).some((p) => p.id === ouvert) && (
          <PanneauCommerce key={ouvert} p={(fiches || []).find((p) => p.id === ouvert)} onFermer={() => setOuvert(null)} />
        )}
      </AnimatePresence>
      <AlertDialog open={retirer} onOpenChange={(o) => { if (!o) setRetirer(false); }}>
        <AlertDialogContent className="border-bord-vif bg-surface-pleine sm:rounded-bloc">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-encre">Retirer {coches.size} commerce{coches.size > 1 ? "s" : ""} de la liste ?</AlertDialogTitle>
            <AlertDialogDescription className="text-ardoise">Leurs fiches et leurs relances sont supprimées avec eux.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const ids = [...coches]; for (const id of ids) supprimer.mutate(id); noter({ type: "retrait", ids, mot: ids.length > 1 ? `retrait de ${ids.length} commerces` : `retrait de ${nomDe(ids[0])}` }); setCoches(new Set()); setRetirer(false); }} className="bg-alerte text-fond hover:bg-alerte/90">Retirer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </div>
    </div>
  );
}
