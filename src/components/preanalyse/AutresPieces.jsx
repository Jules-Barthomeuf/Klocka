import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { ChevronLeft, ChevronRight, FileText, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import MiniaturePiece from "@/components/preanalyse/MiniaturePiece";
import TexteEnPlace from "@/components/ui/texte-en-place";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";
import { NotesEtSources, TableauAnalyse, TitreTableau, clePartie } from "@/components/preanalyse/AnalysePieces";
import NoteCellule, { useNotesTableaux } from "@/components/preanalyse/NoteCellule";

// L'onglet Autres (1er déc. 2026, Jules : « sur les documents qu'on n'a pas mis sous forme de tableau, comme Gemini : à
// gauche le document, à droite le résumé. Pas besoin d'envoyer de message. Un onglet Autres avec les tableaux, en haut de
// chacun Voir le résumé ; sinon on voit les tableaux comme dans les autres onglets ») : chaque pièce qu'aucune grille ne
// lit (un type ajouté, Sans type, les plans) a son tableau, lu par l'IA, modifiable comme les autres. « Voir le résumé »
// ouvre la pièce à gauche, le résumé et le tableau à droite ; une pièce pas encore lue se lit à l'ouverture.
// Voir server/deal/lecture-libre.js.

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

/** Le titre d'un tableau libre : celui écrit à la main, sinon celui de l'IA, sinon le nom de la pièce. */
export const titreLibre = (p) => p?.libre?.titre_main || p?.libre?.titre || p?.nom || "Pièce";

/**
 * Le tableau d'une pièce, au dessin du Bail (5 déc. 2026, Jules : « les onglets qu'on crée au fur et à mesure, applique ce
 * même design ») : carte `k-card`, pastille d'état devant l'intitulé, source en nom de pièce et page ; les lignes de l'IA
 * sans valeur passent dans « Non trouvé dans les pièces » avec « Renseigner ». `etroit` : dans le document ouvert, trois
 * colonnes serrées, la page seule en source, tout dans le tableau.
 */
export function TableauLibre({ dealId, piece, gestes, onSource, etroit = false, ouverte = null }) {
  const lignes = piece.libre?.lignes || [];
  const notes = useNotesTableaux(dealId || null);
  const pose = (l, corps) => gestes.ligne.mutate({ id: piece.id, ligne: l, corps });
  const px = etroit ? "px-4" : "px-[22px]";
  if (!piece.libre || piece.libre.statut === "erreur") {
    return (
      <div className={`k-card flex flex-wrap items-center gap-3 ${px} py-4`}>
        <span className="flex-1 text-[14px] text-ardoise">{piece.libre?.statut === "erreur" ? `La lecture a échoué : ${piece.libre.erreur || "réessayez"}` : "Pas encore analysée."}</span>
        <button type="button" onClick={() => gestes.lire.mutate(piece.id)} disabled={gestes.lire.isPending} className="k-btn k-btn--principal !h-9 !text-[13.5px]">Analyser</button>
      </div>
    );
  }
  if (enLecture(piece) && !lignes.length) {
    return <p className={`k-card m-0 inline-flex items-center gap-2 ${px} py-4 text-[14px] text-ardoise`}><Loader2 className="h-3.5 w-3.5 animate-spin" /> Lecture de la pièce…</p>;
  }
  // Le tableau de l'Analyse (5 déc. 2026, Jules : « le nouveau style de tableau, partout dans les tableaux de l'analyse ») :
  // les lignes que la pièce ne dit pas restent à leur place, à renseigner sur place ; plus de carte « Non trouvé ».
  const rangees = lignes.map((l) => {
    const rempli = !!String(l.valeur ?? "").trim();
    const note = notes[`libre-${piece.id}.${l.id}`];
    // Une ligne vide se vérifie aussi (9 déc. 2026, Jules : « tout est rouge, puis on passe chaque ligne en vert »).
    const ton = l.statut === "verifie" ? "pos" : !rempli ? "vide" : l.verifiee === false ? "neg" : "ia";
    const mot = { vide: "Non trouvé dans la pièce", pos: rempli ? "Vérifiée" : "Vérifiée : rien dans la pièce", neg: "À vérifier : le passage n'a pas été retrouvé", ia: "Lu par l'IA" }[ton];
    return {
      id: l.id,
      intitule: l.libelle,
      onIntitule: l.main ? (t) => pose(l.id, { action: "libelle", libelle: t }) : null,
      valeur: l.valeur,
      vide: l.main ? "À compléter" : "Non trouvé dans la pièce",
      onValeur: (t) => pose(l.id, { action: "valeur", valeur: t }),
      citation: l.citation,
      notes: dealId ? (ouvrir, fermer, detail) => <NoteCellule grande dealId={dealId} tableau={`libre-${piece.id}`} ligne={l.id} note={note} detail={detail} ouvrir={ouvrir} onFerme={fermer} /> : null,
      repere: { ton, mot, title: `${mot} · cliquer pour changer`, onClick: () => pose(l.id, { action: "statut" }) },
      source: l.page || l.citation ? {
        titre: `${titreLibre(piece)}${l.page ? `, page ${l.page}` : ""}`,
        onOuvrir: () => onSource(piece, l),
        ouverte: !!ouverte && ouverte.id === piece.id && (ouverte.page || null) === (l.page || null) && (ouverte.citation || null) === (l.citation || null),
      } : null,
      menu: [{ mot: "Supprimer la ligne", icone: Trash2, danger: true, onClick: () => pose(l.id, { action: "retirer" }) }],
    };
  });
  return (
    <TableauAnalyse lignes={rangees} serre={etroit} contexte={titreLibre(piece)} garderOuvertes={!!ouverte}
      onAjouter={() => pose("nouvelle", { action: "ajouter" })} ajoutOccupe={gestes.ligne.isPending} />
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
      {/* Note de l'analyste et Sources en tête, comme les Diagnostics (28 déc. 2026, Jules) : à la place de « Résumé des
          documents ». ApercusDocuments reste exporté. */}
      <NotesEtSources dossier={dossier} onglet={clePartie(zone ? `libre_${zone}` : "autres")}
        pieces={pieces.map((p) => ({ id: p.id, nom: p.nom, titre: titreLibre(p), url: p.url, mime: p.mime }))}
        onOuvrir={(x) => setOuverte({ id: x.document_id })} placeholder="Ce que tu retiens de ces pièces" />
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
        <section key={p.id} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-1">
            <div className="min-w-0 flex-1">
              {/* Le titre se renomme d'un clic (5 déc. 2026, Jules : « Procès-verbal contradictoire… : on enlève ce qu'on veut »). */}
              <TitreTableau titre={titreLibre(p)} onRenommer={(t) => gestes.ligne.mutate({ id: p.id, ligne: "titre", corps: { action: "titre", titre: t } })} />
              {!zone && <p className="m-0 text-[12.5px] text-brume">{p.zone_titre}</p>}
            </div>
            {p.libre?.lignes?.length > 0 && <span className="flex-none text-[13px] text-ardoise">{p.libre.lignes.length} ligne{p.libre.lignes.length > 1 ? "s" : ""}</span>}
            {enLecture(p) && <Loader2 className="h-3.5 w-3.5 animate-spin text-ardoise" aria-label="Lecture en cours" />}
            {p.libre?.statut === "fait" && (
              <button type="button" onClick={() => gestes.lire.mutate(p.id)} disabled={gestes.lire.isPending} title="Relire la pièce ; vos lignes vérifiées ou écrites restent" aria-label="Relire la pièce"
                className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><RefreshCw className="h-4 w-4" /></button>
            )}
          </div>
          <TableauLibre dealId={dealId} piece={p} gestes={gestes} ouverte={ouverte} onSource={(x, l) => setOuverte({ id: x.id, page: l.page, citation: l.citation })} />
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
  // Au style de la page (5 déc. 2026, Jules : « la carte du document dans Résumé des documents, ça ne va pas ») : le titre
  // en `.k-section-titre`, chaque document sur une carte `k-card` de 22 px ; la première page en miniature, coins de 12 px,
  // qui monte un peu au survol ; le nom dessous en 14 px `encre`, la lecture en cours en 12 px `ardoise`.
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre">Résumé des documents</h3>
        <span className="text-[13px] tabular-nums text-ardoise">{pieces.length} document{pieces.length > 1 ? "s" : ""}</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
        {pieces.map((p) => (
          <button key={p.id} type="button" onClick={() => onOuvrir(p)} title={`Ouvrir « ${p.nom} »`}
            className="k-card group flex w-[184px] flex-none flex-col gap-3 !rounded-[22px] p-2.5 text-left transition-colors hover:bg-encre/[0.03]">
            <span className="relative block h-[196px] overflow-hidden rounded-[14px] bg-ctl">
              <span className="absolute inset-x-2.5 top-2.5 bottom-0 overflow-hidden rounded-t-[8px] shadow-[0_10px_24px_rgb(0_0_0/0.35)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:scale-[1.02]">
                <MiniaturePiece url={p.url} largeur={164} className="!h-full !w-full object-cover object-top" />
              </span>
              {enLectureP(p) && <span className="absolute inset-x-2 bottom-2 inline-flex items-center gap-1.5 rounded-full bg-panel-solid/90 px-2.5 py-1 text-[12px] text-ardoise"><Loader2 className="h-3 w-3 animate-spin" /> Lecture…</span>}
            </span>
            <span className="px-1.5 pb-1">
              <span className="line-clamp-2 text-[14px] leading-[1.35] text-encre">{titreLibre(p)}</span>
              <span className="mt-0.5 block truncate text-[12px] text-ardoise">{enLectureP(p) ? "Lecture en cours" : p.libre?.statut === "fait" ? `${(p.libre?.lignes || []).length} lignes lues` : "Ouvrir le document"}</span>
            </span>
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
        <p className="m-0 min-w-0 truncate text-center text-[17px] font-medium text-encre" title={piece.nom}>{titreLibre(piece)}</p>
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
