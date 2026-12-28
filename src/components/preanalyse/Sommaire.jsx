import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import TexteEnPlace from "@/components/ui/texte-en-place";
import { VERRE } from "@/lib/verre";
import { ArrowRight } from "lucide-react";
import Chargement from "@/components/ui/Chargement";
import Chiffre from "@/components/socle/Chiffre";
import { euros as eurosChiffre } from "@/lib/chiffres";
import { useAnalysePieces } from "@/components/preanalyse/AnalysePieces";
import { indicateursSimulateur } from "@/components/preanalyse/SimulateurDossier";
import { travauxParDefaut } from "@/components/simulator/CalculFinancier";
import { dateEcheance, resteDuBail } from "../../../server/deal/reste-du-bail.js";

// Le Sommaire de l'Analyse, en tête de toutes les parties : la décision en une page (28 déc. 2026, Jules, après
// /avis-produit). De haut en bas : l'avis général (note, avis, points forts, vigilance), le bien en chiffres (prix, loyer
// retenu, rendement net, bail restant, puis ce qu'il faut prévoir et le rendement net avec ces travaux), et « Avant de
// décider », une seule liste (bloquant, à trancher, à vérifier, à demander) dont chaque ligne mène à sa partie. Tout est lu
// de ce que l'Analyse a déjà, sans IA. Le recoupement a sa propre partie.

const PARTIES = { bail: "Bail", quittances: "Quittances", copropriete: "Copropriété", diagnostics: "Diagnostics" };

/** La note du dossier, en texte libre (« 9,67 »), suivie de « / 10 ». Entrée ou sortir du champ l'enregistre. */
function NoteSurDix({ valeur, disabled, onEnregistrer }) {
  const depart = valeur == null ? "" : String(valeur).replace(".", ",");
  const [texte, setTexte] = useState(depart);
  useEffect(() => { setTexte(depart); }, [depart]);
  const finir = () => { const t = texte.trim(); if (t !== depart) onEnregistrer(t || null); };
  return (
    <p className="m-0 flex items-baseline gap-1.5 tabular-nums">
      <input value={texte} disabled={disabled} maxLength={40} placeholder="–" aria-label="Note du dossier sur 10" inputMode="decimal"
        onChange={(e) => setTexte(e.target.value)} onBlur={finir}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTexte(depart); e.currentTarget.blur(); } }}
        style={{ width: `${Math.max(1, texte.length) + 0.6}ch` }}
        className="min-w-0 rounded-[8px] bg-transparent p-0 font-titre text-[26px] leading-[30px] text-encre outline-none placeholder:text-brume hover:bg-encre/[0.04] focus:bg-encre/[0.04] disabled:opacity-60" />
      <span className="flex-none text-[17px] text-brume">/ 10</span>
    </p>
  );
}

/**
 * L'avis général, en tête du Sommaire (28 déc. 2026, Jules : « que la page Sommaire soit un peu différente : avis général,
 * note, d'autres choses ») : la note du dossier sur 10, l'avis en texte libre, les points forts et les points de vigilance,
 * une ligne par point. Chaque champ s'enregistre seul, signé et daté (`Deal.avis_general`). L'ancienne note du Sommaire
 * (notes_analyse.sommaire) sert de départ à l'avis.
 */
function AvisGeneral({ dossier }) {
  const queryClient = useQueryClient();
  const depart = { ...(dossier?.avis_general || {}) };
  if (depart.texte == null && dossier?.notes_analyse?.sommaire?.texte) depart.texte = dossier.notes_analyse.sommaire.texte;
  const [avis, setAvis] = useState(depart);
  const cleDepart = JSON.stringify(depart);
  useEffect(() => { setAvis(JSON.parse(cleDepart)); }, [cleDepart]);
  const poser = (champ, valeur) => {
    const avant = avis;
    setAvis((a) => ({ ...a, [champ]: valeur }));
    base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/verdict`, { body: { avis_general: { champ, valeur } } })
      .then((r) => { if (r?.avis_general) { dossier.avis_general = r.avis_general; setAvis(r.avis_general); } queryClient.invalidateQueries({ queryKey: ["preanalyse-pipeline"] }); })
      .catch((e) => { setAvis(avant); toast.error(e?.message || "Non enregistré"); });
  };
  const signe = avis.par && (avis.texte || avis.note || avis.forts || avis.vigilance) ? `${avis.par.split("@")[0]}, le ${new Date(avis.le).toLocaleDateString("fr-FR")}` : "";
  const desactive = !dossier?.deal_id;
  const champ = "whitespace-pre-line text-[15px] leading-[22px] text-encre placeholder:text-brume max-md:text-[16px]";
  return (
    <section aria-label="Avis général" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre m-0">Avis général</h3>
        {signe && <span className="text-[12.5px] text-brume">{signe}</span>}
      </div>
      <div className={`${VERRE} grid gap-6 p-6 lg:grid-cols-[220px_minmax(0,1fr)]`}>
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[12.5px] text-ardoise">Note du dossier</p>
          {/* En texte libre, plus de pastilles (28 déc. 2026, Jules : « je veux mettre 9,67 par exemple ») ; « / 10 » toujours
              collé à droite du chiffre : le champ prend la largeur de ce qu'on tape. */}
          <NoteSurDix valeur={avis.note} disabled={desactive} onEnregistrer={(t) => poser("note", t)} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <div>
            <p className="m-0 mb-1.5 text-[12.5px] text-ardoise">Avis</p>
            <TexteEnPlace valeur={avis.texte || ""} disabled={desactive} libre placeholder="Ce que tu penses du dossier : faut-il y aller, à quel prix, ce qui bloque"
              onEnregistrer={(t) => poser("texte", t)} className={`min-h-[66px] ${champ}`} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <p className="m-0 mb-1.5 text-[12.5px] text-ardoise">Points forts</p>
              <TexteEnPlace valeur={avis.forts || ""} disabled={desactive} libre placeholder="Un point par ligne"
                onEnregistrer={(t) => poser("forts", t)} className={`min-h-[44px] ${champ}`} />
            </div>
            <div>
              <p className="m-0 mb-1.5 text-[12.5px] text-ardoise">Points de vigilance</p>
              <TexteEnPlace valeur={avis.vigilance || ""} disabled={desactive} libre placeholder="Un point par ligne"
                onEnregistrer={(t) => poser("vigilance", t)} className={`min-h-[44px] ${champ}`} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const valChamp = (c) => (c && c.absent === false ? c.valeur : null);
const nombreDe = (v) => { const n = Number(String(v ?? "").replace(/[\s\u202f\u00a0€]/g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : null; };
const eur = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const pc = (x) => x.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateFr = (d) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Pure : la prochaine fin de période triennale d'un bail 3-6-9, après aujourd'hui et avant la fin ; null sinon. */
export function prochaineTriennale(debut, fin, maintenant = new Date()) {
  if (!debut) return null;
  for (let n = 3; n <= 9; n += 3) {
    const d = new Date(Date.UTC(debut.getUTCFullYear() + n, debut.getUTCMonth(), debut.getUTCDate()));
    if (fin && d >= fin) return null;
    if (d > maintenant) return d;
  }
  return null;
}

/**
 * Le bien en chiffres (28 déc. 2026, Jules, après /avis-produit) : le prix, le loyer retenu, le rendement net du
 * simulateur et ce qu'il reste du bail, puis ce qu'il faut prévoir que le prix ne dit pas (les travaux votés à notre
 * charge, la taxe foncière que le bail ne refacture pas), et le rendement net une fois ces travaux comptés. Le même calcul
 * que le simulateur, sans IA : les travaux s'ajoutent à la première année des travaux du bailleur.
 */
function BienEnChiffres({ dossier, data }) {
  const lot = dossier?.lots?.[0] || null;
  const fai = nombreDe(valChamp(lot?.lot?.prix_fai));
  const loyer = nombreDe(data.simulateur?.valeurs?.loyerInitialHTHC) || nombreDe(valChamp(lot?.lot?.loyer_annuel_ht_hc));
  const sourceLoyer = data.simulateur?.valeurs?.loyerInitialHTHC ? data.simulateur.sources?.loyerInitialHTHC : loyer ? "Fiche" : null;

  // Le bail : début et fin lus sur la pièce retenue, sinon l'échéance de la fiche.
  const ech = data.grilles.find((g) => g.id === "bail")?.lignes.find((l) => l.id === "echeance") || null;
  const src = ech && ech.statut !== "introuvable" ? ech.sources.find((x) => x.document_id === ech.retenue) || null : null;
  const fin = dateEcheance(src?.donnees?.fin) || (!src ? dateEcheance(valChamp(lot?.lot?.bail_echeance)) : null);
  const debut = dateEcheance(src?.donnees?.debut);
  const reste = fin ? resteDuBail(fin.toISOString().slice(0, 10)) : null;
  const ferme = /ferme/i.test(`${src?.donnees?.type || ""} ${ech?.valeur || ""}`);
  const triennale = !ferme && reste && !reste.echu ? prochaineTriennale(debut, fin) : null;

  // À prévoir : ce que le recoupement a chiffré et qui reste à l'acheteur.
  const points = data.recoupement?.points || [];
  const travaux = points.find((p) => p.cle === "travaux" && p.etat === "attention" && Number(p.montant) > 0);
  const taxe = points.find((p) => p.cle === "charges_taxes" && p.etat === "attention" && Number(p.montant) > 0);

  const simu = useMemo(() => {
    const p = lot?.simulateur;
    if (!p) return { net: null, apres: null, ans: null };
    const ind = indicateursSimulateur(p, data.simulateur);
    let apres = null;
    if (travaux) {
      const t = Array.isArray(p.travauxBailleur) ? [...p.travauxBailleur] : travauxParDefaut();
      t[0] = (Number(t[0]) || 0) + Number(travaux.montant);
      apres = Number(indicateursSimulateur({ ...p, travauxBailleur: t }, data.simulateur)?.rendementLocatifGlobalNet);
    }
    const net = Number(ind?.rendementLocatifGlobalNet);
    return { net: Number.isFinite(net) && net > 0 ? net : null, apres: Number.isFinite(apres) ? apres : null, ans: ind?.nbAnnees || null };
  }, [lot?.simulateur, data.simulateur, travaux]);

  const aPrevoir = [
    travaux && { mot: "Travaux votés à notre charge", valeur: eur(travaux.montant), sous: "une fois" },
    taxe && { mot: "Taxe foncière non refacturée", valeur: `${eur(taxe.montant)} / an`, sous: simu.net ? "comptée dans le rendement net" : "chaque année" },
  ].filter(Boolean);

  const brut = fai && loyer ? (loyer / fai) * 100 : null;
  const tuiles = [
    { label: "Prix FAI", valeur: eurosChiffre(fai) },
    { label: "Loyer retenu", valeur: eurosChiffre(loyer), sous: loyer ? `par an HT HC · ${sourceLoyer}` : null },
    { label: "Rendement net", valeur: simu.net ? { nombre: pc(simu.net), unite: "%" } : null,
      sous: [simu.ans ? `moyenne sur ${simu.ans} ans` : null, brut ? `brut ${pc(brut)} %` : null].filter(Boolean).join(" · ") || null },
    { label: "Bail restant", valeur: reste && !reste.echu ? { nombre: reste.texte.replace(/ avant l'échéance\.$/, "").replace(" et ", " "), unite: "" } : reste?.echu ? { nombre: "Échu", unite: "" } : null,
      sous: reste?.echu ? "tacite prolongation, préavis de six mois" : [fin ? `fin le ${dateFr(fin)}` : null, triennale ? `triennale le ${dateFr(triennale)}` : null].filter(Boolean).join(" · ") || null,
      alerte: !!(reste?.echu || reste?.court) },
  ];

  return (
    <section aria-label="Le bien en chiffres" className="flex flex-col gap-3">
      <h3 className="k-section-titre m-0 px-1">Le bien en chiffres</h3>
      <div className="grid grid-cols-4 border-y border-divider max-lg:grid-cols-2 [&>div]:border-divider lg:[&>div:not(:first-child)]:border-l max-lg:[&>div]:border-b max-lg:[&>div:nth-child(even)]:border-l">
        {tuiles.map((t, i) => (
          <div key={t.label} className={`min-w-0 px-5 pb-5 pt-4 max-sm:px-3 ${i % 2 ? "bg-encre/[0.03]" : ""}`}>
            <p className="m-0 truncate text-[14px] text-ardoise">{t.label}</p>
            <Chiffre valeur={t.valeur} taille={26} unite={15} interligne={30} className="mt-1.5 block whitespace-nowrap max-sm:whitespace-normal" />
            {t.sous && <p className={`m-0 mt-2 text-[13px] ${t.alerte ? "text-ambre" : "text-ardoise"}`}>{t.sous}</p>}
          </div>
        ))}
      </div>
      {aPrevoir.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 px-1 pt-1 text-[14px]">
          <span className="text-ardoise">À prévoir</span>
          {aPrevoir.map((a) => (
            <span key={a.mot} className="text-encre">{a.mot} <span className="tabular-nums">{a.valeur}</span> <span className="text-brume">({a.sous})</span></span>
          ))}
          {simu.apres != null && simu.net != null && (
            <span className="text-encre">Rendement net avec ces travaux <span className="tabular-nums text-ambre">{pc(simu.apres)} %</span></span>
          )}
        </div>
      )}
    </section>
  );
}

const GENRES = {
  bloquant: { mot: "Bloquant", ton: "text-alerte", trait: "bg-alerte" },
  trancher: { mot: "À trancher", ton: "text-ambre", trait: "bg-ambre" },
  verifier: { mot: "À vérifier", ton: "text-ambre", trait: "bg-ambre" },
  demander: { mot: "À demander", ton: "text-ardoise", trait: "bg-brume" },
};

/**
 * Avant de décider (28 déc. 2026, Jules, après /avis-produit) : une seule liste, du plus grave au plus léger. Les
 * bloquants et les écarts du recoupement, ce que les règles des grilles signalent sur une ligne pas encore vérifiée, et les
 * pièces attendues qui manquent. Une ligne mène à sa partie.
 */
function AvantDeDecider({ lignes, onAller }) {
  return (
    <section aria-label="Avant de décider" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h3 className="k-section-titre m-0">Avant de décider</h3>
        <span className="text-[12.5px] text-brume">{lignes.length ? `${lignes.length} point${lignes.length > 1 ? "s" : ""}` : ""}</span>
      </div>
      {lignes.length === 0 ? (
        <p className="m-0 px-1 text-[14px] text-ardoise">Rien ne bloque : les pièces se recoupent et aucune ne manque.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {lignes.map((l) => {
            const g = GENRES[l.genre];
            const Balise = onAller ? "button" : "div";
            return (
              <li key={l.id}>
                <Balise type={onAller ? "button" : undefined} onClick={onAller ? () => onAller(l.partie) : undefined}
                  className="group flex w-full items-start gap-3 rounded-[16px] bg-encre/[0.04] px-4 py-3 text-left transition-colors hover:bg-encre/[0.06]">
                  <span aria-hidden className={`mt-[3px] h-4 w-[3px] flex-none rounded-full ${g.trait}`} />
                  <span className={`w-[92px] flex-none text-[13px] ${g.ton} max-sm:hidden`}>{g.mot}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-[22px] text-encre max-md:text-[16px]">
                      <span className={`sm:hidden ${g.ton}`}>{g.mot} · </span>{l.titre}
                    </span>
                    {l.phrase && <span className="mt-0.5 block text-[13px] leading-[19px] text-ardoise">{l.phrase}</span>}
                  </span>
                  {onAller && (
                    <span className="flex flex-none items-center gap-1 text-[13px] text-brume group-hover:text-encre">
                      <span className="max-sm:hidden">{l.nomPartie}</span><ArrowRight size={14} />
                    </span>
                  )}
                </Balise>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function Sommaire({ dossier, apercu = false, onAller = null }) {
  const dealId = dossier?.deal_id;
  const { data, isLoading, isError } = useAnalysePieces(dealId, { enabled: !apercu });

  if (apercu) return <p className="m-0 py-8 text-[13.5px] text-brume">Le sommaire se lit sur un vrai dossier.</p>;
  if (isLoading) return <Chargement titre="Le sommaire" etats={["Les tableaux lus", "Les pièces entre elles"]} />;
  if (isError || !data?.recoupement) return <p className="m-0 py-8 text-[13.5px] text-alerte">Le sommaire ne se charge pas. Rechargez la page.</p>;

  // Avant de décider : le recoupement (sa propre partie), les règles des grilles, puis les pièces qui manquent.
  const { points } = data.recoupement;
  const ouverts = points.filter((p) => !p.tranche);
  const recoupement = [
    ...ouverts.filter((p) => p.etat === "bloquant").map((p) => ({ genre: "bloquant", p })),
    ...ouverts.filter((p) => p.etat === "ecart").map((p) => ({ genre: "trancher", p })),
    ...ouverts.filter((p) => p.etat === "attention").map((p) => ({ genre: "verifier", p })),
  ].map(({ genre, p }) => ({ id: `recoupement:${p.cle}`, genre, titre: p.titre, phrase: p.phrase, partie: "recoupement", nomPartie: "Recoupement" }));
  const grilles = data.grilles.filter((g) => PARTIES[g.onglet]);
  const alertes = grilles.flatMap((g) => g.lignes
    .filter((l) => !l.perso && l.alerte && !["verifie", "corrige", "introuvable"].includes(l.statut))
    .map((l) => ({ id: l.cle, genre: "verifier", titre: l.libelle, phrase: l.alerte?.motif || l.alerte?.texte || (typeof l.alerte === "string" ? l.alerte : ""), partie: g.onglet, nomPartie: PARTIES[g.onglet] })));
  const manquantes = data.emplacements.filter((e) => e.attendus > e.documents.length).map((e) => {
    const n = e.attendus - e.documents.length;
    return { id: `piece:${e.id}`, genre: "demander", titre: e.titre, phrase: e.attendus > 1 ? `${e.documents.length} sur ${e.attendus} reçues : il en manque ${n}, à demander à l'agent.` : "Pas encore reçue : à demander à l'agent.", partie: "data_room", nomPartie: "Data Room" };
  });
  const ordre = { bloquant: 0, trancher: 1, verifier: 2, demander: 3 };
  const lignes = [...recoupement, ...alertes, ...manquantes].sort((a, b) => ordre[a.genre] - ordre[b.genre]);

  return (
    <div className="space-y-10">
      <AvisGeneral dossier={dossier} />
      <BienEnChiffres dossier={dossier} data={data} />
      <AvantDeDecider lignes={lignes} onAller={onAller} />
    </div>
  );
}
