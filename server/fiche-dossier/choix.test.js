// Une demande rapportée sans consigne (28 nov. 2026, Jules : « l'assistant demande avant de faire les choses ») : la
// proposition rend des suites, rien n'est rangé ni rédigé ; une note qui dit quoi faire reste une note.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-choix-'));
const { Records } = await import('../db.js');
const { normaliser, proposer, consigne } = await import('./ranger.js');

const maxime = { email: 'maxime.p@klocka.immo', role: 'admin' };
const lies = [{ cle: 'deal:kfc', genre: 'bien', nom: 'KFC Lyon' }];

test('choix : les suites, propres et au plus quatre ; sans suite lisible, une note', () => {
  const p = normaliser({ nature: 'choix', titre: 'Copro KFC', fiches: [], actions: [], questions: [], mentions: [], suites: [
    { libelle: 'Écrire un message de réponse à Christophe Lepas', consigne: 'Écris-lui un message de réponse' },
    { libelle: 'Noter sa question sur les fiches' },
    { libelle: '' }, { libelle: 'a' }, { libelle: 'b' }, { libelle: 'c' },
  ] }, lies, { auteur: maxime.email });
  assert.equal(p.nature, 'choix');
  assert.equal(p.suites.length, 4);
  assert.equal(p.suites[1].consigne, 'Noter sa question sur les fiches', 'sans consigne, le libellé en tient lieu');
  assert.equal(normaliser({ nature: 'choix', titre: 'x', fiches: [], actions: [], questions: [], mentions: [], suites: [] }, lies, {}).nature, 'note');
  assert.match(consigne('Christophe me demande…', lies, maxime), /« choix »/);
});

test('choix : la proposition rend les suites sans créer de note', async () => {
  Records.create('Deal', { deal_id: 'kfc', nom: 'KFC Lyon', statut: 'analyse', lots: [] });
  const avant = Records.list('NoteDossier').length;
  const r = await proposer({ texte: 'Christophe Lepas me demande s\'il y a des problèmes de copropriété sur le KFC.', liens: lies }, maxime, { lire: async () => ({
    nature: 'choix', titre: 'Copro KFC', fiches: [], actions: [], questions: [], mentions: [],
    suites: [{ libelle: 'Écrire un message de réponse à Christophe Lepas', consigne: 'Écris-lui un message de réponse' }],
  }) });
  assert.equal(r.ok, true);
  assert.equal(r.nature, 'choix');
  assert.equal(r.suites[0].consigne, 'Écris-lui un message de réponse');
  assert.equal(Records.list('NoteDossier').length, avant);
});
