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
