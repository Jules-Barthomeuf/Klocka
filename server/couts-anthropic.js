// La facture Anthropic, jour par jour (3 déc. 2026, Jules : « va sur platform.claude pour les coûts et mets ce tableau
// dans la partie coûts de l'application »).
//
// Le journal des coûts (llm-couts.js) dit ce que chaque geste a coûté sur CE serveur, au tarif public. La facture, elle,
// dit ce qu'Anthropic a vraiment compté pour toute l'organisation : le poste, le serveur en ligne, les recherches web.
// Elle se lit par l'API d'analyse des coûts (GET /v1/organizations/analytics/cost, en bêta), avec une clé
// d'administration (ANTHROPIC_ADMIN_KEY, sk-ant-admin…, créée par Jules dans la Console : Settings > Admin keys) :
// la clé de l'app ne lit pas la facture, et une clé d'administration n'envoie aucun message au modèle.
//
// Le SDK installé (0.133) ne connaît pas cet endpoint : appel HTTP direct, comme la documentation l'écrit.
// Les montants arrivent en cents, en texte (« 41280.000000 » = 412,80 $). Les données arrivent avec 4 à 24 heures de
// retard : la journée en cours est incomplète, et la moyenne ne la compte pas.

import { prevoirLeSoir, poserFacture } from './budget-ia.js';

const URL_COUTS = 'https://api.anthropic.com/v1/organizations/analytics/cost';
const EN_TETES = (cle) => ({
  'x-api-key': cle,
  'anthropic-version': '2026-10-21',
  'anthropic-beta': 'analytics-usage-cost-2026-08-24',
});
const GARDE_MS = 30 * 60 * 1000;
let garde = null;

/** Pure : « claude-sonnet-5-5 » → « Claude Sonnet 5.5 » ; un identifiant inconnu reste tel quel. */
export function nomDuModele(id) {
  // Un identifiant daté (« claude-haiku-4-5-20251001 ») perd sa date.
  const m = String(id || '').match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/);
  if (!m) return id || 'Autre';
  return `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
}

const COLONNE_AUTRE = { web_search: 'Recherche web', code_execution: 'Exécution de code', session_usage: 'Sessions' };

/**
 * Pure : les lignes de l'API (un jour × un modèle × un type de coût) rangées en un tableau par jour.
 * @param {object[]} lignes  data de l'API, avec group.model et group.cost_type
 * @param {{aujourdhui: string}} opts  le jour UTC en cours (AAAA-MM-JJ), exclu de la moyenne
 */
export function tableauParJour(lignes, { aujourdhui }) {
  const jours = new Map();
  const totaux = new Map();
  for (const l of lignes || []) {
    const jour = String(l.starting_at || '').slice(0, 10);
    if (!jour) continue;
    const type = l.group?.cost_type || 'tokens';
    const colonne = type === 'tokens' ? nomDuModele(l.group?.model) : (COLONNE_AUTRE[type] || type);
    const dollars = (Number(l.cost?.amount) || 0) / 100;
    if (!jours.has(jour)) jours.set(jour, {});
    const j = jours.get(jour);
    j[colonne] = (j[colonne] || 0) + dollars;
    totaux.set(colonne, (totaux.get(colonne) || 0) + dollars);
  }
  // Les colonnes de la plus chère à la moins chère ; une colonne toujours nulle disparaît.
  const colonnes = [...totaux.entries()].filter(([, t]) => t >= 0.005).sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const rangs = [...jours.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([jour, montants]) => ({
    jour,
    en_cours: jour === aujourdhui,
    montants,
    total: Object.values(montants).reduce((s, x) => s + x, 0),
  }));
  const complets = rangs.filter((r) => !r.en_cours);
  const moyenne = { montants: {}, total: 0, jours: complets.length };
  for (const c of colonnes) moyenne.montants[c] = complets.length ? complets.reduce((s, r) => s + (r.montants[c] || 0), 0) / complets.length : 0;
  moyenne.total = complets.length ? complets.reduce((s, r) => s + r.total, 0) / complets.length : 0;
  return { colonnes, jours: rangs, moyenne };
}

const minuitUTC = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Les lignes de la facture entre deux instants, par tranche d'un jour ou d'une heure. */
async function lireFacture(cle, { debut, fin, largeur = '1d', groupes = [] }) {
  const lignes = [];
  let rafraichi = null;
  // Une demande couvre 31 jours au plus : la plage se lit par tranches.
  for (let de = debut; de < fin; de = new Date(Math.min(de.getTime() + 31 * 86400000, fin.getTime()))) {
    const a = new Date(Math.min(de.getTime() + 31 * 86400000, fin.getTime()));
    let page = null;
    for (let tour = 0; tour < 20; tour += 1) {
      const q = new URLSearchParams({ starting_at: de.toISOString(), ending_at: a.toISOString(), time_bucket_width: largeur, limit: '1000' });
      for (const g of groupes) q.append('group_by[]', g);
      if (page) q.set('page', page);
      const r = await fetch(`${URL_COUTS}?${q}`, { headers: EN_TETES(cle), signal: AbortSignal.timeout(30000) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const message = data?.error?.message || `L'API des coûts a répondu ${r.status}.`;
        return { erreur: r.status === 401 || r.status === 403 ? `Clé d'administration refusée : ${message}` : message };
      }
      lignes.push(...(data.data || []));
      rafraichi = data.data_refreshed_at || rafraichi;
      if (!data.has_more || !data.next_page) break;
      page = data.next_page;
    }
  }
  return { lignes, rafraichi };
}

// La prévision du soir sur la facture elle-même (3 déc. 2026, Jules : « prévu ce soir : 5,72 € alors qu'on voit déjà
// 9,48 $ ») : le compteur du plafond ne voit que son serveur, la facture voit tout. Heure par heure (jour UTC, comme la
// facture), la forme des 14 derniers jours ; la dépense du jour est rapportée à l'heure où la facture a été lue, pas à
// maintenant : elle a une à quelques heures de retard.
const JOURS_DE_FORME = 14;
/** Pure : la prévision à partir des lignes horaires de la facture. */
export function previsionDeLaFacture(lignes, { aujourdhui, lue_a }) {
  const jours = new Map();
  for (const l of lignes || []) {
    const debut = String(l.starting_at || '');
    const jour = debut.slice(0, 10);
    const h = Number(debut.slice(11, 13));
    if (!jour || !Number.isFinite(h)) continue;
    if (!jours.has(jour)) jours.set(jour, new Array(24).fill(0));
    jours.get(jour)[h] += (Number(l.cost?.amount) || 0) / 100;
  }
  const depense = (jours.get(aujourdhui) || []).reduce((s, x) => s + x, 0);
  const lue = lue_a ? new Date(lue_a) : null;
  const minutes = lue && lue.toISOString().slice(0, 10) === aujourdhui ? lue.getUTCHours() * 60 + lue.getUTCMinutes() : 0;
  const passes = [...jours.entries()].filter(([j]) => j < aujourdhui).map(([jour, creneaux]) => ({ jour, creneaux }));
  return { depense, lue_a: lue_a || null, ...prevoirLeSoir({ depense, minutes, aujourdhui, passes, pas: 60 }) };
}

/**
 * La facture des `jours` derniers jours, plus la journée en cours, et la prévision du soir. Gardée 30 minutes : la
 * donnée ne bouge qu'une fois toutes les quelques heures.
 */
export async function coutsAnthropic({ jours = 7, maintenant = new Date(), forcer = false } = {}) {
  const cle = (process.env.ANTHROPIC_ADMIN_KEY || '').trim();
  if (!cle) return { configure: false };
  // Jusqu'à 60 jours : une période et la précédente, pour dire si la dépense monte ou baisse.
  const n = Math.min(Math.max(Number(jours) || 7, 1), 60);
  if (!forcer && garde && garde.jours === n && Date.now() - garde.le < GARDE_MS) return garde.valeur;

  const fin = new Date(minuitUTC(maintenant).getTime() + 86400000);
  const parJour = await lireFacture(cle, { debut: minuitUTC(new Date(maintenant.getTime() - n * 86400000)), fin, groupes: ['model', 'cost_type'] });
  if (parJour.erreur) return { configure: true, erreur: parJour.erreur };
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  // La prévision ne doit pas faire tomber la page : sans elle, la facture s'affiche quand même.
  let prevision = null;
  try {
    const parHeure = await lireFacture(cle, { debut: minuitUTC(new Date(maintenant.getTime() - JOURS_DE_FORME * 86400000)), fin, largeur: '1h' });
    if (!parHeure.erreur) prevision = previsionDeLaFacture(parHeure.lignes, { aujourdhui, lue_a: parHeure.rafraichi || parJour.rafraichi });
  } catch (e) {
    console.warn('[couts] prévision de la facture :', e?.message || e);
  }
  const valeur = {
    configure: true,
    a_jour_au: parJour.rafraichi,
    prevision,
    ...tableauParJour(parJour.lignes, { aujourdhui }),
  };
  garde = { jours: n, le: Date.now(), valeur };
  return valeur;
}

/**
 * Le plafond lit la facture (3 déc. 2026) : la dépense du jour UTC, toutes les quinze minutes, posée dans budget-ia.js.
 * Une seule demande légère à l'API des coûts ; aucun appel au modèle.
 */
export async function relireLaFacture({ maintenant = new Date() } = {}) {
  const cle = (process.env.ANTHROPIC_ADMIN_KEY || '').trim();
  if (!cle) return null;
  const debut = minuitUTC(maintenant);
  const r = await lireFacture(cle, { debut, fin: new Date(debut.getTime() + 86400000) });
  if (r.erreur) { console.warn('[budget ia] facture illisible :', r.erreur); return null; }
  const dollars = r.lignes.reduce((t, l) => t + (Number(l.cost?.amount) || 0) / 100, 0);
  const euros = dollars * 0.92; // EUR_PAR_USD de llm-couts.js
  poserFacture({ jour: debut.toISOString().slice(0, 10), euros, le: r.rafraichi || maintenant.toISOString() });
  return { dollars, euros };
}

export function suivreLaFacture() {
  if (!(process.env.ANTHROPIC_ADMIN_KEY || '').trim() || process.env.NODE_TEST_CONTEXT) return false;
  const tour = () => relireLaFacture().catch((e) => console.warn('[budget ia] facture :', e?.message || e));
  setTimeout(tour, 30_000).unref?.();
  setInterval(tour, 15 * 60_000).unref?.();
  return true;
}
