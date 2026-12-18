import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireNotesGemini, clientDuTitre, typeDuRendezVous, clientDeTwentyPour, rendezVousOuvert } from './gemini.js';

// Un compte rendu inventé, au format du PDF de Gemini (aperçu du mail, notes complètes, transcription horodatée).
const PDF = `Veuillez évaluer le nouvel onglet "Notes rapides" en répondant à une cette courte
enquête.
Alice TESTARD - Présentation de projets
janv. 8, 2027
alice@exemple.fr Paul Exemple
Deux projets présentés
-- 1 of 9 --
janv. 8, 2027
Alice TESTARD - Présentation de
projets
Invité alice@exemple.fr Paul Exemple
Pièces jointes Alice TESTARD - Présentation de projets
Enregistrements de réunions Transcription Enregistrement
Résumé
Deux projets présentés, intérêt pour Lyon
Les projets
Paul a présenté deux murs de commerce loués à Lyon et à
Annecy. Le premier retient son attention.
Le financement
Un apport de 60 000 euros est prévu.
Décisions
En accord
● Visite à Lyon Il a été décidé de visiter le local de Lyon.
Étapes suivantes
[Paul Exemple] Organiser la visite: avec l'agent de
Lyon.
[Alice TESTARD] Envoyer ses avis d'imposition.
Détails
Projet de Lyon: Un local de 80 m² loué à une boulangerie (00:02:10). Projet
d'Annecy: Une pharmacie, rendement de 6 % (00:12:00).
Nous vous conseillons d'examiner les notes de Gemini pour vérifier qu'elles ne
contiennent pas d'erreur.
-- 3 of 9 --
janv. 8, 2027
Alice TESTARD - Présentation de
projets - Transcription
00:00:00
Paul Exemple: Bonjour Alice, je te présente
deux projets aujourd'hui.
Alice TESTARD: Avec plaisir.
00:01:05
Paul Exemple: Le premier est à Lyon.
Transcription terminée après 00:20:30
Cette transcription modifiable a été générée par ordinateur et peut contenir des
erreurs.`;

test('lireNotesGemini : titre, date, invités, résumé, décisions, étapes, détails, transcription', () => {
  const n = lireNotesGemini(PDF, { fichier: '2027-01-08 14h00 - Alice TESTARD - Présentation de projets - Notes de Gemini.pdf' });
  assert.equal(n.titre, 'Alice TESTARD - Présentation de projets');
  assert.equal(n.client, 'Alice TESTARD');
  assert.equal(n.date, '2027-01-08');
  assert.equal(n.heure, '14:00');
  assert.deepEqual(n.emails, ['alice@exemple.fr']);
  assert.equal(n.accroche, 'Deux projets présentés, intérêt pour Lyon');
  assert.deepEqual(n.resume.map((r) => r.titre), ['Les projets', 'Le financement']);
  assert.match(n.resume[0].texte, /Lyon et à Annecy\. Le premier/);
  assert.equal(n.decisions.length, 1);
  assert.deepEqual(n.etapes, [
    { qui: 'Paul Exemple', texte: "Organiser la visite: avec l'agent de Lyon." },
    { qui: 'Alice TESTARD', texte: "Envoyer ses avis d'imposition." },
  ]);
  assert.deepEqual(n.details.map((d) => d.titre), ['Projet de Lyon', "Projet d'Annecy"]);
  assert.equal(n.repliques.length, 3);
  assert.deepEqual(n.repliques[0], { n: 1, nom: 'Paul Exemple', t: 0, texte: "Bonjour Alice, je te présente deux projets aujourd'hui." });
  assert.equal(n.repliques[2].t, 65);
  assert.equal(n.duree_min, 21);
  assert.equal(typeDuRendezVous(n), 'presentation');
});

test("lireNotesGemini : ce qui n'est pas un compte rendu rend null", () => {
  assert.equal(lireNotesGemini('Bonjour\nCeci est un mail.'), null);
});

test('clientDuTitre et typeDuRendezVous', () => {
  assert.equal(clientDuTitre('Benjamin TEST - Visio avec Klocka'), 'Benjamin TEST');
  assert.equal(clientDuTitre('Visio avec Klocka', ['Paul de Zulueta', 'Marc Essai']), 'Marc Essai');
  assert.equal(typeDuRendezVous({ titre: 'Benjamin TEST - Visio avec Klocka', accroche: 'Profil validé' }), 'decouverte');
});

test('clientDeTwentyPour : adresse invitée, puis nom exact, puis tous les mots', () => {
  const clients = [{ id: 'a', name: { firstName: 'Alice', lastName: 'Testard' }, emails: { primaryEmail: 'autre@x.fr' } }, { id: 'b', name: 'Bob Essai', mail: 'bob@x.fr' }];
  assert.equal(clientDeTwentyPour({ client: 'Quelqu’un', emails: ['bob@x.fr'] }, clients).id, 'b');
  assert.equal(clientDeTwentyPour({ client: 'Alice TESTARD', emails: [] }, clients).id, 'a');
  assert.equal(clientDeTwentyPour({ client: 'Inconnu Total', emails: [] }, clients), null);
});

test('rendezVousOuvert : les notes et la transcription avec la seconde', () => {
  const r = rendezVousOuvert({ id: 's1', debut: '2027-01-08T13:00:00.000Z', fin: '2027-01-08T13:20:00.000Z', type: 'presentation', client_nom: 'Alice', par: 'paul.e@klocka.immo',
    notes: { accroche: 'Deux projets', resume: [{ titre: 'Les projets', texte: 'Lyon' }], decisions: ['Visite'], etapes: [], details: [] },
    repliques: [{ n: 1, qui: 'paul', nom: 'Paul Exemple', texte: 'Bonjour', s: 0 }, { n: 2, qui: 'client', texte: 'Salut', t: '2027-01-08T13:01:05.000Z' }] });
  assert.equal(r.duree_min, 20);
  assert.equal(r.sorte, 'Présentation');
  assert.equal(r.repliques[1].nom, 'Alice');
  assert.equal(r.repliques[1].s, 65);
  assert.deepEqual(r.decisions, ['Visite']);
});

test('heureDeParis : 10:30 à Paris en hiver = 09:30 UTC, en été = 08:30 UTC', async () => {
  const { heureDeParis } = await import('./gemini.js');
  assert.equal(heureDeParis('2026-12-16', '10:30').toISOString(), '2026-12-16T09:30:00.000Z');
  assert.equal(heureDeParis('2026-07-01', '10:30').toISOString(), '2026-07-01T08:30:00.000Z');
});

test('listeDuDrive et importerDuDrive : un dossier déplié, les comptes rendus seuls, un fichier importé une fois', async () => {
  const { listeDuDrive, importerDuDrive, estCompteRendu } = await import('./gemini.js');
  const DOC = 'application/vnd.google-apps.document';
  assert.equal(estCompteRendu({ nom: 'Visio - Notes de Gemini', mime: DOC }, { dans_dossier: true }), true);
  assert.equal(estCompteRendu({ nom: 'Visio.mp4', mime: 'video/mp4' }), false);
  assert.equal(estCompteRendu({ nom: 'Devis', mime: 'application/pdf' }, { dans_dossier: true }), false);
  const id = `essai-drive-${Date.now()}`;
  let telecharges = 0;
  const G = {
    contenuDossier: async () => ({ fichiers: [{ drive_id: id, nom: 'Alice TESTARD - Présentation de projets - Notes de Gemini', mime: DOC }, { drive_id: 'v', nom: 'Alice.mp4', mime: 'video/mp4' }] }),
    telechargerFichier: async () => { telecharges += 1; return { nom: '2027-01-09 09h00 - Zoé ESSAIDRIVE - Visio avec Klocka - Notes de Gemini.txt', buffer: Buffer.from(`Zoé ESSAIDRIVE - Visio avec Klocka\njanv. 9, 2027\nInvité zoe@exemple.fr\nRésumé\nProfil validé\nDécisions\n● Mandat simple Il a été décidé de signer.\nZoé ESSAIDRIVE - Visio avec Klocka - Transcription\n00:00:00\nPaul Exemple: Bonjour.\nZoé ESSAIDRIVE: Bonjour.\nTranscription terminée après 00:10:00`) }; },
  };
  const l = await listeDuDrive(null, [{ drive_id: 'dossier', mime: 'application/vnd.google-apps.folder' }], { G, compte: 'moi' });
  assert.deepEqual(l.fichiers.map((f) => [f.drive_id, f.deja]), [[id, false]]);
  const r = await importerDuDrive(null, { drive_id: id }, { G, compte: 'moi', clients: [] });
  assert.equal(r.ok, true);
  assert.equal(r.seance.client, 'Zoé ESSAIDRIVE');
  // Hors de la liste des rendez-vous de l'équipe (un essai), gardé en base.
  const { Records } = await import('../db.js');
  Records.update('SeanceVisio', r.seance.id, { essai: true });
  const r2 = await importerDuDrive(null, { drive_id: id }, { G, compte: 'moi', clients: [] });
  assert.equal(r2.deja, true);
  assert.equal(telecharges, 1);
  assert.equal((await listeDuDrive(null, [{ drive_id: 'dossier', mime: 'application/vnd.google-apps.folder' }], { G, compte: 'moi' })).fichiers[0].deja, true);
});

// 18 déc. 2026, Jules : « plein de clients pas remplis complètement » : 39 rendez-vous reliés sur 300.
test('nomsCandidats et clientDeTwentyPour : le titre découpé, les invités, ceux qui parlent ; jamais l’équipe', async () => {
  const { nomsCandidats } = await import('./gemini.js');
  const equipe = ['Paul Zulueta', 'Jules Barthomeuf'];
  const clients = [{ id: 'c1', name: 'Christophe LEPAS' }, { id: 'c2', name: { firstName: 'Marie', lastName: 'Dubreuil' } }, { id: 'c3', name: 'Paul Martin' }];
  assert.deepEqual(nomsCandidats({ titre: 'Christophe Lepas et Paul Zulueta' }, equipe), ['Christophe Lepas']);
  assert.equal(clientDeTwentyPour({ titre: 'Christophe Lepas et Paul Zulueta' }, clients, { equipe }).id, 'c1');
  assert.equal(clientDeTwentyPour({ titre: 'Présentation projets', repliques: [{ nom: 'Paul Zulueta' }, { nom: 'Marie DUBREUIL' }] }, clients, { equipe }).id, 'c2', 'par celle qui parle');
  assert.equal(clientDeTwentyPour({ titre: 'Dubreuil x Klocka' }, clients, { equipe }).id, 'c2', 'le nom de famille seul suffit s’il est long');
  assert.equal(clientDeTwentyPour({ titre: 'Point', emails: ['paul.z@klocka.immo'] }, [{ id: 'x', name: 'Y', personnes: 'paul.z@klocka.immo' }], { equipe }), null, 'une adresse de l’équipe ne relie rien');
});
