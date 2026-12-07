// La calculatrice de l'extension (7 déc. 2026, Jules) : les chiffres d'un mail et les opérations, sans IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../extensions/klocka/calcul.js';

const C = globalThis.klockaCalcul;

test("les chiffres d'un mail : prix, loyer à l'année, surface, et rien d'un téléphone ou d'une date", () => {
  const mail = `Bonjour,\nMurs occupés par une boulangerie, 85 m² au 12 rue de la Paix, 06000 Nice.\nPrix : 450 000 € FAI\nLoyer : 3 000 € HT/mois\nTaxe foncière : 2 100 €\nRentabilité 8 %\nLe 12/12/2026 à 14h, 06 12 34 56 78`;
  const l = C.chiffres(mail);
  assert.deepEqual(l.map((c) => [c.genre, c.valeur]), [['surface', 85], ['euros', 450000], ['euros', 3000], ['euros', 2100], ['pourcent', 8]]);
  assert.deepEqual(C.bien(l), { prix: 450000, loyer: 36000, surface: 85 });
  assert.ok(C.aCalculer(l));
});

test('les façons d’écrire un montant', () => {
  const v = (t) => C.chiffres(t).map((c) => c.valeur);
  assert.deepEqual(v('450k€, 1,2 M€, 1.250 M€, 450.000 €, 1 250,50 €, 2 millions d’euros'), [450000, 1200000, 1250000, 1250.5, 2000000]);
  assert.equal(C.chiffres('soit 5 300 €/m²')[0].genre, 'm2');
  assert.deepEqual(C.bien(C.chiffres('Vendu 320 000 € avec 24 000 € de loyer annuel')), { prix: 320000, loyer: 24000, surface: null });
  assert.deepEqual(C.bien(C.chiffres("Chiffre d'affaires : 800 000 €, loyer annuel 18 000 €")), { prix: null, loyer: 18000, surface: null });
});

test('un mail sans vrais chiffres ne fait rien apparaître', () => {
  assert.ok(!C.aCalculer(C.chiffres('On se voit à 15h au 12 rue X, appelle le 06 12 34 56 78')));
  assert.ok(!C.aCalculer(C.chiffres('Ton café : 3 €, remise 10 %')));
});

test('les opérations, à la française', () => {
  const egal = (e, n) => assert.ok(Math.abs(C.evaluer(e) - n) < 1e-9, `${e} = ${C.evaluer(e)}`);
  egal('36 000 / 450 000', 0.08);
  egal('450 000 + 8 %', 486000);
  egal('450k - 10%', 405000);
  egal('7,5 % de 450k€', 33750);
  egal('(36000 - 2 000) × 12', 408000);
  egal('2 + 3 * 4', 14);
  egal('-5 + 8', 3);
  egal('1,2M ÷ 2', 600000);
  egal('0.125 * 8', 1);
  for (const e of ['', '12 +', '(3', 'alert(1)', '5 / 0', '3 4 5 +']) assert.equal(C.evaluer(e), null, e);
});
