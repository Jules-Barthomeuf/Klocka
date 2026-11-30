// Dupliquer un dossier ou un projet (30 nov. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-duplication-'));
const { Records } = await import('./db.js');
const D = await import('./duplication.js');
const UP = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-duplication-up-'));

test('le nom d\'une copie ne reprend pas un nom pris', () => {
  assert.equal(D.nomDeCopie('Quimper K-Way', []), 'Quimper K-Way (copie)');
  assert.equal(D.nomDeCopie('Quimper K-Way', ['Quimper K-Way (copie)']), 'Quimper K-Way (copie 2)');
  assert.equal(D.nomDeCopie('Quimper K-Way (copie)', ['Quimper K-Way (copie)']), 'Quimper K-Way (copie 2)');
  assert.equal(D.nomDeCopie('', []), 'Sans nom (copie)');
});

test('un dossier dupliqué a ses propres fichiers, sans projet, Drive ni mandataire', () => {
  fs.writeFileSync(path.join(UP, '1795690386692-b69d97a7-bail.pdf'), 'bail');
  Records.create('Deal', {
    deal_id: 'd1', nom: 'Quimper K-Way', statut: 'projet_cree', projet_id: 'p1', drive_folder_id: 'f', dossier_mandataire_id: 'm', conversations: [{ id: 'c' }],
    documents_espace: [{ id: 'doc1', url: '/uploads/1795690386692-b69d97a7-bail.pdf' }, { id: 'doc2', url: '/uploads/absent.pdf' }],
    analyse_pieces: { cases: { 'doc1:loyer': { etat: 'ok' } } }, lots: [{ lot: { locataire_nom: { valeur: 'K-Way' } } }],
  });
  const r = D.dupliquerDossier('d1', { user: { email: 'jules@x.fr' }, uploadDir: UP });
  assert.equal(r.ok, true);
  const c = Records.findBy('Deal', 'deal_id', r.deal_id);
  assert.notEqual(c.deal_id, 'd1');
  assert.equal(c.nom, 'Quimper K-Way (copie)');
  assert.equal(c.statut, 'depouille');
  assert.deepEqual([c.projet_id, c.drive_folder_id, c.dossier_mandataire_id, c.conversations], [null, undefined, undefined, undefined]);
  assert.equal(c.lots[0].lot.locataire_nom.valeur, 'K-Way');
  assert.deepEqual(c.analyse_pieces, { cases: { 'doc1:loyer': { etat: 'ok' } } });
  const url = c.documents_espace[0].url;
  assert.notEqual(url, '/uploads/1795690386692-b69d97a7-bail.pdf');
  assert.match(url, /-bail\.pdf$/);
  assert.equal(fs.readFileSync(path.join(UP, decodeURIComponent(url.slice('/uploads/'.length))), 'utf8'), 'bail');
  assert.equal(c.documents_espace[1].url, '/uploads/absent.pdf');
  assert.equal(Records.findBy('Deal', 'deal_id', 'd1').documents_espace[0].url, '/uploads/1795690386692-b69d97a7-bail.pdf');
  assert.equal(D.dupliquerDossier('inconnu', { uploadDir: UP }).statut, 404);
});

test('un projet dupliqué est enregistré, sans journal ni vérification, et garde son dossier en lecture', () => {
  const p = Records.create('Project', { titre: 'Murs K-Way', deal_id: 'd1', loyer_annuel_ht: 48000, journal_champs: [{ champ: 'x' }], verification_statut: 'ok', archived: true, photos: ['/uploads/absente.jpg'] });
  const r = D.dupliquerProjet(p.id, { user: { email: 'jules@x.fr' }, uploadDir: UP });
  assert.equal(r.ok, true);
  assert.notEqual(r.projet.id, p.id);
  assert.equal(r.projet.titre, 'Murs K-Way (copie)');
  assert.deepEqual([r.projet.loyer_annuel_ht, r.projet.deal_id, r.projet.archived], [48000, 'd1', false]);
  assert.deepEqual([r.projet.journal_champs, r.projet.verification_statut], [undefined, undefined]);
  assert.equal(D.dupliquerProjet('inconnu', { uploadDir: UP }).statut, 404);
});
