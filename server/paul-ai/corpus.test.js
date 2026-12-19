// Paul AI : le corpus des rendez-vous servi au clone (19 déc. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-paul-ai-'));
const { rendezVousPour } = await import('./corpus.js');
const { Records } = await import('../db.js');

test('les rendez-vous transcrits, du plus récent, par pages ; filtre sur Paul', () => {
  Records.create('SeanceVisio', { titre_visio: 'Vide', debut: '2026-12-01T10:00:00Z', repliques: [] });
  Records.create('SeanceVisio', { titre_visio: 'Sans Paul', debut: '2026-12-02T10:00:00Z', repliques: [{ qui: 'jules', nom: 'Jules', texte: 'a' }, { qui: 'client', nom: 'X', texte: 'b' }] });
  Records.create('SeanceVisio', { titre_visio: 'Avec Paul', client_nom: 'Benjamin', debut: '2026-12-16T09:30:00Z', repliques: [{ qui: 'paul', nom: 'Paul de Zulueta', texte: 'OK ?' }, { qui: 'client', nom: 'Benjamin', texte: 'Oui' }] });
  const tout = rendezVousPour();
  assert.equal(tout.total, 2);
  assert.deepEqual(tout.rendez_vous.map((r) => r.titre), ['Avec Paul', 'Sans Paul']);
  assert.equal(tout.rendez_vous[0].parle_paul, true);
  assert.equal(tout.rendez_vous[0].repliques[0].texte, 'OK ?');
  assert.deepEqual(rendezVousPour({ paul: true }).rendez_vous.map((r) => r.titre), ['Avec Paul']);
  assert.deepEqual(rendezVousPour({ offset: 1, limite: 1 }).rendez_vous.map((r) => r.titre), ['Sans Paul']);
});
