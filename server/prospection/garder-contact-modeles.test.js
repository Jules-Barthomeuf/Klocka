// Supprimer un modèle de relance (14 déc. 2026, Jules : « on doit pouvoir supprimer un modèle qu'on veut ») : un modèle
// proposé disparaît de la liste de la personne seule, le sien est effacé, le dernier qui reste ne se supprime pas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-modeles-'));
const { propositionsDe, supprimerModele, enregistrerModele, modeleDe } = await import('./garder-contact.js');

const nora = { role: 'admin', email: 'nora@klocka.immo' };
const hugo = { role: 'admin', email: 'hugo@klocka.immo' };

test('un modèle proposé supprimé disparaît pour la personne seule', () => {
  assert.equal(propositionsDe(nora.email).length, 4);
  supprimerModele(nora, { cle: 'court' });
  assert.deepEqual(propositionsDe(nora.email).map((m) => m.cle), ['nouvelles', 'recherches', 'off_market']);
  assert.equal(propositionsDe(hugo.email).length, 4);
});

test('son modèle s\'efface, et le dernier qui reste se garde', () => {
  enregistrerModele(nora, { objet: 'Coucou', texte: 'Bonjour {prénom},' });
  supprimerModele(nora, { cle: 'mien' });
  assert.equal(modeleDe(nora.email), null);
  supprimerModele(nora, { cle: 'nouvelles' });
  supprimerModele(nora, { cle: 'recherches' });
  assert.throws(() => supprimerModele(nora, { cle: 'off_market' }), /au moins un modèle/);
  assert.deepEqual(propositionsDe(nora.email).map((m) => m.cle), ['off_market']);
  assert.throws(() => supprimerModele({ role: 'admin', email: 'paul.dz@klocka.immo' }, { cle: 'court' }), /analystes/);
});
