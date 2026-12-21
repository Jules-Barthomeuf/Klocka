import test from 'node:test';
import assert from 'node:assert/strict';
import { enPhrases, texteALire } from '../src/lib/voix-haute.js';

test('la réponse se lit sans mise en forme, adresse ni pictogramme', () => {
  const t = texteALire("**Loyer** : 1,2 M€ ✅\n- voir https://exemple.fr/page\n- surface 80 m²");
  assert.ok(!/[*✅]|https?:/.test(t));
  assert.match(t, /1,2 millions d'euros/);
  assert.equal(texteALire('Voir le [dossier](https://x.fr)'), 'Voir le dossier');
  assert.match(t, /80 mètres carrés/);
});

test('une longue réponse part en phrases courtes, sans perdre un mot', () => {
  const long = `Bonjour. ${'mot '.repeat(150).trim()}. Fin !`;
  const p = enPhrases(long);
  assert.ok(p.every((x) => x.length <= 220));
  assert.equal(p.join(' '), long);
  assert.deepEqual(enPhrases(''), []);
});
