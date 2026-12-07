import test from 'node:test';
import assert from 'node:assert/strict';
import { teteParNom } from './photos-lignes.js';

const tetes = new Map([
  ['claire dupont', [{ url: '/a.jpg', agence: 'agence du port' }]],
  ['paul martin', [{ url: '/b.jpg', agence: 'century nice' }, { url: '/c.jpg', agence: 'orpi lyon' }]],
  ['lea roux', [{ url: '/d.jpg', agence: 'x immo' }, { url: '/d.jpg', agence: 'y immo' }]],
]);

test('une tête gardée une seule fois va à son nom, accents et casse compris', () => {
  assert.equal(teteParNom(tetes, 'Clairé DUPONT'), '/a.jpg');
  assert.equal(teteParNom(tetes, 'Léa Roux'), '/d.jpg');
});

test('des homonymes : celle de son agence, sinon aucune', () => {
  assert.equal(teteParNom(tetes, 'Paul Martin', 'ORPI Lyon'), '/c.jpg');
  assert.equal(teteParNom(tetes, 'Paul Martin', 'Foncia'), null);
  assert.equal(teteParNom(tetes, 'Paul Martin'), null);
});

test('un nom seul ou inconnu ne reçoit jamais la tête de quelqu\'un', () => {
  assert.equal(teteParNom(tetes, 'Dupont'), null);
  assert.equal(teteParNom(tetes, 'Jean Inconnu'), null);
  assert.equal(teteParNom(tetes, ''), null);
});
