import test from 'node:test';
import assert from 'node:assert/strict';
import { numerosDuTexte, agentDuMail, pourAppelerDuMail } from './extension-appel-mail.js';

test('les numéros d\'un mail, le portable d\'abord, une fois chacun', () => {
  const texte = 'Bonjour,\nci-joint le bail.\n--\nPierre Martin\nTél. 04 93 12 34 56\nPort. +33 (0)6 51 96 69 14\nMobile : 06.51.96.69.14\nSIRET 812 345 678 00012';
  assert.deepEqual(numerosDuTexte(texte), ['06 51 96 69 14', '04 93 12 34 56']);
  assert.deepEqual(numerosDuTexte('Rien ici, 450 000 € et 12 %'), []);
  assert.deepEqual(numerosDuTexte('0033 7 12 34 56 78'), ['07 12 34 56 78']);
});

test('l\'agent du carnet : par son mail, sinon par un numéro du mail', () => {
  const liste = [{ id: 'a1', nom: 'Pierre Martin', emails: ['pierre@agence.fr'], telephones: ['04 93 00 00 00'] }, { id: 'a2', nom: 'Léa Roux', emails: [], telephones: ['06 11 22 33 44'] }];
  assert.equal(agentDuMail(liste, { email: 'Pierre@Agence.fr' }).id, 'a1');
  assert.equal(agentDuMail(liste, { email: 'inconnu@x.fr', telephones: ['+33 6 11 22 33 44'] }).id, 'a2');
  assert.equal(agentDuMail(liste, { email: 'inconnu@x.fr' }), null);
});

test('qui appeler : le portable du mail, sinon le carnet, sinon un fixe du mail', () => {
  const liste = [{ id: 'a1', nom: 'Pierre Martin', agence: 'Agence du Port', emails: ['pierre@agence.fr'], telephones: ['04 93 00 00 00'] }];
  assert.deepEqual(pourAppelerDuMail({ email: 'pierre@agence.fr', texte: 'Port. 06 51 96 69 14' }, { liste }), { ok: true, telephone: '06 51 96 69 14', qui: 'Pierre Martin', agent_id: 'a1', agence: 'Agence du Port' });
  assert.equal(pourAppelerDuMail({ email: 'pierre@agence.fr', texte: 'Merci' }, { liste }).telephone, '04 93 00 00 00');
  const inconnu = pourAppelerDuMail({ email: 'paul@client.fr', nom: 'Paul Durand', texte: 'Fixe 01 23 45 67 89' }, { liste });
  assert.deepEqual([inconnu.telephone, inconnu.qui, inconnu.agent_id], ['01 23 45 67 89', 'Paul Durand', null]);
  assert.equal(pourAppelerDuMail({ email: 'x@y.fr', nom: 'Paul', texte: 'Merci' }, { liste }).ok, false);
});
