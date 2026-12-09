// Suivi > AEO : lire une réponse, compter le score, lancer une mesure sans IA réelle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-aeo-'));
const V = await import('./visibilite-ia.js');
const { Records } = await import('./db.js');
const { ErreurService, IAS, lireGemini, lireResponses } = await import('./ias-recherche.js');

const AVEC = '1. **Beanstock** : locatif clé en main.\n2. **Klocka** : murs commerciaux loués.\n3. **Beanstock** : en double.';
const SANS = '- **Beanstock.fr** : locatif.\n- **Masteos** : clé en main.';
const sources = [{ url: 'https://www.klocka.immo/' }, { url: 'https://klocka.immo/about' }, { url: 'https://www.lefigaro.fr/x' }, { url: 'pas une adresse' }];

test('une réponse : les sociétés dans l’ordre, le rang de Klocka, les sites lus une fois', () => {
  const r = V.lireReponse('q', { texte: AVEC, sources });
  assert.deepEqual(r.societes, ['Beanstock', 'Klocka']);
  assert.deepEqual([r.citee, r.rang, r.site_lu], [true, 2, true]);
  assert.deepEqual(r.sites, ['klocka.immo', 'lefigaro.fr']);
  assert.equal(V.lireReponse('q', { texte: '**Klockaria** : autre chose' }).citee, false, 'un autre mot n’est pas Klocka');
  assert.equal(V.lireReponse('q', { texte: 'x', sources: [{ url: 'https://faux-klocka.immo' }] }).site_lu, false);
});

test('le bilan : le score sur les réponses lues, une panne ne compte pas, Klocka hors des concurrents', () => {
  const b = V.bilan([V.lireReponse('a', { texte: AVEC, sources }), V.lireReponse('b', { texte: SANS }), { question: 'c', erreur: true }]);
  assert.deepEqual([b.posees, b.lues, b.citees, b.score, b.rang_moyen, b.site_lu], [3, 2, 1, 50, 2, 1]);
  assert.deepEqual(b.concurrents.map((x) => [x.nom, x.reponses]), [['Beanstock', 2], ['Masteos', 1]]);
  assert.equal(V.bilan([]).score, null);
});

test('les questions ne nomment jamais Klocka, et leur nombre est borné', () => {
  assert.ok(V.QUESTIONS.every((q) => !/klocka/i.test(V.consigne(q))));
  assert.equal(V.poserQuestions(['Que vaut Klocka ?']).ok, false);
  assert.equal(V.poserQuestions([' ']).ok, false);
  assert.equal(V.poserQuestions(Array.from({ length: V.MAX_QUESTIONS + 1 }, (_, i) => `q${i}`)).ok, false);
  assert.equal(V.poserQuestions(['Une  question ?', 'Une question ?', 'Une autre ?']).ok, true);
  assert.deepEqual(V.questions(), ['Une question ?', 'Une autre ?']);
});

const ia = (cle, poser, branchee = true) => ({ cle, nom: cle, variable: 'X', branchee: () => branchee, estime_usd: 0.01, poser });
const dit = (texte) => async () => ({ texte, sources: [] });
const unPeuApres = () => new Promise((r) => setTimeout(r, 5));

test('les renvois : une source citée en lien n’est pas Klocka citée', () => {
  assert.equal(V.sansRenvois('**A** : bien.[[1]](https://klocka.immo/x) Fin ([klocka.immo](https://klocka.immo)).'), '**A** : bien. Fin.');
  assert.equal(V.lireReponse('q', { texte: '1. **A** : bien ([klocka.immo](https://klocka.immo/?utm=1))' }).citee, false);
  assert.deepEqual(V.lireReponse('q', { texte: '1. **[Klocka](https://klocka.immo)** : murs.' }).rang, 1);
});

test('les formats : Responses (ChatGPT, Grok) et Gemini', () => {
  const r = lireResponses({ citations: ['https://c.fr'], output: [{ type: 'web_search_call', action: { sources: [{ type: 'url', url: 'https://a.fr' }] } }, { type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'ok', annotations: [{ type: 'url_citation', url: 'https://b.fr' }] }] }] });
  assert.deepEqual([r.texte, r.sources.map((s) => s.url)], ['ok', ['https://a.fr', 'https://b.fr', 'https://c.fr']]);
  const g = lireGemini({ candidates: [{ content: { parts: [{ text: 'pensée', thought: true }, { text: 'ok' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/x', title: 'klocka.immo' } }, { web: { title: 'Un titre' } }] } }] });
  assert.deepEqual([g.texte, g.sources], ['ok', [{ url: 'https://klocka.immo' }]]);
  assert.deepEqual([lireResponses({}).texte, lireGemini({}).texte], ['', '']);
  assert.ok(IAS.every((x) => !x.branchee()), 'aucune vraie IA pendant les tests');
});

test('une mesure : une à la fois, un score par IA, comparé à la mesure d’avant', async () => {
  // La mesure d'avant les quatre IA : celle de Claude.
  Records.create('MesureAeo', { le: '2026-01-01T00:00:00Z', etat: 'terminee', questions: V.questions(), reponses: V.questions().map((q) => V.lireReponse(q, { texte: SANS })), cout_usd: 0.02 });
  const ias = [ia('claude', async (p) => ({ texte: p.startsWith('Une question') ? AVEC : SANS, sources })), ia('gemini', dit(SANS)), ia('grok', dit(AVEC), false)];
  assert.equal(V.lancer(null).ok, false, 'sans clé, rien ne part');
  const un = V.lancer(null, { ias });
  assert.equal(un.ok, true);
  assert.equal(V.lancer(null, { ias }).ok, false, 'pas deux mesures payées à la fois');
  assert.equal(V.etat({ ias }).en_cours.total, 4);
  await un.fin;
  const e = V.etat({ ias });
  const de = (c) => e.ias.find((x) => x.cle === c);
  assert.deepEqual([de('claude').bilan.score, de('claude').bilan.variation], [50, 50]);
  assert.deepEqual([de('gemini').bilan.score, de('gemini').bilan.variation, de('grok').bilan], [0, null, null]);
  assert.deepEqual([e.derniere.ensemble.score, e.derniere.ensemble.variation], [25, null], 'l’ensemble ne se compare qu’avec les mêmes IA');
  assert.deepEqual(e.historique.map(({ le: _le, ...h }) => h), [{ claude: 0 }, { claude: 50, gemini: 0 }]);
});

test('une panne : trois échecs arrêtent cette IA, pas les autres ; toutes en panne, le dernier score reste', async () => {
  V.poserQuestions(['a ?', 'b ?', 'c ?', 'd ?', 'e ?', 'f ?', 'g ?', 'h ?']);
  let appels = 0;
  const panne = ia('gemini', async () => { appels += 1; throw new ErreurService('quota ou crédit épuisé'); });
  await unPeuApres();
  await V.lancer(null, { ias: [panne, ia('claude', dit(AVEC))] }).fin;
  assert.ok(appels <= 4, `${appels} appels`);
  let e = V.etat({ ias: [panne, ia('claude', dit(AVEC))] });
  assert.deepEqual([e.ias[0].bilan, e.ias[0].panne, e.ias[1].bilan.score, e.derniere.ensemble.lues], [null, 'quota ou crédit épuisé', 100, 8]);
  await unPeuApres();
  await V.lancer(null, { ias: [panne] }).fin;
  e = V.etat({ ias: [panne, ia('claude', dit(AVEC))] });
  assert.deepEqual(e.interrompue.pannes, [{ nom: 'gemini', raison: 'quota ou crédit épuisé' }]);
  assert.equal(e.derniere.ensemble.score, 100);
  // Coupée par un redémarrage : « en cours » en base, inconnue du processus.
  Records.create('MesureAeo', { le: '2999-01-01T00:00:00Z', etat: 'en_cours', questions: ['a ?'], reponses: [], ias: { claude: { etat: 'en_cours' } } });
  assert.deepEqual([V.etat().en_cours, V.etat().interrompue.le], [null, '2999-01-01T00:00:00Z']);
});
