import React, { useEffect, useMemo, useState } from "react";
import { useTourOuvert } from "@/components/TourDuJour";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronUp, LayoutDashboard, Maximize2, Orbit, Phone, Users, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import SuiviSimulateur from "@/pages/SuiviSimulateur";
import Ruche from "@/components/dashboard/Ruche";
import Statistiques from "@/pages/Statistiques";
import SuiviAppels from "@/pages/SuiviAppels";
import { useUser } from "@/components/providers/UserProvider";
import TableauTransactions from "@/components/suivi/TableauTransactions";
import FicheTransaction from "@/components/suivi/FicheTransaction";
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
const jourCourt = (v) => (v ? new Date(v).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : null);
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
      onDeal={ecrireDeal} onEcrire={ecrire} onCreer={() => {}} onFermer={onFermer} />,
    document.body,
  );
}

const useTransactions = () => useQuery({ queryKey: ["suivi-transactions", ""], queryFn: () => base44.request("GET", "/api/suivi-transactions"), staleTime: 60_000, retry: false });

/** Une fenêtre par-dessus la page, au dessin de la fiche d'une transaction ; Échap ou un clic à côté la ferme. */
function Fenetre({ titre, sous = null, onFermer, large = false, plein = false, children }) {
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={titre} style={{ background: "var(--k-verre-epais)" }}
        className={`k-verre k-entree relative flex w-full flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none ${plein ? "h-[94vh] max-h-[94vh] max-w-[98vw]" : `max-h-[88vh] ${large ? "max-w-[1280px]" : "max-w-[860px]"}`}`}>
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
/**
 * La petite courbe d'une case (13 déc. 2026, Jules : « à droite, avec l'espace qui reste, une petite courbe pour voir sur
 * cette semaine le nombre de présentations ») : `points` sur `places` emplacements (les jours de la semaine, null pour ceux
 * à venir), en `menthe`, une aire très légère dessous, le dernier point marqué.
 */
function Courbe({ points, places = points.length }) {
  const vus = points.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (vus.length < 2) return null;
  const L = 112, H = 44, m = 4;
  const max = Math.max(1, ...vus.map(([, v]) => v)), min = Math.min(0, ...vus.map(([, v]) => v));
  const x = (i) => m + (i / Math.max(1, places - 1)) * (L - 2 * m);
  const y = (v) => H - m - ((v - min) / Math.max(1e-9, max - min)) * (H - 2 * m);
  const ligne = vus.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const [di, dv] = vus[vus.length - 1];
  return (
    <svg width={L} height={H} viewBox={`0 0 ${L} ${H}`} className="flex-none overflow-visible" aria-hidden>
      <path d={`${ligne} L${x(di).toFixed(1)},${H - m} L${x(vus[0][0]).toFixed(1)},${H - m} Z`} className="fill-menthe/10" />
      <path d={ligne} fill="none" className="stroke-menthe" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(di)} cy={y(dv)} r="2.75" className="fill-menthe" />
    </svg>
  );
}

// Une case peut porter un réglage en haut à droite (`reglage`, 15 déc. 2026 : les flèches de Projets présentés), hors du
// bouton de la case : un bouton ne se met pas dans un bouton.
function Bande({ cases }) {
  return (
    <div className={`grid ${cases.length === 3 ? "grid-cols-3" : "grid-cols-4"} border-y border-divider max-lg:grid-cols-2 [&>div]:border-divider lg:[&>div:not(:first-child)]:border-l max-lg:[&>div:nth-child(odd)]:border-r max-lg:[&>div:nth-child(-n+2)]:border-b`}>
      {cases.map((c, i) => (
        <div key={c.label} className="relative flex min-w-0">
          <button type="button" onClick={c.ouvrir} title={c.aide}
            className={`group flex w-full min-w-0 flex-col justify-start px-5 pb-5 pt-4 text-left transition-colors hover:bg-encre/[0.05] max-md:px-4 ${i % 2 ? "bg-encre/[0.03]" : ""}`} style={i % 2 ? undefined : TRANSPARENT}>
            <span className={`flex items-center justify-between gap-2 ${c.reglage ? "pr-8" : ""}`}>
              <span className="truncate text-[14px] text-ardoise">{c.label}</span>
              {!c.reglage && <ArrowRight className="h-3.5 w-3.5 flex-none text-brume opacity-0 transition-opacity group-hover:opacity-100" />}
            </span>
            <span className="flex min-w-0 items-end justify-between gap-3">
              <span className="flex min-w-0 flex-col">
                <span className="mt-1.5 block whitespace-nowrap font-titre text-[32px] leading-[36px] tabular-nums text-encre max-md:text-[26px] max-md:leading-[30px]">
                  {c.valeur}
                </span>
                <span className="mt-2 block truncate text-[13px] text-ardoise max-md:whitespace-normal">{c.sous}</span>
              </span>
              {c.courbe && <span className="mb-0.5 max-md:hidden"><Courbe points={c.courbe} places={c.places} /></span>}
            </span>
          </button>
          {c.reglage && <div className="absolute right-3 top-3 max-md:right-2">{c.reglage}</div>}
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
    client.setQueryData(cle, (d) => d && { ...d, presentations: { ...d.presentations, fait: Math.max(0, (d.presentations?.fait || 0) + sens) } });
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

function Chiffres({ transactions, onDeal }) {
  const navigate = useNavigate();
  const [projets, setProjets] = useState(false);
  const { data: c } = useQuery({ queryKey: ["dashboard-equipe-chiffres"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/chiffres"), staleTime: 60_000 });
  const { data: tr, isLoading, isError } = transactions;
  const t = tr?.configure !== false ? tr?.totaux : null;
  const p = c?.presentations;
  const f = c?.fiches;
  const attente = isLoading ? "…" : "—";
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
    { label: "Projets en cours", valeur: t ? t.en_cours.nombre : attente, sous: t ? (tr.tableau?.chiffres?.reussite?.taux != null ? `${Math.round(tr.tableau.chiffres.reussite.taux * 100)} % vont à l'acte après la LOI` : "en cours") : "en cours",
      aide: "Voir les projets en cours : leader, co-leader et deal", ouvrir: () => t && setProjets(true) },
    // La Mémoire plutôt que Statistiques (13 déc. 2026, Jules : « on va faire un truc de statistiques avancées de toute façon »).
    // « Cette semaine » seul, la courbe des jours à droite (13 déc. 2026, Jules : « plus de "0 la précédente" »).
    { label: "Fiches reçues", valeur: f ? f.cette_semaine : "…", sous: "cette semaine", courbe: f?.par_jour, places: 7,
      aide: "Les fiches reçues, dans la Mémoire", ouvrir: () => navigate(createPageUrl("MemoireKlocka")) },
    { label: "Présentations", valeur: p ? p.fait : "…",
      sous: p?.equipe ? "l'équipe, cette semaine" : "cette semaine", courbe: p?.par_jour, places: 7,
      aide: "Les projets présentés depuis lundi : le chiffre de la semaine", ouvrir: () => navigate(createPageUrl("Objectifs")),
      reglage: p?.ajustable ? <Fleches fait={p.fait} /> : null },
  ];
  return (
    <>
      <Bande cases={cases} />
      {projets && t && (
        <Fenetre titre="Les projets en cours" sous={`${t.en_cours.nombre} projets · qui les suit, en leader, en co-leader ou seul`} onFermer={() => setProjets(false)}>
          <TableauProjets cartes={tr.cartes || []} etapes={tr.etapes || []} onOuvrir={(x) => { setProjets(false); onDeal(`${x.objet}:${x.id}`); }} />
        </Fenetre>
      )}
    </>
  );
}

/** Le kanban des deals (12 déc. 2026, Jules : « à la place de Maintenant, le kanban ») : celui du Suivi, en compact. */
// Le grand écran (13 déc. 2026, Jules : « un bouton grand écran en haut à droite du kanban, pour l'ouvrir en grand
// directement ») : la même fenêtre que « Voir tous les deals », chaque colonne en entier.
function Deals({ transactions, onDeal }) {
  const { data, isLoading } = transactions;
  const [grand, setGrand] = useState(false);
  const pret = data && data.configure !== false;
  const cartes = data?.cartes || [];
  // Les cinq étapes seulement : « Sans statut » reste dans le Suivi, où se range un deal mal saisi.
  const colonnes = data?.etapes || [];
  return (
    <section className="flex flex-col" aria-label="Les deals">
      {pret && (
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => setGrand(true)} className="k-pastille-ronde inline-flex items-center gap-1.5" title="Ouvrir le kanban en grand"><Maximize2 className="h-3.5 w-3.5" />Grand écran</button>
        </div>
      )}
      {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
        : !data || data.configure === false ? <p className="m-0 py-6 text-[14px] text-ardoise">Twenty ne répond pas : les deals ne se lisent pas.</p>
        : <TableauTransactions compact colonnes={colonnes} cartes={cartes} parColonne={data.totaux?.par_colonne || {}} survol={null} zone={() => ({})} onGlisser={() => {}}
            onOuvrir={(c) => onDeal(`${c.objet}:${c.id}`)} onNouvelle={() => {}} />}
      {grand && pret && (
        <Fenetre plein titre="Les deals en cours" sous={`${data.totaux?.en_cours?.nombre ?? cartes.length} deals en cours · toutes les étapes, chaque colonne en entier`} onFermer={() => setGrand(false)}>
          <TableauTransactions compact entier colonnes={colonnes} cartes={cartes} parColonne={data.totaux?.par_colonne || {}} survol={null} zone={() => ({})} onGlisser={() => {}}
            onOuvrir={(c) => { setGrand(false); onDeal(`${c.objet}:${c.id}`); }} onNouvelle={() => {}} />
        </Fenetre>
      )}
    </section>
  );
}

/**
 * Nos clients (13 déc. 2026, Jules : « pas Clients à servir : Nos clients ; des sortes de documents, des cartes plus en
 * hauteur qu'en largeur, cinq par ligne ; un clic, et on est dans sa fiche, directement sur Stratégie »). Les clients en
 * cours de Twenty ; la carte montre, comme la première page d'un document, le résumé de son appel de stratégie.
 */
// « Bruno THIRIET » → « Bruno Thiriet » : Twenty garde souvent le nom en capitales.
const nomPropre = (nom) => String(nom || "").split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join("");

// Leur tête (13 déc. 2026, Jules : « qu'il y ait leur tête à chaque fois ») : la photo que Klocka a en base, sinon les
// initiales sur le halo, comme la tête des cartes du CRM.
function TeteClient({ photo, nom, taille = "h-12 w-12 text-[16px]" }) {
  const [ratee, setRatee] = useState(null);
  return (
    <span className={`grid flex-none place-items-center overflow-hidden rounded-full font-[family-name:var(--k-police-titre)] text-encre ring-1 ring-encre/10 ${taille}`}
      style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
      {photo && ratee !== photo ? <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRatee(photo)} className="h-full w-full object-cover" /> : initialesDe(nom)}
    </span>
  );
}

function CarteClient({ c, onOuvrir }) {
  const st = c.strategie;
  const nom = nomPropre(c.nom);
  return (
    <button type="button" onClick={onOuvrir} title={st ? "Ouvrir sa stratégie" : "Ouvrir sa fiche"}
      className="group flex aspect-[3/4] min-w-0 flex-col overflow-hidden rounded-[18px] bg-ctl p-4 text-left transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-seg-on max-md:aspect-auto max-md:min-h-[240px]">
      <span className="flex items-start justify-between gap-2">
        <TeteClient photo={c.photo} nom={nom} />
        {c.statut && <span className="mt-1 max-w-[60%] truncate rounded-full bg-encre/[0.06] px-2.5 py-1 text-[11.5px] text-craie">{c.statut}</span>}
      </span>
      <span className="mt-3 line-clamp-2 text-[16px] font-medium leading-[1.25] text-encre">{nom}</span>
      {(c.budget || c.lieu) && (
        <span className="mt-1 flex min-w-0 items-baseline gap-1.5">
          {c.budget ? <span className="flex-none font-[family-name:var(--k-police-titre)] text-[15px] text-encre">{kEuros(c.budget)}</span> : null}
          {c.lieu && <span className="truncate text-[12.5px] text-brume">{c.budget ? "· " : ""}{c.lieu}</span>}
        </span>
      )}
      <span className="mt-3 flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
        {st?.resume ? (
          <span className="line-clamp-5 text-[12.5px] leading-[1.5] text-ardoise">{st.resume}</span>
        ) : c.information ? (
          <span className="line-clamp-4 text-[12.5px] leading-[1.5] text-brume">{c.information}</span>
        ) : (
          // Une page encore blanche : quelques lignes grisées.
          [88, 72, 80].map((w) => <span key={w} className="h-[7px] flex-none rounded-full bg-encre/[0.06]" style={{ width: `${w}%` }} />)
        )}
      </span>
      <span className="mt-3 flex items-center justify-between gap-2 border-t border-trait pt-3">
        <span className={`truncate text-[12px] ${st ? "text-ardoise" : "text-brume"}`}>
          {st ? `Stratégie · ${jourCourt(st.le)}` : "Stratégie à définir"}{st?.exemple && <span className="text-alerte"> · Exemple</span>}
        </span>
        {c.suivi_par.length > 0 && (
          <span className="flex flex-none -space-x-1.5" title={`Suivi par ${c.suivi_par.join(", ")}`}>
            {c.suivi_par.slice(0, 3).map((q) => (
              <span key={q} className="grid h-6 w-6 place-items-center rounded-full bg-relief text-[9.5px] font-semibold text-craie ring-2 ring-ctl transition-[box-shadow] group-hover:ring-seg-on">{initialesDe(q)}</span>
            ))}
          </span>
        )}
      </span>
    </button>
  );
}

function NosClients() {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["dashboard-equipe-clients"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/clients"), staleTime: 60_000 });
  const clients = data?.clients || [];
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="k-section-titre m-0">Nos clients</h2>
        <button type="button" onClick={() => navigate("/CRM?t=clients")} className="inline-flex items-center gap-1 text-[13px] text-ardoise transition-colors hover:text-encre" style={TRANSPARENT}>
          Tous les clients<ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
      {isLoading && <p className="m-0 py-4 text-[14px] text-ardoise">Lecture des clients dans Twenty…</p>}
      {data?.ok && data.twenty === false && <p className="m-0 py-4 text-[14px] text-ardoise">Twenty ne répond pas : les clients ne se lisent pas.</p>}
      {data?.ok && data.twenty !== false && !clients.length && <p className="m-0 py-4 text-[14px] text-ardoise">Aucun client en cours dans Twenty.</p>}
      {clients.length > 0 && (
        <div className="grid grid-cols-5 gap-3 max-xl:grid-cols-4 max-lg:grid-cols-3 max-md:grid-cols-2 max-[480px]:grid-cols-1">
          {clients.map((c) => <CarteClient key={c.id} c={c} onOuvrir={() => ouvrirFiche(c.cle, { nom: c.nom, crm: { objet: "clients", id: c.id }, onglet: "strategie" })} />)}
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

export default function DashboardEquipe() {
  // Le titre au centre, sans ligne dessous (12 déc. 2026, Jules : « mets Dashboard au centre, enlève le truc dessous »).
  // Les vues en pastilles sous le titre (voir VUES) ; `?vue=` garde le choix dans l'adresse.
  const transactions = useTransactions();
  const user = useUser();
  const [params, setParams] = useSearchParams();
  // Le menu du Dashboard (13 déc. 2026, Jules : « un menu sous Dashboard et Ruche : Statistiques ; Clients, comme dans la
  // partie Suivi ; Appels, encore comme dans Suivi ») : chaque mot ouvre sa vue dans la page (`?vue=`), aux dessins des
  // pages d'où elles viennent ; montrés à qui a ces pages ouvertes.
  const fermees = user?.pages_fermees || [];
  // Puis (13 déc. 2026, Jules : « juste le titre Dashboard, et en dessous un menu comme dans le simulateur : IA, Graphiques,
  // Revente, Négociation, Paramètres avancés ») : les vues passent en pastilles rondes à icône (`k-pastille-ronde`, celles de
  // SimulateurCadre), sous le titre seul.
  const VUES = [["", "Vue d'ensemble", LayoutDashboard], ["ruche", "Ruche", Orbit],
    ...(fermees.includes("Statistiques") ? [] : [["statistiques", "Statistiques", ChartNoAxesColumnIncreasing]]),
    ...(fermees.includes("Monitoring") ? [] : [["clients", "Clients", Users], ["appels", "Appels", Phone]])];
  const vue = VUES.some(([k]) => k === params.get("vue")) ? params.get("vue") : "";
  const ruche = vue === "ruche";
  const aller = (v) => setParams(v ? { vue: v } : {}, { replace: true });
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
  const aConfirmer = !!mien.data?.moi && !mien.data.moi.confirme && !plusTard && !tourOuvert;
  const fermerQuestion = () => { setQuestion(false); setPlusTard(true); try { sessionStorage.setItem(PLUS_TARD, "1"); } catch { /* rien */ } };
  const titre = (
    <div className="flex min-w-0 flex-col items-center gap-4">
      <h1 className="k-titre-page m-0">Dashboard</h1>
      <div role="tablist" aria-label="Les vues du Dashboard" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VUES.map(([k, mot, Icone]) => (
          <button key={k} type="button" role="tab" aria-selected={k === vue} onClick={() => aller(k)} className="k-pastille-ronde flex-none">
            <Icone strokeWidth={2.4} />{mot}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className={`mx-auto flex w-full flex-col gap-9 px-6 py-6 max-md:gap-7 max-md:px-4 ${ruche ? "" : vue ? "k-cartes-dashboard max-w-[1500px]" : "max-w-[1200px]"}`}>
      {/* Sur la Ruche, le titre et ses pastilles passent dans son en-tête, entre qui est là et les commandes. */}
      {!ruche && titre}
      {vue === "statistiques" && <Statistiques integre />}
      {vue === "clients" && <SuiviSimulateur integre />}
      {vue === "appels" && <SuiviAppels integre />}
      {ruche ? <Ruche titre={titre} /> : vue ? null : <>
        <Chiffres transactions={transactions} onDeal={setDeal} />
        <Deals transactions={transactions} onDeal={setDeal} />
        <NosClients />
      </>}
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
