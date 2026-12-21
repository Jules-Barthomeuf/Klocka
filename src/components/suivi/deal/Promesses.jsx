import React, { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { attendApres, friseDuDeal } from "../../../../server/fiche-deal-calcul.js";
import { messagePret } from "../../../../server/promesses-calcul.js";
import { CHAMP, Choix, Formulaire, PETITE, aujourdhui, coordonneesDe, dateCourte, joursEntre, lienMail, majuscule, prenom, quiDe } from "./commun";

// L'onglet Promesses : une frise datée, le passé au-dessus d'« Aujourd'hui », l'avenir dessous, puis ce qui n'a pas de
// date. Un point est une promesse (cliqué, il la dit tenue) ; un losange est une échéance du contrat.

const QUI = [["nous", "Nous"], ["le client", "Le client"], ["l'agent", "L'agent"], ["le vendeur", "Le vendeur"], ["le notaire", "Le notaire"], ["la banque", "La banque"]];
const minuscule = (t) => (t ? t[0].toLowerCase() + t.slice(1) : "");

/** Poser ou changer une promesse : qui, quoi, pour quand (une date, après une autre promesse, ou sans date). */
export function FormPromesse({ depart = null, carte, ouvertes, onEnregistrer, onRetirer = null, onAnnuler }) {
  const suivi = (carte.suivi_par || []).map(prenom).filter(Boolean);
  const [qui, setQui] = useState(!depart ? "nous" : depart.cote === "nous" ? "nous" : depart.qui || "");
  const [chezNous, setChezNous] = useState((depart?.cote === "nous" && depart.qui) || suivi[0] || "");
  const [texte, setTexte] = useState(depart?.texte || "");
  const [quand, setQuand] = useState(depart?.apres_id ? "apres" : depart && !depart.echeance ? "sans" : "date");
  const [echeance, setEcheance] = useState(depart?.echeance || "");
  const [relance, setRelance] = useState(depart?.relance_le || "");
  const [apres, setApres] = useState(depart?.apres_id || "");
  // Un nom écrit autrefois (« Maître Le Goff ») garde sa pilule.
  const options = !qui || QUI.some(([v]) => v === qui) ? QUI : [...QUI, [qui, qui]];
  const autres = ouvertes.filter((x) => !depart || (x.id !== depart.id && x.apres_id !== depart.id));
  const valider = () => onEnregistrer({
    cote: qui === "nous" ? "nous" : "eux", qui: qui === "nous" ? chezNous : qui, texte,
    echeance: quand === "date" ? echeance : "", relance_le: quand === "sans" ? relance : "", apres_id: quand === "apres" ? apres : "",
  });
  return (
    <Formulaire peut={!!texte.trim() && (quand !== "apres" || !!apres)} onValider={valider} onAnnuler={onAnnuler} onRetirer={onRetirer}>
      <Choix nom="Qui promet" options={options} valeur={qui} onChoisir={setQui} />
      {qui === "nous" && suivi.length > 1 && <Choix nom="Qui chez nous" options={[...new Set([chezNous, ...suivi].filter(Boolean))].sort().map((x) => [x, x])} valeur={chezNous} onChoisir={setChezNous} />}
      <input autoFocus value={texte} onChange={(e) => setTexte(e.target.value)} aria-label="Quoi" className={`${CHAMP} w-full`}
        placeholder={qui === "nous" ? "Quoi : envoyer le projet de compromis…" : "Quoi : les PV des 3 dernières AG…"} />
      <Choix nom="Pour quand" valeur={quand} onChoisir={setQuand} options={[["date", "Une date"], ...(autres.length ? [["apres", "Après une autre"]] : []), ["sans", "Sans date"]]} />
      {quand === "date" && <input type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} aria-label="Pour quand" className={`${CHAMP} w-full`} />}
      {quand === "apres" && <Choix nom="Après quelle promesse" valeur={apres} onChoisir={setApres} options={autres.map((x) => [x.id, x.texte])} />}
      {quand === "sans" && (
        <label className="flex items-center gap-3 text-[13.5px] text-ardoise">À relancer le
          <input type="date" value={relance} onChange={(e) => setRelance(e.target.value)} className={`${CHAMP} flex-1`} />
        </label>
      )}
    </Formulaire>
  );
}

function FormEcheance({ x, onEnregistrer, onAnnuler }) {
  const [date, setDate] = useState(x.date || "");
  return (
    <Formulaire peut onValider={() => onEnregistrer(x.cle, date)} onAnnuler={onAnnuler}>
      <label className="flex items-center gap-3 text-[13.5px] text-ardoise">{x.texte}
        <input autoFocus type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${CHAMP} flex-1`} />
      </label>
    </Formulaire>
  );
}

const POINTS = { tenue: "bg-encre/[0.35]", retard: "bg-alerte", avenir: "bg-pervenche", sans_date: "bg-encre/20" };

/** Une ligne de la frise : la date à droite de sa colonne, le rail, le point ou le losange, le texte, l'action. */
function Ligne({ date, tonDate = "text-brume", eteinte = false, derniere = false, marque, children }) {
  return (
    <li className={`grid grid-cols-[64px_minmax(0,1fr)] gap-[14px] ${eteinte ? "opacity-55" : ""}`}>
      <span className={`pt-px text-right text-[13px] tabular-nums ${tonDate}`}>{date}</span>
      <div className={`relative border-l pb-[18px] pl-5 ${derniere ? "border-transparent" : "border-encre/[0.06]"}`}>
        {marque}
        <div className="flex items-start gap-2.5">{children}</div>
      </div>
    </li>
  );
}

export default function Promesses({ carte, suite, echeances, gens, signature, onPoser, onChanger, onRetirer, onEcheance }) {
  const [edition, setEdition] = useState(null); // « neuve », l'id d'une promesse, ou « e:cle » d'une échéance
  const [toutes, setToutes] = useState(false);
  const jour = aujourdhui();
  const { ouvertes = [], tenues = [] } = suite || {};
  const { passe, avenir, sansDate } = friseDuDeal({ ouvertes, tenues, echeances }, jour);
  // Les promesses tenues d'avant les trois dernières se rangent derrière « Voir les plus anciennes ».
  const cachees = toutes ? 0 : Math.max(0, passe.filter((l) => l.etat === "tenue").length - 3);
  let sautees = 0;
  const vues = passe.filter((l) => !(l.etat === "tenue" && sautees < cachees && (sautees += 1)));
  // Au compromis, la date limite du prêt manque : sa ligne reste là, à renseigner.
  const pretARenseigner = carte.statut === "COMPROMIS" && !echeances.some((x) => x.cle === "pret");
  const fermer = () => setEdition(null);
  const basculer = (p, faite) => onChanger(p, { faite }).then(() => toast(faite ? (p.cote === "nous" ? "Fait" : "Arrivé") : "Rouverte")).catch((e) => toast.error(e?.message || "Pas enregistré"));

  const relancer = async (p) => {
    const texte = messagePret({ carte, signature, priorite: { prochaine: { ...p, retard: joursEntre(p.echeance || p.relance_le || jour, jour) } } });
    const a = coordonneesDe(p.qui, gens);
    if (a?.email) { window.open(lienMail({ email: a.email, sujet: carte.dossier || carte.bien || "Votre dossier", texte }), "_blank", "noopener"); return; }
    try { await navigator.clipboard.writeText(texte); toast("Message copié : pas de mail connu pour cette personne"); } catch { toast.error("Pas copié"); }
  };

  const promesse = (l, derniere) => {
    const p = l.x;
    if (edition === p.id) {
      return <li key={p.id} className="pb-[18px]"><FormPromesse depart={p} carte={carte} ouvertes={ouvertes} onAnnuler={fermer} onRetirer={() => onRetirer(p)} onEnregistrer={(v) => onChanger(p, v)} /></li>;
    }
    const attend = attendApres(p, ouvertes);
    const aRelancer = !p.echeance && p.relance_le;
    const enRetard = l.etat === "retard" || (aRelancer && p.relance_le <= jour);
    const detail = l.etat === "retard" ? `${joursEntre(p.echeance, jour)} j de retard`
      : attend ? `démarre après « ${minuscule(attend.texte)} »`
      : aRelancer ? `pas de date, à relancer le ${dateCourte(p.relance_le)}` : null;
    return (
      <Ligne key={p.id} derniere={derniere} eteinte={l.etat === "tenue"} date={l.etat === "sans_date" ? l.mot : dateCourte(l.date)}
        tonDate={l.etat === "retard" ? "text-alerte" : l.etat === "avenir" ? "text-encre" : "text-brume"}
        marque={<button type="button" onClick={() => basculer(p, l.etat !== "tenue")} aria-label={`${l.etat === "tenue" ? "Rouvrir" : "C'est fait"} : ${p.texte}`} title={l.etat === "tenue" ? "Rouvrir" : p.cote === "nous" ? "C'est fait" : "C'est arrivé"}
          className="group/point absolute -left-[13px] -top-[2px] grid h-6 w-6 place-items-center rounded-full" style={{ background: "transparent" }}>
          <span className={`h-[9px] w-[9px] rounded-full transition-transform group-hover/point:scale-150 ${POINTS[l.etat]}`} />
        </button>}>
        <button type="button" disabled={l.etat === "tenue"} onClick={() => setEdition(p.id)} title={l.etat === "tenue" ? undefined : "Changer"} className="min-w-0 flex-1 text-left" style={{ background: "transparent" }}>
          <span className={`block text-[15px] text-encre ${l.etat === "tenue" ? "line-through" : ""}`}>{majuscule(p.texte)}</span>
          <span className="mt-0.5 block text-[13px] text-brume">{[quiDe(p), detail].filter(Boolean).join(" · ")}</span>
        </button>
        {enRetard && (p.cote === "nous"
          ? <button type="button" onClick={() => basculer(p, true)} className={PETITE}>C'est fait</button>
          : <button type="button" onClick={() => relancer(p)} title="Un message prêt dans Gmail ; rien ne part sans vous" className={PETITE}>Relancer</button>)}
      </Ligne>
    );
  };

  const echeance = (l, derniere) => {
    const x = l.x;
    if (edition === `e:${x.cle}`) return <li key={x.cle} className="pb-[18px]"><FormEcheance x={x} onAnnuler={fermer} onEnregistrer={onEcheance} /></li>;
    const n = x.date ? joursEntre(jour, x.date) : null;
    const rouge = x.danger || (n != null && n < 0);
    return (
      <Ligne key={x.cle} derniere={derniere} date={x.date ? dateCourte(x.date) : l.mot} tonDate={!x.date ? "text-brume" : rouge ? "text-alerte" : "text-encre"}
        marque={<span aria-hidden className={`absolute -left-[6px] top-1 h-[11px] w-[11px] rotate-45 rounded-[2px] ${rouge ? "bg-alerte" : "bg-encre"}`} style={x.danger ? { boxShadow: "0 0 8px rgb(var(--k-alerte-rgb) / 0.35)" } : undefined} />}>
        <button type="button" disabled={x.fixe} onClick={() => setEdition(`e:${x.cle}`)} title={x.fixe ? "Écrite dans le CRM, à changer dans « Tout le détail »" : "Changer la date"} className="min-w-0 flex-1 text-left" style={{ background: "transparent" }}>
          <span className="block text-[15px] text-encre">{x.texte}</span>
          <span className="mt-0.5 block text-[13px] text-brume">Échéance {x.cle === "pret" || x.cle === "acte" ? "du compromis" : "du contrat"} · {[x.estimee && "estimée", x.detail].filter(Boolean).join(" · ")}</span>
        </button>
        {n != null && <span className={`flex-none text-[14px] tabular-nums ${rouge ? "text-alerte" : "text-encre"}`}>{n < 0 ? "passée" : n === 0 ? "auj." : `${n} j`}</span>}
      </Ligne>
    );
  };

  const bas = [...sansDate, ...(pretARenseigner ? [{ type: "echeance", x: { cle: "pret", date: null, danger: true, texte: "Date limite du prêt", detail: "à renseigner" } }] : [])]
    .map((l, i) => ({ ...l, mot: i ? "" : "Sans date" }));
  const rendre = (l, derniere) => (l.type === "promesse" ? promesse(l, derniere) : echeance(l, derniere));
  const apres = [...avenir, ...bas];
  const rien = !vues.length && !apres.length;
  return (
    <div>
      {rien ? <p className="m-0 pb-2 pt-5 text-[14px] text-ardoise">{suite ? "Aucune promesse pour l'instant : qui doit faire quoi, et pour quand ?" : "Lecture…"}</p> : (
        <ul className="m-0 list-none p-0 pt-5">
          {cachees > 0 && <li className="pb-4 pl-[78px]"><button type="button" onClick={() => setToutes(true)} className="text-[13px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>Voir {cachees === 1 ? "la plus ancienne" : `les ${cachees} plus anciennes`}</button></li>}
          {vues.map((l) => rendre(l, false))}
          <li className="mb-[18px] flex items-center gap-2.5 text-[13px] text-encre">
            <span className="w-16 text-right tabular-nums">{dateCourte(jour)}</span><span className="h-px flex-1 bg-encre" /><span>Aujourd'hui</span>
          </li>
          {apres.map((l, i) => rendre(l, i === apres.length - 1))}
        </ul>
      )}
      <div className="mt-2">
        {edition === "neuve" ? <FormPromesse carte={carte} ouvertes={ouvertes} onAnnuler={fermer} onEnregistrer={onPoser} /> : (
          <button type="button" onClick={() => setEdition("neuve")} className="flex min-h-12 w-full items-center gap-3 rounded-[16px] border border-dashed border-encre/[0.14] px-3.5 text-left text-[14.5px] text-ardoise transition-colors hover:border-encre/[0.28] hover:text-encre" style={{ background: "transparent" }}>
            <Plus className="h-4 w-4 flex-none" strokeWidth={1.8} />Ajouter une promesse : qui, quoi, pour quand
          </button>
        )}
      </div>
    </div>
  );
}
