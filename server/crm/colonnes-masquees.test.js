// Les colonnes masquées pour tout le monde (Paramètres du CRM, 15 déc. 2026) : Jules seul les change, par tableau.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-colonnes-'));
const { Records } = await import('../db.js');
const E = await import('./ecran.js');

test('masquer une colonne : Jules seul, par tableau, et la remontrer', async () => {
  Records.create('User', { email: 'jules.b@klocka.immo', role: 'admin' });
  Records.create('User', { email: 'coralie.g@klocka.immo', role: 'admin' });
  await assert.rejects(E.poserColonneMasquee({ email: 'coralie.g@klocka.immo', admin: true }, 'prospects', 'fonction', true), /Seul Jules/);
  const jules = { email: 'jules.b@klocka.immo', admin: true };
  assert.deepEqual((await E.poserColonneMasquee(jules, 'prospects', 'fonction', true)).colonnes_masquees, { prospects: ['fonction'] });
  await E.poserColonneMasquee(jules, 'clients', 'entreprise', true);
  assert.deepEqual(await E.colonnesMasquees(), { prospects: ['fonction'], clients: ['entreprise'] });
  assert.deepEqual((await E.poserColonneMasquee(jules, 'prospects', 'fonction', false)).colonnes_masquees, { clients: ['entreprise'] });
  await assert.rejects(E.poserColonneMasquee(jules, 'pro spects', 'x', true), /inconnus/);
});
