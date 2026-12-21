import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { montant } from "../../../server/montants.js";

// Le tableau du Suivi des transactions (9 déc. 2026). Six designs essayés le même jour ; Jules a pris « C · Couleurs » :
// chaque étape a sa teinte de statut, et la carte une jauge du temps passé dans l'étape. Les autres sont retirés. Même jour
// (Jules) : plus de pastille autour des titres, titres en `encre`, un filet vertical `trait` entre les colonnes. Puis six
// cartes essayées sur une planche ; Jules a pris la 4, « Avancement » : client et bien (plus d'honoraires sur la carte, même
// jour, Jules : « enlève le chiffre de droite » ; le total reste en tête de colonne), dessous le nom du dossier de la
// plateforme (même jour, Jules : « Paul Test, MACSF - Lorient »), l'adresse à défaut, une
// frise des cinq étapes où le deal est placé, l'étape et sa durée, les initiales de qui suit. La jauge de pied est retirée.
// Même jour (Jules : « on doit pouvoir drag une card entre les colonnes et créer une card ; on va tout piloter ici ») : un
// clic ouvre la fiche de la transaction dans le Suivi (plus le CRM), un « + » sous chaque colonne en crée une.

// Plus de 30 jours dans la même étape : `ambre` ; plus de 60 : `alerte`. La Finalisée n'alerte pas.
const SEUIL_ATTENTION = 30;
const SEUIL_ALERTE = 60;

const euros = (n) => montant(n) || "0 €";
export const joursDepuis = (d) => (d ? Math.max(0, Math.round((Date.now() - new Date(`${d}T12:00:00`).getTime()) / 86400000)) : null);
export const duree = (j) => (j == null ? null : j === 0 ? "aujourd'hui" : j < 60 ? `${j} j` : `${Math.round(j / 30)} mois`);
const initiales = (nom) => nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
export const ton = (j, finie) => (finie || j == null ? "text-brume" : j > SEUIL_ALERTE ? "text-alerte" : j > SEUIL_ATTENTION ? "text-ambre" : "text-brume");
const depuisLe = (c) => `Dans cette étape depuis le ${new Date(`${c.depuis}T12:00:00`).toLocaleDateString("fr-FR")}`;
const AIDE_CLIENT = "Lu dans le nom de la transaction : le champ Clients est vide dans le CRM";

// La frise de la carte : les cinq étapes d'une vente, et leur mot court.
export const ORDRE = ["LOI_EN_COURS", "OFFRE_ACCEPTEE", "FINANCEMENT_OK", "COMPROMIS", "FINALISEE"];
export const MOTS = { LOI_EN_COURS: "LOI", OFFRE_ACCEPTEE: "Offre", FINANCEMENT_OK: "Financement", COMPROMIS: "Compromis", FINALISEE: "Acte" };

// Les teintes de statut des jetons, une par étape (classes écrites en entier pour Tailwind).
const TEINTES = {
  sans: { point: "bg-statut-gris" },
  LOI_EN_COURS: { point: "bg-statut-lavande" },
  OFFRE_ACCEPTEE: { point: "bg-statut-bleu" },
  FINANCEMENT_OK: { point: "bg-statut-turquoise" },
  COMPROMIS: { point: "bg-statut-ambre" },
  FINALISEE: { point: "bg-statut-menthe" },
};

/** Ce qui rend une carte glissable (changer d'étape) et cliquable (ouvrir sa fiche). Un simple bloc, pas un lien : le
 * navigateur glisse alors la carte et non une adresse. */
function Glissable({ c, onGlisser, onOuvrir, className, children }) {
  return (
    <div role="button" tabIndex={0} draggable title="Ouvrir · glisser pour changer d'étape"
      onClick={() => onOuvrir(c)} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(c); }}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", `${c.objet}:${c.id}`); e.dataTransfer.effectAllowed = "move"; onGlisser(c); }}
      onDragEnd={() => onGlisser(null)}
      className={`block cursor-grab select-none text-encre outline-none focus-visible:ring-2 focus-visible:ring-menthe/50 active:cursor-grabbing ${className}`}>
      {children}
    </div>
  );
}

export function Suiveurs({ noms, taille = "h-6 w-6 text-[10px]" }) {
  return (
    <span className="flex -space-x-1.5">
      {noms.map((p) => <span key={p} title={p} className={`grid place-items-center rounded-full bg-surface-pleine text-craie ring-2 ring-fond ${taille}`}>{initiales(p)}</span>)}
    </span>
  );
}

const Vide = () => <p className="m-0 px-2.5 py-4 text-[12.5px] text-brume">Rien à cette étape.</p>;

/** La poubelle d'une carte : au survol, en haut à droite ; « Supprimer ? » Oui / Non, sans ouvrir la fiche. `ligne` : celle
 * d'une ligne du tableau, à droite du nom du client (21 déc. 2026, Jules : « on doit pouvoir supprimer des transactions »). */
export function PoubelleCarte({ onSupprimer, ligne = false }) {
  const [demande, setDemande] = useState(false);
  const [attente, setAttente] = useState(false);
  const stop = (e) => { e.stopPropagation(); };
  if (!demande) return <button type="button" onClick={(e) => { stop(e); setDemande(true); }} onKeyDown={stop} aria-label="Supprimer la transaction" title="Supprimer la transaction" className={`${ligne ? "ml-auto flex-none" : "absolute right-2.5 top-2.5"} grid h-7 w-7 place-items-center rounded-full text-brume opacity-0 transition-opacity hover:bg-encre/[0.06] hover:text-alerte focus-visible:opacity-100 group-hover/deal:opacity-100 max-md:opacity-100`} style={{ background: "transparent" }}><Trash2 className="h-3.5 w-3.5" /></button>;
  return (
    <span onClick={stop} onKeyDown={stop} className={`${ligne ? "absolute left-0 top-1/2 -translate-y-1/2 whitespace-nowrap" : "absolute inset-x-2 top-2 justify-end"} z-10 flex items-center gap-1.5 rounded-full bg-panel-solid px-2 py-1 text-[12.5px]`}>
      <span className="text-alerte">Supprimer ?</span>
      <button type="button" disabled={attente} onClick={async () => { setAttente(true); try { await onSupprimer(); } catch { setAttente(false); setDemande(false); } }} className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-alerte hover:bg-alerte/25 disabled:opacity-40">Oui</button>
      <button type="button" onClick={() => setDemande(false)} className="rounded-full px-2.5 py-0.5 text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
    </span>
  );
}

const dateCourte = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "");
export const MOT_BALLE = { nous: "Balle chez nous", eux: "Balle chez eux" };

/** Le responsable, qui a la balle et la prochaine date d'un deal en cours (20 déc. 2026). */
export function Suite({ c }) {
  const p = c.priorite;
  const leader = String((c.suivi_par || [])[0] || "").trim().split(/\s+/)[0];
  const date = p.prochaine?.echeance;
  return (
    <div className="mt-2 flex items-center gap-1.5 text-[12.5px]" title={p.raison}>
      <span className="min-w-0 truncate text-ardoise">
        {leader || "Sans responsable"}<span className="text-brume"> · </span>
        <span className={p.balle ? "text-encre" : "text-brume"}>{p.balle ? MOT_BALLE[p.balle] : "Rien de prévu"}</span>
      </span>
      {date && <span className={`ml-auto flex-none tabular-nums ${p.prochaine.retard > 0 ? "text-alerte" : "text-ardoise"}`}>{dateCourte(date)}</span>}
    </div>
  );
}

// `compact` (le Dashboard, 12 déc. 2026, Jules : « deux cartes au maximum sur la colonne, et ensuite on peut scroller dedans ;
// ça évite que le kanban soit énorme en hauteur ») : les colonnes se partagent la largeur, chacune montre deux cartes et
// défile au-delà ; ni glisser ni « Nouvelle ».
function VarianteC({ colonnes, cartesDe, parColonne, survol, zone, onGlisser, onOuvrir, onNouvelle, onSupprimer = null, compact = false, entier = false }) {
  return (
    <div className={compact ? "mt-3 overflow-x-auto pb-2" : "-mx-5 mt-5 overflow-x-auto px-5 pb-6 md:-mx-10 md:px-10"}>
      <div className={`flex items-stretch ${compact ? "min-w-full" : "min-w-max"}`}>
        {colonnes.map((col, i) => {
          const l = cartesDe(col.cle);
          const T = TEINTES[col.cle] || TEINTES.sans;
          const finie = col.cle === "FINALISEE";
          // Une étape vide se replie en bande étroite sur le Dashboard (18 déc. 2026, Jules) : son nom et son 0, sans « Rien à
          // cette étape. », pour laisser la place aux étapes qui ont des deals.
          const replie = compact && !entier && !l.length;
          return (
            <section key={col.cle} aria-label={col.titre} {...zone(col.cle)}
              className={`flex flex-col px-4 transition-colors ${replie ? "w-[170px] flex-none" : compact ? "min-w-[200px] flex-1 basis-0" : "w-[306px] flex-none"} ${i ? "border-l border-trait" : "pl-0"} ${survol === col.cle ? "bg-menthe/[0.06]" : ""}`}>
              {compact ? (
                // Le Dashboard (13 déc. 2026, Jules : « enlève "Les deals", mets LOI en cours, Offre acceptée… en plus gros, de la
                // même police ») : l'étape au corps des titres de section, le montant dessous.
                <div className="mb-3 flex flex-col gap-0.5 py-1">
                  <h3 className="k-section-titre flex min-w-0 items-baseline gap-2 whitespace-nowrap"><span className="truncate">{col.titre}</span><span className="tabular-nums text-brume">{l.length}</span></h3>
                  <span className="whitespace-nowrap text-[13px] tabular-nums text-ardoise">{euros(parColonne[col.cle]?.honoraires)}</span>
                </div>
              ) : (
                <div className="mb-3 flex items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 items-center gap-2 text-[14px] text-encre"><span className={`h-2 w-2 flex-none rounded-full ${T.point}`} /><span>{col.titre}</span><span className="tabular-nums text-brume">{l.length}</span></span>
                  <span className="flex-none whitespace-nowrap text-[13.5px] tabular-nums text-encre">{euros(parColonne[col.cle]?.honoraires)}</span>
                </div>
              )}
              {!replie && <div className={`flex min-h-[80px] flex-col gap-2.5 ${compact && !entier ? "max-h-[372px] overflow-y-auto overscroll-contain pr-1" : ""}`}>
                {l.map((c) => {
                  const j = joursDepuis(c.depuis);
                  const rang = ORDRE.indexOf(c.statut);
                  return (
                    <Glissable key={`${c.objet}:${c.id}`} c={c} onGlisser={onGlisser} onOuvrir={onOuvrir} className="group/deal relative rounded-[18px] bg-carte px-4 py-3.5 transition-colors hover:bg-carte-survol">
                      {/* La poubelle du survol (18 déc. 2026, Jules : « supprimer les transactions qu'on veut, très facilement »). */}
                      {onSupprimer && <PoubelleCarte onSupprimer={() => onSupprimer(c)} />}
                      <div className="min-w-0">
                        <div className="truncate pr-6 text-[15px]" title={c.client_du_nom ? AIDE_CLIENT : undefined}>{c.clients || "Client à préciser"}</div>
                        {c.doublon && <div className="truncate text-[12px] text-ambre" title={`Même client que « ${c.doublon} », sans statut : sans doute un doublon dans Twenty`}>Doublon ? · comme {c.doublon}</div>}
                        <div className="truncate text-[12.5px] text-ardoise" title={c.dossier ? `Dossier de la plateforme · ${c.bien || ""}` : "Pas de dossier trouvé à cette adresse dans la plateforme"}>{c.dossier || c.bien || c.nom}</div>
                      </div>
                      <div className="mt-3.5 flex items-center" aria-label={rang >= 0 ? `Étape ${rang + 1} sur ${ORDRE.length}` : "Sans statut"}>
                        {ORDRE.map((e, k) => (
                          <React.Fragment key={e}>
                            {k > 0 && <span className={`h-[2px] flex-1 ${k <= rang ? "bg-menthe" : "bg-encre/[0.10]"}`} />}
                            <span title={MOTS[e]} className={`h-2.5 w-2.5 flex-none rounded-full ${k < rang ? "bg-menthe" : k === rang ? "bg-menthe ring-4 ring-menthe/25" : "bg-encre/[0.14]"}`} />
                          </React.Fragment>
                        ))}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="min-w-0 truncate text-ardoise">
                          {MOTS[c.statut] || "Sans statut"}
                          {j != null && <> · <span className={ton(j, finie)} title={depuisLe(c)}>depuis {duree(j)}</span></>}
                        </span>
                        <Suiveurs noms={c.suivi_par} taille="h-5 w-5 text-[9px]" />
                      </div>
                      {/* Trois choses de plus (20 déc. 2026, Jules) : le responsable, qui a la balle, la prochaine date (rouge
                          passée), tirées des promesses du deal (server/promesses-calcul.js). */}
                      {c.priorite && <Suite c={c} />}
                      {/* Ce qui menace le deal (12 déc. 2026, server/suivi-deals.js) : la plus grave, le reste au survol. */}
                      {c.deal?.alertes?.length > 0 && (
                        <div className="mt-2.5 flex items-center gap-1.5 border-t border-trait pt-2 text-[12.5px]" title={c.deal.alertes.map((a) => a.texte).join("\n")}>
                          <span className={`h-1.5 w-1.5 flex-none rounded-full ${c.deal.alertes[0].niveau === "alerte" ? "bg-alerte" : "bg-ambre"}`} />
                          <span className={`min-w-0 truncate ${c.deal.alertes[0].niveau === "alerte" ? "text-alerte" : "text-ardoise"}`}>{c.deal.alertes[0].texte}</span>
                          {c.deal.alertes.length > 1 && <span className="flex-none text-brume">+{c.deal.alertes.length - 1}</span>}
                        </div>
                      )}
                    </Glissable>
                  );
                })}
                {!l.length && <Vide />}
                {col.cle !== "sans" && !compact && (
                  <button type="button" onClick={() => onNouvelle(col.cle)}
                    className="flex h-10 items-center gap-1.5 rounded-[14px] px-3 text-[13.5px] text-brume transition-colors hover:bg-encre/[0.05] hover:text-encre">
                    <Plus className="h-4 w-4" />Nouvelle
                  </button>
                )}
              </div>}
            </section>
          );
        })}
      </div>
    </div>
  );
}


// La vue en tableau (16 déc. 2026, Jules : « dans le dashboard, mets les transactions dans un tableau avec un toggle
// simple ») : une ligne par deal, rangées par étape (la plus avancée d'abord) puis par ancienneté dans l'étape ; un clic
// ouvre la fiche, comme une carte du kanban.
// Le dessin des tableaux de l'Analyse en « Cartes » (16 déc. 2026, Jules, capture du Détail du bail) : chaque ligne sur une
// carte grise sans bord, rayon 16, un trait d'état devant le premier mot (ici la teinte de l'étape), en-têtes en 15 px.
// À surveiller plus large, le texte entier sur plusieurs lignes et chaque alerte la sienne (16 déc. 2026, Jules : « on doit
// toujours voir le texte entier »).
const GRILLE = "minmax(160px,1fr) minmax(180px,1.2fr) 150px 90px 110px 110px 84px minmax(320px,2.2fr) 56px";
// Même jour (Jules : « mets aussi les transactions 2026 et 2027 qui sont dans le CRM ») : toutes, arrêtées et sans statut
// comprises, avec leur année et un filtre par année.
const ARRETS_MOTS = { AVORTEE: "Avortée", OFFRE_REFUSEE: "Offre refusée", FINANCEMENT_OUT: "Financement refusé", PREEMPTION: "Préemption" };
const POIDS = { COMPROMIS: 0, FINANCEMENT_OK: 1, OFFRE_ACCEPTEE: 2, LOI_EN_COURS: 3, FINALISEE: 4 };
export const poidsDe = (c) => POIDS[c.statut] ?? (ARRETS_MOTS[c.statut] ? 5 : 6);
export const etapeDe = (c) => MOTS[c.statut] || ARRETS_MOTS[c.statut] || "Sans statut";
export const pointDe = (c) => (TEINTES[c.statut] ? TEINTES[c.statut].point : ARRETS_MOTS[c.statut] ? "bg-statut-corail" : TEINTES.sans.point);
// Les années des transactions, pour le choix posé sur la ligne de Kanban / Tableau du Dashboard (16 déc. 2026, Jules).
// L'état d'une transaction, pour le menu En cours / Finalisées / Abandonnées (16 déc. 2026, Jules : « transaction en
// cours, c'est ce qu'on voit directement ; on peut voir transaction abandonnée ») ; sans statut compte en cours.
export const ETATS_TRANSACTION = [["en_cours", "En cours"], ["finalisees", "Finalisées"], ["abandonnees", "Abandonnées"]];
export const etatTransaction = (c) => (c.statut === "FINALISEE" ? "finalisees" : ARRETS_MOTS[c.statut] ? "abandonnees" : "en_cours");
export const anneesDe = (cartes) => [...new Set(cartes.map((c) => c.annee).filter(Boolean))].sort();
// Des choix simples, sans capsule autour (16 déc. 2026, Jules : « j'ai pas envie qu'il y ait un truc qui les entoure ») :
// chaque choix est une pastille comme « Grand écran » (même police, même forme), l'actif plus soutenu.
export function ChoixSimple({ choix, valeur, onChoisir, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-none items-center gap-1.5">
      {choix.map(([v, mot]) => (
        <button key={mot} type="button" aria-pressed={valeur === v} onClick={() => onChoisir(v)}
          className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
      ))}
    </div>
  );
}
// `annee` : l'année choisie hors du tableau (le Dashboard la pose sur la ligne de Kanban / Tableau) ; sans elle, le tableau
// garde son propre choix au-dessus des lignes.
// Une ligne au repos, tout au survol de la ligne, comme les Notes de l'Analyse (16 déc. 2026, Jules) : la hauteur glisse
// en 650 ms, la souris qui passe n'ouvre rien (120 ms).
function UneLigne({ ouvert, className = "", children }) {
  const ref = React.useRef(null);
  const [plein, setPlein] = React.useState(null);
  React.useLayoutEffect(() => {
    const h = ref.current?.scrollHeight || null;
    if (h !== plein) setPlein(h);
  });
  return (
    <div ref={ref} className={`overflow-hidden ${className}`}
      style={{ maxHeight: ouvert ? (plein || 400) : 20, transition: "max-height 650ms cubic-bezier(0.45, 0, 0.25, 1)" }}>
      {children}
    </div>
  );
}

export function ListeTransactions({ cartes, onOuvrir, entier = false, annee: anneeDehors, etat = null, ouvert = null, onSupprimer = null }) {
  const [anneeIci, setAnnee] = React.useState(null);
  const dehors = anneeDehors !== undefined;
  const annee = dehors ? anneeDehors : anneeIci;
  const [survol, setSurvol] = React.useState(null);
  const minuterie = React.useRef(null);
  React.useEffect(() => () => clearTimeout(minuterie.current), []);
  const entrer = (k) => { clearTimeout(minuterie.current); minuterie.current = setTimeout(() => setSurvol(k), 120); };
  const sortir = () => { clearTimeout(minuterie.current); setSurvol(null); };
  const annees = anneesDe(cartes);
  const lignes = cartes.filter((c) => (!annee || c.annee === annee) && (!etat || etatTransaction(c) === etat))
    // Les plus récentes d'abord (16 déc. 2026, Jules) : par date de création, sinon d'entrée dans l'étape.
    .sort((a, b) => String(b.cree_le || b.depuis || "").localeCompare(String(a.cree_le || a.depuis || "")));
  const choix = [[null, "Toutes"], ...annees.map((y) => [y, String(y)])];
  return (
    <div className={dehors ? "" : "mt-3"}>
      {!dehors && <div className="mb-2"><ChoixSimple label="Année des transactions" choix={choix} valeur={annee} onChoisir={setAnnee} /></div>}
      {!lignes.length ? <Vide /> : (
    <div className={`overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${entier ? "" : "max-h-[520px] overflow-y-auto overscroll-contain"}`}>
      <div style={{ minWidth: 1520 }}>
        <div className="grid items-center gap-5 py-2.5 pl-3 text-[15px] text-ardoise" style={{ gridTemplateColumns: GRILLE }}>
          <span className="pl-[18px]">Client</span><span>Dossier</span><span>Étape</span><span>Depuis</span>
          <span className="text-right">Prix</span><span className="text-right">Honoraires</span><span>Suivi par</span><span>À surveiller</span><span>Année</span>
        </div>
        {lignes.map((c) => {
          const j = joursDepuis(c.depuis);
          const finie = poidsDe(c) >= 4;
          return (
            <div key={`${c.objet}:${c.id}`} role="button" tabIndex={0} onClick={() => onOuvrir(c)} onMouseEnter={() => entrer(`${c.objet}:${c.id}`)} onMouseLeave={sortir} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(c); }}
              className={`group/deal mt-2 grid cursor-pointer items-start gap-5 rounded-[16px] ${ouvert === `${c.objet}:${c.id}` ? "bg-ligne-survol" : "bg-ligne"} py-[15px] pl-3 pr-3 text-[15px] leading-[22px] text-encre outline-none transition-colors hover:bg-ligne-survol focus-visible:bg-encre/[0.06]`}
              style={{ gridTemplateColumns: GRILLE }}>
              <span className="relative flex min-w-0 items-center gap-2.5">
                <span aria-hidden className={`h-5 w-[3px] flex-none rounded-full ${pointDe(c)}`} />
                <span className="min-w-0 truncate" title={c.client_du_nom ? AIDE_CLIENT : c.clients || undefined}>{c.clients || "Client à préciser"}</span>
                {onSupprimer && <PoubelleCarte ligne onSupprimer={() => onSupprimer(c)} />}
              </span>
              <span className="min-w-0 truncate text-ardoise" title={c.dossier || c.bien || c.nom}>{c.dossier || c.bien || c.nom}</span>
              <span className="truncate">{etapeDe(c)}</span>
              <span className={`whitespace-nowrap tabular-nums ${ton(j, finie)}`} title={c.depuis ? depuisLe(c) : undefined}>{duree(j)}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{c.prix ? montant(c.prix) : ""}</span>
              <span className="whitespace-nowrap text-right tabular-nums">{c.honoraires ? euros(c.honoraires) : ""}</span>
              <Suiveurs noms={c.suivi_par} taille="h-6 w-6 text-[10px]" />
              <UneLigne ouvert={survol === `${c.objet}:${c.id}`} className="flex min-w-0 flex-col gap-1 text-[14px] leading-[20px]">
                {(c.deal?.alertes || []).map((x, k) => <span key={k} className={`break-words ${x.niveau === "alerte" ? "text-alerte" : "text-ambre"}`}>{x.texte}</span>)}
              </UneLigne>
              <span className="tabular-nums text-ardoise">{c.annee}</span>
            </div>
          );
        })}
      </div>
    </div>
      )}
    </div>
  );
}

/** Ce qui menace le deal, en une ligne. */
export function Alerte({ c }) {
  const a = c.deal?.alertes?.[0];
  if (!a) return null;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px]" title={c.deal.alertes.map((x) => x.texte).join("\n")}>
      <span className={`h-1.5 w-1.5 flex-none rounded-full ${a.niveau === "alerte" ? "bg-alerte" : "bg-ambre"}`} />
      <span className={`min-w-0 truncate ${a.niveau === "alerte" ? "text-alerte" : "text-ardoise"}`}>{a.texte}</span>
      {c.deal.alertes.length > 1 && <span className="flex-none text-brume">+{c.deal.alertes.length - 1}</span>}
    </span>
  );
}

export const nomDe = (c) => c.clients || "Client à préciser";
export const dossierDe = (c) => c.dossier || c.bien || c.nom;

/**
 * Les lignes par étape (17 déc. 2026, Jules : « explore différents layouts ; peut-être un truc en lignes », planche
 * /PlancheTransactions, version A, mise directement dans le Dashboard) : une section par étape (titre, nombre, honoraires),
 * une ligne par deal : client, dossier, depuis, prix, qui suit, ce qui le menace.
 */
const GRILLE_A = "minmax(170px,1.1fr) minmax(170px,1.3fr) 90px 110px 70px minmax(200px,1.6fr)";
export function LigneDeal({ c, avecEtape = false, onOuvrir }) {
  const j = joursDepuis(c.depuis);
  return (
    <div role="button" tabIndex={0} onClick={() => onOuvrir(c)} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(c); }}
      className="grid cursor-pointer items-center gap-4 rounded-[14px] bg-ligne px-3 py-2.5 text-[14.5px] text-encre outline-none transition-colors hover:bg-ligne-survol focus-visible:bg-encre/[0.06]" style={{ gridTemplateColumns: GRILLE_A }}>
      <span className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className={`h-5 w-[3px] flex-none rounded-full ${pointDe(c)}`} />
        <span className="min-w-0 truncate">{nomDe(c)}</span>
      </span>
      <span className="min-w-0 truncate text-ardoise">{avecEtape ? `${etapeDe(c)} · ${dossierDe(c)}` : dossierDe(c)}</span>
      <span className={`whitespace-nowrap tabular-nums ${ton(j, poidsDe(c) >= 4)}`}>{duree(j) || ""}</span>
      <span className="whitespace-nowrap text-right tabular-nums">{c.prix ? montant(c.prix) : ""}</span>
      <Suiveurs noms={c.suivi_par} taille="h-6 w-6 text-[10px]" />
      <span className="min-w-0"><Alerte c={c} /></span>
    </div>
  );
}
export function EnTeteLignes() {
  return (
    <div className="grid items-center gap-4 px-3 pb-1 text-[13px] text-ardoise" style={{ gridTemplateColumns: GRILLE_A }}>
      <span className="pl-[13px]">Client</span><span>Dossier</span><span>Depuis</span><span className="text-right">Prix</span><span>Suivi</span><span>À surveiller</span>
    </div>
  );
}
export function LignesParEtape({ cartes, etapes, onOuvrir }) {
  return (
    <div className="flex flex-col gap-7">
      <EnTeteLignes />
      {etapes.map((e) => {
        const l = cartes.filter((c) => (c.statut || "sans") === e.cle);
        if (!l.length) return null;
        const h = l.reduce((t, c) => t + (Number(c.honoraires) || 0), 0);
        return (
          <section key={e.cle} className="flex flex-col gap-1.5">
            <h3 className="m-0 flex items-baseline justify-between gap-3 px-1 text-[15px] font-normal text-encre">
              <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${pointDe({ statut: e.cle })}`} />{e.titre}<span className="tabular-nums text-brume">{l.length}</span></span>
              <span className="text-[13px] tabular-nums text-ardoise">{h ? euros(h) : ""}</span>
            </h3>
            {l.map((c) => <LigneDeal key={`${c.objet}:${c.id}`} c={c} onOuvrir={onOuvrir} />)}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Les couloirs (17 déc. 2026, Jules : « je veux le truc couloir dans le Kanban », planche /PlancheTransactions, version C) :
 * une rangée par étape, ses cartes côte à côte qu'on fait défiler de gauche à droite ; un clic ouvre la fiche du deal.
 */
export function Couloirs({ cartes, etapes, onOuvrir }) {
  return (
    <div className="flex flex-col gap-6">
      {etapes.map((e) => {
        const l = cartes.filter((c) => (c.statut || "sans") === e.cle);
        if (!l.length) return null;
        return (
          <section key={e.cle} className="flex flex-col gap-2">
            <h3 className="m-0 flex items-center gap-2 px-1 text-[15px] font-normal text-encre"><span className={`h-2 w-2 rounded-full ${pointDe({ statut: e.cle })}`} />{e.titre}<span className="tabular-nums text-brume">{l.length}</span></h3>
            <div className="flex gap-2.5 overflow-x-auto pb-2 [scrollbar-width:thin]">
              {l.map((c) => {
                const j = joursDepuis(c.depuis);
                return (
                  <div key={`${c.objet}:${c.id}`} role="button" tabIndex={0} onClick={() => onOuvrir(c)} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(c); }}
                    className="flex w-[240px] flex-none cursor-pointer flex-col gap-2 rounded-[16px] bg-carte px-4 py-3 outline-none transition-colors hover:bg-carte-survol focus-visible:bg-carte-survol">
                    <span className="min-w-0">
                      <span className="block truncate text-[14.5px] text-encre">{nomDe(c)}</span>
                      <span className="block truncate text-[12.5px] text-ardoise">{dossierDe(c)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className={ton(j, poidsDe(c) >= 4)}>{j != null ? `depuis ${duree(j)}` : ""}</span>
                      <Suiveurs noms={c.suivi_par} taille="h-5 w-5 text-[9px]" />
                    </span>
                    {c.deal?.alertes?.length > 0 && <span className="border-t border-trait pt-2"><Alerte c={c} /></span>}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// `entier` (13 déc. 2026, Jules : « un clic sur Deals en cours, une pop-up avec tout le kanban, en entier ») : compact, sans
// limite de hauteur par colonne.
export default function TableauTransactions({ colonnes, cartes, parColonne, survol, zone, onGlisser, onOuvrir, onNouvelle, onSupprimer = null, compact = false, entier = false }) {
  const cartesDe = (cle) => cartes.filter((c) => (c.statut || "sans") === cle);
  return <VarianteC colonnes={colonnes} cartesDe={cartesDe} parColonne={parColonne} survol={survol} zone={zone} onGlisser={onGlisser} onOuvrir={onOuvrir} onNouvelle={onNouvelle} onSupprimer={onSupprimer} compact={compact} entier={entier} />;
}
