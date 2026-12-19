import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { ChevronDown, ChevronRight, MoreHorizontal, PanelRightClose, PanelRightOpen, Search } from "lucide-react";
import { base44 } from "@/api/base44Client";
import FicheContact from "@/components/prospection/FicheContact";
import { Filigrane } from "@/components/ui/Filigrane";
import Chargement from "@/components/ui/Chargement";
import { ouvrirFiche } from "@/lib/fiche-dossier";
import { ColonneCollante, MenuChoix, TitreCarte, nomPropre } from "@/pages/PlancheClients";

// Les agents (16 oct. 2026, Jules) : tous les agents immobiliers du carnet, en
// cartes comme les Clients, avec leur petite tête. Un clic ouvre tout : la
// fiche (échanges, mails, fiches reçues, parcours, qui de l'équipe leur a
// parlé), puis chaque appel en entier : qui a appelé, l'issue, la
// transcription quand elle a été gardée (depuis le 13 oct.), sinon le résumé.

const STATUTS = { nouveau: "À appeler", a_rappeler: "À rappeler", en_discussion: "En discussion", pas_de_murs: "Pas de murs", envoie_des_fiches: "Envoie des fiches", pause: "En pause", archive: "Archivé" };
const prenom = (email) => { const p = String(email || "").split("@")[0].split(".")[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : null; };
const sansAccents = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const dateLongue = (iso) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
function depuis(iso) {
  if (!iso) return "Jamais contacté";
  const j = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (j <= 0) return "Aujourd'hui";
  if (j === 1) return "Hier";
  if (j < 31) return `Il y a ${j} jours`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}
const CHAMPS = { interlocuteur: "Interlocuteur", fonction: "Fonction", telephone: "Téléphone", email: "Email", biens: "Biens", mandat: "Mandat à venir", prochaine_etape: "Prochaine étape", date: "Date dite", autre_contact: "Autre contact" };
const champ = (k) => CHAMPS[k] || k;
const duree = (s) => (s ? (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`) : null);

const NB_AVATARS = 24;
const avatarDe = (id) => {
  let h = 0;
  for (const c of String(id || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `/avatars/client-${String((h % NB_AVATARS) + 1).padStart(2, "0")}.png`;
};
const Avatar = ({ id, taille = "h-[38px] w-[38px]" }) => <img src={avatarDe(id)} alt="" aria-hidden="true" className={`block flex-none rounded-full ${taille}`} />;

function CarteAgent({ a, onOuvrir }) {
  return (
    <article onClick={onOuvrir} className="flex cursor-pointer flex-col gap-4 k-verre px-5 pb-5 pt-[18px] transition-colors hover:border-bord-doux">
      <div className="flex items-center gap-3">
        <Avatar id={a.id} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-[17px] font-medium text-encre">{a.nom}</span>
          <span className="truncate text-[13px] text-ardoise">{[a.agence !== a.nom ? a.agence : null, a.ville].filter(Boolean).join(" · ") || "—"}</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-3">
        <div className="flex min-w-0 flex-col gap-0.5"><span className="text-[12px] text-brume">Dernier contact</span><span className="truncate text-[15px] text-encre">{depuis(a.dernier_contact)}</span></div>
        <div className="flex min-w-0 flex-col gap-0.5"><span className="text-[12px] text-brume">Appels</span><span className="text-[15px] tabular-nums text-encre">{a.appels ? `${a.appels} · ${a.conversations} parlé${a.conversations > 1 ? "s" : ""}` : "—"}</span></div>
      </div>
      {a.resume && <p className="m-0 line-clamp-2 text-[13.5px] leading-[1.5] text-craie">{a.resume}</p>}
      <div className="mt-auto flex items-center justify-between gap-2.5 border-t border-trait pt-3.5 text-[13px]">
        <span className="min-w-0 truncate text-ardoise">{a.appelants.length ? `Appelé par ${a.appelants.map(prenom).join(", ")}` : STATUTS[a.statut] || "Pas encore appelé"}</span>
        <span className="flex-none text-ardoise">Ouvrir →</span>
      </div>
    </article>
  );
}

/** Un appel, déplié : tout ce qui en reste. */
function AppelEntier({ x, ouvert, onBasculer }) {
  return (
    <div className="border-b border-trait py-3">
      <button type="button" onClick={onBasculer} className="flex w-full items-start justify-between gap-3 p-0 text-left" style={{ background: "transparent" }}>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="text-[12.5px] text-ardoise">{dateLongue(x.le)} · {x.entrant ? `${prenom(x.par) || "?"} a reçu son rappel` : `appelé par ${prenom(x.par) || "?"}`}{duree(x.duree_s) ? ` · ${duree(x.duree_s)}` : ""}</span>
          <span className="text-[14.5px] text-encre">{x.issue || "Sans issue"}</span>
          {x.resume && <span className="text-[13.5px] leading-[1.5] text-craie">{x.resume}</span>}
        </span>
        <ChevronDown className={`mt-1 h-4 w-4 flex-none text-brume transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div className="mt-3 flex flex-col gap-2.5 text-[13.5px]">
          {x.passe && <p className="m-0 text-craie"><span className="text-brume">Ce qui s'est passé · </span>{x.passe}</p>}
          {x.pourquoi_relance && <p className="m-0 text-craie"><span className="text-brume">La suite · </span>{x.pourquoi_relance}</p>}
          {Object.keys(x.compris || {}).length > 0 && <p className="m-0 text-craie">{Object.entries(x.compris).map(([k, v]) => <span key={k} className="mr-4 inline-block"><span className="text-brume">{champ(k)} : </span>{String(v)}</span>)}</p>}
          {x.citations.length > 0 && <div className="flex flex-col gap-1">{x.citations.map((c) => <span key={c.cle} className="text-craie"><span className="text-brume">{champ(c.cle)} · </span>« {c.phrase} »</span>)}</div>}
          {x.objection && <p className="m-0 text-ambre">Objection non levée · « {x.objection.phrase} »</p>}
          {x.notes && <p className="m-0 whitespace-pre-line text-craie"><span className="text-brume">Notes · </span>{x.notes}</p>}
          <p className="m-0 text-[11px] tracking-[.16em] text-brume">TRANSCRIPTION</p>
          {x.transcription
            ? <p className="m-0 max-h-[360px] overflow-y-auto whitespace-pre-line rounded-[10px] border border-trait p-3 leading-[1.6] text-craie">{x.transcription}</p>
            : <p className="m-0 text-brume">{x.conversation ? "Pas gardée pour cet appel (elle l'est depuis le 13 octobre) : le résumé ci-dessus fait foi." : "Personne au bout du fil : rien à transcrire."}</p>}
        </div>
      )}
    </div>
  );
}

/** Le tiroir d'un agent ; aussi ouvert depuis le CRM (6 nov. 2026), `onCrm` y ajoute le lien vers sa ligne de Twenty. */
export function TiroirAgent({ id, onFermer, onCrm = null }) {
  const { data, isLoading } = useQuery({ queryKey: ["agent-appels", id], queryFn: () => base44.request("GET", `/api/prospection/agents/${id}/appels`) });
  const [ouverts, setOuverts] = useState(() => new Set());
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  const appels = data?.appels || [];
  const basculer = (k) => setOuverts((s) => { const t = new Set(s); if (t.has(k)) t.delete(k); else t.add(k); return t; });
  const tout = appels.length > 0 && ouverts.size === appels.length;
  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div className="absolute inset-0 bg-fond/60 backdrop-blur-[2px]" onClick={onFermer} />
      <aside role="dialog" aria-modal="true" aria-label="Fiche de l'agent" className="absolute inset-y-0 right-0 flex w-[640px] max-w-full flex-col overflow-y-auto border-l border-trait bg-rail px-7 pb-10 pt-5 animate-in slide-in-from-right duration-200 max-md:px-5">
        {onCrm && <button type="button" onClick={onCrm} className="mb-3 self-start p-0 text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Sa ligne dans Twenty CRM →</button>}
        <FicheContact depart={{ type: "agent", id }} onFermer={onFermer} />
        <div className="mt-8 flex items-baseline justify-between gap-3">
          <p className="m-0 text-[11px] uppercase tracking-[.16em] text-brume">Tous ses appels{appels.length ? ` · ${appels.length}` : ""}</p>
          {appels.length > 0 && <button type="button" onClick={() => setOuverts(tout ? new Set() : new Set(appels.map((x) => x.id)))} className="p-0 text-[12.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>{tout ? "Tout replier" : "Tout déplier"}</button>}
        </div>
        {isLoading ? <Chargement taille="petit" titre="Ses appels" />
          : !appels.length ? <p className="m-0 mt-2 text-[13.5px] text-brume">Aucun appel encore avec cet agent.</p>
            : <div className="mt-1 border-t border-trait">{appels.map((x) => <AppelEntier key={x.id} x={x} ouvert={ouverts.has(x.id)} onBasculer={() => basculer(x.id)} />)}</div>}
      </aside>
    </div>,
    document.body,
  );
}

const PAR_PAGE = 60;

// La vue Agents du Dashboard au dessin de la vue Clients (17 déc. 2026, Jules : « redesigne-les exactement comme dans la
// page client ») : la recherche, le statut et la vue en menus, les cartes ou le tableau, la colonne de droite collée.
// Puis (même jour, Jules : « on arrive, on voit mes agents, ceux qui ont envoyé des fiches ; pas leur tête ; à droite,
// Mes agents, Agents prospectés, Fiches au total ») : les agents de Twenty (GET /api/dashboard-equipe/agents), Mes agents
// d'abord ; un clic ouvre la fiche de l'agent, ses fiches envoyées dans le Résumé.
const CLE_VUE_AGENTS = "dashboard-agents-vue";
const GRILLE_AGENTS = "minmax(200px,1.3fr) minmax(160px,1fr) 140px 80px 130px 110px minmax(220px,2fr)";
// Mes agents : une fiche reçue par moi (la Mémoire) ; prospectés : appelés par moi, sans fiche ; Tous : toute l'équipe.
const FILTRES = [["mes", "Mes agents"], ["prospectes", "Agents prospectés"], ["tous", "Tous"]];
const garde = (k) => (a) => k === "tous" || (k === "mes" ? a.mes : a.prospecte);
const lundiIso = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString(); };
const ilYaCourt = (iso) => { const j = Math.floor((Date.now() - Date.parse(iso)) / 86400000); return j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} j`; };
const nbFiches = (n) => `${n} fiche${n > 1 ? "s" : ""}`;
const dateCourte = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

// La carte (17 déc. 2026, Jules : « juste un petit résumé dans chaque case, et en dessous un chiffre, derrière, avec l'effet
// du chiffre de la prospection ») : le nombre de fiches reçues en filigrane (Filigrane, son dégradé qui s'efface), centré, aligné en bas,
// sur deux chiffres (01, 02… 09) ; par-dessus, « Résumé › » puis le résumé, à la taille des lignes de la colonne de droite.
// Sans résumé, l'agence et la ville en gris.
const deuxChiffres = (n) => String(n || 0).padStart(2, "0");
// Qui le suit, d'après son adresse (« nora.l@klocka.immo » → « Nora ») ; rien : à personne (18 déc. 2026, Jules).
const prenomSuivi = (e) => { const p = String(e || "").split("@")[0].split(".")[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : null; };
function CarteAgentDashboard({ a, onOuvrir, chiffre }) {
  const repli = [a.agence, a.ville].filter(Boolean).join(" · ");
  return (
    <button type="button" onClick={onOuvrir || undefined} disabled={!onOuvrir} className="group flex min-w-0 flex-col text-left disabled:cursor-default" style={{ background: "transparent" }}>
      <span className="mb-2 flex min-w-0 items-baseline gap-2 px-1">
        <span className="truncate text-[15px] font-medium text-encre">{nomPropre(a.nom)}</span>
        {a.dernier_envoi && Date.now() - Date.parse(a.dernier_envoi) < 7 * 86400000 && <span className="flex-none text-[12.5px] text-pos">Nouvelle fiche</span>}
        <span className="ml-auto flex-none text-[12.5px] text-brume" title={a.suivi_par ? `Suivi par ${prenomSuivi(a.suivi_par)}` : "Suivi par personne"}>{prenomSuivi(a.suivi_par) || "À personne"}</span>
      </span>
      <span className="relative flex h-[170px] w-full flex-col overflow-hidden rounded-[18px] bg-carte p-4 transition-colors duration-200 group-hover:bg-carte-survol">
        <Filigrane className="bottom-[-6px] left-1/2 -translate-x-1/2 text-[128px]" style={{ lineHeight: 0.8 }}>{deuxChiffres(chiffre)}</Filigrane>
        {/* Le titre au dessin de TitreCarte, en span : la carte entière est déjà un bouton. */}
        <span className="relative z-10 inline-flex items-center gap-1.5 text-[17px] leading-6 text-ardoise transition-colors group-hover:text-encre">
          Résumé<ChevronRight aria-hidden className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" strokeWidth={2.4} />
        </span>
        <span className={`relative z-10 mt-2 line-clamp-4 text-[13.5px] leading-[1.5] ${a.resume ? "text-craie" : "text-brume"}`}>{a.resume || repli || "Pas encore de résumé."}</span>
      </span>
    </button>
  );
}

/**
 * Corriger la liste (18 déc. 2026, Jules : « comment tu sais que ce sont les bons agents de chacun ? on ne peut pas
 * supprimer ; j'en ai deux qui sont les mêmes ») : les trois points du survol d'un agent. « À qui est-il ? » pose son
 * référent (un agent = un analyste) ; « C'est le même que… » fusionne deux lignes en une (adresses, appels, fiches) ;
 * « Retirer de la liste » le cache sans rien supprimer. Côté serveur : server/dashboard-equipe.js.
 */
function MenuAgent({ a, agents, equipe, className = "" }) {
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(null); // null | "menu" | "qui" | "meme" | "retirer"
  const [q, setQ] = useState("");
  const [attente, setAttente] = useState(false);
  const ref = React.useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (ref.current && !ref.current.contains(e.target)) setOuvert(null); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(null); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const faire = async (chemin, corps, message) => {
    setAttente(true);
    try {
      await base44.request("POST", `/api/dashboard-equipe/agents/${chemin}`, { body: corps });
      toast.success(message);
      setOuvert(null);
      qc.invalidateQueries({ queryKey: ["dashboard-equipe-agents"] });
    } catch (e) { toast.error(e?.message || "Impossible."); } finally { setAttente(false); }
  };
  const infos = { nom: a.nom, agence: a.agence || null, ville: a.ville || null };
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const autres = mots.length ? agents.filter((x) => x.ref !== a.ref && mots.every((m) => sansAccents([x.nom, x.agence, x.email].filter(Boolean).join(" ")).includes(m))).slice(0, 6) : [];
  const ligne = "flex w-full items-center rounded-[10px] px-3 py-2 text-left text-[13.5px] text-encre transition-colors hover:bg-ctl disabled:opacity-40";
  return (
    <div ref={ref} className={className} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" onClick={() => setOuvert((o) => (o ? null : "menu"))} aria-label={`Corriger ${nomPropre(a.nom)}`} title="À qui, doublon, retirer"
        className={`grid h-7 w-7 place-items-center rounded-full text-ardoise transition-opacity hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 max-md:opacity-100 ${ouvert ? "opacity-100" : "opacity-0 group-hover/agent:opacity-100"}`} style={{ background: "transparent" }}>
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {ouvert && (
        <div className="absolute right-0 top-8 z-40 flex w-[260px] flex-col gap-1 rounded-[16px] border border-bord-doux bg-panel-solid p-2 shadow-[0_24px_60px_-18px_rgb(0_0_0/0.6)]">
          {ouvert === "menu" && <>
            <button type="button" className={ligne} style={{ background: "transparent" }} onClick={() => setOuvert("qui")}>À qui est cet agent ?</button>
            <button type="button" className={ligne} style={{ background: "transparent" }} onClick={() => setOuvert("meme")}>C'est le même que…</button>
            <button type="button" className={`${ligne} text-alerte`} style={{ background: "transparent" }} onClick={() => setOuvert("retirer")}>Retirer de la liste</button>
          </>}
          {ouvert === "qui" && <>
            <span className="px-3 pb-1 pt-1 text-[12px] text-ardoise">Son analyste : il sera dans ses agents à lui seul, ses relances aussi.</span>
            {(equipe || []).map((m) => <button key={m.email} type="button" disabled={attente} className={ligne} style={{ background: "transparent" }} onClick={() => faire("referent", { ref: a.ref, email: m.email, ...infos }, `${nomPropre(a.nom)} est à ${m.prenom}`)}>{m.prenom}</button>)}
            <button type="button" disabled={attente} className={`${ligne} text-ardoise`} style={{ background: "transparent" }} onClick={() => faire("referent", { ref: a.ref, email: null, ...infos }, "Il n'est à personne de l'équipe")}>Personne</button>
          </>}
          {ouvert === "meme" && <>
            <span className="px-3 pb-1 pt-1 text-[12px] text-ardoise">L'autre fiche de la même personne : les deux n'en feront qu'une.</span>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Son nom, son agence…" aria-label="Chercher l'autre agent"
              className="mx-1 mb-1 h-8 rounded-full border border-trait bg-transparent px-3 text-[13px] text-encre outline-none placeholder:text-brume focus:border-bord-doux max-md:text-[16px]" />
            {autres.map((x) => (
              <button key={x.ref} type="button" disabled={attente} className={`${ligne} flex-col items-start`} style={{ background: "transparent" }}
                onClick={() => faire("fusionner", { de: a.ref, vers: x.ref, nom_de: a.nom, nom_vers: x.nom }, `${nomPropre(a.nom)} et ${nomPropre(x.nom)} ne font plus qu'un`)}>
                <span className="truncate">{nomPropre(x.nom)}</span><span className="truncate text-[12px] text-brume">{[x.agence, x.email].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
            {mots.length > 0 && !autres.length && <span className="px-3 py-1 text-[12.5px] text-brume">Personne à ce nom dans la liste.</span>}
          </>}
          {ouvert === "retirer" && <>
            <span className="px-3 pb-1 pt-1 text-[12.5px] text-ardoise">Il ne sera plus dans la liste, pour toute l'équipe. Rien n'est supprimé.</span>
            <div className="flex gap-1.5 px-1 pb-1">
              <button type="button" disabled={attente} onClick={() => faire("retirer", { ref: a.ref, retire: true }, `${nomPropre(a.nom)} retiré de la liste`)} className="flex-1 rounded-full bg-alerte/15 px-3 py-1.5 text-[13px] text-alerte hover:bg-alerte/25 disabled:opacity-40">Retirer</button>
              <button type="button" onClick={() => setOuvert(null)} className="flex-1 rounded-full px-3 py-1.5 text-[13px] text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
            </div>
          </>}
        </div>
      )}
    </div>
  );
}

/**
 * Les chiffres en tête de la colonne, au dessin de ceux des clients (Portefeuille, 18 déc. 2026, Jules : « plus le
 * résumé ; les chiffres comme dans la partie client ») : les agents du filtre choisi, leurs fiches du mois, toutes leurs
 * fiches. Sans carte derrière, un trait fin entre les chiffres.
 */
function ChiffresAgents({ agents, tous }) {
  const somme = (k) => agents.reduce((t, a) => t + (a[k] || 0), 0);
  const fiches = somme(tous ? "fiches_equipe" : "fiches");
  const duMois = somme(tous ? "fiches_mois_equipe" : "fiches_mois");
  const chiffre = (valeur, mot) => (
    <span className="flex flex-none flex-col items-center gap-1 px-5 text-center">
      <span className="whitespace-nowrap text-[28px] font-medium tabular-nums leading-[1.1] tracking-[-0.01em] text-encre">{valeur}</span>
      <span className="whitespace-nowrap text-[13px] text-ardoise">{mot}</span>
    </span>
  );
  return (
    <div className="flex justify-center divide-x divide-trait py-1">
      {chiffre(agents.length, agents.length > 1 ? "agents" : "agent")}
      {chiffre(duMois ? `+${duMois}` : "0", "fiches ce mois-ci")}
      {chiffre(fiches, fiches > 1 ? "fiches au total" : "fiche au total")}
    </div>
  );
}

/**
 * Mes dernières fiches reçues (la Mémoire), la plus récente d'abord : de qui, quoi, quand ; un clic ouvre l'agent. Trois au
 * plus, sans « Voir plus » (18 déc. 2026, Jules : « on doit en voir au maximum 3 dans le truc de droite »).
 */
function DernieresFiches({ fiches, onOuvrir }) {
  const vus = fiches.slice(0, 3);
  return (
    <div className="flex flex-col rounded-[18px] bg-carte p-4">
      <TitreCarte>Dernières fiches</TitreCarte>
      {!fiches.length ? <span className="mt-2 text-[13.5px] text-brume">Aucune fiche reçue pour l'instant.</span> : (
        <span className="mt-2 flex flex-col">
          {vus.map((f) => (
            <button key={f.id} type="button" onClick={() => onOuvrir({ cle: f.agent_cle, nom: f.agent_nom, email: f.agent_email, agence: f.agence })} disabled={!f.agent_cle && !f.agent_email && !f.agent_nom}
              className="flex min-w-0 flex-col gap-0.5 border-t border-trait py-3 text-left first:border-t-0 first:pt-1 disabled:cursor-default" style={{ background: "transparent" }}>
              <span className="flex min-w-0 items-baseline justify-between gap-2">
                <span className="truncate text-[14px] text-encre">{nomPropre(f.agent_nom || "Agent inconnu")}</span>
                <span className="flex-none text-[12px] text-pos">{ilYaCourt(f.jour)}</span>
              </span>
              <span className="truncate text-[12.5px] text-ardoise">{[f.titre, f.ville].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

/** Ma semaine, en une phrase, sans IA : les fiches reçues depuis lundi, de combien d'agents, et la dernière. */
function SemaineAgents({ fiches }) {
  const debut = lundiIso().slice(0, 10);
  const semaine = fiches.filter((f) => String(f.jour || "") >= debut);
  const agents = new Set(semaine.map((f) => f.agent_cle || f.agent_nom)).size;
  const derniere = semaine[0];
  return (
    <div className="flex w-full flex-col rounded-[18px] bg-carte p-4">
      <TitreCarte>Cette semaine</TitreCarte>
      <span className="mt-2 text-[14px] leading-[1.55] text-craie">
        {!semaine.length ? "Aucune fiche reçue depuis lundi." : <>
          <span className="text-encre">{semaine.length} fiche{semaine.length > 1 ? "s" : ""}</span> reçue{semaine.length > 1 ? "s" : ""} depuis lundi, de{" "}
          <span className="text-encre">{agents} agent{agents > 1 ? "s" : ""}</span>.
          {derniere && <> La dernière : <span className="text-encre">{nomPropre(derniere.agent_nom || "un agent")}</span>, {ilYaCourt(derniere.jour)}.</>}
        </>}
      </span>
    </div>
  );
}

function VueAgents({ alignerSur, entete }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["dashboard-equipe-agents"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/agents"), staleTime: 60_000 });
  const agents = useMemo(() => data?.agents || [], [data]);
  const [filtre, setFiltre] = useState("mes");
  const [vue, setVueBrute] = useState(() => { try { return localStorage.getItem(CLE_VUE_AGENTS) === "tableau" ? "tableau" : "cartes"; } catch { return "cartes"; } });
  const setVue = (v) => { setVueBrute(v); try { localStorage.setItem(CLE_VUE_AGENTS, v); } catch { /* navigateur privé : le choix vaut pour la visite */ } };
  const [q, setQ] = useState("");
  const [panneau, setPanneau] = useState(true);
  const [combien, setCombien] = useState(PAR_PAGE);
  useEffect(() => { setCombien(PAR_PAGE); }, [q, filtre]);
  // Personne à son nom : on ouvre d'office sur tous les agents, une fois (18 déc. 2026, Jules : la vue vide n'aidait pas).
  const [bascule, setBascule] = useState(false);
  useEffect(() => {
    if (bascule || !data) return;
    setBascule(true);
    if (!agents.some(garde("mes")) && agents.length) setFiltre("tous");
  }, [data, agents, bascule]);
  // Un agent connu seulement par ses fiches s'ouvre aussi (18 déc. 2026, Jules : « plein d'agents où je ne peux pas
  // cliquer ») : sa ligne de Twenty est retrouvée, ou créée, au clic.
  const queryClient = useQueryClient();
  const [ouvre, setOuvre] = useState(null);
  const ouvrir = async (a) => {
    if (a.cle) { ouvrirFiche(a.cle, { nom: nomPropre(a.nom), onglet: "resume" }); return; }
    if (ouvre) return;
    setOuvre(a.id || a.email || a.nom);
    try {
      const r = await base44.request("POST", "/api/dashboard-equipe/agents/ouvrir", { body: { email: a.email || null, nom: a.nom || null, agence: a.agence || null, ville: a.ville || null, fiches: a.fiches_equipe || 0 } });
      ouvrirFiche(r.cle, { nom: nomPropre(r.nom), onglet: "resume" });
      if (r.cree) { toast.success(`${nomPropre(r.nom)} ajouté à Twenty`); queryClient.invalidateQueries({ queryKey: ["dashboard-equipe-agents"] }); }
    } catch (e) { toast.error(e?.message || "Cette fiche ne s'ouvre pas."); } finally { setOuvre(null); }
  };
  const fichesMoi = data?.fiches_moi || [];
  const filtres = FILTRES.map(([k, mot]) => [k, mot, data ? agents.filter(garde(k)).length : null]);
  const mots = sansAccents(q).split(/\s+/).filter(Boolean);
  const lignes = agents.filter(garde(filtre))
    .filter((a) => !mots.length || mots.every((m) => sansAccents([a.nom, a.agence, a.ville, a.email].filter(Boolean).join(" ")).includes(m)));
  const vues = lignes.slice(0, combien);

  return (
    <div className="flex items-stretch gap-0 max-lg:flex-col">
      <section className={`flex min-w-0 flex-1 flex-col gap-7 max-lg:pr-0 ${panneau ? "pr-6" : ""}`}>
        {entete}
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-full border border-trait px-4 focus-within:border-bord-doux">
            <Search className="h-3.5 w-3.5 flex-none text-ardoise" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un agent, une agence, une ville…" aria-label="Chercher un agent"
              className="w-full border-none bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          </label>
          <MenuChoix label="Quels agents" choix={filtres} valeur={filtre} onChoisir={setFiltre} />
          <MenuChoix label="Vue des agents" choix={[["tableau", "Tableau"], ["cartes", "Cartes"]]} valeur={vue} onChoisir={setVue} />
          <button type="button" onClick={() => setPanneau((o) => !o)} className="k-pastille-ronde k-pastille-ronde--texte max-lg:hidden" title={panneau ? "Fermer la colonne de droite" : "Ouvrir la colonne de droite"} aria-pressed={!panneau}>
            {panneau ? <PanelRightClose /> : <PanelRightOpen />}
          </button>
        </div>
        {error ? <p className="m-0 py-6 text-[14px] text-ardoise">{error.message || "Lecture des agents impossible."}</p>
          : isLoading && !data ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture des agents dans Twenty…</p>
          : !lignes.length ? (
            <div className="flex flex-col items-start gap-3 py-6">
              <p className="m-0 text-[14px] text-ardoise">
                {mots.length ? "Aucun agent ne correspond à cette recherche."
                  : filtre === "mes" ? "Aucun agent ne t'a encore envoyé de fiche. Tes agents arrivent ici dès leur première fiche."
                  : filtre === "prospectes" ? "Aucun agent prospecté pour l'instant." : "Aucun agent dans Twenty pour l'instant."}
              </p>
              {filtre !== "tous" && agents.length > 0 && <button type="button" onClick={() => setFiltre("tous")} className="k-btn k-btn--secondaire">Voir tous les agents ({agents.length})</button>}
            </div>
          )
          : vue === "cartes" ? (
            // Les cartes arrivent l'une après l'autre (18 déc. 2026, Jules : « des effets soft premium partout »).
            <div key={`cartes-${filtre}`} className={`k-doux-cascade grid items-start gap-x-3 gap-y-5 max-md:grid-cols-2 max-[480px]:grid-cols-1 ${panneau ? "grid-cols-4 max-2xl:grid-cols-3" : "grid-cols-5 max-2xl:grid-cols-4"}`}>
              {vues.map((a) => (
                <div key={a.ref || a.cle || a.id} className="group/agent relative min-w-0">
                  <CarteAgentDashboard a={a} chiffre={filtre === "tous" ? a.fiches_equipe : a.fiches} onOuvrir={() => ouvrir(a)} />
                  <MenuAgent a={a} agents={agents} equipe={data?.equipe} className="absolute right-2.5 top-[38px] z-20" />
                </div>
              ))}
            </div>
          ) : (
            <div key={`tableau-${filtre}`} className="k-doux overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div style={{ minWidth: 1080 }}>
                <div className="grid items-center gap-5 py-2.5 pl-3 text-[15px] text-ardoise" style={{ gridTemplateColumns: GRILLE_AGENTS }}>
                  <span>Agent</span><span>Agence</span><span>Ville</span><span className="text-right">Fiches</span><span>Dernière fiche</span><span>Suivi par</span><span>Résumé</span>
                </div>
                {vues.map((a) => (
                  <div key={a.ref || a.cle || a.id} role="button" tabIndex={0} onClick={() => ouvrir(a)} onKeyDown={(e) => { if (e.key === "Enter") ouvrir(a); }} className="group/agent mt-2 grid cursor-pointer items-center gap-5 rounded-[16px] bg-ligne py-3 pl-3 pr-3 text-[15px] leading-[22px] text-encre transition-colors hover:bg-ligne-survol"
                    style={{ gridTemplateColumns: GRILLE_AGENTS }}>
                    <span className="min-w-0 truncate">{nomPropre(a.nom)}</span>
                    <span className="min-w-0 truncate">{a.agence || ""}</span>
                    <span className="min-w-0 truncate text-ardoise">{a.ville || ""}</span>
                    <span className="text-right tabular-nums">{(filtre === "tous" ? a.fiches_equipe : a.fiches) || ""}</span>
                    <span className="whitespace-nowrap text-ardoise">{dateCourte(a.dernier_envoi)}</span>
                    <span className={`whitespace-nowrap ${a.suivi_par ? "text-encre" : "text-brume"}`}>{prenomSuivi(a.suivi_par) || "À personne"}</span>
                    <span className="flex min-w-0 items-center gap-2"><span className="min-w-0 flex-1 truncate text-[14px] text-ardoise" title={a.resume || ""}>{a.resume || ""}</span>
                      <MenuAgent a={a} agents={agents} equipe={data?.equipe} className="relative flex-none" /></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        {lignes.length > combien && (
          <button type="button" onClick={() => setCombien((n) => n + PAR_PAGE)} className="k-pastille-ronde k-pastille-ronde--texte self-center">
            Afficher {Math.min(PAR_PAGE, lignes.length - combien)} de plus · {lignes.length - combien} restants
          </button>
        )}
      </section>
      {panneau && (
        <ColonneCollante alignerSur={alignerSur}>
          <ChiffresAgents agents={agents.filter(garde(filtre))} tous={filtre === "tous"} />
          <DernieresFiches fiches={fichesMoi} onOuvrir={ouvrir} />
          <SemaineAgents fiches={fichesMoi} />
        </ColonneCollante>
      )}
    </div>
  );
}

// `integre` : le contenu seul, dans le Dashboard (16 déc. 2026, Jules : « le Dashboard, c'est le nouveau CRM de l'équipe ;
// Vue d'ensemble, Statistiques, Clients, puis Agents »).
export default function Agents({ integre = false, alignerSur = null, entete = null }) {
  if (integre) return <VueAgents alignerSur={alignerSur} entete={entete} />;
  return <PageAgents />;
}

function PageAgents() {
  const integre = false;
  const { data, isLoading, error } = useQuery({ queryKey: ["agents-liste"], queryFn: () => base44.request("GET", "/api/prospection/agents-liste") });
  const agents = useMemo(() => data?.agents || [], [data]);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState("contactes");
  const [combien, setCombien] = useState(PAR_PAGE);
  const [ouvert, setOuvert] = useState(() => new URLSearchParams(window.location.search).get("agent"));
  useEffect(() => { setCombien(PAR_PAGE); }, [recherche, filtre]);

  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  const lignes = agents
    .filter((a) => filtre === "tous" || (filtre === "contactes" ? a.appels > 0 || a.dernier_contact : a.statut === filtre))
    .filter((a) => !mots.length || mots.every((m) => sansAccents([a.nom, a.agence, a.ville, a.poste, a.telephone, a.email].filter(Boolean).join(" ")).includes(m)));
  const contactes = agents.filter((a) => a.appels > 0 || a.dernier_contact).length;

  if (error) return <div className="p-8"><p className="text-[13.5px] text-ardoise">{error.message || "Accès réservé."}</p></div>;
  return (
    <div className={integre ? "flex flex-col gap-6" : "mx-auto flex max-w-[1360px] flex-col gap-6 px-5 pb-16 pt-9 md:px-11 max-md:pt-6"}>
      <header className="flex flex-wrap items-baseline gap-3.5 md:pr-14">
        {!integre && <h1 className="k-titre-page m-0 text-encre">Agents</h1>}
        {agents.length > 0 && <span className="text-[15px] text-ardoise">{contactes} contactés · {agents.length} dans le carnet</span>}
      </header>
      <p className="m-0 -mt-3 text-[14px] text-ardoise">Un clic sur un agent : tout ce qui s'est dit avec lui, chaque appel en entier, et qui de l'équipe lui a parlé.</p>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-12 min-w-[240px] flex-1 items-center gap-3 rounded-full border border-trait bg-surface px-5 focus-within:border-bord-doux max-md:basis-full">
          <Search className="h-4 w-4 flex-none text-ardoise" />
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, agence, ville, téléphone…"
            className="w-full border-none bg-transparent text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        </div>
        {[["contactes", "Contactés"], ["envoie_des_fiches", "Envoient des fiches"], ["a_rappeler", "À rappeler"], ["tous", "Tous"]].map(([k, mot]) => (
          <button key={k} type="button" onClick={() => setFiltre(k)}
            className={`h-12 rounded-full border px-[18px] text-[15px] transition-colors max-md:h-10 max-md:px-4 max-md:text-[14px] ${filtre === k ? "border-encre bg-encre text-fond" : "border-trait bg-surface text-craie hover:border-bord-doux"}`}>{mot}</button>
        ))}
      </div>

      {isLoading && <Chargement taille="grand" />}
      {!isLoading && !lignes.length && <p className="m-0 rounded-[18px] border border-dashed border-trait p-12 text-center text-[15px] text-brume">Aucun agent ne correspond.</p>}
      {lignes.length > 0 && (
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-3">
          {/* Dans le Dashboard, la fiche unique de l'agent, ses champs du CRM modifiables sur place (16 déc. 2026, Jules). */}
          {lignes.slice(0, combien).map((a) => <CarteAgent key={a.id} a={a} onOuvrir={() => (integre ? ouvrirFiche(`agent:${a.id}`, { nom: a.nom }) : setOuvert(a.id))} />)}
        </div>
      )}
      {lignes.length > combien && (
        <button type="button" onClick={() => setCombien((n) => n + PAR_PAGE)} className="h-11 self-center rounded-full border border-trait px-6 text-[14px] text-craie hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
          Afficher {Math.min(PAR_PAGE, lignes.length - combien)} de plus · {lignes.length - combien} restants
        </button>
      )}
      {ouvert && <TiroirAgent id={ouvert} onFermer={() => setOuvert(null)} />}
    </div>
  );
}
