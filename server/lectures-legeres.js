// Les dossiers et les projets en quelques champs (18 déc. 2026, Jules : « tout en dessous d'une seconde »).
//
// Un dossier (Deal) pèse jusqu'à plusieurs centaines de Ko (lots, enrichissements, analyses), un projet autant (photos,
// textes) : les compter pour le Dashboard, l'objectif ou les Statistiques décodait plusieurs Mo à chaque ouverture, et
// plusieurs fois par page. Ici, les seuls champs utiles, lus par la base, gardés tant que rien n'est écrit dans l'entité
// (Records.garde). Listes partagées : ne pas les modifier en place.

import { Records } from './db.js';

const CHAMPS_DOSSIER = ['deal_id', 'nom', 'test', 'essai', 'essai_marche', 'supprime', 'cree_par', 'cree_le', 'lots[0].lot.adresse', 'lots[0].enrichissement.commune.nom'];
// Les clients et le prix aussi (18 déc. 2026) : la fiche d'un client et les étapes du Dashboard cherchent ses projets.
const CHAMPS_PROJET = ['titre', 'test', 'essai', 'archive', 'archived', 'adresse_complete', 'deal_id', 'ville', 'client_email', 'client_emails', 'prix_acquisition', 'sim_prix_bien_fai', 'sim_prix_bien_negocie'];
// L'ordre de Records.list : le plus récent d'abord.
const recentsDabord = (l) => l.sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')));

/** Les dossiers : { id, created_date, updated_date, created_by, deal_id, nom, test, essai, essai_marche, supprime, cree_par, cree_le, adresse, commune }. */
export const dossiersLegers = () => Records.garde('legers:dossiers', ['Deal'], () => recentsDabord(Records.champs('Deal', CHAMPS_DOSSIER, { colonnes: true }))
  .map(({ 'lots[0].lot.adresse': adresse, 'lots[0].enrichissement.commune.nom': commune, ...d }) => ({ ...d, adresse: adresse ?? null, commune: commune ?? null })));

/** Les projets : { id, created_date, updated_date, created_by, et les champs de CHAMPS_PROJET }. */
export const projetsLegers = () => Records.garde('legers:projets', ['Project'], () => recentsDabord(Records.champs('Project', CHAMPS_PROJET, { colonnes: true })));
