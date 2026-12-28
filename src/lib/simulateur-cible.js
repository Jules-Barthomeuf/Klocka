// Une question posée avec une commande (26 déc. 2026, Jules : « cf1t200 affiche les paramètres possibles pour arriver
// à ça ») : « CF1T200 » = la commande CF1, puis T et la cible (200). Pour chaque réglage, pris seul, le simulateur
// cherche la valeur qui donne la cible, en rejouant son propre moteur (calculerTableauAnnuel) : aucune IA, aucun appel.
// Le prix entraîne l'apport, qui garde sa part du prix de revient comme dans l'écran (apport-suit-prix-revient.js).
// Tests : server/simulateur-commandes.test.js.
import { calculerTableauAnnuel } from "../components/simulator/CalculFinancier.js";
import { codeCommande, trouverCommande, valeurCommande } from "./simulateur-commandes.js";

/** Pure : « CF1T200 », « RDT1T6,5 », « CRD10T300K » → { base, cible } ; null si ce n'est pas une question. */
export function questionDite(brut, commandes = []) {
  const t = String(brut || "").toUpperCase().replace(/\s+/g, "");
  const m = t.match(/^([A-Z0-9]+)T(-?\d+(?:[.,]\d+)?)(K|M)?$/);
  if (!m) return null;
  const base = trouverCommande(m[1], commandes);
  if (!base?.comprise?.ok) return null;
  const cible = Number(m[2].replace(",", ".")) * (m[3] === "M" ? 1e6 : m[3] === "K" ? 1e3 : 1);
  if (!Number.isFinite(cible)) return null;
  return { base, cible, code: `${codeCommande(m[1])}T${m[2]}${m[3] || ""}` };
}

// Les réglages qu'on fait varier, un à la fois (le taux d'intérêt retiré le 26 déc. 2026, Jules : « enlève le taux
// d'intérêt pour le truc »). `pas` : l'arrondi proposé ; `bornes(p)` : de où à où chercher.
const LEVIERS = [
  { cle: "prixBienNegocie", libelle: "Prix négocié FAI", unite: "€", pas: 1000, bornes: (p) => [Math.max(10_000, p.prixBienNegocie * 0.3), p.prixBienNegocie * 2] },
  { cle: "loyerInitialHTHC", libelle: "Loyer annuel HT HC", unite: "€", pas: 100, bornes: (p) => [0, Math.max(1000, p.loyerInitialHTHC * 3)] },
  { cle: "apport", libelle: "Apport", unite: "€", pas: 1000, credit: true, bornes: (p, c) => [0, c.prixRevient] },
  { cle: "dureeCredit", libelle: "Durée du crédit", unite: "ans", pas: 1, entier: true, credit: true, bornes: () => [5, 30] },
];

/** Pure : les paramètres après un réglage posé ; le prix entraîne l'apport, qui garde sa part du prix de revient. */
export function parametresAvec(p, cle, valeur) {
  return avec(p, cle, valeur, calculerTableauAnnuel({ ...p }).prixRevient);
}

/** Pure : les réglages qu'une commande peut changer, tels qu'ils sont dans `p` (pour revenir en arrière). */
export const CLES_SCENARIO = ["prixBienNegocie", "loyerInitialHTHC", "apport", "dureeCredit"];
export function instantane(p) {
  return Object.fromEntries(CLES_SCENARIO.map((k) => [k, Number(p?.[k]) || 0]));
}

/** Pure : ce qu'un scénario donne, en trois chiffres : cash-flow moyen par mois, rendement net moyen, TRI. */
export function resumeScenario(p) {
  const c = calculerTableauAnnuel({ ...p });
  return { cashFlowMois: Number(c.indicateurs.cashFlowMoyenMois), rendement: Number(c.indicateurs.rendementLocatifGlobalNet), tri: Number(c.indicateurs.triBrut) };
}

function avec(p, cle, valeur, prixRevient0) {
  const q = { ...p, [cle]: valeur };
  // Le prix bouge, l'apport garde sa part du prix de revient (comme l'écran).
  if (cle === "prixBienNegocie" && !p.sansCredit && prixRevient0 > 0) {
    const pr = calculerTableauAnnuel({ ...q }).prixRevient;
    q.apport = Math.round((Number(p.apport) || 0) * pr / prixRevient0);
  }
  return q;
}

const arrondi = (v, pas) => Math.round(v / pas) * pas;

/**
 * Pure : pour chaque réglage, la valeur la plus proche de l'actuelle qui donne la cible.
 * Rend { actuel, leviers: [{ cle, libelle, unite, actuel, valeur, obtenu, atteint }] } ou { erreur }.
 */
export function reglagesPourCible(comprise, parametres, cible) {
  if (!comprise?.ok) return { erreur: comprise?.raison || "Commande inconnue." };
  if (comprise.indicateur.unite === "an") return { erreur: "Pas de question possible sur ce chiffre." };
  const p0 = { ...parametres };
  const c0 = calculerTableauAnnuel(p0);
  const mesure = (p) => {
    const v = valeurCommande(comprise, calculerTableauAnnuel(p), { anneeRevente: p.anneeRevente });
    return v.erreur ? NaN : Number(v.valeur);
  };
  const actuel = mesure(p0);
  if (!Number.isFinite(actuel)) return { erreur: valeurCommande(comprise, c0, { anneeRevente: p0.anneeRevente }).erreur || "Chiffre introuvable." };
  // « positif » / « négatif » (26 déc. 2026) : la cible est un seuil à passer ; déjà passé, rien à régler, et l'arrondi
  // se fait du côté qui le passe.
  const sens = comprise.libelleCible === "positif" ? 1 : comprise.libelleCible === "négatif" ? -1 : 0;
  const passe = (v) => Number.isFinite(v) && (v - cible) * sens >= 0;
  const leviers = [];
  for (const l of LEVIERS) {
    if (l.credit && p0.sansCredit) continue;
    const courant = Number(p0[l.cle]) || 0;
    if (sens && passe(actuel)) { leviers.push({ cle: l.cle, libelle: l.libelle, unite: l.unite, actuel: courant, valeur: courant, obtenu: actuel, atteint: true, deja: true }); continue; }
    const [lo, hi] = l.bornes(p0, c0);
    const f = (x) => mesure(avec(p0, l.cle, x, c0.prixRevient)) - cible;
    let meilleur = null;
    if (l.entier) {
      for (let x = Math.ceil(lo); x <= hi; x += 1) {
        const fx = f(x);
        const fy = x + 1 <= hi ? f(x + 1) : NaN;
        // La première durée qui franchit la cible, de part ou d'autre, la plus proche de l'actuelle.
        const ici = Math.abs(fx) < 1e-9 ? x : Number.isFinite(fy) && Math.sign(fx) !== Math.sign(fy) ? (Math.abs(fx) <= Math.abs(fy) ? x : x + 1) : null;
        if (ici != null && (meilleur == null || Math.abs(ici - courant) < Math.abs(meilleur - courant))) meilleur = ici;
      }
    } else {
      const N = 48;
      const xs = Array.from({ length: N + 1 }, (_, i) => lo + ((hi - lo) * i) / N);
      const fs = xs.map(f);
      for (let i = 0; i < N; i += 1) {
        let a = xs[i], b = xs[i + 1], fa = fs[i], fb = fs[i + 1];
        if (!Number.isFinite(fa) || !Number.isFinite(fb) || Math.sign(fa) === Math.sign(fb)) continue;
        for (let k = 0; k < 40; k += 1) {
          const m = (a + b) / 2;
          const fm = f(m);
          if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else { b = m; fb = fm; }
        }
        const racine = (a + b) / 2;
        if (meilleur == null || Math.abs(racine - courant) < Math.abs(meilleur - courant)) meilleur = racine;
      }
    }
    if (meilleur == null) { leviers.push({ cle: l.cle, libelle: l.libelle, unite: l.unite, actuel: courant, valeur: null, atteint: false }); continue; }
    let valeur = Math.max(0, Number(arrondi(meilleur, l.pas).toFixed(2)));
    let obtenu = mesure(avec(p0, l.cle, valeur, c0.prixRevient));
    if (sens && !passe(obtenu)) {
      for (const autre of [valeur + l.pas, valeur - l.pas].map((v) => Math.max(0, Number(v.toFixed(2))))) {
        const o = mesure(avec(p0, l.cle, autre, c0.prixRevient));
        if (passe(o)) { valeur = autre; obtenu = o; break; }
      }
    }
    leviers.push({ cle: l.cle, libelle: l.libelle, unite: l.unite, actuel: courant, valeur, obtenu, atteint: true, deja: Math.abs(valeur - courant) < l.pas / 2 });
  }
  return { actuel, leviers };
}
