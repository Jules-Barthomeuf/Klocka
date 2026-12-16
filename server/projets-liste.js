// La liste des Projets de l'équipe, par pages (30 oct. 2026), filtrée et triée ici.
// Maquette « Projets » du 4 déc. 2026 (Jules, Klocka-page-projets.html) : un sélecteur Tous / Avec clients / Sans client /
// Archivés, chacun avec son nombre, et « Trier par » Rendement, Prix ou Clients possibles (Récents par défaut, l'ordre
// d'avant). « Avec clients » : au moins un investisseur du CRM correspond au projet (investisseursPourProjet).

import { rendementGlobalNetDuProjet, prixRevientDuProjet } from '../src/components/simulator/CalculFinancier.js';

export const PAR_PAGE = 20;
export const TRIS_PROJETS = ['recents', 'rendement', 'prix', 'clients'];

const nombre = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** Le rendement net affiché sur la carte (mêmes sources que chiffresDuProjet, CarteProjet.jsx). */
export function rendementDuProjet(p) {
  return nombre(p.rendement_net) || nombre(rendementGlobalNetDuProjet(p)) || nombre(p.sim_rendement_locatif_global_net);
}

/** Le prix affiché sur la carte : le prix de revient du simulateur depuis le 15 déc. 2026 (Jules), sinon le FAI. */
export function prixDuProjet(p) {
  return nombre(prixRevientDuProjet(p)) || nombre(p.sim_prix_bien_fai) || nombre(p.prix_acquisition) || nombre(p.sim_prix_bien_negocie);
}

/**
 * @param {object[]} visibles  les projets que la personne peut voir, du plus récent au plus ancien
 * @param {object} demande     { page, q, vue: 'tous'|'avec'|'sans'|'archives', statut, tri }
 * @param {Record<string, number>} clientsParProjet  le nombre de clients possibles par id de projet
 */
export function listerProjets(visibles, demande = {}, clientsParProjet = {}) {
  const page = Math.max(1, Number.parseInt(demande.page, 10) || 1);
  const q = String(demande.q || '').trim().toLowerCase();
  const vue = ['avec', 'sans', 'archives'].includes(demande.vue) ? demande.vue : 'tous';
  const statut = String(demande.statut || 'all');
  const tri = TRIS_PROJETS.includes(demande.tri) ? demande.tri : 'recents';
  const nbClients = (p) => clientsParProjet[p.id] || 0;

  const cherche = (p) => !q || [p.titre, p.adresse_complete, p.client_email].some((x) => String(x || '').toLowerCase().includes(q));
  const enCours = visibles.filter((p) => !p.archived);
  const archives = visibles.filter((p) => p.archived);
  const groupes = {
    tous: enCours.length,
    avec: enCours.filter((p) => nbClients(p) > 0).length,
    sans: enCours.filter((p) => nbClients(p) === 0).length,
    archives: archives.length,
  };

  let gardes = (vue === 'archives' ? archives : enCours)
    .filter((p) => (vue === 'avec' ? nbClients(p) > 0 : vue === 'sans' ? nbClients(p) === 0 : true))
    .filter((p) => (statut === 'all' || p.statut === statut) && cherche(p));
  // Tri stable : à valeur égale, l'ordre d'arrivée (le plus récent d'abord) tient.
  const cle = { rendement: rendementDuProjet, prix: prixDuProjet, clients: nbClients }[tri];
  if (cle) gardes = gardes.map((p, i) => [p, cle(p), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([p]) => p);

  return {
    projets: gardes.slice((page - 1) * PAR_PAGE, page * PAR_PAGE),
    total: gardes.length,
    page,
    par_page: PAR_PAGE,
    nb_projets: visibles.length,
    nb_archives: archives.length,
    groupes,
  };
}
