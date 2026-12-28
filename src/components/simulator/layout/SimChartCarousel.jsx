import React, { useEffect, useMemo, useState } from "react";
import { milliers, decimal } from "@/lib/chiffres";
import ChiffreDoux from "@/components/ui/ChiffreDoux";

// Les graphiques du simulateur à la maquette (4 déc. 2026, Jules, Klocka-page-simulateur.html) : le titre hors de la
// carte suit le graphique affiché, un segmented « Création de richesse / Patrimoine net » à sa droite ; la carte en verre
// (rayon 24, liseré doux). Dessinés à la main (barres et courbe), aux jetons seuls, pour suivre le thème clair.
// Les calculs ne bougent pas : tout vient de `calculs` (tableauAnnuel, indicateurs). SimHeroChart reste pour la page
// publique, qui l'appelle à part.

const GRAPHIQUES = [
  { id: "richesse", bouton: "Création de richesse", titre: "Création de richesse" },
  { id: "patrimoine", bouton: "Patrimoine net", titre: "Patrimoine net" },
];

const ENCRE = "var(--k-ink)";
// La teinte du prix du bien dans l'anneau du Budget total, reprise par les barres du capital.
// La bande gardée au-dessus des barres de la Création de richesse, pour les valeurs de l'année la plus haute.
// 80 px (6 déc. 2026, Jules : « remonte le graphique, il est trop loin du haut ») : au-dessus des plus hautes barres, les
// valeurs débordent dans la marge de l'en-tête, vide à droite.
// 104 px (même jour, l'en-tête du grand chiffre retiré) : sa place va aux barres, 232 px au lieu de 180 ; la bande
// garde juste la hauteur des valeurs de la plus haute barre.
const BANDE = 104;
// L'écart entre les valeurs de l'année et le haut de sa barre (6 déc. 2026, Jules : « plus haut, c'est trop collé », puis « encore trop ») : 48 px.
const ECART = 48;
// Le glissement d'une année à l'autre, trait, point et bulle (5 déc. 2026, Jules : « beaucoup plus soft »).
// Tout glisse en 700 ms sur la courbe lente (6 déc. 2026, Jules : « beaucoup plus smooth, vraiment doux, partout ;
// quand le simulateur change, que ça change plus soft ») : le trait, les points, les valeurs, et les courbes elles-mêmes.
const DOUX_MS = "700ms cubic-bezier(.22,1,.36,1)";
const GLISSE = { transition: `left ${DOUX_MS}, top ${DOUX_MS}, opacity .45s ease, transform ${DOUX_MS}` };
/** Une courbe qui se transforme au lieu de sauter quand les chiffres changent (propriété CSS `d`, même nombre de points). */
function Trace({ d, style, ...reste }) {
  return <path d={d} style={{ d: d ? `path("${d}")` : undefined, transition: `d ${DOUX_MS}`, ...style }} {...reste} />;
}
// Le trait des curseurs du panneau de gauche (26 déc. 2026, Jules : « le trait du capital remboursé et de l'autre
// graphique du même style que dans le panneau des champs ») : 2 px, `encre` à 85 %, la lueur fine des curseurs
// (SimSlider.jsx) ; le point, comme la poignée : 14 px plein, même lueur.
const TRAIT_CURSEUR = "rgb(var(--k-encre-rgb) / .85)";
const LUEUR_CURSEUR = { filter: "drop-shadow(0 0 2px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)))) drop-shadow(0 0 5.5px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1))))" };
const POIGNEE = "0 0 2px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1))), 0 0 5.5px rgb(var(--k-encre-rgb) / calc(.4 * var(--k-halo, 1)))";
const NEG = "var(--k-neg)";
const TRAIT = "var(--k-divider)";

/** Un montant signé, le nombre puis l'unité en gris ; en millions dès un million si `court`. */
// Le grand chiffre d'un graphique, à la police du chiffre au centre du Budget total (5 déc. 2026, Jules : « Richesse créée
// et Patrimoine net à la revente, la même police que le chiffre du Budget total, que tout soit homogène ») : DM Sans 24,
// chasse serrée, l'euro en `ardoise` 14.
function GrandChiffre({ children }) {
  return (
    <span className="whitespace-nowrap font-titre text-[24px] tracking-[-0.02em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>
      {children}<span className="text-[14px] text-ardoise"> €</span>
    </span>
  );
}

function Montant({ v, taille = 16, unite = 11, court = false, couleur = null }) {
  const n = Math.round(Number(v) || 0);
  const signe = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  const [nombre, u] = court && abs >= 1_000_000 ? [decimal(abs / 1_000_000, 2), "M €"] : [milliers(abs), "€"];
  return (
    <span className="k-nombre" style={{ fontSize: taille, color: couleur || undefined }}>
      {signe}{nombre}<span style={{ fontSize: unite, color: "var(--k-secondary)" }}>{" "}{u}</span>
    </span>
  );
}

// Un pas « rond » pour les graduations (10, 20, 25, 50 × 10^n).
function pasRond(v) {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const r = v / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}
const reperesAxe = (n) => [1, 5, 10, 15, 20, 25, 30].filter((a) => a <= n);


// Les repères de l'apport à droite du grand chiffre (6 déc. 2026, variante A de la planche) : le mot en `ardoise` 13,
// l'année au dessin du grand chiffre, allumée d'emblée en `encre` (Jules : « illumine les chiffres ») ; survoler un
// repère allume son année dans le graphique.
function ReperesApport({ reperes, onIci }) {
  if (!reperes.length) return null;
  return (
    <div className="flex gap-7">
      {reperes.map((m) => (
        <div key={m.titre} className="cursor-default" onMouseEnter={() => onIci(m.an)} onMouseLeave={() => onIci(null)}>
          <div className="text-[13px] text-ardoise">{m.titre}</div>
          <div className="mt-1 whitespace-nowrap font-titre text-[24px] leading-[30px] tracking-[-0.02em] text-encre">An {m.an}</div>
        </div>
      ))}
    </div>
  );
}

const reperesApport = (ind, nbAns) => [
  ind.anneeRecuperationApport && { an: ind.anneeRecuperationApport, mot: "Récupération de l'apport", titre: "Apport récupéré" },
  ind.anneeDoubleApport && { an: ind.anneeDoubleApport, mot: "Double de l'apport", titre: "Apport doublé" },
].filter((m) => m && m.an >= 1 && m.an <= nbAns);

// La Création de richesse à la maquette de Jules (5 déc. 2026, captures : « voici l'effet que je veux quand on passe la
// souris dessus », puis le graphique entier). En tête, la richesse créée sur la durée en grand et « ▲ ×5,3 votre apport »
// en vert ; dessous, pour chaque année, le capital remboursé (encre) et le cash-flow (la Couleur choisie, au-dessus ou
// au-dessous de 0), des barres fines qui luisent, sans axe ni grille, la ligne de 0 en pointillés ; « Fin du crédit » en
// pointillés verticaux après la dernière échéance ; les années An 1, An 5… dessous. Au survol d'une année, ses barres
// s'allument, les autres s'effacent, un trait vertical la marque et une bulle donne An N, Capital, Cash-flow (rouge s'il
// est négatif). En pied, sous un filet, les trois totaux : capital remboursé et effort de trésorerie (ou cash-flow)
// pendant le crédit, cash-flow après le crédit.
// Les dessins du signe du cash-flow (6 déc. 2026, Jules : « il faut qu'on voie que c'est positif et que c'est négatif ;
// teste différentes manières ») : essayés sur la planche /PlancheCashFlow ; Jules choisit « voile » le même jour (« la
// piste A est très bien », en dégradé) ; puis la piste 4 de l'axe, « abscisse », l'axe en blanc (« mets dans le main ») :
// c'est le dessin de l'écran. « voile » : le voile vert au-dessus de 0, rouge au-dessous ; « trait » : le trait seul, vert puis rouge,
// le 0 nommé ; « barres » : le cash-flow en barres fines vertes ou rouges sous la courbe du capital ; « etages » : le
// capital en haut, le cash-flow dans son propre étage, centré sur son 0.
export const VARIANTES_CASH_FLOW = ["courbes", "voile", "trait", "barres", "etages"];

function Richesse({ calculs, anneeRevente, jusqua = null, variante = "abscisse", remplir = false }) {
  // Le capital à l'encre, le cash-flow à la Couleur (les barres de l'anneau du Budget total, puis des courbes le 6 déc.).
  const CASH_FLOW = "rgb(var(--k-couleur-rgb))";
  // Le positif à la Couleur choisie (6 déc. 2026, Jules : « le vert remplacé par la couleur système ») : le chiffre et la
  // ligne ; seul le voile garde un peu de vert (positif) et de rouge (négatif).
  const POS = CASH_FLOW;
  const signe = variante !== "courbes";
  // Les pistes de l'axe (6 déc. 2026, Jules : « je n'arrive pas à faire comprendre que c'est positif ou négatif ; plus
  // marquer la ligne d'abscisse, enlever le vert et le rouge ») : le cash-flow d'une seule couleur, le 0 en vrai axe.
  // « axe » : l'axe et ses deux sens nommés ; « zone » : le dessous de 0 teinté, nommé ; « etiquettes » : la première
  // et la dernière année écrites au bout de la courbe ; « abscisse » : les années posées sur l'axe du 0.
  // « etages-axe » : le cash-flow dans son propre étage (sa propre échelle), sous un axe du 0 marqué et nommé : à côté du
  // capital, un cash-flow de −13 800 € n'était qu'une bande de quelques pixels au ras du bas.
  const axeFort = ["axe", "zone", "etiquettes", "abscisse", "etages-axe"].includes(variante);
  const uid = React.useId().replace(/:/g, "");
  // Une année est allumée dès l'arrivée, et la dernière survolée le reste quand la souris s'en va
  // (5 déc. 2026, Jules : « on doit arriver avec ça direct ; ça reste sur la dernière année touchée »).
  const [survolee, setIci] = useState(null);
  const d = useMemo(() => {
    // La projection jusqu'à l'horizon choisi (6 déc. 2026, Jules : « ça s'arrête à l'an 20 ; un bouton 20 / 25 »).
    const tout = calculs.horizonAffichage || Math.max(1, calculs.tableauAnnuel.length - 1) || anneeRevente;
    const n = Math.max(1, Math.min(tout, jusqua || tout));
    const rows = calculs.tableauAnnuel.slice(1, n + 1).map((r) => ({
      annee: r.annee,
      capital: Math.round(Math.abs(r.capitalRembourse || 0)),
      cf: Math.round(r.cashFlowAnnuel || 0),
    }));
    // La fin du crédit : la dernière année où du capital se rembourse.
    let finCredit = 0;
    rows.forEach((r, k) => { if (r.capital > 0) finCredit = k + 1; });
    const ind = calculs.indicateurs || {};
    return { n: rows.length || 1, rows, finCredit, duree: ind.nbAnnees || anneeRevente, richesse: ind.creationRichesseBrute || 0, multiple: Number(ind.multipleNetFondsPropres) || 0 };
  }, [calculs, anneeRevente, jusqua]);

  // À l'arrivée, l'année de la revente, et ses valeurs affichées d'emblée (6 déc. 2026, Jules : « applique ça », après
  // l'œil de designer : l'année du milieu ne disait rien au client, et ses valeurs cachées laissaient une bande vide).
  const ici = survolee !== null && survolee < d.n ? survolee : Math.max(0, Math.min(d.n, anneeRevente || Math.ceil(d.n / 2)) - 1);
  // Deux courbes au lieu des barres (6 déc. 2026, Jules : « au lieu de bâtons, tu pourrais pas juste faire des
  // courbes ? ») : le capital remboursé (encre, jusqu'à la fin du crédit) et le cash-flow, lissés sans bosse inventée.
  const etages = variante === "etages" || variante === "etages-axe";
  const cfMax = Math.max(0, ...d.rows.map((r) => r.cf));
  const cfMin = Math.min(0, ...d.rows.map((r) => r.cf));
  const capMax = Math.max(1, ...d.rows.map((r) => r.capital));
  const vmax = Math.max(capMax, cfMax);
  const vmin = cfMin;
  // En % depuis le haut de la zone : une échelle commune, ou deux étages (capital 0-56 %, cash-flow 66-100 %).
  const yCap = (v) => (etages ? ((capMax - v) / capMax) * 44 : ((vmax - v) / (vmax - vmin)) * 100);
  const yCf = (v) => (etages ? 58 + ((cfMax - v) / ((cfMax - cfMin) || 1)) * 42 : ((vmax - v) / (vmax - vmin)) * 100);
  const zero = yCf(0);
  const x = (k) => ((k + 0.5) / d.n) * 100;
  const actif = d.rows[ici] || null;
  const reperes = d.rows.filter((r) => r.annee === 1 || r.annee % 5 === 0 || r.annee === d.n);
  const montant = (v) => `${v < 0 ? "−" : ""}${milliers(Math.abs(v))}`;
  // Les valeurs se posent au-dessus des courbes, sur toute leur largeur (280 px, environ quatre années de chaque
  // côté) : au repos sur l'An 20, le cash-flow d'après le crédit, plus haut, passait sous les chiffres.
  const voisines = d.rows.slice(Math.max(0, ici - 4), ici + 5);
  const hautActif = actif ? Math.min(...voisines.map((r) => Math.min(yCap(r.capital), etages ? 100 : yCf(r.cf)))) : zero;
  const L = 1000, H = 300;
  const zY = (zero / 100) * H;
  const chemin = (l, f, y) => cheminMonotone(l.map((r, k) => [(x(k) / 100) * L, (y(f(r)) / 100) * H]));
  const aire = (ligne, l) => (l.length > 1 ? `${ligne} L${(x(l.length - 1) / 100) * L},${zY} L${(x(0) / 100) * L},${zY} Z` : "");
  const lignesCap = d.finCredit > 0 ? d.rows.slice(0, d.finCredit) : d.rows;
  const cap = chemin(lignesCap, (r) => r.capital, yCap);
  const capAire = lignesCap.length > 1 ? `${cap} L${(x(lignesCap.length - 1) / 100) * L},${(yCap(0) / 100) * H} L${(x(0) / 100) * L},${(yCap(0) / 100) * H} Z` : "";
  const cf = chemin(d.rows, (r) => r.cf, yCf);
  const cfAire = aire(cf, d.rows);
  const couleurCf = (v) => (v < 0 ? NEG : signe ? POS : CASH_FLOW);
  const rgbCf = (v) => (v < 0 ? "var(--k-neg-rgb)" : signe ? "var(--k-couleur-rgb)" : "var(--k-couleur-rgb)");
  const lueur = (rgb) => ({ filter: `drop-shadow(0 0 6px rgb(${rgb} / calc(0.35 * var(--k-halo, 1))))` });

  return (
    <>
      {/* Plus de grand chiffre en tête (6 déc. 2026, Jules : « applique ça ») : la richesse créée est déjà la case
          « Création de richesse » au-dessus de la carte ; ici, l'année allumée parle, ses valeurs au-dessus des courbes.
          La carte garde la hauteur du Patrimoine net. */}
      {/* Le grand chiffre revient (6 déc. 2026, Jules : « le chiffre sous Création de richesse doit réapparaître ») :
          « Richesse créée en N ans », le montant au dessin du Budget total, le multiple de l'apport à sa droite. */}
      <div className="min-w-[300px]">
        <div className="text-[13px] text-ardoise">Richesse créée en {d.duree} ans</div>
        <div className="mt-1 flex items-baseline gap-3">
          <GrandChiffre><ChiffreDoux valeur={d.richesse} format={(n) => montant(Math.round(n))} /></GrandChiffre>
          {/* Plus de « ▲ ×n sur votre apport » (6 déc. 2026, Jules) : l'indicateur Multiple fonds propres le donne au-dessus. */}
        </div>
      </div>
      <div className={`relative mt-2 max-md:h-[220px] ${remplir ? "min-h-[280px] flex-1" : "h-[280px]"}`}>
      {actif && (
        <div className="pointer-events-none absolute z-10 flex -translate-x-1/2 -translate-y-full justify-center gap-7"
          style={{ ...GLISSE, width: 280, left: `clamp(140px, ${x(ici)}%, calc(100% - 140px))`, top: `calc(${BANDE}px + (100% - ${BANDE}px) * ${hautActif / 100} - ${ECART}px)` }}>
          <div>
            <div className="text-[13px] text-ardoise">An {actif.annee} · capital</div>
            <div className="mt-1"><GrandChiffre><ChiffreDoux valeur={actif.capital} format={(n) => montant(Math.round(n))} /></GrandChiffre></div>
          </div>
          <div>
            <div className="text-[13px] text-ardoise">An {actif.annee} · cash-flow</div>
            <div className="mt-1"><GrandChiffre><span style={{ color: couleurCf(actif.cf) }}>{actif.cf > 0 && signe ? "+" : ""}<ChiffreDoux valeur={actif.cf} format={(n) => montant(Math.round(n))} /></span></GrandChiffre></div>
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0" style={{ top: BANDE }}>
        {/* La ligne de 0 : dès qu'il y a du négatif, et toujours quand le dessin montre le signe, nommée « 0 € ». */}
        {(vmin < 0 || (signe && variante !== "courbes")) && (
          <>
            {/* L'axe des abscisses au dessin du trait de l'année survolée (6 déc. 2026, Jules : « du même design que la ligne du
                curseur ») : 1 px à 50 %, effacé en dégradé à ses deux bouts. */}
            {variante === "abscisse" && <div className="absolute left-0 right-0 h-px" style={{ top: `${zero}%`, background: "linear-gradient(90deg, rgb(var(--k-encre-rgb) / 0), rgb(var(--k-encre-rgb) / 0.5) 25%, rgb(var(--k-encre-rgb) / 0.5) 75%, rgb(var(--k-encre-rgb) / 0))" }} />}
            <div className="absolute left-0 right-0" style={{ top: `${zero}%`, borderTop: variante === "abscisse" ? "none" : axeFort ? "1.5px solid rgb(var(--k-encre-rgb) / 0.45)" : signe ? "1px solid var(--k-divider)" : "1.5px dashed var(--k-divider)" }} />
            {signe && variante !== "abscisse" && <span className={`absolute -translate-y-full pb-1 text-[12px] ${axeFort ? "text-craie" : "text-ardoise"}`} style={{ top: `${zero}%`, left: 0 }}>0 €</span>}
            {(variante === "axe" || variante === "etages-axe") && (
              <>
                <span className="absolute -translate-y-full whitespace-nowrap pb-1 text-[12px] text-ardoise" style={{ top: `${zero}%`, left: 34 }}>▲ le bien vous verse</span>
                {vmin < 0 && <span className="absolute whitespace-nowrap pt-1 text-[12px] text-ardoise" style={{ top: `${zero}%`, left: 34 }}>▼ vous complétez</span>}
              </>
            )}
            {variante === "zone" && vmin < 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ top: `${zero}%`, background: "linear-gradient(rgb(var(--k-encre-rgb) / 0.07), rgb(var(--k-encre-rgb) / 0.02))" }}>
                <span className="absolute left-2 top-1.5 whitespace-nowrap text-[12px] text-ardoise">Vous complétez de votre poche</span>
              </div>
            )}
            {variante === "abscisse" && reperes.map((r) => (
              <React.Fragment key={r.annee}>
                <span className="absolute h-[6px] w-px -translate-x-1/2" style={{ left: `${x(r.annee - 1)}%`, top: `calc(${zero}% - 3px)`, background: "rgb(var(--k-encre-rgb) / 0.5)" }} />
                <span className="absolute -translate-x-1/2 whitespace-nowrap text-[12px] tabular-nums text-ardoise" style={{ left: `${x(r.annee - 1)}%`, top: `calc(${zero}% + 6px)` }}>An {r.annee}</span>
              </React.Fragment>
            ))}
            {variante === "abscisse" && <span className="absolute -translate-y-full pb-1 text-[12px] text-craie" style={{ top: `${zero}%`, left: 0 }}>0 €</span>}
          </>
        )}
        {etages && (
          <>
            <span className="absolute left-0 text-[12px] text-ardoise" style={{ top: "51.5%" }}>Cash-flow</span>
            <div className="absolute left-0 right-0" style={{ top: "50%", borderTop: "1px solid var(--k-divider)" }} />
          </>
        )}
        {/* La fin du crédit, entre sa dernière année et la suivante. */}
        {d.finCredit > 0 && d.finCredit < d.n && (
          <>
            <div className="absolute bottom-0 top-[-8px]" style={{ left: `${(d.finCredit / d.n) * 100}%`, borderLeft: "1px dashed var(--k-divider)" }} />
            <span className="absolute -top-8 -translate-x-1/2 whitespace-nowrap text-[13px] text-ardoise transition-opacity duration-300" style={{ left: `${(d.finCredit / d.n) * 100}%`, opacity: Math.abs(ici + 1 - d.finCredit) <= 4 ? 0 : 1 }}>Fin du crédit</span>
          </>
        )}
        {/* Plus d'étiquette « Positif dès l'an N » (6 déc. 2026, Jules) : la couleur de la courbe le dit. */}
        {/* « etiquettes » : le cash-flow de la première et de la dernière année, écrit au bout de la courbe. */}
        {variante === "etiquettes" && d.rows.length > 1 && [[0, d.rows[0]], [d.rows.length - 1, d.rows[d.rows.length - 1]]].map(([k, r]) => (
          <span key={k} className={`pointer-events-none absolute whitespace-nowrap text-[13px] tabular-nums ${k === 0 ? "" : "-translate-x-full"}`}
            style={{ left: k === 0 ? `calc(${x(k)}% + 12px)` : `${x(k)}%`, top: `calc(${yCf(r.cf)}% - ${k === 0 && r.cf < 0 ? 24 : 30}px)`, color: r.cf < 0 ? NEG : CASH_FLOW }}>
            {r.cf > 0 ? "+" : ""}{montant(r.cf)} €<span className="text-ardoise"> / an</span>
          </span>
        ))}
        {/* Le trait de l'année survolée, toute la hauteur, qui s'efface vers le haut et le bas. */}
        <span className="pointer-events-none absolute -bottom-2 w-px -translate-x-1/2"
          style={{ ...GLISSE, left: `${x(ici)}%`, top: `calc(${hautActif}% - ${ECART - 6}px)`, background: "linear-gradient(rgb(var(--k-encre-rgb) / 0), rgb(var(--k-encre-rgb) / 0.5) 25%, rgb(var(--k-encre-rgb) / 0.5) 75%, rgb(var(--k-encre-rgb) / 0))" }} />
        <svg viewBox={`0 0 ${L} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}cap`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0.16 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`${uid}cf`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0.16 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            {/* Les voiles du signe en dégradé (6 déc. 2026, Jules : « en dégradé de la courbe jusqu'à la ligne d'abscisse,
                comme le blanc au-dessus ») : vert plein près du haut de la courbe, effacé à 0 ; rouge plein près de son bas. */}
            <linearGradient id={`${uid}pos`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={(yCf(cfMax) / 100) * H} y2={zY}>
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-pos-rgb))", stopOpacity: 0.22 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`${uid}neg`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={(yCf(cfMin) / 100) * H} y2={zY}>
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-neg-rgb))", stopOpacity: 0.24 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-neg-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`${uid}cfh`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={(yCf(cfMax) / 100) * H} y2={zY}>
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0.2 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`${uid}cfb`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={(yCf(cfMin) / 100) * H} y2={zY}>
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0.2 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-couleur-rgb))", stopOpacity: 0 }} />
            </linearGradient>
            <clipPath id={`${uid}haut`}><rect x="-10" y="-50" width={L + 20} height={zY + 50} /></clipPath>
            <clipPath id={`${uid}bas`}><rect x="-10" y={zY} width={L + 20} height={H - zY + 50} /></clipPath>
          </defs>
          <Trace d={capAire} fill={`url(#${uid}cap)`} />
          <Trace d={cap} fill="none" stroke={TRAIT_CURSEUR} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={LUEUR_CURSEUR} />
          {variante === "courbes" && (
            <>
              <Trace d={cfAire} fill={`url(#${uid}cf)`} />
              <Trace d={cf} fill="none" stroke={CASH_FLOW} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={lueur("var(--k-couleur-rgb)")} />
            </>
          )}
          {axeFort && (
            <>
              <Trace d={cfAire} clipPath={`url(#${uid}haut)`} fill={`url(#${uid}cfh)`} />
              {variante !== "zone" && <Trace d={cfAire} clipPath={`url(#${uid}bas)`} fill={`url(#${uid}cfb)`} />}
              <Trace d={cf} fill="none" stroke={CASH_FLOW} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={lueur("var(--k-couleur-rgb)")} />
            </>
          )}
          {(variante === "voile" || variante === "trait" || variante === "etages") && (
            <>
              {variante !== "trait" && (
                <>
                  <Trace d={cfAire} clipPath={`url(#${uid}haut)`} fill={`url(#${uid}pos)`} />
                  <Trace d={cfAire} clipPath={`url(#${uid}bas)`} fill={`url(#${uid}neg)`} />
                </>
              )}
              {/* Le trait à 2 px, un peu plus fin que le capital (6 déc. 2026, Jules : « légèrement plus fine ») ; toute la ligne
                  à la Couleur choisie (même jour : « toute la ligne en couleur système ; un peu de rouge et de vert pour le voile ») :
                  seul le voile dit le signe. La piste B de la planche garde son trait vert et rouge. */}
              {variante === "trait" ? (
                <>
                  <Trace d={cf} clipPath={`url(#${uid}haut)`} fill="none" stroke="var(--k-pos)" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={lueur("var(--k-pos-rgb)")} />
                  <Trace d={cf} clipPath={`url(#${uid}bas)`} fill="none" stroke={NEG} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={lueur("var(--k-neg-rgb)")} />
                </>
              ) : (
                <Trace d={cf} fill="none" stroke={CASH_FLOW} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={lueur("var(--k-couleur-rgb)")} />
              )}
            </>
          )}
        </svg>
        {/* « barres » : une barre fine par année, depuis 0, verte vers le haut, rouge vers le bas. */}
        {variante === "barres" && d.rows.map((r, k) => {
          const h = Math.abs(yCf(r.cf) - zero);
          if (!h) return null;
          return (
            <span key={r.annee} className="pointer-events-none absolute w-[6px] -translate-x-1/2 rounded-full"
              style={{ left: `${x(k)}%`, top: `${Math.min(zero, yCf(r.cf))}%`, height: `max(${h}%, 3px)`, background: couleurCf(r.cf), opacity: k === ici ? 1 : 0.6, transition: "opacity 450ms cubic-bezier(.22,1,.36,1)" }} />
          );
        })}
        {/* Les points de l'année allumée, sur chaque courbe ; le capital s'arrête à la fin du crédit. */}
        {actif && [
          actif.capital > 0 && { cle: "cap", y: yCap(actif.capital), c: ENCRE, rgb: "var(--k-encre-rgb)" },
          variante !== "barres" && { cle: "cf", y: yCf(actif.cf), c: variante === "trait" ? couleurCf(actif.cf) : CASH_FLOW, rgb: variante === "trait" ? rgbCf(actif.cf) : "var(--k-couleur-rgb)" },
        ].filter(Boolean).map((p) => (
          <span key={p.cle} className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${p.cle === "cap" ? "h-[14px] w-[14px]" : "h-[12px] w-[12px]"}`}
            style={{ ...GLISSE, left: `${x(ici)}%`, top: `${p.y}%`, background: p.c, boxShadow: p.cle === "cap" ? POIGNEE : `0 0 0 4px rgb(${p.rgb} / calc(0.14 * var(--k-halo, 1))), 0 0 12px rgb(${p.rgb} / calc(0.45 * var(--k-halo, 1)))` }} />
        ))}
        {/* La zone de survol de chaque année, toute la hauteur. */}
        {d.rows.map((r, k) => (
          <span key={r.annee} className="absolute bottom-0 top-0 cursor-default" style={{ left: `${(k / d.n) * 100}%`, width: `${100 / d.n}%` }} onMouseEnter={() => setIci(k)} />
        ))}
      </div>
      </div>
      {/* Les années repères (sur l'axe du 0 dans « abscisse »). */}
      <div className={`relative mt-3 h-4 text-[12px] tabular-nums text-ardoise ${variante === "abscisse" ? "invisible" : ""}`}>
        {reperes.map((r) => (
          <span key={r.annee} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(r.annee - 1)}%` }}>An {r.annee}</span>
        ))}
      </div>

      {/* Plus des trois totaux sous le graphique (5 déc. 2026, Jules : « enlève Capital remboursé, Cash-flow ») : la carte de l'année les donne.
          La légende des deux courbes (6 déc. 2026) : sans survol, rien ne disait ce que sont le blanc et le vert. */}
      <div className="mt-4 flex gap-5 text-[12.5px] text-ardoise">
        <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: ENCRE }} />Capital remboursé</span>
        {signe && !axeFort ? (
          <>
            <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: CASH_FLOW }} />Cash-flow</span>
            {cfMax > 0 && <span className="flex items-center gap-2"><span className="h-2 w-3 rounded-[3px]" style={{ background: "rgb(var(--k-pos-rgb) / 0.4)" }} />Positif</span>}
            {cfMin < 0 && <span className="flex items-center gap-2"><span className="h-2 w-3 rounded-[3px]" style={{ background: "rgb(var(--k-neg-rgb) / 0.45)" }} />Négatif</span>}
          </>
        ) : (
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: CASH_FLOW }} />Cash-flow</span>
        )}
      </div>
    </>
  );
}

// Le lissage des courbes de la Création de richesse (6 déc. 2026) : monotone, il passe par chaque année sans jamais
// inventer de creux ni de bosse entre deux (le lissage du Patrimoine net en faisait sur un cash-flow qui saute).
function cheminMonotone(pts) {
  const n = pts.length;
  if (n < 2) return "";
  const pente = pts.slice(0, -1).map((p, i) => (pts[i + 1][1] - p[1]) / (pts[i + 1][0] - p[0] || 1));
  const t = pts.map((p, i) => {
    if (i === 0) return pente[0];
    if (i === n - 1) return pente[n - 2];
    const a = pente[i - 1], b = pente[i];
    return a * b <= 0 ? 0 : (Math.sign(a) + Math.sign(b)) * Math.min(Math.abs(a), Math.abs(b), Math.abs((a + b) / 2) / 2);
  });
  let c = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = (x1 - x0) / 3;
    c += ` C${x0 + h},${y0 + t[i] * h} ${x1 - h},${y1 - t[i + 1] * h} ${x1},${y1}`;
  }
  return c;
}

function cheminLisse(pts) {
  if (pts.length < 2) return "";
  let c = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    c += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return c;
}

function Patrimoine({ calculs, anneeRevente, jusqua = null, remplir = false }) {
  const d = useMemo(() => {
    // Toute la projection, au-delà de la revente (4 déc. 2026, Jules : « sur la maquette ça marche, pas sur le tien ») :
    // la page calcule 25 ans sans `horizonAffichage` ; s'arrêter à la revente cachait la fin du crédit et le cash-flow d'après.
    const tout = calculs.horizonAffichage || Math.max(1, calculs.tableauAnnuel.length - 1) || anneeRevente;
    // L'horizon du bouton 20 / 25 (6 déc. 2026), le même que la Création de richesse.
    const n = Math.max(1, Math.min(tout, jusqua || tout));
    const rows = calculs.tableauAnnuel.slice(1, n + 1).map((r) => ({ annee: r.annee, v: Math.round(r.patrimoineNet || 0) }));
    const vals = rows.map((r) => r.v);
    const min = Math.min(0, ...vals);
    const max = Math.max(1, ...vals) * 1.06;
    const ind = calculs.indicateurs;
    const aRevente = rows.find((r) => r.annee === anneeRevente) || rows[rows.length - 1] || { v: 0 };
    const apport = ind.apportInitial || 0;
    return { n, rows, min, max, valeur: aRevente.v, multiple: apport > 0 ? aRevente.v / apport : null, apport,
      recup: ind.anneeRecuperationApport, double: ind.anneeDoubleApport };
  }, [calculs, anneeRevente, jusqua]);

  const L = 1000, H = 300;
  const px = (i) => ((i + 0.5) / d.n) * L;
  const py = (v) => H - ((v - d.min) / (d.max - d.min)) * H;
  const pts = d.rows.map((r, i) => [px(i), py(r.v)]);
  const ligne = cheminLisse(pts);
  const aire = pts.length ? `${ligne} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z` : "";
  const reperes = reperesApport({ anneeRecuperationApport: d.recup, anneeDoubleApport: d.double }, d.rows.length);
  // Le survol (4 déc. 2026, Jules, sur une capture : « quand on passe la souris sur le graphique, on voit ») : un trait
  // vertical qui s'efface vers le haut et le bas, un point plein sur la courbe, et l'en-tête donne l'année survolée.
  const [survol, setSurvol] = useState(null);
  const [repere, setRepere] = useState(null);
  const suivre = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const i = Math.round(((e.clientX - r.left) / r.width) * d.n - 0.5);
    setSurvol(Math.max(0, Math.min(d.rows.length - 1, i)));
  };
  const vu = survol != null ? d.rows[survol] : null;
  // La dernière année survolée : le trait y reste posé pendant qu'il s'efface.
  const [derniere, setDerniere] = useState(null);
  useEffect(() => { if (survol != null) setDerniere(survol); }, [survol]);

  return (
    <>
      {/* Les repères à côté du chiffre (6 déc. 2026, Jules choisit A sur la planche) : le mot en petit, l'année au dessin du
          grand chiffre en `ardoise` ; survoler un repère allume son point sur la courbe, et l'inverse. */}
      <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
        <div className="min-w-[300px]">
          <div className="text-[13px] text-ardoise">{vu ? `Patrimoine net, an ${vu.annee}` : `Patrimoine net à la revente, an ${anneeRevente}`}</div>
          {/* Le chiffre glisse d'une année à l'autre (5 déc. 2026, Jules : « les transitions entre les années, beaucoup plus soft »). */}
          {/* Le multiple à droite du chiffre, sur sa ligne (6 déc. 2026, Jules). */}
          <div className="mt-1 flex items-baseline gap-3">
            <GrandChiffre><ChiffreDoux valeur={vu ? vu.v : d.valeur} format={(n) => `${n < 0 ? "−" : ""}${milliers(Math.abs(n))}`} /></GrandChiffre>
            {d.multiple != null && d.multiple > 0 && <span className="whitespace-nowrap text-[13px]" style={{ color: "var(--k-pos)" }}>▲ ×{decimal(d.multiple, 1)} sur votre apport</span>}
          </div>
        </div>
        <ReperesApport reperes={reperes} onIci={setRepere} />
      </div>
      <div className={`relative mt-6 cursor-crosshair max-md:h-[200px] ${remplir ? "min-h-[260px] flex-1" : "h-[260px]"}`} onMouseMove={suivre} onMouseLeave={() => setSurvol(null)}>
        <svg viewBox={`0 0 ${L} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="kSimPatrimoineAire" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0.14 }} />
              <stop offset="100%" style={{ stopColor: "rgb(var(--k-encre-rgb))", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {d.min < 0 && <line x1="0" x2={L} y1={py(0)} y2={py(0)} stroke="var(--k-border)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />}
          <Trace d={aire} fill="url(#kSimPatrimoineAire)" />
          <Trace d={ligne} fill="none" stroke={TRAIT_CURSEUR} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={LUEUR_CURSEUR} />
        </svg>
        {/* Les repères : un point sur la courbe (les mots sur la courbe, essayés le 6 déc. 2026, n'ont pas plu à Jules). */}
        {reperes.map((m) => {
          const i = m.an - 1;
          const on = repere === m.an;
          return (
            <span key={m.mot} title={`${m.mot} · an ${m.an}`} className="absolute z-[1] h-[11px] w-[11px] rounded-full"
              onMouseEnter={() => setRepere(m.an)} onMouseLeave={() => setRepere(null)}
              style={{ left: `calc(${(px(i) / L) * 100}% - 5.5px)`, top: `calc(${(py(d.rows[i].v) / H) * 100}% - 5.5px)`,
                background: on ? ENCRE : "var(--k-bg)", boxShadow: on ? `inset 0 0 0 2px ${ENCRE}, 0 0 0 5px rgb(var(--k-encre-rgb) / calc(0.14 * var(--k-halo, 1))), 0 0 12px rgb(var(--k-encre-rgb) / calc(0.45 * var(--k-halo, 1)))` : `inset 0 0 0 2px ${ENCRE}`,
                transform: on ? "scale(1.25)" : "none", transition: "background-color .35s, box-shadow .35s, transform .35s" }} />
          );
        })}
        {/* Le trait et le point glissent d'une année à l'autre et s'effacent en fondu quand la souris s'en va. */}
        {derniere != null && d.rows[derniere] && (
          <>
            <span className="pointer-events-none absolute -bottom-2 -top-2 w-px -translate-x-1/2"
              style={{ ...GLISSE, opacity: vu ? 1 : 0, left: `${(px(derniere) / L) * 100}%`, background: "linear-gradient(rgb(var(--k-encre-rgb) / 0), rgb(var(--k-encre-rgb) / 0.55) 30%, rgb(var(--k-encre-rgb) / 0.55) 70%, rgb(var(--k-encre-rgb) / 0))" }} />
            <span className="pointer-events-none absolute h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ ...GLISSE, opacity: vu ? 1 : 0, left: `${(px(derniere) / L) * 100}%`, top: `${(py(d.rows[derniere].v) / H) * 100}%`, background: ENCRE, boxShadow: POIGNEE }} />
          </>
        )}
      </div>
      <div className="relative mt-3 h-4 text-[12px] text-ardoise">
        {reperesAxe(d.n).map((a) => (
          <span key={a} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((a - 0.5) / d.n) * 100}%` }}>An {a}</span>
        ))}
      </div>
      {/* Plus de légende des repères (5 déc. 2026) : les deux graphiques de la même hauteur ; le repère se lit au survol. */}
    </>
  );
}

// `remplir` : le graphique grandit pour remplir la hauteur donnée (Simulateur du dossier, 5 déc. 2026), 260 px au moins.
export default function SimChartCarousel({ calculs, anneeRevente, formatCurrency: _formatCurrency, remplir = false, variante = "abscisse" }) {
  const [id, setId] = useState("richesse");
  const g = GRAPHIQUES.find((x) => x.id === id);
  // L'horizon (6 déc. 2026, Jules : « ça s'arrête à l'an 20, pas à l'an 25 ; à gauche, un bouton 20 et 25, mis
  // directement sur 20, mais on peut mettre 25 pour voir ce que ça donne ») : l'année de revente d'abord, toute la
  // projection en second ; le même pour les deux graphiques. Sans écart entre les deux, pas de bouton.
  const tout = calculs.horizonAffichage || Math.max(1, calculs.tableauAnnuel.length - 1);
  const revente = Math.max(1, Math.min(tout, anneeRevente || tout));
  const [jusqua, setJusqua] = useState(null);
  const horizon = jusqua === tout ? tout : revente;
  const horizons = tout > revente ? (
    <div role="group" aria-label="Horizon du graphique" className="k-seg mt-[5px]" style={{ height: 30, padding: 2 }}>
      {[revente, tout].map((n) => (
        <button key={n} type="button" aria-pressed={horizon === n} onClick={() => setJusqua(n === tout ? tout : null)} style={{ height: 26, padding: "0 11px", fontSize: 13, fontWeight: 500 }}>
          {n} ans
        </button>
      ))}
    </div>
  ) : null;
  // Les deux graphiques en pastilles rondes, comme Graphiques, Revente… (6 déc. 2026, Jules) ; à droite, sur la ligne du
  // titre (même jour, Jules : « au même niveau que Création de richesse ») : le
  // titre nomme le graphique. Sans icône, comme la planche (même jour) ; le haut des pastilles
  // au haut du « C » du titre (5 px sous la ligne de 24 px du titre en DM Sans 17).
  const onglets = (
    <div role="tablist" aria-label="Graphique" className="mt-[5px] flex flex-wrap items-center gap-1.5">
      {GRAPHIQUES.map((x) => {
        return (
          <button key={x.id} type="button" role="tab" aria-selected={id === x.id} onClick={() => setId(x.id)} className="k-pastille-ronde k-pastille-ronde--texte">
            {x.bouton}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className={`flex flex-col gap-3 ${remplir ? "flex-1" : ""}`}>
      <section aria-label={g.titre} className={`mt-4 rounded-[24px] px-[22px] pb-5 pt-3.5 max-md:px-4 ${remplir ? "flex flex-1 flex-col" : ""}`} style={{ background: "var(--k-panel)", border: "var(--k-card-border)" }}>
        {/* Le titre du graphique au dessin de « Budget total », au-dessus de son chiffre (6 déc. 2026, Jules). Dans le
            dossier, pas de contour ni de fond (`.k-sim-nu`, index.css, qui suit le nom de la section : « enlève l'outline »
            le 6 déc. venait du renommage de « Création de richesse annuelle ») ; le simulateur des clients garde sa carte. */}
        {/* Les deux pastilles sur la ligne du titre, leur haut au haut des lettres du titre (6 déc. 2026, Jules : « au même
            niveau que Création de richesse, le haut de la carte aligné avec le haut du C »). */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">{g.bouton}</h2>
          <div className="flex items-start gap-2">{horizons}{onglets}</div>
        </div>
        {id === "richesse"
          ? <Richesse calculs={calculs} anneeRevente={anneeRevente} jusqua={horizon} variante={variante} remplir={remplir} />
          : <Patrimoine calculs={calculs} anneeRevente={anneeRevente} jusqua={horizon} remplir={remplir} />}
      </section>
    </div>
  );
}
