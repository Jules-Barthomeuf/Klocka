import test from 'node:test';
import assert from 'node:assert/strict';
import { repriseAutorisee, REPRISES_MAX } from './reprises.js';

test('une pièce reprend deux fois par jour au plus après un redémarrage', () => {
  const id = `essai-${Date.now()}-${Math.random()}`;
  const t0 = Date.now();
  for (let i = 0; i < REPRISES_MAX; i += 1) assert.equal(repriseAutorisee('test', id, 'doc', { maintenant: t0 }), true);
  assert.equal(repriseAutorisee('test', id, 'doc', { maintenant: t0 + 3600000 }), false);
  // Le lendemain, elle peut reprendre.
  assert.equal(repriseAutorisee('test', id, 'doc', { maintenant: t0 + 86400000 + 1 }), true);
});
