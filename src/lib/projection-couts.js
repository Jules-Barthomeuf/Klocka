// Ce que l'IA va coûter (8 déc. 2026, Jules : « on sélectionne deux jours et ça extrapole ; la semaine prochaine, le mois, et
// combien on a économisé par rapport au mois dernier »). Calculé sur la facture Anthropic, jour UTC par jour UTC, sans modèle :
// un jour de semaine coûte la moyenne des jours de semaine choisis, un jour de week-end celle des jours de week-end choisis.

const JOUR_MS = 86400000;
const midi = (iso) => new Date(`${iso}T12:00:00Z`);
export const ajouterJours = (iso, n) => new Date(midi(iso).getTime() + n * JOUR_MS).toISOString().slice(0, 10);
export const estWeekEnd = (iso) => [0, 6].includes(midi(iso).getUTCDay());
const moyenne = (l) => (l.length ? l.reduce((s, j) => s + j.total, 0) / l.length : null);

// Depuis ce jour, les tests du code ne paient plus le modèle : les jours d'avant disent un prix qui n'existe plus, et la
// prévision automatique ne les lit pas. On peut toujours les choisir à la main.
export const NOUVEAU_REGIME = "2026-12-06";
// Le plafond du mois, en dollars (8 déc. 2026, Jules : « la dépense du mois par rapport au plafond de 500 »). Un repère à
// l'écran : il ne coupe et ne ralentit rien (Jules a retiré le plafond qui coupait le 3 déc.).
export const PLAFOND_MOIS = 500;

// Les paliers du graphique (8 déc. 2026, Jules : « une ligne à 100 $ par mois, donc 3 $ et quelques par jour, 200, 500, 1000, 2000 »).
export const JOURS_PAR_MOIS = 365 / 12;
const PALIERS = [100, 200, 500, 1000, 2000];
const ECART_MIN = 14;

/**
 * Pure : les paliers à tracer et le haut du graphique, en dollars par jour. Ceux sous la courbe, et le premier au-dessus :
 * tous les tracer écraserait une petite dépense. Deux noms à moins de 14 px : le plus bas descend de `decale` pixels.
 */
export function paliersDuMois(max, { hauteur = 340 } = {}) {
  const tous = PALIERS.map((mois) => ({ mois, jour: mois / JOURS_PAR_MOIS }));
  const suivant = tous.findIndex((p) => p.jour >= max);
  const gardes = suivant < 0 ? tous : tous.slice(0, suivant + 1);
  const haut = Math.max(max, gardes.at(-1).jour) * 1.04;
  let dessus = Infinity;
  const paliers = [...gardes].reverse().map((p) => {
    const y = (p.jour / haut) * hauteur;
    const place = Math.min(y, dessus - ECART_MIN);
    dessus = place;
    return { ...p, decale: y - place };
  }).reverse();
  return { haut, paliers };
}

const MAX_SEMAINE = 10;
const MAX_WEEKEND = 4;

/** Pure : chaque jour de `de` à `a` compris ; un jour absent de la facture n'a rien coûté. */
export function remplir(historique, de, a) {
  const parJour = new Map((historique || []).map((j) => [j.jour, Number(j.total) || 0]));
  const out = [];
  for (let j = de; j <= a; j = ajouterJours(j, 1)) out.push({ jour: j, total: parJour.get(j) || 0 });
  return out;
}

/** Pure : les jours qui servent sans rien choisir, les derniers depuis le nouveau régime ; à défaut, les derniers tout court. */
export function joursAutomatiques(complets) {
  const prendre = (test, n) => {
    const l = complets.filter((j) => test(j.jour));
    const recents = l.filter((j) => j.jour >= NOUVEAU_REGIME);
    return (recents.length ? recents : l).slice(-n);
  };
  return [...prendre((j) => !estWeekEnd(j), MAX_SEMAINE), ...prendre(estWeekEnd, MAX_WEEKEND)].map((j) => j.jour).sort();
}

/**
 * Pure : un mois passé, son jour hors norme ramené à un jour moyen (Jules, 6 déc. 2026, sur les 942 $ du 18 novembre). Hors
 * norme : plus de dix fois le jour médian.
 */
export function moisDeReference(jours) {
  const tries = jours.map((j) => j.total).sort((x, y) => x - y);
  const mediane = tries.length ? tries[Math.floor(tries.length / 2)] : 0;
  const exclus = mediane > 0 ? jours.filter((j) => j.total > mediane * 10) : [];
  const normale = moyenne(jours.filter((j) => !exclus.includes(j))) || 0;
  const lisses = jours.map((j) => (exclus.includes(j) ? { ...j, total: normale } : j));
  return { total: lisses.reduce((s, j) => s + j.total, 0), jours: lisses, exclus };
}

/**
 * Pure : la semaine, la semaine prochaine, le mois, le mois prochain, et l'écart avec le mois dernier.
 * @param {{historique: {jour: string, total: number}[], aujourdhui: string, choisis?: string[]|null}} p
 */
export function projeter({ historique, aujourdhui, choisis = null }) {
  if (!historique?.length || !aujourdhui) return null;
  const debutMois = `${aujourdhui.slice(0, 7)}-01`;
  const finMoisAvant = ajouterJours(debutMois, -1);
  const debutMoisAvant = `${finMoisAvant.slice(0, 7)}-01`;
  const debutMoisApres = `${ajouterJours(debutMois, 31).slice(0, 7)}-01`;
  const finMois = ajouterJours(debutMoisApres, -1);
  const finMoisApres = ajouterJours(`${ajouterJours(debutMoisApres, 31).slice(0, 7)}-01`, -1);
  const premier = historique.map((j) => j.jour).sort()[0];

  const complets = remplir(historique, premier, ajouterJours(aujourdhui, -1));
  if (!complets.length) return null;
  const auto = joursAutomatiques(complets);
  const base = choisis?.length ? choisis : auto;
  // Deux jours de semaine choisis ne disent rien du week-end : celui-ci garde ses jours automatiques, et l'inverse.
  const prix = (test) => {
    const voulus = complets.filter((j) => base.includes(j.jour) && test(j.jour));
    const l = voulus.length ? voulus : complets.filter((j) => auto.includes(j.jour) && test(j.jour));
    return { valeur: moyenne(l) ?? moyenne(complets.filter((j) => base.includes(j.jour))) ?? 0, jours: l.map((j) => j.jour), repli: !voulus.length };
  };
  const semaine = prix((j) => !estWeekEnd(j));
  const weekend = prix(estWeekEnd);
  const tarif = (j) => (estWeekEnd(j) ? weekend.valeur : semaine.valeur);

  const reels = new Map(historique.map((j) => [j.jour, Number(j.total) || 0]));
  const reel = (j) => reels.get(j) || 0;
  // La journée en cours finit au tarif d'un jour pareil, ou à ce qu'elle a déjà coûté.
  const attendu = (j) => (j < aujourdhui ? reel(j) : j === aujourdhui ? Math.max(reel(j), tarif(j)) : tarif(j));
  const periode = (de, a) => {
    const jours = remplir([], de, a).map((x) => x.jour);
    return { de, a, total: jours.reduce((s, j) => s + attendu(j), 0), depense: jours.filter((j) => j <= aujourdhui).reduce((s, j) => s + reel(j), 0), jours: jours.length };
  };

  const lundi = ajouterJours(aujourdhui, -((midi(aujourdhui).getUTCDay() + 6) % 7));
  const mois = periode(debutMois, finMois);
  // Le mois dernier ne se compare que si la facture le couvre en entier.
  const avant = premier <= ajouterJours(debutMoisAvant, 2) ? moisDeReference(remplir(historique, debutMoisAvant, finMoisAvant)) : null;
  const moisAvant = avant && avant.total > 0 ? { de: debutMoisAvant, ...avant } : null;

  // Les deux mois en cumul, jour du mois par jour du mois : le trait plein jusqu'à hier, le pointillé jusqu'à la fin.
  const courbe = [];
  let depasseLe = null;
  let cumul = 0;
  let cumulAvant = 0;
  for (let n = 1; n <= Math.max(mois.jours, moisAvant?.jours.length || 0); n += 1) {
    const j = ajouterJours(debutMois, n - 1);
    const point = { n };
    if (moisAvant && n <= moisAvant.jours.length) { cumulAvant += moisAvant.jours[n - 1].total; point.avant = cumulAvant; }
    if (n <= mois.jours) {
      cumul += attendu(j);
      if (!depasseLe && cumul > PLAFOND_MOIS) depasseLe = j;
      if (j < aujourdhui) point.reel = cumul;
      if (j >= ajouterJours(aujourdhui, -1)) point.prevu = cumul;
    }
    courbe.push(point);
  }

  return {
    aujourdhui, base, auto, semaine, weekend,
    cetteSemaine: periode(lundi, ajouterJours(lundi, 6)),
    semaineProchaine: periode(ajouterJours(lundi, 7), ajouterJours(lundi, 13)),
    mois,
    moisProchain: periode(debutMoisApres, finMoisApres),
    moisAvant,
    economie: moisAvant ? { montant: moisAvant.total - mois.total, part: (moisAvant.total - mois.total) / moisAvant.total } : null,
    plafond: { montant: PLAFOND_MOIS, part: mois.depense / PLAFOND_MOIS, partPrevue: mois.total / PLAFOND_MOIS, depasseLe },
    courbe,
  };
}
