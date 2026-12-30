import React, { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Loader2, RotateCw, Upload } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import PlanCadastral from "./PlanCadastral";
import { nf } from "./SecteurChiffres";
import { useEdition, ValeurEditable, ValeurForcee, Bloc, blocMasque, forcee } from "./EditionEnPlace";
import { InfoDot, infoDe } from "./SecteurChiffres";
import { CarteNommee, NomCarte } from "./Cartes";
import ContexteVente from "./ContexteVente";
import { ApercuGeorisques } from "./LocataireLiensSociaux";
import { lienDeCarte } from "../../../server/lien-carte.js";
import CartesPresse from "@/components/analyse/CartesPresse";

// L'onglet Bien répond à « qu'est-ce que j'achète ? » (30 déc. 2026, Jules, après /avis-produit : « teste ») : à
// gauche le contexte de la vente et la parcelle ; à droite ce que c'est (Le local : la surface, les équipements) et en
// quel état (État et risques : le DPE, Géorisques) ; dessous, sur toute la largeur, son histoire (La vie du local : les
// commerces de l'adresse, les ventes des murs, le propriétaire et le locataire d'aujourd'hui). L'activité est celle du
// locataire : elle est passée sous son nom, dans l'onglet Locataire. Chaque partie garde son bloc, qui se masque seul
// comme avant. En édition, les cartes sont là même vides : on voit ce qu'il reste à trouver.

/** Le local : la surface en grand, puis les équipements, une ligne chacun. */
function CarteLocal({ project, surface, enEdition }) {
  const edition = useEdition();
  const liste = equipementsDuProjet(project);
  const voit = (id) => enEdition || !blocMasque(edition, id);
  const avecSurface = (surface > 0 || enEdition) && voit("bien-surface");
  const avecEquipements = (liste.length > 0 || enEdition) && voit("bien-equipements");
  if (!avecSurface && !avecEquipements) return null;
  return (
    <Bloc id="bien-local" titre="Le local">
      <CarteNommee nom="Le local" grille={false}>
        {avecSurface && (
          <Bloc id="bien-surface" titre="Surface">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-[13px] text-ardoise">Surface<InfoDot texte={infoDe(project, "bien-surface", project.surface_detail || null)} cle="bien-surface" /></span>
              <span className={`text-[28px] max-md:text-[24px] font-medium leading-[1.15] tracking-[-0.02em] ${surface > 0 ? "text-encre" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
                <ValeurEditable champ="sim_surface" type="number">{surface > 0 ? `${nf.format(surface)} m²` : "—"}</ValeurEditable>
              </span>
            </div>
          </Bloc>
        )}
        {avecEquipements && (
          <Bloc id="bien-equipements" titre="Équipements">
            <div className={avecSurface ? "mt-4 border-t border-trait pt-3" : ""}>
              <span className="flex items-center gap-1.5 text-[13px] text-ardoise">Équipements<InfoDot texte="Ce que la fiche du bien ou l'Analyse nomme du local : extraction, terrasse, cave, climatisation…" /></span>
              <ValeurEditable champ="equipements" type="text">
                {liste.length
                  // Des lignes en span : en édition, la liste est dans le bouton de ValeurEditable.
                  ? <span className="mt-1 flex flex-col divide-y divide-trait">{liste.map((e, i) => <span key={i} className="block py-2 text-[15px] leading-[1.5] text-craie">{e}</span>)}</span>
                  : <span className="mt-1 block text-[15px] text-brume">—</span>}
              </ValeurEditable>
            </div>
          </Bloc>
        )}
      </CarteNommee>
    </Bloc>
  );
}

// Le DPE à sa couleur : sobre en vert, moyen en jaune, énergivore en alerte (jetons, jamais d'hexadécimal).
const TON_DPE = { A: "bg-vert/[0.16] text-vert", B: "bg-vert/[0.16] text-vert", C: "bg-vert/[0.16] text-vert", D: "bg-jaune/[0.16] text-jaune", E: "bg-jaune/[0.16] text-jaune", F: "bg-alerte/[0.14] text-alerte", G: "bg-alerte/[0.14] text-alerte" };

/** Pure : la lettre du DPE (« c » → « C »), ou null. */
export function lettreDpe(note) {
  const l = String(note || "").trim().toUpperCase().slice(0, 1);
  return TON_DPE[l] ? l : null;
}

/** Le DPE saisi dans l'éditeur (onglet Diagnostics), montré au client quelle que soit sa lettre (30 déc. 2026, Jules). */
function CarteDpe({ project, enEdition }) {
  const lettre = lettreDpe(project.dpe_note);
  const conso = Number(project.dpe_consommation) > 0 ? Number(project.dpe_consommation) : null;
  return (
    <div className="k-carte sans-grille flex h-full min-w-0 flex-col gap-3 p-4">
      <span className="flex items-center gap-1.5 text-[13px] text-ardoise">Performance énergétique<InfoDot texte="Le diagnostic de performance énergétique (DPE) du local, de A (sobre) à G (énergivore)." /></span>
      <div className="flex items-center gap-3">
        <span className={`grid h-14 w-14 flex-none place-items-center rounded-[14px] text-[28px] font-medium leading-none ${lettre ? TON_DPE[lettre] : "bg-relief text-brume"}`}>
          <ValeurEditable champ="dpe_note" type="text">{lettre || "—"}</ValeurEditable>
        </span>
        {(conso || enEdition) && (
          <span className={`min-w-0 text-[14px] ${conso ? "text-craie" : "text-brume"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
            <ValeurEditable champ="dpe_consommation" type="number">{conso ? `${nf.format(conso)} kWh/m²/an` : "Consommation —"}</ValeurEditable>
          </span>
        )}
      </div>
    </div>
  );
}

/** État et risques : le DPE et Géorisques sous un même nom. */
function EtatRisques({ project, georisques, enEdition }) {
  const edition = useEdition();
  const avecDpe = (!!lettreDpe(project.dpe_note) || enEdition) && (enEdition || !blocMasque(edition, "bien-dpe"));
  if (!avecDpe && !georisques) return null;
  return (
    <section className="min-w-0">
      <NomCarte>État et risques</NomCarte>
      <div className={`grid gap-3 ${avecDpe && georisques ? "sm:grid-cols-2 lg:grid-cols-1" : ""}`}>
        {avecDpe && <Bloc id="bien-dpe" titre="Performance énergétique"><CarteDpe project={project} enEdition={enEdition} /></Bloc>}
        {georisques}
      </div>
    </section>
  );
}

const anneeDe = (iso) => String(iso || "").slice(0, 4);

/**
 * La vie du local (30 déc. 2026, Jules : « fais la 1 au maximum ») : tout ce qui s'est passé à l'adresse, du plus ancien
 * au plus récent, pour répondre à « si le locataire part, est-ce que ça se reloue ? ». Les commerces lus au BODACC
 * (créés, repris, en procédure, radiés, depuis 2008) et les ventes des murs lues dans DVF (server/vie-du-local.js), puis
 * ce que le projet sait : depuis quand le propriétaire tient les murs, la dernière vente, et le locataire d'aujourd'hui.
 * En tête, une phrase calculée sur ce qui a été lu, que l'équipe corrige au clic (valeurs_forcees.vie_local_phrase).
 * Chaque moment se masque seul (bien-vie-…) ; « Détenu depuis » et la dernière vente gardent leurs blocs d'avant.
 * L'ancienne carte Historique y est entrée.
 */
function CarteVieDuLocal({ project, isPublic, enEdition }) {
  const edition = useEdition();
  const [relire, setRelire] = useState(0);
  const avecId = !!project.id && project.id !== "apercu";
  const q = useQuery({
    queryKey: ["vie-du-local", project.id, project.adresse_complete || "", relire],
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/vie-du-local${relire ? "?relire=1" : ""}`),
    enabled: !isPublic && avecId && !!project.adresse_complete,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const vie = isPublic ? project.vie_du_local || null : q.data?.vie || null;
  const voit = (id) => enEdition || !blocMasque(edition, id);

  // Ce que le projet sait, en moments de la même frise.
  const detenu = project.detenu_depuis || project.derniere_vente_annee || null;
  const annee = project.derniere_vente_annee ? String(project.derniere_vente_annee) : null;
  const prix = Number(project.derniere_vente_prix) > 0 ? `${nf.format(Number(project.derniere_vente_prix))} €` : null;
  const ventesDvf = new Set((vie?.evenements || []).filter((e) => e.source === "DVF").map((e) => anneeDe(e.date)));
  const duProjet = [
    detenu && String(detenu) !== annee && { cle: "bien-detenu", bloc: "bien-detenu", titreBloc: "Détenu depuis", date: String(detenu), titre: "Le propriétaire actuel tient les murs", detail: null, source: "Projet",
      valeur: <ValeurEditable champ="detenu_depuis" type="text">{String(detenu)}</ValeurEditable> },
    // La dernière vente ne se montre que si on l'a trouvée, même dans l'éditeur (30 oct. 2026, Jules) ; DVF la dit déjà
    // quand elle a moins de cinq ans.
    annee && !ventesDvf.has(annee) && { cle: "bien-vente", bloc: "bien-vente", titreBloc: "Dernière vente", date: annee, titre: String(detenu) === annee ? "Le propriétaire actuel achète les murs" : "Dernière vente des murs", source: "Projet",
      detail: prix || enEdition ? <ValeurEditable champ="derniere_vente_prix" type="number">{prix || "+ prix"}</ValeurEditable> : null,
      valeur: <ValeurEditable champ="derniere_vente_annee" type="text">{annee}</ValeurEditable> },
  ].filter(Boolean);
  const evenements = [...(vie?.evenements || []).map((e) => ({ ...e, bloc: `bien-vie-${e.cle}`, titreBloc: e.titre })), ...duProjet]
    .filter((e) => voit(e.bloc))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const activite = project.activite_locataire && !/non renseign/i.test(project.activite_locataire) ? project.activite_locataire : null;
  const aujourdhui = project.nom_locataire && voit("bien-vie-aujourdhui")
    ? { titre: `${project.nom_locataire} exploite le local`, detail: activite }
    : null;
  const phrase = forcee(project, "vie_local_phrase") || vie?.phrase || null;
  const enLecture = !isPublic && q.isFetching;
  if (!evenements.length && !phrase && !enEdition && !enLecture) return null;

  const relireBouton = enEdition && !isPublic ? (
    <button type="button" onClick={() => setRelire((n) => n + 1)} disabled={enLecture}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
      {enLecture ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Relire
    </button>
  ) : null;

  return (
    <Bloc id="bien-vie" titre="La vie du local">
      <CarteNommee nom="La vie du local" grille={false} droite={relireBouton}
        info={<InfoDot texte="Les commerces créés, repris, en procédure ou fermés à cette adresse, d'après le BODACC (depuis 2008), et les ventes des murs d'après DVF (cinq ans). Le BODACC dit qui ouvre, vend et ferme, jamais si le local est resté vide." />}>
        {(phrase || enEdition) && (
          <p className={`m-0 max-w-[70ch] text-[17px] leading-[1.5] ${phrase ? "text-encre" : "text-brume"}`}>
            <ValeurForcee cle="vie_local_phrase" type="text">{phrase || "La phrase se calcule quand l'histoire est lue."}</ValeurForcee>
          </p>
        )}
        {enLecture && !evenements.length && (
          <p className="m-0 mt-3 flex items-center gap-2 text-[14px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture du BODACC et des ventes de la parcelle…</p>
        )}
        {!enLecture && enEdition && q.data?.erreur && <p className="m-0 mt-3 text-[13.5px] text-brume">{q.data.erreur}</p>}
        {(evenements.length > 0 || aujourdhui) && (
          // La frise de haut en bas, une ligne par moment : l'année, le point, ce qui s'est passé, sa source.
          <ol className={`m-0 list-none p-0 ${phrase || enEdition ? "mt-4" : ""}`}>
            {evenements.map((e, i) => (
              <li key={e.cle}>
                <Bloc id={e.bloc} titre={e.titreBloc}>
                  <Moment annee={e.valeur || anneeDe(e.date)} titre={e.titre} detail={e.detail} ton={e.ton} lien={e.lien} source={e.source} dernier={i === evenements.length - 1 && !aujourdhui} />
                </Bloc>
              </li>
            ))}
            {aujourdhui && (
              <li>
                <Bloc id="bien-vie-aujourdhui" titre="Aujourd'hui">
                  <Moment annee="Auj." titre={aujourdhui.titre} detail={aujourdhui.detail} ton="actuel" dernier />
                </Bloc>
              </li>
            )}
          </ol>
        )}
        {vie && (
          <p className="m-0 mt-4 border-t border-trait pt-3 text-[12.5px] leading-[1.5] text-brume">
            D'après le <a href={vie.lien_bodacc} target="_blank" rel="noopener noreferrer" className="text-ardoise underline-offset-2 hover:text-encre hover:underline">BODACC</a> depuis 2008 et DVF sur cinq ans{vie.parcelle ? "" : " (parcelle non située : pas de ventes des murs)"}.
            {vie.ecartees > 0 ? ` ${vie.ecartees} annonce${vie.ecartees > 1 ? "s" : ""} de bureaux ou de sièges à la même adresse, écartée${vie.ecartees > 1 ? "s" : ""}.` : ""}
          </p>
        )}
      </CarteNommee>
    </Bloc>
  );
}

/** Un moment de la frise : l'année à gauche, un point relié au suivant, ce qui s'est passé, et sa source à droite. */
function Moment({ annee, titre, detail = null, ton = null, lien = null, source = null, dernier = false }) {
  const point = ton === "alerte" ? "bg-alerte" : ton === "attention" ? "bg-jaune" : ton === "actuel" ? "bg-menthe ring-[3px] ring-menthe/25" : "bg-ardoise";
  return (
    <div className="grid grid-cols-[48px_14px_minmax(0,1fr)] gap-x-3 max-md:grid-cols-[40px_12px_minmax(0,1fr)]">
      <span className="pt-[3px] text-[13.5px] text-ardoise" style={{ fontVariantNumeric: "tabular-nums" }}>{annee}</span>
      <span className="relative flex justify-center">
        <span className={`relative z-[1] mt-[8px] h-2 w-2 flex-none rounded-full ${point}`} />
        {!dernier && <span aria-hidden className="absolute bottom-0 top-[18px] w-px bg-trait" />}
      </span>
      <div className={`flex min-w-0 items-start justify-between gap-3 ${dernier ? "" : "pb-4"}`}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className={`text-[15px] leading-[1.45] ${ton === "alerte" ? "text-alerte" : "text-encre"}`}>{titre}</span>
          {detail && <span className="text-[13.5px] leading-[1.45] text-craie [overflow-wrap:anywhere]" style={{ fontVariantNumeric: "tabular-nums" }}>{detail}</span>}
        </div>
        {source && source !== "Projet" && (lien
          ? <a href={lien} target="_blank" rel="noopener noreferrer" className="inline-flex flex-none items-center gap-1 pt-[3px] text-[12.5px] text-ardoise transition-colors hover:text-encre">{source}<ArrowUpRight className="h-3 w-3" /></a>
          : <span className="flex-none pt-[3px] text-[12.5px] text-ardoise">{source}</span>)}
      </div>
    </div>
  );
}

// Le plan et les équipements du local (25 nov. 2026, Jules : « on va également avoir la surface, le plan si on a et les
// équipements, extraction etc. »). Le plan est une pièce des documents du projet, rangée dans la partie « Plans » (elle
// vient de l'emplacement « Plans du local » de l'Analyse) ou nommée « plan » ; une image se montre telle quelle, un PDF
// ou un fichier Drive dans un cadre. Les équipements viennent de la Fiche du bien de l'Analyse, une ligne chacun.

const IMAGE = /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i;

/** Pure : les plans du projet, d'après ses documents. */
export function plansDuProjet(project) {
  return (project?.fichiers_projet || []).map((f, idx) => ({ ...f, idx })).filter((f) => f?.url && (/^plans?$/i.test(String(f.groupe || "").trim()) || /\bplans?\b/i.test(String(f.nom || "").replace(/[_.-]+/g, " "))));
}

/** Pure : l'adresse à montrer dans le cadre (l'aperçu Drive pour un fichier Drive), ou null pour une image. */
export function apercuDuPlan(url) {
  const u = String(url || "");
  if (IMAGE.test(u)) return null;
  const drive = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/);
  return drive ? `https://drive.google.com/file/d/${drive[1]}/preview` : u;
}

/** Pure : les équipements, un par ligne (la virgule ou le retour à la ligne les sépare). */
export function equipementsDuProjet(project) {
  return String(project?.equipements || "").split(/\s*[,;\n]\s*/).map((e) => e.trim().replace(/\.$/, "")).filter(Boolean)
    .map((e) => e[0].toUpperCase() + e.slice(1));
}

/**
 * Actualités, sous la parcelle de l'onglet Bien (30 nov. 2026, Jules : « une partie Actualités avec les documents de presse » ; puis
 * « Actualités comme Bien, et dessous des trucs dessinés avec le titre, un peu comme Géorisques, au style de /Dossiers ») :
 * le titre au pas de celui de l'onglet, puis une carte par article, en verre comme les cartes de dossiers (CarteDossier) :
 * le titre de l'article en gras et le journal dessous, une page de journal dessinée, penchée, qui sort de la carte au
 * survol ; en bas, la date et « Lire l'article ». Les articles viennent de l'onglet Presse de l'Analyse du dossier
 * (server/deal/presse.js) : l'équipe lance la recherche si rien n'est gardé, le client et le lien public lisent ce qui
 * l'est. Sans article, rien.
 */
function Actualites({ project, isPublic }) {
  // En Éditeur, l'équipe voit aussi les articles masqués, grisés, avec de quoi les remontrer (30 nov. 2026, Jules :
  // « masquer article par article ») ; en Lecture, comme le client, seulement ceux qui sont montrés.
  const enEdition = !!useEdition()?.onChamp;
  const q = useQuery({
    queryKey: ["projet-presse", project.id],
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/presse`),
    enabled: !isPublic && !!project.id && !!project.deal_id,
    staleTime: 300_000,
    refetchInterval: (r) => (r.state.data?.en_cours ? 5000 : false),
  });
  const tous = isPublic ? project.presse || [] : q.data?.articles || [];
  const articles = enEdition ? tous : tous.filter((a) => !a.masque);
  if (!articles.length) return null;
  return (
    <Bloc id="bien-actualites" titre="Actualités">
      <section className="mt-6">
        <NomCarte>Actualités</NomCarte>
        <CartesPresse articles={articles} dealId={enEdition && !isPublic ? project.deal_id : null} />
      </section>
    </Bloc>
  );
}

const surf = (n) => (Number(n) > 0 ? `${nf.format(Number(n))} m²` : null);

/**
 * La carte Plan : le plan importé s'il y en a un, sinon la parcelle du cadastre sur le plan IGN (25 nov. 2026, Jules :
 * « une capture DVF de la parcelle ou sinon on importe une image du plan ; de base tu mets le truc DVF »). Dans
 * l'éditeur, « Importer un plan » le range dans les documents (partie « Plans ») ; « Retirer » le rend à la parcelle.
 * Un GIF aussi (16 déc. 2026, Jules : « on doit pouvoir rajouter des GIF à la place de la parcelle »), animé, et plusieurs
 * fichiers d'un coup.
 */
function CartePlan({ project, plans, parcelle, erreur = null, enLecture, enEdition, onImporter, onRetirer, envoi }) {
  const fichier = useRef(null);
  const p = parcelle?.parcelle;
  const titre = plans.length > 1 ? "Plans" : plans.length ? "Plan" : "Parcelle";
  return (
    <Bloc id="bien-plan" titre="Plan">
      <CarteNommee nom={titre} info={plans.length ? null : <InfoDot texte="La parcelle du cadastre qui porte l'adresse du bien (Géoplateforme), sur le Plan IGN. Un plan du local importé la remplace." />}
        className="h-full" classeCarte="flex flex-col"
        droite={enEdition ? (
            <>
              <input ref={fichier} type="file" multiple accept="image/*,.gif,.pdf" className="hidden" onChange={(e) => { const fs = [...(e.target.files || [])]; e.target.value = ""; if (fs.length) onImporter(fs); }} />
              <button type="button" onClick={() => fichier.current?.click()} disabled={envoi}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
                {envoi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}Importer un plan ou un GIF
              </button>
            </>
          ) : null}>
        {plans.length > 0 ? (
          <div className="flex flex-col gap-5">
            {plans.map((pl) => {
              const cadre = apercuDuPlan(pl.url);
              return (
                <figure key={`${pl.url}-${pl.idx}`} className="m-0 flex flex-col gap-2">
                  {cadre
                    ? <iframe src={cadre} title={pl.nom || "Plan"} className="h-[460px] w-full rounded-[12px] border border-trait bg-relief max-md:h-[340px]" />
                    : <img src={pl.url} alt={pl.nom || "Plan du local"} className="w-full rounded-[12px] border border-trait bg-relief object-contain" loading="lazy" />}
                  <figcaption className="flex items-center justify-between gap-3 text-[13.5px] text-ardoise">
                    <span className="min-w-0 truncate">{pl.nom}</span>
                    <span className="flex flex-none items-center gap-3">
                      {enEdition && <button type="button" onClick={() => onRetirer(pl.idx)} className="text-ardoise transition-colors hover:text-alerte" style={{ background: "transparent" }}>Retirer</button>}
                      <a href={pl.url} target="_blank" rel="noopener noreferrer" className="text-ardoise transition-colors hover:text-encre">Ouvrir</a>
                    </span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        ) : parcelle?.point ? (
          <figure className="m-0 flex flex-col gap-2">
            <PlanCadastral plan={parcelle} />
            <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13.5px] text-ardoise">
              <span>{p ? [`Parcelle ${p.section} ${String(p.numero).replace(/^0+/, "")}`, surf(p.contenance), p.proche ? "la plus proche de l'adresse, à vérifier" : null].filter(Boolean).join(" · ") : "Aucune parcelle ne porte le point de l'adresse"}</span>
              <span className="text-brume">Cadastre et Plan IGN, Géoplateforme</span>
            </figcaption>
          </figure>
        ) : enLecture ? (
          <p className="m-0 flex items-center gap-2 text-[14px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture de la parcelle…</p>
        ) : (
          <p className="m-0 text-[14px] text-brume">{project.adresse_complete ? `${erreur || "La parcelle n'a pas pu être lue."} Importez un plan.` : "Sans adresse, pas de parcelle : importez un plan."}</p>
        )}
      </CarteNommee>
    </Bloc>
  );
}

export default function BienProjet({ project, isPublic = false }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  const [envoi, setEnvoi] = useState(false);
  const surface = Number(project.sim_surface) || Number(project.surface_m2) || 0;
  const plans = plansDuProjet(project);
  // La parcelle, quand aucun plan n'est importé : lue par le serveur, ou celle gardée pour le lien public.
  const avecId = !!project.id && project.id !== "apercu";
  const qParcelle = useQuery({
    queryKey: ["parcelle-projet", project.id, project.adresse_complete || ""],
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/parcelle`),
    enabled: !isPublic && avecId && !plans.length && !!project.adresse_complete,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const parcelle = isPublic ? project.parcelle_cadastre || null : qParcelle.data?.plan || null;
  const montrerPlan = plans.length > 0 || !!parcelle?.point || enEdition;
  const importer = async (fs) => {
    setEnvoi(true);
    try {
      const ajouts = [];
      for (const f of fs) {
        const { file_url } = await base44.integrations.Core.UploadFile({ file: f });
        ajouts.push({ nom: f.name, url: file_url, groupe: "Plans" });
      }
      edition.onChamp("fichiers_projet", [...(project.fichiers_projet || []), ...ajouts], true);
      toast.success(ajouts.length > 1 ? `${ajouts.length} fichiers importés` : "Importé", { description: "Aussi dans les documents, partie « Plans »." });
    } catch (e) {
      toast.error(e?.message || "Le plan n'a pas été importé.");
    } finally { setEnvoi(false); }
  };
  const retirer = (idx) => edition.onChamp("fichiers_projet", (project.fichiers_projet || []).filter((_, i) => i !== idx), true);
  // La colonne de gauche : le contexte (montré au client s'il est écrit, toujours dans l'éditeur) et la parcelle.
  const gauche = montrerPlan || enEdition || !!String(project.contexte_vente || "").trim();
  // Géorisques en haut de la colonne de droite, au-dessus de l'activité (26 nov. 2026, Jules : « Géorisques, mets-le en
  // haut dans la colonne, au-dessus d'Activité » ; avant, sous Équipement) : le rapport des risques de l'adresse du bien.
  const georisques = project.adresse_complete && (enEdition || !blocMasque(edition, "bien-georisques")) ? <Bloc id="bien-georisques" titre="Géorisques"><ApercuGeorisques adresse={project.adresse_complete} url={isPublic ? project.georisques_url || null : undefined} lienColle={lienDeCarte(project, "georisques")} onChanger={enEdition ? (u) => edition.onChamp("liens_remplaces.georisques", u, true) : null} /></Bloc> : null;

  const local = <CarteLocal project={project} surface={surface} enEdition={enEdition} />;
  const etat = <EtatRisques project={project} georisques={georisques} enEdition={enEdition} />;
  const vieDuLocal = <CarteVieDuLocal project={project} isPublic={isPublic} enEdition={enEdition} />;

  return (
    <div className="flex flex-col gap-5">
      {/* Plus de chronologie dans l'onglet Bien (25 nov. 2026, Jules : « enlève le truc chronologie dans Bien ») ; le
          composant reste (ChronologieBien.jsx). Le contexte de la vente (25 nov. 2026) et la parcelle à gauche, de la
          même largeur ; à droite Le local, État et risques ; dessous La vie du local. Au téléphone, une colonne qui répond
          d'abord : le contexte, les deux cartes, la vie du local, puis la parcelle, longue à faire défiler, et les Actualités. */}
      {gauche ? (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="contents lg:col-span-2 lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-1 min-w-0 empty:hidden"><ContexteVente project={project} /></div>
            {montrerPlan && <div className="order-5 min-w-0"><CartePlan project={project} plans={plans} parcelle={parcelle} erreur={qParcelle.data?.erreur || null} enLecture={qParcelle.isFetching} enEdition={enEdition} onImporter={importer} onRetirer={retirer} envoi={envoi} /></div>}
          </div>
          <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-2 min-w-0 empty:hidden">{local}</div>
            <div className="order-3 min-w-0 empty:hidden">{etat}</div>
          </div>
          {/* La vie du local sur toute la largeur, sous les deux colonnes ; au téléphone, après État et risques. */}
          <div className="order-4 min-w-0 empty:hidden lg:col-span-3">{vieDuLocal}</div>
          {/* Les Actualités sur toute la largeur de la page, sous les deux colonnes (5 déc. 2026, Jules). */}
          <div className="order-6 min-w-0 empty:hidden lg:col-span-3"><Actualites project={project} isPublic={isPublic} /></div>
        </div>
      ) : (
        <>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="min-w-0 empty:hidden">{local}</div>
            <div className="min-w-0 empty:hidden">{etat}</div>
          </div>
          {vieDuLocal}
          <Actualites project={project} isPublic={isPublic} />
        </>
      )}
    </div>
  );
}
