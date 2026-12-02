// Plus de crédit chez Anthropic : une phrase à la place du JSON de l'API (16 oct. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGE_SANS_CREDIT, estSansCredit, messagePourLaPersonne } from './credit-ia.js';
import { ouvrirFlux } from './flux.js';
import { wrap } from './contexte.js';

const BRUT = '400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."},"request_id":"req_x"}';

test('le message de Jules, et seulement pour le crédit', () => {
  assert.equal(MESSAGE_SANS_CREDIT, "Désolé je n'ai plus de crédits ! :(");
  assert.equal(estSansCredit(new Error(BRUT)), true);
  assert.equal(messagePourLaPersonne(new Error(BRUT)), MESSAGE_SANS_CREDIT);
  assert.equal(messagePourLaPersonne(new Error('Twenty CRM ne répond pas')), 'Twenty CRM ne répond pas');
  assert.equal(estSansCredit(null), false);
});

test('le flux du chat envoie la phrase, pas le JSON', () => {
  const lignes = [];
  const res = { status() {}, setHeader() {}, write: (l) => lignes.push(JSON.parse(l)), end() {}, writableEnded: false };
  ouvrirFlux(res).erreur(new Error(BRUT));
  assert.deepEqual(lignes, [{ erreur: MESSAGE_SANS_CREDIT }]);
  const autres = [];
  ouvrirFlux({ ...res, write: (l) => autres.push(JSON.parse(l)) }).erreur(new Error('Autre'));
  assert.deepEqual(autres, [{ erreur: 'Autre' }]);
});

test('une route qui échoue sur le crédit répond 402 avec la phrase ; une autre erreur reste une 500', async () => {
  const reponse = () => { const r = { code: null, corps: null, status(c) { r.code = c; return r; }, json(b) { r.corps = b; return r; } }; return r; };
  const a = reponse();
  await wrap(async () => { throw new Error(BRUT); })({}, a);
  assert.deepEqual([a.code, a.corps], [402, { error: MESSAGE_SANS_CREDIT }]);
  const b = reponse();
  await wrap(async () => { throw new Error('boum'); })({}, b);
  assert.deepEqual([b.code, b.corps], [500, { error: 'boum' }]);
});

test("les autres pannes de l'IA : une phrase, jamais le JSON de l'API (conversation du 1er déc. 2026)", async () => {
  const { MESSAGE_CLE_REFUSEE, MESSAGE_SURCHARGE, MESSAGE_LIMITE, MESSAGE_PANNE_IA, estPanneIA } = await import('./credit-ia.js');
  const cle = new Error('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"},"request_id":"req_011ChbShgBAjcgWEGA6pVRJw"}');
  assert.equal(messagePourLaPersonne(cle), MESSAGE_CLE_REFUSEE);
  assert.equal(estPanneIA(cle), true);
  assert.equal(messagePourLaPersonne(new Error('529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}')), MESSAGE_SURCHARGE);
  assert.equal(messagePourLaPersonne(new Error('429 {"type":"error","error":{"type":"rate_limit_error","details":{"error_code":"enforced_spend_limit_reached"}}}')), MESSAGE_LIMITE);
  assert.equal(messagePourLaPersonne(new Error('500 {"type":"error","error":{"type":"api_error","message":"Internal"}}')), MESSAGE_PANNE_IA);
  assert.equal(messagePourLaPersonne(new Error('Dossier introuvable')), 'Dossier introuvable');
  assert.equal(estPanneIA(new Error('Dossier introuvable')), false);
  const r = { code: null, corps: null, status(c) { r.code = c; return r; }, json(b) { r.corps = b; return r; } };
  const avant = console.error; console.error = () => {};
  await wrap(async () => { throw cle; })({}, r);
  console.error = avant;
  assert.deepEqual([r.code, r.corps.error], [503, MESSAGE_CLE_REFUSEE]);
});
