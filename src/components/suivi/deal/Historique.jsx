import React, { useState } from "react";
import { Flag, Loader2, Mail, PenLine, Phone, Plus } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { CHAMP, dateCourte, quiEcrit } from "./commun";
import { BoutonConnecterGmail } from "@/components/mails/ConnexionGmail";

// L'onglet Historique : noter un échange, puis les notes, les appels du client et de l'agent (leur transcription au clic),
// les mails Gmail échangés avec les gens du deal (22 déc. 2026) et les étapes passées, le plus récent d'abord.

const ETAPES = {
  LOI_EN_COURS: "LOI en cours.", OFFRE_ACCEPTEE: "Offre acceptée.", FINANCEMENT_OK: "Financement accordé.", COMPROMIS: "Compromis.", FINALISEE: "Acte signé.",
  AVORTEE: "Avortée.", OFFRE_REFUSEE: "Offre refusée.", FINANCEMENT_OUT: "Financement refusé.", PREEMPTION: "Préemption.",
};
const ICONES = { note: PenLine, appel: Phone, mail: Mail, etape: Flag };

function Evenement({ f, derniere }) {
  const [ouvert, setOuvert] = useState(false);
  const Icone = ICONES[f.type];
  return (
    <li className="grid grid-cols-[56px_minmax(0,1fr)] gap-[14px]">
      <span className="pt-2 text-right text-[13px] tabular-nums text-brume">{dateCourte(f.le)}</span>
      <div className={`relative border-l pb-[22px] pl-7 ${derniere ? "border-transparent" : "border-encre/[0.06]"}`}>
        {/* Un fond plein sous le rond : le rail ne passe pas à travers. */}
        <span aria-hidden className="absolute -left-[15px] top-0 rounded-full bg-fond"><span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-encre/[0.06] text-craie"><Icone className="h-3.5 w-3.5" strokeWidth={1.8} /></span></span>
        <div className="pt-1.5 text-[13px] text-ardoise">{f.tete}</div>
        <div className="mt-[3px] whitespace-pre-line text-[15px] leading-[1.45] text-encre [overflow-wrap:anywhere]">{f.texte}</div>
        {f.extrait && <p className="m-0 mt-1 line-clamp-2 text-[13.5px] leading-[1.5] text-ardoise [overflow-wrap:anywhere]">{f.extrait}</p>}
        {f.lien && <a href={f.lien} target="_blank" rel="noreferrer" className="mt-2 inline-flex h-[30px] items-center rounded-full bg-encre/[0.06] px-3 text-[12.5px] text-craie transition-colors hover:bg-encre/[0.12]">Ouvrir dans Gmail</a>}
        {f.transcription && (
          <>
            <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} className="mt-2 h-[30px] rounded-full bg-encre/[0.06] px-3 text-[12.5px] text-craie transition-colors hover:bg-encre/[0.12]">{ouvert ? "Masquer la transcription" : "Lire la transcription"}</button>
            {ouvert && <p className="m-0 mt-2.5 max-h-[420px] overflow-y-auto whitespace-pre-line rounded-[16px] bg-encre/[0.04] p-3.5 text-[13.5px] leading-[1.6] text-craie">{f.transcription}</p>}
          </>
        )}
      </div>
    </li>
  );
}

// La ligne sous « Noter un échange » : ce que la lecture de Gmail a donné, et la boîte à reconnecter s'il le faut.
function etatMails(mails, enLecture) {
  if (enLecture) return "Lecture des mails…";
  if (!mails) return "";
  if (mails.raison) return mails.raison;
  const ko = mails.erreurs?.length || 0;
  const lues = mails.boites - ko;
  if (!lues) return "Mails non lus : les boîtes Gmail de l'équipe sont à reconnecter.";
  const n = mails.mails.length;
  return `${n ? `${n} mail${n > 1 ? "s" : ""}` : "Aucun mail"} sur un an, ${lues} boîte${lues > 1 ? "s" : ""} Gmail lue${lues > 1 ? "s" : ""}${ko ? `, ${ko} à reconnecter` : ""}.`;
}

export default function Historique({ suite, mails, mailsEnLecture, onNoter, onReconnecte }) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const noter = async (e) => {
    e.preventDefault();
    if (!texte.trim() || envoi) return;
    setEnvoi(true);
    try { await onNoter(texte); setTexte(""); } catch (x) { toast.error(x?.message || "Pas enregistré"); } finally { setEnvoi(false); }
  };
  const fil = [
    ...(suite?.echanges || []).map((e) => ({ id: e.id, type: "note", le: e.le || e.created_date, tete: ["Note", quiEcrit(e.par)].filter(Boolean).join(" · "), texte: e.texte })),
    ...(suite?.appels || []).map((a) => ({ id: a.id, type: "appel", le: a.le, tete: ["Appel avec le client", quiEcrit(a.par), a.duree_s && `${Math.max(1, Math.round(a.duree_s / 60))} min`].filter(Boolean).join(" · "), texte: a.resume || "Pas de résumé.", transcription: a.transcription })),
    ...(suite?.appels_agent || []).map((a) => ({ id: a.id, type: "appel", le: a.le, tete: [a.sens === "entrant" ? "L'agent a appelé" : "Appel avec l'agent", quiEcrit(a.par), a.duree_s && `${Math.max(1, Math.round(a.duree_s / 60))} min`].filter(Boolean).join(" · "), texte: a.resume || "Pas de résumé.", transcription: a.transcription })),
    ...(mails?.mails || []).map((m) => ({ id: m.id, type: "mail", le: m.le, tete: [m.envoye ? `Mail à ${m.a || "?"}` : `Mail de ${m.de || "?"}`, m.envoye && m.de].filter(Boolean).join(" · "), texte: m.objet, extrait: m.extrait, lien: m.lien })),
    ...(suite?.etapes || []).filter((e) => e.depuis && ETAPES[e.statut]).map((e, i) => ({ id: `e${i}`, type: "etape", le: e.depuis, tete: "Étape", texte: ETAPES[e.statut] })),
  ].sort((a, b) => String(b.le).localeCompare(String(a.le)));
  return (
    <div>
      <form onSubmit={noter} className="mt-4 flex items-center gap-2">
        <input value={texte} onChange={(e) => setTexte(e.target.value)} aria-label="Noter un échange" placeholder="Noter un échange…" className={`${CHAMP} flex-1`} />
        <button type="submit" disabled={envoi} aria-label="Noter" className="grid h-11 w-11 flex-none place-items-center rounded-full bg-encre text-fond">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-3 pt-3">
        <p className="m-0 text-[12.5px] text-brume">{etatMails(mails, mailsEnLecture)}</p>
        {!mailsEnLecture && mails?.erreurs?.length ? <BoutonConnecterGmail libelle="Reconnecter Gmail" onConnecte={onReconnecte} className="!py-1.5 text-[12.5px]" /> : null}
      </div>
      {!fil.length ? <p className="m-0 pt-5 text-[14px] text-ardoise">{suite ? "Aucun échange pour l'instant." : "Lecture…"}</p>
        : <ul className="m-0 list-none p-0 pt-[22px]">{fil.map((f, i) => <Evenement key={`${f.type}-${f.id}`} f={f} derniere={i === fil.length - 1} />)}</ul>}
    </div>
  );
}
