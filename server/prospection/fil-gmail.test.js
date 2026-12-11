// Le fil d'un agent lu dans les boîtes Gmail de l'équipe (11 déc. 2026, Jules : « tout l'historique des conversations »).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-fil-gmail-'));
const G = await import('./fil-gmail.js');
const M = await import('./mes-relances.js');
const { Records } = await import('../db.js');

test('la recherche Gmail : ses adresses dans les deux sens, deux ans', () => {
  assert.equal(G.rechercheDe(['Julie@Mer.fr', 'julie@mer.fr']), '(from:julie@mer.fr OR to:julie@mer.fr) newer_than:2y');
  assert.equal(G.rechercheDe([]), null);
});

test("le texte sans l'échange recopié", () => {
  assert.equal(G.sansCitation('Bonjour,\nVoici la fiche.\n\nLe 3 déc. 2026 à 10:02, Coralie <c@k.fr> a écrit :\n> Bonjour'), 'Bonjour,\nVoici la fiche.');
  assert.equal(G.sansCitation('Merci\n-----Message d\'origine-----\nDe : x'), 'Merci');
  assert.equal(G.sansCitation('Un seul message'), 'Un seul message');
});

test('le fil : les mails des deux sens en entier, sans doublon entre les boîtes ; repli sur Klocka sans boîte', async () => {
  const f = Records.create('AgentImmo', { nom: 'Julie Mer', emails: ['julie@mer.fr'], journal: [{ type: 'appel', le: '2026-12-01T09:00:00Z', texte: 'A un bien.', par: 'coralie.g@klocka.immo' }, { type: 'reponse', le: '2026-12-03T10:00:00Z', texte: 'Réponse : La fiche' }] });
  const envoye = { gmail_message_id: 'g1', message_id_rfc: '<a@k>', de: 'Coralie <coralie.g@klocka.immo>', de_email: 'coralie.g@klocka.immo', objet: 'Suite à notre échange', date: '2026-12-02T09:00:00Z', texte: 'Bonjour Julie' };
  const recu = { gmail_message_id: 'g2', message_id_rfc: '<b@m>', de: 'Julie <julie@mer.fr>', de_email: 'julie@mer.fr', objet: 'Re: Suite à notre échange', date: '2026-12-03T10:00:00Z', texte: 'Voici la fiche.\n\nLe 2 déc. 2026, Coralie a écrit :\n> Bonjour Julie', pieces_jointes: ['fiche.pdf'] };
  // Le même mail envoyé apparaît dans deux boîtes : une seule fois dans le fil.
  const lire = async () => [envoye, recu, { ...envoye, gmail_message_id: 'autre-boite' }];
  const r = await M.filAgent(f.id, { lireGmail: lire });
  assert.equal(r.source, 'gmail');
  assert.deepEqual(r.fil.map((e) => e.type), ['appel', 'mail', 'reponse']);
  const rep = r.fil.find((e) => e.type === 'reponse');
  assert.equal(rep.texte, 'Voici la fiche.', 'en entier, sans la citation');
  assert.equal(rep.pieces, 1);
  // Gardé une heure : relu sans Gmail.
  const r2 = await M.filAgent(f.id, { lireGmail: async () => { throw new Error('pas relu'); } });
  assert.equal(r2.fil.length, 3);
  // Sans boîte lisible : ce que Klocka a gardé (l'objet de la réponse notée).
  const g = Records.create('AgentImmo', { nom: 'Sans Boite', emails: ['x@y.fr'], journal: [{ type: 'reponse', le: '2026-12-03T10:00:00Z', texte: 'Réponse : Le local' }] });
  const r3 = await M.filAgent(g.id, { lireGmail: async () => { throw new Error('non connecté'); } });
  assert.equal(r3.source, 'klocka');
  assert.equal(r3.fil[0].objet, 'Le local');
});

test("le fil garde les mails reçus par la veille même quand une boîte Gmail est lisible (Sébastien Robic, 11 déc. 2026)", async () => {
  const f = Records.create('AgentImmo', { nom: 'Sébastien Essai', emails: ['seb@essai.bzh'] });
  // La boîte lisible ne voit qu'un vieux mail ; le mail d'hier est arrivé dans une autre boîte, relevé par la veille.
  const vieux = { gmail_message_id: 'v1', message_id_rfc: '<v@e>', de: 'Seb <seb@essai.bzh>', de_email: 'seb@essai.bzh', objet: 'Murs loués', date: '2026-11-20T10:00:00Z', texte: 'Bonjour' };
  Records.create('MailRecu', { compte: 'jules.b@klocka.immo', gmail_message_id: 'x9', message_id_rfc: '<v@e>', de_email: 'seb@essai.bzh', objet: 'Murs loués', date: '2026-11-20T10:00:00Z', texte: 'Bonjour' });
  Records.create('MailRecu', { compte: 'jules.b@klocka.immo', gmail_message_id: 'h1', message_id_rfc: '<h@e>', de_email: 'seb@essai.bzh', objet: 'Nouvelle opportunité', date: '2026-12-10T16:00:00Z', texte: 'Je te partage ce local.' });
  Records.create('MailEcarte', { compte: 'jules.b@klocka.immo', gmail_message_id: 'h2', de_email: 'seb@essai.bzh', objet: 'Bonne fin de semaine', le: '2026-12-11T08:00:00Z' });
  const r = await M.filAgent(f.id, { lireGmail: async () => [vieux] });
  assert.equal(r.source, 'gmail');
  assert.deepEqual(r.fil.map((e) => [e.type, e.objet]), [['reponse', 'Murs loués'], ['reponse', 'Nouvelle opportunité'], ['reponse', 'Bonne fin de semaine']], 'le même mail une fois, les récents en plus');
  assert.equal(r.fil[1].texte, 'Je te partage ce local.');
});

test('dejaDansLeFil : même message, même objet proche, rien de plus', () => {
  const l = [{ type: 'reponse', le: '2026-12-03T10:00:00Z', objet: 'Re: La fiche', id: 'a', rfc: '<a>' }];
  assert.ok(M.dejaDansLeFil(l, { type: 'reponse', le: '2026-12-09T10:00:00Z', objet: 'x', rfc: '<a>' }));
  assert.ok(M.dejaDansLeFil(l, { type: 'reponse', le: '2026-12-03T20:00:00Z', objet: 'TR: la fiche' }));
  assert.ok(!M.dejaDansLeFil(l, { type: 'reponse', le: '2026-12-08T10:00:00Z', objet: 'La fiche' }));
  assert.ok(!M.dejaDansLeFil(l, { type: 'mail', le: '2026-12-03T10:00:00Z', objet: 'La fiche' }));
});
