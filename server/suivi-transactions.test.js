import test from 'node:test';
import assert from 'node:assert/strict';
import { carte, dateDeLEtape, groupeDuStatut, suiveurs, totaux, valeursPropres } from './suivi-transactions.js';

const O = { singulier: 'transactions2027', annee: 2027 };

test("la date de l'étape : celle du jalon, en ISO ou écrite à la française", () => {
  assert.equal(dateDeLEtape({ statut: 'OFFRE_ACCEPTEE', loiAcceptee: '15/11/2026' }), '2026-11-15');
  assert.equal(dateDeLEtape({ statut: 'COMPROMIS', dateCompromis: '2026-12-01' }), '2026-12-01');
  assert.equal(dateDeLEtape({ statut: 'LOI_EN_COURS' }), null);
});

test('les personnes qui suivent', () => {
  assert.deepEqual(suiveurs('Maxime Pama, Paul De Zulueta'), ['Maxime Pama', 'Paul De Zulueta']);
  assert.deepEqual(suiveurs(null), []);
});

test("les honoraires : si tout va au bout, en cours, encaissé, par colonne et par personne (moitié chacun à deux)", () => {
  const l = [
    carte({ id: 'a', name: 'A', statut: 'OFFRE_ACCEPTEE', honoraires: 20000, retrocession: 5000, personne: 'Paul, Maxime' }, O, '2026-12-01'),
    carte({ id: 'b', name: 'B', statut: 'FINALISEE', honoraires: 10000, personne: 'Paul' }, O, '2026-11-01'),
    carte({ id: 'c', name: 'C', statut: 'AVORTEE', honoraires: 99000, personne: 'Paul' }, O, '2026-10-01'),
    carte({ id: 'd', name: 'D', statut: null, honoraires: 3000 }, O, '2026-10-01'),
  ];
  const t = totaux(l);
  assert.equal(t.en_cours.honoraires, 23000);
  assert.equal(t.en_cours.net, 18000);
  assert.equal(t.encaisse.honoraires, 10000);
  assert.equal(t.au_bout, 33000);
  assert.equal(t.par_colonne.OFFRE_ACCEPTEE.honoraires, 20000);
  assert.equal(t.par_colonne.sans.nombre, 1);
  const paul = t.par_personne.find((p) => p.nom === 'Paul');
  assert.deepEqual([paul.en_cours, paul.encaisse], [10000, 10000]);
});

test('sans le champ Clients, le client est la tête du nom', () => {
  assert.equal(carte({ id: 'x', name: 'VIAULT - LUÇON - 26' }, O, null).clients, 'VIAULT');
  assert.equal(carte({ id: 'x', name: 'VIDAL - VIERZON', clients: 'Louis Vidal' }, O, null).clients, 'Louis Vidal');
  assert.equal(carte({ id: 'x', name: 'Sans tiret' }, O, null).clients, null);
});

test("le dossier de la plateforme d'une transaction, par l'adresse", async () => {
  const { cleAdresse, dossierDe } = await import('./suivi-transactions.js');
  const dossiers = [
    { nom: 'Lorient MACSF', cle: cleAdresse('5 Place de la Libération, 56100 Lorient', 'Lorient') },
    { nom: 'KFC', cle: cleAdresse('12 rue de la République, 69002 Lyon', 'Lyon') },
  ];
  assert.equal(dossierDe('5 place de la Liberation 56100 LORIENT', dossiers), 'Lorient MACSF');
  assert.equal(dossierDe('12 rue de la République, Lyon', dossiers), 'KFC');
  assert.equal(dossierDe('12 rue de la République, Lille', dossiers), null);
  assert.equal(dossierDe('7 place de la Libération, Lorient', dossiers), null);
  assert.equal(dossierDe(null, dossiers), null);
});

test('les valeurs de la fiche, ramenées aux types de Twenty', () => {
  const v = valeursPropres({ name: ' MACSF - Lorient ', honoraires: '45 000', prixNegocie: '1 250 000,5', retrocession: '', dateCompromis: '2026-12-01', dateActeAuthentique: 'demain', inconnu: 'x', statut: 'COMPROMIS' }, 2026);
  assert.deepEqual(v, { name: 'MACSF - Lorient', honoraires: 45000, prixNegocie: 1250000.5, retrocession: null, dateCompromis: '2026-12-01', dateActeAuthentique: null, statut: 'COMPROMIS', groupe: 'TRANSACTIONS_EN_COURS' });
  assert.throws(() => valeursPropres({ statut: 'N_IMPORTE' }, 2026), /Statut inconnu/);
});

test('le groupe suit le statut', () => {
  assert.equal(groupeDuStatut('FINALISEE', 2027), 'TRANSACTIONS_REALISEE_2027');
  assert.equal(groupeDuStatut('PREEMPTION', 2026), 'TRANSACTION_AVORTEE_2026');
  assert.equal(groupeDuStatut('LOI_EN_COURS', 2026), 'TRANSACTIONS_EN_COURS');
});

test('le prix affiché revient en chiffres seuls ; les fiches liées par le nom et l\'adresse', async () => {
  assert.equal(valeursPropres({ prixAffiche: '461 100 €' }, 2027).prixAffiche, '461100');
  assert.equal(valeursPropres({ prixAffiche: 'Nous consulter' }, 2027).prixAffiche, 'Nous consulter');
  const { clientDe, proprieteDe } = await import('./suivi-transactions.js');
  const clients = [{ id: 'a', name: 'Thibaud COESSIN & Mélisandre SAUZE' }, { id: 'b', name: 'Jérémie LAGER' }];
  assert.equal(clientDe({ name: 'LAGER - THONON - 26', clients: '' }, clients).id, 'b');
  assert.equal(clientDe({ name: 'X', clients: 'Thibaud Coessin et Mélisandre Sauze' }, clients).id, 'a');
  assert.equal(clientDe({ name: 'X', clientsFicheId: 'b' }, clients).id, 'b');
  const proprietes = [{ id: 'p', name: '15 Rue du Tri Postal', adresse: { addressStreet1: '15 Rue du Tri Postal, Bordeaux, France' } }];
  assert.equal(proprieteDe({ proprietes: '15 Rue du Tri Postal, 33800 Bordeaux' }, proprietes).id, 'p');
  assert.equal(proprieteDe({ proprietes: '16 Rue du Tri Postal, 33800 Bordeaux' }, proprietes), null);
});

test('les champs des fiches liées, écrits au format de Twenty', async () => {
  const { telephoneTwenty, valeurLiee } = await import('./suivi-transactions.js');
  assert.deepEqual(telephoneTwenty('06 20 68 64 42'), { primaryPhoneNumber: '620686442', primaryPhoneCallingCode: '+33', primaryPhoneCountryCode: 'FR' });
  assert.deepEqual(telephoneTwenty('+33 6 20 68 64 42'), { primaryPhoneNumber: '620686442', primaryPhoneCallingCode: '+33', primaryPhoneCountryCode: 'FR' });
  assert.deepEqual(valeurLiee('client', 'fonds_propres', '80 000'), { fondPropre: 80000 });
  assert.deepEqual(valeurLiee('client', 'ville', 'Lyon', { localisation: { addressCity: 'Paris', addressCountry: 'France' } }), { localisation: { addressCity: 'Lyon', addressCountry: 'France' } });
  assert.deepEqual(valeurLiee('client', 'email', 'a@b.fr', { eMail: { primaryEmail: 'x@y.fr', additionalEmails: ['z@y.fr'] } }), { eMail: { primaryEmail: 'a@b.fr', additionalEmails: ['z@y.fr'] } });
  assert.deepEqual(valeurLiee('bien', 'surface', '54,2'), { m: 54.2 });
  assert.throws(() => valeurLiee('client', 'statut', 'N_IMPORTE'), /Choix inconnu/);
  assert.throws(() => valeurLiee('client', 'name', 'X'), /Champ inconnu/);
});

test('les primes : seul, leader, co-leader, et le palier du 6e projet', async () => {
  const { primesDesDeals, honorairesDeChacun } = await import('./suivi-transactions.js');
  const c = (id, statut, suivi_par, cree_le) => ({ objet: 'transactions2026', id, nom: id, statut, suivi_par, cree_le });
  const cartes = [
    c('a', 'FINALISEE', ['Paul'], '2026-01-01'),
    c('b', 'COMPROMIS', ['Paul', 'Maxime'], '2026-02-01'),
    c('x', 'AVORTEE', ['Paul'], '2026-02-15'),
    c('c', 'LOI_EN_COURS', ['Maxime', 'Paul', 'Alexis'], '2026-03-01'),
    c('d', 'OFFRE_ACCEPTEE', ['Paul'], '2026-04-01'),
    c('e', 'OFFRE_ACCEPTEE', ['Paul', 'Nora'], '2026-05-01'),
    c('f', 'FINANCEMENT_OK', ['Paul', 'Nora'], '2026-06-01'),
    c('g', 'LOI_EN_COURS', ['Paul'], '2026-07-01'),
  ];
  const p = primesDesDeals(cartes);
  assert.deepEqual(p.get('transactions2026:a').map((x) => x.montant), [500]);
  assert.deepEqual(p.get('transactions2026:b').map((x) => [x.nom, x.role, x.montant]), [['Paul', 'leader', 350], ['Maxime', 'coleader', 150]]);
  assert.equal(p.get('transactions2026:x'), undefined);
  assert.deepEqual(p.get('transactions2026:c').map((x) => [x.nom, x.montant]), [['Maxime', 350], ['Paul', 150]]);
  assert.deepEqual(p.get('transactions2026:f').map((x) => [x.nom, x.rang, x.montant]), [['Paul', 6, 450], ['Nora', 2, 150]]);
  assert.deepEqual(p.get('transactions2026:g').map((x) => [x.rang, x.montant]), [[7, 700]]);
  for (const k of cartes) k.primes = p.get(`${k.objet}:${k.id}`) || [];
  const h = honorairesDeChacun(cartes);
  assert.equal(h.Paul.prevision, 500 + 350 + 150 + 500 + 350 + 450 + 700);
  assert.equal(h.Paul.acquis, 500);
  assert.equal(h.Alexis, undefined);
});

test('les honoraires saisis : le total du détail', async () => {
  const { sommeDetail } = await import('./suivi-transactions.js');
  assert.equal(sommeDetail('500 + 500 + 350 + 150 + 500'), 2000);
  assert.equal(sommeDetail('1 500 + 500 €'), 2000);
  assert.equal(sommeDetail('150'), 150);
  assert.equal(sommeDetail('150 + abc'), null);
  assert.equal(sommeDetail(''), null);
});

test('doublons : une carte sans statut au même client qu’une autre de la même année est marquée, pas la vraie', async () => {
  const { marquerDoublons } = await import('./suivi-transactions.js');
  const cartes = marquerDoublons([
    { id: 'a', annee: 2027, nom: 'LEPAS - LORIENT', clients: 'Christophe Lepas', statut: 'OFFRE_ACCEPTEE', cree_le: '2026-12-02' },
    { id: 'b', annee: 2027, nom: 'MACSF - LEPAS', clients: 'Christophe Lepas', statut: null, cree_le: '2026-11-30' },
    { id: 'c', annee: 2026, nom: 'AUTRE', clients: 'Christophe Lepas', statut: null, cree_le: '2026-01-01' },
    { id: 'd', annee: 2027, nom: 'DUPONT - NICE', clients: 'Marie Dupont', statut: null, cree_le: '2026-12-01' },
  ]);
  assert.deepEqual(cartes.map((c) => c.doublon || null), [null, 'LEPAS - LORIENT', null, null]);
});
