import test from 'node:test';
import assert from 'node:assert/strict';
import { apportSuivant } from '../src/lib/apport-suit-prix-revient.js';

// 3 déc. 2026, Jules : quand le prix négocié baisse, le prix de revient baisse et l'apport doit suivre.
test("l'apport garde sa part quand le prix de revient baisse", () => {
  let r = apportSuivant(null, 400000, 60000);
  assert.equal(r.apport, 60000);
  assert.equal(r.suit, false);
  r = apportSuivant(r.memo, 360000, 60000);
  assert.equal(r.apport, 54000);
  assert.equal(r.suit, true);
  // Le passage suivant (l'apport recalculé) ne bouge plus rien, sans dérive d'arrondi.
  const encore = apportSuivant(r.memo, 360000, 54000);
  assert.equal(encore.apport, 54000);
  assert.equal(encore.suit, false);
});

test("un apport touché à la main donne la nouvelle part", () => {
  let r = apportSuivant(null, 400000, 60000);
  r = apportSuivant(r.memo, 400000, 100000);
  assert.equal(r.apport, 100000);
  assert.equal(r.suit, false);
  r = apportSuivant(r.memo, 200000, 100000);
  assert.equal(r.apport, 50000);
});

test("une part imposée pose l'apport sans compter comme un suivi", () => {
  const r = apportSuivant({ part: 0.15, prixRevient: null, apport: null }, 300000, 0);
  assert.equal(r.apport, 45000);
  assert.equal(r.suit, false);
});

test("prix et apport chargés ensemble : l'apport chargé fait foi", () => {
  let r = apportSuivant(null, 400000, 60000);
  r = apportSuivant(r.memo, 500000, 80000);
  assert.equal(r.apport, 80000);
  assert.equal(r.memo.part, 80000 / 500000);
});

test("sans prix de revient (essai de négociation), rien ne bouge", () => {
  const avant = apportSuivant(null, 400000, 60000).memo;
  const r = apportSuivant(avant, null, 60000);
  assert.equal(r.memo, avant);
  assert.equal(r.apport, 60000);
});
