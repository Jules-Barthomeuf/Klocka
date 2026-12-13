// Un transcript importé depuis Twenty CRM : le découpage en répliques, le client relié à sa ligne, la préparation du live.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-visio-import-'));
const I = await import('./import.js');
const S = await import('./seance.js');
const { Records } = await import('../db.js');

const PAUL = { email: 'paul.z@klocka.immo', full_name: 'Paul de Zulueta', role: 'admin' };

test('« Nom : texte », avec ou sans horodatage : le client par son nom, le reste à l\'équipe', () => {
  const r = I.lireTranscript([
    '[00:00:03] Paul de Zulueta : Bonjour Thomas, on définit votre stratégie.',
    '[00:00:09] Thomas Garnier : Bonjour. Je veux du revenu,',
    'surtout pas de restauration.',
    '[00:00:20] Paul de Zulueta : Très bien. Il m\'a dit : rien sous 6 %.',
    '[00:00:31] Thomas Garnier : Exactement.',
  ].join('\n'), { client: 'Thomas Garnier' });
  assert.deepEqual(r.map((x) => x.qui), ['paul', 'client', 'paul', 'client']);
  assert.equal(r[1].texte, 'Bonjour. Je veux du revenu, surtout pas de restauration.');
  assert.match(r[2].texte, /Il m'a dit : rien sous 6 %/);
});

test('le format de Meet (nom seul, heure, texte) et les sous-titres .vtt', () => {
  const meet = I.lireTranscript('Paul de Zulueta\n00:00:01\nBonjour.\nMme Roux\n00:00:04\nBonjour Paul.\nPaul de Zulueta\n00:00:08\nVotre budget ?\nMme Roux\n00:00:10\n500 000 euros.', { client: 'Anne Roux' });
  assert.deepEqual(meet.map((x) => [x.qui, x.texte]), [['paul', 'Bonjour.'], ['client', 'Bonjour Paul.'], ['paul', 'Votre budget ?'], ['client', '500 000 euros.']]);
  const vtt = I.lireTranscript('WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Paul>Bonjour.</v>\n\n2\n00:00:03.500 --> 00:00:06.000\n<v Interlocuteur 2>Bonjour, je vous écoute.</v>\n\n3\n00:00:07.000 --> 00:00:09.000\n<v Paul>Votre projet ?</v>\n\n4\n00:00:09.500 --> 00:00:12.000\n<v Interlocuteur 2>Des murs.</v>');
  assert.deepEqual(vtt.map((x) => x.qui), ['paul', 'client', 'paul', 'client']);
});

test('sans aucun nom : des paragraphes sans locuteur ; sans nom connu, celui qui ouvre est le conseiller', () => {
  const brut = I.lireTranscript('Bonjour, on fait le point. Le client veut des murs à Lyon. Budget de 600 000 euros. '.repeat(20));
  assert.ok(brut.length >= 2 && brut.every((x) => x.qui === 'salle'));
  const anonymes = I.lireTranscript('Speaker 1: Bonjour.\nSpeaker 2: Bonjour.\nSpeaker 1: Votre budget ?\nSpeaker 2: 400 k.');
  assert.deepEqual(anonymes.map((x) => x.qui), ['paul', 'client', 'paul', 'client']);
});

test('l\'import : le client de Twenty relié (sans nouvelle ligne au OK), la fiche préparée comme après le live', async () => {
  const lire = async (_objet, id) => ({ id, name: { firstName: 'Thomas', lastName: 'Garnier' } });
  const contenu = 'Paul : Bonjour Thomas, parlons de votre stratégie.\nThomas Garnier : Je veux du revenu, 650 000 euros frais compris.\nPaul : Et vos craintes ?\nThomas Garnier : Que le locataire parte.';
  const court = await I.importer(PAUL, { contenu: 'Paul : oui', twenty_id: 'tw-1' }, { lire });
  assert.equal(court.ok, false);
  const r = await I.importer(PAUL, { contenu, twenty_id: 'tw-1' }, { lire, lireModele: async () => ({ reponses: [{ code: 'K1', valeur: 'Le départ du locataire', citation: 'Que le locataire parte', confiance: 'haute' }], fiche: [{ cle: 'budget_max', valeur: '650000', confiance: 'haute' }], resume: 'Thomas veut du revenu.' }) });
  assert.equal(r.ok, true);
  assert.equal(r.repliques, 4);
  assert.equal(r.seance.etat, 'preparation');
  const d = Records.get('DemandeClient', r.client.id);
  assert.equal(d.twenty_id, 'tw-1');
  assert.equal(d.monday_id, 'tw-1');
  let s;
  for (let i = 0; i < 50; i += 1) { s = Records.get('SeanceVisio', r.seance.id); if (s.etat !== 'preparation') break; await new Promise((ok) => setTimeout(ok, 10)); }
  assert.equal(s.etat, 'a_valider');
  assert.equal(s.resume, 'Thomas veut du revenu.');
  assert.equal(s.importe, true);
  assert.equal(s.repliques.length, 4);
  // Un second import pour le même client de Twenty reprend sa fiche.
  const r2 = await I.importer(PAUL, { contenu, twenty_id: 'tw-1' }, { lire, lireModele: async () => ({ reponses: [], fiche: [], resume: 'x' }) });
  assert.equal(r2.client.id, r.client.id);
  // Le OK, comme le live, sans mail ni relance : la transcription complète reste avec l'appel.
  const v = await S.valider(s, PAUL, { actions: { twenty: false, mail: null, relance: null }, monday: null });
  assert.equal(v.ok, true);
  assert.match(Records.get('AppelClient', v.appel.id).transcription, /Thomas Garnier : Que le locataire parte/);
  assert.equal(v.recu.some((l) => l.cle === 'mail' || l.cle === 'relance'), false);
});
