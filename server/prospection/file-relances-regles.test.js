import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocageDeLAgent, cleAgence, filtrerLaFile } from './file-relances-regles.js';

const jour = '2026-12-19';

test('quand s\'arrêter : ne plus appeler et désinscrit bloquent tout', () => {
  assert.equal(blocageDeLAgent({ nePlus: true, jour }).raison, 'ne_plus_appeler');
  assert.equal(blocageDeLAgent({ desinscrit: true, jour }).raison, 'desinscrit');
});

test('quand s\'arrêter : deux messages sans réponse, retour à l\'emailing ; une réponse remet le compte à zéro', () => {
  assert.equal(blocageDeLAgent({ envois: ['2026-11-01', '2026-11-20'], touches: ['2026-11-01', '2026-11-20'], jour }).raison, 'deux_sans_reponse');
  assert.equal(blocageDeLAgent({ envois: ['2026-11-01', '2026-11-20'], touches: ['2026-11-01', '2026-11-20'], reponse: '2026-11-21', jour }), null);
  assert.equal(blocageDeLAgent({ envois: ['2026-11-01', '2026-11-20'], reponse: '2026-11-10', touches: ['2026-11-20'], jour }), null);
});

test('une relance tous les quatorze jours au plus, sauf s\'il a répondu depuis', () => {
  const b = blocageDeLAgent({ touches: ['2026-12-10'], jour });
  assert.deepEqual(b, { raison: 'espace', jusqu_au: '2026-12-24' });
  assert.equal(blocageDeLAgent({ touches: ['2026-12-05'], jour }), null);
  assert.equal(blocageDeLAgent({ touches: ['2026-12-10'], reponse: '2026-12-12', jour }), null);
});

test('la clé d\'une agence ignore accents, ponctuation et casse', () => {
  assert.equal(cleAgence('Agence Cascino - Daugareil'), cleAgence('agence cascino daugareil'));
  assert.equal(cleAgence('É&A'), null);
});

const ligne = (cle, type, x) => ({ cle, type, x });

test('une ligne par agent : la première (la plus urgente) reste', () => {
  const file = [ligne('p:1', 'promesse', { agent_id: 'A' }), ligne('a:1', 'appel', { agent_id: 'A', motif: { cle: 'agent_a' } }), ligne('m:1', 'mail', { agent_id: 'A' }), ligne('a:2', 'appel', { agent_id: 'B' })];
  const r = filtrerLaFile(file, {}, { jour });
  assert.deepEqual(r.file.map((f) => f.cle), ['p:1', 'a:2']);
  assert.equal(r.ecartes.doublon, 2);
});

test('pas deux analystes sur la même agence le même jour', () => {
  const file = [ligne('a:1', 'appel', { agent_id: 'A', agence: 'Agence du Port' }), ligne('a:2', 'appel', { agent_id: 'B', agence_id: 'g9' }), ligne('a:3', 'appel', { agent_id: 'C', agence: 'Autre' })];
  const r = filtrerLaFile(file, { agences_prises: [cleAgence('agence du port'), 'id:g9'] }, { jour });
  assert.deepEqual(r.file.map((f) => f.cle), ['a:3']);
  assert.equal(r.ecartes.agence_prise, 2);
});

test('les quatorze jours laissent passer ce qu\'on lui doit et la date qu\'il a donnée', () => {
  const gardes = { bloques: { A: { raison: 'espace' }, B: { raison: 'espace' }, C: { raison: 'espace' }, D: { raison: 'deux_sans_reponse' } } };
  const file = [
    ligne('a:1', 'appel', { agent_id: 'A', motif: { cle: 'fiche_sans_reponse' } }),
    ligne('a:2', 'appel', { agent_id: 'B', motif: { cle: 'engagement' }, le: jour }),
    ligne('a:3', 'appel', { agent_id: 'C', motif: { cle: 'agent_a' } }),
    ligne('a:4', 'appel', { agent_id: 'D', motif: { cle: 'fiche_sans_reponse' } }),
  ];
  assert.deepEqual(filtrerLaFile(file, gardes, { jour }).file.map((f) => f.cle), ['a:1', 'a:2']);
});

test('passer : pas maintenant cache l\'agent jusqu\'au jour choisi ; mauvais agent cache la ligne', () => {
  const file = [ligne('a:1', 'appel', { agent_id: 'A' }), ligne('m:1', 'mail', { agent_id: 'A' }), ligne('m:2', 'mail', { agent_id: 'B' }), ligne('a:3', 'appel', { agent_id: 'C' })];
  const passees = [{ cle_file: 'a:1', agent_id: 'A', raison: 'pas_maintenant', jusqu_au: '2026-12-28' }, { cle_file: 'm:2', agent_id: 'B', raison: 'mauvais_agent', jusqu_au: null }];
  assert.deepEqual(filtrerLaFile(file, { passees }, { jour }).file.map((f) => f.cle), ['a:3']);
  // Le jour venu, l'agent revient.
  assert.deepEqual(filtrerLaFile(file, { passees }, { jour: '2026-12-28' }).file.map((f) => f.cle), ['a:1', 'a:3']);
});
