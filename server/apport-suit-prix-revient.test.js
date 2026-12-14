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

// 14 déc. 2026, Jules : le curseur tiré vite rendait l'écran avec le nouveau prix et l'apport d'un cran plus tôt ; la
// part se refixait à chaque cran et l'apport ne suivait presque plus.
test("un apport en retard d'un cran ne refixe pas la part", () => {
  let r = apportSuivant(null, 400000, 60000);
  r = apportSuivant(r.memo, 390000, 60000); // le suivi pose 58 500
  assert.equal(r.apport, 58500);
  // L'écran suivant arrive avec le prix d'après et encore l'ancien apport (60 000) : la part reste 15 %.
  r = apportSuivant(r.memo, 380000, 60000);
  assert.equal(r.apport, 57000);
  // Puis l'apport intermédiaire (58 500) arrive en retard : toujours 15 %.
  r = apportSuivant(r.memo, 380000, 58500);
  assert.equal(r.apport, 57000);
  assert.equal(r.memo.part, 0.15);
  // Une vraie retouche reste une retouche.
  r = apportSuivant(r.memo, 380000, 76000);
  assert.equal(r.apport, 76000);
  assert.equal(r.memo.part, 0.2);
});

test("tout un glissement avec l'apport de départ à l'écran : l'apport suit jusqu'au bout", () => {
  let r = apportSuivant(null, 400000, 60000);
  for (let pr = 395000; pr >= 300000; pr -= 5000) r = apportSuivant(r.memo, pr, 60000);
  assert.equal(r.apport, 45000);
  assert.equal(r.memo.part, 0.15);
  // Les montants posés en route arrivent en retard : la part ne bouge pas.
  r = apportSuivant(r.memo, 300000, 59250);
  assert.equal(r.apport, 45000);
});
