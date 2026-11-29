// Le Suivi de l'extension : semaines, rétention, acceptation, régénération, heures gagnées.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-adoption-'));
const A = await import('./extension-adoption.js');
const { Records } = await import('./db.js');

test('les semaines et la rétention : une cohorte par première semaine, la suite seulement quand elle est passée', () => {
  assert.equal(A.lundiDe('2026-11-29T10:00:00Z'), '2026-11-23', 'un dimanche appartient à la semaine du lundi d’avant');
  const ev = [
    { par: 'paul', le: '2026-11-02T10:00:00Z' }, { par: 'paul', le: '2026-11-10T10:00:00Z' }, { par: 'paul', le: '2026-11-24T10:00:00Z' },
    { par: 'nora', le: '2026-11-03T10:00:00Z' },
    { par: 'maxime', le: '2026-11-24T09:00:00Z' },
  ];
  const maintenant = new Date('2026-11-29T12:00:00Z');
  const r = A.retention(ev, { maintenant });
  assert.deepEqual(r[0], { semaine: '2026-11-02', personnes: 2, s1: 50, s2: 0, s3: 50 });
  assert.deepEqual(r[1], { semaine: '2026-11-23', personnes: 1, s1: null, s2: null, s3: null });
  const s = A.actifsParSemaine(ev, { semaines: 2, equipe: 4, maintenant });
  assert.deepEqual(s.map((x) => [x.semaine, x.actifs, x.taux]), [['2026-11-16', 0, 0], ['2026-11-23', 2, 50]]);
});

test('la qualité : envoyé presque tel quel au-dessus de 80 % gardé ; les régénérations par brouillon', () => {
  assert.equal(A.partGardee('Bonjour Paul, as-tu des nouvelles du dossier ?', 'Bonjour Paul, as-tu des nouvelles du dossier ?'), 1);
  assert.ok(A.partGardee('Bonjour Paul, as-tu des nouvelles du dossier MACSF ?', 'Salut, du neuf ?') < 0.3);
  const a = A.acceptation([
    { initial: 'Bonjour Paul, as-tu des nouvelles du dossier ?', texte: 'Bonjour Paul, as-tu des nouvelles du dossier stp ?' },
    { initial: 'Bonjour Paul, as-tu des nouvelles du dossier MACSF à Lorient ?', texte: 'Salut, du neuf ?' },
    { initial: null, texte: 'écrit à la main' },
  ]);
  assert.deepEqual([a.envoyes, a.acceptes, a.taux], [2, 1, 50]);
  const g = A.regeneration({ demandes: [{ brouillon_pose: true }, { regeneration: true, brouillon_pose: true }, { regeneration: true, brouillon_pose: true }, {}], reponses: 1 });
  assert.deepEqual(g, { brouillons: 2, regenerations: 2, par_brouillon: 1 });
});

test('l’impact et le tout : heures gagnées d’après les temps saisis ; la pénétration reste à brancher', async () => {
  assert.equal(A.heuresGagnees(30, { sans_min: 6, avec_min: 2 }), 2);
  assert.equal(A.heuresGagnees(30, { sans_min: null, avec_min: 2 }), null);
  assert.equal(A.poserTempsMail({ email: 'jules@klocka.immo' }, { sans_min: 'abc' }).ok, false);
  assert.equal(A.poserTempsMail({ email: 'jules@klocka.immo' }, { sans_min: 6, avec_min: 2 }).ok, true);
  const maintenant = new Date('2026-11-29T12:00:00Z');
  Records.create('MessageEnvoye', { par: 'paul.z@klocka.immo', canal: 'mail', source: 'extension', initial: 'Bonjour Marc, merci pour la visio.', texte: 'Bonjour Marc, merci pour la visio.', le: '2026-11-27T10:00:00Z' });
  Records.create('CoutIA', { operation: "assistant de l'extension", par: 'nora.l@klocka.immo', le: '2026-11-26T10:00:00Z' });
  A.noterDemande({ email: 'Paul.Z@klocka.immo' }, { canal: 'mail', regeneration: true }, { maintenant });
  const r = await A.suivi({ jours: 30, maintenant });
  assert.equal(r.adoption.actifs_semaine, 2);
  assert.equal(r.adoption.penetration.avec_extension, 1);
  assert.equal(r.adoption.penetration.taux, null);
  assert.equal(r.qualite.acceptation.taux, 100);
  assert.equal(r.qualite.regeneration.regenerations, 1);
  assert.equal(r.impact.temps.sans_min, 6);
  assert.equal(r.impact.mails_par_semaine, 0.2, 'un mail en trente jours');
  assert.equal(r.impact.minutes_semaine, 1);
});
