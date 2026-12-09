// Le numéro envoyé sur le portable : la signature VAPID, les portables d'une personne, l'envoi et l'appel qui attend.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-portable-'));
const P = await import('./portable.js');

const jules = { email: 'Jules.B@klocka.immo' };
const nora = { email: 'nora.l@klocka.immo' };

test('la paire de clés : créée une fois, et le jeton se vérifie avec la clé publique', () => {
  const a = P.cles(); const b = P.cles();
  assert.equal(a.publique, b.publique);
  const jeton = P.jetonVapid('https://web.push.apple.com/abc', { jwk: a.jwk });
  const [tete, corps, sig] = jeton.split('.');
  assert.equal(JSON.parse(Buffer.from(corps, 'base64url')).aud, 'https://web.push.apple.com');
  const brute = Buffer.from(a.publique, 'base64url');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: brute.subarray(1, 33).toString('base64url'), y: brute.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${tete}.${corps}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('un portable se relie à son compte ; le numéro part vers lui seul, et il le retrouve une fois', async () => {
  assert.equal(P.abonner(jules, { endpoint: 'http://pas-https' }).ok, false);
  assert.equal(P.abonner(jules, { endpoint: 'https://fcm.googleapis.com/fcm/send/1' }).portables, 1);
  assert.equal(P.abonner(jules, { endpoint: 'https://fcm.googleapis.com/fcm/send/1' }).portables, 1, 'le même portable une fois');
  P.abonner(nora, { endpoint: 'https://web.push.apple.com/nora' });
  const appels = [];
  const envoyer = async (url, o) => { appels.push([url, o.headers.Authorization.startsWith('vapid t=')]); return { ok: true, status: 201 }; };
  assert.equal(P.appelEnAttente(jules), null);
  const r = await P.envoyerAuPortable(jules, { telephone: '06 39 98 77 66', qui: 'Zoé Martel' }, { envoyer });
  assert.deepEqual([r.envoye, appels], [1, [['https://fcm.googleapis.com/fcm/send/1', true]]]);
  assert.deepEqual(P.appelEnAttente(jules), { telephone: '0639987766', affiche: '06 39 98 77 66', qui: 'Zoé Martel' });
  assert.equal(P.appelEnAttente(nora), null, 'pas celui d\'un autre');
  assert.equal((await P.envoyerAuPortable(jules, { telephone: 'abc' }, { envoyer })).ok, false);
  assert.equal((await P.envoyerAuPortable({ email: 'x@y.fr' }, { telephone: '0102030405' }, { envoyer })).envoye, 0, 'sans portable, rien ne part');
});

test('un portable que le service ne connaît plus (410) est oublié', async () => {
  const u = { email: 'paul@klocka.immo' };
  P.abonner(u, { endpoint: 'https://fcm.googleapis.com/fcm/send/vieux' });
  const r = await P.envoyerAuPortable(u, { telephone: '+33 1 40 00 00 00' }, { envoyer: async () => ({ ok: false, status: 410 }) });
  assert.equal(r.envoye, 0);
  assert.equal(P.portablesDe(u).length, 0);
  assert.equal(P.numeroPropre('+33 (0)1 40 00 00 00'), '+33140000000');
});
