import React, { useState } from "react";
import { Check, ChevronDown, FileText, X } from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";

// La planche du tableau de Recoupement (28 déc. 2026, Jules : « le tableau de recoupement, je n'aime pas comment c'est
// fait ; donne-moi différentes possibilités que je choisisse »). Quatre façons de montrer la même chose, sur un dossier
// d'exemple INVENTÉ (une agence d'assurance à Lorient). Rien n'est lu ni enregistré. Hors menu.

const PIECES = ["Fiche", "Bail", "Quittances", "Kbis", "Règlement", "Taxe foncière"];
// Une ligne par sujet : ce que chaque pièce en dit (null : elle n'en parle pas), l'état, la phrase, ce qu'il faut faire.
const SUJETS = [
  { cle: "loyer", sujet: "Loyer annuel", etat: "ecart", valeurs: { Fiche: "26 400 €", Bail: "24 000 €", Quittances: "27 480 €" }, ecart: "+14 %", phrase: "Les quittances sont au-dessus du bail : l'indexation joue. La fiche ne suit ni l'un ni l'autre.", choix: true, page: { Bail: 4, Quittances: 1 } },
  { cle: "indexe", sujet: "Loyer indexé", etat: "accord", valeurs: { Bail: "24 000 € en 2019", Quittances: "27 480 €" }, calcul: "27 340 € attendus (ILC)", phrase: "Les quittances suivent l'indexation, à 1 % près.", page: { Bail: 5, Quittances: 1 } },
  { cle: "tva", sujet: "TVA sur le loyer", etat: "accord", valeurs: { Bail: "Avec TVA", Quittances: "Avec TVA" }, phrase: "Le bail et les quittances disent la même chose.", page: { Bail: 6, Quittances: 1 } },
  { cle: "locataire", sujet: "Locataire", etat: "ecart", valeurs: { Bail: "SARL Lumen Assurances", Kbis: "SAS Lumen Conseil" }, phrase: "Le locataire du bail n'est pas la société du Kbis : cession du bail ou changement de forme ?", choix: true, page: { Bail: 1, Kbis: 1 } },
  { cle: "activite", sujet: "Activité", etat: "bloquant", valeurs: { Bail: "Bureaux, assurance, restauration rapide", Règlement: "Interdit : restauration", Kbis: "Courtage en assurance" }, phrase: "Le règlement interdit la restauration, que le bail autorise. Le locataire actuel n'en fait pas.", page: { Bail: 3, Règlement: 12, Kbis: 1 } },
  { cle: "taxe", sujet: "Taxe foncière", etat: "attention", valeurs: { Bail: "Refacturée", Quittances: "Provision 900 € / trim.", "Taxe foncière": "4 120 €" }, phrase: "La provision (3 600 € / an) couvre moins que la taxe seule : régularisation à prévoir.", page: { Bail: 7, Quittances: 1, "Taxe foncière": 1 } },
  { cle: "surface", sujet: "Surface", etat: "accord", valeurs: { Fiche: "92 m²", Bail: "90 m²" }, phrase: "Les surfaces se rejoignent, à 10 % près.", page: { Bail: 2 } },
  { cle: "travaux", sujet: "Travaux votés", etat: "attention", valeurs: { Bail: "Article 606 au bailleur", Règlement: "Quote-part 8,9 %" }, plus: "Ravalement 2025 · 48 000 €", phrase: "Le ravalement voté reste au bailleur : environ 4 270 € pour ce lot.", page: { Bail: 8, Règlement: 4 } },
];
const MOT = { bloquant: "Bloquant", ecart: "Écart", attention: "À savoir", accord: "Concorde" };
const POINT = { bloquant: "bg-alerte", ecart: "bg-ambre", attention: "bg-ambre", accord: "bg-pos" };
const TEXTE = { bloquant: "text-alerte", ecart: "text-ambre", attention: "text-ambre", accord: "text-ardoise" };
const ORDRE = { bloquant: 0, ecart: 1, attention: 2, accord: 3 };
const tries = [...SUJETS].sort((a, b) => ORDRE[a.etat] - ORDRE[b.etat]);

function Source({ piece, page }) {
  return <span className="inline-flex items-center gap-1 text-[12.5px] text-ardoise"><FileText className="h-3.5 w-3.5" strokeWidth={1.7} />{piece}{page ? ` · p. ${page}` : ""}</span>;
}

// --- A. La matrice : les sujets en lignes, les pièces en colonnes --------------------------------------------------
function VersionA() {
  const [retenus, setRetenus] = useState({});
  return (
    <div className="k-card overflow-x-auto p-0">
      <table className="w-full min-w-[980px] border-collapse text-left">
        <thead>
          <tr className="text-[12.5px] text-ardoise">
            <th className="px-5 py-3 font-normal">Sujet</th>
            {PIECES.map((p) => <th key={p} className="px-3 py-3 font-normal">{p}</th>)}
            <th className="px-5 py-3 font-normal">État</th>
          </tr>
        </thead>
        <tbody>
          {tries.map((s) => (
            <tr key={s.cle} className="border-t border-trait align-top">
              <td className="px-5 py-3.5 text-[15px] text-encre">{s.sujet}</td>
              {PIECES.map((p) => {
                const v = s.valeurs[p];
                const retenue = retenus[s.cle] === p;
                const fausse = s.etat !== "accord" && v;
                return (
                  <td key={p} className="px-2 py-2">
                    {v ? (
                      <button type="button" onClick={() => s.choix && setRetenus((r) => ({ ...r, [s.cle]: p }))} title={s.choix ? "Retenir cette valeur" : undefined}
                        className={`block w-full rounded-[10px] px-2.5 py-1.5 text-left text-[14px] leading-[20px] transition-colors ${retenue ? "bg-menthe/15 text-encre shadow-[inset_0_0_0_1px_rgb(var(--k-couleur-rgb)/0.4)]" : fausse ? "bg-ambre/10 text-encre" : "text-encre"} ${s.choix ? "hover:bg-ctl" : "cursor-default"}`} style={retenue || fausse ? undefined : { background: "transparent" }}>
                        {retenue && <Check className="mr-1 inline h-3.5 w-3.5 text-menthe" strokeWidth={2.4} />}{v}
                        {s.page?.[p] && <span className="block text-[12px] text-brume">p. {s.page[p]}</span>}
                      </button>
                    ) : <span className="block px-2.5 py-1.5 text-[14px] text-brume">·</span>}
                  </td>
                );
              })}
              <td className="px-5 py-3.5"><span className={`inline-flex items-center gap-1.5 text-[13px] ${TEXTE[s.etat]}`}><span className={`h-2 w-2 rounded-full ${POINT[s.etat]}`} />{MOT[s.etat]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- B. Deux colonnes qui s'opposent : « D'un côté » / « De l'autre », l'écart au milieu -----------------------------
function VersionB() {
  const [retenus, setRetenus] = useState({});
  return (
    <div className="space-y-2">
      {tries.map((s) => {
        const vals = Object.entries(s.valeurs);
        return (
          <div key={s.cle} className="grid items-center gap-4 rounded-[16px] bg-encre/[0.04] px-5 py-4 lg:grid-cols-[180px_minmax(0,1fr)_110px_minmax(0,1.2fr)]">
            <div className="flex items-center gap-2.5"><span className={`h-5 w-[3px] rounded-full ${s.etat === "accord" ? "bg-pos" : "bg-neg"}`} /><span className="text-[15px] text-encre">{s.sujet}</span></div>
            <div className="flex flex-wrap gap-2">
              {vals.map(([p, v]) => (
                <button key={p} type="button" onClick={() => s.choix && setRetenus((r) => ({ ...r, [s.cle]: p }))}
                  className={`rounded-full px-3 py-1.5 text-[13.5px] transition-colors ${retenus[s.cle] === p ? "bg-encre text-fond" : "bg-ctl text-encre"} ${s.choix ? "hover:opacity-90" : "cursor-default"}`}>
                  <span className={retenus[s.cle] === p ? "opacity-70" : "text-ardoise"}>{p} </span>{v}
                </button>
              ))}
            </div>
            <span className={`text-[15px] tabular-nums ${TEXTE[s.etat]}`}>{s.ecart || (s.etat === "accord" ? "=" : MOT[s.etat])}</span>
            <span className="text-[14px] leading-[21px] text-ardoise">{s.phrase}</span>
          </div>
        );
      })}
    </div>
  );
}

// --- C. Le contrôle : une question par ligne, Oui / Non / À voir, la preuve dépliée au clic ---------------------------
const QUESTIONS = {
  loyer: "Le loyer est-il le même partout ?", indexe: "Les quittances suivent-elles l'indexation ?", tva: "La TVA est-elle la même au bail et aux quittances ?",
  locataire: "Le locataire du bail est-il la société du Kbis ?", activite: "L'activité du bail est-elle permise par la copropriété ?",
  taxe: "La taxe foncière est-elle bien refacturée et couverte ?", surface: "La surface est-elle la même partout ?", travaux: "Les travaux votés sont-ils au locataire ?",
};
function VersionC() {
  const [ouvert, setOuvert] = useState("activite");
  const reponse = (s) => (s.etat === "accord" ? ["Oui", "text-pos"] : s.etat === "bloquant" ? ["Non", "text-alerte"] : s.etat === "ecart" ? ["Non", "text-ambre"] : ["À voir", "text-ambre"]);
  return (
    <div className="k-card divide-y divide-trait p-0">
      {tries.map((s) => {
        const [mot, ton] = reponse(s);
        const o = ouvert === s.cle;
        return (
          <div key={s.cle}>
            <button type="button" onClick={() => setOuvert(o ? null : s.cle)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-encre/[0.025]" style={{ background: "transparent" }}>
              <span className={`w-16 flex-none text-[15px] font-medium ${ton}`}>{mot}</span>
              <span className="min-w-0 flex-1 text-[15px] text-encre">{QUESTIONS[s.cle]}</span>
              <span className="hidden text-[12.5px] text-brume md:inline">{Object.keys(s.valeurs).join(" · ")}</span>
              <ChevronDown className={`h-4 w-4 flex-none text-brume transition-transform ${o ? "rotate-180" : ""}`} />
            </button>
            {o && (
              <div className="space-y-3 px-5 pb-5 pl-[100px]">
                <p className="m-0 text-[14px] leading-[21px] text-ardoise">{s.phrase}</p>
                <div className="grid gap-2 md:grid-cols-3">
                  {Object.entries(s.valeurs).map(([p, v]) => (
                    <div key={p} className="rounded-[12px] bg-ctl px-3.5 py-2.5">
                      <Source piece={p} page={s.page?.[p]} />
                      <p className="m-0 mt-1 text-[14.5px] text-encre">{v}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// --- D. Le tableau des Réglages, resserré : une ligne, la valeur retenue en grand, les autres en dessous ---------------
function VersionD() {
  return (
    <div className="space-y-2">
      <div className="grid gap-5 px-5 pb-1 text-[12.5px] text-ardoise max-lg:hidden lg:grid-cols-[200px_minmax(0,1fr)_minmax(0,1.3fr)_150px]">
        <span>Sujet</span><span>Valeur retenue</span><span>Pourquoi</span><span>Sources</span>
      </div>
      {tries.map((s) => {
        const vals = Object.entries(s.valeurs);
        const [p0, v0] = vals[vals.length - 1];
        return (
          <div key={s.cle} className="grid items-start gap-5 rounded-[16px] bg-encre/[0.04] px-5 py-4 lg:grid-cols-[200px_minmax(0,1fr)_minmax(0,1.3fr)_150px]">
            <div className="flex items-center gap-2.5"><span className={`h-5 w-[3px] rounded-full ${s.etat === "accord" ? "bg-pos" : "bg-neg"}`} /><span className="text-[15px] text-encre">{s.sujet}</span></div>
            <div>
              <p className="m-0 text-[15px] text-encre">{s.calcul || v0}</p>
              {vals.length > 1 && <p className="m-0 mt-0.5 text-[13px] text-ardoise">{vals.filter(([p]) => p !== p0 || s.calcul).map(([p, v]) => `${p} ${v}`).join(" · ")}</p>}
            </div>
            <p className="m-0 text-[14px] leading-[21px] text-ardoise"><span className={TEXTE[s.etat]}>{MOT[s.etat]}. </span>{s.phrase}</p>
            <div className="flex flex-col gap-1">{vals.slice(0, 2).map(([p]) => <Source key={p} piece={p} page={s.page?.[p]} />)}</div>
          </div>
        );
      })}
    </div>
  );
}

const VERSIONS = [
  { cle: "A", nom: "La matrice", dit: "Les sujets en lignes, les pièces en colonnes : on voit d'un coup d'œil qui dit quoi. Un clic sur une case la retient.", C: VersionA },
  { cle: "B", nom: "Face à face", dit: "Chaque sujet sur une carte : les valeurs en pastilles côte à côte, l'écart au milieu, l'explication à droite.", C: VersionB },
  { cle: "C", nom: "Le contrôle", dit: "Une question par ligne, la réponse Oui, Non ou À voir ; la preuve se déplie au clic. Se lit comme une check-list.", C: VersionC },
  { cle: "D", nom: "La valeur retenue", dit: "Le dessin des autres tableaux, resserré : la valeur qu'on garde en grand, les autres en dessous, le pourquoi.", C: VersionD },
];

export default function PlancheRecoupement() {
  const user = useUser();
  const [v, setV] = useState("A");
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const version = VERSIONS.find((x) => x.cle === v);
  return (
    <div className="mx-auto max-w-[1240px] space-y-6 px-6 py-8">
      <div className="space-y-1">
        <h1 className="k-titre-page m-0">Le tableau de Recoupement</h1>
        <p className="m-0 text-[14px] text-ardoise">Quatre versions sur un dossier d'exemple inventé. Choisis-en une, ou dis ce que tu prends de chacune.</p>
      </div>
      <div role="tablist" className="flex flex-wrap gap-2">
        {VERSIONS.map((x) => (
          <button key={x.cle} type="button" role="tab" aria-selected={v === x.cle} onClick={() => setV(x.cle)} className={`k-pastille-ronde k-pastille-ronde--texte ${v === x.cle ? "bg-seg-on text-encre" : "text-ardoise"}`}>
            {x.cle} · {x.nom}
          </button>
        ))}
      </div>
      <p className="m-0 max-w-[760px] text-[14.5px] leading-[22px] text-craie">{version.dit}</p>
      <version.C />
      <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-brume"><X className="h-3 w-3" /> Exemple inventé : aucun vrai dossier, rien n'est enregistré.</p>
    </div>
  );
}
