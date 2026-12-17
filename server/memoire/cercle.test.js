// La Mémoire en cercle (17 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-cercle-memoire-'));
const { cercleMemoire, AUTRES } = await import('./cercle.js');

const MAX = 'maxime.p@klocka.immo', NORA = 'nora.l@klocka.immo';
const equipe = [{ email: MAX, prenom: 'Maxime' }, { email: NORA, prenom: 'Nora' }];

test('les fiches par personne, la plus récente d\'abord ; ni annonce ni fiche supprimée ; le reste dans Autres', () => {
  const deals = new Map([['d1', { deal_id: 'd1', responsable_email: NORA }]]);
  const biens = [
    { id: 'a', origine: 'transfert', par: MAX, recu_le: '2026-11-10', ville: 'Nice', adresse: { rue: '3 rue A' }, prix: 300000 },
    { id: 'b', origine: 'transfert', par: MAX, recu_le: '2026-12-01', ville: 'Lyon' },
    { id: 'c', origine: 'dossier', deal_id: 'd1', recu_le: '2026-11-20', ville: 'Sète' },
    { id: 'd', origine: 'equimmox', recu_le: '2026-12-02', ville: 'Nice' },
    { id: 'e', origine: 'transfert', par: MAX, recu_le: '2026-12-03', supprime_le: '2026-12-04' },
    { id: 'f', origine: 'transfert', par: 'alexis.p@klocka.immo', recu_le: '2026-10-01' },
  ];
  const r = cercleMemoire(biens, { equipe, ctx: { deals } });
  assert.deepEqual(r.fiches.map((f) => f.id), ['b', 'c', 'a', 'f']);
  assert.deepEqual(r.personnes.map((p) => [p.prenom, p.n]), [['Maxime', 2], ['Nora', 1], ['Autres', 1]]);
  assert.equal(r.fiches.find((f) => f.id === 'f').qui, AUTRES);
  const a = r.fiches.find((f) => f.id === 'a');
  assert.equal(a.rue, '3 rue A');
  assert.equal(a.prix, 300000);
});

test('une personne sans fiche reste sur le cercle ; sans reste, pas d\'Autres', () => {
  const r = cercleMemoire([{ id: 'a', origine: 'transfert', par: MAX, recu_le: '2026-11-10' }], { equipe });
  assert.deepEqual(r.personnes.map((p) => [p.prenom, p.n]), [['Maxime', 1], ['Nora', 0]]);
});
