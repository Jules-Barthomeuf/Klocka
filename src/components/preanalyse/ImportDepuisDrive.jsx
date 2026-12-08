import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { ArrowLeft, Check, ChevronDown, File, Folder, Loader2, Search, X } from "lucide-react";
import MiniaturePiece from "@/components/preanalyse/MiniaturePiece";
import { ouvrirGoogleDrive } from "@/components/ui/ajout-fichier";
import { Visionneuse } from "@/components/preanalyse/AnalyseDocuments";

// Importer depuis un Drive (1er déc. 2026, Jules : « on doit actuellement mettre un à un les documents ; on clique sur le
// Drive qu'on veut et hop ça met les docs ; on sélectionne les documents qu'on veut ou sinon tout le dossier ») :
//   1. le dossier : un lien collé ou un dossier de la liste ;
//   2. ses fichiers, sous-dossiers compris, tous cochés : on décoche ce qu'on ne veut pas ;
//   3. pour chacun, la case et le nom proposés : on regarde la pièce à droite, on corrige, on enlève, on valide.
// Le nombre de fichiers du Drive reste affiché à chaque étape, à côté du nombre importé : pas besoin de retourner dans
// le Drive vérifier qu'il n'en manque pas. Le Drive d'origine n'est jamais modifié. Voir server/deal/import-drive.js.

const taille = (o) => (!o ? "" : o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);
const quand = (iso) => (iso && !isNaN(new Date(iso)) ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
/** Le bouton de la Data Room, et la fenêtre. Un import laissé ouvert se reprend où il en était. */
const useImportDrive = (dealId) => useQuery({
  queryKey: ["import-drive", dealId],
  queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/import-drive`),
  enabled: !!dealId,
  // Tant qu'une lecture tourne, ou qu'une pièce cochée dans « Non importées » se lit (2 déc. 2026).
  refetchInterval: (q) => (q.state.data?.import?.statut === "lecture" || (q.state.data?.import?.fichiers || []).some((f) => f.etat === "attente") ? 1500 : false),
});

/**
 * Ouvrir Google Drive (1er déc. 2026, Jules : « ça doit dire Importer depuis Google Drive ; ça ouvre le Drive direct ») :
 * le sélecteur de Google s'ouvre sur le Drive de la personne ; on y choisit un dossier ou des fichiers, et la fenêtre
 * s'ouvre sur la relecture (cases et noms proposés). Un import en cours se reprend. Sans compte Google à soi, ou si le
 * sélecteur ne s'ouvre pas, la fenêtre de Klocka (lien collé, dossiers de l'équipe) prend le relais.
 * `type` : ouvert depuis une case de la Data Room, tout va dans cette case.
 */
export function useOuvrirGoogleDrive(dealId) {
  const queryClient = useQueryClient();
  const { data } = useImportDrive(dealId);
  const [fenetre, setFenetre] = useState(null); // { type, titreType } : la fenêtre ouverte
  const [envoi, setEnvoi] = useState(false);
  const ouvrir = async ({ type = null, titreType = null } = {}) => {
    if (data?.import && data.import.statut !== "erreur") { setFenetre({ type, titreType }); return; }
    let choisis;
    try {
      choisis = await ouvrirGoogleDrive({ multiple: true, dossiers: true });
    } catch (e) {
      console.warn("[drive] sélecteur Google :", e?.message || e);
      setFenetre({ type, titreType });
      return;
    }
    if (choisis === null) { setFenetre({ type, titreType }); return; }
    if (!choisis.length) return;
    setEnvoi(true);
    try {
      const r = await base44.request("POST", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/import-drive`, { body: { selection: choisis, type } });
      queryClient.setQueryData(["import-drive", dealId], { import: r.import, cases: r.cases });
      setFenetre({ type, titreType });
    } catch (e) {
      toast.error(e?.message || "Le Drive n'a pas répondu");
    } finally {
      setEnvoi(false);
    }
  };
  return { ouvrir, envoi, enCours: data?.import || null, fenetre, fermer: () => setFenetre(null) };
}

export default function BoutonImportDrive({ dossier, onFait = null }) {
  const dealId = dossier?.deal_id;
  const { ouvrir, envoi, enCours, fenetre, fermer } = useOuvrirGoogleDrive(dealId);
  return (
    <>
      <button type="button" data-pilote="import-drive" data-import={enCours?.statut || undefined} onClick={() => ouvrir()} disabled={envoi}
        className="k-btn k-btn--principal flex-none !text-[14px] !font-medium disabled:opacity-70">
        {(envoi || enCours?.statut === "lecture") && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {enCours && enCours.statut !== "erreur" ? (enCours.statut === "pret" ? "Import Drive à valider" : "Import Drive en cours") : "Importer depuis Google Drive"}
      </button>
      {fenetre && <FenetreImportDrive dealId={dealId} type={fenetre.type} titreType={fenetre.titreType} onFermer={fermer} onFait={onFait} />}
    </>
  );
}

/**
 * La fenêtre d'import. `type` : ouverte depuis une case de la Data Room (1er déc. 2026, Jules : « quand on clique sur une
 * case on importe soit depuis Drive soit depuis l'ordinateur »), tout ce qui est importé va dans cette case.
 */
export function FenetreImportDrive({ dealId, type = null, titreType = null, onFermer, onFait }) {
  const { data: etat } = useImportDrive(dealId);
  const queryClient = useQueryClient();
  const base = `/api/preanalyse/dossiers/${dealId}/analyse-pieces/import-drive`;
  const [dossier, setDossier] = useState(null); // le dossier choisi, avant l'import : son lien ou son id
  const rafraichir = () => queryClient.invalidateQueries({ queryKey: ["import-drive", dealId] });
  useEffect(() => {
    const touche = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);

  const lancer = useMutation({
    mutationFn: ({ ref, fichiers }) => base44.request("POST", base, { body: { dossier: ref, fichiers, type } }),
    onSuccess: (r) => { queryClient.setQueryData(["import-drive", dealId], { import: r.import, cases: r.cases }); setDossier(null); },
    onError: (e) => toast.error(e?.message || "Le Drive n'a pas répondu"),
  });
  const annuler = useMutation({
    mutationFn: () => base44.request("POST", `${base}/annuler`, { body: {} }),
    onSuccess: () => { rafraichir(); },
  });

  const imp = etat?.import;
  let corps;
  if (imp && imp.statut !== "erreur") corps = <Relecture imp={imp} cases={etat.cases || []} base={base} onRecommencer={() => annuler.mutate()} onFini={(r) => { rafraichir(); onFait?.(r); onFermer(); }} onFermer={onFermer}
    onImport={(r) => queryClient.setQueryData(["import-drive", dealId], { import: r.import, cases: r.cases })} />;
  else if (dossier) corps = <ContenuDossier base={base} dossier={dossier} occupe={lancer.isPending} onRetour={() => setDossier(null)} onImporter={(fichiers) => lancer.mutate({ ref: dossier.ref, fichiers })} onFermer={onFermer} />;
  else corps = <ChoixDossier base={base} erreur={imp?.statut === "erreur" ? imp.erreur : null} onChoisir={setDossier} onFermer={onFermer} />;

  // Dans un portail, comme les autres fenêtres de la Data Room (PanneauSource, AutresPieces) (1er déc. 2026, Jules : « j'arrive
  // pas à cliquer dans la page ») : posée dans le dossier, la fenêtre restait prise dans son cadre (translateZ du contenu,
  // Analyse.jsx), décalée, rognée et sous la bande du haut. Ses clics ne remontent pas à la case qui l'a ouverte.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Importer depuis Google Drive" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onFermer(); }}
      className="animate-in fade-in fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm duration-200 max-md:p-3 md:left-[var(--k-barre-largeur,0px)]">
      {/* Le même cadre à chaque étape (2 déc. 2026, Jules : « tout dans le même style ») : chaque étape porte son en-tête. */}
      <div className="flex h-[min(88vh,820px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-bloc border border-bord-vif bg-fond text-encre shadow-[0_30px_80px_rgba(0,0,0,.5)] max-md:h-[calc(100dvh-24px)]">
        {corps}
      </div>
    </div>,
    document.body,
  );
}

// Le même habit pour toutes les étapes (2 déc. 2026, Jules : « l'écran de chargement, la sélection des documents :
// exactement le même style que ce qu'il y a après, et la data room ; tout dans le même style ») : un en-tête centré (le
// grand compte, la croix et le retour en ronds), les lignes en cartes, le même pied.
// 7 déc. 2026 (Jules, planche, « je préfère la C », layout inchangé) : une carte pleine par ligne, 8 px entre elles, celle
// qu'on regarde cerclée ; les cases et le bouton en blanc ; la pièce d'un bord à l'autre de sa carte.
function EnTete({ children, onFermer, onRetour = null }) {
  return (
    <header className="relative flex flex-none flex-col items-center gap-3 px-16 pb-4 pt-6 text-center">
      {onRetour && <button type="button" onClick={onRetour} className="absolute left-5 top-5 grid h-9 w-9 place-items-center rounded-full bg-ctl text-ardoise hover:text-encre" aria-label="Revenir" title="Revenir"><ArrowLeft className="h-4 w-4" /></button>}
      {children}
      <button type="button" onClick={onFermer} className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-full bg-ctl text-ardoise hover:text-encre" aria-label="Fermer" title="Fermer (Échap)"><X className="h-4 w-4" /></button>
    </header>
  );
}
const Compte = ({ n, sur, mot }) => <p className="m-0 text-[15px] text-ardoise"><span className="font-titre text-[34px] font-normal tabular-nums leading-none tracking-[-0.02em] text-encre">{n}</span> / {pluriel(sur, mot)}</p>;
const Pied = ({ children }) => <footer className="flex flex-none flex-wrap items-center gap-4 px-6 py-5">{children}</footer>;
const CARTE = "rounded-[16px] bg-surface-pleine";
const CARTE_LISTE = "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-[16px]";
const LIGNE = `flex w-full flex-none items-center gap-3 border-0 px-3.5 py-3 text-left transition-colors ${CARTE}`;
const SURVOL = "hover:bg-[image:linear-gradient(rgb(var(--k-encre-rgb)/0.04),rgb(var(--k-encre-rgb)/0.04))]";
const ICI = "bg-[image:linear-gradient(rgb(var(--k-encre-rgb)/0.05),rgb(var(--k-encre-rgb)/0.05))] outline outline-[1.5px] -outline-offset-[1.5px] outline-encre/[0.55]";
const BOUTON = "k-btn k-btn--principal !px-6";

// 1. Le dossier : un lien collé, ou un dossier de la liste (les plus récents d'abord, filtrés par nom).
function ChoixDossier({ base, erreur, onChoisir, onFermer }) {
  const [recherche, setRecherche] = useState("");
  const [lien, setLien] = useState("");
  const [cherche, setCherche] = useState("");
  useEffect(() => { const t = setTimeout(() => setCherche(recherche.trim()), 300); return () => clearTimeout(t); }, [recherche]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["import-drive-dossiers", base, cherche],
    queryFn: () => base44.request("GET", `${base}/dossiers?recherche=${encodeURIComponent(cherche)}`),
  });
  return (
    <>
      <EnTete onFermer={onFermer}>
        <p className="m-0 text-[24px] leading-[1.2] text-encre">Choisir un dossier du Drive</p>
        <p className="m-0 text-[13px] text-ardoise">Colle son lien ou cherche-le par nom. Le Drive n'est jamais modifié.</p>
      </EnTete>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-5">
        {erreur && <p className="m-0 px-1 text-[13px] text-alerte">L'import précédent n'a pas abouti : {erreur}</p>}
        <div className="flex gap-2 max-md:flex-col">
          <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (lien.trim()) onChoisir({ ref: lien.trim(), nom: null }); }}>
            <input value={lien} onChange={(e) => setLien(e.target.value)} placeholder="Coller le lien du dossier Drive" aria-label="Lien du dossier Drive"
              className="h-10 min-w-0 flex-1 rounded-full border-0 bg-ctl px-4 text-[14px] text-encre outline-none placeholder:text-brume focus:ring-1 focus:ring-encre/50 max-md:text-[16px]" />
            <button type="submit" disabled={!lien.trim()} className="k-btn k-btn--principal !h-10 flex-none">Ouvrir</button>
          </form>
          <label className="flex h-10 flex-1 items-center gap-2.5 rounded-full bg-ctl px-4">
            <Search className="h-4 w-4 flex-none text-brume" />
            <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un dossier par nom" aria-label="Chercher un dossier"
              className="w-full border-0 bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          </label>
        </div>
        <div className={CARTE_LISTE}>
          {data && !data.compte ? (
            <p className="m-0 px-3 py-6 text-[13.5px] text-ardoise">Aucun compte Google avec l'accès Drive n'est connecté. Connectez-en un depuis le dashboard, en accordant l'accès Drive.</p>
          ) : isLoading ? (
            <p className="m-0 inline-flex items-center gap-2 px-3 py-6 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Les dossiers du Drive…</p>
          ) : error ? (
            <p className="m-0 px-3 py-6 text-[13.5px] text-alerte">{error?.message || "Drive injoignable"}</p>
          ) : !data?.dossiers?.length ? (
            <p className="m-0 px-3 py-6 text-[13.5px] text-brume">Aucun dossier{cherche ? ` ne contient « ${cherche} »` : ""}.</p>
          ) : data.dossiers.map((d) => (
            <button key={d.id} type="button" onClick={() => onChoisir({ ref: d.id, nom: d.nom })} className={`${LIGNE} ${SURVOL}`}>
              <Folder className="h-4 w-4 flex-none text-ardoise" />
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-encre">{d.nom}</span>
              <span className="flex-none text-[12.5px] text-brume">{quand(d.modifie_le)}</span>
            </button>
          ))}
        </div>
      </div>
      <Pied><span className="text-[12.5px] text-ardoise">{data?.compte ? `Lu avec ${data.compte}.` : ""}</span></Pied>
    </>
  );
}

// 2. Les fichiers du dossier, tous cochés : « tout le dossier » d'un clic, ou seulement ceux qu'on garde.
function ContenuDossier({ base, dossier, occupe, onRetour, onImporter, onFermer }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["import-drive-contenu", base, dossier.ref],
    queryFn: () => base44.request("GET", `${base}/contenu?dossier=${encodeURIComponent(dossier.ref)}`),
    retry: false,
  });
  const [decoches, setDecoches] = useState(() => new Set());
  const fichiers = data?.fichiers || [];
  const importables = fichiers.filter((f) => f.importable);
  const coches = importables.filter((f) => !decoches.has(f.drive_id));
  const tout = coches.length === importables.length;
  const basculer = (id) => setDecoches((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const groupes = useMemo(() => {
    const m = new Map();
    for (const f of fichiers) { if (!m.has(f.chemin)) m.set(f.chemin, []); m.get(f.chemin).push(f); }
    return [...m.entries()];
  }, [fichiers]);
  return (
    <>
      <EnTete onFermer={onFermer} onRetour={onRetour}>
        {data ? <Compte n={coches.length} sur={fichiers.length} mot="fichier" /> : <p className="m-0 text-[24px] leading-[1.2] text-encre">{dossier.nom || "Le dossier"}</p>}
        <div className="inline-flex items-center gap-1 rounded-full bg-ctl p-1">
          <button type="button" onClick={() => setDecoches(tout ? new Set(importables.map((f) => f.drive_id)) : new Set())} aria-pressed={tout}
            className={`h-8 rounded-full px-4 text-[13px] transition-colors ${tout ? "bg-seg-on text-encre" : "text-craie hover:text-encre"}`} style={tout ? undefined : { background: "transparent" }}>Tout le dossier</button>
          <span className="truncate px-3 text-[13px] text-ardoise">{data?.dossier?.nom || dossier.nom || ""}</span>
        </div>
      </EnTete>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-5">
        <p className="m-0 px-1 text-[12.5px] text-ardoise">Coche ce que tu veux importer. Les fichiers grisés restent dans le Drive, leur raison à droite.{data?.tronque ? " Seuls les 300 premiers fichiers sont montrés." : ""}</p>
        <div className={CARTE_LISTE}>
          {isLoading ? (
            <p className="m-0 inline-flex items-center gap-2 px-3 py-6 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Le contenu du dossier…</p>
          ) : error ? (
            <p className="m-0 px-3 py-6 text-[13.5px] text-alerte">{error?.message || "Ce dossier ne s'ouvre pas"}</p>
          ) : !fichiers.length ? (
            <p className="m-0 px-3 py-6 text-[13.5px] text-brume">Ce dossier est vide.</p>
          ) : groupes.map(([chemin, liste]) => (
            <div key={chemin || "racine"} className="flex flex-none flex-col gap-2">
              {chemin && <p className="m-0 px-3.5 pt-2 text-[12px] text-brume">{chemin}</p>}
              {liste.map((f) => {
                const coche = f.importable && !decoches.has(f.drive_id);
                return (
                  <div key={f.drive_id} onClick={() => f.importable && basculer(f.drive_id)}
                    className={`${LIGNE} ${f.importable ? `cursor-pointer ${SURVOL}` : "opacity-50"}`}>
                    <CaseP coche={coche} onClick={f.importable ? () => basculer(f.drive_id) : null} label={`${coche ? "Décocher" : "Cocher"} ${f.nom}`} />
                    <File className="h-4 w-4 flex-none text-ardoise" strokeWidth={1.7} />
                    <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-encre" title={f.nom}>{f.nom}</span>
                    <span className="flex-none text-[12px] tabular-nums text-brume">{f.raison || taille(f.taille)}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <Pied>
        <span className="min-w-0 flex-1 text-[12.5px] text-ardoise">Rien n'entre dans la Data Room avant ta relecture : chaque pièce est lue, puis tu valides sa case et son nom.</span>
        <button type="button" disabled={!coches.length || occupe} onClick={() => onImporter(tout ? null : coches.map((f) => f.drive_id))} className={BOUTON}>
          {occupe && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {tout ? "Importer tout le dossier" : `Importer ${pluriel(coches.length, "fichier")}`}
        </button>
      </Pied>
    </>
  );
}

/** La case à cocher des étapes, blanche comme le bouton principal ; sans `onClick`, elle n'est que montrée. */
function CaseP({ coche, onClick = null, label }) {
  return (
    <button type="button" role="checkbox" aria-checked={coche} aria-label={label} disabled={!onClick} onClick={(ev) => { ev.stopPropagation(); onClick?.(); }}
      className={`grid h-5 w-5 flex-none place-items-center rounded-[6px] border transition-colors ${coche ? "border-transparent bg-[var(--k-inverse)] text-[var(--k-on-inverse)]" : "border-bord-vif text-transparent"} disabled:cursor-default`}>
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  );
}

// 3. La lecture, puis la relecture : chaque pièce avec sa case et son nom proposés, la pièce ouverte à droite.
/**
 * `simuler` (planche /PlancheDataRoom, 2 déc. 2026) : la validation sans serveur ; rend { importes, total }.
 * `simulerImport` : l'import d'une pièce restée dans le Drive, sans serveur.
 */
export function Relecture({ imp, cases, base, onRecommencer, onFini, onFermer = () => {}, simuler = null, simulerImport = null, simulerType = null, onImport = null }) {
  const fichiers = imp.fichiers || [];
  const prets = fichiers.filter((f) => f.etat === "pret");
  const [choix, setChoix] = useState({}); // id -> { type, nom, garde }
  const val = (f) => ({ type: f.type, nom: f.nom, garde: true, ...(choix[f.id] || {}) });
  const poser = (id, patch) => setChoix((c) => ({ ...c, [id]: { ...(c[id] || {}), ...patch } }));
  const [ouvert, setOuvert] = useState(null);
  const [onglet, setOnglet] = useState("importees");
  // Les pièces cochées dans « Non importées », le temps qu'elles s'effacent de la liste (2 déc. 2026, Jules).
  const [partants, setPartants] = useState(() => new Set());
  // Un type créé ici (2 déc. 2026, Jules : « en bas du menu, Ajouter un type ; je le nomme Liste de réserve, je mets le
  // document dedans, et dans la Data Room je vois la carte Liste de réserve ») : il remplace « Sans type » dans le menu.
  const [typesAjoutes, setTypesAjoutes] = useState([]);
  const [nouveauType, setNouveauType] = useState(null); // { id de la pièce, texte }
  const [creation, setCreation] = useState(false);
  const toutesCases = [...cases, ...typesAjoutes.filter((t) => !cases.some((c) => c.id === t.id))];
  const creerType = async () => {
    const titre = String(nouveauType?.texte || "").replace(/\s+/g, " ").trim();
    if (!titre) { setNouveauType(null); return; }
    setCreation(true);
    try {
      const r = simulerType ? await simulerType(titre) : await base44.request("POST", base.replace(/\/import-drive$/, "/types"), { body: { titre } });
      setTypesAjoutes((l) => [...l, { id: r.id, titre: r.titre || titre }]);
      poser(nouveauType.id, { type: r.id });
      setNouveauType(null);
    } catch (e) {
      toast.error(e?.message || "Le type n'a pas été créé");
    } finally {
      setCreation(false);
    }
  };
  const gardes = prets.filter((f) => val(f).garde);
  const valider = useMutation({
    mutationFn: () => {
      const choisis = gardes.map((f) => ({ id: f.id, type: val(f).type, nom: val(f).nom }));
      return simuler ? simuler(choisis) : base44.request("POST", `${base}/valider`, { body: { fichiers: choisis } });
    },
    onSuccess: (r) => { const s = r.importes > 1 ? "s" : ""; toast.success(`${r.importes} pièce${s} importée${s} sur ${pluriel(r.total, "fichier")} du Drive`); onFini(r); },
    onError: (e) => toast.error(e?.message || "Import impossible"),
  });
  const importerRestee = (f) => {
    setPartants((s) => new Set([...s, f.id]));
    // La ligne s'efface (300 ms), puis la pièce part à la lecture et monte en tête des importées.
    setTimeout(async () => {
      try {
        if (simulerImport) await simulerImport(f.id);
        else { const r = await base44.request("POST", `${base}/fichiers/${encodeURIComponent(f.id)}/importer`, { body: {} }); onImport?.(r); }
      } catch (e) {
        toast.error(e?.message || "Cette pièce ne s'importe pas");
      } finally {
        setPartants((s) => { const n = new Set(s); n.delete(f.id); return n; });
      }
    }, 300);
  };

  if (imp.statut !== "pret") {
    const aLire = fichiers.length;
    const lus = imp.lus || 0;
    const enCours = fichiers.find((f) => f.etat === "attente");
    return (
      <>
        <EnTete onFermer={onFermer}>
          {imp.total == null ? <p className="m-0 text-[24px] leading-[1.2] text-encre">Le contenu du dossier…</p> : <Compte n={lus} sur={aLire} mot="document" />}
          <div className="flex w-[min(420px,80vw)] gap-1" aria-hidden>
            {aLire <= 40
              ? Array.from({ length: Math.max(aLire, 1) }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i < lus ? "bg-encre" : "bg-relief"}`} />)
              : <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-relief"><span className="block h-full rounded-full bg-encre transition-[width] duration-500" style={{ width: `${Math.round((lus / aLire) * 100)}%` }} /></span>}
          </div>
          <p className="m-0 text-[13px] text-ardoise">{imp.dossier?.nom || "Le dossier Drive"}</p>
        </EnTete>
        <div className="grid min-h-0 flex-1 gap-4 px-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col gap-2.5">
            <p className={`m-0 px-1 text-[12.5px] ${imp.statut === "interrompu" ? "text-alerte" : "text-ardoise"}`}>{imp.statut === "interrompu" ? "L'import s'est arrêté en route." : "Chaque fichier est rapatrié, puis sa case et son nom sont proposés. Tu peux fermer : l'import continue."}</p>
            <div className={CARTE_LISTE}>
              {!fichiers.length ? <p className="m-0 inline-flex items-center gap-2 px-3 py-6 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Le contenu du dossier…</p> : fichiers.map((f) => {
                const fait = f.etat === "pret";
                const saute = ["ecarte", "deja", "non_choisi"].includes(f.etat);
                const ici = enCours?.id === f.id;
                return (
                  <div key={f.id} className={`${LIGNE} ${ici ? ICI : ""}`}>
                    <span className={`grid h-5 w-5 flex-none place-items-center rounded-full ${fait ? "bg-[var(--k-inverse)] text-[var(--k-on-inverse)]" : ""}`}>
                      {fait ? <Check className="h-3 w-3" strokeWidth={3} /> : ici ? <Loader2 className="h-4 w-4 animate-spin text-encre" /> : <span className={`h-1.5 w-1.5 rounded-full ${saute ? "bg-transparent" : "bg-brume"}`} />}
                    </span>
                    <span className={`min-w-0 flex-1 truncate text-[13.5px] font-medium ${saute ? "text-brume" : "text-encre"}`} title={f.nom_origine}>{f.nom_origine}</span>
                    <span className="flex-none text-[12px] text-brume">{saute ? (f.raison || "Reste dans le Drive") : fait ? "Lu" : ici ? "Lecture…" : f.chemin || ""}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className={`flex min-h-[420px] flex-col items-center justify-center gap-3 ${CARTE} max-lg:hidden`}>
            <Loader2 className="h-5 w-5 animate-spin text-ardoise" />
            <p className="m-0 text-[13px] text-ardoise">La première pièce s'ouvrira ici.</p>
          </div>
        </div>
        <Pied>
          <button type="button" onClick={onRecommencer} className="text-[13.5px] text-ardoise transition-colors hover:text-alerte" style={{ background: "transparent" }}>Tout annuler</button>
          <span className="min-w-0 flex-1 text-[12.5px] text-ardoise">Le bouton de la Data Room rouvre cette fenêtre où elle en est.</span>
          {imp.statut === "interrompu" && <button type="button" onClick={onRecommencer} className={BOUTON}>Recommencer</button>}
        </Pied>
      </>
    );
  }

  // La relecture (2 déc. 2026, maquette de Jules) : en haut le compte « 5 / 8 documents du Drive » et trois onglets ;
  // à gauche les pièces l'une sous l'autre dans une carte pleine, à droite la pièce ouverte, la première d'office.
  // « Non importées » : cocher une pièce l'importe ; elle s'efface et monte en tête des importées, le temps d'être lue.
  const ajoutees = fichiers.filter((f) => f.ajoute_le && ["attente", "pret"].includes(f.etat)).sort((a, b) => String(b.ajoute_le).localeCompare(String(a.ajoute_le)));
  const importees = [...ajoutees, ...prets.filter((f) => !f.ajoute_le)];
  const nonImportees = fichiers.filter((f) => ["ecarte", "non_choisi"].includes(f.etat));
  const dejaLa = fichiers.filter((f) => f.etat === "deja");
  const liste = { importees, non: nonImportees, deja: dejaLa }[onglet] || [];
  const vue = liste.find((f) => f.id === ouvert && f.etat !== "attente") || liste.find((f) => f.etat !== "attente") || null;
  const surDrive = (f) => `https://drive.google.com/file/d/${encodeURIComponent(f.drive_id)}/view`;
  const importable = (f) => f.etat === "non_choisi" || (f.etat === "ecarte" && /^Téléchargement impossible/.test(f.raison || ""));
  const PHRASE = {
    importees: null,
    non: "Ces fichiers sont restés dans le Drive. Coche-en un pour l'importer ; la raison est sous son nom.",
    deja: "Ces fichiers sont déjà dans la Data Room : ils ne sont pas ajoutés une seconde fois.",
  };
  return (
    <>
      <EnTete onFermer={onFermer}>
        <Compte n={gardes.length} sur={imp.total ?? fichiers.length} mot="document" />
        <div className="k-seg max-md:!h-auto max-md:flex-wrap max-md:justify-center max-md:!rounded-[20px]">
          {[["importees", "Importées", importees.length], ["non", "Non importées", nonImportees.length], ["deja", "Déjà dans la Data Room", dejaLa.length]].map(([id, mot, n]) => (
            <button key={id} type="button" aria-pressed={onglet === id} onClick={() => { setOnglet(id); setOuvert(null); }}>{mot} · {n}</button>
          ))}
        </div>
      </EnTete>
      <div className="grid min-h-0 flex-1 gap-4 px-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-2.5">
          {PHRASE[onglet] && <p className="m-0 px-1 text-[12.5px] text-ardoise">{PHRASE[onglet]}</p>}
          <div className={CARTE_LISTE}>
            {!liste.length ? <p className="m-0 px-3 py-6 text-[13.5px] text-brume">Aucun fichier ici.</p> : liste.map((f) => {
              const lecture = f.etat === "attente";
              const importee = onglet === "importees";
              const v = importee && !lecture ? val(f) : { garde: false, nom: f.nom_origine };
              const ici = vue?.id === f.id;
              const part = partants.has(f.id);
              return (
                <div key={f.id} onClick={() => !lecture && setOuvert(f.id)}
                  className={`flex flex-none items-center gap-3 overflow-hidden px-3.5 ${CARTE} transition-all duration-300 ${part ? "max-h-0 -translate-x-3 py-0 opacity-0" : "max-h-40 py-3"} ${f.ajoute_le && importee ? "animate-in fade-in slide-in-from-top-2 duration-500" : ""} ${lecture ? "cursor-default" : "cursor-pointer"} ${ici ? ICI : SURVOL} ${importee && !lecture && !v.garde ? "opacity-50" : ""}`}>
                  <span className="flex-none">
                    {lecture ? <Loader2 className="h-5 w-5 animate-spin text-encre" />
                      : <CaseP coche={!!v.garde} onClick={importee ? () => poser(f.id, { garde: !v.garde }) : onglet === "non" && importable(f) ? () => importerRestee(f) : null} label={importee ? `${v.garde ? "Enlever" : "Garder"} ${f.nom_origine}` : `Importer ${f.nom_origine}`} />}
                  </span>
                  <MiniaturePiece url={importee && !lecture ? f.url : null} largeur={30} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {importee && !lecture ? (
                      <div className="flex gap-2 max-md:flex-col" onClick={(e) => e.stopPropagation()}>
                        {nouveauType?.id === f.id ? (
                          <form className="flex h-8 md:w-[190px] md:flex-none" onSubmit={(e) => { e.preventDefault(); creerType(); }}>
                            <input autoFocus value={nouveauType.texte} onChange={(e) => setNouveauType({ id: f.id, texte: e.target.value })} placeholder="Nom du type" aria-label="Nom du nouveau type"
                              onKeyDown={(e) => { if (e.key === "Escape") setNouveauType(null); }} onBlur={() => { if (!String(nouveauType.texte || "").trim()) setNouveauType(null); }}
                              className="h-8 min-w-0 flex-1 rounded-l-full border-0 bg-ctl px-3 text-[13px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
                            <button type="submit" disabled={creation} aria-label="Créer le type" className="grid h-8 w-9 flex-none place-items-center rounded-r-full bg-[var(--k-inverse)] text-[var(--k-on-inverse)] disabled:opacity-60">
                              {creation ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                            </button>
                          </form>
                        ) : (
                          <span className="relative md:w-[150px] md:flex-none">
                          <select value={v.type || "autre"} onChange={(e) => (e.target.value === "__nouveau__" ? setNouveauType({ id: f.id, texte: "" }) : poser(f.id, { type: e.target.value }))} disabled={!v.garde} aria-label={`Case de ${f.nom_origine}`}
                            onFocus={() => setOuvert(f.id)}
                            className="h-8 w-full cursor-pointer appearance-none text-ellipsis rounded-full border-0 bg-ctl bg-none pl-3 pr-7 text-[13px] text-encre outline-none transition-colors hover:bg-seg-on focus-visible:bg-seg-on max-md:text-[16px]">
                            {toutesCases.filter((c) => c.id !== "autre" || (v.type || "autre") === "autre").map((c) => <option key={c.id} value={c.id}>{c.id === "autre" ? "Sans type" : c.titre}</option>)}
                            <option value="__nouveau__">+ Ajouter un type…</option>
                          </select>
                          <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-2.5 h-3 w-3 text-ardoise" />
                          </span>
                        )}
                        <input value={v.nom} onChange={(e) => poser(f.id, { nom: e.target.value })} disabled={!v.garde} aria-label={`Nom de ${f.nom_origine}`} onFocus={() => setOuvert(f.id)}
                          className="h-8 min-w-0 flex-1 text-ellipsis rounded-[10px] border-0 bg-transparent px-3 text-[14px] text-encre outline-none transition-colors focus:bg-ctl max-md:text-[16px]" />
                      </div>
                    ) : (
                      <p className="m-0 truncate text-[14px] text-encre" title={f.nom_origine}>{f.nom_origine}</p>
                    )}
                    {/* Sous les deux champs d'une pièce importée, plus de ligne grise (2 déc. 2026, Jules) ; les autres onglets gardent leur raison. */}
                    {(lecture || !importee) && (
                      <p className="m-0 truncate text-[12px] text-brume" title={`${f.chemin ? `${f.chemin}/` : ""}${f.nom_origine}`}>
                        {lecture ? "Lecture de la pièce…" : (f.raison || "Resté dans le Drive")}{f.chemin ? ` · ${f.chemin}` : ""}{!importee && f.taille ? ` · ${taille(f.taille)}` : ""}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {/* La pièce ouverte, à droite : la première d'office. */}
        <div className={`relative flex min-h-[420px] flex-col overflow-hidden ${CARTE} max-lg:hidden`}>
          {vue ? (
            <>
              {/* Le nom est déjà à gauche (2 déc. 2026, Jules) : sur la pièce, « Ouvrir » seul, en verre sombre comme le zoom. */}
              <div className="absolute right-3 top-3 z-20">
                <a href={vue.url ? vue.url : surDrive(vue)} target="_blank" rel="noopener noreferrer" className="k-verre-doc inline-flex h-9 items-center rounded-full px-4 text-[13px] no-underline">Ouvrir</a>
              </div>
              <div className="min-h-0 flex-1">
                {vue.url ? (
                  <Visionneuse key={vue.id} extraction={{ document_url: vue.url, document_nom: onglet === "importees" ? val(vue).nom : vue.nom_origine, document_mime: vue.mime }} sansCadre sansEnTete bordABord hauteur="h-full min-h-[380px]" />
                ) : vue.drive_id ? (
                  <iframe key={vue.id} title={vue.nom_origine} src={`https://drive.google.com/file/d/${encodeURIComponent(vue.drive_id)}/preview`} className="h-full min-h-[380px] w-full border-0 bg-relief" allow="autoplay" />
                ) : <p className="m-0 py-8 text-center text-[13px] text-brume">Pas d'aperçu.</p>}
              </div>
            </>
          ) : <p className="m-auto text-[13px] text-brume">Aucune pièce à voir.</p>}
        </div>
      </div>
      <Pied>
        <button type="button" onClick={onRecommencer} disabled={valider.isPending} className="text-[13.5px] text-ardoise transition-colors hover:text-alerte" style={{ background: "transparent" }}>Tout annuler</button>
        <span className="flex-1" />
        <button type="button" data-pilote="valider-import" onClick={() => valider.mutate()} disabled={!gardes.length || valider.isPending} className={BOUTON}>
          {valider.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Ajouter {pluriel(gardes.length, "pièce")} à la Data Room
        </button>
      </Pied>
    </>
  );
}
