// Le haut et le bas du mode appel (1er déc. 2026, Jules) : la journée de l'analyste et les clients qui cherchent dans la ville.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-mode-appel-jour-'));
process.env.NODE_TEST_CONTEXT = '1';
const MA = await import('./mode-appel.js');

const JOUR = new Date().toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
const MAINTENANT = `${JOUR}T10:00:00Z`;

test("la journée : mes appels validés du jour, les agents intéressés, les fiches promises", () => {
  const moi = 'coralie.g@klocka.immo';
  const a = (issue, agent_id, extra = {}) => ({ etat: 'valide', par: moi, le: MAINTENANT, issue, agent_id, ...extra });
  const j = MA.journeeDe([
    a('pas_de_reponse', 'x1'), a('a_des_murs', 'x2'), a('interesse', 'x3'), a('interesse', 'x3'),
    a('pas_de_murs', 'x4', { par: 'maxime.p@klocka.immo' }), a('a_des_murs', 'x5', { le: '2026-01-02T10:00:00Z' }), a('interesse', 'x6', { essai: true }),
  ], moi, JOUR);
  assert.deepEqual(j, { appels: 4, objectif: 15, interesses: 2, fiches_promises: 1 });
});

test('les clients de la zone : nom, profil, recherche ; la ville avant la région ; jamais un essai', () => {
  const d = (client_nom, zones, extra = {}) => ({ active: true, client_nom, zones, budget_min: 300000, budget_max: 600000, profil: 'Investisseur privé', ...extra });
  const l = MA.clientsDeLaZone([
    d('Zoé Partout', ['Toute la France']), d('Paul Martin', ['Bretagne']), d('Anne Roux', ['Rennes']), d('Essai · Thomas', ['Rennes'], { test: true }), d('Inactif', ['Rennes'], { active: false }),
  ], 'Rennes', { departement: '35' });
  assert.deepEqual(l.map((x) => x.nom), ['Anne Roux', 'Paul Martin', 'Zoé Partout']);
  assert.equal(l[0].recherche, 'Murs de commerce, 300 k€ à 600 k€');
  assert.equal(l[1].recherche, 'Murs de commerce, 300 k€ à 600 k€, Bretagne');
  const [x] = MA.clientsDeLaZone([d('Adrien MINA', ['Rennes'], { type_commerce: 'Murs commerciaux occupés' })], 'Rennes');
  assert.equal(x.nom, 'Adrien Mina');
  assert.equal(x.recherche, 'Murs commerciaux occupés, 300 k€ à 600 k€');
  // Les parts à part, pour la carte (4 déc. 2026).
  const [y] = MA.clientsDeLaZone([d('Thomas Lemaire', ['Toulon', 'La Valette'], { rendement_min: 6.5 })], 'Toulon');
  assert.equal(y.quoi, 'Murs de commerce');
  assert.equal(y.zone, 'Toulon, La Valette');
  assert.equal(y.budget_min, 300000);
  assert.equal(y.rendement_min, 6.5);
});

test("les recherches de la ville : « murs commerciaux », jamais « murs de Murs commerciaux »", () => {
  const l = MA.recherchesDeLaZone([{ active: true, client_nom: 'X', zones: ['Nice'], type_commerce: 'Murs commerciaux', budget_min: 500000, budget_max: 1200000 }], 'Nice');
  assert.match(l[0], /^murs commerciaux, 500 k€ à 1,2 M€/);
});

test("les recherches clients : toujours huit, qui cherche partout cherche ici, puis ceux d'ailleurs (4 déc. 2026)", () => {
  const d = (client_nom, zones, extra = {}) => ({ active: true, client_nom, zones, budget_min: 300000, budget_max: 600000, ...extra });
  const demandes = [
    d('Anne Roux', ['Strasbourg']), d('Sans Zone', []), d('Zoé Partout', ['Toute la France']),
    ...['Lyon', 'Lille', 'Bordeaux', 'Nantes', 'Brest', 'Pau', 'Metz'].map((v, i) => d(`Client ${i}`, [v])),
  ];
  const l = MA.clientsDeLaZone(demandes, 'Sélestat');
  assert.equal(l.length, 8, 'toujours huit');
  // Sélestat n'est pas une ville cotée : « toute la France » y vaut quand même.
  assert.deepEqual(l.slice(0, 2).map((x) => x.nom), ['Sans Zone', 'Zoé Partout']);
  assert.equal(l[0].correspond, 'Sélestat');
  assert.equal(l[1].zone, 'Sélestat');
  assert.ok(l.slice(2).every((x) => x.ailleurs && !x.correspond), 'puis ceux d\'ailleurs, sans repère');
  const s = MA.clientsDeLaZone(demandes, 'Strasbourg');
  assert.equal(s[0].nom, 'Anne Roux', 'la ville d\'abord');
});
