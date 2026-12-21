// Les appels du client sur la fiche d'un deal (21 déc. 2026) : retrouvés par le nom du client, sans IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-promesses-appels-'));
const { Records } = await import('./db.js');
const P = await import('./promesses-deals.js');

test('les appels du client du deal, par son nom (casse et accents ignorés), sans les annulés, le plus récent d\'abord', () => {
  const d = Records.create('DemandeClient', { client_nom: 'Raphaël BELLIARDO' });
  const autre = Records.create('DemandeClient', { client_nom: 'Quelqu\'un d\'autre' });
  Records.create('AppelClient', { client_id: d.id, le: '2026-12-10T10:00:00Z', resume: 'Premier appel', transcription: 'Bonjour…' });
  Records.create('AppelClient', { client_id: d.id, le: '2026-12-18T10:00:00Z', resume: 'Offre faite' });
  Records.create('AppelClient', { client_id: d.id, le: '2026-12-19T10:00:00Z', resume: 'Annulé', annule_le: '2026-12-19' });
  Records.create('AppelClient', { client_id: autre.id, le: '2026-12-20T10:00:00Z', resume: 'Pas lui' });
  const l = P.appelsDuClient('raphael belliardo');
  assert.deepEqual(l.map((a) => a.resume), ['Offre faite', 'Premier appel']);
  assert.equal(l[1].transcription, 'Bonjour…');
  assert.deepEqual(P.appelsDuClient(''), []);
  assert.deepEqual(P.appelsDuClient('Inconnu'), []);
  const s = P.suiteDuDeal({ objet: 'transactions', id: 'x1', client: 'Raphaël Belliardo' });
  assert.equal(s.appels.length, 2);
});
