import test from 'node:test';
import assert from 'node:assert/strict';
import { enCsv, lignesAppels } from './export-appels.js';

test("une ligne par appel, avec l'agent, les mails, les SMS et l'écran", () => {
  const l = lignesAppels({
    appels: [{ id: 'a1', le: '2026-12-10T09:00:00Z', agent_id: 'g1', issue: 'interesse', transcription_gardee: 'Bonjour ; « oui »\nAu revoir', propositions: [{ type: 'mail' }] }, { id: 'a2', le: '2026-12-09T09:00:00Z', agent_id: 'g1' }],
    agents: [{ id: 'g1', nom: 'Paul Agent', agence: 'Agence du Port', telephones: ['0600000000'] }],
    mails: [{ appel_id: 'a1', genre: 'agent', a: 'paul@agence.fr', objet: 'Suite à notre échange', corps: 'Bonjour', etat: 'envoye' }, { appel_id: 'a1', genre: 'sms', a: '0600000000', corps: 'Mes coordonnées', etat: 'pret' }],
    ecrans: [{ appel_id: 'a1', duree_s: 120 }],
  });
  assert.equal(l.length, 2);
  assert.equal(l[0].appel_id, 'a1');
  assert.equal(l[0].agent_nom, 'Paul Agent');
  assert.equal(l[0].mail_envoye, 'oui');
  assert.equal(l[0].sms_prepare, 'oui');
  assert.equal(l[0].sms_envoye, 'non');
  assert.equal(l[0].ecran_duree_s, 120);
  assert.equal(l[1].mail_prepare, 'non');
});

test('le CSV garde les retours à la ligne, les guillemets et les « ; » dans leur cellule', () => {
  const csv = enCsv([{ a: 'x;y', b: 'il a dit "oui"\nensuite', c: [1, 2] }, { a: 1, d: 'nouveau' }], ['a']);
  assert.ok(csv.startsWith('\uFEFFa;b;c;d\r\n'));
  assert.match(csv, /"x;y";"il a dit ""oui""\nensuite";\[1,2\];/);
  assert.match(csv, /\r\n1;;;nouveau\r\n$/);
});
