import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { ArrowLeft, Check, ExternalLink, Folder, Loader2, Search, X } from "lucide-react";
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
const champ = "h-9 w-full rounded-champ border border-trait bg-surface px-3 text-[14px] text-encre outline-none focus:border-menthe max-md:text-[16px]";

function Case({ coche, onClick, label, disabled = false }) {
  return (
    <button type="button" role="checkbox" aria-checked={coche} aria-label={label} disabled={disabled} onClick={(ev) => { ev.stopPropagation(); onClick(); }}
      className={`grid h-5 w-5 flex-none place-items-center rounded-[6px] border transition-colors disabled:opacity-40 ${coche ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent"}`}>
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  );
}

/** Le bouton de la Data Room, et la fenêtre. Un import laissé ouvert se reprend où il en était. */
const useImportDrive = (dealId) => useQuery({
  queryKey: ["import-drive", dealId],
  queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/analyse-pieces/import-drive`),
  enabled: !!dealId,
  refetchInterval: (q) => (q.state.data?.import?.statut === "lecture" ? 1500 : false),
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
      <button type="button" onClick={() => ouvrir()} disabled={envoi}
        className="inline-flex h-9 flex-none items-center gap-1.5 rounded-full bg-pervenche px-4 text-[13px] font-medium text-sur-pervenche outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-pervenche/50 disabled:opacity-70">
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
  if (imp && imp.statut !== "erreur") corps = <Relecture imp={imp} cases={etat.cases || []} base={base} onRecommencer={() => annuler.mutate()} onFini={(r) => { rafraichir(); onFait?.(r); onFermer(); }} />;
  else if (dossier) corps = <ContenuDossier base={base} dossier={dossier} occupe={lancer.isPending} onRetour={() => setDossier(null)} onImporter={(fichiers) => lancer.mutate({ ref: dossier.ref, fichiers })} />;
  else corps = <ChoixDossier base={base} erreur={imp?.statut === "erreur" ? imp.erreur : null} onChoisir={setDossier} />;

  // Dans un portail, comme les autres fenêtres de la Data Room (PanneauSource, AutresPieces) (1er déc. 2026, Jules : « j'arrive
  // pas à cliquer dans la page ») : posée dans le dossier, la fenêtre restait prise dans son cadre (translateZ du contenu,
  // Analyse.jsx), décalée, rognée et sous la bande du haut. Ses clics ne remontent pas à la case qui l'a ouverte.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Importer depuis Google Drive" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onFermer(); }}
      className="animate-in fade-in fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm duration-200 max-md:p-3 md:left-[var(--k-barre-largeur,0px)]">
      <div className={`flex max-h-[88vh] w-full flex-col overflow-hidden rounded-bloc border border-bord-vif bg-fond text-encre shadow-[0_30px_80px_rgba(0,0,0,.5)] max-md:max-h-[calc(100dvh-24px)] ${imp?.statut === "pret" ? "max-w-[1180px]" : "max-w-[720px]"}`}>
        <header className="flex items-center gap-3 border-b border-trait px-5 py-4">
          <p className="m-0 min-w-0 flex-1 truncate text-[15px] text-encre">Importer depuis Google Drive{titreType && !imp ? ` dans « ${titreType} »` : ""}</p>
          <button type="button" onClick={onFermer} className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label="Fermer" title="Fermer (Échap)"><X className="h-4 w-4" /></button>
        </header>
        {corps}
      </div>
    </div>,
    document.body,
  );
}

// 1. Le dossier : un lien collé, ou un dossier de la liste (les plus récents d'abord, filtrés par nom).
function ChoixDossier({ base, erreur, onChoisir }) {
  const [recherche, setRecherche] = useState("");
  const [lien, setLien] = useState("");
  const [cherche, setCherche] = useState("");
  useEffect(() => { const t = setTimeout(() => setCherche(recherche.trim()), 300); return () => clearTimeout(t); }, [recherche]);
  const { data, isLoading, error } = useQuery({
    queryKey: ["import-drive-dossiers", base, cherche],
    queryFn: () => base44.request("GET", `${base}/dossiers?recherche=${encodeURIComponent(cherche)}`),
  });
  if (data && !data.compte) return <p className="m-0 px-5 py-8 text-[13.5px] text-ardoise">Aucun compte Google avec l'accès Drive n'est connecté. Connectez-en un depuis le dashboard, en accordant l'accès Drive.</p>;
  return (
    <>
      <div className="space-y-3 border-b border-trait px-5 py-4">
        {erreur && <p className="m-0 text-[13px] text-alerte">L'import précédent n'a pas abouti : {erreur}</p>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (lien.trim()) onChoisir({ ref: lien.trim(), nom: null }); }}>
          <input value={lien} onChange={(e) => setLien(e.target.value)} placeholder="Coller le lien du dossier Drive" aria-label="Lien du dossier Drive" className={champ} />
          <button type="submit" disabled={!lien.trim()} className="inline-flex h-9 flex-none items-center rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">Ouvrir</button>
        </form>
        <label className="flex items-center gap-2.5 rounded-champ border border-trait bg-surface px-3">
          <Search className="h-4 w-4 flex-none text-brume" />
          <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Ou chercher un dossier par nom" aria-label="Chercher un dossier"
            className="h-9 w-full border-0 bg-transparent text-[14px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
        </label>
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto">
        {isLoading ? (
          <p className="m-0 inline-flex items-center gap-2 px-5 py-8 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Les dossiers du Drive…</p>
        ) : error ? (
          <p className="m-0 px-5 py-8 text-[13.5px] text-alerte">{error?.message || "Drive injoignable"}</p>
        ) : !data?.dossiers?.length ? (
          <p className="m-0 px-5 py-8 text-[13.5px] text-brume">Aucun dossier{cherche ? ` ne contient « ${cherche} »` : ""}.</p>
        ) : (
          data.dossiers.map((d) => (
            <button key={d.id} type="button" onClick={() => onChoisir({ ref: d.id, nom: d.nom })}
              className="flex w-full items-center gap-3 border-t border-trait px-5 py-3 text-left first:border-t-0 hover:bg-encre/[0.03]" style={{ background: "transparent" }}>
              <Folder className="h-4 w-4 flex-none text-ardoise" />
              <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{d.nom}</span>
              <span className="flex-none text-[12.5px] text-brume">{quand(d.modifie_le)}</span>
            </button>
          ))
        )}
      </div>
      {data?.compte && <p className="m-0 border-t border-trait px-5 py-3 text-[12.5px] text-brume">Lu avec {data.compte}. Le Drive n'est jamais modifié.</p>}
    </>
  );
}

// 2. Les fichiers du dossier, tous cochés : « tout le dossier » d'un clic, ou seulement ceux qu'on garde.
function ContenuDossier({ base, dossier, occupe, onRetour, onImporter }) {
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
      <div className="flex items-center gap-3 border-b border-trait px-5 py-3">
        <button type="button" onClick={onRetour} className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }} aria-label="Choisir un autre dossier" title="Choisir un autre dossier"><ArrowLeft className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[14px] text-encre">{data?.dossier?.nom || dossier.nom || "Le dossier"}</p>
          {data && <p className="m-0 text-[12.5px] text-ardoise">{pluriel(fichiers.length, "fichier")} dans le Drive{data.sous_dossiers ? `, ${pluriel(data.sous_dossiers, "sous-dossier")} compris` : ""}{data.tronque ? " (les 300 premiers)" : ""}</p>}
        </div>
        {data?.dossier?.url && <a href={data.dossier.url} target="_blank" rel="noopener noreferrer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" aria-label="Ouvrir dans le Drive" title="Ouvrir dans le Drive"><ExternalLink className="h-4 w-4" /></a>}
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto px-5">
        {isLoading ? (
          <p className="m-0 inline-flex items-center gap-2 py-8 text-[13px] text-ardoise"><Loader2 className="h-4 w-4 animate-spin" /> Le contenu du dossier…</p>
        ) : error ? (
          <p className="m-0 py-8 text-[13.5px] text-alerte">{error?.message || "Ce dossier ne s'ouvre pas"}</p>
        ) : !fichiers.length ? (
          <p className="m-0 py-8 text-[13.5px] text-brume">Ce dossier est vide.</p>
        ) : (
          <>
            <div className="flex items-center gap-3 py-3">
              <Case coche={tout} onClick={() => setDecoches(tout ? new Set(importables.map((f) => f.drive_id)) : new Set())} label={tout ? "Tout décocher" : "Tout cocher"} />
              <span className="text-[13px] text-craie">Tout le dossier</span>
            </div>
            {groupes.map(([chemin, liste]) => (
              <div key={chemin || "racine"} className="pb-2">
                {chemin && <p className="m-0 mb-1 mt-2 text-[11px] uppercase tracking-[.16em] text-brume">{chemin}</p>}
                {liste.map((f) => {
                  const coche = f.importable && !decoches.has(f.drive_id);
                  return (
                    <div key={f.drive_id} onClick={() => f.importable && basculer(f.drive_id)}
                      className={`flex items-center gap-3 border-t border-trait py-2.5 ${f.importable ? "cursor-pointer" : "opacity-50"}`}>
                      <Case coche={coche} disabled={!f.importable} onClick={() => basculer(f.drive_id)} label={`${coche ? "Décocher" : "Cocher"} ${f.nom}`} />
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-encre" title={f.nom}>{f.nom}</span>
                      {f.raison ? <span className="flex-none text-[12px] text-brume">{f.raison}</span> : <span className="flex-none text-[12px] tabular-nums text-brume">{taille(f.taille)}</span>}
                    </div>
                  );
                })}
              </div>
            ))}
          </>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-trait px-5 py-4">
        <span className="flex-1 text-[12.5px] text-ardoise">{data ? `${coches.length} coché${coches.length > 1 ? "s" : ""} sur ${fichiers.length} dans le Drive` : ""}</span>
        <button type="button" disabled={!coches.length || occupe} onClick={() => onImporter(tout ? null : coches.map((f) => f.drive_id))}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
          {occupe && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {tout ? "Importer tout le dossier" : `Importer ${pluriel(coches.length, "fichier")}`}
        </button>
      </footer>
    </>
  );
}

// 3. La relecture : chaque pièce avec sa case et son nom proposés, la pièce ouverte à droite.
function Relecture({ imp, cases, base, onRecommencer, onFini }) {
  const fichiers = imp.fichiers || [];
  const prets = fichiers.filter((f) => f.etat === "pret");
  const [choix, setChoix] = useState({}); // id -> { type, nom, garde }
  const val = (f) => ({ type: f.type, nom: f.nom, garde: true, ...(choix[f.id] || {}) });
  const poser = (id, patch) => setChoix((c) => ({ ...c, [id]: { ...(c[id] || {}), ...patch } }));
  const [ouvert, setOuvert] = useState(null);
  const gardes = prets.filter((f) => val(f).garde);
  const pasPris = fichiers.filter((f) => ["ecarte", "deja", "non_choisi"].includes(f.etat));
  const valider = useMutation({
    mutationFn: () => base44.request("POST", `${base}/valider`, { body: { fichiers: gardes.map((f) => ({ id: f.id, type: val(f).type, nom: val(f).nom })) } }),
    onSuccess: (r) => { const s = r.importes > 1 ? "s" : ""; toast.success(`${r.importes} pièce${s} importée${s} sur ${pluriel(r.total, "fichier")} du Drive`); onFini(r); },
    onError: (e) => toast.error(e?.message || "Import impossible"),
  });
  const piece = prets.find((f) => f.id === ouvert) || null;

  const comptes = (
    <p className="m-0 text-[12.5px] text-ardoise">
      <span className="text-encre">{pluriel(imp.total ?? 0, "fichier")}</span> dans le Drive
      {imp.statut === "pret" ? <> · <span className="text-encre">{gardes.length}</span> à importer</> : null}
      {pasPris.length ? ` · ${pasPris.length} non importé${pasPris.length > 1 ? "s" : ""}` : ""}
    </p>
  );

  if (imp.statut !== "pret") {
    const aLire = fichiers.length;
    const lus = imp.lus || 0;
    return (
      <div className="space-y-3 px-5 py-8">
        <p className="m-0 truncate text-[14px] text-encre">{imp.dossier?.nom || "Le dossier Drive"}</p>
        {imp.total == null ? <p className="m-0 text-[12.5px] text-ardoise">Le contenu du dossier…</p> : comptes}
        {imp.statut === "interrompu" ? (
          <div className="flex items-center gap-3">
            <p className="m-0 flex-1 text-[13px] text-alerte">L'import s'est arrêté en route.</p>
            <button type="button" onClick={onRecommencer} className="inline-flex h-9 items-center rounded-full border border-trait px-4 text-[13px] text-craie hover:border-menthe hover:text-encre" style={{ background: "transparent" }}>Recommencer</button>
          </div>
        ) : (
          <>
            <div className="h-[5px] overflow-hidden rounded-full bg-encre/[0.12]"><div className="h-full rounded-full bg-menthe transition-[width] duration-500" style={{ width: `${aLire ? Math.round((lus / aLire) * 100) : 0}%` }} /></div>
            <p className="m-0 inline-flex items-center gap-2 text-[12.5px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {aLire ? `${lus} / ${aLire} : chaque fichier coché est rapatrié, puis sa case et son nom proposés` : "Le contenu du dossier…"}</p>
            <p className="m-0 text-[12.5px] text-brume">Vous pouvez fermer cette fenêtre : l'import continue, le bouton de la Data Room le rouvre.</p>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-trait px-5 py-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 truncate text-[14px] text-encre">{imp.dossier?.nom || "Le dossier Drive"}</p>
          {comptes}
        </div>
        {imp.dossier?.url && <a href={imp.dossier.url} target="_blank" rel="noopener noreferrer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:text-encre" aria-label="Ouvrir dans le Drive" title="Ouvrir dans le Drive"><ExternalLink className="h-4 w-4" /></a>}
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={`min-h-0 overflow-y-auto px-5 ${piece ? "w-1/2 max-lg:hidden" : "w-full"}`}>
          {prets.map((f) => {
            const v = val(f);
            return (
              <div key={f.id} onClick={() => setOuvert(f.id)}
                className={`flex cursor-pointer items-start gap-3 border-t border-trait py-3 first:border-t-0 ${v.garde ? "" : "opacity-50"} ${ouvert === f.id ? "bg-menthe/[0.06]" : ""}`}>
                <span className="mt-2"><Case coche={v.garde} onClick={() => poser(f.id, { garde: !v.garde })} label={`${v.garde ? "Enlever" : "Garder"} ${f.nom_origine}`} /></span>
                <MiniaturePiece url={f.url} largeur={36} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex gap-2 max-md:flex-col">
                    <select value={v.type || "autre"} onChange={(e) => poser(f.id, { type: e.target.value })} disabled={!v.garde} aria-label={`Case de ${f.nom_origine}`}
                      className={`${champ} md:w-[200px] md:flex-none`}>
                      {cases.map((c) => <option key={c.id} value={c.id}>{c.titre}</option>)}
                    </select>
                    <input value={v.nom} onChange={(e) => poser(f.id, { nom: e.target.value })} disabled={!v.garde} aria-label={`Nom de ${f.nom_origine}`} className={champ} onFocus={() => setOuvert(f.id)} />
                  </div>
                  <button type="button" onClick={() => setOuvert(f.id)} className="truncate text-left text-[12px] text-brume hover:text-encre" style={{ background: "transparent" }} title={`${f.chemin ? `${f.chemin}/` : ""}${f.nom_origine}`}>
                    Drive : {f.chemin ? `${f.chemin} / ` : ""}{f.nom_origine} · {taille(f.taille)}
                  </button>
                </div>
              </div>
            );
          })}
          {pasPris.length > 0 && (
            <div className="mb-3 mt-2 border-t border-trait pt-3">
              <p className="m-0 mb-1 text-[11px] uppercase tracking-[.16em] text-brume">Non importés</p>
              {pasPris.map((f) => (
                <p key={f.id} className="m-0 flex gap-3 py-1 text-[12.5px]">
                  <span className="min-w-0 flex-1 truncate text-ardoise" title={f.nom_origine}>{f.chemin ? `${f.chemin} / ` : ""}{f.nom_origine}</span>
                  <span className="flex-none text-brume">{f.raison}</span>
                </p>
              ))}
            </div>
          )}
        </div>
        {piece && (
          <div className="flex min-h-0 w-1/2 flex-col border-l border-trait max-lg:w-full">
            <Visionneuse key={piece.id} extraction={{ document_url: piece.url, document_nom: val(piece).nom, document_mime: piece.mime }} onFermer={() => setOuvert(null)} sansCadre hauteur="h-full min-h-[420px]" />
          </div>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-3 border-t border-trait px-5 py-4">
        <button type="button" onClick={onRecommencer} disabled={valider.isPending} className="text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Annuler l'import</button>
        <span className="flex-1" />
        <span className="text-[12.5px] text-ardoise">{gardes.length} sur {imp.total} du Drive</span>
        <button type="button" onClick={() => valider.mutate()} disabled={!gardes.length || valider.isPending}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-menthe px-5 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
          {valider.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Importer {pluriel(gardes.length, "pièce")}
        </button>
      </footer>
    </>
  );
}
