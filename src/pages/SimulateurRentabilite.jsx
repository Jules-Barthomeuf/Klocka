import React, { useState, useMemo, useEffect } from "react";
import { RENDEZ_VOUS_URL, PARCOURS_RENDEZ_VOUS_URL } from "@/lib/rendezVous";
import { Button } from "@/components/ui/button";
import { ArrowRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { createPortal } from "react-dom";
import RechercheDossiers from "@/components/socle/RechercheDossiers";
import { BoutonMicro, BoutonNotes } from "@/components/socle/BoutonsEnTete";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import MenuProfil from "@/components/MenuProfil";
import { base44 } from "@/api/base44Client";
import { useQuery } from "@tanstack/react-query";
import { useUser } from "@/components/providers/UserProvider";
import { TitrePage } from "@/components/mandataire/elements";
import { vueDe } from "@/lib/vue";
import { NeonButton } from "@/components/ui/neon-button";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";

import SimControlRail from "../components/simulator/layout/SimControlRail";
import SimParametresAvances from "../components/simulator/layout/SimParametresAvances";
import SimulateurCadre from "../components/simulator/layout/SimulateurCadre";
import { lignesHypotheses } from "@/lib/simulateur-analyses";
import { DEFAUTS_SIMULATEUR } from "@/lib/simulateur-defauts";
import { contexteDuProjet } from "@/lib/contexte-ia-simulateur";
import { calculerTVADeductible } from "../components/simulator";

import { travauxDuProjet, travauxParDefaut } from "@/components/simulator/CalculFinancier";
import { useApportSuitPrixRevient, PART_APPORT_PAR_DEFAUT } from "@/lib/apport-suit-prix-revient";
function PMT(rate, nper, pv) {
  if (rate === 0) return -pv / nper;
  const pvif = Math.pow(1 + rate, nper);
  return -(rate * pv * pvif) / (pvif - 1);
}


export default function SimulateurRentabilite() {
  const navigate = useNavigate();
  const user = useUser();
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [activeTab, setActiveTab] = useState("graphiques");
  const [scenarioNegoPct, setScenarioNegoPct] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  // Le chat IA ne s'ouvre plus à l'arrivée (13 déc. 2026, Jules : « tout le monde le ferme ») : le client reçoit une
  // invitation à tester une hypothèse après un temps sur les chiffres (InvitationIA) ; l'équipe et les mandataires, non.
  const estClient = !!user && !["admin", "mandataire"].includes(vueDe(user));
  // L'avatar dans la ligne d'en-tête, comme Dossiers (maquette du 4 déc. 2026) : celui du coin se cache le temps de la page.
  useEffect(() => {
    if (!["admin", "mandataire"].includes(vueDe(user))) return undefined;
    document.documentElement.classList.add("k-avatar-page");
    return () => document.documentElement.classList.remove("k-avatar-page");
  }, [user]);

  const { data: projects = [] } = useQuery({
    queryKey: ['projects', user?.email, user?.compte_maitre_email],
    queryFn: async () => {
      if (!user) return [];
      const emailToCheck = user.est_compte_shadow && user.compte_maitre_email ? user.compte_maitre_email : user.email;
      const allProjects = await base44.entities.Project.list();
      return allProjects.filter((p) =>
        p.client_email === emailToCheck ||
        (p.client_emails && p.client_emails.includes(emailToCheck)) ||
        p.client_email === user.email ||
        (p.client_emails && p.client_emails.includes(user.email))
      );
    },
    enabled: !!user && user.role !== "admin",
    initialData: []
  });

  const { data: allProjects = [] } = useQuery({
    queryKey: ['all-projects'],
    queryFn: () => base44.entities.Project.list(),
    enabled: !!user && user.role === "admin",
    initialData: []
  });

  const availableProjects = user?.role === "admin" ? allProjects : projects;
  const selectedProject = availableProjects.find((p) => p.id === selectedProjectId);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const projectIdFromUrl = urlParams.get('projectId');
    if (projectIdFromUrl && availableProjects.length > 0) {
      const projectExists = availableProjects.find((p) => p.id === projectIdFromUrl);
      if (projectExists) { setSelectedProjectId(projectIdFromUrl); return; }
    }
    if (availableProjects.length > 0 && !selectedProjectId && !projectIdFromUrl) {
      setSelectedProjectId(availableProjects[0].id);
    }
  }, [availableProjects, window.location.search]);

  const [surface, setSurface] = useState(34);
  const [loyerInitialHTHC, setLoyerInitialHTHC] = useState(27840);
  const [loyerSoumisTVA, setLoyerSoumisTVA] = useState(false);
  const [tauxTVA, setTauxTVA] = useState(20);
  const [chargesCoproRefacturables, setChargesCoproRefacturables] = useState(true);
  const [chargesCopropriete, setChargesCopropriete] = useState(0);
  const [taxeFonciereRefacturable, setTaxeFonciereRefacturable] = useState(true);
  const [taxeFonciere, setTaxeFonciere] = useState(0);
  const [etage, setEtage] = useState(0);
  const [typeDetention, setTypeDetention] = useState("Copropriété");
  const [loyerRevalorise, setLoyerRevalorise] = useState(0);
  const [anneeRevalorisation, setAnneeRevalorisation] = useState(null);
  const [revalorisationActive, setRevalorisationActive] = useState(false);
  const [gestionLocative, setGestionLocative] = useState(0);
  const [comptabilite, setComptabilite] = useState(600);
  const [chargesDiverses, setChargesDiverses] = useState(0);
  const [assurancePNE, setAssurancePNE] = useState(400);
  const [fraisDossierBancaire, setFraisDossierBancaire] = useState(1000);
  const [fraisCourtage, setFraisCourtage] = useState(0);
  const [coutCreationSociete, setCoutCreationSociete] = useState(1000);
  const [vacancesLocatives, setVacancesLocatives] = useState(Array(25).fill(0));
  const [travauxBailleur, setTravauxBailleur] = useState(travauxParDefaut);
  const [prixBienFAI, setPrixBienFAI] = useState(327000);
  const [prixBienNegocie, setPrixBienNegocie] = useState(327000);
  const [tauxCommissionAgent, setTauxCommissionAgent] = useState(5);
  const [commissionAgentType, setCommissionAgentType] = useState("pourcentage");
  const [commissionAgentInclusFAI, setCommissionAgentInclusFAI] = useState(true);
  const [tauxDroitsEnregistrement, setTauxDroitsEnregistrement] = useState(8);
  const [tauxFeesKlocka, setTauxFeesKlocka] = useState(8);
  const [feesKlockaType, setFeesKlockaType] = useState("pourcentage");
  const [tauxIncentiveKlocka, setTauxIncentiveKlocka] = useState(20);
  const [apport, setApport] = useState(70000);
  const [dureeCredit, setDureeCredit] = useState(20);
  const [tauxInteret, setTauxInteret] = useState(3.9);
  const [tauxAssuranceCredit, setTauxAssuranceCredit] = useState(0.25);
  const [pretInFine, setPretInFine] = useState(false);
  // Achat comptant : le client finance tout, sans emprunt.
  const [sansCredit, setSansCredit] = useState(false);
  const [renegociationActive, setRenegociationActive] = useState(false);
  const [anneeRenegociation, setAnneeRenegociation] = useState(10);
  const [nouveauTauxRenegociation, setNouveauTauxRenegociation] = useState(2.5);
  const [iraRenegociation, setIraRenegociation] = useState(0);
  const [indexation, setIndexation] = useState(2);
  const [anneeRevente, setAnneeRevente] = useState(20);
  const [tauxCommissionAgentRevente, setTauxCommissionAgentRevente] = useState(5);
  const [rendementBrutAcheteur, setRendementBrutAcheteur] = useState(6.5);

  useEffect(() => {
    if (selectedProject) {
      // Sans prix FAI enregistré, le prix négocié (ou le prix d'acquisition) en
      // tient lieu : un FAI fictif de 327 000 € faussait droits et incentive.
      setPrixBienFAI(selectedProject.sim_prix_bien_fai || selectedProject.sim_prix_bien_negocie || selectedProject.prix_acquisition || 327000);
      setSurface(selectedProject.sim_surface || 34);
      setPrixBienNegocie(selectedProject.sim_prix_bien_negocie || selectedProject.sim_prix_bien_fai || selectedProject.prix_acquisition || 327000);
      setLoyerInitialHTHC(selectedProject.sim_loyer_initial_ht || 27840);
      setIndexation(selectedProject.sim_indexation_loyers || 2);
      setLoyerSoumisTVA(selectedProject.sim_loyer_soumis_tva || false);
      setChargesCopropriete(selectedProject.sim_charges_copropriete || 0);
      setChargesCoproRefacturables(selectedProject.sim_charges_refacturable !== false);
      setTaxeFonciere(selectedProject.sim_taxe_fonciere || 0);
      setTaxeFonciereRefacturable(selectedProject.sim_taxe_refacturable !== false);
      setTauxTVA(selectedProject.sim_taux_tva || 20);
      setEtage(selectedProject.sim_etage || 0);
      setTypeDetention(selectedProject.sim_type_detention || "Copropriété");
      if (selectedProject.sim_annee_revalorisation && selectedProject.sim_annee_revalorisation > 0) {
        setRevalorisationActive(true);
        setAnneeRevalorisation(selectedProject.sim_annee_revalorisation);
        setLoyerRevalorise(selectedProject.sim_loyer_revalorise || 0);
      } else { setRevalorisationActive(false); setAnneeRevalorisation(null); setLoyerRevalorise(0); }
      // Un apport enregistré donne sa part du prix de revient ; sans lui, la part vaut 15 %.
      if (selectedProject.sim_apport) { setApport(selectedProject.sim_apport); suiviApport.reprendre(); }
      else suiviApport.imposerPart(PART_APPORT_PAR_DEFAUT);
      setDureeCredit(selectedProject.sim_duree_credit || 20);
      setTauxInteret(selectedProject.sim_taux_interet || 3.9);
      setTauxAssuranceCredit(selectedProject.sim_taux_assurance || 0.25);
      if (selectedProject.sim_annee_renegociation && selectedProject.sim_annee_renegociation > 0) {
        setRenegociationActive(true);
        setAnneeRenegociation(selectedProject.sim_annee_renegociation);
        setNouveauTauxRenegociation(selectedProject.sim_taux_renegocie || 2.5);
        setIraRenegociation(selectedProject.sim_ira_mois || 0);
      } else { setRenegociationActive(false); }
      setPretInFine(selectedProject.sim_pret_in_fine ?? false);
      setSansCredit(!!selectedProject.sim_sans_credit);
      setVacancesLocatives(Array.isArray(selectedProject.sim_vacances_locatives) ? selectedProject.sim_vacances_locatives : Array(25).fill(0));
      setCoutCreationSociete(selectedProject.sim_cout_creation_societe || 1000);
      setFraisDossierBancaire(selectedProject.sim_frais_dossier_bancaire || 1000);
      setFraisCourtage(selectedProject.sim_frais_courtage || 0);
      setComptabilite(selectedProject.sim_comptabilite || 600);
      setAssurancePNE(selectedProject.sim_assurance_pne || 400);
      setGestionLocative(selectedProject.sim_gestion_locative || 0);
      setChargesDiverses(selectedProject.sim_charges_diverses || 0);
      const newTravaux = Array(25).fill(0);
      for (const { annee, montant } of travauxDuProjet(selectedProject)) if (annee && montant && annee <= 25) newTravaux[annee - 1] = montant;
      setTravauxBailleur(newTravaux);
      setAnneeRevente(selectedProject.sim_annee_revente || 20);
      setTauxCommissionAgentRevente(selectedProject.sim_commission_agent_revente || 5);
      setRendementBrutAcheteur(selectedProject.sim_rendement_capital || 6.5);
      setTauxCommissionAgent(selectedProject.sim_commission_agent !== undefined ? selectedProject.sim_commission_agent : 5);
      setCommissionAgentType(selectedProject.sim_commission_agent_type || "pourcentage");
      setCommissionAgentInclusFAI(selectedProject.sim_commission_agent_inclus_fai ?? true);
      setTauxDroitsEnregistrement(selectedProject.sim_droits_enregistrement !== undefined ? selectedProject.sim_droits_enregistrement : 8);
      setTauxFeesKlocka(selectedProject.sim_no_fees_klocka ? 0 : (selectedProject.sim_fees_klocka !== undefined ? selectedProject.sim_fees_klocka : 8));
      setFeesKlockaType(selectedProject.sim_fees_klocka_type || "pourcentage");
      setTauxIncentiveKlocka(selectedProject.sim_no_fees_klocka ? 0 : (selectedProject.sim_incentive_klocka !== undefined ? selectedProject.sim_incentive_klocka : 20));
    }
  }, [selectedProject]);

  const negoActive = activeTab === "scenarios" && scenarioNegoPct > 0;
  const prixBienNegocieEffectif = negoActive ? Math.round(prixBienNegocie * (1 - scenarioNegoPct / 100)) : prixBienNegocie;

  const calculs = useMemo(() => {
    const prixBienNegocie = prixBienNegocieEffectif;
    const loyerParM2 = surface > 0 ? Math.round(loyerInitialHTHC / surface) : 0;
    const loyerRevaloriseParM2 = loyerRevalorise > 0 && surface > 0 ? Math.round(loyerRevalorise / surface) : 0;
    const isCAActive = selectedProject?.sim_commission_agent_active || false;
    const honorairesCA = isCAActive ? (commissionAgentType === "fixe" ? tauxCommissionAgent : prixBienNegocie * (tauxCommissionAgent / 100)) : 0;
    const prixHorsDroits = commissionAgentInclusFAI ? (prixBienNegocie - honorairesCA) : prixBienNegocie;
    const droitsEnregistrement = prixHorsDroits * (tauxDroitsEnregistrement / 100);
    const feesKlocka = feesKlockaType === "fixe" ? tauxFeesKlocka : prixBienNegocie * (tauxFeesKlocka / 100);
    const incentiveKlocka = Math.max(0, (prixBienFAI > 0 ? prixBienFAI : prixBienNegocie) - prixBienNegocie) * (tauxIncentiveKlocka / 100);
    const totalFraisKlocka = feesKlocka + incentiveKlocka;
    const fraisDivers = fraisDossierBancaire + coutCreationSociete + fraisCourtage;
    const travauxAnnee0 = travauxBailleur[0] || 0;
    const prixRevient = prixBienNegocie + droitsEnregistrement + totalFraisKlocka + fraisDivers + travauxAnnee0 + (commissionAgentInclusFAI ? 0 : honorairesCA);
    // Achat comptant : le client pose tout, il n'y a pas d'emprunt.
    const apportEffectif = sansCredit ? prixRevient : apport;
    const montantEmprunt = sansCredit ? 0 : prixRevient - apportEffectif;
    const pourcentageEmprunt = prixRevient > 0 ? Math.round(montantEmprunt / prixRevient * 100) : 0;
    const pourcentageApport = prixRevient > 0 ? Math.round(apportEffectif / prixRevient * 100) : 0;
    const totalFinancement = apportEffectif + montantEmprunt;
    const amortissementAnnuel = prixHorsDroits * 0.8 / 25;

    const tableauAnnuel = [];
    let currentCapitalRestantDu = montantEmprunt;
    let currentTauxInteret = tauxInteret;
    let currentDureeCreditRestanteMois = dureeCredit * 12;
    const echeanceMensuelleInFine = montantEmprunt > 0 ? montantEmprunt * (tauxInteret / 100 / 12) : 0;
    let currentEcheanceMensuelle = pretInFine ? echeanceMensuelleInFine : (montantEmprunt > 0 ? Math.abs(PMT(tauxInteret / 100 / 12, dureeCredit * 12, montantEmprunt)) : 0);
    let capitalRembourseCumule = 0;
    let loyerAnnuelBrutHTPrevious = loyerInitialHTHC;

    for (let annee = 0; annee <= 25; annee++) {
      let loyerBrutAnnuel = 0;
      if (annee === 0) loyerBrutAnnuel = 0;
      else if (annee === 1) loyerBrutAnnuel = loyerInitialHTHC;
      else loyerBrutAnnuel = loyerAnnuelBrutHTPrevious * (1 + indexation / 100);
      if (revalorisationActive && anneeRevalorisation !== null && annee === anneeRevalorisation && loyerRevalorise > 0) loyerBrutAnnuel = loyerRevalorise;
      loyerAnnuelBrutHTPrevious = loyerBrutAnnuel;

      const nbMoisVacance = annee > 0 && annee <= 25 ? vacancesLocatives[annee - 1] || 0 : 0;
      const coutVacance = -(loyerBrutAnnuel / 12) * nbMoisVacance;
      const chargesCoproNonRefact = !chargesCoproRefacturables && annee >= 1 ? -chargesCopropriete : 0;
      const taxeFonciereNonRefact = !taxeFonciereRefacturable && annee >= 1 ? -taxeFonciere : 0;
      const loyersNetsCashFlow = loyerBrutAnnuel + coutVacance + chargesCoproNonRefact + taxeFonciereNonRefact;
      const rendementLocatifNet = prixRevient > 0 ? loyersNetsCashFlow / prixRevient * 100 : 0;

      let interetsAnnuels = 0, capitalRembourseAnnuel = 0, assuranceCreditAnnuel = 0, iraAnnuel = 0, echeanceAnnuelleTotal = 0;
      if (annee > 0 && currentCapitalRestantDu > 0 && currentDureeCreditRestanteMois > 0) {
        if (pretInFine) {
          const tauxMensuel = currentTauxInteret / 100 / 12;
          const moisACalculer = Math.min(12, currentDureeCreditRestanteMois);
          for (let mois = 0; mois < moisACalculer; mois++) { interetsAnnuels += currentCapitalRestantDu * tauxMensuel; currentDureeCreditRestanteMois--; }
          if (annee === dureeCredit) { capitalRembourseAnnuel = montantEmprunt; currentCapitalRestantDu = 0; }
          echeanceAnnuelleTotal = interetsAnnuels + capitalRembourseAnnuel;
        } else if (renegociationActive && annee === anneeRenegociation) {
          const tauxMensuelAvant = tauxInteret / 100 / 12;
          let capitalTemp = currentCapitalRestantDu;
          for (let mois = 0; mois < 12; mois++) {
            if (capitalTemp <= 0) break;
            const interetMois = capitalTemp * tauxMensuelAvant;
            interetsAnnuels += interetMois;
            const capitalMois = currentEcheanceMensuelle - interetMois;
            capitalRembourseAnnuel += capitalMois;
            capitalTemp -= capitalMois;
          }
          iraAnnuel = interetsAnnuels * iraRenegociation / 12;
          currentCapitalRestantDu = Math.max(0, currentCapitalRestantDu - capitalRembourseAnnuel);
          currentTauxInteret = nouveauTauxRenegociation;
          currentDureeCreditRestanteMois = Math.max(0, (dureeCredit - annee) * 12);
          const newTauxMensuel = currentTauxInteret / 100 / 12;
          if (currentDureeCreditRestanteMois > 0 && currentCapitalRestantDu > 0) currentEcheanceMensuelle = Math.abs(PMT(newTauxMensuel, currentDureeCreditRestanteMois, currentCapitalRestantDu));
          echeanceAnnuelleTotal = interetsAnnuels + capitalRembourseAnnuel;
        } else {
          const tauxMensuel = currentTauxInteret / 100 / 12;
          const moisACalculer = Math.min(12, currentDureeCreditRestanteMois);
          let capitalTemp = currentCapitalRestantDu;
          for (let mois = 0; mois < moisACalculer; mois++) {
            if (capitalTemp <= 0) break;
            const interetMois = capitalTemp * tauxMensuel;
            interetsAnnuels += interetMois;
            const capitalMois = currentEcheanceMensuelle - interetMois;
            capitalRembourseAnnuel += capitalMois;
            capitalTemp -= capitalMois;
            currentDureeCreditRestanteMois--;
          }
          currentCapitalRestantDu = Math.max(0, currentCapitalRestantDu - capitalRembourseAnnuel);
          echeanceAnnuelleTotal = interetsAnnuels + capitalRembourseAnnuel;
        }
        assuranceCreditAnnuel = annee >= 1 && annee <= dureeCredit ? -(montantEmprunt * (tauxAssuranceCredit / 100)) : 0;
      }

      const creditBancaireCashFlow = -(echeanceAnnuelleTotal + Math.abs(assuranceCreditAnnuel) + iraAnnuel);
      const basePourGestion = loyerBrutAnnuel + coutVacance;
      const baseGestion = basePourGestion - (chargesCoproRefacturables ? chargesCopropriete : 0) - (taxeFonciereRefacturable ? taxeFonciere : 0);
      const gestionLocativeCost = annee >= 1 ? -(baseGestion * (gestionLocative / 100)) : 0;
      const comptabiliteCost = annee >= 1 ? -comptabilite : 0;
      const assurancePNECost = annee >= 1 ? -assurancePNE : 0;
      const chargesDiversesCost = annee >= 1 ? -chargesDiverses : 0;
      const travauxBailleurCost = annee > 0 && annee <= 25 ? -(travauxBailleur[annee - 1] || 0) : 0;
      const totalOperatingChargesCashFlow = gestionLocativeCost + comptabiliteCost + assurancePNECost + chargesDiversesCost + travauxBailleurCost;
      const chargesAcquisitionCashFlow = annee === 0 ? -(droitsEnregistrement + totalFraisKlocka + fraisDivers + travauxAnnee0) : 0;
      const amortissementDeductible = annee >= 1 ? amortissementAnnuel : 0;

      tableauAnnuel.push({
        annee, loyerBrutAnnuel, nbMoisVacance, coutVacance, chargesCopro: chargesCoproNonRefact,
        taxeFonciere: taxeFonciereNonRefact, loyersNets: loyersNetsCashFlow,
        rendementLocatifNet: rendementLocatifNet.toFixed(2), interetsAnnuels: -interetsAnnuels,
        capitalRembourse: -capitalRembourseAnnuel, echeanceAnnuelle: echeanceAnnuelleTotal,
        capitalRestantDu: currentCapitalRestantDu, ira: -iraAnnuel, assuranceCredit: assuranceCreditAnnuel,
        gestionLocativeCost, comptabiliteCost, assurancePNECost, chargesDiversesCost, travauxBailleurCost,
        chargesAcquisitionCashFlow, totalCharges: totalOperatingChargesCashFlow + chargesAcquisitionCashFlow,
        amortissement: -amortissementDeductible, amortissementDeductible, beneficeImposable: 0, impot: 0,
        tvaCollectee: 0, tvaDeductible: 0, creditTVA: 0, tresorerieTVACashFlow: 0,
        cashFlowAnnuel: 0, cashFlowMensuel: 0, capitalRembourseCumule: 0, patrimoineNet: 0, gainNetCumule: 0,
        creditBancaireCashFlow, totalCreditBancaire: echeanceAnnuelleTotal + Math.abs(assuranceCreditAnnuel) + iraAnnuel, iraAnnuel
      });

      let beneficeImposable = 0;
      if (annee >= 1) {
        const loyersNets = loyersNetsCashFlow;
        const chargesExploitationCourantes = gestionLocativeCost + comptabiliteCost + assurancePNECost + chargesDiversesCost + travauxBailleurCost;
        const fraisAcquisitionDeduitsAnnee1 = droitsEnregistrement + totalFraisKlocka + fraisDivers + travauxAnnee0;
        if (annee === 1) {
          beneficeImposable = loyersNets - amortissementDeductible - interetsAnnuels + chargesExploitationCourantes - fraisAcquisitionDeduitsAnnee1;
        } else {
          let base = loyersNetsCashFlow - amortissementDeductible - interetsAnnuels + gestionLocativeCost + comptabiliteCost + assurancePNECost + chargesDiversesCost + travauxBailleurCost;
          const deficitPrecedent = tableauAnnuel[annee - 1].beneficeImposable;
          if (deficitPrecedent < 0) base += deficitPrecedent;
          beneficeImposable = base;
        }
        beneficeImposable = Math.round(beneficeImposable);
      }

      let impotAnnuel = 0;
      if (annee >= 1 && beneficeImposable > 0) {
        impotAnnuel = beneficeImposable <= 42500 ? -(beneficeImposable * 0.15) : -(42500 * 0.15 + (beneficeImposable - 42500) * 0.25);
      }

      let tvaCollecteeAnnuel = 0, tvaDeductibleTotalAnnuel = 0, tvaNetCashFlowAnnuel = 0, creditTVAAnnuel = 0;
      if (loyerSoumisTVA && annee >= 1) {
        tvaCollecteeAnnuel = Math.round(loyerBrutAnnuel * (tauxTVA / 100));
        const honCA = (selectedProject?.sim_commission_agent_active && honorairesCA > 0) ? honorairesCA : 0;
        tvaDeductibleTotalAnnuel = calculerTVADeductible({ annee, totalFraisKlocka, tauxTVA, gestionLocativeCost, comptabiliteCost, assurancePNECost, chargesDiversesCost, travauxBailleurCost, honorairesChargeAcquereur: honCA });
        creditTVAAnnuel = Math.max(0, tvaDeductibleTotalAnnuel - tvaCollecteeAnnuel);
        const creditTVAPrecedent = annee > 1 ? tableauAnnuel[annee - 1]?.creditTVA || 0 : 0;
        tvaNetCashFlowAnnuel = tvaCollecteeAnnuel > tvaDeductibleTotalAnnuel ? tvaDeductibleTotalAnnuel + creditTVAPrecedent : tvaCollecteeAnnuel + creditTVAPrecedent;
      }

      const row = tableauAnnuel[tableauAnnuel.length - 1];
      row.tvaCollectee = Math.round(tvaCollecteeAnnuel);
      row.tvaDeductible = Math.round(tvaDeductibleTotalAnnuel);
      row.creditTVA = Math.round(creditTVAAnnuel);
      row.tresorerieTVACashFlow = Math.round(tvaNetCashFlowAnnuel);

      const cashFlowAnnuel = loyersNetsCashFlow + creditBancaireCashFlow + totalOperatingChargesCashFlow + tvaNetCashFlowAnnuel + impotAnnuel;
      const cashFlowMensuel = cashFlowAnnuel / 12;
      capitalRembourseCumule += capitalRembourseAnnuel;
      const prixVenteFAITemp = rendementBrutAcheteur > 0 ? loyerBrutAnnuel / (rendementBrutAcheteur / 100) : 0;
      const commissionAgentReventeTemp = prixVenteFAITemp * (tauxCommissionAgentRevente / 100);
      const prixVenteNetTemp = prixVenteFAITemp - commissionAgentReventeTemp;
      const patrimoineNet = prixVenteNetTemp - currentCapitalRestantDu;
      const cashFlowCumuleJusquAnneePrecedente = tableauAnnuel.slice(0, -1).reduce((s, r) => s + r.cashFlowAnnuel, 0);
      const cashFlowCumuleForYear = cashFlowCumuleJusquAnneePrecedente + cashFlowAnnuel;
      const gainNetCumule = cashFlowCumuleForYear + patrimoineNet;
      row.beneficeImposable = beneficeImposable;
      row.impot = Math.round(impotAnnuel);
      row.cashFlowAnnuel = cashFlowAnnuel;
      row.cashFlowMensuel = cashFlowMensuel;
      row.capitalRembourseCumule = capitalRembourseCumule;
      row.patrimoineNet = patrimoineNet;
      row.gainNetCumule = gainNetCumule;
    }

    const loyerHTRevente = tableauAnnuel[anneeRevente]?.loyersNets || 0;
    const loyerHTParM2Revente = surface > 0 ? Math.round(loyerHTRevente / surface) : 0;
    const amortissementsCumules = tableauAnnuel.slice(1, anneeRevente + 1).reduce((sum, row) => sum + (row.amortissementDeductible || 0), 0);
    const valeurNetComptable = prixHorsDroits * 0.8 - amortissementsCumules;
    const vncParM2 = surface > 0 ? Math.round(valeurNetComptable / surface) : 0;
    const prixVenteFAI = rendementBrutAcheteur > 0 ? Math.round(loyerHTRevente / (rendementBrutAcheteur / 100)) : 0;
    const commissionAgentRevente = prixVenteFAI * (tauxCommissionAgentRevente / 100);
    const prixVenteNet = prixVenteFAI - commissionAgentRevente;
    const prixNetParM2 = surface > 0 ? Math.round(prixVenteNet / surface) : 0;
    const rendementNetAcheteur = prixVenteFAI > 0 ? loyerHTRevente / prixVenteFAI / 1.075 * 100 : 0;
    const filteredRendements = tableauAnnuel.slice(1, anneeRevente + 1).filter((row) => !isNaN(parseFloat(row.rendementLocatifNet)));
    const rendementLocatifGlobalNet = filteredRendements.length > 0 ? filteredRendements.reduce((sum, row) => sum + parseFloat(row.rendementLocatifNet), 0) / filteredRendements.length : 0;
    const rendementEnCapital = prixRevient > 0 && anneeRevente > 0 ? (prixVenteNet - prixRevient) / prixRevient / anneeRevente * 100 : 0;
    const loyerAnnuelMoyen = tableauAnnuel.slice(1, anneeRevente + 1).reduce((sum, row) => sum + row.loyerBrutAnnuel, 0) / anneeRevente;
    const loyerNetMoyen = tableauAnnuel.slice(1, anneeRevente + 1).reduce((sum, row) => sum + row.loyersNets, 0) / anneeRevente;
    const capitalRembourseAnnuelMoyen = tableauAnnuel.slice(1, anneeRevente + 1).reduce((sum, row) => sum + Math.abs(row.capitalRembourse), 0) / anneeRevente;
    const cashFlowCumule = tableauAnnuel.slice(0, anneeRevente + 1).reduce((sum, row) => sum + row.cashFlowAnnuel, 0);
    const cashFlowMoyenAn = anneeRevente > 0 ? cashFlowCumule / anneeRevente : 0;
    const cashFlowMoyenMois = cashFlowMoyenAn / 12;
    const margeBruteRevente = prixVenteNet - prixRevient;
    const pourcentageMargeBrute = prixRevient > 0 ? margeBruteRevente / prixRevient * 100 : 0;
    const capitalARemboursserRevente = tableauAnnuel[anneeRevente]?.capitalRestantDu || 0;
    const creationRichesseBrute = cashFlowCumule + prixVenteNet - apportEffectif - capitalARemboursserRevente;
    const plusValue = prixVenteNet - valeurNetComptable;
    let impotPlusValue = 0;
    if (plusValue > 0) impotPlusValue = Math.min(plusValue, 42500) * 0.15 + Math.max(plusValue - 42500, 0) * 0.25;
    const multipleNetFondsPropres = apportEffectif > 0 ? creationRichesseBrute / apportEffectif : 0;
    const triBrut = apportEffectif > 0 && anneeRevente > 0 ? (Math.pow(1 + creationRichesseBrute / apportEffectif, 1 / anneeRevente) - 1) * 100 : 0;
    // Récupération de l'apport : cumul annuel de (capital remboursé + cash-flow).
    // On repère l'année où ce cumul dépasse l'apport initial.
    let anneeRecuperationApport = null, cumulRecuperationApport = 0, anneeDoubleApport = null;
    for (let i = 1; i <= tableauAnnuel.length - 1; i++) {
      const r = tableauAnnuel[i];
      cumulRecuperationApport += Math.abs(r.capitalRembourse) + r.cashFlowAnnuel;
      if (anneeRecuperationApport === null && apportEffectif > 0 && cumulRecuperationApport >= apportEffectif) anneeRecuperationApport = i;
      if (anneeDoubleApport === null && apportEffectif > 0 && cumulRecuperationApport >= apportEffectif * 2) anneeDoubleApport = i;
    }

    return {
      loyerParM2, loyerRevaloriseParM2,
      honorairesChargeAcquereur: Math.round(honorairesCA), prixHorsDroits: Math.round(prixHorsDroits),
      droitsEnregistrement: Math.round(droitsEnregistrement), feesKlocka: Math.round(feesKlocka),
      incentiveKlocka: Math.round(incentiveKlocka), totalFraisKlocka: Math.round(totalFraisKlocka),
      fraisDivers: Math.round(fraisDivers), prixRevient: Math.round(prixRevient), montantEmprunt: Math.round(montantEmprunt),
      pourcentageEmprunt, pourcentageApport, totalFinancement: Math.round(totalFinancement),
      echeanceMensuelle: Math.round(currentEcheanceMensuelle), tableauAnnuel,
      revente: { loyerHTRevente: Math.round(loyerHTRevente), loyerHTParM2Revente, valeurNetComptable: Math.round(valeurNetComptable), vncParM2, prixVenteFAI: Math.round(prixVenteFAI), commissionAgentRevente: Math.round(commissionAgentRevente), prixVenteNet: Math.round(prixVenteNet), prixNetParM2, rendementNetAcheteur: rendementNetAcheteur.toFixed(1) },
      indicateurs: { nbAnnees: anneeRevente, rendementLocatifGlobalNet: rendementLocatifGlobalNet.toFixed(1), rendementEnCapital: rendementEnCapital.toFixed(1), triBrut: triBrut.toFixed(2), loyerAnnuelMoyen: Math.round(loyerAnnuelMoyen), capitalRembourseAnnuelMoyen: Math.round(capitalRembourseAnnuelMoyen), cashFlowCumule: Math.round(cashFlowCumule), cashFlowMoyenAn: Math.round(cashFlowMoyenAn), cashFlowMoyenMois: Math.round(cashFlowMoyenMois), margeBruteRevente: Math.round(margeBruteRevente), pourcentageMargeBrute: pourcentageMargeBrute.toFixed(2), capitalARemboursserRevente: Math.round(capitalARemboursserRevente), creationRichesseBrute: Math.round(creationRichesseBrute), impotPlusValue: Math.round(impotPlusValue), multipleNetFondsPropres: multipleNetFondsPropres.toFixed(2), apportInitial: apport, plusValue: Math.round(plusValue), anneeRecuperationApport, anneeDoubleApport, loyerNetMoyen: Math.round(loyerNetMoyen) }
    };
  }, [surface, loyerInitialHTHC, loyerRevalorise, anneeRevalorisation, prixBienFAI, prixBienNegocieEffectif, tauxCommissionAgent, commissionAgentType, commissionAgentInclusFAI, tauxDroitsEnregistrement, tauxFeesKlocka, feesKlockaType, tauxIncentiveKlocka, fraisDossierBancaire, coutCreationSociete, fraisCourtage, apport, dureeCredit, tauxInteret, tauxAssuranceCredit, renegociationActive, anneeRenegociation, nouveauTauxRenegociation, iraRenegociation, indexation, vacancesLocatives, travauxBailleur, gestionLocative, comptabilite, assurancePNE, chargesDiverses, chargesCoproRefacturables, chargesCopropriete, taxeFonciereRefacturable, taxeFonciere, loyerSoumisTVA, tauxTVA, anneeRevente, tauxCommissionAgentRevente, rendementBrutAcheteur, revalorisationActive, pretInFine, sansCredit]);

  // L'apport garde sa part du prix de revient (3 déc. 2026, Jules : « quand on baisse le prix FAI négocié, ça fait
  // baisser le prix de revient et le montant de l'apport s'ajuste pas »). Pendant un essai de négociation, il ne bouge pas.
  const suiviApport = useApportSuitPrixRevient(negoActive ? null : calculs.prixRevient, apport, setApport, { partInitiale: PART_APPORT_PAR_DEFAUT });

  const formatCurrency = (value) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Math.round(value)).replace(/\u00A0/g, ' ');

  const handleReset = () => {
    setSelectedProjectId(null);
    setSurface(34); setLoyerInitialHTHC(27840); setLoyerSoumisTVA(false); setTauxTVA(20);
    setChargesCoproRefacturables(true); setChargesCopropriete(0); setTaxeFonciereRefacturable(true);
    setTaxeFonciere(0); setPrixBienFAI(327000); setPrixBienNegocie(327000); suiviApport.imposerPart(PART_APPORT_PAR_DEFAUT);
    setDureeCredit(20); setTauxInteret(3.9); setTauxAssuranceCredit(0.25); setIndexation(2);
    setAnneeRevente(20); setRendementBrutAcheteur(6.5); setTauxCommissionAgentRevente(5);
    setRevalorisationActive(false); setRenegociationActive(false); setPretInFine(false);
    setTravauxBailleur(travauxParDefaut()); setVacancesLocatives(Array(25).fill(0));
  };


  const userEtape = user?.etape_actuelle || 1;
  const isEtape2 = false;

  const setters = { prixBienFAI: setPrixBienFAI, surface: setSurface, prixBienNegocie: setPrixBienNegocie, loyerInitialHTHC: setLoyerInitialHTHC, indexation: setIndexation, chargesCopropriete: setChargesCopropriete, taxeFonciere: setTaxeFonciere, apport: setApport, dureeCredit: setDureeCredit, tauxInteret: setTauxInteret, tauxAssuranceCredit: setTauxAssuranceCredit, anneeRevente: setAnneeRevente, tauxCommissionAgentRevente: setTauxCommissionAgentRevente, rendementBrutAcheteur: setRendementBrutAcheteur, coutCreationSociete: setCoutCreationSociete, fraisDossierBancaire: setFraisDossierBancaire, fraisCourtage: setFraisCourtage, comptabilite: setComptabilite, assurancePNE: setAssurancePNE, gestionLocative: setGestionLocative, chargesDiverses: setChargesDiverses };
  const values = { prixBienFAI, surface, prixBienNegocie, loyerInitialHTHC, indexation, chargesCopropriete, taxeFonciere, apport, dureeCredit, tauxInteret, tauxAssuranceCredit, anneeRevente, tauxCommissionAgentRevente, rendementBrutAcheteur, coutCreationSociete, fraisDossierBancaire, fraisCourtage, comptabilite, assurancePNE, gestionLocative, chargesDiverses };
  const onChange = (key, val) => setters[key]?.(val);
  // Les paramètres tels que les lit le moteur commun (calculerTableauAnnuel) : Revente et Négociation les rejouent par année
  // et par prix (src/lib/simulateur-analyses.js, 5 déc. 2026).
  const parametresCalcul = { surface, loyerInitialHTHC, loyerSoumisTVA, tauxTVA, chargesCoproRefacturables, chargesCopropriete, taxeFonciereRefacturable, taxeFonciere, loyerRevalorise, anneeRevalorisation, revalorisationActive, gestionLocative, comptabilite, chargesDiverses, assurancePNE, fraisDossierBancaire, fraisCourtage, coutCreationSociete, vacancesLocatives, travauxBailleur, prixBienFAI, prixBienNegocie, tauxCommissionAgent, commissionAgentType, commissionAgentInclusFAI, tauxDroitsEnregistrement, tauxFeesKlocka, feesKlockaType, tauxIncentiveKlocka, apport, dureeCredit, tauxInteret, tauxAssuranceCredit, renegociationActive, anneeRenegociation, nouveauTauxRenegociation, iraRenegociation, indexation, anneeRevente, tauxCommissionAgentRevente, rendementBrutAcheteur, pretInFine, sansCredit, commissionAgentActive: selectedProject?.sim_commission_agent_active || false };
  const advanced = { loyerSoumisTVA, setLoyerSoumisTVA, chargesCoproRefacturables, setChargesCoproRefacturables, taxeFonciereRefacturable, setTaxeFonciereRefacturable, sansCredit, setSansCredit, pretInFine, setPretInFine, revalorisationActive, setRevalorisationActive, anneeRevalorisation, setAnneeRevalorisation, loyerRevalorise, setLoyerRevalorise, renegociationActive, setRenegociationActive, anneeRenegociation, setAnneeRenegociation, nouveauTauxRenegociation, setNouveauTauxRenegociation, iraRenegociation, setIraRenegociation, vacancesLocatives, setVacancesLocatives, travauxBailleur, setTravauxBailleur };

  // Le projet d'où l'on vient, s'il y en a un : la flèche de retour y mène.
  const projetDOrigine = new URLSearchParams(window.location.search).get("projectId");



  // Le rail des curseurs : à gauche sur ordinateur, en plein écran au téléphone.
  const rail = (
    <SimControlRail
      projects={availableProjects}
      selectedProjectId={selectedProjectId}
      onSelectProject={(v) => {
        if (v === "default") { handleReset(); setSelectedProjectId(null); }
        else setSelectedProjectId(v);
      }}
      values={values}
      onChange={onChange}
      calculs={calculs}
      formatCurrency={formatCurrency}
      advanced={advanced}
      activeTab={activeTab}
      sansEntete
    />
  );

  // Le titre de la carte de projet choisie, pour la pilule « Dossier » de l'en-tête.
  const nomDossier = selectedProject?.titre || "Mode par défaut";
  const vue = vueDe(user);
  const avatarDansLaPage = vue === "admin" || vue === "mandataire";

  return (
    <div className="min-h-screen relative w-full max-w-full overflow-x-hidden">

      {isEtape2 && (
        <div className="animate-in fade-in duration-200 fixed inset-0 z-50 flex items-center justify-center bg-fond/50 backdrop-blur-sm">
          <div className="max-w-md w-full bg-surface rounded-md border border-encre/[0.1] p-8 text-center mx-4">
            <h3 className="text-xl font-light text-encre mb-3">Définissez votre stratégie d'investissement</h3>
            <p className="text-encre/30 text-sm mb-6">Avant d'accéder au simulateur, prenons rendez-vous pour définir ensemble votre stratégie personnalisée.</p>
            <NeonButton onClick={() => window.open(RENDEZ_VOUS_URL, "_blank", "noopener")} variant="default" className="inline-flex items-center justify-center">
              Prendre rendez-vous <ArrowRight className="w-4 h-4 ml-2" />
            </NeonButton>
          </div>
        </div>
      )}

      {/* La page à la maquette de Jules (4 déc. 2026, Klocka-page-simulateur.html : « refais-la dans le bon style ») : l'en-tête
          comme Dossiers (titre DM Sans 30 à gauche, la pilule du dossier simulé, « Nouvelle simulation » en blanc, l'avatar
          dans la ligne) ; à 40 px dessous, le rail des réglages en carte à gauche (280 px) et, à droite, le segmented des
          vues puis les blocs, chacun titré hors de sa carte. */}
      {/* Exactement la page Simulateur d'un dossier (6 déc. 2026, Jules : « la largeur de la page ; KFC Lyon, le petit chevron,
          puis Simulateur ; le même layout, ce sont les deux mêmes pages ») : 20 px après le menu, 32 px du bord droit, l'en-tête
          de 80 px avec le fil « dossier › Simulateur », le filet vertical le long du menu. */}
      {typeof document !== "undefined" && createPortal(<span aria-hidden className="pointer-events-none fixed inset-y-0 z-30 hidden w-px bg-divider md:block" style={{ left: "var(--k-rail-largeur, 56px)" }} />, document.body)}
      <div className={`w-full pb-16 pl-5 pr-8 max-md:px-4 ${isEtape2 ? 'blur-md' : ''}`}>
        {/* De l'air en haut (13 déc. 2026, Jules : « pas de marge en haut, c'est bizarre ») : 8 px au-dessus de l'en-tête, qui
            grandit s'il passe à la ligne au lieu de déborder sur les vues (au téléphone, le bouton des notes recouvrait IA),
            et 28 px entre l'en-tête et les blocs. */}
        {/* Sur une ligne dès la tablette (17 déc. 2026, Jules : « ma photo doit être en haut à droite et ne pas cacher les boutons
            de gauche ») : la ligne passait à la ligne et la photo tombait sous le titre ; la recherche, le dossier et le titre se
            resserrent, et « Nouvelle simulation » garde son icône seule sous 1280 px. */}
        <header className="k-entete k-entree relative z-40 mt-2 flex min-h-20 flex-wrap items-center gap-2.5 max-md:mt-0 max-md:py-3 md:flex-nowrap">
          {/* Venu d'un projet (« Simulateur complet ») : la flèche y ramène, par l'historique d'abord. */}
          {projetDOrigine && (
            <button type="button" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(`${createPageUrl("ProjetDetail")}?id=${projetDOrigine}`))}
              aria-label="Revenir au projet" title="Revenir au projet" className="k-btn k-btn--verre k-btn--rond flex-none text-encre">
              <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          )}
          <h1 className="k-titre-page m-0 mr-auto flex min-w-0 items-center gap-2 text-encre">
            {/* Le nom du dossier simulé, atténué, puis le chevron et « Simulateur », au dessin du fil du dossier (WorkflowDeal). */}
            <span className="min-w-0 max-w-[30vw] truncate bg-clip-text pb-[0.08em] text-transparent" style={{ backgroundImage: "linear-gradient(180deg, rgb(var(--k-brume-rgb)) 28%, rgb(var(--k-brume-rgb) / var(--k-titre-fondu-dossier, 0.22)) 88%)" }}>{selectedProject ? nomDossier : "Simulation libre"}</span>
            <ChevronRight aria-hidden className="h-5 w-5 flex-none text-brume" strokeWidth={1.8} />
            <span className="min-w-0 truncate bg-clip-text pb-[0.08em] text-transparent" style={{ backgroundImage: "linear-gradient(180deg, rgb(var(--k-encre-rgb)) 28%, rgb(var(--k-encre-rgb) / var(--k-titre-fondu-etape, 0.3)) 88%)" }}>Simulateur</span>
          </h1>
          {/* Le choix du dossier simulé, à gauche de la recherche (6 déc. 2026, Jules : « à gauche de la barre de recherche, le
              dossier, et on peut en changer ») ; puis les gestes de l'en-tête du dossier : la recherche, le micro, Notes. Tout à
              36 px, la hauteur de la recherche du dossier (`k-entete`) ; plus d'Export complet ni de Partager (même jour, Jules). */}
          <Select value={selectedProjectId || "default"} onValueChange={(v) => { if (v === "default") { handleReset(); setSelectedProjectId(null); } else setSelectedProjectId(v); }}>
            <SelectTrigger aria-label="Choisir le dossier simulé" title="Choisir le dossier simulé"
              className="h-11 w-auto min-w-0 max-w-[280px] shrink gap-2 rounded-full border-0 bg-panel pl-4 pr-3.5 text-[14px] text-encre shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px] focus:ring-0">
              <span className="text-ardoise">Dossier</span><span className="truncate">{selectedProject ? nomDossier : "Simulation libre"}</span>
            </SelectTrigger>
            <SelectContent className="bg-fond text-encre border-encre/[0.1]">
              <SelectItem value="default">Simulation libre</SelectItem>
              {availableProjects.map((p) => <SelectItem key={p.id} value={p.id}>{p.titre}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="min-w-[180px] flex-[0_1_300px] max-md:hidden"><RechercheDossiers className="!min-w-0" /></span>
          <BoutonMicro />
          <BoutonNotes />
            <button type="button" onClick={() => { handleReset(); setSelectedProjectId(null); }} title="Nouvelle simulation" className="k-btn k-btn--principal flex-none !text-[14px] !font-medium max-md:hidden max-xl:!w-9 max-xl:!px-0 xl:!pl-4">
            <Plus className="h-[17px] w-[17px]" strokeWidth={2} /><span className="max-xl:hidden">Nouvelle simulation</span>
          </button>
          {avatarDansLaPage && <span className="-mt-1 flex flex-none max-md:hidden"><MenuProfil user={user} vue={vue} onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} /></span>}
        </header>

        {/* Le cadre commun à tous les simulateurs (5 déc. 2026, Jules : « exactement pareil dans la pré-analyse ») :
            SimulateurCadre. */}
        {/* Exactement le simulateur du dossier (6 déc. 2026, Jules : « dans la page Simulateur, exactement comme dans la page
            dossier ») : `k-sim-nu` (tableaux, graphiques, cartes au dessin du dossier), les vues à droite et « Budget total » sur
            leur ligne. */}
        <SimulateurCadre className="k-sim-nu k-entree mt-7 max-md:mt-4" idCadre="page" vuesADroite titreAGauche={activeTab === "graphiques" ? "Budget total" : null}
          rail={rail} vue={activeTab} onVue={(v) => { setActiveTab(v); if (v !== "scenarios") setScenarioNegoPct(0); setAnimKey((k) => k + 1); }}
          parametres={{ ...parametresCalcul, prixBienNegocie: prixBienNegocieEffectif }} calculs={calculs} anneeRevente={anneeRevente} prixBienNegocie={prixBienNegocieEffectif}
          nego={{ prixRef: prixBienNegocie, niveau: scenarioNegoPct, onNiveau: setScenarioNegoPct }}
          onChange={onChange} formatCurrency={formatCurrency} advanced={advanced} contexteIA={contexteDuProjet(selectedProject)} nomProjet={selectedProject?.titre || null}
          bandeaux={negoActive && <span className="k-pastille self-start">Négociation −{scenarioNegoPct} % appliquée : le tableau ci-dessous suit ce scénario.</span>}
          hypotheses={lignesHypotheses({ ...values, apport }, DEFAUTS_SIMULATEUR)}
          avances={<SimParametresAvances values={values} advanced={advanced} calculs={calculs} formatCurrency={formatCurrency} />}
          actions={null} invitationIA={estClient} />
        <p className="m-0 mt-4 px-1 text-[12px] text-ardoise">Projection financière : hypothèses par défaut du simulateur là où le dossier est muet. Elle ne pourra être reprochée à Klocka en cas d'acquisition et d'exploitation.</p>
      </div>
    </div>
  );
}