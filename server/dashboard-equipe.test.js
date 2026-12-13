// Le Dashboard de l'équipe : les semaines, les fiches de la semaine, les clients à servir (sans IA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-dashboard-equipe-'));
const D = await import('./dashboard-equipe.js');

test('la semaine commence le lundi, et la précédente sept jours avant', () => {
  assert.deepEqual(D.semaines('2026-12-12'), { lundi: '2026-12-07', lundi_avant: '2026-11-30' });
  assert.deepEqual(D.semaines('2026-12-07'), { lundi: '2026-12-07', lundi_avant: '2026-11-30' });
});

test('les fiches de la semaine : les siennes seulement, cette semaine et la précédente', () => {
  const lignes = [
    { qui: 'Nora.L@klocka.immo', jour: '2026-12-08' }, { qui: 'nora.l@klocka.immo', jour: '2026-12-11' },
    { qui: 'nora.l@klocka.immo', jour: '2026-12-02' }, { qui: 'hugo@klocka.immo', jour: '2026-12-09' },
  ];
  assert.deepEqual(D.fichesDeLaSemaine(lignes, 'nora.l@klocka.immo', D.semaines('2026-12-12')), { cette_semaine: 2, semaine_derniere: 1 });
});

test('nos clients : les clients en cours de Twenty, ceux qui ont une stratégie d\'abord', () => {
  const lignes = [
    { id: 'a', name: 'Adrien MINA', groupe: 'CLIENTS_EN_COURS', budget: 500000, localisation: { addressCity: 'Lyon' }, statutClient: 'RECHERCHE', personnes: 'Paul De Zulueta, JulesB', updatedAt: '2026-12-10T10:00:00Z' },
    { id: 'b', name: 'Bruno THIRIET', groupe: 'CLIENTS_EN_COURS', budget: 800000, localisation: { addressStreet1: 'Bourgogne, France' }, updatedAt: '2026-11-01T10:00:00Z' },
    { id: 'c', name: 'Théo NUNES', groupe: 'CLIENTS_STAND_BY_ARCHIVEE', updatedAt: '2026-12-12T10:00:00Z' },
  ];
  const strategies = new Map([['nom:bruno thiriet', { resume: 'Murs de santé', le: '2026-12-12T09:00:00Z', exemple: true }]]);
  const l = D.nosClientsDe(lignes, strategies, (n) => `nom:${n.toLowerCase()}`);
  assert.deepEqual(l.map((x) => x.id), ['b', 'a']);
  assert.equal(l[0].lieu, 'Bourgogne');
  assert.equal(l[0].strategie.resume, 'Murs de santé');
  assert.equal(l[1].statut, 'En recherche');
  assert.deepEqual(l[1].suivi_par, ['Paul', 'JulesB']);
  assert.equal(l[1].cle, 'twenty:clients:a');
});

test('la courbe de la semaine : un compte par jour, rien pour les jours à venir', () => {
  const r = D.parJour(['2026-12-07', '2026-12-07', '2026-12-09', '2026-12-30'], { lundi: '2026-12-07', aujourdhui: '2026-12-10' });
  assert.deepEqual(r, [2, 0, 1, 0, null, null, null]);
});
