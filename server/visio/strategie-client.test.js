import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seancesDe, vueDeLaSeance, strategiesParClient, cleNom } from './strategie-client.js';

const seance = {
  id: 's1', par: 'paul.dz@klocka.immo', debut: '2026-12-11T14:00:00Z', fin: '2026-12-11T14:46:00Z', client_nom: 'Bruno Thiriet', client_twenty_id: 't1', exemple: true,
  repliques: [{ n: 1, qui: 'paul', texte: 'Bonjour Bruno' }, { n: 2, qui: 'client', texte: 'Via la holding, c\'est décidé.' }],
  reponses: { P2: { etat: 'repondu', valeur: 'Holding à l\'IS', citation: 'Via la holding' }, K1: { etat: 'a_demander' } },
  fiche: { budget_max: { valeur: 800000 }, rendement_min: { valeur: 6 }, zones: { valeur: ['Dijon', 'Lyon'] } },
  resume: 'Dirigeant à Beaune.', a_completer: ['F4'],
};

test('les séances d\'un client : par son id de Twenty, ses demandes ou son nom ; la plus récente d\'abord', () => {
  const autres = [{ ...seance, id: 's0', debut: '2026-11-01T10:00:00Z', client_twenty_id: null, client_nom: 'BRUNO THIRIET' }, { id: 'x', client_nom: 'Autre', repliques: [{ n: 1 }] }];
  assert.deepEqual(seancesDe([...autres, seance], { twentyId: 't1', nom: 'Bruno Thiriet' }).map((s) => s.id), ['s1', 's0']);
  assert.deepEqual(seancesDe([seance], { twentyId: 'autre' }), []);
});

test('la séance mise en forme : répliques, stratégie lisible, réponses par section, à compléter', () => {
  const v = vueDeLaSeance(seance);
  assert.equal(v.par, 'Paul');
  assert.equal(v.duree_min, 46);
  assert.equal(v.exemple, true);
  assert.deepEqual(v.repliques.map((r) => r.qui), ['equipe', 'client']);
  assert.deepEqual(v.fiche, [{ libelle: 'Budget max frais compris', valeur: '800 000 €' }, { libelle: 'Zones ciblées', valeur: 'Dijon, Lyon' }, { libelle: 'Rendement brut min', valeur: '6 %' }]);
  assert.equal(v.sections.length, 1);
  assert.deepEqual(v.sections[0].lignes, [{ titre: "Structure d'achat", valeur: "Holding à l'IS", citation: 'Via la holding' }]);
  assert.deepEqual(v.a_completer, ['Loyer et mensualité']);
});

test('les stratégies par client : par id de Twenty et par nom', () => {
  const m = strategiesParClient([seance], []);
  assert.equal(m.get('t1').resume, 'Dirigeant à Beaune.');
  assert.equal(m.get(cleNom('BRUNO THIRIET')).exemple, true);
});
