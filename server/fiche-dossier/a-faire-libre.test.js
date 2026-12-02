// Mettre une chose dans « À faire » telle qu'on l'écrit (2 déc. 2026) : la formule retirée, la date lue si elle est dite,
// le dossier reconnu, l'action à soi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-a-faire-'));
const { Records } = await import('../db.js');
const A = await import('./a-faire-libre.js');
const M = await import('./modele.js');

test('la formule d\'ouverture part, le reste est la tâche', () => {
  assert.equal(A.titreLibre('Rajoute moi une task pour analyser la promesse de vente sur le bien 1 avenue Mirabeau à Nice'), 'analyser la promesse de vente sur le bien 1 avenue Mirabeau à Nice');
  assert.equal(A.titreLibre('mets-moi un rappel de relancer Marc'), 'relancer Marc');
  assert.equal(A.titreLibre('Rappelle-moi de vérifier la surface'), 'vérifier la surface');
  assert.equal(A.titreLibre('Analyser la promesse de vente'), 'Analyser la promesse de vente');
});

test('posée dans À faire de la personne, sur le dossier reconnu, sans date si elle n\'est pas dite', async () => {
  Records.create('Deal', { deal_id: 'd-mirabeau', nom: 'Nice - 1 avenue Mirabeau', documents_espace: [] });
  const jules = { email: 'jules@klocka.test', full_name: 'Jules' };
  const r = await A.ajouterAFaire('Rajoute moi une task pour analyser la promesse de vente sur le bien 1 avenue Mirabeau à Nice', jules,
    { suggerer: async () => [{ genre: 'bien', cle: 'deal:d-mirabeau', nom: 'Nice - 1 avenue Mirabeau' }] });
  assert.equal(r.ok, true);
  const [a] = M.mesActions(jules);
  assert.equal(a.titre, 'Analyser la promesse de vente sur le bien 1 avenue Mirabeau à Nice');
  assert.equal(a.echeance ?? null, null);
  assert.equal(r.fiche.cle, 'deal:d-mirabeau');
  const r2 = await A.ajouterAFaire('dans 3 jours relancer Marc', jules, { suggerer: async () => [] });
  assert.match(r2.action.echeance, /^\d{4}-\d{2}-\d{2}$/);
});
