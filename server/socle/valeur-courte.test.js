import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valeurCourte } from './valeur-courte.js';

test('valeur courte : oui ou non en tête', () => {
  assert.deepEqual(valeurCourte('OUI : loyer assujetti à la TVA, sur option du bailleur, payée par le preneur.'),
    { court: 'Oui', detail: 'Loyer assujetti à la TVA, sur option du bailleur, payée par le preneur.' });
  assert.deepEqual(valeurCourte('NON'), { court: 'Non', detail: null });
});

test('valeur courte : une valeur courte reste entière', () => {
  assert.deepEqual(valeurCourte('90 000 € / an HT HC'), { court: '90 000 € / an HT HC', detail: null });
  assert.deepEqual(valeurCourte('du 23/04/2024 au 22/04/2033, bail 3/6/9'), { court: 'du 23/04/2024 au 22/04/2033, bail 3/6/9', detail: null });
  assert.deepEqual(valeurCourte(''), { court: '', detail: null });
});

test('valeur courte : un montant en tête', () => {
  assert.deepEqual(valeurCourte('22 500 € soit 3 mois du loyer de signature, versé à la signature du bail'),
    { court: '22 500 €', detail: 'Soit 3 mois du loyer de signature, versé à la signature du bail' });
});

test('valeur courte : la nature puis le cadre légal', () => {
  assert.deepEqual(valeurCourte('Bail commercial 3/6/9 soumis aux articles L. 145-1 et suivants du Code de commerce.'),
    { court: 'Bail commercial 3/6/9', detail: 'Soumis aux articles L. 145-1 et suivants du Code de commerce.' });
});

test('valeur courte : la première proposition', () => {
  assert.deepEqual(valeurCourte('ILC 4T 2023, révision annuelle à la date anniversaire.'),
    { court: 'ILC 4T 2023', detail: 'Révision annuelle à la date anniversaire.' });
  assert.deepEqual(valeurCourte("Restauration rapide sur place et à emporter, sous l'enseigne KFC ; activités connexes et complémentaires autorisées."),
    { court: 'Restauration rapide sur place et à emporter', detail: "Sous l'enseigne KFC ; activités connexes et complémentaires autorisées." });
});

test('valeur courte : sans coupe propre, la valeur entière', () => {
  const t = "Grosses réparations de l'article 606 du Code civil.";
  assert.deepEqual(valeurCourte(t), { court: t, detail: null });
});
