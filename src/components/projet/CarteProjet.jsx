import React from "react";
import { titreSansAdresse } from "@/lib/titre-projet";
import { villeDuProjet } from "@/lib/adresse-projet";
import { rendementGlobalNetDuProjet, prixRevientDuProjet } from "@/components/simulator/CalculFinancier";
import { Statut } from "@/components/mandataire/elements";
import { nombreForce } from "./EditionEnPlace";

// La carte d'un projet, la même en admin et chez le client (maquette du 28
// septembre 2026) : la photo du local en haut, sinon une trame « photo du
// local » ; l'état en pastille ; puis le titre, l'adresse, trois chiffres
// séparés par des filets, et ce qui se pose dessous (clients possibles,
// rapport). L'admin lui ajoute ses gestes au survol de la photo.

export const statutLabels = {
  prospect: "Prospect",
  analyse: "En analyse",
  negociation: "Négociation",
  financement: "Financement",
  signe: "Signé",
};


export const formatPrix = (val) => {
  if (val >= 1000000) return `${(val / 1000000).toFixed(2)}M €`;
  if (val >= 1000) return `${Math.round(val / 1000)}K €`;
  return `${Math.round(val)} €`;
};

/**
 * Le prix de revient et le rendement moyen d'un projet, tels que le simulateur
 * les calcule. Les taux se lisent avec `??` et non `||` : des droits à 0 %
 * sont un choix, pas une valeur manquante à remplacer par 8 %.
 */
export function chiffresDuProjet(project) {
  const prixBienFAI = project.sim_prix_bien_fai || project.sim_prix_bien_negocie || 0;
  const prixBienNegocie = project.sim_prix_bien_negocie || prixBienFAI;
  const tauxDroits = project.sim_droits_enregistrement ?? 8;
  const tauxFees = project.sim_fees_klocka ?? 8;
  const feesType = project.sim_fees_klocka_type || "pourcentage";
  const tauxIncentive = project.sim_incentive_klocka ?? 20;
  const agentActif = project.sim_commission_agent_active ?? false;
  const agentType = project.sim_commission_agent_type || "pourcentage";
  const tauxAgent = project.sim_commission_agent ?? 5;
  const inclusFAI = project.sim_commission_agent_inclus_fai !== false;

  const honorairesAgent = agentActif ? (agentType === "fixe" ? tauxAgent : prixBienNegocie * (tauxAgent / 100)) : 0;
  const prixHorsDroits = inclusFAI ? prixBienNegocie - honorairesAgent : prixBienNegocie;
  const droits = prixHorsDroits * (tauxDroits / 100);
  const fees = feesType === "fixe" ? tauxFees : prixBienNegocie * (tauxFees / 100);
  const incentive = Math.max(0, (prixBienFAI > 0 ? prixBienFAI : prixBienNegocie) - prixBienNegocie) * (tauxIncentive / 100);
  const divers = (project.sim_frais_dossier_bancaire || 0) + (project.sim_cout_creation_societe || 0) + (project.sim_frais_courtage || 0);

  // Celui du simulateur d'abord (15 déc. 2026) : la carte oubliait les travaux de l'année 0 ; le calcul d'ici reste en secours.
  const prixRevient = prixRevientDuProjet(project) || (prixBienNegocie > 0
    ? prixBienNegocie + droits + fees + incentive + divers + (inclusFAI ? 0 : honorairesAgent)
    : project.sim_prix_revient || project.prix_acquisition || 0);

  // Le rendement global net, le même que la page projet et le simulateur
  // (6 oct. 2026) : la carte et la page ne disent plus deux chiffres.
  const rendement = nombreForce(project, "rendement_net")
    ?? rendementGlobalNetDuProjet(project)
    ?? (project.sim_rendement_locatif_global_net > 0 ? project.sim_rendement_locatif_global_net : 0);

  return { prixRevient, rendement, surface: project.sim_surface || project.surface_m2 || 0 };
}

/** Un chiffre de la carte : la valeur, son libellé. */
function Chiffre({ valeur, label, teinte = "text-encre" }) {
  return (
    <div className="min-w-0">
      <p className={`m-0 text-[14.5px] font-medium tabular-nums max-md:text-[14px] ${teinte}`}>{valeur}</p>
      <p className="m-0 mt-0.5 text-[11px] text-ardoise">{label}</p>
    </div>
  );
}

/** La trame « photo du local », quand le projet n'a pas de photo. */
export function TramePhoto({ mot = "photo du local" }) {
  return (
    <div
      className="flex h-full w-full items-center justify-center"
      style={{ background: "repeating-linear-gradient(135deg, rgb(var(--k-encre-rgb) / 0.075) 0 14px, rgb(var(--k-encre-rgb) / 0.035) 14px 28px)" }}
    >
      {mot && <span className="font-mono text-[12px] tracking-[.06em] text-ardoise">{mot}</span>}
    </div>
  );
}

// Les colonnes de la vue liste : la photo, le projet, l'étape, le prix, le rendement, les clients, le ⋯.
export const COLONNES_PROJET = "grid grid-cols-[64px_minmax(0,1fr)_120px_120px_80px_200px_36px] items-center gap-4 max-md:grid-cols-[56px_minmax(0,1fr)_auto_36px] max-md:gap-3";

// Les étapes d'un projet, dans l'ordre : la barre de la carte les montre.
export const ETAPES_PROJET = ["prospect", "analyse", "negociation", "financement", "signe"];

/**
 * @param {object} project
 * @param {() => void} onOuvrir        un clic sur la carte (plus de bouton « Ouvrir le projet » depuis le 19 oct. 2026)
 * @param {() => void} onEtapeSuivante gardé pour les appelants ; le bouton « Étape suivante » est retiré (19 oct. 2026)
 * @param {string|null} avatar         la photo du conseiller, en haut à droite
 * @param {React.ReactNode} sousLigne  une ligne de plus sous l'adresse
 * @param {React.ReactNode} actions    les boutons qui apparaissent au survol de la photo
 * @param {React.ReactNode} pied       ce qui se pose sous les chiffres (clients possibles, rapport)
 * @param {React.ReactNode} menu       carte compacte : le menu ⋯, à droite de la ligne sous la photo
 * @param {React.ReactNode} dessous    carte compacte : ce qui vient sous cette ligne (le rapport)
 * @param {boolean} ligne             la vue liste de la page Projets (7 déc. 2026) : une ligne, les mêmes données que la carte
 */
export default function CarteProjet({ project, onOuvrir, onEtapeSuivante = null, avatar = null, sousLigne = null, actions = null, pied = null, menu = null, dessous = null, compacte = false, ligne = false }) {
  const { prixRevient, rendement, surface } = chiffresDuProjet(project);
  // Une photo dont l'hébergeur a disparu affichait son texte de remplacement
  // en travers de la carte : on retombe alors sur la trame.
  const [photoKo, setPhotoKo] = React.useState(false);
  const photo = photoKo ? null : project.photos?.[0];
  const rang = Math.max(0, ETAPES_PROJET.indexOf(project.statut || "prospect"));
  const derniere = rang >= ETAPES_PROJET.length - 1;

  // La carte de la page Projets de l'équipe, à la maquette (4 déc. 2026, Jules, Klocka-page-projets.html) : une carte
  // `panel` de rayon 28 (marges 10), la photo de 220 px dedans (rayon 20) sous un voile qui fonce vers le bas ; sur la
  // photo, le nom (DM Sans 22) et le prix de revient depuis le 15 déc. (DM Sans 22, € plus petit) sur une ligne, « Ville · rue » et le rendement net
  // sur la suivante, le rendement en `pos` et gras à partir de 7 %. Dessous, une ligne : les clients possibles (le pied) et
  // le menu ⋯ des gestes. Remplace la carte de verre givré du 14 nov.
  // Le prix de revient à la place du FAI, sur la carte et dans la liste (15 déc. 2026, Jules : « dans la page Projets, je
  // veux que le prix affiché soit le prix de revient »).
  const prixFai = prixRevient || Number(project.sim_prix_bien_fai) || Number(project.prix_acquisition) || 0;
  if (ligne) {
    return (
      <article onClick={(e) => { if (onOuvrir && !e.target.closest("button, a, input, select, textarea, label, [role=menu]")) onOuvrir(); }} title="Ouvrir le projet"
        tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOuvrir?.(); }}
        className={`${COLONNES_PROJET} cursor-pointer border-t border-divider px-4 py-2.5 text-[14.5px] text-encre outline-none transition-colors hover:bg-encre/[0.05] focus-visible:bg-ctl`}>
        <span className="block h-11 w-full overflow-hidden rounded-[10px] bg-ctl">
          {photo ? <img src={photo} alt="" loading="lazy" onError={() => setPhotoKo(true)} className="h-full w-full object-cover" /> : <TramePhoto mot="" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate">{titreSansAdresse(project.titre, project.adresse_complete)}</span>
          <span className="mt-0.5 block truncate text-[12.5px] text-ardoise">{ligneLieu(project) || "Ville et adresse à compléter"}</span>
        </span>
        <span data-frais="" className="truncate text-[14px] text-ardoise max-md:hidden">{statutLabels[project.statut] || "Prospect"}</span>
        <span data-frais="" className="whitespace-nowrap text-right tabular-nums">{prixFai > 0 ? `${Math.round(prixFai).toLocaleString("fr-FR")} €` : "—"}</span>
        <span data-frais="" className={`whitespace-nowrap text-right tabular-nums max-md:hidden ${rendement >= 7 ? "text-pos" : ""}`}>{rendement > 0 ? `${Number(rendement).toFixed(1).replace(".", ",")} %` : "—"}</span>
        <span className="min-w-0 text-[14px] max-md:hidden">{pied}</span>
        <span className="justify-self-end">{menu}</span>
        {dessous && <span className="col-span-full empty:hidden">{dessous}</span>}
      </article>
    );
  }
  if (compacte) {
    const lieu = ligneLieu(project);
    return (
      // Sans cadre (7 déc. 2026, Jules : « enlève le cadre autour dans tous les projets ») : la photo, et sa ligne dessous.
      <article onClick={(e) => { if (onOuvrir && !e.target.closest("button, a, input, select, textarea, label, [role=menu]")) onOuvrir(); }}
        title={onOuvrir ? "Ouvrir le projet" : undefined}
        className={`k-entree group flex flex-col ${onOuvrir ? "cursor-pointer" : ""}`}>
        <div className="k-sur-photo relative h-[220px] overflow-hidden rounded-carte bg-ctl">
          {photo
            ? <img src={photo} alt="" loading="lazy" onError={() => setPhotoKo(true)} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
            : <TramePhoto mot="" />}
          <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(0deg, rgb(0 0 0 / 0.78) 0%, rgb(0 0 0 / 0.45) 38%, rgb(0 0 0 / 0.08) 72%, rgb(0 0 0 / 0) 100%)" }} />
          <div className="absolute inset-x-[18px] bottom-4 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3.5 gap-y-0.5 text-white">
            <h3 className="m-0 min-w-0 truncate font-titre text-[22px] font-medium leading-[26px] tracking-[-0.015em]" title={project.titre}>{titreSansAdresse(project.titre, project.adresse_complete)}</h3>
            <PrixCarte valeur={prixFai} />
            <p className={`m-0 min-w-0 truncate text-[14px] leading-5 ${lieu ? "text-white/[0.78]" : "text-white/60"}`}>{lieu || "Ville et adresse à compléter"}</p>
            <p data-frais="" className={`m-0 justify-self-end whitespace-nowrap text-[14px] tabular-nums leading-5 ${rendement >= 7 ? "font-semibold text-pos" : "text-white/[0.78]"}`}>
              {rendement > 0 ? `${Number(rendement).toFixed(1).replace(".", ",")} % net` : ""}
            </p>
          </div>
          {actions && <div className="absolute left-3 top-3 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:hidden">{actions}</div>}
        </div>
        <div className="flex min-h-[44px] items-center gap-2.5 pl-[18px] pr-2 pt-1.5 text-[14px] leading-5">
          <div className="min-w-0 flex-1">{pied}</div>
          {menu}
        </div>
        {dessous}
      </article>
    );
  }

  return (
    // Plus de boutons « Ouvrir le projet » ni « Étape suivante » sous la carte (19 oct. 2026, Jules) : la carte entière
    // ouvre le projet ; un bouton ou un lien posé dedans garde son propre geste.
    <div onClick={(e) => { if (onOuvrir && !e.target.closest("button, a, input, select, textarea, label")) onOuvrir(); }}
      className={`group flex flex-col overflow-hidden k-verre transition-colors duration-300 hover:border-bord-doux ${onOuvrir ? "cursor-pointer" : ""}`}>
      {/* La photo porte le titre (maquette) : l'étape en pastille en haut, le
          titre, l'adresse et le client en bas, en blanc sous un voile sombre.
          k-sur-photo garde ces textes clairs en mode clair. */}
      <div className="k-sur-photo relative h-[230px] overflow-hidden max-md:h-[200px]">
        {photo
          ? <img src={photo} alt="" onError={() => setPhotoKo(true)} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]" />
          : <TramePhoto mot="" />}
        <div className="pointer-events-none absolute inset-0" style={{ background: "linear-gradient(to top, rgba(10,11,11,0.92) 0%, rgba(10,11,11,0.55) 38%, rgba(10,11,11,0.08) 70%, rgba(10,11,11,0.25) 100%)" }} />
        <span className="absolute left-4 top-4 rounded-full border border-white/20 bg-black/45 px-3.5 py-1 text-[11px] font-medium uppercase tracking-[.12em] text-white backdrop-blur-sm">
          {statutLabels[project.statut] || "Prospect"}
        </span>
        {avatar && (
          <div className="absolute right-3 top-3">
            <img src={avatar} alt="Conseiller" className="h-8 w-8 rounded-full object-cover" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 px-5 pb-4">
          <h2 className="m-0 truncate text-[21px] font-normal leading-[1.2] tracking-[-0.01em] text-white">{titreSansAdresse(project.titre, project.adresse_complete)}</h2>
          {project.adresse_complete && <p className="m-0 mt-1 truncate text-[13.5px] text-white/60">{project.adresse_complete}</p>}
          {sousLigne}
        </div>
        {actions && (
          <div className="absolute inset-x-0 top-14 flex items-center justify-center gap-1.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
            {actions}
          </div>
        )}
      </div>

      <div className="flex-1 px-6 pb-5 pt-5">
        {/* Où en est le projet : cinq segments, le premier, l'étape en cours et le dernier nommés. */}
        <div>
          <div className="flex gap-1.5" aria-hidden>
            {ETAPES_PROJET.map((e, i) => <span key={e} className={`h-[3px] flex-1 rounded-full ${i <= rang ? "bg-menthe" : "bg-encre/[0.10]"}`} />)}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2 text-[12px]">
            <span className={rang === 0 ? "text-menthe" : "text-ardoise"}>{statutLabels.prospect}</span>
            {rang > 0 && !derniere && <span className="text-menthe">{statutLabels[ETAPES_PROJET[rang]]}</span>}
            <span className={derniere ? "text-menthe" : "text-ardoise"}>{statutLabels.signe}</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-trait pt-4" style={{ fontVariantNumeric: "tabular-nums" }}>
          <Chiffre valeur={formatPrix(prixRevient)} label="Prix de revient" />
          <Chiffre valeur={rendement > 0 ? `${Number(rendement).toFixed(1).replace(".", ",")} %` : "—"} label="Rendement net" teinte="text-menthe" />
          {surface > 0 ? <Chiffre valeur={`${Math.round(surface)} m²`} label="Surface" /> : <div />}
        </div>
        {pied}
      </div>
    </div>
  );
}

/** Le prix de la carte Projets (maquette du 4 déc. 2026) : les milliers espacés, le € plus petit ; « Prix à définir » sans prix. */
function PrixCarte({ valeur }) {
  const n = Math.round(Number(valeur) || 0);
  if (n <= 0) return <span data-frais="" className="justify-self-end whitespace-nowrap font-titre text-[14px] leading-[26px] text-white/[0.78]">Prix à définir</span>;
  const groupes = n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ").split(" ");
  return (
    <span data-frais="" className="justify-self-end whitespace-nowrap font-titre text-[22px] leading-[26px] tracking-[-0.02em] tabular-nums">
      {groupes.map((g, i) => <span key={i} className={i < groupes.length - 1 ? "mr-[0.3em]" : ""}>{g}</span>)}
      <span className="text-[15px] opacity-80"> €</span>
    </span>
  );
}

/**
 * « Ville · rue » sous le nom (maquette Projets) : la ville du projet, l'arrondissement de Paris, Lyon ou Marseille lu dans
 * le code postal (75004 → Paris 4e), puis la rue (l'adresse avant sa virgule).
 */
export function ligneLieu(p) {
  const adresse = String(p?.adresse_complete || "").trim();
  // Sans adresse ni secteur, la fin du titre n'est pas une ville (« Boulangerie - Murs commerciaux »).
  if (!adresse && !String(p?.ville_secteur_champ1 || "").trim()) return null;
  let ville = villeDuProjet(p) || (adresse.match(/\b\d{5}\s+([^,]+)$/) || [])[1] || null;
  const cp = (adresse.match(/\b(75|69|13)(\d{3})\b/) || []);
  if (ville && cp[0]) {
    const arr = Number(cp[2]) % 100;
    const nomVille = { 75: "Paris", 69: "Lyon", 13: "Marseille" }[cp[1]];
    if (arr >= 1 && arr <= 20 && ville.toLowerCase().startsWith(nomVille.toLowerCase())) ville = `${nomVille} ${arr}${arr === 1 ? "er" : "e"}`;
  } else if (ville && /^(paris|lyon|marseille)$/i.test(ville)) {
    // Sans code postal, l'arrondissement écrit dans le titre (« Paris 1er Arrondissement »).
    const m = `${p?.titre || ""} ${p?.ville_secteur_champ1 || ""}`.match(new RegExp(`${ville}\\s+(\\d{1,2})\\s*(er|e|ème|eme)\\b`, "i"));
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 20) ville = `${ville} ${m[1]}${m[1] === "1" ? "er" : "e"}`;
  }
  const rue = adresse.split(",")[0].trim();
  const rueSeule = rue && (!ville || rue.toLowerCase() !== ville.toLowerCase()) ? rue : "";
  return [ville, rueSeule].filter(Boolean).join(" · ") || null;
}
