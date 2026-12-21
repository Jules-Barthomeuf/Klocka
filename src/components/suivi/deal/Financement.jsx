import React, { useState } from "react";
import { X } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { Anneau, BLANC, CHAMP, CREUX, Euros, Formulaire, PERVENCHE, PILULE } from "./commun";

// L'onglet Financement : le budget en anneau (prêt demandé, apport vérifié), la capacité, puis les banques consultées.
// Tout est gardé dans Klocka (SuiviDeal), rien dans Twenty. L'apport lu au CRM (fonds propres du client) se dit
// « annoncé » et ne compte pas dans le budget tant que personne ne l'a vérifié.

const STATUTS = [["consultee", "Consultée"], ["dossier", "Dossier envoyé"], ["accord", "Accord de principe"], ["offre", "Offre reçue"], ["refus", "Refus"]];
export const MOT_BANQUE = Object.fromEntries(STATUTS);
const LIGNE = "flex h-11 w-full items-center gap-2.5 rounded-[12px] px-2.5 text-left";
const nombreDe = (t) => Number(String(t).replace(/[^\d]/g, "")) || 0;

function LigneMontant({ mot, point, valeur, propose = null, vive = false, onEcrire }) {
  const [edition, setEdition] = useState(null);
  const valider = () => {
    const n = nombreDe(edition);
    setEdition(null);
    if (n !== (valeur || 0)) onEcrire(n || null);
  };
  const vif = vive || edition != null ? "bg-encre/[0.05]" : "hover:bg-encre/[0.04]";
  const tete = <><span aria-hidden className={`h-2 w-2 flex-none rounded-[3px] ${point}`} /><span className="min-w-0 flex-1 truncate text-[14px] text-craie">{mot}</span></>;
  if (edition != null) {
    return (
      <label className={`${LIGNE} ${vif}`}>{tete}
        <input autoFocus inputMode="numeric" value={edition} onFocus={(e) => e.target.select()} onChange={(e) => setEdition(nombreDe(e.target.value) ? nombreDe(e.target.value).toLocaleString("fr-FR") : "")} onBlur={valider}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); setEdition(null); } }}
          aria-label={`${mot}, en euros`} placeholder="En euros" className="w-[92px] border-0 bg-transparent p-0 text-right text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
      </label>
    );
  }
  return (
    <button type="button" onClick={() => setEdition(valeur || propose ? (valeur || propose).toLocaleString("fr-FR") : "")} title="Changer" className={`${LIGNE} transition-colors ${vif}`}>
      {tete}<span className={`flex-none text-[15px] ${valeur ? "text-encre" : "text-ardoise"}`}>{valeur || propose ? <Euros n={valeur || propose} /> : "à saisir"}</span>
    </button>
  );
}

export default function Financement({ carte, suivi, annonce = null, onEcrire }) {
  const [ajout, setAjout] = useState(false);
  const [nom, setNom] = useState("");
  const { pret = null, apport = null, financement = null, banques = [] } = suivi || {};
  const ecrire = (v) => onEcrire(v).catch((e) => toast.error(e?.message || "Pas enregistré"));
  const total = (pret || 0) + (apport || 0);
  const budget = pret && apport ? total : null;
  const base = Math.max(total, budget ? 0 : carte.prix || 0) || 1;
  const verifie = financement === "verifie";
  return (
    <div>
      <div className="flex items-center gap-5 pt-5 max-[430px]:flex-col max-[430px]:items-stretch">
        <span className="max-[430px]:self-center">
          <Anneau taille={168} rayon={70} vide={10} titre="Le budget du projet"
            arcs={[{ part: (pret || 0) / base, couleur: BLANC, halo: true }, { part: (apport || 0) / base, couleur: PERVENCHE }, { part: 1 - total / base, couleur: CREUX }]}>
            {budget || carte.prix ? <div className="text-[24px] font-light text-encre"><Euros n={budget || carte.prix} /></div> : <div className="text-[24px] font-light text-ardoise">À saisir</div>}
            <div className="mt-0.5 text-[12.5px] text-ardoise">{budget ? "Budget à financer" : carte.prix ? "Prix du bien" : "Budget"}</div>
          </Anneau>
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <LigneMontant mot="Prêt demandé" point="bg-encre" valeur={pret} vive onEcrire={(n) => ecrire({ pret: n })} />
          <LigneMontant mot={apport || !annonce ? "Apport vérifié" : "Apport annoncé"} point="bg-pervenche" valeur={apport} propose={annonce} onEcrire={(n) => ecrire({ apport: n })} />
          <button type="button" aria-pressed={verifie} onClick={() => ecrire({ financement: verifie ? null : "verifie" })} title={verifie ? "Revenir à « à vérifier »" : "La dire vérifiée"} className={`${LIGNE} transition-colors hover:bg-encre/[0.04]`}>
            <span aria-hidden className={`h-2 w-2 flex-none rounded-[3px] ${verifie ? "bg-menthe" : "bg-encre/25"}`} /><span className="min-w-0 flex-1 text-[14px] text-craie">Capacité</span>
            <span className={`text-[15px] ${verifie ? "text-encre" : "text-ardoise"}`}>{verifie ? "vérifiée" : "à vérifier"}</span>
          </button>
        </div>
      </div>

      <div className="flex items-baseline justify-between pb-1.5 pt-5">
        <span className="text-[17px] text-encre">Banques consultées</span><span className="text-[13.5px] tabular-nums text-brume">{banques.length}</span>
      </div>
      {banques.length > 0 && (
        <ul className="m-0 list-none p-0">
          {banques.map((b) => (
            <li key={b.id} className="group/b flex min-h-[52px] items-center gap-2 border-b border-encre/[0.06] last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-[15px] text-encre">{b.nom}</span>
              <select value={b.statut} onChange={(e) => ecrire({ banque: { id: b.id, statut: e.target.value } })} aria-label={`Où en est ${b.nom}`}
                className={`h-8 flex-none rounded-full border border-encre/[0.08] bg-encre/[0.06] px-3 text-[13px] outline-none max-md:text-[16px] ${b.statut === "refus" ? "text-alerte" : "text-encre"}`}>
                {STATUTS.map(([k, mot]) => <option key={k} value={k}>{mot}</option>)}
              </select>
              <button type="button" onClick={() => ecrire({ banque: { id: b.id, retire: true } })} aria-label={`Retirer ${b.nom}`} title="Retirer" className="grid h-8 w-8 flex-none place-items-center rounded-full text-brume hover:text-alerte" style={{ background: "transparent" }}><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2">
        {ajout ? (
          <Formulaire mot="Ajouter" peut={!!nom.trim()} onAnnuler={() => { setAjout(false); setNom(""); }} onValider={() => onEcrire({ banque: { nom } })}>
            <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} aria-label="Nom de la banque" placeholder="Quelle banque ?" className={`${CHAMP} w-full`} />
          </Formulaire>
        ) : banques.length ? <button type="button" onClick={() => setAjout(true)} className={PILULE}>+ Ajouter une banque</button> : (
          <div className="rounded-[20px] border border-dashed border-encre/[0.12] bg-encre/[0.03] p-[18px]">
            <div className="text-[15px] text-encre">Aucune banque consultée</div>
            <div className="mt-1 text-[13.5px] text-brume">Ajoutez-la dès que le client y dépose son dossier.</div>
            <button type="button" onClick={() => setAjout(true)} className={`${PILULE} mt-3.5`}>+ Ajouter une banque</button>
          </div>
        )}
      </div>
    </div>
  );
}
