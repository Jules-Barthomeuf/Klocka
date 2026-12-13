import React, { useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import { ApercusDocuments, TableauLibre, VueDocument } from "@/components/preanalyse/AutresPieces";

// La planche de l'onglet d'un type de pièce (2 déc. 2026, Jules : « dans Résumé des documents, la preview du document ;
// on clique dessus ; le document prend plus de place ; à droite le résumé, autrement ; en arrivant, le tableau
// directement, l'analyse se fait directement »). Trois permis de construire d'exemple : les deux premiers lus, le troisième
// part seul à la lecture à l'arrivée et son tableau se remplit. Les PDF sont fabriqués dans le navigateur. Hors menu.

async function fauxPdf(titre, lignes) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const sans = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "");
  for (let n = 0; n < 3; n += 1) {
    const page = pdf.addPage([420, 595]);
    const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
    const normal = await pdf.embedFont(StandardFonts.Helvetica);
    const t = sans(n ? `${titre} (suite)` : titre);
    page.drawText(t, { x: (420 - gras.widthOfTextAtSize(t, 12)) / 2, y: 540, size: 12, font: gras, color: rgb(0.15, 0.15, 0.15) });
    (n ? [] : lignes).forEach((l, k) => page.drawText(sans(l), { x: 50, y: 500 - k * 16, size: 9, font: normal, color: rgb(0.25, 0.25, 0.25) }));
    for (let i = 0; i < 18; i += 1) page.drawRectangle({ x: 50, y: (n ? 500 : 420) - i * 14, width: i % 4 === 3 ? 170 : 320, height: 4, color: rgb(0.84, 0.84, 0.84) });
  }
  return URL.createObjectURL(new Blob([await pdf.save()], { type: "application/pdf" }));
}

const LU = (titre, resume, lignes) => ({ statut: "fait", titre, resume: resume.map((t) => `- ${t}`).join("\n"), lignes: lignes.map(([libelle, valeur, page], k) => ({ id: `l${k}`, libelle, valeur, page, citation: null, verifiee: true, statut: "ia" })) });
const PIECES = [
  { id: "pc1", nom: "Permis de construire n°1 - PC 029 232 24.pdf", mime: "application/pdf", lignesPdf: ["Arrete du maire de Quimper", "Demande deposee le 14 mars 2024", "Extension du local commercial, 42 m2"],
    libre: LU("Permis de construire - extension de 42 m²", ["Extension du local commercial de 42 m², accordée par le maire de Quimper le 3 juin 2024.", "Travaux à commencer avant le 3 juin 2027, sinon le permis tombe.", "Aucun recours des tiers pendant les deux mois d'affichage.", "À vérifier : la déclaration d'achèvement n'est pas dans le dossier."],
      [["Objet", "Extension du local commercial", 1], ["Surface créée", "42 m²", 1], ["Date de l'arrêté", "03.06.2024", 1], ["Validité", "jusqu'au 03.06.2027", 2], ["Recours", "aucun pendant l'affichage", 2], ["Coût des travaux", "", null]]) },
  { id: "pc2", nom: "Permis de construire n°2 - modificatif.pdf", mime: "application/pdf", lignesPdf: ["Permis modificatif", "Modification de la facade", "Arrete du 12 janvier 2025"],
    libre: LU("Permis modificatif - façade", ["Modifie le permis n°1 : nouvelle façade vitrée sur la rue Kéréon.", "Accordé le 12 janvier 2025, avec avis favorable de l'architecte des Bâtiments de France.", "Pas de surface créée en plus."],
      [["Objet", "Façade vitrée sur rue", 1], ["Surface créée", "0 m²", 1], ["Date de l'arrêté", "12.01.2025", 1], ["Avis ABF", "favorable", 2]]) },
  { id: "pc3", nom: "Permis de construire n°3 - enseigne.pdf", mime: "application/pdf", lignesPdf: ["Autorisation d'enseigne", "Enseigne lumineuse en drapeau"], libre: null },
];
const LECTURE_PC3 = LU("Autorisation d'enseigne", ["Enseigne lumineuse en drapeau autorisée le 2 avril 2025.", "Éclairage éteint entre 23 h et 7 h, comme le veut le règlement local de publicité."],
  [["Objet", "Enseigne lumineuse en drapeau", 1], ["Date de l'arrêté", "02.04.2025", 1], ["Horaires d'éclairage", "éteinte de 23 h à 7 h", 2]]);

const GESTES = { ligne: { mutate: () => {}, isPending: false }, lire: { mutate: () => {}, isPending: false } };

export default function PlancheAutres() {
  const user = useUser();
  const [pieces, setPieces] = useState(PIECES.map((p) => ({ ...p, url: null })));
  const [ouverte, setOuverte] = useState(null); // { id, page, citation }
  // Les faux PDF, une fois.
  useEffect(() => {
    let fini = false;
    (async () => {
      for (const p of PIECES) { const u = await fauxPdf(p.libre?.titre || p.nom, p.lignesPdf); if (fini) return; setPieces((l) => l.map((x) => (x.id === p.id ? { ...x, url: u } : x))); }
    })().catch(() => {});
    return () => { fini = true; };
  }, []);
  // En arrivant, la pièce jamais lue part seule à la lecture ; son tableau se remplit.
  useEffect(() => {
    setPieces((l) => l.map((x) => (x.libre ? x : { ...x, libre: { statut: "en_cours", lignes: [] } })));
    const t = setTimeout(() => setPieces((l) => l.map((x) => (x.id === "pc3" ? { ...x, libre: LECTURE_PC3 } : x))), 3500);
    return () => clearTimeout(t);
  }, []);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const enLecture = pieces.filter((p) => ["en_attente", "en_cours"].includes(p.libre?.statut)).length;

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-7 px-6 py-8 max-md:px-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <a href="/TableauDeBord" className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:text-encre" aria-label="Retour"><ArrowLeft className="h-4 w-4" /></a>
        <h1 className="m-0 text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Permis de construire</h1>
        <span className="justify-self-end text-[13px] text-ardoise">{enLecture ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Lecture de {enLecture} document{enLecture > 1 ? "s" : ""}</span> : "Tout est lu"}</span>
      </div>

      <ApercusDocuments pieces={pieces} onOuvrir={(p) => setOuverte({ id: p.id })} />

      {pieces.map((p) => (
        <section key={p.id} className="flex flex-col gap-2.5">
          <h3 className="m-0 truncate px-1 text-[17px] font-medium text-encre" title={p.nom}>{p.libre?.titre || p.nom}</h3>
          <TableauLibre piece={p} gestes={GESTES} onSource={(x, l) => setOuverte({ id: x.id, page: l.page, citation: l.citation })} />
        </section>
      ))}

      {ouverte && (
        <VueDocument pieces={pieces} id={ouverte.id} page={ouverte.page || null} citation={ouverte.citation || null}
          gestes={GESTES} onChanger={(id) => setOuverte({ id })} onFermer={() => setOuverte(null)} />
      )}
    </div>
  );
}
