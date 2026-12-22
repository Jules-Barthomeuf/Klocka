import test from 'node:test';
import assert from 'node:assert/strict';
import { direAvecCallirrhoe, coutVoix, texteVoix, viderCacheVoix, TEXTE_MAX, VOIX_GOOGLE } from './voix-klock.js';

const avecCle = async (cle, fn) => {
  const avant = { a: process.env.GOOGLE_TTS_CLE, b: process.env.GOOGLE_MAPS_SERVEUR };
  process.env.GOOGLE_TTS_CLE = cle; process.env.GOOGLE_MAPS_SERVEUR = '';
  try { return await fn(); } finally {
    if (avant.a === undefined) delete process.env.GOOGLE_TTS_CLE; else process.env.GOOGLE_TTS_CLE = avant.a;
    if (avant.b === undefined) delete process.env.GOOGLE_MAPS_SERVEUR; else process.env.GOOGLE_MAPS_SERVEUR = avant.b;
  }
};

test('le texte de Callirrhoe est nettoyé et borné, et son prix compté au caractère', () => {
  assert.equal(texteVoix('  Salut\n\nKlock  '), 'Salut Klock');
  assert.equal(texteVoix('x'.repeat(5000)).length, TEXTE_MAX);
  assert.equal(coutVoix('x'.repeat(1_000_000)), 30);
});

test('Callirrhoe est demandée une fois pour un même texte, puis servie de la mémoire', async () => {
  viderCacheVoix();
  const envois = [];
  const appeler = async (url, opts) => { envois.push({ url, corps: JSON.parse(opts.body) }); return { ok: true, status: 200, json: async () => ({ audioContent: 'U09O' }) }; };
  await avecCle('cle-essai', async () => {
    const a = await direAvecCallirrhoe('Bonjour Jules', { appeler });
    const b = await direAvecCallirrhoe(' Bonjour  Jules ', { appeler });
    assert.deepEqual([a.nouveau, b.nouveau, b.audio], [true, false, 'U09O']);
  });
  assert.equal(envois.length, 1);
  assert.deepEqual(envois[0].corps.voice, VOIX_GOOGLE);
  assert.equal(envois[0].corps.input.text, 'Bonjour Jules');
});

test('sans clé ou refusée par Google, la route dit 503 et le navigateur reprend sa voix', async () => {
  viderCacheVoix();
  await avecCle('', async () => {
    await assert.rejects(direAvecCallirrhoe('Salut', { appeler: async () => { throw new Error('jamais appelé'); } }), (e) => e.status === 503);
  });
  await avecCle('cle-essai', async () => {
    const refus = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'Permission denied on the service.' } }) });
    await assert.rejects(direAvecCallirrhoe('Salut', { appeler: refus }), (e) => e.status === 503 && /Permission denied/.test(e.message) && !/cle-essai/.test(e.message));
    await assert.rejects(direAvecCallirrhoe('   ', { appeler: refus }), (e) => e.status === 400);
  });
});
