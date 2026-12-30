import React, { useEffect, useMemo, useState } from "react";
import ChiffreDoux from "@/components/ui/ChiffreDoux";
import { EN_APERCU } from "@/lib/apercu";
import { base44 } from "@/api/base44Client";
import { nf, useSecteurProjet } from "./SecteurChiffres";
import { trouverVille, REFERENCES_FR } from "@/data/villes";
import { GridPatternCardBody } from "@/components/ui/card-with-grid-ellipsis-pattern";
import { TooltipProvider } from "@/components/ui/tooltip";
import CarteTransactions from "@/components/marche/CarteTransactions";
import { BlocEmplacement, BlocVille } from "@/components/outils/MarcheAffine";
import { Bloc, ValeurEditable, ValeurForcee, forcee, nombreForce, useEdition } from "./EditionEnPlace";

// L'onglet Marché (maquette « Projet Detail 1b ») : trois cartes (habitants,
// revenus, prix résidentiel), puis deux : la courbe du résidentiel, et le
// commercial comparé au marché (le prix des murs, puis le loyer, qu'on fait
// défiler). Les cartes sont sans points depuis le 15 déc. 2026.
//
// Chaque chiffre a une valeur de référence, lue chez Le Figaro pour le
// résidentiel et déduite des ventes pour la rue. Le dossier peut la
// corriger : ce qu'il porte l'emporte toujours, sinon on corrigerait dans le
// vide.

// ±20 % de la surface du bien : la même tolérance que la recherche Equimmox
// (equimmox.js, ECART_SURFACE), pour que la case affichée et la case cherchée
// se lisent sur les mêmes locaux (5 oct. 2026, demande de Jules).
export const ECART_SURFACE = 0.2;

/** La tranche de surface sur laquelle se lisent les loyers commerciaux. */
export function trancheSurface(surface) {
  const s = Number(surface) || 0;
  if (!s) return null;
  return { bas: Math.round(s * (1 - ECART_SURFACE)), haut: Math.round(s * (1 + ECART_SURFACE)), surface: Math.round(s) };
}

const pourcent = (v, decimales = 1) => (v == null ? null : `${v > 0 ? "+" : ""}${String(Number(v).toFixed(decimales)).replace(".", ",")} %`);

/**
 * Pure : la courbe du résidentiel, reconstituée à partir du prix d'aujourd'hui
 * et de ses évolutions sur un an et cinq ans. Le Figaro ne publie pas la
 * série année par année : entre deux points connus, la courbe suit un taux
 * constant. Chaque point porte le prix et l'écart, en %, au premier point.
 */
// La courbe s'arrête à la dernière année pleine (14 oct. 2026, Jules : « je ne veux pas prendre 2026 ») :
// le prix du jour y est posé, l'année en cours n'étant pas finie.
export function serieResidentielle({ prix, evo1 = null, evo5 = null, annee = new Date().getFullYear() - 1 }) {
  if (!(prix > 0)) return [];
  // Les points connus, par année : aujourd'hui, il y a un an, il y a cinq ans.
  const connus = new Map([[annee, prix]]);
  if (evo1 != null) connus.set(annee - 1, prix / (1 + evo1 / 100));
  if (evo5 != null) connus.set(annee - 5, prix / (1 + evo5 / 100));
  if (connus.size < 2) return [];
  const premiere = Math.min(...connus.keys());
  const points = [];
  for (let a = premiere; a <= annee; a += 1) {
    if (connus.has(a)) { points.push({ annee: a, prix: connus.get(a) }); continue; }
    // Entre deux points connus, un taux constant.
    const avant = Math.max(...[...connus.keys()].filter((k) => k < a));
    const apres = Math.min(...[...connus.keys()].filter((k) => k > a));
    const taux = Math.pow(connus.get(apres) / connus.get(avant), 1 / (apres - avant));
    points.push({ annee: a, prix: connus.get(avant) * Math.pow(taux, a - avant) });
  }
  const base = points[0].prix;
  return points.map((p) => ({ annee: p.annee, prix: Math.round(p.prix), evolution: Math.round(((p.prix / base) - 1) * 1000) / 10 }));
}

const CHIFFRES = { fontVariantNumeric: "tabular-nums" };
// Une baisse du prix n'est pas une alerte : le point reste gris, le signe moins suffit (13 nov. 2026, Jules : trop de couleurs).
const signe = (v) => (v < 0 ? "ardoise" : "menthe");

/**
 * Une carte de l'onglet : la carte à grille, au fond d'un onglet au repos.
 * `id` et `titre` en font un bloc qu'on masque dans l'éditeur.
 */
// Toutes sans points, au style de l'Évolution du prix résidentiel (15 déc. 2026, Jules : « enlève les points et mets le
// même style que la card Évolution du prix résidentiel »).
function CarteMarche({ id, titre, libelle = null, grille = false, className = "", children }) {
  return (
    <Bloc id={id} titre={titre} className={`min-w-0 ${className}`}>
      {/* Le nom de la carte (`libelle`, sinon `titre`) est posé dehors, en haut à gauche (29 déc. 2026, Jules). */}
      <div className="flex h-full min-w-0 flex-col gap-2.5">
        <span className="min-w-0 truncate px-1 text-[16px] font-medium text-encre">{libelle ?? titre}</span>
        {/* La carte en verre des autres onglets (.k-carte, 13 nov. 2026), sans sa grille de points. */}
        {/* Plus compacte (29 déc. 2026, Jules : « grandes pour rien ») : une seule marge de 16 px, au lieu de 12 + 24. */}
        <div className={`k-carte flex min-w-0 flex-1 flex-col ${grille ? "" : "sans-grille"}`}>
          <GridPatternCardBody className="p-4 md:p-4">{children}</GridPatternCardBody>
        </div>
      </div>
    </Bloc>
  );
}

/** L'en-tête d'une carte : le libellé à gauche, la précision à droite, un filet dessous. */
function EnTeteCarte({ precision = null }) {
  if (!precision) return null;
  return <div className="mb-2.5 text-[12.5px] text-ardoise">{precision}</div>;
}

/** Une pastille : un point de couleur et un texte court. */
function Pastille({ ton = "ardoise", children }) {
  const point = ton === "alerte" ? "bg-alerte" : ton === "menthe" ? "bg-menthe" : "bg-ardoise";
  return (
    <span className="inline-flex h-7 flex-none items-center gap-2 whitespace-nowrap rounded-full border border-trait bg-relief px-3 text-[12px] text-craie" style={CHIFFRES}>
      <span className={`h-1.5 w-1.5 flex-none rounded-full ${point}`} />{children}
    </span>
  );
}

/** Le grand chiffre d'une carte, avec son unité en petit. */
function Grand({ children, unite = null, taille = "text-[28px] max-md:text-[24px]", teinte = "text-encre" }) {
  return (
    <div className="flex items-baseline gap-1.5" style={CHIFFRES}>
      <span className={`${taille} leading-[1.1] tracking-[-0.02em] whitespace-nowrap ${teinte}`}>{children}</span>
      {unite && <span className="text-[14px] text-ardoise">{unite}</span>}
    </div>
  );
}

/** Une ligne de comparaison : point, libellé, valeur à droite, barre fine dessous (au trait de la courbe : .k-barre, index.css). */
function Comparaison({ libelle, valeur, part, accent = false }) {
  return (
    <div className="flex flex-col gap-2" style={CHIFFRES}>
      <div className="flex items-center justify-between gap-3 text-[14px]">
        <span className="flex min-w-0 items-center gap-2 text-craie">
          <span className={`h-1.5 w-1.5 flex-none rounded-full ${accent ? "bg-menthe" : "bg-ardoise"}`} />
          <span className="truncate">{libelle}</span>
        </span>
        <span className={`whitespace-nowrap ${accent ? "text-menthe" : "text-encre"}`}>{valeur}</span>
      </div>
      <div className="k-barre-rail h-1.5 rounded-full bg-encre/10">
        <div className={`k-barre h-1.5 rounded-full ${accent ? "bg-menthe" : "bg-ardoise"}`} style={{ width: `${Math.max(0, Math.min(100, part * 100))}%` }} />
      </div>
    </div>
  );
}

function Habitants({ habitants, agglomeration, contexte }) {
  return (
    <CarteMarche id="marche-habitants" titre="Habitants" className="flex-[1_1_260px]">
      <EnTeteCarte precision={agglomeration ? "agglomération" : null} />
      <Grand><ValeurEditable champ="ville_habitants_agglo">{habitants > 0 ? nf.format(habitants) : "—"}</ValeurEditable></Grand>
      {contexte && <div className="mt-auto pt-4"><Pastille ton="menthe"><ValeurForcee cle="marche_contexte" type="text">{contexte}</ValeurForcee></Pastille></div>}
    </CarteMarche>
  );
}

function Revenus({ revenu, nomVille, reference }) {
  // Un projet neuf, en édition : la carte vide, des tirets, aucun écart inventé.
  const ecart = revenu > 0 ? ((revenu / reference) - 1) * 100 : null;
  const vf = useEdition()?.valeurs;
  const plafond = Math.max(revenu, reference);
  const arrondi = Math.round(revenu / 100) * 100;
  return (
    <CarteMarche id="marche-revenus" titre="Revenus" className="flex-[1_1_300px]">
      {/* L'écart se force aussi (14 oct. 2026, Jules : « chaque chiffre modifiable »). */}
      <EnTeteCarte precision={<><ValeurForcee cle="revenu_ecart" type="text">{forcee(vf, "revenu_ecart") || (ecart != null ? pourcent(ecart) : "—")}</ValeurForcee> vs. France</>} />
      <Grand>{revenu > 0 ? "≈" : ""}<ValeurEditable champ="ville_revenu_median">{revenu > 0 ? `${nf.format(arrondi)} €` : "—"}</ValeurEditable></Grand>
      <div className="mt-4 flex flex-col gap-3">
        <Comparaison libelle={<ValeurEditable champ="ville_secteur_champ1" type="text">{nomVille || "Ville"}</ValeurEditable>} valeur={<ValeurEditable champ="ville_revenu_median">{revenu > 0 ? `${nf.format(arrondi)} €` : "—"}</ValeurEditable>} part={revenu / plafond} accent />
        <Comparaison libelle="France" valeur={<ValeurForcee cle="revenu_france">{`${nf.format(reference)} €`}</ValeurForcee>} part={reference / plafond} />
      </div>
    </CarteMarche>
  );
}

function PrixResidentiel({ prix, evo1, evo5, zone = false }) {
  // Une zone choisie à la main garde ses chiffres sur elle : une correction s'y écrit, pas dans les cases du dossier.
  const ch = (dossier, cle) => (zone ? `residentiel_zone.${cle}` : dossier);
  return (
    <CarteMarche id="marche-residentiel" titre="Prix résidentiel" className="flex-[1_1_260px]">
      <EnTeteCarte precision="secteur" />
      <Grand unite={prix > 0 ? "€/m²" : undefined}><ValeurEditable champ={ch("marche_rue_prix_m2", "prix_m2")}>{prix > 0 ? nf.format(prix) : "—"}</ValeurEditable></Grand>
      {(evo1 != null || evo5 != null) && (
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {evo1 != null && <Pastille ton={signe(evo1)}><ValeurEditable champ={ch("marche_evolution_1an", "evo1")}>{pourcent(evo1)}</ValeurEditable> sur 1 an</Pastille>}
          {evo5 != null && <Pastille ton={signe(evo5)}><ValeurEditable champ={ch("marche_evolution_5ans", "evo5")}>{pourcent(evo5)}</ValeurEditable> sur 5 ans</Pastille>}
        </div>
      )}
    </CarteMarche>
  );
}

// La courbe du résidentiel au dessin du Patrimoine net du simulateur (5 déc. 2026, Jules : « l'évolution du prix
// résidentiel, comme dans le simulateur, le patrimoine ») : en tête l'année et le prix au m², qui glisse d'une année à
// l'autre (ChiffreDoux), la variation sur la période en `pos` ou `neg` ; la courbe lissée en `encre` avec sa lueur, l'aire
// en dégradé qui s'efface vers le bas ; au survol, un trait vertical qui s'efface en haut et en bas, un point plein sur la
// courbe, l'en-tête dit l'année survolée ; la souris partie, tout revient en fondu sur la dernière année.
const GLISSE_COURBE = { transition: "left .45s cubic-bezier(.22,1,.36,1), top .45s cubic-bezier(.22,1,.36,1), opacity .35s ease" };
function cheminLisseCourbe(pts) {
  if (pts.length < 2) return "";
  let c = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    c += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return c;
}
/**
 * La zone du résidentiel, à droite du titre de la courbe (15 déc. 2026, Jules : « au lieu de mettre quartier Montsouris,
 * on va mettre la ville de Paris ; en mode édition on peut juste l'éditer, ça va juste recalculer le truc »). Hors
 * éditeur, le nom seul. Dans l'éditeur, un clic ouvre une case : un quartier de la ville du projet ou une commune, lus
 * chez Le Figaro (server/residentiel-zone.js) ; vide, on revient au quartier de l'adresse.
 */
function ZoneResidentiel({ nom, periode, projetId }) {
  const edition = useEdition();
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState("");
  const [lecture, setLecture] = useState(false);
  const [erreur, setErreur] = useState(null);
  const libelle = `${nom ? `${nom} · ` : ""}${periode}`;
  if (!edition?.onChamp || !projetId) return libelle;
  const valider = async () => {
    const z = texte.trim();
    if (!z) { edition.onChamp("residentiel_zone", null, true); setOuvert(false); return; }
    setLecture(true); setErreur(null);
    try {
      const r = await base44.request("GET", `/api/projects/${projetId}/residentiel-zone?zone=${encodeURIComponent(z)}`);
      edition.onChamp("residentiel_zone", r, true);
      setOuvert(false);
    } catch (e) { setErreur(e?.message || "Le Figaro ne répond pas."); }
    setLecture(false);
  };
  if (!ouvert) {
    return (
      <button type="button" title="Changer la zone : un quartier ou une ville" onClick={() => { setTexte(nom || ""); setErreur(null); setOuvert(true); }}
        className="rounded-[4px] underline decoration-dotted underline-offset-4 hover:text-encre">{libelle}</button>
    );
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-2">
        <input autoFocus value={texte} disabled={lecture} placeholder="Quartier ou ville" aria-label="Zone du prix résidentiel"
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") valider(); if (e.key === "Escape") setOuvert(false); }}
          className="h-8 w-[200px] rounded-[8px] border border-trait bg-relief px-2.5 text-[13px] text-encre outline-none focus:border-bord-vif" />
        <button type="button" disabled={lecture} onClick={valider} className="h-8 rounded-[8px] bg-encre px-3 text-[13px] text-fond disabled:opacity-60">{lecture ? "Je lis…" : "OK"}</button>
      </span>
      {erreur && <span role="alert" className="max-w-[300px] text-right text-[12px] text-alerte">{erreur}</span>}
    </span>
  );
}

function Evolution({ serie, nom, projetId = null }) {
  const [survol, setSurvol] = useState(null);
  const [derniere, setDerniere] = useState(null);
  useEffect(() => { if (survol != null) setDerniere(survol); }, [survol]);
  if (serie.length < 2) return null;
  const valeurs = serie.map((p) => p.prix);
  const brut = { bas: Math.min(...valeurs), haut: Math.max(...valeurs) };
  const marge = Math.max(50, Math.round((brut.haut - brut.bas) * 0.18));
  const haut = brut.haut + marge;
  const bas = brut.bas - marge;
  const L = 1000, H = 260;
  const px = (k) => ((k + 0.5) / serie.length) * L;
  const py = (v) => H - ((v - bas) / (haut - bas)) * H;
  const pts = serie.map((p, k) => [px(k), py(p.prix)]);
  const ligne = cheminLisseCourbe(pts);
  const aire = `${ligne} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z`;
  const premier = serie[0];
  const dernier = serie[serie.length - 1];
  const vu = survol != null ? serie[survol] : null;
  const montre = vu || dernier;
  const variation = ((montre.prix / premier.prix) - 1) * 100;
  const suivre = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const k = Math.round(((e.clientX - r.left) / r.width) * serie.length - 0.5);
    setSurvol(Math.max(0, Math.min(serie.length - 1, k)));
  };
  return (
    <CarteMarche id="marche-evolution" titre="Évolution du prix résidentiel" grille={false} className="flex-[2_1_520px]">
      {/* La zone et la période à droite, sur la ligne de « Prix au m² » (29 déc. 2026, Jules). */}
      <div className="flex items-baseline justify-between gap-3 text-[13px] text-ardoise">
        <span>Prix au m², {montre.annee}</span>
        <span className="min-w-0 text-right text-[12.5px]"><ZoneResidentiel nom={nom} periode={`${premier.annee} – ${dernier.annee}`} projetId={projetId} /></span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span className="k-nombre" style={{ fontSize: 26 }}>
          <ChiffreDoux valeur={montre.prix} format={(n) => nf.format(Math.round(n))} />
          <span style={{ fontSize: 15, color: "var(--k-secondary)" }}> €/m²</span>
        </span>
        {montre !== premier && (
          <span className="text-[13px]" style={{ color: variation >= 0 ? "var(--k-pos)" : "var(--k-neg)" }}>
            {variation >= 0 ? "▲" : "▼"} {pourcent(variation)} depuis {premier.annee}
          </span>
        )}
      </div>
      <div className="relative mt-3 h-[180px] cursor-crosshair max-md:h-[150px]" onMouseMove={suivre} onMouseLeave={() => setSurvol(null)}>
        <svg viewBox={`0 0 ${L} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="kEvolutionResidentielAire" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0.14 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <path d={aire} fill="url(#kEvolutionResidentielAire)" />
          <path d={ligne} fill="none" stroke="rgb(var(--k-encre-rgb))" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke"
            style={{ filter: "drop-shadow(0 0 6px rgb(var(--k-encre-rgb) / 0.35))" }} />
        </svg>
        {/* Le point de départ, cerclé, comme les repères du Patrimoine net. */}
        <span className="absolute h-[11px] w-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full" title={`${premier.annee} · ${nf.format(premier.prix)} €/m²`}
          style={{ left: `${(pts[0][0] / L) * 100}%`, top: `${(pts[0][1] / H) * 100}%`, background: "var(--k-bg)", boxShadow: "inset 0 0 0 2px rgb(var(--k-encre-rgb))" }} />
        {derniere != null && serie[derniere] && (
          <>
            <span className="pointer-events-none absolute -bottom-2 -top-2 w-px -translate-x-1/2"
              style={{ ...GLISSE_COURBE, opacity: vu ? 1 : 0, left: `${(pts[derniere][0] / L) * 100}%`, background: "linear-gradient(rgb(var(--k-encre-rgb) / 0), rgb(var(--k-encre-rgb) / 0.55) 30%, rgb(var(--k-encre-rgb) / 0.55) 70%, rgb(var(--k-encre-rgb) / 0))" }} />
            <span className="pointer-events-none absolute h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ ...GLISSE_COURBE, opacity: vu ? 1 : 0, left: `${(pts[derniere][0] / L) * 100}%`, top: `${(pts[derniere][1] / H) * 100}%`, background: "rgb(var(--k-encre-rgb))", boxShadow: "0 0 0 4px rgb(var(--k-encre-rgb) / 0.12)" }} />
          </>
        )}
      </div>
      <div className="relative mt-3 h-4 text-[12px] text-ardoise">
        {serie.map((p, k) => (
          <span key={p.annee} className={`absolute -translate-x-1/2 whitespace-nowrap transition-colors ${survol === k ? "text-encre" : ""}`} style={{ left: `${(pts[k][0] / L) * 100}%` }}>{p.annee}</span>
        ))}
      </div>
      {/* Plus de ligne « Courbe reconstituée… » en bas (29 déc. 2026, Jules : « enlève toute cette ligne en bas »). */}
    </CarteMarche>
  );
}

function Commercial({ loyerAutour, loyerProjet, nom, equimmox = null, enEdition = false }) {
  const vf = useEdition()?.valeurs;
  // Le loyer seul : le prix des murs n'a pas de source fiable à l'échelle
  // d'une rue (6 oct. 2026, demande de Jules). En édition, la carte reste,
  // vide, pour être remplie.
  if (!enEdition && !(loyerAutour > 0) && !(loyerProjet > 0)) return null;
  const c = { cle: "loyer", precision: "loyer au m² / an", unite: "€/m²/an", autour: loyerAutour, projet: loyerProjet };
  // Chaque chiffre se modifie au clic : « Autour » dans les champs du
  // panneau Marché, « Le projet » en valeur forcée (il se déduit du Simulateur).
  const forcer = (qui, texte) => (qui === "autour"
    ? <ValeurEditable champ="marche_loyer_autour">{texte}</ValeurEditable>
    : <ValeurForcee cle={`commercial_${c.cle}_projet`}>{texte}</ValeurForcee>);
  const plafond = Math.max(c.autour, c.projet) || 1;
  const ecart = c.autour > 0 && c.projet > 0 ? ((c.projet / c.autour) - 1) * 100 : null;
  const valeur = (v) => (v > 0 ? `${nf.format(Math.round(v))} ${c.unite}` : "—");
  return (
    <CarteMarche id="marche-commercial" titre="Commercial" className="flex-[1_1_300px]"
      libelle={<>Commercial{nom ? <> · <ValeurForcee cle="commercial_rue" type="text">{nom}</ValeurForcee></> : ""}</>}>
      <EnTeteCarte precision={c.precision} />
      {ecart != null && (
        <div className="mb-4 flex flex-col gap-1">
          <span className="text-[13px] text-ardoise">Écart avec le marché</span>
          <Grand taille="text-[36px] max-md:text-[30px]" teinte="text-menthe"><ValeurForcee cle="commercial_ecart" type="text">{forcee(vf, "commercial_ecart") || pourcent(ecart, 0)}</ValeurForcee></Grand>
        </div>
      )}
      <div className="flex flex-col gap-3">
        <Comparaison libelle="Autour" valeur={forcer("autour", valeur(c.autour))} part={c.autour / plafond} />
        <Comparaison libelle="Le projet" valeur={forcer("projet", valeur(c.projet))} part={c.projet / plafond} accent />
      </div>
      {/* Plus de ligne « … sous le loyer autour » en bas (29 déc. 2026, Jules : « enlève toute cette ligne en bas »). */}
      {equimmox && (
        <span className={`mt-auto pt-4 text-[12px] leading-[1.5] text-ardoise`}>
          {equimmox.loyer_source === "Data-B"
            ? `Estimation Data-B ${equimmox.maille === "rue" ? "de la rue" : equimmox.maille === "ville" ? "de la ville" : "du quartier"}, tous locaux confondus : Equimmox n'a pas constaté de bail comparable à 500 m.`
            : equimmox.du_marche
              ? `Baux constatés par Equimmox à ${equimmox.rayon || "500 m"}, la lecture de la partie Marché du dossier.`
              : `Baux constatés par Equimmox à ${equimmox.rayon || "500 m"}${equimmox.surface_min && equimmox.surface_max ? `, locaux de ${nf.format(equimmox.surface_min)} à ${nf.format(equimmox.surface_max)} m²` : ""}.`}
        </span>
      )}
    </CarteMarche>
  );
}

/**
 * L'Emplacement du dossier (13 nov. 2026, Jules : « la vacance dans une partie du projet, la rotation du local avec les
 * exploitants, le passage, le pourcentage d'enseignes nationales ») : le dessin de l'Analyse (BlocEmplacement), lu dans
 * la partie Marché du dossier par le serveur (emplacementDuProjet, dans marcheDuProjet), seulement ses parties lues. Les filets des parties
 * vont jusqu'au bord de la carte : la grille rattrape le retrait du corps.
 */
function Emplacement({ e, transactions = null }) {
  const edition = useEdition();
  const vf = edition?.valeurs;
  const pts = Object.fromEntries(e.points.map((p) => [p.cle, p]));
  const le = e.le ? new Date(e.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null;
  // La phrase de tête se corrige au clic (29 déc. 2026, Jules) : ce que l'équipe écrit l'emporte sur la phrase calculée.
  const rendreVerdict = (texte) => <ValeurForcee cle="emplacement_verdict" type="text">{forcee(vf, "emplacement_verdict") || texte}</ValeurForcee>;
  return (
    <CarteMarche id="marche-emplacement" titre="Emplacement" grille={false} className="w-full">
      {/* « lu le … » pour l'équipe seulement (29 déc. 2026, Jules) : le client n'en a pas besoin. */}
      <EnTeteCarte precision={edition?.onChamp && le ? `lu le ${le}` : null} />
      <TooltipProvider delayDuration={100}><BlocEmplacement pts={pts} rue={e.rue} transactions={transactions} rendreVerdict={rendreVerdict} partie={(id, titre, el) => <Bloc key={id} id={id} titre={titre}>{el}</Bloc>} /></TooltipProvider>
    </CarteMarche>
  );
}

// Prix et Loyer restent dans l'Analyse, plus sur le projet (25 nov. 2026, Jules : « dans le projet, partie Marché, je ne
// veux plus voir prix et loyer ; on garde tout en partie Analyse »).
const BLOCS_DOSSIER = { ville: ["Ville", BlocVille] };

/**
 * Une partie du Marché du dossier sur la page du projet (14 nov. 2026, Jules : « les trucs qu'on a faits dans les parties
 * du Marché de l'analyse, dans les sous-parties du projet », « il faut vraiment que ça se mette à jour
 * automatiquement ») : le dessin de l'Analyse (Ville ; le Locataire retiré le 22 nov. 2026, Prix et Loyer le 25 nov.), sa dernière lecture, relue par le serveur
 * à chaque ouverture (marcheDuProjet) ; masquable pour le client comme l'Emplacement. Rien sans dossier ni lecture.
 */
export function PartieDuDossier({ outil, donnees }) {
  const m = donnees?.marche?.[outil];
  if (!m?.points?.length) return null;
  const [titre, Dessin] = BLOCS_DOSSIER[outil];
  const pts = Object.fromEntries(m.points.map((p) => [p.cle, p]));
  const le = m.le ? new Date(m.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null;
  return (
    <CarteMarche id={`marche-dossier-${outil}`} titre={titre} grille={false} className="w-full">
      <EnTeteCarte precision={le ? `lu le ${le}` : null} />
      <div>
        <TooltipProvider delayDuration={100}><Dessin pts={pts} /></TooltipProvider>
      </div>
    </CarteMarche>
  );
}

export default function MarcheProjet({ project, isPublic = false, loyerM2 = 0, equipe = false }) {
  const { data: lus } = useSecteurProjet(project, !isPublic);
  // Le lien public n'interroge pas le serveur : la fiche gardée vient avec le projet.
  const donnees = isPublic ? project.secteur || null : lus;
  const r = donnees?.residentiel;
  const rue = donnees?.rue;
  const ville = useMemo(() => trouverVille(project.adresse_complete || ""), [project.adresse_complete]);

  // Ce que le dossier porte l'emporte sur la source, à condition qu'il porte
  // quelque chose : le formulaire écrit 0 dans les cases vides, et un zéro
  // affiché à la place d'une évolution connue serait un mensonge.
  const duDossier = (valeur, source) => (Number(valeur) ? Number(valeur) : source ?? null);
  const habitants = Number(project.ville_habitants_agglo) || donnees?.agglomeration?.population || ville?.pop || 0;
  const revenuFrance = nombreForce(project, "revenu_france") ?? REFERENCES_FR.revenuMedian;
  const agglomeration = !Number(project.ville_habitants_agglo) && !!donnees?.agglomeration?.population;
  // La commune saisie dans le panneau l'emporte sur celle lue dans l'adresse.
  const nomVille = project.ville_secteur_champ1 || ville?.nom || null;
  const revenu = Number(project.ville_revenu_median) || ville?.revenu || 0;

  // Pas de repli sur marche_prix_m2_median : c'est le prix des murs
  // commerciaux, il s'affichait sous « Prix résidentiel ».
  // Une zone choisie à la main dans l'éditeur (residentiel_zone, 15 déc. 2026) l'emporte : ses chiffres sont ceux de la zone.
  const zone = Number(project.residentiel_zone?.prix_m2) > 0 ? project.residentiel_zone : null;
  const nombreOuNul = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const prixResidentiel = zone ? Number(zone.prix_m2) : Number(project.marche_rue_prix_m2) || r?.prix_m2 || 0;
  const evo1 = zone ? nombreOuNul(zone.evo1) : duDossier(project.marche_evolution_1an, r?.evolution_1_an?.valeur);
  const evo5 = zone ? nombreOuNul(zone.evo5) : duDossier(project.marche_evolution_5ans, r?.evolution_5_ans?.valeur);
  const serie = useMemo(() => serieResidentielle({ prix: prixResidentiel, evo1, evo5 }), [prixResidentiel, evo1, evo5]);

  // Le loyer autour : Equimmox seul (500 m, ±20 % de surface), sauf une
  // correction à la main dans l'éditeur, qui l'emporte. Ni ALX, ni les
  // fourchettes recopiées du dossier.
  const corrige = Number(project.marche_loyer_autour) || 0;
  const loyerAutour = corrige || rue?.loyer_m2_an || 0;
  const equimmox = !corrige && rue?.loyer_m2_an ? rue : null;
  const loyerProjet = nombreForce(project, "commercial_loyer_projet") ?? loyerM2;
  const nomRue = forcee(project, "commercial_rue") || rue?.nom || null;

  const contexte = forcee(project, "marche_contexte") || (nomVille ? `Ville · ${nomVille}` : agglomeration && donnees?.agglomeration?.nom ? `Agglomération · ${donnees.agglomeration.nom}` : null);
  // Plus de titre « Marché » au-dessus des cartes (29 déc. 2026, Jules) : l'onglet le dit déjà. Reste la source, à droite.
  const entete = prixResidentiel > 0 ? <div className="text-right text-[12px] text-ardoise">Source : Le Figaro Immobilier</div> : null;

  // En édition, toutes les cartes restent, vides, pour être remplies au clic :
  // un projet qu'on vient de créer montre sa page, pas un vide.
  const enEdition = !!useEdition()?.onChamp;
  const rienDuTout = !habitants && !revenu && !prixResidentiel && !loyerAutour && !loyerProjet;
  const duDossierLu = !!donnees?.emplacement?.points?.length || !!donnees?.marche?.ville?.points?.length;
  if (rienDuTout && !enEdition && !duDossierLu) return null;

  return (
    <div className="flex flex-col gap-4">
      {entete}
      {(enEdition || habitants > 0 || revenu > 0 || prixResidentiel > 0) && (
        <div className="flex flex-wrap gap-4">
          {(enEdition || habitants > 0) && <Habitants habitants={habitants} agglomeration={agglomeration} contexte={contexte} />}
          {(enEdition || revenu > 0) && <Revenus revenu={revenu} nomVille={nomVille} reference={revenuFrance} />}
          {(enEdition || prixResidentiel > 0) && <PrixResidentiel prix={serie.length ? serie[serie.length - 1].prix : prixResidentiel} evo1={evo1} evo5={evo5} zone={!!zone} />}
        </div>
      )}
      {(enEdition || serie.length > 1 || loyerAutour > 0 || loyerProjet > 0) && (
        <div className="flex flex-wrap gap-4">
          <Evolution serie={serie} nom={zone ? zone.nom : r?.nom} projetId={isPublic ? null : project.id} />
          <Commercial loyerAutour={loyerAutour} loyerProjet={loyerProjet} nom={nomRue} equimmox={equimmox} enEdition={enEdition} />
        </div>
      )}
      <PartieDuDossier outil="ville" donnees={donnees} />
      {/* Une seule carte (24 nov. 2026, Jules) : les transactions sont un onglet de la carte de l'Emplacement. */}
      {/* Pas en aperçu (page Projets, 7 déc. 2026), ni les transactions : leurs cartes chargent des fonds Google à chaque survol. */}
      {!EN_APERCU && donnees?.emplacement?.points?.length > 0 && <Emplacement e={donnees.emplacement} transactions={!isPublic && project.adresse_complete ? { adresse: project.adresse_complete, avecMurs: equipe } : null} />}
      {/* Les transactions autour du commerce (17 nov. 2026, Jules : « cette carte se voit aussi dans le projet ») : sous le
          Prix dans l'Analyse ; un bloc qu'on masque dans l'éditeur. Pas sur le lien public, qui n'interroge pas le serveur. */}
      {!EN_APERCU && !isPublic && project.adresse_complete && !(donnees?.emplacement?.points?.length > 0 && donnees.emplacement.rue?.adresse) && (
        <CarteMarche id="marche-transactions" titre="Transactions autour" grille={false} className="w-full">
          {/* Les ventes de murs pour l'équipe seulement, jamais dans la vue client (24 nov. 2026, Jules). */}
          <EnTeteCarte precision={equipe ? "cessions de fonds et ventes de murs à 500 m" : "cessions de fonds de commerce à 500 m"} />
          <CarteTransactions adresse={project.adresse_complete} hauteur={440} avecMurs={equipe} />
        </CarteMarche>
      )}
    </div>
  );
}
