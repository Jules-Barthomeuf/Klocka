// Les objectifs de chacun (11 déc. 2026, Jules : « le but, c'est que notre équipe fasse plus de projets » ; « fais ceci,
// une page suivi complète »). Sans IA, lu dans la base et dans les Transactions de Twenty (le Suivi des transactions).
//
// Quatre blocs :
//   1. L'objectif : chacun choisit un montant de primes sur 12 mois ; il devient un nombre de projets à mener au bout,
//      selon sa façon de travailler (seul, leader, co-leader) et le palier du 6e projet (server/suivi-transactions.js,
//      PRIMES : les projets se comptent depuis le début, en cours compris ; Jules a gardé cette règle le 11 déc.).
//   2. L'entonnoir : de ce nombre on remonte aux projets présentés, aux dossiers pré-analysés et aux fiches reçues par
//      semaine, sur les moyennes de l'équipe données par Jules (MOYENNES_EQUIPE) et la part des projets présentés qui
//      va à l'acte, mesurée dans Twenty ; l'étape qui bloque est celle où l'écart se creuse.
//   3. Aujourd'hui : les relances du jour, les fiches, dossiers et projets de la semaine, face à ce qu'il faut.
//   4. Les primes : acquises à l'acte (sur 12 mois et en tout), en cours (le total, 11 déc. 2026, Jules : « tu mets le
//      total »), le palier.
//
// Privé (Jules, 11 déc. 2026) : chacun voit ses chiffres et l'objectif de l'équipe ; Jules voit tout le monde.

import { Records } from './db.js';
import { PRIMES, ETAPES } from './suivi-transactions.js';

const ENTITE = 'ObjectifPrimes';
export const SEMAINES = 52;
// Les moyennes de l'équipe, par mois (11 déc. 2026, Jules : « base-toi sur les moyennes de l'équipe » : 100 à 120 fiches
// reçues, environ 40 dossiers pré-analysés, environ 15 projets présentés). À changer ici quand elles bougent.
export const MOYENNES_EQUIPE = { fiches: 110, dossiers: 40, projets: 15 };
// La part des projets présentés qui va à l'acte : mesurée dans Twenty (actes des 12 derniers mois ÷ 12 ÷ 15 présentés par
// mois) ; faute d'au moins trois actes, un sur quinze.
export const ACTE_PAR_PROJET_DEFAUT = 1 / 15;

const bas = (e) => String(e || '').trim().toLowerCase();
const jourIso = (d) => d.toISOString().slice(0, 10);
const moinsJours = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - n); return x; };
const jourParis = (d) => d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });

/** Pure : la part de chaque rôle dans les projets d'une personne ; sans historique, seul. */
export function mixDe(roles = []) {
  if (!roles.length) return { seul: 1, leader: 0, coleader: 0, connu: false };
  const n = roles.length;
  const c = (r) => roles.filter((x) => x === r).length / n;
  return { seul: c('seul'), leader: c('leader'), coleader: c('coleader'), connu: true };
}

/** Pure : la prime attendue du projet de rang `rang` (1 = le premier), selon le mix. */
export function primeAttendue(rang, mix) {
  const i = rang >= PRIMES.palier ? 1 : 0;
  return mix.seul * PRIMES.seul[i] + mix.leader * PRIMES.leader[i] + mix.coleader * PRIMES.coleader[i];
}

/** Pure : combien de projets menés au bout pour gagner `reste` €, à partir du rang déjà atteint. */
export function projetsNecessaires({ reste, rang = 0, mix }) {
  let n = 0;
  let somme = 0;
  while (somme < reste && n < 1000) { n += 1; somme += primeAttendue(rang + n, mix); }
  return { n, somme: Math.round(somme) };
}

/** Pure : les taux de l'équipe, des moyennes de Jules et des actes mesurés. */
export function tauxEquipe({ actes12 = 0, moyennes = MOYENNES_EQUIPE } = {}) {
  const mesure = actes12 >= 3;
  return {
    dossier_par_fiche: moyennes.dossiers / moyennes.fiches,
    projet_par_dossier: moyennes.projets / moyennes.dossiers,
    acte_par_projet: mesure ? actes12 / 12 / moyennes.projets : ACTE_PAR_PROJET_DEFAUT,
    acte_mesure: mesure,
  };
}

/**
 * Pure : l'entonnoir en totaux sur 12 mois (11 déc. 2026, Jules : « un objectif au total : le nombre de fiches que je
 * devrais recevoir, pareil pour les projets présentés ; des trucs au global »). Des actes qu'il faut dans l'année, on
 * remonte aux projets présentés, aux dossiers pré-analysés et aux fiches reçues ; en face, ce qui a été fait sur les 12
 * derniers mois. L'étape qui bloque est celle où le rapport « fait ÷ objectif » chute le plus par rapport à l'étape d'avant
 * (les fiches : leur propre rapport).
 */
export function entonnoir({ actes, taux, fait }) {
  const presentes = Math.ceil(actes / taux.acte_par_projet);
  const dossiers = Math.ceil(presentes / taux.projet_par_dossier);
  const fiches = Math.ceil(dossiers / taux.dossier_par_fiche);
  const etapes = [
    { cle: 'fiches', mot: 'Fiches reçues', objectif: fiches, fait: fait.fiches },
    { cle: 'dossiers', mot: 'Dossiers pré-analysés', objectif: dossiers, fait: fait.dossiers },
    { cle: 'projets', mot: 'Projets présentés', objectif: presentes, fait: fait.projets },
    { cle: 'actes', mot: 'Projets à l\'acte', objectif: actes, fait: fait.actes },
  ].map((e) => ({ ...e, rapport: e.objectif ? e.fait / e.objectif : null }));
  let blocage = null;
  if (actes > 0) {
    let pire = Infinity;
    let avant = 1;
    for (const e of etapes) {
      const chute = e.rapport / Math.max(avant, 0.0001);
      if (chute < pire && e.rapport < 1) { pire = chute; blocage = e.cle; }
      avant = e.rapport;
    }
  }
  return { etapes, blocage };
}

/** Pure : la phrase de l'étape qui bloque. */
export function phraseBlocage(blocage) {
  if (blocage === 'fiches') return 'Pas assez de fiches reçues : relancer les agents, les A d\'abord, et les fiches promises.';
  if (blocage === 'dossiers') return 'Les fiches reçues ne sont pas assez pré-analysées : trier chaque fiche le jour où elle arrive.';
  if (blocage === 'projets') return 'Trop peu de dossiers deviennent des projets présentés : présenter plus vite aux clients.';
  if (blocage === 'actes') return 'Les projets présentés vont trop rarement à l\'acte : suivre chaque offre jusqu\'au compromis.';
  return null;
}

/** Pure : les primes d'une personne à partir des cartes du Suivi des transactions (`primes` posées par primesDesDeals). */
export function primesDe(nom, cartes, { aujourdhui }) {
  const debut12 = jourIso(moinsJours(new Date(`${aujourdhui}T12:00:00Z`), 365));
  let rang = 0;
  const roles = [];
  const out = { acquis_12_mois: 0, acquis_total: 0, en_cours: 0, projets_en_cours: 0, projets_finalises_12_mois: 0 };
  for (const c of cartes) {
    const p = (c.primes || []).find((x) => x.nom === nom);
    if (!p) continue;
    rang = Math.max(rang, p.rang);
    roles.push(p.role);
    if (c.statut === 'FINALISEE') {
      out.acquis_total += p.montant;
      const acte = c.date_acte || c.depuis || null;
      if (acte && acte >= debut12) { out.acquis_12_mois += p.montant; out.projets_finalises_12_mois += 1; }
    } else {
      out.en_cours += p.montant;
      out.projets_en_cours += 1;
    }
  }
  const i = rang + 1 >= PRIMES.palier ? 1 : 0;
  return { ...out, rang, palier: PRIMES.palier, mix: mixDe(roles), prochain: { seul: PRIMES.seul[i], leader: PRIMES.leader[i], coleader: PRIMES.coleader[i] } };
}

// ---------------------------------------------------------------------------
// L'objectif enregistré
// ---------------------------------------------------------------------------

export function objectifDe(email) {
  return Records.findBy(ENTITE, 'email', bas(email)) || null;
}

export function poserObjectif({ email, montant, par = null }) {
  const m = Math.round(Number(montant));
  if (!Number.isFinite(m) || m < 0 || m > 1_000_000) throw Object.assign(new Error('Un montant en euros, par exemple 6000.'), { status: 400 });
  const e = bas(email);
  const vu = objectifDe(e);
  const v = { email: e, montant: m, par: bas(par) || null, le: new Date().toISOString() };
  if (vu) Records.update(ENTITE, vu.id, v); else Records.create(ENTITE, v);
  return { ok: true, montant: m };
}

// ---------------------------------------------------------------------------
// Le tableau complet
// ---------------------------------------------------------------------------

/** Les comptes d'une période (depuis `depuis`), pour une personne ou pour toute l'équipe (null). */
function comptes({ fiches, dossiers, projets }, qui, depuis) {
  const n = (l) => l.filter((x) => x.jour >= depuis && (!qui || x.qui === qui.email)).length;
  return { fiches: n(fiches), dossiers: n(dossiers), projets: n(projets) };
}

export async function suiviObjectifs({ user, email = null, maintenant = new Date() } = {}) {
  const { equipeDuSuivi, suiviTransactions } = await import('./suivi-transactions.js');
  const { estSuperAdmin } = await import('./acces-pages.js');
  const { lignesDeLaMemoire } = await import('./memoire/record-memoire.js');
  const moi = bas(user?.email);
  const tout = estSuperAdmin(user);
  const equipe = equipeDuSuivi();
  const aujourdhui = jourParis(maintenant);
  const ici = new Date(`${aujourdhui}T12:00:00Z`);

  let cartes = [];
  let twenty = true;
  try {
    const s = await suiviTransactions({});
    twenty = s.configure !== false;
    cartes = s.cartes || [];
  } catch { twenty = false; }

  // Comptés comme la page Statistiques : les fiches de la Mémoire, les dossiers créés, les projets créés (ni test ni essai).
  const jourDe = (v) => (v ? jourParis(new Date(v)) : '');
  const fiches = lignesDeLaMemoire().map((l) => ({ qui: bas(l.qui), jour: String(l.jour || '').slice(0, 10) }));
  const dossiers = Records.list('Deal').filter((d) => !d.test && !d.essai_marche && !d.essai).map((d) => ({ qui: bas(d.cree_par || d.created_by), jour: jourDe(d.cree_le || d.created_date) }));
  const projets = Records.list('Project').filter((x) => !x.test && !x.essai).map((x) => ({ qui: bas(x.created_by), jour: jourDe(x.created_date) }));
  const donnees = { fiches, dossiers, projets };

  const debut12 = jourIso(moinsJours(ici, 365));
  const actes12 = cartes.filter((c) => c.statut === 'FINALISEE' && (c.date_acte || c.depuis || '') >= debut12).length;
  const taux = tauxEquipe({ actes12 });

  const personne = (p) => {
    const objectif = objectifDe(p.email);
    const primes = primesDe(p.valeur, cartes, { aujourdhui });
    const montant = objectif?.montant ?? null;
    const reste = montant == null ? null : Math.max(0, montant - primes.acquis_12_mois - primes.en_cours);
    const besoin = reste == null ? null : projetsNecessaires({ reste, rang: primes.rang, mix: primes.mix });
    // L'objectif de l'année entière : les actes qu'il faut pour gagner tout le montant, à partir du rang d'il y a 12 mois.
    const rangDebut = Math.max(0, primes.rang - primes.projets_en_cours - primes.projets_finalises_12_mois);
    const actes = montant ? projetsNecessaires({ reste: montant, rang: rangDebut, mix: primes.mix }).n : 0;
    const fait = { ...comptes(donnees, p, debut12), actes: primes.projets_finalises_12_mois };
    const ent = actes ? entonnoir({ actes, taux, fait }) : null;
    return {
      nom: p.nom, email: p.email, moi: p.email === moi,
      objectif: montant, objectif_le: objectif?.le || null,
      primes, reste, projets_necessaires: besoin?.n ?? null,
      entonnoir: ent, blocage: ent?.blocage || null, blocage_phrase: ent ? phraseBlocage(ent.blocage) : null,
    };
  };

  const visibles = equipe.filter((p) => tout || p.email === moi);
  const choisi = (tout && email ? equipe.find((p) => p.email === bas(email)) : null) || equipe.find((p) => p.email === moi) || (tout ? equipe[0] : null);
  const detail = choisi ? personne(choisi) : null;
  // Les relances du jour, pour la personne regardée (le même calcul que la page Relances).
  if (detail) {
    try {
      const { mesRelances } = await import('./prospection/mes-relances.js');
      const m = await mesRelances({ email: choisi.email, role: 'admin' }, { maintenantD: maintenant });
      detail.relances = { faites: m.faites ?? null, total: m.faites != null && m.restantes != null ? m.faites + m.restantes : null };
    } catch { detail.relances = null; }
  }

  // L'équipe : la somme des objectifs, ce qui est acquis, les projets à l'acte sur 12 mois, et l'étape qui bloque.
  const tous = equipe.map(personne);
  const avecObjectif = tous.filter((x) => x.objectif != null);
  const projetsEquipe = avecObjectif.reduce((t, x) => t + (x.projets_necessaires || 0), 0);
  const actesEquipe = avecObjectif.reduce((t, x) => t + (x.entonnoir?.etapes.find((e) => e.cle === 'actes')?.objectif || 0), 0);
  const entEquipe = actesEquipe ? entonnoir({ actes: actesEquipe, taux, fait: { ...comptes(donnees, null, debut12), actes: actes12 } }) : null;
  return {
    ok: true, aujourdhui, twenty, tout,
    hypotheses: { moyennes: MOYENNES_EQUIPE, actes_12_mois: actes12, acte_mesure: taux.acte_mesure, primes: PRIMES },
    taux,
    personnes: visibles.map((p) => ({ nom: p.nom, email: p.email })),
    detail,
    equipe: {
      objectif: avecObjectif.reduce((t, x) => t + x.objectif, 0), personnes_avec_objectif: avecObjectif.length, personnes: equipe.length,
      acquis_12_mois: tous.reduce((t, x) => t + x.primes.acquis_12_mois, 0),
      projets_finalises_12_mois: actes12,
      projets_en_cours: cartes.filter((c) => ETAPES.some((e) => e.cle === c.statut) && c.statut !== 'FINALISEE').length,
      projets_necessaires: projetsEquipe || null,
      entonnoir: entEquipe, blocage_phrase: entEquipe ? phraseBlocage(entEquipe.blocage) : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Le chiffre de la semaine : les présentations
// ---------------------------------------------------------------------------
// 11 déc. 2026, Jules : « un seul chiffre hebdomadaire pour tout le monde : les présentations ; plus que les appels ou les
// fiches, c'est ce qui conditionne les offres ; un objectif simple par personne (2 par semaine chacun) et un compteur
// visible le lundi matin ; le rituel doit être asynchrone, porté par la plateforme plutôt que par une réunion ».
// Un projet présenté = un projet créé dans la plateforme (ni test ni essai), compté pour qui l'a créé, comme la page
// Statistiques. Visible de toute l'équipe. Paul n'y est pas (comme pour les relances).

export const PRESENTATIONS_PAR_SEMAINE = 2;

/** Pure : les présentations de chacun cette semaine et la semaine d'avant. `projets` : [{ qui, jour }]. */
export function presentationsParSemaine(projets, personnes, { lundi, cible = PRESENTATIONS_PAR_SEMAINE }) {
  const avant = jourIso(moinsJours(new Date(`${lundi}T12:00:00Z`), 7));
  const fin = jourIso(moinsJours(new Date(`${lundi}T12:00:00Z`), -7));
  const compte = (email, de, a) => projets.filter((x) => x.qui === email && x.jour >= de && x.jour < a).length;
  const lignes = personnes.map((p) => ({ nom: p.nom, prenom: String(p.nom || '').split(' ')[0], email: p.email, cette_semaine: compte(p.email, lundi, fin), semaine_derniere: compte(p.email, avant, lundi) }));
  const somme = (k) => lignes.reduce((t, x) => t + x[k], 0);
  return {
    lundi, lundi_avant: avant, cible, personnes: lignes,
    equipe: { cette_semaine: somme('cette_semaine'), semaine_derniere: somme('semaine_derniere'), cible: cible * lignes.length },
  };
}

export async function presentationsDeLaSemaine({ maintenant = new Date() } = {}) {
  const { equipeDuSuivi } = await import('./suivi-transactions.js');
  const { SANS_RELANCES } = await import('./prospection/niveaux.js');
  const personnes = equipeDuSuivi().filter((p) => p.email && !SANS_RELANCES.has(p.email));
  const projets = Records.list('Project').filter((x) => !x.test && !x.essai)
    .map((x) => ({ qui: bas(x.created_by), jour: x.created_date ? jourParis(new Date(x.created_date)) : '' }));
  const ici = new Date(`${jourParis(maintenant)}T12:00:00Z`);
  const lundi = jourIso(moinsJours(ici, (ici.getUTCDay() + 6) % 7));
  return { ok: true, ...presentationsParSemaine(projets, personnes, { lundi }) };
}
