// Relier après coup les rendez-vous de Gemini restés sans client (18 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-relier-'));
process.env.NODE_TEST_CONTEXT = '1';
const { Records } = await import('../db.js');
const { relierRendezVous } = await import('./gemini.js');

test('un rendez-vous sans client se relie par celui qui parle ; ses répliques disent qui est le client', async () => {
  const s = Records.create('SeanceVisio', { source: 'gemini', titre_visio: 'Présentation des projets', client_nom: null, client_twenty_id: null,
    repliques: [{ n: 1, nom: 'Paul Zulueta', qui: 'paul', texte: 'Bonjour' }, { n: 2, nom: 'Marie Dubreuil', qui: 'paul', texte: 'Bonjour Paul' }], notes: { invites: [], emails: [] } });
  Records.create('SeanceVisio', { source: 'gemini', titre_visio: 'Point interne', repliques: [], notes: {} });
  const r = await relierRendezVous({ clients: [{ id: 'tw-m', name: { firstName: 'Marie', lastName: 'Dubreuil' } }], equipe: ['Paul Zulueta'] });
  assert.deepEqual([r.relies, r.restes], [1, 1]);
  const apres = Records.get('SeanceVisio', s.id);
  assert.equal(apres.client_twenty_id, 'tw-m');
  assert.equal(apres.client_nom, 'Marie Dubreuil');
  assert.deepEqual(apres.repliques.map((x) => x.qui), ['paul', 'client']);
});
