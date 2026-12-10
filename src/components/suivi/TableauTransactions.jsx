import React from "react";
import { Plus } from "lucide-react";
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
const joursDepuis = (d) => (d ? Math.max(0, Math.round((Date.now() - new Date(`${d}T12:00:00`).getTime()) / 86400000)) : null);
const duree = (j) => (j == null ? null : j === 0 ? "aujourd'hui" : j < 60 ? `${j} j` : `${Math.round(j / 30)} mois`);
const initiales = (nom) => nom.split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase();
const ton = (j, finie) => (finie || j == null ? "text-brume" : j > SEUIL_ALERTE ? "text-alerte" : j > SEUIL_ATTENTION ? "text-ambre" : "text-brume");
const depuisLe = (c) => `Dans cette étape depuis le ${new Date(`${c.depuis}T12:00:00`).toLocaleDateString("fr-FR")}`;
const AIDE_CLIENT = "Lu dans le nom de la transaction : le champ Clients est vide dans le CRM";

// La frise de la carte : les cinq étapes d'une vente, et leur mot court.
const ORDRE = ["LOI_EN_COURS", "OFFRE_ACCEPTEE", "FINANCEMENT_OK", "COMPROMIS", "FINALISEE"];
const MOTS = { LOI_EN_COURS: "LOI", OFFRE_ACCEPTEE: "Offre", FINANCEMENT_OK: "Financement", COMPROMIS: "Compromis", FINALISEE: "Acte" };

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

function Suiveurs({ noms, taille = "h-6 w-6 text-[10px]" }) {
  return (
    <span className="flex -space-x-1.5">
      {noms.map((p) => <span key={p} title={p} className={`grid place-items-center rounded-full bg-surface-pleine text-craie ring-2 ring-fond ${taille}`}>{initiales(p)}</span>)}
    </span>
  );
}

const Vide = () => <p className="m-0 px-2.5 py-4 text-[12.5px] text-brume">Rien à cette étape.</p>;

function VarianteC({ colonnes, cartesDe, parColonne, survol, zone, onGlisser, onOuvrir, onNouvelle }) {
  return (
    <div className="-mx-5 mt-5 overflow-x-auto px-5 pb-6 md:-mx-10 md:px-10">
      <div className="flex min-w-max items-stretch">
        {colonnes.map((col, i) => {
          const l = cartesDe(col.cle);
          const T = TEINTES[col.cle] || TEINTES.sans;
          const finie = col.cle === "FINALISEE";
          return (
            <section key={col.cle} aria-label={col.titre} {...zone(col.cle)}
              className={`flex w-[306px] flex-none flex-col px-4 transition-colors ${i ? "border-l border-trait" : "pl-0"} ${survol === col.cle ? "bg-menthe/[0.06]" : ""}`}>
              <div className="mb-3 flex items-center justify-between gap-2 py-2">
                <span className="flex items-center gap-2 text-[14px] text-encre"><span className={`h-2 w-2 rounded-full ${T.point}`} />{col.titre}<span className="tabular-nums text-brume">{l.length}</span></span>
                <span className="text-[13.5px] tabular-nums text-encre">{euros(parColonne[col.cle]?.honoraires)}</span>
              </div>
              <div className="flex min-h-[80px] flex-col gap-2.5">
                {l.map((c) => {
                  const j = joursDepuis(c.depuis);
                  const rang = ORDRE.indexOf(c.statut);
                  return (
                    <Glissable key={`${c.objet}:${c.id}`} c={c} onGlisser={onGlisser} onOuvrir={onOuvrir} className="rounded-[18px] bg-relief px-4 py-3.5 transition-colors hover:bg-encre/[0.07]">
                      <div className="min-w-0">
                        <div className="truncate text-[15px]" title={c.client_du_nom ? AIDE_CLIENT : undefined}>{c.clients || "Client à préciser"}</div>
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
                    </Glissable>
                  );
                })}
                {!l.length && <Vide />}
                {col.cle !== "sans" && (
                  <button type="button" onClick={() => onNouvelle(col.cle)}
                    className="flex h-10 items-center gap-1.5 rounded-[14px] px-3 text-[13.5px] text-brume transition-colors hover:bg-encre/[0.05] hover:text-encre">
                    <Plus className="h-4 w-4" />Nouvelle
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}


export default function TableauTransactions({ colonnes, cartes, parColonne, survol, zone, onGlisser, onOuvrir, onNouvelle }) {
  const cartesDe = (cle) => cartes.filter((c) => (c.statut || "sans") === cle);
  return <VarianteC colonnes={colonnes} cartesDe={cartesDe} parColonne={parColonne} survol={survol} zone={zone} onGlisser={onGlisser} onOuvrir={onOuvrir} onNouvelle={onNouvelle} />;
}
