// La page Secrets : des textes seuls, vus par toute l'équipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-secrets-'));
const S = await import('./secrets.js');
const { Records } = await import('./db.js');
const { verdictAcces } = await import('./acces-entites.js');

test('une carte ne porte que son texte, et rien ne dit qui l\'a écrite', () => {
  const r = S.ajouterSecret('  Première ligne\nDeuxième ligne ');
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.secret).sort(), ['id', 'texte']);
  assert.deepEqual(S.listerSecrets(), [{ id: r.secret.id, texte: 'Première ligne\nDeuxième ligne' }]);
  assert.equal(Records.list('Secret')[0].created_by, null);
});

test('un texte vide, trop long ou qui n\'est pas un texte est refusé', () => {
  const avant = S.listerSecrets().length;
  for (const t of ['', '   \n', null, undefined, { a: 1 }, 'x'.repeat(S.LONGUEUR_MAX + 1)]) assert.equal(S.ajouterSecret(t).ok, false);
  assert.equal(S.listerSecrets().length, avant);
});

test('l\'équipe seule, et jamais par le CRUD générique', () => {
  assert.equal(S.aAccesSecrets({ role: 'admin' }), true);
  for (const u of [{ role: 'mandataire' }, { role: 'user' }, null]) assert.equal(S.aAccesSecrets(u), false);
  assert.equal(verdictAcces({ role: 'admin' }, 'Secret').ok, false);
});
