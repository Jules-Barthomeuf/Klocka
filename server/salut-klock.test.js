import test from 'node:test';
import assert from 'node:assert/strict';
import { momentDe, salutKlock } from '../src/lib/salut-klock.js';

test('Klock salue : le moment de la journée', () => {
  assert.deepEqual([3, 6, 9, 12, 15, 19, 23].map(momentDe), ['nuit', 'tot', 'matin', 'midi', 'aprem', 'soir', 'nuit']);
});

test('Klock salue : le prénom, le mot du moment, la même phrase toute la journée', () => {
  const mardi9 = new Date(2026, 11, 22, 9, 0);
  const mardi11 = new Date(2026, 11, 22, 11, 30);
  const a = salutKlock('Nora', mardi9);
  assert.equal(a.bonjour, 'Salut Nora !');
  assert.equal(a.moment, 'matin');
  assert.equal(a.phrase, salutKlock('Nora', mardi11).phrase);
  assert.equal(salutKlock('', new Date(2026, 11, 22, 20)).bonjour, 'Bonsoir !');
  assert.equal(salutKlock('Paul', new Date(2026, 11, 22, 1)).bonjour, 'Coucou Paul !');
  assert.match(salutKlock('Nora', new Date(2026, 11, 21, 9)).phrase, /semaine|lundi/i);
  assert.match(salutKlock('Nora', new Date(2026, 11, 25, 16)).phrase, /semaine|Vendredi/);
});
