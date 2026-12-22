import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Maximize2, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { useUser } from "@/components/providers/UserProvider";
import { MOTS, ORDRE, duree, joursDepuis } from "@/components/suivi/TableauTransactions";
import { echeancesDuContrat, quandDe, titreDuDeal } from "../../../server/fiche-deal-calcul.js";
import { Anneau, BLANC, ETEINT, Euros, PETITE, POLICE, Rond, aujourdhui, dateCourte, joursDepuisLe, joursEntre, majuscule, prenom } from "./deal/commun";
import Promesses, { FormPromesse } from "./deal/Promesses";
import Financement from "./deal/Financement";
import Personnes from "./deal/Personnes";
import Historique from "./deal/Historique";

// La fiche d'un deal (21 déc. 2026, Jules : sa maquette « V9 · style simulateur, onglets », mise telle quelle dans la
// plateforme) : l'anneau des étapes et les honoraires, la prochaine action, puis quatre onglets : Promesses, Financement,
// Personnes, Historique. Écarts voulus : cinq segments (nos cinq étapes, la maquette en avait quatre), « Honoraires
// Klocka » sans « TTC » (le CRM mélange HT et TTC), la suppression reste dans « Tout le détail » et sur les lignes du tableau.
// Rien ici n'est écrit dans Twenty : promesses, échanges, banques et personnes vivent dans Klocka.

const ONGLETS = [["promesses", "Promesses"], ["financement", "Financement"], ["personnes", "Personnes"], ["historique", "Historique"]];
const ARRETEES = { AVORTEE: "Avortée", OFFRE_REFUSEE: "Refusée", FINANCEMENT_OUT: "Sans prêt", PREEMPTION: "Préemptée" };
// Au-delà, « Sans nouvelles depuis » passe en rouge.
const SILENCE = 14;
const tailleMot = (m) => (m.length <= 5 ? 34 : m.length <= 9 ? 26 : 22);

/** La prochaine action : la promesse qui presse le plus, en trois lignes ; un clic la change. */
function ProchaineAction({ carte, suite, onPoser, onChanger, onRetirer }) {
  const [edition, setEdition] = useState(false);
  const ouvertes = suite?.ouvertes || [];
  const p = ouvertes[0] || null;
  const jour = aujourdhui();
  const date = p ? quandDe(p) : null;
  const retard = date && date < jour ? joursEntre(date, jour) : 0;
  const quand = !date ? "Sans date" : [`${p.echeance ? "" : "À relancer le "}${dateCourte(date)}`, retard ? `${retard} j de retard` : date === jour ? "aujourd'hui" : null].filter(Boolean).join(" · ");
  const faite = () => onChanger(p, { faite: true }).then(() => toast(p.cote === "nous" ? "Fait" : "Arrivé")).catch((e) => toast.error(e?.message || "Pas enregistré"));
  const lignes = p && [["Quoi", majuscule(p.texte)], ["Qui", p.cote === "nous" ? prenom(p.qui) || "Nous" : majuscule(p.qui) || "Eux"], ["Quand", quand, retard > 0]];
  return (
    <section className="pb-2 pt-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="m-0 text-[19px] font-normal text-encre" style={POLICE}>Prochaine action</h2>
        {p && !edition && <button type="button" onClick={faite} className={PETITE}>{p.cote === "nous" ? "C'est fait" : "C'est arrivé"}</button>}
      </div>
      <div className="mt-3">
        {edition ? <FormPromesse depart={p} carte={carte} ouvertes={ouvertes} onAnnuler={() => setEdition(false)} onRetirer={p ? () => onRetirer(p) : null} onEnregistrer={(v) => (p ? onChanger(p, v) : onPoser(v))} />
          : p ? (
            <button type="button" onClick={() => setEdition(true)} title="Changer" className="block w-full rounded-[28px] border border-encre/[0.06] bg-encre/[0.035] px-[22px] py-1 text-left transition-colors hover:bg-encre/[0.055]">
              {lignes.map(([mot, valeur, rouge]) => (
                <span key={mot} className="flex items-baseline justify-between gap-4 border-b border-encre/[0.06] py-[13px] last:border-b-0">
                  <span className="flex-none text-[15px] text-ardoise">{mot}</span>
                  <span className={`min-w-0 text-right text-[18px] font-light [overflow-wrap:anywhere] ${rouge ? "text-alerte" : "text-encre"}`}>{valeur}</span>
                </span>
              ))}
            </button>
          ) : (
            <div className="flex items-center justify-between gap-4 rounded-[28px] border border-encre/[0.06] bg-encre/[0.035] px-[22px] py-[17px]">
              <span className="text-[15px] text-ardoise">{suite ? "Rien de prévu" : "Lecture…"}</span>
              {suite && <button type="button" onClick={() => setEdition(true)} className={PETITE}>Poser</button>}
            </div>
          )}
      </div>
    </section>
  );
}

export default function PanneauDeal({ carte, onFermer, onDetail }) {
  const user = useUser();
  const queryClient = useQueryClient();
  const [onglet, setOnglet] = useState("promesses");
  const cle = `${carte.objet}:${carte.id}`;
  const racine = `/api/suivi-transactions/deal/${carte.objet}/${carte.id}`;
  const { data: suite } = useQuery({
    queryKey: ["deal-suite", cle, carte.clients || "", carte.agent || ""],
    queryFn: () => base44.request("GET", `${racine}/suite?${new URLSearchParams({ ...(carte.clients ? { client: carte.clients } : {}), ...(carte.agent ? { agent: carte.agent } : {}) })}`),
    staleTime: 30_000,
  });
  // Les coordonnées du client et de l'agent, lues dans Twenty sans rien y écrire (`lecture=1`).
  const { data: liees, isLoading: lecture } = useQuery({
    queryKey: ["deal-coordonnees", cle], staleTime: 60_000, retry: false,
    queryFn: () => base44.request("GET", `/api/suivi-transactions/${carte.objet}/${carte.id}?lecture=1`),
  });
  const ecrire = async (methode, chemin, body) => {
    await base44.request(methode, chemin, body ? { body } : undefined);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["deal-suite", cle] }),
      queryClient.invalidateQueries({ queryKey: ["suivi-transactions"] }),
    ]);
  };
  const poser = (valeurs) => ecrire("POST", `${racine}/promesses`, { valeurs });
  const changer = (p, valeurs) => ecrire("PATCH", `/api/suivi-transactions/promesses/${p.id}`, { valeurs });
  const retirer = (p) => ecrire("DELETE", `/api/suivi-transactions/promesses/${p.id}`);
  const suivre = (valeurs) => ecrire("PATCH", racine, { valeurs });

  useEffect(() => {
    // Échap ferme la fiche, sauf quand « Tout le détail » est ouvert par-dessus : il se ferme d'abord.
    const f = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"][aria-modal="true"]')) onFermer(); };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onFermer]);

  const titre = titreDuDeal(carte);
  const rang = ORDRE.indexOf(carte.statut);
  const etape = MOTS[carte.statut] || ARRETEES[carte.statut] || "À dire";
  const depuis = duree(joursDepuis(carte.depuis));
  const silence = joursDepuisLe(suite?.dernier_echange);
  const perdus = suite?.perdus_par_nous || 0;
  const echeances = rang < 0 ? [] : echeancesDuContrat({ statut: carte.statut, e: carte.deal?.echeances, pret: suite?.suivi?.limite_pret, date_compromis: carte.date_compromis, date_acte: carte.date_acte }, aujourdhui());
  const gens = { client: liees?.client, agent: liees?.agent, personnes: suite?.suivi?.personnes || [] };
  // Les mails du deal, cherchés dans les boîtes Gmail reliées à l'ouverture de l'Historique (server/mails-du-deal.js).
  const adresses = [liees?.client?.email, liees?.agent?.email, ...gens.personnes.filter((p) => !p.retire).map((p) => p.email)].filter(Boolean).join(",");
  const { data: mails, isLoading: mailsEnLecture } = useQuery({
    queryKey: ["deal-mails", cle, adresses, carte.clients || "", carte.agent || ""], staleTime: 5 * 60_000, retry: false,
    enabled: onglet === "historique" && !lecture,
    queryFn: () => base44.request("GET", `${racine}/mails?${new URLSearchParams({ adresses, ...(carte.clients ? { client: carte.clients } : {}), ...(carte.agent ? { agent: carte.agent } : {}) })}`),
  });
  return (
    <aside aria-label={`Deal ${titre}`} className="k-entree k-deal-verre relative flex h-full w-full flex-col overflow-hidden border-l border-encre/[0.06] text-encre">
      <header className="flex items-center gap-3 px-6 pb-4 pt-6 max-md:px-4">
        <div className="min-w-0 flex-1 text-[26px] leading-[1.2] tracking-[-0.01em] [overflow-wrap:anywhere]" title={[carte.clients, carte.dossier || carte.bien].filter(Boolean).join(" · ")}>{titre}</div>
        <Rond mot="Tout le détail : champs du CRM, client, bien, agent" onClick={onDetail}><Maximize2 className="h-4 w-4" strokeWidth={1.8} /></Rond>
        <Rond mot="Fermer" onClick={onFermer}><X className="h-4 w-4" strokeWidth={1.8} /></Rond>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pb-8 max-md:px-4">
        <section className="flex items-center gap-6 pb-5 pt-1 max-[430px]:gap-4">
          <Anneau taille={180} rayon={76} vide={12} titre={`Étape ${etape}${rang >= 0 ? `, ${rang + 1} sur ${ORDRE.length}` : ""}`}
            arcs={ORDRE.map((e, i) => ({ part: 1 / ORDRE.length, couleur: i <= rang ? BLANC : ETEINT, halo: i <= rang }))}>
            <div className="font-light leading-tight tracking-[-0.01em]" style={{ fontSize: tailleMot(etape) }}>{etape}</div>
            {depuis && <div className="mt-0.5 text-[13px] text-ardoise">{carte.depuis === aujourdhui() ? depuis : `depuis ${depuis}`}</div>}
          </Anneau>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] text-ardoise">Honoraires Klocka</div>
            <div className="mt-1 text-[38px] font-light leading-[1.2] tracking-[-0.01em] max-[430px]:text-[30px]">{carte.honoraires ? <Euros n={carte.honoraires} sigle="0.55em" /> : <span className="text-[24px] text-ardoise">à saisir</span>}</div>
            <div className="mt-4 border-t border-encre/[0.06] pt-3.5 text-[14px] text-ardoise">
              {!suite ? "Lecture…" : silence == null ? "Aucun échange noté" : silence === 0 ? <>Dernier échange <span className="text-encre">aujourd'hui</span></> : <>Sans nouvelles depuis <span className={silence > SILENCE ? "text-alerte" : "text-encre"}>{silence} j</span></>}
            </div>
            {perdus > 0 && <div className="mt-1.5 text-[14px] text-alerte">Perdus par nous : {perdus} j</div>}
          </div>
        </section>

        <ProchaineAction carte={carte} suite={suite} onPoser={poser} onChanger={changer} onRetirer={retirer} />

        <nav role="tablist" aria-label="Sections de la fiche" className="mt-2 flex flex-none gap-5 overflow-x-auto border-b border-encre/[0.08] [scrollbar-width:none]">
          {ONGLETS.map(([k, mot]) => (
            <button key={k} type="button" role="tab" aria-selected={onglet === k} onClick={() => setOnglet(k)} style={{ background: "transparent" }}
              className={`h-11 flex-none border-b-2 text-[15px] transition-colors duration-200 ${onglet === k ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`}>{mot}</button>
          ))}
        </nav>
        <div key={onglet} role="tabpanel" className="k-onglet-deal pb-5">
          {onglet === "promesses" && <Promesses carte={carte} suite={suite} echeances={echeances} gens={gens} signature={prenom(user?.full_name)} onPoser={poser} onChanger={changer} onRetirer={retirer} onEcheance={(k, date) => suivre({ echeances: { [k]: date } })} />}
          {onglet === "financement" && <Financement carte={carte} suivi={suite?.suivi} annonce={liees?.client?.sur ? liees.client.fonds_propres : null} onEcrire={suivre} />}
          {onglet === "personnes" && <Personnes carte={carte} suite={suite} liees={liees} lecture={lecture} onEcrire={suivre} onDetail={onDetail} />}
          {onglet === "historique" && <Historique suite={suite} mails={mails} mailsEnLecture={mailsEnLecture || lecture} onReconnecte={() => queryClient.invalidateQueries({ queryKey: ["deal-mails", cle] })} onNoter={(texte) => ecrire("POST", `${racine}/echanges`, { texte })} />}
        </div>
      </div>
    </aside>
  );
}
