import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-visites-'));
const V = await import('./visites-clients.js');
const R = await import('./resume-client.js');
const { Records } = await import('./db.js');

const client = { email: 'Client@exemple.fr', full_name: 'Claire Client', role: 'user' };

test("seuls les clients sont suivis, jamais l'équipe ni un mandataire", () => {
  assert.equal(V.estClientSuivi(client), true);
  assert.equal(V.estClientSuivi({ ...client, role: 'admin' }), false);
  assert.equal(V.estClientSuivi({ ...client, role: 'mandataire' }), false);
  assert.equal(V.noterPage({ ...client, role: 'admin' }, { visite: 'a1', page: '/Dashboard' }), null);
});

test('les pages se notent dans l\'ordre, sans doublon, avec leur nom lisible', () => {
  V.noterPage(client, { visite: 'v1', page: '/Dashboard' });
  V.noterPage(client, { visite: 'v1', page: '/Dashboard?x=1' });
  const v = V.noterPage(client, { visite: 'v1', page: '/Simulateur?projet=3' });
  assert.deepEqual(v.pages.map((p) => p.page), ['Dashboard', 'Simulateur']);
  assert.equal(v.par, 'client@exemple.fr');
});

test("une visite d'un autre client ne s'écrit pas", () => {
  assert.equal(V.noterPage({ ...client, email: 'autre@exemple.fr' }, { visite: 'v1', page: '/MesProjets' }), null);
  assert.equal(V.deposerEcran({ ...client, email: 'autre@exemple.fr' }, 'v1', Buffer.from('[]')).ok, false);
});

test("l'écran se dépose par morceaux (gzip ou JSON) et se relit dans l'ordre", () => {
  const a = [{ type: 4, timestamp: 1 }, { type: 2, timestamp: 2 }];
  const b = [{ type: 3, timestamp: 3 }];
  assert.equal(V.deposerEcran(client, 'v1', zlib.gzipSync(Buffer.from(JSON.stringify(a))), { evenements: 2 }).ok, true);
  assert.equal(V.deposerEcran(client, 'v1', Buffer.from(JSON.stringify(b)), { evenements: 1 }).ok, true);
  assert.equal(V.deposerEcran(client, 'v1', Buffer.from('pas du json')).ok, false);
  const v = V.visites({ par: client.email })[0];
  assert.equal(v.segments, 2);
  assert.equal(v.ecran, true);
  assert.deepEqual(V.lireEcran(v.id).map((e) => e.timestamp), [1, 2, 3]);
});

test('le pouls compte le temps actif sur la page ouverte', () => {
  V._viderPouls();
  V.pouls(client, { visite: 'v1', actif: true });
  const vrai = Date.now;
  Date.now = () => vrai() + 15000;
  try { V.pouls(client, { visite: 'v1', actif: true }); } finally { Date.now = vrai; }
  const v = V.visites({ par: client.email })[0];
  assert.ok(v.actif_s >= 14 && v.actif_s <= 16);
  assert.ok(v.pages.at(-1).actif_s >= 14);
});

test('les échanges avec les IA réunissent le simulateur et les présentations', () => {
  Records.create('SessionSimulateur', { session: 's1', par: 'client@exemple.fr', nom: 'Claire Client', ouverte_le: '2026-12-10T09:00:00.000Z', vu_le: '2026-12-10T09:05:00.000Z', messages: [{ le: '2026-12-10T09:01:00.000Z', question: 'Et si le locataire part ?', reponse: 'Le projet tient.' }] });
  Records.create('ConversationClient', { par: 'client@exemple.fr', titre: 'Ma présentation', maj_le: '2026-12-10T10:00:00.000Z', messages: [{ role: 'user', contenu: 'Change le titre' }, { role: 'assistant', contenu: 'Fait.' }] });
  const e = V.echangesIA('client@exemple.fr');
  assert.deepEqual(e.map((x) => x.ou), ['Simulateur', 'Présentation']);
  assert.equal(e[1].reponse, 'Fait.');
  const c = V.clients().find((x) => x.par === 'client@exemple.fr');
  assert.equal(c.questions, 2);
});

test('le dossier du résumé tient dans la limite et porte les questions', () => {
  const a = R.activiteDe('client@exemple.fr');
  const t = R.dossierTexte(a);
  assert.match(t, /Et si le locataire part/);
  assert.match(t, /Dashboard/);
  assert.ok(R.dossierTexte({ ...a, echanges: Array(200).fill(a.echanges[0]) }, 2000).length <= 2000 + 20);
});

test('le résumé est gardé tant que le client ne bouge pas', async () => {
  const r1 = await R.resumer('client@exemple.fr', { admin: 'jules@exemple.fr' });
  assert.equal(r1.ok, true);
  const n = Records.list('ResumeClient').length;
  const r2 = await R.resumer('client@exemple.fr');
  assert.equal(r2.signature, r1.signature);
  assert.equal(Records.list('ResumeClient').length, n);
  assert.equal((await R.resumer('personne@exemple.fr')).ok, false);
});

test('au-delà de 90 jours, la visite et son écran s\'effacent', () => {
  const v = V.visites({ par: client.email })[0];
  const loin = new Date(Date.now() + (V.GARDE_JOURS + 1) * 86400000);
  assert.ok(V.purger({ maintenant: loin }) >= 1);
  assert.equal(V.lireEcran(v.id), null);
});

test("Arrivée d'un client : le titre dit ce qu'il regarde, le lien ouvre son écran dans la Ruche (13 déc. 2026)", () => {
  const titre = (id) => (id === 'p1' ? 'Macsf - Lorient' : null);
  assert.equal(V.titreArrivee('Loïc Grange', '/Projet?id=p1', titre), 'Loïc Grange regarde « Macsf - Lorient »');
  assert.equal(V.titreArrivee('Loïc Grange', '/Projet?id=inconnu', titre), 'Loïc Grange regarde un projet');
  assert.equal(V.titreArrivee('Loïc Grange', '/SimulateurRentabilite?projet=p1', titre), 'Loïc Grange est sur le simulateur');
  assert.equal(V.titreArrivee('Loïc Grange', '/Comparateur', titre), 'Loïc Grange compare ses projets');
  assert.equal(V.titreArrivee('Loïc Grange', '', titre), 'Loïc Grange est sur Klocka');
  assert.ok(!V.titreArrivee('Loïc Grange', '/Projet', titre).includes('undefined'));
  assert.equal(V.lienArrivee('Loic@Exemple.fr'), '/Dashboard?vue=ruche&client=loic%40exemple.fr&ecran=1');
});
