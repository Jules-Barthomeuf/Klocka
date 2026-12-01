import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { FileText, Loader2, Plus, RefreshCw, X } from "lucide-react";
import TexteEnPlace from "@/components/ui/texte-en-place";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";
import { CADRE_GRILLE, CELLULES, ENTETE_GRILLE, LIGNE_GRILLE, CaseNom, LigneSource, ValeurModifiable } from "@/components/preanalyse/AnalysePieces";

// L'onglet Autres (1er déc. 2026, Jules : « sur les documents qu'on n'a pas mis sous forme de tableau, comme Gemini : à
// gauche le document, à droite le résumé. Pas besoin d'envoyer de message. Un onglet Autres avec les tableaux, en haut de
// chacun Voir le résumé ; sinon on voit les tableaux comme dans les autres onglets ») : chaque pièce qu'aucune grille ne
// lit (un type ajouté, Sans type, les plans) a son tableau, lu par l'IA, modifiable comme les autres. « Voir le résumé »
// ouvre la pièce à gauche, le résumé et le tableau à droite ; une pièce pas encore lue se lit à l'ouverture.
// Voir server/deal/lecture-libre.js.

const COLONNES = "grid-cols-[170px_minmax(0,1fr)_150px]";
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
function TableauLibre({ dealId, piece, gestes, onSource }) {
  const lignes = piece.libre?.lignes || [];
  const pose = (l, corps) => gestes.ligne.mutate({ id: piece.id, ligne: l, corps });
  return (
    <div className={CADRE_GRILLE}>
      <div className={`grid ${COLONNES} ${CELLULES} ${ENTETE_GRILLE}`}>
        <span className="truncate text-[13.5px] text-encre" title={piece.nom}>{piece.nom}</span><span>Valeur</span><span>Source</span>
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
              {l.page || l.citation ? <LigneSource titre={piece.nom} page={l.page} alerte={l.verifiee === false} onClick={() => onSource(piece, l)} /> : <div />}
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
  if (apercu) return <p className="m-0 py-8 text-[13.5px] text-brume">Les pièces se lisent sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="Les pièces" etats={["Les pièces sans grille", "Leurs tableaux", "Presque prêt"]} />;
  if (isError || !data) return <p className="m-0 py-8 text-[13.5px] text-alerte">Les pièces ne se chargent pas. Rechargez la page.</p>;
  const pieces = data.pieces.filter((p) => !zone || p.zone === zone);
  if (!pieces.length) {
    return <p className="m-0 py-8 text-[13.5px] text-brume">Aucune pièce de ce type. Les pièces rangées dans la Data Room hors Bail, Quittances, Copropriété et Diagnostics (un type ajouté, Sans type, les plans) se lisent ici.</p>;
  }
  const z = zone ? (data.zones || []).find((x) => x.id === zone) : null;
  const toutesLues = pieces.every((p) => p.libre?.statut === "fait" || p.libre?.statut === "erreur");
  const piece = ouverte ? data.pieces.find((p) => p.id === ouverte.id) : null;
  return (
    <div className="space-y-6">
      {/* Résumé des documents : une vignette par pièce ; un clic ouvre la pièce et son résumé. */}
      <section className="rounded-[16px] bg-surface-pleine px-4 py-3.5">
        <div className="mb-2.5 flex items-center gap-2">
          <p className="m-0 flex-1 text-[13.5px] text-encre">Résumé des documents</p>
          {zone && pieces.length >= 2 && toutesLues && (
            <button type="button" onClick={() => refaire.mutate()} disabled={refaire.isPending} title="Refaire le tableau commun à partir des résumés ; vos lignes vérifiées ou écrites restent"
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
              <RefreshCw className={`h-3.5 w-3.5 ${refaire.isPending ? "animate-spin" : ""}`} /> Refaire le tableau
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {pieces.map((p) => (
            <button key={p.id} type="button" onClick={() => setOuverte({ id: p.id })} title={`Voir « ${p.nom} » et son résumé`}
              className="inline-flex h-10 max-w-[280px] items-center gap-2 rounded-[12px] border border-trait px-3 text-left text-[13px] text-craie transition-colors hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>
              {enLecture(p) ? <Loader2 className="h-4 w-4 flex-none animate-spin text-ardoise" /> : <FileText className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} />}
              <span className="truncate">{p.nom}</span>
            </button>
          ))}
        </div>
        {z?.en_attente_commun && toutesLues && <p className="m-0 mt-2.5 inline-flex items-center gap-2 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" /> L'IA construit le tableau commun à partir des résumés…</p>}
      </section>
      {pieces.map((p) => (
        <section key={p.id}>
          <div className="mb-2.5 flex flex-wrap items-center gap-2 px-2 lg:px-0">
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[14px] text-encre" title={p.nom}>{p.nom}</p>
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
      {piece && <VueResume dealId={dealId} piece={piece} page={ouverte.page} citation={ouverte.citation} gestes={gestes}
        onSource={(x, l) => setOuverte({ id: x.id, page: l.page, citation: l.citation })} onFermer={() => setOuverte(null)} />}
    </div>
  );
}

/**
 * Comme Gemini (1er déc. 2026, Jules) : la pièce à gauche, le résumé et le tableau à droite, sans rien demander. Une
 * pièce jamais lue part à la lecture à l'ouverture. Une source du tableau mène la pièce de gauche à sa page.
 */
export function VueResume({ dealId, piece, page = null, citation = null, gestes, onSource, onFermer }) {
  const lance = useRef(false);
  useEffect(() => {
    if (!lance.current && !piece.libre) { lance.current = true; gestes.lire.mutate(piece.id); }
  }, [piece.id, piece.libre]);
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  const libre = piece.libre;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Résumé de ${piece.nom}`}
      className="animate-in fade-in fixed inset-0 z-[70] flex flex-col bg-fond duration-200 md:left-[var(--k-barre-largeur,0px)]">
      <header className="flex items-center gap-3 border-b border-trait px-5 py-3 max-md:pt-[max(12px,env(safe-area-inset-top))]">
        <button type="button" onClick={onFermer} className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label="Fermer" title="Fermer (Échap)"><X className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[15px] text-encre" title={piece.nom}>{piece.nom}</p>
          <p className="m-0 text-[12.5px] text-brume">{piece.zone_titre}</p>
        </div>
        {libre?.statut === "fait" && (
          <button type="button" onClick={() => gestes.lire.mutate(piece.id)} disabled={gestes.lire.isPending}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie hover:border-menthe hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><RefreshCw className="h-3.5 w-3.5" /> Relire</button>
        )}
      </header>
      <div className="grid min-h-0 flex-1 lg:grid-cols-2">
        <div className="min-h-[50vh] border-trait lg:border-r">
          <Visionneuse key={`${piece.id}:${page}:${citation}`} dealId={dealId} sansCadre sansEnTete hauteur="h-full"
            extraction={{ document_id: piece.id, document_url: piece.url, document_mime: piece.mime, document_nom: piece.nom }}
            ligne={{ page, citation }} />
        </div>
        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain p-5 max-md:p-4">
          <div>
            <p className="m-0 mb-2 text-[11px] uppercase tracking-[.16em] text-brume">Résumé</p>
            {libre?.resume ? (
              <div className="space-y-1.5">
                {libre.resume.split("\n").filter(Boolean).map((t, i) => <p key={i} className="m-0 text-[14px] leading-[1.55] text-craie">{t.replace(/^-\s*/, "")}</p>)}
              </div>
            ) : enLecture(piece) || gestes.lire.isPending || !libre ? (
              <p className="m-0 inline-flex items-center gap-2 text-[13.5px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> L'IA lit la pièce…</p>
            ) : libre.statut === "erreur" ? (
              <p className="m-0 text-[13.5px] text-alerte">La lecture a échoué : {libre.erreur || "réessayez"}</p>
            ) : null}
          </div>
          {libre && <TableauLibre dealId={dealId} piece={piece} gestes={gestes} onSource={onSource} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}
