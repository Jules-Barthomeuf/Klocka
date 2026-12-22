import React from "react";
import { nf, InfoDot, infoDe } from "./SecteurChiffres";
import { useEdition, estMasque, ValeurEditable, ValeurForcee, TexteEditable, forcee, Bloc, dateIso } from "./EditionEnPlace";
import { Carte, TitreCarte } from "./Cartes";
import { dureeDepuis, dureeJusque, dateLongue, moisEntre } from "./durees";
import { friseDuProjet, arriveeDuLocataire } from "@/lib/frise-bail";
import { lignesQuiExploite } from "@/lib/qui-exploite";
import { useFicheLocataire } from "./LocataireLiensSociaux";

// Le locataire : le bail en place (loyer, par mois, début et échéance du bail,
// arrivée du locataire) avec l'anneau du bail restant à courir à sa droite, puis
// qui exploite (le nom, le profil en texte libre, puis les faits de la société : FaitsSociete).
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

function Anneau({ part, texte, children = null, aGauche = false }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const visible = part == null ? 0 : part;
  return (
    <div className={`relative w-[220px] h-[220px] max-md:w-[180px] max-md:h-[180px] ${aGauche ? "md:mx-0 mx-auto" : "mx-auto"}`}>
      <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
        <circle cx="55" cy="55" r={r} fill="none" strokeWidth="5" className="stroke-relief" />
        <circle cx="55" cy="55" r={r} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-menthe transition-[stroke-dashoffset] duration-700"
          strokeDasharray={c} strokeDashoffset={c * (1 - visible)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        <div className={`text-[22px] max-md:text-[18px] font-medium leading-tight ${texte ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>{children || texte || "—"}</div>
        <div className="text-[13px] text-ardoise mt-1.5">restant</div>
      </div>
    </div>
  );
}

// `champ` : le champ du projet que la case modifie au clic ; `force` : la
// valeur forcée, pour ce qui se calcule (le loyer par mois).
function Case({ valeur, label, info, champ = null, type = "number", force = null, cleInfo = null }) {
  const texte = valeur || "—";
  return (
    <div>
      <div className={`text-[32px] max-md:text-[21px] font-medium tracking-[-0.02em] leading-none max-md:leading-tight ${valeur ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
        {force ? <ValeurForcee cle={force}>{texte}</ValeurForcee> : <ValeurEditable champ={champ} type={type}>{texte}</ValeurEditable>}
      </div>
      <div className="text-[13px] text-ardoise mt-2.5 flex items-center gap-1.5">{label}<InfoDot texte={info} cle={cleInfo} /></div>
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
  const parMois = loyer > 0 ? Math.round(loyer / 12) : 0;
  const parMoisTexte = forcee(project, "loc_par_mois") || (parMois > 0 ? `${nf.format(parMois)} €` : null);
  const restant = forcee(project, "loc_restant") || valeurs["loc.restant"];
  // Le début du bail, quand le bail le dit (sa date, ou celle lue dans le bail) : pas l'arrivée du locataire, qui a sa case.
  const frise = friseDuProjet(project, friseLue);
  const debutBail = frise?.debutVient === "bail" ? dateLongue(frise.debut) : null;
  const { fiche, enLecture } = useFicheLocataire(project, siren, isPublic);
  const faits = visible("loc.profil") || visible("loc.nom") ? lignesQuiExploite(fiche, { loyerAnnuel: loyer }) : [];

  // Deux colonnes : le loyer et ce qu'il fait par mois, puis le début et l'échéance du bail, puis l'arrivée du locataire.
  // La durée du bail est à leur droite, dans la même carte (22 déc. 2026, demande de Nora, oui de Jules : « la durée du
  // bail avec les dates de début et d'échéance du bail »).
  const bail = [
    visible("loc.loyer") && { valeur: valeurs["loc.loyer"], label: "Loyer annuel HT/HC", champ: "sim_loyer_initial_ht" },
    visible("loc.loyer") && { valeur: parMoisTexte, label: "Soit par mois", force: "loc_par_mois" },
    visible("loc.echeance") && { valeur: debutBail, label: "Début du bail", champ: "bail_date_debut", type: "date" },
    visible("loc.echeance") && { valeur: valeurs["loc.echeance"], label: "Échéance du bail", champ: "echeance_bail", type: "date" },
    visible("loc.depuis") && { valeur: moisAnnee(arrivee), label: "En place depuis", info: valeurs["loc.depuis"] ? `Soit ${valeurs["loc.depuis"]}.` : null, champ: "locataire_depuis", type: "date" },
  ].filter(Boolean);
  const anneau = visible("loc.restant");
  const exploite = visible("loc.nom") || visible("loc.profil");
  if (!bail.length && !anneau && !exploite && !aDroite && !entre) return null;
  const nom = visible("loc.nom") && (
    <div>
      <div className={`text-[26px] max-md:text-[20px] font-medium tracking-[-0.01em] leading-tight ${valeurs["loc.nom"] ? "text-encre" : "text-brume"}`}><ValeurEditable champ="nom_locataire" type="text">{valeurs["loc.nom"] || "—"}</ValeurEditable></div>
      <div className="text-[14px] text-ardoise mt-1.5">Nom du locataire</div>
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

  // À gauche, le bail en place, puis une carte : qui exploite, et la durée du bail à sa droite ; à droite, en haut, la
  // présence en ligne (26 nov. 2026, Jules : « durée du bail à droite de qui exploite, sur la même carte ; présence en
  // ligne, tu peux remonter »).
  return (
    <div className={`grid items-start gap-5 ${aDroite ? "lg:grid-cols-3" : ""}`}>
      <div className={`flex min-w-0 flex-col gap-5 ${aDroite ? "lg:col-span-2" : ""}`}>
        {(bail.length > 0 || anneau) && (
          <Bloc id="locataire-bail" titre="Le bail en place">
          <Carte className="p-7 max-md:p-5">
            <TitreCarte titre="Le bail en place" />
            <div className={`grid gap-8 pt-6 ${bail.length && anneau ? "md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-10" : ""}`}>
              {bail.length > 0 && (
                <div className="grid grid-cols-2 gap-x-10 max-md:gap-x-6 gap-y-8 max-md:gap-y-6">
                  {/* Chaque chiffre se masque seul (26 nov. 2026, Jules : « juste le loyer annuel »). */}
                  {bail.map((c) => { const id = `locataire-${c.champ || c.force}`; return <Bloc key={c.label} id={id} titre={c.label}><Case {...c} info={infoDe(project, id, c.info)} cleInfo={id} /></Bloc>; })}
                </div>
              )}
              {anneau && (
                <Bloc id="locataire-duree" titre="Durée du bail" className="flex min-w-0 flex-col gap-3">
                  <div className="text-[13px] text-ardoise">Durée du bail · la part qui reste à courir</div>
                  <Anneau aGauche part={partRestante(project, new Date(), friseLue)} texte={restant}><ValeurForcee cle="loc_restant" type="text">{restant || "—"}</ValeurForcee></Anneau>
                </Bloc>
              )}
            </div>
          </Carte>
          </Bloc>
        )}
        {/* Entre le bail en place et qui exploite, les fiches de la société (Pappers, BODACC) (26 nov. 2026, Jules). */}
        {entre}
        {/* Qui exploite, seul dans sa carte depuis que la durée du bail a rejoint le bail en place (22 déc. 2026). */}
        {exploite && (
          <Bloc id="locataire-exploite-duree" titre="Qui exploite">
          <Carte className="p-7 max-md:p-5">
            <Bloc id="locataire-exploite" titre="Qui exploite" className="min-w-0">
              <div className="mb-4"><TitreCarte titre="Qui exploite" /></div>
              {nom}
              {profil}
            </Bloc>
            <FaitsSociete lignes={faits} enLecture={enLecture} />
          </Carte>
          </Bloc>
        )}
      </div>
      {aDroite && <div className="flex min-w-0 flex-col gap-5">{aDroite}</div>}
    </div>
  );
}
