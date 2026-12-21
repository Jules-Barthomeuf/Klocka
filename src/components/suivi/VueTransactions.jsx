import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { ChoixSimple, ETATS_TRANSACTION, ListeTransactions, MOT_BALLE, MOTS, anneesDe, dossierDe, etatTransaction, nomDe } from "@/components/suivi/TableauTransactions";
import { GROUPES } from "../../../server/promesses-calcul.js";
import { PrioritesParDate, PrioritesParResponsable, parPriorite } from "@/components/suivi/PrioritesVues";

export { parPriorite };
import { montant } from "../../../server/montants.js";

// L'onglet Transactions du Dashboard (20 déc. 2026, Jules : « deux vues des mêmes deals, avec un bouton pour passer de
// l'une à l'autre : Priorités, ouverte par défaut, répond à "je fais quoi maintenant ?" ; Étapes, le Kanban actuel,
// répond à "où en sont tous nos deals ?" »). La priorité de chaque deal en cours vient de ses promesses
// (server/promesses-calcul.js) ; un clic ouvre le panneau du deal à droite (PanneauDeal), dans les deux vues.

const prenom = (nom) => String(nom || "").trim().split(/\s+/)[0] || "";
const PHRASE = {
  a_sauver: "Une promesse a passé sa date : relancer aujourd'hui.",
  on_attend: "La balle est chez eux, dans les temps.",
  dans_les_temps: "La balle est chez nous, dans les temps.",
  rien_de_prevu: "Aucune promesse ouverte : poser la prochaine.",
};
const TEINTE = { a_sauver: "text-alerte", on_attend: "text-craie", dans_les_temps: "text-craie", rien_de_prevu: "text-brume" };
const PHRASE_COURTE = { a_sauver: "Rien en retard", on_attend: "La balle chez eux", dans_les_temps: "La balle chez nous", rien_de_prevu: "Sans promesse" };

const montantCourt = (n) => (n ? montant(n) : null);
const ACCENT = { a_sauver: "bg-alerte", on_attend: "bg-statut-bleu", dans_les_temps: "bg-menthe", rien_de_prevu: "bg-statut-gris" };
const initiales = (t) => String(t || "").split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0]).join("").toUpperCase() || "?";
// La photo d'un membre de l'équipe (public/equipe/<prénom>.jpg : « JulesB » → jules) ; ses initiales sinon.
function Visage({ nom, taille = "h-7 w-7 text-[11px]" }) {
  const [rate, setRate] = useState(false);
  const fichier = String(nom || "").trim().split(/\s+/)[0].replace(/[A-Z]$/, "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!nom) return null;
  return rate || !fichier
    ? <span className={`grid flex-none place-items-center rounded-full bg-encre/[0.10] text-encre ${taille}`}>{initiales(nom)}</span>
    : <img src={`/equipe/${fichier}.jpg`} alt={nom} onError={() => setRate(true)} className={`flex-none rounded-full object-cover ${taille}`} />;
}

/** Le temps qui presse, en un mot : « J+5 » en retard, « Aujourd'hui », « Dans 3 j ». */
function Echeance({ p }) {
  const d = p.prochaine?.echeance;
  if (!p.prochaine) return null;
  if (!d) return <span className="text-[13px] text-brume">Sans date</span>;
  if (p.prochaine.retard > 0) return <span className="rounded-full bg-alerte/15 px-2.5 py-1 text-[14px] font-medium tabular-nums text-alerte">J+{p.prochaine.retard}</span>;
  const n = Math.round((new Date(`${d}T12:00:00`) - new Date(`${new Date().toLocaleDateString("fr-CA")}T12:00:00`)) / 86400000);
  return <span className="rounded-full bg-encre/[0.07] px-2.5 py-1 text-[13px] tabular-nums text-encre">{n <= 0 ? "Aujourd'hui" : `Dans ${n} j`}</span>;
}

function CartePriorite({ c, ouvert, onOuvrir }) {
  const p = c.priorite;
  const leader = prenom(c.suivi_par?.[0]);
  return (
    <button type="button" onClick={() => onOuvrir(c)} aria-pressed={ouvert}
      className={`group relative flex min-w-0 flex-col overflow-hidden rounded-[20px] p-5 text-left transition-[background-color,transform] duration-200 hover:-translate-y-0.5 ${ouvert ? "bg-carte-survol" : "bg-carte hover:bg-carte-survol"}`}>
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] ${ACCENT[p.groupe]}`} />
      <span className="flex items-start gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-encre/[0.08] text-[13px] text-encre">{initiales(nomDe(c))}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] leading-tight text-encre">{nomDe(c)}</span>
          <span className="mt-0.5 block truncate text-[12.5px] text-ardoise">{MOTS[c.statut] || "Sans statut"} · {dossierDe(c)}</span>
        </span>
        <Echeance p={p} />
      </span>
      <span className={`mt-4 line-clamp-2 min-h-[42px] text-[14px] leading-[1.5] ${TEINTE[p.groupe]}`}>{p.prochaine ? `${p.prochaine.texte.charAt(0).toUpperCase()}${p.prochaine.texte.slice(1)}${p.prochaine.qui ? ` · ${p.prochaine.qui}` : ""}` : "Aucune promesse : poser la prochaine"}</span>
      <span className="mt-4 flex items-center gap-2 border-t border-trait pt-3 text-[13px]">
        <Visage nom={leader} />
        <span className="min-w-0 truncate text-ardoise">{leader || "Sans responsable"}{p.balle ? <span className="text-encre"> · {MOT_BALLE[p.balle]}</span> : null}</span>
        {montantCourt(c.honoraires) && <span className="ml-auto flex-none font-[family-name:var(--k-police-titre)] text-[15px] tabular-nums text-encre">{montantCourt(c.honoraires)}</span>}
      </span>
    </button>
  );
}

/**
 * La vue Priorités, refaite le 20 déc. 2026 (Jules : « très fade ») : quatre grandes cases en tête (le nombre, ce qu'il y a
 * d'honoraires en jeu), qui filtrent d'un clic ; dessous, une carte par deal, le temps qui presse en évidence (J+5),
 * la prochaine promesse, le visage du responsable et ses honoraires. Sans filtre, les quatre groupes l'un sous l'autre.
 */
export function Priorites({ cartes, ouvert, onOuvrir }) {
  const l = parPriorite(cartes);
  const parGroupe = Object.fromEntries(GROUPES.map(([k]) => [k, l.filter((c) => c.priorite.groupe === k)]));
  const [filtre, setFiltre] = useState(() => (parGroupe.a_sauver.length ? "a_sauver" : null));
  if (!l.length) return <p className="m-0 py-3 text-[14px] text-ardoise">Aucun deal en cours.</p>;
  const somme = (g) => g.reduce((t, c) => t + (c.honoraires || 0), 0);
  const groupes = GROUPES.filter(([k]) => !filtre || k === filtre);
  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        {GROUPES.map(([k, mot]) => {
          const g = parGroupe[k];
          const choisi = filtre === k;
          const rouge = k === "a_sauver" && g.length > 0;
          return (
            <button key={k} type="button" aria-pressed={choisi} onClick={() => setFiltre((f) => (f === k ? null : k))}
              className={`relative flex flex-col overflow-hidden rounded-[20px] px-5 pb-4 pt-4 text-left transition-colors ${choisi ? "bg-carte-survol ring-1 ring-bord-vif" : "bg-carte hover:bg-carte-survol"}`}>
              {rouge && <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse 120% 90% at 0% 0%, rgb(var(--k-alerte-rgb) / 0.16), transparent 70%)" }} />}
              <span className="relative flex items-center gap-2 text-[14px] text-ardoise"><span aria-hidden className={`h-2 w-2 rounded-full ${ACCENT[k]}`} />{mot}</span>
              <span className={`relative mt-2 font-[family-name:var(--k-police-titre)] text-[44px] leading-none tabular-nums ${rouge ? "text-alerte" : "text-encre"}`}>{g.length}</span>
              <span className="relative mt-2 text-[12.5px] text-brume">{somme(g) ? `${montant(somme(g))} d'honoraires` : PHRASE_COURTE[k]}</span>
            </button>
          );
        })}
      </div>
      {groupes.map(([k, mot]) => {
        const g = parGroupe[k];
        if (!g.length) return filtre ? <p key={k} className="m-0 text-[14px] text-ardoise">{PHRASE[k]} Aucun deal ici.</p> : null;
        return (
          <section key={k} aria-label={mot} className="flex flex-col gap-3">
            {!filtre && <div className="flex items-baseline gap-2"><h2 className="k-section-titre">{mot}</h2><span className="text-[15px] tabular-nums text-brume">{g.length}</span></div>}
            {filtre && <p className="m-0 text-[13.5px] text-ardoise">{PHRASE[k]}</p>}
            <div className="grid grid-cols-3 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
              {g.map((c) => <CartePriorite key={`${c.objet}:${c.id}`} c={c} ouvert={ouvert === `${c.objet}:${c.id}`} onOuvrir={onOuvrir} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Un menu déroulant discret : le choix en cours en texte, un chevron, et dessous des groupes de choix. */
function MenuReglages({ mot, groupes }) {
  const [ouvert, setOuvert] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (ref.current && !ref.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") { e.stopPropagation(); setOuvert(false); } };
    document.addEventListener("mousedown", dehors);
    window.addEventListener("keydown", echap, true);
    return () => { document.removeEventListener("mousedown", dehors); window.removeEventListener("keydown", echap, true); };
  }, [ouvert]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] text-ardoise transition-colors hover:bg-encre/[0.06] hover:text-encre" style={{ background: ouvert ? undefined : "transparent" }}>
        {mot}<ChevronDown className={`h-3.5 w-3.5 text-brume transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div role="menu" className="k-entree absolute right-0 top-full z-30 mt-1.5 flex w-[220px] flex-col gap-1 rounded-[16px] border border-bord-doux bg-surface p-1.5 shadow-2xl">
          {groupes.map(({ titre, choix, valeur, onChoisir }, i) => (
            <div key={titre} className={`flex flex-col ${i ? "mt-1 border-t border-trait pt-1.5" : ""}`}>
              <span className="px-2.5 pb-1 pt-1 text-[11.5px] text-brume">{titre}</span>
              {choix.map(([v, m]) => (
                <button key={m} type="button" role="menuitemradio" aria-checked={valeur === v} onClick={() => onChoisir(v)}
                  className={`flex items-center justify-between rounded-[10px] px-2.5 py-1.5 text-left text-[13.5px] transition-colors hover:bg-encre/[0.06] ${valeur === v ? "text-encre" : "text-craie"}`} style={{ background: "transparent" }}>
                  {m}{valeur === v && <Check className="h-3.5 w-3.5 text-encre" />}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const VUES = [["tableau", "Tableau"], ["kanban", "Kanban"], ["priorites", "Priorités"]];
const bas = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/**
 * Le Tableau par personne (20 déc. 2026, Jules : « on arrive et on voit le tableau, par personne, Paul, Nora, etc. ; on a
 * son propre tableau en haut ») : une section par personne de « Suivi par » (un deal à deux est sous les deux), la sienne
 * d'abord, puis les autres du plus chargé au moins chargé. Chaque section est le tableau du Dashboard, en entier.
 */
function TableauParPersonne({ cartes, etat, annee, mesNoms = [], onOuvrir, ouvert = null, onSupprimer = null }) {
  const l = cartes.filter((c) => etatTransaction(c) === etat && (!annee || c.annee === annee));
  const moi = new Set(mesNoms.map(bas));
  const quiDe = (c) => (c.suivi_par || []).length ? [...new Set(c.suivi_par)] : ["Sans responsable"];
  const parQui = new Map();
  for (const c of l) for (const q of quiDe(c)) parQui.set(q, [...(parQui.get(q) || []), c]);
  const estMoi = (q) => moi.has(bas(q));
  const qui = [...parQui.keys()].sort((a, b) => (estMoi(b) - estMoi(a)) || (a === "Sans responsable") - (b === "Sans responsable") || parQui.get(b).length - parQui.get(a).length || a.localeCompare(b, "fr"));
  if (!qui.length) return <p className="m-0 py-3 text-[14px] text-ardoise">Aucun deal ici.</p>;
  return (
    <div className="flex flex-col gap-10">
      {qui.map((q) => {
        const g = parQui.get(q);
        const hon = g.reduce((t, c) => t + (c.honoraires || 0), 0);
        return (
          <section key={q} aria-label={q} className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              {q !== "Sans responsable" && <Visage nom={q} taille="h-9 w-9 text-[12px]" />}
              <h2 className="k-section-titre">{estMoi(q) ? "Mes transactions" : q}</h2>
              <span className="text-[14px] tabular-nums text-brume">{g.length} deal{g.length > 1 ? "s" : ""}{hon ? ` · ${montant(hon)}` : ""}</span>
            </div>
            <ListeTransactions cartes={g} etat={etat} annee={annee} entier ouvert={ouvert} onOuvrir={onOuvrir} onSupprimer={onSupprimer} />
          </section>
        );
      })}
    </div>
  );
}

/**
 * L'onglet. Une seule ligne de choix (20 déc. 2026, Jules : « priorité, étape, Kanban, tableau, en cours, finalisé,
 * abandonné, 2026-2027 : trop de menus, c'est pas beau ») : à gauche, les trois façons de voir les deals ; à droite, un
 * seul menu discret qui ne montre que ce qui vaut pour la vue (le rangement, l'état et l'année). On arrive toujours sur le
 * Tableau par personne (même jour, Jules). `etapes(r)` : le Kanban ou le Tableau d'un seul bloc du Dashboard.
 */
export default function VueTransactions({ transactions, cartes, ouvert, onOuvrir, etapes, choixQui = null, mesNoms = [], onSupprimer = null }) {
  const [vue, setVue] = useState("tableau");
  // Par date à l'arrivée sur Priorités (D de /PlanchePriorites), Par responsable au choix (E).
  const [rangement, setRangement] = useState("date");
  const [parPersonne, setParPersonne] = useState("personne");
  const [etat, setEtat] = useState("en_cours");
  const [annee, setAnnee] = useState(null);
  const { data, isLoading } = transactions;
  const annees = anneesDe(cartes);
  const motEtat = Object.fromEntries(ETATS_TRANSACTION)[etat];
  const filtres = [
    { titre: "Les deals", choix: ETATS_TRANSACTION, valeur: etat, onChoisir: setEtat },
    ...(annees.length > 1 ? [{ titre: "Année", choix: [[null, "Toutes"], ...annees.map((y) => [y, String(y)])], valeur: annee, onChoisir: setAnnee }] : []),
  ];
  const menu = vue === "priorites"
    ? <MenuReglages mot={rangement === "date" ? "Par date" : "Par responsable"}
        groupes={[{ titre: "Ranger", choix: [["date", "Par date"], ["responsable", "Par responsable"]], valeur: rangement, onChoisir: setRangement }]} />
    : <MenuReglages mot={`${vue === "tableau" ? (parPersonne === "personne" ? "Par personne · " : "Tous ensemble · ") : ""}${motEtat}${annee ? ` · ${annee}` : ""}`}
        groupes={vue === "tableau" ? [{ titre: "Ranger", choix: [["personne", "Par personne"], ["ensemble", "Tous ensemble"]], valeur: parPersonne, onChoisir: setParPersonne }, ...filtres] : filtres} />;
  const pret = data && data.configure !== false;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {choixQui}
        <ChoixSimple label="Vue des transactions" choix={VUES} valeur={vue} onChoisir={setVue} />
        <span className="flex-1" />
        {pret && menu}
      </div>
      {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
        : !pret ? <p className="m-0 py-6 text-[14px] text-ardoise">Twenty ne répond pas : les deals ne se lisent pas.</p>
        : vue === "tableau" && parPersonne === "personne" ? <div key={`p-${etat}-${annee}`} className="k-doux"><TableauParPersonne cartes={cartes} etat={etat} annee={annee} mesNoms={mesNoms} ouvert={ouvert} onOuvrir={onOuvrir} onSupprimer={onSupprimer} /></div>
        : vue !== "priorites" ? <div key={`${vue}-${etat}-${annee}`} className="k-doux">{etapes({ vue, etat, annee })}</div>
        : rangement === "responsable" ? <div key="responsable" className="k-doux"><PrioritesParResponsable cartes={cartes} ouvert={ouvert} onOuvrir={onOuvrir} /></div>
        : <div key="date" className="k-doux"><PrioritesParDate cartes={cartes} ouvert={ouvert} onOuvrir={onOuvrir} /></div>}
    </div>
  );
}

/**
 * Le résumé de la Vue d'ensemble (20 déc. 2026, Jules : « un seul bloc : "2 deals à sauver aujourd'hui", avec leurs noms et
 * la raison ; un clic ouvre la fiche dans Transactions »).
 */
export function ASauver({ cartes, onOuvrir, onTout }) {
  const l = parPriorite(cartes).filter((c) => c.priorite.groupe === "a_sauver");
  const n = l.length;
  return (
    <section aria-label="Les deals à sauver" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={`k-section-titre ${n ? "" : "text-ardoise"}`}>{n ? `${n} deal${n > 1 ? "s" : ""} à sauver aujourd'hui` : "Aucun deal à sauver aujourd'hui"}</h2>
        <button type="button" onClick={onTout} className="inline-flex items-center gap-1 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          Transactions<ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
      {l.slice(0, 5).map((c) => (
        <button key={`${c.objet}:${c.id}`} type="button" onClick={() => onOuvrir(c)}
          className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-center gap-4 rounded-[16px] bg-carte px-4 py-3 text-left transition-colors hover:bg-carte-survol max-md:grid-cols-1 max-md:gap-1">
          <span className="min-w-0">
            <span className="block truncate text-[15px] text-encre">{nomDe(c)}</span>
            <span className="block truncate text-[12.5px] text-ardoise">{dossierDe(c)}</span>
          </span>
          <span className="min-w-0 text-[13.5px] leading-[1.4] text-alerte">{c.priorite.raison}</span>
        </button>
      ))}
      {n > 5 && <button type="button" onClick={onTout} className="self-start text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Et {n - 5} de plus dans Transactions</button>}
    </section>
  );
}
