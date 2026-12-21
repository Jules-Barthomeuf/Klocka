import React, { useState } from "react";
import { MessageSquare, Phone } from "lucide-react";
import { appelerDepuisLaPage } from "@/lib/portable";
import { ROLES } from "../../../../server/fiche-deal-calcul.js";
import { CHAMP, Choix, Formulaire, PILULE, Rond, ilYa, initiales, lienEcrire, prenom } from "./commun";
import { MOT_BANQUE } from "./Financement";

// L'onglet Personnes : tous ceux du deal, depuis quand on ne leur a pas parlé, les appeler ou leur écrire d'un clic. Le
// client et l'agent viennent du CRM ; le vendeur, les notaires et la banque s'ajoutent ici et restent dans Klocka.

const MOT_ROLE = Object.fromEntries(ROLES);
const ROLES_AJOUT = ROLES.filter(([k]) => k !== "client" && k !== "agent");
const propre = (t) => String(t || "").split(/(\s+|-)/).map((m) => (m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Ý]/.test(m) ? m[0] + m.slice(1).toLowerCase() : m)).join("");

function FormPersonne({ depart, onEcrire, onAnnuler }) {
  const [v, setV] = useState({ role: "vendeur", nom: "", telephone: "", email: "", ...depart });
  const champ = (k, mot, plus = {}) => <input value={v[k] || ""} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} aria-label={mot} placeholder={mot} className={`${CHAMP} w-full`} {...plus} />;
  const { role, nom, telephone, email, id } = v;
  return (
    <Formulaire peut={!!nom.trim()} onAnnuler={onAnnuler} mot={id ? "Enregistrer" : "Ajouter"}
      onValider={() => onEcrire({ personne: { ...(id ? { id } : {}), role, nom, telephone, email } })} onRetirer={id ? () => onEcrire({ personne: { id, retire: true } }) : null}>
      <Choix nom="Son rôle" options={ROLES_AJOUT} valeur={role} onChoisir={(r) => setV((x) => ({ ...x, role: r }))} />
      {champ("nom", "Nom", { autoFocus: true })}
      <div className="flex gap-2 max-[430px]:flex-col">{champ("telephone", "Téléphone", { type: "tel" })}{champ("email", "Mail", { type: "email" })}</div>
    </Formulaire>
  );
}

export default function Personnes({ carte, suite, liees, lecture, onEcrire, onDetail }) {
  const [edition, setEdition] = useState(null); // { role } à ajouter, ou la personne à changer
  const { contacts = {}, suivi } = suite || {};
  const ajoutees = suivi?.personnes || [];
  const banques = suivi?.banques || [];
  const de = (role) => ajoutees.filter((p) => p.role === role);
  const dit = (iso) => ilYa(iso) || "aucun échange noté";
  const lignes = [
    { cle: "client", nom: propre(carte.clients) || "À préciser", role: "Client", detail: dit(contacts.client), ...pris(liees?.client), sigle: carte.clients, crm: true },
    { cle: "agent", nom: propre(liees?.agent?.nom || carte.agent) || "À préciser", role: "Agent", detail: dit(contacts.agent), ...pris(liees?.agent), sigle: carte.agent || "A G", crm: true },
    ...(de("vendeur").length ? de("vendeur").map((p) => pour(p, "Vendeur", dit(contacts.vendeur)))
      : [{ cle: "vendeur", nom: "À préciser", role: "Vendeur", detail: dit(contacts.vendeur), sigle: "V D", ajouter: "vendeur" }]),
    ...notaires(),
    ...(de("banque").length ? de("banque").map((p) => pour(p, "Banque", dit(contacts.banque)))
      : [{ cle: "banque", nom: banques.map((b) => b.nom).join(", ") || "Aucune", role: "Banque", detail: banques.length ? MOT_BANQUE[banques[0].statut].toLowerCase() : "pas encore consultée", sigle: banques[0]?.nom || "B Q", ajouter: "banque" }]),
    ...de("autre").map((p) => pour(p, "Autre", null)),
  ];
  function pris(f) { return { telephone: f?.telephone || null, email: f?.email || null }; }
  function pour(p, role, detail) { return { cle: p.id, nom: p.nom, role, detail, telephone: p.telephone, email: p.email, sigle: p.nom, personne: p }; }
  function notaires() {
    const l = ["notaire_acheteur", "notaire_vendeur"].flatMap((r) => (de(r).length ? de(r).map((p) => pour(p, MOT_ROLE[r], dit(contacts.notaire))) : [r]));
    if (l.every((x) => typeof x === "string")) return [{ cle: "notaires", nom: "À désigner", role: "Notaires", detail: "acheteur et vendeur", sigle: "N O", ajouter: "notaire_acheteur" }];
    return l.map((x) => (typeof x === "string" ? { cle: x, nom: "À désigner", role: MOT_ROLE[x], sigle: "N O", ajouter: x } : x));
  }
  const [leader, binome] = (carte.suivi_par || []).map(prenom);
  return (
    <div>
      <ul className="m-0 list-none p-0 pt-2">
        {lignes.map((l) => {
          if (edition?.id && edition.id === l.personne?.id) return <li key={l.cle} className="py-3"><FormPersonne depart={edition} onEcrire={onEcrire} onAnnuler={() => setEdition(null)} /></li>;
          const ecrire = lienEcrire({ email: l.email, telephone: l.telephone });
          const changer = l.personne ? () => setEdition(l.personne) : l.ajouter ? () => setEdition({ role: l.ajouter }) : onDetail;
          return (
            <li key={l.cle} className="flex items-center gap-3 border-b border-encre/[0.06] py-3 last:border-b-0">
              <span aria-hidden className="grid h-11 w-11 flex-none place-items-center rounded-full bg-encre/[0.07] text-[14px] text-craie">{initiales(l.sigle)}</span>
              <button type="button" onClick={changer} title={l.crm ? "Voir dans « Tout le détail »" : l.personne ? "Changer" : "Ajouter"} className="min-w-0 flex-1 text-left" style={{ background: "transparent" }}>
                <span className="block truncate text-[15px] text-encre">{l.nom}</span>
                <span className="mt-0.5 block truncate text-[13px] text-brume">{[l.role, l.detail].filter(Boolean).join(" · ")}</span>
              </button>
              {l.telephone && <Rond taille="h-10 w-10" mot={`Appeler ${l.nom}`} onClick={() => appelerDepuisLaPage(l.telephone, l.nom)}><Phone className="h-[15px] w-[15px]" strokeWidth={1.8} /></Rond>}
              {ecrire && <Rond taille="h-10 w-10" mot={`Écrire à ${l.nom}`} href={ecrire}><MessageSquare className="h-[15px] w-[15px]" strokeWidth={1.8} /></Rond>}
              {!l.telephone && !ecrire && <button type="button" onClick={changer} className="flex-none text-[13px] text-brume hover:text-encre" style={{ background: "transparent" }}>{l.crm && lecture ? "lecture…" : l.crm || l.personne || (l.ajouter === "banque" && banques.length) ? "contact à ajouter" : "à ajouter"}</button>}
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onDetail} title="Le changer dans « Tout le détail »" className="mt-3.5 flex w-full items-center gap-3 rounded-[20px] border border-pervenche/20 bg-pervenche/[0.08] px-4 py-3.5 text-left">
        <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-full bg-pervenche/[0.18] text-[14px] text-pervenche">{binome ? initiales(binome) : "?"}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-encre">Binôme : {binome || "à choisir"}</span>
          <span className="mt-0.5 block text-[13px] text-brume">Reprend le dossier si {leader || "la personne qui suit"} est absent</span>
        </span>
      </button>
      <div className="mt-3">
        {edition && !edition.id ? <FormPersonne key={edition.role} depart={edition} onEcrire={onEcrire} onAnnuler={() => setEdition(null)} />
          : <button type="button" onClick={() => setEdition({ role: "vendeur" })} className={PILULE}>+ Ajouter une personne</button>}
      </div>
    </div>
  );
}
