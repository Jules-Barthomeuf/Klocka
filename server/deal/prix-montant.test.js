import test from 'node:test';
import assert from 'node:assert/strict';
import { lireMontant } from './prix.js';

test('un montant tapé à la française', () => {
  const cas = [['450 000', 450000], ['450.000', 450000], ['1.250.000', 1250000], ['1 250 000,50', 1250000.5], ['1.250.000,50', 1250000.5],
    ['450 k€', 450000], ['1,2 M€', 1200000], ['1.2M', 1200000], ['2 millions', 2000000], ['385000', 385000], ['385 000 €', 385000],
    ['7,5', 7.5], [450000, 450000], ['abc', null], ['', null], ['12-34', null]];
  for (const [brut, attendu] of cas) assert.equal(lireMontant(brut), attendu, String(brut));
});
