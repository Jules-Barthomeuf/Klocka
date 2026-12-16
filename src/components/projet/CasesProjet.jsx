import React, { useRef, useState } from "react";
import DefileCarte from "./DefileCarte";
import ChronologieBail from "./ChronologieBail";
import { useQuery } from "@tanstack/react-query";
import { CircleHelp, Eye, FileText, Plus, X } from "lucide-react";
import { explicationDe } from "@/lib/explications-bail";
import { base44 } from "@/api/base44Client";
import { J, alpha } from "@/design/jetons";
import { useEdition, ValeurEditable, ValeurForcee, TexteEditable, Bloc, forcee } from "./EditionEnPlace";
import { InfoDot, infoDe, nf } from "./SecteurChiffres";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";
import PanneauSource from "@/components/preanalyse/PanneauSource";
import { ChiffresStrip } from "./SecteurChiffres";
import { dureeJusque } from "./durees";
import { friseDuProjet, friseBornee, jalonsDuBail, fermeDuProjet, personnaliserJalons } from "@/lib/frise-bail";
export { friseDuProjet };

// Les cases de la page projet : un titre, une valeur courte, un détail, un
// « i » pour le texte du bail, et au clic la pièce ouverte à la bonne page.
// Les valeurs viennent du dossier (server/projet-cases.js) ; l'équipe les
// corrige (cases_forcees) et en ajoute (champs_personnalises, style « case »).

export function useCasesProjet(project, isPublic) {
  const { data } = useQuery({
    queryKey: ["cases-projet", project?.id],
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/cases`),
    enabled: !isPublic && !!project?.id && project.id !== "apercu",
    staleTime: 60_000,
    retry: false,
  });
  return isPublic ? project?.cases || null : data || null;
}

/** Le document cité, dans un volet à droite, ouvert à la page. */
export function PanneauPiece({ piece, onFermer }) {
  if (!piece) return null;
  // Sur la page entière, au-dessus de la photo de profil ; un clic à côté le ferme (26 nov. 2026, PanneauSource).
  return (
    <PanneauSource key={`${piece.document_id}:${piece.page}:${piece.citation}`} onFermer={onFermer} className="p-4 max-md:pt-[max(16px,env(safe-area-inset-top))] max-md:pb-[max(16px,env(safe-area-inset-bottom))]">
      {(fermer) => (
        <Visionneuse
          extraction={{ document_id: piece.document_id, document_nom: piece.document_nom, document_url: piece.document_url }}
          ligne={{ page: piece.page, citation: piece.citation, element: piece.titre }}
          onFermer={fermer}
        />
      )}
    </PanneauSource>
  );
}

/** « 4 000 € », comme le serveur les écrit. */
const euros = (n) => `${nf.format(Math.round(Number(n) || 0))} €`;

const nomPiece = (source) => source.categorie || source.document_nom.replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[_]+/g, " ").trim();

function RenvoiPiece({ source }) {
  return (
    <span className="flex items-center gap-1 min-w-0 max-w-full text-[11px] text-brume group-hover:text-menthe transition-colors">
      <FileText className="w-3 h-3 flex-shrink-0" /> <span className="truncate">{nomPiece(source)}{source.page ? ` · p. ${source.page}` : ""}</span>
    </span>
  );
}

const fusionner = (base, force) => ({
  ...base,
  titre: force?.titre || base.titre,
  valeur: force?.valeur || base.valeur,
  detail: force?.detail ?? base.detail,
  info: force?.info || base.info,
});

// Le chemin d'une case corrigée : la clé « bail.loyer_actuel » porte un
// point, d'où un chemin en tableau.
const cheminCase = (zone, id, quoi) => ["cases_forcees", `${zone}.${id}`, quoi];

function Case({ titre, valeur, detail, info, source, onSource, champ, edition }) {
  const cliquable = !!source && !edition?.onChamp;
  const Corps = cliquable ? "button" : "div";
  return (
    <Corps
      type={cliquable ? "button" : undefined}
      onClick={cliquable ? () => onSource({ ...source, titre }) : undefined}
      className={`group relative text-left rounded-[14px] border border-bord-doux bg-[var(--k-surface)] backdrop-blur-xl px-5 py-4 min-h-[112px] flex flex-col transition-colors
        ${cliquable ? "hover:border-menthe/60 cursor-pointer" : ""}`}
    >
      <span className="flex items-center gap-1.5 text-[13px] text-ardoise">
        {champ ? <ValeurEditable champ={`${champ}.titre`} type="text">{titre}</ValeurEditable> : titre}
        {info && !edition?.onChamp && (
          <span onClick={(e) => e.stopPropagation()} className="normal-case tracking-normal"><InfoDot texte={info} /></span>
        )}
      </span>
      <span className="mt-2 text-[22px] max-md:text-[18px] font-medium tracking-[-0.01em] leading-tight text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>
        {champ ? <ValeurEditable champ={`${champ}.valeur`} type="text">{valeur || "—"}</ValeurEditable> : (valeur || "—")}
      </span>
      {(detail || edition?.onChamp) && (
        <span className="mt-1 text-[12.5px] leading-[1.5] text-ardoise">
          {champ ? <ValeurEditable champ={`${champ}.detail`} type="text">{detail || (edition?.onChamp ? "+ détail" : "")}</ValeurEditable> : detail}
        </span>
      )}
      {edition?.onChamp && champ && (
        <span className="mt-2 text-[11px] text-brume">
          <ValeurEditable champ={`${champ}.info`} type="text">{info ? "Info : modifier" : "+ info au survol"}</ValeurEditable>
        </span>
      )}
      {cliquable && <span className="mt-auto pt-2"><RenvoiPiece source={source} /></span>}
    </Corps>
  );
}

/**
 * La grille d'une zone. Côté client, une case sans valeur disparaît ; dans
 * l'éditeur, toutes les cases restent réservées et une case « + » en ajoute.
 */
export default function GrilleCases({ zone, cases, project, onSource }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  const forcees = project?.cases_forcees || {};
  const standard = (cases || []).map((c) => ({ ...fusionner(c, forcees[`${zone}.${c.id}`]), cle: `${zone}.${c.id}` }))
    .filter((c) => enEdition || c.valeur);
  const tous = project?.champs_personnalises || [];
  const ajoutees = tous.map((c, i) => ({ ...c, i })).filter((c) => c.zone === zone && c.style === "case");

  const ajouter = () => edition.onChamp("champs_personnalises", [...tous, { id: `case-${Date.now()}`, zone, style: "case", label: "Titre", valeur: "", detail: "", info: "" }], true);
  const retirer = (i) => edition.onChamp("champs_personnalises", tous.filter((_, k) => k !== i), true);

  if (!standard.length && !ajoutees.length && !enEdition) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3 max-md:gap-2.5">
      {standard.map((c) => (
        <Case key={c.cle} {...c} champ={enEdition ? `cases_forcees.${c.cle}` : null} onSource={onSource} edition={edition} />
      ))}
      {ajoutees.map((c) => (
        <div key={c.id || c.i} className="relative">
          <Case titre={c.label} valeur={c.valeur} detail={c.detail} info={c.info} edition={edition}
            champ={enEdition ? `champs_personnalises.${c.i}` : null} />
          {enEdition && (
            <button type="button" onClick={() => retirer(c.i)} aria-label="Retirer cette case" title="Retirer cette case"
              className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center text-brume hover:text-alerte">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}
      {enEdition && (
        <button type="button" onClick={ajouter}
          className="rounded-xl border border-dashed border-bord-doux min-h-[112px] flex flex-col items-center justify-center gap-1.5 text-[12.5px] text-ardoise hover:text-encre hover:border-bord-vif transition-colors">
          <Plus className="w-4 h-4" /> Ajouter une case
        </button>
      )}
    </div>
  );
}

// Une date en français. Une échéance saisie en toutes lettres (« 15 mars
// 2035 ») ne se relit pas en Date : on la rend telle quelle plutôt que de la
// perdre.
const dateFr = (valeur, options = { day: "numeric", month: "long", year: "numeric" }) => {
  if (!valeur) return null;
  const d = new Date(valeur);
  return Number.isNaN(d.getTime()) ? String(valeur) : d.toLocaleDateString("fr-FR", options);
};
export { dateFr };

// Les jalons et la période ferme vivent dans lib/frise-bail (le serveur les lit aussi, pour AK).
export { jalonsDuBail };

/** Pure : le bail renonce-t-il aux sorties triennales ? (la période ferme, en années ; Infinity pour tout le bail) */
export function bailFerme(lignes, project = null) {
  return fermeDuProjet(project, lignes);
}

// L'ancrage suit la place du jalon sur la ligne, pas son rang : une frise qui
// n'a qu'une échéance la pose à droite, et son étiquette doit rentrer.
function Jalon({ jalon }) {
  const x = jalon.position ?? 0;
  const bord = x <= 0.02 ? "gauche" : x >= 0.98 ? "droite" : "milieu";
  const ancrage = bord === "gauche" ? "translateX(0)" : bord === "droite" ? "translateX(-100%)" : "translateX(-50%)";
  const aligne = bord === "gauche" ? "text-left" : bord === "droite" ? "text-right" : "text-center";
  return (
    <div className="absolute top-[26px] w-max max-w-[190px]" style={{ left: `${(jalon.position ?? 0) * 100}%`, transform: ancrage }}>
      <div className={`text-[16px] max-md:text-[14px] font-medium tracking-[-0.01em] text-encre ${aligne}`} style={{ fontVariantNumeric: "tabular-nums" }}>{jalon.texte}</div>
      <div className={`text-[13.5px] text-ardoise mt-1 ${aligne}`}>{jalon.label}</div>
    </div>
  );
}

/**
 * La carte du bail : ce qu'il reste à courir, la pièce qui le dit, et la
 * frise des échéances. Elle coiffe les deux vues de l'onglet.
 */
export function CarteBail({ frise, lignes, onSource, project = null }) {
  const edition = useEdition();
  if (!frise?.debut && !frise?.fin) return null;
  // Le bout qui manque se déduit d'un bail de neuf ans : sans lui, l'unique
  // date se posait à droite et aujourd'hui n'avait pas de place.
  const bornee = friseBornee(frise);
  const { jalons, part } = jalonsDuBail(bornee, { ferme: bailFerme(lignes, project) });
  const perso = edition?.valeurs?.frise_perso || project?.frise_perso || null;
  const marques = personnaliserJalons(jalons.map((j) => (j.cle === bornee.estime ? { ...j, label: `${j.label} estimée` } : j)), perso, bornee);
  const restant = forcee(project, "bail_restant") || (frise.fin ? dureeJusque(frise.fin, { court: true }) : null);

  return (
    <div className="k-carte px-8 max-md:px-5 pt-6 pb-7 max-md:pb-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="text-[13px] text-ardoise">Restant à courir</div>
          <div className="text-[34px] max-md:text-[26px] font-medium tracking-[-0.01em] leading-tight text-menthe mt-1.5" style={{ fontVariantNumeric: "tabular-nums" }}>
            <ValeurForcee cle="bail_restant" type="text">{restant || "—"}</ValeurForcee>
          </div>
        </div>
        {frise.source && (
          <button type="button" onClick={() => onSource({ ...frise.source, titre: "Dates du bail" })} className="group flex-shrink-0 pt-1">
            <RenvoiPiece source={frise.source} />
          </button>
        )}
      </div>

      {/* Sur un téléphone la frise se lit de haut en bas : quatre dates côte à
          côte sur 340 px se chevauchent. */}
      <ol className="md:hidden list-none m-0 p-0 mt-6 border-l border-trait pl-5 space-y-4">
        {marques.map((j) => (
          <li key={j.cle} className="relative">
            <span className={`absolute -left-[23px] top-1.5 w-2.5 h-2.5 rounded-full border ${j.passe ? "bg-menthe border-menthe" : "border-menthe bg-surface-pleine"}`} />
            <div className="text-[15px] font-medium tracking-[-0.01em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>{j.texte}</div>
            <div className="text-[13.5px] text-ardoise">{j.label}</div>
          </li>
        ))}
      </ol>

      {bornee.estime && (
        <p className="text-[12.5px] text-brume mt-5 mb-0">
          {bornee.estime === "debut" ? "Prise d'effet estimée" : "Échéance estimée"} sur un bail de neuf ans : renseignez-la pour une frise exacte.
        </p>
      )}

      <div className="max-md:hidden relative mt-12 mb-[76px] mx-1">
        <div className="k-barre-rail relative h-[3px] rounded-full bg-trait">
          {part != null && <div className="k-barre absolute inset-y-0 left-0 rounded-full bg-menthe" style={{ width: `${part * 100}%` }} />}
          {marques.map((j, i) => (
            <span key={j.cle}
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-[1.5px] border-menthe ${i === 0 || j.passe ? "bg-menthe" : "bg-surface-pleine"}`}
              style={{ left: `${(j.position ?? 0) * 100}%` }} />
          ))}
          {part != null && (
            <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${part * 100}%` }}>
              <span className="block w-4 h-4 rounded-full bg-encre ring-4 ring-menthe/25" />
              <span className="absolute left-0 bottom-[calc(100%+12px)] whitespace-nowrap text-[12px] text-ardoise">Aujourd&apos;hui</span>
            </span>
          )}
          {marques.map((j) => <Jalon key={j.cle} jalon={j} />)}
        </div>
      </div>
      {edition?.onChamp && <PointsDeLaFrise marques={marques} perso={perso} onChange={(p) => edition.onChamp("frise_perso", p, true)} />}
    </div>
  );
}

/**
 * Les points de la frise, à la main, dans l'éditeur (30 oct. 2026, Jules) : la date et le nom de chaque point se
 * changent, un point se retire, un autre s'ajoute. Les points calculés (triennales, échéance) restent la base ; ce
 * qu'on en fait est gardé à part sur le projet (`frise_perso`) et « Rétablir » y revient.
 */
export function PointsDeLaFrise({ marques, perso, onChange }) {
  const p = { retires: [], modifies: {}, ajoutes: [], ...(perso || {}) };
  const isoDe = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");
  const changer = (j, quoi, v) => {
    if (j.ajoute) onChange({ ...p, ajoutes: p.ajoutes.map((a) => (a.id === j.cle ? { ...a, [quoi]: v } : a)) });
    else onChange({ ...p, modifies: { ...p.modifies, [j.cle]: { ...(p.modifies[j.cle] || {}), [quoi]: v } } });
  };
  const retirer = (j) => (j.ajoute ? onChange({ ...p, ajoutes: p.ajoutes.filter((a) => a.id !== j.cle) }) : onChange({ ...p, retires: [...p.retires, j.cle] }));
  const ajouter = () => onChange({ ...p, ajoutes: [...p.ajoutes, { id: `point-${Date.now()}`, date: isoDe(new Date()), label: "Nouveau point" }] });
  const touche = p.retires.length || Object.keys(p.modifies).length || p.ajoutes.length;
  // Le dessin des listes en lignes (16 nov. 2026, Jules) : un point, la date, le nom, à même la carte ; le champ ne se
  // montre qu'au survol et à la saisie, la croix au survol de la ligne. Plus de trait au-dessus.
  const champ = "h-9 rounded-[8px] border border-transparent bg-transparent px-2 text-[14px] text-encre outline-none transition-colors hover:bg-relief/60 focus:border-bord-doux focus:bg-relief max-md:text-[16px]";
  return (
    <div className="mt-2 pt-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[12.5px] text-ardoise">Points de la frise</span>
        {touche ? <button type="button" onClick={() => onChange(null)} className="text-[12.5px] text-brume hover:text-encre" style={{ background: "transparent" }}>Rétablir la frise calculée</button> : null}
      </div>
      <div className="flex flex-col">
        {marques.map((j, i) => (
          <div key={`${j.cle}:${isoDe(j.date)}:${j.label}`} className={`group/point flex items-center gap-3 py-1 ${i ? "border-t border-trait/60" : ""}`}>
            <span aria-hidden className={`h-2 w-2 flex-none rounded-full ${j.passe ? "bg-menthe" : "border border-menthe"}`} />
            <input type="date" defaultValue={isoDe(j.date)} onBlur={(e) => e.target.value && e.target.value !== isoDe(j.date) && changer(j, "date", e.target.value)} aria-label={`Date : ${j.label}`} className={`${champ} w-[150px] flex-none tabular-nums text-craie`} />
            <input defaultValue={j.label} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== j.label && changer(j, "label", e.target.value.trim())} aria-label="Nom du point" className={`${champ} min-w-0 flex-1`} />
            <button type="button" onClick={() => retirer(j)} aria-label={`Retirer « ${j.label} »`} title="Retirer ce point" className="grid h-8 w-8 flex-none place-items-center rounded-full text-brume opacity-0 transition-opacity hover:text-alerte focus:opacity-100 group-hover/point:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={ajouter} className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-bord-doux px-3 text-[12.5px] text-ardoise hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
        <Plus className="h-3.5 w-3.5" /> Ajouter un point
      </button>
    </div>
  );
}

/** Le bail clause par clause : une phrase simple, et la pièce au clic. */
/**
 * Les quatorze points de l'analyse du bail, dans l'ordre d'une lecture, et
 * l'identifiant sous lequel le serveur lit chacun dans les pièces.
 */
export const SECTIONS_BAIL = [
  ["type_bail", "Type de bail"],
  ["dates_bail", "Échéance du bail (date de début, date de fin)"],
  ["parties", "Les parties"],
  ["loyer", "Conditions financières : loyer de signature"],
  ["conditions_exceptionnelles", "Conditions financières exceptionnelles"],
  ["mode_reglement", "Mode de règlement des loyers"],
  ["tva_loyer", "Loyer assujetti à TVA"],
  ["destination", "Destination du bail"],
  ["cession", "Conditions de cession"],
  ["indexation", "Indexation"],
  ["depot", "Dépôt de garantie"],
  ["pas_de_porte", "Pas de porte"],
  ["charges", "Charges refacturées"],
  ["taxe_fonciere", "Taxes refacturées"],
];

/**
 * Les cases d'une zone en bandes, comme Marché : la valeur en grand, le
 * libellé dessous, le détail derrière l'info au survol. En édition, les cases
 * vides restent là.
 */
export function BandesCases({ zone, cases, project, titre = null }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  const forcees = project?.cases_forcees || {};
  const liste = (cases || [])
    .map((c) => fusionner(c, forcees[`${zone}.${c.id}`]))
    .filter((c) => enEdition || c.valeur)
    .map((c) => ({
      valeur: c.valeur || "—",
      label: c.titre,
      accent: c.valeur ? undefined : "text-brume",
      info: [c.detail, c.info].filter(Boolean).join(" · ") || null,
    }));
  if (!liste.length) return null;
  return (
    <div>
      {titre && <div className="mb-3 text-[16px] font-medium text-encre">{titre}</div>}
      <ChiffresStrip chiffres={liste} />
    </div>
  );
}

/**
 * Les trois colonnes de l'assemblée générale : ce qui est voté, ce qui se
 * discute, ce qui ne l'est pas encore. Trois cases côte à côte se lisaient
 * comme trois chiffres sans lien ; un tableau les met en regard, et la couleur
 * dit l'état — l'accent pour ce qui est acté, l'accent pâli pour ce qui se discute,
 * le gris pour ce qui attend.
 */
const COLONNES_AG = [
  ["travaux_votes", "Travaux votés", J["menthe"]],
  ["travaux_discussion", "Travaux en discussion", alpha("menthe", 0.55)],
  ["resolutions_non_votees", "Résolutions non votées", J["ardoise"]],
];

/** Pure : les points d'une cellule, un par ligne. */
export const pointsAG = (texte) => String(texte || "").split(/\n+/).map((p) => p.trim()).filter(Boolean);

export function TableauAG({ cases, project }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  const forcees = project?.cases_forcees || {};
  // Une colonne que le dossier n'a pas lue se remplit quand même à la main.
  const lu = (id, titre) => fusionner((cases || []).find((c) => c.id === id) || { id, titre }, forcees[`copropriete.${id}`]);
  const colonnes = COLONNES_AG.map(([id, titre, teinte]) => ({ id, teinte, c: lu(id, titre) }));
  if (!enEdition && !colonnes.some((x) => x.c?.valeur)) return null;

  return (
    <div className="overflow-x-auto rounded-[14px] border border-bord-doux bg-[var(--k-surface)] backdrop-blur-xl">
      <table className="w-full min-w-[640px] max-md:min-w-[560px] border-collapse text-left">
        <thead>
          <tr>
            {colonnes.map(({ id, c, teinte }) => (
              <th key={id} className="border-b border-trait px-5 py-3.5 align-bottom font-normal" style={{ width: "33.33%" }}>
                <span className="inline-flex items-center gap-2 text-[13px]" style={{ color: teinte }}>
                  <span className="h-[3px] w-5 rounded-full" style={{ background: teinte }} />
                  <ValeurEditable champ={enEdition ? cheminCase("copropriete", id, "titre") : null} type="text">{c.titre}</ValeurEditable>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {colonnes.map(({ id, c }) => (
              <td key={id} className="px-5 py-4 align-top text-[13.5px] leading-[1.6]">
                {/* En édition, la cellule s'écrit librement : une ligne par point. */}
                <TexteEditable champ={enEdition ? cheminCase("copropriete", id, "valeur") : null} initial={c.valeur || ""} masquable={false}>
                  {pointsAG(c.valeur).length > 1 ? (
                    <ul className="m-0 list-none space-y-1.5 p-0 text-craie">
                      {pointsAG(c.valeur).map((p, i) => <li key={i}>{p}</li>)}
                    </ul>
                  ) : (
                    <span className={c.valeur ? "text-craie" : "text-brume"}>{c.valeur || (enEdition ? "Cliquer pour remplir" : "—")}</span>
                  )}
                </TexteEditable>
                {(c.detail || c.info) && (
                  <span className="mt-1.5 block text-[12px] text-brume">{[c.detail, c.info].filter(Boolean).join(" · ")}</span>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pure : le nombre de mois de loyer que représente le dépôt de garantie, quand
 * il tombe juste. « 8 000 € » sur un loyer de 48 000 € l'an, c'est deux mois.
 */
export function moisDeDepot(depot, loyerAnnuel) {
  const d = Number(depot) || 0;
  const l = Number(loyerAnnuel) || 0;
  if (d <= 0 || l <= 0) return null;
  const mois = d / (l / 12);
  const entier = Math.round(mois);
  if (entier < 1 || entier > 24 || Math.abs(mois - entier) > 0.06) return null;
  return entier;
}

/** Le premier nombre d'une valeur affichée : « 8 000 € » rend 8000. */
const nombreDe = (valeur) => {
  const m = String(valeur || "").replace(/[\u00a0\u202f\s]/g, "").match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(",", ".")) : 0;
};

// Une ligne de la carte « Charges & fiscalité » : l'intitulé à gauche, le
// chiffre à droite en grand, au registre des chiffres de la carte du loyer.
// Quand il vient d'une pièce, un clic l'ouvre.
function LigneFiscalite({ c, onSource }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  // En édition, le chiffre se corrige au clic au lieu d'ouvrir la pièce.
  const cliquable = !!c.source && !enEdition;
  // Un chiffre se lit en grand ; une phrase (« Foncière, ordures ménagères,
  // balayage… ») passe en taille de texte et va à la ligne, sans pousser le
  // libellé ni sortir de la carte.
  const long = String(c.valeur || "").length > 18;
  const valeur = (
    <span className={`${long ? "text-[16px] max-md:text-[15px] font-normal leading-[1.45]" : "text-[16px] font-medium leading-tight"} tracking-[-0.01em] [overflow-wrap:anywhere] ${c.valeur ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
      <ValeurEditable champ={enEdition ? cheminCase("bail", c.id, "valeur") : null} type="text">{c.valeur || "—"}</ValeurEditable>
    </span>
  );
  return (
    <div className="flex items-center justify-between gap-6 py-4 border-t border-trait first:border-t-0">
      <span className="flex flex-none items-center gap-2 whitespace-nowrap text-[14.5px] max-md:text-[13.5px] text-craie">
        <ValeurEditable champ={enEdition ? cheminCase("bail", c.id, "titre") : null} type="text">{c.titre}</ValeurEditable>
        <InfoDot texte={c.info || c.detail} cle={`bail-${c.id}`} />
      </span>
      {cliquable ? (
        <button type="button" onClick={() => onSource({ ...c.source, titre: c.titre })} title="Voir la pièce"
          className="min-w-0 rounded-lg border-0 bg-transparent p-0 text-right decoration-trait underline-offset-4 transition-colors hover:underline [&>span]:hover:text-menthe"
          style={{ background: "transparent" }}>
          {valeur}
        </button>
      ) : (
        <span className="min-w-0 text-right">{valeur}</span>
      )}
    </div>
  );
}

const TitreCarte = ({ children }) => (
  <div className="text-[16px] font-medium text-encre">{children}</div>
);
// Hors du rendu de ResumeBail (30 oct. 2026, Jules : « pas possible de saisir » le loyer de signature) : défini dedans,
// il était recréé à chaque rendu, et le clic qui ouvre le panneau de droite refermait aussitôt le champ.
function ChiffreSous({ c, complement }) {
  return (
    <div>
      {/* À la taille des dates de la frise (26 nov. 2026, Jules). */}
      <div className={`text-[16px] font-medium tracking-[-0.01em] leading-tight ${c?.valeur ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
        <ValeurEditable champ={c ? cheminCase("bail", c.id, "valeur") : null} type="text">{c?.valeur || "—"}</ValeurEditable>
      </div>
      <div className="text-[13.5px] text-ardoise mt-0.5">
        <ValeurEditable champ={c ? cheminCase("bail", c.id, "titre") : null} type="text">{c?.titre || ""}</ValeurEditable>{complement ? <> · {complement}</> : ""}
      </div>
    </div>
  );
}

/**
 * Le résumé du bail : le loyer en grand à gauche, ce qui s'y ajoute (charges,
 * TVA, taxes) à droite. Les huit cases du serveur se répartissent entre les
 * deux ; l'échéance, elle, vit dans la frise.
 */
export function ResumeBail({ cases, project, onSource, colonne = false }) {
  const forcees = project?.cases_forcees || {};
  const lu = (id) => {
    const brut = (cases?.bail || []).find((c) => c.id === id);
    return brut ? fusionner(brut, forcees[`bail.${id}`]) : null;
  };
  // Le loyer saisi (Simulateur, ou au clic sur la page) se voit tout de suite,
  // sans attendre que le serveur relise les cases ; une correction de la case
  // garde le dernier mot.
  const brutLoyer = lu("loyer_actuel");
  const saisi = Number(project?.sim_loyer_initial_ht) || 0;
  const loyer = saisi > 0 && !forcees["bail.loyer_actuel"]?.valeur
    ? { ...(brutLoyer || { id: "loyer_actuel", titre: "Prix du loyer" }), valeur: `${euros(saisi)} HT/an` }
    : brutLoyer;
  const signature = lu("loyer_signature");
  const depot = lu("depot");
  const fiscalite = ["provision_charges", "tva", "charges_refacturees", "taxe_refacturee"].map(lu).filter((c) => c && c.valeur);

  const annuel = nombreDe(loyer?.valeur);
  const mois = annuel > 0 ? Math.round(annuel / 12) : 0;
  const nbMois = moisDeDepot(nombreDe(depot?.valeur), annuel);
  // Le loyer mensuel et le dépôt en mois se forcent aussi (14 oct. 2026).
  const vf = useEdition()?.valeurs || project;
  const moisForce = forcee(vf, "loyer_mensuel");
  const depotMoisForce = forcee(vf, "depot_mois");
  if (!loyer?.valeur && !signature?.valeur && !depot?.valeur && !fiscalite.length) return null;

  return (
    // Une carte seule prend toute la largeur (26 nov. 2026 : à gauche de la frise verticale, elle laissait un vide).
    // `colonne` : à gauche de la frise verticale, les cartes l'une sous l'autre.
    <div className={`grid gap-5 items-start ${colonne ? "" : "lg:grid-cols-2 lg:[&>*:only-child]:col-span-2"}`}>
      <Bloc id="bail-loyer" titre="Le loyer">
      <div className="k-carte p-7 max-md:p-5">
        {/* L'œil en haut à droite (26 nov. 2026, Jules : « on clique dessus et on voit le document à droite, avec le
            surlignage ») : le bail ouvert dans le volet, à la page du loyer, le passage surligné. Sans pièce (lien
            public, dossier sans bail), pas d'œil. */}
        <div className="flex items-center justify-between gap-3">
          <TitreCarte>Le loyer</TitreCarte>
          {onSource && (loyer?.source || signature?.source) && (
            <button type="button" onClick={() => onSource({ ...(loyer?.source || signature.source), titre: "Le loyer" })}
              aria-label="Voir le loyer dans le bail" title="Voir dans le bail"
              className="-my-1.5 grid h-9 w-9 place-items-center rounded-full border border-bord-doux text-craie transition-colors hover:border-encre hover:text-encre" style={{ background: "transparent" }}>
              <Eye className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="py-7 max-md:py-5">
          <div className="flex items-baseline gap-3 flex-wrap">
            {/* À la taille de « Restant à courir » (26 nov. 2026, Jules : « exactement la même taille que 6 ans 4 mois »). */}
            <span className={`text-[34px] max-md:text-[26px] font-medium tracking-[-0.01em] leading-tight ${loyer?.valeur ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
              <ValeurEditable champ="sim_loyer_initial_ht">{loyer?.valeur ? loyer.valeur.replace(/\s*HT\/an$/, "") : "—"}</ValeurEditable>
            </span>
            {loyer?.valeur && <span className="text-[16px] text-ardoise">HT/an</span>}
          </div>
          <div className="text-[14px] text-ardoise mt-3 flex items-center gap-1.5">
            {loyer?.titre || "Prix du loyer"}{(mois > 0 || moisForce) && <> · soit <ValeurForcee cle="loyer_mensuel" type="text">{moisForce || euros(mois)}</ValeurForcee> HT/mois</>}
            <InfoDot texte={infoDe(project, "bail-loyer", loyer?.info || loyer?.detail)} cle="bail-loyer" />
          </div>
        </div>
        {(signature?.valeur || depot?.valeur) && (
          // Au téléphone, l'une sous l'autre : deux chiffres en euros ne
          // tiennent pas côte à côte sur 280 px.
          <div className="grid grid-cols-2 max-md:grid-cols-1 border-t border-trait pt-6 max-md:pt-5">
            <div className="pr-5 max-md:pr-0"><ChiffreSous c={signature} /></div>
            <div className="pl-5 border-l border-trait max-md:pl-0 max-md:border-l-0 max-md:border-t max-md:mt-5 max-md:pt-5"><ChiffreSous c={depot} complement={nbMois || depotMoisForce ? <ValeurForcee cle="depot_mois" type="text">{depotMoisForce || `${nbMois} mois`}</ValeurForcee> : null} /></div>
          </div>
        )}
      </div>
      </Bloc>

      {fiscalite.length > 0 && (
        <Bloc id="bail-fiscalite" titre="Charges et fiscalité">
        <div className="k-carte p-7 max-md:p-5">
          <TitreCarte>Charges &amp; fiscalité</TitreCarte>
          <div className="mt-2">
            {fiscalite.map((c) => <LigneFiscalite key={c.id} c={{ ...c, info: infoDe(project, `bail-${c.id}`, c.info || c.detail) }} onSource={onSource} />)}
          </div>
        </div>
        </Bloc>
      )}
    </div>
  );
}

/**
 * Pure : les clauses à afficher, toujours dans l'ordre de la liste de
 * référence (le type de bail d'abord, les taxes à la fin), numérotées de 1 à
 * n sans trou. L'ordre de lecture des pièces ne compte pas : il mettait les
 * conditions financières en tête, sous un numéro qui sautait (6 oct. 2026).
 * Un point corrigé à la main entre dans la liste même si la lecture ne l'a
 * pas trouvé.
 *
 * @param {Array<{id:string, texte?:string, source?:object}>} lignes
 * @param {Record<string,string>} corrections
 * @param {{toutes?: boolean}} [o] toutes : garder les points encore vides
 */
export function clausesDuBail(lignes, corrections = {}, { toutes = false } = {}) {
  const rang = new Map(SECTIONS_BAIL.map(([id], i) => [id, i]));
  const lues = new Map((lignes || []).map((l) => [l.id, l]));
  const ordre = SECTIONS_BAIL.map(([id]) => id)
    .filter((id) => lues.has(id) || toutes || (corrections[id] || "").trim());
  return ordre.map((id, k) => {
    const i = rang.get(id);
    const lu = lues.get(id);
    // Une correction enregistrée à la main l'emporte, même vidée : c'est ainsi
    // qu'on efface une clause mal lue, sans qu'elle revienne au texte source.
    const corrige = Object.prototype.hasOwnProperty.call(corrections, id);
    const texte = corrige ? (corrections[id] || "").trim() || null : lu?.texte || null;
    return {
      id,
      numero: k + 1,
      titre: SECTIONS_BAIL[i][1],
      texte,
      // Vidée à la main : rien à afficher, et ce n'est pas faute d'avoir été lue.
      videe: corrige && !texte,
      source: lu?.source || null,
    };
  });
}

// Le résumé d'un point, quand une case du bail dit déjà la même chose en trois
// mots. Rien n'est inventé : sans case, la clause n'a pas de chapeau.
const CASE_DE_CLAUSE = {
  dates_bail: "echeance",
  loyer: "loyer_signature",
  tva_loyer: "tva",
  depot: "depot",
  charges: "charges_refacturees",
  taxe_fonciere: "taxe_refacturee",
};
const TYPES_BAIL = /bail commercial|bail d[ée]rogatoire|bail professionnel|bail pr[ée]caire|convention d'occupation pr[ée]caire|bail emphyt[ée]otique|bail [àa] construction/i;

/** Pure : le chapeau d'une clause, ou null. */
export function chapeauDeClause(id, texte, casesBail) {
  if (id === "type_bail") {
    const m = TYPES_BAIL.exec(String(texte || ""));
    if (m) return m[0].charAt(0).toUpperCase() + m[0].slice(1).toLowerCase();
    // « 3/6/9 », tel qu'on l'écrit dans la Pré-analyse.
    return /\b3\s*[/-]\s*6\s*[/-]\s*9\b/.test(String(texte || "")) ? "Bail commercial 3-6-9" : null;
  }
  const cle = CASE_DE_CLAUSE[id];
  if (!cle) return null;
  return (casesBail || []).find((c) => c.id === cle)?.valeur || null;
}

/**
 * L'analyse du bail, clause par clause : la liste à gauche, la clause ouverte
 * à droite avec la pièce qui la porte. Le texte vient de la lecture des pièces
 * (projet-cases), corrigé par ce que le dossier porte (bail_analyse).
 */
function AnalyseBail({ clauses, cases, project, choisie = 0, onChoisie }) {
  // « Qu'est-ce que … ? » sous la clause (26 nov. 2026, Jules) : à droite, l'explication à la place du bail. Le choix
  // reste d'une clause à l'autre : on lit les explications à la suite, « Voir dans le bail » revient à la pièce.
  const [explique, setExplique] = useState(false);
  if (!clauses.length) return null;
  const i = Math.min(choisie, clauses.length - 1);
  const setOuverte = onChoisie;
  // Le chapeau est la case du résumé : corrigée à la main (cases_forcees), elle l'est ici aussi (19 oct. 2026, Jules).
  const forcees = project?.cases_forcees || {};
  const casesBail = (cases?.bail || []).map((x) => fusionner(x, forcees[`bail.${x.id}`]));
  // À droite, les clauses dans la carte qui défile, comme la chronologie du Résumé (26 nov. 2026, Jules : « à droite,
  // comme dans le résumé avec la chronologie ; voir la source s'ouvre dans la carte ») ; la liste de gauche la pilote
  // et la suit.
  const etapes = clauses.map((c) => {
    const chapeau = chapeauDeClause(c.id, c.texte, casesBail);
    return {
      cle: c.id,
      rail: `${c.numero}. ${c.titre}`,
      passee: true,
      entete: <span className="tabular-nums">Clause {c.numero}</span>,
      titre: c.titre,
      corps: (
        <>
          {chapeau && <div className="text-[20px] font-medium tracking-[-0.01em] text-menthe">{chapeau}</div>}
          <TexteEditable champ={`bail_analyse.${c.id}`} initial={c.texte} masquable={false}>
            <p className={`m-0 max-w-[58ch] whitespace-pre-line text-[15px] leading-[1.7] max-md:text-[14px] ${c.texte ? "text-craie" : "text-brume"}`}>{c.texte || (c.videe ? "" : "Ce point n'a pas encore été lu dans les pièces.")}</p>
          </TexteEditable>
          {explicationDe(c.id) && (
            <button type="button" aria-pressed={explique} onClick={() => setExplique((v) => !v)}
              className={`mt-1 inline-flex items-center gap-1.5 self-start border-b pb-px text-[13.5px] transition-colors hover:border-menthe hover:text-menthe ${explique ? "border-menthe text-menthe" : "border-bord-doux text-craie"}`} style={{ background: "transparent" }}>
              <CircleHelp className="h-3.5 w-3.5" />{explicationDe(c.id).question}
            </button>
          )}
        </>
      ),
      // La pièce est déjà ouverte à droite : pas de « Voir la source » dans la carte.
      source: null,
    };
  });
  const c = clauses[i];
  const explication = explique ? explicationDe(c?.id) : null;

  return (
    // Trois colonnes (26 nov. 2026, Jules : « la carte de clause pas aussi large ; de la taille de la liste ; et le
    // document à droite, dans la carte, qu'on voie direct ») : la liste, la clause qui défile, la pièce ouverte à sa page.
    <div className="grid items-stretch gap-5 max-md:gap-4 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
      {/* Sans points derrière, comme la carte de droite (26 nov. 2026, Jules). */}
      <ol className="list-none m-0 p-2 k-carte sans-grille lg:h-[640px] lg:overflow-y-auto">
        {clauses.map((x, k) => (
          <li key={x.id}>
            <button type="button" onClick={() => setOuverte(k)}
              className={`w-full text-left flex gap-4 px-4 py-3 rounded-[12px] transition-colors
                ${k === i ? "bg-relief text-encre" : "text-craie hover:text-encre hover:bg-relief/60"}`}>
              <span className={`text-[12px] pt-0.5 flex-shrink-0 w-4 ${k === i ? "text-menthe" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>{x.numero}</span>
              <span className="text-[14px] leading-[1.45]">{x.titre}</span>
            </button>
          </li>
        ))}
      </ol>
      {/* La clause et sa pièce dans un seul cadre (26 nov. 2026, Jules : « dans le même cadre ») : un trait les sépare ;
          sous 1280 px, la pièce passe dessous, dans le même cadre. */}
      <div className="k-carte sans-grille grid min-w-0 overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <DefileCarte titre="La clause" etapes={etapes} courante={i} onCourante={setOuverte} dealId={project?.deal_id || null} tailleTitre="text-[24px] max-md:text-[22px]" sansRail sansCadre hauteur={560} />
      {/* La pièce du bail, ouverte à la page de la clause choisie, le passage surligné. */}
      <div className="min-w-0 border-t border-bord xl:border-l xl:border-t-0">
        {explication ? (
          <ExplicationClause explication={explication} avecBail={!!c?.source?.document_url} onBail={() => setExplique(false)} />
        ) : c?.source?.document_url ? (
          <Visionneuse key={`${c.source.document_id}-${c.source.page}-${c.id}`} extraction={{ document_id: c.source.document_id, document_nom: c.source.document_nom, document_url: c.source.document_url }}
            ligne={{ page: c.source.page, citation: c.source.citation, element: c.titre }} dealId={project?.deal_id || null} hauteur="h-[640px]" sansCadre sansEnTete unePage />
        ) : (
          <div className="flex h-[640px] flex-col items-center justify-center gap-2 px-8 text-center max-md:h-auto max-md:py-10">
            <FileText className="h-5 w-5 text-brume" />
            <p className="m-0 text-[14px] text-ardoise">Pas de pièce pour cette clause.</p>
            <p className="m-0 max-w-[36ch] text-[13px] text-brume">Elle s'ouvre ici, à la bonne page, quand le bail est déposé et lu dans l'Analyse.</p>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}


/**
 * Ce que veut dire une clause, en mots simples, à la place de la pièce (26 nov. 2026, Jules : « ça explique aux clients
 * exactement ce que c'est, s'ils ne connaissent pas ») : « Définition » à l'accent, à la taille de « La clause », puis
 * le texte à la taille de la clause. Textes dans src/lib/explications-bail.js.
 */
function ExplicationClause({ explication, avecBail, onBail }) {
  return (
    <div className="flex h-[640px] flex-col overflow-hidden max-md:h-auto">
      <div className="flex flex-shrink-0 items-center gap-3 border-b border-bord px-7 pb-4 pt-6 max-md:px-5">
        <p className="m-0 min-w-0 flex-1 truncate text-[16px] font-medium text-menthe">Définition</p>
        {avecBail && (
          <button type="button" onClick={onBail}
            className="inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full border border-bord-doux px-4 text-[13.5px] text-craie transition-colors hover:border-encre hover:text-encre" style={{ background: "transparent" }}>
            <FileText className="h-3.5 w-3.5" />Voir dans le bail
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-7 py-6 max-md:px-5">
        {explication.texte.map((t, k) => (
          <p key={k} className="m-0 mb-4 max-w-[60ch] text-[15px] leading-[1.7] text-craie max-md:text-[14px]">{t}</p>
        ))}
      </div>
    </div>
  );
}

/** L'onglet Analyse du bail : le titre et sa bascule, la carte, puis la vue. */
export function VueBail({ cases, project, onSource, titre = "Analyse du bail" }) {
  const edition = useEdition();
  // Une seule page, plus de bascule Résumé / Analyse du bail (26 nov. 2026, Jules, après avis : « on ne voit pas assez
  // l'analyse du bail ») : le Résumé en haut, puis les clauses, et des renvois de la chronologie vers elles.
  const clauses = clausesDuBail(cases?.analyse, project?.bail_analyse || {}, { toutes: !!edition?.onChamp });
  const [clause, setClause] = useState(0);
  const section = useRef(null);
  const ouvrirClause = (id) => {
    const k = clauses.findIndex((c) => c.id === id);
    if (k < 0) return;
    setClause(k);
    section.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <>
      <h2 className="m-0 mb-5 text-[28px] max-md:text-[24px] font-medium tracking-[-0.01em] text-encre">{titre}</h2>

      {/* Le Résumé en deux colonnes : les chiffres à gauche, la chronologie à droite, moitié-moitié. */}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0"><ResumeBail colonne cases={cases} project={project} onSource={onSource} /></div>
        <Bloc id="bail-frise" titre="Chronologie" className="min-w-0">
          {/* La chronologie une étape à la fois, la source dans l'étape (26 nov. 2026, Jules, sur son prototype). */}
          <ChronologieBail frise={friseDuProjet(project, cases?.frise)} lignes={cases?.analyse} project={project} dealId={project?.deal_id || null}
            loyerSignature={project?.cases_forcees?.["bail.loyer_signature"]?.valeur || (cases?.bail || []).find((c) => c.id === "loyer_signature")?.valeur || null}
            clauses={clauses} onClause={ouvrirClause} />
        </Bloc>
      </div>

      {clauses.length > 0 && (
        <section ref={section} className="mt-10 scroll-mt-6">
          <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="m-0 text-[22px] font-medium tracking-[-0.01em] text-encre">Le bail, clause par clause</h3>
            <span className="text-[13.5px] text-ardoise">{clauses.filter((c) => c.texte).length} clause{clauses.filter((c) => c.texte).length > 1 ? "s" : ""} lue{clauses.filter((c) => c.texte).length > 1 ? "s" : ""}</span>
          </div>
          <Bloc id="bail-analyse" titre="Le bail, clause par clause"><AnalyseBail clauses={clauses} cases={cases} project={project} choisie={clause} onChoisie={setClause} /></Bloc>
        </section>
      )}
    </>
  );
}
