import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTourOuvert } from "@/components/TourDuJour";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { J } from "@/design/jetons";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Brain, ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronUp, Contact, Handshake, LayoutDashboard, Orbit, Users, X } from "lucide-react";
import { ReglagesParties, usePartiesCachees } from "@/components/ReglagesParties";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { avecGarde } from "@/lib/garde-navigateur";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import { VueClients } from "@/pages/PlancheClients";
import Ruche from "@/components/dashboard/Ruche";
import CarteCerveau from "@/components/dashboard/CarteCerveau";
import Statistiques from "@/pages/Statistiques";
import Agents from "@/pages/Agents";
import { useUser } from "@/components/providers/UserProvider";
import TableauTransactions, { ChoixSimple, ETATS_TRANSACTION, ListeTransactions, anneesDe, etatTransaction } from "@/components/suivi/TableauTransactions";
import FicheTransaction from "@/components/suivi/FicheTransaction";
import PanneauDeal from "@/components/suivi/PanneauDeal";
import VueTransactions, { ASauver, parPriorite } from "@/components/suivi/VueTransactions";
import { kEuros } from "@/lib/clients-commerces";
import { initialesDe } from "@/components/preanalyse/CarteDossier";
import { montant } from "../../server/montants.js";
import { toast } from "@/components/ui/avis";
import { TABLEAU } from "@/components/monitoring/DessinSuivi";
import { planObjectif, semainesJusqua, ROLES as ROLES_OBJECTIF } from "../../server/objectif-calcul.js";

// Le Dashboard de l'équipe (12 déc. 2026, Jules : « un tableau de bord pour savoir exactement quoi faire et consulter les
// derniers clients rentrés, leurs visios, leurs chiffres, objectifs » ; refait le même jour après « c'est juste
// horrible »). De haut en bas : la bande des chiffres (au dessin de « Chiffres clés » de l'Analyse ; Honoraires ouvre le
// détail du calcul), le kanban des deals du Suivi des transactions (deux cartes par colonne, puis on défile dedans ; à
// droite, « La ruche » : qui travaille sur quoi), les clients à servir en cartes grises. Sans IA
// (server/dashboard-equipe.js, server/suivi-transactions.js).

const TRANSPARENT = { background: "transparent" };
const euros = (n) => montant(n) || "0 €";
const eurosPleins = (n) => `${Math.round(n || 0).toLocaleString("fr-FR")} €`;
// Les transactions de Twenty, celles du Suivi (même clé de cache : la page Suivi les retrouve sans relire).
/**
 * La fiche d'un deal, ouverte sur le Dashboard même (13 déc. 2026, Jules : « dès que je clique sur une carte d'un deal, ça
 * me ramène sur Suivi transaction ; je veux que ça reste sur la page Dashboard, et supprime complètement cette page »).
 * La même fiche que l'ancienne page (FicheTransaction) : Twenty pour les champs, Klocka pour ce qu'il retient du deal.
 */
function FicheDeal({ cle, data, onFermer }) {
  const queryClient = useQueryClient();
  const supprimer = useSupprimerTransaction();
  const carte = (data?.cartes || []).find((c) => `${c.objet}:${c.id}` === cle) || null;
  if (!carte) return null;
  const relire = () => queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] });
  const ecrire = async (valeurs) => {
    const r = await base44.request("PATCH", `/api/suivi-transactions/${carte.objet}/${carte.id}`, { body: { valeurs } });
    queryClient.setQueriesData({ queryKey: ["suivi-transactions"] }, (d) => d?.cartes && { ...d, cartes: d.cartes.map((x) => (x.objet === r.carte.objet && x.id === r.carte.id ? r.carte : x)) });
    relire();
  };
  const ecrireDeal = async (valeurs) => {
    await base44.request("PATCH", `/api/suivi-transactions/deal/${carte.objet}/${carte.id}`, { body: { valeurs } });
    await relire();
  };
  return createPortal(
    <FicheTransaction key={cle} carte={carte} annees={data?.annees} equipe={data?.equipe || []} causes={data?.tableau?.causes || []}
      onDeal={ecrireDeal} onEcrire={ecrire} onCreer={() => {}} onFermer={onFermer} onSupprimer={async (c) => { await supprimer(c); onFermer(); }} />,
    document.body,
  );
}

/** Supprimer une transaction (18 déc. 2026, Jules) : la corbeille de Twenty, la carte retirée tout de suite de l'écran. */
function useSupprimerTransaction() {
  const queryClient = useQueryClient();
  return async (c) => {
    await base44.request("DELETE", `/api/suivi-transactions/${c.objet}/${c.id}`);
    queryClient.setQueriesData({ queryKey: ["suivi-transactions"] }, (d) => d?.cartes && { ...d, cartes: d.cartes.filter((x) => !(x.objet === c.objet && x.id === c.id)) });
    queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] });
  };
}

const useTransactions = () => useQuery({ queryKey: ["suivi-transactions", ""], ...avecGarde("transactions", () => base44.request("GET", "/api/suivi-transactions")), staleTime: 60_000, retry: false });

/** Une fenêtre par-dessus la page, au dessin de la fiche d'une transaction ; Échap ou un clic à côté la ferme. */
// `noir` : sur le fond de la page, sans verre (16 déc. 2026, Jules : « l'activité des clients, pas grise : noire »).
function Fenetre({ titre, sous = null, onFermer, large = false, plein = false, noir = false, children }) {
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={titre} style={{ background: noir ? "rgb(var(--k-fond-rgb))" : "var(--k-verre-epais)" }}
        className={`${noir ? "rounded-[24px] border border-trait" : "k-verre"} k-entree relative flex w-full flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none ${plein ? "h-[94vh] max-h-[94vh] max-w-[98vw]" : `max-h-[88vh] ${large ? "max-w-[1280px]" : "max-w-[860px]"}`}`}>
        <div className="flex items-start gap-3 px-8 pb-3 pt-7 max-md:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="m-0 font-titre text-[26px] font-medium leading-tight text-encre">{titre}</h2>
            {sous && <p className="m-0 mt-1 text-[14px] text-ardoise">{sous}</p>}
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="k-btn k-btn--rond h-9 w-9 flex-none"><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8 max-md:px-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** La bande des chiffres : quatre cases, un filet entre elles, une sur deux teintée ; chacune ouvre sa page. */

// Une case peut porter un réglage en haut à droite (`reglage`, 15 déc. 2026 : les flèches de Projets présentés), hors du
// bouton de la case : un bouton ne se met pas dans un bouton.
/**
 * Le graphique d'une case, sur sa moitié droite (17 déc. 2026, Jules : « le petit graphique des présentations, plus grand,
 * la moitié de la case, pour les trois ») : l'aire des graphiques du simulateur (courbe lissée à l'accent, dégradé de 22 % à
 * 0), sans axes ni bulle, qui se trace de gauche à droite à l'arrivée. Les jours à venir (null) restent vides.
 */
// Le trait à l'encre (17 déc. 2026, Jules : « en clair, les lignes blanches ne se voient pas, mets-les noires ») : blanc en
// sombre, noir en clair, quel que soit l'accent choisi (un accent pastel se perdait sur les cartes blanches).
function GrapheCase({ points, id }) {
  const data = points.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height="100%" className="pointer-events-none">
      <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 2 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--k-encre-rgb))" stopOpacity={0.18} />
            <stop offset="100%" stopColor="rgb(var(--k-encre-rgb))" stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={[0, (max) => Math.max(1, max)]} />
        <Area type="monotone" dataKey="v" stroke="rgb(var(--k-encre-rgb))" strokeWidth={2} fill={`url(#${id})`} connectNulls={false} animationDuration={900} animationEasing="ease-out" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/**
 * La bande de chiffres (17 déc. 2026, Jules) : le libellé, le chiffre et sa ligne à gauche ; le graphique sur la moitié
 * droite (`graphe`) ; les flèches des présentations (`reglage`) en haut à droite. Moi / Équipe se choisit une fois pour
 * toute la vue, au-dessus de la bande.
 */
function Bande({ cases }) {
  return (
    <div className={`grid ${cases.length === 3 ? "grid-cols-3" : cases.length === 2 ? "grid-cols-2" : "grid-cols-4"} border-y border-divider max-lg:grid-cols-2 [&>div]:border-divider lg:[&>div:not(:first-child)]:border-l max-lg:[&>div:nth-child(odd)]:border-r max-lg:[&>div:nth-child(-n+2)]:border-b`}>
      {cases.map((c, i) => (
        <div key={c.label} className="relative flex min-w-0">
          <button type="button" onClick={c.ouvrir} title={c.aide}
            className={`group flex w-full min-w-0 items-stretch gap-4 px-5 pb-5 pt-4 text-left transition-colors hover:bg-encre/[0.05] max-md:px-4 ${i % 2 ? "bg-encre/[0.03]" : ""}`} style={i % 2 ? undefined : TRANSPARENT}>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2">
                <span className="truncate text-[14px] text-ardoise">{c.label}</span>
                <ArrowRight className="h-3.5 w-3.5 flex-none text-brume opacity-0 transition-opacity group-hover:opacity-100" />
              </span>
              <span className="mt-1.5 block whitespace-nowrap font-titre text-[32px] leading-[36px] tabular-nums text-encre max-md:text-[26px] max-md:leading-[30px]">{c.valeur}</span>
              {c.sous && <span className="mt-2 block truncate text-[13px] text-ardoise max-md:whitespace-normal">{c.sous}</span>}
            </span>
            {c.graphe && <span className={`-mr-5 -mb-5 block w-[calc(50%+20px)] flex-none self-end max-md:hidden ${c.reglage ? "h-[64px]" : "h-[84px]"}`}><GrapheCase points={c.graphe} id={`case-${i}`} /></span>}
          </button>
          {c.reglage && <div className="absolute right-3 top-2 max-md:right-2">{c.reglage}</div>}
        </div>
      ))}
    </div>
  );
}

/**
 * Les flèches de Projets présentés (15 déc. 2026, Jules : « des petites flèches en haut ou en bas ; on clique dessus et ça
 * nous montre le nombre de projets présentés cette semaine ; le moyen le plus simple pour traquer ce chiffre ») : un de
 * plus, un de moins, sur son propre chiffre de la semaine ; le nombre change tout de suite, le serveur suit.
 */
function Fleches({ fait }) {
  const client = useQueryClient();
  const [envoi, setEnvoi] = useState(false);
  // Un refus se dit (15 déc. 2026 : le retour en silence ressemblait à « ça ne marche pas »).
  const [erreur, setErreur] = useState("");
  const cle = ["dashboard-equipe-chiffres"];
  const ajuster = async (sens) => {
    if (envoi || (sens < 0 && fait <= 0)) return;
    setEnvoi(true);
    setErreur("");
    const avant = client.getQueryData(cle);
    client.setQueryData(cle, (d) => d && { ...d, presentations: { ...d.presentations, fait: Math.max(0, (d.presentations?.fait || 0) + sens) }, ...(d.presentations_moi ? { presentations_moi: { ...d.presentations_moi, fait: Math.max(0, (d.presentations_moi.fait || 0) + sens) } } : {}) });
    try { await base44.request("POST", "/api/dashboard-equipe/presentations", { body: { sens } }); }
    catch (e) {
      client.setQueryData(cle, avant);
      setErreur(e?.message || "Pas enregistré, réessaie.");
      setTimeout(() => setErreur(""), 5000);
    }
    finally { setEnvoi(false); client.invalidateQueries({ queryKey: cle }); }
  };
  const bouton = "flex h-6 w-6 items-center justify-center rounded-md text-ardoise transition-colors hover:bg-encre/[0.08] hover:text-encre disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex items-start gap-1.5">
      {erreur && <span role="alert" className="mt-1 max-w-[180px] text-right text-[12px] leading-4 text-ardoise">{erreur}</span>}
      <div className="flex flex-col">
      <button type="button" className={bouton} onClick={() => ajuster(1)} disabled={envoi} title="Un projet présenté de plus" aria-label="Un projet présenté de plus"><ChevronUp className="h-4 w-4" /></button>
      <button type="button" className={bouton} onClick={() => ajuster(-1)} disabled={envoi || fait <= 0} title="Un de moins" aria-label="Un projet présenté de moins"><ChevronDown className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

/** Pure : les honoraires d'une personne (sa prime sur chaque deal, barème du Suivi) ; un montant saisi à la main passe devant. */
function honorairesDe(data, nom) {
  const h = data?.honoraires || {};
  const calcul = (h.chacun || []).find((x) => x.nom === nom) || { prevision: 0, acquis: 0, deals: 0 };
  const saisi = (h.saisis || {})[nom] || null;
  return { ...calcul, total: saisi ? saisi.total : calcul.prevision, saisi };
}

const ROLES = { seul: "Seul", leader: "Leader", coleader: "Co-leader" };
const rangDe = (n) => (n === 1 ? "1er projet" : `${n}e projet`);

/**
 * Le détail des honoraires (13 déc. 2026, Jules : « nos honoraires : 500 € par deal, plus 150 € si on est co-leader,
 * 350 € si on est leader ; c'est déjà dans Objectifs ») : la prime de la personne sur chaque deal (rôle, rang, montant),
 * le total, la part acquise, et le barème. Chacun voit le sien d'abord et peut regarder celui des autres, comme le Suivi.
 */
function DetailHonoraires({ data, onFermer, onOuvrir }) {
  const equipe = data.equipe || [];
  const moi = data.honoraires?.moi || null;
  const [vu, setVu] = useState(moi || equipe[0]?.valeur || null);
  const titres = Object.fromEntries((data.etapes || []).map((e) => [e.cle, e.titre]));
  const h = honorairesDe(data, vu);
  const b = data.honoraires?.bareme;
  const lignes = (data.cartes || []).map((c) => ({ c, p: (c.primes || []).find((x) => x.nom === vu) })).filter((x) => x.p)
    .sort((x, y) => Number(x.c.statut === "FINALISEE") - Number(y.c.statut === "FINALISEE") || y.p.montant - x.p.montant);
  const prenom = (v) => (equipe.find((p) => p.valeur === v)?.nom || v || "").split(" ")[0];
  const colonnes = "grid grid-cols-[minmax(0,1.6fr)_130px_150px_100px] gap-3 max-md:grid-cols-[minmax(0,1fr)_84px]";
  return (
    <Fenetre titre={vu === moi ? "Mes honoraires" : `Les honoraires de ${prenom(vu)}`}
      sous={`${eurosPleins(h.total)} si tout va au bout${h.acquis ? `, dont ${eurosPleins(h.acquis)} acquis` : ""} · ${h.deals} deal${h.deals > 1 ? "s" : ""}`} onFermer={onFermer}>
      {equipe.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="La personne">
          {equipe.map((p) => (
            <button key={p.valeur} type="button" onClick={() => setVu(p.valeur)} aria-pressed={vu === p.valeur}
              className={`h-8 rounded-full px-3.5 text-[13px] transition-colors ${vu === p.valeur ? "bg-relief text-encre" : "border border-trait text-ardoise hover:text-encre"}`} style={vu === p.valeur ? undefined : TRANSPARENT}>
              {p.nom.split(" ")[0]}{p.valeur === moi ? " (moi)" : ""}
            </button>
          ))}
        </div>
      )}
      {h.saisi && h.saisi.total !== h.prevision && (
        <p className="m-0 mb-4 rounded-[14px] bg-relief px-4 py-3 text-[13.5px] text-ardoise">
          Montant saisi à la main dans le Suivi : <span className="text-encre">{h.saisi.detail} = {eurosPleins(h.saisi.total)}</span>. Il passe devant le calcul du barème ({eurosPleins(h.prevision)}), détaillé ci-dessous.
        </p>
      )}
      <div className={`${colonnes} border-b border-trait pb-2 text-[12.5px] text-ardoise`}>
        <span>Deal</span><span className="max-md:hidden">Étape</span><span className="max-md:hidden">Rôle</span><span className="text-right">Prime</span>
      </div>
      {!lignes.length && <p className="m-0 py-4 text-[14px] text-ardoise">Aucun deal en cours ni finalisé.</p>}
      {lignes.map(({ c, p }) => (
        <button key={`${c.objet}:${c.id}`} type="button" onClick={() => onOuvrir(c)} className={`${colonnes} w-full items-baseline border-b border-trait py-2.5 text-left text-[14px] transition-colors hover:bg-encre/[0.04]`} style={TRANSPARENT}>
          <span className="min-w-0">
            <span className="block truncate text-encre">{c.clients || c.nom}</span>
            <span className="block truncate text-[12.5px] text-ardoise">{c.dossier || c.bien || c.nom}<span className="md:hidden"> · {ROLES[p.role]}, {rangDe(p.rang)}</span></span>
          </span>
          <span className={`truncate max-md:hidden ${c.statut === "FINALISEE" ? "text-pos" : "text-ardoise"}`}>{c.statut === "FINALISEE" ? "Acquis" : titres[c.statut] || "Sans statut"}</span>
          <span className="truncate text-ardoise max-md:hidden">{ROLES[p.role]} · {rangDe(p.rang)}</span>
          <span className={`text-right tabular-nums ${c.statut === "FINALISEE" ? "text-pos" : "text-encre"}`}>{eurosPleins(p.montant)}</span>
        </button>
      ))}
      {lignes.length > 0 && (
        <div className={`${colonnes} py-3 text-[14px]`}>
          <span className="text-encre">Total{h.saisi && h.saisi.total !== h.prevision ? " du barème" : ""}</span><span className="max-md:hidden" /><span className="max-md:hidden" />
          <span className="text-right font-titre text-[18px] tabular-nums text-encre">{eurosPleins(h.prevision)}</span>
        </div>
      )}
      {b && (
        <div className="mt-4 flex flex-col gap-1.5 rounded-[16px] bg-relief px-5 py-4 text-[13.5px] text-ardoise">
          <span className="text-encre">Le barème, par deal qui va au bout</span>
          <span>Seul sur le deal : {eurosPleins(b.seul[0])} · leader : {eurosPleins(b.leader[0])} · co-leader : {eurosPleins(b.coleader[0])}.</span>
          <span>À partir de son {b.palier}e projet : {eurosPleins(b.seul[1])}, {eurosPleins(b.leader[1])} et {eurosPleins(b.coleader[1])}.</span>
          <span>Le leader est le premier nommé dans le Suivi, le co-leader le second. Un deal arrêté ne rapporte rien et ne compte pas.</span>
        </div>
      )}
    </Fenetre>
  );
}

/**
 * La courbe des honoraires : ses primes (celles de l'équipe s'il n'en est pas) sur les deals entrés, cumulées semaine après
 * semaine sur les huit dernières, sans les deals arrêtés : on voit le total grossir à chaque LOI.
 */
function courbeHonoraires(data, moi) {
  const arrets = new Set((data?.arrets || []).map((a) => a.cle));
  const primes = (data?.cartes || []).filter((c) => !arrets.has(c.statut))
    .flatMap((c) => (c.primes || []).filter((x) => !moi || x.nom === moi).map((x) => ({ le: String(c.cree_le || ""), montant: x.montant || 0 })));
  if (!primes.length) return null;
  const jour = (n) => new Date(Date.now() - n * 7 * 86400000).toISOString().slice(0, 10);
  return Array.from({ length: 8 }, (_, k) => primes.filter((x) => x.le && x.le <= jour(7 - k)).reduce((t, x) => t + x.montant, 0));
}

/**
 * Le tableau des projets en cours (14 déc. 2026, Jules : « une ligne par admin : son nom, puis leader, co-leader, avec le
 * nombre de dossiers où il est leader, co-leader, etc. ») : sur les deals ni finalisés ni arrêtés, le leader est le premier
 * nommé dans « Suivi par », le co-leader le second, « Seul » quand il est seul nommé (comme le barème des honoraires).
 * Une ligne se déplie sur ses deals ; un clic sur un deal ouvre sa fiche.
 */
function TableauProjets({ cartes, etapes, onOuvrir }) {
  const [ouvert, setOuvert] = useState(null);
  const rang = Object.fromEntries(etapes.map((e, i) => [e.cle, i]));
  const enCours = cartes.filter((c) => c.statut !== "FINALISEE" && (c.statut == null || c.statut in rang))
    .sort((a, b) => (rang[a.statut] ?? 99) - (rang[b.statut] ?? 99) || String(a.nom).localeCompare(String(b.nom), "fr"));
  const par = {};
  let sansSuivi = 0;
  for (const c of enCours) {
    const qui = (c.suivi_par || []).slice(0, 2);
    if (!qui.length) sansSuivi += 1;
    qui.forEach((nom, i) => {
      const role = qui.length === 1 ? "seul" : i === 0 ? "leader" : "coleader";
      const x = par[nom] || (par[nom] = { nom, leader: 0, coleader: 0, seul: 0, deals: [] });
      x[role] += 1;
      x.deals.push({ c, role });
    });
  }
  const lignes = Object.values(par).sort((a, b) => b.deals.length - a.deals.length || a.nom.localeCompare(b.nom, "fr"));
  if (!lignes.length) return <p className="m-0 py-6 text-[14px] text-ardoise">Aucun projet en cours.</p>;
  const chiffre = (n) => (n ? n : <span className="text-brume">0</span>);
  const ROLE = { leader: "Leader", coleader: "Co-leader", seul: "Seul" };
  return (
    <>
      <table className="w-full border-collapse border-y border-trait text-left text-[14px]">
        <thead>
          <tr className="text-[13.5px] text-ardoise">
            <th className="py-2.5 pr-4 font-normal">Nom</th>
            <th className="w-[110px] py-2.5 pr-4 text-right font-normal">Leader</th>
            <th className="w-[110px] py-2.5 pr-4 text-right font-normal">Co-leader</th>
            <th className="w-[110px] py-2.5 pr-4 text-right font-normal">Seul</th>
            <th className="w-[110px] py-2.5 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((p) => (
            <React.Fragment key={p.nom}>
              <tr onClick={() => setOuvert(ouvert === p.nom ? null : p.nom)} aria-expanded={ouvert === p.nom}
                className="cursor-pointer border-t border-trait transition-colors hover:bg-encre/[0.04]">
                <td className="py-3 pr-4 text-encre">{nomPropre(p.nom)}</td>
                <td className="py-3 pr-4 text-right tabular-nums text-encre">{chiffre(p.leader)}</td>
                <td className="py-3 pr-4 text-right tabular-nums text-encre">{chiffre(p.coleader)}</td>
                <td className="py-3 pr-4 text-right tabular-nums text-encre">{chiffre(p.seul)}</td>
                <td className="py-3 text-right tabular-nums text-encre">{p.deals.length}</td>
              </tr>
              {ouvert === p.nom && p.deals.map(({ c, role }) => (
                <tr key={`${c.objet}:${c.id}`} onClick={() => onOuvrir(c)} className="cursor-pointer text-[13.5px] transition-colors hover:bg-encre/[0.04]">
                  <td colSpan={4} className="py-1.5 pl-5 pr-4 text-ardoise">{c.nom}</td>
                  <td className="py-1.5 text-right text-brume">{ROLE[role]}</td>
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-3 text-[13px] text-ardoise">
        Un clic sur une ligne montre ses deals.{sansSuivi ? ` ${sansSuivi} ${sansSuivi > 1 ? "projets n'ont" : "projet n'a"} personne dans « Suivi par ».` : ""}
      </p>
    </>
  );
}

/** Moi ou l'équipe, gardé dans le navigateur d'une visite à l'autre. */
function useQuiGarde(cle) {
  const [qui, setQui] = useState(() => { try { return localStorage.getItem(cle) === "equipe" ? "equipe" : "moi"; } catch { return "moi"; } });
  const choisir = (v) => { setQui(v); try { localStorage.setItem(cle, v); } catch { /* navigation privée */ } };
  return [qui, choisir];
}
const sansAccentsBas = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
/** Les deals en cours chacun des 30 derniers jours (mois glissant, aujourd'hui en dernier) : ceux d'aujourd'hui déjà
 * ouverts ce jour-là. */
function enCoursGlissant(cartes, n = 30) {
  const ici = new Date();
  return Array.from({ length: n }, (_, i) => {
    const j = new Date(ici.getFullYear(), ici.getMonth(), ici.getDate() - (n - 1 - i)).toLocaleDateString("fr-CA");
    return cartes.filter((x) => !x.cree_le || x.cree_le <= j).length;
  });
}
/** Pure : cumulé jour après jour, les jours à venir (null) gardés vides. */
const cumule = (l) => { let t = 0; return l ? l.map((v) => (v == null ? null : (t += v))) : null; };
/** Les deals d'une personne : ceux où l'un de ses noms (equipe.json du CRM) est dans « Suivi par ». */
const sontAMoi = (cartes, noms) => { const n = new Set((noms || []).map(sansAccentsBas)); return cartes.filter((x) => (x.suivi_par || []).some((y) => n.has(sansAccentsBas(y)))); };
const useChiffresEquipe = () => useQuery({ queryKey: ["dashboard-equipe-chiffres"], ...avecGarde("chiffres-equipe", () => base44.request("GET", "/api/dashboard-equipe/chiffres")), staleTime: 60_000 });

/** Moi / Équipe, une fois pour toute la Vue d'ensemble (17 déc. 2026, Jules : « un moyen de changer, quelque part, pour voir
 * les stats de l'équipe ou les siennes ; ça vaut aussi pour les transactions »). */
function ChoixQui({ qui, onQui }) {
  return <ChoixSimple label="Moi ou l'équipe" choix={[["moi", "Moi"], ["equipe", "Équipe"]]} valeur={qui} onChoisir={onQui} />;
}

function Chiffres({ transactions, onDeal, qui }) {
  const navigate = useNavigate();
  const { cachee } = usePartiesCachees();
  const { data: c } = useChiffresEquipe();
  const { data: tr, isLoading } = transactions;
  const t = tr?.configure !== false ? tr?.totaux : null;
  const attente = isLoading ? "…" : "—";
  // Moi ou l'équipe, choisi au-dessus de la bande pour toute la vue.
  const enCours = (tr?.cartes || []).filter((x) => etatTransaction(x) === "en_cours");
  const dossiersVus = qui === "moi" ? sontAMoi(enCours, c?.mes_noms) : enCours;
  const fichesVues = qui === "moi" ? c?.fiches : c?.fiches_equipe;
  const presMoi = c?.presentations_moi || null;
  const presVues = qui === "moi" && presMoi ? presMoi : c?.presentations_equipe || c?.presentations;
  // L'ordre de Jules (12 déc. 2026) : Deals en cours (ou l'objectif), Fiches reçues, Présentations ; plus de « / 8 » ni de Relances.
  const cases = [
    // Plus d'Honoraires (14 déc. 2026, Jules : « dans le dashboard enlève honoraires ») ; leur calcul et leur détail
    // (courbeHonoraires, DetailHonoraires) restent dans ce fichier, plus montés.
    // L'objectif à la place des deals en cours (13 déc. 2026, Jules : « tu mets juste le pourcentage de l'objectif, et dès
    // qu'on clique dessus on voit le détail ») : le pourcentage touché, et au clic la question avec son calcul projet par
    // projet. Qui n'a pas d'objectif (hors équipe des primes) garde les deals en cours.
    // Puis par paliers de 1 000 € (même jour, Jules : « 0 % d'un truc énorme, c'est déprimant ; un pourcentage sur le premier
    // milestone, avec une date » ; « les honoraires qu'on toucherait si tous les projets allaient au bout, comme s'ils
    // l'avaient ») : objectif-calcul.js, palierObjectif.
    // Projets en cours à la place de l'objectif et des deals (14 déc. 2026, Jules : « plutôt projets en cours, on a le compte, et
    // un tableau avec une colonne nom, une leader, une co-leader, et à droite deal, le nom du truc ») : le compte des deals ni
    // finalisés ni arrêtés, et au clic leur tableau. L'objectif reste dans sa fenêtre (question à confirmer) et sur Objectifs.
    // Le chiffre seul, sans la part qui va à l'acte (17 déc. 2026, Jules) ; le graphique de chaque case sur sa moitié droite,
    // jusqu'au bord, sur le mois glissant (30 jours, aujourd'hui à droite : plus de vide pour les jours à venir), cumulé pour
    // les fiches et les présentations.
    { id: "dashboard.case_projets", label: qui === "moi" ? "Mes projets en cours" : "Projets en cours de l'équipe", valeur: t ? dossiersVus.length : attente,
      aide: "Voir les projets en cours : leader, co-leader et deal", ouvrir: () => document.getElementById("projets-en-cours")?.scrollIntoView({ behavior: "smooth", block: "start" }), graphe: t ? enCoursGlissant(dossiersVus) : null },
    // La Mémoire plutôt que Statistiques (13 déc. 2026, Jules : « on va faire un truc de statistiques avancées de toute façon »).
    { id: "dashboard.case_fiches", label: "Fiches reçues", valeur: fichesVues ? fichesVues.cette_semaine : "…", sous: "cette semaine", graphe: cumule(c?.fiches_mois?.[qui === "moi" ? "moi" : "equipe"]),
      aide: "Les fiches reçues, dans la Mémoire", ouvrir: () => navigate(createPageUrl("MemoireKlocka")) },
    { id: "dashboard.case_presentations", label: "Présentations", valeur: presVues ? presVues.fait : "…", sous: "cette semaine", graphe: cumule(c?.presentations_mois?.[qui === "moi" && presMoi ? "moi" : "equipe"]),
      aide: "Les projets présentés depuis lundi : le chiffre de la semaine", ouvrir: () => navigate(createPageUrl("Objectifs")),
      reglage: qui === "moi" && presVues?.ajustable ? <Fleches fait={presVues.fait} /> : null },
  ];
  // La bande en haut, revenue le 17 déc. 2026 (Jules : « reviens à l'ancienne version : les chiffres en haut, le kanban
  // dessous, Nos clients en dessous ; c'est plus simple ») ; la colonne de cartes Moi / Équipe essayée le même jour est retirée.
  // Les parties cachées par Jules à toute l'équipe (18 déc. 2026, components/ReglagesParties.jsx).
  const visibles = cases.filter((x) => !cachee(x.id));
  return (
    <>
      {visibles.length > 0 && <Bande cases={visibles} />}
      {/* Les projets en cours à même la page, sous la bande (18 déc. 2026, Jules : « le voir plus directement, il faut que ça
          se voie ») ; avant, dans une fenêtre au clic sur la case, qui y descend désormais. */}
      {t && !cachee("dashboard.projets_en_cours") && (
        <section id="projets-en-cours" aria-label="Les projets en cours" className="flex scroll-mt-6 flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Projets en cours</h2>
            <span className="text-[13px] text-ardoise">{t.en_cours.nombre} projets · qui les suit, en leader, en co-leader ou seul</span>
          </div>
          <TableauProjets cartes={tr.cartes || []} etapes={tr.etapes || []} onOuvrir={(x) => onDeal(`${x.objet}:${x.id}`)} />
        </section>
      )}
    </>
  );
}

const VIDE_DEALS = { en_cours: "Aucun deal en cours.", finalisees: "Aucun deal finalisé.", abandonnees: "Aucun deal abandonné." };

/** Les deals de la Vue d'ensemble (12 déc. 2026, Jules : « à la place de Maintenant, le kanban »). Le 17 déc. 2026, après
 * plusieurs essais, revenu à l'ancienne version (kanban compact en colonnes, ou Tableau), sans le grand écran. */
// `reglages` ({ vue, etat, annee }) : posés par l'onglet Transactions, qui a sa propre barre (20 déc. 2026, Jules : « trop
// de menus ») ; la ligne de choix d'ici disparaît alors.
function Deals({ transactions, onDeal, qui = "equipe", onQui = null, reglages = null }) {
  const { data, isLoading } = transactions;
  const { data: chiffres } = useChiffresEquipe();
  // Kanban ou Tableau, le choix gardé d'une visite à l'autre. Le Kanban est en couloirs depuis le 17 déc. 2026 (Jules : « le
  // truc couloir dans le Kanban ; Tableau, le tableau actuel ; enlève le grand écran, ça sert à rien »).
  const [vueLocale, setVue] = useState(() => { try { return localStorage.getItem("dashboard-deals-vue") === "tableau" ? "tableau" : "kanban"; } catch { return "kanban"; } });
  const choisir = (v) => { setVue(v); try { localStorage.setItem("dashboard-deals-vue", v); } catch { /* navigation privée */ } };
  const [anneeLocale, setAnnee] = useState(null);
  const [etatLocal, setEtat] = useState("en_cours");
  const vue = reglages?.vue || vueLocale;
  const annee = reglages ? reglages.annee : anneeLocale;
  const etat = reglages?.etat || etatLocal;
  const pret = data && data.configure !== false && !reglages;
  // Moi : seulement les deals où je suis dans « Suivi par » (17 déc. 2026, Jules : « ça vaut aussi pour les transactions »).
  const cartes = qui === "moi" ? sontAMoi(data?.cartes || [], chiffres?.mes_noms) : data?.cartes || [];
  const ouvrir = (c) => onDeal(`${c.objet}:${c.id}`);
  const supprimer = useSupprimerTransaction();
  // Le kanban montre ce que montre le tableau (17 déc. 2026, Jules) : les cartes de l'état et de l'année choisis, et les
  // colonnes de cet état (en cours : les étapes jusqu'au compromis ; finalisées : Finalisée ; abandonnées : les arrêts).
  const cartesKanban = cartes.filter((c) => etatTransaction(c) === etat && (!annee || c.annee === annee));
  const colonnesKanban = [...(data?.etapes || []), ...(data?.arrets || [])].filter((col) => etatTransaction({ statut: col.cle }) === etat);
  const totauxKanban = Object.fromEntries(colonnesKanban.map((col) => {
    const l = cartesKanban.filter((c) => (c.statut || "sans") === col.cle);
    return [col.cle, { nombre: l.length, honoraires: l.reduce((t, c) => t + (c.honoraires || 0), 0) }];
  }));
  return (
    <section className="flex flex-col" aria-label="Les deals">
      {pret && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {/* Les années sur la même ligne que Kanban / Tableau, sans capsule autour (16 déc. 2026, Jules). */}
          {/* Plus de « Toutes » (16 déc. 2026, Jules) : sans année choisie, tout se voit ; un second clic sur l'année la retire. */}
          {/* L'état et l'année sur les deux vues, Kanban et Tableau : seule la vue change (17 déc. 2026, Jules). */}
          {/* À qui sont les deals, sur leur ligne (20 déc. 2026, Jules : « je dois voir toutes les transactions ; ah, c'est
              peut-être juste moi ; ça prête à confusion ») : le même choix que Moi / Équipe en haut, dit en clair ici. */}
          {onQui && <><ChoixSimple label="Les deals de qui" choix={[["moi", "Les miens"], ["equipe", "Toute l'équipe"]]} valeur={qui} onChoisir={onQui} />
            <span aria-hidden className="mx-1 h-5 w-px bg-trait" /></>}
          <ChoixSimple label="État des transactions" choix={ETATS_TRANSACTION} valeur={etat} onChoisir={setEtat} />
          <span aria-hidden className="mx-1 h-5 w-px bg-trait" />
          <ChoixSimple label="Année des transactions" choix={anneesDe(cartes).map((y) => [y, String(y)])} valeur={annee} onChoisir={(y) => setAnnee((a) => (a === y ? null : y))} />
          <span className="flex-1" />
          <ChoixSimple label="Vue des deals" choix={[["kanban", "Kanban"], ["tableau", "Tableau"]]} valeur={vue} onChoisir={choisir} />
        </div>
      )}
      {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
        : !data || data.configure === false ? <p className="m-0 py-6 text-[14px] text-ardoise">Twenty ne répond pas : les deals ne se lisent pas.</p>
        // Kanban / Tableau, l'état, l'année, Moi / Équipe : le contenu se lève en douceur (18 déc. 2026).
        : vue === "tableau" ? <div key={`t-${etat}-${annee}-${qui}`} className="k-doux"><ListeTransactions annee={annee} etat={etat} cartes={cartes} onOuvrir={ouvrir} onSupprimer={supprimer} /></div>
        // Le kanban en colonnes, comme avant (17 déc. 2026, Jules : « reviens à l'ancienne version ») : deux cartes par
        // colonne, la suite en faisant défiler la colonne ; les couloirs restent sur la planche /PlancheTransactions.
        // Aucun deal à cet état : une ligne au lieu de quatre colonnes vides (18 déc. 2026, Jules).
        : !cartesKanban.length ? <p key={`v-${etat}-${annee}-${qui}`} className="k-doux m-0 py-3 text-[14px] text-ardoise">{qui === "moi" ? `${(VIDE_DEALS[etat] || "Aucun deal ici.").replace(/\.$/, "")} à ton nom : « Toute l'équipe » montre les autres.` : VIDE_DEALS[etat] || "Aucun deal ici."}</p>
        : <div key={`k-${etat}-${annee}-${qui}`} className="k-doux"><TableauTransactions compact colonnes={colonnesKanban} cartes={cartesKanban} parColonne={totauxKanban} survol={null} zone={() => ({})} onGlisser={() => {}}
            onOuvrir={ouvrir} onNouvelle={() => {}} onSupprimer={supprimer} /></div>}
    </section>
  );
}

// « Bruno THIRIET » → « Bruno Thiriet » : Twenty garde souvent le nom en capitales.
const nomPropre = (nom) => String(nom || "").split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join("");


/**
 * Nos clients (13 déc. 2026, Jules : « pas Clients à servir : Nos clients ; des cartes plus en hauteur qu'en largeur, cinq
 * par ligne ; un clic, et on est dans sa fiche »). Les clients en cours de Twenty. Retirés puis remis le 17 déc. 2026 (Jules :
 * « reviens à l'ancienne version, et en dessous Nos clients »). La carte, plus petite depuis le 16 déc. (Jules : « pas
 * besoin de la tête ni de "Stratégie 12 décembre" ; son nom, son budget, un petit résumé ») : le nom et le statut, le budget
 * et la ville, trois lignes de résumé (sa stratégie, sinon l'information du CRM), qui le suit.
 */
function CarteClient({ c, onOuvrir }) {
  const nom = nomPropre(c.nom);
  const resume = c.strategie?.resume || c.information || "";
  return (
    <button type="button" onClick={onOuvrir} title="Ouvrir sa fiche"
      className="group flex min-w-0 flex-col rounded-[18px] bg-carte p-4 text-left transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-carte-survol">
      {/* L'étape sous le nom, en entier (18 déc. 2026, Jules : « Stratégie en … » coupé à côté du nom). */}
      <span className="line-clamp-2 text-[16px] font-medium leading-[1.25] text-encre">{nom}</span>
      {c.statut && <span className="mt-1.5 self-start whitespace-nowrap rounded-full bg-encre/[0.06] px-2.5 py-0.5 text-[11.5px] text-craie">{c.statut}</span>}
      {(c.budget || c.lieu) && (
        <span className="mt-1 flex min-w-0 items-baseline gap-1.5">
          {c.budget ? <span className="flex-none font-[family-name:var(--k-police-titre)] text-[15px] text-encre">{kEuros(c.budget)}</span> : null}
          {c.lieu && <span className="truncate text-[12.5px] text-brume">{c.budget ? "· " : ""}{c.lieu}</span>}
        </span>
      )}
      <span className={`mt-3 line-clamp-3 h-[56px] text-[12.5px] leading-[1.5] ${resume ? "text-ardoise" : "text-brume"}`}>{resume || "Pas encore de résumé."}</span>
      {c.suivi_par.length > 0 && (
        <span className="mt-3 flex -space-x-1.5" title={`Suivi par ${c.suivi_par.join(", ")}`}>
          {c.suivi_par.slice(0, 3).map((q) => (
            <span key={q} className="grid h-6 w-6 place-items-center rounded-full bg-relief text-[9.5px] font-semibold text-craie ring-2 ring-ctl transition-[box-shadow] group-hover:ring-seg-on">{initialesDe(q)}</span>
          ))}
        </span>
      )}
    </button>
  );
}

function NosClients() {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard-equipe-clients"], ...avecGarde("clients-equipe", () => base44.request("GET", "/api/dashboard-equipe/clients")), staleTime: 60_000 });
  const clients = data?.clients || [];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="k-section-titre m-0">Nos clients</h2>
        <button type="button" onClick={() => navigate(`${createPageUrl("DashboardEquipe")}?vue=clients`)} className="inline-flex items-center gap-1 text-[13px] text-ardoise transition-colors hover:text-encre" style={TRANSPARENT}>
          Tous les clients<ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
      {isLoading && <p className="m-0 py-4 text-[14px] text-ardoise">Lecture des clients dans Twenty…</p>}
      {data?.ok && data.twenty === false && <p className="m-0 py-4 text-[14px] text-ardoise">Twenty ne répond pas : les clients ne se lisent pas.</p>}
      {data?.ok && data.twenty !== false && !clients.length && <p className="m-0 py-4 text-[14px] text-ardoise">Aucun client en cours dans Twenty.</p>}
      {clients.length > 0 && (
        <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-md:grid-cols-2 max-[480px]:grid-cols-1">
          {clients.map((c) => <CarteClient key={c.id} c={c} onOuvrir={() => ouvrirFiche(c.cle, { nom: c.nom, crm: { objet: "clients", id: c.id }, onglet: "resume" })} />)}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Mon objectif (13 déc. 2026, Jules : « la première fois qu'on arrive sur le Dashboard, pour Coralie, Maxime, Nora et
// Jules, ça demande, avant de commencer, quels sont vos objectifs de commission ? On sélectionne, on voit le résultat, et
// ça nous montre ce qu'on doit faire »). Puis (même jour : « le breakdown de chaque deal ; ceux en transaction ne vont pas
// tous au bout ; les parts seul, leader, co-leader qu'on peut changer ; qu'il n'y ait pas d'ambiguïté ») : le calcul est
// celui de server/objectif-calcul.js, refait ici à chaque clic, en trois temps écrits à l'écran : projet par projet,
// combien en transaction, ce qu'il faut en amont.
// ---------------------------------------------------------------------------

const PLUS_TARD = "klocka-objectif-plus-tard";
const nb = (n) => (n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const pctRond = (x) => `${Math.round((x || 0) * 100)} %`;
const MOT_ROLE = Object.fromEntries(ROLES_OBJECTIF);
const rangLisible = (r) => (r === 1 ? "1er" : `${r}e`);
const useMonObjectif = () => useQuery({
  queryKey: ["mon-objectif"],
  queryFn: () => base44.request("GET", "/api/objectifs/mien"),
  staleTime: 60_000, retry: false,
});
// L'échéance (13 déc. 2026, Jules : « jusqu'à quand on veut le faire, pas forcément sur 12 mois »).
const ECHEANCES = [[3, "3 mois"], [6, "6 mois"], [12, "1 an"]];
const dansMois = (aujourdhui, n) => {
  const d = new Date(`${aujourdhui}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
const dateMoyenne = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const dateLongue = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
// Les étapes en amont, de la transaction à la fiche : [clé du rythme, clé du total, mot].
const LIGNES_OBJECTIF = [["transactions", "a_ouvrir", "Projets à mettre en transaction"], ["projets", "presentes", "Projets présentés"], ["dossiers", "dossiers", "Dossiers pré-analysés"], ["fiches", "fiches", "Fiches reçues"]];
const ETAPE_TITRE = "m-0 font-titre text-[16px] font-medium leading-6 text-encre";

/** Les parts seul / leader / co-leader : celles de l'historique d'abord, par dizaines ; un pas pris à la plus grande des autres. */
function Parts({ parts, historique, onChange }) {
  const c = historique.compte;
  const fois = ROLES_OBJECTIF.filter(([k]) => c[k]).map(([k, mot]) => `${c[k]} fois ${mot.toLowerCase()}`);
  const plus = (k) => {
    if (parts[k] >= 100) return;
    const donneur = ROLES_OBJECTIF.map(([x]) => x).filter((x) => x !== k && parts[x] > 0).sort((a, b) => parts[b] - parts[a])[0];
    if (donneur) onChange({ ...parts, [k]: parts[k] + 10, [donneur]: parts[donneur] - 10 });
  };
  const moins = (k) => {
    if (parts[k] <= 0) return;
    const receveur = k === "seul" ? "leader" : "seul";
    onChange({ ...parts, [k]: parts[k] - 10, [receveur]: parts[receveur] + 10 });
  };
  const change = ROLES_OBJECTIF.some(([k]) => parts[k] !== historique.parts[k]);
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[14px] text-ardoise">Seul, leader ou co-leader ?</span>
      <p className="m-0 text-[13.5px] leading-5 text-craie">
        {fois.length
          ? <>Sur le Suivi des transactions, tu as été {fois.join(", ")}. Je préconise ces parts ; change-les si tu veux faire plus en solo ou en leader.</>
          : <>Pas encore de transaction à ton nom : je compte tout seul. Change les parts si tu feras des projets à deux.</>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {ROLES_OBJECTIF.map(([k, mot]) => (
          <span key={k} className="flex h-11 items-center gap-1 rounded-full bg-ctl pl-4 pr-1.5">
            <span className="mr-1 text-[15px] text-encre">{mot}</span>
            <span className="w-[46px] text-right font-titre text-[16px] tabular-nums text-encre">{parts[k]} %</span>
            <button type="button" onClick={() => moins(k)} disabled={parts[k] <= 0} aria-label={`${mot} : moins`} className="grid h-8 w-8 place-items-center rounded-full text-[17px] text-encre transition-colors hover:bg-seg-on disabled:opacity-30" style={TRANSPARENT}>−</button>
            <button type="button" onClick={() => plus(k)} disabled={parts[k] >= 100} aria-label={`${mot} : plus`} className="grid h-8 w-8 place-items-center rounded-full text-[17px] text-encre transition-colors hover:bg-seg-on disabled:opacity-30" style={TRANSPARENT}>+</button>
          </span>
        ))}
        {change && <button type="button" onClick={() => onChange(historique.parts)} className="text-[13px] text-ardoise underline-offset-2 hover:text-encre hover:underline" style={TRANSPARENT}>Revenir à mon historique</button>}
      </div>
    </div>
  );
}

/** Le plan en trois temps : projet par projet, combien en transaction, ce qu'il faut en amont. */
function PlanObjectif({ plan, echeance, taux }) {
  if (!plan) return <p className="m-0 py-6 text-center text-[14px] text-ardoise">Choisis un montant et une échéance : on te montre ce qu'ils demandent.</p>;
  return (
    <div className="flex flex-col gap-6 rounded-[18px] bg-relief px-5 py-5">
      <section className="flex flex-col gap-2">
        <h3 className={ETAPE_TITRE}>1. Projet par projet</h3>
        <p className="m-0 text-[14px] leading-[21px] text-craie">
          Pour <span className="text-encre">{eurosPleins(plan.montant)}</span> d'ici le <span className="text-encre">{dateLongue(echeance)}</span>,
          il faut que <span className="font-titre text-[22px] tabular-nums text-encre">{plan.au_bout}</span> projet{plan.au_bout > 1 ? "s" : ""} aille{plan.au_bout > 1 ? "nt" : ""} au bout.
          Une prime se touche quand le projet va au bout, au barème, selon ton rôle et ton rang (plus haute dès le 6e projet).
        </p>
        <div className="overflow-x-auto">
          <table className={TABLEAU.table}>
            <thead>
              <tr className="text-left">
                <th className={TABLEAU.th}>Projet</th>
                <th className={TABLEAU.th}>Rôle</th>
                <th className={`${TABLEAU.th} text-right`}>Prime</th>
                <th className={`${TABLEAU.th} text-right`}>Cumul</th>
              </tr>
            </thead>
            <tbody>
              {plan.lignes.map((l) => (
                <tr key={`${l.deja ? "d" : "n"}${l.rang}`} className={TABLEAU.ligne}>
                  <td className={TABLEAU.td}>{rangLisible(l.rang)} projet{l.deja && <span className="ml-2 text-[13px] text-ardoise">{l.nom || "déjà"} · déjà en transaction</span>}</td>
                  <td className={TABLEAU.td}>{MOT_ROLE[l.role]}</td>
                  <td className={`${TABLEAU.td} text-right`}>{eurosPleins(l.prime)}</td>
                  <td className={`${TABLEAU.td} text-right`}>{eurosPleins(l.cumul)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className={ETAPE_TITRE}>2. Combien en transaction</h3>
        <p className="m-0 text-[14px] leading-[21px] text-craie">
          Tous les projets en transaction ne vont pas au bout : <span className="text-encre">{pctRond(taux.au_bout)}</span> y vont
          {taux.au_bout_mesure
            ? `. Dans Twenty, sur les ${taux.terminees} transactions dont on connaît la fin, ${taux.finalisees} sont allées jusqu'à l'acte et ${taux.arretees} se sont arrêtées (avortée, offre refusée, financement refusé)${taux.en_cours ? ` ; les ${taux.en_cours} encore en cours ne comptent pas, leur fin n'est pas connue` : ""}`
            : " (une sur trois : pas encore assez de transactions finies pour le mesurer)"}.
          Pour {plan.au_bout} projet{plan.au_bout > 1 ? "s" : ""} au bout, il en faut <span className="text-encre">{plan.en_transaction}</span> en transaction
          ({plan.au_bout} ÷ {pctRond(taux.au_bout)}).
          {plan.deja_en_transaction > 0 && <> Tu en as déjà {plan.deja_en_transaction}.</>}
          {" "}Il en reste <span className="font-titre text-[22px] tabular-nums text-encre">{plan.a_ouvrir}</span> à mettre en transaction.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className={ETAPE_TITRE}>3. Ce qu'il faut en amont</h3>
        <table className={TABLEAU.table}>
          <thead>
            <tr className="text-left">
              <th className={TABLEAU.th} />
              <th className={`${TABLEAU.th} text-right`}>Au total</th>
              <th className={`${TABLEAU.th} text-right`}>Chaque semaine</th>
            </tr>
          </thead>
          <tbody>
            {LIGNES_OBJECTIF.map(([s, total, mot]) => (
              <tr key={s} className={TABLEAU.ligne}>
                <td className={TABLEAU.td}>{mot}</td>
                <td className={`${TABLEAU.td} text-right`}>{nb(plan[total])}</td>
                <td className={`${TABLEAU.td} text-right font-titre text-[20px]`}>{nb(plan.semaine?.[s])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 text-[12.5px] leading-[18px] text-ardoise">
          Sur {plan.semaines} semaine{plan.semaines > 1 ? "s" : ""}. {pctRond(taux.transaction_par_projet)} des projets présentés passent en transaction
          {taux.transaction_par_projet_mesure ? ` (${taux.creees12} transactions pour ${taux.projets12} projets présentés sur 12 mois, Twenty)` : " (un sur quatre, faute de mesure)"} ;
          dossiers et fiches sur les moyennes de l'équipe ({pctRond(taux.projet_par_dossier)} des dossiers deviennent des projets, {pctRond(taux.dossier_par_fiche)} des fiches des dossiers).
        </p>
      </section>
    </div>
  );
}

/** Les paliers de l'objectif (13 déc. 2026, Jules : « dès qu'on clique, on doit voir clairement les paliers ; beaucoup plus
 *  simple à comprendre ») : une ligne par palier de 1 000 €, avec sa date et les projets de plus à mettre en transaction ;
 *  le palier en cours en relief avec sa jauge. Le calcul détaillé reste derrière « Changer mon objectif ». */
function PaliersObjectif({ d, onChanger, onFermer }) {
  const moi = d.moi;
  const p = moi.palier;
  return (
    <Fenetre titre="Mon objectif" sous={`${eurosPleins(moi.objectif)} d'ici le ${dateLongue(moi.echeance)}`} onFermer={onFermer}>
      <div className="flex flex-col gap-5">
        <p className="m-0 text-[15px] leading-6 text-craie">
          Tu en es à <span className="text-encre">{eurosPleins(p.en_route)}</span>, en comptant tes projets en transaction comme s'ils allaient au bout.
          Pour chaque palier : la date à tenir, et combien de projets mettre en transaction d'ici là, à partir d'aujourd'hui.
        </p>
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          {p.paliers.map((x) => {
            const encours = !x.atteint && x.numero === p.numero;
            return (
              <li key={x.numero} className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-[14px] px-4 py-3 ${encours ? "bg-relief" : ""}`}>
                <span className={`grid h-7 w-7 place-items-center rounded-full text-[13px] tabular-nums ${x.atteint ? "bg-menthe text-fond" : encours ? "bg-encre text-fond" : "bg-ctl text-ardoise"}`}>
                  {x.atteint ? <Check className="h-4 w-4" strokeWidth={2.6} /> : x.numero}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={`text-[16px] tabular-nums ${x.atteint || encours ? "text-encre" : "text-craie"}`}>{eurosPleins(x.cible)}</span>
                  <span className="text-[13px] text-ardoise">
                    {x.atteint ? "Passé" : x.date ? `Avant le ${dateMoyenne(x.date)}` : "D'ici l'échéance"}
                  </span>
                </span>
                <span className="text-right text-[13.5px] text-ardoise max-md:col-start-2 max-md:-mt-1.5 max-md:text-left">
                  {x.atteint ? null : x.projets != null ? `+${x.projets} projet${x.projets > 1 ? "s" : ""} en transaction` : null}
                </span>
                {encours && (
                  <span className="col-span-3 flex items-center gap-3">
                    <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-encre/[0.08]" aria-hidden>
                      <span className="h-full rounded-full bg-menthe" style={{ width: `${p.pct * 100}%` }} />
                    </span>
                    <span className="text-[13px] tabular-nums text-encre">{Math.round(p.pct * 100)} %</span>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <div className="flex items-center justify-between gap-3 max-md:flex-col max-md:items-stretch">
          <span className="text-[13px] leading-5 text-ardoise">Une prime se touche quand le projet va au bout : {pctRond(d.taux.au_bout)} des projets en transaction y vont.</span>
          <button type="button" onClick={onChanger} className="k-btn k-btn--secondaire h-11 flex-none px-5">Changer mon objectif</button>
        </div>
      </div>
    </Fenetre>
  );
}

/** La question de la première arrivée, et celle qu'on rouvre avec « Changer ». */
const AUTO_OBJECTIF = false;

function QuestionObjectif({ d, onFermer }) {
  const moi = d.moi;
  const queryClient = useQueryClient();
  const [choisi, setChoisi] = useState(moi.objectif || null);
  const [autre, setAutre] = useState(moi.objectif && !d.choix.includes(moi.objectif) ? String(moi.objectif) : "");
  const [fin, setFin] = useState(() => (moi.echeance && moi.echeance > d.aujourdhui ? moi.echeance : dansMois(d.aujourdhui, 12)));
  const [parts, setParts] = useState(moi.parts || moi.historique.parts);
  const finProposee = ECHEANCES.find(([n]) => dansMois(d.aujourdhui, n) === fin);
  const montantLibre = choisi != null && !d.choix.includes(choisi);
  // Un nouvel objectif part d'aujourd'hui : rien n'est encore touché pour lui.
  const plan = useMemo(() => (choisi ? planObjectif({ montant: choisi, acquis: 0, rang: moi.base.rang, enCours: moi.base.enCours, parts, taux: d.taux, semaines: semainesJusqua(d.aujourdhui, fin) }) : null),
    [choisi, parts, fin, moi.base, d.taux, d.aujourdhui]);
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    setEnvoi(true);
    try {
      await base44.request("PUT", "/api/objectifs", { body: { montant: choisi, echeance: fin, parts, confirme: true } });
      await queryClient.invalidateQueries({ queryKey: ["mon-objectif"] });
      queryClient.invalidateQueries({ queryKey: ["objectifs"] });
      onFermer();
    } catch (e) { toast.error(e?.message || "L'objectif n'a pas été enregistré."); } finally { setEnvoi(false); }
  };
  return (
    <Fenetre titre="Quel est ton objectif de commissions ?" onFermer={onFermer}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Le montant">
          {d.choix.map((x) => (
            <button key={x} type="button" aria-pressed={choisi === x} onClick={() => { setChoisi(x); setAutre(""); }}
              className="k-pastille-ronde k-pastille-ronde--texte !h-11 !px-5 !text-[16px] tabular-nums">{eurosPleins(x)}</button>
          ))}
          <label className={`flex h-11 items-center gap-1.5 rounded-full px-4 transition-colors ${montantLibre ? "bg-seg-on" : "bg-ctl"}`}>
            <input type="number" min="0" step="500" inputMode="numeric" value={autre} placeholder="Autre"
              onChange={(e) => { setAutre(e.target.value); const n = Math.round(Number(e.target.value)); setChoisi(n > 0 ? n : null); }}
              className="w-[96px] border-0 bg-transparent p-0 text-[16px] tabular-nums text-encre outline-none placeholder:text-ardoise [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" aria-label="Un autre montant" />
            <span className="text-[16px] text-ardoise">€</span>
          </label>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] text-ardoise">Jusqu'à quand ?</span>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="L'échéance">
            {ECHEANCES.map(([n, mot]) => (
              <button key={n} type="button" aria-pressed={finProposee?.[0] === n} onClick={() => setFin(dansMois(d.aujourdhui, n))}
                className="k-pastille-ronde k-pastille-ronde--texte !h-11 !px-5 !text-[16px]">{mot}</button>
            ))}
            <label className={`flex h-11 items-center gap-2 rounded-full px-4 transition-colors ${finProposee ? "bg-ctl" : "bg-seg-on"}`}>
              <span className="text-[14px] text-ardoise">Le</span>
              <input type="date" value={fin} min={dansMois(d.aujourdhui, 0)} onChange={(e) => e.target.value && e.target.value > d.aujourdhui && setFin(e.target.value)}
                className="border-0 bg-transparent p-0 text-[16px] tabular-nums text-encre outline-none [color-scheme:dark] [[data-theme=clair]_&]:[color-scheme:light]" aria-label="Une date" />
            </label>
          </div>
        </div>
        <Parts parts={parts} historique={moi.historique} onChange={setParts} />
        <PlanObjectif plan={plan} echeance={fin} taux={d.taux} />
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onFermer} className="k-btn k-btn--secondaire h-11 px-5">Plus tard</button>
          <button type="button" onClick={valider} disabled={!plan || envoi} className="k-btn k-btn--principal h-11 px-5 disabled:opacity-40">C'est mon objectif</button>
        </div>
      </div>
    </Fenetre>
  );
}

/**
 * Les têtes de la Ruche, à droite du titre Dashboard (18 déc. 2026, Jules : « juste les têtes, trois, rien d'autre ; pas de
 * fond ; ne change pas le titre ») : trois photos qui se chevauchent, celles de l'équipe en ligne d'abord, puis les dernières
 * venues ; un clic ouvre la Ruche. Posées hors du flux, le titre reste au centre.
 */
function TetesRuche({ onOuvrir }) {
  const { data } = useQuery({ queryKey: ["dashboard-equipe-plateau"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/plateau"), refetchInterval: 60_000 });
  const equipe = [...(data?.equipe || [])]
    .sort((a, b) => (b.en_ligne ? 1 : 0) - (a.en_ligne ? 1 : 0) || String(b.vu_le || b.derniere?.le || "").localeCompare(String(a.vu_le || a.derniere?.le || "")))
    .slice(0, 3);
  if (!equipe.length) return null;
  const enLigne = equipe.filter((e) => e.en_ligne).map((e) => e.prenom);
  return (
    <button type="button" onClick={onOuvrir} title={enLigne.length ? `En ligne : ${enLigne.join(", ")}. Ouvrir la Ruche` : "Ouvrir la Ruche"}
      aria-label="Ouvrir la Ruche" className="absolute left-full top-1/2 ml-4 flex -translate-y-1/2 -space-x-2 border-0 p-0" style={{ background: "transparent" }}>
      {equipe.map((e) => (
        <span key={e.email} className="grid h-8 w-8 place-items-center overflow-hidden rounded-full bg-ctl text-[12px] font-medium text-encre ring-2 ring-fond">
          {e.photo ? <img src={e.photo} alt="" className="h-full w-full object-cover" /> : String(e.prenom || "?").slice(0, 1)}
        </span>
      ))}
    </button>
  );
}

export default function DashboardEquipe() {
  // Le titre au centre, sans ligne dessous (12 déc. 2026, Jules : « mets Dashboard au centre, enlève le truc dessous »).
  // Les vues en pastilles sous le titre (voir VUES) ; `?vue=` garde le choix dans l'adresse.
  const transactions = useTransactions();
  const user = useUser();
  const [qui, choisirQui] = useQuiGarde("dashboard-qui");
  const [params, setParams] = useSearchParams();
  // Le menu du Dashboard (13 déc. 2026, Jules : « un menu sous Dashboard et Ruche : Statistiques ; Clients, comme dans la
  // partie Suivi ; Appels, encore comme dans Suivi ») : chaque mot ouvre sa vue dans la page (`?vue=`), aux dessins des
  // pages d'où elles viennent ; montrés à qui a ces pages ouvertes.
  const fermees = user?.pages_fermees || [];
  // Puis (13 déc. 2026, Jules : « juste le titre Dashboard, et en dessous un menu comme dans le simulateur : IA, Graphiques,
  // Revente, Négociation, Paramètres avancés ») : les vues passent en pastilles rondes à icône (`k-pastille-ronde`, celles de
  // SimulateurCadre), sous le titre seul.
  // Puis (16 déc. 2026, Jules : « le Dashboard, c'est le nouveau CRM de l'équipe ; Twenty, le back-end ») : Vue d'ensemble,
  // Statistiques, Clients, Agents ; la Ruche en dernier, sa place à trouver ; Appels sort du menu (Suivi > Appels le garde).
  // L'ordre du 17 déc. 2026 (Jules) : Vue d'ensemble, Clients, Agents, Statistiques, Ruche.
  const { cachee } = usePartiesCachees();
  // Transactions (20 déc. 2026, Jules : « déplace le Kanban dans un onglet Transactions, mais laisse un petit résumé dans
  // Vue d'ensemble ») : Priorités ou Étapes, et le panneau d'un deal à droite.
  const VUES = [["", "Vue d'ensemble", LayoutDashboard],
    ["transactions", "Transactions", Handshake],
    ["clients", "Clients", Users],
    ...(fermees.includes("Agents") ? [] : [["agents", "Agents", Contact]]),
    ...(fermees.includes("Statistiques") ? [] : [["statistiques", "Statistiques", ChartNoAxesColumnIncreasing]]),
    // Le Cerveau (19 déc. 2026, Jules : « une map entière de l'entreprise ») : components/dashboard/CarteCerveau.jsx.
    ["cerveau", "Cerveau", Brain],
    // Paul AI a quitté le Dashboard pour la page Assistant (20 déc. 2026, Jules) : components/dashboard/AssistantOuPaul.jsx.
    ["ruche", "Ruche", Orbit]].filter(([k]) => !k || !cachee(`vue.${k}`));
  const vue = VUES.some(([k]) => k === params.get("vue")) ? params.get("vue") : "";
  // La Ruche quitte le menu (18 déc. 2026, Jules, planche /PlancheChoix, choix A) : les têtes de qui est là, à droite du
  // titre Dashboard, l'ouvrent ; `?vue=ruche` reste son adresse.
  const VUES_MENU = VUES.filter(([k]) => k !== "ruche");
  const ruche = vue === "ruche";
  const aller = (v) => setParams(v ? { vue: v } : {}, { replace: true });
  // Le deal ouvert dans le panneau de droite de Transactions : `?vue=transactions&deal=objet:id` (le résumé de la Vue
  // d'ensemble y mène d'un clic).
  const ouvertCle = vue === "transactions" ? params.get("deal") : null;
  const ouvrirPanneau = (c) => setParams({ vue: "transactions", deal: `${c.objet}:${c.id}` }, { replace: true });
  const fermerPanneau = () => setParams({ vue: "transactions" }, { replace: true });
  // Supprimer depuis le Tableau ou la fiche (21 déc. 2026) : la corbeille de Twenty ; la fiche du deal supprimé se ferme.
  const supprimerTransaction = useSupprimerTransaction();
  const supprimerDeal = async (c) => {
    try { await supprimerTransaction(c); } catch (e) { toast.error(e?.message || "Pas supprimée"); throw e; }
    if (params.get("deal") === `${c.objet}:${c.id}`) setParams({ vue: "transactions" }, { replace: true });
    toast("Transaction supprimée : elle est dans la corbeille de Twenty");
  };
  const carteOuverte = ouvertCle ? (transactions.data?.cartes || []).find((c) => `${c.objet}:${c.id}` === ouvertCle) || null : null;
  // Moi : les deals où je suis dans « Suivi par », pour Priorités et le résumé, comme le Kanban.
  const { data: chiffresQui, isFetched: chiffresLus } = useChiffresEquipe();
  const cartesQui = qui === "moi" ? sontAMoi(transactions.data?.cartes || [], chiffresQui?.mes_noms) : transactions.data?.cartes || [];
  // À l'arrivée sur Transactions, une fiche déjà ouverte (20 déc. 2026, Jules : « lorsqu'on arrive sur la page, que ce soit
  // ouvert directement ») : le deal le plus pressant parmi les siens, sinon celui de l'équipe. Une fois par arrivée : la
  // fiche fermée reste fermée tant qu'on ne quitte pas l'onglet.
  const ouvertALArrivee = useRef(false);
  useEffect(() => {
    if (vue !== "transactions") { ouvertALArrivee.current = false; return; }
    if (ouvertALArrivee.current) return;
    if (params.get("deal")) { ouvertALArrivee.current = true; return; }
    const toutes = transactions.data?.cartes;
    if (!toutes?.length || !chiffresLus) return;
    const c = parPriorite(sontAMoi(toutes, chiffresQui?.mes_noms))[0] || parPriorite(toutes)[0];
    ouvertALArrivee.current = true;
    if (c) setParams({ vue: "transactions", deal: `${c.objet}:${c.id}` }, { replace: true });
  }, [vue, params, transactions.data, chiffresLus, chiffresQui, setParams]);
  // Le deal ouvert ; `?fiche=objet:id` (l'ancienne adresse /SuiviTransactions?fiche=… y mène) l'ouvre d'office.
  const [deal, setDeal] = useState(() => params.get("fiche"));
  // La question de l'objectif : d'office tant qu'il n'est pas confirmé (« Plus tard » la remet à la visite suivante),
  // et rouverte par « Changer ».
  const mien = useMonObjectif();
  const [question, setQuestion] = useState(false);
  const [voirPaliers, setVoirPaliers] = useState(false);
  const [plusTard, setPlusTard] = useState(() => { try { return sessionStorage.getItem(PLUS_TARD) === "1"; } catch { return false; } });
  // Le tour du jour d'abord (13 déc. 2026) : la question attend qu'il soit fermé, pour ne pas empiler deux fenêtres.
  const tourOuvert = useTourOuvert();
  // Plus de question d'office à l'arrivée (16 déc. 2026, Jules : « enlève le truc, quel est ton objectif de commission ? ») :
  // elle ne s'ouvre plus que par « Changer ». Remettre AUTO_OBJECTIF à true pour la faire revenir.
  const aConfirmer = AUTO_OBJECTIF && !!mien.data?.moi && !mien.data.moi.confirme && !plusTard && !tourOuvert;
  const fermerQuestion = () => { setQuestion(false); setPlusTard(true); try { sessionStorage.setItem(PLUS_TARD, "1"); } catch { /* rien */ } };
  const menu = (
    <div role="tablist" aria-label="Les vues du Dashboard" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {VUES_MENU.map(([k, mot, Icone]) => (
        <button key={k} type="button" role="tab" aria-selected={k === vue} onClick={() => aller(k)} className="k-pastille-ronde flex-none">
          <Icone strokeWidth={2.4} />{mot}
        </button>
      ))}
    </div>
  );
  // Sur la Ruche, le titre et le menu restent l'un sous l'autre, dans son en-tête.
  // Le titre suit la vue (17 déc. 2026, Jules : « Vue d'ensemble, c'est Dashboard ; Clients, Mes clients ; Agents, Mes
  // agents ; Statistiques, Statistiques »).
  const TITRES = { "": "Dashboard", transactions: "Transactions", clients: "Mes clients", agents: "Mes agents", statistiques: "Statistiques", cerveau: "Cerveau", ruche: "Ruche" };
  const titre = (
    <div className="flex min-w-0 flex-col items-center gap-4">
      <span className="relative">
        <h1 key={vue} className="k-titre-page k-doux-fondu m-0">{TITRES[vue] || "Dashboard"}</h1>
        {!vue && VUES.some(([k]) => k === "ruche") && <TetesRuche onOuvrir={() => aller("ruche")} />}
      </span>
      {menu}
    </div>
  );
  // Le Cerveau en plein écran (19 déc. 2026, Jules : « quand on arrive sur Cerveau, ça ouvre en grand écran ; le titre et le
  // menu, tu les enlèves ; juste un Retour en haut à gauche »). La fiche d'un client s'ouvre par-dessus.
  if (vue === "cerveau") {
    return (
      <>
        {createPortal(<div className="k-doux fixed inset-0 z-[60] flex bg-fond"><CarteCerveau onRetour={() => aller("")} /></div>, document.body)}
        <FicheDossierHote />
      </>
    );
  }
  // L'ancienne adresse de Paul AI (`?vue=paul`) mène à la page Assistant, où il vit depuis le 20 déc. 2026.
  if (params.get("vue") === "paul") return <Navigate to={`${createPageUrl("Dashboard")}?paul=1`} replace />;
  const aGauche = vue === "clients" || vue === "agents";
  const entete = <header className="mb-2 flex justify-center">{titre}</header>;
  return (
    <div className={`mx-auto flex w-full flex-col gap-9 px-6 py-6 max-md:gap-7 max-md:px-4 ${ruche || vue === "clients" || vue === "agents" || vue === "cerveau" ? "" : vue === "transactions" && carteOuverte ? "lg:pr-[calc(clamp(420px,34vw,540px)+24px)]" : vue && vue !== "transactions" ? "k-cartes-dashboard max-w-[1500px]" : "max-w-[1200px]"}`}>
      {/* Sur la Ruche, le titre et ses pastilles passent dans son en-tête, entre qui est là et les commandes. */}
      {/* Le titre au centre et le menu dessous, sur toutes les vues (17 déc. 2026, Jules). */}
      {/* Sur Clients et Agents, le titre et le menu passent au milieu de la partie de gauche (17 déc. 2026, Jules). */}
      {!ruche && !aGauche && <header className="flex justify-center">{titre}</header>}
      {/* Chaque partie entre en douceur (18 déc. 2026, Jules : « trop brusque, des effets soft premium partout ») : la clé
          `vue` rejoue l'entrée à chaque passage ; la Vue d'ensemble arrive bloc après bloc. */}
      {vue === "statistiques" && <div key="statistiques" className="k-doux"><Statistiques integre /></div>}
      {/* La fiche d'un deal en colonne à droite, dans la page (20 déc. 2026, Jules : « pas une pop-up ») ; sous 1024 px, par-dessus. */}
      {vue === "transactions" && <div key="transactions" className="k-doux">
        {/* Toute l'équipe, sans Moi / Équipe (20 déc. 2026, Jules : « j'aime pas le truc Moi et Équipe, mets juste équipe »). */}
        <VueTransactions transactions={transactions} cartes={transactions.data?.cartes || []} ouvert={ouvertCle} onOuvrir={ouvrirPanneau} mesNoms={chiffresQui?.mes_noms || []} onSupprimer={supprimerDeal}
          etapes={(r) => <Deals transactions={transactions} onDeal={(cle) => setParams({ vue: "transactions", deal: cle }, { replace: true })} qui="equipe" reglages={r} />} />
      </div>}
      {/* La fiche d'un deal sur toute la hauteur, collée au bord droit (20 déc. 2026, Jules : « toute la hauteur de la page ») ;
          la page se resserre à sa gauche. Sous 1024 px, par-dessus tout l'écran. */}
      {vue === "transactions" && carteOuverte && createPortal(
        <div className="k-volet-droit fixed inset-y-0 right-0 z-[45] w-[clamp(420px,34vw,540px)] max-lg:inset-0 max-lg:z-[66] max-lg:w-full">
          <PanneauDeal key={ouvertCle} carte={carteOuverte} onFermer={fermerPanneau} onDetail={() => setDeal(ouvertCle)} onSupprimer={supprimerDeal} />
        </div>, document.body)}
      {/* La vue Clients de la planche (17 déc. 2026) : toute la largeur ; un clic ouvre la fiche, ses champs modifiables. */}
      {vue === "clients" && <div key="clients" className="k-doux"><VueClients entete={entete} alignerSur='[aria-label="Les vues du Dashboard"]' activite={!fermees.includes("Monitoring")} onOuvrir={(c) => ouvrirFiche(c.cle, { nom: c.nom, crm: { objet: "clients", id: c.id }, onglet: "resume" })} /></div>}
      {vue === "cerveau" && <div key="cerveau" className="k-doux"><CarteCerveau /></div>}
      {vue === "agents" && <div key="agents" className="k-doux"><Agents integre entete={entete} alignerSur='[aria-label="Les vues du Dashboard"]' /></div>}
      {ruche ? <div key="ruche" className="k-doux"><Ruche titre={titre} /></div> : vue ? null : <div key="ensemble" className="k-doux-cascade flex flex-col gap-9 max-md:gap-7">
        {/* « Parties » (Jules seul) : cacher des parties à toute l'équipe (18 déc. 2026). */}
        {/* Moi / Équipe à gauche, juste au-dessus des chiffres qu'il change (18 déc. 2026, Jules). */}
        <div className="-mb-5 flex items-center gap-2"><ChoixQui qui={qui} onQui={choisirQui} /><span className="flex-1" /><ReglagesParties /></div>
        {/* Moi / Équipe : les chiffres se lèvent de nouveau (la clé `qui`). */}
        <div key={`chiffres-${qui}`}><Chiffres transactions={transactions} onDeal={setDeal} qui={qui} /></div>
        {/* Le Kanban est parti dans Transactions (20 déc. 2026, Jules) ; ici, un seul bloc : les deals à sauver aujourd'hui. */}
        {!cachee("dashboard.deals") && transactions.data?.configure !== false && transactions.data && <ASauver cartes={cartesQui} onOuvrir={ouvrirPanneau} onTout={() => aller("transactions")} />}
        {!cachee("dashboard.nos_clients") && <NosClients />}
      </div>}
      {/* La fiche d'un client, ouverte d'un clic sur sa carte (sur l'onglet Stratégie). */}
      <FicheDossierHote />
      {deal && <FicheDeal cle={deal} data={transactions.data} onFermer={() => setDeal(null)} />}
      {mien.data?.moi?.palier && voirPaliers && !question && (
        <PaliersObjectif d={mien.data} onFermer={() => setVoirPaliers(false)} onChanger={() => { setVoirPaliers(false); setQuestion(true); }} />
      )}
      {mien.data?.moi && (question || aConfirmer) && <QuestionObjectif d={mien.data} onFermer={fermerQuestion} />}
    </div>
  );
}
