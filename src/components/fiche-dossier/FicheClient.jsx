import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { cleBarreCrm, lireBarreCrm } from "@/lib/crm-barre";
import { ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import CarteProjet, { chiffresDuProjet } from "@/components/projet/CarteProjet";
import { FenetreRendezVous } from "@/components/crm/RendezVous";
import { useFondFiche } from "@/lib/fond-fiche";

// Ce qui s'est dit sur un client, case par case et projet par projet (17 déc. 2026, Jules : « on voit budget, un chiffre,
// et dès qu'on clique dessus on doit voir ce qui s'est dit exactement » ; server/visio/rendez-vous-contexte.js).
export function useDitsClient(twentyId) {
  return useQuery({ queryKey: ["rendez-vous-dits", twentyId], queryFn: () => base44.request("GET", `/api/rendez-vous/dits?twenty_id=${encodeURIComponent(twentyId)}`), enabled: !!twentyId, staleTime: 60_000, retry: false });
}
const minute = (s) => (Number.isFinite(s) ? `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}` : null);
/** Les passages d'un ou plusieurs rendez-vous : la date et la sorte, ce qui s'est dit, la phrase exacte, le lien vers la transcription. */
export function CeQuiSestDit({ dits = [], avecValeur = false }) {
  const [ouvert, setOuvert] = useState(null); // { id, s }
  if (!dits.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {dits.map((d, i) => (
        <div key={`${d.seance_id}-${i}`} className="flex flex-col gap-1 border-t border-trait pt-3 first:border-t-0 first:pt-0">
          <span className="text-[12px] text-ardoise">{[d.le ? new Date(d.le).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : null, d.sorte, d.avis].filter(Boolean).join(" · ")}</span>
          {avecValeur && d.valeur && <span className="text-[13.5px] text-encre">{d.valeur}</span>}
          {d.dit && <p className="m-0 text-[13.5px] leading-[1.55] text-craie">{d.dit}</p>}
          {d.citation && <p className="m-0 text-[13.5px] italic leading-[1.55] text-ardoise">« {d.citation} »</p>}
          <button type="button" onClick={(e) => { e.stopPropagation(); setOuvert({ id: d.seance_id, s: d.s }); }}
            className="self-start p-0 text-[12.5px] text-encre hover:underline" style={{ background: "transparent" }}>
            Voir dans la transcription{minute(d.s) ? ` · ${minute(d.s)}` : ""}
          </button>
        </div>
      ))}
      {ouvert && <FenetreRendezVous id={ouvert.id} moment={ouvert.s} onFermer={() => setOuvert(null)} />}
    </div>
  );
}

// La fiche d'un client, à la planche /PlancheFicheClient (17 déc. 2026, Jules : « mets-le dans la bonne version en vrai,
// qu'on le teste en local ») : fond D (le panneau), le nom en haut à gauche avec son chevron, la photo à droite, rien sous
// le nom ; les onglets au milieu, Résumé · Fiche · Projets · Historique. Les pièces communes à la planche et à la vraie
// fiche vivent ici.

// Les tuiles de la Fiche lisent `affiche` et `brut` de l'écran du CRM, chargé à la demande (la page est lourde).
const TuilesCrm = lazy(() => import("@/pages/CrmTwenty").then((m) => ({ default: (props) => <FicheTuilesCrm {...props} affiche={m.affiche} brut={m.brut} /> })));

// sansChevron (18 déc. 2026, Jules : « trop de petits chevrons ») : le titre seul.
export function TitreChevron({ children, sansChevron = false }) {
  return (
    <h3 className="m-0 inline-flex items-center gap-1.5 text-[17px] font-normal leading-6 text-ardoise">
      {children}{!sansChevron && <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={2.4} />}
    </h3>
  );
}

const LIGNE = 24.75; // 15 px × 1,65
const FONDU = "linear-gradient(to bottom, black 55%, transparent 100%)";
/**
 * Un encart de texte au système des tuiles (17 déc. 2026, Jules) : trois lignes au repos, un clic n'importe où l'ouvre en
 * entier (glissade de 0,55 s, courbe qui ralentit), le « + » tourne en croix. `modifiable` : le crayon du survol rend le
 * texte modifiable sur place, sans cadre ; un clic ailleurs garde, Échap annule (rien ne s'enregistre au serveur).
 */
// `nu` : le texte sans carte autour (18 déc. 2026, Jules : « garde la même chose, modifie un peu le design du résumé ; pas
// de carte autour ») : ni fond, ni arrondi, ni retrait ; le titre et ses gestes sur une ligne, le texte dessous sur le fond
// de la fiche, ce qui suit séparé par un filet. Le résumé d'un client et celui d'un agent le prennent.
// `toujoursOuverte` (18 déc. 2026, Jules, le Résumé des fiches client et agent : « ouvert de base ; pas besoin de le fermer
// puis de recliquer ») : tout le texte d'emblée, ni clic pour ouvrir ou fermer, ni « + ».
export function CarteTexte({ titre, initial, modifiable = true, onEnregistrer = null, suite = null, nu = false, toujoursOuverte = false }) {
  const [texte, setTexte] = useState(initial);
  const [ouvertePosee, setOuverte] = useState(false);
  const ouverte = toujoursOuverte || ouvertePosee;
  const [edition, setEdition] = useState(false);
  const [brouillon, setBrouillon] = useState("");
  const [haut, setHaut] = useState(0);
  const corps = useRef(null);
  useLayoutEffect(() => { setTexte(initial); }, [initial]);
  useLayoutEffect(() => { if (corps.current) setHaut(corps.current.scrollHeight); }, [texte, edition]);
  const basculer = () => { if (!toujoursOuverte) setOuverte((o) => !o); };
  if (edition) {
    return (
      <section className={nu ? "flex flex-col" : "flex flex-col rounded-[18px] bg-seg-on px-5 py-4 ring-1 ring-encre/[0.14]"}>
        <TitreChevron>{titre}</TitreChevron>
        <textarea autoFocus value={brouillon} aria-label={titre}
          onChange={(e) => { setBrouillon(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
          ref={(el) => { if (el && !el.dataset.mesure) { el.dataset.mesure = "1"; el.style.height = `${el.scrollHeight}px`; } }}
          onBlur={() => { const t = brouillon.trim(); if (t && t !== texte) { setTexte(t); onEnregistrer?.(t); } setEdition(false); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setEdition(false); } }}
          className={`mt-2.5 block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-encre shadow-none outline-none ${nu ? "text-[16px] leading-[1.7]" : "text-[15px] leading-[1.65]"}`} />
      </section>
    );
  }
  return (
    <section role={toujoursOuverte ? undefined : "button"} tabIndex={toujoursOuverte ? undefined : 0} aria-expanded={toujoursOuverte ? undefined : ouverte} onClick={basculer} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) basculer(); }}
      className={`group relative ${toujoursOuverte ? "" : "cursor-pointer"} ${nu ? "" : `rounded-[18px] bg-carte px-5 py-4 transition-colors duration-300 ${toujoursOuverte ? "" : "hover:bg-carte-survol"}`}`}>
      <TitreChevron>{titre}</TitreChevron>
      <span className={`absolute flex items-center gap-0.5 ${nu ? "-top-0.5 right-0" : "right-3 top-3"}`}>
        {modifiable && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setBrouillon(texte); setOuverte(true); setEdition(true); }} aria-label={`Modifier « ${titre} »`} title="Modifier"
            className="grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        {!toujoursOuverte && (
          <span aria-hidden className="grid h-7 w-7 place-items-center text-ardoise">
            <Plus className="h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: ouverte ? "rotate(45deg)" : "none" }} />
          </span>
        )}
      </span>
      <div className="relative mt-2.5 overflow-hidden transition-[max-height] duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ maxHeight: ouverte ? (haut || 4000) : LIGNE * 3, ...(ouverte ? {} : { WebkitMaskImage: FONDU, maskImage: FONDU }) }}>
        {/* Au repos, la troisième ligne s'efface en fondu (un masque, pas un voile : le fond de la carte est translucide). */}
        <div ref={corps} className="flex flex-col gap-3">
          {String(texte || "").split(/\n\s*\n/).filter(Boolean).map((t, k) => <p key={k} className={`m-0 text-encre ${nu ? "text-[16px] leading-[1.7]" : "text-[15px] leading-[1.65]"}`}>{t}</p>)}
        </div>
      </div>
      {/* Ce qui suit le texte dans la même carte (le résumé d'un client : où on en est, 18 déc. 2026), toujours visible ; un
          clic dedans n'ouvre ni ne ferme le texte. */}
      {suite && <div className={`mt-7 cursor-default border-t pt-6 ${nu ? "border-divider" : "border-trait"}`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>{suite}</div>}
    </section>
  );
}

/** Les projets de la plateforme du plus proche au plus loin d'un budget (prix de revient), ceux qui ont une photo d'abord. */
export function useProjetsProches(budget) {
  return useQuery({
    queryKey: ["fiche-client-projets"],
    queryFn: () => base44.request("GET", "/api/projets/page?page=1"),
    staleTime: 5 * 60_000,
    enabled: budget !== null,
    select: (d) => (d?.projets || [])
      .filter((p) => !p.archived)
      .map((p) => ({ p, ecart: Math.abs((chiffresDuProjet(p).prixRevient || 0) - (budget || 0)), photo: p.photos?.length ? 0 : 1 }))
      .sort((a, b) => a.photo - b.photo || a.ecart - b.ecart)
      .map((x) => x.p),
  });
}
export const ouvrirProjet = (id) => window.open(`/AdminProjets?id=${id}`, "_blank");
export const jourCourt = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

// « Brief » à côté d'un projet présenté (21 déc. 2026, oui de Jules) : la feuille à lire juste avant l'appel, rouverte
// quand on veut dans un onglet, écrite par le code (server/brief-presentation.js, sans IA).
export function LienBrief({ projetId, cle = null, email = null }) {
  if (!projetId || !(cle || email)) return null;
  const params = new URLSearchParams({ projet: projetId, ...(cle ? { cle } : { email }) });
  return (
    <a href={`/Brief?${params}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} title="Le brief à lire avant l'appel"
      className="flex-none rounded-full border border-trait px-2.5 py-0.5 text-[13px] text-ardoise no-underline hover:border-bord-vif hover:text-encre">Brief</a>
  );
}

export function PiedPresente({ le, estimee, ouvert, onBasculer, brief = null }) {
  return (
    <span className="flex min-w-0 items-center justify-between gap-2">
      <span className="mr-auto truncate text-[13px] text-ardoise">Présenté le {jourCourt(le)}{estimee ? " (estimée)" : ""}</span>
      {brief}
      {onBasculer && (
        <button type="button" onClick={onBasculer} aria-expanded={ouvert} aria-label={ouvert ? "Fermer ce qu'il en a pensé" : "Voir ce qu'il en a pensé"} title="Ce qu'il en a pensé"
          className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <Plus className="h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: ouvert ? "rotate(45deg)" : "none" }} />
        </button>
      )}
    </span>
  );
}

/** Les projets assignés à un e-mail (journal des assignations du 11 déc. 2026, dates d'avant estimées), le plus récent d'abord. */
export function useProjetsPresentes(email) {
  return useQuery({
    queryKey: ["fiche-client-presentes", email],
    enabled: !!email,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await base44.request("GET", `/api/projets/assignations?du=2020-01-01&au=${new Date().toISOString().slice(0, 10)}`);
      const siennes = [...new Map((r?.lignes || []).filter((l) => l.email === email.toLowerCase() && l.existe).map((l) => [l.projet_id, l])).values()];
      const projets = await Promise.all(siennes.map((l) => base44.entities.Project.get(l.projet_id).catch(() => null)));
      return siennes.map((l, k) => ({ p: projets[k], le: l.le, estimee: l.estimee })).filter((x) => x.p);
    },
  });
}

const titrePresentes = (n) => (n ? `${n} projet${n > 1 ? "s" : ""} présenté${n > 1 ? "s" : ""}` : "Projets présentés");

/** L'onglet Projets d'un vrai client : les cartes de la page Projets et la date de présentation sous chacune. */
// Le « + » sous un projet ouvre ce qui s'en est dit en présentation (17 déc. 2026, Jules : « sur chaque projet présenté,
// je ne sais pas ce qui est dit ») ; les biens dont on a parlé sans projet dans Klocka suivent, sous la grille.
function ProjetAvecDits({ x, dits, cle = null, email = null }) {
  const [ouvert, setOuvert] = useState(false);
  const [vu, setVu] = useState(false);
  return (
    <>
    {vu && <OuvrirPresente cle={cle} projet={{ id: x.p.id, nom: x.p.titre || x.p.nom || "Projet", dits }} onFermer={() => setVu(false)} />}
    <CarteProjet project={x.p} compacte onOuvrir={() => setVu(true)}
      pied={<PiedPresente le={x.le} estimee={x.estimee} ouvert={ouvert} brief={<LienBrief projetId={x.p.id} cle={cle} email={email} />} onBasculer={dits.length ? () => setOuvert((o) => !o) : null} />}
      dessous={dits.length > 0 ? <Depli ouvert={ouvert}><div role="menu" className="cursor-auto px-[18px] pb-4 pt-1"><CeQuiSestDit dits={dits} /></div></Depli> : null} />
    </>
  );
}

/**
 * Un clic sur un projet présenté (18 déc. 2026, Jules : « ça nous redirige vers le projet, c'est pas ce que je veux ; je
 * veux que ça ouvre le truc avec la partie gauche et la partie droite ») : la présentation où il en a parlé, la plus
 * récente, résumé à gauche et transcription à droite, au moment du projet ; sans visio sur ce projet, ce qu'on sait de
 * lui (FenetreProjetPresente). La page du projet reste à un clic, « Le projet », dans l'en-tête.
 */
function OuvrirPresente({ cle, projet, onFermer }) {
  const d = [...(projet.dits || [])].filter((x) => x.seance_id).sort((a, b) => String(b.le || "").localeCompare(String(a.le || "")))[0];
  const seul = !d && !cle;
  useEffect(() => { if (seul) { if (projet.id) ouvrirProjet(projet.id); onFermer(); } }, [seul, projet.id, onFermer]);
  if (d) return <FenetreRendezVous id={d.seance_id} moment={Number.isFinite(d.s) ? d.s : null} projet={{ id: projet.id, nom: projet.nom }} onFermer={onFermer} />;
  if (cle) return <FenetreProjetPresente cle={cle} projet={projet} onFermer={onFermer} />;
  return null;
}
function OngletProjetsClient({ email, twentyId = null }) {
  const q = useProjetsPresentes(email);
  const dq = useDitsClient(twentyId);
  const liste = q.data || [];
  const projetsDits = dq.data?.projets || [];
  const ids = new Set(liste.map((x) => x.p.id));
  const autres = projetsDits.filter((d) => !d.projet_id || !ids.has(d.projet_id));
  return (
    <section className="flex flex-col gap-8">
      <div>
        <TitreChevron>{titrePresentes(liste.length)}</TitreChevron>
        {!email ? <p className="m-0 mt-3 text-[14px] text-ardoise">Pas d'e-mail sur sa fiche : impossible de retrouver ses projets.</p>
          : q.isLoading ? <p className="m-0 mt-3 text-[14px] text-ardoise">Lecture des projets…</p>
          : !liste.length ? <p className="m-0 mt-3 text-[14px] text-ardoise">Aucun projet ne lui a encore été présenté.</p>
          : (
            <div className="mt-3 grid grid-cols-3 items-start gap-4 max-lg:grid-cols-2 max-md:grid-cols-1">
              {liste.map((x) => <ProjetAvecDits key={x.p.id} x={x} email={email} cle={twentyId ? `twenty:clients:${twentyId}` : null} dits={projetsDits.filter((d) => d.projet_id === x.p.id)} />)}
            </div>
          )}
      </div>
      {autres.length > 0 && (
        <div>
          <TitreChevron>Autres biens dont on a parlé</TitreChevron>
          <div className="mt-3 grid grid-cols-2 items-start gap-4 max-md:grid-cols-1">
            {autres.map((d, i) => (
              <div key={`${d.seance_id}-${i}`} className="flex flex-col gap-2 rounded-[16px] bg-carte px-4 py-3.5">
                <span className="text-[15px] text-encre">{d.nom}</span>
                <CeQuiSestDit dits={[d]} />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Où on en est avec le client, dans la carte du résumé même (18 déc. 2026, Jules : « pourquoi deux trucs, Résumé et Où on
 * en est ? une seule carte Résumé avec toutes les informations importantes ») ; d'abord (même jour, Jules : « on lui a présenté des biens, est-ce qu'il y a eu
 * une offre » ; « sous les projets présentés, voir leur avis et la transcription ») : écrit par le serveur sans IA
 * (server/fiche-dossier/ou-on-en-est.js). Chaque projet présenté s'ouvre d'un clic : ce qu'il en a dit, la phrase
 * exacte, « Voir dans la transcription ». Le budget estimé d'après les projets, seulement quand sa case est vide.
 */
// 18 déc. 2026, Jules : rien entre le texte du résumé et « Projets présentés », titré comme « Résumé » (chevron, même taille,
// même couleur), les lignes sans trait entre elles. Les lignes rendez-vous, offres et budget estimé ne s'affichent plus ici
// (le budget estimé reste dans la case Budget du CRM).
function OuOnEnEst({ o, cle = null }) {
  const [ouvert, setOuvert] = useState(null); // le projet ouvert
  // Trois au plus, « Voir plus » pour le reste (18 déc. 2026, Jules).
  const [tous, setTous] = useState(false);
  if (!o) return null;
  const projets = o.projets_presentes || [];
  const montres = tous ? projets : projets.slice(0, 3);
  return (
    <div className="flex flex-col">
      <div className="flex flex-col">
        <TitreChevron sansChevron>{projets.length > 1 ? "Projets présentés" : "Projet présenté"}</TitreChevron>
        {!projets.length && <p className="m-0 mt-2.5 text-[15px] leading-[1.65] text-ardoise">Aucun projet présenté pour l'instant.</p>}
        {projets.length > 0 && <span className="h-1" />}
        {/* Un clic ouvre le projet présenté (18 déc. 2026, Jules) : ce qu'il en a dit en visio, puis ses interactions sur
            la plateforme et leur résumé (FenetreProjetPresente). */}
        {montres.map((p, i) => (
          <div key={`${p.id || p.nom}-${i}`} className="flex w-full min-w-0 items-center gap-3">
          <button type="button" onClick={() => setOuvert(p)}
            className="group/pp flex min-w-0 flex-1 items-center gap-3 py-2 text-left" style={{ background: "transparent" }}>
            {/* Le nom et le chevron seulement (18 déc. 2026, Jules : ni « assigné le … », ni l'avis « réservé », « intéressé »). */}
            <span className="min-w-0 flex-1 truncate text-[14.5px] text-encre group-hover/pp:underline">{p.nom}{p.prix ? <span className="text-ardoise"> · {p.prix}</span> : null}</span>
            {/* Un « + » à la place du chevron (18 déc. 2026, Jules). */}
            <Plus aria-hidden className="h-4 w-4 flex-none text-ardoise" />
          </button>
          <LienBrief projetId={p.id} cle={cle} />
          </div>
        ))}
        {projets.length > 3 && (
          <button type="button" onClick={() => setTous((v) => !v)} className="self-start pt-1 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            {tous ? "Voir moins" : `Voir plus (${projets.length - 3})`}
          </button>
        )}
      </div>
      {ouvert && <OuvrirPresente cle={cle} projet={ouvert} onFermer={() => setOuvert(null)} />}
    </div>
  );
}

/**
 * Un projet présenté, ouvert (18 déc. 2026, Jules : « on clique : exactement ce qu'il a dit pendant la visio, s'il y en a
 * eu ; sinon, aucune transcription possible ; en dessous, ses interactions et un résumé de ses interactions sur la
 * plateforme »). Lu par /api/fiche-dossier/projet-presente, sans IA.
 */
function FenetreProjetPresente({ cle, projet, onFermer }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["projet-presente", cle, projet.id, projet.nom],
    queryFn: () => base44.request("GET", `/api/fiche-dossier/projet-presente?${new URLSearchParams({ cle, projet: projet.id || "", nom: projet.nom || "" })}`),
    staleTime: 60_000,
  });
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  const it = data?.interactions;
  const [rdv, setRdv] = useState(null);
  const fond = useFondFiche();
  const jour = (iso) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-6 max-md:p-2" style={fond.voile} onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div role="dialog" aria-modal="true" aria-label={projet.nom} className="relative flex max-h-[880px] w-full max-w-[760px] flex-col overflow-hidden" style={fond.panneau}>
        {fond.halo && <div aria-hidden className="pointer-events-none absolute" style={fond.halo} />}
        <div className="relative flex items-start justify-between gap-4 border-b border-trait px-6 pb-4 pt-5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] text-ardoise">Projet présenté{projet.prix ? ` · ${projet.prix}` : ""}</span>
            <h2 className="k-section-titre m-0 truncate">{projet.nom}</h2>
          </div>
          <div className="flex flex-none items-center gap-2">
            {data?.projet?.id && <button type="button" onClick={() => ouvrirProjet(data.projet.id)} className="inline-flex h-9 items-center gap-1 rounded-full border border-trait px-4 text-[13.5px] text-encre hover:border-bord-vif" style={{ background: "transparent" }}>Le projet<ChevronRight className="h-3.5 w-3.5" /></button>}
            <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-col gap-8 overflow-y-auto px-6 py-5">
          {isLoading ? <p className="m-0 text-[14px] text-ardoise">Lecture…</p>
            : error ? <p className="m-0 text-[14px] text-alerte">{error.message || "Lecture impossible."}</p>
            : (
              <>
                <section className="flex flex-col gap-3">
                  <TitreChevron>Ce qu'il en a dit en visio</TitreChevron>
                  {/* Le rendez-vous entier d'un clic (18 déc. 2026, Jules : « pas facile d'y accéder ; je veux voir le résumé à
                      gauche et la transcription à droite ») : un bouton par visio où il en a parlé. */}
                  {data.dits.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {[...new Map(data.dits.filter((d) => d.seance_id).map((d) => [d.seance_id, d])).values()].map((d) => (
                        <button key={d.seance_id} type="button" onClick={() => setRdv(d.seance_id)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-encre px-4 text-[13.5px] text-fond transition-opacity hover:opacity-90">
                          Ouvrir {d.sorte ? `la ${String(d.sorte).toLowerCase()}` : "le rendez-vous"}{d.le ? ` du ${new Date(d.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : ""}<ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </div>
                  )}
                  {data.dits.length ? <div className="rounded-[18px] bg-carte p-4"><CeQuiSestDit dits={data.dits} /></div>
                    : <p className="m-0 text-[14px] leading-[1.55] text-ardoise">
                        {!data.visios ? "Aucune visio avec ce client : aucune transcription possible."
                          : data.visios_lues < data.visios ? `Rien sur ce projet dans les visios lues (${data.visios_lues} sur ${data.visios} ; les autres ne sont pas encore lues).`
                          : `Ce projet n'est pas évoqué dans ses ${data.visios} visio${data.visios > 1 ? "s" : ""} : aucune transcription sur ce projet.`}
                      </p>}
                </section>
                <section className="flex flex-col gap-3">
                  <TitreChevron>Sur la plateforme</TitreChevron>
                  <p className="m-0 text-[14.5px] leading-[1.55] text-encre">{it?.resume}</p>
                  {it?.visites?.length > 0 && (
                    <div className="flex flex-col rounded-[18px] bg-carte px-4 py-1">
                      {it.visites.map((x, i) => (
                        <div key={`${x.le}-${i}`} className="flex items-baseline justify-between gap-3 border-t border-trait py-2.5 text-[13.5px] first:border-t-0">
                          <span className="text-encre">{jour(x.le)}<span className="text-ardoise"> · {heure(x.le)}</span></span>
                          <span className="text-ardoise">{x.temps}{x.simulateur ? ` · simulateur ${x.simulateur}` : ""}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
        </div>
      </div>
      {rdv && <FenetreRendezVous id={rdv} onFermer={() => setRdv(null)} />}
    </div>,
    document.body,
  );
}

function OngletResumeClient({ texte, budget, chargement, onResume, ouOnEnEst = null, cle = null }) {
  const proches = useProjetsProches(budget || 0);
  const projets = budget ? (proches.data || []).slice(0, 3) : [];
  return (
    <div className="flex flex-col gap-8">
      {chargement && !texte ? <p className="m-0 text-[14px] text-brume">Le résumé se prépare…</p>
        : <CarteTexte nu toujoursOuverte titre="Résumé" initial={texte || "Pas encore de résumé."} onEnregistrer={onResume}
            suite={ouOnEnEst ? <OuOnEnEst o={ouOnEnEst} cle={cle} /> : null} />}
      <section>
        <TitreChevron sansChevron>Projets qui lui correspondent</TitreChevron>
        {!budget ? <p className="m-0 mt-3 text-[14px] text-ardoise">Pas de budget sur sa fiche : rien à rapprocher.</p>
          : (
            <div className="mt-3 grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-md:grid-cols-1">
              {projets.map((p) => <CarteProjet key={p.id} project={p} compacte onOuvrir={() => ouvrirProjet(p.id)} />)}
              {proches.isLoading && <p className="col-span-full m-0 text-[14px] text-ardoise">Lecture des projets…</p>}
            </div>
          )}
      </section>
    </div>
  );
}

// « Détails » au lieu de « Fiche » (17 déc. 2026, Jules : « ça fait doublon avec les fiches »).
export const ONGLETS_CLIENT = ["Résumé", "Détails", "Projets", "Historique"];

/**
 * La vraie fiche d'un client. `v` : la vue de la fiche ; `crm` : { singulier, id } de sa ligne Twenty ; `email` ; `resume` :
 * le texte du résumé ; `actions` : les gestes de l'en-tête (trois points, fermer), posés à droite de la photo.
 * `historique` : l'onglet Historique, préparé par l'appelant (Historique, plus bas : appels et journal mêlés).
 */
/**
 * Le nom en tête de la fiche, renommé sur place (18 déc. 2026, Jules : « on doit pouvoir tout modifier, même le nom ») :
 * le crayon du survol ; Entrée ou un clic ailleurs garde, Échap annule. Gardé sur la fiche et, quand elle a sa ligne,
 * dans le champ principal de Twenty.
 */
const nomLisible = (nom) => String(nom || "").split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join("");
function NomDeLaFiche({ v, crm, principal }) {
  const queryClient = useQueryClient();
  const [edition, setEdition] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [pose, setPose] = useState(null);
  const m = useMutation({
    mutationFn: async (nom) => {
      await base44.request("PUT", "/api/fiche-dossier/fiche/nom", { body: { cle: v.cle, nom } });
      if (crm && principal) await base44.request("PATCH", `/api/crm/ecran/${crm.singulier}/${crm.id}`, { body: { champ: principal, valeur: nom } });
      return nom;
    },
    onMutate: (nom) => setPose(nom),
    onSuccess: () => {
      for (const k of [["planche-fiche"], ["fiche-dossier"], ["crm-fiche"], ["dashboard-equipe-clients"], ["dashboard-equipe-agents"], ["crm-page"]]) queryClient.invalidateQueries({ queryKey: k });
      toast.success("Nom changé");
    },
    onError: (e) => { setPose(null); toast.error(e?.message || "Le nom n'a pas été changé."); },
  });
  const nom = pose || v.nom;
  // « Bruno THIRIET » → « Bruno Thiriet », comme sur les cartes (18 déc. 2026, Jules) ; le nom gardé ne change pas.
  const nomVu = nomLisible(nom);
  if (edition) {
    const garder = () => { setEdition(false); const t = saisie.replace(/\s+/g, " ").trim(); if (t && t !== nom) m.mutate(t); };
    return (
      <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} onBlur={garder} aria-label="Nom de la fiche"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); garder(); } else if (e.key === "Escape") setEdition(false); }}
        className="m-0 min-w-0 flex-1 border-0 bg-transparent p-0 font-titre text-[22px] font-medium leading-tight text-encre shadow-none outline-none" />
    );
  }
  return (
    <div className="group/nom flex min-w-0 items-center gap-1.5">
      {/* Plus petit (18 déc. 2026, Jules : « le nom en haut à gauche de la carte, plus petit ») : 22 px au lieu de 30. */}
      <h2 className="m-0 truncate font-titre text-[22px] font-medium leading-tight text-encre">{nomVu}</h2>
      <button type="button" onClick={() => { setSaisie(nomVu || ""); setEdition(true); }} aria-label="Renommer la fiche" title="Renommer"
        className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 group-hover/nom:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
        <Pencil className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * Un agent du carnet sans ligne dans le CRM (18 déc. 2026, Jules : « le Détails d'un agent comme celui d'un client,
 * synchronisé avec le CRM ») : un clic la retrouve dans Twenty (adresse, puis nom), sinon la crée ; la fiche se relit
 * alors avec ses champs de Twenty, modifiables. Jamais d'office.
 */
function MettreAuCrm({ cle }) {
  const queryClient = useQueryClient();
  const m = useMutation({
    mutationFn: () => base44.request("POST", "/api/fiche-dossier/agent/au-crm", { body: { cle } }),
    onSuccess: (r) => {
      for (const k of [["planche-fiche"], ["fiche-dossier"], ["dashboard-equipe-agents"], ["crm-page"]]) queryClient.invalidateQueries({ queryKey: k });
      toast.success(r.cree ? "Agent ajouté au CRM" : "Agent relié à sa ligne du CRM");
    },
    onError: (e) => toast.error(e?.message || "L'agent n'a pas été mis au CRM."),
  });
  return (
    <div className="flex flex-col items-start gap-3 px-1">
      <p className="m-0 text-[14px] text-ardoise">Cet agent n'a pas encore de ligne dans le CRM.</p>
      <button type="button" onClick={() => m.mutate()} disabled={m.isPending} className="k-pastille-ronde k-pastille-ronde--texte flex-none disabled:opacity-60">
        {m.isPending ? "Recherche dans le CRM…" : "Mettre au CRM"}
      </button>
    </div>
  );
}

export function FicheClientVue({ v, crm, email, resume, chargementResume, actions, historique, ongletDepart = null,
  onglets = ONGLETS_CLIENT, resumeContenu = null, autres = {}, rangement = null, detailsAvant = null, detailsApres = null, estimations: estimationsEnPlus = {} }) {
  // `onglets`, `resumeContenu`, `autres` (un onglet de plus par nom) et `rangement` (les parties des tuiles) : la fiche d'un
  // agent reprend celle d'un client avec les siens (FicheAgentVue, plus bas ; 17 déc. 2026, Jules).
  // Une fiche s'ouvre sur le Résumé (17 déc. 2026, Jules : « quand on ouvre une carte, ça doit ouvrir le résumé »).
  const depart = { crm: "Détails", strategie: "Historique", historique: "Historique", dossiers: onglets[2], resume: "Résumé" }[ongletDepart] || "Résumé";
  const [onglet, setOnglet] = useState(depart);
  const fiche = useQuery({ queryKey: ["crm-fiche", crm?.singulier, crm?.id], queryFn: () => base44.request("GET", `/api/crm/ecran/${crm.singulier}/${crm.id}`), enabled: !!crm, staleTime: 30_000 });
  const budget = crm ? (Number(fiche.data?.fiche?.budget) || null) : null;
  const mail = email || fiche.data?.fiche?.eMail?.primaryEmail || "";
  const barre = useQuery({ queryKey: cleBarreCrm(), queryFn: lireBarreCrm, staleTime: 120_000, retry: false, enabled: !!crm });
  const objetCrm = (barre.data?.dossiers || []).flatMap((d) => d.objets || []).find((o) => o.singulier === crm?.singulier) || null;
  const onResume = useEnregistrerResume(v.cle);
  return (
    <div className="flex min-h-full flex-col">
      {/* L'en-tête à la Revolut : le nom en haut à gauche, un chevron à sa droite ; la photo et les gestes à droite. */}
      {/* La tête à gauche du nom, en haut à gauche (17 déc. 2026, Jules) ; les gestes à droite. */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="grid h-11 w-11 flex-none place-items-center overflow-hidden rounded-full font-titre text-[15px] text-encre ring-1 ring-encre/10"
            style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
            {v.photo ? <img src={v.photo} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover object-[50%_25%]" /> : String(v.nom || "").split(/\s+/).map((m) => m[0]).join("").slice(0, 2).toUpperCase()}
          </span>
          <NomDeLaFiche v={v} crm={crm} principal={objetCrm?.principal || null} />
        </div>
        <div className="flex flex-none items-start gap-2">{actions}</div>
      </div>
      {/* Les onglets au milieu (17 déc. 2026, Jules). */}
      <div role="tablist" aria-label="Les onglets de la fiche" className="mt-6 flex items-center justify-center gap-1.5">
        {onglets.map((o) => <button key={o} type="button" role="tab" aria-selected={o === onglet} onClick={() => setOnglet(o)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{o}</button>)}
      </div>
      <div className="mt-6">
        {onglet === "Résumé" && (resumeContenu || <OngletResumeClient texte={resume} budget={budget} chargement={chargementResume} onResume={onResume} ouOnEnEst={v.ou_on_en_est || null} cle={v.cle} />)}
        {onglet === "Détails" && detailsAvant}
        {onglet === "Détails" && (crm
          ? <Suspense fallback={<p className="m-0 text-[13.5px] text-brume">Lecture de la fiche du CRM…</p>}><TuilesCrm crm={crm} objet={objetCrm} rangement={rangement} estimations={{ ...estimationsEnPlus, ...(v.ou_on_en_est?.budget_estime ? { budget: `${v.ou_on_en_est.budget_estime.texte}, d'après ${v.ou_on_en_est.budget_estime.projets > 1 ? "les projets présentés" : "le projet présenté"}` } : {}) }} /></Suspense>
          : v.genre === "agent" && String(v.cle || "").startsWith("agent:") ? <MettreAuCrm cle={v.cle} />
            : <p className="m-0 text-[14px] text-ardoise">{v.genre === "agent" ? "Cet agent" : "Ce client"} n'a pas encore de ligne dans le CRM.</p>)}
        {onglet === "Détails" && detailsApres}
        {onglet === "Projets" && !autres.Projets && <OngletProjetsClient email={mail} twentyId={crm?.singulier === "clients" ? crm.id : null} />}
        {autres[onglet]}
        {onglet === "Historique" && historique}
      </div>
    </div>
  );
}

/* ───────────────────────── L'Historique ───────────────────────── */

const moisDe = (iso) => { const t = iso ? new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric" }) : "Sans date"; return t.charAt(0).toUpperCase() + t.slice(1); };
const glisse = "transition-[grid-template-rows] duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

/** Ce qui s'ouvre sous une ligne, à la glissade des tuiles. */
function Depli({ ouvert, children }) {
  return (
    <div className={`grid ${glisse}`} style={{ gridTemplateRows: ouvert ? "1fr" : "0fr" }}>
      <div className="min-h-0 overflow-hidden">
        <div className="transition-[opacity,transform] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ opacity: ouvert ? 1 : 0, transform: ouvert ? "translateY(0)" : "translateY(-4px)", transitionDelay: ouvert ? "90ms" : "0ms" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Un appel ouvert : son résumé, puis « Lire la transcription » qui déplie la transcription entière, minutée.
 * `repliques` : [{ n, nom, client, minute, texte }].
 */
export function DetailAppel({ resume, repliques = [], chargement = false }) {
  const [transcription, setTranscription] = useState(false);
  if (chargement) return <p className="m-0 text-[14px] text-brume">Lecture de l'appel…</p>;
  return (
    <div className="flex flex-col gap-3">
      {resume ? <p className="m-0 text-[14.5px] leading-[1.6] text-encre [text-wrap:pretty]">{resume}</p>
        : <p className="m-0 text-[14px] text-ardoise">Pas de résumé pour cet appel : la transcription seule.</p>}
      {repliques.length > 0 && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); setTranscription((o) => !o); }} aria-expanded={transcription}
            className="inline-flex w-fit items-center gap-1 text-[13.5px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            {transcription ? "Masquer la transcription" : "Lire la transcription"}
            <ChevronRight aria-hidden className="h-3.5 w-3.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" strokeWidth={2.4} style={{ transform: transcription ? "rotate(90deg)" : "none" }} />
          </button>
          {/* Rendue seulement ouverte (18 déc. 2026, Jules : « Masquer la transcription ne marche pas ») : plus de glissade
              imbriquée dans celle de la ligne, la transcription part dès qu'on la masque. */}
          {transcription && (
            <div className="flex flex-col gap-3 border-t border-trait pt-3" onClick={(e) => e.stopPropagation()}>
              {repliques.map((r) => (
                <div key={r.n} className="flex flex-col gap-0.5">
                  <span className="flex items-baseline gap-2 text-[12.5px]">
                    <span className={r.client ? "text-encre" : "text-ardoise"}>{r.nom}</span>
                    {r.minute && <span className="tabular-nums text-brume">{r.minute}</span>}
                  </span>
                  <p className={`m-0 text-[14.5px] leading-[1.55] [text-wrap:pretty] ${r.client ? "text-encre" : "text-craie"}`}>{r.texte}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const minuteDe = (t, debut) => { if (!t || !debut) return null; const s = Math.max(0, Math.round((Date.parse(t) - Date.parse(debut)) / 1000)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
/** Un appel enregistré, lu seulement quand on l'ouvre. */
function DetailAppelReel({ cle, nom, id }) {
  const q = useQuery({ queryKey: ["fiche-strategie", cle, id], queryFn: () => base44.request("GET", `/api/fiche-dossier/strategie?cle=${encodeURIComponent(cle)}&nom=${encodeURIComponent(nom || "")}&id=${encodeURIComponent(id)}`), staleTime: 60_000 });
  const s = q.data?.seance;
  if (q.isError) return <p className="m-0 text-[14px] text-alerte">{q.error?.message || "Cet appel ne se lit pas."}</p>;
  const prenom = String(s?.client || nom || "").split(/\s+/)[0] || "Le client";
  return <DetailAppel chargement={q.isLoading} resume={s?.resume || ""} repliques={(s?.repliques || []).map((r) => ({ n: r.n, nom: r.qui === "client" ? prenom : s.par, client: r.qui === "client", minute: minuteDe(r.t, s.le), texte: r.texte }))} />;
}

/**
 * Une ligne de l'historique, au système des tuiles : la date à gauche, ce qui s'est passé, et dessous la sorte, la durée,
 * qui ; un clic n'importe où l'ouvre (le « + » tourne en croix). La croix du survol la retire, quand c'est permis.
 */
function LigneHistorique({ e }) {
  const [ouvert, setOuvert] = useState(false);
  const plus = !!(e.detail || e.appel || e.lignes?.length);
  const basculer = () => { if (plus) setOuvert((o) => !o); };
  return (
    <div className={`group relative rounded-[16px] bg-carte transition-colors duration-300 hover:bg-carte-survol ${plus ? "cursor-pointer" : ""}`}
      role={plus ? "button" : undefined} tabIndex={plus ? 0 : undefined} aria-expanded={plus ? ouvert : undefined}
      onClick={basculer} onKeyDown={(k) => { if (k.key === "Enter" && k.target === k.currentTarget) basculer(); }}>
      <div className="flex min-w-0 flex-col px-4 py-3 pr-20">
        <span className="text-[12.5px] tabular-nums text-ardoise">{[e.le ? jourCourt(e.le) : null, e.sous].filter(Boolean).join(" · ")}</span>
        <span className="mt-0.5 line-clamp-2 text-[15.5px] leading-[1.4] text-encre">{e.titre}</span>
      </div>
      <span className="absolute right-2.5 top-2.5 flex items-center gap-0.5">
        {e.onRetirer && (
          <button type="button" onClick={(k) => { k.stopPropagation(); e.onRetirer(); }} aria-label={`Retirer de l'historique : ${e.titre}`} title="Retirer de l'historique"
            className="grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {plus && (
          <span aria-hidden className="grid h-7 w-7 place-items-center text-ardoise">
            <Plus className="h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: ouvert ? "rotate(45deg)" : "none" }} />
          </span>
        )}
      </span>
      {plus && (
        <Depli ouvert={ouvert}>
          <div className="pb-4 pl-4 pr-5">
            {e.detail || (e.appel && ouvert && <DetailAppelReel {...e.appel} />)
              || <div className="flex flex-col gap-1">{(e.lignes || []).map((l, k) => <p key={k} className="m-0 text-[14px] leading-[1.55] text-craie">{l}</p>)}</div>}
          </div>
        </Depli>
      )}
    </div>
  );
}

/**
 * L'Historique d'un client (17 déc. 2026, Jules : « je veux l'historique ») : appels, visios, mails, notes, signatures sur
 * une seule liste, la plus récente d'abord, rangée par mois. Un appel s'ouvre sur son résumé, puis sa transcription.
 * `entrees` : [{ id, le, titre, sous, detail?, appel?: { cle, nom, id }, lignes?, onRetirer? }].
 */
export function Historique({ entrees, chargement = false }) {
  if (chargement) return <p className="m-0 text-[14px] text-brume">Lecture de l'historique…</p>;
  if (!entrees.length) return <p className="m-0 text-[14px] text-ardoise">Rien encore dans l'historique.</p>;
  const mois = [];
  for (const e of [...entrees].sort((a, b) => String(b.le || "").localeCompare(String(a.le || "")))) {
    const m = moisDe(e.le);
    if (!mois.length || mois.at(-1)[0] !== m) mois.push([m, []]);
    mois.at(-1)[1].push(e);
  }
  // En frise (17 déc. 2026, Jules : « une ligne, et à gauche et à droite ») : un trait vertical au milieu, un point sur le
  // trait pour chaque événement, les cartes tour à tour à gauche et à droite ; le mois posé sur le trait. Sur mobile, le
  // trait passe à gauche et les cartes s'empilent à sa droite.
  let rang = 0;
  return (
    <div className="relative flex flex-col gap-5 pb-2">
      <div aria-hidden className="absolute bottom-0 left-1/2 top-3 w-px -translate-x-1/2 bg-trait max-md:left-[5px] max-md:translate-x-0" />
      {mois.map(([m, es]) => (
        <section key={m} className="relative flex flex-col gap-3">
          <h3 className="relative m-0 mx-auto w-fit bg-fond px-3 py-0.5 text-[14px] font-normal text-ardoise max-md:mx-0 max-md:ml-4 max-md:px-0">{m}</h3>
          {es.map((e) => {
            const droite = rang++ % 2 === 1;
            return (
              <div key={e.id} className="relative grid grid-cols-2 gap-x-12 max-md:grid-cols-1 max-md:pl-6">
                <span aria-hidden className={`absolute left-1/2 top-[19px] h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-4 ring-fond max-md:left-[5px] max-md:-translate-x-[4px] ${e.appel || e.detail ? "bg-encre" : "bg-ardoise"}`} />
                <div className={`min-w-0 ${droite ? "col-start-2" : "col-start-1"} max-md:col-start-1`}><LigneHistorique e={e} /></div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/* ───────────────────────── La Fiche en tuiles, sur les champs de Twenty ───────────────────────── */

// Les champs de Twenty rangés selon les quatre questions de la planche (17 déc. 2026, Jules : « utilise les clients
// existants et mets en place ce qu'on a fait dans la planche »). Mesure du 17 déc. sur les 115 clients : budget 76,
// apport 81, revenu 66, patrimoine 89, information 56, lieu de recherche 30, objectif 23 ; « chiffres » vide partout, écarté.
const PARTIES_CRM = [
  ["Qui il est", ["fonction", "entreprise", "telephone", "eMail", "revenu", "patrimoine", "proprietes", "source", "formationLcdi"]],
  ["Ce qu'il cherche", ["budget", "fondPropre", "objectif", "lieuDeRecherche", "localisation"]],
  ["Où on en est", ["statutClient", "groupe", "mandatSigne", "information", "remarque"]],
  ["Le suivi", ["personnes", "createdAt"]],
];
const LIBELLES_CRM = { fondPropre: "Apport", eMail: "E-mail", telephone: "Téléphone", statutClient: "Statut", mandatSigne: "Mandat signé", personnes: "Suivi par", createdAt: "Entré le", lieuDeRecherche: "Lieu de recherche", formationLcdi: "Formation LCDI", localisation: "Où il habite" };
const LONGS_CRM = new Set(["patrimoine", "proprietes", "information", "remarque"]);
const EUROS_CRM = new Set(["budget", "fondPropre", "revenu"]);

const RANGEMENT_CLIENT = { parties: PARTIES_CRM, libelles: LIBELLES_CRM, longs: LONGS_CRM, euros: EUROS_CRM };
const valeurCrm = (c, v, liens, affiche, euros = EUROS_CRM) => {
  if (c.type === "NUMBER" && v != null && v !== "") return `${Math.round(Number(v)).toLocaleString("fr-FR")}${euros.has(c.nom) ? " €" : ""}`;
  return affiche(c, v, liens);
};

/**
 * Une tuile d'un champ de Twenty, au système de la planche : la valeur sur une ligne ; un texte long s'ouvre d'un clic
 * (« + ») ; le crayon du survol rend la tuile modifiable sur place (un choix : ses options en pastilles) ; un clic ailleurs
 * ou Entrée enregistre dans Twenty, Échap annule.
 */
function TuileCrm({ c, v, liens, affiche, brut, onEnregistrer, enCours, rangement = RANGEMENT_CLIENT, onRetirer = null, onRenommer = null, dits = [], estimation = null }) {
  const { libelles: LIBELLES_CRM, longs: LONGS_CRM } = rangement;
  const [ouverte, setOuverte] = useState(false);
  const [edition, setEdition] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [libelleSaisi, setLibelleSaisi] = useState("");
  const boite = useRef(null);
  const vu = valeurCrm(c, v, liens, affiche, rangement.euros);
  const texteLong = (LONGS_CRM.has(c.nom) || /^carte[A-Z0-9]/.test(c.nom)) && vu.length > 40;
  // Une case dont on a parlé en rendez-vous s'ouvre aussi : ce qui s'est dit, la phrase exacte (17 déc. 2026, Jules).
  const long = texteLong || dits.length > 0;
  const libelle = LIBELLES_CRM[c.nom] || c.libelle || c.nom;
  // Tout se modifie (18 déc. 2026, Jules : « on doit pouvoir tout modifier, même le nom du truc ») : le libellé de la
  // carte toujours ; la valeur pour tout champ que Twenty laisse écrire (dates, oui/non, choix multiples compris), sauf un lien.
  const modifiable = c.modifiable !== false && c.type !== "RELATION";
  const ouvrirEdition = () => { setSaisie(brut(c, v)); setLibelleSaisi(libelle); setEdition(true); };
  const garderLibelle = () => { const t = libelleSaisi.replace(/\s+/g, " ").trim(); if (onRenommer && t && t !== libelle) onRenommer(c.nom, t); };
  const garder = (valeur = saisie) => {
    setEdition(false);
    garderLibelle();
    if (modifiable && String(valeur ?? "") !== String(brut(c, v) ?? "")) onEnregistrer(c.nom, valeur);
  };
  const nu = "block w-full border-0 bg-transparent p-0 shadow-none outline-none placeholder:text-brume";
  if (edition) {
    return (
      <div ref={boite} className="relative flex min-w-0 flex-col rounded-[16px] bg-seg-on px-4 py-3 ring-1 ring-encre/[0.14]"
        onBlur={(e) => { if (!boite.current?.contains(e.relatedTarget)) garder(); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); setEdition(false); }
          else if (e.key === "Enter" && (e.target.tagName !== "TEXTAREA" || e.metaKey || e.ctrlKey)) { e.preventDefault(); garder(); }
        }}>
        <input value={libelleSaisi} onChange={(e) => setLibelleSaisi(e.target.value)} aria-label="Nom de la carte" disabled={!onRenommer} autoFocus={!modifiable}
          className={`${nu} text-[12.5px] text-ardoise focus:text-encre`} />
        {!modifiable ? (
          <span className="mt-0.5 text-[16px] font-medium text-brume">{vu || "Ne se modifie pas ici"}</span>
        ) : c.type === "BOOLEAN" ? (
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {[[true, "Oui"], [false, "Non"]].map(([x, mot]) => (
              <button key={mot} type="button" onClick={() => garder(x)}
                className={`rounded-full px-3 py-0.5 text-[13px] transition-colors ${!!v === x ? "bg-encre text-fond" : "bg-encre/[0.06] text-ardoise hover:text-encre"}`}>{mot}</button>
            ))}
          </span>
        ) : c.type === "MULTI_SELECT" ? (
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {(c.options || []).map((o) => {
              const choisis = Array.isArray(saisie) ? saisie : [];
              const pris = choisis.includes(o.valeur);
              return (
                <button key={o.valeur} type="button" onClick={() => setSaisie(pris ? choisis.filter((x) => x !== o.valeur) : [...choisis, o.valeur])}
                  className={`rounded-full px-3 py-0.5 text-[13px] transition-colors ${pris ? "bg-encre text-fond" : "bg-encre/[0.06] text-ardoise hover:text-encre"}`}>{o.libelle}</button>
              );
            })}
            <button type="button" onClick={() => garder()} className="rounded-full px-2 py-0.5 text-[13px] text-encre hover:underline" style={{ background: "transparent" }}>OK</button>
          </span>
        ) : ["DATE", "DATE_TIME"].includes(c.type) ? (
          <input autoFocus type={c.type === "DATE" ? "date" : "datetime-local"} value={saisie || ""} onChange={(e) => setSaisie(e.target.value)} aria-label={libelle}
            className={`${nu} mt-0.5 text-[16px] font-medium text-encre`} />
        ) : c.type === "SELECT" ? (
          <span className="mt-1.5 flex flex-wrap gap-1.5">
            {c.options.map((o) => (
              <button key={o.valeur} type="button" autoFocus={o.valeur === v} onClick={() => garder(o.valeur)}
                className={`rounded-full px-3 py-0.5 text-[13px] transition-colors ${o.valeur === v ? "bg-encre text-fond" : "bg-encre/[0.06] text-ardoise hover:text-encre"}`}>{o.libelle}</button>
            ))}
            <button type="button" onClick={() => setEdition(false)} className="rounded-full px-2 py-0.5 text-[13px] text-brume hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
          </span>
        ) : LONGS_CRM.has(c.nom) || /^carte[A-Z0-9]/.test(c.nom) ? (
          <textarea autoFocus value={saisie} aria-label={libelle}
            onChange={(e) => { setSaisie(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
            ref={(el) => { if (el && !el.dataset.mesure) { el.dataset.mesure = "1"; el.style.height = `${el.scrollHeight}px`; } }}
            className={`${nu} mt-1 resize-none overflow-hidden text-[15px] leading-[1.55] text-encre`} />
        ) : (
          <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} aria-label={libelle} placeholder="À compléter"
            inputMode={c.type === "NUMBER" ? "decimal" : undefined} className={`${nu} mt-0.5 text-[16px] font-medium text-encre`} />
        )}
      </div>
    );
  }
  const basculer = () => { if (long) setOuverte((o) => !o); };
  return (
    <div className={`group relative flex min-w-0 flex-col rounded-[16px] bg-carte transition-colors duration-300 hover:bg-carte-survol ${long ? "cursor-pointer" : ""}`}
      role={long ? "button" : undefined} tabIndex={long ? 0 : undefined} aria-expanded={long ? ouverte : undefined}
      onClick={basculer} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) basculer(); }}>
      <div className="flex h-[76px] min-w-0 flex-col justify-center px-4 pr-20">
        <span className="truncate text-[12.5px] text-ardoise">{libelle}</span>
        <span className={`mt-0.5 truncate text-[16px] font-medium ${vu ? "text-encre" : "text-brume"} ${enCours ? "opacity-60" : ""}`} title={!vu && estimation ? `Estimé : ${estimation}` : undefined}>{vu || (estimation ? `≈ ${estimation}` : "À compléter")}</span>
      </div>
      <span className="absolute right-2.5 top-2.5 flex items-center gap-0.5">
        {(modifiable || onRenommer) && (
          <button type="button" onClick={(e) => { e.stopPropagation(); ouvrirEdition(); }} aria-label={`Modifier « ${libelle} »`} title="Modifier"
            className="grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
        {/* La poubelle du survol retire la carte de la fiche, pour toute l'équipe ; le champ reste dans Twenty. */}
        {onRetirer && (
          <button type="button" onClick={(e) => { e.stopPropagation(); onRetirer(); }} aria-label={`Retirer la carte « ${libelle} »`} title="Retirer la carte"
            className="grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-alerte focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
        {long && (
          <span aria-hidden className="grid h-7 w-7 place-items-center text-ardoise">
            <Plus className="h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: ouverte ? "rotate(45deg)" : "none" }} />
          </span>
        )}
      </span>
      {long && (
        <Depli ouvert={ouverte}>
          {texteLong && <p className="m-0 whitespace-pre-line px-4 pb-3.5 text-[13.5px] leading-[1.55] text-craie">{vu}</p>}
          {dits.length > 0 && <div className="px-4 pb-4" onClick={(e) => e.stopPropagation()}><CeQuiSestDit dits={dits} avecValeur={!texteLong} /></div>}
        </Depli>
      )}
    </div>
  );
}

// Les champs qu'une carte ne montre jamais (la mécanique de Twenty).
const HORS_CARTES = new Set(["id", "name", "createdBy", "updatedBy", "deletedAt", "position", "searchVector", "updatedAt"]);

/** Le « + » d'une partie (17 déc. 2026, Jules) : une carte neuve (un champ texte créé dans Twenty) ou un champ pas encore montré. */
function AjoutCarte({ titre, disponibles, onChamp, onCreer, enCours }) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const boite = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const dehors = (e) => { if (!boite.current?.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    window.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); window.removeEventListener("keydown", echap); };
  }, [ouvert]);
  const creer = () => { const t = nom.trim(); if (!t) return; onCreer(t); setNom(""); setOuvert(false); };
  return (
    <div ref={boite} className="relative">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-label={`Ajouter une carte à « ${titre} »`} title="Ajouter une carte" aria-expanded={ouvert}
        className="grid h-7 w-7 place-items-center rounded-full text-ardoise transition-colors hover:bg-encre/[0.08] hover:text-encre disabled:opacity-40" disabled={enCours} style={{ background: "transparent" }}>
        <Plus className="h-4 w-4" />
      </button>
      {ouvert && (
        <div className="absolute right-0 top-full z-30 mt-1.5 w-[260px] rounded-[14px] border border-card-border bg-panel-solid p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.25)]">
          <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); creer(); } }}
            placeholder="Nouvelle carte : son nom" aria-label="Nom de la nouvelle carte"
            className="block h-9 w-full rounded-[10px] border-0 bg-encre/[0.05] px-3 text-[14px] text-encre shadow-none outline-none placeholder:text-brume" />
          {nom.trim() && <button type="button" onClick={creer} className="mt-1 flex h-9 w-full items-center rounded-[10px] px-3 text-left text-[14px] text-encre hover:bg-encre/[0.06]" style={{ background: "transparent" }}>Créer « {nom.trim()} »</button>}
          {disponibles.length > 0 && <p className="m-0 px-3 pb-1 pt-2 text-[12px] text-brume">Ou un champ de Twenty</p>}
          <div className="max-h-[260px] overflow-y-auto">
            {disponibles.map((c) => (
              <button key={c.nom} type="button" onClick={() => { onChamp(c.nom); setOuvert(false); }} className="flex h-9 w-full items-center rounded-[10px] px-3 text-left text-[14px] text-craie hover:bg-encre/[0.06] hover:text-encre" style={{ background: "transparent" }}>{c.libelle || c.nom}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Les Détails d'une fiche du CRM : ses champs de Twenty en tuiles, rangés en parties, chaque changement écrit dans Twenty.
 * Le rangement est celui de l'équipe pour ce tableau (GET/PUT /api/crm/fiche-rangement) ; à défaut, celui du code. Le « + »
 * d'une partie y ajoute une carte, la poubelle du survol l'en retire (Annuler dans l'avis).
 */
/** Le titre d'une partie des Détails, renommé sur place : le crayon du survol, Entrée ou un clic ailleurs garde (18 déc. 2026). */
function TitrePartie({ titre, onRenommer }) {
  const [edition, setEdition] = useState(false);
  const [saisie, setSaisie] = useState(titre);
  if (edition) {
    const garder = () => { setEdition(false); onRenommer(saisie); };
    return (
      <input autoFocus value={saisie} onChange={(e) => setSaisie(e.target.value)} onBlur={garder} aria-label="Nom de la partie"
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); garder(); } else if (e.key === "Escape") { setSaisie(titre); setEdition(false); } }}
        className="m-0 min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-encre shadow-none outline-none" />
    );
  }
  return (
    <span className="group/titre flex min-w-0 items-center gap-1">
      <h3 className="m-0 truncate text-[14px] font-normal text-ardoise">{titre}</h3>
      <button type="button" onClick={() => { setSaisie(titre); setEdition(true); }} aria-label={`Renommer « ${titre} »`} title="Renommer"
        className="grid h-6 w-6 place-items-center rounded-full text-ardoise opacity-0 transition-opacity duration-200 hover:text-encre focus-visible:opacity-100 group-hover/titre:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
        <Pencil className="h-3 w-3" />
      </button>
    </span>
  );
}

export function FicheTuilesCrm({ crm, objet, affiche, brut, rangement = null, estimations = {} }) {
  const base = rangement || RANGEMENT_CLIENT;
  const queryClient = useQueryClient();
  const cle = ["crm-fiche", crm.singulier, crm.id];
  const cleRangement = ["crm-fiche-rangement", crm.singulier];
  // Relue à chaque ouverture du Détails et au retour sur l'onglet : ce qui a changé dans le CRM s'y voit (18 déc. 2026).
  const q = useQuery({ queryKey: cle, queryFn: () => base44.request("GET", `/api/crm/ecran/${crm.singulier}/${crm.id}`), staleTime: 30_000, refetchOnMount: "always", refetchOnWindowFocus: "always" });
  const rq = useQuery({ queryKey: cleRangement, queryFn: () => base44.request("GET", `/api/crm/fiche-rangement/${crm.singulier}`), staleTime: 5 * 60_000, retry: false });
  const dq = useDitsClient(crm.singulier === "clients" ? crm.id : null);
  const dits = dq.data?.champs || {};
  const changer = useMutation({
    mutationFn: ({ champ, valeur }) => base44.request("PATCH", `/api/crm/ecran/${crm.singulier}/${crm.id}`, { body: { champ, valeur } }),
    onSuccess: (x) => {
      queryClient.setQueryData(cle, (d) => (d ? { ...d, fiche: x.fiche, liens: { ...d.liens, ...x.liens } } : d));
      queryClient.invalidateQueries({ queryKey: ["dashboard-equipe-clients"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-equipe-agents"] });
      queryClient.invalidateQueries({ queryKey: ["crm-page", crm.singulier] });
    },
    onError: (e) => toast.error(e?.message || "Twenty a refusé la modification"),
  });
  // Les libellés donnés aux cartes par l'équipe passent avant ceux d'origine (18 déc. 2026, Jules).
  const libellesPoses = rq.data?.libelles || {};
  const r = { ...base, libelles: { ...base.libelles, ...libellesPoses } };
  const parties = rq.data?.parties || r.parties;
  const ranger = useMutation({
    mutationFn: (p) => base44.request("PUT", `/api/crm/fiche-rangement/${crm.singulier}`, { body: { parties: p } }),
    onMutate: (p) => { const avant = queryClient.getQueryData(cleRangement); queryClient.setQueryData(cleRangement, (d) => ({ ...(d || {}), parties: p })); return { avant }; },
    onError: (e, p, ctx) => { queryClient.setQueryData(cleRangement, ctx?.avant); toast.error(e?.message || "Le rangement n'a pas été gardé."); },
  });
  const renommer = useMutation({
    mutationFn: (l) => base44.request("PUT", `/api/crm/fiche-rangement/${crm.singulier}`, { body: { libelles: l } }),
    onMutate: (l) => { const avant = queryClient.getQueryData(cleRangement); queryClient.setQueryData(cleRangement, (d) => ({ ...(d || {}), libelles: l })); return { avant }; },
    onError: (e, l, ctx) => { queryClient.setQueryData(cleRangement, ctx?.avant); toast.error(e?.message || "Le nom n'a pas été gardé."); },
  });
  const renommerPartie = (avant, apres) => { const t = apres.replace(/\s+/g, " ").trim(); if (t && t !== avant && !parties.some(([x]) => x === t)) ranger.mutate(parties.map(([x, noms]) => [x === avant ? t : x, noms])); };
  const creer = useMutation({
    mutationFn: ({ libelle }) => base44.request("POST", `/api/crm/fiche-cartes/${crm.singulier}`, { body: { libelle } }),
    onSuccess: async (x, { titre }) => {
      ranger.mutate(parties.map(([t, noms]) => [t, t === titre ? [...noms, x.nom] : noms]));
      await queryClient.invalidateQueries({ queryKey: cleBarreCrm() });
      toast.success(`Carte « ${x.libelle} » créée dans Twenty`);
    },
    onError: (e) => toast.error(e?.message || "La carte n'a pas été créée."),
  });
  if (q.isLoading || !objet) return <p className="m-0 text-[14px] text-brume">Lecture de la fiche dans Twenty…</p>;
  if (q.isError) return <p className="m-0 text-[14px] text-alerte">{q.error?.message || "Cette fiche du CRM ne se charge pas."}</p>;
  const f = q.data?.fiche || {};
  const champs = new Map(objet.champs.map((c) => [c.nom, c]));
  const ranges = new Set(parties.flatMap(([, noms]) => noms));
  const disponibles = objet.champs.filter((c) => !ranges.has(c.nom) && !HORS_CARTES.has(c.nom)).sort((a, b) => String(a.libelle).localeCompare(String(b.libelle), "fr"));
  const retirer = (titre, nom) => {
    const avant = parties;
    ranger.mutate(parties.map(([t, noms]) => [t, t === titre ? noms.filter((n) => n !== nom) : noms]));
    const c = champs.get(nom);
    toast.success(`Carte « ${r.libelles[nom] || c?.libelle || nom} » retirée`, { action: { mot: "Annuler", faire: () => ranger.mutate(avant) } });
  };
  return (
    <div className="flex flex-col gap-6">
      {parties.map(([titre, noms]) => {
        const liste = noms.map((n) => champs.get(n)).filter(Boolean);
        return (
          <section key={titre} className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <TitrePartie titre={titre} onRenommer={(t) => renommerPartie(titre, t)} />
              <AjoutCarte titre={titre} disponibles={disponibles} enCours={creer.isPending}
                onChamp={(nom) => ranger.mutate(parties.map(([t, ns]) => [t, t === titre ? [...ns, nom] : ns]))}
                onCreer={(libelle) => creer.mutate({ libelle, titre })} />
            </div>
            {!liste.length ? <p className="m-0 px-1 text-[13.5px] text-brume">Aucune carte : le « + » en ajoute une.</p> : (
              <div className="grid grid-cols-2 items-start gap-2.5 max-md:grid-cols-1">
                {liste.map((c) => <TuileCrm key={c.nom} c={c} v={f[c.nom]} liens={q.data?.liens || {}} affiche={affiche} brut={brut}
                  rangement={r} dits={dits[c.nom] || []} enCours={changer.isPending && changer.variables?.champ === c.nom} onEnregistrer={(champ, valeur) => changer.mutate({ champ, valeur })}
                  onRetirer={() => retirer(titre, c.nom)} onRenommer={(nom, libelle) => renommer.mutate({ ...libellesPoses, [nom]: libelle })} estimation={estimations[c.nom] || null} />)}
              </div>
            )}
          </section>
        );
      })}
      <p className="m-0 px-1 text-[12.5px] text-brume">{changer.isPending ? "Enregistrement dans Twenty…" : creer.isPending ? "Création de la carte dans Twenty…" : "Chaque changement s'enregistre dans Twenty."}</p>
    </div>
  );
}

/** Enregistre le résumé écrit à la main sur la fiche (PUT /api/fiche-dossier/fiche/resume), puis relit la fiche. */
export function useEnregistrerResume(cle) {
  const queryClient = useQueryClient();
  const m = useMutation({
    mutationFn: (resume) => base44.request("PUT", "/api/fiche-dossier/fiche/resume", { body: { cle, resume } }),
    onSuccess: () => {
      for (const k of [["planche-fiche"], ["fiche-dossier"], ["planche-fiche-points", cle]]) queryClient.invalidateQueries({ queryKey: k });
      toast.success("Résumé enregistré");
    },
    onError: (e) => toast.error(e?.message || "Le résumé n'a pas été enregistré."),
  });
  return (texte) => m.mutate(texte);
}

/* ───────────────────────── La fiche d'un agent ───────────────────────── */

// La fiche d'un agent au dessin de celle d'un client (17 déc. 2026, Jules : « regarde ce qu'on a fait dans les clients et
// fais exactement pareil pour les agents ») : le nom à gauche, la photo à droite, Résumé · Fiche · Fiches · Historique au
// milieu ; Fiches à la place de Projets : ce qu'il nous a envoyé. Les champs du tableau Twenty « Agent immobilier ».
export const ONGLETS_AGENT = ["Résumé", "Détails", "Fiches", "Historique"];
const RANGEMENT_AGENT = {
  parties: [
    ["Qui il est", ["prenom", "entreprise", "ville", "telephone", "eMail", "listeDeDiffusion"]],
    ["Ce qu'il nous envoie", ["fichesRecues", "dernierEnvoi", "villesFiches", "prixFiches", "loyersFiches", "tauxRetenu"]],
    ["Où on en est", ["statut", "priorite", "groupe", "dernierContact", "prochaineRelance", "remarques"]],
    ["Le suivi", ["spoc", "entreLe"]],
  ],
  libelles: { prenom: "Prénom", entreprise: "Agence", eMail: "E-mail", telephone: "Téléphone", fichesRecues: "Fiches reçues", dernierEnvoi: "Dernière fiche", villesFiches: "Villes des fiches", prixFiches: "Prix des fiches", loyersFiches: "Loyers des fiches", spoc: "Suivi par", entreLe: "Entré le", dernierContact: "Dernier contact", prochaineRelance: "Prochaine relance" },
  longs: new Set(["remarques", "villesFiches", "prixFiches", "loyersFiches"]),
  euros: new Set(),
};

const jourMoisCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");
const pourcentCourt = (x) => (x == null ? null : `${String(Math.round(Number(x) * 10) / 10).replace(".", ",")} %`);

/**
 * Une fiche envoyée par l'agent, en tuile : l'adresse, le rendement, le prix et le loyer, la date. Un clic ouvre son
 * dossier, sinon la pièce, sinon le mail qui l'a apportée (18 déc. 2026, Jules : « pas possible de cliquer sur
 * certaines ») ; au survol, une poubelle la supprime de la Mémoire (« pas possible de supprimer »), après « Supprimer ? »
 * : marquée supprimée, jamais effacée, comme sur la page Mémoire.
 */
function TuileFicheEnvoyee({ f, onOuvrir }) {
  const queryClient = useQueryClient();
  const [aConfirmer, setAConfirmer] = useState(false);
  const supprimer = useMutation({
    mutationFn: () => base44.request("DELETE", `/api/memoire/${encodeURIComponent(String(f.memoireId).split("#")[0])}`),
    onSuccess: () => {
      for (const k of [["planche-fiche"], ["fiche-dossier"], ["dashboard-equipe-agents"], ["memoire"]]) queryClient.invalidateQueries({ queryKey: k });
      toast.success("Fiche supprimée");
    },
    onError: (e) => toast.error(e?.message || "Suppression refusée"),
  });
  const ouvrir = f.cle && onOuvrir ? () => onOuvrir(f.cle) : f.url ? () => window.open(f.url, "_blank", "noopener") : null;
  return (
    <div className="group relative flex min-w-0" onMouseLeave={() => setAConfirmer(false)}>
      <button type="button" onClick={ouvrir || undefined} disabled={!ouvrir} title={ouvrir ? undefined : "Ni dossier, ni pièce, ni mail à ouvrir"}
        className="flex min-w-0 flex-1 flex-col rounded-[18px] bg-carte p-4 text-left transition-colors duration-300 enabled:hover:bg-carte-survol">
        {/* La date seule en haut (la poubelle du survol à sa droite) ; le prix et le loyer en pied, le rendement au bout à
            droite (18 déc. 2026 : il flottait au milieu, poussé par la place de la poubelle). */}
        <span className="pr-8 text-[12.5px] tabular-nums text-ardoise">{jourMoisCourt(f.le)}</span>
        <span className="mt-1 line-clamp-2 min-h-[44px] text-[15.5px] leading-[1.4] text-encre">{f.titre || "Fiche sans adresse"}</span>
        <span className="mt-2 flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[13px] text-ardoise">{[f.prixTxt, f.loyerTxt].filter(Boolean).join(" · ") || "Prix et loyer à lire"}</span>
          {f.rendement != null && <span className="flex-none text-[15px] tabular-nums text-menthe">{pourcentCourt(f.rendement)}</span>}
        </span>
        {f.devenuProjet && <span className="mt-2 text-[12.5px] text-menthe">Devenue un projet</span>}
      </button>
      {f.memoireId && (aConfirmer ? (
        <span className="absolute right-2.5 top-2.5 flex items-center gap-2 rounded-full bg-carte-survol px-3 py-1">
          <button type="button" disabled={supprimer.isPending} onClick={() => supprimer.mutate()} className="p-0 text-[13px] text-alerte hover:underline disabled:opacity-50" style={{ background: "transparent" }}>Supprimer ?</button>
          <button type="button" onClick={() => setAConfirmer(false)} className="p-0 text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Non</button>
        </span>
      ) : (
        <button type="button" onClick={() => setAConfirmer(true)} aria-label={`Supprimer la fiche « ${f.titre || "sans adresse"} »`} title="Supprimer la fiche"
          className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-alerte focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

const titreFiches = (n) => (n ? `${n} fiche${n > 1 ? "s" : ""} envoyée${n > 1 ? "s" : ""}` : "Fiches envoyées");

function GrilleFiches({ fiches, onOuvrir }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-md:grid-cols-1">
      {fiches.map((f) => <TuileFicheEnvoyee key={f.id} f={f} onOuvrir={onOuvrir} />)}
    </div>
  );
}

/**
 * La vraie fiche d'un agent. `envoyees` : ses fiches envoyées ({ id, titre, le, prixTxt, loyerTxt, rendement, cle, url }),
 * la plus récente d'abord ; `relances` : le bloc des relances (quand il est au carnet) ; le reste comme FicheClientVue.
 */
// Ce que sont devenues ses fiches, et ses promesses (18 déc. 2026, Jules, planche /PlancheChoix, choix A) : trois étapes
// lues de gauche à droite, un filet à la taille de chacune dans la « Couleur » choisie, de plus en plus légère ; dessous,
// ses promesses tenues (server/fiche-dossier/fiches-envoyees.js, sans IA).
const FORCES_DEVENIR = [1, 0.6, 0.35];
function DevenirFiches({ devenir, promesses }) {
  if (!devenir?.fiches && !promesses) return null;
  const etapes = [["Fiches", devenir?.fiches || 0], ["Dossiers", devenir?.dossiers || 0], ["Projets", devenir?.projets || 0]];
  const max = Math.max(1, etapes[0][1]);
  const d = promesses?.derniere;
  return (
    <section aria-label="Ce que sont devenues ses fiches">
      <TitreChevron>Ce que sont devenues ses fiches</TitreChevron>
      <div className="mt-3 flex max-w-[640px] items-start gap-6">
        {etapes.map(([mot, n], i) => (
          <div key={mot} className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-titre text-[24px] leading-7 tabular-nums text-encre">{n}</span>
            <span className="text-[13px] text-ardoise">{mot}{i > 0 && etapes[i - 1][1] ? <span className="text-brume"> · {Math.round((n / etapes[i - 1][1]) * 100)} %</span> : null}</span>
            <span className="mt-1 h-[3px] rounded-full" style={{ width: `${Math.max(3, (n / max) * 100)}%`, background: `rgb(var(--k-couleur-rgb) / ${FORCES_DEVENIR[i]})` }} />
          </div>
        ))}
      </div>
      {promesses && (
        <div className="mt-4 grid min-h-[40px] max-w-[880px] grid-cols-[132px_minmax(0,1fr)] items-center gap-2 border-y border-trait py-2">
          <span className="text-[13px] text-ardoise">Promesses</span>
          <span className="min-w-0 text-[14px] text-encre">
            {promesses.tenues} tenue{promesses.tenues > 1 ? "s" : ""} sur {promesses.total}
            {d && <span className="text-ardoise"> · la dernière, le {jourMoisCourt(d.le)}{d.tenue ? ", tenue" : ", pas encore tenue"} : « {d.phrase} »</span>}
          </span>
        </div>
      )}
    </section>
  );
}

/**
 * Les projets nés des fiches d'un agent (18 déc. 2026, Jules : « on doit voir la carte projet, comme dans les projets
 * d'un client, avec la photo ») : la même CarteProjet, le projet entier lu par son identifiant ; un clic l'ouvre.
 */
function ProjetsNesDesFiches({ projets }) {
  const ids = projets.map((p) => p.id);
  const q = useQuery({ queryKey: ["projets-de-l-agent", ids.join(",")], queryFn: () => Promise.all(ids.map((id) => base44.entities.Project.get(id).catch(() => null))), enabled: ids.length > 0, staleTime: 60_000 });
  const entiers = (q.data || []).filter(Boolean);
  if (q.isLoading) return <p className="m-0 mt-3 text-[14px] text-ardoise">Lecture des projets…</p>;
  return (
    <div className="mt-3 grid grid-cols-3 items-start gap-4 max-lg:grid-cols-2 max-md:grid-cols-1">
      {entiers.map((p) => <CarteProjet key={p.id} project={p} compacte onOuvrir={() => ouvrirProjet(p.id)} />)}
    </div>
  );
}

export function FicheAgentVue({ envoyees = [], projets = [], devenir = null, relances = null, ouOnEnEst = null, onOuvrir, resume, chargementResume, ...props }) {
  const onResume = useEnregistrerResume(props.v?.cle);
  const triees = [...envoyees].sort((a, b) => String(b.le || "").localeCompare(String(a.le || "")));
  const resumeContenu = (
    <div className="flex flex-col gap-8">
      {chargementResume && !resume ? <p className="m-0 text-[14px] text-brume">Le résumé se prépare…</p>
        : <CarteTexte nu toujoursOuverte titre="Résumé" initial={resume || "Pas encore de résumé."} onEnregistrer={onResume} suite={ouOnEnEst} />}
      <section>
        <TitreChevron>Ses dernières fiches</TitreChevron>
        {!triees.length ? <p className="m-0 mt-3 text-[14px] text-ardoise">Il ne nous a encore envoyé aucune fiche.</p>
          : <GrilleFiches fiches={triees.slice(0, 3)} onOuvrir={onOuvrir} />}
      </section>
    </div>
  );
  // Le résumé allégé (18 déc. 2026, Jules : « dans le résumé, un peu trop d'infos ») : les relances (niveau, dernier et
  // prochain appel, prochain mail) et ce que sont devenues ses fiches passent en tête de Détails ; les promesses ne se
  // montrent plus.
  // Le Détails comme celui d'un client (18 déc. 2026, Jules) : les champs du CRM d'abord, les relances et le devenir de
  // ses fiches dessous.
  // Le graphique de ce que deviennent ses fiches passe en tête de l'onglet Fiches (19 déc. 2026, Jules) ; les relances
  // sous les champs du CRM, dans Détails.
  const detailsApres = relances ? <div className="mt-10">{relances}</div> : null;
  const fiches = (
    <div className="flex flex-col gap-8">
      <DevenirFiches devenir={devenir} promesses={null} />
      <section>
        <TitreChevron sansChevron>{projets.length ? `${projets.length} projet${projets.length > 1 ? "s" : ""} né${projets.length > 1 ? "s" : ""} de ses fiches` : "Projets nés de ses fiches"}</TitreChevron>
        {!projets.length ? <p className="m-0 mt-3 text-[14px] text-ardoise">Aucune de ses fiches n'est encore devenue un projet.</p>
          : <ProjetsNesDesFiches projets={projets} />}
      </section>
      <section>
        <TitreChevron sansChevron>{titreFiches(triees.length)}</TitreChevron>
        {!triees.length ? <p className="m-0 mt-3 text-[14px] text-ardoise">Il ne nous a encore envoyé aucune fiche.</p>
          : <GrilleFiches fiches={triees} onOuvrir={onOuvrir} />}
      </section>
    </div>
  );
  // Le prénom tiré du nom quand Twenty ne l'a pas (18 déc. 2026, Jules) : en gris, « ≈ Camille », rien n'est écrit.
  const mots = nomLisible(props.v?.nom).trim().split(/\s+/);
  const estimations = mots.length > 1 && !/@/.test(mots[0]) ? { prenom: mots[0] } : {};
  return <FicheClientVue {...props} estimations={estimations} resume={resume} chargementResume={chargementResume} onglets={ONGLETS_AGENT}
    resumeContenu={resumeContenu} autres={{ Fiches: fiches }} rangement={RANGEMENT_AGENT} detailsApres={detailsApres} />;
}
