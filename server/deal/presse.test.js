import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-presse-'));
const { Records } = await import('../db.js');
const { articlesDeLaReponse, consignePresse, masquerArticle, presseDuDossier, presseGardee, sujetDuDossier } = await import('./presse.js');

test('la consigne nomme le commerce et la ville, et demande des lignes à colonnes', () => {
  const c = consignePresse({ locataire: 'K-Way', ville: 'Quimper', adresse: '12 rue Kéréon, 29000 Quimper' });
  assert.match(c, /« K-Way » à Quimper, 12 rue Kéréon/);
  assert.match(c, /date \| média \| titre \| lien/);
});

test('seuls les articles vus par la recherche restent, sans réseaux ni annonces, du plus récent au plus ancien', () => {
  const sources = [
    { titre: 'Pillage', url: 'https://www.ouest-france.fr/bretagne/quimper/k-way-pille-123?utm=x' },
    { titre: 'Ouverture', url: 'https://www.letelegramme.fr/finistere/quimper/kway-ouvre-456' },
    { titre: 'FB', url: 'https://www.facebook.com/kway' },
  ];
  const texte = [
    'Voici les articles :',
    '2023-07-01 | Ouest-France | Le magasin K-Way pillé | https://www.ouest-france.fr/bretagne/quimper/k-way-pille-123 | Le magasin a été pillé lors des émeutes.',
    '- 2019-03 | Le Télégramme | K-Way ouvre rue Kéréon | <https://www.letelegramme.fr/finistere/quimper/kway-ouvre-456/> | Ouverture.',
    '2024-01-02 | Facebook | Page | https://www.facebook.com/kway | non',
    '2024-02-02 | Inventé | Article fantôme | https://www.ouest-france.fr/invente-999 | jamais vu',
    '2023-07-01 | Ouest-France | Doublon | https://www.ouest-france.fr/bretagne/quimper/k-way-pille-123 | doublon',
  ].join('\n');
  const a = articlesDeLaReponse(texte, sources);
  assert.equal(a.length, 2);
  assert.deepEqual(a.map((x) => x.date), ['2023-07-01', '2019-03']);
  assert.equal(a[0].media, 'Ouest-France');
  assert.equal(a[0].titre, 'Le magasin K-Way pillé');
  assert.equal(a[0].resume, 'Le magasin a été pillé lors des émeutes.');
  assert.equal(a[1].url, 'https://www.letelegramme.fr/finistere/quimper/kway-ouvre-456');
});

test('« aucun » ne donne aucun article', () => {
  assert.deepEqual(articlesDeLaReponse('aucun', [{ url: 'https://www.ouest-france.fr/x' }]), []);
});

test('le sujet du dossier : locataire, ville et adresse du premier lot', () => {
  const deal = { lots: [{ lot: { locataire_nom: { valeur: ' K-Way ' }, adresse: { valeur: { rue: '12 rue Kéréon', code_postal: '29000', ville: 'Quimper' } } } }] };
  assert.deepEqual(sujetDuDossier(deal), { locataire: 'K-Way', ville: 'Quimper', adresse: '12 rue Kéréon, 29000 Quimper' });
  assert.deepEqual(sujetDuDossier({}), { locataire: null, ville: null, adresse: null });
});

test('la recherche tourne en fond, puis se garde ; sans locataire, rien ne part', async () => {
  const lot = (nom) => ({ lots: [{ lot: { locataire_nom: { valeur: nom }, adresse: { valeur: { ville: 'Quimper' } } } }] });
  Records.create('Deal', { deal_id: 'd-presse', ...lot('K-Way') });
  Records.create('Deal', { deal_id: 'd-vide', ...lot('') });
  let appels = 0;
  const chercher = async () => { appels += 1; return { final: '2026-10-17 | Ouest-France | Pillé | https://www.ouest-france.fr/a | Pillé.', sources: [{ url: 'https://www.ouest-france.fr/a' }] }; };
  assert.equal((await presseDuDossier('d-vide', { lancer: true, chercher })).manque, 'le nom du locataire');
  const sansLancer = await presseDuDossier('d-presse', { chercher });
  assert.deepEqual([sansLancer.articles, sansLancer.en_cours, appels], [[], undefined, 0]);
  const fini = await presseDuDossier('d-presse', { lancer: true, attendre: true, chercher });
  assert.equal(fini.articles.length, 1);
  const garde = await presseDuDossier('d-presse', { lancer: true, chercher });
  assert.deepEqual([garde.articles[0].titre, garde.en_cours, appels], ['Pillé', undefined, 1]);
  const relance = await presseDuDossier('d-presse', { relancer: true, chercher });
  assert.equal(relance.en_cours, true);
  assert.equal(relance.articles.length, 1);
  assert.equal((await presseDuDossier('d-introuvable')).statut, 404);
  // Le lien public d'un projet lit ce qui est gardé, sans rien lancer.
  assert.equal(presseGardee('d-presse')[0].titre, 'Pillé');
  assert.deepEqual([presseGardee('d-vide'), presseGardee(null)], [[], []]);
});

test('un article masqué disparaît pour le client, reste grisé pour l\'équipe, et survit à une relance', async () => {
  Records.create('Deal', { deal_id: 'd-masque', lots: [{ lot: { locataire_nom: { valeur: 'K-Way' }, adresse: { valeur: { ville: 'Quimper' } } } }] });
  const lignes = '2026-10-17 | Ouest-France | Pillé | https://www.ouest-france.fr/a | x\n2026-10-27 | Ouest-France | Rouvert | https://www.ouest-france.fr/b | y';
  const chercher = async () => ({ final: lignes, sources: [{ url: 'https://www.ouest-france.fr/a' }, { url: 'https://www.ouest-france.fr/b' }] });
  await presseDuDossier('d-masque', { lancer: true, attendre: true, chercher });
  assert.equal(masquerArticle('d-masque', 'https://www.ouest-france.fr/a').ok, true);
  assert.deepEqual(presseGardee('d-masque').map((a) => a.titre), ['Rouvert']);
  assert.deepEqual((await presseDuDossier('d-masque')).articles.map((a) => [a.titre, a.masque]), [['Rouvert', false], ['Pillé', true]]);
  await presseDuDossier('d-masque', { relancer: true, attendre: true, chercher });
  assert.deepEqual(presseGardee('d-masque').map((a) => a.titre), ['Rouvert']);
  masquerArticle('d-masque', 'https://www.ouest-france.fr/a', false);
  assert.equal(presseGardee('d-masque').length, 2);
  assert.equal(masquerArticle('d-masque', 'https://ailleurs.fr/z').statut, 404);
});
