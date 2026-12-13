import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ChevronRight, File, Folder, Loader2, MoreHorizontal, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { toast } from "@/components/ui/avis";
import { Depot, NouveauType } from "@/components/preanalyse/DepotsDossier";
import { Relecture } from "@/components/preanalyse/ImportDepuisDrive";

// La planche de la Data Room (2 déc. 2026, Jules : « reprends le design de la data room actuelle, juste le style Revolut,
// ne change pas le layout » ; puis « une planche pour voir à quoi ressemblerait l'import, car ça ne fonctionne pas en
// local : je clique sur Importer depuis Google Drive, un faux Drive où les documents sont déjà sélectionnés, j'importe et
// je vois la nouvelle interface »). Les vraies cases (Depot, NouveauType) et la vraie relecture de l'import (Relecture),
// nourries de données d'exemple : le faux Drive, la lecture qui avance, la relecture, puis les pièces dans leurs cases.
// Les PDF sont fabriqués dans le navigateur. Rien ne part au serveur. Hors menu.

const doc = (id, nom, taille, lecture = "fait", contexte = "", url = null) => ({ id, nom, nom_propose: nom, url, taille, lecture, contexte });
const DEPART = [
  { id: "fiche", titre: "Fiche du bien", attendus: 1, documents: [doc("f1", "Fiche commerciale - Kawe Quimper.pdf", 820000, null)] },
  { id: "bail", titre: "Bail", attendus: 1, lue: true, documents: [] },
  { id: "avenants", titre: "Avenants", attendus: 0, lue: true, documents: [] },
  { id: "quittances", titre: "Quittances de loyer", attendus: 3, lue: true, documents: [doc("q1", "Quittance de loyer - août 2026.pdf", 90000), doc("q2", "Quittance de loyer - septembre 2026.pdf", 92000, null)] },
  { id: "pv_ag", titre: "PV d'AG", attendus: 3, lue: true, documents: [doc("p1", "PV d'AG - 12.05.2024.pdf", 1100000)] },
  { id: "rcp", titre: "Règlement de copropriété", attendus: 1, lue: true, documents: [] },
  { id: "diagnostics", titre: "Diagnostics", attendus: 1, lue: true, documents: [doc("d1", "DPE - 2025.pdf", 700000)] },
  { id: "taxe_fonciere", titre: "Avis de taxe foncière", attendus: 1, lue: true, documents: [] },
  { id: "kbis", titre: "Kbis du locataire", attendus: 0, lue: true, documents: [] },
  { id: "photos", titre: "Images du projet", attendus: 0, documents: [] },
  { id: "plans", titre: "Plans du local", attendus: 0, libre: true, documents: [] },
];
const CASES = [...DEPART.map((e) => ({ id: e.id, titre: e.titre })), { id: "autre", titre: "Sans type" }];

// Le dossier du faux Drive : huit fichiers, tous cochés d'office.
const DRIVE = { nom: "12 RUE KÉRÉON - QUIMPER", chemin: ["Drive partagés", "KLOCKA", "Projets"] };
const FICHIERS = [
  { id: "g1", nom_origine: "BAIL RIMEL signé.pdf", chemin: "1. Juridique", taille: 2400000, etat: "pret", type: "bail", nom: "Bail commercial - SARL RIMEL - 16.03.2026.pdf", titrePdf: "BAIL COMMERCIAL", sous: "SARL RIMEL" },
  { id: "g2", nom_origine: "scan_0012.pdf", chemin: "1. Juridique", taille: 310000, etat: "pret", type: "avenants", nom: "Avenant n°1 au bail - SARL RIMEL - 04.06.2026.pdf", titrePdf: "AVENANT N°1 AU BAIL", sous: "SARL RIMEL" },
  { id: "g3", nom_origine: "Kbis RIMEL.pdf", chemin: "1. Juridique", taille: 150000, etat: "pret", type: "kbis", nom: "Kbis - SARL RIMEL - 02.10.2026.pdf", titrePdf: "EXTRAIT KBIS", sous: "SARL RIMEL" },
  { id: "g4", nom_origine: "TF 2025.pdf", chemin: "5. Fiscal", taille: 280000, etat: "pret", type: "taxe_fonciere", nom: "Taxe foncière 2025.pdf", titrePdf: "AVIS DE TAXE FONCIÈRE", sous: "2025" },
  { id: "g5", nom_origine: "PV AG 2025.pdf", chemin: "2. Copro", taille: 1300000, etat: "pret", type: "pv_ag", nom: "PV d'AG - Copropriété - 12.05.2025.pdf", titrePdf: "PROCÈS-VERBAL D'ASSEMBLÉE GÉNÉRALE", sous: "12 mai 2025" },
  { id: "g6", nom_origine: "Visite virtuelle.mp4", chemin: "4. Photos", taille: 82000000, etat: "ecarte", raison: "Plus de 50 Mo", titrePdf: "VIDÉO", sous: "80 Mo : restée dans le Drive" },
  { id: "g7", nom_origine: "Questionnaire vendeur", chemin: "", taille: 0, etat: "ecarte", raison: "Fichier Google qui ne se télécharge pas (formulaire)", titrePdf: "FORMULAIRE GOOGLE", sous: "reste dans le Drive" },
  { id: "g8", nom_origine: "DPE 2025.pdf", chemin: "3. Diagnostics", taille: 700000, etat: "deja", raison: "Déjà dans la Data Room", titrePdf: "DIAGNOSTIC DE PERFORMANCE ÉNERGÉTIQUE", sous: "2025" },
];

/** Un faux PDF d'une page, au titre de la pièce, pour l'aperçu de droite et la vignette. */
async function fauxPdf(titre, sous) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 595]);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const t = titre.normalize("NFD").replace(/[̀-ͯ]/g, "");
  page.drawText(t, { x: (420 - gras.widthOfTextAtSize(t, 12)) / 2, y: 520, size: 12, font: gras, color: rgb(0.15, 0.15, 0.15) });
  const st = String(sous || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  page.drawText(st, { x: (420 - normal.widthOfTextAtSize(st, 9)) / 2, y: 500, size: 9, font: normal, color: rgb(0.4, 0.4, 0.4) });
  for (let i = 0; i < 16; i += 1) page.drawRectangle({ x: 50, y: 455 - i * 14 - (i > 6 ? 12 : 0), width: i % 5 === 4 ? 180 : 320, height: 4, color: rgb(0.82, 0.82, 0.82) });
  return URL.createObjectURL(new Blob([await pdf.save()], { type: "application/pdf" }));
}

/** Le faux Drive : le dossier du bien ouvert, ses huit fichiers déjà cochés ; « Sélectionner » lance l'import. */
function FauxDrive({ onFermer, onChoisir }) {
  const [coches, setCoches] = useState(() => new Set(FICHIERS.map((f) => f.id)));
  const basculer = (id) => setCoches((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-6" onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="flex max-h-[80vh] w-full max-w-[760px] flex-col overflow-hidden rounded-[18px] bg-surface-pleine text-encre shadow-[0_30px_80px_rgb(0_0_0/0.5)]">
        <div className="flex items-center gap-3 border-b border-trait px-5 py-4">
          <p className="m-0 flex-1 text-[16px] text-encre">Choisir dans Google Drive <span className="text-[12.5px] text-brume">· simulé</span></p>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
        </div>
        <p className="m-0 flex flex-wrap items-center gap-1 px-5 pt-3 text-[13px] text-ardoise">
          {DRIVE.chemin.map((c) => <React.Fragment key={c}><span>{c}</span><ChevronRight className="h-3.5 w-3.5" /></React.Fragment>)}
          <span className="text-encre">{DRIVE.nom}</span>
        </p>
        <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-3">
          {FICHIERS.map((f) => {
            const pris = coches.has(f.id);
            return (
              <li key={f.id}>
                <button type="button" onClick={() => basculer(f.id)} className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors ${pris ? "bg-statut-bleu-fond" : "hover:bg-relief/40"}`} style={pris ? undefined : { background: "transparent" }}>
                  <span className={`grid h-4 w-4 flex-none place-items-center rounded-[4px] border ${pris ? "border-statut-bleu bg-statut-bleu text-surface-pleine" : "border-bord-vif text-transparent"}`}><Check className="h-3 w-3" strokeWidth={3} /></span>
                  {f.chemin ? <Folder className="h-4 w-4 flex-none text-ardoise" /> : <File className="h-4 w-4 flex-none text-ardoise" />}
                  <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{f.nom_origine}</span>
                  <span className="flex-none text-[12.5px] text-brume">{f.chemin || "dossier racine"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-3 border-t border-trait px-5 py-4">
          <span className="flex-1 text-[13px] text-ardoise">{coches.size} sélectionné{coches.size > 1 ? "s" : ""}</span>
          <button type="button" onClick={onFermer} className="h-9 rounded-full px-4 text-[13.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
          <button type="button" disabled={!coches.size} onClick={() => onChoisir([...coches])} className="h-9 rounded-full bg-statut-bleu px-5 text-[13.5px] text-surface-pleine hover:opacity-90 disabled:opacity-50">Sélectionner</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const rien = () => {};

/** Les champs de la Fiche du bien, pour la planche (la vraie page montre InfosDuBien). */
function ChampsExemple() {
  const champs = [["Adresse", "12 rue Kéréon, Quimper"], ["Surface", "86 m²"], ["Loyer annuel HT HC", "24 000 €"], ["Prix FAI", "380 000 €"], ["Locataire", "SARL RIMEL"], ["Activité", "Prêt-à-porter"]];
  return (
    <div className="grid gap-2">
      {champs.map(([k, v]) => (
        <label key={k} className="flex flex-col gap-1">
          <span className="text-[12px] text-ardoise">{k}</span>
          <input defaultValue={v} className="h-8 rounded-[10px] border-0 bg-barre px-3 text-[13.5px] text-encre outline-none" />
        </label>
      ))}
    </div>
  );
}

export default function PlancheDataRoom() {
  const user = useUser();
  const [style, setStyle] = useState("pleine");
  const [emplacements, setEmplacements] = useState(DEPART);
  const [etape, setEtape] = useState(null); // null | drive | import
  const [imp, setImp] = useState(null);
  const urls = useRef({});
  const typesCrees = useRef([]);
  // Les faux PDF, fabriqués une fois à l'ouverture.
  useEffect(() => {
    let fini = false;
    (async () => {
      for (const f of FICHIERS) { const u = await fauxPdf(f.titrePdf, f.sous); if (fini) return; urls.current[f.id] = u; }
    })().catch(() => {});
    return () => { fini = true; };
  }, []);
  // La lecture qui avance, fichier par fichier, comme sur le serveur ; puis la relecture.
  const pret = (id) => { const g = FICHIERS.find((x) => x.id === id); return { ...g, etat: "pret", url: urls.current[id] || null, drive_id: null }; };
  useEffect(() => {
    if (imp?.statut !== "lecture") return undefined;
    const t = setTimeout(() => {
      setImp((x) => {
        if (!x) return x;
        const suivant = x.fichiers.find((f) => f.etat === "attente");
        if (!suivant) return { ...x, statut: "pret", fichiers: x.fichiers.map((f) => (f.etat === "pret" ? pret(f.id) : { ...f, url: urls.current[f.id] || null, drive_id: null })) };
        const fichiers = x.fichiers.map((f) => (f.id === suivant.id ? pret(f.id) : f));
        return { ...x, fichiers, lus: fichiers.filter((f) => f.etat !== "attente").length };
      });
    }, 550);
    return () => clearTimeout(t);
  }, [imp]);
  // Une pièce restée dans le Drive, cochée dans la relecture : en lecture une seconde, puis importée en tête.
  const simulerImport = (id) => {
    setImp((x) => ({ ...x, fichiers: x.fichiers.map((f) => (f.id === id ? { ...f, etat: "attente", raison: null, ajoute_le: new Date().toISOString() } : f)) }));
    setTimeout(() => setImp((x) => (x ? { ...x, fichiers: x.fichiers.map((f) => (f.id === id ? { ...pret(id), ajoute_le: f.ajoute_le } : f)) } : x)), 1300);
    return Promise.resolve();
  };

  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const lancer = (ids) => {
    setEtape("import");
    // Comme l'inventaire du serveur : les fichiers trop lourds ou non téléchargeables et ceux déjà là sont écartés d'emblée.
    const fichiers = FICHIERS.map((f) => ({ id: f.id, nom_origine: f.nom_origine, chemin: f.chemin, taille: f.taille,
      ...(f.etat !== "pret" ? { etat: f.etat, raison: f.raison } : ids.includes(f.id) ? { etat: "attente" } : { etat: "non_choisi", raison: "Non coché dans le Drive" }) }));
    setImp({ statut: "lecture", dossier: { nom: DRIVE.nom, url: null }, total: FICHIERS.length, lus: fichiers.filter((f) => f.etat !== "attente").length, fichiers });
  };
  const fermer = () => { setEtape(null); setImp(null); };
  // Un type créé dans la relecture (« Liste de réserve ») : il devient une carte de la Data Room à l'ajout.
  const simulerType = async (titre) => { const t = { id: `perso_${typesCrees.current.length + 1}`, titre }; typesCrees.current.push(t); return t; };
  const ajouter = async (choix) => {
    setEmplacements((liste) => [...liste, ...typesCrees.current.filter((t) => !liste.some((e) => e.id === t.id) && choix.some((c) => c.type === t.id)).map((t) => ({ id: t.id, titre: t.titre, attendus: 0, perso: true, libre: true, documents: [] }))].map((e) => {
      const ajout = choix.filter((c) => (c.type || "autre") === e.id).map((c) => doc(`n-${c.id}`, c.nom, FICHIERS.find((f) => f.id === c.id)?.taille || 0, null, "", urls.current[c.id] || null));
      return ajout.length ? { ...e, documents: [...e.documents, ...ajout] } : e;
    }));
    return { importes: choix.length, total: FICHIERS.length };
  };

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-6 py-8 max-md:px-4">
      {/* La bande du haut, comme dans le dossier : « Data Room » à la place du nom du dossier, l'import et le ⋯ à droite. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="flex items-center gap-3">
          <a href="/TableauDeBord" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:text-encre" aria-label="Retour"><ArrowLeft className="h-4 w-4" /></a>
          <div className="inline-flex rounded-full bg-barre p-1" role="tablist" aria-label="Style des cases">
            {[["verre", "Actuel"], ["pleine", "Revolut"]].map(([id, mot]) => (
              <button key={id} type="button" role="tab" aria-selected={style === id} onClick={() => setStyle(id)}
                className={`h-8 rounded-full px-4 text-[13.5px] transition-colors ${style === id ? "bg-rail-actif text-encre" : "text-ardoise hover:text-encre"}`} style={style === id ? undefined : { background: "transparent" }}>{mot}</button>
            ))}
          </div>
        </div>
        <h1 className="m-0 text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Data Room</h1>
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={() => setEtape("drive")} className="inline-flex h-9 items-center rounded-full bg-pervenche px-4 text-[13px] font-medium text-sur-pervenche hover:opacity-90">Importer depuis Google Drive</button>
          <button type="button" aria-label="Autres gestes" className="grid h-9 w-9 place-items-center rounded-full border border-trait text-ardoise hover:text-encre" style={{ background: "transparent" }}><MoreHorizontal className="h-4 w-4" /></button>
        </div>
      </div>
      <div className={style === "pleine" ? "grid gap-x-3 gap-y-5 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
        {emplacements.map((e) => (
          <Depot key={e.id} e={e} occupe={false} style={style} infos={e.id === "fiche" ? <ChampsExemple /> : null}
            onDeposer={rien} onDrive={() => setEtape("drive")} onVoir={rien} onRetirer={rien} onRetirerType={rien} onContexte={rien} onAnalyser={rien} />
        ))}
        <NouveauType occupe={false} onImporter={() => Promise.resolve()} style={style} />
      </div>

      {etape === "drive" && <FauxDrive onFermer={() => setEtape(null)} onChoisir={lancer} />}
      {etape === "import" && imp && createPortal(
        // Le même cadre que la fenêtre d'import de la Data Room (FenetreImportDrive).
        <div role="dialog" aria-modal="true" aria-label="Importer depuis Google Drive" onClick={(e) => { if (e.target === e.currentTarget) fermer(); }}
          className="animate-in fade-in fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm duration-200 max-md:p-3">
          <div className="flex h-[min(88vh,820px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-bloc border border-bord-vif bg-fond text-encre shadow-[0_30px_80px_rgba(0,0,0,.5)]">
            <Relecture imp={imp} cases={CASES} base="" simuler={ajouter} simulerImport={simulerImport} simulerType={simulerType} onRecommencer={fermer} onFermer={fermer}
              onFini={fermer} />
          </div>
        </div>,
        document.body,
      )}
      {etape === "import" && !imp && <Loader2 className="h-4 w-4 animate-spin" />}
    </div>
  );
}
