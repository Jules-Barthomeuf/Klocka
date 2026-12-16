// L'enregistrement simple (14 déc. 2026) : un clic, la transcription rangée telle quelle sur la fiche du client, sans IA.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-enregistrement-'));
const S = await import('./seance.js');
const C = await import('./strategie-client.js');
const { Records } = await import('../db.js');

const PAUL = { email: 'paul.z@klocka.immo', role: 'admin' };
const T0 = new Date('2026-12-15T09:00:00Z');

test("un enregistrement se range tel quel, sans lecture de l'IA, et se lit sur la fiche du client", async () => {
  const d = Records.create('DemandeClient', { client_nom: 'Claire Martin', twenty_id: 'tw-claire' });
  let s = S.creer(PAUL, { client_nom: 'Claire Martin', client_id: d.id, type: 'enregistrement', plateforme: 'meet' }, { maintenant: T0 });
  assert.equal(s.type, 'enregistrement');
  s = S.poserRepliques(s, [{ n: 1, qui: 'paul', texte: 'Je partage mon écran : des murs de pharmacie.' }, { n: 2, qui: 'client', texte: 'Ce qui me rassure, un bail long.' }]);
  // Pas de lecture en direct : `suivre` ne touche pas un enregistrement simple, même forcé.
  let lu = false;
  const r = await S.suivre(s, PAUL, { force: true, lire: async () => { lu = true; return {}; } });
  assert.equal(lu, false);
  assert.deepEqual(r.changes, []);
  const fin = S.rangerEnregistrement(s, { maintenant: new Date(T0.getTime() + 25 * 60000) });
  assert.equal(fin.ok, true);
  assert.equal(fin.seance.etat, 'rangee');
  // Rangé deux fois (le panneau et la page qui se ferme) : sans erreur.
  assert.equal(S.rangerEnregistrement(fin.seance).ok, true);
  const f = C.strategieDuClient('twenty:clients:tw-claire');
  assert.equal(f.appels.length, 1);
  assert.equal(f.appels[0].titre, 'Appel enregistré');
  assert.equal(f.appels[0].duree_min, 25);
  assert.match(f.appels[0].apercu, /bail long/);
  assert.equal(f.seance.repliques.length, 2);
});

test("un enregistrement sans un mot est clos et n'apparaît pas sur la fiche ; un autre appel s'ouvre par son id", () => {
  const d = Records.create('DemandeClient', { client_nom: 'Marc Petit', twenty_id: 'tw-marc' });
  const vide = S.creer(PAUL, { client_nom: 'Marc Petit', client_id: d.id, type: 'enregistrement' }, { maintenant: T0 });
  const r = S.rangerEnregistrement(vide);
  assert.equal(r.ok, false);
  assert.equal(Records.get('SeanceVisio', vide.id).etat, 'abandonnee');
  const a = S.poserRepliques(S.creer(PAUL, { client_nom: 'Marc Petit', client_id: d.id, type: 'enregistrement' }, { maintenant: T0 }), [{ n: 1, qui: 'client', texte: 'Premier appel.' }]);
  const b = S.poserRepliques(S.creer(PAUL, { client_nom: 'Marc Petit', client_id: d.id, type: 'presentation' }, { maintenant: new Date(T0.getTime() + 86400000) }), [{ n: 1, qui: 'client', texte: 'Second appel.' }]);
  const f = C.strategieDuClient('twenty:clients:tw-marc');
  assert.deepEqual(f.appels.map((x) => x.id), [b.id, a.id]);
  assert.equal(f.seance.id, b.id);
  assert.equal(C.strategieDuClient('twenty:clients:tw-marc', { id: a.id }).seance.id, a.id);
  // Une présentation ne passe pas par le rangement simple.
  assert.equal(S.rangerEnregistrement(b).ok, false);
});
