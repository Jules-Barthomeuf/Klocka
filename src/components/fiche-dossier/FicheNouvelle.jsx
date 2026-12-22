import React, { Suspense, lazy, useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronDown, ChevronRight, Copy, FileText, FolderOpen, History, IdCard, Mail, MessageCircle, MoreHorizontal, NotebookPen, Phone, Target, Users, UsersRound, X, Zap } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { FicheVue } from "@/components/fiche-dossier/FicheDossier";
import { toast } from "@/components/ui/avis";
import { EtoileAgent } from "@/components/fiche-dossier/EtoileAgent";
import OngletStrategie from "@/components/fiche-dossier/OngletStrategie";
import { DetailAppel, FicheAgentVue, FicheClientVue, Historique, TitreChevron } from "@/components/fiche-dossier/FicheClient";

// La fiche d'un dossier, d'un agent, d'un client ou d'une agence, au nouveau dessin (1er déc. 2026, Jules : la planche
// /PlancheFiche, puis « en termes de design c'est bon, mets ça dans la vraie plateforme »). C'est elle qui s'ouvre dès
// qu'on clique sur une fiche (le panneau à droite du chat, FicheDossier.jsx). En haut les genres (Dossier · n, Client · n,
// Agent) et la croix ; la tête, le nom en grand, « Agent · Lorient · téléphone », l'étoile d'un agent ; les actions en
// ronds (Appeler, Mail, Message, Plus) ; les onglets de la fiche (Résumé, Action, Dossiers, Historique, Notes…), les
// premiers dessinés ici, les autres rendus par la fiche d'avant en mode planche (FicheVue) ; en bas, la vraie barre
// « Dire quelque chose sur … ». La fiche se lit à /api/fiche-dossier/fiche ; ses compléments (fiches envoyées, adresses
// des dossiers, liens des notes) à /api/fiche-dossier/planche.

// Les cartes, les onglets et les ronds des gestes en `relief`, le gris translucide des cartes du Suivi, plus le noir
// plein de `surface-pleine` (10 déc. 2026, Jules : « le fond des cards dans les fiches, agents, clients, biens, pas comme ça »).
const CARTE = "rounded-[20px] bg-relief";
// Une seule fiche pour un client (10 déc. 2026, Jules : « la fiche CRM doit remplacer la fiche assistant ; garde le design
// des fiches CRM et mets-y tout ce qu'il y a dans les fiches assistant ») : un client du CRM a en tête l'onglet « Fiche »,
// ses champs du CRM modifiables (ChampsCrm, CrmTwenty.jsx), puis les onglets de l'assistant ; l'en-tête au dessin de la
// fiche CRM (la tête à gauche, le nom en DM Sans 28 px, la ligne en `ardoise`, les gestes à droite). Sans la barre
// « Dire quelque chose sur … » en bas (même jour, Jules : « enlève ceci »).
const ChampsCrm = lazy(() => import("@/pages/CrmTwenty").then((m) => ({ default: m.ChampsCrm })));
export const idClientCrm = (cle) => (String(cle || "").startsWith("twenty:clients:") ? String(cle).slice("twenty:clients:".length) : null);
// Les agents aussi (même jour, Jules : « pour les fiches des agents, fais pareil que le design des clients ») : leur ligne
// d'Agent immobilier (ou du tableau Agences pour un mandataire).
const OBJETS_CRM = new Set(["clients", "agentImmobilier", "agence"]);
export function crmDeLaFiche(v) {
  if (!["client", "agent"].includes(v?.genre)) return null;
  if (v.crm?.id && OBJETS_CRM.has(v.crm.objet)) return { singulier: v.crm.objet, id: v.crm.id };
  const id = idClientCrm(v.cle);
  return id ? { singulier: "clients", id } : null;
}
// Après un geste : la fiche et ses compléments se relisent.
const rafraichirFiche = (queryClient) => { for (const k of [["planche-fiche"], ["fiche-dossier"], ["fiche-dossier-mes-actions"]]) queryClient.invalidateQueries({ queryKey: k }); };
const GENRES = [["bien", "Dossier"], ["client", "Client"], ["agent", "Agent"], ["agence", "Agence"]];
const SOUS = { agent: "Agent", client: "Client", agence: "Agence", bien: "Dossier" };

const initiales = (nom) => String(nom || "").split(/[\s-]+/).filter((m) => /\p{L}/u.test(m)).slice(0, 2).map((m) => m[0].toUpperCase()).join("") || "?";
const k = (n) => (n == null ? null : n >= 1_000_000 ? `${String(Math.round(n / 100_000) / 10).replace(".", ",")} M€` : `${Math.round(n / 1000)} k€`);
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
const pourcent = (n) => (n == null ? null : `${String(n).replace(".", ",")} %`);

// Les adresses écrites pareil partout (1er déc. 2026 : « BD », « Bd », « libération ») : les types de voie en minuscules
// (« bd », « av. », « rue »), les noms propres avec leur majuscule, les mots tout en capitales remis en casse normale.
const VOIES = { bd: "bd", boulevard: "bd", av: "av.", avenue: "av.", rue: "rue", place: "place", pl: "place", chemin: "chemin", allee: "allée", allée: "allée", impasse: "impasse", quai: "quai", cours: "cours", route: "route" };
const PETITS_MOTS = new Set(["de", "du", "des", "la", "le", "les", "et", "d", "l", "à", "au", "aux", "en", "sur"]);
export function adresseLisible(t) {
  return String(t || "").split(/(\s+|-|'|,)/).map((m, i) => {
    if (!/\p{L}/u.test(m)) return m;
    const b = m.toLowerCase().replace(/\.$/, "");
    if (VOIES[b]) return VOIES[b];
    if (i > 0 && PETITS_MOTS.has(b)) return b;
    if (m === m.toUpperCase() && m.length > 3) return b.charAt(0).toUpperCase() + b.slice(1);
    if (m === b && m.length > 3) return m.charAt(0).toUpperCase() + m.slice(1);
    return m;
  }).join("");
}
const sansAccents = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** L'intitulé sans le nom de la fiche (« Relancer Sébastien Robic si… » devient « Relancer si… ») : on est déjà sur sa fiche. */
export function sansLeNom(titre, nom) {
  const n = String(nom || "").trim();
  if (!n) return titre;
  const motif = n.split(/\s+/).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const t = String(titre || "").replace(new RegExp(`\\s*(?:à|a|de|d'|avec|pour|chez|auprès de)?\\s*${motif}\\b`, "giu"), "").replace(/\s+:/g, " :").replace(/\s{2,}/g, " ").replace(/^\s*:\s*/, "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : titre;
}
const MOTS_VIDES = new Set("pour avec dans chez mais plus tout tous leur leurs cette sont etre avoir fait faire est une des les sur par pas que qui".split(" "));
const motsDe = (t) => new Set(sansAccents(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 4 && !MOTS_VIDES.has(m)));
/** Deux textes disent-ils la même chose ? (la moitié de leurs mots en commun) */
export function semblables(a, b) {
  const x = motsDe(a), y = motsDe(b);
  if (!x.size || !y.size) return false;
  let commun = 0;
  for (const m of x) if (y.has(m)) commun += 1;
  return commun / Math.min(x.size, y.size) >= 0.6;
}
/** Regroupe ce qui dit la même chose à quelques jours d'écart : le premier garde la place, les autres s'y fondent. */
export function fusionner(liste, texte, date, jours = 4) {
  const groupes = [];
  for (const x of liste) {
    const t = Date.parse(date(x) || 0);
    const g = groupes.find((y) => Math.abs(Date.parse(date(y.tete) || 0) - t) <= jours * 864e5 && semblables(texte(y.tete), texte(x)));
    if (g) g.autres.push(x); else groupes.push({ tete: x, autres: [] });
  }
  return groupes;
}

function Onglets({ items, choisi, onChoisir, plein = false }) {
  return (
    <div className={`flex items-center gap-1 rounded-full bg-relief p-1 ${plein ? "w-full" : ""}`} role="tablist">
      {items.map(([v, mot, point]) => (
        <button key={v} type="button" role="tab" aria-selected={choisi === v} onClick={() => onChoisir(v)}
          className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-4 text-[15px] transition-colors ${plein ? "flex-1" : ""} ${choisi === v ? "bg-encre text-fond" : "text-craie hover:text-encre"}`}
          style={choisi === v ? undefined : { background: "transparent" }}>
          {mot}{point && <span className="h-1.5 w-1.5 rounded-full bg-menthe" aria-label="nouveau" />}
        </button>
      ))}
    </div>
  );
}

// Les onglets d'une fiche (agent, bien, client) en pastilles rondes à icône, au dessin des vues du simulateur
// (`k-pastille-ronde`, SimulateurCadre), centrés et à la taille de leur contenu (13 déc. 2026, Jules : « comme dans le
// simulateur IA, Graphiques, Revente, Négociation ; centré ; fit to content, pas toute la largeur de la fiche »).
const ICONES_ONGLETS = { crm: IdCard, resume: FileText, strategie: Target, collaborateurs: UsersRound, action: Zap, identite: Building2, dossiers: FolderOpen, historique: History, notes: NotebookPen, personnes: Users };
function PastillesOnglets({ items, choisi, onChoisir }) {
  return (
    <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="tablist" aria-label="Les parties de la fiche" className="mx-auto flex w-max items-center gap-1.5">
        {items.map(([v, mot, point]) => {
          const Icone = ICONES_ONGLETS[v];
          return (
            <button key={v} type="button" role="tab" aria-selected={choisi === v} onClick={() => onChoisir(v)} className="k-pastille-ronde flex-none">
              {Icone && <Icone strokeWidth={2.4} />}{mot}{point && <span className="h-1.5 w-1.5 rounded-full bg-menthe" aria-label="nouveau" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Les deux icônes de l'en-tête, sans fond ni mot (13 déc. 2026, Jules : « trois petits points et la croix à droite ; pas de
// fond derrière, pas de Plus ni de Fermer »).
function IconeEntete({ icone: I, mot, onClick, pressed = undefined }) {
  return (
    <button type="button" onClick={onClick} aria-label={mot} title={mot} aria-pressed={pressed}
      className="grid h-9 w-9 place-items-center rounded-full text-craie transition-colors hover:text-encre aria-pressed:text-encre" style={{ background: "transparent" }}>
      <I className="h-5 w-5" strokeWidth={1.8} />
    </button>
  );
}

// Sans icône à gauche (1er déc. 2026, Jules : « enlève l'icône à gauche de l'adresse »).
function Ligne({ titre, sous, droite = null, bas = null, onClick = null }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick || undefined} className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-encre/[0.06]" style={{ background: "transparent" }}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-normal leading-[1.3] text-encre">{titre}</span>
        {sous && <span className="block truncate text-[15px] text-ardoise">{sous}</span>}
      </span>
      {(droite || bas) && (
        <span className="flex flex-none flex-col items-end gap-0.5">
          {droite && <span className="text-[18px] font-normal tabular-nums text-menthe">{droite}</span>}
          {bas && <span className="text-[12.5px] text-ardoise">{bas}</span>}
        </span>
      )}
    </Tag>
  );
}

const jourMois = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) : "");

/**
 * Une fiche envoyée (1er déc. 2026, Jules : « juste l'adresse ; à droite la date, 29/10 ; à droite une petite flèche
 * qui ouvre le détail, la renta, le loyer, le prix ») : l'adresse ouvre le dossier ; la flèche déplie le détail.
 */
function FicheEnvoyee({ f, onOuvrir }) {
  const [ouvert, setOuvert] = useState(false);
  // Le rendement à droite de chaque ligne, la première chose qu'on veut voir (1er déc. 2026) ; le détail sous la flèche.
  const detail = [["Prix", f.prixTxt], ["Loyer", f.loyerTxt], ["Reçue par", f.par]].filter(([, x]) => x);
  return (
    <div className="rounded-[14px] transition-colors hover:bg-encre/[0.06]">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button type="button" onClick={onOuvrir || undefined} disabled={!onOuvrir} className="min-w-0 flex-1 truncate text-left text-[16px] font-normal text-encre enabled:hover:text-menthe" style={{ background: "transparent" }}>{adresseLisible(f.titre)}</button>
        {f.rendement != null && <span className="flex-none text-[16px] tabular-nums text-menthe">{pourcent(f.rendement)}</span>}
        <span className="w-12 flex-none text-right text-[13.5px] tabular-nums text-ardoise">{jourMois(f.le)}</span>
        <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} aria-label={ouvert ? "Replier le détail" : "Voir le détail"}
          className="grid h-7 w-7 flex-none place-items-center rounded-full text-craie transition-colors hover:bg-encre/[0.08] hover:text-encre" style={{ background: "transparent" }}>
          <ChevronDown className={`h-4 w-4 transition-transform ${ouvert ? "rotate-180" : ""}`} strokeWidth={1.8} />
        </button>
      </div>
      {ouvert && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-3 pb-3">
          {detail.map(([t, x]) => (
            <React.Fragment key={t}>
              <dt className="text-[13.5px] text-ardoise">{t}</dt>
              <dd className="m-0 text-[15px] tabular-nums text-encre">{x}</dd>
            </React.Fragment>
          ))}
          {f.url && <><dt className="text-[13.5px] text-ardoise">Fiche</dt><dd className="m-0 text-[15px]"><a href={f.url} target="_blank" rel="noreferrer" className="text-menthe hover:underline">Ouvrir le document</a></dd></>}
        </dl>
      )}
    </div>
  );
}

const isoJour = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Une action, au dessin de « À faire » : la case, le titre, la date à droite, la flèche qui déplie ce qui est préparé. */
function LigneActionFiche({ x, fait, onCocher, nom = null, aussi = 0 }) {
  const [ouvert, setOuvert] = useState(false);
  const auj = isoJour();
  const deplier = !!(x.brouillon?.texte || x.contexte?.length);
  const date = fait ? jourMois(x.faite_le) : x.echeance ? jourMois(`${x.echeance}T12:00:00`) : "";
  return (
    <li className="py-[7px]">
      <div className="flex items-start gap-3">
        <button type="button" role="checkbox" aria-checked={fait} onClick={onCocher} aria-label={fait ? `Rouvrir : ${x.titre}` : `Fait : ${x.titre}`}
          className={`mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] transition-colors ${fait ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent hover:border-menthe"}`} style={fait ? undefined : { background: "transparent" }}>
          <Check className="h-3 w-3" strokeWidth={3} />
        </button>
        <span className={`min-w-0 flex-1 break-words text-[16px] leading-[1.4] ${fait ? "text-ardoise line-through decoration-ardoise" : "text-encre"}`}>{sansLeNom(x.titre, nom)}{aussi > 0 && <span className="ml-2 text-[13.5px] text-ardoise">· notée {aussi + 1} fois</span>}</span>
        {/* La flèche avant la date : les dates restent alignées à droite, comme dans Actions précédentes (1er déc. 2026, Jules). */}
        {deplier && !fait && (
          <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert} aria-label={ouvert ? "Replier" : "Voir ce qui est préparé"}
            className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            <ChevronDown className={`h-4 w-4 transition-transform ${ouvert ? "rotate-180" : ""}`} strokeWidth={1.8} />
          </button>
        )}
        {/* Le retard en rouge (1er déc. 2026 : « en lavande, comme une info normale »). */}
        {date && <span className={`flex-none pt-[2px] text-[13.5px] tabular-nums ${!fait && x.echeance && x.echeance < auj ? "text-alerte" : "text-ardoise"}`}>{date}</span>}
      </div>
      {ouvert && (
        <div className="ml-[29px] mt-2 flex flex-col gap-3 rounded-[14px] bg-relief px-4 py-3">
          {x.brouillon?.texte && (
            <div className="flex flex-col gap-2">
              <span className="text-[12.5px] text-ardoise">Message proposé{x.brouillon.canal === "whatsapp" ? " · WhatsApp" : x.brouillon.canal === "mail" ? " · mail" : ""}</span>
              <p className="m-0 whitespace-pre-line text-[15px] leading-[1.55] text-craie">{x.brouillon.texte}</p>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(x.brouillon.texte).then(() => toast.success("Message copié")).catch(() => {}); }}
                className="inline-flex h-8 items-center gap-1.5 self-start rounded-full bg-barre-relief px-3.5 text-[13.5px] text-encre"><Copy className="h-3.5 w-3.5" strokeWidth={1.8} />Copier</button>
            </div>
          )}
          {x.contexte?.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[12.5px] text-ardoise">Ce qu'il faut obtenir</span>
              {x.contexte.map((c) => <span key={c} className="text-[15px] leading-[1.5] text-craie">{c}</span>)}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * L'onglet Action de la nouvelle fiche, au dessin de « À faire » (1er déc. 2026, Jules, au choix entre trois dessins) :
 * une carte par partie (En retard, Aujourd'hui, À venir, Sans date), une case par action, la date à droite (l'accent
 * en retard), la flèche qui déplie le message proposé et ce qu'il faut obtenir ; puis « Actions précédentes », cochées,
 * qu'un clic rouvre.
 */
function OngletAction({ v }) {
  const queryClient = useQueryClient();
  const [etat, setEtat] = useState({}); // id → "faite" | "ouverte", le temps que la fiche se relise
  const [toutVoir, setToutVoir] = useState(false);
  const auj = isoJour();
  const toutes = [...(v.actions || []), ...(v.faites || [])].map((x) => ({ ...x, statut: etat[x.id] || x.statut }));
  const ouvertes = toutes.filter((x) => x.statut !== "faite").sort((x, y) => String(x.echeance || "9").localeCompare(String(y.echeance || "9")));
  const precedentes = toutes.filter((x) => x.statut === "faite").sort((x, y) => String(y.faite_le || "").localeCompare(String(x.faite_le || "")));
  const basculer = async (x) => {
    const vers = x.statut === "faite" ? "ouverte" : "faite";
    setEtat((e) => ({ ...e, [x.id]: vers }));
    try {
      await base44.request("PATCH", `/api/fiche-dossier/actions/${x.id}`, { body: { statut: vers } });
      rafraichirFiche(queryClient);
      queryClient.invalidateQueries({ queryKey: ["fiche-dossier-mes-actions"] });
    } catch (e) {
      setEtat((s) => { const n = { ...s }; delete n[x.id]; return n; });
      toast.error(e?.message || "L'action n'a pas changé.");
    }
  };
  // La même tâche notée deux fois (« …si l'offre n'est pas arrivée » et « …n'est pas arrivée par mail ») : une ligne,
  // « notée 2 fois » ; la cocher coche les deux (1er déc. 2026).
  const fondre = (l) => fusionner(l, (x) => x.titre, (x) => x.echeance || x.faite_le || null, 14);
  const parties = [
    ["En retard", fondre(ouvertes.filter((x) => x.echeance && x.echeance < auj))],
    ["Aujourd'hui", fondre(ouvertes.filter((x) => x.echeance === auj))],
    ["À venir", fondre(ouvertes.filter((x) => x.echeance && x.echeance > auj))],
    ["Sans date", fondre(ouvertes.filter((x) => !x.echeance))],
    ["Actions précédentes", fondre(precedentes)],
  ].filter(([, l]) => l.length);
  if (!parties.length) return <section className={`${CARTE} px-5 py-6 text-center text-[15px] text-ardoise`}>Rien à faire pour l'instant.</section>;
  return (
    <div className="flex flex-col gap-3">
      {/* Les titres hors des cartes, en blanc, comme Résumé IA et Fiches envoyées (1er déc. 2026, Jules). */}
      {parties.map(([titre, liste], i) => (
        <React.Fragment key={titre}>
          <h3 className={`m-0 -mb-1 px-1 text-[20px] font-normal text-encre ${i ? "mt-1" : ""}`}>{titre}</h3>
          <section className="rounded-[16px] bg-relief px-4 py-2">
            <ul className="m-0 list-none p-0">
              {/* Les actions précédentes : les trois dernières, puis « Voir tout » (1er déc. 2026, Jules). */}
              {(titre === "Actions précédentes" && !toutVoir ? liste.slice(0, 3) : liste).map((g) => <LigneActionFiche key={g.tete.id} x={g.tete} aussi={g.autres.length} nom={v.nom} fait={g.tete.statut === "faite"} onCocher={() => { basculer(g.tete); for (const y of g.autres) basculer(y); }} />)}
            </ul>
            {titre === "Actions précédentes" && liste.length > 3 && (
              <button type="button" onClick={() => setToutVoir((t) => !t)} className="w-full border-t border-trait py-2.5 text-center text-[13.5px] text-craie transition-colors hover:text-encre" style={{ background: "transparent" }}>
                {toutVoir ? "Réduire" : `Voir tout · ${liste.length}`}
              </button>
            )}
          </section>
        </React.Fragment>
      ))}
    </div>
  );
}


/** Une fiche liée (capture de Jules ; le rond des initiales retiré le même jour) : le nom, l'adresse ou la ville dessous, la
 * flèche à droite ; un clic ouvre la fiche ; la croix au survol retire le lien, comme dans la fiche actuelle. */
function LigneLiee({ l, lieu = null, onOuvrir, onRetirer }) {
  const [nomCourt, ...reste] = String(l.nom || "").split(/\s+-\s+/);
  const detailEtape = l.genre === "bien" ? String(l.etape || "").split(/\s+·\s+/).slice(1).join(" · ") || null : null;
  const sous = [adresseLisible(lieu || reste.join(" - ")) || null, detailEtape, l.genre !== "bien" ? l.ressenti || null : null].filter(Boolean).join(" · ");
  // À droite, le chevron ; au survol, la croix apparaît à sa gauche (1er déc. 2026, Jules).
  return (
    <li className="group/ligne relative">
      <button type="button" onClick={() => onOuvrir(l.cle)} className="flex w-full min-w-0 items-center gap-4 rounded-[14px] py-2.5 pl-3 pr-16 text-left transition-colors hover:bg-encre/[0.06]" style={{ background: "transparent" }}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-normal leading-[1.3] text-encre">{adresseLisible(nomCourt)}</span>
          {sous && <span className="block truncate text-[13.5px] text-ardoise">{sous}</span>}
        </span>
      </button>
      <ChevronRight aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ardoise" strokeWidth={1.8} />
      <button type="button" onClick={() => onRetirer(l)} aria-label={`Retirer ${l.nom} de cette fiche`} title="Retirer de cette fiche"
        className="absolute right-8 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-brume opacity-0 transition-opacity duration-200 hover:text-encre focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
        <X className="h-3.5 w-3.5" strokeWidth={1.8} />
      </button>
    </li>
  );
}

/**
 * L'onglet Dossiers de la nouvelle fiche, structuré comme Action (1er déc. 2026, Jules) : un titre en blanc au-dessus de
 * chaque carte (Dossiers, Clients, Agents, Agences), une ligne par fiche liée.
 */
function OngletDossiers({ v, lieux = {}, onOuvrir }) {
  const queryClient = useQueryClient();
  const [retires, setRetires] = useState(() => new Set());
  const liees = (v.liees || []).filter((l) => !retires.has(l.cle));
  const retirer = async (l) => {
    setRetires((s) => new Set(s).add(l.cle));
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/delier", { body: { de: v.cle, vers: l.cle } });
      rafraichirFiche(queryClient);
      toast.success(`${l.nom} retiré de la fiche.`, { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/fiche-dossier/relier", { body: { avant: r.avant || [] } }).then(() => { setRetires((s) => { const n = new Set(s); n.delete(l.cle); return n; }); rafraichirFiche(queryClient); }) } });
    } catch (e) {
      setRetires((s) => { const n = new Set(s); n.delete(l.cle); return n; });
      toast.error(e?.message || "Le lien n'a pas été retiré.");
    }
  };
  // Les dossiers rangés par catégorie, leur étape (1er déc. 2026, Jules : « pas tous dans une card ») ; puis les personnes.
  const ORDRE_ETAPES = ["Fiche reçue", "Pré-analyse", "Documents", "Analyse", "Projet", "Visios", "LOI", "Offre", "Compromis", "Acte"];
  // L'étape seule en titre (« Compromis »), son détail sur la ligne du dossier ; le plus avancé en premier (1er déc. 2026).
  const etapeDe = (l) => String(l.etape || "Dossier").split(/\s+·\s+/)[0];
  const etapes = [...new Set(liees.filter((l) => l.genre === "bien").map(etapeDe))]
    .sort((a, b) => (ORDRE_ETAPES.indexOf(b) + 1 || 0) - (ORDRE_ETAPES.indexOf(a) + 1 || 0));
  const parties = [
    ...etapes.map((e) => [e, liees.filter((l) => l.genre === "bien" && etapeDe(l) === e), true]),
    ...[["client", "Clients"], ["agent", "Agents"], ["agence", "Agences"]].map(([g, titre]) => [titre, liees.filter((l) => l.genre === g)]),
  ].filter(([, l]) => l.length);
  if (!parties.length) return <section className={`${CARTE} px-5 py-6 text-center text-[15px] text-ardoise`}>Aucun dossier encore : lie une note à un bien et à cette fiche.</section>;
  return (
    <div className="flex flex-col gap-3">
      {/* Le titre hors de la carte, avec le nombre, sans point de couleur (1er déc. 2026, Jules). */}
      {parties.map(([titre, liste], i) => (
        <React.Fragment key={titre}>
          <h3 className={`m-0 -mb-1 flex items-center gap-2.5 px-1 text-[20px] font-normal text-encre ${i ? "mt-1" : ""}`}>
            {titre}<span className="text-[15px] font-normal tabular-nums text-ardoise">{liste.length}</span>
          </h3>
          <section className="rounded-[20px] bg-relief px-3 py-2">
            <ul className="m-0 list-none p-0">{liste.map((l) => <LigneLiee key={l.cle} l={l} lieu={lieux[l.cle] || null} onOuvrir={onOuvrir} onRetirer={retirer} />)}</ul>
          </section>
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * L'onglet Historique de la nouvelle fiche (1er déc. 2026, Jules : « une card par truc ; les dates en dehors de la
 * card », puis « garde la timeline avec la frise verticale, juste tu mets les cards ») : la frise de la fiche actuelle,
 * chaque entrée dans sa carte (son titre, ce que la note a rangé, qui et à quelle heure), sa date au-dessus, la croix
 * au survol qui la retire de la fiche.
 */
/**
 * L'Historique d'un client (17 déc. 2026, Jules) : ses appels (résumé puis transcription au clic) et le journal de sa fiche
 * sur une seule liste ; ce qui raconte la même chose à quelques jours d'écart ne fait qu'une ligne, comme avant ; la croix
 * du survol retire une ligne du journal (Annuler dans l'avis).
 */
const SORTES_JOURNAL = { note: "Note", appel: "Appel", mail: "Mail", envoi: "Envoi", import: "Import", whatsapp: "WhatsApp" };
function HistoriqueClient({ v }) {
  const queryClient = useQueryClient();
  const [retires, setRetires] = useState(() => new Set());
  const appels = useQuery({ queryKey: ["fiche-strategie", v.cle, null], queryFn: () => base44.request("GET", `/api/fiche-dossier/strategie?cle=${encodeURIComponent(v.cle)}&nom=${encodeURIComponent(v.nom || "")}`), staleTime: 60_000 });
  const retirer = async (j) => {
    setRetires((x) => new Set(x).add(j.id));
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/fiche/retirer", { body: { cle: v.cle, id: j.id, sorte: "journal" } });
      rafraichirFiche(queryClient);
      toast.success("Retiré de l'historique", { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/fiche-dossier/fiche/remettre", { body: { avant: r.avant || [] } }).then(() => { setRetires((x) => { const n = new Set(x); n.delete(j.id); return n; }); rafraichirFiche(queryClient); }) } });
    } catch (e) {
      setRetires((x) => { const n = new Set(x); n.delete(j.id); return n; });
      toast.error(e?.message || "La ligne n'a pas été retirée.");
    }
  };
  const journal = (v.journal || []).filter((j) => !retires.has(j.id));
  const groupes = fusionner(journal, (j) => [j.titre, ...(j.lignes || []).map((l) => l.texte)].join(" "), (j) => j.le, 5);
  const entrees = [
    ...(appels.data?.appels || []).map((a) => ({
      id: `appel-${a.id}`, le: a.le, titre: a.titre || "Appel",
      sous: ["Appel", a.duree_min ? `${a.duree_min} min` : null, a.par].filter(Boolean).join(" · "),
      appel: { cle: v.cle, nom: v.nom, id: a.id },
    })),
    ...groupes.map(({ tete: j, autres }) => ({
      id: j.id, le: j.le, titre: j.titre || j.lignes?.[0]?.texte || "Note",
      sous: [SORTES_JOURNAL[j.source] || null, j.par].filter(Boolean).join(" · ") || null,
      lignes: [...new Set([j, ...autres].flatMap((x) => x.lignes || []).map((l) => l.texte).filter((t) => t && t !== j.titre))].slice(0, 6),
      onRetirer: () => { retirer(j); for (const x of autres) retirer(x); },
    })),
  ];
  return <Historique entrees={entrees} chargement={appels.isLoading && !journal.length} />;
}

/**
 * L'Historique d'un agent (17 déc. 2026, Jules : « on les a forcément appelés une fois : la date de l'appel, celle du mail,
 * et un clic montre la transcription ») : ses appels du mode appel (qui, l'issue, la durée ; ouverts, le résumé puis
 * « Lire la transcription » quand elle est gardée), et le reste de son journal (mails, fiches, notes) ; les lignes
 * d'appel du journal, recopies des mêmes appels, laissent la place aux appels eux-mêmes.
 */
const idDuCarnet = (cle) => (String(cle || "").startsWith("agent:") ? String(cle).slice(6) : null);
const useAppelsAgent = (cle) => useQuery({ queryKey: ["fiche-agent-appels", idDuCarnet(cle)], queryFn: () => base44.request("GET", `/api/prospection/agents/${idDuCarnet(cle)}/appels`), enabled: !!idDuCarnet(cle), staleTime: 60_000, retry: false });
const dureeCourte = (s) => (s ? (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`) : null);
const jourLong = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

/** Pure : le résumé d'un agent sans résumé, tiré de ses appels (leurs résumés, déjà écrits à l'appel), sans IA. */
function resumeDesAppels(appels = []) {
  const parles = appels.filter((a) => a.resume || a.passe || a.notes);
  if (!parles.length) return appels.length ? `Appelé ${appels.length} fois, le dernier le ${jourLong(appels[0].le)}${appels[0].issue ? ` (${String(appels[0].issue).toLowerCase()})` : ""}. Aucun échange résumé pour l'instant.` : "";
  return parles.slice(0, 3).map((a) => `Le ${jourLong(a.le)}${a.par ? `, avec ${a.par}` : ""} : ${String(a.resume || a.passe || a.notes).trim()}`).join("\n\n");
}

/**
 * Pure : le résumé d'un agent sans résumé ni appel (18 déc. 2026, Jules : « il faut que tout le monde ait un résumé »),
 * sans IA : qui il est, ses fiches envoyées (la phrase de server/fiche-dossier/fiches-envoyees.js), le dernier échange.
 */
function resumeSansAppel(v) {
  const qui = v.detail ? `Agent, ${v.detail.replace(/ · /g, ", ")}.` : "Agent.";
  const derniere = v.derniere?.texte ? `Dernier échange le ${jourLong(v.derniere.le)} : ${String(v.derniere.texte).trim()}` : null;
  return [qui, v.envois?.resume || null, derniere || (v.envois?.resume ? null : "Ni fiche reçue ni appel pour l'instant.")].filter(Boolean).join(" ");
}

function HistoriqueAgent({ v }) {
  const q = useAppelsAgent(v.cle);
  const appels = q.data?.appels || [];
  // Un appel une seule fois (18 déc. 2026, Jules) : la note « Appel de Maxime · À rappeler : … » écrite le même jour que
  // l'appel en est la recopie ; elle quitte la liste et son texte devient le résumé de l'appel quand il n'en a pas.
  const jourDe = (iso) => String(iso || "").slice(0, 10);
  const jours = new Set(appels.map((a) => jourDe(a.le)));
  const texteDe = (j) => [j.titre, ...(j.lignes || []).map((l) => l.texte)].filter(Boolean).join("\n");
  const recopies = (v.journal || []).filter((j) => appels.length && (j.source === "appel" || (/^appel\b/i.test(String(j.titre || "")) && jours.has(jourDe(j.le)))));
  const journal = (v.journal || []).filter((j) => !recopies.includes(j));
  const entrees = [
    ...appels.map((a) => ({
      id: `appel-${a.id}`, le: a.le, titre: a.issue ? `${a.sens || "Appel"} : ${a.issue}` : a.sens || "Appel",
      sous: [a.sens || "Appel", dureeCourte(a.duree_s), a.par].filter(Boolean).join(" · "),
      detail: <DetailAppel resume={a.resume || a.passe || a.notes || recopies.filter((j) => jourDe(j.le) === jourDe(a.le)).map(texteDe).join("\n\n") || ""} repliques={String(a.transcription || "").split(/\n+/).map((t) => t.trim()).filter(Boolean).map((texte, n) => ({ n, nom: "", client: false, texte }))} />,
    })),
    ...journal.map((j) => ({
      id: j.id, le: j.le, titre: j.titre || j.lignes?.[0]?.texte || "Note",
      sous: [SORTES_JOURNAL[j.source] || null, j.par].filter(Boolean).join(" · ") || null,
      lignes: [...new Set((j.lignes || []).map((l) => l.texte).filter((t) => t && t !== j.titre))].slice(0, 6),
    })),
  ];
  return <Historique entrees={entrees} chargement={q.isLoading && !journal.length} />;
}

function OngletHistorique({ v }) {
  const queryClient = useQueryClient();
  const [retires, setRetires] = useState(() => new Set());
  const journal = (v.journal || []).filter((j) => !retires.has(j.id));
  const jourDe = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "Sans date");
  const retirer = async (j) => {
    setRetires((s) => new Set(s).add(j.id));
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/fiche/retirer", { body: { cle: v.cle, id: j.id, sorte: "journal" } });
      rafraichirFiche(queryClient);
      toast.success("Retiré de l'historique", { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/fiche-dossier/fiche/remettre", { body: { avant: r.avant || [] } }).then(() => { setRetires((s) => { const n = new Set(s); n.delete(j.id); return n; }); rafraichirFiche(queryClient); }) } });
    } catch (e) {
      setRetires((s) => { const n = new Set(s); n.delete(j.id); return n; });
      toast.error(e?.message || "La ligne n'a pas été retirée.");
    }
  };
  if (!journal.length) return <section className={`${CARTE} px-5 py-6 text-center text-[15px] text-ardoise`}>Rien encore dans l'historique.</section>;
  // Une seule colonne, regroupée par jour (1er déc. 2026 : « les bulles alternées font penser à une conversation ») ; ce
  // qui raconte la même chose à quelques jours d'écart (le mail reçu, sa réception, l'envoi, le point) ne fait qu'une
  // carte, avec ses autres sources dessous.
  const SOURCE = { note: "note", appel: "appel", mail: "mail", envoi: "envoi", import: "import", whatsapp: "WhatsApp" };
  const groupes = fusionner(journal, (j) => [j.titre, ...(j.lignes || []).map((l) => l.texte)].join(" "), (j) => j.le, 5);
  const jours = [];
  for (const g of groupes) {
    const t = jourDe(g.tete.le);
    if (!jours.length || jours.at(-1)[0] !== t) jours.push([t, []]);
    jours.at(-1)[1].push(g);
  }
  const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  return (
    <div className="flex flex-col gap-2">
      {jours.map(([jour, gs], i) => (
        <React.Fragment key={jour}>
          <h3 className={`m-0 px-1 text-[13.5px] font-normal text-ardoise ${i ? "mt-3" : ""}`}>{majuscule(jour)}</h3>
          {gs.map(({ tete: j, autres }) => {
            const lignes = [...new Map([j, ...autres].flatMap((x) => x.lignes || []).filter((l) => l.texte && l.texte !== j.titre).map((l) => [sansAccents(l.texte), l])).values()].slice(0, 4);
            const sources = [...new Set(autres.map((x) => SOURCE[x.source] || x.source).filter(Boolean))];
            return (
              <section key={j.id} className="group/ligne flex items-start gap-2 rounded-[16px] bg-relief px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-[16px] font-normal leading-[1.4] text-encre">{j.titre || j.lignes?.[0]?.texte || "Note"}</span>
                  {lignes.map((l, k) => <span key={k} className="text-[13.5px] leading-[1.5] text-craie">{l.texte}</span>)}
                  <span className="text-[12.5px] text-ardoise">{[j.par, j.le ? new Date(j.le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null, autres.length ? `aussi par ${sources.length ? sources.join(", ") : `${autres.length} autre${autres.length > 1 ? "s" : ""} source${autres.length > 1 ? "s" : ""}`}` : null].filter(Boolean).join(" · ")}</span>
                </div>
                <button type="button" onClick={() => { retirer(j); for (const x of autres) retirer(x); }} aria-label={`Retirer de l'historique : ${j.titre || "cette ligne"}`} title="Retirer de l'historique"
                  className="grid h-6 w-6 flex-none place-items-center rounded-full text-brume opacity-0 transition-opacity hover:text-encre focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
                  <X className="h-3.5 w-3.5" strokeWidth={1.8} />
                </button>
              </section>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * L'onglet Notes de la nouvelle fiche (1er déc. 2026, capture de Jules) : une carte par note, en tête les initiales de
 * qui l'a écrite dans un rond pervenche, son prénom et la date à droite ; le texte ; en pied, ce à quoi la note est liée
 * en pastilles (« MACSF », ou « 2 fiches » au-delà d'une), qui ouvrent la fiche ; la croix au survol la retire.
 */
function OngletNotes({ v, liens = {}, onOuvrir }) {
  const queryClient = useQueryClient();
  const [retirees, setRetirees] = useState(() => new Set());
  const notes = (v.notes || []).filter((n) => !retirees.has(n.id)).sort((a, b) => String(b.le || "").localeCompare(String(a.le || "")));
  const retirer = async (n) => {
    setRetirees((s) => new Set(s).add(n.id));
    try {
      const r = await base44.request("POST", "/api/fiche-dossier/fiche/retirer", { body: { cle: v.cle, id: n.id } });
      rafraichirFiche(queryClient);
      toast.success("Note retirée", { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/fiche-dossier/fiche/remettre", { body: { avant: r.avant || [] } }).then(() => { setRetirees((s) => { const x = new Set(s); x.delete(n.id); return x; }); rafraichirFiche(queryClient); }) } });
    } catch (e) {
      setRetirees((s) => { const x = new Set(s); x.delete(n.id); return x; });
      toast.error(e?.message || "La note n'a pas été retirée.");
    }
  };
  const pastille = "inline-flex h-7 items-center rounded-full bg-relief px-3 text-[12.5px] text-craie transition-colors hover:text-encre";
  return (
    <div className="flex flex-col gap-3">
      {/* Un seul champ (1er déc. 2026) : la barre du bas ; onglet Notes ouvert, ce qu'on y tape devient une note. */}
      {!notes.length && <section className={`${CARTE} px-5 py-6 text-center text-[15px] text-ardoise`}>Pas encore de note : écris-la dans la barre du bas.</section>}
      {notes.map((n) => {
        const l = liens[n.id] || [];
        return (
          <section key={n.id} className="group/ligne flex flex-col gap-3 rounded-[20px] bg-relief px-5 py-4">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid h-8 w-8 flex-none place-items-center rounded-full bg-pervenche/15 text-[12.5px] font-normal text-pervenche">{String(n.par || "?").slice(0, 2).toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate text-[16px] font-normal text-encre">{n.par || "L'équipe"}</span>
              <span className="flex-none text-[13.5px] text-ardoise">{n.le ? new Date(n.le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : ""}</span>
              <button type="button" onClick={() => retirer(n)} aria-label="Retirer cette note" title="Retirer cette note"
                className="grid h-6 w-6 flex-none place-items-center rounded-full text-brume opacity-0 transition-opacity hover:text-encre focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
                <X className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
            <p className="m-0 text-[16px] leading-[1.55] text-encre [text-wrap:pretty]">{n.texte}</p>
            {l.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {l.length > 1
                  ? <span className={pastille}>{l.length} fiches</span>
                  : <button type="button" onClick={() => onOuvrir(l[0].cle)} className={pastille} style={{ background: undefined }}>{l[0].nom}</button>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * « Plus » de la nouvelle fiche (1er déc. 2026, Jules : « oui, vas-y ») : ouvrir la fiche dans le CRM ou la Prospection,
 * la lier à un dossier ou à un client, changer la photo, copier le téléphone et le mail. Rien qui supprime : les croix
 * des onglets le font.
 */
function MenuPlus({ v, d, tel = null, wa = null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [lier, setLier] = useState(false);
  const fichier = useRef(null);
  const photoPossible = /^(agent|client|twenty):/.test(String(v.cle || ""));
  const lien = v.lien || null;
  const motLien = /^\/Prospection/.test(lien || "") ? "Ouvrir dans la Prospection" : /^\/CRM/i.test(lien || "") ? "Ouvrir dans le CRM" : "Ouvrir sa page";
  const coordonnees = [d.telephone, d.email].filter(Boolean).join("\n");
  const poserPhoto = async (f) => {
    if (!f) return;
    const form = new FormData();
    form.append("cle", v.cle);
    form.append("fichier", f);
    try {
      await base44.request("POST", "/api/fiche-dossier/photo", { body: form, isForm: true });
      rafraichirFiche(queryClient);
      toast.success("Photo posée.");
    } catch (e) { toast.error(e?.message || "La photo n'a pas été posée."); }
  };
  // Appeler, Mail et Message passent dans les trois points (13 déc. 2026, Jules : « juste trois petits points et la croix »).
  const choix = [
    tel ? ["Appeler", () => { window.location.href = tel; }] : null,
    d.email ? ["Envoyer un mail", () => { window.location.href = `mailto:${d.email}`; }] : null,
    wa ? ["Message WhatsApp", () => window.open(wa, "_blank", "noopener")] : null,
    lien ? [motLien, () => navigate(lien)] : null,
    ["Lier à un dossier ou à un client", () => setLier(true)],
    photoPossible ? ["Changer la photo", () => fichier.current?.click()] : null,
    coordonnees ? ["Copier le téléphone et le mail", () => navigator.clipboard?.writeText(coordonnees).then(() => toast.success("Coordonnées copiées")).catch(() => {})] : null,
  ].filter(Boolean);
  return (
    <div className="relative">
      <IconeEntete icone={MoreHorizontal} mot="Plus" onClick={() => setOuvert((o) => !o)} pressed={ouvert} />
      <input ref={fichier} type="file" accept="image/*" className="hidden" onChange={(e) => { poserPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      {ouvert && (
        <div role="menu" className="absolute right-0 top-10 z-20 flex min-w-[250px] flex-col rounded-[14px] bg-barre p-1.5 text-left shadow-[0_18px_40px_rgb(0_0_0/0.28)]">
          {choix.map(([mot, faire]) => (
            <button key={mot} type="button" role="menuitem" onClick={() => { setOuvert(false); faire(); }}
              className="rounded-[10px] px-3 py-2 text-left text-[15px] text-encre transition-colors hover:bg-relief" style={{ background: "transparent" }}>{mot}</button>
          ))}
        </div>
      )}
      {lier && <LierFiche v={v} onFermer={() => setLier(false)} />}
    </div>
  );
}

/** La recherche pour lier la fiche à un dossier, un client ou un agent : on tape, on choisit, c'est lié des deux côtés. */
function LierFiche({ v, onFermer }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const deja = new Set([v.cle, ...(v.liees || []).map((l) => l.cle)]);
  const r = useQuery({ queryKey: ["fiche-chercher", q], queryFn: () => base44.request("GET", `/api/fiche-dossier/chercher?q=${encodeURIComponent(q)}`), enabled: q.trim().length >= 2, staleTime: 30_000, retry: false });
  const groupes = [["Dossiers", r.data?.biens], ["Clients", r.data?.clients], ["Agents", r.data?.agents]].map(([t, l]) => [t, (l || []).filter((x) => !deja.has(x.cle))]).filter(([, l]) => l.length);
  const lierA = async (x) => {
    try {
      await base44.request("POST", "/api/fiche-dossier/lier", { body: { a: { cle: v.cle, genre: v.genre, nom: v.nom }, b: { cle: x.cle, genre: x.genre, nom: x.nom } } });
      rafraichirFiche(queryClient);
      queryClient.invalidateQueries({ queryKey: ["fiche-dossier"] });
      toast.success(`${x.nom} lié à la fiche.`, { action: { mot: "Annuler", faire: () => base44.request("POST", "/api/fiche-dossier/delier", { body: { de: v.cle, vers: x.cle } }).then(() => rafraichirFiche(queryClient)) } });
      onFermer();
    } catch (e) { toast.error(e?.message || "Le lien n'a pas été posé."); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[90] grid place-items-start justify-center bg-black/40 px-4 pt-[12vh]" onClick={onFermer}>
      <div className="flex w-full max-w-[480px] flex-col gap-3 rounded-[20px] bg-barre p-4 shadow-[0_18px_40px_rgb(0_0_0/0.28)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Un dossier, un client, un agent…" aria-label="Chercher la fiche à lier"
            className="h-11 min-w-0 flex-1 rounded-[14px] bg-relief px-4 text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-craie hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" strokeWidth={1.8} /></button>
        </div>
        {q.trim().length < 2 ? <p className="m-0 px-1 text-[13.5px] text-ardoise">Tape au moins deux lettres.</p>
          : r.isLoading ? <p className="m-0 px-1 text-[13.5px] text-brume">Recherche…</p>
            : !groupes.length ? <p className="m-0 px-1 text-[13.5px] text-ardoise">Rien trouvé.</p>
              : groupes.map(([titre, liste]) => (
                <div key={titre} className="flex flex-col">
                  <span className="px-1 pb-1 text-[12.5px] text-ardoise">{titre}</span>
                  {liste.map((x) => (
                    <button key={x.cle} type="button" onClick={() => lierA(x)} className="flex flex-col rounded-[12px] px-3 py-2 text-left transition-colors hover:bg-relief" style={{ background: "transparent" }}>
                      <span className="text-[15px] text-encre">{x.nom}</span>
                      {x.detail && <span className="text-[13.5px] text-ardoise">{x.detail}</span>}
                    </button>
                  ))}
                </div>
              ))}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Les relances d'un agent, en tête de sa fiche (11 déc. 2026, Jules : « son niveau, quand on l'a appelé, quand la relance
 * est prévue ») : quatre lignes au dessin des champs du CRM. Lu à part (/api/prospection/relances/agent), sans IA ;
 * rien si la fiche n'est pas celle d'un agent de Klocka ou si on n'y a pas accès.
 */
const jourFiche = (j) => (j ? new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: String(j).slice(0, 4) === String(new Date().getFullYear()) ? undefined : "numeric", timeZone: "UTC" }) : null);
function RelancesAgent({ cle }) {
  const id = String(cle || "").startsWith("agent:") ? String(cle).slice("agent:".length) : null;
  const q = useQuery({ queryKey: ["fiche-relances-agent", id], queryFn: () => base44.request("GET", `/api/prospection/relances/agent?agent=${encodeURIComponent(id)}`), enabled: !!id, staleTime: 60_000, retry: false });
  const r = q.data?.relances;
  if (!r) return null;
  const lignes = [
    ["Niveau", r.niveau === "N" ? "Nouveau, jamais appelé" : r.niveau ? `Agent ${r.niveau}` : null],
    ["Dernier appel", r.dernier_appel ? [jourFiche(r.dernier_appel.le), r.dernier_appel.par].filter(Boolean).join(" · ") : null],
    ["Prochain appel", r.prochain_appel ? [r.prochain_appel.en_retard ? "En retard, à faire aujourd'hui" : jourFiche(r.prochain_appel.le), r.prochain_appel.raison].filter(Boolean).join(" · ") : null],
    ["Prochain mail", r.prochain_mail ? jourFiche(r.prochain_mail.le) : null],
  ];
  return (
    <section aria-label="Relances" className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-x-10">
      {lignes.map(([libelle, valeur]) => (
        <div key={libelle} className="grid min-h-[40px] grid-cols-[132px_minmax(0,1fr)] items-center gap-2 border-b border-trait">
          <span className="text-[13px] text-ardoise">{libelle}</span>
          <span className={`min-w-0 px-2 py-1.5 text-[14px] ${valeur ? "text-encre" : "text-brume"}`}>{valeur || "Rien de prévu"}</span>
        </div>
      ))}
    </section>
  );
}

/**
 * Où on en est avec un agent, en une ligne sous son résumé (18 déc. 2026, Jules) : son niveau et le prochain appel, lus
 * comme RelancesAgent (même requête, sans IA) ; le détail reste dans Détails.
 */
function OuOnEnEstAgent({ cle }) {
  const id = String(cle || "").startsWith("agent:") ? String(cle).slice("agent:".length) : null;
  const q = useQuery({ queryKey: ["fiche-relances-agent", id], queryFn: () => base44.request("GET", `/api/prospection/relances/agent?agent=${encodeURIComponent(id)}`), enabled: !!id, staleTime: 60_000, retry: false });
  const r = q.data?.relances;
  if (!r) return null;
  const p = r.prochain_appel;
  const prochain = p ? (p.en_retard ? "À rappeler aujourd'hui, en retard" : `Prochain appel le ${jourFiche(p.le)}`) : "Aucun appel prévu";
  const niveau = r.niveau === "N" ? "jamais appelé" : r.niveau ? `agent ${r.niveau}` : null;
  return (
    <div className="flex flex-col">
      <TitreChevron sansChevron>Où on en est</TitreChevron>
      <p className={`m-0 mt-2.5 text-[15px] leading-[1.65] ${p?.en_retard ? "text-alerte" : "text-encre"}`}>{[prochain, niveau].filter(Boolean).join(" · ")}</p>
    </div>
  );
}

/** La fiche d'un agent (FicheAgentVue) : un résumé pour chacun, celui de sa fiche, sinon tiré de ses appels. */
function FicheAgent({ v, d, points, crm, envoyees, onOuvrir, ongletDepart, actions }) {
  const appels = useAppelsAgent(v.cle);
  const resume = points.data?.points?.length ? points.data.points.map((x) => x.texte).join("\n\n") : v.resume || resumeDesAppels(appels.data?.appels) || resumeSansAppel(v);
  return (
    <FicheAgentVue v={v} crm={crm} email={d.email} resume={resume} chargementResume={points.isLoading || appels.isLoading} ongletDepart={ongletDepart}
      envoyees={envoyees} projets={v.envois?.projets || []} devenir={v.envois?.devenir || null} onOuvrir={onOuvrir} relances={<RelancesAgent cle={v.cle} />} ouOnEnEst={idDuCarnet(v.cle) ? <OuOnEnEstAgent cle={v.cle} /> : null} historique={<HistoriqueAgent v={v} />} actions={actions} />
  );
}

export function NouvelleFiche({ d, onOuvrir, onFermer = null, noteId = null, ongletDepart = null }) {
  const v = d.vue;
  // Une seule liste de fiches envoyées (1er déc. 2026 : elle apparaissait deux fois, différente) : celles reçues de lui
  // par mail (v.envois, ce qui fait foi), sinon les dossiers liés à sa fiche.
  const envoyees = v.envois?.lignes?.length
    ? v.envois.lignes.map((l) => ({ id: l.id, titre: [l.titre, l.ou].filter(Boolean).join(", "), le: l.jour, prixTxt: l.prix || null, loyerTxt: l.loyer || null, rendement: l.rendement ?? null, par: l.qui || null, url: l.fiche?.url || l.mail_url || null, memoireId: l.memoire_id || null, devenuProjet: !!l.deal_id && (v.envois.projets || []).some((p) => p.deal_id === l.deal_id), cle: l.deal_id ? `deal:${l.deal_id}` : l.envoi?.startsWith?.("deal:") ? l.envoi : null }))
    : (d.envoyees || []).map((f) => ({ id: f.deal_id, titre: f.titre, le: f.le, prixTxt: k(f.prix), loyerTxt: f.loyer ? `${k(f.loyer)} de loyer` : null, rendement: f.rendement, par: f.par, cle: `deal:${f.deal_id}` }));
  const clientCrm = crmDeLaFiche(v);
  // Le dessin de la fiche CRM pour tout client et tout agent ; l'onglet Fiche seulement quand il a sa ligne au CRM.
  const dessinCrm = ["client", "agent"].includes(v.genre);
  const [onglet, setOnglet] = useState(ongletDepart || (clientCrm ? "crm" : "resume"));
  const [onglets, setOnglets] = useState([]);
  // La liste vient de la fiche actuelle ; on ne la remplace que si elle change, pour ne pas boucler.
  const recevoirOnglets = useCallback((l) => setOnglets((avant) => (JSON.stringify(avant) === JSON.stringify(l) ? avant : l)), []);
  const [liste, setListe] = useState(null);
  const liees = v.liees || [];
  const par = (g) => liees.filter((l) => l.genre === g);
  const genres = GENRES.filter(([g]) => g === v.genre || par(g).length).map(([g, mot]) => [g, g === v.genre ? mot : `${mot} · ${par(g).length}`]);
  const tel = d.telephone ? `tel:${String(d.telephone).replace(/\s/g, "")}` : null;
  const wa = d.telephone ? `https://wa.me/${String(d.telephone).replace(/\D/g, "").replace(/^0/, "33")}` : null;
  // Pas de points pour un client (17 déc. 2026, Jules : « je vois un long résumé, c'est ce que je veux, puis au bout de
  // deux secondes il devient quatre petites phrases ») : son résumé se montre en entier, sans relecture par l'IA.
  const points = useQuery({ queryKey: ["planche-fiche-points", v.cle], queryFn: () => base44.request("GET", `/api/fiche-dossier/planche/points?cle=${encodeURIComponent(v.cle)}`), enabled: !!v.resume && v.genre !== "client", staleTime: 10 * 60_000, retry: false });
  // Un client : la fiche de la planche /PlancheFicheClient (17 déc. 2026, Jules : « mets-le dans la bonne version en vrai ») :
  // le nom à gauche, la photo à droite, Résumé · Fiche · Projets · Historique au milieu (FicheClient.jsx).
  if (v.genre === "client") {
    const resume = v.resume || "";
    return (
      <FicheClientVue v={v} crm={clientCrm} email={d.email} resume={resume} chargementResume={false} ongletDepart={ongletDepart}
        historique={<HistoriqueClient v={v} />}
        actions={<div className="flex items-center gap-0.5"><MenuPlus v={v} d={d} tel={tel} wa={wa} />{onFermer && <IconeEntete icone={X} mot="Fermer la fiche" onClick={onFermer} />}</div>} />
    );
  }
  // Un agent : la même fiche, avec ses fiches envoyées à la place des projets (17 déc. 2026, Jules : « fais exactement
  // pareil pour les agents »).
  if (v.genre === "agent") {
    return <FicheAgent v={v} d={d} points={points} crm={clientCrm} envoyees={envoyees} onOuvrir={onOuvrir} ongletDepart={ongletDepart}
      actions={<div className="flex items-center gap-0.5"><MenuPlus v={v} d={d} tel={tel} wa={wa} />{onFermer && <IconeEntete icone={X} mot="Fermer la fiche" onClick={onFermer} />}</div>} />;
  }
  return (
    <div className="flex min-h-full flex-col gap-4">
      {/* Un seul en-tête pour client, agent et bien (13 déc. 2026, Jules : « la tête et le nom centrés, à chaque fois ;
          à droite, juste les trois petits points et la croix, sans fond ») : Appeler, Mail et Message sont dans les
          trois points. */}
      <div className="relative flex flex-col items-center gap-2 px-20 pt-1 text-center max-md:px-12">
        <div className="absolute right-0 top-0 flex items-center gap-0.5">
          <MenuPlus v={v} d={d} tel={tel} wa={wa} />
          {onFermer && <IconeEntete icone={X} mot="Fermer la fiche" onClick={onFermer} />}
        </div>
        <span className="grid h-16 w-16 flex-none place-items-center overflow-hidden rounded-full font-[family-name:var(--k-police-titre)] text-[21px] text-encre ring-1 ring-encre/15 shadow-[0_8px_24px_rgb(0_0_0/0.25)]"
          style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
          {v.photo ? <img src={v.photo} alt="" className="h-full w-full object-cover object-[50%_25%]" /> : initiales(v.nom)}
        </span>
        {/* Mettre l'agent en favori (1er déc. 2026, Jules) : l'étoile à droite du nom. */}
        <div className="flex min-w-0 max-w-full items-center justify-center gap-1.5">
          <h2 className="m-0 line-clamp-2 font-[family-name:var(--k-police-titre)] text-[28px] font-normal leading-tight text-encre">{v.nom}</h2>
          {v.genre === "agent" && /^(agent:|twenty:agentImmobilier:)/.test(v.cle) && <EtoileAgent cle={v.cle} />}
        </div>
        <span className="max-w-full truncate text-[15px] text-ardoise">{[SOUS[v.genre], v.detail, d.telephone].filter(Boolean).join(" · ")}</span>
      </div>

      {/* La pilule des genres retirée de la fiche d'un client (10 déc. 2026, Jules : « enlève ») : ses dossiers sont dans
          l'onglet Dossiers. Pour un bien, elle reste sous l'en-tête, et seulement s'il a des fiches liées à montrer. */}
      {!dessinCrm && genres.length > 1 && <div className="flex justify-center"><Onglets items={genres} choisi={liste || v.genre} onChoisir={(g) => setListe(g === v.genre ? null : g)} /></div>}

      {liste ? (
        <section className={`${CARTE} flex flex-col gap-1 p-3`}>
          {par(liste).map((l) => <Ligne key={l.cle} titre={l.nom} sous={String(l.resume || "").slice(0, 120) || SOUS[l.genre]} onClick={() => onOuvrir(l.cle)} />)}
        </section>
      ) : (
        <>
          {/* Les onglets et leur contenu sont ceux de la fiche actuelle (1er déc. 2026, Jules : « le contenu de Prochaine
              action, Dossiers, Historique, Notes, tu le mets dans la nouvelle ; ne change rien au contenu, juste le
              style ») : FicheVue en mode planche rend le contenu de l'onglet choisi, dans une carte pleine, et garde
              dessous la vraie barre « Dire quelque chose sur … ». Le Résumé garde en tête le résumé en points et, pour
              un agent, ses fiches envoyées. */}
          {(onglets.length > 0 || clientCrm) && (
            // Plus d'air entre les actions en ronds et les onglets (1er déc. 2026, Jules).
            <div className="mt-4">
              {/* « Action » au lieu de « Prochaine action » (1er déc. 2026, Jules). */}
              <PastillesOnglets choisi={onglet === "crm" || (onglet === "strategie" && v.genre === "client") || onglets.some(([o]) => o === onglet) ? onglet : "resume"} onChoisir={setOnglet} items={[...(clientCrm ? [["crm", "Fiche"]] : []), ...onglets.flatMap(([o, mot, point]) => [[o, o === "action" ? "Action" : mot, point], ...(o === "resume" && v.genre === "client" ? [["strategie", "Appels"]] : [])])]} />
            </div>
          )}

          {onglet === "resume" && (
            <>
              {/* Sans onglet Fiche (pas de ligne au CRM), les relances de l'agent passent en tête du Résumé. */}
              {!clientCrm && v.genre === "agent" && <RelancesAgent cle={v.cle} />}
              {/* Le titre hors de la carte, sans icône (1er déc. 2026, Jules). Le résumé : un texte court, une
                  idée par ligne, sans libellés (« juste un paragraphe, reviens à la ligne ») ; le paragraphe d'origine tant
                  que les lignes se préparent. */}
              {/* Le titre en blanc (1er déc. 2026, Jules). */}
              <h3 className="m-0 -mb-1 px-1 text-[20px] font-normal text-encre">Résumé de Klock</h3>
              {/* La carte grise des autres, sans fond ni bord pervenche (1er déc. 2026, Jules). */}
              <section className={`${CARTE} flex flex-col gap-1.5 px-5 py-4`}>
                {points.data?.points?.length
                  ? points.data.points.map((p) => <p key={p.titre} className="m-0 text-[15px] leading-[1.55] text-encre [text-wrap:pretty]">{p.texte}</p>)
                  : points.isLoading ? <p className="m-0 text-[15px] text-brume">Le résumé se prépare…</p>
                    : <p className="m-0 text-[15px] leading-[1.55] text-encre [text-wrap:pretty]">{v.resume || "Pas encore de résumé."}</p>}
              </section>
              {v.genre === "agent" && envoyees.length > 0 && (
                <>
                  <h3 className="m-0 -mb-1 mt-1 px-1 text-[20px] font-normal text-encre">Fiches envoyées</h3>
                  <section className={`${CARTE} flex flex-col gap-1 px-2 py-2`}>
                    {envoyees.map((f) => <FicheEnvoyee key={f.id} f={f} onOuvrir={f.cle ? () => onOuvrir(f.cle) : f.url ? () => window.open(f.url, "_blank", "noopener") : null} />)}
                  </section>
                </>
              )}
            </>
          )}

          {onglet === "crm" && clientCrm && v.genre === "agent" && <RelancesAgent cle={v.cle} />}
          {onglet === "crm" && clientCrm && (
            <section className="pt-1"><Suspense fallback={<p className="m-0 text-[13.5px] text-brume">Lecture de la fiche du CRM…</p>}><ChampsCrm singulier={clientCrm.singulier} id={clientCrm.id} /></Suspense></section>
          )}
          {onglet === "action" && <OngletAction v={v} />}
          {onglet === "dossiers" && <OngletDossiers v={v} lieux={d.lieux || {}} onOuvrir={onOuvrir} />}
          {onglet === "historique" && <OngletHistorique v={v} />}
          {onglet === "notes" && <OngletNotes v={v} liens={d.liens_des_notes || {}} onOuvrir={onOuvrir} />}
          {/* Stratégie, à droite de Résumé (13 déc. 2026, Jules) : la transcription de l'appel de stratégie et son résumé, rien
              d'autre (même jour, Jules : « une autre carte qui n'est pas remplie ») : ni carte vide de la vue, ni chat dessous. */}
          {onglet === "strategie" && v.genre === "client" && <OngletStrategie v={v} />}

          <FicheVue key={v.cle} cle={v.cle} noteId={noteId} onOuvrir={(c) => onOuvrir(c?.cle || c)} onAction={() => {}} onVue={() => {}}
            planche={{ onglet: onglet === "crm" ? "resume" : onglet, onOnglets: recevoirOnglets, chat: !dessinCrm && onglet !== "strategie", cacher: ["crm", "action", "dossiers", "historique", "strategie"].includes(onglet), classe: ["crm", "resume", "action", "dossiers", "historique", "notes", "strategie"].includes(onglet) ? "" : `${CARTE} px-5 py-4` }} />
        </>
      )}
    </div>
  );
}

/**
 * La fiche telle qu'elle s'ouvre dans la plateforme : lue comme avant (la même requête que la fiche d'avant, partagée),
 * ses compléments ensuite, dans le cadre de la planche (600 px, fin contour, fond uni).
 */
export function FicheNouvelle({ cle, noteId = null, nomDefaut = null, crm = null, onOuvrir, onFermer = null, ongletDepart = null, cadre = true }) {
  const q = useQuery({
    queryKey: ["fiche-dossier", cle],
    queryFn: () => base44.request("GET", `/api/fiche-dossier/fiche?cle=${encodeURIComponent(cle)}${nomDefaut ? `&nom=${encodeURIComponent(nomDefaut)}` : ""}${crm?.genre ? `&genre=${encodeURIComponent(crm.genre)}` : ""}`),
    staleTime: 15_000,
  });
  const v = q.data || null;
  const plus = useQuery({ queryKey: ["planche-fiche", v?.cle], queryFn: () => base44.request("GET", `/api/fiche-dossier/planche?cle=${encodeURIComponent(v.cle)}`), enabled: !!v?.cle, staleTime: 15_000, retry: false });
  if (q.isLoading) return <p className="m-0 px-6 py-6 text-[13.5px] text-brume">Chargement de la fiche…</p>;
  if (q.isError || !v) return <p className="m-0 px-6 py-6 text-[13.5px] text-alerte">{q.error?.message || "Cette fiche ne se charge pas."}</p>;
  const e = plus.data || {};
  const d = {
    vue: v,
    telephone: e.telephone || v.coordonnees?.telephone || null,
    email: e.email || v.coordonnees?.email || null,
    envoyees: e.envoyees || [], lieux: e.lieux || {}, liens_des_notes: e.liens_des_notes || {},
  };
  const fiche = <NouvelleFiche key={v.cle} d={d} onOuvrir={onOuvrir} onFermer={onFermer} noteId={noteId} ongletDepart={ongletDepart} />;
  // `cadre={false}` : le panneau de la plateforme est déjà la fiche (son fond uni, son contour) ; la planche dessine le sien.
  if (!cadre) return fiche;
  return <div className="mx-auto w-full max-w-[600px] rounded-[28px] border border-bord-doux bg-fond px-8 py-7 max-md:rounded-none max-md:border-0 max-md:p-4">{fiche}</div>;
}
