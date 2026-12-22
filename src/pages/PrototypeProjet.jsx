import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Download, ExternalLink, FileText, MessageCircle, ThumbsDown, ArrowRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { Carte, EnTeteOnglet, TitreCarte, Pastille } from "@/components/projet/Cartes";
import { milliers } from "@/lib/chiffres";

// Le prototype de la page projet vue par le client (22 déc. 2026, Jules : « un prototype dans une page avec un des
// dossiers, Lorient par exemple, avec ces modifications »). Hors menu, équipe seule, rien ne s'enregistre ni ne part.
// Le dossier MACSF de Lorient : photo, cessions BODACC et pièces lues dans le projet ; les chiffres de tête (194 m²,
// +23 %, 6,8 %, nouveau bail au 1er janvier 2027) repris de la note de Jules ; le bail, l'AG et les commerces voisins
// (relevé OSM) tirés du dossier. Ce que le dossier n'a pas encore s'écrit « à obtenir ».

const PROJET_LORIENT = "48595789-bd53-4a39-b153-459711ff03b5";

const F = {
  titre: "Agence MACSF",
  adresse: "5 place de la Libération, 56100 Lorient",
  prix: 295000,
  frais: 33500, // notaire, dossier, société : le prix de revient fait 328 500 €
  surface: 194,
  loyerMois: 2290,
  loyerSecteurM2: 115,
  depuis: 2005,
};
const REVIENT = F.prix + F.frais;
const LOYER_AN = F.loyerMois * 12;
const LOYER_M2 = LOYER_AN / F.surface;
const LOYER_SECTEUR_AN = F.loyerSecteurM2 * F.surface;
const ECART = (LOYER_M2 / F.loyerSecteurM2 - 1) * 100;

const pct = (v, d = 1) => `${v.toFixed(d).replace(".", ",")} %`;
const euros = (v) => `${milliers(Math.round(v))} €`;

const ONGLETS = [
  { v: "essentiel", l: "L'essentiel" }, { v: "marche", l: "Marché" }, { v: "bien", l: "Bien" }, { v: "locataire", l: "Locataire" },
  { v: "bail", l: "Analyse du bail" }, { v: "copropriete", l: "Copropriété" }, { v: "documents", l: "Documents" }, { v: "simulateur", l: "Simulateur" },
];

// Ce que la note retire de la vue client, montré seulement quand « Montrer ce qui est retiré » est coché.
const RETIRE = {
  marche: ["La liste complète des cessions (les points restent sur la carte)", "La courbe du prix résidentiel", "Le bloc vacance quand l'échantillon est trop petit", "« Enseignes nationales 0 »", "La densité, la superficie et « Tramway 0 »"],
  bien: ["« La plus proche de l'adresse, à vérifier »", "L'activité, déjà dans Locataire"],
  locataire: ["Instagram, Facebook et LinkedIn", "Les liens de recherche Pappers et BODACC", "L'échéance et les « 9 ans restants » (dans le bail seulement)"],
  bail: ["Les échéances passées de 2011 à 2020", "Les 14 clauses ouvertes (repliées sous « Voir le détail »)", "Le dépôt « attendu » non recalculé"],
  copropriete: ["Les 41 résolutions (le PV reste en lien)", "« Activités autorisées » (passé dans le bail)"],
  documents: ["Les noms bruts, les doublons et les brouillons", "La catégorie « Autre »"],
  simulateur: ["Les réglages avancés de la vue par défaut"],
};

function Ligne({ label, valeur, sous = null, manque = false }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-t border-trait py-3 first:border-t-0">
      <span className="text-[13.5px] text-ardoise">{label}</span>
      <span className={`text-right text-[14.5px] ${manque ? "text-brume" : "text-encre"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
        {valeur}{sous && <span className="block text-[12.5px] text-ardoise">{sous}</span>}
      </span>
    </div>
  );
}

function Bloc({ titre, sous = null, children, className = "" }) {
  return (
    <Carte className={`p-6 max-md:p-5 ${className}`}>
      <TitreCarte titre={titre} sous={sous} />
      <div className="mt-4">{children}</div>
    </Carte>
  );
}

function Chiffre({ label, valeur, sous = null, pastille = null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] text-ardoise">{label}</span>
      <div className="flex flex-wrap items-baseline gap-2" style={{ fontVariantNumeric: "tabular-nums" }}>
        <span className="text-[28px] max-md:text-[24px] font-medium tracking-[-0.02em] text-encre">{valeur}</span>
        {pastille}
      </div>
      {sous && <span className="text-[12.5px] text-ardoise">{sous}</span>}
    </div>
  );
}

function Puces({ items, ton = "menthe" }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {items.map((it) => (
        <li key={it.t} className="flex gap-3">
          <span className={`mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full ${ton === "alerte" ? "bg-ambre" : "bg-menthe"}`} />
          <span className="min-w-0">
            <span className="block text-[14.5px] text-encre">{it.t}</span>
            {it.s && <span className="mt-0.5 block text-[13.5px] text-ardoise">{it.s}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Retire({ onglet, voir }) {
  if (!voir || !RETIRE[onglet]) return null;
  return (
    <div className="mt-6 rounded-bloc border border-dashed border-bord-doux p-5">
      <div className="text-[11px] uppercase tracking-[.14em] text-brume">Retiré de la vue client, gardé pour l'équipe</div>
      <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-[13.5px] text-ardoise">
        {RETIRE[onglet].map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}

// ── 0. L'essentiel ──────────────────────────────────────────────────────────
function Essentiel() {
  const [choix, setChoix] = useState(null);
  return (
    <div className="flex flex-col gap-4">
      <Carte className="p-7 max-md:p-5">
        <div className="text-[11px] uppercase tracking-[.14em] text-brume">Pourquoi ce bien pour vous</div>
        <p className="mt-3 max-w-[760px] text-[18px] leading-[28px] text-encre">
          Vous cherchez un revenu sûr sans gestion, autour de 300 000 €, avec un apport de 45 000 €. Ici, un groupe national paie
          le loyer depuis 2005 et prend à sa charge la taxe foncière et les charges.
        </p>
        <div className="mt-3 text-[12.5px] text-ardoise">Tiré de votre fiche, relu par votre analyste.</div>
      </Carte>
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <Bloc titre="Trois forces">
          <Puces items={[
            { t: `Locataire en place depuis ${new Date().getFullYear() - F.depuis} ans`, s: "MACSF occupe le local depuis mai 2005." },
            { t: "Un groupe national", s: "MACSF, la mutuelle des professionnels de santé, siège à Puteaux." },
            { t: `${pct(LOYER_SECTEUR_AN / REVIENT * 100)} brut même au loyer du secteur`, s: `Si le loyer revenait à ${F.loyerSecteurM2} €/m², le rendement resterait correct.` },
          ]} />
        </Bloc>
        <Bloc titre="Deux risques, et notre réponse">
          <Puces ton="alerte" items={[
            { t: `Loyer ${Math.round(ECART)} % au-dessus du secteur`, s: "Nous avons calculé le prix au loyer du secteur : une baisse ne vous met pas en perte." },
            { t: "Nouveau bail à signer", s: "Prévu au 1er janvier 2027 : nous demandons la version signée avant la promesse." },
          ]} />
        </Bloc>
      </div>
      <Carte className="flex flex-wrap items-center justify-between gap-4 p-6 max-md:p-5">
        <span className="text-[15px] text-encre">{choix ? choix : "Qu'en pensez-vous ?"}</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="k-btn k-btn--principal" onClick={() => setChoix("Votre analyste vous rappelle pour la suite.")}><ArrowRight className="h-4 w-4" />Je veux avancer</button>
          <button type="button" className="k-btn k-btn--secondaire" onClick={() => setChoix("Écrivez votre question : votre analyste vous répond.")}><MessageCircle className="h-4 w-4" />J'ai une question</button>
          <button type="button" className="k-btn k-btn--discret" onClick={() => setChoix("Noté. Dites-nous ce qui ne va pas, nous ajustons la recherche.")}><ThumbsDown className="h-4 w-4" />Pas pour moi</button>
        </div>
      </Carte>
    </div>
  );
}

// ── 1. Marché ───────────────────────────────────────────────────────────────
const ACTIVITE_COURTE = [[/coiffure/i, "Salon de coiffure"], [/boulangerie/i, "Boulangerie"], [/prêt-à-porter/i, "Prêt-à-porter"], [/clés|gravure/i, "Clés et gravure"], [/consultant|conseil/i, "Conseil aux entreprises"], [/laboratoire/i, "Laboratoire d'analyses"], [/restauration/i, "Restauration rapide"]];
const activiteCourte = (a) => ACTIVITE_COURTE.find(([r]) => r.test(a || ""))?.[1] || String(a || "").split(/[.,;]/)[0];
const enseigneCourte = (e) => String(e || "").split(",")[0].trim();

function CarteCessions({ fonds }) {
  const pts = (fonds?.transactions || []).filter((t) => t.lat && t.lon);
  if (!fonds?.lat || !pts.length) return <div className="text-[13.5px] text-ardoise">Carte à charger.</div>;
  const k = 111000, cos = Math.cos(fonds.lat * Math.PI / 180), R = 260, S = 300;
  const xy = (t) => [S / 2 + ((t.lon - fonds.lon) * k * cos) / R * (S / 2), S / 2 - ((t.lat - fonds.lat) * k) / R * (S / 2)];
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="h-auto w-full max-w-[320px]" role="img" aria-label="Cessions autour du bien">
      <circle cx={S / 2} cy={S / 2} r={S / 2 - 6} className="fill-none stroke-trait" />
      <circle cx={S / 2} cy={S / 2} r={(S / 2) * (100 / R)} className="fill-none stroke-trait" strokeDasharray="3 4" />
      {pts.map((t) => { const [x, y] = xy(t); return <circle key={t.id} cx={x} cy={y} r="4.5" className="fill-ardoise/60" />; })}
      <circle cx={S / 2} cy={S / 2} r="7" className="fill-menthe" />
      <text x={S / 2 + 12} y={S / 2 + 4} className="fill-encre text-[11px]">Le bien</text>
    </svg>
  );
}

function Marche({ project }) {
  const fonds = project?.transactions_fonds;
  const cinq = (fonds?.pertinentes || []).slice(0, 5);
  const voisins = [
    { t: "Crédit Mutuel de Bretagne", s: "Sur la place, 70 m" },
    { t: "Biocoop, Pharmacie Nicol, Optic 2000", s: "Rue Vauban, 110 m · 7 vitrines" },
    { t: "Crédit Agricole", s: "Boulevard du Maréchal Joffre, 120 m" },
    { t: "Optical Center, Espace Phone", s: "Rue du Couëdic, 130 m" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <Carte className="p-7 max-md:p-5">
        <p className="m-0 max-w-[820px] text-[18px] leading-[28px] text-encre">
          Si MACSF partait, le local se relouerait autour de {F.loyerSecteurM2} €/m², soit {euros(LOYER_SECTEUR_AN)} par an : le rendement
          resterait à {pct(LOYER_SECTEUR_AN / REVIENT * 100)} brut.
        </p>
      </Carte>
      <Carte className="grid grid-cols-3 gap-6 p-7 max-md:grid-cols-1 max-md:p-5">
        <Chiffre label="Loyer actuel" valeur={`${Math.round(LOYER_M2)} €/m²`} pastille={<Pastille ton="alerte">+{Math.round(ECART)} % vs secteur</Pastille>} sous={`${euros(LOYER_AN)} par an`} />
        <Chiffre label="Loyer du secteur" valeur={`${F.loyerSecteurM2} €/m²`} sous="Baux signés à 500 m, Equimmox" />
        <Chiffre label="Rendement au loyer du secteur" valeur={pct(LOYER_SECTEUR_AN / REVIENT * 100)} sous={`Au loyer actuel : ${pct(LOYER_AN / REVIENT * 100)}`} />
      </Carte>
      <div className="grid grid-cols-[1fr_360px] gap-4 max-lg:grid-cols-1">
        <Bloc titre="Les 5 cessions les plus comparables" sous="Fonds vendus à moins de 160 m, BODACC. Le prix n'y est pas publié.">
          {cinq.map((t) => (
            <Ligne key={t.id} label={`${enseigneCourte(t.enseigne)} · ${activiteCourte(t.activite)}`} valeur={new Date(t.date).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })} sous={`${t.adresse?.replace(/ 56100 Lorient/i, "")} · ${t.distance_m} m`} />
          ))}
        </Bloc>
        <Bloc titre="Cessions autour" sous={`${fonds?.total ?? "—"} en 5 ans, cercle intérieur à 100 m`}>
          <div className="flex justify-center"><CarteCessions fonds={fonds} /></div>
        </Bloc>
      </div>
      <Bloc titre="Les voisins qui attirent du passage" sous="Relevé des vitrines autour de la place">
        <Puces items={voisins} />
      </Bloc>
    </div>
  );
}

// ── 2. Bien ─────────────────────────────────────────────────────────────────
function Bien() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <Bloc titre="Le local" sous="Lots 7 et 12 de la résidence Arsenal de Terre">
          <Ligne label="Étage" valeur="Rez-de-chaussée" />
          <Ligne label="Surface" valeur={`${F.surface} m²`} />
          <Ligne label="Répartition" valeur="Boutique à gauche (lot 7, hors cave) et local arrière (lot 12)" sous="Surfaces de chaque partie : à relever sur le plan" />
          <Ligne label="Longueur de vitrine" valeur="À mesurer à la visite" manque />
          <Ligne label="Plan" valeur="Demandé au vendeur" manque />
        </Bloc>
        <Bloc titre="État et travaux">
          <Ligne label="État du local" valeur="Agence en activité, entretenue par le locataire" />
          <Ligne label="Travaux à prévoir" valeur="10 000 € vers 2036, 10 000 € vers 2046" sous="Provision du simulateur, à confirmer à la visite" />
          <Ligne label="DPE" valeur="En cours" manque />
          <Ligne label="Risques (Géorisques)" valeur="À résumer en une ligne" manque />
        </Bloc>
      </div>
      <Bloc titre="Si MACSF partait : trois activités possibles" sous="Ce qui se vend et se loue déjà autour de la place">
        <Puces items={[
          { t: "Agence de services (banque, assurance, immobilier)", s: "Le même usage : Crédit Mutuel et Crédit Agricole sont à moins de 120 m." },
          { t: "Cabinet de santé ou laboratoire", s: "Quatre laboratoires d'analyses ont changé de mains dans le quartier en 5 ans." },
          { t: "Commerce de détail du quotidien", s: "Optique, bio, téléphonie : la rue Vauban voisine en est pleine." },
        ]} />
      </Bloc>
    </div>
  );
}

// ── 3. Locataire ────────────────────────────────────────────────────────────
function Locataire() {
  return (
    <div className="flex flex-col gap-4">
      <Carte className="p-7 max-md:p-5">
        <p className="m-0 max-w-[820px] text-[18px] leading-[28px] text-encre">
          MACSF assure les professionnels de santé ; cette agence reçoit ses sociétaires du pays de Lorient, au même endroit depuis 2005.
        </p>
      </Carte>
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <Bloc titre="Qui signe le bail">
          <Ligne label="Société" valeur="MACSF Assurances" sous="Société d'assurance mutuelle" />
          <Ligne label="SIREN" valeur="775 665 631" />
          <Ligne label="Siège" valeur="Puteaux (92)" />
          <a href="https://annuaire-entreprises.data.gouv.fr/entreprise/775665631" target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-menthe hover:underline">
            Fiche de la société <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </Bloc>
        <Bloc titre="Ses comptes" sous="Dernier exercice publié">
          <Ligne label="Chiffre d'affaires" valeur="À obtenir" manque />
          <Ligne label="Résultat" valeur="À obtenir" manque />
          <Ligne label="Fonds propres" valeur="À obtenir" manque />
        </Bloc>
      </div>
      <Bloc titre="Loyers payés à temps" sous="Sur les 12 derniers mois, d'après les quittances">
        <div className="flex flex-wrap items-center gap-3">
          <Pastille>Oui</Pastille>
          <span className="text-[14.5px] text-encre">3 quittances sur 4 reçues pour 2026</span>
          <span className="text-[13.5px] text-ardoise">Avril-juin demandée au vendeur</span>
        </div>
      </Bloc>
    </div>
  );
}

// ── 4. Analyse du bail ──────────────────────────────────────────────────────
function Bail({ project }) {
  const [detail, setDetail] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Carte className="flex flex-wrap items-center justify-between gap-4 p-6 max-md:p-5">
        <div>
          <div className="text-[18px] text-encre">Nouveau bail prévu le 1er janvier 2027, non signé</div>
          <div className="mt-1 text-[13.5px] text-ardoise">MACSF est en place depuis 2005, l'ancien bail court en tacite reconduction.</div>
        </div>
        <Pastille ton="neutre">Non signé</Pastille>
      </Carte>
      <Carte className="grid grid-cols-3 gap-6 p-7 max-md:grid-cols-1 max-md:p-5">
        <Chiffre label="Première sortie possible" valeur="31 déc. 2029" sous="Congé six mois avant, si le bail garde la sortie à trois ans" />
        <Chiffre label="Loyer" valeur={euros(LOYER_AN)} sous="Hors taxes, par an, payé chaque trimestre" />
        <Chiffre label="Dépôt de garantie" valeur={euros(F.loyerMois * 2)} sous="Deux mois de loyer actuel (2 744 € versés en 2005)" />
      </Carte>
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <Bloc titre="Ce qui vous protège">
          <Puces items={[
            { t: "Le locataire paie la taxe foncière et les charges", s: "Votre loyer est net." },
            { t: "Cession sous contrôle", s: "Votre accord est nécessaire, sauf entre sociétés MACSF ; le locataire reste garant de son successeur." },
            { t: "Loyer indexé chaque année", s: "À la date anniversaire du bail." },
          ]} />
        </Bloc>
        <Bloc titre="Points d'attention">
          <Puces ton="alerte" items={[
            { t: "Loyer au-dessus du secteur", s: "Au renouvellement, le locataire peut demander une baisse." },
            { t: "Activité limitée à l'assurance", s: "Une autre activité demandera un nouveau bail." },
            { t: "Indice à changer", s: "L'ancien bail suit l'ICC ; le nouveau doit suivre l'ILAT." },
          ]} />
        </Bloc>
      </div>
      <Bloc titre="Qui paie quoi">
        <Ligne label="Taxe foncière" valeur="Locataire" />
        <Ligne label="Charges de copropriété" valeur="Locataire" sous="Provision de 180 € par mois" />
        <Ligne label="Entretien et mises aux normes" valeur="Locataire" />
        <Ligne label="Gros travaux (toiture, murs porteurs)" valeur="Propriétaire" />
      </Bloc>
      <Carte className="p-6 max-md:p-5">
        <button type="button" onClick={() => setDetail((v) => !v)} className="flex w-full items-center justify-between text-left text-[16px] font-medium text-encre">
          Voir le détail des clauses <ChevronDown className={`h-4 w-4 text-ardoise transition-transform ${detail ? "rotate-180" : ""}`} />
        </button>
        {detail && (
          <div className="mt-3">
            {(project?.bail_admin_fields || []).map((c) => <Ligne key={c.label} label={c.label} valeur={<span className="block max-w-[560px] text-[13.5px]">{c.value}</span>} />)}
          </div>
        )}
      </Carte>
    </div>
  );
}

// ── 5. Copropriété ──────────────────────────────────────────────────────────
function Copropriete({ project }) {
  const pv = (project?.fichiers_projet || []).find((f) => /PV d'AG/i.test(f.groupe || f.nom));
  return (
    <div className="flex flex-col gap-4">
      <Carte className="p-7 max-md:p-5">
        <p className="m-0 text-[18px] leading-[28px] text-encre">Aucun gros travaux voté pour votre immeuble.</p>
        <div className="mt-1 text-[13.5px] text-ardoise">Assemblée générale du 26 mai 2026, résidence Arsenal de Terre.</div>
      </Carte>
      <Bloc titre="Les décisions qui vous concernent" sous="Votre part se calcule sur les tantièmes des lots 7 et 12, demandés au syndic">
        <Ligne label="Fonds travaux obligatoire constitué" valeur="Votre part : à calculer" manque />
        <Ligne label="Réfection de l'enrobé (honoraires votés)" valeur="Votre part : à calculer" manque />
        <Ligne label="Budget 2027 approuvé" valeur="Compris dans les charges du locataire" />
        {pv && (
          <a href={pv.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-menthe hover:underline">
            Lire le procès-verbal <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </Bloc>
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <Bloc titre="L'état de la copropriété">
          <Ligne label="Fonds travaux" valeur="Constitué en 2026" sous="Montant à obtenir" />
          <Ligne label="Impayés" valeur="À demander au syndic" manque />
          <Ligne label="Procédures en cours" valeur="À demander au syndic" manque />
        </Bloc>
        <Bloc titre="Ce que permet le règlement">
          <Ligne label="Activités permises" valeur="À lire dans le règlement" sous="Règlement demandé au vendeur" manque />
        </Bloc>
      </div>
    </div>
  );
}

// ── 6. Documents ────────────────────────────────────────────────────────────
const PIECES = [
  { nom: "Bail commercial", date: "27 mai 2005", resume: "9 ans dès le 1er mai 2005, MACSF, 16 464 € HT au départ", statut: "recu", url: /Bail commercial/ },
  { nom: "Quittance janvier-mars 2026", date: "janv. 2026", resume: "6 870 € pour le trimestre", statut: "recu", url: /janvier-mars/ },
  { nom: "Quittance avril-juin 2026", date: "", resume: "Demandée au vendeur", statut: "demande" },
  { nom: "Quittance juillet-septembre 2026", date: "juil. 2026", resume: "6 870 € pour le trimestre", statut: "recu", url: /juillet-septembre/ },
  { nom: "Quittance octobre-décembre 2026", date: "25 sept. 2026", resume: "6 870 € pour le trimestre", statut: "recu", url: /25\.09\.2026/ },
  { nom: "Procès-verbal d'AG 2026", date: "26 mai 2026", resume: "Pas de gros travaux, fonds travaux constitué", statut: "recu", url: /PV d'AG/ },
  { nom: "Situation au répertoire Sirene", date: "27 oct. 2026", resume: "MACSF Assurances, établissement de Lorient actif", statut: "recu", url: /Sirene/ },
  { nom: "Nouveau bail 2027", date: "", resume: "Version signée attendue", statut: "demande" },
  { nom: "Règlement de copropriété", date: "", resume: "Pour les activités permises", statut: "demande" },
  { nom: "DPE", date: "", resume: "Diagnostic en cours", statut: "demande" },
  { nom: "Avis de taxe foncière", date: "", resume: "", statut: "manquant" },
  { nom: "Pré-état daté du syndic", date: "", resume: "Impayés et procédures", statut: "manquant" },
];
const STATUTS = { recu: ["Reçu", "menthe"], demande: ["Demandé", "neutre"], manquant: ["Manquant", "alerte"] };

function Documents({ project }) {
  const [telecharge, setTelecharge] = useState(false);
  const fichiers = project?.fichiers_projet || [];
  const recus = PIECES.filter((p) => p.statut === "recu").length;
  return (
    <div className="flex flex-col gap-4">
      <Carte className="flex flex-wrap items-center justify-between gap-4 p-6 max-md:p-5">
        <span className="text-[15px] text-encre">{recus} pièces reçues sur {PIECES.length}</span>
        <button type="button" className="k-btn k-btn--principal" onClick={() => setTelecharge(true)}>
          <Download className="h-4 w-4" />{telecharge ? "Prototype : rien n'est téléchargé" : "Télécharger le dossier banque"}
        </button>
      </Carte>
      <Carte className="p-6 max-md:p-5">
        {PIECES.map((p) => {
          const f = p.url && fichiers.find((x) => p.url.test(x.nom));
          const [libelle, ton] = STATUTS[p.statut];
          return (
            <div key={p.nom} className="flex items-center gap-4 border-t border-trait py-3 first:border-t-0">
              <FileText className="h-4 w-4 flex-shrink-0 text-ardoise" />
              <div className="min-w-0 flex-1">
                {f ? <a href={f.url} target="_blank" rel="noreferrer" className="text-[14.5px] text-encre hover:underline">{p.nom}</a> : <span className="text-[14.5px] text-encre">{p.nom}</span>}
                <div className="text-[13.5px] text-ardoise">{[p.date, p.resume].filter(Boolean).join(" · ") || "—"}</div>
              </div>
              <Pastille ton={ton}>{libelle}</Pastille>
            </div>
          );
        })}
      </Carte>
    </div>
  );
}

// ── 7. Simulateur ───────────────────────────────────────────────────────────
const TAUX = 0.039, ASSUR = 0.0025, ANS = 20;
const facteur = () => { const r = TAUX / 12, n = ANS * 12; return r / (1 - Math.pow(1 + r, -n)) + ASSUR / 12; };

function Simulateur() {
  const [apport, setApport] = useState(44250);
  const [objectif, setObjectif] = useState(7);
  const [propose, setPropose] = useState(false);
  const mensualite = (REVIENT - apport) * facteur();
  const scenarios = [
    { l: "Au loyer actuel", loyer: LOYER_AN, rdt: LOYER_AN / REVIENT * 100, cf: LOYER_AN / 12 - mensualite },
    { l: "Au loyer du secteur", loyer: LOYER_SECTEUR_AN, rdt: LOYER_SECTEUR_AN / REVIENT * 100, cf: LOYER_SECTEUR_AN / 12 - mensualite },
    { l: "12 mois de vacance", loyer: LOYER_SECTEUR_AN * 0.9, rdt: LOYER_SECTEUR_AN * 0.9 / REVIENT * 100, cf: LOYER_SECTEUR_AN * 0.9 / 12 - mensualite, sous: "Puis reloué au secteur, en moyenne sur 10 ans" },
  ];
  // Le prix maximum : le rendement voulu au loyer du secteur, et un crédit que ce loyer rembourse seul.
  const ratio = REVIENT / F.prix;
  const parRendement = LOYER_SECTEUR_AN / (objectif / 100) / ratio;
  const parCredit = (LOYER_SECTEUR_AN / 12 / facteur() + apport) / ratio;
  const max = Math.floor(Math.min(parRendement, parCredit) / 1000) * 1000;
  const raison = parRendement <= parCredit ? `pour ${pct(objectif)} brut au loyer du secteur` : "pour que le loyer du secteur paie seul le crédit";
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-4 max-md:grid-cols-1">
        {scenarios.map((s) => (
          <Carte key={s.l} className="p-6 max-md:p-5">
            <Chiffre label={s.l} valeur={pct(s.rdt)} sous={s.sous || `${euros(s.loyer)} de loyer par an`} />
            <div className="mt-4 border-t border-trait pt-3 text-[13.5px] text-ardoise">
              Après le crédit : <span className={s.cf >= 0 ? "text-encre" : "text-alerte"}>{s.cf >= 0 ? "+" : "-"}{euros(Math.abs(s.cf))} par mois</span>
            </div>
          </Carte>
        ))}
      </div>
      <Carte className="grid grid-cols-[1fr_1fr] gap-8 p-7 max-md:grid-cols-1 max-md:p-5">
        <div className="flex flex-col gap-5">
          <TitreCarte titre="Votre prix maximum" sous={`Crédit sur ${ANS} ans à ${pct(TAUX * 100, 2)}, frais d'achat compris`} />
          <label className="flex flex-col gap-2 text-[13.5px] text-ardoise">
            <span className="flex justify-between">Votre apport <span className="text-encre">{euros(apport)}</span></span>
            <input type="range" min="0" max="120000" step="1000" value={apport} onChange={(e) => setApport(Number(e.target.value))} className="accent-menthe" />
          </label>
          <label className="flex flex-col gap-2 text-[13.5px] text-ardoise">
            <span className="flex justify-between">Votre objectif de rendement <span className="text-encre">{pct(objectif)}</span></span>
            <input type="range" min="5" max="9" step="0.25" value={objectif} onChange={(e) => setObjectif(Number(e.target.value))} className="accent-menthe" />
          </label>
        </div>
        <div className="flex flex-col justify-between gap-5">
          <div>
            <div className="text-[13px] text-ardoise">Prix d'achat maximum</div>
            <div className="mt-1 text-[40px] max-md:text-[32px] font-medium tracking-[-0.02em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>{euros(max)}</div>
            <div className="mt-1 text-[13.5px] text-ardoise">{raison} · affiché {euros(F.prix)}</div>
          </div>
          <button type="button" className="k-btn k-btn--principal self-start" onClick={() => setPropose(true)}>
            {propose ? <><Check className="h-4 w-4" />Prototype : rien n'est envoyé</> : <>Proposer ce prix<ArrowRight className="h-4 w-4" /></>}
          </button>
        </div>
      </Carte>
    </div>
  );
}

export default function PrototypeProjet() {
  const user = useUser();
  const [onglet, setOnglet] = useState("essentiel");
  const [voirRetire, setVoirRetire] = useState(false);
  const { data: project } = useQuery({ queryKey: ["prototype-projet", PROJET_LORIENT], queryFn: () => base44.entities.Project.get(PROJET_LORIENT), staleTime: 60_000 });
  const photo = project?.photos?.[0];
  const contenu = useMemo(() => ({
    essentiel: <Essentiel />, marche: <Marche project={project} />, bien: <Bien />, locataire: <Locataire />,
    bail: <Bail project={project} />, copropriete: <Copropriete project={project} />, documents: <Documents project={project} />, simulateur: <Simulateur />,
  }), [project]);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const titreOnglet = ONGLETS.find((o) => o.v === onglet)?.l;

  return (
    <div className="mx-auto max-w-[1160px] px-6 pb-16 pt-6 max-md:px-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-ardoise">
        <span>Prototype de la vue client · dossier MACSF Lorient · rien ne s'enregistre</span>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={voirRetire} onChange={(e) => setVoirRetire(e.target.checked)} className="accent-menthe" />
          Montrer ce qui est retiré
        </label>
      </div>
      <div className="grid grid-cols-[380px_1fr] gap-6 max-lg:grid-cols-1">
        <div className="aspect-[4/3] overflow-hidden rounded-bloc bg-relief">
          {photo && <img src={photo} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="flex flex-col justify-center gap-5">
          <div>
            <h1 className="m-0 text-[clamp(22px,2.1vw,30px)] font-normal tracking-[-0.02em] text-encre">{F.titre}</h1>
            <div className="mt-1 text-[14px] text-ardoise">{F.adresse}</div>
          </div>
          <div className="grid grid-cols-2 gap-x-10 gap-y-4">
            <Chiffre label="Prix" valeur={euros(F.prix)} sous={`${euros(REVIENT)} frais compris`} />
            <Chiffre label="Loyer" valeur={euros(LOYER_AN)} sous="Hors taxes, par an" />
            <Chiffre label="Rendement brut" valeur={pct(LOYER_AN / REVIENT * 100)} sous={`${pct(LOYER_SECTEUR_AN / REVIENT * 100)} au loyer du secteur`} />
            <Chiffre label="Surface" valeur={`${F.surface} m²`} sous="Rez-de-chaussée" />
          </div>
        </div>
      </div>
      <div role="tablist" aria-label="Parties du projet" className="mb-6 mt-8 flex flex-wrap gap-1.5">
        {ONGLETS.map((o) => (
          <button key={o.v} type="button" role="tab" aria-selected={onglet === o.v} onClick={() => setOnglet(o.v)} className="k-pastille-ronde k-pastille-ronde--texte">{o.l}</button>
        ))}
      </div>
      <EnTeteOnglet titre={titreOnglet} />
      {contenu[onglet]}
      <Retire onglet={onglet} voir={voirRetire} />
    </div>
  );
}
