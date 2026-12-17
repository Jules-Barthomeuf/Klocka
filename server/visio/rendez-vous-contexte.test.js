// La lecture complète d'un rendez-vous (17 déc. 2026) : un faux modèle, un faux Twenty ; rien n'est appelé pour de vrai.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Records } from '../db.js';
import { casesLisibles, consigneContexte, ecrituresTwenty, fusionnerDits, lireRendezVousComplet, transcriptionDatee, ditsDuClient } from './rendez-vous-contexte.js';

const CHAMPS = [
  { nom: 'name', type: 'FULL_NAME', modifiable: true }, { nom: 'budget', libelle: 'Budget', type: 'NUMBER', modifiable: true },
  { nom: 'fondPropre', libelle: 'Fond propre', type: 'NUMBER', modifiable: true }, { nom: 'objectif', libelle: 'Objectif', type: 'SELECT', modifiable: true, options: [{ valeur: 'RENTE' }, { valeur: 'PATRIMOINE' }] },
  { nom: 'patrimoine', libelle: 'Patrimoine', type: 'TEXT', modifiable: true }, { nom: 'statutClient', type: 'SELECT', modifiable: true, options: [] },
  { nom: 'createdAt', type: 'DATE_TIME', modifiable: false },
];

test('casesLisibles : ni identité, ni statut, ni dates ; la valeur actuelle avec', () => {
  const c = casesLisibles(CHAMPS, { budget: 300000, patrimoine: '' });
  assert.deepEqual(c.map((x) => x.nom), ['budget', 'fondPropre', 'objectif', 'patrimoine']);
  assert.equal(c[0].actuelle, 300000);
  assert.deepEqual(c[2].options, ['RENTE', 'PATRIMOINE']);
});

test('ecrituresTwenty : les cases vides seulement, à la forme du champ', () => {
  const cases = casesLisibles(CHAMPS, { budget: 300000, fondPropre: null, objectif: null, patrimoine: '' });
  const e = ecrituresTwenty([
    { champ: 'budget', valeur: '400000' }, { champ: 'fondPropre', valeur: '50 000 €' }, { champ: 'objectif', valeur: 'Une rente' },
    { champ: 'patrimoine', valeur: 'Un appartement à Bordeaux loué 1 100 € par mois.' },
  ], cases);
  assert.deepEqual(e, { fondPropre: '50000', patrimoine: 'Un appartement à Bordeaux loué 1 100 € par mois.' });
});

test('transcriptionDatee et consigneContexte : le moment de chaque réplique, les cases et les projets', () => {
  const s = { id: 'x', client_nom: 'Alice', debut: '2027-01-08T13:00:00Z', type: 'presentation', repliques: [{ n: 1, nom: 'Paul', texte: 'Bonjour', s: 0 }, { n: 2, qui: 'client', texte: 'Le budget, 400 000.', s: 125 }] };
  assert.equal(transcriptionDatee(s), '[00:00:00] Paul: Bonjour\n[00:02:05] Alice: Le budget, 400 000.');
  const c = consigneContexte(s, { cases: casesLisibles(CHAMPS, {}), projets: [{ id: 'p1', titre: 'Murs à Lyon', ville: 'Lyon', prix: 500000 }] });
  assert.match(c, /budget \(« Budget », NUMBER\) : vide/);
  assert.match(c, /objectif .* parmi : RENTE, PATRIMOINE/);
  assert.match(c, /p1 : Murs à Lyon, Lyon, 500000 €/);
  assert.match(c, /\[00:02:05\] Alice: Le budget, 400 000\./);
});

test('fusionnerDits : une séance relue remplace ses propres passages, le plus récent d’abord', () => {
  const a = fusionnerDits({}, { id: 's1', debut: '2027-01-01' }, { champs: [{ champ: 'budget', valeur: '300000', dit: 'Il vise 300 k€', citation: '300 000', moment: '00:05:00' }], projets: [] });
  const b = fusionnerDits(a, { id: 's2', debut: '2027-02-01', type: 'presentation' }, { champs: [{ champ: 'budget', valeur: '400000', dit: 'Il monte à 400 k€', citation: '400', moment: '01:00' }], projets: [{ projet_id: 'p1', nom: 'Lyon', avis: 'intéressé', dit: 'Il aime', citation: 'Top', moment: '00:10:00' }] });
  assert.deepEqual(b.champs.budget.map((x) => [x.seance_id, x.s]), [['s2', 60], ['s1', 300]]);
  assert.equal(b.projets[0].sorte, 'Présentation');
  const c = fusionnerDits(b, { id: 's2', debut: '2027-02-01' }, { champs: [], projets: [] });
  assert.deepEqual(c.champs.budget.map((x) => x.seance_id), ['s1']);
  assert.equal(c.projets.length, 0);
});

test('lireRendezVousComplet : une lecture, les dits sur la fiche, Twenty rempli là où c’est vide, le résumé existant gardé', async () => {
  const id = `essai-ctx-${Date.now()}`;
  const s = Records.create('SeanceVisio', { essai: true, source: 'gemini', client_twenty_id: id, client_nom: 'Alice Contexte', debut: '2027-01-08T13:00:00Z', type: 'presentation',
    repliques: [{ n: 1, nom: 'Alice Contexte', qui: 'client', texte: 'Mon budget est de 400 000 euros.', s: 65 }], notes: { accroche: 'Deux projets' } });
  const ecrits = [];
  const crm = { champs: async () => CHAMPS, ligne: async () => ({ budget: null, fondPropre: 20000, patrimoine: '', eMail: { primaryEmail: 'alice.contexte@exemple.fr' } }), ecrire: async (x, champ, valeur) => { ecrits.push([champ, valeur]); } };
  let appels = 0;
  let consigne = '';
  const lire = async (p) => { appels += 1; consigne = p; return { r: { resume: 'Alice, 400 k€.', champs: [
    { champ: 'budget', valeur: '400000', dit: 'Elle vise 400 000 €.', citation: 'Mon budget est de 400 000 euros.', moment: '00:01:05' },
    { champ: 'fondPropre', valeur: '60000', dit: 'Apport de 60 k€', citation: '60', moment: '00:02:00' },
    { champ: 'inconnu', valeur: 'x', dit: 'x', citation: 'x', moment: '00:00:00' }],
    projets: [{ projet_id: 'pas-dans-la-liste', nom: 'Murs à Nice', avis: 'réservé', dit: 'Trop cher', citation: 'cher', moment: '00:03:00' }] }, cout: 0.003 }; };
  const { fiche } = await import('../fiche-dossier/modele.js');
  const f0 = fiche(`twenty:clients:${id}`, { genre: 'client', nom: 'Alice Contexte' });
  Records.update('FicheDossier', f0.id, { resume: 'Le long résumé de Jules.', resume_source: 'haiku-rendez-vous' });
  const r = await lireRendezVousComplet(s.id, { email: 'jules@exemple.fr' }, { lire, crm });
  assert.equal(r.fait, true);
  assert.match(consigne, /Mon budget est de 400 000 euros/);
  assert.deepEqual(ecrits, [['budget', '400000']]);
  const d = ditsDuClient(id);
  assert.deepEqual(Object.keys(d.champs).sort(), ['budget', 'fondPropre']);
  assert.equal(d.champs.budget[0].s, 65);
  assert.equal(d.projets[0].projet_id, null);
  assert.equal(Records.get('FicheDossier', f0.id).resume, 'Le long résumé de Jules.');
  assert.equal((await lireRendezVousComplet(s.id, null, { lire, crm })).raison, 'deja');
  assert.equal(appels, 1);
});
