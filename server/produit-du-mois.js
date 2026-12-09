// Ce que la dépense d'IA du mois a produit (8 déc. 2026, Jules : « X fiches pré-analysées, Y dossiers analysés, Z decks,
// N appels traités »), pour la page Coûts IA. Compté sur la base de CE serveur, au mois de Paris : en ligne, le travail de
// l'équipe ; sur le poste, les essais du poste. Ni dossier de test, ni appel d'essai.

const FORMAT_MOIS = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' });
/** Pure : « 2026-12 », le mois d'une date à Paris ; null si elle ne se lit pas. */
export function moisParis(iso) {
  const d = new Date(iso || '');
  return Number.isNaN(d.getTime()) ? null : FORMAT_MOIS.format(d).slice(0, 7);
}
const SANS_REPONSE = new Set(['pas_de_reponse', 'repondeur', 'invalide']);

/**
 * Pure : les quatre comptes d'un mois.
 * - fiches : les biens des dossiers créés dans le mois et lus par le modèle (un PDF de quatre biens compte quatre) ;
 * - dossiers : les dossiers dont au moins une pièce a été analysée dans le mois, même créés avant ;
 * - decks : les présentations bancaires créées dans le mois ;
 * - appels : les appels validés du mois ; `conversations`, ceux où quelqu'un a répondu.
 */
export function produitDuMois({ deals = [], presentations = [], appels = [], mois }) {
  const ceMois = (iso) => moisParis(iso) === mois;
  const vrais = deals.filter((d) => d && !d.test && !d.essai && !d.essai_marche);
  const lus = vrais.filter((d) => d.extraction?.ia && ceMois(d.cree_le || d.created_date));
  const analyses = vrais.filter((d) => Object.values(d.analyse_pieces?.docs || {}).some((x) => x?.extraction?.statut === 'fait' && ceMois(x.extraction.le || x.le)));
  const valides = appels.filter((x) => x && x.etat === 'valide' && !x.essai && !x.essai_archive && x.source !== 'essai' && x.canal !== 'mail' && ceMois(x.le));
  return {
    mois,
    fiches: lus.reduce((n, d) => n + Math.max(1, d.lots?.length || 0), 0),
    dossiers: analyses.length,
    decks: presentations.filter((p) => ceMois(p.cree_le || p.created_date)).length,
    appels: valides.length,
    conversations: valides.filter((x) => !SANS_REPONSE.has(x.issue_tapee || x.issue)).length,
  };
}

const GARDE_MS = 10 * 60_000;
let garde = null;

/** Les comptes du mois en cours, gardés dix minutes : la page se relit toutes les cinq. */
export async function produitDuMoisEnCours({ maintenant = new Date(), forcer = false } = {}) {
  const mois = moisParis(maintenant.toISOString());
  if (!forcer && garde && garde.valeur.mois === mois && Date.now() - garde.le < GARDE_MS) return garde.valeur;
  const { Records } = await import('./db.js');
  const valeur = produitDuMois({ deals: Records.list('Deal'), presentations: Records.list('PresentationBancaire'), appels: Records.list('AppelAgent'), mois });
  garde = { le: Date.now(), valeur };
  return valeur;
}
