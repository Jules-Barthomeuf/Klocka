// Les mails d'un deal : les adresses retenues, la recherche Gmail, et la lecture de deux boîtes sans doublon (Gmail
// simulé, aucun appel réel).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-mails-du-deal-'));
const M = await import('./mails-du-deal.js');
const { Records } = await import('./db.js');
const { appelsDeLAgent } = await import('./promesses-deals.js');

const BOITE_A = 'boite-a@klocka.immo';
const BOITE_B = 'boite-b@klocka.immo';

test('adresses : celles de la fiche, du client et de l’agent, sans l’équipe ni doublon', () => {
  const a = M.adressesDuDeal({
    donnees: ['Client@Exemple.fr', '', 'pas-une-adresse', BOITE_A, 'client@exemple.fr'],
    client: 'Jean Dupré', agent: 'Camille Ferrand',
    demandes: [{ client_nom: 'Jean  Dupre', client_email: 'jean@perso.test' }, { client_nom: 'Autre', client_email: 'x@y.test' }],
    agents: [{ nom: 'camille ferrand', emails: ['camille@agence.test', 'Client@exemple.fr'] }],
  });
  assert.deepEqual(a, ['client@exemple.fr', 'jean@perso.test', 'camille@agence.test']);
});

test('recherche Gmail : de, à ou en copie de chaque adresse, sur un an', () => {
  assert.equal(M.rechercheGmail(['a@b.fr']), '{from:a@b.fr to:a@b.fr cc:a@b.fr} newer_than:1y');
});

test('ligne du mail : envoyé par la boîte ou reçu', () => {
  const msg = { id: 'm1', threadId: 't1', internalDate: String(Date.UTC(2026, 11, 20)), snippet: 'Bonjour, l&#39;offre', payload: { headers: [
    { name: 'From', value: `"Analyste K" <${BOITE_A}>` }, { name: 'To', value: 'Jean <jean@perso.test>, x@y.test' }, { name: 'Subject', value: 'Offre' }] } };
  const l = M.ligneDuMail(msg, BOITE_A);
  assert.equal(l.envoye, true);
  assert.equal(l.de, 'Analyste K');
  assert.equal(l.a, 'Jean');
  assert.equal(l.extrait, "Bonjour, l'offre");
  assert.equal(M.ligneDuMail({ ...msg, payload: { headers: [{ name: 'From', value: 'jean@perso.test' }] } }, BOITE_A).envoye, false);
});

test('mails du deal : deux boîtes, un même mail compté une fois, le plus récent d’abord', async () => {
  M._viderCache();
  const urls = [];
  const message = (id, jour, rfc) => ({ id, threadId: id, internalDate: String(Date.UTC(2026, 11, jour)), snippet: id,
    payload: { headers: [{ name: 'From', value: 'jean@perso.test' }, { name: 'Subject', value: `Objet ${id}` }, { name: 'Message-ID', value: rfc }] } });
  const appeler = async (url) => {
    urls.push(url);
    const corps = url.includes('/messages?') ? { messages: [{ id: 'a' }, { id: 'b' }] }
      : url.includes('/messages/a') ? message('a', 10, '<1@x>') : message('b', 12, '<2@x>');
    return { ok: true, json: async () => corps };
  };
  const comptes = [{ email: BOITE_A, peut_lire: true }, { email: BOITE_B, peut_lire: true }];
  const r = await M.mailsDuDeal({ donnees: ['jean@perso.test'], comptes: [...comptes, { email: 'muet@klocka.immo', peut_lire: false }], jetonDe: async () => 'j', appeler });
  assert.equal(r.boites, 2);
  assert.deepEqual(r.mails.map((m) => m.id), ['b', 'a']);
  assert.ok(urls[0].includes('from%3Ajean%40perso.test'));
  assert.ok(urls.every((u) => !u.includes('format=full')));
  const encore = await M.mailsDuDeal({ donnees: ['jean@perso.test'], comptes: [...comptes, { email: 'muet@klocka.immo', peut_lire: false }], jetonDe: async () => 'j', appeler: async () => { throw new Error('pas relu'); } });
  assert.equal(encore.mails.length, 2);
});

test('mails du deal : sans adresse, rien n’est cherché', async () => {
  const r = await M.mailsDuDeal({ donnees: [], appeler: async () => { throw new Error('appel'); } });
  assert.equal(r.mails.length, 0);
  assert.match(r.raison, /Aucune adresse/);
});

test('appels de l’agent : par son nom, sans les essais ni les annulés', () => {
  Records.create('AppelAgent', { agent: 'Camille Ferrand', le: '2026-12-20T10:00:00Z', sens: 'entrant', resume: 'Rappel', transcription_gardee: 'Bonjour' });
  Records.create('AppelAgent', { agent: 'Camille Ferrand', le: '2026-12-21T10:00:00Z', essai: true });
  Records.create('AppelAgent', { agent: 'Camille Ferrand', le: '2026-12-19T10:00:00Z', annule_le: '2026-12-19' });
  const f = Records.create('AgentImmo', { nom: 'Camille Ferrand' });
  Records.create('AppelAgent', { agent_id: f.id, le: '2026-12-18T10:00:00Z', rappel_entrant: true, sens: 'entrant' });
  const l = appelsDeLAgent('camille  ferrand');
  assert.equal(l.length, 2);
  assert.equal(l[0].sens, 'entrant');
  assert.equal(l[0].transcription, 'Bonjour');
});
