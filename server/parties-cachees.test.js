// Cacher des parties de l'écran à toute l'équipe (18 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-parties-'));
process.env.NODE_TEST_CONTEXT = '1';
const P = await import('./parties-cachees.js');

test('une partie se cache, revient, et une partie inconnue est refusée', () => {
  assert.deepEqual(P.partiesCachees(), []);
  assert.deepEqual(P.poserPartie('dashboard.projets_en_cours', true).cachees, ['dashboard.projets_en_cours']);
  assert.deepEqual(P.partiesCachees(), ['dashboard.projets_en_cours']);
  assert.deepEqual(P.poserPartie('dashboard.projets_en_cours', false).cachees, []);
  assert.equal(P.poserPartie('nimporte', true).ok, false);
});

test('accès par personne : Paul par défaut, puis la liste posée ; un super admin toujours', async () => {
  const P = await import('./parties-cachees.js');
  const paul = { email: 'paul.dz@klocka.immo' };
  const nora = { email: 'nora@klocka.immo' };
  const estPaul = (u) => u.email === 'paul.dz@klocka.immo';
  assert.equal(P.aAcces(paul, 'paul', { parDefaut: estPaul }), true);
  assert.equal(P.aAcces(nora, 'paul', { parDefaut: estPaul }), false);
  assert.equal(P.aAcces(nora, 'paul', { superAdmin: true }), true);
  assert.equal(P.poserAcces('paul', 'Nora@klocka.immo', true, { depart: ['paul.dz@klocka.immo'] }).ok, true);
  assert.equal(P.aAcces(nora, 'paul', { parDefaut: estPaul }), true);
  assert.equal(P.aAcces(paul, 'paul', { parDefaut: () => false }), true, 'le départ garde Paul');
  P.poserAcces('paul', 'paul.dz@klocka.immo', false);
  assert.equal(P.aAcces(paul, 'paul', { parDefaut: estPaul }), false);
  assert.equal(P.poserAcces('inconnue', 'x@y.fr', true).ok, false);
});
