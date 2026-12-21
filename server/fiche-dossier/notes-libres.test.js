// La page Notes (21 déc. 2026) : plusieurs notes libres par personne, à elle seule ; la Note d'avant en est une.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-notes-'));
const { Records } = await import('../db.js');
const B = await import('./brouillon.js');
const { verdictAcces } = await import('../acces-entites.js');

const nora = { email: 'Nora@klocka.immo', role: 'admin' };
const paul = { email: 'paul@klocka.immo', role: 'admin' };
const a = (h) => ({ maintenant: new Date(`2026-12-21T${h}:00Z`) });

test('la Note d’avant est la première de la page, et un onglet ancien n’écrit que sur elle', () => {
  B.ecrire(nora, { texte: 'Ma note de toujours' }, a('08:00'));
  const n = B.creer(nora, { titre: 'Visite', texte: 'Local de Nantes' }, a('09:00'));
  assert.deepEqual(B.mesNotes(nora).map((x) => x.texte), ['Local de Nantes', 'Ma note de toujours']);
  B.ecrire(nora, { texte: 'Ma note de toujours, suite' }, a('10:00'));
  assert.equal(B.lire(nora, n.id).texte, 'Local de Nantes');
  assert.equal(B.lire(nora).texte, 'Ma note de toujours, suite');
  assert.equal(B.mesNotes(nora)[0].texte, 'Ma note de toujours, suite', 'la dernière écrite passe en tête');
});

test('chacun n’écrit et ne supprime que les siennes', () => {
  const n = B.creer(nora, { texte: 'À moi' });
  assert.equal(B.ecrire(paul, { id: n.id, texte: 'pris' }).ok, false);
  assert.equal(B.supprimer(paul, n.id).ok, false);
  assert.equal(B.supprimer({}, n.id).ok, false);
  assert.equal(B.lire(nora, n.id).texte, 'À moi');
  assert.deepEqual(B.mesNotes(paul), []);
  assert.deepEqual(B.mesNotes({}), []);
});

test('supprimée, elle quitte la page et la vue de tout le monde ; « Annuler » la remet entière', () => {
  const n = B.creer(paul, { titre: 'Idée', texte: 'Texte' });
  B.supprimer(paul, n.id);
  assert.deepEqual(B.mesNotes(paul), []);
  assert.ok(!B.notesDeTous().some((x) => x.id === n.id));
  assert.equal(B.ecrire(paul, { id: n.id, texte: 'x' }).ok, false, 'une note supprimée ne se réécrit pas');
  B.supprimer(paul, n.id, { remettre: true });
  assert.deepEqual(B.mesNotes(paul).map((x) => [x.titre, x.texte]), [['Idée', 'Texte']]);
});

test('une note vide ne s’affiche pas ; écrire le texte seul garde le titre', () => {
  B.creer(paul, { titre: ' ', texte: '\n' });
  assert.equal(B.mesNotes(paul).length, 1);
  const n = B.mesNotes(paul)[0];
  B.ecrire(paul, { id: n.id, texte: 'Autre' });
  assert.equal(B.lire(paul, n.id).titre, 'Idée');
  assert.equal(Records.filter('BrouillonPerso', { par: 'paul@klocka.immo' }).length, 2);
});

test('les notes ne sortent pas par le CRUD générique pour un client ou un mandataire', () => {
  for (const role of ['user', 'mandataire']) assert.equal(verdictAcces({ role, email: 'x@x.fr' }, 'BrouillonPerso').ok, false);
});
