// La visite virtuelle d'un projet (28 déc. 2026) : photos, « Lancer », demande lue par la veille, fichiers refusés hors
// du dossier, visite.json vérifiée, visite posée seulement complète.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-visite-3d-'));
const { Records } = await import('./db.js');
const V = await import('./visite-3d.js');

const VISITE = {
  depart: 'salle', niveaux: [{ nom: 'Rez-de-chaussée' }],
  pieces: [{ id: 'salle', nom: 'Salle', niveau: 0, x: 1, y: 2, sol: 0 }, { id: 'cuisine', nom: 'Cuisine', niveau: 0, x: 5, y: 2, sol: 0 }],
  liens: [['salle', 'cuisine']], photos: [{ src: 'r/salle.jpg', legende: 'La salle' }],
};

test('des photos, puis « Lancer » : la demande attend la veille', () => {
  const p = Records.create('Project', { titre: 'Essai visite' });
  assert.equal(V.lancerVisite(p.id, null).ok, false);
  assert.equal(V.ajouterPhotos(p.id, [{ url: '/uploads/a.pdf', nom: 'a.pdf', mime: 'application/pdf' }]).ok, false);
  assert.equal(V.ajouterPhotos(p.id, [{ url: '/uploads/a.jpg', nom: 'a.jpg', mime: 'image/jpeg' }], { email: 'x@klocka.immo' }).photos, 1);
  assert.equal(V.lancerVisite(p.id, { email: 'x@klocka.immo' }, '  la cave manque  ').demande.note, 'la cave manque');
  const d = V.demandesEnAttente().find((x) => x.projet_id === p.id);
  assert.equal(d.photos.length, 1);
  assert.equal(V.retirerPhoto(p.id, '/uploads/a.jpg').photos, 0);
});

test('les fichiers d\'une visite restent dans son dossier', () => {
  assert.equal(V.cheminVisiteValide('p/salle.jpg'), 'p/salle.jpg');
  assert.equal(V.cheminVisiteValide('visite.json'), 'visite.json');
  assert.equal(V.cheminVisiteValide('../secret.json'), null);
  assert.equal(V.cheminVisiteValide('p/../../x.jpg'), null);
  assert.equal(V.cheminVisiteValide('x/salle.jpg'), null);
  assert.equal(V.versionValide('../x'), null);
});

test('visite.json : départ, niveaux et liens vérifiés, fichiers attendus listés', () => {
  assert.equal(V.visiteValide({ ...VISITE, depart: 'grenier' }).ok, false);
  assert.equal(V.visiteValide({ ...VISITE, liens: [['salle', 'cave']] }).ok, false);
  assert.equal(V.visiteValide({ ...VISITE, pieces: [{ ...VISITE.pieces[0], niveau: 3 }] }).ok, false);
  const r = V.visiteValide(VISITE);
  assert.ok(r.ok);
  assert.deepEqual(r.fichiers.sort(), ['p/cuisine-s.jpg', 'p/cuisine.jpg', 'p/salle-s.jpg', 'p/salle.jpg', 'r/salle.jpg']);
});

test('la visite se pose complète, la demande passe à fait', () => {
  const p = Records.create('Project', { titre: 'Essai pose' });
  V.ajouterPhotos(p.id, [{ url: '/uploads/b.jpg', nom: 'b.jpg', mime: 'image/jpeg' }]);
  V.lancerVisite(p.id, null);
  const img = Buffer.from([0xff, 0xd8, 0xff]);
  for (const f of ['p/salle.jpg', 'p/salle-s.jpg', 'p/cuisine.jpg']) assert.ok(V.ecrireFichier(p.id, 'v20261228', f, img).ok);
  const manque = V.poserVisite(p.id, 'v20261228', VISITE);
  assert.equal(manque.ok, false);
  assert.match(manque.error, /Fichiers manquants/);
  for (const f of ['p/cuisine-s.jpg', 'r/salle.jpg']) V.ecrireFichier(p.id, 'v20261228', f, img);
  const r = V.poserVisite(p.id, 'v20261228', VISITE);
  assert.ok(r.ok);
  assert.match(r.visite.dossier, /^\/uploads\/visites\/.+\/v20261228\/$/);
  assert.equal(Records.get('Project', p.id).visite_3d.demande.statut, 'fait');
  assert.equal(V.demandesEnAttente().some((x) => x.projet_id === p.id), false);
  assert.ok(V.retirerVisite(p.id).ok);
  assert.ok(Records.get('Project', p.id).visite_3d.visite_retiree);
});

test('le temps estimé : la médiane, arrondie à la minute', () => {
  assert.equal(V.medianeAttente([]), 45 * 60);
  assert.equal(V.medianeAttente([600, 1800, 1200]), 1200);
});

test('le chat : un message demande une modification, Klock la pose ou répond', () => {
  const p = Records.create('Project', { titre: 'Essai chat' });
  assert.equal(V.envoyerMessage(p.id, null, 'renomme la salle').ok, false); // pas encore de visite
  V.ajouterPhotos(p.id, [{ url: '/uploads/c.jpg', nom: 'c.jpg', mime: 'image/jpeg' }]);
  V.lancerVisite(p.id, null);
  const img = Buffer.from([0xff, 0xd8, 0xff]);
  for (const f of ['p/salle.jpg', 'p/salle-s.jpg', 'p/cuisine.jpg', 'p/cuisine-s.jpg', 'r/salle.jpg']) V.ecrireFichier(p.id, 'v1-essai', f, img);
  assert.ok(V.poserVisite(p.id, 'v1-essai', VISITE).ok);
  assert.equal(V.etatVisite(Records.get('Project', p.id)).fil.length, 0); // la création n'écrit rien dans le fil
  assert.equal(V.envoyerMessage(p.id, { email: 'x@klocka.immo' }, '   ').ok, false);
  assert.equal(V.envoyerMessage(p.id, { email: 'x@klocka.immo' }, 'Mets du parquet clair dans la salle').demande.type, 'modification');
  const d = V.envoyerMessage(p.id, { email: 'x@klocka.immo' }, 'et des murs blancs dans la cuisine').demande;
  assert.equal(d.note, 'Mets du parquet clair dans la salle\net des murs blancs dans la cuisine');
  const vue = V.demandesEnAttente().find((x) => x.projet_id === p.id);
  assert.equal(vue.type, 'modification');
  assert.equal(vue.fil.length, 2);
  assert.ok(V.cheminFichierVisite(p.id, 'p/salle.jpg'));
  assert.equal(V.cheminFichierVisite(p.id, '../x.jpg'), null);
  // Klock répond sans reposer : la demande n'attend plus.
  assert.ok(V.repondreVisite(p.id, 'Chêne ou pin ?').ok);
  assert.equal(Records.get('Project', p.id).visite_3d.demande.statut, 'repondu');
  // Puis une modification posée avec sa réponse.
  V.envoyerMessage(p.id, null, 'Chêne, pose à l\'anglaise');
  for (const f of ['p/salle.jpg', 'p/salle-s.jpg', 'p/cuisine.jpg', 'p/cuisine-s.jpg', 'r/salle.jpg']) V.ecrireFichier(p.id, 'v2-essai', f, img);
  assert.ok(V.poserVisite(p.id, 'v2-essai', VISITE, 'Parquet en chêne posé.').ok);
  const fil = V.etatVisite(Records.get('Project', p.id)).fil;
  assert.deepEqual(fil.map((m) => m.de), ['equipe', 'equipe', 'klock', 'equipe', 'klock']);
  assert.equal(fil.at(-1).texte, 'Parquet en chêne posé.');
});
