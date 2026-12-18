import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronRight, Contact, LayoutDashboard, Orbit, PanelRightClose, PanelRightOpen, Search, Users, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { initialesDe } from "@/components/preanalyse/CarteDossier";
import { kEuros } from "@/lib/clients-commerces";
import { montant } from "../../server/montants.js";
import SuiviSimulateur, { useActiviteClients } from "@/pages/SuiviSimulateur";
import { CartePresentations, CarteRendezVous } from "@/components/crm/RendezVous";
import { usePartiesCachees } from "@/components/ReglagesParties";

// La planche de la vue Clients du Dashboard (17 déc. 2026, Jules) :
//   - le titre « Dashboard » à gauche, le menu (Vue d'ensemble, Statistiques, Clients…) sur la même ligne, à droite ;
//   - les chiffres (clients en cours, signés, connectés cette semaine) en colonne à droite, en cartes au voile des cartes
//     des clients, un trait entre cette colonne et la liste ;
//   - à gauche, la liste en tableau ou en cartes ; la carte : le nom en haut à gauche, la photo en haut à droite (à la place
//     du statut), le budget, la ville et le petit résumé alignés en bas ; plus d'initiales de qui suit.
// Puis (17 déc. 2026, Jules) : le nom sous la carte, hors d'elle ; la colonne de droite se ferme ; plus de cartes de chiffres
// (les nombres passent dans les pastilles des groupes) mais « Voir l'activité », un petit paragraphe sur la semaine qui
// ouvre l'activité des clients, et une petite carte de France de leurs villes (retirée le même jour) ; la
// page prend toute la largeur, et le menu se range à côté du titre, loin de la photo de profil en haut à droite.
// Les vrais clients de Twenty, en lecture : rien ne s'écrit d'ici. Réservée à l'équipe, hors menu (adresse /PlancheClients).

const VUES = [["Vue d'ensemble", LayoutDashboard], ["Statistiques", ChartNoAxesColumnIncreasing], ["Clients", Users], ["Agents", Contact], ["Ruche", Orbit]];
const GROUPES = [["en_cours", "En cours"], ["signes", "Signés"], ["pause", "En pause"], ["tous", "Tous"]];
const GRILLE = "minmax(220px,1.6fr) 120px 120px minmax(150px,1fr) minmax(220px,2fr)";
const sansAccents = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const nomPropre = (nom) => String(nom || "").split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join("");
// Entré il y a moins d'une semaine (17 déc. 2026, Jules) : « Nouveau client » en vert à droite du nom.
const estNouveau = (c) => !!c.entre_le && Date.now() - Date.parse(c.entre_le) < 7 * 86400000;
const lundi = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString(); };

export function Tete({ photo, nom, taille = "h-11 w-11 text-[15px]" }) {
  const [ratee, setRatee] = useState(null);
  return (
    <span className={`grid flex-none place-items-center overflow-hidden ${/rounded-/.test(taille) ? "" : "rounded-full"} font-[family-name:var(--k-police-titre)] text-encre ring-1 ring-encre/10 ${taille}`}
      style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
      {photo && ratee !== photo ? <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRatee(photo)} className="h-full w-full object-cover" /> : initialesDe(nom)}
    </span>
  );
}

/**
 * La carte d'un client, le nom au-dessus, hors d'elle (17 déc. 2026, Jules : « les noms au-dessus de chaque carte » ; la B
 * gardée parmi trois : « le budget, et en dessous les trois lignes ; toujours cette taille-là, même sans trois lignes »).
 * Le budget en grand à gauche, la photo à droite ; la ville dessous ; trois lignes de résumé, leur place toujours gardée :
 * toutes les cartes ont la même hauteur.
 */
function Carte({ c, onOuvrir }) {
  const nom = nomPropre(c.nom);
  const resume = c.strategie?.resume || c.information || null;
  return (
    <button type="button" onClick={onOuvrir} className="group flex min-w-0 flex-col text-left" style={{ background: "transparent" }}>
      <span className="mb-2 flex min-w-0 items-baseline gap-2 px-1">
        <span className="truncate text-[15px] font-medium text-encre">{nom}</span>
        {estNouveau(c) && <span className="flex-none text-[12.5px] text-pos">Nouveau client</span>}
      </span>
      <span className="flex w-full flex-col rounded-[18px] bg-carte p-4 transition-colors duration-200 group-hover:bg-carte-survol">
        <span className="flex min-w-0 items-start justify-between gap-3">
          <span className="flex min-w-0 flex-col">
            <span className={`font-[family-name:var(--k-police-titre)] text-[24px] leading-tight ${c.budget ? "text-encre" : "text-brume"}`}>{c.budget ? kEuros(c.budget) : "Budget ?"}</span>
            <span className="mt-0.5 truncate text-[13px] text-ardoise">{c.lieu || "Ville à préciser"}</span>
          </span>
          <Tete photo={c.photo} nom={nom} />
        </span>
        {/* 3 lignes de 18,75 px : la place est gardée même pour un résumé plus court. */}
        <span className={`mt-3 line-clamp-3 h-[57px] text-[12.5px] leading-[1.5] ${resume ? "text-ardoise" : "text-brume"}`}>{resume || "Pas encore de résumé."}</span>
      </span>
    </button>
  );
}

// Le Kanban des clients (18 déc. 2026, Jules : « mets ça dans un tableau comme le Kanban des transactions du Dashboard ») :
// une colonne par endroit où on en est (server/fiche-dossier/ou-on-en-est.js, calculé sans IA), au dessin du kanban compact
// des deals : le titre et le nombre, le budget de la colonne dessous, deux cartes et demie puis on défile dans la colonne.
const ETAPES_CLIENT = [["nouveau", "Pas encore rencontré"], ["rdv", "Rendez-vous fait"], ["projet", "Projet présenté"], ["offre", "Offre en cours"], ["compromis", "Compromis"], ["signe", "Signé"]];
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
function KanbanClients({ clients, onOuvrir }) {
  const de = (k) => clients.filter((c) => (c.ou?.etape || "nouveau") === k);
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-full items-stretch">
        {ETAPES_CLIENT.map(([k, titre], i) => {
          const l = de(k);
          const total = l.reduce((t, c) => t + (c.budget || c.ou?.budget_estime || 0), 0);
          return (
            <section key={k} aria-label={titre} className={`flex min-w-[190px] flex-1 basis-0 flex-col px-4 ${i ? "border-l border-trait" : "pl-0"}`}>
              <div className="mb-3 flex flex-col gap-0.5 py-1">
                <h3 className="k-section-titre flex min-w-0 items-baseline gap-2 whitespace-nowrap"><span className="truncate">{titre}</span><span className="tabular-nums text-brume">{l.length}</span></h3>
                <span className="whitespace-nowrap text-[13px] tabular-nums text-ardoise">{total ? montant(total) : "Budget ?"}</span>
              </div>
              <div className="flex max-h-[520px] min-h-[80px] flex-col gap-2.5 overflow-y-auto overscroll-contain pr-1">
                {l.map((c) => {
                  const o = c.ou || {};
                  const detail = o.offre || [o.rdv ? `${o.rdv} rendez-vous` : null, o.projets ? pluriel(o.projets, "projet") : null].filter(Boolean).join(" · ") || c.lieu || "";
                  return (
                    <button key={c.id} type="button" onClick={() => onOuvrir(c)} title="Ouvrir sa fiche"
                      className="flex min-w-0 flex-col rounded-[18px] bg-carte px-4 py-3.5 text-left transition-colors hover:bg-carte-survol">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Tete photo={c.photo} nom={c.nom} taille="h-7 w-7 text-[11px]" />
                        <span className="min-w-0 truncate text-[15px] text-encre">{nomPropre(c.nom)}</span>
                      </span>
                      <span className="mt-2 flex min-w-0 items-baseline gap-1.5 text-[13px]">
                        {c.budget ? <span className="flex-none tabular-nums text-encre">{kEuros(c.budget)}</span>
                          : o.budget_estime ? <span className="flex-none tabular-nums text-ardoise" title="Budget non défini : d'après les projets présentés">≈ {kEuros(o.budget_estime)}</span>
                          : <span className="flex-none text-brume">Budget ?</span>}
                        {c.lieu && <span className="truncate text-brume">· {c.lieu}</span>}
                      </span>
                      {detail && <span className="mt-1 truncate text-[12.5px] text-ardoise" title={detail}>{detail}</span>}
                    </button>
                  );
                })}
                {!l.length && <p className="m-0 px-2.5 py-4 text-[12.5px] text-brume">Personne à cette étape.</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Un menu à un choix (17 déc. 2026, Jules : « tableau ou carte dans un menu : on voit juste Cartes, on clique et on
 *  change » ; le statut pareil) : une pastille avec le choix et un chevron ; la liste s'ouvre dessous, un clic à côté la ferme. */
export function MenuChoix({ label, choix, valeur, onChoisir }) {
  const [ouvert, setOuvert] = useState(false);
  const ref = React.useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (!ref.current?.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    window.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); window.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const actuel = choix.find(([v]) => v === valeur);
  return (
    <div ref={ref} className="relative flex-none">
      <button type="button" aria-haspopup="listbox" aria-expanded={ouvert} aria-label={label} onClick={() => setOuvert((o) => !o)} className="k-pastille-ronde k-pastille-ronde--texte">
        {actuel?.[1]}<ChevronDown className={`h-3.5 w-3.5 text-ardoise transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <ul role="listbox" aria-label={label} className="absolute right-0 top-full z-30 m-0 mt-1.5 w-max min-w-[180px] list-none rounded-[14px] border border-card-border bg-panel-solid p-1 shadow-[0_16px_40px_rgb(0_0_0/0.35)]">
          {choix.map(([v, mot, n]) => (
            <li key={v}>
              <button type="button" role="option" aria-selected={v === valeur} onClick={() => { onChoisir(v); setOuvert(false); }}
                className={`flex h-9 w-full items-center justify-between gap-4 whitespace-nowrap rounded-[10px] px-3 text-left text-[14px] transition-colors hover:bg-ctl ${v === valeur ? "text-encre" : "text-craie"}`} style={{ background: "transparent" }}>
                <span className="flex items-center gap-2">{v === valeur ? <Check className="h-3.5 w-3.5 text-encre" /> : <span className="w-3.5" />}{mot}</span>
                {n != null && <span className="tabular-nums text-ardoise">{n}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ilYa = (iso) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(m)) return "";
  if (m < 60) return m <= 1 ? "à l'instant" : `il y a ${m} min`;
  if (m < 24 * 60) return `il y a ${Math.round(m / 60)} h`;
  const j = Math.round(m / 1440);
  return j === 1 ? "hier" : `il y a ${j} jours`;
};

/** « Voir l'activité » : un petit paragraphe sur la semaine, sans IA ; un clic ouvre l'activité des clients. */
// Les trois derniers clients venus sur la plateforme (18 déc. 2026, Jules : « les 2 ou 3 personnes connectées
// récemment »), ceux qui y sont en ce moment d'abord ; le titre ou une ligne ouvre toute l'activité.
function Activite({ onOuvrir }) {
  const act = useActiviteClients();
  const recents = [...act.clients].filter((c) => c.ici || c.dernier)
    .sort((a, b) => Number(!!b.ici) - Number(!!a.ici) || String(b.dernier || "").localeCompare(String(a.dernier || "")))
    .slice(0, 3);
  return (
    <div className="flex w-full flex-col rounded-[18px] bg-carte p-4">
      <TitreCarte onClick={onOuvrir}>Connecté récemment</TitreCarte>
      {!act.pret ? <span className="mt-2 text-[13.5px] text-brume">Lecture des visites…</span>
        : !recents.length ? <span className="mt-2 text-[13.5px] text-brume">Aucun client venu sur la plateforme.</span>
        : (
          <span className="mt-2 flex flex-col">
            {recents.map((c, k) => (
              <button key={c.par || c.nom || k} type="button" onClick={onOuvrir} className="flex min-w-0 items-center gap-2.5 border-t border-trait py-3 text-left first:border-t-0 first:pt-1 last:pb-0" style={{ background: "transparent" }}>
                <Tete photo={c.photo} nom={c.nom || c.par} taille="h-8 w-8 text-[12px]" />
                <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{nomPropre(c.nom || c.par || "Un client")}</span>
                <span className={`flex-none text-[12px] ${c.ici ? "text-pos" : "text-ardoise"}`}>{c.ici ? "en ce moment" : ilYa(c.dernier)}</span>
              </button>
            ))}
          </span>
        )}
    </div>
  );
}

/**
 * La colonne de droite, la même pour toute l'équipe (17 déc. 2026, Jules, au questionnaire : « la santé du portefeuille »,
 * « nouveaux clients, avec leurs cartes ou un résumé rapide de qui c'est », l'activité de la semaine ; on ne perd pas de
 * client). La carte de France est retirée.
 */
/** Le titre d'une carte, dedans, en gris avec son chevron, au dessin de « Résumé IA › » du mode appel (TitreDeCarte). */
export function TitreCarte({ children, onClick }) {
  return (
    <h3 className="m-0">
      <button type="button" onClick={onClick} className="group/titre inline-flex items-center gap-1.5 text-[17px] font-normal leading-6 text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
        {children}<ChevronRight aria-hidden className="h-4 w-4 transition-transform duration-300 group-hover/titre:translate-x-0.5" strokeWidth={2.4} />
      </button>
    </h3>
  );
}

// Trois chiffres clés, sans titre ni clic (18 déc. 2026, Jules : « pas le portefeuille à ouvrir ; juste 48 clients,
// +3 ce mois-ci, 40,3 M€ de budget total ») : les clients en cours, les entrés depuis le 1er du mois, la somme de leurs budgets.
function Portefeuille({ clients }) {
  const enCours = clients.filter((c) => c.groupe === "en_cours");
  const debutMois = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const duMois = clients.filter((c) => c.entre_le && Date.parse(c.entre_le) >= debutMois).length;
  const budgets = enCours.reduce((t, c) => t + (Number(c.budget) || 0), 0);
  const chiffre = (valeur, mot) => (
    <span className="flex flex-none flex-col items-center gap-1 px-5 text-center">
      <span className="whitespace-nowrap text-[28px] font-medium tabular-nums leading-[1.1] tracking-[-0.01em] text-encre">{valeur}</span>
      <span className="whitespace-nowrap text-[13px] text-ardoise">{mot}</span>
    </span>
  );
  return (
    // Sans carte derrière, un trait fin entre les chiffres, les chiffres en grand, le tout centré (18 déc. 2026, Jules).
    <div className="flex justify-center divide-x divide-trait py-1">
      {chiffre(enCours.length, enCours.length > 1 ? "clients" : "client")}
      {chiffre(duMois ? `+${duMois}` : "0", "ce mois-ci")}
      {chiffre(budgets ? montant(budgets) : "—", "budget total")}
    </div>
  );
}

const ilYaJours = (iso) => { const j = Math.floor((Date.now() - Date.parse(iso)) / 86400000); return j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} j`; };
/** Les nouveaux clients des 10 derniers jours, les plus récents d'abord : le nom, le budget et la ville, sans résumé
 *  (18 déc. 2026, Jules : « pas de petits résumés sous le nom ; seulement les clients de moins de 10 jours »). */
function Nouveaux({ clients, onOuvrir = () => {} }) {
  const [tout, setTout] = useState(false);
  const nouveaux = clients.filter((c) => c.entre_le && Date.now() - Date.parse(c.entre_le) < 10 * 86400000)
    .sort((a, b) => String(b.entre_le).localeCompare(String(a.entre_le)));
  const vus = tout ? nouveaux : nouveaux.slice(0, 4);
  return (
    <div className="flex flex-col rounded-[18px] bg-carte p-4">
      <TitreCarte>Nouveaux clients</TitreCarte>
      {!nouveaux.length ? <span className="mt-2 text-[13.5px] text-brume">Aucun nouveau client ces 10 derniers jours.</span> : (
        <span className="mt-2 flex flex-col">
          {vus.map((c) => {
            return (
              // Le nom seul, sans budget ni ville (18 déc. 2026, Jules) ; le bas de la carte comme le haut (last:pb-0).
              <button key={c.id} type="button" onClick={() => onOuvrir(c)} className="flex min-w-0 items-center gap-2.5 border-t border-trait py-3 text-left first:border-t-0 first:pt-1 last:pb-0" style={{ background: "transparent" }}>
                <Tete photo={c.photo} nom={c.nom} taille="h-8 w-8 text-[12px]" />
                <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{nomPropre(c.nom)}</span>
                <span className="flex-none text-[12px] text-pos">{ilYaJours(c.entre_le)}</span>
              </button>
            );
          })}
          {nouveaux.length > 4 && (
            <button type="button" onClick={() => setTout((v) => !v)} className="mt-1 self-start p-0 text-[13px] text-encre hover:underline" style={{ background: "transparent" }}>
              {tout ? "Moins" : `Voir les ${nouveaux.length}`}
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** L'activité des clients en grand, par-dessus la page ; Échap ou un clic à côté la ferme. */
function FenetreActivite({ onFermer }) {
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-fond/70 p-6 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="flex max-h-full w-full max-w-[1100px] flex-col overflow-hidden rounded-[22px] border border-card-border bg-panel-solid">
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
          <div><h2 className="k-section-titre m-0">L'activité des clients</h2><p className="m-0 mt-1 text-[13px] text-ardoise">Leurs visites, page par page, et leurs questions à l'IA</p></div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 overflow-y-auto px-6 pb-6"><SuiviSimulateur integre sansTitre /></div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * La vue Clients du Dashboard (17 déc. 2026, Jules : « mets-le directement dans le Dashboard, en local ») : la liste (tableau
 * ou cartes, statut et vue en menus) et la colonne de droite (portefeuille, nouveaux clients, activité de la semaine).
 * `onOuvrir(client)` : un clic sur un client, une carte ou un nouveau client ; `activite` : la carte Cette semaine.
 */
const CLE_VUE = "dashboard-clients-vue";

/**
 * La colonne de droite, fixe dès le départ (17 déc. 2026, Jules : « l'écart entre le haut de la page et le haut du
 * portefeuille doit rester le même quand on défile ») : collée à la hauteur où elle se trouve page en haut, sans défilement
 * à elle ; le trait, lui, suit toute la hauteur de la liste. Sur petit écran, elle passe dessous et défile avec la page.
 * La même pour Clients et la Vue d'ensemble.
 */
export function ColonneCollante({ children, largeur = "w-[380px]", gauche = false, alignerSur = null, defile = false }) {
  const colonne = useRef(null);
  const cote = useRef(null);
  const [haut, setHaut] = useState(24);
  const [decale, setDecale] = useState(0);
  useLayoutEffect(() => {
    const mesurer = () => {
      const el = colonne.current;
      const aside = cote.current;
      if (!el || !aside) return;
      const avant = el.style.position;
      const marge = aside.style.marginTop;
      el.style.position = "static"; // la place de départ, sans l'effet du collage ni du décalage
      aside.style.marginTop = "0px";
      const naturel = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      // `alignerSur` (17 déc. 2026, Jules : « le haut du portefeuille au niveau de Vue d'ensemble, Clients… ») : la colonne
      // se place au niveau du menu, si elle ne le chevauche pas et que l'écran est assez large ; sinon elle reste à sa place.
      const cible = alignerSur && window.innerWidth >= 1024 ? document.querySelector(alignerSur) : null;
      let haut = naturel;
      let d = 0;
      if (cible) {
        const r = cible.getBoundingClientRect();
        const a = aside.getBoundingClientRect();
        const libre = gauche ? r.left >= a.right : r.right <= a.left;
        const top = Math.round(r.top + window.scrollY);
        if (libre) { haut = top; d = top - naturel; }
      }
      el.style.position = avant;
      aside.style.marginTop = marge;
      setHaut(haut);
      setDecale(d);
    };
    mesurer();
    // Les polices chargées, le menu a sa vraie largeur, et l'entrée douce de la vue finie (k-doux, 0,5 s, 18 déc. 2026).
    const t = setTimeout(mesurer, 600);
    window.addEventListener("resize", mesurer);
    return () => { clearTimeout(t); window.removeEventListener("resize", mesurer); };
  }, [alignerSur, gauche]);
  return (
    // `gauche` : la colonne avant le contenu, son trait à droite (la Vue d'ensemble, 17 déc. 2026).
    <aside ref={cote} style={decale ? { marginTop: decale } : undefined} className={`${largeur} flex-none ${gauche ? "border-r pr-6 max-lg:border-r-0 max-lg:border-b max-lg:pr-0 max-lg:pb-6" : "border-l pl-6 max-lg:border-l-0 max-lg:border-t max-lg:pl-0 max-lg:pt-6"} border-trait max-lg:w-full`}>
      {/* `defile` (17 déc. 2026, Jules : « on doit pouvoir scroller dans la partie de droite ») : la colonne collée garde la
          hauteur de l'écran et défile seule, sans emporter la liste de gauche. */}
      <div ref={colonne} className={`sticky flex flex-col gap-3 max-lg:static ${defile ? "overflow-y-auto overscroll-contain [scrollbar-width:thin] max-lg:max-h-none max-lg:overflow-visible" : ""}`}
        style={defile ? { top: haut, maxHeight: `calc(100dvh - ${haut}px - 16px)` } : { top: haut }}>{children}</div>
    </aside>
  );
}
export function VueClients({ onOuvrir = () => {}, activite = true, alignerSur = null, entete = null }) {
  const { data, isLoading } = useQuery({ queryKey: ["dashboard-equipe-clients", "tous"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/clients?tous=1"), staleTime: 30_000 });
  const { cachee } = usePartiesCachees();
  const [groupe, setGroupe] = useState("en_cours");
  // Les cartes par défaut, et le choix gardé dans le navigateur, d'une visite à l'autre (17 déc. 2026, Jules : « si on va en
  // tableau, qu'on quitte et qu'on revient un jour après, c'est toujours en tableau »).
  const [vue, setVueBrute] = useState(() => { try { const v = localStorage.getItem(CLE_VUE); return v === "tableau" || v === "kanban" ? v : "cartes"; } catch { return "cartes"; } });
  const setVue = (v) => { setVueBrute(v); try { localStorage.setItem(CLE_VUE, v); } catch { /* navigateur privé : le choix vaut pour la visite */ } };
  const [q, setQ] = useState("");
  const [panneau, setPanneau] = useState(true);
  const [voirActivite, setVoirActivite] = useState(false);
  const tous = data?.clients || [];
  const compte = (g) => (data ? tous.filter((c) => c.groupe === g).length : "…");
  const groupes = GROUPES.map(([k, mot]) => [k, mot, data ? (k === "tous" ? tous.length : compte(k)) : null]);
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const lignes = tous.filter((c) => groupe === "tous" || c.groupe === groupe)
    .filter((c) => !mots.length || mots.every((m) => sansAccents([c.nom, c.lieu, c.statut].join(" ")).includes(m)));
  // Les clients dont on sait quelque chose d'abord (18 déc. 2026, Jules) : ceux sans résumé passent derrière
  // « Voir les autres », sauf pendant une recherche ; l'ordre reste celui de Twenty dans chaque partie.
  const [voirAutres, setVoirAutres] = useState(false);
  const renseigne = (c) => !!(c.strategie?.resume || c.information);
  const autres = mots.length || vue === "kanban" ? [] : lignes.filter((c) => !renseigne(c));
  const montres = autres.length && !voirAutres ? lignes.filter(renseigne) : autres.length ? [...lignes.filter(renseigne), ...autres] : lignes;
  const boutonAutres = autres.length > 0 && (
    <button type="button" onClick={() => setVoirAutres((v) => !v)} className="k-btn k-btn--secondaire self-center">
      {voirAutres ? "Masquer les clients sans résumé" : `Voir les autres (${autres.length}) : pas encore de résumé`}
    </button>
  );

  return (
    <>
      <div className="flex items-stretch gap-0 max-lg:flex-col">
        {/* À gauche : la liste, en tableau ou en cartes. */}
        {/* Plus d'air entre la barre de recherche et la liste (17 déc. 2026, Jules : « trop collé »). */}
        <section className={`flex min-w-0 flex-1 flex-col gap-7 max-lg:pr-0 ${panneau ? "pr-6" : ""}`}>
          {/* Le titre et le menu du Dashboard, au milieu de la partie de gauche (17 déc. 2026, Jules). */}
          {entete}
          <div className="flex flex-wrap items-center gap-3">
            {/* La recherche, puis le statut et la vue en menus (17 déc. 2026, Jules : « trop de menus en haut »). */}
            <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-trait px-4 focus-within:border-bord-doux">
              <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un client, une ville…" aria-label="Chercher un client"
                className="w-full border-none bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
            </label>
            <MenuChoix label="Statut des clients" choix={groupes} valeur={groupe} onChoisir={setGroupe} />
            <MenuChoix label="Vue des clients" choix={[["kanban", "Kanban"], ["tableau", "Tableau"], ["cartes", "Cartes"]]} valeur={vue} onChoisir={setVue} />
            <button type="button" onClick={() => setPanneau((o) => !o)} className="k-pastille-ronde k-pastille-ronde--texte max-lg:hidden" title={panneau ? "Fermer la colonne de droite" : "Ouvrir la colonne de droite"} aria-pressed={!panneau}>
              {panneau ? <PanelRightClose /> : <PanelRightOpen />}
            </button>
          </div>
          {isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des clients dans Twenty…</p>
            : !lignes.length ? <p className="m-0 py-6 text-[14px] text-ardoise">Aucun client ici.</p>
            : vue === "kanban" ? <div key={`kanban-${groupe}`} className="k-doux"><KanbanClients clients={lignes} onOuvrir={onOuvrir} /></div>
            : vue === "cartes" ? (
              // Les cartes arrivent l'une après l'autre (18 déc. 2026, Jules : « des effets soft premium partout »).
              <div key={`cartes-${groupe}`} className={`k-doux-cascade grid items-start gap-x-3 gap-y-5 max-md:grid-cols-2 max-[480px]:grid-cols-1 ${panneau ? "grid-cols-4 max-2xl:grid-cols-3" : "grid-cols-5 max-2xl:grid-cols-4"}`}>
                {montres.map((c) => <Carte key={c.id} c={c} onOuvrir={() => onOuvrir(c)} />)}
              </div>
            ) : (
              <div key={`tableau-${groupe}`} className="k-doux overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div style={{ minWidth: 900 }}>
                  <div className="grid items-center gap-5 py-2.5 pl-3 text-[15px] text-ardoise" style={{ gridTemplateColumns: GRILLE }}>
                    <span>Client</span><span className="text-right">Budget</span><span className="text-right">Apport</span><span>Ville</span><span>Résumé</span>
                  </div>
                  {montres.map((c) => {
                    const resume = c.strategie?.resume || c.information || "";
                    return (
                      <div key={c.id} role="button" tabIndex={0} onClick={() => onOuvrir(c)} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(c); }} className="mt-2 grid cursor-pointer items-center gap-5 rounded-[16px] bg-ligne py-3 pl-3 pr-3 text-[15px] leading-[22px] text-encre transition-colors hover:bg-ligne-survol"
                        style={{ gridTemplateColumns: GRILLE }}>
                        <span className="flex min-w-0 items-center gap-3"><Tete photo={c.photo} nom={c.nom} taille="h-8 w-8 text-[12px]" /><span className="min-w-0 truncate">{nomPropre(c.nom)}</span>{estNouveau(c) && <span className="flex-none text-[12.5px] text-pos">Nouveau client</span>}</span>
                        <span className="whitespace-nowrap text-right tabular-nums">{c.budget ? montant(c.budget) : ""}</span>
                        <span className="whitespace-nowrap text-right tabular-nums">{c.apport ? montant(c.apport) : ""}</span>
                        <span className="min-w-0 truncate text-ardoise">{c.lieu || ""}</span>
                        <span className="min-w-0 truncate text-[14px] text-ardoise" title={resume}>{resume}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          {!(isLoading && !data) && lignes.length > 0 && boutonAutres}
        </section>

        {/* Le trait, puis la colonne de droite, qui se ferme : le portefeuille, les nouveaux clients, l'activité de la semaine. */}
        {panneau && (
          <ColonneCollante alignerSur={alignerSur} defile>
            {/* Chaque carte se cache à toute l'équipe par « Parties » du Dashboard (18 déc. 2026, Jules). */}
            {!cachee("clients.portefeuille") && <Portefeuille clients={tous} />}
            {/* « Connecté récemment » (ex-« Cette semaine ») sous le portefeuille, au-dessus des nouveaux clients (18 déc. 2026, Jules). */}
            {activite && !cachee("clients.activite") && <Activite onOuvrir={() => setVoirActivite(true)} />}
            {!cachee("clients.nouveaux") && <Nouveaux clients={tous} onOuvrir={onOuvrir} />}
            {/* Les présentations récentes (18 déc. 2026, Jules : « pour ceux qui reviennent et veulent savoir ce qu'on a
                présenté et les points soulevés ») : un clic ouvre la présentation sur son premier moment fort. */}
            {!cachee("clients.presentations") && <CartePresentations />}
            {/* Les rendez-vous et leurs transcriptions (17 déc. 2026), tout en bas et fermés d'office (18 déc. 2026, Jules :
                « plus pour moi ; on l'ouvre pour voir le détail »). */}
            {!cachee("clients.rendez_vous") && <CarteRendezVous replie />}
          </ColonneCollante>
        )}
      </div>
      {voirActivite && <FenetreActivite onFermer={() => setVoirActivite(false)} />}
    </>
  );
}

export default function PlancheClients() {
  const user = useUser();
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="flex w-full flex-col gap-8 py-6 pl-6 pr-4 max-md:px-4">
      {/* Le titre à gauche, le menu au centre (17 déc. 2026, Jules). */}
      <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 max-lg:grid-cols-1">
        <h1 className="k-titre-page m-0">Dashboard</h1>
        <div role="tablist" aria-label="Les vues du Dashboard" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {VUES.map(([mot, Icone]) => (
            <button key={mot} type="button" role="tab" aria-selected={mot === "Clients"} className="k-pastille-ronde flex-none"><Icone strokeWidth={2.4} />{mot}</button>
          ))}
        </div>
      </header>
      <VueClients />
    </div>
  );
}
