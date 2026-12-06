import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Info, Loader2, RotateCw, Star } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Anneau, Barres, Calendrier, ClassementVacance, Fourchettes, Frise, Jauge, Legende, PointsSurAxe, noteFourchettes } from "@/components/outils/visuels";
import { SOURCE_REPERES, lignesVacance, phraseVacance } from "@/lib/vacance-reperes";
import { cleOutilsDossier, marquerVu, useOutilsDossier } from "@/components/analyse/ControlesHorsDocuments";
import { MOT, montants, sansCode, suiteCourte, teteEtSuite, teteProcedure } from "@/lib/marche-texte";
import CarteEmplacement from "@/components/marche/CarteEmplacement";
import { VERRE } from "@/lib/verre";
import GraphesSante from "@/components/outils/SanteLocataire";

// L'onglet Marché (12 nov. 2026, Jules, après une planche : « est-ce qu'on a besoin de tableaux ? juste les trucs
// graphiques à la place ; supprime la note de l'IA » ; puis « enlève le truc de pop-up aussi ») : cinq blocs, un par
// outil. Chaque bloc a son nom en 20 px, Relancer et Vérifié, puis une carte au seul bord dont les parties sont séparées
// d'un filet ; chaque partie dit son verdict (le chiffre, puis le jugement) et le montre : fourchettes du loyer, ventes en
// points, jauge du rendement, ce qui fait la note de passage, frise du local, jauge et ruban de la vacance, jauge et
// pastilles des enseignes, avis BODACC en points, note Google en jauge, les comptes publiés en une ligne sous les procédures, jauges du revenu et du
// chômage. Le Locataire commence par le nom de la société seul (12 nov. 2026, Jules), les procédures en calendrier.
// Plus de tableau, de note de l'IA ni de fenêtre. Chaque partie a sa source en bas à droite : « Voir source » ouvre ce
// que l'outil a lu, le « i » dit d'où vient le chiffre (`Source`).
// Les mots (montants, chiffre avant la phrase, jugement sans les nombres) vivent dans src/lib/marche-texte.js, testés.

const POINT = { ok: "bg-brume", a_voir: "bg-menthe", alerte: "bg-alerte", vide: "border border-brume" };
const Point = ({ statut, className = "" }) => <span className={`h-2 w-2 flex-none rounded-full ${POINT[statut] || POINT.vide} ${className}`} aria-label={MOT[statut] || MOT.vide} />;
const pct = (n, d = 1) => (n == null ? "—" : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d })} %`);
const nombre = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
const euros = (n) => montants(`${Math.round(Number(n)).toLocaleString("fr-FR")} €`);
const eurosM2 = (n) => (Number.isFinite(Number(n)) && n !== null ? `${Math.round(Number(n)).toLocaleString("fr-FR")} €/m²` : "—");

// Les filets entre les parties d'une carte (12 nov. 2026, Jules) : au téléphone, un filet entre deux parties empilées ; à
// partir de 1024 px, un filet vertical entre deux colonnes et un filet horizontal entre deux rangées. Les classes sont
// écrites en entier pour que Tailwind les trouve.
const GRILLE = {
  1: "grid [&>*]:border-trait [&>*+*]:border-t",
  2: "grid lg:grid-cols-2 [&>*]:border-trait [&>*+*]:border-t lg:[&>*:nth-child(-n+2)]:border-t-0 lg:[&>*:nth-child(2n)]:border-l",
  3: "grid lg:grid-cols-3 [&>*]:border-trait [&>*+*]:border-t lg:[&>*:nth-child(-n+3)]:border-t-0 lg:[&>*:not(:nth-child(3n+1))]:border-l",
};
const CELLULE = "flex min-w-0 flex-col gap-3 p-5 max-md:p-4";

const sourceDe = (p) => (p?.source ? `Source : ${p.source}` : null);

/**
 * La source d'une partie, en bas à droite (12 nov. 2026, Jules : « un petit i », « au lieu de voir la page lue, Voir
 * source ») : « Voir source » ouvre ce que l'outil a lu (la page Equimmox photographiée à la lecture, le relevé des
 * ventes DVF comparées, la photo Street View lue par l'IA, la fiche publique de la société) ; le « i » dit d'où vient
 * le chiffre, au survol ou d'un tap (un tap ailleurs le referme).
 */
function Source({ lien = null, texte = null, enBas = true }) {
  const [ouvert, setOuvert] = useState(false);
  if (!lien && !texte) return null;
  return (
    <div className={`${enBas ? "mt-auto" : ""} flex flex-none items-center justify-end gap-1 self-end`}>
      {lien && <a href={lien} target="_blank" rel="noreferrer" className="text-[12.5px] text-menthe hover:underline">Voir source</a>}
      {texte && (
        <Tooltip open={ouvert} onOpenChange={setOuvert}>
          <TooltipTrigger asChild>
            {/* Radix ferme l'infobulle à l'appui sur son bouton : on l'en empêche, pour qu'un tap l'ouvre. */}
            <button type="button" aria-label="D'où vient ce chiffre" onPointerDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); setOuvert(true); }} className="grid h-6 w-6 place-items-center rounded-full text-brume transition-colors hover:text-encre" style={{ background: "transparent" }}>
              <Info className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" align="end" className="max-w-[320px] rounded-[10px] border border-bord bg-surface-pleine px-3 py-2 text-[12.5px] leading-[1.45] text-craie">{texte}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * Une partie d'une carte : son point, son libellé en 12,5 px, son chiffre en 20 px et son jugement en 13 px, puis son
 * visuel (`children`), puis sa source en bas à droite (`Source`). `chiffre` et `suite` remplacent la lecture de la
 * phrase ; `sansLibelle` quand le bloc n'a qu'une partie et que son nom la dit déjà (Loyer) ; `badge` pour un mot d'état
 * (« simulé ») ; `lien` et `source` remplacent ceux du point ; `visuelEnBas` pose le visuel au pied de la partie, pour
 * que deux jauges voisines s'alignent quelle que soit la longueur de leur phrase (Revenu et Chômage, 13 nov. 2026).
 */
function Mesure({ p, chiffre, suite, sansLibelle = false, badge = null, lien, source, visuelEnBas = false, children }) {
  if (!p) return null;
  const vide = p.statut === "vide";
  const [t0, s0] = vide ? [sansCode(p.resultat), ""] : teteEtSuite(p.resultat);
  const tete = chiffre ?? t0;
  const reste = suite ?? suiteCourte(s0);
  return (
    <>
      <div className="flex items-start gap-2.5">
        <Point statut={p.statut} className="mt-[9px]" />
        <p className="m-0 min-w-0 leading-[1.4]">
          {!sansLibelle && <><span className="text-[12.5px] text-ardoise">{p.libelle}</span>{badge && <span className="ml-2 rounded-full border border-menthe/50 px-1.5 text-[11px] text-menthe">{badge}</span>}<br /></>}
          <span className={vide ? "text-[14.5px] text-brume" : "text-[20px] tabular-nums text-encre"}>{tete}</span>
          {reste && <span className="text-[13px] text-ardoise"> {reste}</span>}
        </p>
      </div>
      {visuelEnBas ? <div className="mt-auto">{children}</div> : children}
      <Source lien={lien === undefined ? p.lien : lien} texte={source ?? sourceDe(p)} enBas={!visuelEnBas} />
    </>
  );
}

// Les gestes d'une section avec leur nom (14 nov. 2026, Jules, revue de design : « rafraîchir et valider sur chaque
// section, sans qu'on sache ce qu'elles font »).
const GESTE = "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-ardoise transition-colors hover:bg-relief hover:text-encre disabled:opacity-50";

function Entete({ o, onRelancer, onVerifier, relance, apercu }) {
  const l = o.lancement;
  return (
    <header className="flex min-h-[36px] flex-wrap items-center gap-x-3 gap-y-1">
      {/* Le nom de l'outil, de la taille du nom de la partie (20 px) ; ni la question ni la date (12 nov. 2026, Jules). */}
      <h2 className="m-0 text-[20px] font-normal text-encre">{o.nom}</h2>
      {l?.statut === "en_cours" && <span className="text-[12.5px] text-brume">En cours…</span>}
      {/* Plus de « À relancer » à côté du nom (5 déc. 2026, Jules : « ça j'aime pas ») ; « Relancer » reste à droite. */}
      {!apercu && (
        <span className="ml-auto flex items-center gap-0.5">
          <button type="button" onClick={() => onRelancer([o.cle])} disabled={relance || l?.statut === "en_cours"} aria-label={`Relancer ${o.nom}`} title="Relire cet outil avec les chiffres du dossier" className={GESTE} style={{ background: "transparent" }}>{l?.statut === "en_cours" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Relancer</button>
          {l?.statut === "fini" && <button type="button" onClick={() => onVerifier(l.id, !l.verifie)} aria-label={l.verifie ? "Revenir à « lu »" : "Marquer vérifié"} title={l.verifie ? `Vérifié par ${(l.verifie.par || "").split("@")[0]}` : "Marquer vérifié"} className={`${GESTE} ${l.verifie ? "!text-menthe" : ""}`} style={{ background: "transparent" }}><Check className="h-3.5 w-3.5" />{l.verifie ? "Vérifié" : "Vérifier"}</button>}
        </span>
      )}
    </header>
  );
}

// --- Locataire --------------------------------------------------------------------------------------------------------

/**
 * L'identité du locataire : le nom de la société en 22 px, rien d'autre (12 nov. 2026, Jules : « en haut, juste le titre :
 * quel est le locataire » ; la ligne dessous et « C'est la bonne société » à droite retirées). « fermée » reste.
 */
function Identite({ p }) {
  if (!p) return null;
  const d = p.detail || {};
  if (!d.siren) return <Mesure p={p} />;
  // Les lancements d'avant la refonte n'ont que la phrase : le nom s'y relit.
  const nom = d.nom || String(p.resultat || "").split(" · ")[0];
  const fermee = d.active === false || / · fermée/.test(p.resultat || "");
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <Point statut={p.statut} className="mt-[12px]" />
      <p className="m-0 min-w-0 flex-1 text-[22px] leading-[1.3] text-encre">{nom}{fermee && <span className="ml-2 text-[13px] text-alerte">fermée</span>}</p>
      <Source lien={p.lien} texte={sourceDe(p)} />
    </div>
  );
}

function Procedures({ p, comptes = null }) {
  if (!p) return null;
  const [chiffre, suite] = p.statut === "vide" ? [undefined, undefined] : teteProcedure(p.resultat);
  const ev = p.detail?.evenements || [];
  return <Mesure p={p} chiffre={chiffre} suite={suite}>{ev.length > 0 && <Calendrier evenements={ev} />}<LigneComptes p={comptes} /></Mesure>;
}

/** Avis clients : la note sur 5 en jauge, le nombre d'avis et le nom de la fiche ; plus les derniers avis (12 nov. 2026). */
/**
 * Ce que disent les clients, d'après le web (13 nov. 2026, Jules : « un résumé de tous les avis, pas forcément que
 * Google ») : la synthèse en 13 px, les points forts et faibles en lignes (« + » accent, « − » alerte), les sources en
 * liens, « résumé IA » dit ; « à vérifier » quand le modèle n'est pas sûr que les avis parlent de ce local.
 */
function ResumeWeb({ d, avecSynthese = true }) {
  if (d.web_en_cours) return <p className="m-0 text-[12.5px] text-brume">Résumé des avis du web en cours…</p>;
  const w = d.web;
  if (!w) return null;
  const hote = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; } };
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[11.5px] text-brume">Ce qu'en disent les clients · résumé IA{w.certitude === "incertain" && <span className="ml-1.5 text-alerte">· à vérifier : les avis lus ne parlent peut-être pas de ce local</span>}</p>
      {avecSynthese && w.synthese && <p className="m-0 text-[13px] leading-[1.45] text-craie">{w.synthese}</p>}
      {(w.positifs || []).map((x) => <p key={`+${x}`} className="m-0 flex gap-2 text-[12.5px] leading-[1.45] text-ardoise"><span className="text-menthe">+</span>{x}</p>)}
      {(w.negatifs || []).map((x) => <p key={`-${x}`} className="m-0 flex gap-2 text-[12.5px] leading-[1.45] text-ardoise"><span className="text-alerte">−</span>{x}</p>)}
      {w.sources?.length > 0 && <p className="m-0 flex flex-wrap gap-x-3 text-[11.5px]">{w.sources.slice(0, 4).map((x) => <a key={x.url} href={x.url} target="_blank" rel="noreferrer" className="text-menthe hover:underline">{hote(x.url)}</a>)}</p>}
    </div>
  );
}

function AvisClients({ p }) {
  if (!p) return null;
  const d = p.detail || {};
  // Les lancements d'avant la refonte n'ont que la phrase « 4,3 sur 5, 1284 avis (« X ») ».
  const ancien = !p.detail && String(p.resultat || "").match(/^(\d+(?:,\d+)?) sur 5, ([\d\s\u00a0\u202f]+) avis \(« (.+?) »\)/);
  const note = d.note ?? (ancien ? Number(ancien[1].replace(",", ".")) : null);
  const n = d.nombre ?? (ancien ? Number(ancien[2].replace(/\D/g, "")) : null);
  const nom = d.nom ?? (ancien ? ancien[3] : null);
  // Sans fiche Google, le résumé du web fait la ligne : sa synthèse en chiffre, sans note.
  if (!note && d.web) return <Mesure p={p} chiffre="Avis du web" suite=""><ResumeWeb d={d} /></Mesure>;
  if (p.statut === "vide" || !note) return <Mesure p={p} badge={d.simule ? "simulé" : null}><ResumeWeb d={d} /></Mesure>;
  if (d.ferme) return <Mesure p={p} chiffre="Fiche marquée fermée" suite={nom ? `« ${nom} »` : ""} />;
  return (
    <Mesure p={p} chiffre={`${String(note).replace(".", ",")} sur 5`} suite={`${nombre(n)} avis${nom ? ` · « ${nom} »` : ""}`} badge={d.simule ? "simulé" : null}>
      <Jauge min={1} max={5} zones={[{ de: 1, a: 3.5, statut: "alerte" }, { de: 3.5, a: 4, statut: "a_voir" }, { de: 4, a: 5, statut: "ok" }]} marques={[{ valeur: note, texte: String(note).replace(".", ","), statut: p.statut }]} graduations={[1, 2, 3, 4, 5]} />
      <ResumeWeb d={d} />
    </Mesure>
  );
}

/**
 * Les comptes publiés, en une ligne sous les procédures (13 nov. 2026, Jules : « la majorité des cas, ça ne marche pas ;
 * est-il nécessaire de garder cette partie ? ») : plus de case à part, vide une fois sur deux pour un petit commerce.
 * La ligne ne vient que si des comptes récents existent : le résultat (une perte en `alerte`), le chiffre d'affaires,
 * et le poids du loyer pour une société à un seul établissement ouvert. Le serveur lit toujours `comptes`.
 */
function LigneComptes({ p }) {
  const d = p?.detail || {};
  if (!d.exercice || (d.resultat_net == null && !d.chiffre_affaires)) return null;
  const res = d.resultat_net;
  const seule = d.taux != null && Number(d.etablissements) === 1;
  const reste = [d.chiffre_affaires ? `CA ${euros(d.chiffre_affaires)}` : res != null ? "CA confidentiel" : null, seule ? `loyer ${pct(d.taux)} du CA` : null].filter(Boolean).join(" · ");
  return (
    <p className="m-0 text-[12.5px] text-ardoise" title={p.source ? `Source : ${p.source}` : undefined}>
      Comptes {d.exercice} : {res == null ? null : <span className={res < 0 ? "text-alerte" : "text-craie"}>{res < 0 ? `perte de ${euros(-res)}` : `bénéfice de ${euros(res)}`}</span>}{res != null && reste ? " · " : ""}{reste}
    </p>
  );
}

// --- La santé du locataire (16 nov. 2026, Jules : « toute une partie sur la santé du locataire », sur le modèle d'une
// fiche Pappers) : à gauche les informations juridiques en lignes, à droite les comptes année par année (le résultat en
// barres, une perte en alerte) et, dessous, les procédures collectives en une ligne. Remplace le calendrier des procédures.

const LIGNE_INFO = "flex items-baseline justify-between gap-4 border-t border-trait py-2 first:border-t-0 first:pt-0";
const TAILLES = { GE: "Grande entreprise", ETI: "Entreprise de taille intermédiaire", PME: "PME" };
const villeDe = (adresse) => String(adresse || "").match(/\b\d{5}\s+(.+)$/)?.[1]?.trim() || null;
const anneeDe = (x) => String(x || "").match(/\d{4}/)?.[0] || null;

/**
 * L'essentiel sur le locataire (17 nov. 2026, Jules : « à gauche, plein de trucs qui servent à rien ; on s'en fiche du
 * SIRET, du code NAF, établissement secondaire de 6 à 9 salariés ») : ce qui dit sa solidité à un investisseur, en lignes.
 * Plus la réponse de la recherche web, ni SIRET, NAF, dirigeants ou effectif.
 */
function InfosJuridiques({ p }) {
  const d = p?.detail || {};
  const j = d.juridique;
  const rappro = d.rapprochement ? <p className="m-0 rounded-[10px] bg-encre/[0.04] px-3 py-2 text-[12.5px] leading-[1.45] text-craie">{d.rapprochement}</p> : null;
  if (!j && !d.siren) return <Mesure p={p} />;
  const creee = anneeDe(j?.creation) || d.annee_creation;
  const age = creee ? new Date().getFullYear() - Number(creee) : null;
  const depuis = anneeDe(d.depuis);
  const reseau = Number(j?.etablissements_ouverts ?? d.etablissements_ouverts) || 0;
  const siege = villeDe(j?.adresse_siege);
  const lignes = [
    ["Société", [j?.denomination || d.nom, j?.forme || d.forme].filter(Boolean).join(" · ")],
    ["Taille", TAILLES[d.categorie] || null],
    ["Ancienneté", creee ? `créée en ${creee}${age > 0 ? ` (${age} an${age > 1 ? "s" : ""})` : ""}` : null],
    ["Dans le local", depuis ? `depuis ${depuis}` : null],
    ["Enseigne", d.enseigne ? `${d.enseigne}${d.franchise ? " · franchise" : ""}` : null],
    ["Réseau", reseau > 1 ? `${reseau.toLocaleString("fr-FR")} établissements ouverts` : reseau === 1 ? "un seul établissement" : null],
    ["Siège", siege],
  ].filter(([, v]) => v);
  return (
    <>
      {rappro}
      <div className="flex flex-col">
        {lignes.map(([l, v]) => (
          <div key={l} className={LIGNE_INFO}>
            <span className="flex-none text-[12.5px] text-ardoise">{l}</span>
            <span className="min-w-0 text-right text-[13.5px] tabular-nums text-encre [overflow-wrap:anywhere]">{v}</span>
          </div>
        ))}
      </div>
      <Source lien={p.lien} texte={sourceDe(p)} />
    </>
  );
}

/** La colonne de droite : les graphiques de la santé financière et des annonces légales (SanteLocataire.jsx). */
function ComptesEtProcedures({ comptes, procedures }) {
  const d = comptes?.detail || {};
  // Un lancement d'avant le 17 nov. mêlait des chiffres lus par la recherche web : ils ne s'affichent plus (relancer l'outil).
  const duWeb = !!d.depuis_recherche;
  const note = duWeb ? "chiffres retirés : relancez l'outil pour les comptes déposés" : (d.historique || []).length ? "comptes déposés" : null;
  // Un lancement d'avant le 16 nov. n'a pas le décompte par année : il se refait sur les annonces gardées.
  const ev = procedures?.detail?.evenements;
  const parAnnee = procedures?.detail?.par_annee || (ev ? Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 4 + i).map((a) => {
    const evs = ev.filter((x) => String(x.date || "").startsWith(String(a)));
    const proc = evs.filter((x) => x.famille === "collective" || x.famille === "radiation").length;
    const ces = evs.filter((x) => x.famille === "vente" || /vente|cession/i.test(x.type || "")).length;
    return { annee: a, procedures: proc, cessions: ces, courantes: evs.length - proc - ces };
  }) : null);
  return (
    <>
      <GraphesSante historique={duWeb ? [] : d.historique || []} parAnnee={parAnnee} note={note} lienBodacc={procedures?.lien || null}
        alerteProcedure={procedures && !["ok", "vide"].includes(procedures.statut) ? sansCode(procedures.resultat) : null} />
      {comptes && <Source texte={sourceDe(comptes)} />}
    </>
  );
}

/** Locataire : l'identité de la société, la santé du locataire (fiche juridique, comptes, procédures), puis les avis clients. */
export function BlocLocataire({ pts }) {
  return (
    <div className={GRILLE[1]}>
      <div className={CELLULE}><Identite p={pts.societe} /></div>
      <div className={GRILLE[2]}>
        <div className={CELLULE}><InfosJuridiques p={pts.societe} /></div>
        <div className={CELLULE}><ComptesEtProcedures comptes={pts.comptes} procedures={pts.procedures} /></div>
      </div>
      <div className={GRILLE[1]}>
        <div className={CELLULE}><AvisClients p={pts.avis} /></div>
      </div>
    </div>
  );
}

// --- Les autres outils ------------------------------------------------------------------------------------------------

const ECHELLE = { rue: "Rue", quartier: "Quartier", ville: "Ville" };

/** Une partie du Loyer ou du Prix, au dessin de `Mesure` (point, libellé, chiffre en 20 px, jugement), le chiffre teinté par l'état. */
const PartieLoyer = ({ statut, libelle, chiffre, suite = null, classe = "text-encre" }) => (
  <div className="flex items-start gap-2.5">
    <Point statut={statut} className="mt-[9px]" />
    <p className="m-0 min-w-0 leading-[1.4]">
      <span className="text-[12.5px] text-ardoise">{libelle}</span><br />
      <span className={`text-[20px] tabular-nums ${classe}`}>{chiffre}</span>
      {suite && <span className="text-[13px] text-ardoise"> {suite}</span>}
    </p>
  </div>
);

/**
 * Loyer (12 nov. 2026, Jules : « je ne lis pas nettement 74 % au-dessus du marché », « je ne vais pas cliquer sur
 * source ») : deux cases séparées, le loyer du bien puis son écart au marché, puis les fourchettes, la source en bas à
 * droite. L'écart se calcule comme `jugerLoyer` (server/outils/lancements.js) ; la couleur suit le point du serveur.
 */
export function BlocLoyer({ pts }) {
  const p = pts.loyer_marche;
  const d = p?.detail || {};
  const niveaux = Object.entries(d.niveaux || {}).filter(([, n]) => n);
  if (!p || p.statut === "vide" || !(d.marche_m2 > 0)) return <div className={CELLULE}><Mesure p={p} sansLibelle /></div>;
  const ecart = d.loyer_m2 > 0 ? Math.round((d.loyer_m2 / d.marche_m2 - 1) * 100) : null;
  const couleur = ecart == null ? "text-brume" : p.statut === "alerte" ? "text-alerte" : p.statut === "a_voir" ? "text-menthe" : "text-encre";
  const ancienne = String(p.resultat || "").match(/lecture Equimmox du .+$/)?.[0];
  const lignesLoyer = niveaux.map(([k, n]) => ({ nom: ECHELLE[k] || k, bas: n.basse, moyenne: n.moyenne, haut: n.haute }));
  const note = niveaux.length ? noteFourchettes(lignesLoyer) : null;
  return (
    <div className={GRILLE[1]}>
      <div className={GRILLE[2]}>
        <div className={CELLULE}><PartieLoyer statut={d.loyer_m2 > 0 ? "ok" : "vide"} libelle="Le bien" chiffre={d.loyer_m2 > 0 ? `${eurosM2(d.loyer_m2)}/an` : "—"} classe={d.loyer_m2 > 0 ? "text-encre" : "text-brume"} /></div>
        <div className={CELLULE}><PartieLoyer statut={p.statut} libelle="Écart au marché" chiffre={ecart == null ? "—" : ecart === 0 ? "au marché" : `${ecart > 0 ? "+" : "−"}${Math.abs(ecart)} %`} suite={ecart == null ? null : Math.abs(ecart) <= 15 ? "dans le marché" : ecart > 0 ? "au-dessus du marché : le loyer risque de baisser au renouvellement" : "sous le marché : marge à la hausse au renouvellement"} classe={couleur} /></div>
      </div>
      <div className={CELLULE}>
        {niveaux.length > 0 && <Fourchettes sansNote lignes={lignesLoyer} bien={d.loyer_m2 ?? null} unite={(v) => `${v} €/m²`} />}
        {/* Plus de ligne « Chiffres d'Equimmox tels quels » ni de « Source : » en clair (12 nov. 2026, Jules) : la source
            passe dans le « i », la page lue s'ouvre par « Voir source ». La phrase des moyennes hors fourchette sur la
            même ligne que « Voir source » (5 déc. 2026, Jules). */}
        <div className="mt-auto flex items-end justify-between gap-4">
          {note ? <p className="m-0 min-w-0 flex-1 text-[12.5px] leading-[1.45] text-ardoise">{note}</p> : <span />}
          <Source enBas={false} lien={p.lien} texte={`Source : ${p.source || "Equimmox"}, baux de commerce existants${ancienne ? ` · ${ancienne}` : ""}`} />
        </div>
      </div>
    </div>
  );
}

export function BlocPrix({ pts }) {
  const v = pts.verdict_prix;
  const r = pts.rendement;
  const c = v?.detail?.comparaison;
  const cap = r?.detail?.capitalisation;
  const lu = String(r?.resultat || "").match(/^(\d+(?:,\d+)?) %/)?.[1];
  const rendement = cap?.rendement_affiche ?? (lu != null ? Number(lu.replace(",", ".")) : null);
  const taux = cap?.taux ?? null;
  const jauge = Number.isFinite(rendement) && Number.isFinite(taux);
  const bas = jauge ? Math.max(0, Math.floor(Math.min(rendement, taux) - 2)) : 0;
  const haut = jauge ? Math.ceil(Math.max(rendement, taux) + 2) : 10;
  const nuage = c && <PointsSurAxe points={(c.ventes || []).map((s) => s.prix_m2).filter(Number.isFinite)} boite={c.prix_m2 || null} bien={c.bien_m2 ?? null} unite={(n) => eurosM2(n)} />;
  const couleur = v?.statut === "alerte" ? "text-alerte" : v?.statut === "a_voir" ? "text-menthe" : "text-encre";
  // « Voir source » ouvre l'image des ventes comparées (server/outils/releve-dvf.js), le « i » dit lesquelles.
  const sourceVentes = c ? `Source : DVF, actes des notaires (fichiers publiés par Etalab) · ${c.n} vente${c.n > 1 ? "s" : ""} de locaux commerciaux ${c.cercle === "même rue" ? "dans la même rue" : `à ${c.cercle}`}${c.annees ? `, sur ${c.annees} ans` : ""}` : null;
  // Prix (12 nov. 2026, Jules : « pareil que le Loyer, divisé en deux ») : à gauche, plus large, « Le bien » et « Face au
  // marché » côte à côte puis les ventes ; à droite, plus étroit, le rendement en chiffre seul et sa jauge.
  return (
    <div className="grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] [&>*]:border-trait [&>*+*]:border-t lg:[&>*:nth-child(-n+2)]:border-t-0 lg:[&>*:nth-child(2n)]:border-l">
      {c && c.bien_m2 > 0 ? (
        <div className={GRILLE[1]}>
          <div className={GRILLE[2]}>
            <div className={CELLULE}><PartieLoyer statut="ok" libelle="Le bien" chiffre={`${eurosM2(c.bien_m2)}`} /></div>
            <div className={CELLULE}><PartieLoyer statut={v.statut} libelle="Face au marché" chiffre={c.ecart == null ? "—" : c.ecart === 0 ? "au marché" : `${c.ecart > 0 ? "+" : "−"}${Math.abs(c.ecart)} %`} suite={v.detail?.verdict?.mot || null} classe={couleur} /></div>
          </div>
          <div className={CELLULE}>{nuage}<Source lien={v.lien} texte={sourceVentes} /></div>
        </div>
      ) : (
        <div className={CELLULE}><Mesure p={v}>{nuage}</Mesure></div>
      )}
      <div className={CELLULE}>
        {/* Les repères de la jauge sans chiffre (14 nov. 2026, Jules) : « le bien » en blanc (son rendement est déjà en grand
            au-dessus), « marché » ; le taux du marché se lit dessous, dans les graduations. */}
        {/* Sans taux validé pour la ville (13 nov. 2026, Jules : « rendement face au taux de la ville 5,45 %, et rien en
            dessous ») : la phrase qui le dit, et le rendement placé dans la fourchette usuelle des murs de commerce,
            4 à 10 % (server/taux-rendement.js), sans couleur : ce n'est pas un jugement. */}
        <Mesure p={r} suite={jauge ? "" : undefined}>{!jauge && Number.isFinite(rendement) && r?.statut !== "vide" && <Jauge min={3} max={11} unite={(x) => pct(x, 0)} marques={[{ valeur: rendement, texte: "le bien", statut: "a_voir" }]} graduations={[4, 7, 10]} />}{jauge && <Jauge min={bas} max={haut} unite={(x) => pct(x, 2)} zones={[{ de: bas, a: taux - 0.75, statut: "alerte" }, { de: taux - 0.75, a: taux - 0.25, statut: "a_voir" }, { de: taux - 0.25, a: haut, statut: "ok" }]} marques={[{ valeur: rendement, texte: "le bien", statut: r.statut }, { valeur: taux, texte: "marché", sourd: true }]} graduations={[bas, taux, haut]} />}
          {/* La légende des zones et ce que le taux vaut en euros (14 nov. 2026, revue de design : « trois zones de couleur
              sans légende, un grand vide dessous »). */}
          {jauge && <div className="mt-2"><Legende items={[["bg-alerte/20", "plus de 0,75 pt sous le marché"], ["bg-menthe/35", "0,25 à 0,75 pt sous"], ["bg-menthe/15", "au marché ou au-dessus"]]} /></div>}
          {!jauge && Number.isFinite(rendement) && r?.statut !== "vide" && <div className="mt-2"><Legende items={[["bg-encre/20", "fourchette usuelle des murs de commerce, 4 à 10 %"]]} /></div>}
          {jauge && cap?.moyenne > 0 && (
            <p className="m-0 mt-4 text-[13px] leading-[1.45] text-ardoise">
              Au taux du marché ({pct(taux, 2)}), les murs valent <span className="tabular-nums text-encre">{euros(cap.moyenne)}</span>
              {cap.basse > 0 && cap.haute > 0 && <> (de {euros(cap.basse)} à {euros(cap.haute)})</>}.
            </p>
          )}
        </Mesure>
      </div>
    </div>
  );
}

/**
 * Une partie de l'Emplacement (12 nov. 2026, Jules, sur une image ; « même taille que les autres ») : le point et le
 * libellé en 12,5 px `brume`, le « i » de la source en haut à droite ; le chiffre en 20 px avec ce qui s'y accroche
 * (`a_cote`), sa phrase dessous en 13 px `ardoise`, puis le visuel.
 */
function PartieEmplacement({ p, chiffre, a_cote = null, sous = null, lien, source, children }) {
  if (!p) return null;
  if (p.statut === "vide") return <Mesure p={p} />;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="m-0 flex items-center gap-2.5 text-[12.5px] text-brume"><Point statut={p.statut} />{p.libelle}</p>
        <Source lien={lien === undefined ? p.lien : lien} texte={source ?? sourceDe(p)} />
      </div>
      {(chiffre != null || sous) && <div className="flex flex-col gap-1">
        {chiffre != null && <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[20px] leading-[1.4] tabular-nums text-encre">{chiffre}</span>
          {a_cote}
        </p>}
        {sous && <p className="m-0 text-[13px] text-ardoise">{sous}</p>}
      </div>}
      {children}
    </>
  );
}

/**
 * Les indicateurs de l'Emplacement (24 nov. 2026, Jules : « sous les trois trucs sous la carte, les indicateurs :
 * Commercialité, et mets les autres aussi ») : chacun sa note sur 10, sa barre, sa phrase et sa source ; lus par le
 * serveur (server/outils/indicateurs.js) sur la lecture de la rue déjà faite. Un indicateur non lu le dit.
 */
function useIndicateurs(adresse, vacance) {
  const v = vacance?.taux != null ? `&taux=${vacance.taux}&vacants=${vacance.vacants ?? ""}&tranches=${vacance.tranches ?? ""}` : "";
  return useQuery({
    queryKey: ["emplacement-indicateurs", adresse, vacance?.taux ?? null],
    queryFn: () => base44.request("GET", `/api/emplacement/indicateurs?adresse=${encodeURIComponent(adresse)}${v}`),
    enabled: !!adresse,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

/**
 * Cinq étoiles, les demies comprises (25 nov. 2026, Jules : « Commercialité, plus de notes mais des étoiles sur 5 ») : la
 * note sur 10 du serveur, ramenée à la demi-étoile près.
 */
function EtoilesSur5({ note }) {
  const n = Math.round(Number(note)) / 2;
  return (
    <span className="inline-flex items-center gap-1" role="img" aria-label={`${String(n).replace(".", ",")} étoile${n > 1 ? "s" : ""} sur 5`} title={`${String(n).replace(".", ",")} sur 5`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const part = Math.max(0, Math.min(1, n - i));
        return (
          <span key={i} className="relative inline-block h-[18px] w-[18px]">
            <Star strokeWidth={1.5} className="absolute inset-0 h-[18px] w-[18px] text-encre/20" />
            {part > 0 && <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${part * 100}%` }}><Star strokeWidth={1.5} className="h-[18px] w-[18px] fill-current text-menthe" /></span>}
          </span>
        );
      })}
    </span>
  );
}

/** La note d'un indicateur : des étoiles (`etoiles`), sinon le chiffre sur 10 et sa barre. */
function NoteIndicateur({ note, etoiles = false }) {
  if (note == null) return <p className="m-0 text-[14.5px] text-brume">Pas de note</p>;
  if (etoiles) return <p className="m-0 flex h-[24px] items-center"><EtoilesSur5 note={note} /></p>;
  return (
    <>
      <p className="m-0 text-[20px] leading-[1.2] tabular-nums text-encre">{String(note).replace(".", ",")}<span className="text-[14px] text-ardoise"> / 10</span></p>
      <div className="h-1.5 overflow-hidden rounded-full bg-relief" aria-hidden><div className="h-full rounded-full bg-menthe" style={{ width: `${note * 10}%` }} /></div>
    </>
  );
}

/** Un indicateur : son nom, sa note (étoiles pour la Commercialité), sa phrase, sa source dans le « i ». `dessous` : un second, rangé dedans. */
function TuileIndicateur({ x, dessous = null, etoiles = false }) {
  return (
    <div className={CELLULE}>
      <div className="flex items-start justify-between gap-2">
        <p className="m-0 text-[12.5px] text-brume">{x.nom}{x.provisoire && <span className="ml-2 rounded-full border border-menthe/50 px-1.5 text-[11px] text-menthe" title="Barème provisoire, à régler sur les notes de l'équipe">provisoire</span>}</p>
        <Source texte={x.source} enBas={false} />
      </div>
      <NoteIndicateur note={x.note} etoiles={etoiles} />
      <p className="m-0 text-[13.5px] leading-[1.5] text-encre">{x.texte}</p>
      {dessous && <SousIndicateur x={dessous} etoiles={etoiles} />}
    </div>
  );
}

/**
 * Les Transports sans note (25 nov. 2026, Jules : « juste Tramways, Bus etc, et s'il y a des parkings ; à droite le
 * nombre autour du bien ») : une ligne par genre d'arrêt à 300 m, puis les parkings, le compte à droite.
 */
function TuileTransports({ x }) {
  const lignes = x.lignes || [];
  return (
    <div className={CELLULE}>
      <div className="flex items-start justify-between gap-2">
        <p className="m-0 text-[12.5px] text-brume">{x.nom} · à 300 m</p>
        <Source texte={x.source} enBas={false} />
      </div>
      <ul className="m-0 flex list-none flex-col divide-y divide-trait p-0">
        {lignes.map((l) => (
          <li key={l.cle} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
            <span className="text-[14.5px] text-encre">{l.nom}</span>
            <span className={`text-[14.5px] tabular-nums ${l.nombre ? "text-encre" : "text-brume"}`}>{l.nombre == null ? "pas lu" : l.nombre}</span>
          </li>
        ))}
      </ul>
      {x.texte && <p className="m-0 text-[13px] leading-[1.5] text-ardoise">{x.texte}</p>}
    </div>
  );
}

/**
 * Un indicateur rangé dans un autre (24 nov. 2026, Jules : « Loyer de la rue, mets-le dans Commercialité provisoire ») :
 * sous un filet, son nom et sa note sur une ligne, sa barre, sa phrase.
 */
function SousIndicateur({ x, etoiles = false }) {
  return (
    <div className="mt-1 flex flex-col gap-2 border-t border-trait pt-3">
      {/* La note sous le nom, comme celle de la Commercialité (25 nov. 2026, Jules : « mets la note sous Loyer de la rue »). */}
      <div className="flex items-start justify-between gap-2">
        <p className="m-0 text-[12.5px] text-brume">{x.nom}</p>
        <Source texte={x.source} enBas={false} />
      </div>
      <NoteIndicateur note={x.note} etoiles={etoiles} />
      <p className="m-0 text-[13.5px] leading-[1.5] text-encre">{x.texte}</p>
    </div>
  );
}

/** La place d'un indicateur pendant le calcul, ou son erreur. */
const TuileAttente = ({ q, nom }) => (
  <div className={CELLULE}>
    <p className="m-0 text-[12.5px] text-brume">{nom}</p>
    {q.isError ? <p className="m-0 text-[13px] text-brume">{q.error?.message || "Pas calculé."}</p>
      : <p className="m-0 flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Je calcule (la première fois, quelques secondes)</p>}
  </div>
);

// Exporté pour la page projet, qui reprend l'Emplacement du dossier (13 nov. 2026, Jules), puis Ville, Prix, Loyer et
// Locataire (14 nov. 2026, Jules).
// `simple` (page projet) : la Vacance d'abord ; la Rotation du local reste dans l'Analyse, jamais dans le projet (25 nov.
// 2026, Jules). Le Passage n'est plus montré (24 nov. 2026, Jules) :
// la carte de l'Emplacement (transports, enseignes, locaux vides) a pris sa place.
// `partie(id, titre, element)` (page projet, 13 nov. 2026, Jules : « on doit pouvoir masquer chaque truc ») : enveloppe
// chaque partie dans le bloc masquable de l'éditeur ; l'Analyse n'en passe pas.
export function BlocEmplacement({ pts, rue, simple = false, partie = null, transactions = null, masque = null }) {
  const enveloppe = (id, titre, el) => (partie ? partie(id, titre, el) : el);
  const t = pts.vacance?.detail?.taux;
  const part = rue?.rue?.part_enseignes_pct;
  const historique = [...(rue?.local?.historique || [])].sort((a, b) => String(b.ouvert || "").localeCompare(String(a.ouvert || ""))).slice(0, 6);
  // Les phrases du serveur, redites pour l'image : « 6 exploitants en dix ans pour 4 cellules : local stable »,
  // « 9,3 % sur la rue (4 vides sur 43 locaux) : … ».
  const rotation = String(pts.rotation?.resultat || "").match(/^(\d+ exploitants?)\s+(.*)$/);
  const vacance = String(pts.vacance?.resultat || "");
  const vides = vacance.match(/\((\d+) vides? sur (\d+) locaux\)/);
  const reserve = vacance.split(" : ").slice(1).join(" : ");
  const cotes = (rue?.rue?.cellules || []).reduce((acc, c) => { const k = Number(c.numero) % 2 === 0 ? "pair" : "impair"; const n = Number(c.numero); if (Number.isFinite(n)) acc[k] = [Math.min(acc[k]?.[0] ?? n, n), Math.max(acc[k]?.[1] ?? n, n)]; return acc; }, {});
  const noms = rue?.rue?.noms_enseignes || [];
  // La Vacance rangée parmi les repères nationaux (13 nov. 2026, Jules, variante B de la planche : « la B de loin »).
  const phraseVac = t?.taux != null ? phraseVacance(t.taux) : null;
  const echelleVac = Math.max(30, Math.ceil((Number(t?.taux) || 0) / 10) * 10);
  // « Signal de vacance » plutôt que « Taux de vacance » (24 nov. 2026, Jules) ; les lectures d'avant disaient « Vacance ».
  const pVacance = pts.vacance ? { ...pts.vacance, libelle: "Signal de vacance" } : null;
  const celVacance = enveloppe("emplacement-vacance", "Signal de vacance", (
      <div className={CELLULE}>
        <PartieEmplacement p={pVacance} chiffre={t?.taux != null ? `${String(t.taux).replace(".", ",")} %` : teteEtSuite(vacance)[0]}
          source={pts.vacance ? [sourceDe(pts.vacance), SOURCE_REPERES].filter(Boolean).join(" ") : undefined}
          sous={vides ? `${vides[1]} ${Number(vides[1]) > 1 ? "locaux vides" : "local vide"} sur ${vides[2]} dans la rue${reserve ? ` · ${reserve}` : ""}` : null}>
          {/* La rue seule et sa comparaison, puis les moyennes françaises dans un encadré à part, un pointillé y reporte la
              rue (25 nov. 2026, Jules : « sinon on croit que c'est dans la même zone » ; variante B de /PlancheVacance).
              Une même échelle pour les deux. */}
          {t?.taux != null && (
            <div className="mt-auto flex flex-col gap-3 pt-4">
              <ClassementVacance lignes={[{ nom: "La rue", taux: Number(t.taux), rue: true }]} max={echelleVac} axe={false} />
              {phraseVac && <p className="m-0 text-[12.5px] leading-[1.5] text-ardoise">{phraseVac.charAt(0).toUpperCase() + phraseVac.slice(1)}</p>}
              <div className="rounded-champ bg-relief p-4">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <p className="m-0 text-[12.5px] text-encre">En France, en moyenne</p>
                  <p className="m-0 text-[11.5px] text-brume">Codata, 2025</p>
                </div>
                <div className="relative">
                  <ClassementVacance lignes={lignesVacance(null)} max={echelleVac} />
                  {/* La colonne des barres commence après le nom (170 px, 120 au téléphone) et l'écart de 12 px. */}
                  <div className="pointer-events-none absolute inset-y-0 left-[182px] right-[64px] max-md:left-[132px] max-md:right-[60px]" aria-hidden>
                    <span className="absolute -top-1 bottom-5 border-l border-dashed border-menthe" style={{ left: `${Math.min(100, (Number(t.taux) / echelleVac) * 100)}%` }} />
                    <span className="absolute -top-4 -translate-x-1/2 whitespace-nowrap text-[11px] text-menthe" style={{ left: `${Math.min(100, (Number(t.taux) / echelleVac) * 100)}%` }}>la rue</span>
                  </div>
                </div>
              </div>
            </div>
          )}
          {(cotes.impair || cotes.pair) && <p className="m-0 pt-2 text-[12.5px] text-ardoise">{[cotes.impair && `Côté impair n° ${cotes.impair[0]} à ${cotes.impair[1]}`, cotes.pair && `côté pair n° ${cotes.pair[0]} à ${cotes.pair[1]}`].filter(Boolean).join(" · ")}</p>}
        </PartieEmplacement>
      </div>
  ));
  const celRotation = enveloppe("emplacement-rotation", "Rotation du local", (
      <div className={CELLULE}>
        <PartieEmplacement p={pts.rotation} chiffre={rotation ? rotation[1] : teteEtSuite(pts.rotation?.resultat)[0]} sous={rotation ? rotation[2].replace(" : ", " · ") : null}>
          {historique.length > 0 && <Frise lignes={historique.map((h) => ({ nom: h.nom, de: h.ouvert, a: h.ferme || null, actif: !h.ferme }))} />}
        </PartieEmplacement>
      </div>
      ));
  const celEnseignes = enveloppe("emplacement-enseignes", "Enseignes nationales", (
      <div className={CELLULE}>
        <PartieEmplacement p={pts.enseignes} chiffre={null}>
          {part != null && (
            // L'anneau prend la place de la partie (13 nov. 2026, Jules : « que le rond avec le chiffre prenne plus de place »).
            <div className="flex items-center gap-8 py-3 max-md:gap-5">
              <Anneau part={part} taille={168} epaisseur={16} classeTexte="text-[34px]" />
              <p className="m-0 min-w-0 flex-1 text-[13px] leading-[1.5] text-ardoise">des commerces ouverts de la rue sont des <span className="text-encre">enseignes nationales</span>.</p>
            </div>
          )}
          {/* Les enseignes en liste à tirets (24 nov. 2026, Jules : « comme tel : - KFC, - x, - y »), sur deux colonnes (même jour). */}
          {noms.length > 0 && (
            <ul className="m-0 mt-auto grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0 pt-2 text-[13.5px] leading-[1.45] text-encre [&>li]:min-w-0 [&>li]:truncate">
              {noms.slice(0, 12).map((n) => <li key={n}>- {n}</li>)}
              {noms.length > 12 && <li className="col-span-2 text-ardoise">et {noms.length - 12} autre{noms.length - 12 > 1 ? "s" : ""}</li>}
            </ul>
          )}
        </PartieEmplacement>
      </div>
      ));
  // Le Marché de l'Analyse et celui du projet (24 nov. 2026, Jules : « à la place de Passage, une carte avec les
  // transports autour, des onglets ») : la carte en tête, sur toute la largeur, puis les trois parties côte à côte. Le
  // Passage n'est plus montré ; le serveur le calcule encore.
  const celCarte = rue?.adresse ? enveloppe("emplacement-carte", "Carte", (
    <div className="border-b border-trait p-3"><CarteEmplacement rue={rue} vides={pts.vacance?.detail ? pts.vacance.detail.vides || [] : null} transactions={transactions} /></div>
  )) : null;
  // Les indicateurs sur 10 (24 nov. 2026, Jules), pas sur le lien public. La Commercialité prend la place du Signal de
  // vacance dans la rangée du haut, qui descend dans celle des indicateurs (même jour : « échange commercialité et vacance »).
  const avecIndicateurs = !!(rue?.adresse?.label && transactions);
  const q = useIndicateurs(avecIndicateurs ? rue.adresse.label : null, t);
  const liste = q.data?.indicateurs || [];
  const commercial = liste.find((x) => x.cle === "commercialite");
  // Le Loyer de la rue dans la tuile Commercialité (24 nov. 2026, Jules) ; le Signal de vacance s'élargit à sa place.
  const loyerRue = liste.find((x) => x.cle === "loyer") || null;
  const autres = liste.filter((x) => x.cle !== "commercialite" && x.cle !== "loyer");
  if (!avecIndicateurs) {
    return (
      <>
        {celCarte}
        {simple ? <div className={GRILLE[2]}>{pts.vacance && celVacance}{pts.enseignes && celEnseignes}</div> : <div className={GRILLE[3]}>{celRotation}{celVacance}{celEnseignes}</div>}
      </>
    );
  }
  const celCommercial = enveloppe("emplacement-commercialite", "Commercialité", commercial ? <TuileIndicateur x={commercial} dessous={loyerRue} etoiles /> : <TuileAttente q={q} nom="Commercialité · Loyer de la rue" />);
  const tuilesAutres = autres.length
    ? autres.map((x) => <React.Fragment key={x.cle}>{enveloppe(`emplacement-${x.cle}`, x.nom, x.cle === "transports" && x.lignes ? <TuileTransports x={x} /> : <TuileIndicateur x={x} />)}</React.Fragment>)
    : q.data ? [] : [<React.Fragment key="attente">{enveloppe("emplacement-indicateurs", "Indicateurs", <TuileAttente q={q} nom="Transports" />)}</React.Fragment>];
  // Le Signal de vacance prend toute la place que les autres indicateurs laissent dans la rangée (deux colonnes sur trois).
  const largeur = ["lg:col-span-3", "lg:col-span-2", ""][Math.min(2, tuilesAutres.length)];
  // Le projet (25 nov. 2026) : sans Rotation, les parties lues seulement, rangées deux par deux (trois sur une rangée) ;
  // une partie que le dossier n'a pas lue ne laisse pas de case vide.
  if (simple) {
    // `masque(id)` : une partie masquée pour le client ne compte pas dans la grille.
    const vue = (id) => !masque?.(id);
    const cellules = [
      vue("emplacement-commercialite") && celCommercial,
      pts.enseignes && vue("emplacement-enseignes") && celEnseignes,
      pts.vacance && vue("emplacement-vacance") && celVacance,
      ...(autres.length ? autres.filter((x) => vue(`emplacement-${x.cle}`)).map((x) => tuilesAutres[autres.indexOf(x)]) : tuilesAutres),
    ].filter(Boolean);
    return (
      <>
        {celCarte}
        <div className={cellules.length === 3 ? GRILLE[3] : GRILLE[2]}>{cellules.map((el, i) => <React.Fragment key={i}>{el}</React.Fragment>)}</div>
      </>
    );
  }
  return (
    <>
      {celCarte}
      <div className={GRILLE[3]}>{celRotation}{celCommercial}{celEnseignes}</div>
      <div className={`${GRILLE[3]} border-t border-trait`}><div className={`min-w-0 ${largeur}`}>{celVacance}</div>{tuilesAutres}</div>
    </>
  );
}

export function BlocVille({ pts }) {
  const c = pts.population?.detail;
  const rev = pts.revenu?.detail?.revenu;
  const v = rev ? Number(rev.valeur_euros_an) : null;
  const ch = pts.chomage?.detail?.chomage;
  const tx = ch ? Number(String(ch.taux_pct).replace(",", ".")) : null;
  return (
    <div className={GRILLE[3]}>
      <div className={CELLULE}>
        <Mesure p={pts.population}>{c?.surface_km2 && <p className="m-0 text-[12.5px] text-ardoise">{nombre(c.surface_km2)} km² · {nombre(c.densite_km2)} habitants / km²{c.departement ? ` · ${c.departement}` : ""}</p>}</Mesure>
      </div>
      <div className={CELLULE}>
        <Mesure p={pts.revenu} visuelEnBas>{Number.isFinite(v) && <Jauge min={10000} max={Math.max(40000, Math.ceil(v / 5000) * 5000 + 5000)} unite={(x) => `${nombre(Math.round(x / 1000))} k€`} zones={[{ de: 10000, a: 21000, statut: "a_voir" }, { de: 21000, a: 60000, statut: "ok" }]} marques={[{ valeur: v, texte: `${nombre(Math.round(v))} €`, statut: pts.revenu.statut }]} graduations={[10000, 21000, 30000, 40000]} />}</Mesure>
      </div>
      <div className={CELLULE}>
        <Mesure p={pts.chomage} visuelEnBas>{Number.isFinite(tx) && <Jauge min={0} max={Math.max(15, Math.ceil(tx) + 3)} unite={(x) => `${String(x).replace(".", ",")} %`} zones={[{ de: 0, a: 8, statut: "ok" }, { de: 8, a: 11, statut: "a_voir" }, { de: 11, a: 30, statut: "alerte" }]} marques={[{ valeur: tx, texte: `${String(ch.taux_pct).replace(".", ",")} %`, statut: pts.chomage.statut }]} graduations={[0, 8, 11, Math.max(15, Math.ceil(tx) + 3)]} />}</Mesure>
      </div>
    </div>
  );
}

const BLOCS = { locataire: BlocLocataire, loyer: BlocLoyer, prix: BlocPrix, emplacement: BlocEmplacement, ville: BlocVille };

export default function MarcheAffine({ dealId, index = 0, apercu = false }) {
  const queryClient = useQueryClient();
  const q = useOutilsDossier(dealId, index);
  const lancer = useMutation({
    mutationFn: (outils) => base44.request("POST", `/api/preanalyse/dossiers/${encodeURIComponent(dealId)}/lots/${index}/outils`, { body: outils ? { outils } : {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cleOutilsDossier(dealId, index) }),
    onError: (e) => toast.error(e?.data?.error || e?.message || "Les outils n'ont pas pu partir"),
  });
  const siren = useMutation({
    mutationFn: (valeur) => base44.request("POST", `/api/preanalyse/dossiers/${encodeURIComponent(dealId)}/lots/${index}/locataire-siren`, { body: { siren: valeur } }),
    onSuccess: (r) => { toast.success(r.siren ? "Société fixée : l'outil Locataire repart avec elle" : "Société retirée : l'outil cherche à nouveau"); queryClient.invalidateQueries({ queryKey: cleOutilsDossier(dealId, index) }); },
    onError: (e) => toast.error(e?.data?.error || e?.message || "La société n'a pas pu être fixée"),
  });
  const verifier = useMutation({
    mutationFn: ({ id, verifie }) => base44.request("POST", `/api/outils/lancements/${id}/verifier`, { body: { verifie } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: cleOutilsDossier(dealId, index) }),
  });
  // Un dossier créé avant les outils n'a jamais été lancé : la première ouverture le fait.
  const lanceUneFois = useRef(false);
  useEffect(() => {
    if (apercu || !q.data || lanceUneFois.current) return;
    if (q.data.outils.some((o) => o.lancement)) return;
    if (!q.data.entrees?.adresse && !q.data.entrees?.locataire) return;
    lanceUneFois.current = true;
    lancer.mutate(null);
  }, [q.data, apercu]);
  // L'onglet ouvert : ce qui est arrivé est vu, la pastille « nouveau » s'éteint.
  useEffect(() => { if (!apercu && q.data) marquerVu(dealId, q.data); }, [q.data, dealId, apercu]);

  if (q.isLoading) return <div className="flex items-center gap-2 py-8 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Chargement…</div>;
  if (q.isError) return <p className="py-8 text-[13.5px] text-alerte">{q.error?.message || "Les outils ne se lisent pas."}</p>;
  const { outils = [], entrees = {} } = q.data || {};

  return (
    <TooltipProvider delayDuration={100}>
    <div className="flex flex-col">
      {!entrees.adresse && !entrees.locataire && <p className="m-0 mb-6 text-[12.5px] text-brume">Ajoutez l'adresse ou le locataire dans la préanalyse : les outils partiront seuls.</p>}
      {/* Un bloc par outil : son nom en 20 px, puis une carte au seul bord `trait`, sans fond, ses parties séparées d'un filet. */}
      <div className="flex flex-col gap-8">
        {outils.map((o) => {
          const Bloc = BLOCS[o.cle];
          const l = o.lancement;
          const points = l?.resultat?.points || [];
          const pts = Object.fromEntries(points.map((p) => [p.cle, p]));
          return (
            <section key={o.cle} id={`outil-${o.cle}`} className="flex scroll-mt-6 flex-col gap-3">
              <Entete o={o} apercu={apercu} onRelancer={(c) => lancer.mutate(c)} onVerifier={(id, v) => verifier.mutate({ id, verifie: v })} relance={lancer.isPending} />
              {/* Les blocs sur du verre (12 nov. 2026, Jules : essayé sur le Loyer, puis « pareil dans les autres parties »). */}
              <div className={VERRE}>
                {points.length ? <Bloc pts={pts} rue={l.resultat.rue} onSiren={apercu ? null : (v) => siren.mutate(v)} transactions={o.cle === "emplacement" && entrees.adresse && !apercu ? { adresse: entrees.adresse, avecMurs: true } : null} /> : <p className="m-0 p-5 text-[13.5px] text-brume max-md:p-4">{l?.statut === "en_cours" ? "Lecture en cours ; les autres outils s'affichent déjà." : l?.statut === "echec" ? `Échec : ${l.erreur || "la lecture n'a pas abouti"}` : "Pas encore lancé."}</p>}
              </div>
            </section>
          );
        })}
      </div>
      {!apercu && <button type="button" onClick={() => lancer.mutate(null)} disabled={lancer.isPending} className="mt-6 inline-flex h-8 items-center gap-1.5 self-start rounded-full border border-trait px-3.5 text-[13px] text-craie hover:border-bord-vif hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
        {lancer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Tout relancer
      </button>}
    </div>
    </TooltipProvider>
  );
}
