// Le clone (18 déc. 2026) : proposer, la réponse de Jules, avancer ; la clé dérivée.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-clone-'));
const C = await import('./clone.js');
const { Records } = await import('./db.js');
const jules = { email: 'jules.b@klocka.immo', role: 'admin' };

test('la clé : dérivée du secret, absente sans lui', () => {
  assert.equal(C.cleClone(''), null);
  assert.match(C.cleClone('un-secret-assez-long'), /^[0-9a-f]{64}$/);
  assert.notEqual(C.cleClone('un-secret-assez-long'), C.cleClone('un-autre-secret-long'));
});

test('proposer, répondre, avancer ; une remarque passée à « Fait » remercie son auteur', async () => {
  const r = Records.create('Suggestion', { contenu: 'Le bouton est trop petit', client_email: 'marie@x.fr', statut: 'nouveau' });
  assert.equal(C.remarquesPour().some((x) => x.id === r.id), true);
  assert.equal(C.proposer({ remarque_id: r.id }).ok, false);
  const p1 = C.proposer({ remarque_id: r.id, remarque: r.contenu, probleme: 'Bouton de 20 px', proposition: 'Le passer à 36 px' }).proposition;
  const p2 = C.proposer({ remarque_id: r.id, remarque: r.contenu, probleme: 'Bouton de 20 px', proposition: 'Le passer à 40 px' }).proposition;
  assert.equal(Records.get('PropositionClone', p1.id).etat, 'abandon', "la nouvelle remplace l'ancienne");
  assert.deepEqual(C.propositions({ ouvertes: true }).map((x) => x.id), [p2.id]);
  assert.equal(C.repondre(p2.id, { decision: 'autre' }, jules).ok, false, 'autre sans texte');
  assert.equal(C.repondre(p2.id, { decision: 'oui' }, jules).ok, true);
  assert.equal(C.repondre(p2.id, { decision: 'non' }, jules).ok, false, 'déjà répondue');
  assert.deepEqual(C.reponsesNonLues().map((x) => x.id), [p2.id]);
  C.avancer(p2.id, { etat: 'fait', lue: true, note: 'Fait' });
  assert.equal(C.reponsesNonLues().length, 0);
  assert.equal((await C.marquerFait(r.id)).ok, true);
  const { nonVuesDe } = await import('./feedback-reponses.js');
  assert.deepEqual(nonVuesDe({ email: 'marie@x.fr' }).map((x) => x.genre), ['fait']);
});
