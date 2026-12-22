import React, { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Minus, Plus } from "lucide-react";
import { Depliant } from "@/components/haka/ReglagesDemande";
import { AnimatePresence, motion } from "framer-motion";
import SimSlider from "./SimSlider";

// Les sections du rail en lignes, au nom en minuscules et au « + » (10 nov. 2026, Jules, maquette du simulateur). Depuis
// la maquette du 4 déc. 2026 (Jules) : une ligne de 54 px sur toute la largeur, filet en haut, texte 15 px, + ou − gris.
const NOM_SECTION = { ACQUISITION: "Acquisition", LOCATION: "Location", FINANCEMENT: "Financement", "FRAIS & CHARGES": "Frais et charges", REVENTE: "Revente" };
function SectionHeader({ title, open, onToggle }) {
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      className="flex h-[46px] w-full items-center justify-between border-0 px-3.5 text-left font-titre text-[17px] font-medium leading-6 text-encre"
      style={{ background: "transparent" }}
    >
      <span>{NOM_SECTION[title] || title}</span>
      <span className="flex text-ardoise" aria-hidden="true">{open ? <Minus className="h-3.5 w-3.5" strokeWidth={2} /> : <Plus className="h-3.5 w-3.5" strokeWidth={2} />}</span>
    </button>
  );
}

// La sous-carte des champs principaux : celle des frais d'acquisition du Budget total (5 déc. 2026).
const SOUS_CARTE = "k-sim-carte mx-2.5 mb-2.5 rounded-[18px] bg-encre/[0.055] px-3.5 pb-1.5 pt-3.5 shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]";
// La carte d'une section repliable : la sous-carte, sans son retrait intérieur (l'en-tête et les curseurs portent le leur).
const CARTE_SECTION = "k-sim-carte mx-2.5 mb-2.5 overflow-hidden rounded-[18px] bg-encre/[0.055] shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]";

function ToggleRow({ label, checked, onChange }) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-[13px] text-ardoise">{label}</span>
      {/* L'interrupteur redessiné (6 déc. 2026, Jules : « on ne le voit pas assez, je ne le trouve pas beau ») : `.k-interrupteur`
          dans index.css. Avant : à l'encre quand il était actif (4 déc.), réduit à 16 × 28 px avec un rond qui débordait. */}
      <Switch checked={checked} onCheckedChange={onChange} className="k-interrupteur" />
    </div>
  );
}

// Les sections repliées d'office (14 déc. 2026, Jules : « mets les panneaux de gauche fermés, sinon on ne voit pas qu'il y en
// a plusieurs ») : `fermeParDefaut` vaut vrai sauf si la page demande le contraire ; `ouvertes` reste ouvert.
export default function SimControlRail({ projects = [], selectedProjectId, onSelectProject, values, onChange, calculs, formatCurrency, advanced, activeTab, afficherScenario = true, sansEntete = false, titre = "Simulateur", fermeParDefaut = true, ouvertes = [], alertes = {} }) {
  const [openSections, setOpenSections] = useState({});
  // `ouvertes` : les sections dépliées d'office même quand tout est replié.
  const parDefaut = (title) => !fermeParDefaut || ouvertes.includes(title);
  const isOpen = (title) => openSections[title] ?? parDefaut(title);
  const toggleSection = (title) => setOpenSections((prev) => ({ ...prev, [title]: !(prev[title] ?? parDefaut(title)) }));

  const projectLocked = selectedProjectId && selectedProjectId !== "default";

  // Des curseurs plus fins (14 déc. 2026, Jules : « on n'arrive pas à ajuster précisément ; pour le prix négocié, plus de
  // détails ») : le prix négocié court de 60 % à 105 % du prix FAI (et non plus de 50 000 € à 2 M€), au pas de 1 000 €
  // (500 € sous 300 000 €) ; le loyer au pas de 100 €, l'apport de 1 000 €.
  const fai = Number(values?.prixBienFAI) || 0;
  const nego = Number(values?.prixBienNegocie) || 0;
  const pasPrix = fai > 0 && fai < 300000 ? 500 : 1000;
  const bornePrix = fai > 0
    ? { min: Math.min(Math.floor((fai * 0.6) / pasPrix) * pasPrix, nego || Infinity), max: Math.max(Math.ceil((fai * 1.05) / pasPrix) * pasPrix, nego) }
    : { min: 50000, max: 2000000 };
  const acquisitionMainItems = [
    { key: "prixBienNegocie", label: "Prix négocié FAI", min: bornePrix.min, max: bornePrix.max, step: pasPrix, unit: " €" },
    { key: "loyerInitialHTHC", label: "Loyer initial HC HT", min: 0, max: 100000, step: 100, unit: " €", disabled: projectLocked },
    { key: "apport", label: "Apport", min: 0, max: 500000, step: 1000, unit: " €" },
    { key: "dureeCredit", label: "Durée crédit", min: 5, max: 30, step: 1, unit: " ans" },
    { key: "tauxInteret", label: "Taux intérêt", min: 0, max: 10, step: 0.05, unit: "%" },
    { key: "anneeRevente", label: "Année de revente", min: 1, max: 25, step: 1, unit: " ans" },
  ];

  const reventeMainItems = [
    { key: "anneeRevente", label: "Année de revente", min: 1, max: 25, step: 1, unit: " ans" },
    { key: "rendementBrutAcheteur", label: "Rendement brut acquéreur", min: 3, max: 12, step: 0.1, unit: "%" },
    { key: "tauxCommissionAgentRevente", label: "Honoraire agent revente TTC", min: 0, max: 10, step: 0.5, unit: "%" },
    { key: "indexation", label: "Indexation loyers", min: 0, max: 10, step: 0.1, unit: "%" },
    { key: "loyerInitialHTHC", label: "Loyer initial HC HT", min: 0, max: 100000, step: 100, unit: " €", disabled: projectLocked },
  ];

  const isRevente = activeTab === "revente";

  // En achat comptant, les curseurs du crédit n'ont plus de prise. Ils vivent à
  // deux endroits, les champs principaux et la section FINANCEMENT, et les
  // laisser manipulables à l'un des deux serait mentir : le filtre passe donc
  // par ici, quel que soit le chemin de rendu.
  const CLES_CREDIT = ["apport", "dureeCredit", "tauxInteret", "tauxAssuranceCredit"];
  const horsCredit = (items) => (advanced?.sansCredit ? items.filter((it) => !CLES_CREDIT.includes(it.key)) : items);

  const groups = [
    {
      title: "ACQUISITION",
      items: [
        { key: "prixBienFAI", label: "Prix FAI", min: 50000, max: 2000000, step: 1000, unit: " €", disabled: projectLocked },
        { key: "surface", label: "Surface pondérée", min: 10, max: 500, step: 1, unit: " m²", disabled: projectLocked },
        // Plus de « Prix négocié FAI » ici (5 déc. 2026) : il est déjà dans les champs principaux, juste au-dessus.
        // L'incentive Klocka, pour l'équipe seule (le simulateur d'un dossier, `advanced.incentiveModifiable`) : se règle
        // ici, ou à la voix, Option tenue : « enlève l'incentive Klocka » (22 déc. 2026, Jules).
        ...(advanced?.incentiveModifiable ? [{ key: "tauxIncentiveKlocka", label: "Incentive Klocka", min: 0, max: 30, step: 1, unit: "%" }] : []),
      ],
    },
    {
      title: "LOCATION",
      items: [
        { key: "loyerInitialHTHC", label: "Loyer initial HC HT", min: 0, max: 100000, step: 100, unit: " €", disabled: projectLocked },
        { key: "indexation", label: "Indexation loyers", min: 0, max: 10, step: 0.1, unit: "%" },
        { key: "chargesCopropriete", label: "Charges copro", min: 0, max: 10000, step: 100, unit: " €" },
        { key: "taxeFonciere", label: "Taxe foncière", min: 0, max: 10000, step: 100, unit: " €" },
      ],
    },
    {
      title: "FINANCEMENT",
      items: [
        { key: "apport", label: "Apport", min: 0, max: 500000, step: 1000, unit: " €" },
        { key: "dureeCredit", label: "Durée crédit", min: 5, max: 30, step: 1, unit: " ans" },
        { key: "tauxInteret", label: "Taux intérêt", min: 0, max: 10, step: 0.05, unit: "%" },
        { key: "tauxAssuranceCredit", label: "Taux assurance", min: 0, max: 2, step: 0.05, unit: "%" },
      ],
    },
    {
      title: "FRAIS & CHARGES",
      items: [
        { key: "coutCreationSociete", label: "Frais de création de société", min: 0, max: 20000, step: 100, unit: " €" },
        { key: "fraisDossierBancaire", label: "Frais de dossier bancaire", min: 0, max: 20000, step: 100, unit: " €" },
        { key: "fraisCourtage", label: "Frais de courtage", min: 0, max: 30000, step: 100, unit: " €" },
        { key: "comptabilite", label: "Comptabilité annuelle", min: 0, max: 10000, step: 100, unit: " €" },
        { key: "assurancePNE", label: "Assurance PNE", min: 0, max: 10000, step: 100, unit: " €" },
        { key: "gestionLocative", label: "Gestion locative (% HT du loyer)", min: 0, max: 15, step: 0.5, unit: "%" },
        { key: "chargesDiverses", label: "Charges diverses", min: 0, max: 20000, step: 100, unit: " €" },
      ],
    },
    {
      title: "REVENTE",
      items: [
        { key: "anneeRevente", label: "Année de revente", min: 1, max: 25, step: 1, unit: " ans" },
        { key: "tauxCommissionAgentRevente", label: "Honoraire agent revente TTC", min: 0, max: 10, step: 0.5, unit: "%" },
        { key: "rendementBrutAcheteur", label: "Rendement brut acquéreur", min: 3, max: 12, step: 0.1, unit: "%" },
      ],
    },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Le choix du projet, ou le prix de revient. `sansEntete` : la page met le choix du dossier dans son en-tête
          (4 déc. 2026, Jules, maquette du simulateur), le rail commence par les champs principaux. */}
      {sansEntete ? null : afficherScenario ? (
      <div className="px-3 pt-3 pb-3 border-b border-trait">
        <Select value={selectedProjectId || "default"} onValueChange={onSelectProject}>
          <SelectTrigger aria-label="Projet" className="bg-transparent text-encre border-trait h-9 text-[13px] rounded-[10px]">
            <SelectValue placeholder="Mode par défaut" />
          </SelectTrigger>
          <SelectContent className="bg-fond text-encre border-encre/[0.1]">
            <SelectItem value="default">Mode par défaut</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.titre}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      ) : null}
      {/* Plus de « Prix de revient » en tête (5 déc. 2026, Jules : « il faut l'enlever en haut ») : le Budget total le donne. */}

      {/* Sliders */}
      {/* Le haut de la première carte au ras du haut de la colonne : aligné sur les vues du simulateur (5 déc. 2026, Jules). */}
      <div className="flex-1 overflow-y-auto pb-2 pt-0">
        {/* Champs principaux, non repliables. Plus de cadre vert (4 déc. 2026, Jules, maquette du simulateur) : un titre
            de 15 px, puis les curseurs. */}
        {/* Dans une sous-carte (5 déc. 2026, Jules : « une sous-carte derrière, et des espaces correctement mis ») : le même
            écart au-dessus et au-dessous, 10 px du bord de la colonne, le titre à 8 px du premier curseur. */}
        <div className={SOUS_CARTE}>
          <p className="m-0 mb-1 font-titre text-[17px] font-medium leading-6 text-encre"><span className="k-sim-etiquette">Champs principaux</span></p>
          {horsCredit(acquisitionMainItems).map((it) => (
            <SimSlider
              key={it.key}
              label={it.label}
              value={values[it.key] ?? 0}
              onChange={(v) => onChange(it.key, v)}
              min={it.min}
              max={it.max}
              step={it.step}
              unit={it.unit}
              disabled={it.disabled}
            />
          ))}
        </div>

        {/* Champs revente - affichés uniquement sur l'onglet revente, sous les champs principaux */}
        <AnimatePresence initial={false}>
          {isRevente && (
            <motion.div
              key="revente-fields"
              initial={{ opacity: 0, height: 0, y: -8 }}
              animate={{ opacity: 1, height: "auto", y: 0 }}
              exit={{ opacity: 0, height: 0, y: -8 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <div className={SOUS_CARTE}>
                <p className="m-0 mb-1 font-titre text-[17px] font-medium leading-6 text-encre"><span className="k-sim-etiquette">Champs revente</span></p>
                {reventeMainItems.map((it) => (
                  <SimSlider
                    key={it.key}
                    label={it.label}
                    value={values[it.key] ?? 0}
                    onChange={(v) => onChange(it.key, v)}
                    min={it.min}
                    max={it.max}
                    step={it.step}
                    unit={it.unit}
                    disabled={it.disabled}
                  />
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Chaque section dans sa carte, de la largeur des champs principaux, les cartes empilées (5 déc. 2026, Jules :
            « Acquisition, etc., la même largeur que Champs principaux ; ouverte, c'est une carte ; des cartes empilées »). */}
        {groups.map((g) => (
          <div key={g.title} data-carte-section={g.title} className={CARTE_SECTION}>
            <SectionHeader title={g.title} open={isOpen(g.title)} onToggle={() => toggleSection(g.title)} />
            {/* Une section s'ouvre et se ferme en douceur : la hauteur glisse, le contenu apparaît en fondu (19 oct. 2026, Jules). */}
            <Depliant ouvert={isOpen(g.title)}>
            <div className="px-3.5 pb-2">
            {horsCredit(g.items).map((it) => (
              <SimSlider
                key={it.key}
                label={it.label}
                value={values[it.key] ?? 0}
                onChange={(v) => onChange(it.key, v)}
                min={it.min}
                max={it.max}
                step={it.step}
                unit={it.unit}
                disabled={it.disabled}
                alerte={alertes[it.key] || null}
              />
            ))}
            {g.title === "LOCATION" && (
              <div className="mt-1 space-y-0">
                <ToggleRow label="Loyer soumis TVA" checked={advanced.loyerSoumisTVA} onChange={advanced.setLoyerSoumisTVA} />
                <ToggleRow label="Charges refacturables" checked={advanced.chargesCoproRefacturables} onChange={advanced.setChargesCoproRefacturables} />
                <ToggleRow label="Taxe foncière refact." checked={advanced.taxeFonciereRefacturable} onChange={advanced.setTaxeFonciereRefacturable} />
                <ToggleRow label="Revalorisation" checked={advanced.revalorisationActive} onChange={advanced.setRevalorisationActive} />
                <Depliant ouvert={!!advanced.revalorisationActive}>
                  <SimSlider label="Année revalorisation" value={advanced.anneeRevalorisation || 1} onChange={advanced.setAnneeRevalorisation} min={1} max={25} step={1} unit="" />
                  <SimSlider label="Loyer revalorisé" value={advanced.loyerRevalorise} onChange={advanced.setLoyerRevalorise} min={0} max={200000} step={1000} unit=" €" />
                </Depliant>
              </div>
            )}
            {g.title === "FINANCEMENT" && (
              <div className="mt-1 space-y-0">
                <ToggleRow label="Achat comptant" checked={advanced.sansCredit} onChange={advanced.setSansCredit} />
                {advanced.sansCredit ? (
                  <p className="mt-1 mb-2 text-[11px] leading-[1.5] text-brume">
                    Le client finance tout : pas d&apos;emprunt, pas de mensualité, pas d&apos;assurance.
                    L&apos;apport vaut le prix de revient.
                  </p>
                ) : (
                  <>
                    <ToggleRow label="Prêt in fine" checked={advanced.pretInFine} onChange={advanced.setPretInFine} />
                    <ToggleRow label="Renégociation" checked={advanced.renegociationActive} onChange={advanced.setRenegociationActive} />
                    <Depliant ouvert={!!advanced.renegociationActive}>
                      <SimSlider label="Année renégociation" value={advanced.anneeRenegociation} onChange={advanced.setAnneeRenegociation} min={1} max={values.dureeCredit || 20} step={1} unit="" />
                      <SimSlider label="Nouveau taux" value={advanced.nouveauTauxRenegociation} onChange={advanced.setNouveauTauxRenegociation} min={0} max={10} step={0.1} unit="%" />
                      <SimSlider label="IRA (mois)" value={advanced.iraRenegociation} onChange={advanced.setIraRenegociation} min={0} max={12} step={1} unit="" />
                    </Depliant>
                  </>
                )}
              </div>
            )}
            {g.title === "LOCATION" && values.loyerInitialHTHC > 0 && values.surface > 0 && (
              <p className="-mt-0.5 text-[12px] text-brume">{Math.round(values.loyerInitialHTHC / values.surface)} €/m²/an</p>
            )}
            </div>
            </Depliant>
          </div>
        ))}
      </div>
    </div>
  );
}