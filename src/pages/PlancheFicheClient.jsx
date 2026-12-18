import React, { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { initialesDe } from "@/components/preanalyse/CarteDossier";
import { affiche } from "@/pages/CrmTwenty";
import { cleBarreCrm, lireBarreCrm } from "@/lib/crm-barre";
import { kEuros } from "@/lib/clients-commerces";
import CarteProjet from "@/components/projet/CarteProjet";
import { CarteTexte, DetailAppel, Historique, PiedPresente, TitreChevron, ouvrirProjet, useProjetsProches } from "@/components/fiche-dossier/FicheClient";
import { titreSansAdresse } from "@/lib/titre-projet";

// La planche de la fiche d'un client (17 déc. 2026, Jules). Premier tour : six fonds, la D gardée (« noir, la D »). Puis
// (même jour : « comme Revolut le ferait : le nom en haut à gauche avec un chevron à droite ; réorganise, trouve des
// possibilités ; pas les champs séparés par un trait à chaque fois » ; onglets Fiche, Résumé, Dossiers, Historique, les
// appels et leur transcription passant dans l'Historique) : le fond D, l'en-tête et trois façons de ranger les champs :
//   1 · Groupes : les champs rangés par thème (Contact, Sa recherche, Suivi, Notes), chaque groupe sur une carte grise
//       arrondie, le libellé à gauche et la valeur à droite, de l'air entre les lignes et aucun trait ;
//   2 · Tuiles : un champ par petite tuile grise, le libellé en petit au-dessus, la valeur dessous, trois par ligne ;
//   3 · Chiffres en tête : budget, apport et revenu en grand sur trois tuiles, puis les groupes de la version 1.
// Les vraies valeurs du client, lues dans Twenty ; rien ne s'écrit d'ici. Réservée à l'équipe, hors menu
// (adresse /PlancheFicheClient).

// Puis (même jour) : les tuiles gardées ; la fiche complète, d'un client inventé, à côté de la fiche actuelle de Twenty.
const VERSIONS = [["complete", "Fiche complète (exemple inventé)"], ["2", "Fiche actuelle (Twenty)"]];
// Le résumé à gauche, puis la fiche (17 déc. 2026, Jules).
const ONGLETS = ["Résumé", "Détails", "Projets", "Historique"];
const GROUPES = [
  ["Contact", ["telephone", "eMail", "localisation", "entreprise", "fonction"]],
  ["Sa recherche", ["budget", "fondPropre", "revenu", "lieuDeRecherche", "objectif", "patrimoine"]],
  ["Suivi", ["statutClient", "mandatSigne", "personnes", "source", "formationLcdi", "createdAt"]],
  ["Notes", ["information", "remarque", "proprietes"]],
];
const EUROS = new Set(["budget", "fondPropre", "revenu"]);
const HALO = "radial-gradient(ellipse 640px 280px at 50% 0%, rgb(var(--k-halo-rgb) / 0.28) 0%, rgb(var(--k-halo-rgb) / 0.13) 45%, rgb(var(--k-halo-rgb) / 0) 100%)";
const LIBELLES = { name: "Nom", fondPropre: "Apport", eMail: "E-mail", statutClient: "Statut", mandatSigne: "Mandat signé", personnes: "Suivi par", createdAt: "Entré le", lieuDeRecherche: "Lieu de recherche", formationLcdi: "Formation LCDI" };

function valeurDe(c, v, liens) {
  if (EUROS.has(c.nom)) return Number(v) ? kEuros(Number(v)) : "";
  return affiche(c, v, liens);
}

function Tuiles({ lignes }) {
  const toutes = GROUPES.flatMap(([, noms]) => noms.map((n) => lignes.get(n)).filter(Boolean));
  return (
    // Deux colonnes, bien propre (17 déc. 2026, Jules) : les textes longs prennent la ligne entière.
    <div className="grid grid-cols-2 gap-2.5">
      {toutes.map((x) => (
        <div key={x.nom} className={`flex min-h-[76px] flex-col justify-between rounded-[16px] bg-carte px-4 py-3 ${x.long ? "col-span-2" : ""}`}>
          <span className="text-[12.5px] text-ardoise">{x.libelle}</span>
          <span className={`mt-1.5 text-[15px] ${x.vu ? "text-encre" : "text-brume"} ${x.long ? "line-clamp-4" : "truncate"}`}>{x.vu || "À compléter"}</span>
        </div>
      ))}
    </div>
  );
}

// La fiche complète (17 déc. 2026, Jules : « les champs actuels viennent de notre ancien CRM : ce que la personne a en
// tête, pas tout ce qu'elle a dit ; avec les appels de découverte, ce sera beaucoup plus complet : une fiche très dense,
// chaque champ modifiable ; le budget ne s'arrête pas à un chiffre ; certains se signent oui ou non, comme Mandat signé,
// Suivi par, d'autres ont plus de détails ; complète pour voir ce que ça fait »). Un client INVENTÉ, pour juger de la
// densité : la valeur courte, son détail, d'où elle vient. Rangée selon les quatre questions d'une fiche client.
export const EXEMPLE_NOM = "Antoine Morel";
const EXEMPLE = [
  ["Qui il est", [
    { l: "Profession", v: "Médecin généraliste libéral", d: "Cabinet à Lyon 6e avec deux associés depuis 2009. Pense lever le pied vers 62 ans.", s: "Appel de découverte · 2 déc." },
    { l: "Situation", v: "52 ans, marié, 2 enfants", d: "Sa femme, kinésithérapeute, décide avec lui : elle doit être sur la visio de présentation.", s: "Appel de découverte · 2 déc." },
    { l: "Téléphone", v: "06 12 34 56 78", d: "WhatsApp de préférence, après 19 h ; jamais pendant ses consultations.", s: "Appel de découverte · 2 déc." },
    { l: "E-mail", v: "antoine.morel@exemple.fr", d: null, s: "Formulaire du site · 28 nov." },
    { l: "Revenus", v: "180 k€ par an", d: "BNC, assez stables. Sa femme : environ 60 k€. Imposé dans la tranche à 41 %.", s: "Appel de découverte · 2 déc." },
    { l: "Patrimoine", v: "Environ 1,4 M€", d: "Résidence principale à Lyon 6e (900 k€, plus de crédit), deux studios loués à Villeurbanne, un PER. Aucun bien commercial : ce serait son premier achat de murs.", s: "Appel de découverte · 2 déc.", long: true },
    { l: "Nous a connus par", v: "Le webinaire du 20 novembre", d: "Est resté jusqu'au bout et a posé deux questions sur la fiscalité en SCI à l'IS.", s: "Inscription au webinaire" },
    { l: "Expérience", v: "Débutant en commerce", d: "Connaît le locatif résidentiel ; découvre le bail commercial et la notion de locataire.", s: "Appel de découverte · 2 déc." },
  ]],
  ["Ce qu'il cherche", [
    { l: "Budget", v: "650 k€ acte en main", d: "Jusqu'à 750 k€ si le rendement dépasse 7 % et que le locataire est une enseigne. En dessous de 400 k€, ça ne l'intéresse pas : trop de gestion pour trop peu.", s: "Stratégie · 9 déc.", long: true },
    { l: "Apport", v: "150 k€", d: "Peut monter à 200 k€ en vendant un des deux studios ; ne veut pas toucher à son PER.", s: "Stratégie · 9 déc." },
    { l: "Financement", v: "80 % sur 20 ans", d: "Accord de principe de sa banque (CIC) le 12 déc., sous réserve du bien. Courtier : aucun pour l'instant.", s: "Mail du client · 12 déc." },
    { l: "Objectif", v: "Des revenus pour la retraite", d: "Un complément de 2 000 € par mois dans dix ans ; d'ici là, un cash-flow proche de zéro lui convient.", s: "Stratégie · 9 déc." },
    { l: "Rendement visé", v: "7 % brut au moins", d: "Accepte 6,5 % pour une pharmacie ou une enseigne nationale avec un bail long.", s: "Stratégie · 9 déc." },
    { l: "Villes", v: "Lyon et la première couronne", d: "Villeurbanne, Caluire, Vénissieux. Pas à plus de 30 minutes de chez lui : il veut pouvoir passer devant.", s: "Stratégie · 9 déc." },
    { l: "Type de bien", v: "Murs de commerce occupés", d: "Pharmacie, boulangerie, supérette. Pas de restaurant ni de bar : il a peur des fermetures.", s: "Stratégie · 9 déc." },
    { l: "Locataire voulu", v: "Enseigne ou bail long", d: "Une enseigne nationale, ou plus de six ans de bail restant ; veut voir trois bilans du locataire.", s: "Stratégie · 9 déc." },
    { l: "Structure", v: "SCI à l'IS à créer", d: "Son comptable (cabinet Fiducial) la prépare ; deux associés : lui et sa femme.", s: "Appel · 11 déc." },
    { l: "Délai", v: "Signer avant juin 2027", d: "Veut un premier bien avant l'été ; pas pressé au point de prendre un bien moyen.", s: "Stratégie · 9 déc." },
  ]],
  ["Où on en est", [
    { l: "Statut", v: "En recherche active", d: null, s: "Mis à jour le 9 déc." },
    { l: "Mandat signé", oui: true, v: "Oui", d: "Mandat de recherche signé le 14 novembre, pour un an.", s: "Yousign · 14 nov." },
    { l: "Projets présentés", v: "3 projets", d: "Carrefour City, Villeurbanne : trop cher. Pharmacie, Lyon 3e : intéressé, visite le 20 déc. Boulangerie, Caluire : bail trop court.", s: "Projets · 15 déc.", long: true },
    { l: "Ses doutes", v: "La vacance du local", d: "Craint un local vide plusieurs mois ; rassuré par les exemples d'enseignes. Veut comprendre le renouvellement du bail.", s: "Appel · 11 déc.", long: true },
  ]],
  ["Le suivi", [
    { l: "Suivi par", v: "Paul, Maxime", d: "Paul en leader, Maxime pour l'analyse des dossiers.", s: null },
    { l: "Prochaine action", v: "Visite le 20 déc. à 18 h", d: "Pharmacie de Lyon 3e, avec sa femme. Envoyer les trois bilans du locataire avant.", s: "Agenda de Paul" },
  ]],
];

/**
 * Une tuile, toutes de la même taille (17 déc. 2026, Jules : « toutes de la même taille ; un petit plus en haut à droite,
 * on clique et on voit le reste ; tout se modifie, tout se supprime ») : le libellé et la valeur ; le « + » déplie les
 * précisions et la source ; puis (même jour) un clic n'importe où l'ouvre, le crayon du survol la modifie (libellé,
 * valeur, précisions, Supprimer).
 * Oui / Non : un clic sur le choix suffit. Planche : rien ne s'enregistre, la page rechargée revient à l'exemple.
 */
function TuileEditable({ x, onChanger, onSupprimer, enEdition = false, onEdition }) {
  const [ouverte, setOuverte] = useState(false);
  const [brouillon, setBrouillon] = useState(x);
  const boite = useRef(null);
  if (enEdition) {
    // La modification sur place (17 déc. 2026, Jules : « les champs qui se modifient comme ça, c'est moche ; le plus simple
    // possible ») : la carte garde son allure, on écrit dans le libellé, la valeur et les précisions sans cadre ni bouton
    // OK. Entrée ou un clic ailleurs garde, Échap annule ; la corbeille seule reste en haut à droite.
    const garder = () => {
      const n = { ...brouillon, l: brouillon.l.trim(), v: String(brouillon.v || "").trim(), d: String(brouillon.d || "").trim() || null };
      if (!n.l && !n.v && !n.d) { onSupprimer(); return; }
      onChanger({ ...n, l: n.l || "Sans nom" });
      onEdition(false, true);
    };
    const nu = "block w-full border-0 bg-transparent p-0 shadow-none outline-none placeholder:text-brume";
    return (
      <div ref={boite} className="relative flex min-w-0 flex-col rounded-[16px] bg-seg-on ring-1 ring-encre/[0.14]"
        onBlur={(e) => { if (!boite.current?.contains(e.relatedTarget)) garder(); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); onEdition(false); }
          else if (e.key === "Enter" && (e.target.tagName !== "TEXTAREA" || e.metaKey || e.ctrlKey)) { e.preventDefault(); garder(); }
        }}>
        <div className="flex h-[76px] min-w-0 flex-col justify-center px-4 pr-12">
          <input autoFocus={!x.l} value={brouillon.l} onChange={(e) => setBrouillon({ ...brouillon, l: e.target.value })} placeholder="Nom de la carte" aria-label="Nom de la carte" className={`${nu} text-[12.5px] text-ardoise`} />
          {brouillon.oui !== undefined ? <span className="mt-1.5 text-[16px] font-medium text-encre">{brouillon.v}</span>
            : <input autoFocus={!!x.l} value={brouillon.v || ""} onChange={(e) => setBrouillon({ ...brouillon, v: e.target.value })} placeholder="Valeur" aria-label="Valeur" className={`${nu} mt-0.5 text-[16px] font-medium text-encre`} />}
        </div>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onSupprimer} aria-label={`Supprimer « ${x.l || "la carte"} »`} title="Supprimer la carte"
          className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full text-ardoise transition-colors hover:bg-encre/[0.08] hover:text-alerte" style={{ background: "transparent" }}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <textarea value={brouillon.d || ""} onChange={(e) => { setBrouillon({ ...brouillon, d: e.target.value }); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
          ref={(el) => { if (el && !el.dataset.mesure) { el.dataset.mesure = "1"; el.style.height = `${el.scrollHeight}px`; } }}
          placeholder="Ajouter une précision" aria-label="Précisions" rows={1}
          className={`${nu} resize-none overflow-hidden px-4 pb-3.5 text-[13.5px] leading-[1.5] text-craie`} />
      </div>
    );
  }
  const plus = !!(x.d || x.s);
  const basculer = () => { if (plus) setOuverte((o) => !o); };
  // Un clic n'importe où sur la carte l'ouvre ou la ferme ; le crayon, au survol, la modifie (17 déc. 2026, Jules).
  return (
    <div className={`group relative flex min-w-0 flex-col rounded-[16px] bg-carte transition-colors duration-300 hover:bg-carte-survol ${plus ? "cursor-pointer" : ""}`}
      role={plus ? "button" : undefined} tabIndex={plus ? 0 : undefined} aria-expanded={plus ? ouverte : undefined}
      onClick={basculer} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) basculer(); }}>
      <div className="flex h-[76px] min-w-0 flex-col justify-center px-4 pr-20">
        <span className="truncate text-[12.5px] text-ardoise">{x.l}</span>
        {x.oui !== undefined ? (
          <span className="mt-1.5 flex items-center gap-1.5">
            {[["Oui", true], ["Non", false]].map(([mot, v]) => (
              <button key={mot} type="button" onClick={(e) => { e.stopPropagation(); onChanger({ ...x, oui: v, v: mot }); }}
                className={`rounded-full px-3 py-0.5 text-[13px] transition-colors ${x.oui === v ? "bg-encre text-fond" : "bg-encre/[0.06] text-ardoise hover:text-encre"}`}>{mot}</button>
            ))}
          </span>
        ) : <span className={`mt-0.5 truncate text-[16px] font-medium ${x.v ? "text-encre" : "text-brume"}`}>{x.v || "À compléter"}</span>}
      </div>
      <span className="absolute right-2.5 top-2.5 flex items-center gap-0.5">
        <button type="button" onClick={(e) => { e.stopPropagation(); setBrouillon(x); onEdition(true); }} aria-label={`Modifier « ${x.l} »`} title="Modifier"
          className="grid h-7 w-7 place-items-center rounded-full text-ardoise opacity-0 transition-[opacity,background-color,color] duration-200 hover:bg-encre/[0.08] hover:text-encre focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
          <Pencil className="h-3.5 w-3.5" />
        </button>
        {plus && (
          <span aria-hidden className="grid h-7 w-7 place-items-center text-ardoise">
            <Plus className="h-4 w-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ transform: ouverte ? "rotate(45deg)" : "none" }} />
          </span>
        )}
      </span>
      {/* L'ouverture, douce (17 déc. 2026, Jules : « beaucoup plus belle et soft ») : la hauteur glisse de 0 à son contenu
          (grille 0fr → 1fr) en 0,55 s sur une courbe qui ralentit à la fin, le texte arrive en fondu avec 4 px de montée. */}
      {plus && (
        <div className="grid transition-[grid-template-rows] duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ gridTemplateRows: ouverte ? "1fr" : "0fr" }}>
          <div className="min-h-0 overflow-hidden">
            <div className="px-4 pb-3.5 transition-[opacity,transform] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ opacity: ouverte ? 1 : 0, transform: ouverte ? "translateY(0)" : "translateY(-4px)", transitionDelay: ouverte ? "90ms" : "0ms" }}>
              {x.d && <p className="m-0 text-[13.5px] leading-[1.5] text-craie">{x.d}</p>}
              {x.s && <p className="m-0 mt-1.5 text-[11.5px] text-brume">{x.s}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

let NUMERO = 0;
export function FicheDense() {
  const [parties, setParties] = useState(() => EXEMPLE.map(([t, tuiles]) => [t, tuiles.map((x) => ({ ...x, id: `t${NUMERO++}` }))]));
  const [edition, setEdition] = useState(null);
  const changer = (i, fn) => setParties((ps) => ps.map((p, k) => (k === i ? [p[0], fn(p[1])] : p)));
  return (
    <div className="flex flex-col gap-6">
      {parties.map(([titre, tuiles], i) => (
        <section key={titre} className="flex flex-col gap-2.5">
          {/* Le titre de la partie, et son « + » à droite pour ajouter une carte (17 déc. 2026, Jules). */}
          <div className="flex items-center justify-between gap-3 px-1">
            <h3 className="m-0 text-[14px] font-normal text-ardoise">{titre}</h3>
            <button type="button" aria-label={`Ajouter une carte à « ${titre} »`} title="Ajouter une carte"
              onClick={() => { const id = `t${NUMERO++}`; changer(i, (l) => [...l, { id, l: "", v: "", d: null, s: "Ajoutée à la main" }]); setEdition(id); }}
              className="grid h-7 w-7 place-items-center rounded-full text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 items-start gap-2.5 max-md:grid-cols-1">
            {tuiles.map((x) => (
              <TuileEditable key={x.id} x={x} enEdition={edition === x.id}
                onEdition={(oui, garde = false) => { setEdition(oui ? x.id : null); if (!oui && !garde && !x.l) changer(i, (l) => l.filter((y) => y.id !== x.id)); }}
                onChanger={(n) => changer(i, (l) => l.map((y) => (y.id === x.id ? { ...n, id: x.id } : y)))}
                onSupprimer={() => { changer(i, (l) => l.filter((y) => y.id !== x.id)); setEdition(null); }} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * Le Résumé, au plus simple (17 déc. 2026, Jules : « enlève tout ; un encart avec un résumé détaillé, le titre Résumé et
 * son chevron, le texte dessous ; puis les projets qui lui correspondent, trois, côte à côte »). Le texte est celui du
 * client inventé ; les projets sont les vrais de la plateforme, choisis par le code au prix de revient le plus proche
 * de son budget (650 k€), ceux qui ont une photo d'abord. Aucune IA.
 */
const RESUME = [
  "Antoine Morel, 52 ans, est médecin généraliste libéral à Lyon 6e, associé dans un cabinet de trois depuis 2009. Il gagne environ 180 k€ par an, sa femme, kinésithérapeute, autour de 60 k€ ; ils sont imposés dans la tranche à 41 %. Il pense lever le pied vers 62 ans et cherche à se constituer dès maintenant un complément de revenus pour la retraite : environ 2 000 € par mois dans dix ans. D'ici là, un cash-flow proche de zéro lui convient très bien.",
  "Son patrimoine tourne autour de 1,4 M€ : la résidence principale à Lyon 6e, payée, deux studios loués à Villeurbanne et un PER auquel il ne veut pas toucher. Il connaît le locatif résidentiel mais découvre le commerce : ce serait son premier achat de murs. Il nous a connus par le webinaire du 20 novembre, est resté jusqu'au bout et a posé deux questions sur la SCI à l'IS, qu'il crée avec son comptable (Fiducial), sa femme et lui comme associés.",
  "Il vise des murs de commerce occupés, à Lyon ou en première couronne (Villeurbanne, Caluire, Vénissieux), à moins de trente minutes de chez lui : il veut pouvoir passer devant. Budget de 650 k€ acte en main, jusqu'à 750 k€ si le rendement dépasse 7 % avec une enseigne ; rien sous 400 k€. Apport de 150 k€, 200 k€ s'il vend un studio ; sa banque (CIC) a donné un accord de principe à 80 % sur 20 ans le 12 décembre. Il veut 7 % brut au moins, 6,5 % pour une pharmacie ou une enseigne nationale avec un bail long. Pharmacie, boulangerie, supérette : oui. Restaurant ou bar : non, il a peur des fermetures.",
  "Le mandat de recherche est signé depuis le 14 novembre. Trois projets lui ont été présentés : le Carrefour City de Villeurbanne, trop cher ; la boulangerie de Caluire, bail trop court ; la pharmacie de Lyon 3e, qui l'intéresse vraiment. Visite le 20 décembre à 18 h, avec sa femme, qui décide avec lui et doit être là à chaque étape. Ce qui le freine : la peur d'un local vide plusieurs mois. Il faut lui expliquer le renouvellement du bail et lui envoyer les trois derniers bilans du locataire avant la visite. Paul mène le dossier, Maxime analyse les biens. Il veut signer un premier bien avant juin 2027, sans prendre un bien moyen pour tenir ce délai.",
];
const BUDGET_EXEMPLE = 650000;


/**
 * L'onglet Projets, à la place de Dossiers (17 déc. 2026, Jules : « les projets qui lui ont déjà été présentés ») : les
 * cartes de la page Projets, la plus récente d'abord, et sous chacune la date où on la lui a présentée et ce qu'il en a dit.
 * Le client inventé : trois vrais projets (après ceux du Résumé), dates et réactions inventées. Un client de Twenty : les
 * projets assignés à son e-mail (journal des assignations du 11 déc., dates d'avant estimées), sans réaction.
 */
const REACTIONS_EXEMPLE = [
  {
    le: "2026-12-15", visio: "Visio du 15 déc., 42 min, avec Paul",
    avis: "C'est le projet qui lui plaît le plus. L'emplacement le rassure, en angle de rue, à dix minutes de chez lui, et le locataire est en place depuis longtemps. Il trouve le prix juste pour le rendement. Il veut le visiter avec sa femme avant d'aller plus loin et demande les trois derniers bilans du locataire. Visite fixée au 20 décembre à 18 h.",
    mots: [
      ["12:40", "Antoine", "Là, honnêtement, c'est exactement ce que je cherche. Je passe devant tous les matins, enfin presque."],
      ["13:05", "Paul", "Le locataire est là depuis onze ans, il a renouvelé l'an dernier."],
      ["13:20", "Antoine", "Onze ans, d'accord. Ça, ça me rassure. Ce qui m'inquiétait, c'était de me retrouver avec un local vide."],
      ["18:52", "Antoine", "Avant de faire quoi que ce soit, je voudrais voir ses trois derniers bilans. Et que ma femme le voie, on décide à deux."],
      ["19:10", "Antoine", "Si les bilans tiennent, je pense qu'on peut y aller assez vite."],
    ],
  },
  {
    le: "2026-12-08", visio: "Visio du 8 déc., 25 min, avec Paul",
    avis: "Le bien lui plaît, mais il l'écarte à cause du bail : deux ans restants seulement, il en veut six au moins. Il a peur que le locataire parte à l'échéance et de devoir relouer seul. Il serait revenu dessus si le bail avait été renouvelé avant la vente.",
    mots: [
      ["06:14", "Antoine", "Le rendement est bien, oui. Mais deux ans de bail, c'est court, non ?"],
      ["06:40", "Paul", "C'est court, il faudrait négocier un renouvellement avec le locataire avant de signer."],
      ["07:02", "Antoine", "Je préfère pas. Si dans deux ans il s'en va, je me retrouve à chercher quelqu'un, et ça je sais pas faire."],
      ["11:30", "Antoine", "Si le bail avait été renouvelé avant, là je dis pas."],
    ],
  },
  {
    le: "2026-12-01", visio: "Visio du 1er déc., 18 min, avec Paul et Maxime",
    avis: "Trop cher pour lui : au-delà de sa limite de 750 k€, et il ne veut pas monter son apport en vendant un deuxième studio. Il a apprécié l'enseigne et la qualité du bail, ce qui confirme ce qu'il cherche : une enseigne nationale, mais dans son budget.",
    mots: [
      ["03:12", "Antoine", "L'enseigne, c'est top. Le bail aussi. Mais le prix, là, on est au-dessus de ce que je m'étais fixé."],
      ["03:45", "Maxime", "On peut regarder pour monter l'apport, si vous vendez un des studios."],
      ["04:01", "Antoine", "Non, un studio, d'accord, mais les deux non. Je reste à 750 maximum."],
      ["09:20", "Antoine", "Mais c'est ce genre de bien que je veux. Une enseigne comme ça, dans mon budget."],
    ],
  },
];
const AVIS_GLOBAL = [
  "Sur les trois projets qu'on lui a présentés, un seul le convainc vraiment : celui du 15 décembre, qu'il visite le 20 avec sa femme. Les deux autres ont été écartés pour des raisons claires et constantes, ce qui dessine bien ce qu'il veut.",
  "Ce qui le décide : un locataire en place depuis longtemps, une enseigne ou un bail long (six ans restants au moins), un emplacement qu'il connaît et devant lequel il peut passer. Ce qui l'arrête net : un bail court, par peur de relouer seul, et un prix au-delà de 750 k€, qu'il ne dépassera pas en vendant ses deux studios.",
  "À chaque fois, il demande les bilans du locataire et veut que sa femme soit là pour décider. Pour les prochains projets : une enseigne ou un commerce de quartier installé depuis plus de dix ans, entre 600 et 750 k€, à Lyon ou en première couronne, bilans prêts avant la visio.",
];

/** Ce qu'il a pensé d'un projet : le résumé de la visio, puis ses mots exacts, minutés, tirés de la transcription. */
function DetailPresente({ projet, r }) {
  return (
    <div className="flex flex-col gap-4 rounded-[18px] bg-carte px-5 py-4">
      <div>
        <TitreChevron>Ce qu'il en a pensé</TitreChevron>
        <p className="m-0 mt-0.5 text-[13px] text-brume">{titreSansAdresse(projet.titre, projet.adresse_complete)} · {r.visio}</p>
      </div>
      <p className="m-0 text-[15px] leading-[1.65] text-encre">{r.avis}</p>
      <div className="flex flex-col gap-2.5 border-t border-trait pt-4">
        <p className="m-0 text-[13px] text-ardoise">Ses mots, tirés de la transcription</p>
        {r.mots.map(([t, qui, mot]) => (
          <div key={t} className="grid grid-cols-[44px_72px_minmax(0,1fr)] items-baseline gap-3 text-[14.5px] leading-[1.55]">
            <span className="text-[12px] tabular-nums text-brume">{t}</span>
            <span className={`text-[13px] ${qui === "Antoine" ? "text-encre" : "text-ardoise"}`}>{qui}</span>
            <span className={qui === "Antoine" ? "text-encre" : "text-craie"}>« {mot} »</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OngletProjets({ exemple, email }) {
  const proches = useProjetsProches(BUDGET_EXEMPLE);
  const [ouvert, setOuvert] = useState(null);
  const reels = useQuery({
    queryKey: ["planche-fiche-presentes", email],
    enabled: !exemple && !!email,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await base44.request("GET", `/api/projets/assignations?du=2020-01-01&au=${new Date().toISOString().slice(0, 10)}`);
      const siennes = [...new Map((r?.lignes || []).filter((l) => l.email === email.toLowerCase() && l.existe).map((l) => [l.projet_id, l])).values()];
      const projets = await Promise.all(siennes.map((l) => base44.entities.Project.get(l.projet_id).catch(() => null)));
      return siennes.map((l, k) => ({ p: projets[k], le: l.le, estimee: l.estimee })).filter((x) => x.p);
    },
  });
  const liste = exemple
    ? (proches.data || []).slice(3, 6).map((p, k) => ({ p, le: REACTIONS_EXEMPLE[k].le, r: REACTIONS_EXEMPLE[k] }))
    : reels.data || [];
  const lecture = exemple ? proches.isLoading : reels.isLoading;
  const choisi = liste.find((x) => x.p.id === ouvert && x.r);
  return (
    <div className="flex flex-col gap-8">
      <section>
        <TitreChevron>{liste.length ? `${liste.length} projet${liste.length > 1 ? "s" : ""} présenté${liste.length > 1 ? "s" : ""}` : "Projets présentés"}</TitreChevron>
        {lecture ? <p className="m-0 mt-3 text-[14px] text-ardoise">Lecture des projets…</p>
          : !exemple && !email ? <p className="m-0 mt-3 text-[14px] text-ardoise">Pas d'e-mail sur sa fiche : impossible de retrouver ses projets.</p>
          : !liste.length ? <p className="m-0 mt-3 text-[14px] text-ardoise">Aucun projet ne lui a encore été présenté.</p>
          : (
            <>
              <div className="mt-3 grid grid-cols-3 gap-4 max-md:grid-cols-1">
                {liste.map((x) => (
                  <CarteProjet key={x.p.id} project={x.p} compacte onOuvrir={() => ouvrirProjet(x.p.id)}
                    pied={<PiedPresente le={x.le} estimee={x.estimee} ouvert={ouvert === x.p.id} onBasculer={x.r ? () => setOuvert((o) => (o === x.p.id ? null : x.p.id)) : null} />} />
                ))}
              </div>
              {/* Le « + » d'une carte ouvre dessous, sur toute la largeur, ce qu'il en a pensé (même glissade que les tuiles). */}
              <div className="grid transition-[grid-template-rows] duration-[550ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none" style={{ gridTemplateRows: choisi ? "1fr" : "0fr" }}>
                <div className="min-h-0 overflow-hidden">
                  <div className="pt-4 transition-opacity duration-[450ms]" style={{ opacity: choisi ? 1 : 0 }}>
                    {choisi && <DetailPresente projet={choisi.p} r={choisi.r} />}
                  </div>
                </div>
              </div>
            </>
          )}
      </section>
      {exemple && liste.length > 0 && <CarteTexte titre="Ce qu'il pense des projets" initial={AVIS_GLOBAL.join("\n\n")} />}
    </div>
  );
}

/**
 * L'Historique du client inventé (17 déc. 2026, Jules : « je veux l'historique ») : appels, visios, mails, signature sur une
 * seule liste ; un appel s'ouvre sur son résumé, puis « Lire la transcription ». Tout est inventé.
 */
const repl = (mots) => mots.map(([minute, nom, texte], n) => ({ n, nom, client: nom === "Antoine", minute, texte }));
const APPEL_EXEMPLE = (resume, mots) => <DetailAppel resume={resume} repliques={repl(mots)} />;
export const HISTORIQUE_EXEMPLE = [
  { id: "h1", le: "2026-12-17T10:12:00", titre: "Les trois bilans du locataire", sous: "Mail envoyé · Paul", lignes: ["Bilans 2023, 2024 et 2025 de la pharmacie, envoyés avant la visite du 20 décembre.", "Il a répondu : « Merci, je regarde ça ce week-end avec ma femme. »"] },
  { id: "h2", le: "2026-12-15T18:30:00", titre: "Visio de présentation : la pharmacie de Lyon 3e", sous: "Visio · 42 min · Paul",
    detail: APPEL_EXEMPLE(REACTIONS_EXEMPLE[0].avis, REACTIONS_EXEMPLE[0].mots) },
  { id: "h3", le: "2026-12-12T09:04:00", titre: "Accord de principe du CIC", sous: "Mail reçu · Antoine", lignes: ["80 % sur 20 ans, sous réserve du bien. Taux indicatif de 3,6 %.", "Pas de courtier pour l'instant ; il préfère rester avec sa banque."] },
  { id: "h4", le: "2026-12-11T12:20:00", titre: "La SCI à l'IS avec son comptable", sous: "Appel · 12 min · Maxime",
    detail: APPEL_EXEMPLE("Son comptable (Fiducial) prépare une SCI à l'IS, sa femme et lui associés. Il demande si la SCI doit exister avant l'offre : non, on peut faire l'offre en son nom avec faculté de substitution. Il revient sur sa peur d'un local vide ; Maxime lui explique le renouvellement du bail.", [
      ["00:40", "Antoine", "Mon comptable me dit de faire une SCI à l'IS. Il faut qu'elle soit créée avant de faire une offre ?"],
      ["01:05", "Maxime", "Pas forcément. L'offre peut être faite à votre nom, avec une faculté de substitution au profit de la SCI."],
      ["01:30", "Antoine", "D'accord, ça m'arrange. Et si le locataire part au bout du bail, je fais comment ?"],
      ["02:10", "Maxime", "Le bail se renouvelle en général ; s'il part, on reloue. Sur une pharmacie bien placée, la vacance est courte."],
    ]) },
  { id: "h5", le: "2026-12-09T18:00:00", titre: "Appel de stratégie", sous: "Visio · 55 min · Paul",
    detail: APPEL_EXEMPLE("On a posé sa stratégie : murs de commerce occupés, Lyon et première couronne, 650 k€ acte en main (750 k€ si plus de 7 % avec une enseigne), 150 k€ d'apport, 7 % brut au moins. Pharmacie, boulangerie, supérette ; ni restaurant ni bar. Il veut signer un premier bien avant juin 2027 et décide avec sa femme.", [
      ["03:15", "Paul", "Qu'est-ce que vous attendez de ce premier investissement ?"],
      ["03:30", "Antoine", "Un complément pour la retraite. Deux mille euros par mois dans dix ans, à peu près. D'ici là, je ne cherche pas à gagner de l'argent tout de suite."],
      ["11:42", "Antoine", "Un restaurant, non. J'ai vu trop de fermetures. Une pharmacie, une boulangerie, une supérette, oui."],
      ["24:10", "Paul", "Et sur le budget ?"],
      ["24:25", "Antoine", "Six cent cinquante, tout compris. Je peux aller à sept cent cinquante si c'est une enseigne et que le rendement suit."],
      ["51:02", "Antoine", "J'aimerais avoir signé quelque chose avant l'été. Mais je ne prendrai pas un bien moyen pour tenir la date."],
    ]) },
  { id: "h6", le: "2026-12-08T19:00:00", titre: "Visio de présentation : le commerce au bail court", sous: "Visio · 25 min · Paul",
    detail: APPEL_EXEMPLE(REACTIONS_EXEMPLE[1].avis, REACTIONS_EXEMPLE[1].mots) },
  { id: "h7", le: "2026-12-02T19:15:00", titre: "Appel de découverte", sous: "Appel · 30 min · Paul",
    detail: APPEL_EXEMPLE("Médecin généraliste à Lyon 6e, 52 ans, marié, deux enfants. Revenus d'environ 180 k€, patrimoine d'environ 1,4 M€ (résidence principale, deux studios, un PER). Connaît le résidentiel, découvre le commerce. Venu du webinaire du 20 novembre. Joignable sur WhatsApp après 19 h.", [
      ["00:20", "Paul", "Vous nous avez découverts par le webinaire, c'est ça ?"],
      ["00:28", "Antoine", "Oui, je suis resté jusqu'au bout. Ce qui m'a parlé, c'est la partie sur les baux commerciaux, je n'y connais rien."],
      ["06:45", "Antoine", "J'ai deux studios à Villeurbanne, ça marche bien, mais la gestion me fatigue."],
      ["27:30", "Antoine", "Le mieux pour me joindre, c'est WhatsApp, après sept heures. Jamais pendant les consultations."],
    ]) },
  { id: "h8", le: "2026-12-01T18:40:00", titre: "Visio de présentation : l'enseigne au-dessus du budget", sous: "Visio · 18 min · Paul et Maxime",
    detail: APPEL_EXEMPLE(REACTIONS_EXEMPLE[2].avis, REACTIONS_EXEMPLE[2].mots) },
  { id: "h9", le: "2026-11-28T21:12:00", titre: "Formulaire du site", sous: "Site · klocka.immo", lignes: ["« Je souhaite investir dans des murs de commerce à Lyon pour préparer ma retraite. »"] },
  { id: "h10", le: "2026-11-20T19:00:00", titre: "Webinaire « Investir dans les murs de commerce »", sous: "Webinaire · Paul", lignes: ["Présent jusqu'au bout ; deux questions sur la fiscalité en SCI à l'IS."] },
  { id: "h11", le: "2026-11-14T11:02:00", titre: "Mandat de recherche signé", sous: "Yousign · un an" },
];

export function ResumeExemple() {
  const { data } = useProjetsProches(BUDGET_EXEMPLE);
  const projets = (data || []).slice(0, 3);
  return (
    <div className="flex flex-col gap-8">
      <CarteTexte titre="Résumé" initial={RESUME.join("\n\n")} />
      <section>
        <TitreChevron>Projets qui lui correspondent</TitreChevron>
        <div className="mt-3 grid grid-cols-3 gap-4 max-md:grid-cols-1">
          {projets.map((p) => <CarteProjet key={p.id} project={p} compacte onOuvrir={() => ouvrirProjet(p.id)} />)}
          {!data && <p className="col-span-full m-0 text-[14px] text-ardoise">Lecture des projets…</p>}
        </div>
      </section>
    </div>
  );
}

export default function PlancheFicheClient() {
  const user = useUser();
  const { data } = useQuery({ queryKey: ["dashboard-equipe-clients", "tous"], queryFn: () => base44.request("GET", "/api/dashboard-equipe/clients?tous=1"), staleTime: 30_000 });
  const barre = useQuery({ queryKey: cleBarreCrm(), queryFn: lireBarreCrm, staleTime: 120_000, retry: false });
  const [version, setVersion] = useState("complete");
  const [onglet, setOnglet] = useState("Détails");
  const [choisi, setChoisi] = useState(null);
  const clients = (data?.clients || []).filter((c) => c.groupe === "en_cours");
  const c = clients.find((x) => x.id === choisi) || clients.find((x) => x.strategie) || clients[0] || null;
  const fiche = useQuery({ queryKey: ["crm-fiche", "clients", c?.id], queryFn: () => base44.request("GET", `/api/crm/ecran/clients/${c.id}`), enabled: !!c, staleTime: 30_000 });
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  const objet = (barre.data?.dossiers || []).flatMap((d) => d.objets || []).find((o) => o.singulier === "clients");
  const f = fiche.data?.fiche;
  const lignes = new Map((objet?.champs || []).map((ch) => {
    const vu = f ? valeurDe(ch, f[ch.nom], fiche.data?.liens || {}) : "";
    return [ch.nom, { nom: ch.nom, libelle: LIBELLES[ch.nom] || ch.libelle, vu, long: ["information", "remarque", "proprietes", "patrimoine"].includes(ch.nom) }];
  }));
  const exemple = version === "complete";
  const nom = exemple ? EXEMPLE_NOM : c?.nom || "";
  return (
    <div className="flex w-full flex-col gap-5 px-6 py-6 max-md:px-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="k-titre-page m-0">Fiche client</h1>
          <p className="m-0 mt-1 text-[14px] text-ardoise">Fond D et tuiles gardés. La fiche complète est celle d'un client inventé, pour juger de la densité.</p>
        </div>
        {!exemple && clients.length > 0 && (
          <select value={c?.id || ""} onChange={(e) => setChoisi(e.target.value)} aria-label="Client montré"
            className="h-9 rounded-full border border-trait bg-transparent px-3 text-[14px] text-encre outline-none">
            {clients.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select>
        )}
      </header>
      <div role="tablist" aria-label="Les versions" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VERSIONS.map(([v, mot]) => <button key={v} type="button" role="tab" aria-selected={v === version} onClick={() => setVersion(v)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{mot}</button>)}
      </div>

      {/* Le fond D : noir, fin contour, halo léger derrière le nom. */}
      <div className="relative mx-auto flex h-[calc(100dvh-190px)] min-h-[560px] w-full max-w-[940px] flex-col overflow-hidden rounded-[24px] border border-bord-doux bg-fond">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[260px]" style={{ background: HALO }} />
        <div className="relative flex min-h-0 flex-auto flex-col overflow-y-auto px-8 pb-8 pt-7 max-md:px-5">
          {/* L'en-tête à la Revolut : le nom en haut à gauche, un chevron à sa droite ; la photo à droite. */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <button type="button" className="group inline-flex max-w-full items-center gap-1.5 text-left" style={{ background: "transparent" }}>
                <span className="truncate font-titre text-[30px] font-medium leading-tight text-encre">{nom || "…"}</span>
                <ChevronRight className="h-6 w-6 flex-none text-ardoise transition-transform group-hover:translate-x-0.5" strokeWidth={2.4} />
              </button>
            </div>
            <span className="grid h-14 w-14 flex-none place-items-center overflow-hidden rounded-full font-titre text-[18px] text-encre ring-1 ring-encre/10"
              style={{ background: "linear-gradient(145deg, rgb(var(--k-halo-rgb) / 1), rgb(var(--k-halo-rgb) / 0.35))" }}>
              {!exemple && c?.photo ? <img src={c.photo} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : initialesDe(nom)}
            </span>
          </div>
          {/* Les onglets au milieu (17 déc. 2026, Jules). */}
          <div role="tablist" aria-label="Les onglets de la fiche" className="mt-6 flex items-center justify-center gap-1.5">
            {ONGLETS.map((o) => <button key={o} type="button" role="tab" aria-selected={o === onglet} onClick={() => setOnglet(o)} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{o}</button>)}
          </div>
          <div className="mt-6">
            {onglet === "Résumé" && exemple ? <ResumeExemple />
              : onglet === "Historique" && exemple ? <Historique entrees={HISTORIQUE_EXEMPLE} />
              : onglet === "Projets" ? <OngletProjets exemple={exemple} email={f?.eMail?.primaryEmail || ""} />
              : onglet !== "Détails" ? <p className="m-0 py-6 text-[14px] text-ardoise">L'onglet {onglet} : à travailler après les Détails.</p>
              : exemple ? <FicheDense />
              : fiche.isLoading || !objet ? <p className="m-0 py-6 text-[14px] text-ardoise">Lecture de la fiche dans Twenty…</p>
              : <Tuiles lignes={lignes} />}
          </div>
        </div>
      </div>
    </div>
  );
}
