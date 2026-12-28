// Les retouches instantanées du chat de la visite (28 déc. 2026) : phrases simples reconnues sans IA, le reste laissé à
// Klock ; retouche sur place avec l'ancien gardé, « annule ».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { comprendre, trouverPiece } from './visite-3d-ordres.js';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-visite-ordres-'));
const { Records } = await import('./db.js');
const V3 = await import('./visite-3d.js');

const V = {
  titre: 'Restaurant à Nancy', depart: 'salle1', niveaux: [{ nom: 'Rez-de-chaussée' }, { nom: 'Étage' }],
  pieces: [
    { id: 'rue', nom: 'La rue', niveau: 0, x: 0, y: 0, sol: 0 },
    { id: 'salle1', nom: 'Entrée', niveau: 0, x: 1, y: 0, sol: 0 },
    { id: 'salle2', nom: 'Salle du bas', niveau: 0, x: 2, y: 0, sol: 0 },
    { id: 'etage2', nom: 'Salle arrière', niveau: 1, x: 2, y: 0, sol: 3 },
    { id: 'etage1', nom: "Salle de l'étage", niveau: 1, x: 1, y: 0, sol: 3 },
  ],
  liens: [['rue', 'salle1'], ['salle1', 'salle2']],
  surfaces: { total: 50, niveaux: [{ nom: 'Rez-de-chaussée', lignes: [['Salle', 40], ['WC', 10]] }] },
  a_verifier: { intro: '', points: [{ titre: 'Cave', texte: 'Indicative.' }] },
};

test('les pièces se trouvent par leur nom, sans accents ni article', () => {
  assert.equal(trouverPiece(V, 'la salle arriere').id, 'etage2');
  assert.equal(trouverPiece(V, '« Entrée »').id, 'salle1');
  assert.equal(trouverPiece(V, 'rue').id, 'rue');
  assert.deepEqual(trouverPiece(V, 'salle').ambigu.length, 3);
  assert.equal(trouverPiece(V, 'les tables'), null);
});

test('renommer, départ, cacher, remettre : visite.json change, avec une réponse', () => {
  const r = comprendre('Renomme la Salle arrière en Réserve', V);
  assert.equal(r.visite.pieces.find((p) => p.id === 'etage2').nom, 'Réserve');
  assert.match(r.reponse, /s'appelle maintenant « Réserve »/);
  assert.equal(comprendre("L'entrée s'appelle maintenant Comptoir.", V).visite.pieces[1].nom, 'Comptoir');
  assert.equal(comprendre('Commence la visite par la rue', V).visite.depart, 'rue');
  const c = comprendre('Cache l’entrée', V);
  assert.equal(c.visite.pieces[1].cachee, true);
  assert.equal(c.visite.depart, 'rue'); // le départ caché passe à une autre pièce
  assert.equal(comprendre('Remets Entrée', c.visite).visite.pieces[1].cachee, undefined);
  assert.match(comprendre('Description de la salle du bas : 40 couverts', V).visite.pieces[2].sous, /40 couverts/);
  assert.equal(comprendre('Titre : Brasserie de la gare', V).visite.titre, 'Brasserie de la gare');
});

test('surfaces et « à vérifier »', () => {
  const s = comprendre('La surface du WC est de 12,5 m²', V);
  assert.equal(s.visite.surfaces.niveaux[0].lignes[1][1], 12.5);
  assert.equal(s.visite.surfaces.total, 52.5);
  const a = comprendre('Ajoute à vérifier : Extraction, le conduit passe-t-il en toiture ?', V);
  assert.deepEqual(a.visite.a_verifier.points.at(-1), { titre: 'Extraction', texte: 'Le conduit passe-t-il en toiture ?' });
  assert.equal(comprendre('Retire Cave de à vérifier', V).visite.a_verifier.points.length, 0);
});

test('ce qui n\'est pas simple part à Klock ; une pièce ambiguë fait poser la question', () => {
  assert.equal(comprendre('Mets un parquet plus clair dans la salle', V), null);
  assert.equal(comprendre('Retire les tables de la terrasse', V), null);
  assert.match(comprendre('Cache la salle', V).reponse, /Quelle pièce/);
  assert.equal(comprendre('Annule', V).annuler, true);
});

test('une retouche du chat se fait sur place, l\'ancien est gardé, « annule » le remet', () => {
  const p = Records.create('Project', { titre: 'Essai retouche' });
  const VIS = { depart: 'salle', niveaux: [{ nom: 'RDC' }], pieces: [{ id: 'salle', nom: 'Salle', niveau: 0, x: 0, y: 0, sol: 0 }] };
  V3.ajouterPhotos(p.id, [{ url: '/uploads/d.jpg', nom: 'd.jpg', mime: 'image/jpeg' }]);
  V3.lancerVisite(p.id, null);
  const img = Buffer.from([0xff, 0xd8, 0xff]);
  for (const f of ['p/salle.jpg', 'p/salle-s.jpg']) V3.ecrireFichier(p.id, 'v-retouche', f, img);
  assert.ok(V3.poserVisite(p.id, 'v-retouche', VIS).ok);
  const r = V3.envoyerMessage(p.id, { email: 'x@klocka.immo' }, 'Renomme Salle en Comptoir');
  assert.equal(r.instant, true);
  assert.equal(V3.lireVisiteEnPlace(p.id).pieces[0].nom, 'Comptoir');
  const e = Records.get('Project', p.id).visite_3d;
  assert.ok(e.visite.modifie_le);
  assert.notEqual(e.demande.statut, 'en_attente'); // rien pour le Mac
  assert.equal(e.fil.at(-1).de, 'klock');
  V3.envoyerMessage(p.id, null, 'annule');
  assert.equal(V3.lireVisiteEnPlace(p.id).pieces[0].nom, 'Salle');
  // Une demande d'image part au Mac, qui ne renvoie que la pièce changée.
  assert.equal(V3.envoyerMessage(p.id, null, 'Mets un parquet clair').demande.type, 'modification');
  assert.ok(V3.retoucherFichier(p.id, 'p/salle.jpg', Buffer.from([0xff, 0xd8, 0xff, 0x01])).ok);
  assert.equal(V3.retoucherFichier(p.id, 'visite.json', img).ok, false);
  const f = V3.finirRetouche(p.id, { fichiers: ['p/salle.jpg'], reponse: 'Parquet clair posé.' });
  assert.ok(f.ok);
  assert.ok(V3.lireVisiteEnPlace(p.id).retouches['p/salle.jpg']);
  assert.equal(Records.get('Project', p.id).visite_3d.demande.statut, 'fait');
  assert.equal(Records.get('Project', p.id).visite_3d.fil.at(-1).texte, 'Parquet clair posé.');
});
