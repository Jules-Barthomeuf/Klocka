// L'immeuble 3D de la Copropriété (29 déc. 2026) : ses photos à lui, « Lancer », la description vérifiée avant d'être posée.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-copro-3d-'));
const { Records } = await import('./db.js');
const C = await import('./copro-3d.js');

const vue = { a: 0, b: 0.2, r: 30, c: [5, 3, 5] };
const COPRO = {
  lot: { tantiemes: 100, total: 1000 },
  immeuble: { y0: 0, y1: 8, profondeur: 12, egout: 12, faitage: 15, facade: 0xe4dfd2, fenetres: [{ y0: 1, y1: 2, z0: 4, z1: 6 }], vue, zones: [{ id: 'toit', nom: 'Toiture', boites: [[0, 12, 0, 8, 12, 15]], vue }] },
  assemblees: [{ date: '2025-06-19', resolutions: [{ n: 6, titre: 'Toiture', issue: 'vote', montant: 1000, zone: 'toit' }] }],
};

test('ses photos sont séparées de celles de la visite', () => {
  const p = Records.create('Project', { titre: 'Essai', visite_3d: { photos: [{ url: '/uploads/v.jpg' }] } });
  assert.equal(C.lancer(p.id, null).ok, false);
  assert.equal(C.ajouterPhotos(p.id, [{ url: '/uploads/a.pdf', nom: 'a', mime: 'application/pdf' }]).ok, false);
  assert.equal(C.ajouterPhotos(p.id, [{ url: '/uploads/a.jpg', nom: 'a', mime: 'image/jpeg' }]).photos, 1);
  assert.equal(Records.get('Project', p.id).visite_3d.photos.length, 1);
  assert.equal(C.lancer(p.id, { email: 'x@klocka.immo' }, ' toit plat ').demande.note, 'toit plat');
  assert.equal(C.lancer(p.id, null).ok, false); // déjà lancé
  assert.deepEqual(C.demandesEnAttente().find((d) => d.projet_id === p.id).assemblees, []);
  assert.equal(C.retirerPhoto(p.id, '/uploads/rien.jpg').ok, false);
  assert.equal(C.ajouterPhotos('inconnu', [{ url: '/uploads/a.jpg', nom: 'a', mime: 'image/jpeg' }]).statut, 404);
});

test('une description fausse est refusée', () => {
  assert.ok(C.coproValide(COPRO).ok);
  assert.ok(C.coproValide({ immeuble: COPRO.immeuble }).ok); // sans PV, l'immeuble seul
  const avec = (o) => C.coproValide({ ...COPRO, immeuble: { ...COPRO.immeuble, ...o } }).ok;
  assert.equal(avec({ egout: 900 }), false);
  assert.equal(avec({ zones: [] }), false); // la résolution vise une zone inconnue
  assert.equal(avec({ maquettes: { dossier: 'https://ailleurs.fr/' } }), false);
  assert.ok(C.coproValide({ ...COPRO, lot: null }).ok); // sans quote-part lue : les résolutions restent, sans coût pour le lot
  assert.equal(C.coproValide({ ...COPRO, lot: { tantiemes: 2000, total: 1000 } }).ok, false);
});

test('posé, puis retiré : la demande est faite, l\'ancien est gardé', () => {
  const p = Records.create('Project', { titre: 'Essai pose' });
  C.ajouterPhotos(p.id, [{ url: '/uploads/a.jpg', nom: 'a', mime: 'image/jpeg' }]);
  C.lancer(p.id, null);
  assert.ok(C.poser(p.id, COPRO).ok);
  let v = Records.get('Project', p.id).copro_3d;
  assert.equal(v.demande.statut, 'fait');
  assert.equal(v.photos.length, 1);
  assert.ok(C.etat({ copro_3d: v }).fait);
  C.retirer(p.id);
  v = Records.get('Project', p.id).copro_3d;
  assert.equal(v.immeuble, undefined);
  assert.equal(v.avant.immeuble.egout, 12);
});

test('une scène écrite par Claude : vérifiée, rangée à part, les étapes suivies', () => {
  const html = '<!doctype html><html><head></head><body><script type="module">import { monter } from "/scene-3d/kit.js";</script></body></html>';
  const S = { lot: COPRO.lot, assemblees: COPRO.assemblees, scene: { html, fichiers: { 'facade.jpg': Buffer.from('jpg').toString('base64') }, zones: [{ id: 'toit', nom: 'Toiture' }] } };
  assert.ok(C.coproValide(S).ok);
  assert.equal(C.coproValide({ ...S, scene: { ...S.scene, html: '<p>rien</p>' } }).ok, false);
  assert.equal(C.coproValide({ ...S, scene: { ...S.scene, html: '<!doctype html><p>sans kit</p>' } }).ok, false);
  assert.equal(C.coproValide({ ...S, scene: { ...S.scene, fichiers: { '../x.jpg': '' } } }).ok, false);
  assert.equal(C.coproValide({ ...S, scene: { ...S.scene, zones: [] } }).ok, false); // la résolution vise une zone inconnue
  const p = Records.create('Project', { titre: 'Essai scène' });
  C.ajouterPhotos(p.id, [{ url: '/uploads/a.jpg', nom: 'a', mime: 'image/jpeg' }]);
  assert.equal(C.etape(p.id, 'Photos lues').ok, false); // rien de lancé
  C.lancer(p.id, null);
  assert.ok(C.etape(p.id, '  Photos   lues ').ok);
  assert.equal(Records.get('Project', p.id).copro_3d.demande.etapes[0].texte, 'Photos lues');
  assert.ok(C.poser(p.id, S).ok);
  const v = Records.get('Project', p.id).copro_3d;
  assert.match(v.scene.url, /^\/scene-3d\/s\/[a-z0-9-]+-[0-9a-f]{24}\/index\.html$/);
  const dossier = path.join(C.DOSSIER_SCENES, v.scene.url.split('/')[3]);
  assert.match(fs.readFileSync(path.join(dossier, 'index.html'), 'utf8'), /type="importmap"/);
  assert.equal(fs.readFileSync(path.join(dossier, 'facade.jpg'), 'utf8'), 'jpg');
  assert.ok(C.etat({ copro_3d: v }).fait);
  C.retirer(p.id);
  assert.equal(Records.get('Project', p.id).copro_3d.avant.scene.url, v.scene.url);
});
