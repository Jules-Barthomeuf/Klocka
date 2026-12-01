// Les notes de l'extension : cinq étoiles, demi-étoiles comprises, une par personne et par réponse, changée ou retirée ;
// les anciens pouces comptés 5 et 1 ; le bilan du Suivi (moyenne, par mode, par personne, par semaine, notes basses).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-avis-'));
const A = await import('./extension-avis.js');

const paul = { email: 'Paul.Z@klocka.immo' };
const nora = { email: 'nora.l@klocka.immo' };
const le = new Date('2026-11-29T10:00:00Z');

test('une note par réponse : posée, changée, retirée ; le bilan fait la moyenne, par mode et par personne', () => {
  assert.equal(A.noter(null, { message_id: 'm1', note: 4 }).ok, false);
  assert.equal(A.noter(paul, { message_id: 'm1', note: 6 }).ok, false, 'pas plus de cinq étoiles');
  assert.equal(A.noter(paul, { message_id: 'm1', note: 3.3 }).ok, false, 'des demi-étoiles, pas moins');
  assert.equal(A.noter(paul, { message_id: 'm1', note: 0 }).ok, false);
  A.noter(paul, { message_id: 'm1', note: 4.5, mode: 'assistant', demande: 'Où en est Mâcon ?', reponse: 'À l’analyse.' }, { maintenant: le });
  A.noter(paul, { message_id: 'm1', note: 1.5, mode: 'assistant', demande: 'Où en est Mâcon ?', reponse: 'À l’analyse.' }, { maintenant: le });
  A.noter(paul, { message_id: 'm2', note: 5, mode: 'message', canal: 'gmail' }, { maintenant: le });
  A.noter(nora, { message_id: 'm3', note: 4, mode: 'visio' }, { maintenant: le });
  A.noter(nora, { message_id: 'm4', note: 3, mode: 'inconnu' }, { maintenant: le });
  A.noter(nora, { message_id: 'm4', note: null });
  const b = A.bilan({ jours: 30, maintenant: new Date('2026-11-30T10:00:00Z') });
  assert.equal(b.total, 3, 'm1 changé compte une fois, m4 retiré ne compte plus');
  assert.equal(b.moyenne, 3.5);
  assert.equal(b.bonnes, 2);
  assert.equal(b.basses, 1);
  assert.equal(b.part_bonnes, 67);
  assert.deepEqual(b.par_mode.map((x) => [x.mode, x.moyenne]), [['assistant', 1.5], ['message', 5], ['visio', 4]]);
  assert.equal(b.par_personne[0].par, 'paul.z@klocka.immo');
  assert.equal(b.dernieres_basses[0].demande, 'Où en est Mâcon ?');
  assert.equal(b.dernieres_basses[0].note, 1.5);
  assert.equal(A.bilan({ jours: 1, maintenant: new Date('2026-12-05T10:00:00Z') }).total, 0, 'hors de la période');
  assert.equal(A.bilanDe([]).moyenne, null);
});

test('les anciens pouces comptent : en haut 5, en bas 1 ; la moyenne se suit semaine après semaine', () => {
  const maintenant = new Date('2026-12-10T10:00:00Z');
  const b = A.bilanDe([
    { par: 'a', avis: 'bon', le: '2026-11-24T09:00:00Z', mode: 'message' },
    { par: 'a', avis: 'mauvais', le: '2026-11-26T09:00:00Z', mode: 'message' },
    { par: 'a', note: 4.5, le: '2026-12-01T09:00:00Z', mode: 'message' },
    { par: 'b', note: 5, le: '2026-12-03T09:00:00Z', mode: 'assistant' },
  ], { jours: 30, maintenant });
  assert.equal(b.total, 4);
  assert.deepEqual(b.par_semaine.map((s) => [s.semaine, s.moyenne]), [['2026-11-23', 3], ['2026-11-30', 4.8]]);
  assert.equal(A.noter(paul, { message_id: 'ancien', avis: 'bon' }, { maintenant: le }).note, 5, 'un ancien pouce envoyé vaut 5');
});
