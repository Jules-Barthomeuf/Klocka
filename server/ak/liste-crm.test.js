// La liste des fiches de Twenty CRM pour l'assistant (29 nov. 2026, Jules : « Qui est en prospect actuellement ? ») :
// le tableau nommé, le statut, la ville, la mise en forme, puis l'outil sur un faux écran CRM. Tout sans réseau.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-liste-crm-'));
process.env.ANTHROPIC_API_KEY = '';
const L = await import('./liste-crm.js');

// Les champs d'un tableau Clients, tels que l'écran CRM les donne (structurePour).
const opt = (...l) => l.map(([valeur, libelle]) => ({ valeur, libelle }));
const CLIENTS = [
  { nom: 'name', libelle: 'Nom', type: 'TEXT', options: [] },
  { nom: 'statutClient', libelle: 'Statut Client', type: 'SELECT', options: opt(['RECHERCHE', 'Recherche'], ['INTERET', 'Intérêt'], ['MANDAT_SIGNE', 'Mandat signé'], ['STAND_BY', 'Stand-by']) },
  { nom: 'mandatSigne', libelle: 'Mandat Signé', type: 'SELECT', options: opt(['MANDAT_SIGNE', 'Mandat signé'], ['OUI', 'Oui'], ['NON', 'Non']) },
  { nom: 'groupe', libelle: 'Groupe', type: 'SELECT', options: opt(['CLIENTS_EN_COURS', 'Clients en cours'], ['PROSPECTS_CHAUDS', 'Prospects chauds']) },
  { nom: 'source', libelle: 'Source', type: 'SELECT', options: opt(['LINKEDIN', 'LINKEDIN']) },
  { nom: 'eMail', libelle: 'E-mail', type: 'EMAILS', options: [] },
  { nom: 'telephone', libelle: 'Téléphone', type: 'PHONES', options: [] },
  { nom: 'budget', libelle: 'Budget', type: 'NUMBER', options: [] },
  { nom: 'localisation', libelle: 'Localisation', type: 'ADDRESS', options: [] },
  { nom: 'lieuDeRecherche', libelle: 'Lieu de recherche', type: 'TEXT', options: [] },
  { nom: 'remarque', libelle: 'Remarque', type: 'TEXT', options: [] },
  { nom: 'createdAt', libelle: 'Créée le', type: 'DATE_TIME', options: [] },
];

test('le tableau nommé : alias, nom Twenty tel quel, clients par défaut', () => {
  assert.equal(L.singulierDe('Clients'), 'clients');
  assert.equal(L.singulierDe('prospect'), 'prospects');
  assert.equal(L.singulierDe('agents immobiliers'), 'agentImmobilier');
  assert.equal(L.singulierDe('Propriétés'), 'proprietes');
  assert.equal(L.singulierDe('KP prospects'), 'kpProspects');
  assert.equal(L.singulierDe('fiches'), 'proprietesKlocka');
  assert.equal(L.singulierDe('transactions2026'), 'transactions2026');
  assert.equal(L.singulierDe(''), 'clients');
  assert.equal(L.singulierDe(undefined), 'clients');
  assert.equal(L.singulierDe("n'importe quoi !"), null);
});

test('le statut : un choix égal d\'abord, sur tous les champs de statut ; sinon ce qui contient le mot', () => {
  const r = L.resoudreStatut(CLIENTS, 'recherche');
  assert.equal(r.filtre, 'statutClient[in]:["RECHERCHE"]');
  assert.deepEqual(r.retenus, [{ champ: 'Statut Client', valeurs: ['Recherche'] }]);
  // Sans accents ni majuscules, et sur le statut et le mandat à la fois.
  const m = L.resoudreStatut(CLIENTS, 'MANDAT SIGNE');
  assert.equal(m.filtre, 'or(statutClient[in]:["MANDAT_SIGNE"],mandatSigne[in]:["MANDAT_SIGNE"])');
  assert.equal(L.resoudreStatut(CLIENTS, 'interet').filtre, 'statutClient[in]:["INTERET"]');
  // « prospect » : aucun choix égal, le groupe « Prospects chauds » le contient.
  const p = L.resoudreStatut(CLIENTS, 'prospect');
  assert.equal(p.filtre, 'groupe[in]:["PROSPECTS_CHAUDS"]');
  // La source n'est pas un statut.
  assert.ok(L.resoudreStatut(CLIENTS, 'linkedin').erreur);
});

test('un statut inconnu rend les choix du tableau', () => {
  const r = L.resoudreStatut(CLIENTS, 'signé chez le notaire');
  assert.match(r.erreur, /Aucun statut « signé chez le notaire »/);
  assert.deepEqual(r.statuts.map((s) => s.champ), ['Statut Client', 'Groupe', 'Mandat Signé']);
  assert.deepEqual(r.statuts[0].choix, ['Recherche', 'Intérêt', 'Mandat signé', 'Stand-by']);
  assert.deepEqual(L.resoudreStatut(CLIENTS, ''), { filtre: null, retenus: [] });
});

test('la ville : chaque colonne de lieu, la ville et la rue des adresses, le code postal pour un département', () => {
  assert.equal(L.filtreVille(CLIENTS, 'Nice'),
    'or(localisation.addressCity[ilike]:"%Nice%",localisation.addressStreet1[ilike]:"%Nice%",lieuDeRecherche[ilike]:"%Nice%")');
  assert.equal(L.filtreVille(CLIENTS, '06'),
    'or(localisation.addressPostcode[ilike]:"06%",localisation.addressCity[ilike]:"%06%",localisation.addressStreet1[ilike]:"%06%",lieuDeRecherche[ilike]:"%06%")');
  assert.equal(L.filtreVille([{ nom: 'ville', type: 'TEXT' }, { nom: 'entreprise', type: 'TEXT' }], 'Lyon'), 'ville[ilike]:"%Lyon%"');
  assert.equal(L.filtreVille([{ nom: 'entreprise', type: 'TEXT' }], 'Lyon'), null);
  assert.equal(L.filtreVille(CLIENTS, '  '), null);
  // Une valeur avec un guillemet reste une chaîne.
  assert.equal(L.filtreVille([{ nom: 'ville', type: 'TEXT' }], 'L"A'), 'ville[ilike]:"%L\\"A%"');
});

test('les colonnes utiles : le statut, l\'argent, le lieu, le téléphone, le mail ; ni le nom ni les dates', () => {
  assert.deepEqual(L.colonnesUtiles(CLIENTS).map((c) => c.nom), ['statutClient', 'mandatSigne', 'groupe', 'budget', 'localisation', 'lieuDeRecherche', 'telephone', 'eMail']);
});

test('une ligne : le nom, le premier statut rempli, les colonnes remplies sous leur titre, le lien vers la fiche', () => {
  const fiche = {
    id: '11111111-2222-3333-4444-555555555555', name: 'Raphaël Test', statutClient: 'RECHERCHE', mandatSigne: null, groupe: 'CLIENTS_EN_COURS',
    budget: 450000, localisation: { addressStreet1: '', addressCity: 'Nice', addressCountry: 'France' }, lieuDeRecherche: '',
    telephone: { primaryPhoneNumber: '612345678', primaryPhoneCallingCode: '+33' }, eMail: { primaryEmail: 'raphael@test.fr' },
  };
  assert.deepEqual(L.ligneCrm(fiche, L.colonnesUtiles(CLIENTS), { singulier: 'clients' }), {
    id: '11111111-2222-3333-4444-555555555555',
    nom: 'Raphaël Test',
    statut: 'Recherche',
    colonnes: { Groupe: 'Clients en cours', Budget: '450000', Localisation: 'Nice, France', 'Téléphone': '+33612345678', 'E-mail': 'raphael@test.fr' },
    lien: '/CRM?t=clients&f=11111111-2222-3333-4444-555555555555',
  });
  assert.deepEqual(L.ligneCrm({ id: 'x', name: { firstName: 'Ana', lastName: 'Lopez' } }, []), { id: 'x', nom: 'Ana Lopez', statut: null, colonnes: {} });
  assert.equal(L.ligneCrm({ id: 'y' }, []).nom, '(sans nom)');
});

test('la mise en forme : le total, les fiches, la suite et ce qu\'il faut en faire', () => {
  const objet = { singulier: 'clients', nom: 'Clients', champs: CLIENTS };
  const page = { fiches: [{ id: 'a', name: 'A', statutClient: 'INTERET' }, { id: 'b', name: 'B' }], total: 34, suite: 'curseur-2', liens: {} };
  const r = L.miseEnFormeListe({ objet, page, filtres: { ville: 'Nice' } });
  assert.equal(r.ok, true);
  assert.equal(r.tableau, 'Clients');
  assert.equal(r.total, 34);
  assert.equal(r.montrees, 2);
  assert.equal(r.suite, 'curseur-2');
  assert.deepEqual(r.fiches.map((f) => [f.nom, f.statut]), [['A', 'Intérêt'], ['B', null]]);
  assert.match(r.note, /2 fiches montrées sur 34.*suite/);
  assert.match(L.miseEnFormeListe({ objet, page: { fiches: [], total: 0, suite: null } }).note, /Aucune fiche dans Clients/);
  assert.match(L.miseEnFormeListe({ objet, page: { fiches: [{ id: 'a', name: 'A' }], total: 1, suite: null } }).note, /1 fiche, toutes montrées/);
});

/** Un faux écran CRM : le tableau vu et la page demandée sont gardés pour les vérifier. */
function fauxEcran({ champs = CLIENTS, fiches = [], total = fiches.length, suite = null, ferme = false } = {}) {
  const appels = [];
  return {
    appels,
    tableauVu: async (qui, singulier) => {
      appels.push({ tableauVu: { qui, singulier } });
      if (ferme) throw Object.assign(new Error('Tableau introuvable.'), { status: 404 });
      return { singulier, nom: singulier === 'prospects' ? 'Prospects' : 'Clients', champs };
    },
    page: async (qui, singulier, options) => {
      appels.push({ page: { qui, singulier, options } });
      return { fiches, total, suite, liens: {} };
    },
  };
}
const JULES = { email: 'jules@test.fr', role: 'admin' };

test("l'outil : les filtres partent à Twenty en un seul « et », 20 par page, sans favoris, avec les droits de la personne", async () => {
  const E = fauxEcran({ fiches: [{ id: 'a', name: 'Paul Test', statutClient: 'RECHERCHE', budget: 300000 }], total: 1 });
  const r = await L.listerFichesCrm({ tableau: 'clients', statut: 'recherche', ville: 'Nice', texte: 'Paul' }, JULES, { ecran: E });
  assert.equal(r.ok, true);
  assert.equal(r.total, 1);
  assert.deepEqual(r.fiches[0], { id: 'a', nom: 'Paul Test', statut: 'Recherche', colonnes: { Budget: '300000' }, lien: '/CRM?t=clients&f=a' });
  assert.deepEqual(r.filtres, { statut: [{ champ: 'Statut Client', valeurs: ['Recherche'] }], ville: 'Nice', texte: 'Paul' });
  const { page } = E.appels.find((a) => a.page);
  assert.deepEqual(page.qui, { email: 'jules@test.fr', admin: true, mandataire: false });
  assert.equal(page.singulier, 'clients');
  assert.equal(page.options.q, 'Paul');
  assert.equal(page.options.limite, 20);
  assert.equal(page.options.favoris, false);
  assert.equal(page.options.apres, null);
  assert.equal(page.options.brut, 'and(statutClient[in]:["RECHERCHE"],or(localisation.addressCity[ilike]:"%Nice%",localisation.addressStreet1[ilike]:"%Nice%",lieuDeRecherche[ilike]:"%Nice%"))');
});

test("l'outil : la suite et la limite passent, un mandataire lit avec ses droits", async () => {
  const E = fauxEcran();
  await L.listerFichesCrm({ tableau: 'prospects', suite: 'curseur-2', limite: 500 }, { email: 'm@kp.fr', role: 'mandataire' }, { ecran: E });
  const { page } = E.appels.find((a) => a.page);
  assert.equal(page.singulier, 'prospects');
  assert.equal(page.options.apres, 'curseur-2');
  assert.equal(page.options.limite, 50);
  assert.equal(page.options.brut, null);
  assert.deepEqual(page.qui, { email: 'm@kp.fr', admin: false, mandataire: true });
});

test("l'outil : un statut inconnu ne lit rien et rend les choix ; « prospect » sur Clients renvoie au tableau Prospects", async () => {
  const sansGroupe = CLIENTS.filter((c) => c.nom !== 'groupe');
  const E = fauxEcran({ champs: sansGroupe });
  const r = await L.listerFichesCrm({ tableau: 'clients', statut: 'prospect' }, JULES, { ecran: E });
  assert.equal(r.ok, false);
  assert.match(r.error, /Aucun statut « prospect »/);
  assert.match(r.error, /rappelle avec tableau prospect, sans statut/);
  assert.deepEqual(r.statuts[0].choix, ['Recherche', 'Intérêt', 'Mandat signé', 'Stand-by']);
  assert.ok(!E.appels.some((a) => a.page), 'pas de lecture de Twenty');
});

test("l'outil : un tableau fermé ou inconnu, un tableau sans colonne de lieu", async () => {
  assert.match((await L.listerFichesCrm({ tableau: 'kp_clients' }, JULES, { ecran: fauxEcran({ ferme: true }) })).error, /n'existe pas dans Twenty CRM ou ne t'est pas ouvert/);
  assert.match((await L.listerFichesCrm({ tableau: '???' }, JULES, { ecran: fauxEcran() })).error, /Tableau « \?\?\? » inconnu/);
  const r = await L.listerFichesCrm({ tableau: 'clients', ville: 'Nice' }, JULES, { ecran: fauxEcran({ champs: [{ nom: 'name', type: 'TEXT' }] }) });
  assert.match(r.error, /pas de colonne de ville/);
});

test("l'assistant : lire_fiche_crm et lister_fiches_crm, plus de Monday dans ce que lit le modèle", async () => {
  const { OUTILS, consigneStable } = await import('./agent.js');
  const noms = OUTILS.map((o) => o.name);
  assert.ok(noms.includes('lire_fiche_crm') && noms.includes('lister_fiches_crm'));
  assert.ok(!noms.includes('lire_fiche_monday'));
  const liste = OUTILS.find((o) => o.name === 'lister_fiches_crm');
  assert.match(liste.description, /qui est en prospect/);
  assert.match(liste.description, /mes clients à Nice/);
  assert.deepEqual(Object.keys(liste.input_schema.properties), ['tableau', 'statut', 'ville', 'texte', 'limite', 'suite']);
  // Les noms des outils d'écriture gardent « monday » (journal d'annulation, banc) ; leurs descriptions parlent de Twenty.
  for (const o of OUTILS) assert.doesNotMatch(JSON.stringify({ d: o.description, s: o.input_schema }), /monday/i, o.name);
  assert.doesNotMatch(consigneStable(), /monday/i);
});

test("la v2 : crm_lire (liste, fiche), et les anciens monday_lire, monday_ecrire encore traduits", async () => {
  const { GROUPES, versAncien, outilsV2 } = await import('./outils-v2.js');
  const { OUTILS } = await import('./agent.js');
  assert.deepEqual(versAncien({ name: 'crm_lire', input: { action: 'liste', tableau: 'prospects' } }), { name: 'lister_fiches_crm', input: { tableau: 'prospects' } });
  assert.deepEqual(versAncien({ name: 'crm_lire', input: { action: 'fiche', nom: 'Raphaël' } }), { name: 'lire_fiche_crm', input: { nom: 'Raphaël' } });
  assert.deepEqual(versAncien({ name: 'monday_lire', input: { nom: 'Raphaël' } }), { name: 'lire_fiche_crm', input: { nom: 'Raphaël' } });
  assert.deepEqual(versAncien({ name: 'monday_ecrire', input: { action: 'client', nom: 'X' } }), { name: 'creer_client_monday', input: { nom: 'X' } });
  assert.ok(!GROUPES.some((g) => /monday/.test(g.nom)));
  const crm = outilsV2(OUTILS).find((d) => d.name === 'crm_lire');
  assert.match(crm.description, /qui est en prospect/);
  assert.deepEqual(crm.input_schema.required, ['action']);
  for (const k of ['statut', 'ville', 'suite', 'nom', 'crm_id']) assert.ok(crm.input_schema.properties[k], k);
});
