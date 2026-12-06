// La carte d'un client des recherches (4 déc. 2026) : le domicile, les zones placées, « partout ».

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-carte-client-'));
const { Records } = await import('../db.js');
const C = await import('./carte-client.js');

const PLACES = { lyon: { lat: 45.76, lon: 4.84 }, toulon: { lat: 43.12, lon: 5.93 }, 'la valette': { lat: 43.14, lon: 5.98 } };
let demandes = 0;
const geocoder = async ({ commune }) => { demandes += 1; return PLACES[commune.toLowerCase()] || null; };

test('domicile et zones placés ; une zone inconnue ne se place pas ; une ville déjà placée ne se redemande pas', async () => {
  const d = Records.create('DemandeClient', { client_nom: 'Thomas Lemaire', lieu_vie: 'Lyon', zones: ['Toulon', 'La Valette', 'Est de la France'], active: true });
  const r = await C.carteDuClient(d.id, { geocoder });
  assert.equal(r.partout, false);
  assert.deepEqual(r.domicile, { nom: 'Lyon', lat: 45.76, lon: 4.84 });
  assert.deepEqual(r.zones.map((z) => z.nom), ['Toulon', 'La Valette']);
  const avant = demandes;
  await C.carteDuClient(d.id, { geocoder });
  assert.equal(demandes, avant, 'gardé en mémoire');
});

test('« toute la France » ou aucune zone : partout, sans cercle de ville', async () => {
  const a = Records.create('DemandeClient', { client_nom: 'A', zones: ['Toute la France'], active: true });
  const b = Records.create('DemandeClient', { client_nom: 'B', zones: [], active: true });
  assert.equal((await C.carteDuClient(a.id, { geocoder })).partout, true);
  const rb = await C.carteDuClient(b.id, { geocoder });
  assert.equal(rb.partout, true);
  assert.deepEqual(rb.zones, []);
  assert.equal(rb.domicile, null);
  assert.equal((await C.carteDuClient('inconnue', { geocoder })).ok, false);
});
