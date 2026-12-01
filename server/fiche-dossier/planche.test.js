// La planche de la fiche (1er déc. 2026, Jules) : les fiches envoyées par un agent, et le résumé en points.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-planche-fiche-'));
process.env.NODE_TEST_CONTEXT = '1';
const { Records } = await import('../db.js');
const M = await import('./modele.js');
const P = await import('./planche.js');

test("une fiche envoyée : l'adresse, le prix, le loyer, le rendement brut calculé ou annoncé", () => {
  const f = P.ficheEnvoyee({ deal_id: 'd1', created_date: '2026-10-29T07:00:00Z', created_by: 'jules.b@klocka.immo', lots: [{ lot: { adresse: { valeur: { rue: '5 Place de la Libération', ville: 'Lorient' } }, prix_fai: { valeur: 295000 }, loyer_annuel_ht_hc: { valeur: 27500 } } }] });
  assert.deepEqual({ titre: f.titre, prix: f.prix, loyer: f.loyer, rendement: f.rendement, par: f.par }, { titre: '5 Place de la Libération, Lorient', prix: 295000, loyer: 27500, rendement: 9.3, par: 'Jules' });
  assert.equal(P.ficheEnvoyee({ deal_id: 'd2', lots: [{ lot: { rendement_annonce: 7.5, prix_fai: 100000 } }] }).rendement, 7.5);
});

test('le résumé en points : quatre au plus, sans tiret long, écrit une fois puis gardé', async () => {
  const a = Records.create('AgentImmo', { nom: 'Paul Durand' });
  const cle = `agent:${a.id}`;
  M.fiche(cle, { genre: 'agent', nom: 'Paul Durand' });
  const f = Records.findBy('FicheDossier', 'cle', cle);
  Records.update('FicheDossier', f.id, { resume: 'Agent à Lorient, trois dossiers envoyés, une offre en cours.' });
  let appels = 0;
  const lire = async () => { appels++; return { points: [{ titre: 'Qui', texte: 'Agent à Lorient — actif' }, { titre: 'Ses dossiers', texte: 'Trois envoyés' }, { titre: 'x', texte: '' }, { titre: 'a', texte: 'b' }, { titre: 'c', texte: 'd' }] }; };
  const r = await P.resumeEnPoints(cle, { lire });
  assert.deepEqual(r.points.map((p) => p.titre), ['Qui', 'Ses dossiers', 'a', 'c']);
  assert.equal(r.points[0].texte, 'Agent à Lorient, actif');
  await P.resumeEnPoints(cle, { lire });
  assert.equal(appels, 1, 'gardé tant que la fiche ne change pas');
});

test('lier deux fiches depuis « Plus » : des deux côtés, la fiche manquante naît ; une fiche ne se lie pas à elle-même', () => {
  const a = Records.create('AgentImmo', { nom: 'Lina Mer' });
  const cleA = `agent:${a.id}`;
  M.fiche(cleA, { genre: 'agent', nom: 'Lina Mer' });
  const r = M.lierDeuxFiches({ cle: cleA, genre: 'agent', nom: 'Lina Mer' }, { cle: 'deal:zz', genre: 'bien', nom: 'Murs Foch' });
  assert.equal(r.ok, true);
  assert.ok(Records.findBy('FicheDossier', 'cle', cleA).liees.some((l) => l.cle === 'deal:zz'));
  assert.ok(Records.findBy('FicheDossier', 'cle', 'deal:zz').liees.some((l) => l.cle === cleA));
  assert.equal(M.lierDeuxFiches({ cle: cleA }, { cle: cleA }).ok, false);
});
