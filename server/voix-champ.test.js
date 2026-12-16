import test from 'node:test';
import assert from 'node:assert/strict';
import { consigneVoixChamp, verifierVoixChamp } from './voix-champ.js';

const champs = [
  { id: 'c1', libelle: 'Loyer initial HC HT', valeur: '75 725', unite: '€' },
  { id: 'c2', libelle: 'Indexation annuelle du loyer', valeur: '1,5', unite: '%' },
  { id: 'c3', libelle: 'Durée crédit', valeur: '25', unite: 'ans' },
  { id: 'c4', libelle: 'Prix négocié FAI', valeur: '1 100 000', unite: '€', verrouille: true },
  { id: 'c5', libelle: 'Note', valeur: '', unite: '' },
];

test('voix champ : la consigne porte la phrase et chaque champ avec son unité', () => {
  const c = consigneVoixChamp('mais le loyer à 50 000 €', champs);
  assert.match(c, /« mais le loyer à 50 000 € »/);
  assert.match(c, /c2 \| Indexation annuelle du loyer \| valeur actuelle : 1,5 \| unité : %/);
  assert.match(c, /c4 .*verrouillé/);
  assert.match(c, /jamais l'indexation/);
});

test('voix champ : la réponse du modèle est vérifiée', () => {
  assert.deepEqual(verifierVoixChamp({ id: 'c1', valeur: 50000 }, champs), { id: 'c1', valeur: 50000, libelle: 'Loyer initial HC HT' });
  assert.deepEqual(verifierVoixChamp({ id: 'c1', valeur: '50 000 €' }, champs).valeur, 50000);
  assert.match(verifierVoixChamp({ id: 'c2', valeur: 50000 }, champs).dire, /pas possible/);
  assert.match(verifierVoixChamp({ id: 'c3', valeur: 250 }, champs).dire, /pas possible/);
  assert.match(verifierVoixChamp({ id: 'c4', valeur: 900000 }, champs).dire, /verrouillé/);
  assert.equal(verifierVoixChamp({ id: null, valeur: null, question: 'Quel loyer ?' }, champs).dire, 'Quel loyer ?');
  assert.match(verifierVoixChamp({ id: 'zz', valeur: 3 }, champs).dire, /Je ne vois pas/);
  assert.deepEqual(verifierVoixChamp({ id: 'c5', valeur: 'assujetti à TVA' }, champs).valeur, 'assujetti à TVA');
  assert.match(verifierVoixChamp(null, champs).dire, /pas compris/);
});

test('voix champ : sans valeur dite, le champ est choisi quand même', () => {
  assert.deepEqual(verifierVoixChamp({ id: 'c1', valeur: null }, champs), { id: 'c1', valeur: null, libelle: 'Loyer initial HC HT' });
});
