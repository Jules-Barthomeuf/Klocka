// Les projets assignés aux clients, datés (11 déc. 2026) : le journal, les estimations d'avant, la période.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-assignations-'));
const { Records } = await import('./db.js');
const A = await import('./assignations-projets.js');

test("les clients d'un projet : sans l'équipe ni les doublons", () => {
  const p = { client_email: 'Client@Ex.fr', client_emails: ['client@ex.fr', 'jules.b@klocka.immo', 'admin@ex.fr', 'autre@ex.fr'] };
  assert.deepEqual(A.clientsDuProjet(p, (e) => e === 'admin@ex.fr'), ['client@ex.fr', 'autre@ex.fr']);
  assert.deepEqual(A.difference({ client_emails: ['a@x.fr'] }, { client_emails: ['b@x.fr'] }), { ajoutes: ['b@x.fr'], retires: ['a@x.fr'] });
});

test('la période : le mois en cours par défaut, le dernier jour compris, les bornes remises dans l’ordre', () => {
  const m = new Date('2026-12-11T09:00:00Z');
  assert.deepEqual(A.bornes(null, null, m), { du: '2026-12-01', au: '2026-12-11', depuis: '2026-12-01T00:00:00.000Z', jusqua: '2026-12-12T00:00:00.000Z' });
  assert.equal(A.bornes('2026-11-30', '2026-11-01', m).du, '2026-11-01');
});

test("une assignation écrite est datée avec son auteur ; une ancienne est estimée ; l'équipe ne compte pas", () => {
  Records.create('User', { email: 'maxime@ex.fr', role: 'admin', full_name: 'Maxime' });
  Records.create('User', { email: 'invest@ex.fr', role: 'user', full_name: 'Paul Investisseur' });
  // Un projet d'avant le journal : la date est celle de la création, faute de visite.
  const ancien = Records.create('Project', { titre: 'Ancien', client_emails: ['invest@ex.fr'] });
  Records.list('AssignationProjet').forEach((j) => Records.delete('AssignationProjet', j.id));
  const neuf = Records.create('Project', { titre: 'Neuf', client_emails: ['maxime@ex.fr'] });
  A.avecAuteur('jules.b@klocka.immo', () => Records.update('Project', neuf.id, { client_emails: ['maxime@ex.fr', 'invest@ex.fr'] }));

  const journal = Records.list('AssignationProjet');
  assert.equal(journal.length, 1);
  assert.equal(journal[0].email, 'invest@ex.fr');
  assert.equal(journal[0].par, 'jules.b@klocka.immo');

  const auj = new Date().toISOString().slice(0, 10);
  const r = A.assignationsDeLaPeriode({ du: auj, au: auj });
  assert.equal(r.nb_assignations, 2);
  assert.equal(r.nb_projets, 2);
  assert.equal(r.nb_clients, 1);
  const vieux = r.lignes.find((l) => l.projet_id === ancien.id);
  assert.equal(vieux.estimee, true);
  assert.equal(vieux.client, 'Paul Investisseur');
  assert.equal(r.lignes.find((l) => l.projet_id === neuf.id).estimee, false);

  // Retiré ensuite : l'assignation reste comptée, marquée.
  Records.update('Project', neuf.id, { client_emails: ['maxime@ex.fr'] });
  const apres = A.assignationsDeLaPeriode({ du: auj, au: auj });
  assert.equal(apres.nb_assignations, 2);
  assert.equal(apres.lignes.find((l) => l.projet_id === neuf.id).encore, false);
});
