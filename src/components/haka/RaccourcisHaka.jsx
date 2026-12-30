import React from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarCheck, FileSearch, FileSignature, FolderOpen, Landmark, Mail, Plus, Sparkles } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { usePageUtilisable } from "@/lib/page-utilisable";

// Les raccourcis sous la saisie de l'Accueil (17 oct. 2026, Jules) : les compétences actives
// les plus utilisées, construites à partir de leur en-tête (spec du même jour : « aucun de ces éléments n'est
// codé en dur »). Un clic choisit la compétence : elle devient une pastille dans la saisie, la demande passe en
// « Produire » et ses sources s'affichent dessous. Le « + » ouvre le choix des sources.
// Repli, si la liste n'est pas lisible : les cinq raccourcis d'origine.

const ICONES = { grille_dossier: FileSearch, loi: FileSignature, dossier_bancaire: Landmark, page_plateforme: Building2, presentation: Landmark, mail: Mail, dossier: FolderOpen };
const REPLI = [
  { cle: "pre-analyse-fiche", nom: "Pré-analyser une fiche", format: "grille_dossier" },
  { cle: "data-room", nom: "Analyser une data room", format: "dossier" },
  { cle: "loi", nom: "Préparer une offre", format: "loi" },
  { cle: "presentation-bancaire", nom: "Dossier bancaire", format: "presentation" },
];
const D_ABORD = ["pre-analyse-fiche", "data-room", "loi", "presentation-bancaire"];
// Trois gestes fixes après les compétences (19 oct. 2026, Jules) : ce ne sont pas des compétences publiées, Haka
// reçoit le geste choisi (« geste:… ») et sait quel outil prendre (server/ak/cadre-demande.js).
// « Créer un projet » et « Créer un dossier Drive » retirés le 25 nov. 2026 (Jules) : il reste « Drafter un email ».
// Le chat sait toujours les faire si on le lui demande.
const GESTES = [
  { cle: "geste:mail", nom: "Drafter un email", icone: Mail, outils: [] },
  // « Préparer mon récap » à la place de « Préparer ma passation » (27 nov. 2026, Jules) : il ouvre le mode Récap du chat
  // (un vocal mis en forme, relu, envoyé, vu le lundi suivant). La passation reste dans le chat si on la demande.
  { cle: "geste:recap", nom: "Préparer mon récap", icone: CalendarCheck, outils: [] },
];
// Les mots des raccourcis (25 nov. 2026, Jules : « mets Préparer une offre, Pré-analyser une fiche ») : ils l'emportent
// sur le nom de la compétence publiée.
// Les mots courts de la maquette Assistant (4 déc. 2026, Jules, Klocka-page-assistant.html) : un mot par raccourci, sur
// une ligne ; le nom complet reste dans l'infobulle.
const NOMS = { "loi": "Préparer une offre", "pre-analyse-fiche": "Pré-analyser une fiche" };
const COURTS = { "pre-analyse-fiche": "Pré-analyse", "data-room": "Analyse", "loi": "Offre", "presentation-bancaire": "Banque", "geste:mail": "Email", "geste:recap": "Récap" };
const rang = (cle) => { const i = D_ABORD.indexOf(cle); return i < 0 ? D_ABORD.length : i; };
// Refonte « tableau de bord » (4 déc. 2026) : pilule pleine blanche à 12 %, sans bord, 14 px, icône grise de 15 px.
const PILULE = "inline-flex h-9 min-w-0 items-center gap-2 rounded-full bg-ctl px-[15px] text-[14px] max-md:h-11 max-md:w-11 max-md:justify-center max-md:px-0 text-encre transition-[background-color,box-shadow,transform] duration-300 hover:bg-encre/[0.16]";

/** @param {{ choisie?: string|null, onChoisir: (c: object) => void, sourcesOuvert?: boolean, onSources?: () => void, nbSources?: number, className?: string }} props */
export default function RaccourcisHaka({ choisie = null, onChoisir, sourcesOuvert = false, onSources = null, nbSources = 0, className = "" }) {
  const q = useQuery({ queryKey: ["haka-competences", "chat"], queryFn: () => base44.request("GET", "/api/haka/competences?declencheur=chat"), staleTime: 5 * 60_000, retry: false });
  usePageUtilisable(!q.isPending);
  const actives = q.data?.competences || [];
  // Les plus utilisées d'abord, à égalité l'ordre des raccourcis d'origine.
  const liste = [...(actives.length ? [...actives].sort((a, b) => (b.usage || 0) - (a.usage || 0) || rang(a.cle) - rang(b.cle)) : REPLI).slice(0, 4), ...GESTES].map((c) => (NOMS[c.cle] ? { ...c, nom: NOMS[c.cle] } : c));
  return (
    <nav aria-label="Raccourcis" className={`flex flex-wrap justify-center gap-x-[9px] gap-y-2.5 ${className}`}>
      {liste.map((c) => {
        const Icone = c.icone || ICONES[c.format] || Sparkles;
        const sel = choisie === c.cle;
        return (
          <button key={c.cle} type="button" onClick={() => onChoisir(c)} aria-pressed={sel} aria-label={c.nom} title={c.nom}
            className={`${PILULE} active:scale-[0.97] ${sel ? "shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.55)]" : ""}`}>
            <Icone className={`h-[15px] w-[15px] max-md:h-[18px] max-md:w-[18px] ${sel ? "text-encre" : "text-ardoise"}`} strokeWidth={1.7} /><span className="truncate max-md:hidden">{COURTS[c.cle] || c.nom}</span>
          </button>
        );
      })}
      {onSources && (
        <button type="button" onClick={onSources} aria-expanded={sourcesOuvert}
          aria-label={sourcesOuvert ? "Fermer le choix des sources" : "Choisir les sources"} title={sourcesOuvert ? "Fermer" : "Choisir les sources que Klock lira"}
          className={`relative grid h-9 w-9 max-md:h-11 max-md:w-11 place-items-center rounded-full bg-ctl text-encre transition-[background-color,box-shadow] duration-300 hover:bg-encre/[0.16] ${sourcesOuvert || nbSources ? "shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.55)]" : ""}`}>
          <motion.span className="grid place-items-center" animate={{ rotate: sourcesOuvert ? 45 : 0 }} transition={{ type: "spring", stiffness: 380, damping: 26 }}><Plus className="h-4 w-4" /></motion.span>
          {!sourcesOuvert && nbSources > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-menthe px-1 text-[10px] text-sur-menthe">{nbSources}</span>}
        </button>
      )}
    </nav>
  );
}
