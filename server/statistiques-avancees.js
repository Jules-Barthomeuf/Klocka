// Les statistiques avancées (13 déc. 2026, Jules : « les pourcentages de fiches qu'on reçoit, combien vont en projets ;
// les taux qu'on devrait avoir à chaque étape et où se focus d'abord » ; « reprends ce qu'on a mis dans la page
// Statistiques, Suivi »). Sans IA, lu dans la base et dans les Transactions de Twenty.
//
// L'entonnoir d'une période, compté comme la page Objectifs : les fiches de la Mémoire, les dossiers créés, les projets
// créés (ni test ni essai), les LOI et les actes du Suivi des transactions. Les cibles sont celles d'Objectifs : les
// moyennes de l'équipe données par Jules (MOYENNES_EQUIPE, par mois) et la part des projets présentés qui va à l'acte.
// L'étape où se concentrer d'abord : celle dont le taux est le plus loin sous sa cible, avec assez de volume pour juger.

import { Records } from './db.js';
import { MOYENNES_EQUIPE, tauxEquipe, phraseBlocage } from './objectifs.js';

// Les statistiques partent du lundi 16 novembre 2026 (24 nov. 2026, Jules) : avant, la Mémoire ne comptait pas tout.
export const DEPART = '2026-11-16';
// Sous ce nombre à l'étape d'avant, un taux ne dit rien : il s'affiche, sans servir à choisir où se concentrer.
export const VOLUME_MIN = 5;

const bas = (e) => String(e || '').trim().toLowerCase();
const jourParis = (d) => new Date(d).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
const jourDe = (v) => (v ? jourParis(v) : '');

/**
 * Pure : l'entonnoir d'une période. `donnees` : { fiches, dossiers, projets } en [{ qui, jour }] ; `lois`, `actes` :
 * nombres (null quand Twenty ne répond pas) ; `jours` : la longueur réelle de la période (la cible des fiches s'y
 * proratise) ; `qui` : une personne, ou null pour l'équipe.
 */
export function entonnoirDeLaPeriode({ donnees, lois = null, actes = null, depuis, jours, taux, qui = null }) {
  const n = (l) => l.filter((x) => x.jour >= depuis && (!qui || x.qui === qui)).length;
  const fiches = n(donnees.fiches);
  const dossiers = n(donnees.dossiers);
  const projets = n(donnees.projets);
  const cibleFiches = Math.round((MOYENNES_EQUIPE.fiches * jours) / 30);
  const etapes = [
    { cle: 'fiches', mot: 'Fiches reçues', nombre: fiches, cible_nombre: qui ? null : cibleFiches },
    { cle: 'dossiers', mot: 'Dossiers pré-analysés', nombre: dossiers, de: 'fiches', cible: taux.dossier_par_fiche },
    { cle: 'projets', mot: 'Projets présentés', nombre: projets, de: 'dossiers', cible: taux.projet_par_dossier },
  ];
  if (!qui && lois != null) etapes.push({ cle: 'lois', mot: 'Offres (LOI)', nombre: lois, de: 'projets', cible: null });
  if (!qui && actes != null) etapes.push({ cle: 'actes', mot: 'Actes', nombre: actes, de: 'projets', cible: taux.acte_par_projet });
  const par = Object.fromEntries(etapes.map((e) => [e.cle, e]));
  for (const e of etapes) {
    const base = e.de ? par[e.de]?.nombre : null;
    // Un taux au-dessus de 100 % ne dit rien (une fiche d'avant la période devenue dossier dedans) : il ne s'affiche pas.
    e.taux = base ? (e.nombre / base <= 1 ? e.nombre / base : null) : null;
    e.base = base ?? null;
    e.jugeable = e.de ? (base || 0) >= VOLUME_MIN : e.cible_nombre != null;
    if (e.cible_nombre != null) e.rapport = e.cible_nombre ? e.nombre / e.cible_nombre : null;
    else e.rapport = e.cible && e.taux != null ? e.taux / e.cible : null;
    // Ce qu'il aurait fallu à cette étape, au taux visé, pour le volume de l'étape d'avant.
    e.attendu = e.cible_nombre ?? (e.cible && base != null ? Math.round(base * e.cible) : null);
  }
  // Les actes demandent des mois : sur une courte période, ils ne servent pas à choisir.
  if (par.actes) par.actes.jugeable = (par.projets?.nombre || 0) >= 2 * VOLUME_MIN;
  let focus = null;
  for (const e of etapes) {
    if (!e.jugeable || e.rapport == null || e.rapport >= 1) continue;
    if (!focus || e.rapport < focus.rapport) focus = e;
  }
  return {
    etapes,
    focus: focus ? { cle: focus.cle, mot: focus.mot, rapport: focus.rapport, taux: focus.taux ?? null, phrase: phraseBlocage(focus.cle) } : null,
    global: fiches ? projets / fiches : null,
  };
}

export async function statistiquesAvancees({ jours = 30, maintenant = new Date() } = {}) {
  const { equipeDuSuivi, suiviTransactions } = await import('./suivi-transactions.js');
  const { lignesDeLaMemoire } = await import('./memoire/record-memoire.js');
  const aujourdhui = jourParis(maintenant);
  const debutDemande = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - (jours - 1) * 86400000).toISOString().slice(0, 10);
  const depuis = debutDemande < DEPART ? DEPART : debutDemande;
  const joursReels = Math.max(1, Math.round((Date.parse(`${aujourdhui}T12:00:00Z`) - Date.parse(`${depuis}T12:00:00Z`)) / 86400000) + 1);

  const donnees = {
    fiches: lignesDeLaMemoire().map((l) => ({ qui: bas(l.qui), jour: String(l.jour || '').slice(0, 10) })),
    dossiers: Records.list('Deal').filter((d) => !d.test && !d.essai_marche && !d.essai).map((d) => ({ qui: bas(d.cree_par || d.created_by), jour: jourDe(d.cree_le || d.created_date) })),
    projets: Records.list('Project').filter((x) => !x.test && !x.essai).map((x) => ({ qui: bas(x.created_by), jour: jourDe(x.created_date) })),
  };

  let lois = null;
  let source = null;
  let actes = null;
  let actes12 = 0;
  try {
    const s = await suiviTransactions({});
    if (s.configure !== false) {
      const cartes = s.cartes || [];
      // Une transaction sans statut ne compte pas comme offre (13 déc. 2026, Jules : « comment tu sais ça ? ») : ce sont
      // des essais et des doublons (« Essai Claude (à supprimer) », deux « MACSF - LEPAS » le 30 nov.).
      lois = cartes.filter((c) => c.statut && String(c.cree_le || '').slice(0, 10) >= depuis).length;
      source = 'twenty';
      actes = cartes.filter((c) => c.statut === 'FINALISEE' && String(c.date_acte || c.depuis || '').slice(0, 10) >= depuis).length;
      const debut12 = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - 365 * 86400000).toISOString().slice(0, 10);
      actes12 = cartes.filter((c) => c.statut === 'FINALISEE' && String(c.date_acte || c.depuis || '').slice(0, 10) >= debut12).length;
    }
  } catch { /* Twenty muet : l'entonnoir s'arrête aux projets. */ }
  // Les offres sur Yousign, dès qu'un export y a été déposé (13 déc. 2026, Jules) : une par client et par bien, signée,
  // datée de son premier envoi (server/offres-yousign.js). Twenty datait les offres du jour de leur saisie.
  const { offresYousign } = await import('./offres-yousign.js');
  const yousign = offresYousign();
  if (yousign) {
    lois = yousign.offres.filter((o) => o.envoi >= depuis && o.envoi <= aujourdhui).length;
    source = 'yousign';
  }

  const taux = tauxEquipe({ actes12 });
  const equipe = entonnoirDeLaPeriode({ donnees, lois, actes, depuis, jours: joursReels, taux });
  const personnes = equipeDuSuivi().filter((p) => p.email).map((p) => {
    const e = entonnoirDeLaPeriode({ donnees, depuis, jours: joursReels, taux, qui: bas(p.email) });
    return { nom: p.nom, prenom: String(p.nom || '').split(' ')[0], email: bas(p.email), etapes: e.etapes, focus: e.focus, global: e.global };
  }).filter((p) => p.etapes.some((x) => x.nombre > 0))
    .sort((a, b) => b.etapes[0].nombre - a.etapes[0].nombre || a.prenom.localeCompare(b.prenom));

  return {
    ok: true, depuis, jours: joursReels, borne: depuis !== debutDemande, twenty: actes != null,
    offres: { source, jusqua: yousign?.jusqua || null },
    cibles: { moyennes: MOYENNES_EQUIPE, ...taux },
    equipe, personnes,
  };
}
