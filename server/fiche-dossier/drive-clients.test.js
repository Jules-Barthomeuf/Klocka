// Le Drive des clients dans leur historique (17 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-drive-clients-'));
const { Records } = await import('../db.js');
const D = await import('./drive-clients.js');
const { ficheVue } = await import('./modele.js');

const clients = [
  { id: 't1', name: { firstName: 'Bruno', lastName: 'Thiriet' } },
  { id: 't2', name: 'Thomas Garnier' },
  { id: 't3', name: { firstName: 'Paul', lastName: 'Martin' } },
  { id: 't4', name: { firstName: 'Julie', lastName: 'Martin' } },
];

test('un dossier retrouve son client : ordre des mots, accents, civilités ; deux possibles : aucun', () => {
  assert.equal(D.rapprocher('THIRIET Bruno', clients).client.id, 't1');
  assert.equal(D.rapprocher('M. et Mme Garnier', clients).client.id, 't2');
  assert.equal(D.rapprocher('Martin', clients).client, null);
  assert.equal(D.rapprocher('Martin', clients).ambigus.length, 2);
  assert.equal(D.rapprocher('Julie Martin', clients).client.id, 't4');
  assert.equal(D.rapprocher('Louis Vidal', clients).client, null);
});

test('la sorte d\'un document : son nom d\'abord, son chemin ensuite', () => {
  assert.equal(D.sorteDuDocument('LOI 5 place de libération, 56100 Lorient.pdf'), 'Offre');
  assert.equal(D.sorteDuDocument('Compromis signé.pdf'), 'Compromis');
  assert.equal(D.sorteDuDocument('CNI.pdf', 'Offres'), 'Pièce du client');
  assert.equal(D.sorteDuDocument('scan 12.pdf', 'Offres'), 'Offre');
  assert.equal(D.sorteDuDocument('notes.docx'), 'Document');
});

test('l\'aperçu : un client par sous-dossier, les images et la racine à part', () => {
  const a = D.construireApercu({
    dossier: { nom: 'Clients' },
    fichiers: [
      { drive_id: 'f1', nom: 'LOI Dijon.pdf', mime: 'application/pdf', chemin: 'Thiriet Bruno', cree_le: '2026-10-02T10:00:00Z' },
      { drive_id: 'f2', nom: 'Plan de financement.xlsx', mime: 'application/vnd.ms-excel', chemin: 'Thiriet Bruno/Banque', cree_le: '2026-09-01T10:00:00Z' },
      { drive_id: 'f3', nom: 'photo.jpg', mime: 'image/jpeg', chemin: 'Thiriet Bruno' },
      { drive_id: 'f4', nom: 'Offre.pdf', mime: 'application/pdf', chemin: 'Louis Vidal' },
      { drive_id: 'f5', nom: 'Liste.pdf', mime: 'application/pdf', chemin: '' },
    ],
  }, clients);
  assert.equal(a.hors_client, 1);
  assert.equal(a.ignores, 1);
  const thiriet = a.clients.find((c) => c.dossier === 'Thiriet Bruno');
  assert.equal(thiriet.statut, 'trouve');
  assert.equal(thiriet.twenty_id, 't1');
  assert.deepEqual(thiriet.documents.map((d) => d.sorte), ['Financement', 'Offre']);
  assert.equal(thiriet.documents[0].chemin, 'Clients/Thiriet Bruno/Banque');
  assert.equal(a.clients.find((c) => c.dossier === 'Louis Vidal').statut, 'a_creer');
});

test('l\'historique : une ligne datée par document, importée, jamais deux fois', () => {
  const docs = [{ drive_id: 'f1', nom: 'LOI Dijon.pdf', sorte: 'Offre', chemin: 'Clients/Thiriet Bruno', le: '2026-10-02T10:00:00Z' }];
  assert.equal(D.ecrireHistorique('twenty:clients:t1', 'Bruno Thiriet', docs, 'jules.b@klocka.immo'), 1);
  assert.equal(D.ecrireHistorique('twenty:clients:t1', 'Bruno Thiriet', docs, 'jules.b@klocka.immo'), 0);
  assert.equal(Records.filter('EntreeDossier', { fiche_cle: 'twenty:clients:t1' }).length, 2);
  const v = ficheVue('twenty:clients:t1');
  assert.equal(v.journal.length, 1);
  assert.equal(v.journal[0].titre, 'Offre : LOI Dijon');
  assert.equal(v.journal[0].importe, true);
  assert.equal(v.journal[0].lignes[0].texte, 'Dans le Drive : Clients/Thiriet Bruno/LOI Dijon.pdf');
  assert.equal(v.journal[0].le.slice(0, 10), '2026-10-02');
});
