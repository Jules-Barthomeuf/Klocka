import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import Chargement from "@/components/ui/Chargement";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Check, ChevronDown, ExternalLink, FileText, FolderInput, HardDrive, Loader2, Monitor, MoreHorizontal, Plus, Sparkles, X } from "lucide-react";
import { useFermerAuClicAilleurs } from "@/components/preanalyse/GrilleCriteres";
import MiniaturePiece from "@/components/preanalyse/MiniaturePiece";
import TexteEnPlace from "@/components/ui/texte-en-place";
import BoutonImportDrive, { FenetreImportDrive, useOuvrirGoogleDrive } from "@/components/preanalyse/ImportDepuisDrive";
import { useAjoutFichier } from "@/components/ui/ajout-fichier";
import PanneauSource from "@/components/preanalyse/PanneauSource";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";

// La Data Room (29 oct. 2026, Jules : « on n'a pas une dropbox, on en a plusieurs, une par type de document ;
// on met les documents, ça ne fait rien, on voit juste que c'est bien importé ») : une zone de dépôt par type,
// toute la carte se clique, et sous chaque pièce son contexte (« bail de 2005, en tacite reconduction depuis… »)
// que l'IA lira avec elle. Le « + » nomme un autre type avant d'importer : aucune pièce n'arrive sans qu'on
// sache ce qu'elle est. Ni lecture, ni classement, ni conversion. Voir lireDepots (server/deal/analyse-pieces.js).

const taille = (o) => (!o ? "" : o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);
const arreter = (ev) => ev.stopPropagation();

// `seules` : n'afficher que ces cases, sans la case « + » (la Pré-analyse ne montre que « Fiche du bien », 1er déc. 2026,
// src/lib/barre-dossier.js). Les pièces y sont les mêmes que dans la Data Room entière.
// `titreSeules` : le titre de la case quand elle est seule (« Source » sur la Pré-analyse, 4 déc. 2026).
export default function DepotsDossier({ dossier, apercu = false, onRefresh = null, seules = null, titreSeules = null }) {
  const dealId = dossier?.deal_id;
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["depots", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/depots`),
    enabled: !!dealId && !apercu,
    // Tant qu'une pièce se lit, la Data Room se met à jour seule.
    refetchInterval: (q) => (q.state.data?.emplacements?.some((e) => e.documents.some((d) => ["en_attente", "en_cours"].includes(d.lecture))) ? 3000 : false),
  });
  const [enCours, setEnCours] = useState(null);
  const [aRetirer, setARetirer] = useState(null);
  // La pièce ouverte pour la voir (1er déc. 2026, Jules : « on clique et on ne peut pas voir le document »), et la case
  // dont on importe depuis un Drive.
  const [vue, setVue] = useState(null);
  // Depuis Google Drive, dans cette case : le sélecteur de Google s'ouvre, puis la relecture.
  const drive = useOuvrirGoogleDrive(apercu ? null : dealId);
  const url = (chemin) => `/api/preanalyse/dossiers/${dealId}/analyse-pieces/${chemin}`;
  const rafraichir = () => { queryClient.invalidateQueries({ queryKey: ["depots", dealId] }); queryClient.invalidateQueries({ queryKey: ["analyse-pieces", dealId] }); queryClient.invalidateQueries({ queryKey: ["autres-pieces", dealId] }); onRefresh?.(); };

  const deposer = useMutation({
    mutationFn: async ({ type, titre, fichiers, contexte }) => {
      const id = type || (await base44.request("POST", url("types"), { body: { titre } })).id;
      const form = new FormData();
      for (const f of fichiers) { form.append("fichiers", f); form.append("noms", f.name); }
      if (contexte?.trim()) form.append("contexte", contexte.trim());
      return base44.request("POST", url(`emplacements/${id}`), { body: form, isForm: true });
    },
    onMutate: ({ type }) => setEnCours(type || "nouveau"),
    onSuccess: (r, { fichiers, contexte }) => {
      toast.success(fichiers.length > 1 ? `${fichiers.length} pièces importées` : "Pièce importée");
      rafraichir();
    },
    onError: (e) => toast.error(e?.message || "Import impossible"),
    onSettled: () => setEnCours(null),
  });
  // Un import Drive resté à valider sur le dossier : la case ne le rouvre pas, les fichiers choisis y vont droit, comme
  // ceux de l'ordinateur (7 déc. 2026, Jules : « en cliquant dans un cadre, il faut pouvoir aller chercher sur le Drive »).
  const caseDrive = useRef(null);
  const [duDrive, setDuDrive] = useState(null);
  const direct = useAjoutFichier({ onFichiers: (fichiers) => deposer.mutate({ type: caseDrive.current, fichiers }) });
  const depuisDrive = async (e) => {
    if (!drive.enCours || drive.enCours.statut === "erreur") { drive.ouvrir({ type: e.id === "autre" ? null : e.id, titreType: e.titre }); return; }
    caseDrive.current = e.id;
    setDuDrive(e.id);
    try { await direct.ouvrirDrive(); } finally { setDuDrive(null); }
  };
  const geste = useMutation({
    mutationFn: ({ chemin, corps, methode = "POST" }) => base44.request(methode, chemin, corps ? { body: corps } : undefined),
    onSuccess: (_, { message }) => { if (message) toast.success(message); rafraichir(); },
    onError: (e) => toast.error(e?.message || "Impossible"),
  });

  if (apercu) return <p className="m-0 py-8 text-center text-[13.5px] text-brume">Les pièces se déposent sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="La Data Room" etats={["Les emplacements", "Les pièces importées", "Presque prêt"]} />;
  if (isError || !data) return <p className="m-0 py-8 text-center text-[13.5px] text-alerte">La Data Room ne se charge pas. Rechargez la page.</p>;

  return (
    // Le style Revolut, validé sur la planche (2 déc. 2026, Jules : « applique-le ») : cartes pleines, titres au-dessus.
    // À la maquette Data room (4 déc. 2026, Jules, 02 Data room.html) : des colonnes d'au moins 280 px, 28 px entre les
    // rangées, 16 entre les colonnes ; les cases d'une rangée ont la même hauteur.
    <div className={seules ? `grid gap-3 ${titreSeules ? "" : "max-w-[560px]"}` : "grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] items-stretch gap-x-4 gap-y-7"}>
      {data.emplacements.filter((e) => !seules || seules.includes(e.id)).map((e) => (
        <Depot key={e.id} e={titreSeules ? { ...e, titre: titreSeules } : e} style="pleine" occupe={enCours === e.id || duDrive === e.id} infos={e.id === "fiche" ? <InfosDuBien dealId={dealId} onFait={rafraichir} /> : null}
          onDeposer={(fichiers) => fichiers.length && deposer.mutate({ type: e.id, fichiers })}
          onDrive={() => depuisDrive(e)} onVoir={setVue}
          onRetirer={setARetirer}
          onRetirerType={() => geste.mutate({ chemin: url(`types/${e.id}/retirer`), corps: {}, message: "Type retiré" })}
          onContexte={(id, contexte) => geste.mutate({ chemin: url(`documents/${id}/contexte`), corps: { contexte } })}
          onAnalyser={(d) => geste.mutate({ chemin: url(`documents/${d.id}/analyser`), corps: {}, message: "Lecture lancée : seules les lignes vides se remplissent" })} />
      ))}
      {!seules && <NouveauType style="pleine" occupe={enCours === "nouveau"} onImporter={(titre, contexte, fichiers) => deposer.mutateAsync({ titre, contexte, fichiers })} />}
      {direct.rendu}
      {drive.fenetre && <FenetreImportDrive dealId={dealId} type={drive.fenetre.type} titreType={drive.fenetre.titreType} onFermer={drive.fermer} onFait={rafraichir} />}
      {vue && (
        <PanneauSource key={vue.id} onFermer={() => setVue((x) => (x?.id === vue.id ? null : x))} className="overflow-y-auto overscroll-contain p-4 max-md:p-3 max-md:pt-[max(12px,env(safe-area-inset-top))]">
          {(fermer) => <Visionneuse dealId={dealId} extraction={{ document_id: vue.id, document_url: vue.url, document_mime: vue.mime, document_nom: vue.nom_propose || vue.nom }} onFermer={fermer} />}
        </PanneauSource>
      )}
      <AlertDialog open={!!aRetirer} onOpenChange={(o) => { if (!o) setARetirer(null); }}>
        <AlertDialogContent className="border-bord-vif bg-surface-pleine sm:rounded-bloc">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-encre">Retirer « {aRetirer?.nom} » ?</AlertDialogTitle>
            <AlertDialogDescription className="text-ardoise">La pièce sort du dossier et son fichier est supprimé.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => { geste.mutate({ chemin: `/api/preanalyse/dossiers/${dealId}/espace/documents/${aRetirer.id}`, methode: "DELETE", message: "Pièce retirée" }); setARetirer(null); }} className="bg-alerte text-fond hover:bg-alerte/90">Retirer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Après le dépôt, deux gestes dans l'ordre du travail (29 oct. 2026, Jules), en haut à droite du dossier, à gauche
// du « ⋯ » : ranger dans le Drive sous des noms proposés et relus (dans une fenêtre), puis lancer l'analyse.
// Voir server/deal/data-room.js.
/** Le menu ⋯ de la Data Room : les gestes qui ont quelque chose à faire. Une pastille quand des pièces attendent l'analyse. */
function MenuGestes({ gestes, pastille }) {
  const [ouvert, setOuvert] = useState(false);
  const zone = useFermerAuClicAilleurs(ouvert, () => setOuvert(false));
  return (
    <div ref={zone} className="relative flex-none">
      <button type="button" data-pilote="gestes-data-room" onClick={() => setOuvert((o) => !o)} aria-haspopup="menu" aria-expanded={ouvert} aria-label="Autres gestes de la Data Room" title="Autres gestes"
        className="k-btn k-btn--verre k-btn--rond relative text-encre">
        <MoreHorizontal className="h-4 w-4" />
        {pastille && <span aria-hidden className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-menthe" />}
      </button>
      {ouvert && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-30 min-w-[260px] rounded-[14px] border border-trait bg-surface-pleine py-1.5 shadow-xl duration-200 animate-in fade-in-0 zoom-in-95">
          {gestes.map(({ cle, Icone, tourne, texte, faire, off }) => (
            <button key={cle} data-geste={cle} role="menuitem" type="button" disabled={off} onClick={() => { setOuvert(false); faire(); }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-craie hover:bg-encre/[0.06] hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}>
              <Icone className={`h-3.5 w-3.5 flex-none ${tourne ? "animate-spin" : ""}`} />{texte}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ActionsDataRoom({ dossier, onRefresh = null, onAnalyse = null }) {
  const dealId = dossier?.deal_id;
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["depots", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/depots`),
    enabled: !!dealId,
  });
  const url = (chemin) => `/api/preanalyse/dossiers/${dealId}/analyse-pieces/depots/${chemin}`;
  const onFait = () => { queryClient.invalidateQueries({ queryKey: ["depots", dealId] }); queryClient.invalidateQueries({ queryKey: ["analyse-pieces", dealId] }); queryClient.invalidateQueries({ queryKey: ["autres-pieces", dealId] }); onRefresh?.(); };
  const [ouvert, setOuvert] = useState(false);
  const [noms, setNoms] = useState({});
  // Ajouter au Drive (29 oct. 2026, Jules) : une fois le Drive créé, seules les pièces qui n'y sont pas encore,
  // cochées d'office ; on décoche celles qu'on ne veut pas y mettre.
  const [ajout, setAjout] = useState(null);
  const [exclues, setExclues] = useState(() => new Set());
  const proposer = useMutation({
    mutationFn: ({ force = false, seulement = null } = {}) => base44.request("POST", url("noms"), { body: { force, seulement } }),
    onSuccess: (r) => {
      const n = {};
      for (const e of r.emplacements || []) for (const d of e.documents) n[d.id] = d.nom_propose || d.nom;
      setNoms(n);
      onFait();
    },
    onError: (e) => { toast.error(e?.message || "Les noms ne se proposent pas"); setOuvert(false); },
  });
  const ranger = useMutation({
    mutationFn: () => {
      const ids = ajout ? ajout.filter((id) => !exclues.has(id)) : null;
      return base44.request("POST", url("drive"), { body: { noms: ids ? Object.fromEntries(ids.map((id) => [id, noms[id]]).filter(([, n]) => n)) : noms, seulement: ids } });
    },
    onSuccess: (r) => {
      if (r.test) toast.success(`Dossier de test : ${r.renommees} pièce${r.renommees > 1 ? "s" : ""} renommée${r.renommees > 1 ? "s" : ""}, rien envoyé au Drive`);
      else if (r.erreurs?.length) toast.error(`${r.ranges} pièce${r.ranges > 1 ? "s" : ""} dans le Drive, ${r.erreurs.length} en échec : ${r.erreurs[0]}`);
      else toast.success(ajout ? `${r.ranges} pièce${r.ranges > 1 ? "s" : ""} ajoutée${r.ranges > 1 ? "s" : ""} au Drive` : "Pièces renommées et rangées dans le Drive");
      setOuvert(false);
      onFait();
    },
    // Le renommage a pu se faire même si le Drive refuse : la liste se relit.
    onError: (e) => { toast.error(e?.message || "Le Drive n'a pas répondu"); onFait(); },
  });
  const analyser = useMutation({
    mutationFn: () => base44.request("POST", url("analyser"), { body: {} }),
    onSuccess: (r) => {
      // La pastille en bas à gauche suit la lecture (1er déc. 2026).
      queryClient.invalidateQueries({ queryKey: ["analyses-en-cours"] });
      // Seules les pièces jamais lues partent à la lecture (29 oct. 2026, Jules) : les autres gardent leur analyse.
      toast.success(r.lancees ? `Lecture lancée : ${r.lancees} nouvelle${r.lancees > 1 ? "s" : ""} pièce${r.lancees > 1 ? "s" : ""}${r.deja ? `, les ${r.deja} autres gardent leur analyse` : ""}` : r.completees ? "Les informations du Bien se complètent" : "Tout est déjà lu");
      onFait();
      // On arrive sur l'onglet de la pièce lue (30 oct. 2026, Jules) : un PV mène à Copropriété.
      onAnalyse?.(r.onglet || null);
    },
    onError: (e) => toast.error(e?.message || "Lecture impossible"),
  });
  // Importer depuis un Drive (1er déc. 2026, Jules) : toujours là, surtout quand la Data Room est vide.
  const importDrive = <BoutonImportDrive dossier={dossier} onFait={onFait} />;
  if (!data) return importDrive;
  const pieces = data.emplacements.flatMap((e) => e.documents);
  if (!pieces.length) return importDrive;
  const aRanger = pieces.filter((d) => !d.drive_range_le).length;
  // « Ranger le document », « Ranger les 3 nouveaux documents »… : le verbe, le nombre, et « nouveaux » quand d'autres
  // ont déjà été rangés ou lus.
  const libelle = (verbe, n, nouveaux) => (n > 1 ? `${verbe} les ${n} ${nouveaux ? "nouveaux " : ""}documents` : `${verbe} le ${nouveaux ? "nouveau " : ""}document`);

  // Un seul bouton à droite, le reste derrière ⋯ (1er déc. 2026, Jules : « à droite, juste Importer depuis Google Drive, et
  // un bouton trois petits points avec les autres : ranger les documents dans le Drive, analyser les nouveaux »).
  const rangerDrive = () => {
    const nouvelles = data.drive_folder_url ? pieces.filter((d) => !d.drive_range_le).map((d) => d.id) : null;
    setAjout(nouvelles); setExclues(new Set()); setOuvert(true);
    proposer.mutate({ seulement: nouvelles });
  };
  const gestes = [
    data.nouvelles > 0 && { cle: "analyser", Icone: analyser.isPending ? Loader2 : Sparkles, tourne: analyser.isPending, texte: libelle("Analyser", data.nouvelles, !!data.deja_lues), faire: () => analyser.mutate(), off: analyser.isPending },
    aRanger > 0 && { cle: "ranger", Icone: FolderInput, texte: `${libelle("Ranger", aRanger, !!data.drive_folder_url)} dans le Drive`, faire: rangerDrive, off: proposer.isPending || ranger.isPending },
    data.drive_folder_url && { cle: "drive", Icone: ExternalLink, texte: "Ouvrir le Drive du dossier", faire: () => window.open(data.drive_folder_url, "_blank", "noopener") },
  ].filter(Boolean);

  return (
    <>
      {importDrive}
      {gestes.length > 0 && <MenuGestes gestes={gestes} pastille={data.nouvelles > 0} />}

      <Dialog open={ouvert} onOpenChange={(o) => { if (!o && !ranger.isPending) setOuvert(false); }}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto border-trait bg-fond text-encre">
          <DialogTitle className="text-[18px] font-normal text-encre">{ajout ? "Ranger les nouveaux documents dans le Drive" : "Ranger les documents dans le Drive"}</DialogTitle>
          <DialogDescription className="text-[13px] text-ardoise">{ajout ? "Les pièces importées depuis le dernier rangement, avec un nom proposé. Décochez celles à laisser hors du Drive ; ces noms deviennent aussi ceux de Klocka." : "Proposés en lisant le début de chaque pièce. Corrigez ce qui ne va pas : ces noms deviennent aussi ceux de Klocka."}</DialogDescription>
          {proposer.isPending ? (
            <div className="py-6"><Chargement titre="Les noms se préparent" etats={["Le début de chaque pièce", "Les dates et les parties", "Les noms proposés"]} /></div>
          ) : (
            <>
              {data.emplacements.map((e) => ({ ...e, documents: e.documents.filter((d) => !ajout || ajout.includes(d.id)) })).filter((e) => e.documents.length).map((e) => (
                <div key={e.id} className="mt-2">
                  <p className="m-0 mb-1 text-[11px] uppercase tracking-[.16em] text-brume">{e.titre}</p>
                  {e.documents.map((d) => {
                    const coche = !exclues.has(d.id);
                    return (
                      <div key={d.id} className={`flex items-start gap-3 border-t border-trait py-2 first:border-t-0 ${ajout && !coche ? "opacity-50" : ""}`}>
                        {ajout && (
                          <button type="button" role="checkbox" aria-checked={coche} aria-label={`${coche ? "Décocher" : "Cocher"} ${d.nom}`}
                            onClick={() => setExclues((x) => { const n = new Set(x); if (n.has(d.id)) n.delete(d.id); else n.add(d.id); return n; })}
                            className={`mt-2 grid h-5 w-5 flex-none place-items-center rounded-[6px] border transition-colors ${coche ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent"}`}>
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </button>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <input value={noms[d.id] ?? d.nom_propose ?? d.nom} onChange={(ev) => setNoms((n) => ({ ...n, [d.id]: ev.target.value }))} aria-label={`Nom de ${d.nom}`} disabled={ajout && !coche}
                            className="h-9 w-full rounded-[10px] border border-trait bg-surface px-3 text-[14px] text-encre outline-none focus:border-menthe max-md:text-[16px]" />
                          <span className="truncate text-[12px] text-brume" title={d.nom}>Aujourd'hui : {d.nom}{d.drive_range_le ? " · déjà dans le Drive" : ""}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => ranger.mutate()} disabled={ranger.isPending || (ajout && ajout.every((id) => exclues.has(id)))} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-60">
                  {ranger.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} {ajout ? (() => { const n = ajout.filter((id) => !exclues.has(id)).length; return `Ajouter ${n} pièce${n > 1 ? "s" : ""} au Drive`; })() : data.drive_folder_url ? "Ranger dans le Drive" : "Créer le dossier Drive"}
                </button>
                <button type="button" onClick={() => proposer.mutate({ force: true, seulement: ajout })} className="text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Proposer à nouveau</button>
                <span className="text-[12.5px] text-brume">Un sous-dossier par famille, et le Doc « Contexte du dossier ».</span>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Deux habits pour la même case (2 déc. 2026, Jules : « reprends la data room actuelle, juste le style Revolut, ne change
// pas le layout ») : « verre » (bord, ombre, flou), celui de la page ; « pleine » (carte grise pleine, sans bord ni ombre,
// comme À faire et la page Appels), essayé sur la planche /PlancheDataRoom.
const cadre = (survol, plein, style = "verre") => (style === "pleine"
  ? `flex min-h-[150px] flex-col rounded-[16px] p-4 text-left transition-[box-shadow,opacity] k-carte-fond ${survol ? "ring-2 ring-menthe/60" : "hover:opacity-95"}`
  : `flex min-h-[150px] flex-col rounded-[16px] border p-4 text-left shadow-lg backdrop-blur-xl transition-colors ${survol ? "border-menthe bg-menthe/[0.06]" : "border-bord-doux bg-[var(--k-surface)] hover:border-bord-vif"}`);

// L'état de lecture d'une pièce, sous son nom, dans une zone qui se lit (10 nov. 2026, Jules : « analyser ce document
// sans toucher aux autres lignes ») : « Analyser » lit cette pièce seule.
function LecturePiece({ d, onAnalyser }) {
  if (["en_attente", "en_cours"].includes(d.lecture)) return <span className="inline-flex items-center gap-1 text-[12px] text-ardoise"><Loader2 className="h-3 w-3 animate-spin" /> Lecture…</span>;
  if (d.lecture === "fait") return <span className="inline-flex items-center gap-1 text-[12px] text-menthe"><Check className="h-3 w-3" /> Analysée</span>;
  return (
    <button type="button" onClick={(ev) => { arreter(ev); onAnalyser(d); }} className="text-[12px] text-menthe hover:underline" style={{ background: "transparent" }}>
      {d.lecture === "erreur" ? "Lecture en échec · Réessayer" : "Analyser"}
    </button>
  );
}

// Les premières pièces d'une case, les autres derrière « Tout voir » (1er déc. 2026, Jules).
const PREMIERES = 3;

export function Depot({ e, occupe, infos = null, onDeposer, onDrive, onVoir, onRetirer, onRetirerType, onContexte, onAnalyser, style = "verre" }) {
  const ref = useRef(null);
  const zone = useRef(null);
  const [survol, setSurvol] = useState(false);
  const [choix, setChoix] = useState(false);
  const [tout, setTout] = useState(false);
  // La Fiche du bien refermée (2 déc. 2026, Jules : « la même taille que les autres cartes ; un petit chevron, Voir les
  // champs, qui les ouvre ») : ses champs se déplient sous la zone de dépôt.
  const [champs, setChamps] = useState(false);
  const n = e.documents.length;
  // Un clic sur la case : depuis l'ordinateur ou depuis un Drive (1er déc. 2026, Jules).
  const ouvrir = () => !occupe && setChoix(true);
  useEffect(() => {
    if (!choix) return undefined;
    const ailleurs = (ev) => { if (zone.current && !zone.current.contains(ev.target)) setChoix(false); };
    const touche = (ev) => { if (ev.key === "Escape") setChoix(false); };
    document.addEventListener("pointerdown", ailleurs);
    window.addEventListener("keydown", touche);
    return () => { document.removeEventListener("pointerdown", ailleurs); window.removeEventListener("keydown", touche); };
  }, [choix]);
  const vues = tout ? e.documents : e.documents.slice(0, PREMIERES);
  // Le titre de la case : dans la carte (verre), ou posé au-dessus, hors de la carte (pleine ; 2 déc. 2026, Jules : « mets les
  // titres des cases à l'extérieur des cards »), comme les titres de la page Appels.
  const dehors = style === "pleine";
  const entete = (
      <div className={`flex items-baseline justify-between gap-3 ${dehors ? "px-1" : ""}`}>
        <p className={`m-0 text-encre ${dehors ? "text-[17px] font-medium" : "text-[15px]"}`}>{e.titre}</p>
        <span className="flex items-center gap-1">
          {/* En haut à droite (29 oct. 2026, Jules) : un check quand tout ce qu'on attend est là, sinon le nombre. */}
          {n > 0 && (!e.attendus || n >= e.attendus)
            ? <span className="grid h-6 w-6 place-items-center rounded-full bg-menthe/15 text-menthe" title={`${n} fichier${n > 1 ? "s" : ""} importé${n > 1 ? "s" : ""}`} aria-label="Tout est importé"><Check className="h-3.5 w-3.5" /></span>
            : <span className="text-[12.5px] tabular-nums text-brume">{e.attendus ? `${n} / ${e.attendus}` : ""}</span>}
          {e.perso && !n && <button type="button" onClick={(ev) => { arreter(ev); onRetirerType(); }} className="grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label={`Retirer le type ${e.titre}`} title="Retirer ce type"><X className="h-3 w-3" /></button>}
        </span>
      </div>
  );
  const carte = (
    <section ref={zone} data-case={e.id} role="button" tabIndex={0} aria-label={`Importer : ${e.titre}`}
      onClick={ouvrir} onKeyDown={(ev) => { if (ev.target === ev.currentTarget && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); ouvrir(); } }}
      onDragOver={(ev) => { ev.preventDefault(); setSurvol(true); }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(ev) => { ev.preventDefault(); setSurvol(false); onDeposer([...ev.dataTransfer.files]); }}
      className={`relative cursor-pointer ${cadre(survol, n, style)}`}>
      {!dehors && entete}
      {n > 0 && (
        <ul className={`m-0 list-none space-y-1.5 p-0 ${dehors ? "" : "mt-2"}`}>
          {vues.map((d) => (
            <li key={d.id} className="group flex items-start gap-2.5 text-[13px]">
              {/* La vignette de la pièce, comme dans les tableaux de l'Analyse (29 oct. 2026, Jules) ; elle et le nom ouvrent
                  la pièce pour la voir (1er déc. 2026, Jules). */}
              <button type="button" onClick={(ev) => { arreter(ev); onVoir(d); }} className="flex-none" style={{ background: "transparent" }} aria-label={`Voir ${d.nom_propose || d.nom}`} title="Voir la pièce">
                <MiniaturePiece url={d.url} largeur={32} />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {/* Le même nom que le Drive et la colonne Source (29 oct. 2026, Jules) : le nom proposé, puis validé. */}
                  <button type="button" onClick={(ev) => { arreter(ev); onVoir(d); }} className="min-w-0 flex-1 truncate text-left text-craie hover:text-encre hover:underline" style={{ background: "transparent" }} title={d.nom_propose && d.nom_propose !== d.nom ? `Voir la pièce · fichier importé : ${d.nom}` : "Voir la pièce"}>{d.nom_propose || d.nom}</button>
                  {(e.lue || e.libre) && <LecturePiece d={d} onAnalyser={onAnalyser} />}
                  <span className="flex-none text-[12px] text-brume">{taille(d.taille)}</span>
                  <button type="button" onClick={(ev) => { arreter(ev); onRetirer(d); }} className="grid h-6 w-6 flex-none place-items-center rounded-full text-ardoise opacity-0 transition-opacity hover:text-encre group-hover:opacity-100 focus:opacity-100 max-md:opacity-100" style={{ background: "transparent" }} aria-label={`Retirer ${d.nom}`} title="Retirer"><X className="h-3 w-3" /></button>
                </div>
                {/* Le contexte s'écrit directement sous la pièce (29 oct. 2026, Jules), comme les cases de l'Analyse. */}
                <TexteEnPlace valeur={d.contexte || ""} placeholder="+ Ajouter du contexte" onEnregistrer={(t) => onContexte(d.id, t)}
                  classeCase="mt-0.5" className="text-[12.5px] leading-[1.45] text-ardoise placeholder:text-brume focus:text-encre max-md:text-[16px]" />
              </div>
            </li>
          ))}
          {n > PREMIERES && (
            <li>
              <button type="button" onClick={(ev) => { arreter(ev); setTout((v) => !v); }} className="text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
                {tout ? "Voir moins" : `Tout voir (${n})`}
              </button>
            </li>
          )}
        </ul>
      )}
      <input ref={ref} type="file" multiple className="hidden" onClick={arreter} onChange={(ev) => { onDeposer([...ev.target.files]); ev.target.value = ""; }} />
      {choix && (
        <div role="menu" onClick={arreter} className="absolute inset-x-4 bottom-4 z-10 rounded-[14px] border border-bord-vif bg-surface-pleine p-1 shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
          <button type="button" role="menuitem" autoFocus onClick={() => { setChoix(false); ref.current?.click(); }}
            className="flex w-full items-center gap-2.5 rounded-champ px-3 py-2 text-left text-[13.5px] text-craie hover:bg-encre/[0.05] hover:text-encre" style={{ background: "transparent" }}>
            <Monitor className="h-4 w-4 text-ardoise" /> Depuis l'ordinateur
          </button>
          <button type="button" role="menuitem" onClick={() => { setChoix(false); onDrive(); }}
            className="flex w-full items-center gap-2.5 rounded-champ px-3 py-2 text-left text-[13.5px] text-craie hover:bg-encre/[0.05] hover:text-encre" style={{ background: "transparent" }}>
            <HardDrive className="h-4 w-4 text-ardoise" /> Depuis Google Drive
          </button>
        </div>
      )}
      <p className="m-0 mt-auto flex items-center justify-center gap-1.5 pt-4 text-[12.5px] text-brume">
        {occupe && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {occupe ? "Import…" : n ? "Cliquez ou glissez pour en ajouter" : "Cliquez ou glissez un fichier"}
      </p>
      {infos && (
        <>
          <button type="button" onClick={(ev) => { arreter(ev); setChamps((v) => !v); }} aria-expanded={champs}
            className="mt-3 flex w-full items-center justify-between rounded-[10px] bg-barre px-3 py-2 text-left text-[13px] text-craie transition-colors hover:text-encre">
            <span>{champs ? "Masquer les champs" : "Voir les champs"}</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${champs ? "rotate-180" : ""}`} />
          </button>
          {champs && <div onClick={arreter} className="mt-2">{infos}</div>}
        </>
      )}
    </section>
  );
  if (!dehors) return carte;
  // À la maquette Data room (4 déc. 2026, Jules, 02 Data room.html) : le titre en `.k-section-titre` au-dessus, « N fichier(s) »
  // à droite ; la carte `k-card` de 28 px de rayon ; chaque pièce sur une ligne (icône dans un carré de 36 px, le nom, l'état
  // et le poids dessous, un ⋯ qui garde voir, contexte, analyser et retirer) ; « Ajouter un fichier » sous les pièces, ou
  // « Cliquez ou glissez un fichier » au milieu d'une case vide. On y glisse toujours un fichier.
  const sansAjout = !!infos && n > 0;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="k-section-titre truncate">{e.titre}</h2>
        <span className="flex flex-none items-center gap-1">
          {n > 0 && <span className="text-[13px] text-ardoise">{n} fichier{n > 1 ? "s" : ""}</span>}
          {e.perso && !n && <button type="button" onClick={onRetirerType} className="grid h-6 w-6 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label={`Retirer le type ${e.titre}`} title="Retirer ce type"><X className="h-3 w-3" /></button>}
        </span>
      </div>
      <section ref={zone} data-case={e.id} aria-label={e.titre}
        onDragOver={(ev) => { ev.preventDefault(); setSurvol(true); }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(ev) => { ev.preventDefault(); setSurvol(false); onDeposer([...ev.dataTransfer.files]); }}
        className={`k-card relative flex min-w-0 flex-1 flex-col gap-2 !overflow-visible p-2.5 transition-shadow ${survol ? "ring-2 ring-encre/40" : ""}`}>
        {vues.map((d) => <LignePiece key={d.id} d={d} lisible={e.lue || e.libre} onVoir={onVoir} onRetirer={onRetirer} onContexte={onContexte} onAnalyser={onAnalyser} />)}
        {n > PREMIERES && (
          <button type="button" onClick={() => setTout((v) => !v)} className="px-2.5 text-left text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            {tout ? "Voir moins" : `Tout voir (${n})`}
          </button>
        )}
        {!sansAjout && (choix ? (
          // Le choix de la source dans la case même (5 déc. 2026, Jules : « redesign pour que ce soit en accord avec notre
          // système de design ») : deux tuiles au dessin d'une pièce (carré d'icône `ctl`, nom, mot dessous), à la place de
          // « Cliquez ou glissez » ; plus de menu bordé posé sur les pièces. Un clic ailleurs ou Échap referme.
          <div role="menu" aria-label={`Ajouter à ${e.titre}`} className={`grid flex-auto grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-2 duration-200 animate-in fade-in-0 zoom-in-[0.98] ${n ? "" : "min-h-24 content-center"}`}>
            <ChoixSource icone={Monitor} titre="Ordinateur" detail="Choisir un fichier" autoFocus onClick={() => { setChoix(false); ref.current?.click(); }} />
            <ChoixSource icone={HardDrive} titre="Google Drive" detail="Dans votre Drive" onClick={() => { setChoix(false); onDrive(); }} />
          </div>
        ) : (
          <button type="button" onClick={ouvrir} disabled={occupe}
            className={`flex w-full flex-auto items-center justify-center gap-1.5 px-3.5 text-[14px] text-ardoise transition-colors hover:text-encre ${n ? "min-h-11" : "min-h-24"}`}
            style={{ background: "transparent" }}>
            {occupe && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {occupe ? "Import…" : n ? "Ajouter un fichier" : "Cliquez ou glissez un fichier"}
          </button>
        ))}
        {infos && (
          <>
            <button type="button" onClick={() => setChamps((v) => !v)} aria-expanded={champs}
              className="flex h-11 w-full items-center justify-between rounded-[16px] px-3.5 text-left text-[14px] text-encre transition-colors hover:bg-ctl"
              style={{ background: "transparent" }}>
              <span>{champs ? "Masquer les champs" : "Voir les champs"}</span>
              <ChevronDown className={`h-4 w-4 transition-transform ${champs ? "rotate-180" : ""}`} />
            </button>
            {champs && <div className="px-2.5 pb-1">{infos}</div>}
          </>
        )}
        <input ref={ref} type="file" multiple className="hidden" onChange={(ev) => { onDeposer([...ev.target.files]); ev.target.value = ""; }} />
      </section>
    </div>
  );
}

/** Une source d'import, au dessin d'une pièce : le carré d'icône, le nom, un mot dessous. */
function ChoixSource({ icone: Icone, titre, detail, onClick, autoFocus = false, menu = true, disabled = false }) {
  return (
    <button type="button" role={menu ? "menuitem" : undefined} autoFocus={autoFocus} onClick={onClick} disabled={disabled}
      className="group/source flex min-w-0 items-center gap-3 rounded-[18px] bg-encre/[0.04] p-2.5 text-left transition-colors disabled:pointer-events-none disabled:opacity-50 hover:bg-encre/[0.08] focus-visible:bg-encre/[0.08] focus-visible:outline-none">
      <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-ctl text-encre transition-transform duration-200 group-hover/source:scale-105">
        <Icone className="h-[18px] w-[18px]" strokeWidth={1.6} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[14px] leading-5 text-encre">{titre}</span>
        <span className="block truncate text-[12px] leading-4 text-ardoise">{detail}</span>
      </span>
    </button>
  );
}

/** Une pièce dans sa case (maquette Data room, 4 déc. 2026) : l'icône et le nom ouvrent la pièce ; le reste est sous le ⋯. */
function LignePiece({ d, lisible, onVoir, onRetirer, onContexte, onAnalyser }) {
  const [menu, setMenu] = useState(false);
  const [contexte, setContexte] = useState(false);
  const zoneMenu = useFermerAuClicAilleurs(menu, () => setMenu(false));
  const nom = d.nom_propose || d.nom;
  const etat = ["en_attente", "en_cours"].includes(d.lecture) ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Lecture…</span>
    : d.lecture === "fait" ? <span className="text-pos">Analysée</span>
      : d.lecture === "erreur" ? <button type="button" onClick={() => onAnalyser(d)} className="text-alerte hover:underline" style={{ background: "transparent" }}>Lecture en échec · Réessayer</button>
        : lisible ? <button type="button" onClick={() => onAnalyser(d)} className="text-encre hover:underline" style={{ background: "transparent" }}>Analyser</button> : null;
  const gestes = [
    { texte: "Voir la pièce", faire: () => onVoir(d) },
    { texte: d.contexte ? "Modifier le contexte" : "Ajouter du contexte", faire: () => setContexte(true) },
    lisible && d.lecture !== "fait" && !["en_attente", "en_cours"].includes(d.lecture) && { texte: "Analyser cette pièce", faire: () => onAnalyser(d) },
    { texte: "Retirer", faire: () => onRetirer(d), alerte: true },
  ].filter(Boolean);
  return (
    <div className="flex items-start gap-3 py-2 pl-2.5 pr-1">
      <button type="button" onClick={() => onVoir(d)} aria-label={`Voir ${nom}`} title="Voir la pièce"
        className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-ctl text-encre">
        <FileText className="h-[18px] w-[18px]" strokeWidth={1.6} />
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onVoir(d)} title={d.nom_propose && d.nom_propose !== d.nom ? `${nom} · fichier importé : ${d.nom}` : nom}
          className="block w-full truncate text-left text-[14px] leading-5 text-encre hover:underline" style={{ background: "transparent" }}>{nom}</button>
        <p className="m-0 truncate text-[12px] leading-4 text-ardoise">{etat}{etat && d.taille ? " · " : ""}{taille(d.taille)}</p>
        {(contexte || d.contexte) && (
          <TexteEnPlace valeur={d.contexte || ""} placeholder="Le contexte de cette pièce" onEnregistrer={(t) => { onContexte(d.id, t); setContexte(false); }}
            classeCase="mt-1" className="text-[12.5px] leading-[1.45] text-ardoise placeholder:text-brume focus:text-encre max-md:text-[16px]" />
        )}
      </div>
      <div ref={zoneMenu} className="relative flex-none">
        <button type="button" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} aria-label="Options du fichier"
          className="grid h-[30px] w-[30px] place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <MoreHorizontal className="h-4 w-4" />
        </button>
        {menu && (
          <div role="menu" className="absolute right-0 top-[calc(100%+4px)] z-30 min-w-[200px] rounded-[14px] border border-trait bg-surface-pleine py-1.5 shadow-xl duration-200 animate-in fade-in-0 zoom-in-95">
            {gestes.map((g) => (
              <button key={g.texte} role="menuitem" type="button" onClick={() => { setMenu(false); g.faire(); }}
                className={`flex w-full px-3.5 py-2 text-left text-[13px] hover:bg-encre/[0.06] ${g.alerte ? "text-alerte" : "text-craie hover:text-encre"}`} style={{ background: "transparent" }}>
                {g.texte}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Le « + » : on nomme le type de document, on peut dire son contexte, puis on choisit le fichier, sur
// l'ordinateur ou dans Google Drive (7 déc. 2026, Jules), avec les deux tuiles des autres cases.
export function NouveauType({ occupe, onImporter, style = "verre" }) {
  const ref = useRef(null);
  const [ouvert, setOuvert] = useState(false);
  const [titre, setTitre] = useState("");
  const [contexte, setContexte] = useState("");
  const [survol, setSurvol] = useState(false);
  const fermer = () => { setOuvert(false); setTitre(""); setContexte(""); };
  const importer = (fichiers) => {
    if (!fichiers.length || !titre.trim()) return;
    onImporter(titre.trim(), contexte, fichiers).then(fermer).catch(() => {});
  };
  const [duDrive, setDuDrive] = useState(false);
  const drive = useAjoutFichier({ onFichiers: importer });
  const depuisDrive = async () => { setDuDrive(true); try { await drive.ouvrirDrive(); } finally { setDuDrive(false); } };
  const attente = occupe || duDrive;
  const dehors = style === "pleine";
  // Hors de la carte, le titre est posé au-dessus comme celui des autres cases ; la carte garde le « + ».
  const avecTitre = (carte) => (dehors ? <div className="flex min-w-0 flex-col gap-3"><h2 className="k-section-titre px-1">Autre type de document</h2>{carte}</div> : carte);
  if (!ouvert) {
    return avecTitre(
      dehors ? (
        // Comme une case vide (maquette Data room, 4 déc. 2026) ; le clic demande d'abord le nom du type.
        <button type="button" onClick={() => setOuvert(true)} className="k-card flex min-h-[116px] flex-1 items-center justify-center p-2.5 text-[14px] text-ardoise transition-colors hover:text-encre">
          Cliquez ou glissez un fichier
        </button>
      ) : (
        <button type="button" onClick={() => setOuvert(true)} className={`${cadre(false, false, style)} items-center justify-center gap-2 text-brume hover:text-encre`} style={{ background: "rgb(var(--k-rail-rgb))" }}>
          <Plus className="h-5 w-5" />
          <span className="text-[13.5px]">Autre type de document</span>
        </button>
      ),
    );
  }
  return avecTitre(
    <section onDragOver={(ev) => { ev.preventDefault(); if (titre.trim()) setSurvol(true); }} onDragLeave={() => setSurvol(false)}
      onDrop={(ev) => { ev.preventDefault(); setSurvol(false); importer([...ev.dataTransfer.files]); }}
      className={`${cadre(survol, false, style)} gap-2`}>
      <input autoFocus value={titre} onChange={(ev) => setTitre(ev.target.value)} placeholder="Type de document : ancien bail, état locatif…" aria-label="Type de document"
        onKeyDown={(ev) => { if (ev.key === "Escape") fermer(); }}
        className="h-9 w-full rounded-[10px] border border-trait bg-surface px-3 text-[14px] text-encre outline-none focus:border-menthe max-md:text-[16px]" />
      <textarea value={contexte} onChange={(ev) => setContexte(ev.target.value)} rows={3} placeholder="Contexte, facultatif : ce que l'IA doit savoir de ce document" aria-label="Contexte"
        className="w-full resize-y rounded-[10px] border border-trait bg-surface px-3 py-2 text-[13.5px] leading-[1.5] text-encre outline-none focus:border-menthe max-md:text-[16px]" />
      <input ref={ref} type="file" multiple className="hidden" onChange={(ev) => { importer([...ev.target.files]); ev.target.value = ""; }} />
      <div className="mt-auto grid grid-cols-[repeat(auto-fit,minmax(168px,1fr))] gap-2">
        <ChoixSource menu={false} icone={Monitor} titre="Ordinateur" detail="Choisir un fichier" disabled={!titre.trim() || attente} onClick={() => ref.current?.click()} />
        <ChoixSource menu={false} icone={HardDrive} titre="Google Drive" detail="Dans votre Drive" disabled={!titre.trim() || attente} onClick={depuisDrive} />
      </div>
      {drive.rendu}
      <div className="flex items-center justify-between gap-3 px-1">
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-brume">{attente ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Import…</> : titre.trim() ? "" : "Nommez d'abord le type"}</span>
        <button type="button" onClick={fermer} className="text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
      </div>
    </section>
  );
}

/**
 * Les informations du bien, dans la boîte « Fiche du bien » (30 oct. 2026, Jules) : obligatoires pour passer aux étapes
 * suivantes. Une fiche déposée ? Seuls les champs qu'elle ne donne pas se remplissent ; sans fiche, tous.
 */
function InfosDuBien({ dealId, onFait }) {
  const { data } = useQuery({
    queryKey: ["infos-du-bien", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/infos-du-bien`),
    enabled: !!dealId,
  });
  const [saisie, setSaisie] = useState({});
  const enregistrer = useMutation({
    mutationFn: () => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/infos-du-bien`, { body: { champs: saisie } }),
    onSuccess: () => { setSaisie({}); toast.success("Informations enregistrées"); onFait?.(); },
    onError: (e) => toast.error(e?.message || "Impossible d'enregistrer"),
  });
  if (!data) return null;
  const aMontrer = data.fiche ? data.champs.filter((c) => c.manque) : data.champs;
  const rempli = Object.values(saisie).some((v) => String(v || "").trim());
  if (!aMontrer.length) {
    return <p className="m-0 mt-3 flex items-center gap-1.5 text-[12.5px] text-menthe" onClick={arreter}><Check className="h-3.5 w-3.5" /> Toutes les informations du bien sont là</p>;
  }
  return (
    <div className="mt-3 border-t border-trait pt-3" onClick={arreter} onKeyDown={arreter}>
      <p className="m-0 text-[12.5px] text-ardoise">
        {data.fiche ? "La fiche ne donne pas tout. À compléter pour passer aux étapes suivantes :" : "Sans fiche, remplissez les informations du bien (obligatoires pour passer aux étapes suivantes) :"}
      </p>
      <form className="mt-2 grid gap-2" onSubmit={(ev) => { ev.preventDefault(); if (rempli) enregistrer.mutate(); }}>
        {aMontrer.map((c) => (
          <label key={c.id} className="grid gap-0.5 text-[12px] text-brume">
            {c.libelle} <span className="text-ambre">*</span>
            <input value={saisie[c.id] ?? (c.valeur != null ? String(c.valeur) : "")} onChange={(ev) => setSaisie((s) => ({ ...s, [c.id]: ev.target.value }))} placeholder={c.exemple}
              inputMode={c.type === "nombre" ? "decimal" : "text"}
              className="h-9 w-full rounded-[10px] border border-trait bg-surface px-3 text-[14px] text-encre outline-none focus:border-menthe max-md:text-[16px]" />
          </label>
        ))}
        <button type="submit" disabled={!rempli || enregistrer.isPending}
          className="mt-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
          {enregistrer.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Enregistrer
        </button>
      </form>
    </div>
  );
}
