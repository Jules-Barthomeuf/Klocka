import test from 'node:test';
import assert from 'node:assert/strict';
import { adresseDuNom, carteCerveau, projetVisible, villeDe } from './cerveau-carte.js';

const equipe = [
  { email: 'maxime.p@klocka.immo', prenom: 'Maxime' },
  { email: 'paul.dz@klocka.immo', prenom: 'Paul' },
  { email: 'jules.b@klocka.immo', prenom: 'Jules' },
];

test('villeDe et projetVisible', () => {
  assert.equal(villeDe('12 rue de la République, 69002 Lyon'), 'Lyon');
  assert.equal(villeDe(''), null);
  assert.equal(projetVisible({ titre: 'Murs Lyon' }), true);
  assert.equal(projetVisible({ titre: 'Essai brief' }), false);
  assert.equal(projetVisible({ titre: 'Murs', archive: true }), false);
});

test('adresseDuNom : le Suivi par, puis le prénom', () => {
  const suivi = [{ nom: 'Maxime Pama', email: 'maxime.p@klocka.immo', valeur: 'Maxime' }];
  assert.equal(adresseDuNom('Maxime Pama', { suivi, equipe }), 'maxime.p@klocka.immo');
  assert.equal(adresseDuNom('Paul De Zulueta', { suivi, equipe }), 'paul.dz@klocka.immo');
  assert.equal(adresseDuNom('Inconnu', { suivi, equipe }), null);
});

test('carteCerveau : projets, clients, collaborations, Autres, alias', () => {
  const projets = [
    { id: 'p1', titre: 'Murs Lyon', adresse_complete: '12 rue de la République, 69002 Lyon', created_by: 'maxime.p@klocka.immo', created_date: '2026-12-01', deal_id: 'd1' },
    { id: 'p2', titre: 'Murs Nice', adresse_complete: '3 avenue Jean Médecin, 06000 Nice', created_by: 'jules.perso@gmail.com', created_date: '2026-12-05' },
    { id: 'p3', titre: 'Murs Lille', created_by: 'alexis.p@klocka.immo', created_date: '2026-11-01' },
    { id: 'p4', titre: 'Essai', created_by: 'maxime.p@klocka.immo' },
  ];
  const assignations = [
    { projet_id: 'p1', email: 'a@x.fr', le: '2026-12-02', par: 'paul.dz@klocka.immo' },
    { projet_id: 'p1', email: 'a@x.fr', le: '2026-12-03', par: null },
    { projet_id: 'p1', email: 'b@x.fr', le: '2026-12-04', estimee: true },
  ];
  const transactions = [{ id: 't:1', nom: 'A - LYON', bien: '12 rue de la République 69002 Lyon', suivi_par: ['Jules'], etape: 'Compromis' }];
  const fiches = [{ id: 'f1', qui: 'maxime.p@klocka.immo', deal_id: 'd1' }];
  const c = carteCerveau({
    equipe, projets, assignations, transactions, fiches,
    clients: new Map([['a@x.fr', { nom: 'Anne', cle: 'twenty:clients:1' }]]),
    alias: new Map([['jules.perso@gmail.com', 'jules.b@klocka.immo']]),
  });
  assert.equal(c.projets.length, 3);
  const p1 = c.projets.find((p) => p.id === 'p1');
  assert.deepEqual(p1.clients.map((x) => x.nom), ['Anne', 'b@x.fr']);
  assert.equal(p1.clients[0].par, 'paul.dz@klocka.immo');
  assert.deepEqual(p1.equipe.sort(), ['jules.b@klocka.immo', 'maxime.p@klocka.immo', 'paul.dz@klocka.immo']);
  assert.equal(p1.transaction.etape, 'Compromis');
  assert.equal(p1.fiche_id, 'f1');
  assert.equal(c.projets.find((p) => p.id === 'p2').qui, 'jules.b@klocka.immo');
  assert.equal(c.projets.find((p) => p.id === 'p3').qui, 'autres');
  assert.equal(c.liens.length, 3);
  const maxime = c.personnes.find((p) => p.email === 'maxime.p@klocka.immo');
  assert.deepEqual([maxime.projets, maxime.fiches, maxime.clients], [1, 1, 2]);
  assert.equal(c.personnes.at(-1).email, 'autres');
});
