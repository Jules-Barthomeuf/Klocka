import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listeDesCanevas } from './canevas-relance.js';
import { MODELES_PROPOSES } from './modele-relance.js';

test('les canevas : les proposés au départ, remplacés en place par la version de la personne, puis les siens', () => {
  const depart = listeDesCanevas([]);
  assert.deepEqual(depart.map((x) => [x.cle, x.propose]), MODELES_PROPOSES.map((m) => [m.cle, true]));
  const siens = [
    { id: 'n2', nom: 'Après visite', objet: 'Suite', texte: 'Bonjour {prénom}', cree_le: '2026-12-13T10:00:00Z' },
    { id: 'm1', cle: 'court', nom: 'Très court', objet: 'Un mot', texte: 'Bonjour {prénom}, un bien ?', cree_le: '2026-12-13T09:00:00Z' },
    { id: 'n1', nom: 'Relance fiche', objet: 'La fiche', texte: 'Bonjour {prénom}, la fiche ?', cree_le: '2026-12-13T08:00:00Z' },
  ];
  const l = listeDesCanevas(siens);
  assert.equal(l.length, MODELES_PROPOSES.length + 2);
  const court = l.find((x) => x.cle === 'court');
  assert.deepEqual([court.id, court.nom, court.propose, court.modifie], ['m1', 'Très court', false, true]);
  assert.equal(l.findIndex((x) => x.cle === 'court'), MODELES_PROPOSES.findIndex((m) => m.cle === 'court'));
  assert.deepEqual(l.slice(-2).map((x) => x.nom), ['Relance fiche', 'Après visite']);
});

test('les canevas : enregistrer un proposé modifié, en créer un, refuser sans nom, revenir à l\'original', async () => {
  const { enregistrerCanevas, supprimerCanevas, canevasDe } = await import('./canevas-relance.js');
  const user = { email: `canevas-${Date.now()}@test.local` };
  let r = enregistrerCanevas(user, { cle: 'court', nom: 'Très court', objet: 'Un mot', texte: 'Bonjour {prénom}' });
  const court = r.canevas.find((x) => x.cle === 'court');
  assert.deepEqual([court.nom, court.modifie], ['Très court', true]);
  r = enregistrerCanevas(user, { nom: 'Après visite', objet: 'Suite', texte: 'Bonjour {prénom}' });
  const cree = r.canevas.at(-1);
  assert.equal(cree.nom, 'Après visite');
  r = enregistrerCanevas(user, { id: cree.id, nom: 'Après la visite', objet: 'Suite', texte: 'Bonjour {prénom}' });
  assert.equal(r.canevas.at(-1).nom, 'Après la visite');
  assert.throws(() => enregistrerCanevas(user, { nom: ' ', objet: 'x', texte: 'y' }), /nom/);
  r = supprimerCanevas(user, court.id);
  assert.equal(r.canevas.find((x) => x.cle === 'court').propose, true);
  supprimerCanevas(user, cree.id);
  assert.equal(canevasDe(user.email).length, MODELES_PROPOSES.length);
});
