import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { ChevronLeft, ChevronRight, FileText, Loader2, Plus, RefreshCw, X } from "lucide-react";
import MiniaturePiece from "@/components/preanalyse/MiniaturePiece";
import TexteEnPlace from "@/components/ui/texte-en-place";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";
import { CADRE_GRILLE, CELLULES, ENTETE_GRILLE, LIGNE_GRILLE, CaseNom, LigneSource, ValeurModifiable } from "@/components/preanalyse/AnalysePieces";

// L'onglet Autres (1er déc. 2026, Jules : « sur les documents qu'on n'a pas mis sous forme de tableau, comme Gemini : à
// gauche le document, à droite le résumé. Pas besoin d'envoyer de message. Un onglet Autres avec les tableaux, en haut de
// chacun Voir le résumé ; sinon on voit les tableaux comme dans les autres onglets ») : chaque pièce qu'aucune grille ne
// lit (un type ajouté, Sans type, les plans) a son tableau, lu par l'IA, modifiable comme les autres. « Voir le résumé »
// ouvre la pièce à gauche, le résumé et le tableau à droite ; une pièce pas encore lue se lit à l'ouverture.
// Voir server/deal/lecture-libre.js.

const COLONNES_LARGE = "grid-cols-[170px_minmax(0,1fr)_150px]";
// Dans le document ouvert, la colonne de droite est étroite et la source est le document lui-même : la page suffit.
const COLONNES_ETROIT = "grid-cols-[minmax(96px,34%)_minmax(0,1fr)_68px]";
const enLecture = (p) => ["en_attente", "en_cours"].includes(p?.libre?.statut);

export function useAutres(dealId, { enabled = true } = {}) {
  return useQuery({
    queryKey: ["autres-pieces", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/autres`),
    enabled: !!dealId && enabled,
    // Tant qu'une pièce se lit ou qu'un tableau commun se construit, l'onglet se relit seul.
    refetchInterval: (q) => (q.state.data?.en_lecture || (q.state.data?.zones || []).some((z) => z.en_attente_commun) ? 2500 : false),
  });
}

function useGestes(dealId) {
  const queryClient = useQueryClient();
  const url = (c) => `/api/preanalyse/dossiers/${dealId}/analyse-pieces/autres/${c}`;
  const fini = () => { queryClient.invalidateQueries({ queryKey: ["autres-pieces", dealId] }); queryClient.invalidateQueries({ queryKey: ["depots", dealId] }); };
  const lire = useMutation({ mutationFn: (id) => base44.request("POST", url(`${id}/lire`), { body: {} }), onSuccess: fini, onError: (e) => toast.error(e?.message || "Lecture impossible") });
  const ligne = useMutation({ mutationFn: ({ id, ligne: l, corps }) => base44.request("POST", url(`${id}/lignes/${l}`), { body: corps }), onSuccess: fini, onError: (e) => toast.error(e?.message || "Impossible") });
  return { lire, ligne };
}

/** Le tableau d'une pièce : la ligne, sa valeur (écrite en place), sa source. */
export function TableauLibre({ dealId, piece, gestes, onSource, etroit = false }) {
  const lignes = piece.libre?.lignes || [];
  const COLONNES = etroit ? COLONNES_ETROIT : COLONNES_LARGE;
  const pose = (l, corps) => gestes.ligne.mutate({ id: piece.id, ligne: l, corps });
  return (
    <div className={CADRE_GRILLE}>
      <div className={`grid ${COLONNES} ${CELLULES} ${ENTETE_GRILLE}`}>
        {etroit ? <span>Intitulé</span> : <span className="truncate text-[13.5px] text-encre" title={piece.nom}>{piece.nom}</span>}<span>Valeur</span><span>Source</span>
      </div>
      {!piece.libre || piece.libre.statut === "erreur" ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-trait px-2.5 py-3 lg:border-t-0">
          <span className="flex-1 text-[13px] text-ardoise">{piece.libre?.statut === "erreur" ? `La lecture a échoué : ${piece.libre.erreur || "réessayez"}` : "Pas encore analysée."}</span>
          <button type="button" onClick={() => gestes.lire.mutate(piece.id)} disabled={gestes.lire.isPending}
            className="inline-flex h-8 items-center rounded-full bg-menthe px-3.5 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">Analyser</button>
        </div>
      ) : enLecture(piece) && !lignes.length ? (
        <p className="m-0 inline-flex items-center gap-2 border-t border-trait px-2.5 py-3 text-[13px] text-ardoise lg:border-t-0"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Lecture de la pièce…</p>
      ) : (
        <>
          {lignes.map((l) => (
            <div key={l.id} className={`group/ligne grid ${COLONNES} ${CELLULES} ${LIGNE_GRILLE}`}>
              {l.main ? (
                <div className="flex min-w-0 items-center gap-1">
                  <TexteEnPlace valeur={l.libelle} placeholder="Intitulé" onEnregistrer={(t) => pose(l.id, { action: "libelle", libelle: t })}
                    className="text-[13.5px] leading-[1.4] text-encre placeholder:text-brume max-md:text-[16px]" />
                  <button type="button" onClick={() => pose(l.id, { action: "retirer" })} aria-label="Retirer la ligne" title="Retirer la ligne"
                    className="grid h-6 w-6 flex-none place-items-center rounded-full text-brume opacity-0 transition hover:text-alerte group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <CaseNom libelle={l.libelle} etat={l.statut} par={l.par} valeur={l.valeur} onChoix={() => pose(l.id, { action: "statut" })} />
              )}
              <ValeurModifiable valeur={l.valeur} vide="À compléter" onEnregistrer={(t) => pose(l.id, { action: "valeur", valeur: t })} />
              {l.page || l.citation ? <LigneSource titre={etroit ? (l.page ? `p. ${l.page}` : "Source") : piece.nom} page={etroit ? null : l.page} alerte={l.verifiee === false} onClick={() => onSource(piece, l)} /> : <div />}
            </div>
          ))}
          <button type="button" onClick={() => pose("nouvelle", { action: "ajouter" })} disabled={gestes.ligne.isPending}
            className="flex w-full items-center gap-1.5 border-t border-trait px-2.5 py-2.5 text-left text-[13px] text-ardoise transition-colors hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
            <Plus className="h-3.5 w-3.5" /> Ajouter une ligne
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Un onglet par type sans grille (1er déc. 2026, Jules : « un onglet permis de construire ; en haut, résumé des documents,
 * avec les documents en petites icônes ; on clique sur le nom, on voit en grand le document à gauche et le résumé de l'IA à
 * droite ; dessous, un tableau par document, comme les PV d'AG, dont les lignes sont construites par l'IA à partir des
 * résumés »). `zone` : le type ; sans lui, toutes les pièces sans grille.
 *
 * La mise en page de la planche /PlancheAutres (2 déc. 2026, Jules : « mets ça en place dans la plateforme, c'est top ») :
 * en haut, la première page de chaque document en vignette ; un clic l'ouvre en grand, ce qu'il faut en retenir et son
 * tableau à droite, des flèches pour passer au suivant ; dessous, les tableaux tout de suite. Une pièce jamais lue part
 * seule à la lecture en arrivant sur l'onglet.
 */
export default function AutresPieces({ dossier, zone = null, apercu = false }) {
  const dealId = dossier?.deal_id;
  const { data, isLoading, isError } = useAutres(dealId, { enabled: !apercu });
  const gestes = useGestes(dealId);
  const queryClient = useQueryClient();
  const [ouverte, setOuverte] = useState(null); // { id, page, citation }
  const refaire = useMutation({
    mutationFn: () => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/autres/types/${encodeURIComponent(zone)}/commun`, { body: {} }),
    onSuccess: () => { toast.success("Tableau refait à partir des résumés"); queryClient.invalidateQueries({ queryKey: ["autres-pieces", dealId] }); },
    onError: (e) => toast.error(e?.message || "Le tableau ne se refait pas"),
  });
  const pieces = (data?.pieces || []).filter((p) => !zone || p.zone === zone);
  // En arrivant, chaque pièce jamais lue part à la lecture, une seule fois : le tableau se remplit sans rien demander.
  const lancees = useRef(new Set());
  const aLire = pieces.filter((p) => !p.libre && !lancees.current.has(p.id)).map((p) => p.id).join(",");
  useEffect(() => {
    if (apercu || !aLire) return;
    for (const id of aLire.split(",")) { lancees.current.add(id); gestes.lire.mutate(id); }
  }, [aLire, apercu]);
  if (apercu) return <p className="m-0 py-8 text-[13.5px] text-brume">Les pièces se lisent sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="Les pièces" etats={["Les pièces sans grille", "Leurs tableaux", "Presque prêt"]} />;
  if (isError || !data) return <p className="m-0 py-8 text-[13.5px] text-alerte">Les pièces ne se chargent pas. Rechargez la page.</p>;
  if (!pieces.length) {
    return <p className="m-0 py-8 text-[13.5px] text-brume">Aucune pièce de ce type. Les pièces rangées dans la Data Room hors Bail, Quittances, Copropriété et Diagnostics (un type ajouté, Sans type, les plans) se lisent ici.</p>;
  }
  const z = zone ? (data.zones || []).find((x) => x.id === zone) : null;
  const toutesLues = pieces.every((p) => p.libre?.statut === "fait" || p.libre?.statut === "erreur");
  return (
    <div className="flex flex-col gap-7">
      <ApercusDocuments pieces={pieces} onOuvrir={(p) => setOuverte({ id: p.id })} />
      {zone && pieces.length >= 2 && toutesLues && (
        <div className="-mt-4 flex flex-wrap items-center justify-end gap-3 px-1">
          {z?.en_attente_commun && <span className="inline-flex flex-1 items-center gap-2 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" /> L'IA construit le tableau commun à partir des résumés…</span>}
          <button type="button" onClick={() => refaire.mutate()} disabled={refaire.isPending} title="Refaire le tableau commun à partir des résumés ; vos lignes vérifiées ou écrites restent"
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
            <RefreshCw className={`h-3.5 w-3.5 ${refaire.isPending ? "animate-spin" : ""}`} /> Refaire le tableau
          </button>
        </div>
      )}
      {pieces.map((p) => (
        <section key={p.id} className="flex flex-col gap-2.5">
          <div className="flex items-center gap-2 px-1">
            <div className="min-w-0 flex-1">
              <h3 className="m-0 truncate text-[17px] font-medium text-encre" title={p.nom}>{p.libre?.titre || p.nom}</h3>
              {!zone && <p className="m-0 text-[12.5px] text-brume">{p.zone_titre}</p>}
            </div>
            {enLecture(p) && <Loader2 className="h-3.5 w-3.5 animate-spin text-ardoise" aria-label="Lecture en cours" />}
            {p.libre?.statut === "fait" && (
              <button type="button" onClick={() => gestes.lire.mutate(p.id)} disabled={gestes.lire.isPending} title="Relire la pièce ; vos lignes vérifiées ou écrites restent" aria-label="Relire la pièce"
                className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><RefreshCw className="h-4 w-4" /></button>
            )}
          </div>
          <TableauLibre dealId={dealId} piece={p} gestes={gestes} onSource={(x, l) => setOuverte({ id: x.id, page: l.page, citation: l.citation })} />
        </section>
      ))}
      {ouverte && pieces.some((p) => p.id === ouverte.id) && (
        <VueDocument dealId={dealId} pieces={pieces} id={ouverte.id} page={ouverte.page || null} citation={ouverte.citation || null}
          gestes={gestes} onChanger={(id) => setOuverte({ id })} onFermer={() => setOuverte(null)} />
      )}
    </div>
  );
}

// --- La nouvelle mise en page de l'onglet d'un type (2 déc. 2026, Jules : « dans Résumé des documents, la preview du
// document ; on clique dessus ; le document prend plus de place, là il est trop resserré ; à droite le résumé, je n'aime
// pas comment c'est fait ; en arrivant, le tableau directement, l'analyse se fait directement »). Essayée sur la planche
// /PlancheAutres, puis mise dans l'onglet (même jour, Jules : « mets ça en place dans la plateforme »).

const enLectureP = (p) => ["en_attente", "en_cours"].includes(p?.libre?.statut);

/** Les documents du type en vignettes : la première page, le nom, l'état ; un clic ouvre le document. */
export function ApercusDocuments({ pieces, onOuvrir }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="m-0 text-[17px] font-medium text-encre">Résumé des documents</h3>
        <span className="text-[13.5px] tabular-nums text-ardoise">{pieces.length} document{pieces.length > 1 ? "s" : ""}</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {pieces.map((p) => (
          <button key={p.id} type="button" onClick={() => onOuvrir(p)} title={`Ouvrir « ${p.nom} »`}
            className="group flex w-[176px] flex-none flex-col gap-2.5 rounded-[16px] k-carte-fond p-2.5 text-left transition-opacity hover:opacity-95">
            <span className="relative block h-[190px] overflow-hidden rounded-[10px] bg-relief">
              <MiniaturePiece url={p.url} largeur={156} className="!h-full !w-full object-cover object-top" />
              {enLectureP(p) && <span className="absolute inset-x-2 bottom-2 inline-flex items-center gap-1.5 rounded-full bg-fond/85 px-2.5 py-1 text-[12px] text-craie"><Loader2 className="h-3 w-3 animate-spin" /> Lecture…</span>}
            </span>
            <span className="line-clamp-2 px-1 text-[13.5px] leading-[1.35] text-encre group-hover:text-pervenche">{p.libre?.titre || p.nom}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Le document ouvert : la pièce sur les deux tiers de la zone de contenu, à droite ce qu'il faut en retenir puis son
 * tableau en lignes libellé et valeur (la page mène la pièce à sa page) ; des flèches pour passer d'un document à l'autre.
 */
export function VueDocument({ dealId = null, pieces, id, gestes, onChanger, onFermer, page = null, citation = null }) {
  const [vers, setVers] = useState({ page, citation });
  useEffect(() => { setVers({ page, citation }); }, [id, page, citation]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") onFermer();
      const i = pieces.findIndex((x) => x.id === id);
      if (e.key === "ArrowRight" && i < pieces.length - 1) onChanger(pieces[i + 1].id);
      if (e.key === "ArrowLeft" && i > 0) onChanger(pieces[i - 1].id);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [id, pieces, onChanger, onFermer]);
  const i = pieces.findIndex((x) => x.id === id);
  const piece = pieces[i];
  if (!piece) return null;
  const libre = piece.libre;
  const points = String(libre?.resume || "").split("\n").map((t) => t.replace(/^-\s*/, "").trim()).filter(Boolean);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Document ${piece.nom}`}
      className="animate-in fade-in fixed inset-0 z-[70] flex flex-col bg-fond duration-200 md:left-[var(--k-barre-largeur,0px)]">
      <header className="relative flex flex-none items-center justify-center gap-3 px-28 py-4 max-md:px-16">
        <button type="button" onClick={onFermer} className="absolute left-5 grid h-9 w-9 place-items-center rounded-full bg-barre text-ardoise hover:text-encre" aria-label="Fermer" title="Fermer (Échap)"><X className="h-4 w-4" /></button>
        <p className="m-0 min-w-0 truncate text-center text-[17px] font-medium text-encre" title={piece.nom}>{libre?.titre || piece.nom}</p>
        <div className="absolute right-5 flex gap-2">
          <button type="button" disabled={i <= 0} onClick={() => onChanger(pieces[i - 1].id)} className="grid h-9 w-9 place-items-center rounded-full bg-barre text-ardoise hover:text-encre disabled:opacity-30" aria-label="Document précédent"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" disabled={i >= pieces.length - 1} onClick={() => onChanger(pieces[i + 1].id)} className="grid h-9 w-9 place-items-center rounded-full bg-barre text-ardoise hover:text-encre disabled:opacity-30" aria-label="Document suivant"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </header>
      <div className="grid min-h-0 flex-1 gap-4 px-5 pb-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(360px,1fr)]">
        <div className="min-h-[60vh] overflow-hidden rounded-[16px] bg-relief">
          <Visionneuse key={`${piece.id}:${vers.page}:${vers.citation}`} dealId={dealId} sansCadre sansEnTete hauteur="h-full"
            extraction={{ document_id: piece.id, document_url: piece.url, document_mime: piece.mime, document_nom: piece.nom }}
            ligne={{ page: vers.page, citation: vers.citation }} />
        </div>
        <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain">
          <section className="flex flex-col gap-2.5">
            <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Ce qu'il faut retenir</h3>
            <div className="rounded-[16px] k-carte-fond px-5 py-4">
              {points.length ? (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {points.map((t, k) => (
                    <li key={k} className="flex gap-3">
                      <span aria-hidden className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-pervenche" />
                      <span className="text-[15px] leading-[1.55] text-encre [text-wrap:pretty]">{t}</span>
                    </li>
                  ))}
                </ul>
              ) : enLectureP(piece) ? (
                <p className="m-0 inline-flex items-center gap-2 text-[14px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> L'IA lit le document…</p>
              ) : <p className="m-0 text-[14px] text-ardoise">Pas encore de résumé.</p>}
            </div>
          </section>
          {libre && (
            <section className="flex flex-col gap-2.5">
              <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Le tableau</h3>
              <TableauLibre dealId={dealId} piece={piece} gestes={gestes} etroit onSource={(x, l) => setVers({ page: l.page, citation: l.citation })} />
            </section>
          )}
        </aside>
      </div>
    </div>,
    document.body,
  );
}
