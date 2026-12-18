// « Où on en est » dans le résumé d'un client (18 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-ou-on-en-est-'));
process.env.NODE_TEST_CONTEXT = '1';
const { ouOnEnEst } = await import('./ou-on-en-est.js');

test('rendez-vous, projets présentés avec leur avis et ce qui s’en est dit, offres, budget estimé', () => {
  const dit = { seance_id: 's2', le: '2026-12-16T09:30:00Z', sorte: 'Présentation', projet_id: 'p1', nom: 'Pharmacie Lyon 7', avis: 'Intéressé', dit: 'Il aime l’emplacement', citation: 'C’est top', s: 522 };
  const o = ouOnEnEst({
    seances: [{ debut: '2026-12-02T09:00:00Z', type: 'decouverte' }, { debut: '2026-12-16T09:30:00Z', type: 'presentation' }],
    projets: [{ id: 'p1', nom: 'Pharmacie Lyon 7', prix: 1200000 }, { id: 'p2', nom: 'Boulangerie Nice', prix: 850000 }],
    dits: [dit],
    transactions: [{ statut: 'LOI en cours', bien: 'Pharmacie Lyon 7', prix: '1,2 M€', en_cours: true }],
  });
  assert.equal(o.lignes[0], '2 rendez-vous dont 1 présentation ; le dernier le 16 décembre 2026, une présentation.');
  assert.equal(o.lignes[2], 'Offre : LOI en cours sur Pharmacie Lyon 7, 1,2 M€.');
  assert.equal(o.projets_presentes.length, 2);
  assert.equal(o.projets_presentes[0].avis, 'Intéressé');
  assert.deepEqual(o.projets_presentes[0].dits, [dit]);
  assert.equal(o.projets_presentes[1].avis, null);
  assert.equal(o.budget_estime.texte, 'entre 850 k€ et 1,2 M€');
});

test('sans rien : ni rendez-vous, ni projet, ni offre ; un budget connu ne s’estime pas', () => {
  const o = ouOnEnEst({ projets: [{ nom: 'X', prix: 500000 }], budget: 400000 });
  assert.deepEqual([o.lignes[0], o.lignes[2]], ['Aucun rendez-vous enregistré.', 'Pas d\'offre pour l\'instant.']);
  assert.equal(o.budget_estime, null);
});

test('etapeClient : où on en est, en un mot, pour le Kanban des clients', async () => {
  const { etapeClient } = await import('./ou-on-en-est.js');
  assert.equal(etapeClient({}).etape, 'nouveau');
  assert.equal(etapeClient({ rdv: 2 }).etape, 'rdv');
  const p = etapeClient({ rdv: 1, projets: [{ prix: 1_000_000 }, { prix: 2_000_000 }] });
  assert.equal(p.etape, 'projet');
  assert.equal(p.budget_estime, 1_500_000);
  assert.equal(etapeClient({ projets: [{ prix: 1 }], budget: 900_000 }).budget_estime, null);
  const o = etapeClient({ transactions: [{ statut: 'LOI en cours', bien: 'Nice', en_cours: true }] });
  assert.equal(o.etape, 'offre');
  assert.equal(o.offre, 'LOI en cours · Nice');
  assert.equal(etapeClient({ transactions: [{ statut: 'Compromis', en_cours: true }] }).etape, 'compromis');
  assert.equal(etapeClient({ transactions: [{ statut: 'Finalisée', finie: true }] }).etape, 'signe');
  assert.equal(etapeClient({ groupe: 'signes' }).etape, 'signe');
  assert.equal(etapeClient({ transactions: [{ statut: 'Avortée', arretee: true }], projets: [{ prix: 1 }] }).etape, 'projet');
});

test('projets présentés : assignés, retirés ensuite, offres par l’adresse ; jamais par une adresse de l’équipe', async () => {
  const { Records } = await import('../db.js');
  const { projetsDuClient, adressesDuClient } = await import('./ou-on-en-est.js');
  const a = Records.create('Project', { titre: 'Mon Café', client_emails: ['jordan@ex.fr', 'paul.dz@klocka.immo'], adresse_complete: '139 rue Léon Gambetta, 59000 Lille', prix_acquisition: 400000 });
  const b = Records.create('Project', { titre: 'Retiré', client_emails: [] });
  Records.create('AssignationProjet', { projet_id: b.id, email: 'jordan@ex.fr', action: 'ajoute', le: '2026-11-01T10:00:00.000Z' });
  Records.create('AssignationProjet', { projet_id: b.id, email: 'jordan@ex.fr', action: 'retire', le: '2026-11-05T10:00:00.000Z' });
  const c = Records.create('Project', { titre: 'Offre seule', client_emails: [], adresse_complete: '5 Place de la Libération, 56100 Lorient' });
  const l = await projetsDuClient({ emails: ['Jordan@ex.fr'], transactions: [{ statut: 'Offre acceptée', bien: '5 Place de la Libération, Lorient' }] });
  const par = Object.fromEntries(l.map((x) => [x.id, x.pourquoi.join(' | ')]));
  assert.match(par[a.id], /assigné/);
  assert.match(par[b.id], /retiré le/);
  assert.match(par[c.id], /offre : offre acceptée/);
  assert.deepEqual(adressesDuClient({ emails: ['paul.dz@klocka.immo', 'X@Y.fr'] }), ['x@y.fr']);
});
