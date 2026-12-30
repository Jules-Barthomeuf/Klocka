import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import ParametresCrm from "@/components/crm/ParametresCrm";
import { ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, Briefcase, Building, CalendarDays, Check, ChevronDown, ChevronRight, ChevronUp, ChevronsLeft, ChevronsRight, CircleUser, Columns3, Copy, Download, ExternalLink, EyeOff, FileText, Handshake, ListFilter, Loader2, Lock, Maximize2, Megaphone, Minimize2, Minus, Moon, MoreHorizontal, PanelLeft, Paperclip, Pencil, Phone, Plus, Rows3, Search, Send, Settings2, Sun, Target, Trash2, UserCheck, Users, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useAncienne } from "@/lib/liste-ancienne";
import { usePageUtilisable } from "@/lib/page-utilisable";
import { toast } from "@/components/ui/avis";
import { appelerDepuisLaPage } from "@/lib/portable";
import Chargement from "@/components/ui/Chargement";
import { montant } from "../../server/montants.js";
import { CLASSES_STATUT, couleurStatut } from "@/lib/couleur-statut";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { CLAIR, themeEffectif } from "@/lib/personnalisation";
import { decimal, milliers } from "@/lib/chiffres";
import MenuProfil from "@/components/MenuProfil";
import { useUser } from "@/components/providers/UserProvider";
import DossiersSuivis, { OBJETS_SUIVIS } from "@/components/fiche-dossier/DossiersSuivis";
import { FicheDossierHote } from "@/components/fiche-dossier/FicheDossier";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { EtoileCrm, useEtoiles } from "@/components/fiche-dossier/EtoileAgent";
import { barreGardee, cleBarreCrm, espaceCrm, garderBarre, lireBarreCrm } from "@/lib/crm-barre";
import "./crm.css";

// Des pages de Klocka dans le CRM (6 nov. 2026, Jules : « mets la page utilisateurs dans le CRM en gardant celle
// actuelle aussi », puis « fais pareil pour Mandataires ») : en bas de l'espace Klocka, pour l'équipe seule, et pas des
// tableaux de Twenty. Les comptes restent dans Klocka : ce sont les pages d'Administration, ouvertes ici.
// Les fiches de Klocka d'un agent ou d'un client (6 nov. 2026). Plus de tableau de bord (11 nov. 2026, Jules) : le CRM
// ouvre sur la première page de la personne, et chacun ne voit que les pages que Jules lui laisse (server/crm/ecran.js).
const TiroirAgent = lazy(() => import("@/pages/Agents").then((m) => ({ default: m.TiroirAgent })));
// Inviter et Familles, en haut à droite d'Utilisateurs et de Clients, comme sur l'ancienne page (10 nov. 2026, Jules).
const ActionsComptes = lazy(() => import("@/components/crm/ActionsComptes"));
const ImporterTranscript = lazy(() => import("@/components/crm/ImporterTranscript"));
const ChampLien = lazy(() => import("@/components/prospection/ChampLien"));
// Les pages du CRM d'une personne de l'équipe ou d'un mandataire, dans sa fiche (11 nov. 2026, Jules : « cliquer sur un
// utilisateur et sélectionner quelle page il peut voir ») ; Jules seul.
const PagesCrm = lazy(() => import("@/components/compte/PagesCrm"));
const FicheClient = lazy(() => import("@/pages/AdminClients").then((m) => ({ default: m.FicheClient })));
const AppelClient = lazy(() => import("@/components/clients/AppelClient"));
// Les tableaux de Twenty dont une ligne ouvre la fiche de Klocka (Relations), quand elle en a une.
// Les prospects aussi, et ceux de K Partners (28 nov. 2026, Jules : « depuis le CRM, une personne ouvre la fiche comme
// dans l'assistant, au milieu de la page »).
const AVEC_FICHE_KLOCKA = new Set(["agentImmobilier", "clients", "prospects", "kpProspects", "kpClients"]);
// La page Prospection Agent Immo (2 déc. 2026) lit le tableau Agent immobilier : ses lignes sont des agents comme les autres.
const vrai = (singulier) => (singulier === "prospectionAgents" ? "agentImmobilier" : singulier);
// Les colonnes que le tableau ne montre pas, quelles que soient ses vues dans Twenty (11 nov. 2026, Jules : « cache la
// colonne entreprise dans clients ») ; le champ reste dans la fiche.
const COLONNES_CACHEES = { clients: ["entreprise"] };

// Twenty CRM dans Klocka (5 nov. 2026, Jules : « recrée Twenty et mets-le dans notre plateforme », puis « finis tout
// pour que ce soit le plus proche de ce qu'on a sur Twenty »). Twenty reste la base ; la page la lit et l'écrit par le
// serveur (server/crm/ecran.js), selon le rôle Twenty de chacun. À gauche les dossiers et les tableaux de la barre de
// Twenty ; au centre les vues du tableau en onglets (Tableau ou Kanban), les filtres, la recherche, le tableau en lignes
// où chaque case se corrige d'un clic, les cases à cocher et leur bandeau (Déplacer vers, Dupliquer, Supprimer) ; à
// droite la fiche, en onglets comme dans Twenty : Fiche (champs et fiches liées), Tâches, Notes, Fichiers. Un clic sur
// une adresse ouvre la fenêtre d'envoi : le mail part de la boîte Gmail de la personne.

const API = "/api/crm/ecran";
// L'espace mandataire (5 nov. 2026) : quand Jules regarde Klocka comme un mandataire, le CRM aussi (droits de K Partners).
// Un vrai mandataire l'est de toute façon côté serveur.
const ESPACE = espaceCrm;
const avecEspace = (chemin) => (ESPACE() ? `${chemin}${chemin.includes("?") ? "&" : "?"}espace=${ESPACE()}` : chemin);
const req = (methode, chemin, options) => base44.request(methode, avecEspace(chemin), options);
const dateFr = (iso, heure = false) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", ...(heure ? { hour: "2-digit", minute: "2-digit" } : {}) }) : "");
const telFr = (t) => {
  if (!t?.primaryPhoneNumber) return "";
  const n = String(t.primaryPhoneNumber).replace(/\D/g, "");
  if ((t.primaryPhoneCallingCode || "+33") === "+33" && n.length === 9) return `0${n}`.replace(/(\d{2})(?=\d)/g, "$1 ");
  return `${t.primaryPhoneCallingCode || ""} ${n}`.trim();
};
const NUMERIQUES = ["NUMBER", "CURRENCY", "DATE", "DATE_TIME", "RATING"];
const SANS_NOM = { type: "TEXT" };
// Le dessin du tableau (7 déc. 2026, Jules, sa maquette de la page Clients) : des noms de colonnes courts, les montants en
// euros à droite, les choix en pastilles, la personne avec ses initiales et son mail sous son nom.
const LIBELLES = { clients: { name: "Client", statutClient: "Statut", mandatSigne: "Mandat", fondPropre: "Fonds propres" }, agentImmobilier: { prochaineRelance: "Relance", fichesRecues: "Fiches" } };
const EUROS = new Set(["prix", "loyer", "budget", "revenu", "fondPropre", "fondsPropre", "prixNegocie", "prixAffiche", "honoraires", "retrocession"]);
const enEuros = (c) => c.type === "CURRENCY" || (c.type === "NUMBER" && EUROS.has(c.nom));
const aDroite = (c) => c.type === "NUMBER" || c.type === "CURRENCY";
const estMail = (c) => c.type === "EMAILS" || c.nom === "email";
const LARGEURS = { personnes: 88, PHONES: 164, SELECT: 164, MULTI_SELECT: 164, NUMBER: 144, CURRENCY: 144, DATE: 144, DATE_TIME: 144, BOOLEAN: 134 };
const largeurDefaut = (c, premiere) => (premiere ? 304 : c.personnes ? LARGEURS.personnes : c.nom === "mandatSigne" ? 134 : LARGEURS[c.type] || 164);
// Une icône par page (7 déc. 2026, Jules, sa maquette) ; une page sans la sienne garde le tableau.
const ICONES = {
  prospects: Target, clients: Users, prospectionAgents: Megaphone, agentImmobilier: UserCheck, proprietesKlocka: FileText, transactions2026: ArrowLeftRight,
  transactions2027: CalendarDays, agence: Building, utilisateurs: CircleUser, mandataires: Briefcase, partenaires: Handshake,
  kpProspects: Target, kpClients: Users, kpTransactionsVentes: ArrowLeftRight, kpTransactionsLocatives: CalendarDays, kpPartenaires: Handshake, kpProprietesKpartners: FileText,
};
const initialesDe = (nom) => { const m = String(nom || "").split(/[\s-]+/).filter((x) => /^\p{L}/u.test(x)); return m.length ? (m[0][0] + (m.length > 1 ? m[m.length - 1][0] : "")).toUpperCase() : "?"; };

/** La personne d'une ligne : sa photo quand on l'a déjà en base, en plein dans le rond ; sinon ses initiales sur le voile. */
function Portrait({ photo, nom }) {
  const [ratee, setRatee] = useState(null);
  return (
    <span aria-hidden="true" className="k-crm-portrait">
      {photo && ratee !== photo ? <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRatee(photo)} /> : initialesDe(nom)}
    </span>
  );
}

/**
 * Les champs d'une fiche du CRM, modifiables sur place, hors de la page CRM (10 déc. 2026, Jules : « une seule fiche : la
 * fiche CRM, avec le bon design et toutes les informations de l'assistant »). L'onglet « Fiche » de la fiche d'un client
 * (FicheNouvelle) : deux colonnes de lignes, libellé `ardoise` et valeur à droite, chacune écrite dans Twenty.
 */
export function ChampsCrm({ singulier, id }) {
  const queryClient = useQueryClient();
  const moi = useUser();
  const barre = useQuery({ queryKey: cleBarreCrm(), queryFn: lireBarreCrm, staleTime: 120_000, retry: false, initialData: () => barreGardee(moi?.email), initialDataUpdatedAt: 0 });
  const objet = (barre.data?.dossiers || []).flatMap((d) => d.objets || []).find((o) => o.singulier === singulier);
  const cle = ["crm-fiche", singulier, id];
  const { data, isLoading, isError, error } = useQuery({ queryKey: cle, queryFn: () => req("GET", `${API}/${singulier}/${id}`), staleTime: 30_000, enabled: !!id });
  const changer = useMutation({
    mutationFn: ({ champ, valeur }) => req("PATCH", `${API}/${singulier}/${id}`, { body: { champ, valeur } }),
    onSuccess: (r) => {
      queryClient.setQueryData(cle, (d) => (d ? { ...d, fiche: r.fiche, liens: { ...d.liens, ...r.liens } } : d));
      queryClient.invalidateQueries({ queryKey: ["crm-page", singulier] });
      // Les listes du Dashboard (clients, agents) se relisent aussi (16 déc. 2026).
      queryClient.invalidateQueries({ queryKey: singulier === "clients" ? ["dashboard-equipe-clients"] : ["agents-liste"] });
    },
    onError: (e) => toast.error(e?.message || "Twenty a refusé la modification"),
  });
  const spoc = barre.data?.spoc?.length ? barre.data.spoc : (barre.data?.membres || []).map((m) => ({ nom: m.nom.replace(/\s+/g, " "), valeur: m.nom, membre: m.id }));
  if (isLoading || (!objet && barre.isLoading)) return <Chargement />;
  if (isError) return <p className="m-0 text-[13.5px] text-alerte">{error?.message || "Cette fiche du CRM ne se charge pas."}</p>;
  const f = data?.fiche;
  if (!f || !objet) return <p className="m-0 text-[13.5px] text-brume">Pas de fiche dans le CRM.</p>;
  const nom = affiche(objet.champs.find((c) => c.nom === objet.principal) || SANS_NOM, f[objet.principal]);
  const champs = objet.champs.filter((c) => !(c.nom === "interlocuteurs" && data?.collaborateurs?.length));
  // En tuiles, deux colonnes, sans trait entre les champs (17 déc. 2026, Jules, planche de la fiche client, version 2) :
  // le libellé en petit au-dessus, la valeur dessous, modifiable d'un clic ; un texte long prend la ligne entière.
  const long = (c) => ["RICH_TEXT", "RICH_TEXT_V2"].includes(c.type) || ["information", "remarque", "proprietes", "patrimoine"].includes(c.nom);
  const ligne = (c) => (
    <div key={c.nom} className={`flex min-h-[76px] min-w-0 flex-col justify-between rounded-[16px] bg-ctl px-4 py-3 ${long(c) ? "col-span-2" : ""}`}>
      <span className="text-[12.5px] text-ardoise">{c.libelle}</span>
      <Corrigeable c={c} valeur={f[c.nom]} liens={data.liens} qui={nom} onEnregistrer={(champ, valeur) => changer.mutate({ champ, valeur })}
        onMail={(a) => { window.location.href = `mailto:${a}`; }}
        className="-mx-2 mt-1 flex min-h-[32px] min-w-0 items-center rounded-[10px] px-2 py-1 text-[15px]">
        {(vu, lien) => (vu ? (
          <span className="line-clamp-3 min-w-0 whitespace-pre-line break-words tabular-nums">
            {(c.type === "EMAILS" || c.type === "PHONES" || c.type === "LINKS") ? <ValeurAction vu={vu} lien={lien} type={c.type} />
              : c.type === "NUMBER" && enEuros(c) ? <Euros v={f[c.nom]} />
              : c.type === "NUMBER" ? milliers(f[c.nom]) : vu}
          </span>
        ) : <span className="text-brume">{c.modifiable ? "À compléter" : "Vide"}</span>)}
      </Corrigeable>
    </div>
  );
  return (
    <Membres.Provider value={barre.data?.membres || []}><Spoc.Provider value={spoc}>
      <div className="grid grid-cols-2 gap-2.5">{champs.map(ligne)}</div>
      <div className="mt-3 flex items-center justify-between text-[12.5px] text-brume">
        <span>{changer.isPending ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />Enregistrement dans le CRM…</span> : "Chaque champ s'enregistre dans le CRM"}</span>
        <a href={`/CRM?${new URLSearchParams({ t: singulier, f: id })}`} className="inline-flex items-center gap-1 text-brume no-underline hover:text-encre">Notes, tâches et fichiers du CRM <ExternalLink className="h-3 w-3" /></a>
      </div>
    </Spoc.Provider></Membres.Provider>
  );
}

/** Un montant : le nombre, puis « € » en petit et en gris ; dès le million, en M. */
function Euros({ v }) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return <span data-frais="" className="whitespace-nowrap">{n >= 1e6 ? `${decimal(n / 1e6, 2)}\u00a0M` : `${n < 0 ? "-" : ""}${milliers(n)}`}<span className="ml-[3px] text-[0.72em] text-ardoise">€</span></span>;
}

// Le statut et le mandat peignent leur case entière (7 déc. 2026, Jules, sa note « Case Statut, Case Mandat ») ; les autres
// choix (Source, Objectif…) restent en pastille. « Recherche » en crème chez les clients, distincte de « Négociation ».
const caseDe = (c) => (c.type !== "SELECT" ? null : c.nom === "mandatSigne" ? "mandat" : /statut|^contact$/i.test(c.nom) ? "statut" : null);
const nonSigne = (vu) => /^non$/i.test(vu);
const teinteDe = (c, vu) => (c.nom === "statutClient" && /^recherche$/i.test(vu) ? "k-crm-recherche" : CLASSES_STATUT[couleurStatut(vu)].split(" ")[1]);

/** Un choix dans sa case : le libellé seul pour un statut, l'icône et le mot pour le mandat, une pastille sinon. */
function Choisi({ c, vu }) {
  const genre = caseDe(c);
  if (genre === "statut") return <span data-frais="" className="k-crm-statut">{vu}</span>;
  if (genre === "mandat") {
    const Icone = nonSigne(vu) ? Minus : Check;
    return <span data-frais="" className="flex min-w-0 items-center gap-[7px] text-[14px]"><Icone aria-hidden="true" className="h-[15px] w-[15px] flex-none" strokeWidth={2.4} /><span className="truncate">{nonSigne(vu) ? "Non signé" : "Signé"}</span></span>;
  }
  return <span data-frais="" className={`k-crm-choix ${teinteDe(c, vu)}`}><span className="truncate">{vu}</span></span>;
}
// Les membres de l'équipe dans Twenty : le choix d'un champ Personnes (SPOC…).
const Membres = createContext([]);
// Les personnes qu'on choisit dans un SPOC : nom affiché, valeur écrite (nom Monday), membre Twenty (sa photo).
const Spoc = createContext([]);

/** Ce qu'une case affiche, selon le type du champ dans Twenty. */
export function affiche(c, v, liens = {}) {
  if (v == null || v === "") return "";
  switch (c.type) {
    case "SELECT": return c.options.find((o) => o.valeur === v)?.libelle || v;
    case "MULTI_SELECT": return (v || []).map((x) => c.options.find((o) => o.valeur === x)?.libelle || x).join(", ");
    case "DATE": case "DATE_TIME": return dateFr(v);
    case "BOOLEAN": return v ? "Oui" : "Non";
    case "EMAILS": return v.primaryEmail || "";
    case "PHONES": return telFr(v);
    case "LINKS": return String(v.primaryLinkUrl || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
    case "CURRENCY": return v.amountMicros == null ? "" : montant(v.amountMicros / 1e6);
    case "FULL_NAME": return [v.firstName, v.lastName].filter(Boolean).join(" ");
    case "ADDRESS": return [v.addressCity || v.addressStreet1, v.addressCountry].filter(Boolean).join(", ");
    case "RICH_TEXT": case "RICH_TEXT_V2": return typeof v === "string" ? v : v.markdown || "";
    case "RELATION": return liens[c.nom]?.[v] || "Fiche liée";
    default: return typeof v === "object" ? "" : String(v);
  }
}

/** La valeur à mettre dans le champ de saisie. */
export function brut(c, v) {
  if (v == null) return c.type === "MULTI_SELECT" ? [] : "";
  switch (c.type) {
    case "EMAILS": return v.primaryEmail || "";
    case "PHONES": return telFr(v);
    case "LINKS": return v.primaryLinkUrl || "";
    case "CURRENCY": return v.amountMicros == null ? "" : String(v.amountMicros / 1e6);
    case "FULL_NAME": return [v.firstName, v.lastName].filter(Boolean).join(" ");
    case "DATE": return String(v).slice(0, 10);
    case "DATE_TIME": { const d = new Date(v); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
    case "MULTI_SELECT": return Array.isArray(v) ? v : [];
    // Une adresse se corrige en « rue, code postal ville » (8 nov. 2026) : le serveur la redécoupe.
    case "ADDRESS": return [v.addressStreet1, [v.addressPostcode, v.addressCity].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    default: return typeof v === "object" ? "" : String(v);
  }
}

/** Ce qu'une case d'une ligne neuve montre dès la saisie, avant la réponse du CRM ; undefined : elle attend la réponse. */
function provisoire(c, v) {
  const t = Array.isArray(v) ? "" : String(v ?? "").trim();
  const nombre = Number(t.replace(/\s/g, "").replace(",", "."));
  switch (c.type) {
    case "EMAILS": return { primaryEmail: t };
    case "PHONES": return { primaryPhoneNumber: t.replace(/[^\d+]/g, "").replace(/^(\+33|0)/, "") };
    case "LINKS": return { primaryLinkUrl: t };
    case "NUMBER": return t && Number.isFinite(nombre) ? nombre : undefined;
    case "CURRENCY": return t && Number.isFinite(nombre) ? { amountMicros: nombre * 1e6 } : undefined;
    case "FULL_NAME": return { firstName: t, lastName: "" };
    case "ADDRESS": return { addressCity: t };
    case "RELATION": return undefined;
    default: return v;
  }
}

const ligneMenu = "block w-full truncate rounded-[8px] px-2.5 py-2 text-left text-[13.5px] text-encre hover:bg-relief";
const pilule = (actif) => `h-8 rounded-full border px-3.5 text-[13px] ${actif ? "border-transparent bg-relief text-encre" : "border-trait text-ardoise hover:text-craie"}`;

/** Une petite fenêtre posée sous son déclencheur ; un clic ailleurs ou Échap la ferme. */
function Flottant({ ancre, onFermer, largeur = 280, children }) {
  const boite = useRef(null);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    const r = ancre?.getBoundingClientRect();
    if (!r) return;
    const gauche = Math.max(8, Math.min(r.left, window.innerWidth - largeur - 8));
    setPos(window.innerHeight - r.bottom > 320 ? { left: gauche, top: r.bottom + 6 } : { left: gauche, bottom: window.innerHeight - r.top + 6 });
  }, [ancre, largeur]);
  useEffect(() => {
    const dehors = (e) => { if (boite.current && !boite.current.contains(e.target) && !ancre?.contains(e.target)) onFermer(); };
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("pointerdown", dehors); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("pointerdown", dehors); document.removeEventListener("keydown", echap); };
  }, [ancre, onFermer]);
  if (!pos) return null;
  return createPortal(
    <div ref={boite} data-crm-dehors="" style={{ ...pos, width: largeur }} className="fixed z-[90] max-h-[60vh] overflow-y-auto rounded-[14px] border border-trait bg-surface-pleine p-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.28)]">{children}</div>,
    document.body,
  );
}

/** Le choix d'une fiche liée : une recherche dans le tableau cible. */
function ChoixLien({ c, onChoisir }) {
  const [texte, setTexte] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setQ(texte), 250); return () => clearTimeout(t); }, [texte]);
  const { data, isFetching } = useQuery({ queryKey: ["crm-chercher", c.cible, q], queryFn: () => req("GET", `${API}/${c.cible}/chercher?q=${encodeURIComponent(q)}`) });
  return (
    <div>
      <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Chercher" className="mb-1 h-9 w-full rounded-[10px] border border-trait bg-surface px-3 text-[13.5px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      {isFetching && !data && <p className="m-0 px-2 py-2 text-[13px] text-brume">…</p>}
      <button type="button" onClick={() => onChoisir("")} className={`${ligneMenu} text-ardoise`} style={{ background: "transparent" }}>Aucune</button>
      {(data?.fiches || []).map((f) => <button key={f.id} type="button" onClick={() => onChoisir(f.id)} className={ligneMenu} style={{ background: "transparent" }}>{f.nom}</button>)}
    </div>
  );
}

/** La tête d'une personne de l'équipe (SPOC…) : sa photo de Twenty CRM, ou ses initiales sur la couleur d'accent. Le nom
 *  peut être celui de Monday (« JulesB ») : les alias des membres le retrouvent. */
const PORTRAITS = { "jules barthomeuf": "jules", "maxime pama": "maxime", "nora lorinquer": "nora", "coralie guillaud": "coralie", "paul de zulueta": "paul" };
function Tete({ nom, className = "", taille = "h-7 w-7 text-[11px]" }) {
  const membres = useContext(Membres);
  const [sansPhoto, setSansPhoto] = useState(false);
  const norme = (t) => String(t || "").trim().replace(/\s+/g, " ").toLowerCase();
  const choix = useContext(Spoc).find((p) => norme(p.nom) === norme(nom) || norme(p.valeur) === norme(nom));
  const m = membres.find((x) => x.id === choix?.membre) || membres.find((x) => (x.alias || [x.nom]).some((a) => norme(a) === norme(nom)));
  // Les portraits validés de l'équipe (public/equipe, 6 déc. 2026), puis la photo de Twenty, puis les initiales.
  const portrait = PORTRAITS[norme(choix?.nom || m?.nom || nom)];
  const initiales = String(choix?.nom || m?.nom || nom || "").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  if (portrait) return <img src={`/equipe/${portrait}.jpg`} alt={nom} title={choix?.nom || nom} className={`${taille} rounded-full object-cover ${className}`} />;
  if (m && !sansPhoto) return <img src={`/api/crm/ecran-photo/${m.id}`} alt={nom} title={choix?.nom || nom} onError={() => setSansPhoto(true)} className={`${taille} rounded-full object-cover ${className}`} />;
  return <span title={nom} className={`grid ${taille} place-items-center rounded-full bg-ctl font-medium text-encre ${className}`}>{initiales}</span>;
}

/** Le contenu d'une fenêtre de saisie, selon le type du champ ; `onFini(valeur)` enregistre, `onFini()` annule. */
function Saisie({ c, valeur, onFini, large = false }) {
  const [texte, setTexte] = useState(brut(c, valeur));
  const membres = useContext(Membres);
  const spoc = useContext(Spoc);
  if (c.type === "RELATION") return <ChoixLien c={c} onChoisir={(id) => onFini(id)} />;
  if (c.personnes) {
    // Comme le champ Personnes de Twenty : on coche les gens de l'équipe, chacun avec sa tête ; seuls ceux que Jules a
    // choisis sont proposés (crm/equipe.json, 5 nov. 2026). Le texte garde leur nom Monday, que la synchro relie.
    const noms = String(texte || "").split(",").map((x) => x.trim()).filter(Boolean);
    const norme = (t) => String(t || "").trim().replace(/\s+/g, " ").toLowerCase();
    const alias = (p) => [p.nom, p.valeur, ...(membres.find((m) => m.id === p.membre)?.alias || [])].map(norme);
    const coche = (p) => noms.some((n) => alias(p).includes(norme(n)));
    const basculer = (p) => setTexte((coche(p) ? noms.filter((n) => !alias(p).includes(norme(n))) : [...noms, p.valeur]).join(", "));
    return (
      <div>
        {spoc.map((p) => (
          <button key={p.valeur} type="button" onClick={() => basculer(p)} className={`${ligneMenu} flex items-center justify-between gap-2`} style={{ background: "transparent" }}>
            <span className="flex min-w-0 items-center gap-2.5"><Tete nom={p.valeur} className="flex-none" /><span className="truncate">{p.nom}</span></span>
            {coche(p) && <Check className="h-3.5 w-3.5 flex-none text-menthe" />}
          </button>
        ))}
        <div className="flex justify-end p-1"><button type="button" onClick={() => onFini(noms.join(", "))} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe">Valider</button></div>
      </div>
    );
  }
  if (c.type === "SELECT") {
    return (
      <div>
        <button type="button" onClick={() => onFini("")} className={`${ligneMenu} text-ardoise`} style={{ background: "transparent" }}>Aucun</button>
        {c.options.map((o) => (
          <button key={o.valeur} type="button" onClick={() => onFini(o.valeur)} className={`${ligneMenu} flex items-center justify-between`} style={{ background: "transparent" }}>
            {o.libelle}{valeur === o.valeur && <Check className="h-3.5 w-3.5 text-menthe" />}
          </button>
        ))}
      </div>
    );
  }
  if (c.type === "MULTI_SELECT") {
    const choisis = Array.isArray(texte) ? texte : [];
    return (
      <div>
        {c.options.map((o) => {
          const pris = choisis.includes(o.valeur);
          return (
            <button key={o.valeur} type="button" onClick={() => setTexte(pris ? choisis.filter((x) => x !== o.valeur) : [...choisis, o.valeur])} className={`${ligneMenu} flex items-center justify-between`} style={{ background: "transparent" }}>
              {o.libelle}{pris && <Check className="h-3.5 w-3.5 text-menthe" />}
            </button>
          );
        })}
        <div className="flex justify-end p-1"><button type="button" onClick={() => onFini(choisis)} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe">Valider</button></div>
      </div>
    );
  }
  if (c.type === "BOOLEAN") {
    return [true, false].map((v) => <button key={String(v)} type="button" onClick={() => onFini(v)} className={ligneMenu} style={{ background: "transparent" }}>{v ? "Oui" : "Non"}</button>);
  }
  const long = c.type === "TEXT" && String(texte).length > 60;
  // Un texte court mais coupé dans sa case (`large`) s'écrit sur plusieurs lignes pour se lire en entier ; Entrée enregistre.
  const Tag = long || (large && c.type === "TEXT") ? "textarea" : "input";
  return (
    <div className="p-0.5">
      <Tag autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} rows={long ? 6 : Tag === "textarea" ? 3 : undefined} aria-label={c.libelle}
        type={Tag === "textarea" ? undefined : c.type === "DATE" ? "date" : c.type === "DATE_TIME" ? "datetime-local" : "text"}
        inputMode={c.type === "NUMBER" || c.type === "CURRENCY" ? "decimal" : undefined}
        onKeyDown={(e) => { if (e.key === "Enter" && (!long || e.metaKey || e.ctrlKey)) { e.preventDefault(); onFini(texte); } if (e.key === "Escape") onFini(); }}
        className="block w-full resize-none rounded-[10px] border border-bord-doux bg-surface px-3 py-2 text-[14px] text-encre outline-none max-md:text-[16px]" />
      <p className="m-0 px-1 pt-1.5 text-[12px] text-brume">{long ? "Cmd + Entrée enregistre" : "Entrée enregistre"} · Échap annule</p>
    </div>
  );
}

// Les champs qui se corrigent dans la case même (24 nov. 2026, Jules : « un petit crayon dans la case au passage dessus,
// on clique et on modifie directement ce qu'il y a dedans ») ; un choix, une relation, des personnes ou un long texte
// gardent leur fenêtre sous la case.
const EN_PLACE = new Set(["TEXT", "NUMBER", "CURRENCY", "EMAILS", "PHONES", "LINKS", "FULL_NAME", "DATE", "DATE_TIME", "ADDRESS", "RATING"]);
const enPlace = (c, valeur) => EN_PLACE.has(c.type) && !c.personnes && !(c.type === "TEXT" && (String(brut(c, valeur)).length > 60 || String(brut(c, valeur)).includes("\n")));

/** La saisie dans la case : Entrée ou un clic ailleurs enregistre (si la valeur a changé), Échap annule ; `onSuite`, dans
 *  une ligne neuve : Entrée ou Tab passe à la case vide suivante. */
function SaisieEnPlace({ c, valeur, onFini, onSuite = null, className = "" }) {
  const depart = brut(c, valeur);
  const [texte, setTexte] = useState(depart);
  const fini = useRef(false);
  const finir = (v) => { if (fini.current) return; fini.current = true; onFini(v === undefined || v === depart ? undefined : v); };
  return (
    <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} aria-label={c.libelle} placeholder={onSuite ? c.court || c.libelle : undefined} onClick={(e) => e.stopPropagation()}
      type={c.type === "DATE" ? "date" : c.type === "DATE_TIME" ? "datetime-local" : "text"}
      inputMode={c.type === "NUMBER" || c.type === "CURRENCY" ? "decimal" : undefined}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || (e.key === "Tab" && onSuite && !e.shiftKey)) { e.preventDefault(); finir(texte); onSuite?.(); }
        if (e.key === "Escape") { e.preventDefault(); finir(); }
      }}
      onBlur={() => finir(texte)}
      className={`block h-full min-h-[36px] w-full min-w-0 bg-surface px-2.5 text-[13px] text-encre outline-none ring-1 ring-inset ring-menthe max-md:text-[16px] ${className}`} />
  );
}

// Le texte entier d'une case coupée, dans une bulle sous elle au survol de la souris (28 nov. 2026, Jules : « une pop-up
// pour afficher tout le texte, en entier ») ; rien si tout se lit déjà dans la case.
const coupe = (el) => !!el && [el, ...el.querySelectorAll("*")].some((x) => x.scrollWidth > x.clientWidth + 1);

function BulleTexte({ ancre, texte }) {
  const r = ancre.getBoundingClientRect();
  const largeur = Math.min(420, window.innerWidth - 16);
  const gauche = Math.max(8, Math.min(r.left, window.innerWidth - largeur - 8));
  const pos = window.innerHeight - r.bottom > 220 ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 };
  return createPortal(
    <div role="tooltip" style={{ ...pos, left: gauche, maxWidth: largeur }}
      className="pointer-events-none fixed z-[95] max-h-[50vh] overflow-hidden whitespace-pre-wrap break-words rounded-[10px] border border-trait bg-surface-pleine px-3 py-2 text-[13px] leading-[1.45] text-encre shadow-[0_18px_40px_rgb(0_0_0/0.28)]">{texte}</div>,
    document.body,
  );
}

function useTexteEntier(texte) {
  const ancre = useRef(null);
  const minuterie = useRef(null);
  const [vu, setVu] = useState(false);
  const sortir = useCallback(() => { clearTimeout(minuterie.current); setVu(false); }, []);
  useEffect(() => () => clearTimeout(minuterie.current), []);
  useEffect(() => {
    if (!vu) return undefined;
    window.addEventListener("scroll", sortir, true);
    return () => window.removeEventListener("scroll", sortir, true);
  }, [vu, sortir]);
  const entrer = (e) => {
    if (e.pointerType !== "mouse" || !texte) return;
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => { if (coupe(ancre.current) || String(texte).includes("\n")) setVu(true); }, 350);
  };
  const bulle = vu && ancre.current ? <BulleTexte ancre={ancre.current} texte={texte} /> : null;
  return { ancre, entrer, sortir, bulle };
}

/** Un bloc qui montre `texte` en entier au survol quand il est coupé (la colonne du nom). */
function AvecTexteEntier({ texte, className = "", children }) {
  const { ancre, entrer, sortir, bulle } = useTexteEntier(texte);
  return <div ref={ancre} onPointerEnter={entrer} onPointerLeave={sortir} onPointerDown={sortir} className={className}>{children}{bulle}</div>;
}

/** Le crayon d'une case, au survol (toujours là sur un écran tactile). */
function Crayon({ onClick, libelle }) {
  return (
    <button type="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onClick(); }} aria-label={libelle} title={libelle}
      className="absolute right-1 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-surface-pleine text-ardoise opacity-0 shadow-sm transition-opacity hover:text-encre group-hover/case:opacity-100 [@media(hover:none)]:hidden">
      <Pencil className="h-3 w-3" />
    </button>
  );
}

/** Une valeur qui se corrige d'un clic : dans la case pour un texte, un nombre, un mail ; sinon la fenêtre dessous. */
function Corrigeable({ c, valeur, liens, onEnregistrer, onMail, onSuite = null, qui = null, className = "", children }) {
  const [ouvert, setOuvert] = useState(false);
  const [large, setLarge] = useState(false);
  const fini = (v) => { setOuvert(false); if (v !== undefined) onEnregistrer(c.nom, v); if (v !== undefined && !enPlace(c, valeur)) onSuite?.(); };
  const vu = affiche(c, valeur, liens);
  const { ancre, entrer, sortir, bulle } = useTexteEntier(c.personnes ? "" : vu);
  const lien = vu && (c.type === "EMAILS" ? { onClick: (e) => { e.stopPropagation(); onMail?.(vu); } }
    // Appeler (9 déc. 2026) : le numéro part sur le portable de la personne ; sur un téléphone, il appelle tout de suite.
    : c.type === "PHONES" ? { onClick: (e) => { e.stopPropagation(); appelerDepuisLaPage(vu, qui); } } : c.type === "LINKS" ? { href: valeur.primaryLinkUrl, target: "_blank", rel: "noreferrer" } : null);
  const ici = enPlace(c, valeur);
  // Une valeur coupée par la largeur de la colonne ne se corrige pas dans la case, où l'on n'en verrait pas plus : elle
  // s'ouvre dans la fenêtre dessous, assez large pour la lire en entier (28 nov. 2026, Jules).
  const ouvrir = () => { sortir(); setLarge(ici && coupe(ancre.current)); setOuvert(true); };
  // Un clic sur un mail ouvre la fenêtre d'envoi en bas à droite, ses modèles déjà dépliés ; le crayon à droite de la
  // case corrige l'adresse (30 nov. 2026, Jules).
  const ecrire = c.type === "EMAILS" && vu && onMail ? () => { sortir(); onMail(vu); } : null;
  const actif = c.modifiable || !!ecrire;
  const cliquer = ecrire || ouvrir;
  if (ouvert && ici && !large) return <SaisieEnPlace c={c} valeur={valeur} onFini={fini} onSuite={onSuite} />;
  return (
    <>
      <div ref={ancre} role={actif ? "button" : undefined} tabIndex={actif ? 0 : undefined} title={ecrire ? "Écrire un mail" : undefined}
        onPointerEnter={entrer} onPointerLeave={sortir} onPointerDown={sortir}
        onClick={(e) => { if (!actif) return; e.stopPropagation(); cliquer(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && actif) cliquer(); }}
        className={`${actif ? "group/case relative cursor-pointer hover:bg-relief/50" : ""} ${c.modifiable ? "hover:pr-8" : ""} ${className}`}>
        {children ? children(vu, lien) : vu}
        {c.modifiable && <Crayon onClick={ouvrir} libelle={`Modifier ${c.libelle || "la case"}`} />}
      </div>
      {!ouvert && bulle}
      {ouvert && (!ici || large) && <Flottant ancre={ancre.current} onFermer={() => setOuvert(false)} largeur={c.type === "TEXT" || large ? 360 : 280}><Saisie c={c} valeur={valeur} onFini={fini} large={large} /></Flottant>}
    </>
  );
}


/**
 * Un mail, un téléphone, un lien dans une case (8 nov. 2026, Jules : « on doit pouvoir modifier les adresses mail, les
 * numéros, vraiment tout ») : le texte s'ouvre en saisie au clic, comme toute case ; la petite icône à côté écrit le mail,
 * appelle ou ouvre le lien.
 */
function ValeurAction({ vu, lien, type }) {
  const Icone = type === "EMAILS" ? Send : type === "PHONES" ? Phone : ExternalLink;
  const mot = type === "EMAILS" ? "Écrire un mail" : type === "PHONES" ? "Appeler" : "Ouvrir le lien";
  return (
    <span className="flex min-w-0 max-w-full items-center gap-1.5">
      <span className="min-w-0 truncate text-encre">{vu}</span>
      {lien?.onClick
        ? <button type="button" onClick={lien.onClick} aria-label={mot} title={mot} className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise hover:bg-relief hover:text-menthe" style={{ background: "transparent" }}><Icone className="h-3.5 w-3.5" /></button>
        : lien ? <a {...lien} onClick={(e) => e.stopPropagation()} aria-label={mot} title={mot} className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise hover:bg-relief hover:text-menthe"><Icone className="h-3.5 w-3.5" /></a> : null}
    </span>
  );
}

/** La fenêtre d'envoi d'un mail, en bas à droite, comme dans Twenty : À, Objet, le texte, les Modèles, Envoyer. */
function EnvoiMail({ envoi, onFermer }) {
  const queryClient = useQueryClient();
  const [a, setA] = useState(envoi.a || "");
  const [objet, setObjet] = useState("");
  const [corps, setCorps] = useState("");
  const [modele, setModele] = useState(null);
  const [choix, setChoix] = useState(false);
  const bouton = useRef(null);
  const { data } = useQuery({ queryKey: ["crm-modeles"], queryFn: () => req("GET", "/api/crm/ecran-modeles"), staleTime: 300_000 });
  // Les modèles se déplient d'eux-mêmes à l'ouverture de la fenêtre (30 nov. 2026, Jules), une fois.
  const deplie = useRef(false);
  useEffect(() => { if (!deplie.current && data?.modeles?.length && bouton.current) { deplie.current = true; setChoix(true); } }, [data]);
  const nom = envoi.nom || "";
  const remplir = (t) => String(t || "").replaceAll("{prénom}", nom.split(/\s+/)[0] || "").replaceAll("{nom}", nom);
  const partir = useMutation({
    mutationFn: () => req("POST", `${API}/${envoi.objet}/${envoi.id}/mail`, { body: { a, objet, corps, modele } }),
    onSuccess: (r) => { toast.success(`Mail parti de ${r.expediteur}`); queryClient.invalidateQueries({ queryKey: ["crm-fiche", envoi.objet, envoi.id] }); onFermer(); },
    onError: (e) => toast.error(e?.message || "Envoi refusé"),
  });
  const brouillon = objet.trim() || corps.trim();
  return createPortal(
    <div data-crm-dehors="" className="fixed bottom-4 right-4 z-[85] flex w-[440px] max-w-[calc(100vw-32px)] flex-col rounded-[16px] border border-trait bg-surface-pleine shadow-[0_18px_40px_rgb(0_0_0/0.3)] max-md:inset-x-2 max-md:bottom-2 max-md:w-auto">
      <div className="flex items-center justify-between gap-3 border-b border-trait px-4 py-3">
        <p className="m-0 truncate text-[15px] text-encre">{nom ? `E-mail à ${nom}` : "Nouvel e-mail"}</p>
        <button type="button" onClick={() => { if (!brouillon || window.confirm("Jeter ce brouillon ?")) onFermer(); }} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
      </div>
      {[["À", a, setA], ["Objet", objet, setObjet]].map(([mot, v, set]) => (
        <label key={mot} className="flex items-center gap-3 border-b border-trait px-4 py-2">
          <span className="w-12 flex-none text-[13px] text-ardoise">{mot}</span>
          <input value={v} onChange={(e) => set(e.target.value)} className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-encre outline-none max-md:text-[16px]" />
        </label>
      ))}
      <textarea value={corps} onChange={(e) => setCorps(e.target.value)} rows={9} placeholder="Votre message" className="block w-full resize-none border-none bg-transparent px-4 py-3 text-[14px] leading-[1.5] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      <div className="flex items-center justify-between gap-3 border-t border-trait px-3 py-2.5">
        <button ref={bouton} type="button" onClick={() => setChoix((x) => !x)} className="inline-flex h-9 max-w-[60%] items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}>
          <FileText className="h-3.5 w-3.5 flex-none" /><span className="truncate">{modele || "Modèles"}</span><ChevronDown className="h-3.5 w-3.5 flex-none" />
        </button>
        <button type="button" disabled={!a.trim() || partir.isPending || !brouillon} onClick={() => partir.mutate()} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe disabled:opacity-40">
          {partir.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}Envoyer
        </button>
      </div>
      {choix && (
        <Flottant ancre={bouton.current} onFermer={() => setChoix(false)} largeur={320}>
          {!(data?.modeles || []).length ? <p className="m-0 px-2 py-2 text-[13px] text-brume">Aucun modèle : ajoutez-en dans Modèles.</p>
            : data.modeles.map((m) => (
              <button key={m.id} type="button" onClick={() => { if (brouillon && !window.confirm("Remplacer l'objet et le texte par ce modèle ?")) return; setModele(m.nom); setObjet(remplir(m.objet)); setCorps(remplir(m.corps)); setChoix(false); }} className="block w-full rounded-[8px] px-2.5 py-2 text-left hover:bg-relief" style={{ background: "transparent" }}>
                <span className="block truncate text-[13.5px] text-encre">{m.nom}</span>
                {m.objet && <span className="block truncate text-[12.5px] text-ardoise">{m.objet}</span>}
              </button>
            ))}
        </Flottant>
      )}
    </div>,
    document.body,
  );
}

/** Supprimer avec « Annuler » : la fiche part à la corbeille de Twenty, l'avis la remet. */
function useSupprimer(objet, apres) {
  const queryClient = useQueryClient();
  const relire = () => queryClient.invalidateQueries({ queryKey: ["crm-page", objet?.singulier] });
  return useMutation({
    mutationFn: (ids) => req("POST", `${API}/${objet.singulier}/lot`, { body: { action: "supprimer", ids } }).then(() => ids),
    onSuccess: (ids) => {
      relire(); apres?.();
      toast.success(ids.length > 1 ? `${ids.length} fiches supprimées` : "Fiche supprimée", {
        action: { mot: "Annuler", faire: () => req("POST", `${API}/${objet.singulier}/lot`, { body: { action: "restaurer", ids } }).then(relire).catch((e) => toast.error(e?.message || "Restauration impossible")) },
      });
    },
    onError: (e) => toast.error(e?.message || "Suppression refusée"),
  });
}

/** La fiche d'une ligne, à droite (au téléphone, par-dessus la page), en onglets comme dans Twenty. */
// Les collaborateurs d'une agence (18 nov. 2026, Jules) : en lignes, la photo ou les initiales, le nom complet, le poste,
// le numéro (un clic appelle) ; ceux de la carte d'appel, sinon la colonne Interlocuteurs de Twenty.
function Collaborateurs({ gens }) {
  if (!gens.length) return <p className="m-0 text-[13.5px] text-brume">Aucun encore.</p>;
  return (
    <div className="-mx-5 -mb-4 border-t border-trait">
      <table className="w-full table-fixed border-collapse text-left">
        <colgroup><col style={{ width: "40%" }} /><col style={{ width: "31%" }} /><col style={{ width: "29%" }} /></colgroup>
        <thead>
          <tr className="text-[11.5px] uppercase tracking-[0.06em] text-ardoise">
            <th className="px-5 py-2.5 font-normal">Nom</th><th className="px-3 py-2.5 font-normal">Poste</th><th className="px-5 py-2.5 text-right font-normal">Téléphone</th>
          </tr>
        </thead>
        <tbody>
          {gens.map((x, i) => (
            <tr key={`${x.nom}-${i}`} className="border-t border-trait hover:bg-relief">
              <td className="px-5 py-2.5">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 flex-none place-items-center overflow-hidden rounded-full bg-relief text-[12.5px] text-craie">
                    {x.photo ? <img src={x.photo} alt="" className="h-full w-full object-cover" loading="lazy" /> : initialesDe(x.nom)}
                  </span>
                  <span className="min-w-0 truncate text-[14px] text-encre" title={x.nom}>{x.nom}</span>
                  {x.page && <a href={x.page} target="_blank" rel="noreferrer" aria-label="Sa page" title={[x.note ? `${String(x.note).replace(".", ",")}${x.nb_avis ? ` · ${x.nb_avis} avis` : ""}` : null, x.biens_page?.length ? `${x.biens_page.length} biens sur sa page` : null].filter(Boolean).join(" · ") || "Sa page"} className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise hover:text-menthe"><ExternalLink className="h-3.5 w-3.5" /></a>}
                </span>
              </td>
              <td className="truncate px-3 py-2.5 text-[13px] text-ardoise" title={x.fonction || ""}>{x.fonction || ""}</td>
              <td className="px-5 py-2.5 text-right">
                {x.telephone ? <a href={`tel:${String(x.telephone).replace(/\s+/g, "")}`} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13.5px] tabular-nums text-encre hover:text-menthe"><Phone className="h-3.5 w-3.5 text-ardoise" />{x.telephone}</a> : <span className="text-[13px] text-brume">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Une grande partie de la fiche : une carte, son titre et son nombre, repliable (le chevron en haut à droite). */
function Partie({ titre, nombre = null, ouverte, onBasculer, actions = null, children }) {
  return (
    <section className="k-verre px-5 pb-4 pt-3.5">
      <div className={`flex items-center justify-between gap-3 ${ouverte ? "mb-3" : ""}`}>
        <p className="m-0 text-[15px] text-encre">{titre}{nombre != null && <span className="ml-1.5 text-[13px] text-ardoise">{nombre}</span>}</p>
        <span className="flex items-center gap-1.5">
          {ouverte && actions}
          <button type="button" onClick={onBasculer} aria-label={ouverte ? `Replier ${titre}` : `Déplier ${titre}`} aria-expanded={ouverte} className="grid h-8 w-8 place-items-center rounded-[8px] bg-relief text-craie hover:text-encre">
            {ouverte ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </span>
      </div>
      {ouverte && children}
    </section>
  );
}

function Fiche({ objet, objets, id, onFermer, onOuvrir, onMail }) {
  const queryClient = useQueryClient();
  const cle = ["crm-fiche", objet.singulier, id];
  const { data, isLoading, isError, error } = useQuery({ queryKey: cle, queryFn: () => req("GET", `${API}/${objet.singulier}/${id}`), staleTime: 30_000 });
  // Les parties ouvertes ou repliées, et la fiche agrandie à toute la largeur.
  const [replis, setReplis] = useState({});
  const ouverte = (k, defaut) => replis[k] ?? defaut;
  const basculer = (k, defaut) => setReplis((r) => ({ ...r, [k]: !(r[k] ?? defaut) }));
  const [grand, setGrand] = useState(false);
  const [note, setNote] = useState("");
  const [tache, setTache] = useState("");
  const [echeance, setEcheance] = useState("");
  const plein = objet.niveau === "plein";
  const maj = (fn) => queryClient.setQueryData(cle, (d) => (d ? fn(d) : d));
  const changer = useMutation({
    mutationFn: ({ champ, valeur }) => req("PATCH", `${API}/${objet.singulier}/${id}`, { body: { champ, valeur } }),
    onSuccess: (r) => { maj((d) => ({ ...d, fiche: r.fiche, liens: { ...d.liens, ...r.liens } })); queryClient.invalidateQueries({ queryKey: ["crm-page", objet.singulier] }); },
    onError: (e) => toast.error(e?.message || "Twenty a refusé la modification"),
  });
  const noter = useMutation({
    mutationFn: () => req("POST", `${API}/${objet.singulier}/${id}/notes`, { body: { texte: note } }),
    onSuccess: (r) => { setNote(""); maj((d) => ({ ...d, notes: [r.note, ...d.notes] })); },
    onError: (e) => toast.error(e?.message || "Note refusée"),
  });
  const ajouterTache = useMutation({
    mutationFn: () => req("POST", `${API}/${objet.singulier}/${id}/taches`, { body: { titre: tache, echeance: echeance || null } }),
    onSuccess: (r) => { setTache(""); setEcheance(""); maj((d) => ({ ...d, taches: [r.tache, ...d.taches] })); },
    onError: (e) => toast.error(e?.message || "Tâche refusée"),
  });
  const cocher = useMutation({
    mutationFn: ({ tacheId, faite }) => req("PATCH", `/api/crm/ecran-taches/${tacheId}`, { body: { faite } }),
    onMutate: ({ tacheId, faite }) => maj((d) => ({ ...d, taches: d.taches.map((t) => (t.id === tacheId ? { ...t, statut: faite ? "DONE" : "TODO" } : t)) })),
    onError: (e) => toast.error(e?.message || "Tâche non modifiée"),
  });
  const ajouterLiee = useMutation({
    mutationFn: (l) => req("POST", `${API}/${l.cible}`, { body: { nom: "", valeurs: { [l.cle]: id } } }).then((r) => ({ l, r })),
    onSuccess: ({ l, r }) => onOuvrir(l.cible, r.fiche.id),
    onError: (e) => toast.error(e?.message || "Création refusée"),
  });
  const supprimer = useSupprimer(objet, onFermer);
  const histo = useQuery({ queryKey: ["crm-historique", objet.singulier, id], queryFn: () => req("GET", `${API}/${objet.singulier}/${id}/historique`), enabled: ouverte("historique", false) });
  const choixFichier = useRef(null);
  const deposer = useMutation({
    mutationFn: async (fichiers) => {
      const deposes = [];
      for (const fi of fichiers) {
        const fd = new FormData();
        fd.append("fichier", fi);
        deposes.push((await req("POST", `${API}/${objet.singulier}/${id}/fichiers`, { body: fd })).piece);
      }
      return deposes;
    },
    onSuccess: (deposes) => { maj((d) => ({ ...d, pieces: [...deposes, ...d.pieces] })); toast.success(deposes.length > 1 ? `${deposes.length} fichiers déposés` : "Fichier déposé"); },
    onError: (e) => toast.error(e?.message || "Dépôt refusé"),
  });
  const f = data?.fiche;
  const moi = useUser();
  const reglePages = moi?.gere_les_acces && f?.email && ((objet.singulier === "utilisateurs" && f.type !== "CLIENT") || objet.singulier === "mandataires");
  const champNom = objet.champs.find((c) => c.nom === objet.principal);
  const nom = f ? affiche(champNom || SANS_NOM, f[objet.principal]) : "";
  const ouvertes = data?.taches?.filter((t) => t.statut !== "DONE").length || 0;
  const boiteSaisie = "mb-3 rounded-[12px] border border-trait bg-surface px-3 py-2 focus-within:border-bord-doux";
  // Au téléphone, la fiche passe par-dessus tout l'écran, barre de Klocka comprise : elle sort de la page (portail).
  const telephone = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  // Un clic ailleurs ferme la fiche (8 nov. 2026, Jules : « on doit pouvoir cliquer ailleurs pour le fermer ») ; pas un clic
  // dans une petite fenêtre de saisie ou d'envoi, posées hors de la fiche (portails marqués data-crm-dehors).
  const cadre = useRef(null);
  useEffect(() => {
    const dehors = (e) => { if (cadre.current && !cadre.current.contains(e.target) && !e.target.closest?.("[data-crm-dehors], [role=\"alertdialog\"], [role=\"dialog\"], [role=\"menu\"]")) onFermer(); };
    document.addEventListener("pointerdown", dehors);
    return () => document.removeEventListener("pointerdown", dehors);
  }, [onFermer]);
  // La fiche sur le modèle d'Apollo (18 nov. 2026, Jules, capture d'A5P Immobilier : « le layout général, pas les
  // onglets ») : un en-tête (initiales, nom, lien du site, « type · ville »), à gauche la carte Détails, à droite les
  // grandes parties en cartes repliables (Collaborateurs, fiches liées, Tâches, Notes, Fichiers, Historique).
  const lienSite = f ? objet.champs.filter((c) => c.type === "LINKS").map((c) => f[c.nom]?.primaryLinkUrl).find(Boolean) : null;
  const lieu = f ? ["ville", "adresse", "city"].map((k) => objet.champs.find((c) => c.nom === k)).filter(Boolean).map((c) => affiche(c, f[c.nom], data?.liens)).find(Boolean) : null;
  const panneau = (
    <motion.aside ref={cadre} initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 28 }} transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }}
      className={`k-fiche-crm flex flex-col overflow-hidden bg-fond shadow-[0_12px_40px_rgb(0_0_0/0.3)] max-md:fixed max-md:inset-0 max-md:z-[80] max-md:pt-[env(safe-area-inset-top)] md:absolute md:inset-y-0 md:right-0 md:z-20 md:border-l md:border-trait ${grand ? "md:w-full" : "md:w-[max(900px,74%)] md:max-w-full"}`}>
      <div className="flex items-start justify-between gap-4 border-b border-trait px-6 py-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="grid h-11 w-11 flex-none place-items-center rounded-[10px] bg-relief text-[14px] font-medium text-craie">{initialesDe(nom) || "?"}</span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
          {f && champNom?.modifiable ? (
            <Corrigeable c={champNom} valeur={f[objet.principal]} onEnregistrer={(champ, valeur) => changer.mutate({ champ, valeur })} className="-mx-1 rounded-[8px] px-1">
              {(vu) => <h2 className="m-0 truncate text-[22px] font-normal leading-[1.2] text-encre">{vu || "Sans nom"}</h2>}
            </Corrigeable>
          ) : <h2 className="m-0 truncate text-[22px] font-normal leading-[1.2] text-encre">{nom || (isLoading ? "…" : "Sans nom")}</h2>}
              {lienSite && <a href={lienSite} target="_blank" rel="noreferrer" aria-label="Ouvrir le site" title="Site" className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise hover:text-encre"><ExternalLink className="h-4 w-4" /></a>}
            </div>
            <p className="m-0 mt-0.5 truncate text-[13.5px] text-ardoise">{[objet.nom_un, lieu].filter(Boolean).join(" · ")}{objet.niveau === "lecture" ? " · en lecture" : ""}</p>
          </div>
        </div>
        <span className="flex flex-none items-center gap-1">
          {plein && f && <button type="button" onClick={() => supprimer.mutate([id])} aria-label="Supprimer la fiche" title="Supprimer" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-alerte" style={{ background: "transparent" }}><Trash2 className="h-4 w-4" /></button>}
          <button type="button" onClick={() => setGrand((g) => !g)} aria-label={grand ? "Réduire la fiche" : "Agrandir la fiche"} title={grand ? "Réduire" : "Agrandir"} className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre max-md:hidden" style={{ background: "transparent" }}>{grand ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
          <button type="button" onClick={onFermer} aria-label="Fermer la fiche" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading && <Chargement />}
        {isError && <p className="m-0 mt-4 px-6 text-[13.5px] text-alerte">{error?.message || "Cette fiche ne se charge pas."}</p>}
        {f && (
          <div className="grid min-h-full md:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
            <div className="p-4 md:border-r md:border-trait">
              <Partie titre="Détails" ouverte={ouverte("details", true)} onBasculer={() => basculer("details", true)}>
                <dl className="-mx-5 -mb-4 m-0 overflow-hidden border-t border-trait">
              {objet.champs.filter((c) => c.nom !== objet.principal && !(c.nom === "interlocuteurs" && data.collaborateurs?.length)).map((c) => (
                <div key={c.nom} className="grid grid-cols-[minmax(110px,40%)_1fr] items-stretch border-t border-trait first:border-t-0">
                  <dt className="flex items-center px-4 py-2.5 text-[13px] text-ardoise">{c.libelle}</dt>
                  <dd className="m-0 flex min-w-0 text-[14px] text-encre">
                    <Corrigeable c={c} valeur={f[c.nom]} liens={data.liens} qui={nom} onEnregistrer={(champ, valeur) => changer.mutate({ champ, valeur })} onMail={(a) => onMail({ a, objet: objet.singulier, id, nom })}
                      className="flex min-h-full min-w-0 flex-1 items-center px-3 py-2.5">
                      {(vu, lien) => (vu ? (
                        <span className="line-clamp-4 min-w-0 whitespace-pre-line break-words">
                          {c.type === "RELATION" && objets.some((o) => o.singulier === c.cible)
                            ? <button type="button" onClick={(e) => { e.stopPropagation(); onOuvrir(c.cible, f[c.nom]); }} className="text-encre underline decoration-trait underline-offset-2 hover:text-menthe" style={{ background: "transparent" }}>{vu}</button>
                            : (c.type === "EMAILS" || c.type === "PHONES" || c.type === "LINKS") ? <ValeurAction vu={vu} lien={lien} type={c.type} /> : vu}
                        </span>
                      ) : <span className="text-brume">{c.modifiable ? "À compléter" : "Vide"}</span>)}
                    </Corrigeable>
                  </dd>
                </div>
              ))}
                </dl>
              </Partie>
              {reglePages && <div className="mt-4"><Suspense fallback={null}><PagesCrm email={f.email} /></Suspense></div>}
            </div>
            <div className="flex min-w-0 flex-col gap-4 p-4">
              {data.collaborateurs && (
                <Partie titre="Collaborateurs" nombre={data.collaborateurs.length} ouverte={ouverte("collaborateurs", true)} onBasculer={() => basculer("collaborateurs", true)}>
                  <Collaborateurs gens={data.collaborateurs} />
                  {/* La page équipe donnée par l'équipe (28 nov. 2026) : un lien, et l'équipe de la page rejoint la liste. */}
                  {f?.klockaId && <div className="mt-4"><Suspense fallback={null}><ChampLien agenceId={f.klockaId} libelle="Lien de la page équipe de l'agence" /></Suspense></div>}
                </Partie>
              )}
              {/* Les dossiers auxquels des notes l'ont lié (19 nov. 2026) : la fiche tournée autour de l'agent ou du client. */}
              {OBJETS_SUIVIS.includes(vrai(objet.singulier)) && (
                <DossiersSuivis objet={vrai(objet.singulier)} id={id} Partie={Partie} ouverte={ouverte("suivis", true)} onBasculer={() => basculer("suivis", true)} />
              )}
            {(data.liees || []).map((l) => (
              <Partie key={l.nom} titre={l.libelle} nombre={l.fiches.length} ouverte={ouverte(`liee:${l.nom}`, true)} onBasculer={() => basculer(`liee:${l.nom}`, true)}
                actions={<>
                  {plein && objets.find((o) => o.singulier === l.cible)?.niveau === "plein" && (
                    <button type="button" onClick={() => ajouterLiee.mutate(l)} disabled={ajouterLiee.isPending} className="inline-flex h-8 items-center gap-1 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}><Plus className="h-3.5 w-3.5" />Ajouter</button>
                  )}</>}>
                {!l.fiches.length ? <p className="m-0 text-[13.5px] text-brume">Aucune.</p> : (
                  <ul className="m-0 list-none overflow-hidden rounded-[12px] border border-bord-doux p-0">
                    {l.fiches.map((x) => (
                      <li key={x.id} className="border-t border-trait first:border-t-0">
                        <button type="button" onClick={() => onOuvrir(l.cible, x.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[14px] text-encre hover:bg-relief" style={{ background: "transparent" }}>
                          <span className="truncate">{x.nom || "Sans nom"}</span><ExternalLink className="h-3.5 w-3.5 flex-none text-ardoise" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Partie>
            ))}
              {!objet.klocka && (
                <>
                  <Partie titre="Tâches" nombre={ouvertes || null} ouverte={ouverte("taches", true)} onBasculer={() => basculer("taches", true)}>
            {plein && (
              <div className={boiteSaisie}>
                <input value={tache} onChange={(e) => setTache(e.target.value)} placeholder="Nouvelle tâche" onKeyDown={(e) => { if (e.key === "Enter" && tache.trim()) ajouterTache.mutate(); }}
                  className="block w-full border-none bg-transparent py-1 text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-[12.5px] text-ardoise">Échéance<input type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} className="rounded-[8px] border border-trait bg-surface px-2 py-1 text-[13px] text-encre" /></label>
                  <button type="button" disabled={!tache.trim() || ajouterTache.isPending} onClick={() => ajouterTache.mutate()} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe disabled:opacity-40">{ajouterTache.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Ajouter</button>
                </div>
              </div>
            )}
            {!data.taches.length ? <p className="m-0 text-[13.5px] text-brume">Aucune tâche.</p> : (
              <ul className="m-0 list-none p-0">
                {data.taches.map((t) => (
                  <li key={t.id} className="flex items-start gap-3 border-b border-trait py-3 last:border-b-0">
                    <button type="button" onClick={() => cocher.mutate({ tacheId: t.id, faite: t.statut !== "DONE" })} aria-label={t.statut === "DONE" ? "Rouvrir la tâche" : "Marquer faite"}
                      className={`mt-0.5 grid h-[18px] w-[18px] flex-none place-items-center rounded-full border ${t.statut === "DONE" ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif hover:border-menthe"}`} style={t.statut === "DONE" ? undefined : { background: "transparent" }}>
                      {t.statut === "DONE" && <Check className="h-3 w-3" />}
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-[14px] ${t.statut === "DONE" ? "text-brume line-through" : "text-encre"}`}>{t.titre || "Sans titre"}</span>
                      <span className="block text-[12.5px] text-ardoise">{t.echeance ? `Pour le ${dateFr(t.echeance)}` : dateFr(t.le)}{t.statut === "IN_PROGRESS" ? " · en cours" : ""}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
                  </Partie>
                  <Partie titre="Notes" nombre={data.notes.length || null} ouverte={ouverte("notes", true)} onBasculer={() => basculer("notes", true)}>
            {plein && (
              <div className={boiteSaisie}>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="Ajouter une note"
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && note.trim()) noter.mutate(); }}
                  className="block w-full resize-none border-none bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
                <div className="flex justify-end">
                  <button type="button" disabled={!note.trim() || noter.isPending} onClick={() => noter.mutate()} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe disabled:opacity-40">{noter.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Noter</button>
                </div>
              </div>
            )}
            {!data.notes.length ? <p className="m-0 text-[13.5px] text-brume">Aucune note.</p> : (
              <ul className="m-0 list-none p-0">
                {data.notes.map((n) => (
                  <li key={n.id} className="border-b border-trait py-3 last:border-b-0">
                    <p className="m-0 text-[12.5px] text-ardoise">{dateFr(n.le, true)}</p>
                    <p className="m-0 mt-1 whitespace-pre-line break-words text-[14px] leading-[1.5] text-encre">{n.texte || n.titre}</p>
                  </li>
                ))}
              </ul>
            )}
                  </Partie>
                  <Partie titre="Fichiers" nombre={data.pieces.length || null} ouverte={ouverte("fichiers", data.pieces.length > 0)} onBasculer={() => basculer("fichiers", data.pieces.length > 0)}>
                    {plein && (
          <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const l = [...(e.dataTransfer.files || [])]; if (l.length) deposer.mutate(l); }}
            className="mb-3 flex items-center justify-between gap-3 rounded-[12px] border border-dashed border-bord-vif px-4 py-3">
            <span className="text-[13.5px] text-ardoise">Glissez des fichiers ici</span>
            <input ref={choixFichier} type="file" multiple hidden onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; if (l.length) deposer.mutate(l); }} />
            <button type="button" onClick={() => choixFichier.current?.click()} disabled={deposer.isPending} className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}>
              {deposer.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}Déposer
            </button>
          </div>
                    )}
                    {!data.pieces.length ? <p className="m-0 text-[13.5px] text-brume">Aucun fichier.</p> : (
          <ul className="m-0 list-none overflow-hidden rounded-[12px] border border-bord-doux p-0">
            {data.pieces.map((p) => (
              <li key={p.id} className="border-t border-trait first:border-t-0">
                <a href={p.url || undefined} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 text-[14px] text-encre hover:bg-relief">
                  <FileText className="h-4 w-4 flex-none text-ardoise" /><span className="min-w-0 flex-1 truncate">{p.nom}</span><span className="flex-none text-[12.5px] text-ardoise">{dateFr(p.le)}</span>
                </a>
              </li>
            ))}
          </ul>
                    )}
                  </Partie>
                  <Partie titre="Historique" ouverte={ouverte("historique", false)} onBasculer={() => basculer("historique", false)}>
                    {histo.isLoading ? <Chargement /> : !(histo.data?.lignes || []).length ? <p className="m-0 text-[13.5px] text-brume">Rien encore.</p> : (
          <ol className="relative m-0 list-none p-0 pl-5">
            <span aria-hidden className="absolute bottom-2 left-[5px] top-2 w-px bg-trait" />
            {histo.data.lignes.map((l) => (
              <li key={l.id} className="relative pb-4">
                <span aria-hidden className="absolute -left-5 top-[7px] h-[11px] w-[11px] rounded-full border border-bord-vif bg-surface-pleine" />
                <p className="m-0 text-[14px] leading-[1.45] text-encre"><span className="text-craie">{l.qui}</span> {l.quoi}{l.lie ? <span className="text-ardoise"> « {l.lie} »</span> : null}</p>
                {l.changes.map((x) => {
                  const c = objet.champs.find((y) => y.nom === x.champ) || SANS_NOM;
                  const av = affiche(c, x.avant, data.liens); const ap = affiche(c, x.apres, data.liens);
                  return <p key={x.champ} className="m-0 mt-0.5 break-words text-[13px] text-ardoise">{x.libelle} : {av ? <span className="line-through decoration-trait">{av}</span> : "vide"} → <span className="text-craie">{ap || "vide"}</span></p>;
                })}
                <p className="m-0 mt-0.5 text-[12px] text-brume">{dateFr(l.le, true)}</p>
              </li>
            ))}
          </ol>
                    )}
                  </Partie>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.aside>
  );
  return telephone ? createPortal(panneau, document.body) : panneau;
}

const OPERATEURS = {
  texte: [["contient", "contient"], ["ne_contient_pas", "ne contient pas"], ["vide", "est vide"], ["non_vide", "n'est pas vide"]],
  choix: [["parmi", "est"], ["hors", "n'est pas"], ["vide", "est vide"], ["non_vide", "n'est pas vide"]],
  nombre: [["sup", "au moins"], ["inf", "au plus"], ["vide", "est vide"], ["non_vide", "n'est pas vide"]],
  date: [["apres", "après le"], ["avant", "avant le"], ["vide", "est vide"], ["non_vide", "n'est pas vide"]],
  oui: [["est", "est"]],
  lien: [["non_vide", "est renseigné"], ["vide", "est vide"], ["moi", "c'est moi"]],
};
const familleDe = (c) => (["SELECT", "MULTI_SELECT"].includes(c.type) ? "choix" : ["NUMBER", "CURRENCY", "RATING"].includes(c.type) ? "nombre" : ["DATE", "DATE_TIME"].includes(c.type) ? "date" : c.type === "BOOLEAN" ? "oui" : c.type === "RELATION" ? "lien" : "texte");
const motFiltre = (c, f) => {
  // Les onglets Mes agents / Agents de… laissent les lignes à quatre SPOC ou plus dans Tout (2 déc. 2026, Jules).
  if (f.op === "pas_a_tous") return "Sans les lignes à 4 SPOC";
  const op = OPERATEURS[familleDe(c)].find(([k]) => k === f.op)?.[1] || f.op;
  const v = Array.isArray(f.valeur) ? f.valeur.map((x) => c.options.find((o) => o.valeur === x)?.libelle || x).join(", ")
    : f.op === "est" ? (f.valeur ? "Oui" : "Non") : ["avant", "apres"].includes(f.op) ? dateFr(f.valeur) : f.valeur ?? "";
  return `${c.libelle} ${op}${v !== "" ? ` ${v}` : ""}`;
};

/** Ajouter ou corriger un filtre : le champ, puis la condition et la valeur. */
function EditeurFiltre({ champs, depart = null, onValider }) {
  const [champ, setChamp] = useState(depart?.champ || null);
  const [op, setOp] = useState(depart?.op || null);
  const [valeur, setValeur] = useState(depart?.valeur ?? "");
  const [cherche, setCherche] = useState("");
  const c = champs.find((x) => x.nom === champ);
  if (!c) {
    const vus = champs.filter((x) => !["RICH_TEXT", "RICH_TEXT_V2"].includes(x.type) && x.libelle.toLowerCase().includes(cherche.toLowerCase()));
    return (
      <div>
        <input autoFocus value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Filtrer par…" className="mb-1 h-9 w-full rounded-[10px] border border-trait bg-surface px-3 text-[13.5px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        {vus.map((x) => (
          <button key={x.nom} type="button" onClick={() => { const fam = familleDe(x); setChamp(x.nom); setOp(OPERATEURS[fam][0][0]); setValeur(fam === "choix" ? [] : fam === "oui" ? true : ""); }} className={ligneMenu} style={{ background: "transparent" }}>{x.libelle}</button>
        ))}
      </div>
    );
  }
  const sansValeur = ["vide", "non_vide", "moi"].includes(op);
  const choisis = Array.isArray(valeur) ? valeur : [];
  const fam = familleDe(c);
  return (
    <div className="p-1">
      <p className="m-0 px-1 pb-2 text-[13.5px] text-encre">{c.libelle}</p>
      <div className="mb-2 flex flex-wrap gap-1">
        {OPERATEURS[fam].map(([k, mot]) => <button key={k} type="button" onClick={() => setOp(k)} className={`h-7 rounded-full border px-2.5 text-[12.5px] ${op === k ? "border-transparent bg-relief text-encre" : "border-trait text-ardoise"}`} style={op === k ? undefined : { background: "transparent" }}>{mot}</button>)}
      </div>
      {!sansValeur && (fam === "choix" ? (
        <div className="max-h-[220px] overflow-y-auto">
          {c.options.map((o) => {
            const pris = choisis.includes(o.valeur);
            return <button key={o.valeur} type="button" onClick={() => setValeur(pris ? choisis.filter((x) => x !== o.valeur) : [...choisis, o.valeur])} className={`${ligneMenu} flex items-center justify-between py-1.5`} style={{ background: "transparent" }}>{o.libelle}{pris && <Check className="h-3.5 w-3.5 text-menthe" />}</button>;
          })}
        </div>
      ) : fam === "oui" ? (
        <div className="flex gap-1">{[true, false].map((v) => <button key={String(v)} type="button" onClick={() => setValeur(v)} className={`h-7 rounded-full border px-3 text-[12.5px] ${valeur === v ? "border-transparent bg-relief text-encre" : "border-trait text-ardoise"}`} style={valeur === v ? undefined : { background: "transparent" }}>{v ? "Oui" : "Non"}</button>)}</div>
      ) : (
        <input autoFocus value={valeur} onChange={(e) => setValeur(e.target.value)} type={fam === "date" ? "date" : "text"} inputMode={fam === "nombre" ? "decimal" : undefined}
          onKeyDown={(e) => { if (e.key === "Enter") onValider({ champ, op, valeur }); }}
          className="h-9 w-full rounded-[10px] border border-bord-doux bg-surface px-3 text-[14px] text-encre outline-none max-md:text-[16px]" />
      ))}
      <div className="flex justify-end pt-2"><button type="button" onClick={() => onValider({ champ, op, valeur: sansValeur ? null : valeur })} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe">Appliquer</button></div>
    </div>
  );
}

/** Une pastille de filtre : un clic la corrige, la croix la retire ; celles de la vue se lisent seulement. */
function PastilleFiltre({ c, f, champs, onChanger, onRetirer, deVue = false }) {
  const [ouvert, setOuvert] = useState(false);
  const ancre = useRef(null);
  return (
    <span ref={ancre} className={`inline-flex h-8 items-center gap-1 rounded-full border text-[13px] ${deVue ? "border-trait px-3 text-ardoise" : "border-menthe/40 bg-menthe/10 pl-3 pr-1 text-encre"}`}>
      {deVue ? <span className="max-w-[260px] truncate">{motFiltre(c, f)}</span> : (
        <>
          <button type="button" onClick={() => setOuvert(true)} className="max-w-[260px] truncate" style={{ background: "transparent" }}>{motFiltre(c, f)}</button>
          <button type="button" onClick={onRetirer} aria-label="Retirer le filtre" className="grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>
        </>
      )}
      {ouvert && <Flottant ancre={ancre.current} onFermer={() => setOuvert(false)} largeur={300}><EditeurFiltre champs={champs} depart={f} onValider={(n) => { setOuvert(false); onChanger(n); }} /></Flottant>}
    </span>
  );
}

/** Le Kanban d'une vue : une colonne par option du choix, une carte par fiche ; une carte glissée change le choix. */
function Kanban({ objet, champ, fiches, liens, colonnes, onOuvrir, onChanger }) {
  const c = objet.champs.find((x) => x.nom === champ);
  const [survol, setSurvol] = useState(undefined);
  const groupes = [...c.options.map((o) => ({ valeur: o.valeur, libelle: o.libelle })), { valeur: null, libelle: "Sans valeur" }];
  const autres = colonnes.filter((n) => n !== objet.principal && n !== champ).slice(0, 3).map((n) => objet.champs.find((x) => x.nom === n)).filter(Boolean);
  const plein = objet.niveau === "plein";
  return (
    <div className="flex min-h-[60vh] gap-3 overflow-x-auto pb-4">
      {groupes.map((g) => {
        const cartes = fiches.filter((f) => (f[champ] ?? null) === g.valeur);
        if (g.valeur === null && !cartes.length) return null;
        return (
          <div key={g.valeur ?? "sans"} onDragOver={(e) => { if (plein) { e.preventDefault(); setSurvol(g.valeur); } }} onDragLeave={() => setSurvol(undefined)}
            onDrop={(e) => { setSurvol(undefined); const id = e.dataTransfer.getData("text/plain"); const avant = fiches.find((f) => f.id === id); if (id && (avant?.[champ] ?? null) !== g.valeur) onChanger(id, champ, g.valeur || ""); }}
            className={`flex w-[272px] flex-none flex-col rounded-[14px] border p-2 ${survol === g.valeur ? "border-menthe/50 bg-menthe/5" : "border-trait bg-rail"}`}>
            <p className="m-0 flex items-center justify-between px-2 pb-2 pt-1 text-[13.5px] text-encre">{g.libelle}<span className="text-[12.5px] tabular-nums text-ardoise">{cartes.length}</span></p>
            <div className="flex flex-col gap-2">
              {cartes.map((f) => (
                <button key={f.id} type="button" draggable={plein} onDragStart={(e) => e.dataTransfer.setData("text/plain", f.id)} onClick={() => onOuvrir(f.id)}
                  className="rounded-[10px] border border-trait bg-surface px-3 py-2.5 text-left hover:border-bord-doux" style={{ cursor: plein ? "grab" : "pointer" }}>
                  <span className="block truncate text-[14px] text-encre">{affiche(objet.champs.find((x) => x.nom === objet.principal) || SANS_NOM, f[objet.principal]) || "Sans nom"}</span>
                  {autres.map((a) => { const v = affiche(a, f[a.nom], liens); return v ? <span key={a.nom} className="mt-0.5 block truncate text-[12.5px] text-ardoise">{v}</span> : null; })}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}


// Le tableau Clients en cartes (10 déc. 2026, Jules : « modifie le CRM Clients pour pas mettre en tableau ; une carte par
// client, on clique dessus, on a leurs champs et on peut modifier »). Une carte `relief` rayon 18 par client, comme celles
// du Suivi : ses initiales et son nom, les choix de la vue (statut, mandat) en pastilles, quatre champs remplis de la vue
// (libellé `ardoise`, valeur `encre`), les têtes de qui le suit. Un clic ouvre sa fiche du CRM, à droite, où tout se modifie.
const EN_CARTES = new Set(["clients"]);
// Les agents (19 déc. 2026, Jules : « un tableau comme dans l'analyse et le tableau en cartes ; juste les infos
// essentielles, et on peut modifier ces valeurs sans avoir à cliquer sur la fiche ») : Tableau ou Cartes au choix (gardé
// dans le navigateur), et seulement ces colonnes, chacune modifiable dans sa case ; le reste est dans la fiche (Détails).
const ESSENTIELS_AGENTS = ["name", "entreprise", "ville", "telephone", "statut", "prochaineRelance", "fichesRecues"];
const CARTES_AGENTS = ["entreprise", "ville", "telephone", "prochaineRelance", "fichesRecues"];
// Même jour (Jules : « la tête de la personne en haut à gauche, un arc de cercle qui prend le coin ; un truc plus joli ;
// juste en dessous le statut, puis revenu et fonds propres, et tu gardes qui le suit ») : un halo en quart de cercle dans
// le coin, la tête ronde de 56 px dessus, le nom, le statut en pastille, revenus et fonds propres, les têtes de qui suit.
/** La tête du client sur sa carte : sa photo quand Klocka l'a en base (photos-lignes.js, rien cherché dehors), sinon ses
 * initiales sur un dégradé de la couleur choisie. */
function TeteClient({ photo, nom }) {
  const [ratee, setRatee] = useState(null);
  return (
    <span className="grid h-14 w-14 flex-none place-items-center overflow-hidden rounded-full font-[family-name:var(--k-police-titre)] text-[19px] text-encre ring-1 ring-encre/15 shadow-[0_8px_24px_rgb(0_0_0/0.25)]"
      style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
      {photo && ratee !== photo ? <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setRatee(photo)} className="h-full w-full object-cover" /> : initialesDe(nom)}
    </span>
  );
}
const CHAMPS_CARTE = { statut: ["statutClient", "statut"], montants: ["revenu", "fondPropre", "fondsPropre"] };
function CartesFiches({ objet, fiches: brutes, liens, colonnes, onOuvrir, champsCartes = null }) {
  const titre = objet.champs.find((x) => x.nom === objet.principal) || SANS_NOM;
  const champ = (nom) => objet.champs.find((c) => c.nom === nom);
  const statut = CHAMPS_CARTE.statut.map(champ).find(Boolean);
  const montants = CHAMPS_CARTE.montants.map(champ).filter(Boolean);
  const suiveurs = objet.champs.filter((c) => c.personnes);
  // Sans ces champs (un autre tableau), les colonnes de la vue.
  const autres = champsCartes ? champsCartes.map(champ).filter(Boolean) : statut || montants.length ? [] : colonnes.filter((c) => c.nom !== objet.principal && c.type !== "SELECT" && !c.personnes).slice(0, 3);
  // Ceux qui sont en recherche d'abord (11 déc. 2026, Jules : « voir directement ceux qui sont en recherche en haut de la
  // liste ») ; les autres gardent l'ordre de la vue.
  const enRecherche = (f) => !!statut && /recherche/i.test(`${f[statut.nom] ?? ""} ${affiche(statut, f[statut.nom]) ?? ""}`);
  const fiches = [...brutes].sort((a, b) => Number(enRecherche(b)) - Number(enRecherche(a)));
  // Supprimer un client depuis sa carte (11 déc. 2026, Jules) : la corbeille de Twenty, « Annuler » dans l'avis.
  const supprimer = useSupprimer(objet);
  const plein = objet.niveau === "plein";
  if (!fiches.length) return <p className="py-10 text-[14px] text-brume">Aucune fiche.</p>;
  return (
    // Quatre cartes par rangée (10 déc. 2026, Jules : « je veux quatre cartes ici »), trois puis deux puis une quand la place manque.
    <div className="grid grid-cols-4 gap-3 pt-2 max-[1280px]:grid-cols-3 max-lg:grid-cols-2 max-md:grid-cols-1">
      {fiches.map((f) => {
        const nom = affiche(titre, f[objet.principal]) || "Sans nom";
        const gens = [...new Set(suiveurs.filter((c) => f[c.nom]).flatMap((c) => String(f[c.nom]).split(",").map((x) => x.trim()).filter(Boolean)))];
        const lignes = [...montants.map((c) => [c, f[c.nom] != null && f[c.nom] !== "" ? <Euros v={f[c.nom]} /> : null]), ...autres.map((c) => [c, affiche(c, f[c.nom], liens)])];
        return (
          <div key={f.id} className="group/carte relative min-w-0">
          <button type="button" onClick={() => onOuvrir(f.id)}
            className="group relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-[18px] bg-relief px-4 pb-3.5 pt-4 text-left text-encre transition-colors hover:bg-encre/[0.07]">
            {/* L'arc de lumière du coin retiré le même jour (Jules : « enlève le truc en haut à gauche avec la lumière »). */}
            <span className="relative flex min-w-0 items-center gap-3.5">
              <TeteClient photo={f.photo_klocka} nom={nom} />
              <span className="min-w-0 flex-1 truncate text-[16px]">{nom}</span>
            </span>
            <span className="relative mt-3.5 flex min-h-[26px] flex-wrap gap-1.5">
              {statut && f[statut.nom] ? <Choisi c={statut} vu={affiche(statut, f[statut.nom])} /> : statut ? <span className="text-[13px] text-brume">Sans statut</span> : null}
            </span>
            {lignes.length > 0 && (
              <span className="relative mt-3 flex flex-col gap-1">
                {lignes.map(([c, v]) => (
                  <span key={c.nom} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 text-[13px]">
                    <span className="truncate text-ardoise">{c.libelle}</span><span className="truncate tabular-nums">{v || <span className="text-brume">À compléter</span>}</span>
                  </span>
                ))}
              </span>
            )}
            {gens.length > 0 && <span className="relative mt-3 flex justify-end -space-x-2">{gens.map((p) => <Tete key={p} nom={p} taille="h-9 w-9 text-[12px]" className="ring-2 ring-fond" />)}</span>}
          </button>
          {plein && (
            <button type="button" onClick={() => supprimer.mutate([f.id])} disabled={supprimer.isPending} aria-label={`Supprimer ${nom}`} title="Supprimer"
              className="absolute right-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full text-ardoise opacity-0 transition-opacity hover:text-alerte focus-visible:opacity-100 group-hover/carte:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          </div>
        );
      })}
    </div>
  );
}

/** Les colonnes d'une vue : cochées pour les montrer, flèches pour l'ordre ; enregistré dans la vue, pour toute l'équipe. */
function ReglageColonnes({ objet, colonnes, onValider }) {
  const [ordre, setOrdre] = useState(colonnes);
  const bouger = (i, d) => setOrdre((t) => { const n = [...t]; const j = i + d; if (j < 1 || j >= n.length) return t; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const cachees = objet.champs.filter((c) => !ordre.includes(c.nom));
  return (
    <div className="p-1">
      <p className="m-0 px-1 pb-1.5 text-[12.5px] text-ardoise">Montrées</p>
      {ordre.map((n, i) => {
        const c = objet.champs.find((x) => x.nom === n);
        if (!c) return null;
        return (
          <div key={n} className="flex items-center gap-1 rounded-[8px] px-1.5 py-1 hover:bg-relief">
            <button type="button" disabled={i === 0} onClick={() => setOrdre((t) => t.filter((x) => x !== n))} aria-label={`Cacher ${c.libelle}`} className="grid h-5 w-5 flex-none place-items-center rounded-[5px] border border-menthe bg-menthe text-sur-menthe disabled:opacity-50"><Check className="h-3 w-3" /></button>
            <span className="min-w-0 flex-1 truncate px-1 text-[13.5px] text-encre">{c.libelle}</span>
            {i > 0 && <button type="button" onClick={() => bouger(i, -1)} disabled={i === 1} aria-label="Monter" className="grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-30" style={{ background: "transparent" }}><ArrowUp className="h-3.5 w-3.5" /></button>}
            {i > 0 && <button type="button" onClick={() => bouger(i, 1)} disabled={i === ordre.length - 1} aria-label="Descendre" className="grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-30" style={{ background: "transparent" }}><ArrowDown className="h-3.5 w-3.5" /></button>}
          </div>
        );
      })}
      {cachees.length > 0 && <p className="m-0 px-1 pb-1.5 pt-3 text-[12.5px] text-ardoise">Cachées</p>}
      {cachees.map((c) => (
        <button key={c.nom} type="button" onClick={() => setOrdre((t) => [...t, c.nom])} className="flex w-full items-center gap-1 rounded-[8px] px-1.5 py-1 text-left hover:bg-relief" style={{ background: "transparent" }}>
          <span className="h-5 w-5 flex-none rounded-[5px] border border-bord-vif" />
          <span className="min-w-0 flex-1 truncate px-1 text-[13.5px] text-craie">{c.libelle}</span>
        </button>
      ))}
      <div className="flex justify-end pt-2"><button type="button" onClick={() => onValider(ordre)} className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe">Enregistrer</button></div>
    </div>
  );
}

/** Le menu d'une vue, comme celui de Twenty : colonnes, enregistrer les filtres, nouvelle vue, renommer, supprimer. */
/** Les réglages d'une vue ; `ancreDe` et `onFermer` : ouvert depuis le menu d'« Ajouter », sans bouton à lui. */
function MenuVue({ objet, vue, filtres, tri, onVue, ancreDe, onFermer }) {
  const queryClient = useQueryClient();
  const [ouvert, poserOuvert] = useState("menu");
  const setOuvert = (v) => { poserOuvert(v); if (!v) onFermer(); };
  const [nom, setNom] = useState("");
  const relireBarre = () => queryClient.invalidateQueries({ queryKey: ["crm-barre"] });
  const agir = useMutation({
    mutationFn: ({ methode, chemin, corps }) => req(methode, `${API}/${objet.singulier}/vues${chemin}`, corps ? { body: corps } : undefined),
    // La vue changée tout de suite à l'écran ; Twenty enregistre derrière (quelques secondes), puis il est relu.
    onMutate: (v) => {
      setOuvert(null);
      if (v.local) queryClient.setQueryData(["crm-barre", ESPACE()], (d) => (d ? { ...d, dossiers: d.dossiers.map((x) => ({ ...x, objets: x.objets.map((o) => (o.singulier !== objet.singulier ? o : { ...o, vues: o.vues.map((w) => (w.id === vue.id ? { ...w, ...v.local } : w)) })) })) } : d));
    },
    onSuccess: (r, v) => {
      relireBarre(); toast.success(v.message);
      if (v.ouvrir) onVue(v.ouvrir === "nouvelle" ? r.id : v.ouvrir === "meme" ? vue.id : null);
    },
    onError: (e) => { relireBarre(); toast.error(e?.message || "Twenty a refusé"); },
  });
  const modifie = filtres.length > 0 || !!tri;
  const etat = { colonnes: vue.colonnes, filtres: [...vue.filtres, ...filtres], tri: tri || vue.tri };
  // Un onglet de portefeuille (Mes agents, Agents de Nora… ; 27 nov. 2026) n'est pas une vue de Twenty : ni enregistré, ni
  // renommé, ni supprimé ; ses colonnes sont celles de « Tout ».
  const portefeuille = !!vue.klocka;
  const idColonnes = portefeuille ? objet.vues.find((x) => x.nom === "Tout" && !x.klocka)?.id || vue.id : vue.id;
  const ligne = (mot, faire, danger = false) => <button type="button" onClick={faire} className={`${ligneMenu} ${danger ? "hover:text-alerte" : ""}`} style={{ background: "transparent" }}>{mot}</button>;
  return (
    <>
      {ouvert && (
        <Flottant ancre={ancreDe} onFermer={() => setOuvert(null)} largeur={ouvert === "colonnes" ? 320 : 280}>
          {ouvert === "menu" && (
            <>
              {ligne(<span className="inline-flex items-center gap-2"><Columns3 className="h-3.5 w-3.5" />Colonnes</span>, () => setOuvert("colonnes"))}
              {modifie && !portefeuille && ligne(`Enregistrer dans « ${vue.nom} »`, () => agir.mutate({ methode: "PATCH", chemin: `/${vue.id}`, corps: { filtres: etat.filtres, tri: etat.tri }, message: "Vue enregistrée", ouvrir: "meme", local: { filtres: etat.filtres, tri: etat.tri } }))}
              {ligne("Enregistrer comme nouvelle vue", () => { setNom(""); setOuvert("nouvelle"); })}
              {vue.nom !== "Tout" && !portefeuille && ligne("Renommer la vue", () => { setNom(vue.nom); setOuvert("renommer"); })}
              {vue.nom !== "Tout" && !portefeuille && ligne("Supprimer la vue", () => { if (window.confirm(`Supprimer la vue « ${vue.nom} » pour toute l'équipe ?`)) agir.mutate({ methode: "DELETE", chemin: `/${vue.id}`, message: "Vue supprimée", ouvrir: "tout" }); }, true)}
              <p className="m-0 px-2.5 pb-1 pt-2 text-[12px] text-brume">Les vues sont partagées avec l'équipe, comme dans Twenty.</p>
            </>
          )}
          {ouvert === "colonnes" && <ReglageColonnes objet={objet} colonnes={vue.colonnes} onValider={(colonnes) => agir.mutate({ methode: "PATCH", chemin: `/${idColonnes}`, corps: { colonnes }, message: "Colonnes enregistrées", local: { colonnes } })} />}
          {(ouvert === "nouvelle" || ouvert === "renommer") && (
            <div className="p-1">
              <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom de la vue"
                onKeyDown={(e) => { if (e.key === "Enter" && nom.trim()) e.currentTarget.form?.requestSubmit?.(); }}
                className="h-9 w-full rounded-[10px] border border-bord-doux bg-surface px-3 text-[14px] text-encre outline-none max-md:text-[16px]" />
              <div className="flex justify-end pt-2">
                <button type="button" disabled={!nom.trim()} onClick={() => (ouvert === "nouvelle"
                  ? agir.mutate({ methode: "POST", chemin: "", corps: { nom, ...etat }, message: `Vue « ${nom.trim()} » créée`, ouvrir: "nouvelle" })
                  : agir.mutate({ methode: "PATCH", chemin: `/${vue.id}`, corps: { nom }, message: "Vue renommée", local: { nom: nom.trim() } }))}
                  className="h-8 rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe disabled:opacity-40">{ouvert === "nouvelle" ? "Créer" : "Renommer"}</button>
              </div>
            </div>
          )}
        </Flottant>
      )}
    </>
  );
}


// Les réglages d'une colonne (Jules, 6 nov. 2026 : « une petite roue, je clique dessus et je vois les paramètres ») :
// l'alignement et la largeur, gardés par personne dans ce navigateur ; Twenty n'est pas touché.
const ALIGNEMENTS = [["gauche", "Gauche"], ["centre", "Centre"], ["droite", "Droite"]];
const CLASSES_ALIGNEMENT = { gauche: "justify-start text-left", centre: "justify-center text-center", droite: "justify-end text-right" };
const LARGEUR_MIN = 70;

/** L'en-tête d'une colonne : un clic trie ; la roue au survol ouvre ses réglages ; le bord droit se glisse pour la largeur. */
function EnTeteColonne({ c, tri, reglage, onTri, onReglage, alignementDefaut, premiere = false, onDeplacer = null, onRetirer = null }) {
  const [ouvert, setOuvert] = useState(false);
  const [renommer, setRenommer] = useState(null);
  const libelle = reglage.libelle || c.court || c.libelle;
  const roue = useRef(null);
  const cellule = useRef(null);
  const alignement = reglage.align || alignementDefaut;
  const glisser = (e) => {
    e.preventDefault(); e.stopPropagation();
    const depart = e.clientX;
    const largeurDepart = cellule.current.getBoundingClientRect().width;
    let largeur = largeurDepart;
    // Pendant le geste, seules les colonnes bougent (pas de rendu du tableau) ; la largeur s'enregistre au lâcher.
    const cols = document.querySelectorAll(`col[data-col="${CSS.escape(c.nom)}"]`);
    const bouger = (m) => { largeur = Math.max(LARGEUR_MIN, Math.round(largeurDepart + m.clientX - depart)); cols.forEach((x) => { x.style.width = `${largeur}px`; }); };
    const lacher = () => { window.removeEventListener("pointermove", bouger); window.removeEventListener("pointerup", lacher); document.body.style.cursor = ""; onReglage({ largeur }); };
    document.body.style.cursor = "col-resize";
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
  };
  return (
    <th ref={cellule} className={`group relative h-10 overflow-hidden whitespace-nowrap font-normal ${premiere ? "pl-2 pr-3" : "px-3"}`}>
      <div className={`flex items-center gap-1 ${CLASSES_ALIGNEMENT[alignement]}`}>
        <button type="button" onClick={() => onTri()} className="inline-flex min-w-0 items-center gap-1 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          <span className="truncate">{libelle}</span>
          {tri?.champ === c.nom && (tri.sens === "desc" ? <ArrowDown className="h-3 w-3 flex-none" /> : <ArrowUp className="h-3 w-3 flex-none" />)}
        </button>
        <button ref={roue} type="button" onClick={() => setOuvert(true)} aria-label={`Réglages de la colonne ${libelle}`} title="Réglages de la colonne"
          className={`absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-surface-pleine text-ardoise hover:text-encre group-hover:opacity-100 ${ouvert ? "opacity-100" : "opacity-0 focus:opacity-100"}`}>
          <Settings2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <span role="separator" aria-orientation="vertical" aria-label="Glisser pour changer la largeur" title="Glisser pour changer la largeur, double-clic pour la largeur automatique"
        onPointerDown={glisser} onDoubleClick={() => onReglage({ largeur: null })}
        className="absolute inset-y-0 right-0 w-1.5 cursor-col-resize touch-none hover:bg-menthe/60" />
      {ouvert && (
        <Flottant ancre={roue.current} onFermer={() => setOuvert(false)} largeur={240}>
          <p className="m-0 px-2.5 pb-1 pt-1.5 text-[12px] text-brume">Alignement</p>
          <div className="flex gap-1 px-1.5 pb-1.5">
            {ALIGNEMENTS.map(([cle, mot]) => (
              <button key={cle} type="button" onClick={() => onReglage({ align: cle === alignementDefaut ? null : cle })}
                className={`h-8 flex-1 rounded-[8px] text-[13px] ${alignement === cle ? "bg-menthe text-sur-menthe" : "text-encre hover:bg-relief"}`} style={alignement === cle ? undefined : { background: "transparent" }}>{mot}</button>
            ))}
          </div>
          <div className="my-1 border-t border-trait" />
          <button type="button" onClick={() => { setOuvert(false); onTri("asc"); }} className={ligneMenu} style={{ background: "transparent" }}><span className="inline-flex items-center gap-2"><ArrowUp className="h-3.5 w-3.5" />Trier croissant</span></button>
          <button type="button" onClick={() => { setOuvert(false); onTri("desc"); }} className={ligneMenu} style={{ background: "transparent" }}><span className="inline-flex items-center gap-2"><ArrowDown className="h-3.5 w-3.5" />Trier décroissant</span></button>
          {reglage.largeur && <button type="button" onClick={() => { setOuvert(false); onReglage({ largeur: null }); }} className={ligneMenu} style={{ background: "transparent" }}>Largeur automatique</button>}
          {/* Renommer, déplacer, retirer (24 nov. 2026, Jules : « on doit pouvoir supprimer, déplacer, modifier les
              colonnes »). Le nom affiché est le sien, dans ce navigateur (le champ de Twenty garde le sien) ; l'ordre et
              les colonnes montrées sont ceux de la vue, partagés avec l'équipe comme dans Twenty. */}
          <div className="my-1 border-t border-trait" />
          {renommer === null ? (
            <button type="button" onClick={() => setRenommer(libelle)} className={ligneMenu} style={{ background: "transparent" }}><span className="inline-flex items-center gap-2"><Pencil className="h-3.5 w-3.5" />Renommer</span></button>
          ) : (
            <div className="p-1">
              <input autoFocus value={renommer} onChange={(e) => setRenommer(e.target.value)} aria-label="Nom de la colonne"
                onKeyDown={(e) => { if (e.key === "Enter") { const n = renommer.trim(); onReglage({ libelle: n && n !== c.libelle ? n : null }); setRenommer(null); setOuvert(false); } if (e.key === "Escape") setRenommer(null); }}
                className="h-9 w-full rounded-[10px] border border-bord-doux bg-surface px-3 text-[14px] text-encre outline-none max-md:text-[16px]" />
              <p className="m-0 px-1 pt-1.5 text-[12px] text-brume">Entrée enregistre{reglage.libelle ? ` · vide pour revenir à « ${c.libelle} »` : ""}</p>
            </div>
          )}
          {onDeplacer && (
            <div className="flex gap-1 px-1.5 py-1">
              <button type="button" disabled={!onDeplacer.gauche} onClick={() => { setOuvert(false); onDeplacer(-1); }} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] text-[13px] text-encre hover:bg-relief disabled:opacity-35" style={{ background: "transparent" }}><ArrowLeft className="h-3.5 w-3.5" />À gauche</button>
              <button type="button" disabled={!onDeplacer.droite} onClick={() => { setOuvert(false); onDeplacer(1); }} className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] text-[13px] text-encre hover:bg-relief disabled:opacity-35" style={{ background: "transparent" }}>À droite<ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
          )}
          {onRetirer && <button type="button" onClick={() => { setOuvert(false); onRetirer(); }} className={`${ligneMenu} hover:text-alerte`} style={{ background: "transparent" }}><span className="inline-flex items-center gap-2"><EyeOff className="h-3.5 w-3.5" />Retirer la colonne</span></button>}
          <p className="m-0 px-2.5 pb-1 pt-2 text-[12px] text-brume">Glissez le bord droit de la colonne pour changer sa largeur.</p>
        </Flottant>
      )}
    </th>
  );
}

/** Le « + » au bout des en-têtes : remet une colonne retirée, ou en montre une nouvelle (24 nov. 2026, Jules). */
function AjoutColonne({ champs, onChoisir }) {
  const [ouvert, setOuvert] = useState(false);
  const ancre = useRef(null);
  return (
    <th className="h-10 p-0 align-middle">
      <button ref={ancre} type="button" onClick={() => setOuvert(true)} aria-label="Ajouter une colonne" title="Ajouter une colonne" className="mx-auto grid h-6 w-6 place-items-center rounded-[6px] text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}><Plus className="h-3.5 w-3.5" /></button>
      {ouvert && (
        <Flottant ancre={ancre.current} onFermer={() => setOuvert(false)} largeur={240}>
          <p className="m-0 px-2.5 pb-1 pt-1.5 text-[12px] text-brume">Ajouter une colonne</p>
          <div className="max-h-[320px] overflow-y-auto">
            {champs.map((c) => <button key={c.nom} type="button" onClick={() => { setOuvert(false); onChoisir(c); }} className={ligneMenu} style={{ background: "transparent" }}>{c.libelle}</button>)}
          </div>
        </Flottant>
      )}
    </th>
  );
}

/** La case à cocher d'une ligne, comme celle de Monday : un carré bordé aux coins doux, centré dans sa colonne. */
function Case({ cochee, onChange, label }) {
  return (
    <button type="button" role="checkbox" aria-checked={cochee} aria-label={label} onClick={onChange}
      className={`mx-auto grid h-[17px] w-[17px] place-items-center rounded-[6px] border transition-colors ${cochee ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif hover:border-craie"}`}
      style={cochee ? undefined : { background: "transparent" }}>
      {cochee && <Check className="h-3 w-3" strokeWidth={3} />}
    </button>
  );
}

/** Les lignes neuves déjà créées que la liste lue avant elles ne compte pas encore. */
const enPlus = (neuves, fiches) => neuves.filter((n) => n.id && !fiches.some((f) => f.id === n.id)).length;

/** Un groupe du tableau, comme ceux de Monday : ses fiches lues à part (50, puis « Voir plus »), son nom dans la couleur
 *  d'accent, un chevron qui le replie, un filet à gauche. Un groupe vide n'est pas dessiné. */
function GroupeCrm({ objet, vue, q, tri, filtres, libelle, ferme, onBasculer, rendre, depot = {}, surDepot = false, glisseEnCours = false, neuves = [] }) {
  const liste = useInfiniteQuery({
    queryKey: ["crm-page", objet.singulier, vue?.id, q, tri?.champ, tri?.sens, JSON.stringify(filtres)],
    initialPageParam: null,
    queryFn: ({ pageParam }) => req("GET", `${API}/${objet.singulier}?${new URLSearchParams({ q, ...(tri ? { tri: tri.champ, sens: tri.sens } : {}), filtres: JSON.stringify(filtres), ...(pageParam ? { apres: pageParam } : {}) })}`),
    getNextPageParam: (d) => d.suite || undefined,
    staleTime: 30_000,
    placeholderData: (avant) => avant,
  });
  const ancienne = useAncienne(liste.dataUpdatedAt);
  const fiches = liste.data?.pages.flatMap((p) => p.fiches) || [];
  const liens = useMemo(() => {
    const out = {};
    for (const p of liste.data?.pages || []) for (const [k, v] of Object.entries(p.liens || {})) out[k] = { ...(out[k] || {}), ...v };
    return out;
  }, [liste.data]);
  // Un groupe vide se dessine pendant qu'on glisse une ligne : on peut y lâcher la première.
  // Un groupe dit une étape : une liste ancienne attend sa relecture pour s'y ranger.
  if (liste.isLoading || ancienne || liste.isError || (!fiches.length && !glisseEnCours && !neuves.length)) return null;
  const total = (liste.data.pages[0]?.total ?? fiches.length) + enPlus(neuves, fiches);
  return (
    <section {...depot} className={`mt-8 rounded-[16px] transition-shadow first:mt-4 ${surDepot ? "ring-2 ring-inset ring-menthe" : ""}`}>
      <button type="button" onClick={onBasculer} className="k-section-titre mb-2.5 inline-flex items-center gap-2" style={{ background: "transparent" }}>
        {ferme ? <ChevronRight className="h-4 w-4 text-ardoise" /> : <ChevronDown className="h-4 w-4 text-ardoise" />}{libelle}<span className="font-sans text-[13px] font-normal tracking-normal tabular-nums text-ardoise">{total}</span>
      </button>
      {!ferme && !fiches.length && !neuves.length && <div className="grid h-[52px] place-items-center rounded-[12px] border border-dashed border-trait text-[13.5px] text-ardoise">Lâcher ici</div>}
      {!ferme && (fiches.length > 0 || neuves.length > 0) && <div className="k-tableau-crm">{rendre(fiches, liens)}</div>}
      {!ferme && liste.hasNextPage && (
        <div className="flex justify-center pt-3">
          <button type="button" onClick={() => liste.fetchNextPage()} disabled={liste.isFetchingNextPage} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>
            {liste.isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Voir plus
          </button>
        </div>
      )}
    </section>
  );
}

export default function CrmTwenty() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const moi = useUser();
  // La dernière barre reçue s'affiche tout de suite et le tableau part aussitôt ; elle se relit derrière (src/lib/crm-barre.js).
  const barre = useQuery({ queryKey: cleBarreCrm(), queryFn: lireBarreCrm, staleTime: 120_000, retry: false, initialData: () => barreGardee(moi?.email), initialDataUpdatedAt: 0 });
  useEffect(() => {
    if (barre.isError) garderBarre(moi?.email, null);
    else if (barre.data && !barre.isPlaceholderData) garderBarre(moi?.email, barre.data);
  }, [barre.data, barre.isError, barre.isPlaceholderData, moi?.email]);
  // Sans la liste du serveur (une ancienne réponse gardée), les membres de Twenty : le choix n'est jamais vide.
  const spoc = barre.data?.spoc?.length ? barre.data.spoc : (barre.data?.membres || []).map((m) => ({ nom: m.nom.replace(/\s+/g, " "), valeur: m.nom, membre: m.id }));
  // Un admin garde les pages de Klocka dans la vue mandataire, où l'espace Klocka lui reste ouvert (6 nov. 2026).
  const equipe = moi?.role === "admin";
  // Les étoiles des agents préférés de l'équipe (20 nov. 2026) : l'équipe seule les lit.
  const etoilesLues = useEtoiles({ enabled: equipe });
  const etoilesAgents = equipe ? etoilesLues.data?.agents || null : null;
  // Dans l'ordre que la personne a choisi en glissant les pages : le CRM ouvre sur la première de son panneau.
  const objets = useMemo(() => (barre.data?.dossiers || []).filter((d) => !d.ferme).flatMap((d) => {
    const rang = new Map((barre.data.ordre?.[d.nom || "Autres"] || []).map((x, i) => [x, i]));
    return d.objets.filter((o) => !o.ferme).map((o, i) => [o, rang.has(o.singulier) ? rang.get(o.singulier) : rang.size + i]).sort((x, y) => x[1] - y[1]).map(([o]) => o);
  }), [barre.data]);
  const objet = objets.find((o) => o.singulier === params.get("t")) || objets[0] || null;
  // L'onglet d'arrivée : « Mes agents » quand il y en a un (`defaut`, 27 nov. 2026), sinon le premier.
  const vueDefaut = objet?.vues.find((v) => v.defaut) || objet?.vues[0] || null;
  const vue = objet?.vues.find((v) => v.id === params.get("v")) || vueDefaut;
  const ficheId = params.get("f");
  const ficheObjet = objets.find((o) => o.singulier === params.get("ft")) || objet;
  const { prefs, changer: changerPrefs } = usePersonnalisation();
  const clair = themeEffectif(prefs) === CLAIR;
  const [recherche, setRecherche] = useState("");
  const [q, setQ] = useState("");
  const [tri, setTri] = useState(null);
  const [filtres, setFiltres] = useState([]);
  const [choisies, setChoisies] = useState([]);
  const [ajoutFiltre, setAjoutFiltre] = useState(false);
  const [deplacer, setDeplacer] = useState(false);
  const [modifierLot, setModifierLot] = useState(null);
  const boutonModifier = useRef(null);
  const [envoi, setEnvoi] = useState(null);
  // La fiche de Klocka ouverte depuis une ligne (`{ type, id, singulier, twenty }`), et un appel client lancé depuis elle.
  const [klocka, setKlocka] = useState(null);
  const [appel, setAppel] = useState(null);
  // Importer le transcript d'un appel sur un client (12 déc. 2026, Jules ; components/crm/ImporterTranscript.jsx).
  const [importer, setImporter] = useState(false);
  // Le panneau de l'espace de travail : l'espace choisi, le panneau replié ou non (gardés dans le navigateur).
  const lireLocal = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
  const ecrireLocal = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* sans stockage */ } };
  const [espaceChoisi, setEspaceChoisi] = useState(() => lireLocal(`crm-espace-${ESPACE() || "equipe"}`, null));
  const [panneauReplie, setPanneauReplie] = useState(() => lireLocal("crm-panneau-replie", false));
  const [dessinAgents, setDessinAgents] = useState(() => lireLocal("crm-agents-dessin", "tableau"));
  const choisirDessinAgents = (d) => { setDessinAgents(d); ecrireLocal("crm-agents-dessin", d); };
  const [choixEspace, setChoixEspace] = useState(false);
  const [parametres, setParametres] = useState(false);
  const [glisse, setGlisse] = useState(null);
  // Une ligne glissée (30 nov. 2026, Jules : « déplacer une ligne en drag and drop vers un autre tableau ») : lâchée sur une
  // page de la barre, elle change de tableau (« Déplacer vers ») ; sur un autre groupe, elle change de groupe.
  const [ficheGlissee, setFicheGlissee] = useState(null);
  const [surDepot, setSurDepot] = useState(null);
  const apresGlisse = useRef(false);
  // Le glisser se fait à la souris (pointeur), pas par le glisser-déposer du navigateur, qui ne prend pas un bouton
  // partout (Firefox) : au-delà de 4 px, la page suit ; relâchée sur une autre, elle se pose avant ou après elle.
  const commencerGlisse = (e, esp, de) => {
    if (e.button !== 0 || e.pointerType !== "mouse" || !esp || esp.objets.find((x) => x.singulier === de)?.local) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let etat = null;
    const bouger = (m) => {
      if (!etat && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      m.preventDefault();
      const el = document.elementFromPoint(m.clientX, m.clientY)?.closest?.("[data-page]:not([data-fixe])");
      const sur = el?.dataset.page || null;
      const apres = el ? m.clientY > el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 : false;
      if (!etat || etat.sur !== sur || etat.apres !== apres) { etat = { de, sur, apres }; setGlisse(etat); }
    };
    const lacher = () => {
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", lacher);
      window.removeEventListener("pointercancel", lacher);
      if (!etat) return;
      apresGlisse.current = true;
      setTimeout(() => { apresGlisse.current = false; }, 0);
      if (etat.sur && etat.sur !== de) rangerPage(esp, de, esp.objets.filter((x) => !x.local).findIndex((x) => x.singulier === etat.sur), etat.apres);
      setGlisse(null);
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
    window.addEventListener("pointercancel", lacher);
  };
  const ordrePages = useMutation({
    mutationFn: (corps) => req("PUT", "/api/crm/ecran-ordre", { body: corps }),
    onError: () => { toast("L'ordre des pages n'a pas été gardé."); queryClient.invalidateQueries({ queryKey: ["crm-barre", ESPACE()] }); },
  });
  // Une page glissée sur une autre se pose avant ou après elle ; l'ordre est gardé pour la personne, à l'écran tout de suite.
  const rangerPage = (esp, de, vers, apres) => {
    if (!esp) return;
    const rangees = esp.objets.filter((o) => !o.local);
    const pages = rangees.map((o) => o.singulier);
    const depuis = pages.indexOf(de);
    if (depuis < 0) return;
    pages.splice(depuis, 1);
    let ici = vers + (apres ? 1 : 0);
    if (depuis < ici) ici -= 1;
    pages.splice(ici, 0, de);
    if (pages.every((p, k) => p === rangees[k].singulier)) return;
    queryClient.setQueryData(["crm-barre", ESPACE()], (d) => (d ? { ...d, ordre: { ...(d.ordre || {}), [esp.nom]: pages } } : d));
    ordrePages.mutate({ espace: esp.nom, pages });
  };
  const [grouper, setGrouper] = useState(false);
  const [groupesFermes, setGroupesFermes] = useState([]);
  const [groupes, setGroupes] = useState(() => lireLocal("crm-groupes", {}));
  const [reglagesColonnes, setReglagesColonnes] = useState(() => lireLocal("crm-colonnes", {}));
  const boutonEspace = useRef(null);
  const boutonGrouper = useRef(null);
  const boutonNouveau = useRef(null);
  const [menuNouveau, setMenuNouveau] = useState(false);
  const [reglerVue, setReglerVue] = useState(false);
  const boutonVue = useRef(null);
  const [choixVue, setChoixVue] = useState(false);
  const [defile, setDefile] = useState(false);
  const boutonFiltre = useRef(null);
  const boutonDeplacer = useRef(null);
  useEffect(() => { const t = setTimeout(() => setQ(recherche), 300); return () => clearTimeout(t); }, [recherche]);
  // Le fond, le halo et la barre du reste de la plateforme (7 déc. 2026, Jules) : plus de cadre neutre au CRM. La page porte
  // elle-même la photo du profil ; celle du coin de l'écran s'efface (k-avatar-page).
  useEffect(() => {
    document.documentElement.classList.add("k-page-crm", "k-avatar-page");
    return () => document.documentElement.classList.remove("k-page-crm", "k-avatar-page");
  }, []);
  useEffect(() => { setRecherche(""); setQ(""); setTri(null); setFiltres([]); setChoisies([]); }, [objet?.singulier, vue?.id]);

  const aller = (patch) => setParams((p) => { const n = new URLSearchParams(p); Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); return n; });
  const ouvrir = (singulier, id) => aller(singulier === objet?.singulier ? { f: id, ft: null } : { f: id, ft: singulier });
  // Un agent ou un client : sa fiche (résumé, dossiers, historique, notes, photo), à droite de la page (22 nov. 2026,
  // Jules : « lorsqu'on clique sur un nom dans agent immobilier ou autres, on doit voir à droite la fiche de l'agent »).
  // Celle de Klocka quand il y en a une (agent de la Prospection, client de l'équipe), sinon celle de sa ligne du CRM.
  // Les autres tableaux gardent leur fiche du CRM, déjà à droite.
  // Le tableau Agences aussi (28 nov. 2026, Jules : « toutes les agences et agents ont la même carte ») : une agence ou un
  // mandataire ouvre la fiche commune (coordonnées, collaborateurs, résumé, historique) ; le genre lu sur la ligne la
  // nomme quand Klocka ne connaît pas encore l'agence.
  const ouvrirLigne = async (page, id, nom = null, ligne = null) => {
    const singulier = vrai(page);
    if (!equipe || !(AVEC_FICHE_KLOCKA.has(singulier) || singulier === "agence")) { ouvrir(page, id); return; }
    let cle = `twenty:${singulier}:${id}`;
    try {
      const r = await queryClient.fetchQuery({ queryKey: ["crm-klocka", singulier, id], queryFn: () => req("GET", `/api/crm/klocka/${singulier}/${id}`), staleTime: 5 * 60_000 });
      if (r?.fiche?.type && r.fiche.id) cle = `${r.fiche.type}:${r.fiche.id}`;
    } catch { /* la fiche de sa ligne du CRM */ }
    // Un agent s'ouvre sur son Résumé, comme dans Mes agents du Dashboard (19 déc. 2026, Jules : « une seule fiche pour tout »).
    ouvrirFiche(cle, { nom, ...(singulier === "agentImmobilier" ? { onglet: "resume" } : {}), crm: { objet: singulier, id, ...(singulier === "agence" ? { genre: ligne?.genre === "MANDATAIRE" ? "agent" : "agence" } : {}) } });
  };
  const versCrm = () => { const k = klocka; setKlocka(null); if (k) aller({ t: k.singulier, v: null, f: k.twenty, ft: null }); };
  const kanban = vue?.kanban || null;
  const tousFiltres = useMemo(() => [...(vue?.filtres || []), ...filtres], [vue, filtres]);
  const triVu = tri || vue?.tri;
  const liste = useInfiniteQuery({
    queryKey: ["crm-page", objet?.singulier, vue?.id, q, triVu?.champ, triVu?.sens, JSON.stringify(tousFiltres)],
    enabled: !!objet && !objet.local,
    initialPageParam: null,
    queryFn: ({ pageParam }) => req("GET", `${API}/${objet.singulier}?${new URLSearchParams({ q, ...(triVu ? { tri: triVu.champ, sens: triVu.sens } : {}), filtres: JSON.stringify(tousFiltres), ...(pageParam ? { apres: pageParam } : {}) })}`),
    getNextPageParam: (d) => d.suite || undefined,
    // Twenty répond en une demi-seconde à une seconde (8 nov. 2026, Jules : « le crm lag ») : une page vue il y a moins
    // de 30 s ne se relit pas, et pendant une recherche, un tri ou un filtre, le tableau du même onglet reste à l'écran.
    staleTime: 30_000,
    placeholderData: (avant, requete) => (requete?.queryKey[1] === objet?.singulier && requete?.queryKey[2] === vue?.id ? avant : undefined),
  });
  // 50 fiches, puis « Voir plus » charge les 50 suivantes (6 nov. 2026, Jules : « dans les tableaux mets 50 maximum »).
  // Le Kanban seul les charge toutes d'elles-mêmes (jusqu'à 750) : ses colonnes n'ont pas de « Voir plus ».
  const pagesChargees = liste.data?.pages.length || 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = liste;
  useEffect(() => { if (kanban && hasNextPage && !isFetchingNextPage && pagesChargees < 15) fetchNextPage(); }, [kanban, hasNextPage, isFetchingNextPage, pagesChargees, fetchNextPage]);
  const fiches = liste.data?.pages.flatMap((p) => p.fiches) || [];
  const liens = useMemo(() => {
    const out = {};
    for (const p of liste.data?.pages || []) for (const [k, v] of Object.entries(p.liens || {})) out[k] = { ...(out[k] || {}), ...v };
    return out;
  }, [liste.data]);
  const total = liste.data?.pages[0]?.total;
  const ancienne = useAncienne(liste.dataUpdatedAt);
  usePageUtilisable(!!liste.data && !(ancienne && kanban));
  // Les colonnes masquées pour tout le monde dans les Paramètres (15 déc. 2026) s'ajoutent à celles du code.
  const masqueesTableau = new Set(objet ? [...(COLONNES_CACHEES[objet.singulier] || []), ...(barre.data?.colonnes_masquees?.[objet.singulier] || [])].filter((n) => n !== objet.principal) : []);
  const colonnesVue = (vue?.colonnes || []).filter((n) => !masqueesTableau.has(n)).map((n) => objet.champs.find((c) => c.nom === n)).filter(Boolean);
  const plein = objet?.niveau === "plein";
  const relire = () => queryClient.invalidateQueries({ queryKey: ["crm-page", objet?.singulier] });
  const ajouter = useMutation({
    // Groupé : la fiche naît dans le premier groupe, comme un élément neuf de Monday ; sans groupe, elle ne se verrait pas.
    mutationFn: () => req("POST", `${API}/${objet.singulier}`, { body: { nom: "", valeurs: (() => { const g = champGroupe || (sansGroupes ? champsGroupe.find((c) => c.nom === "groupe") : null); return g?.options?.[0] ? { [g.nom]: g.options[0].valeur } : {}; })() } }),
    onSuccess: (r) => { relire(); aller({ f: r.fiche.id, ft: null }); },
    onError: (e) => toast.error(e?.message || "Création refusée"),
  });
  // Une colonne masquée (ou remontrée) pour tout le monde, depuis les Paramètres : à l'écran tout de suite, puis gardée.
  const masquer = useMutation({
    mutationFn: (corps) => base44.request("POST", "/api/crm/ecran-colonnes", { body: corps }),
    onMutate: ({ tableau, colonne, masquee }) => queryClient.setQueryData(cleBarreCrm(), (d) => {
      if (!d) return d;
      const liste = new Set(d.colonnes_masquees?.[tableau] || []);
      if (masquee) liste.add(colonne); else liste.delete(colonne);
      return { ...d, colonnes_masquees: { ...(d.colonnes_masquees || {}), [tableau]: [...liste] } };
    }),
    onSuccess: (r) => queryClient.setQueryData(cleBarreCrm(), (d) => (d ? { ...d, colonnes_masquees: r.colonnes_masquees } : d)),
    onError: (e) => { toast.error(e?.message || "Colonne non enregistrée"); queryClient.invalidateQueries({ queryKey: ["crm-barre"] }); },
  });
  // L'ordre et les colonnes de la vue, changés depuis l'en-tête : à l'écran tout de suite, puis dans Twenty.
  const poserColonnes = useMutation({
    mutationFn: (cols) => req("PATCH", `${API}/${objet.singulier}/vues/${vue.id}`, { body: { colonnes: cols } }),
    onMutate: (cols) => queryClient.setQueryData(["crm-barre", ESPACE()], (d) => (d ? { ...d, dossiers: d.dossiers.map((x) => ({ ...x, objets: x.objets.map((o) => (o.singulier !== objet.singulier ? o : { ...o, vues: o.vues.map((w) => (w.id === vue.id ? { ...w, colonnes: cols } : w)) })) })) } : d)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["crm-barre"] }),
    onError: (e) => toast.error(e?.message || "Twenty a refusé le changement de colonnes"),
  });
  const [nomEnCours, setNomEnCours] = useState(null);
  // Les lignes neuves (7 déc. 2026, Jules : « un plus sous chaque tableau ; on remplit les cases dans la ligne, pas de page à
  // droite ») : la ligne vide n'existe qu'à l'écran ; la première case remplie crée la fiche, les suivantes la complètent, dans
  // l'ordre (une file par ligne). Elle reste en bas de son tableau tant qu'on ne change ni de page, ni de tri, ni de filtre.
  const [neuves, setNeuves] = useState([]);
  const neuvesVues = useRef([]);
  neuvesVues.current = neuves;
  const files = useRef(new Map());
  const oublier = (ids) => setNeuves((t) => t.filter((n) => !ids.includes(n.id)));
  useEffect(() => { setNeuves([]); setNomEnCours(null); }, [objet?.singulier, vue?.id, q, tri, filtres]);
  const poserFiche = (singulier, id, r) => {
    queryClient.setQueriesData({ queryKey: ["crm-page", singulier] }, (d) => (d ? {
      ...d,
      pages: d.pages.map((p) => ({ ...p, liens: Object.fromEntries([...new Set([...Object.keys(p.liens || {}), ...Object.keys(r.liens || {})])].map((k) => [k, { ...(p.liens?.[k] || {}), ...(r.liens?.[k] || {}) }])), fiches: p.fiches.map((f) => (f.id === id ? { ...r.fiche, photo_klocka: f.photo_klocka } : f)) })),
    } : d));
    queryClient.invalidateQueries({ queryKey: ["crm-fiche", singulier, id] });
  };
  const ecrireNeuve = ({ cle, depart }, champ, valeur) => {
    const { singulier, principal, champs } = objet;
    const vu = provisoire(champs.find((c) => c.nom === champ), valeur);
    const changer = (faire) => setNeuves((t) => t.map((n) => (n.cle === cle ? faire(n) : n)));
    const jeton = {};
    changer((n) => ({ ...n, touchee: true, attente: { ...n.attente, [champ]: { vu, jeton } } }));
    const sansAttente = (n) => (n.attente[champ]?.jeton === jeton ? Object.fromEntries(Object.entries(n.attente).filter(([k]) => k !== champ)) : n.attente);
    files.current.set(cle, (files.current.get(cle) || Promise.resolve(null)).then(async (id) => {
      try {
        const r = id ? await req("PATCH", `${API}/${singulier}/${id}`, { body: { champ, valeur } })
          : await req("POST", `${API}/${singulier}`, { body: { nom: champ === principal ? valeur : "", valeurs: champ === principal ? depart : { ...depart, [champ]: valeur } } });
        changer((n) => ({ ...n, id: r.fiche.id, fiche: r.fiche, liens: { ...n.liens, ...(r.liens || {}) }, attente: sansAttente(n) }));
        if (id) poserFiche(singulier, id, r);
        // La liste se relira au prochain changement de vue ; tout de suite si la ligne n'est déjà plus à l'écran.
        queryClient.invalidateQueries({ queryKey: ["crm-page", singulier], refetchType: neuvesVues.current.some((n) => n.cle === cle) ? "none" : "active" });
        return r.fiche.id;
      } catch (e) {
        toast.error(e?.message || (id ? "Twenty a refusé la modification" : "Création refusée"));
        // La raison reste sur la ligne : le pilote la dit au lieu d'attendre une fiche qui ne viendra pas (9 déc. 2026).
        changer((n) => ({ ...n, touchee: !!id, attente: sansAttente(n), erreur: id ? n.erreur : e?.message || "Création refusée" }));
        return id;
      }
    }));
  };
  // La case vide suivante de la ligne neuve s'ouvre d'elle-même.
  const caseSuivante = (cle, depuis) => setTimeout(() => {
    const suivante = [...document.querySelectorAll(`[data-neuve="${cle}"] [data-remplir]`)].find((x) => Number(x.dataset.remplir) > depuis && x.dataset.vide === "1" && x.querySelector("[role=button]"));
    if (!suivante) return;
    suivante.scrollIntoView({ block: "nearest", inline: "nearest" });
    suivante.querySelector("[role=button]").click();
  }, 0);
  const changerCase = useMutation({
    mutationFn: ({ id, champ, valeur }) => req("PATCH", `${API}/${objet.singulier}/${id}`, { body: { champ, valeur } }),
    onSuccess: (r, { id }) => poserFiche(objet.singulier, id, r),
    onError: (e) => toast.error(e?.message || "Twenty a refusé la modification"),
  });
  const enLot = useMutation({
    mutationFn: (corps) => req("POST", `${API}/${objet.singulier}/lot`, { body: { ...corps, ids: choisies } }),
    onSuccess: (r, corps) => {
      relire(); oublier(choisies); setChoisies([]);
      const n = r.faites;
      if (corps.action === "modifier") { toast.success(`${n} fiche${n > 1 ? "s" : ""} modifiée${n > 1 ? "s" : ""}`); return; }
      toast.success(corps.action === "dupliquer" ? `${n} fiche${n > 1 ? "s" : ""} dupliquée${n > 1 ? "s" : ""}` : `${n} fiche${n > 1 ? "s" : ""} déplacée${n > 1 ? "s" : ""}${r.erreurs?.length ? `, ${r.erreurs.length} en erreur` : ""}`);
    },
    onError: (e) => toast.error(e?.message || "Action refusée"),
  });
  const deposer = useMutation({
    mutationFn: ({ ids, corps }) => req("POST", `${API}/${objet.singulier}/lot`, { body: { ...corps, ids } }),
    onSuccess: (r, { ids, vers }) => {
      queryClient.invalidateQueries({ queryKey: ["crm-page"] });
      setChoisies((t) => t.filter((x) => !ids.includes(x))); oublier(ids);
      const n = r.faites;
      toast.success(`${n} fiche${n > 1 ? "s" : ""} ${n > 1 ? "passées" : "passée"} dans ${vers}${r.erreurs?.length ? `, ${r.erreurs.length} en erreur` : ""}`);
    },
    onError: (e) => toast.error(e?.message || "Déplacement refusé"),
  });
  const supprimer = useSupprimer(objet, () => { oublier(choisies); setChoisies([]); });
  // Envoyer dans Mes agents depuis la Prospection (2 déc. 2026, Jules : « on doit pouvoir facilement depuis l'onglet
  // prospection envoyer dans Mes agents »), avec « Annuler » comme pour une suppression.
  const versMesAgents = useMutation({
    mutationFn: (ids) => req("POST", `${API}/${objet.singulier}/lot`, { body: { action: "versMesAgents", ids } }).then(() => ids),
    onSuccess: (ids) => {
      queryClient.invalidateQueries({ queryKey: ["crm-page"] }); oublier(ids); setChoisies([]);
      toast.success(ids.length > 1 ? `${ids.length} agents envoyés dans Mes agents` : "Agent envoyé dans Mes agents", {
        action: { mot: "Annuler", faire: () => req("POST", `${API}/${objet.singulier}/lot`, { body: { action: "versProspection", ids } }).then(() => queryClient.invalidateQueries({ queryKey: ["crm-page"] })).catch((e) => toast.error(e?.message || "Retour impossible")) },
      });
    },
    onError: (e) => toast.error(e?.message || "Envoi refusé"),
  });
  const toutes = fiches.length > 0 && fiches.every((f) => choisies.includes(f.id));
  const nomDeFiche = (f) => affiche(objet.champs.find((x) => x.nom === objet.principal) || SANS_NOM, f[objet.principal]);

  if (barre.isLoading) return <Chargement taille="grand" />;
  if (barre.isError) return <p className="px-6 py-24 text-center text-[14px] text-ardoise">{barre.error?.message || "Twenty CRM ne répond pas."}</p>;

  // L'espace de travail montré dans le panneau : celui choisi, sinon celui de la page ouverte, sinon le premier ouvert.
  // Les pages hors dossier de Twenty (Propriétés, Déplacements, Modèles…) se rangent dans « Autres ».
  const horsDossier = barre.data.dossiers.find((d) => !d.nom);
  const espaces = barre.data.dossiers.filter((d) => d.nom).map((d) => (d.nom === "Autres" && horsDossier && !d.ferme && !horsDossier.ferme ? { ...d, objets: [...d.objets, ...horsDossier.objets] } : { ...d }));
  if (horsDossier && !horsDossier.ferme && !espaces.some((d) => d.nom === "Autres")) espaces.push({ ...horsDossier, nom: "Autres" });
  // L'ordre des pages que la personne a choisi en les glissant (6 nov. 2026) ; les autres gardent l'ordre de Twenty.
  for (const d of espaces) {
    const rang = new Map((barre.data.ordre?.[d.nom] || []).map((s, i) => [s, i]));
    if (rang.size) d.objets = d.objets.map((o, i) => [o, rang.has(o.singulier) ? rang.get(o.singulier) : rang.size + i]).sort((x, y) => x[1] - y[1]).map(([o]) => o);
  }
  const espaceDeLaPage = espaces.find((d) => !d.ferme && d.objets.some((o) => o.singulier === objet?.singulier && !o.ferme));
  const espace = (espaceChoisi && espaces.find((d) => d.nom === espaceChoisi && !d.ferme && d.objets.some((o) => o.singulier === objet?.singulier))) || espaceDeLaPage || espaces.find((d) => !d.ferme) || null;
  const choisirEspace = (d) => {
    setChoixEspace(false);
    if (d.ferme) { toast(d.raison); return; }
    setEspaceChoisi(d.nom); ecrireLocal(`crm-espace-${ESPACE() || "equipe"}`, d.nom);
    const premiere = d.objets.find((o) => !o.ferme);
    if (premiere) aller({ t: premiere.singulier, v: null, f: null, ft: null });
  };
  const replier = (v) => { setPanneauReplie(v); ecrireLocal("crm-panneau-replie", v); };
  const champPersonne = objet?.champs.find((c) => c.personnes) || null;
  const champsGroupe = objet?.champs.filter((c) => c.type === "SELECT") || [];
  // Grouper par (comme les groupes de Monday) : le champ « Groupe » par défaut quand le tableau en a un.
  // Les agents, une seule liste (7 déc. 2026, Jules : « enlève Groupé par Statut ») : ni bouton ni groupes, quel que soit le
  // choix gardé dans le navigateur ; un agent sans groupe s'y voit aussi.
  const sansGroupes = vrai(objet?.singulier || "") === "agentImmobilier";
  const groupe = objet && !sansGroupes ? (groupes[objet.singulier] !== undefined ? groupes[objet.singulier] : champsGroupe.find((c) => c.nom === "groupe")?.nom || null) : null;
  const champGroupe = champsGroupe.find((c) => c.nom === groupe) || null;
  // Le champ du groupement ne se répète pas en colonne : chaque groupe le dit déjà. Le SPOC prend sa place, juste après
  // le nom, avec les têtes des gens (5 nov. 2026, Jules : « à la place de groupe, on doit avoir SPOC »).
  // Le mail se lit sous le nom, pas dans sa colonne (7 déc. 2026, Jules, sa maquette) ; retiré de la vue, il disparaît aussi.
  const champMail = colonnesVue.slice(1).find(estMail) || null;
  const personnes = !!objet?.champs.some((c) => estMail(c) || c.type === "PHONES");
  const colonnes = (() => {
    const restent = colonnesVue.filter((c) => c.nom !== champGroupe?.nom && !(sansGroupes && c.nom === "groupe") && c !== champMail && (!sansGroupes || c.personnes || ESSENTIELS_AGENTS.includes(c.nom)))
      .sort((a, b) => (sansGroupes ? ESSENTIELS_AGENTS.indexOf(a.nom) - ESSENTIELS_AGENTS.indexOf(b.nom) : 0)).map((c) => ({ ...c, court: LIBELLES[vrai(objet.singulier)]?.[c.nom] || (c.personnes ? "Suivi" : null) }));
    const spoc = restent.find((c, i) => i > 0 && c.personnes) || (champPersonne && !restent.some((c) => c.nom === champPersonne.nom) ? { ...champPersonne, court: "Suivi" } : null);
    if (!spoc || !restent.length) return restent;
    return [restent[0], spoc, ...restent.slice(1).filter((c) => c.nom !== spoc.nom)];
  })();
  // Des vues qui ne font que choisir un groupe (Clients signés, en cours…) répètent les groupes du tableau : le choix de la
  // vue ne se montre pas, sauf si l'on est arrivé sur l'une d'elles.
  const vuesRepetees = !!champGroupe && (objet?.vues || []).every((v) => v === vueDefaut || (!v.kanban && v.filtres?.length === 1 && v.filtres[0].champ === champGroupe.nom));
  const montrerVues = (objet?.vues.length || 0) > 1 && (!vuesRepetees || vue !== vueDefaut);
  const nomDeVue = (v) => `${v.nom === "Tout" ? (objet.vues.some((x) => x.klocka) ? "Tout" : "Tableau principal") : v.nom}${v.kanban ? " · Kanban" : ""}`;
  const choisirGroupe = (nom) => { setGrouper(false); setNeuves([]); const n = { ...groupes, [objet.singulier]: nom }; setGroupes(n); ecrireLocal("crm-groupes", n); };
  // Plus de bloc « Sans groupe » (9 nov. 2026, Jules) : une fiche sans groupe se voit par Grouper > Aucun groupe.
  const groupesDuTableau = !champGroupe ? []
    : champGroupe.options.map((o) => ({ cle: o.valeur, libelle: o.libelle, filtre: { champ: champGroupe.nom, op: "est", valeur: o.valeur } }));
  // Glisser une ligne : vers une page de la barre (un autre tableau) ou vers un autre groupe. Les lignes cochées partent
  // ensemble quand on glisse l'une d'elles. Rien ne se glisse depuis un champ en cours de saisie.
  const peutGlisser = plein && !objet?.local && (objet.deplacer.some((x) => x.singulier) || !!champGroupe);
  const commencerGlisseFiche = (e, f) => {
    const ids = choisies.includes(f.id) ? choisies : [f.id];
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", nomDeFiche(f) || "Sans nom");
    const fantome = document.createElement("div");
    fantome.className = "k-verre fixed left-[-9999px] top-0 rounded-full px-3 py-1.5 text-[13.5px] text-encre";
    fantome.textContent = ids.length > 1 ? `${ids.length} fiches` : nomDeFiche(f) || "Sans nom";
    document.body.appendChild(fantome);
    e.dataTransfer.setDragImage(fantome, 14, 14);
    setTimeout(() => fantome.remove(), 0);
    setFicheGlissee({ de: objet.singulier, ids, groupe: champGroupe ? f[champGroupe.nom] ?? null : undefined });
  };
  const finirGlisseFiche = () => { setFicheGlissee(null); setSurDepot(null); };
  /** Les gestes d'une zone où l'on lâche une ligne ; rien quand rien n'est glissé ou que la zone refuse. */
  const zoneDepot = (cle, accepte, deposerIci) => (ficheGlissee && accepte ? {
    onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (surDepot !== cle) setSurDepot(cle); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSurDepot((x) => (x === cle ? null : x)); },
    onDrop: (e) => { e.preventDefault(); const g = ficheGlissee; finirGlisseFiche(); deposerIci(g); },
  } : {});
  const outil = "inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-ctl px-[13px] text-[14px] text-encre transition-colors hover:bg-seg-on [&>svg]:text-ardoise";

  /** Le tableau d'un groupe : cases à traits pleins, comme Monday ; la première colonne ouvre la fiche. */
  // Les réglages des colonnes de ce tableau (alignement, largeur) ; une colonne sans largeur partage la place qui reste.
  const reglagesTableau = reglagesColonnes[objet?.singulier] || {};
  const reglageDe = (c) => reglagesTableau[c.nom] || {};
  // Les agents tiennent dans la page (19 déc. 2026) : le nom et le suivi ont leur largeur, les autres colonnes partagent le reste.
  const largeurAgent = (c, i) => (i === 0 ? 240 : c.personnes ? 64 : { fichesRecues: 90, telephone: 150, ville: 110 }[c.nom] || null);
  const largeurDe = (c, i) => reglageDe(c).largeur || (sansGroupes ? largeurAgent(c, i) : largeurDefaut(c, i === 0));
  const alignementDefaut = (c) => (aDroite(c) ? "droite" : c.personnes ? "centre" : "gauche");
  const regler = (c, change) => {
    const r = { ...reglageDe(c), ...change };
    for (const k of Object.keys(r)) if (r[k] == null) delete r[k];
    const tableauNouveau = { ...reglagesTableau, [c.nom]: r };
    if (!Object.keys(r).length) delete tableauNouveau[c.nom];
    const n = { ...reglagesColonnes, [objet.singulier]: tableauNouveau };
    setReglagesColonnes(n); ecrireLocal("crm-colonnes", n);
  };
  const deplacerColonne = (c, sens) => {
    const voisine = colonnes[colonnes.indexOf(c) + sens];
    if (!vue || !voisine || colonnes.indexOf(voisine) === 0) return;
    const cols = (vue.colonnes || []).filter((n) => n !== c.nom);
    const j = cols.indexOf(voisine.nom);
    if (j < 0) return;
    cols.splice(sens > 0 ? j + 1 : j, 0, c.nom);
    poserColonnes.mutate(cols);
  };
  const retirerColonne = (c) => vue && poserColonnes.mutate((vue.colonnes || []).filter((n) => n !== c.nom));
  const colonnesAjoutables = objet && vue && !sansGroupes ? objet.champs.filter((c) => !(vue.colonnes || []).includes(c.nom) && !masqueesTableau.has(c.nom)) : [];
  const toutesReglees = colonnes.length > 0 && colonnes.every((c) => reglageDe(c).largeur);
  const largeurMini = 40 + colonnes.reduce((s, c, i) => s + (largeurDe(c, i) || 110), 0) + (colonnesAjoutables.length > 0 && !objet?.local ? 40 : 0);
  // Une ligne neuve naît avec ce que la vue demande (son groupe, « SPOC contient JulesB », un statut filtré) : sans cela, elle
  // disparaîtrait de la vue à la relecture.
  const departDe = (cleGroupe) => {
    const d = {};
    const g = champGroupe || (sansGroupes ? champsGroupe.find((c) => c.nom === "groupe") : null);
    if (g?.options?.[0]) d[g.nom] = g.options[0].valeur;
    for (const f of tousFiltres) {
      const c = objet.champs.find((x) => x.nom === f.champ);
      if (!c?.modifiable) continue;
      if (c.type === "SELECT" && ["est", "parmi"].includes(f.op) && [f.valeur].flat().length === 1 && [f.valeur].flat()[0]) d[c.nom] = [f.valeur].flat()[0];
      else if (c.personnes && f.op === "contient" && f.valeur) d[c.nom] = f.valeur;
    }
    if (champGroupe && cleGroupe) d[champGroupe.nom] = cleGroupe;
    return d;
  };
  const ajouterLigne = (cleGroupe = null) => {
    const vide = neuves.find((n) => n.groupe === cleGroupe && !n.touchee);
    const cle = vide?.cle || `neuve-${Date.now()}`;
    if (!vide) { const depart = departDe(cleGroupe); setNeuves((t) => [...t, { cle, groupe: cleGroupe, id: null, touchee: false, depart, fiche: depart, attente: {}, liens: {} }]); }
    setGroupesFermes((t) => t.filter((x) => x !== cleGroupe));
    setNomEnCours(cle);
    setTimeout(() => document.querySelector(`[data-neuve="${cle}"]`)?.scrollIntoView({ block: "nearest" }), 50);
  };
  const premierGroupe = champGroupe?.options?.[0]?.valeur || null;
  const avecNeuves = (lignes, cleGroupe) => {
    const ici = neuves.filter((n) => n.groupe === cleGroupe);
    if (!ici.length) return lignes;
    return [...lignes.filter((f) => !ici.some((n) => n.id === f.id)), ...ici.map((n) => ({
      ...((n.id && lignes.find((f) => f.id === n.id)) || n.fiche),
      ...Object.fromEntries(Object.entries(n.attente).filter(([, a]) => a.vu !== undefined).map(([k, a]) => [k, a.vu])),
      id: n.id || n.cle, neuve: n,
    }))];
  };
  const enCartes = EN_CARTES.has(vrai(objet?.singulier)) || (sansGroupes && dessinAgents === "cartes");
  const tableau = (lues, liensLus = liens, cleGroupe = null) => {
    if (enCartes) return <CartesFiches objet={objet} fiches={lues} liens={liensLus} colonnes={colonnes} champsCartes={sansGroupes ? CARTES_AGENTS : null} onOuvrir={(id) => { const x = lues.find((y) => y.id === id); ouvrirLigne(objet.singulier, id, x ? nomDeFiche(x) : null, x || null); }} />;
    const lignes = avecNeuves(lues, cleGroupe);
    const cochables = lignes.filter((f) => !f.neuve || f.neuve.id);
    const toutCoche = cochables.length > 0 && cochables.every((f) => choisies.includes(f.id));
    return (
    <>
    <table className="w-full table-fixed border-separate text-[15px]" style={{ minWidth: Math.max(720, largeurMini) }}>
      <colgroup>
        <col style={{ width: 40 }} />
        {colonnes.map((c, i) => <col key={c.nom} data-col={c.nom} style={{ width: largeurDe(c, i) }} />)}
        {/* Quand toutes les colonnes ont leur largeur, une colonne vide prend le reste au lieu de les élargir. */}
        {toutesReglees && <col />}
        {colonnesAjoutables.length > 0 && !objet.local && <col style={{ width: 40 }} />}
      </colgroup>
      <thead>
        <tr>
          <th className="h-10 p-0 align-middle">
            <Case cochee={toutCoche} label="Tout cocher" onChange={() => setChoisies((t) => (toutCoche ? t.filter((x) => !cochables.some((f) => f.id === x)) : [...new Set([...t, ...cochables.map((f) => f.id)])]))} />
          </th>
          {colonnes.map((c, i) => (
            <EnTeteColonne key={c.nom} c={c} premiere={i === 0} tri={triVu} reglage={reglageDe(c)} alignementDefaut={alignementDefaut(c)} onReglage={(change) => regler(c, change)}
              onDeplacer={i > 0 && vue && !objet.local && !sansGroupes ? Object.assign((sens) => deplacerColonne(c, sens), { gauche: i > 1, droite: i < colonnes.length - 1 }) : null}
              onRetirer={i > 0 && vue && !objet.local && !sansGroupes && c.nom !== champGroupe?.nom ? () => retirerColonne(c) : null}
              onTri={(sens) => setTri((t) => (sens ? { champ: c.nom, sens } : t?.champ === c.nom ? (t.sens === "asc" ? { champ: c.nom, sens: "desc" } : null) : { champ: c.nom, sens: "asc" }))} />
          ))}
          {toutesReglees && <th />}
          {colonnesAjoutables.length > 0 && !objet.local && <AjoutColonne champs={colonnesAjoutables} onChoisir={(c) => poserColonnes.mutate([...(vue.colonnes || []), c.nom])} />}
        </tr>
      </thead>
      <tbody>
        {lignes.map((f) => {
          const cochee = choisies.includes(f.id);
          const neuve = f.neuve || null;
          const cle = neuve?.cle || f.id;
          const brouillon = !!neuve && !neuve.id;
          const glissable = peutGlisser && !brouillon;
          const liensT = neuve ? { ...liensLus, ...Object.fromEntries(Object.entries(neuve.liens).map(([k, v]) => [k, { ...(liensLus[k] || {}), ...v }])) } : liensLus;
          const ecrire = (champ, valeur) => (neuve ? ecrireNeuve(neuve, champ, valeur) : changerCase.mutate({ id: f.id, champ, valeur }));
          const versMail = brouillon ? undefined : (a) => setEnvoi({ a, objet: objet.singulier, id: f.id, nom: nomDeFiche(f) });
          // Les cases d'une ligne neuve dans l'ordre où elles se remplissent : le nom, le mail sous lui, puis les colonnes.
          const remplir = (c, rang) => (neuve ? { "data-remplir": rang, "data-vide": affiche(c, f[c.nom], liensT) ? "0" : "1" } : {});
          const suite = (rang) => (neuve ? () => caseSuivante(cle, rang) : null);
          return (
            <tr key={cle} data-neuve={neuve ? cle : undefined} data-erreur={neuve?.erreur || undefined} data-fiche={f.id} data-choisie={f.id === ficheId || cochee ? "" : undefined} className={`${ficheGlissee?.ids.includes(f.id) ? "opacity-40" : ""}`}
              draggable={glissable || undefined}
              onPointerDown={glissable ? (e) => { e.currentTarget.draggable = !e.target.closest("input, textarea, select, [contenteditable='true']"); } : undefined}
              onDragStart={glissable ? (e) => commencerGlisseFiche(e, f) : undefined}
              onDragEnd={glissable ? finirGlisseFiche : undefined}>
              <td className="p-0 align-middle">
                {brouillon ? (neuve.touchee ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-ardoise" />
                  : <button type="button" onClick={() => setNeuves((t) => t.filter((n) => n.cle !== cle))} aria-label="Retirer la ligne" title="Retirer la ligne" className="mx-auto grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>)
                  : <Case cochee={cochee} label="Cocher la fiche" onChange={() => setChoisies((t) => (cochee ? t.filter((x) => x !== f.id) : [...t, f.id]))} />}
              </td>
              {colonnes.map((c, i) => (
                <td key={c.nom} data-champ={c.nom} {...(i > 0 ? remplir(c, i + 1) : {})} data-case={i > 0 && f[c.nom] && !(caseDe(c) === "mandat" && nonSigne(affiche(c, f[c.nom]))) ? caseDe(c) || undefined : undefined} className={`h-[60px] overflow-hidden p-0 ${i > 0 && f[c.nom] && caseDe(c) ? teinteDe(c, affiche(c, f[c.nom])) : i === 0 || ["budget", "prix", "prixNegocie"].includes(c.nom) ? "text-encre" : "text-craie"} ${NUMERIQUES.includes(c.type) || c.type === "PHONES" ? "tabular-nums" : ""}`}>
                  {i === 0 && nomEnCours === cle ? (
                    <SaisieEnPlace c={c} valeur={f[c.nom]} onSuite={suite(0)} onFini={(v) => { setNomEnCours((x) => (x === cle ? null : x)); if (v !== undefined) ecrire(c.nom, v); }} className={neuve ? "min-h-[60px] !px-4 !text-[15px]" : "px-4"} />
                  ) : i === 0 ? (
                    <div className="flex items-center gap-3 pl-2 pr-3">
                    {personnes && <Portrait photo={f.photo_klocka} nom={affiche(c, f[c.nom], liensT)} />}
                    <div className="min-w-0 flex-1">
                    <AvecTexteEntier texte={affiche(c, f[c.nom], liensT)} className="group/case relative">
                    <button type="button" onPointerDown={() => {
                      if (objet.local || brouillon) return;
                      // La fiche de Klocka d'une personne ou d'une agence se cherche dès l'appui, pas au relâchement (28 nov. 2026,
                      // Jules : « que ça aille plus vite ») ; les autres tableaux préchargent leur fiche du CRM.
                      if (equipe && (AVEC_FICHE_KLOCKA.has(vrai(objet.singulier)) || objet.singulier === "agence")) queryClient.prefetchQuery({ queryKey: ["crm-klocka", vrai(objet.singulier), f.id], queryFn: () => req("GET", `/api/crm/klocka/${vrai(objet.singulier)}/${f.id}`), staleTime: 5 * 60_000 });
                      else queryClient.prefetchQuery({ queryKey: ["crm-fiche", objet.singulier, f.id], queryFn: () => req("GET", `${API}/${objet.singulier}/${f.id}`), staleTime: 30_000 });
                    }} onClick={() => (neuve && (brouillon || !nomDeFiche(f)) ? setNomEnCours(cle) : ouvrirLigne(objet.singulier, f.id, nomDeFiche(f), f))} className={`block w-full truncate leading-[21px] text-encre ${CLASSES_ALIGNEMENT[reglageDe(c).align || "gauche"].split(" ")[1]}`} style={{ background: "transparent" }}>
                      {/* L'étoile d'un agent préféré de l'équipe, devant son nom (20 nov. 2026, Jules). */}
                      {vrai(objet.singulier) === "agentImmobilier" && etoilesAgents?.length ? (
                        <span className="inline-flex max-w-full items-center gap-1.5 align-middle"><EtoileCrm nom={[f.prenom, affiche(c, f[c.nom], liensT)].filter(Boolean).join(" ")} etoiles={etoilesAgents} /><span className="truncate">{affiche(c, f[c.nom], liensT) || <span className="text-brume">Sans nom</span>}</span></span>
                      ) : (affiche(c, f[c.nom], liensT) || <span className="text-brume">Sans nom</span>)}
                    </button>
                    {/* Le nom se corrige à son crayon : le clic sur le nom ouvre la fiche (24 nov. 2026, Jules). */}
                    {c.modifiable && enPlace(c, f[c.nom]) && <Crayon onClick={() => setNomEnCours(cle)} libelle="Modifier le nom" />}
                    </AvecTexteEntier>
                    {champMail && (
                      <div data-champ={champMail.nom} {...remplir(champMail, 1)}>
                      <Corrigeable c={champMail} valeur={f[champMail.nom]} liens={liensT} onEnregistrer={ecrire} onMail={versMail} onSuite={suite(1)} className="rounded-[6px] text-[12.5px] leading-[18px] text-ardoise">
                        {(vu) => <span className={`block truncate ${vu ? "" : "text-brume"}`}>{vu || "Sans e-mail"}</span>}
                      </Corrigeable>
                      </div>
                    )}
                    </div>
                    </div>
                  ) : (
                    <Corrigeable c={c} valeur={f[c.nom]} liens={liensT} onEnregistrer={ecrire} onMail={versMail} onSuite={suite(i + 1)}
                      className={`flex min-h-[60px] items-center truncate px-3 py-1 ${CLASSES_ALIGNEMENT[reglageDe(c).align || alignementDefaut(c)]}`}>
                      {(vu, lien) => (c.personnes && vu
                        // Un champ Personnes (SPOC) : les têtes des gens (photo de Twenty CRM, sinon initiales), comme dans Monday.
                        ? <span className="flex -space-x-1.5" title={vu}>{vu.split(",").map((n) => n.trim()).filter(Boolean).map((n) => <Tete key={n} nom={n} taille="h-[26px] w-[26px] text-[11px]" />)}</span>
                        : c.type === "RELATION" && vu && objets.some((o) => o.singulier === c.cible)
                          ? <button type="button" onClick={(e) => { e.stopPropagation(); ouvrir(c.cible, f[c.nom]); }} className="max-w-full truncate text-encre underline decoration-trait underline-offset-2 hover:text-menthe" style={{ background: "transparent" }}>{vu}</button>
                          : c.type === "SELECT" && vu ? <Choisi c={c} vu={vu} />
                          : enEuros(c) && vu ? <Euros v={c.type === "CURRENCY" ? f[c.nom].amountMicros / 1e6 : f[c.nom]} />
                          // Plus d'icône à droite d'un mail ou d'un téléphone dans le tableau (24 nov. 2026, Jules) : la valeur seule.
                          : (c.type === "EMAILS" || c.type === "PHONES") && vu ? <span className="block min-w-0 truncate">{vu}</span>
                          : c.type === "LINKS" && vu ? <ValeurAction vu={vu} lien={lien} type={c.type} />
                          // Un texte long ne montre que son début (8 nov. 2026, Jules) : la première ligne, coupée ; le clic ouvre le détail.
                          : vu ? <span className="block min-w-0 truncate">{String(vu).split("\n")[0]}</span> : <span className="text-brume">—</span>)}
                    </Corrigeable>
                  )}
                </td>
              ))}
              {toutesReglees && <td />}
              {colonnesAjoutables.length > 0 && !objet.local && <td />}
            </tr>
          );
        })}
      </tbody>
    </table>
    {plein && !objet.local && (
      <button type="button" onClick={() => ajouterLigne(cleGroupe)} aria-label="Ajouter une ligne" className="k-crm-plus">
        <span><Plus className="h-4 w-4" />Ajouter</span>
      </button>
    )}
    </>
    );
  };

  return (
    <Membres.Provider value={barre.data.membres || []}><Spoc.Provider value={spoc}>
    {/* La page (7 déc. 2026, Jules, sa maquette) : « CRM › Clients », la recherche et le profil sur une ligne ; dessous,
        l'espace et ses pages à gauche, le tableau à droite, posés sur le fond et le halo de la plateforme. */}
    <div className="flex h-[100dvh] min-h-0 flex-col max-md:h-auto">
      <header className="mb-2 mt-4 flex h-12 flex-none items-center gap-3 px-4 max-md:mb-0 max-md:mt-2">
        <nav aria-label="Fil d'Ariane" className="flex min-w-0 flex-1 items-center gap-3 whitespace-nowrap pl-0.5">
          <button type="button" onClick={() => objets[0] && aller({ t: objets[0].singulier, v: null, f: null, ft: null })} className="k-titre-page k-crm-titre k-crm-titre--racine flex-none border-0 p-0 !text-[28px]" style={{ backgroundColor: "transparent" }}>CRM</button>
          {objet && <><ChevronRight className="h-3.5 w-3.5 flex-none text-ardoise" strokeWidth={2.4} /><h1 className="k-titre-page k-crm-titre m-0 truncate !text-[28px]">{objet.nom}</h1></>}
        </nav>
        <label className="flex h-9 min-w-0 flex-[0_1_480px] items-center gap-2.5 rounded-full bg-panel px-4 text-ardoise shadow-[inset_0_0_0_1px_var(--k-bord-doux)] focus-within:shadow-[inset_0_0_0_1px_var(--k-bord-vif)] max-md:hidden">
          <Search className="h-4 w-4 flex-none" />
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={objet ? `Rechercher dans ${objet.nom}…` : "Rechercher…"} aria-label="Rechercher" className="w-full min-w-0 border-none bg-transparent p-0 text-[14px] text-encre outline-none placeholder:text-ardoise" />
          {recherche && <button type="button" onClick={() => setRecherche("")} aria-label="Effacer" className="flex-none hover:text-encre" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>}
        </label>
        <div className="flex flex-1 items-center justify-end gap-3 max-md:hidden">
          <button type="button" onClick={() => changerPrefs({ mode: clair ? "sombre" : "clair" })} aria-label={clair ? "Passer en mode sombre" : "Passer en mode clair"} title={clair ? "Mode sombre" : "Mode clair"} className="grid h-8 w-8 place-items-center rounded-full text-craie hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
            {clair ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          {moi && <MenuProfil user={moi} vue={equipe && !ESPACE() ? "admin" : "mandataire"} onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} />}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden max-md:flex-col">
        {/* L'espace de travail : son choix (Klocka, KPartners, Autres), puis ses pages. */}
        {!panneauReplie && (
          <nav aria-label="Espace de travail" className="flex w-[235px] flex-none flex-col px-3 pt-5 max-md:w-auto max-md:pt-3">
            <div className="px-1 pb-3">
              <div className="flex gap-2">
              <button ref={boutonEspace} type="button" onClick={() => setChoixEspace(true)} className="flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-ctl pl-3.5 pr-2.5 text-left text-[14px] text-encre transition-colors hover:bg-seg-on max-md:h-10">
                <span className="min-w-0 flex-1 truncate">{espace?.nom || "Pages"}</span>
                <ChevronDown className="h-4 w-4 flex-none text-ardoise" />
              </button>
              <button type="button" onClick={() => replier(true)} aria-label="Replier le panneau" title="Replier" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-ctl text-ardoise transition-colors hover:bg-seg-on hover:text-encre max-md:hidden"><ChevronsLeft className="h-4 w-4" /></button>
              </div>
              {choixEspace && (
                <Flottant ancre={boutonEspace.current} onFermer={() => setChoixEspace(false)} largeur={268}>
                  {espaces.map((d) => (
                    <button key={d.nom} type="button" onClick={() => choisirEspace(d)} className={`${ligneMenu} flex items-center gap-2.5 ${d.ferme ? "text-brume" : ""}`} style={{ background: "transparent" }}>
                      <span className="min-w-0 flex-1 truncate">{d.nom}</span>
                      {d.ferme ? <Lock className="h-3.5 w-3.5 flex-none" /> : d.nom === espace?.nom ? <Check className="h-3.5 w-3.5 flex-none text-menthe" /> : null}
                    </button>
                  ))}
                </Flottant>
              )}
            </div>
            <div className={`min-h-0 flex-1 overflow-y-auto pb-6 ${glisse ? "cursor-grabbing select-none" : ""} max-md:flex max-md:gap-1.5 max-md:overflow-x-auto max-md:pb-3`}>
              {(espace?.objets || []).map((o) => {
                const ici = o.singulier === objet?.singulier && !o.ferme;
                const IconePage = ICONES[o.singulier] || PanelLeft;
                // Glisser une page pour la ranger : un filet dans la couleur d'accent montre où elle tombera.
                const cible = glisse && glisse.de !== o.singulier && glisse.sur === o.singulier;
                // Une ligne glissée se lâche sur une page qui l'accepte (un choix de « Déplacer vers ») ; les autres pâlissent.
                const option = ficheGlissee?.de === objet?.singulier && !o.ferme ? objet.deplacer.find((x) => x.singulier === o.singulier) : null;
                const depotIci = !!option && surDepot === `page:${o.singulier}`;
                return (
                  <button key={o.singulier} type="button" onClick={() => (apresGlisse.current ? (apresGlisse.current = false) : o.ferme ? toast(o.raison || espace?.raison) : aller({ t: o.singulier, v: null, f: null, ft: null }))}
                    data-page={o.singulier} data-fixe={o.local ? "" : undefined}
                    onPointerDown={(e) => commencerGlisse(e, espace, o.singulier)}
                    {...zoneDepot(`page:${o.singulier}`, !!option, (g) => deposer.mutate({ ids: g.ids, corps: { action: "deplacer", vers: option.valeur }, vers: o.nom }))}
                    title={o.ferme ? o.raison : o.niveau === "lecture" ? "En lecture" : undefined}
                    className={`relative flex h-9 w-full items-center gap-2.5 rounded-[12px] px-3 text-left text-[15px] transition-colors max-md:w-auto max-md:flex-none max-md:whitespace-nowrap ${o.ferme ? "text-brume max-md:hidden" : depotIci ? "bg-relief text-encre ring-1 ring-menthe" : ici ? "bg-ctl text-encre" : "text-craie hover:bg-ctl hover:text-encre"} ${glisse?.de === o.singulier || (ficheGlissee && !option && !ici) ? "opacity-40" : ""}`}
                    style={ici || depotIci ? undefined : { background: "transparent" }}>
                    {cible && <span className={`pointer-events-none absolute inset-x-1 h-0.5 rounded-full bg-menthe ${glisse.apres ? "-bottom-px" : "-top-px"}`} />}
                    {/* L'icône de la page ; un cadenas dessus quand elle est fermée ou en lecture. */}
                    <span className={`relative flex-none max-md:hidden ${ici ? "" : "text-ardoise"}`}>
                      <IconePage className="h-4 w-4" strokeWidth={1.7} />
                      {(o.ferme || o.niveau === "lecture") && <Lock className="absolute -bottom-1 -right-1 h-2.5 w-2.5 rounded-[2px] bg-fond" strokeWidth={2.2} />}
                    </span>
                    <span className="truncate">{o.nom}</span>
                  </button>
                );
              })}
            </div>
            {/* Les Paramètres (15 déc. 2026, Jules) : les colonnes de chaque tableau, pour tout le monde, et les accès de chacun. */}
            {barre.data?.parametres && (
              <div className="flex-none border-t border-divider py-3 max-md:hidden">
                <button type="button" onClick={() => setParametres(true)} className="flex h-9 w-full items-center gap-2.5 rounded-[12px] px-3 text-left text-[15px] text-craie transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
                  <Settings2 className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} />Paramètres
                </button>
              </div>
            )}
          </nav>
        )}
        {parametres && <ParametresCrm courant={objet?.singulier || null} dossiers={barre.data?.dossiers || []} masquees={barre.data?.colonnes_masquees || {}} onMasquer={(tableau, colonne, masquee) => masquer.mutate({ tableau, colonne, masquee })} onFermer={() => setParametres(false)} />}

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {objet && !objet.local && (
            <>
              {/* La barre d'outils : Ajouter (sa flèche : exporter, régler la vue), la vue quand il y en a plusieurs, Filtre,
                  Grouper par ; à droite, les gestes des comptes. Au téléphone, la recherche y revient. */}
              <div className="flex min-h-[38px] flex-none flex-wrap items-center gap-2 pb-2 pl-10 pr-4 pt-[17px] max-md:px-4">
                {panneauReplie && <button type="button" onClick={() => replier(false)} aria-label="Ouvrir le panneau" title="Espace de travail" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-ctl text-ardoise transition-colors hover:bg-seg-on hover:text-encre"><ChevronsRight className="h-4 w-4" /></button>}
                {plein && (
                  <span className="inline-flex h-8 flex-none overflow-hidden rounded-full bg-ctl text-encre">
                    <button type="button" data-pilote="ajouter-ligne" onClick={() => (kanban || enCartes ? ajouter.mutate() : ajouterLigne(premierGroupe))} disabled={ajouter.isPending} className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 text-[14px] transition-colors hover:bg-seg-on disabled:opacity-60" style={ajouter.isPending ? { background: "transparent" } : undefined}>
                      {ajouter.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Ajouter {String(objet.nom_un || "fiche").replace(/^KP\s*·\s*/i, "").toLowerCase()}
                    </button>
                    <button ref={boutonNouveau} type="button" onClick={() => setMenuNouveau(true)} aria-label="Plus d'actions" className="grid w-8 place-items-center text-ardoise transition-colors hover:bg-seg-on hover:text-encre"><ChevronDown className="h-4 w-4" /></button>
                  </span>
                )}
                {menuNouveau && (
                  <Flottant ancre={boutonNouveau.current} onFermer={() => setMenuNouveau(false)} largeur={240}>
                    <a href={avecEspace(`${API}/${objet.singulier}/export?${new URLSearchParams({ q, ...(triVu ? { tri: triVu.champ, sens: triVu.sens } : {}), filtres: JSON.stringify(tousFiltres), colonnes: colonnesVue.map((c) => c.nom).join(",") })}`)}
                      onClick={() => setMenuNouveau(false)} className={`${ligneMenu} flex items-center gap-2`}><Download className="h-3.5 w-3.5" />Exporter en CSV</a>
                    {vue && <button type="button" onClick={() => { setMenuNouveau(false); setReglerVue(true); }} className={`${ligneMenu} flex items-center gap-2`} style={{ background: "transparent" }}><Columns3 className="h-3.5 w-3.5" />Vue et colonnes</button>}
                  </Flottant>
                )}
                {reglerVue && vue && <MenuVue key={vue.id} objet={objet} vue={vue} filtres={filtres} tri={tri} ancreDe={boutonNouveau.current} onFermer={() => setReglerVue(false)} onVue={(id) => { setFiltres([]); setTri(null); aller({ v: id, f: null, ft: null }); }} />}
                {montrerVues && <button ref={boutonVue} type="button" onClick={() => setChoixVue(true)} className={outil}><span className="max-w-[220px] truncate">{nomDeVue(vue)}</span><ChevronDown className="h-3.5 w-3.5" /></button>}
                {choixVue && (
                  <Flottant ancre={boutonVue.current} onFermer={() => setChoixVue(false)} largeur={260}>
                    {objet.vues.map((v) => <button key={v.id} type="button" onClick={() => { setChoixVue(false); aller({ v: v.id === vueDefaut?.id ? null : v.id, f: null, ft: null }); }} className={`${ligneMenu} flex items-center justify-between gap-2`} style={{ background: "transparent" }}><span className="truncate">{nomDeVue(v)}</span>{v.id === vue?.id && <Check className="h-3.5 w-3.5 flex-none" />}</button>)}
                  </Flottant>
                )}
                <label className="flex h-10 min-w-0 flex-[1_1_100%] items-center gap-2 rounded-full bg-ctl px-4 text-ardoise md:hidden">
                  <Search className="h-4 w-4 flex-none" />
                  <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher" aria-label="Rechercher dans le tableau" className="w-full min-w-0 border-none bg-transparent p-0 text-[16px] text-encre outline-none placeholder:text-ardoise" />
                </label>
                <button ref={boutonFiltre} type="button" onClick={() => setAjoutFiltre(true)} className={outil}><ListFilter className="h-4 w-4" />Filtre<ChevronDown className="h-3.5 w-3.5" /></button>
                {ajoutFiltre && <Flottant ancre={boutonFiltre.current} onFermer={() => setAjoutFiltre(false)} largeur={300}><EditeurFiltre champs={objet.champs} onValider={(f) => { setAjoutFiltre(false); setFiltres((t) => [...t, f]); }} /></Flottant>}
                {!kanban && !sansGroupes && champsGroupe.length > 0 && <button ref={boutonGrouper} type="button" onClick={() => setGrouper(true)} className={outil}><Rows3 className="h-4 w-4" />{champGroupe ? `Groupé par ${champGroupe.libelle}` : "Grouper par"}</button>}
                {grouper && (
                  <Flottant ancre={boutonGrouper.current} onFermer={() => setGrouper(false)} largeur={240}>
                    <button type="button" onClick={() => choisirGroupe(null)} className={`${ligneMenu} flex items-center justify-between`} style={{ background: "transparent" }}>Aucun groupe{!champGroupe && <Check className="h-3.5 w-3.5 text-menthe" />}</button>
                    {champsGroupe.map((c) => <button key={c.nom} type="button" onClick={() => choisirGroupe(c.nom)} className={`${ligneMenu} flex items-center justify-between`} style={{ background: "transparent" }}>{c.libelle}{champGroupe?.nom === c.nom && <Check className="h-3.5 w-3.5 text-menthe" />}</button>)}
                  </Flottant>
                )}
                {objet.niveau === "lecture" && <span className="px-2 text-[13px] text-ardoise">En lecture</span>}
                {equipe && vrai(objet.singulier) === "clients" && <button type="button" onClick={() => setImporter(true)} className={outil}><FileText className="h-4 w-4" />Importer un transcript</button>}
                {equipe && (objet.singulier === "utilisateurs" || objet.singulier === "clients") && (
                  <Suspense fallback={null}><ActionsComptes singulier={objet.singulier} /></Suspense>
                )}
              </div>

              {/* Les filtres posés : ceux de la vue en gris, les siens dans la couleur d'accent. */}
              {/* Un portefeuille (Mes agents, Agents de Nora, Mes fiches) ne redit pas ses filtres : la pilule de la vue le nomme déjà
                  (7 déc. 2026, Jules : « enlève SPOC contient JulesB, Sans les lignes à 4 SPOC »). Ils s'appliquent toujours. */}
              {((!vue?.klocka && (vue?.filtres || []).length > 0) || filtres.length > 0) && (
                <div className="flex flex-none flex-wrap items-center gap-2 pl-10 pr-4 pt-3 max-md:px-4">
                  {(vue?.klocka ? [] : vue?.filtres || []).map((f, i) => { const c = objet.champs.find((x) => x.nom === f.champ); return c ? <PastilleFiltre key={`v${i}`} c={c} f={f} champs={objet.champs} deVue /> : null; })}
                  {filtres.map((f, i) => {
                    const c = objet.champs.find((x) => x.nom === f.champ);
                    return c ? <PastilleFiltre key={i} c={c} f={f} champs={objet.champs} onChanger={(n) => setFiltres((t) => t.map((x, j) => (j === i ? n : x)))} onRetirer={() => setFiltres((t) => t.filter((_, j) => j !== i))} /> : null;
                  })}
                  {filtres.length > 0 && <button type="button" onClick={() => setFiltres([])} className="text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Tout effacer</button>}
                </div>
              )}

              {/* Le bandeau des lignes cochées, comme dans Twenty. */}
              {choisies.length > 0 && (
                <div className="ml-10 mr-4 mt-3 flex flex-none flex-wrap items-center gap-2 k-verre px-3 py-2 max-md:mx-4">
                  <span className="px-1 text-[13.5px] text-encre">{choisies.length} sélectionnée{choisies.length > 1 ? "s" : ""}</span>
                  {plein && objet.deplacer.length > 0 && (
                    <button ref={boutonDeplacer} type="button" onClick={() => setDeplacer(true)} disabled={enLot.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}>Déplacer vers<ChevronDown className="h-3.5 w-3.5" /></button>
                  )}
                  {plein && <button ref={boutonModifier} type="button" onClick={() => setModifierLot("champ")} disabled={enLot.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}>Modifier<ChevronDown className="h-3.5 w-3.5" /></button>}
                  {modifierLot && (
                    <Flottant ancre={boutonModifier.current} onFermer={() => setModifierLot(null)} largeur={modifierLot === "champ" ? 280 : 320}>
                      {modifierLot === "champ" ? objet.champs.filter((c) => c.modifiable && !["EMAILS", "PHONES", "LINKS", "CURRENCY"].includes(c.type)).map((c) => (
                        <button key={c.nom} type="button" onClick={() => setModifierLot(c.nom)} className={ligneMenu} style={{ background: "transparent" }}>{c.libelle}</button>
                      )) : (() => {
                        const c = objet.champs.find((x) => x.nom === modifierLot);
                        return (
                          <>
                            <p className="m-0 px-2 pb-1.5 text-[12.5px] text-ardoise">{c.libelle} pour {choisies.length} fiche{choisies.length > 1 ? "s" : ""}</p>
                            <Saisie c={c} valeur={null} onFini={(v) => { setModifierLot(null); if (v !== undefined) enLot.mutate({ action: "modifier", champ: c.nom, valeur: v }); }} />
                          </>
                        );
                      })()}
                    </Flottant>
                  )}
                  {plein && objet.singulier === "prospectionAgents" && <button type="button" onClick={() => versMesAgents.mutate(choisies)} disabled={versMesAgents.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-encre hover:text-menthe" style={{ background: "transparent" }}><ArrowRight className="h-3.5 w-3.5" />Envoyer dans Mes agents</button>}
                  {plein && <button type="button" onClick={() => enLot.mutate({ action: "dupliquer" })} disabled={enLot.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre" style={{ background: "transparent" }}><Copy className="h-3.5 w-3.5" />Dupliquer</button>}
                  {plein && <button type="button" onClick={() => supprimer.mutate(choisies)} disabled={supprimer.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-alerte" style={{ background: "transparent" }}><Trash2 className="h-3.5 w-3.5" />Supprimer</button>}
                  {(enLot.isPending || supprimer.isPending || versMesAgents.isPending) && <Loader2 className="h-4 w-4 animate-spin text-ardoise" />}
                  <button type="button" onClick={() => setChoisies([])} aria-label="Tout décocher" className="ml-auto grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
                  {deplacer && (
                    <Flottant ancre={boutonDeplacer.current} onFermer={() => setDeplacer(false)} largeur={280}>
                      {objet.deplacer.map((o) => <button key={o.valeur} type="button" onClick={() => { setDeplacer(false); enLot.mutate({ action: "deplacer", vers: o.valeur }); }} className={ligneMenu} style={{ background: "transparent" }}>{o.libelle}</button>)}
                    </Flottant>
                  )}
                </div>
              )}

              {/* La largeur du tableau donnée au cadre (16 nov. 2026) : le cadre s'élargit, cette zone défile de côté, l'en-tête reste collé en haut. */}
              <div data-ancien={ancienne || undefined} data-defile={defile ? "" : undefined} onScroll={(e) => setDefile(e.currentTarget.scrollTop > 60)} className="k-crm-defile ml-10 min-h-0 flex-1 overflow-auto pb-10 pr-4 max-md:ml-0 max-md:px-4" style={{ "--k-crm-largeur": enCartes ? "0px" : `${Math.max(720, largeurMini)}px` }}>
                {liste.isLoading || (ancienne && kanban) ? <Chargement /> : liste.isError ? <p className="py-16 text-center text-[14px] text-ardoise">{liste.error?.message || "Twenty ne répond pas."}</p>
                  : !fiches.length && !neuves.length && (!plein || kanban || q || filtres.length > 0) ? <p className="py-16 text-center text-[14px] text-brume">{q || tousFiltres.length ? "Rien ne correspond." : "Aucune fiche."}</p>
                  : kanban ? <div className="pt-6"><Kanban objet={objet} champ={kanban} fiches={fiches} liens={liens} colonnes={vue.colonnes} onOuvrir={(id) => { const x = fiches.find((y) => y.id === id); ouvrirLigne(objet.singulier, id, x ? nomDeFiche(x) : null, x || null); }} onChanger={(id, champ, valeur) => changerCase.mutate({ id, champ, valeur })} /></div>
                  // Un tableau encore vide montre ses colonnes et son « + », même quand il se groupe.
                  : !champGroupe || !fiches.length ? (
                    <section className="mt-4">
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
                        <h2 className="k-section-titre m-0 flex items-center gap-2">{vue && vue !== vueDefaut ? vue.nom : objet.nom}<span className="font-sans text-[13px] font-normal tracking-normal tabular-nums text-ardoise">{(total || 0) + enPlus(neuves, fiches)}</span></h2>
                        {sansGroupes && (
                          <div role="group" aria-label="Tableau ou cartes" className="flex items-center gap-1.5">
                            {[["tableau", "Tableau"], ["cartes", "Cartes"]].map(([d, mot]) => (
                              <button key={d} type="button" onClick={() => choisirDessinAgents(d)} aria-pressed={dessinAgents === d} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="k-tableau-crm" data-dessin={sansGroupes && !enCartes ? "analyse" : undefined}>{tableau(fiches, liens, premierGroupe)}</div>
                    </section>
                  )
                  // Groupé : chaque groupe lit ses fiches à part, 50 par 50, avec son « Voir plus » (8 nov. 2026, Jules).
                  : groupesDuTableau.map((g) => (
                    <GroupeCrm key={g.cle} objet={objet} vue={vue} q={q} tri={triVu} filtres={[...tousFiltres, g.filtre]} libelle={g.libelle}
                      glisseEnCours={ficheGlissee?.de === objet.singulier} surDepot={surDepot === `groupe:${g.cle}`}
                      depot={zoneDepot(`groupe:${g.cle}`, ficheGlissee?.de === objet.singulier && ficheGlissee.groupe !== g.cle, (x) => deposer.mutate({ ids: x.ids, corps: { action: "modifier", champ: champGroupe.nom, valeur: g.cle }, vers: g.libelle }))}
                      ferme={groupesFermes.includes(g.cle)} onBasculer={() => setGroupesFermes((t) => (t.includes(g.cle) ? t.filter((x) => x !== g.cle) : [...t, g.cle]))} neuves={neuves.filter((n) => n.groupe === g.cle)} rendre={(f, l) => tableau(f, l, g.cle)} />
                  ))}
                {!kanban && !champGroupe && liste.hasNextPage && (
                  <div className="flex justify-center pt-5">
                    <button type="button" onClick={() => liste.fetchNextPage()} disabled={liste.isFetchingNextPage} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-trait px-4 text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>
                      {liste.isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Voir plus
                    </button>
                  </div>
                )}
              </div>
              <FicheDossierHote cote="centre" />
              <AnimatePresence>
                {ficheId && ficheObjet && <Fiche key={`${ficheObjet.singulier}-${ficheId}`} objet={ficheObjet} objets={objets} id={ficheId} onFermer={() => aller({ f: null, ft: null })} onOuvrir={ouvrir} onMail={setEnvoi} />}
              </AnimatePresence>
            </>
          )}
        </div>
      </div>
      {envoi && <EnvoiMail envoi={envoi} onFermer={() => setEnvoi(null)} />}
      <Suspense fallback={null}>
        {klocka?.type === "agent" && <TiroirAgent id={klocka.id} onFermer={() => setKlocka(null)} onCrm={versCrm} />}
        {klocka?.type === "client" && <FicheClient id={klocka.id} onFermer={() => setKlocka(null)} onAppel={(client, mode) => setAppel({ client, mode })} onCrm={versCrm} />}
        {importer && (
          <Suspense fallback={null}>
            <ImporterTranscript clients={fiches.map((f) => ({ id: f.id, nom: nomDeFiche(f) || "Sans nom" }))} onFermer={() => setImporter(false)}
              onFiche={(id) => { setImporter(false); setKlocka({ type: "client", id, singulier: "clients" }); }} />
          </Suspense>
        )}
        {appel && <AppelClient client={appel.client} mode={appel.mode} onFermer={() => setAppel(null)} onFait={() => queryClient.invalidateQueries({ queryKey: ["client-equipe"] })} />}
      </Suspense>
    </div>
    </Spoc.Provider></Membres.Provider>
  );
}
