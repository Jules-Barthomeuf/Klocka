import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Info, Loader2, RotateCw, Star } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Calendrier, Jauge } from "@/components/outils/visuels";
import { REPERES_VACANCE, SEUILS_VACANCE, SOURCE_REPERES } from "@/lib/vacance-reperes";
import { MOT, montants, sansCode, suiteCourte, teteEtSuite, teteProcedure } from "@/lib/marche-texte";
import CarteEmplacement from "@/components/marche/CarteEmplacement";
import GraphesSante from "@/components/outils/SanteLocataire";

// Depuis le 7 déc. 2026, l'onglet Marché de l'Analyse est dans MarcheAnalyse.jsx ; ici, les pièces communes et les blocs que
// la page du projet reprend (Emplacement, Ville).
//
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

export const sourceDe = (p) => (p?.source ? `Source : ${p.source}` : null);

/**
 * La source d'une partie, en bas à droite (12 nov. 2026, Jules : « un petit i », « au lieu de voir la page lue, Voir
 * source ») : « Voir source » ouvre ce que l'outil a lu (la page Equimmox photographiée à la lecture, le relevé des
 * ventes DVF comparées, la photo Street View lue par l'IA, la fiche publique de la société) ; le « i » dit d'où vient
 * le chiffre, au survol ou d'un tap (un tap ailleurs le referme).
 */
export function Source({ lien = null, texte = null, enBas = true }) {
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
export function Mesure({ p, chiffre, suite, sansLibelle = false, badge = null, lien, source, visuelEnBas = false, children }) {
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

export function Entete({ o, onRelancer, onVerifier, relance, apercu }) {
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

/**
 * Les indicateurs de l'Emplacement (24 nov. 2026, Jules : « sous les trois trucs sous la carte, les indicateurs :
 * Commercialité, et mets les autres aussi ») : chacun sa note sur 10, sa barre, sa phrase et sa source ; lus par le
 * serveur (server/outils/indicateurs.js) sur la lecture de la rue déjà faite. Un indicateur non lu le dit.
 */
export function useIndicateurs(adresse, vacance) {
  const v = vacance?.taux != null ? `&taux=${vacance.taux}&vacants=${vacance.vacants ?? ""}&tranches=${vacance.tranches ?? ""}` : "";
  return useQuery({
    queryKey: ["emplacement-indicateurs", adresse, vacance?.taux ?? null],
    queryFn: () => base44.request("GET", `/api/emplacement/indicateurs?adresse=${encodeURIComponent(adresse)}${v}`),
    enabled: !!adresse,
    staleTime: 10 * 60_000,
  });
}

/**
 * Cinq étoiles, les demies comprises (25 nov. 2026, Jules : « Commercialité, plus de notes mais des étoiles sur 5 ») : la
 * note sur 10 du serveur, ramenée à la demi-étoile près.
 */
export function EtoilesSur5({ note }) {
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

const virgule1 = (n) => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/**
 * Pure : la phrase de l'Emplacement, tirée des chiffres lus (29 déc. 2026, Jules, après /avis-produit : « une conclusion
 * en une phrase, puis les preuves »). Pas une note de l'IA (supprimée le 12 nov.) : des seuils écrits, les mêmes que
 * ceux de la vacance (10 et 20 %). `vacance` et `enseignes` en %, `arrets` : les arrêts à 300 m, `commercialite` : la
 * note sur 10. Un chiffre absent ne compte pas ; aucun chiffre : pas de phrase.
 */
export function verdictEmplacement({ vacance = null, enseignes = null, arrets = null, commercialite = null }) {
  const lus = [];
  if (vacance != null) lus.push(vacance < 10 ? [1, "peu de locaux vides"] : vacance < 20 ? [0, null] : [-1, "beaucoup de locaux vides"]);
  if (enseignes != null) lus.push(enseignes >= 20 ? [1, "des enseignes nationales"] : enseignes >= 8 ? [0, null] : [-1, "peu d'enseignes nationales"]);
  if (arrets != null) lus.push(arrets >= 3 ? [1, "bien desservi"] : arrets >= 1 ? [0, null] : [-1, "aucun transport à 300 m"]);
  if (commercialite != null) lus.push(commercialite >= 7 ? [1, "une rue très commerçante"] : commercialite >= 4 ? [0, null] : [-1, "une rue peu commerçante"]);
  if (!lus.length) return null;
  const moyenne = lus.reduce((t, [n]) => t + n, 0) / lus.length;
  const pour = lus.filter(([n]) => n > 0).map(([, m]) => m);
  const contre = lus.filter(([n]) => n < 0).map(([, m]) => m);
  const liste = (l) => l.join(", ");
  if (moyenne >= 0.5) return `Emplacement solide${pour.length ? ` : ${liste(pour)}` : ""}.`;
  if (moyenne >= -0.25) {
    if (pour.length && contre.length) return `Emplacement correct : ${liste(pour)}, mais ${liste(contre)}.`;
    return `Emplacement correct${contre.length ? ` : ${liste(contre)}` : pour.length ? ` : ${liste(pour)}` : ", dans la moyenne"}.`;
  }
  return `Emplacement à regarder de près${contre.length ? ` : ${liste(contre)}` : ""}.`;
}

/** Un chiffre de tête de l'Emplacement ; s'il ouvre un onglet de la carte, c'est un bouton. */
function ChiffreEmplacement({ mot, valeur, sous, alerte = false, actif = false, onClick = null, titre = null }) {
  const contenu = (
    <>
      <span className="block truncate text-[13px] leading-5 text-ardoise">{mot}</span>
      <span className={`mt-0.5 block whitespace-nowrap font-titre text-[26px] leading-[32px] tracking-[-0.025em] tabular-nums max-md:text-[20px] max-md:leading-[26px] ${alerte ? "text-alerte" : "text-encre"}`}>{valeur}</span>
      {sous && <span className="mt-0.5 block truncate text-[12.5px] leading-[18px] text-ardoise">{sous}</span>}
    </>
  );
  const classe = "k-kpi-carte min-w-0 rounded-[14px] px-4 pb-3 pt-2.5 text-left max-md:px-3";
  if (!onClick) return <div className={classe} title={titre || undefined}>{contenu}</div>;
  return (
    <button type="button" onClick={onClick} aria-pressed={actif} title={actif ? "Montré sur la carte" : "Montrer sur la carte"} className={classe}
      style={actif ? { background: "rgb(var(--k-encre-rgb) / 0.08)", boxShadow: "inset 0 0 0 1px rgb(var(--k-encre-rgb) / 0.18)" } : undefined}>
      {contenu}
    </button>
  );
}

// Exporté pour la page projet, qui reprend l'Emplacement du dossier (13 nov. 2026, Jules).
// Redessiné le 29 déc. 2026 (Jules, après /avis-produit : « vas-y ») : la question du client est « est-ce un bon
// emplacement ? ». En tête, la phrase qui y répond ; dessous, ses trois preuves (locaux vides, enseignes nationales,
// transports), les deux dernières ouvrant leur onglet de la carte ; puis la carte. Plus de tuiles sous la carte : les
// enseignes et les transports y étaient en double (onglet et tuile), le loyer de la rue est déjà dans la carte
// Commercial, la Commercialité se fond dans la phrase, les moyennes françaises de la vacance tiennent en un repère.
// `partie(id, titre, element)` : enveloppe chaque partie dans le bloc masquable de l'éditeur. `rendreVerdict(texte)` :
// la page projet y met sa valeur modifiable au clic.
export function BlocEmplacement({ pts, rue, partie = null, transactions = null, rendreVerdict = (texte) => texte }) {
  const enveloppe = (id, titre, el) => (partie ? partie(id, titre, el) : el);
  const [onglet, setOnglet] = useState(transactions?.adresse ? "transactions" : "transports");
  const t = pts.vacance?.detail?.taux;
  const taux = t?.taux != null && Number.isFinite(Number(t.taux)) ? Number(t.taux) : null;
  const part = rue?.rue?.part_enseignes_pct ?? null;
  const noms = rue?.rue?.noms_enseignes || [];
  // Les indicateurs (transports comptés, Commercialité), pas sur le lien public qui n'interroge pas le serveur.
  const q = useIndicateurs(rue?.adresse?.label && transactions ? rue.adresse.label : null, t);
  const liste = q.data?.indicateurs || [];
  const commercial = liste.find((x) => x.cle === "commercialite")?.note ?? null;
  const lignesTr = (liste.find((x) => x.cle === "transports")?.lignes || []).filter((l) => l.cle !== "parking");
  const arrets = lignesTr.length && lignesTr.every((l) => l.nombre != null) ? lignesTr.reduce((n, l) => n + l.nombre, 0)
    : Array.isArray(rue?.transports?.arrets) ? rue.transports.arrets.length : null;
  const genres = lignesTr.length ? lignesTr.filter((l) => l.nombre > 0).map((l) => l.nom) : rue?.transports?.genres || [];
  const repere = REPERES_VACANCE.find((r) => r.reference);

  const verdict = verdictEmplacement({ vacance: taux, enseignes: part, arrets, commercialite: commercial });
  const chiffres = [
    taux != null && { cle: "vacance", mot: "Locaux vides", valeur: `${virgule1(taux)} %`, alerte: taux >= SEUILS_VACANCE.trop,
      sous: `France : ${virgule1(repere.taux)} % en centre-ville`, titre: SOURCE_REPERES },
    part != null && { cle: "enseignes", mot: "Enseignes nationales", valeur: `${virgule1(part)} %`,
      sous: noms.length ? `${noms.slice(0, 2).join(", ")}${noms.length > 2 ? ` et ${noms.length - 2} autre${noms.length - 2 > 1 ? "s" : ""}` : ""}` : "des commerces ouverts", onglet: "enseignes" },
    arrets != null && { cle: "transports", mot: "Transports à 300 m", valeur: `${arrets} arrêt${arrets > 1 ? "s" : ""}`,
      sous: genres.length ? genres.join(" · ") : "aucun arrêt", onglet: "transports" },
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      {verdict && enveloppe("emplacement-verdict", "Phrase de l'emplacement", (
        <p className="m-0 text-[17px] leading-6 text-encre [text-wrap:pretty]">{rendreVerdict(verdict)}</p>
      ))}
      {chiffres.length > 0 && enveloppe("emplacement-chiffres", "Chiffres de l'emplacement", (
        <div className="grid grid-cols-3 gap-2 max-md:gap-1.5" style={{ gridTemplateColumns: `repeat(${chiffres.length}, minmax(0, 1fr))` }}>
          {chiffres.map((x) => (
            <ChiffreEmplacement key={x.cle} mot={x.mot} valeur={x.valeur} sous={x.sous} alerte={x.alerte} titre={x.titre}
              actif={!!x.onglet && onglet === x.onglet} onClick={x.onglet && rue?.adresse ? () => setOnglet(x.onglet) : null} />
          ))}
        </div>
      ))}
      {rue?.adresse && enveloppe("emplacement-carte", "Carte", (
        <CarteEmplacement rue={rue} vides={pts.vacance?.detail ? pts.vacance.detail.vides || [] : null} transactions={transactions}
          onglet={onglet} onOnglet={setOnglet} />
      ))}
    </div>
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
