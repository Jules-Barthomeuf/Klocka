import test from 'node:test';
import assert from 'node:assert/strict';
import { residentielDeZone, quartierNomme } from './residentiel-zone.js';

const paris = {
  ok: true,
  resultat: {
    lien: 'https://immobilier.lefigaro.fr/prix-immobilier/paris/ville-75056',
    commune: { nom: 'Paris', prix: { median: 10000, sur_1_an: -1.2, sur_5_ans: -8 }, lien: 'https://immobilier.lefigaro.fr/prix-immobilier/paris/ville-75056' },
    carte: { quartiers: [{ nom: 'Aligre-Gare de Lyon', prix: 9900, lien: null }, { nom: 'Montsouris-Dareau', prix: 9500, lien: 'https://immobilier.lefigaro.fr/q/montsouris' }, { nom: 'Plaisance', prix: 9800, lien: null }] },
  },
};
const outils = (extra = {}) => ({
  adresse: async () => '10 rue d\'Alésia 75014 Paris',
  figaro: async (t, opts) => (opts?.commune ? { ok: true, resultat: { commune: { nom: 'Lyon', prix: { median: 5000, sur_1_an: 2, sur_5_ans: null } } } } : paris),
  pageQuartier: async () => ({ prix: { median: 9600, sur_1_an: 0.5, sur_5_ans: -4 } }),
  commune: async (nom) => (/lyon/i.test(nom) ? { code: '69123', nom: 'Lyon' } : null),
  ...extra,
});

test('quartierNomme : le nom exact, puis un mot du nom, sans accents ni tirets', () => {
  const q = paris.resultat.carte.quartiers;
  assert.equal(quartierNomme(q, 'montsouris dareau').nom, 'Montsouris-Dareau');
  assert.equal(quartierNomme(q, 'Montsouris').nom, 'Montsouris-Dareau');
  assert.equal(quartierNomme(q, 'Belleville'), null);
});

test('la commune du projet : le prix de Paris entier', async () => {
  const r = await residentielDeZone({}, 'paris', outils());
  assert.equal(r.ok, true);
  assert.deepEqual([r.zone.echelle, r.zone.nom, r.zone.prix_m2, r.zone.evo1, r.zone.evo5], ['commune', 'Paris', 10000, -1.2, -8]);
});

test('un quartier de la ville : sa page lue', async () => {
  const r = await residentielDeZone({}, 'Montsouris', outils());
  assert.deepEqual([r.zone.echelle, r.zone.nom, r.zone.prix_m2, r.zone.evo5], ['quartier', 'Montsouris-Dareau', 9600, -4]);
});

test('un quartier sans page : le prix de la carte, sans évolution', async () => {
  const r = await residentielDeZone({}, 'Plaisance', outils());
  assert.deepEqual([r.zone.prix_m2, r.zone.evo1], [9800, null]);
});

test('une autre commune, puis une zone inconnue', async () => {
  const r = await residentielDeZone({}, 'Lyon', outils());
  assert.deepEqual([r.zone.echelle, r.zone.nom, r.zone.prix_m2, r.zone.evo1], ['commune', 'Lyon', 5000, 2]);
  const non = await residentielDeZone({}, 'Atlantide', outils());
  assert.equal(non.ok, false);
  assert.match(non.error, /ni un quartier de Paris/);
  assert.equal((await residentielDeZone({}, '  ', outils())).ok, false);
});
