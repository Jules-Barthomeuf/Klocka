// La lecture des autres pièces (1er déc. 2026) : résumé et tableau d'une pièce qu'aucune grille ne lit, lignes de
// l'analyste gardées à la relecture. Le modèle est simulé.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-libre-'));
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-libre-up-'));
const { Records } = await import('../db.js');
const A = await import('./analyse-pieces.js');
const L = await import('./lecture-libre.js');

function dossier(id, documents) {
  for (const d of documents) fs.writeFileSync(path.join(uploadDir, `${d.id}.txt`), `contenu de ${d.nom}`);
  Records.create('Deal', { deal_id: id, nom: 'Test', documents_espace: documents.map((d) => ({ ...d, url: `/uploads/${d.id}.txt`, mime: 'text/plain' })) });
}
const reponse = (lignes) => async () => JSON.stringify({ titre: 'Attestation d\'assurance', resume: ['Assurance du locataire.', 'Échéance au 31/12/2026.'], lignes });

test("les pièces sans grille se lisent ici ; les photos et la fiche non ; le bail a sa grille", () => {
  dossier('LB1', [{ id: 'a', nom: 'assurance.pdf' }, { id: 'p', nom: 'plan.pdf' }, { id: 'b', nom: 'bail.pdf' }, { id: 'ph', nom: 'facade.jpg' }]);
  const t = A.creerType('LB1', 'Assurance', null);
  A.rangerPiece('LB1', 'a', t.id, null, { lire: false });
  A.rangerPiece('LB1', 'p', 'plans', null, { lire: false });
  A.rangerPiece('LB1', 'b', 'bail', null, { lire: false });
  A.rangerPiece('LB1', 'ph', 'photos', null, { lire: false });
  assert.deepEqual(L.piecesLibres('LB1').map((x) => x.id).sort(), ['a', 'p']);
  assert.equal(A.lireDepots('LB1').nouvelles, 3, 'le bail, et les deux pièces sans grille');
});

test('résumé et tableau ; une ligne écrite par l\'analyste reste à la relecture', async () => {
  dossier('LB2', [{ id: 'a', nom: 'assurance.pdf' }]);
  const t = A.creerType('LB2', 'Assurance', null);
  A.rangerPiece('LB2', 'a', t.id, null, { lire: false });
  await L.lireLibre('LB2', 'a', { uploadDir, lire: reponse([{ libelle: 'Assureur', valeur: 'AXA', page: 1, citation: 'Assureur : AXA' }, { libelle: 'Échéance', valeur: '31/12/2026' }]) });
  let p = L.lireAutres('LB2').pieces[0];
  assert.equal(p.libre.statut, 'fait');
  assert.equal(p.libre.resume, '- Assurance du locataire.\n- Échéance au 31/12/2026.');
  assert.deepEqual(p.libre.lignes.map((l) => [l.libelle, l.valeur, l.statut]), [['Assureur', 'AXA', 'ia'], ['Échéance', '31/12/2026', 'ia']]);
  assert.equal(A.lireDepots('LB2').emplacements.find((e) => e.id === t.id).documents[0].lecture, 'fait');

  const assureur = p.libre.lignes[0].id;
  assert.equal(L.deciderLigneLibre('LB2', 'a', assureur, { action: 'valeur', valeur: 'AXA France IARD' }).ok, true);
  await L.lireLibre('LB2', 'a', { uploadDir, lire: reponse([{ libelle: 'Assureur', valeur: 'Axa' }, { libelle: 'Franchise', valeur: '500 €' }]) });
  p = L.lireAutres('LB2').pieces[0];
  assert.deepEqual(p.libre.lignes.map((l) => [l.libelle, l.valeur]), [['Assureur', 'AXA France IARD'], ['Franchise', '500 €']]);
});

test('une lecture ratée se dit, sans perdre le tableau', async () => {
  dossier('LB3', [{ id: 'a', nom: 'x.pdf' }]);
  await L.lireLibre('LB3', 'a', { uploadDir, lire: async () => 'pas de json' });
  assert.equal(L.lireAutres('LB3').pieces[0].libre.statut, 'erreur');
});

test("deux sources du même passage ne demandent pas de choix (1er déc. 2026)", async () => {
  dossier('LB4', [{ id: 'b1', nom: 'Bail.pdf' }, { id: 'b2', nom: 'Bail copie.pdf' }]);
  A.rangerPiece('LB4', 'b1', 'bail', null, { lire: false });
  A.rangerPiece('LB4', 'b2', 'avenants', null, { lire: false });
  await A.lirePiece('LB4', 'b1', { uploadDir, lire: async () => JSON.stringify({ criteres: { depot: { valeur: '1 200 €', citation: 'Le dépôt de garantie est de 1 200 euros.' } } }) });
  await A.lirePiece('LB4', 'b2', { uploadDir, lire: async () => JSON.stringify({ criteres: { depot: { valeur: '1200 euros', citation: 'Le dépôt de garantie est de 1 200 euros.' } } }) });
  const l = A.lireAnalyse('LB4').grilles.find((g) => g.id === 'bail').lignes.find((x) => x.id === 'depot');
  assert.equal(l.a_choisir, false);
});

test("un type sans grille : le tableau commun bâti à partir des résumés, la même ligne dans chaque pièce, la source reprise", async () => {
  dossier('LB9', [{ id: 'pc1', nom: 'permis 1.pdf' }, { id: 'pc2', nom: 'permis 2.pdf' }]);
  const t = A.creerType('LB9', 'Permis de construire', null);
  A.rangerPiece('LB9', 'pc1', t.id, null, { lire: false });
  A.rangerPiece('LB9', 'pc2', t.id, null, { lire: false });
  await L.lireLibre('LB9', 'pc1', { uploadDir, lire: reponse([{ libelle: 'Surface créée', valeur: '120 m²', page: 2, citation: 'surface de plancher créée : 120 m²' }]) });
  assert.equal((await L.harmoniserZone('LB9', t.id, { lire: async () => ({ lignes: [] }) })).attente, true, "une pièce pas lue : on attend");
  await L.lireLibre('LB9', 'pc2', { uploadDir, lire: reponse([{ libelle: 'Coût des travaux', valeur: '80 000 €' }]) });
  // La ligne écrite par l'analyste sur le second permis reste.
  L.deciderLigneLibre('LB9', 'pc2', 'nouvelle', { action: 'ajouter', libelle: 'Recours' });
  const id1 = L.lireAutres('LB9').pieces.find((p) => p.id === 'pc1').libre.lignes[0].id;
  let prompt = '';
  const r = await L.harmoniserZone('LB9', t.id, { lire: async (p) => { prompt = p; return { lignes: [
    { libelle: 'Surface de plancher créée', valeurs: [{ piece: 1, valeur: '120 m²', source: id1 }] },
    { libelle: 'Coût des travaux', valeurs: [{ piece: 2, valeur: '80 000 €' }] },
  ] }; } });
  assert.equal(r.ok, true);
  assert.match(prompt, /Pièce 1 : « permis 1\.pdf »/);
  const autres = L.lireAutres('LB9');
  const [p1, p2] = ['pc1', 'pc2'].map((id) => autres.pieces.find((p) => p.id === id).libre.lignes);
  assert.deepEqual(p1.map((l) => [l.libelle, l.valeur]), [['Surface de plancher créée', '120 m²'], ['Coût des travaux', '']]);
  assert.equal(p1[0].page, 2, 'la page de la ligne lue');
  assert.deepEqual(p2.map((l) => l.libelle), ['Surface de plancher créée', 'Coût des travaux', 'Recours']);
  assert.equal(autres.zones.find((z) => z.id === t.id).commun.lignes.length, 2);
});
