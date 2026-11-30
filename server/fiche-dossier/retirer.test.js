// Retirer une ligne d'une fiche d'une croix (30 nov. 2026, Jules : « pouvoir cliquer sur une croix pour enlever ce qu'on
// veut, dans l'historique etc. ») : marquée retirée, jamais effacée, et « Annuler » la remet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-fiche-retirer-'));
process.env.NODE_TEST_CONTEXT = '1';
const { Records } = await import('../db.js');
const M = await import('./modele.js');

const jules = { email: 'jules.b@klocka.immo', role: 'admin' };

function ficheDe(nom) {
  const a = Records.create('AgentImmo', { nom, agence: 'Agence du Port', ville: 'Antibes' });
  const cle = `agent:${a.id}`;
  M.fiche(cle, { genre: 'agent', nom });
  return cle;
}

test("une note, une décision, une ligne d'historique se retirent de la fiche et reviennent par Annuler", () => {
  const cle = ficheDe('Alexis Martin');
  const note = Records.create('NoteDossier', { etat: 'rangee', texte: 'Appel avec Alexis', par: jules.email, le: '2026-11-28T10:00:00Z', liens: [{ cle, genre: 'agent', nom: 'Alexis Martin' }] });
  const ev = Records.create('EntreeDossier', { fiche_cle: cle, genre: 'evenement', texte: 'Appel avec Alexis', note_id: note.id, par: jules.email, le: '2026-11-28T10:00:00Z' });
  const maj = Records.create('EntreeDossier', { fiche_cle: cle, genre: 'maj', texte: 'Deux murs à Antibes', note_id: note.id, par: jules.email, le: '2026-11-28T10:00:00Z' });
  const ressenti = Records.create('EntreeDossier', { fiche_cle: cle, genre: 'ressenti', texte: 'Fiable', note_id: note.id, par: jules.email, le: '2026-11-28T10:00:00Z' });
  const decision = Records.create('EntreeDossier', { fiche_cle: cle, genre: 'decision', texte: 'On le garde en partenaire', le: '2026-11-27T10:00:00Z', par: jules.email });

  assert.equal(M.ficheVue(cle).journal.some((j) => j.id === note.id), true);

  // La ligne de l'historique part entière ; le ressenti de la même note reste dans Notes.
  const r = M.retirerDeLaFiche({ cle, id: note.id, sorte: 'journal' }, jules);
  assert.equal(r.ok, true);
  assert.deepEqual(r.avant.map((x) => x.id).sort(), [ev.id, maj.id].sort());
  let v = M.ficheVue(cle);
  assert.equal(v.journal.some((j) => j.id === note.id), false, 'pas de ligne vide « Note »');
  assert.deepEqual(v.notes.map((x) => x.id), [ressenti.id]);
  assert.ok(Records.get('EntreeDossier', ev.id), 'jamais effacée');

  const d = M.retirerDeLaFiche({ cle, id: decision.id }, jules);
  assert.equal(M.ficheVue(cle).decisions.length, 0);
  const n = M.retirerDeLaFiche({ cle, id: ressenti.id }, jules);
  assert.equal(M.ficheVue(cle).notes.length, 0);

  M.remettreSurLaFiche([...r.avant, ...d.avant, ...n.avant]);
  v = M.ficheVue(cle);
  assert.equal(v.decisions.length, 1);
  assert.equal(v.notes.length, 1);
  assert.equal(v.journal.find((j) => j.id === note.id)?.titre, 'Appel avec Alexis');
});

test('une action ouverte se retire de « Prochaine action » et revient ouverte', () => {
  const cle = ficheDe('Nora Benali');
  const a = Records.create('ActionDossier', { titre: 'Rappeler Nora', statut: 'ouverte', fiches: [cle], responsable: jules.email, qui: 'moi' });
  const r = M.retirerDeLaFiche({ cle, id: a.id, sorte: 'action' }, jules);
  assert.equal(r.ok, true);
  assert.equal(M.ficheVue(cle).actions.length, 0);
  assert.equal(M.mesActions(jules).some((x) => x.id === a.id), false);
  M.remettreSurLaFiche(r.avant);
  assert.equal(M.ficheVue(cle).actions[0]?.id, a.id);
});

test("on ne retire que ce qui est sur la fiche demandée", () => {
  const une = ficheDe('Paul Durand');
  const autre = ficheDe('Marc Petit');
  const e = Records.create('EntreeDossier', { fiche_cle: autre, genre: 'ressenti', texte: 'Pressé', le: '2026-11-28T10:00:00Z' });
  assert.equal(M.retirerDeLaFiche({ cle: une, id: e.id }, jules).ok, false);
  assert.equal(Records.get('EntreeDossier', e.id).retiree_le, undefined);
});
