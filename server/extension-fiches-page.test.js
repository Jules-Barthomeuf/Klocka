import test from 'node:test';
import assert from 'node:assert/strict';
import { demandeDeFiches, pagesAAnalyser, preanalyserPages } from './extension-fiches-page.js';
import { parPaquets } from './par-paquets.js';
import { ficheDemandee, ficheDeLaPage } from './ak/extension.js';

const page = (n, texte = 'Murs occupés à vendre, loyer 27 383 € HT HC, prix 370 728 € honoraires inclus. '.repeat(4)) => ({ url: `https://agence.fr/bien/${n}`, titre: `Bien ${n}`, texte, telephones: [], mails: [] });

test('la phrase dit une fiche ou plusieurs', () => {
  assert.equal(demandeDeFiches('Rentre ces fiches en mémoire et pré analyse-les.'), 'plusieurs');
  assert.equal(demandeDeFiches('Préanalyse ces fiches'), 'plusieurs');
  assert.equal(demandeDeFiches('Préanakyse ce bien'), 'une');
  assert.equal(demandeDeFiches('Préanalyse le bien'), 'une');
  assert.equal(demandeDeFiches('pré-analyse ça'), 'une');
  assert.equal(demandeDeFiches('Ajoute cet agent au CRM'), null);
  assert.equal(demandeDeFiches(`Préanalyse ça : ${'x'.repeat(400)}`), null, 'une fiche collée va à l\'assistant');
});

test('les pages trop courtes ou en double ne partent pas, dix au plus', () => {
  const pages = [page(1), page(1), { ...page(2), texte: 'court' }, ...Array.from({ length: 12 }, (_, i) => page(10 + i))];
  const r = pagesAAnalyser(pages);
  assert.equal(r.length, 10);
  assert.equal(r[0].url, 'https://agence.fr/bien/1');
  assert.ok(!r.some((p) => p.url.endsWith('/2')));
});

test('chaque page part en pré-analyse, avec son texte et son adresse', async () => {
  const vus = [];
  const r = await preanalyserPages([page(1), page(2), page(3)], { email: 'a@b.fr' }, { attendre: true, analyser: async (e) => { vus.push(e.texte); return { deal_id: `d${vus.length}` }; } });
  assert.equal(r.ok, true);
  assert.equal(r.lancees, 3);
  assert.equal(r.dossiers.length, 3);
  assert.ok(vus.every((t) => /Annonce lue sur https:\/\/agence\.fr\/bien\/\d/.test(t) && /27 383/.test(t)));
  assert.equal(preanalyserPages([{ url: 'x', texte: 'rien' }], {}).ok, false);
});

test('parPaquets garde l\'ordre et ne dépasse pas n à la fois', async () => {
  let en = 0; let max = 0;
  const r = await parPaquets([1, 2, 3, 4, 5, 6, 7], 3, async (x) => { en += 1; max = Math.max(max, en); await new Promise((ok) => setTimeout(ok, 5 * (8 - x))); en -= 1; return x * 2; });
  assert.deepEqual(r, [2, 4, 6, 8, 10, 12, 14]);
  assert.ok(max <= 3);
  await assert.rejects(parPaquets([1, 2], 2, async (x) => { if (x === 2) throw new Error('raté'); return x; }, { strict: true }), /raté/);
});

test('avec une page lue, la pré-analyse passe seulement si la personne la demande', () => {
  assert.equal(ficheDemandee('analyser_fiche', 'Préanalyse ce bien'), true);
  assert.equal(ficheDemandee('preanalyser_fiches_de_la_page', 'rentre ces fiches en mémoire'), true);
  assert.equal(ficheDemandee('analyser_fiche', 'résume cette page'), false);
  assert.equal(ficheDemandee('envoyer_mail', 'préanalyse ce bien'), false);
});

test('la page lue fait la fiche quand le message est court', () => {
  const p = page(7);
  const a = ficheDeLaPage({ name: 'analyser_fiche', input: { texte_du_message: true } }, 'Préanalyse ce bien', p);
  assert.match(a.input.texte, /agence\.fr\/bien\/7/);
  assert.match(a.input.texte, /27 383/);
  const colle = `Préanalyse ça : ${'Loyer annuel de 27 383 € HT/HC. '.repeat(12)}`;
  const b = ficheDeLaPage({ name: 'analyser_fiche', input: { texte_du_message: true } }, colle, p);
  assert.equal(b.input.texte, undefined, 'la fiche collée reste celle du message');
  const c = { name: 'trouver_bien', input: {} };
  assert.equal(ficheDeLaPage(c, 'x', p), c);
});
