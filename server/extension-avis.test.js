// Les pouces de l'extension : un avis par personne et par réponse, changé ou retiré, et le bilan du Suivi.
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

test('un avis par réponse : posé, changé, retiré ; le bilan compte le ratio, par mode et par personne', () => {
  assert.equal(A.noter(null, { message_id: 'm1', avis: 'bon' }).ok, false);
  assert.equal(A.noter(paul, { message_id: 'm1', avis: 'super' }).ok, false);
  A.noter(paul, { message_id: 'm1', avis: 'bon', mode: 'assistant', demande: 'Où en est Mâcon ?', reponse: 'À l’analyse.' }, { maintenant: le });
  A.noter(paul, { message_id: 'm1', avis: 'mauvais', mode: 'assistant', demande: 'Où en est Mâcon ?', reponse: 'À l’analyse.' }, { maintenant: le });
  A.noter(paul, { message_id: 'm2', avis: 'bon', mode: 'message', canal: 'gmail' }, { maintenant: le });
  A.noter(nora, { message_id: 'm3', avis: 'bon', mode: 'visio' }, { maintenant: le });
  A.noter(nora, { message_id: 'm4', avis: 'bon', mode: 'inconnu' }, { maintenant: le });
  A.noter(nora, { message_id: 'm4', avis: null });
  const b = A.bilan({ jours: 30, maintenant: new Date('2026-11-30T10:00:00Z') });
  assert.equal(b.total, 3, 'm1 changé compte une fois, m4 retiré ne compte plus');
  assert.equal(b.bons, 2);
  assert.equal(b.ratio, 67);
  assert.deepEqual(b.par_mode.map((x) => [x.mode, x.bons, x.mauvais]), [['assistant', 0, 1], ['message', 1, 0], ['visio', 1, 0]]);
  assert.equal(b.par_personne[0].par, 'paul.z@klocka.immo');
  assert.equal(b.derniers_mauvais[0].demande, 'Où en est Mâcon ?');
  assert.equal(A.bilan({ jours: 1, maintenant: new Date('2026-12-05T10:00:00Z') }).total, 0, 'hors de la période');
  assert.equal(A.bilanDe([]).ratio, null);
});
