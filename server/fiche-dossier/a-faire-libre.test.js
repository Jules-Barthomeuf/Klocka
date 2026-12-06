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

// Changer un rappel et en ajouter un à la main (3 déc. 2026, Jules : « pouvoir changer manuellement les rappels et en
// rajouter manuellement ») : le jour choisi prime sur celui du texte ; texte et jour se corrigent ensuite.
test('un rappel ajouté à la main garde le jour choisi, puis se corrige', async () => {
  const nora = { email: 'nora@klocka.test', full_name: 'Nora' };
  const r = await A.ajouterAFaire('Relancer Marc dans 3 jours', nora, { suggerer: async () => [], echeance: '2027-01-15' });
  assert.equal(r.ok, true);
  assert.equal(r.action.echeance, '2027-01-15');
  const sans = await A.ajouterAFaire('Appeler le notaire', nora, { suggerer: async () => [], echeance: null });
  assert.equal(sans.action.echeance ?? null, null);
  const faux = await A.ajouterAFaire('Vérifier le bail', nora, { suggerer: async () => [], echeance: 'demain' });
  assert.equal(faux.action.echeance ?? null, null);
  const m = M.changerAction(r.action.id, { titre: 'Relancer Marc pour le bail', echeance: '2027-01-20' }, nora);
  assert.equal(m.ok, true);
  assert.equal(m.action.titre, 'Relancer Marc pour le bail');
  assert.equal(m.action.echeance, '2027-01-20');
  const ote = M.changerAction(r.action.id, { echeance: null }, nora);
  assert.equal(ote.action.echeance, null);
  assert.ok(M.mesActions(nora).some((a) => a.titre === 'Relancer Marc pour le bail'));
});

// 4 déc. 2026 : la vraie suggestion rend { surs, choix }, pas une liste.
test('ajouterAFaire lit les biens sûrs de { surs, choix }', async () => {
  const r = await A.ajouterAFaire('Demander des documents pour Suez lundi', { email: 'jules@klocka.immo', full_name: 'Jules' },
    { suggerer: async () => ({ surs: [{ genre: 'bien', cle: 'deal:d-mirabeau', nom: 'Nice - 1 avenue Mirabeau' }], choix: [] }) });
  assert.equal(r.ok, true);
  assert.equal(r.fiche.cle, 'deal:d-mirabeau');
  const r2 = await A.ajouterAFaire('Demander des documents pour Suez lundi', { email: 'jules@klocka.immo', full_name: 'Jules' },
    { suggerer: async () => ({ surs: [], choix: [] }) });
  assert.equal(r2.ok, true);
});
