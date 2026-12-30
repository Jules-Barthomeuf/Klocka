import React from "react";
import { nf } from "./SecteurChiffres";
import { useEdition, estMasque, ValeurEditable, ValeurForcee, TexteEditable, forcee, Bloc, dateIso } from "./EditionEnPlace";
import { CarteNommee } from "./Cartes";
import { dureeDepuis, dureeJusque, dateLongue, moisEntre } from "./durees";
import { friseDuProjet, arriveeDuLocataire } from "@/lib/frise-bail";
import { lignesQuiExploite } from "@/lib/qui-exploite";
import { useFicheLocataire } from "./LocataireLiensSociaux";

// Le locataire : qui exploite (le nom, son arrivée, le profil en texte libre, puis
// les faits de la société : FaitsSociete), les fiches de la société, puis l'anneau
// du bail restant à courir, en petit. Le loyer et les dates sont dans l'Analyse du bail.
//
// Les cases sont toujours là, remplies ou non : on voit ce qu'il reste à
// trouver. Chacune se retire de la page d'une croix, depuis le panneau ; la
// liste des cases retirées vit dans le projet (champs_masques), comme pour
// les autres champs.

export const CASES_LOCATAIRE = [
  ["loc.loyer", "Loyer annuel HT/HC"],
  ["loc.depuis", "En place depuis"],
  ["loc.restant", "Bail restant à courir"],
  ["loc.echeance", "Échéance du bail"],
  ["loc.nom", "Nom du locataire"],
  ["loc.profil", "Profil"],
];

// Un bail commercial court neuf ans : c'est la durée qu'on prend pour
// l'anneau quand le dossier ne dit pas depuis quand le locataire est là.
const MOIS_BAIL = 108;

// L'échéance du bail : la même date que la frise de l'onglet Bail.
const echeanceDe = (project) => project.bail_date_echeance || project.echeance_bail || null;

/** Les six valeurs, calculées une fois pour la page et le panneau. */
export function valeursLocataire(project, friseLue = null) {
  const loyer = Number(project.sim_loyer_initial_ht) || Number(project.loyer_annuel_ht) || 0;
  return {
    "loc.loyer": loyer > 0 ? `${nf.format(loyer)} €` : null,
    "loc.depuis": dureeDepuis(arriveeDuLocataire(project, friseLue)),
    // Une échéance passée : le bail court en tacite reconduction (30 oct. 2026, Jules).
    "loc.restant": dureeJusque(echeanceDe(project), { court: true }) || (moisEntre(new Date(), echeanceDe(project)) < 0 ? "Tacite reconduction" : null),
    "loc.echeance": dateLongue(echeanceDe(project)),
    "loc.nom": project.nom_locataire || null,
    "loc.profil": project.profil_locataire || null,
  };
}

/** Pure : la part du bail qui reste à courir, entre 0 et 1, ou null. */
export function partRestante(project, maintenant = new Date(), friseLue = null) {
  const fin = echeanceDe(project);
  if (!fin) return null;
  const restant = moisEntre(maintenant, fin);
  if (restant == null) return null;
  // La durée se mesure depuis le début du bail, comme la frise de l'onglet Bail.
  const debut = friseDuProjet(project, friseLue)?.debut;
  const total = debut ? moisEntre(debut, fin) : null;
  const duree = total > 0 ? total : MOIS_BAIL;
  return Math.max(0, Math.min(1, restant / duree));
}

/** « Juin 2021 » : le mois et l'année, sans le jour. */
const moisAnnee = (iso) => {
  if (!iso) return null;
  const d = new Date(dateIso(iso) || iso);
  if (Number.isNaN(d.getTime())) return null;
  const t = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Le profil en pastilles : « Indépendant, SARL · 2 associés » en devient deux. */
export const pastillesProfil = (texte) => String(texte || "").split(/\s*[,;|\n]\s*/).map((p) => p.trim()).filter(Boolean);

// `petit` : en bas de l'onglet Locataire (22 déc. 2026), 120 px.
function Anneau({ part, texte, children = null, aGauche = false, petit = false }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const visible = part == null ? 0 : part;
  return (
    <div className={`relative flex-none ${petit ? "h-[120px] w-[120px]" : `w-[220px] h-[220px] max-md:w-[180px] max-md:h-[180px] ${aGauche ? "md:mx-0 mx-auto" : "mx-auto"}`}`}>
      <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" strokeWidth="5" className="stroke-relief" />
        <circle cx="55" cy="55" r={r} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-menthe transition-[stroke-dashoffset] duration-700"
          strokeDasharray={c} strokeDashoffset={c * (1 - visible)} />
      </svg>
      <div className={`absolute inset-0 flex flex-col items-center justify-center text-center ${petit ? "px-3" : "px-6"}`}>
        <div className={`${petit ? "text-[15px]" : "text-[22px] max-md:text-[18px]"} font-medium leading-tight ${texte ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>{children || texte || "—"}</div>
        <div className={`${petit ? "text-[11.5px] mt-1" : "text-[13px] mt-1.5"} text-ardoise`}>restant</div>
      </div>
    </div>
  );
}

// Les faits de la société sous le nom et le profil (22 déc. 2026, Jules : « trop court, on ne peut pas le défendre ») :
// une ligne par fait, deux colonnes, chacune masquable dans l'éditeur. Le détail en vert rassure, en rouge inquiète.
// `uneColonne` : à côté de l'anneau de la durée, sous le nom ; seule dans la carte, sur deux colonnes.
function FaitsSociete({ lignes, enLecture, uneColonne = false }) {
  if (!lignes.length) return enLecture ? <p className="m-0 mt-6 text-[13.5px] text-ardoise">Lecture de la fiche de la société…</p> : null;
  return (
    <div className={`mt-7 grid gap-x-10 border-b border-trait ${uneColonne ? "" : "sm:grid-cols-2"}`}>
      {lignes.map((l) => (
        <Bloc key={l.cle} id={`locataire-societe-${l.cle}`} titre={l.libelle} className="min-w-0">
          <div className="flex h-full flex-col gap-1 border-t border-trait py-3.5">
            <div className="flex items-baseline justify-between gap-4">
              <span className="flex-none text-[13.5px] text-ardoise">{l.libelle}</span>
              <span className="min-w-0 text-right text-[16px] text-encre [overflow-wrap:anywhere]" style={{ fontVariantNumeric: "tabular-nums" }}>{l.valeur}</span>
            </div>
            {l.detail && <div className={`text-right text-[12.5px] ${l.ton === "bon" ? "text-vert" : l.ton === "alerte" ? "text-alerte" : "text-craie"}`}>{l.detail}</div>}
          </div>
        </Bloc>
      ))}
    </div>
  );
}

// `friseLue` : les dates que le serveur a lues dans le bail, pour qu'une
// arrivée non saisie se déduise de la prise d'effet.
export default function LocataireProjet({ project, friseLue = null, aDroite = null, entre = null, siren = null, isPublic = false }) {
  const edition = useEdition();
  const valeurs = valeursLocataire(project, friseLue);
  const arrivee = arriveeDuLocataire(project, friseLue);
  const visible = (cle) => !estMasque(edition, cle);
  const loyer = Number(project.sim_loyer_initial_ht) || Number(project.loyer_annuel_ht) || 0;
  const restant = forcee(project, "loc_restant") || valeurs["loc.restant"];
  const { fiche, enLecture } = useFicheLocataire(project, siren, isPublic);
  const faits = visible("loc.profil") || visible("loc.nom") ? lignesQuiExploite(fiche, { loyerAnnuel: loyer }) : [];

  const anneau = visible("loc.restant");
  const exploite = visible("loc.nom") || visible("loc.profil");
  if (!anneau && !exploite && !aDroite && !entre) return null;
  // L'arrivée du locataire, sous son nom (22 déc. 2026, demande de Nora, oui de Jules) : l'analyse du bail ne la dit pas.
  const depuis = visible("loc.depuis") && (
    <div className="mt-1 text-[14px] text-ardoise">
      En place depuis <ValeurEditable champ="locataire_depuis" type="date">{moisAnnee(arrivee)?.toLowerCase() || "—"}</ValeurEditable>
      {valeurs["loc.depuis"] ? ` · ${valeurs["loc.depuis"]}` : ""}
    </div>
  );
  const activite = project.activite_locataire && !/non renseign/i.test(project.activite_locataire) ? project.activite_locataire : null;
  const nom = visible("loc.nom") && (
    <div>
      <div className={`text-[26px] max-md:text-[20px] font-medium tracking-[-0.01em] leading-tight ${valeurs["loc.nom"] ? "text-encre" : "text-brume"}`}><ValeurEditable champ="nom_locataire" type="text">{valeurs["loc.nom"] || "—"}</ValeurEditable></div>
      {/* L'activité sous le nom, à la place de « Nom du locataire » (30 déc. 2026, Jules : elle quitte l'onglet Bien, qui
          parle des murs) : « Boulangerie », corrigée au clic en édition. */}
      <div className="text-[14px] text-ardoise mt-1.5">
        {activite || edition?.onChamp ? <ValeurEditable champ="activite_locataire" type="text">{activite || "Activité —"}</ValeurEditable> : "Nom du locataire"}
      </div>
      {depuis}
    </div>
  );
  // Le profil en texte suivi, plus en pastilles (10 nov. 2026, Jules : « enlève le truc de bulles ») : une phrase coupée à
  // chaque virgule faisait des bulles illisibles. Un grand texte libre depuis le 22 déc. 2026 (demande de Nora, oui de
  // Jules : « développer qui exploite, au cas par cas ») : plusieurs lignes, montrées en entier ; Maj+Entrée va à la ligne.
  const texteProfil = String(project.profil_locataire || "").trim();
  const profil = visible("loc.profil") && (
    <div className={`whitespace-pre-line text-[14.5px] leading-[1.65] ${texteProfil ? "text-craie" : "text-brume"} ${visible("loc.nom") ? "mt-5" : ""}`}>
      <TexteEditable champ="profil_locataire" masquable={false}>{texteProfil || (edition?.onChamp ? "Qui il est, son activité, ce qui le rend solide : à raconter ici." : "Profil —")}</TexteEditable>
    </div>
  );

  // « Le bail en place » quitte l'onglet (22 déc. 2026, demande de Nora, oui de Jules : « déjà dit dans l'analyse du bail ;
  // plus de place à la présentation du locataire ») : qui exploite d'abord, en grand, puis les fiches de la société
  // (Pappers, BODACC), et la durée qui reste à courir tout en bas, en petit.
  return (
    <div className={`grid items-start gap-5 ${aDroite ? "lg:grid-cols-3" : ""}`}>
      <div className={`flex min-w-0 flex-col gap-5 ${aDroite ? "lg:col-span-2" : ""}`}>
        {exploite && (
          <Bloc id="locataire-exploite-duree" titre="Qui exploite">
          <CarteNommee nom="Qui exploite">
            <Bloc id="locataire-exploite" titre="Qui exploite" className="min-w-0">
              {nom}
              {!visible("loc.nom") && depuis}
              {profil}
            </Bloc>
            <FaitsSociete lignes={faits} enLecture={enLecture} />
          </CarteNommee>
          </Bloc>
        )}
        {entre}
        {anneau && (
          <Bloc id="locataire-duree" titre="Bail restant à courir">
          <CarteNommee nom="Bail restant à courir">
            <div className="flex items-center gap-5">
              <Anneau petit part={partRestante(project, new Date(), friseLue)} texte={restant}><ValeurForcee cle="loc_restant" type="text">{restant || "—"}</ValeurForcee></Anneau>
              {valeurs["loc.echeance"] && <span className="min-w-0 text-[14px] text-ardoise">Échéance le {valeurs["loc.echeance"]}</span>}
            </div>
          </CarteNommee>
          </Bloc>
        )}
      </div>
      {aDroite && <div className="flex min-w-0 flex-col gap-5">{aDroite}</div>}
    </div>
  );
}
