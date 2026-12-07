import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-mails-agence-'));
const { Records } = await import('../db.js');
const M = await import('./mails-agence.js');

test('le début d\'un mail : ni formule, ni message cité', () => {
  assert.equal(M.debutDuMail('Bonjour Paul,\nJe vous envoie la fiche demain.\n\nLe lun. 3 nov. 2026 à 10:00, Paul <p@k.fr> a écrit :\n> Bonjour'), 'Je vous envoie la fiche demain.');
  assert.equal(M.debutDuMail(''), null);
  assert.ok(M.debutDuMail('mot '.repeat(100)).length <= 151);
});

test('les échanges : un envoi gardé deux fois compte une fois, et on sait s\'il est sans réponse', () => {
  const e = { le: '2026-11-12T10:00:00Z', objet: 'Suite à notre échange' };
  const r = M.echangesDeMails({ envoyes: [e, { ...e, le: '2026-11-12T10:00:04Z' }], recus: [{ le: '2026-11-10T10:00:00Z' }] });
  assert.equal(r.envoyes, 1);
  assert.equal(r.sans_reponse, true);
  assert.equal(M.echangesDeMails({ envoyes: [e], recus: [{ le: '2026-11-14T10:00:00Z' }] }).sans_reponse, false);
  assert.equal(M.echangesDeMails({}), null);
});

test('les mails d\'une agence : les siens, jamais ceux d\'une autre ni un essai', () => {
  const ag = Records.create('AgenceProspect', { nom: 'Agence du Port', ville: 'Toulon', email: 'contact@port.test', agents: [{ nom: 'Léa Roux', email: 'lea@port.test' }] });
  assert.equal(M.mailsDeLAgence(ag), null);
  Records.create('EmailLog', { statut: 'envoye', to: 'Lea@port.test', expediteur: 'paul@klocka.test', subject: 'Nos recherches', sent_at: '2026-11-12T10:00:00Z' });
  Records.create('EmailLog', { statut: 'echec', to: 'lea@port.test', subject: 'Raté', sent_at: '2026-11-13T10:00:00Z' });
  Records.create('EmailLog', { statut: 'envoye', to: 'x@autre.test', subject: 'Autre', sent_at: '2026-11-13T10:00:00Z' });
  Records.create('ProspectionMail', { etat: 'envoye', essai: true, a: 'lea@port.test', objet: 'Essai', envoye_le: '2026-11-13T10:00:00Z' });
  Records.create('MailRecu', { de: '"Léa Roux" <lea@port.test>', de_email: 'lea@port.test', objet: 'Re: Nos recherches', texte: 'Bonjour,\nJ\'ai un local loué à vous montrer.', date: '2026-11-14T10:00:00Z' });
  const r = M.mailsDeLAgence(ag);
  assert.deepEqual([r.envoyes, r.recus, r.sans_reponse], [1, 1, false]);
  assert.deepEqual(r.derniers.map((x) => [x.sens, x.qui, x.extrait]), [['recu', 'Léa Roux', 'J\'ai un local loué à vous montrer.'], ['envoye', 'Paul', null]]);
});
