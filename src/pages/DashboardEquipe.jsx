import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, ChartNoAxesColumnIncreasing, Check, Hexagon, LayoutDashboard, Phone, Users, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import SuiviSimulateur, { DetailClient } from "@/pages/SuiviSimulateur";
import Statistiques from "@/pages/Statistiques";
import SuiviAppels from "@/pages/SuiviAppels";
import { useUser } from "@/components/providers/UserProvider";
import TableauTransactions from "@/components/suivi/TableauTransactions";
import FicheTransaction from "@/components/suivi/FicheTransaction";
import { kEuros } from "@/lib/clients-commerces";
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
function Fenetre({ titre, sous = null, onFermer, large = false, children }) {
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={titre} style={{ background: "var(--k-verre-epais)" }}
        className={`k-verre k-entree relative flex max-h-[88vh] w-full flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:max-h-none max-md:rounded-none ${large ? "max-w-[1280px]" : "max-w-[860px]"}`}>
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

function Bande({ cases }) {
  return (
    <div className="grid grid-cols-4 border-y border-divider max-lg:grid-cols-2 [&>button]:border-divider lg:[&>button:not(:first-child)]:border-l max-lg:[&>button:nth-child(odd)]:border-r max-lg:[&>button:nth-child(-n+2)]:border-b">
      {cases.map((c, i) => (
        <button key={c.label} type="button" onClick={c.ouvrir} title={c.aide}
          className={`group flex min-w-0 flex-col justify-start px-5 pb-5 pt-4 text-left transition-colors hover:bg-encre/[0.05] max-md:px-4 ${i % 2 ? "bg-encre/[0.03]" : ""}`} style={i % 2 ? undefined : TRANSPARENT}>
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[14px] text-ardoise">{c.label}</span>
            <ArrowRight className="h-3.5 w-3.5 flex-none text-brume opacity-0 transition-opacity group-hover:opacity-100" />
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
      ))}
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

function Chiffres({ transactions, onDeal, objectif, onObjectif }) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState(false);
  const [kanban, setKanban] = useState(false);
  const { data: c } = useQuery({ queryKey: ["dashboard-equipe-chiffres"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/chiffres"), staleTime: 60_000 });
  const { data: tr, isLoading, isError } = transactions;
  const t = tr?.configure !== false ? tr?.totaux : null;
  const moi = tr?.honoraires?.moi;
  const mesHonoraires = moi ? honorairesDe(tr, moi)
    : { equipe: true, total: (tr?.equipe || []).reduce((x, p) => x + honorairesDe(tr, p.valeur).total, 0), acquis: (tr?.equipe || []).reduce((x, p) => x + honorairesDe(tr, p.valeur).acquis, 0) };
  const p = c?.presentations;
  const f = c?.fiches;
  const attente = isLoading ? "…" : "—";
  // L'ordre de Jules (12 déc. 2026) : Honoraires, Deals en cours, Fiches reçues, Présentations ; plus de « / 8 » ni de Relances.
  const cases = [
    // Nos honoraires, ceux de la personne (13 déc. 2026, Jules) : sa prime sur chaque deal, pas les honoraires de Klocka. Qui
    // n'est pas dans l'équipe du Suivi voit ceux de toute l'équipe.
    { label: "Honoraires", valeur: t ? eurosPleins(mesHonoraires.total) : attente,
      sous: t ? `${mesHonoraires.equipe ? "l'équipe, " : ""}si tout va au bout${mesHonoraires.acquis ? ` · ${eurosPleins(mesHonoraires.acquis)} acquis` : ""}` : isError || tr?.configure === false ? "Twenty ne répond pas" : "lecture de Twenty",
      courbe: t ? courbeHonoraires(tr, moi) : null,
      aide: "Voir le calcul", ouvrir: () => t && setDetail(true) },
    // L'objectif à la place des deals en cours (13 déc. 2026, Jules : « tu mets juste le pourcentage de l'objectif, et dès
    // qu'on clique dessus on voit le détail ») : le pourcentage touché, et au clic la question avec son calcul projet par
    // projet. Qui n'a pas d'objectif (hors équipe des primes) garde les deals en cours.
    // Puis par paliers de 1 000 € (même jour, Jules : « 0 % d'un truc énorme, c'est déprimant ; un pourcentage sur le premier
    // milestone, avec une date » ; « les honoraires qu'on toucherait si tous les projets allaient au bout, comme s'ils
    // l'avaient ») : objectif-calcul.js, palierObjectif.
    objectif?.moi?.palier ? { label: objectif.moi.palier.atteint ? "Objectif" : `Objectif · palier ${objectif.moi.palier.numero}`,
      valeur: `${Math.round(objectif.moi.palier.pct * 100)} %`,
      sous: objectif.moi.palier.atteint ? `${eurosPleins(objectif.moi.palier.cible)} atteints, si tout va au bout`
        : `${eurosPleins(objectif.moi.palier.en_route)} / ${eurosPleins(objectif.moi.palier.cible)}${objectif.moi.palier.date ? ` avant le ${jourCourt(objectif.moi.palier.date)}` : ""}`,
      aide: "Tes primes, comme si tes projets en transaction allaient au bout : voir le détail ou changer", ouvrir: onObjectif } :
    { label: "Deals en cours", valeur: t ? t.en_cours.nombre : attente, sous: t ? (tr.tableau?.chiffres?.reussite?.taux != null ? `${Math.round(tr.tableau.chiffres.reussite.taux * 100)} % vont à l'acte après la LOI` : "en cours") : "en cours",
      aide: "Voir tous les deals", ouvrir: () => t && setKanban(true) },
    // La Mémoire plutôt que Statistiques (13 déc. 2026, Jules : « on va faire un truc de statistiques avancées de toute façon »).
    // « Cette semaine » seul, la courbe des jours à droite (13 déc. 2026, Jules : « plus de "0 la précédente" »).
    { label: "Fiches reçues", valeur: f ? f.cette_semaine : "…", sous: "cette semaine", courbe: f?.par_jour, places: 7,
      aide: "Les fiches reçues, dans la Mémoire", ouvrir: () => navigate(createPageUrl("MemoireKlocka")) },
    { label: "Présentations", valeur: p ? p.fait : "…",
      sous: p?.equipe ? "l'équipe, cette semaine" : "cette semaine", courbe: p?.par_jour, places: 7,
      aide: "Les projets présentés depuis lundi : le chiffre de la semaine", ouvrir: () => navigate(createPageUrl("Objectifs")) },
  ];
  return (
    <>
      <Bande cases={cases} />
      {kanban && t && (
        <Fenetre large titre="Les deals en cours" sous={`${t.en_cours.nombre} deals en cours · toutes les étapes, chaque colonne en entier`} onFermer={() => setKanban(false)}>
          <TableauTransactions compact entier colonnes={tr.etapes || []} cartes={tr.cartes || []} parColonne={tr.totaux?.par_colonne || {}} survol={null} zone={() => ({})} onGlisser={() => {}}
            onOuvrir={(x) => onDeal(`${x.objet}:${x.id}`)} onNouvelle={() => {}} />
        </Fenetre>
      )}
      {detail && t && <DetailHonoraires data={tr} onFermer={() => setDetail(false)} onOuvrir={(x) => onDeal(`${x.objet}:${x.id}`)} />}
    </>
  );
}

/** Le kanban des deals (12 déc. 2026, Jules : « à la place de Maintenant, le kanban ») : celui du Suivi, en compact. */
function Deals({ transactions, onDeal }) {
  const { data, isLoading } = transactions;
  const cartes = data?.cartes || [];
  // Les cinq étapes seulement : « Sans statut » reste dans le Suivi, où se range un deal mal saisi.
  const colonnes = data?.etapes || [];
  return (
    <section className="flex flex-col" aria-label="Les deals">
      {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des transactions dans Twenty…</p>
        : !data || data.configure === false ? <p className="m-0 py-6 text-[14px] text-ardoise">Twenty ne répond pas : les deals ne se lisent pas.</p>
        : <TableauTransactions compact colonnes={colonnes} cartes={cartes} parColonne={data.totaux?.par_colonne || {}} survol={null} zone={() => ({})} onGlisser={() => {}}
            onOuvrir={(c) => onDeal(`${c.objet}:${c.id}`)} onNouvelle={() => {}} />}
    </section>
  );
}

// La ruche (ex-« plateau ») : ses cercles, ses cartes et son exemple (la fenêtre elle-même, Plateau, plus bas).
const ECART_EQUIPE = 360; // la place d'une carte de l'équipe sur son cercle
const ECART_CLIENTS = 260; // celle d'une carte de client
// Les mails liés à une personne : leurs propres cartes, en colonne au-delà de la sienne, reliées à elle par un trait
// (13 déc. 2026, Jules : « pas juste en dessous du résumé : d'autres cartes liées à la personne »).
const ECART_LIENS = 330; // de la carte de la personne au centre de la colonne de ses mails
const HAUTEUR_LIEN = 92; // la place d'une carte de mail dans sa colonne

// Les traits s'arrêtent au bord des cartes (13 déc. 2026, Jules : les cartes laissent voir la lumière derrière, comme les
// deals ; un trait mené jusqu'au centre se verrait au travers). `taille` : celle mesurée de la carte, sinon une estimation.
function bord(de, vers, taille, defaut) {
  const dx = vers.x - de.x, dy = vers.y - de.y;
  const hw = (taille?.w ?? defaut.w) / 2 + 6, hh = (taille?.h ?? defaut.h) / 2 + 6;
  const f = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity, 1);
  return { x: vers.x - dx * f, y: vers.y - dy * f };
}
const DU_CENTRE = (vers) => { const d = Math.hypot(vers.x, vers.y) || 1; return { x: (vers.x / d) * 66, y: (vers.y / d) * 66 }; };
const CARTE_EQUIPE = { w: 300, h: 96 }, CARTE_MAIL = { w: 250, h: 74 }, CARTE_CLIENT = { w: 300, h: 110 };

function cartesLiees(centre, n) {
  const d = Math.hypot(centre.x, centre.y) || 1;
  const ux = centre.x / d, uy = centre.y / d;
  const cx = centre.x + ux * ECART_LIENS, cy = centre.y + uy * ECART_LIENS;
  return Array.from({ length: n }, (_, k) => ({ x: cx, y: cy + (k - (n - 1) / 2) * HAUTEUR_LIEN }));
}

function positions(n, rayon, decalage = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + decalage + (2 * Math.PI * i) / Math.max(1, n);
    return { x: Math.cos(a) * rayon, y: Math.sin(a) * rayon };
  });
}

function Point({ vif = true }) {
  return <span className={`dash-pouls h-2 w-2 flex-none rounded-full ${vif ? "bg-menthe" : "bg-brume"}`} />;
}

// « 14 h 32 », « hier 16 h 40 », « jeudi 9 h 05 » : l'heure d'une activité récente.
function quand(v) {
  if (!v) return "";
  const d = new Date(v);
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).replace(":", " h ");
  const jour = (x) => x.toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const ecart = Math.round((Date.parse(jour(new Date())) - Date.parse(jour(d))) / 86400000);
  return ecart <= 0 ? heure : ecart === 1 ? `hier ${heure}` : `${d.toLocaleDateString("fr-FR", { weekday: "long", timeZone: "Europe/Paris" })} ${heure}`;
}

// Un exemple, en local seulement (13 déc. 2026, Jules : « en local, un exemple de comment ça ferait s'il y a plusieurs
// personnes qui travaillent, juste pour voir ») : sept personnes, leurs mails du jour et quatre clients, inventés.
const il = (min) => new Date(Date.now() - min * 60000).toISOString();
const EXEMPLE = {
  equipe: [
    { email: "e1", prenom: "Coralie", en_ligne: true, en_appel: true, phrase: "est en train de passer un appel avec Sophie Martin (Agence du Centre) à Nancy", depuis: "6 min",
      liens: [{ le: il(40), qui: "Nicolas Lardeux", texte: "a envoyé un mail à Coralie", sujet: "Murs loués à Nancy, rue Saint-Jean" }, { le: il(190), qui: "Julie Perrin", texte: "a envoyé un mail à Coralie", sujet: "Fiche pharmacie Metz" }] },
    { email: "e2", prenom: "Maxime", en_ligne: true, phrase: "est en train d'analyser la data room de Lorient", depuis: "22 min",
      liens: [{ le: il(15), qui: "Christophe Lepas", texte: "a envoyé un mail à Maxime", sujet: "Bail signé, version définitive" }] },
    { email: "e3", prenom: "Paul", en_ligne: true, phrase: "est en train de gérer la relation client avec Bruno Thiriet", depuis: "12 min", liens: [] },
    { email: "e4", prenom: "Nora", en_ligne: true, phrase: "est en train de rentrer un dossier", depuis: "3 min",
      liens: [{ le: il(70), qui: "Léa Martin", texte: "a envoyé un mail à Nora", sujet: "Murs loués à Nice" }, { le: il(130), qui: "Marc Olivier", texte: "a envoyé un mail à Nora", sujet: "Basic-Fit Grenoble : les loyers" }, { le: il(300), qui: "Agence Bertrand", texte: "a envoyé un mail à Nora", sujet: "Nouveau mandat à Annecy" }] },
    { email: "e5", prenom: "Jules", en_ligne: true, phrase: "est en train de suivre les transactions", depuis: "8 min", liens: [] },
    { email: "e6", prenom: "Hugo", en_ligne: false, phrase: "a appelé 4 agents, prospecté des agents et fait ses relances", derniere: { le: il(190), duree: "1 h 10" }, liens: [] },
    { email: "e7", prenom: "Ruti", en_ligne: false, phrase: "a analysé le dossier « KFC - Lyon » et mis ses agents à jour dans le CRM", derniere: { le: il(2900), duree: "45 min" },
      liens: [{ le: il(500), qui: "Sandra Roux", texte: "a envoyé un mail à Ruti", sujet: "Visite des murs à Dijon" }] },
  ],
  clients: [
    { email: "c1", fiche: "c1", nom: "Bruno Thiriet", en_ce_moment: true, derniere: il(2), resume: "2 connexions, 38 min en tout · surtout le projet « Pharmacie Dijon » (21 min), le simulateur (12 min) · 3 questions posées à l'IA" },
    { email: "c2", fiche: "c2", nom: "Thomas Garnier", en_ce_moment: false, derniere: il(300), resume: "1 connexion, 14 min en tout · surtout le comparateur (9 min)" },
    { email: "c3", fiche: "c3", nom: "Adrien Mina", en_ce_moment: false, derniere: il(1500), resume: "3 connexions, 52 min en tout · surtout le projet « Murs Monoprix Lyon » (30 min) · 1 question posée à l'IA" },
    { email: "c4", fiche: "c4", nom: "Louis Vidal", en_ce_moment: false, derniere: il(4000), resume: "1 connexion, 6 min en tout · surtout ses projets (4 min)" },
  ],
};

/** Un client à la fois, présenté exactement comme dans Suivi > Clients (Jules, 13 déc. 2026). */
// Les fiches des clients inventés de l'exemple (13 déc. 2026, Jules : « je dois pouvoir cliquer sur un client et voir comme
// dans Suivi > Clients ») : le même contenu que le Suivi, résumé, inquiétudes et intérêt, la phrase pour ouvrir l'appel, ses
// questions, ses visites, le simulateur. Inventées, jamais lues ni envoyées à l'IA.
const visite = (id, min, actif_s, pages) => ({ id, debut: il(min), actif_s, pages: pages.map(([page, s]) => ({ page, actif_s: s })) });
const FICHES_EXEMPLE = {
  c1: {
    resume: { le: il(30), a_jour: true, interet: "chaud",
      resume: "Bruno Thiriet est revenu deux fois cette semaine, surtout sur le projet « Pharmacie Dijon » (21 min) : il a refait le financement à 15 ans avec 350 000 € d'emprunt, testé une vacance de six mois, puis comparé avec les murs de Beaune. Ses trois questions à l'IA portent sur la solidité du locataire et la revente.",
      inquietudes: ["La solidité du pharmacien, questionnée deux fois", "La revente à dix ans, regardée dans l'onglet Revente", "Une vacance après le départ du locataire, testée à six mois"],
      pourquoi_interet: "Deux visites longues, des réglages précis et des questions de fond : il prépare une offre.",
      accroche: "Bonjour Monsieur Thiriet, j'ai vu que vous regardiez la pharmacie de Dijon : je peux vous dire ce qu'on sait du pharmacien et de son bail, si vous voulez qu'on en parle." },
    echanges: [
      { le: il(40), ou: "Pharmacie Dijon", question: "Le pharmacien est-il installé depuis longtemps ?", reponse: "Depuis 2009, avec un bail renouvelé en 2021 pour neuf ans." },
      { le: il(35), ou: "Pharmacie Dijon", question: "Que se passe-t-il si le locataire part ?", reponse: "Le simulateur compte six mois de vacance et une relocation au même loyer : le rendement passe de 6,4 % à 5,9 % sur dix ans." },
      { le: il(25), ou: "Simulateur", question: "À quel prix pourrais-je revendre dans dix ans ?", reponse: "Au même taux de 6,5 %, autour de 520 000 € avec l'indexation du loyer." },
    ],
    visites: [visite("x1", 45, 1320, [["Dashboard", 40], ["ProjetDetail", 760], ["SimulateurRentabilite", 520]]), visite("x2", 2900, 960, [["Dashboard", 30], ["ProjetDetail", 500], ["Comparateur", 430]])],
    sessions: [{ id: "s1", ouverte_le: il(44), lieu: "simulateur", projet: "Pharmacie Dijon", actif_s: 720, temps_vues: { graphiques: 300, revente: 240, scenarios: 180 } }],
  },
  c2: {
    resume: { le: il(320), a_jour: true, interet: "tiède",
      resume: "Thomas Garnier s'est connecté une fois, quatorze minutes, presque tout sur le comparateur : il a mis côte à côte deux murs de commerce à Lyon sans en ouvrir le détail. Aucune question à l'IA.",
      inquietudes: ["Le prix au m², comparé d'un projet à l'autre", "L'emplacement, sans rien qui le confirme"],
      pourquoi_interet: "Une seule visite, centrée sur la comparaison : il cherche encore ce qui lui convient.",
      accroche: "Bonjour Monsieur Garnier, je vous appelle pour savoir ce qui comptait le plus pour vous entre les deux murs de Lyon que vous avez comparés." },
    echanges: [],
    visites: [visite("x3", 300, 840, [["Dashboard", 60], ["Comparateur", 560], ["ProjetDetail", 220]])],
    sessions: [{ id: "s2", ouverte_le: il(298), lieu: "comparaison", projet: "Lyon 2e et Lyon 6e", actif_s: 540 }],
  },
  c3: {
    resume: { le: il(1490), a_jour: true, interet: "chaud",
      resume: "Adrien Mina est venu trois fois, 52 minutes en tout, surtout sur les murs du Monoprix à Lyon : il a lu le bail en entier et posé une question sur la clause de destination.",
      inquietudes: ["La clause de destination du bail", "Le prix, proche de son budget de 500 000 €"],
      pourquoi_interet: "Trois visites, le bail lu en entier et une question précise : le projet l'intéresse vraiment.",
      accroche: "Bonjour Monsieur Mina, vous avez lu le bail du Monoprix de Lyon : je vous appelle pour répondre à votre question sur la clause de destination." },
    echanges: [{ le: il(1500), ou: "Murs Monoprix Lyon", question: "La clause de destination permet-elle un autre commerce ?", reponse: "Elle est « tous commerces sauf nuisances » : un autre locataire pourrait s'installer sans avenant." }],
    visites: [visite("x4", 1500, 1800, [["ProjetDetail", 1500], ["SimulateurRentabilite", 300]]), visite("x5", 4200, 780, [["Dashboard", 80], ["ProjetDetail", 700]]), visite("x6", 7000, 540, [["ProjetDetail", 540]])],
    sessions: [{ id: "s3", ouverte_le: il(1495), lieu: "projet", projet: "Murs Monoprix Lyon", actif_s: 1500, temps_vues: { bail: 900, marche: 360, locataire: 240 } }],
  },
  c4: {
    resume: { le: il(3990), a_jour: true, interet: "froid",
      resume: "Louis Vidal s'est connecté une fois, six minutes, pour regarder la liste de ses projets sans en ouvrir aucun.",
      inquietudes: [],
      pourquoi_interet: "Une visite courte, rien d'ouvert : rien ne dit encore ce qu'il cherche.",
      accroche: "Bonjour Monsieur Vidal, je vous appelle pour savoir si les projets que nous vous avons proposés correspondent à ce que vous cherchez." },
    echanges: [],
    visites: [visite("x7", 4000, 360, [["Dashboard", 120], ["MesProjets", 240]])],
    sessions: [],
  },
};

function FicheClientSuivi({ c, onFermer }) {
  const exemple = c.fiche ? FICHES_EXEMPLE[c.fiche] : null;
  const { data } = useQuery({ queryKey: ["sessions-simulateur"], queryFn: () => base44.request("GET", "/api/simulateur/sessions"), staleTime: 30_000, enabled: !exemple });
  const sessions = exemple ? exemple.sessions : (data?.sessions || []).filter((s) => String(s.par || "").toLowerCase() === c.email);
  return (
    <Fenetre titre={c.nom} sous={`${c.en_ce_moment ? "Sur la plateforme en ce moment" : `Vu ${quand(c.derniere)}`}${exemple ? " · exemple inventé" : ""}`} onFermer={onFermer}>
      <DetailClient email={c.email} sessions={sessions} exemple={exemple ? { nom: c.nom, ...exemple } : null} />
    </Fenetre>
  );
}

/**
 * La ruche, d'abord appelée « le plateau » (renommée le 13 déc. 2026, Jules : « un autre nom sympa ») (13 déc. 2026, Jules : « qui travaille sur quoi, en une phrase, avec un petit point qui clignote lentement ; au
 * centre Klocka, des lignes vers chacun ; pareil pour les clients connectés cette semaine, avec un petit résumé ; une grosse
 * map qu'on peut zoomer, on peut se balader dedans »). Puis : « pas ces deux jours » ; hors ligne, ce qu'il a fait à sa
 * dernière connexion ; trois activités liées au plus ; les clients au même dessin, un clic ouvre son suivi.
 * Server/plateau.js, sans IA. L'équipe sur un premier cercle, les clients sur un second ; glisser pour se déplacer,
 * molette ou pincement pour zoomer.
 */
function Plateau({ titre }) {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard-equipe-plateau"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/plateau"), refetchInterval: 20_000 });
  const [exemple, setExemple] = useState(false);
  const [client, setClient] = useState(null);
  const DEPART = { x: 0, y: 0, k: 0.9 };
  const [vue, setVue] = useState(DEPART);
  // La taille réelle de chaque carte, pour arrêter les traits à leur bord.
  const [tailles, setTailles] = useState({});
  const mesure = (cle) => (el) => {
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setTailles((t) => (t[cle]?.w === w && t[cle]?.h === h ? t : { ...t, [cle]: { w, h } }));
  };
  const glisse = React.useRef(null);
  const cadre = React.useRef(null);
  // La molette : pincement du pavé (ctrl) ou molette seule = zoom autour du pointeur ; deux doigts = déplacement.
  useEffect(() => {
    const el = cadre.current;
    if (!el) return undefined;
    const f = (e) => {
      e.preventDefault();
      const zoom = e.ctrlKey || (e.deltaMode === 1) || (Math.abs(e.deltaX) < 1 && Math.abs(e.deltaY) >= 50);
      if (!zoom) { setVue((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return; }
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      setVue((v) => {
        const k = Math.min(2.2, Math.max(0.25, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);
  const zoomer = (f) => setVue((v) => { const k = Math.min(2.2, Math.max(0.25, v.k * f)); return { k, x: (v.x * k) / v.k, y: (v.y * k) / v.k }; });

  const source = exemple ? EXEMPLE : data;
  const equipe = source?.equipe || [];
  const clients = source?.clients || [];
  const enLigne = equipe.filter((p) => p.en_ligne).length;
  const rayonEquipe = Math.max(320, (equipe.length * ECART_EQUIPE) / (2 * Math.PI));
  const pe = positions(equipe.length, rayonEquipe);
  const pl = equipe.map((p, i) => cartesLiees(pe[i], p.liens?.length || 0));
  const avecLiens = equipe.some((p) => p.liens?.length);
  const rayonClients = Math.max(rayonEquipe + (avecLiens ? 720 : 360), (clients.length * ECART_CLIENTS) / (2 * Math.PI));
  const pc = positions(clients.length, rayonClients, Math.PI / Math.max(1, clients.length));
  const etendue = rayonClients + 260;

  // Dans la page (13 déc. 2026, Jules : « le même fond exactement que Dashboard ; un menu à droite : Dashboard, et à droite
  // en gris, Ruche ») : la carte prend toute la hauteur de l'écran, sans bord qui coupe les cartes ; par-dessus, une seule
  // ligne : à gauche qui est là, au centre les deux mots, à droite les commandes, au dessin des cartes de deals.
  // Puis (13 déc. 2026, Jules : « toute la barre du haut, derrière on doit rien voir ») : l'en-tête n'est plus posé sur la
  // carte, il a sa place au-dessus ; la carte commence dessous et rien ne passe derrière le titre ni les pastilles.
  return (
    <section className="relative -mx-6 -my-6 flex h-[100dvh] flex-col overflow-hidden max-md:-mx-4 max-md:h-[calc(100dvh-var(--k-haut-mobile)-var(--k-bas-mobile))]" aria-label="La ruche">
      <style>{`@keyframes dash-pouls { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .25; transform: scale(.7); } } .dash-pouls { animation: dash-pouls 2.6s ease-in-out infinite; } @media (prefers-reduced-motion: reduce) { .dash-flux { display: none; } }`}</style>
      <div className="pointer-events-none relative z-10 grid flex-none grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-4 px-6 pb-4 pt-6 md:pr-[88px] max-md:grid-cols-1 max-md:px-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2 max-md:order-2 max-md:justify-center">
          {exemple && <span className="rounded-full bg-alerte/15 px-2.5 py-0.5 text-[12.5px] text-alerte">Exemple inventé</span>}
          <span className="truncate text-[14px] text-ardoise">
            {isLoading && !exemple ? "Chargement…" : `${enLigne ? `${enLigne} en ligne` : "Personne en ligne"} · ${clients.length} client${clients.length > 1 ? "s" : ""} venu${clients.length > 1 ? "s" : ""} ces sept jours`}
          </span>
        </div>
        <div className="pointer-events-auto max-md:order-1">{titre}</div>
        <div className="pointer-events-auto flex items-center justify-end gap-2 max-md:order-3 max-md:justify-center">
          {import.meta.env.DEV && (
            <button type="button" onClick={() => setExemple((x) => !x)} className="h-10 rounded-[14px] bg-relief text-[14px] text-encre transition-colors hover:bg-encre/[0.07] px-4">{exemple ? "Revenir au vrai" : "Voir un exemple"}</button>
          )}
          <button type="button" onClick={() => zoomer(1 / 1.25)} className="h-10 rounded-[14px] bg-relief text-[14px] text-encre transition-colors hover:bg-encre/[0.07] grid w-10 place-items-center text-[18px]" aria-label="Dézoomer">−</button>
          <button type="button" onClick={() => zoomer(1.25)} className="h-10 rounded-[14px] bg-relief text-[14px] text-encre transition-colors hover:bg-encre/[0.07] grid w-10 place-items-center text-[18px]" aria-label="Zoomer">+</button>
          <button type="button" onClick={() => setVue(DEPART)} className="h-10 rounded-[14px] bg-relief text-[14px] text-encre transition-colors hover:bg-encre/[0.07] px-4 max-md:hidden">Recentrer</button>
        </div>
      </div>
      <div ref={cadre} className="relative min-h-0 flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
        onPointerDown={(e) => { if (e.button !== 0 || e.target.closest("button")) return; glisse.current = { x: e.clientX, y: e.clientY, v: vue }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const g = glisse.current; if (g) setVue({ ...g.v, x: g.v.x + e.clientX - g.x, y: g.v.y + e.clientY - g.y }); }}
        onPointerUp={() => { glisse.current = null; }} onPointerCancel={() => { glisse.current = null; }}>
        <div className="absolute left-1/2 top-1/2" style={{ transform: `translate(${vue.x}px, ${vue.y}px) scale(${vue.k})`, transformOrigin: "0 0" }}>
          <svg className="pointer-events-none absolute overflow-visible" style={{ left: -etendue, top: -etendue, width: etendue * 2, height: etendue * 2 }} viewBox={`${-etendue} ${-etendue} ${etendue * 2} ${etendue * 2}`}>
            <circle r={rayonEquipe} fill="none" className="stroke-trait" strokeWidth="1" strokeDasharray="2 8" />
            {clients.length > 0 && <circle r={rayonClients} fill="none" className="stroke-trait" strokeWidth="1" strokeDasharray="2 8" />}
            {pc.map((p, i) => { const a = DU_CENTRE(p), b = bord({ x: 0, y: 0 }, p, tailles[`c:${clients[i].email}`], CARTE_CLIENT); return <line key={`c${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-trait" strokeWidth="1" strokeDasharray={clients[i].en_ce_moment ? undefined : "4 6"} />; })}
            {pl.map((l, i) => l.map((q, k) => {
              const a = bord(q, pe[i], tailles[`e:${equipe[i].email}`], CARTE_EQUIPE), b = bord(pe[i], q, tailles[`l:${equipe[i].email}:${k}`], CARTE_MAIL);
              return <line key={`l${i}-${k}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-trait" strokeWidth="1" />;
            }))}
            {pe.map((p, i) => { const a = DU_CENTRE(p), b = bord({ x: 0, y: 0 }, p, tailles[`e:${equipe[i].email}`], CARTE_EQUIPE); return <line key={`e${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={equipe[i].en_ligne ? "stroke-menthe/50" : "stroke-trait"} strokeWidth={equipe[i].en_ligne ? 1.5 : 1} strokeDasharray={equipe[i].en_ligne ? undefined : "4 6"} />; })}
            {/* Une lumière traverse le trait de chaque personne en ligne, du centre vers elle (13 déc. 2026, Jules : « des
                pulses qui traversent le trait vers la personne connectée, un truc léger » ; puis « plutôt une lumière qui
                traverse le trait ») : un point clair dans un halo doux, suivi d'une courte traîne qui s'éteint, une fois
                toutes les 3,2 s, décalée d'une personne à l'autre ; elle s'allume au départ et s'efface en arrivant. */}
            <defs>
              <radialGradient id="ruche-lueur">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.55" />
                <stop offset="45%" stopColor="currentColor" stopOpacity="0.18" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
            </defs>
            {pe.map((p, i) => {
              if (!equipe[i].en_ligne) return null;
              const a = DU_CENTRE(p), b = bord({ x: 0, y: 0 }, p, tailles[`e:${equipe[i].email}`], CARTE_EQUIPE);
              const chemin = `M${a.x},${a.y} L${b.x},${b.y}`;
              const debut = (i * 0.8) % 3.2;
              // La tête (halo et cœur) puis la traîne : des points plus petits et plus pâles, un peu en retard.
              const points = [[16, "url(#ruche-lueur)", 1, 0], [2.6, "currentColor", 0.95, 0], [2.1, "currentColor", 0.45, 0.05], [1.7, "currentColor", 0.28, 0.1], [1.3, "currentColor", 0.15, 0.15]];
              return (
                <g key={`f${i}`} className="dash-flux text-menthe">
                  {points.map(([r, fill, force, retard], k) => (
                    <circle key={k} r={r} fill={fill} opacity="0">
                      <animateMotion path={chemin} dur="3.2s" begin={`${debut + retard}s`} repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.55 1" />
                      <animate attributeName="opacity" values={`0;${force};${force};0`} keyTimes="0;0.15;0.8;1" dur="3.2s" begin={`${debut + retard}s`} repeatCount="indefinite" />
                    </circle>
                  ))}
                </g>
              );
            })}
          </svg>
          {/* Klocka au centre, le mot seul (Jules : « enlève le petit logo, mets juste Klocka au milieu »). */}
          <div className="absolute grid h-[120px] w-[120px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-relief">
            <span className="font-titre text-[24px] tracking-[-0.01em] text-encre">Klocka</span>
          </div>
          {!isLoading && !equipe.length && (
            <span className="absolute w-[280px] -translate-x-1/2 pt-[84px] text-center text-[14px] text-ardoise">Personne de l'équipe ce mois-ci.</span>
          )}
          {equipe.map((p, i) => (
            <div key={p.email} ref={mesure(`e:${p.email}`)} className={`absolute flex w-[300px] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-[18px] bg-relief p-4 ${p.en_ligne ? "" : "opacity-80"}`} style={{ left: pe[i].x, top: pe[i].y }}>
              <div className="flex items-start gap-3">
                <span className={`grid h-11 w-11 flex-none place-items-center overflow-hidden rounded-full bg-relief text-[15px] text-craie ${p.en_ligne ? "" : "grayscale"}`}>
                  {p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" draggable={false} /> : (p.prenom || "?")[0]}
                </span>
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-[15px] leading-[21px] text-ardoise"><span className="text-encre">{p.prenom}</span> {p.phrase}</span>
                  <span className="flex items-center gap-2 text-[12px] text-brume">
                    {p.en_ligne ? <><Point />depuis {p.depuis}</> : <><span className="h-2 w-2 flex-none rounded-full bg-brume/50" />Dernière connexion {quand(p.derniere?.le)}{p.derniere?.duree ? ` · ${p.derniere.duree}` : ""}</>}
                  </span>
                </span>
              </div>
            </div>
          ))}
          {/* Ce qui est lié à chacun aujourd'hui, trois au plus (Jules : « pas tous ses mails ») : une carte par mail. */}
          {equipe.flatMap((p, i) => (p.liens || []).map((x, k) => (
            <div key={`${p.email}-${k}`} ref={mesure(`l:${p.email}:${k}`)} className="absolute flex w-[250px] -translate-x-1/2 -translate-y-1/2 flex-col gap-0.5 rounded-[18px] bg-relief px-3.5 py-2.5" style={{ left: pl[i][k].x, top: pl[i][k].y }}>
              <span className="flex items-baseline justify-between gap-2 text-[13.5px] leading-[19px]">
                <span className="min-w-0 truncate text-encre">{x.qui}</span>
                <span className="flex-none whitespace-nowrap text-[12px] tabular-nums text-brume">{quand(x.le)}</span>
              </span>
              <span className="text-[12.5px] leading-[17px] text-ardoise">{x.texte}</span>
              {x.sujet && <span className="truncate text-[12.5px] leading-[17px] text-craie">« {x.sujet} »</span>}
            </div>
          )))}
          {/* Les clients, au même dessin que l'équipe (Jules) ; un clic ouvre sa fiche du Suivi. */}
          {clients.map((c, i) => (
            <button key={c.email} ref={mesure(`c:${c.email}`)} type="button" onClick={() => setClient(c)} title={exemple ? "Un client inventé : voir sa fiche inventée" : "Voir son suivi"}
              className={`absolute flex w-[300px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-start gap-3 rounded-[18px] bg-relief p-4 text-left transition-colors hover:bg-encre/[0.07] ${c.en_ce_moment ? "" : "opacity-80"}`} style={{ left: pc[i].x, top: pc[i].y }}>
              <span className="grid h-11 w-11 flex-none place-items-center rounded-full bg-relief text-[15px] text-craie">{String(c.nom || "?").split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[15px] leading-[21px] text-encre">{c.nom}</span>
                <span className="text-[12.5px] leading-[18px] text-ardoise">{c.resume}</span>
                <span className="flex items-center gap-2 text-[12px] text-brume">
                  {c.en_ce_moment ? <><Point />Sur la plateforme en ce moment</> : <><span className="h-2 w-2 flex-none rounded-full bg-brume/50" />Vu {quand(c.derniere)}</>}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
      {client && <FicheClientSuivi c={client} onFermer={() => setClient(null)} />}
    </section>
  );
}

/**
 * Nos clients (13 déc. 2026, Jules : « pas Clients à servir : Nos clients ; des sortes de documents, des cartes plus en
 * hauteur qu'en largeur, cinq par ligne ; un clic, et on est dans sa fiche, directement sur Stratégie »). Les clients en
 * cours de Twenty ; la carte montre, comme la première page d'un document, le résumé de son appel de stratégie.
 */
function CarteClient({ c, onOuvrir }) {
  const cherche = [c.budget ? kEuros(c.budget) : null, c.lieu].filter(Boolean).join(" · ");
  const st = c.strategie;
  return (
    <button type="button" onClick={onOuvrir} title={st ? "Ouvrir sa stratégie" : "Ouvrir sa fiche"}
      className="group flex aspect-[3/4] min-w-0 flex-col gap-2 overflow-hidden rounded-[14px] bg-ctl p-4 text-left transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-seg-on max-md:aspect-auto max-md:min-h-[220px]">
      <span className="flex items-center justify-between gap-2 text-[12px] text-brume">
        <span className="truncate">{st ? `Stratégie · ${jourCourt(st.le)}` : "Stratégie à définir"}</span>
        {st?.exemple && <span className="flex-none text-alerte">Exemple</span>}
      </span>
      <span className="line-clamp-2 text-[16px] leading-[1.3] text-encre">{c.nom}</span>
      {cherche && <span className="truncate text-[13px] text-craie">{cherche}</span>}
      <span className="my-1 h-px w-full flex-none bg-trait" />
      {st?.resume ? (
        <span className="line-clamp-[8] text-[12.5px] leading-[1.5] text-ardoise">{st.resume}</span>
      ) : (
        // Une page encore blanche : quelques lignes grisées, et ce qu'on sait du CRM s'il y a quelque chose.
        <span className="flex flex-col gap-2 pt-1">
          {c.information ? <span className="line-clamp-4 text-[12.5px] leading-[1.5] text-brume">{c.information}</span>
            : [92, 78, 85, 60].map((w) => <span key={w} className="h-[7px] rounded-full bg-encre/[0.06]" style={{ width: `${w}%` }} />)}
        </span>
      )}
      <span className="mt-auto truncate pt-2 text-[12.5px] text-ardoise">{[c.statut, c.suivi_par.length ? c.suivi_par.join(", ") : null].filter(Boolean).join(" · ")}</span>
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
  const VUES = [["", "Vue d'ensemble", LayoutDashboard], ["ruche", "Ruche", Hexagon],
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
  const aConfirmer = !!mien.data?.moi && !mien.data.moi.confirme && !plusTard;
  const fermerQuestion = () => { setQuestion(false); setPlusTard(true); try { sessionStorage.setItem(PLUS_TARD, "1"); } catch { /* rien */ } };
  const titre = (
    <div className="flex min-w-0 flex-col items-center gap-4">
      <h1 className="k-titre-page k-titre-degrade m-0">Dashboard</h1>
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
      {ruche ? <Plateau titre={titre} /> : vue ? null : <>
        <Chiffres transactions={transactions} onDeal={setDeal} objectif={mien.data?.ok ? mien.data : null} onObjectif={() => (mien.data?.moi?.palier ? setVoirPaliers(true) : setQuestion(true))} />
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
