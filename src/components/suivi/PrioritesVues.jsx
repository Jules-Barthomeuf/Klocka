import React from "react";
import { MOT_BALLE, MOTS, dossierDe, nomDe } from "@/components/suivi/TableauTransactions";
import { etatTransaction } from "@/components/suivi/TableauTransactions";
import { GROUPES } from "../../../server/promesses-calcul.js";

// Les deux façons de voir Priorités dans l'onglet Transactions (20 déc. 2026, Jules, sur /PlanchePriorites : « je veux la D,
// et on doit pouvoir passer sur la E ; on arrive et on voit la D »). D : par date de la prochaine promesse (en retard,
// aujourd'hui, cette semaine, plus tard, sans date). E : par responsable ; un deal suivi par deux personnes est sous les
// deux (Jules : « s'il y a deux personnes sur le deal, c'est normal qu'il y ait les deux »).

export const jour = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("fr-CA"); };
const prenom = (nom) => String(nom || "").trim().split(/\s+/)[0] || "";
const dateCourte = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }).replace(".", "");
const TEINTE = { a_sauver: "text-alerte", on_attend: "text-ardoise", dans_les_temps: "text-ardoise", rien_de_prevu: "text-brume" };
const POINT = { a_sauver: "bg-alerte", on_attend: "bg-statut-bleu", dans_les_temps: "bg-menthe", rien_de_prevu: "bg-statut-gris" };
const cle = (c) => `${c.objet}:${c.id}`;
const ORDRE_GROUPES = Object.fromEntries(GROUPES.map(([k], i) => [k, i]));

/** Les deals en cours, rangés par priorité : le plus en retard d'abord, puis la date la plus proche. */
export function parPriorite(cartes) {
  const l = cartes.filter((c) => etatTransaction(c) === "en_cours" && c.priorite);
  const rang = (c) => [ORDRE_GROUPES[c.priorite.groupe] ?? 9, -(c.priorite.prochaine?.retard || 0), c.priorite.prochaine?.echeance || "9999"];
  return l.sort((a, b) => {
    const [x, y] = [rang(a), rang(b)];
    return x[0] - y[0] || x[1] - y[1] || String(x[2]).localeCompare(String(y[2]));
  });
}


/** La carte d'un deal. `pour` : sous quel responsable elle est posée (vue E) ; « co-leader » s'il n'est pas le premier. */
export function CarteDeal({ c, onOuvrir, avecGroupe = false, ouvert = false, pour = null }) {
  const p = c.priorite;
  const date = p.prochaine?.echeance;
  const leader = prenom(c.suivi_par?.[0]);
  const qui = pour || leader;
  const coLeader = pour && pour !== leader;
  return (
    <button type="button" onClick={() => onOuvrir(c)} aria-pressed={ouvert}
      className={`flex w-full flex-col gap-1.5 rounded-[16px] px-3.5 py-3 text-left transition-colors ${ouvert ? "bg-carte-survol" : "bg-carte hover:bg-carte-survol"}`}>
      <span className="flex items-baseline gap-2">
        {avecGroupe && <span aria-hidden className={`h-2 w-2 flex-none translate-y-[-1px] rounded-full ${POINT[p.groupe]}`} />}
        <span className="min-w-0 flex-1 truncate text-[14.5px] text-encre">{nomDe(c)}</span>
        {c.exemple && <span className="flex-none text-[11px] text-brume">exemple</span>}
      </span>
      <span className="truncate text-[12.5px] text-ardoise">{MOTS[c.statut] || "Sans statut"} · {dossierDe(c)}</span>
      <span className={`line-clamp-2 text-[13px] leading-[1.4] ${TEINTE[p.groupe]}`}>{p.raison}</span>
      <span className="flex items-center gap-2 text-[12px] text-ardoise">
        <span className="min-w-0 truncate">{qui}{coLeader ? " (co-leader)" : ""}{p.balle ? ` · ${MOT_BALLE[p.balle]}` : ""}</span>
        {date && <span className={`ml-auto flex-none tabular-nums ${p.prochaine.retard > 0 ? "text-alerte" : ""}`}>{dateCourte(date)}</span>}
      </span>
    </button>
  );
}

const TRANCHES = [["retard", "En retard"], ["aujourdhui", "Aujourd'hui"], ["semaine", "Cette semaine"], ["plus_tard", "Plus tard"], ["sans_date", "Sans date"]];
function trancheDe(c) {
  const d = c.priorite.prochaine?.echeance;
  if (!d) return "sans_date";
  const a = jour(0);
  if (d < a) return "retard";
  if (d === a) return "aujourdhui";
  return d <= jour(7) ? "semaine" : "plus_tard";
}

/** D · Par date : une frise du temps, une rangée par tranche. */
export function PrioritesParDate({ cartes, onOuvrir, ouvert = null }) {
  const l = parPriorite(cartes);
  if (!l.length) return <p className="m-0 py-3 text-[14px] text-ardoise">Aucun deal en cours.</p>;
  return (
    <div className="flex flex-col">
      {TRANCHES.map(([k, mot]) => {
        const g = l.filter((c) => trancheDe(c) === k);
        if (!g.length) return null;
        return (
          <section key={k} aria-label={mot} className="grid grid-cols-[160px_minmax(0,1fr)] gap-6 border-t border-trait py-4 max-md:grid-cols-1 max-md:gap-2">
            <div className="flex items-baseline gap-2"><h2 className={`k-section-titre ${k === "retard" ? "text-alerte" : ""}`}>{mot}</h2><span className="text-[15px] tabular-nums text-brume">{g.length}</span></div>
            <div className="grid grid-cols-3 gap-2.5 max-lg:grid-cols-2 max-md:grid-cols-1">{g.map((c) => <CarteDeal key={cle(c)} c={c} onOuvrir={onOuvrir} ouvert={ouvert === cle(c)} avecGroupe />)}</div>
          </section>
        );
      })}
    </div>
  );
}

/** E · Par responsable : une rangée par personne qui suit ; un deal à deux est sous les deux. */
export function PrioritesParResponsable({ cartes, onOuvrir, ouvert = null }) {
  const l = parPriorite(cartes);
  if (!l.length) return <p className="m-0 py-3 text-[14px] text-ardoise">Aucun deal en cours.</p>;
  const quiDe = (c) => { const n = (c.suivi_par || []).map(prenom).filter(Boolean); return n.length ? [...new Set(n)] : ["Sans responsable"]; };
  const qui = [...new Set(l.flatMap(quiDe))];
  return (
    <div className="flex flex-col">
      {qui.map((q) => {
        const g = l.filter((c) => quiDe(c).includes(q));
        const urgents = g.filter((c) => c.priorite.groupe === "a_sauver").length;
        return (
          <section key={q} aria-label={q} className="grid grid-cols-[160px_minmax(0,1fr)] gap-6 border-t border-trait py-4 max-md:grid-cols-1 max-md:gap-2">
            <div>
              <h2 className="k-section-titre">{q}</h2>
              <span className="text-[13px] text-ardoise">{g.length} deal{g.length > 1 ? "s" : ""}{urgents ? <span className="text-alerte"> · {urgents} à sauver</span> : ""}</span>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1">{g.map((c) => <div key={cle(c)} className="w-[260px] flex-none"><CarteDeal c={c} onOuvrir={onOuvrir} ouvert={ouvert === cle(c)} pour={q === "Sans responsable" ? null : q} avecGroupe /></div>)}</div>
          </section>
        );
      })}
    </div>
  );
}
