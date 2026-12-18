// Les nouveaux agents : la page de résultats lue (le modèle joué ici), les quatre étiquettes posées par le code, « Ajouter »
// au carnet avec les annonces, puis le premier mail écrit depuis l'annonce et envoyé une fois.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-nouveaux-'));
const N = await import('./nouveaux-agents.js');
const { Records } = await import('../db.js');
const Mails = await import('./mails.js');
const JULES = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules B' };

const BASE = {
  crm: [
    { id: 'c1', nom: 'Sophie Martin', telephone: '06 11 22 33 44', emails: ['s.martin@riviera-commerce.fr'], entreprise: 'Riviera Commerce', ville: 'Nice', spoc: 'Nora', statut: '', fiches_recues: 3 },
    { id: 'c2', nom: 'Luc Bernard', telephone: '06 55 66 77 88', emails: ['luc@cabinet-bernard.fr'], entreprise: 'Cabinet Bernard', ville: 'Paris', spoc: 'Maxime', statut: 'En discussion', fiches_recues: 0 },
  ],
  carnet: [{ id: 'k1', nom: 'Anne Petit', telephones: ['07 00 00 00 01'], emails: [], agence: 'Petit Immo', ville: 'Lyon', journal: [] }],
  agences: [{ id: 'g1', nom: 'Arthur Loyd Paris', telephone: '01 44 44 44 44', site: 'https://www.arthur-loyd.com', ville: 'Paris', agents: [] }],
  ficheEnvoyee: () => false,
};

test('les quatre étiquettes : téléphone, site web, puis nom et ville', () => {
  assert.equal(N.etiquetteDe({ agent: 'Sophie Martin', agence: 'Riviera Commerce', telephone: '0611223344', ville: 'Nice' }, BASE).etiquette, 'envoie', 'nous envoie des fiches : à laisser');
  const luc = N.etiquetteDe({ agent: 'Bernard Luc', agence: 'Cabinet Bernard', ville: 'Paris 8e' }, BASE);
  assert.equal(luc.etiquette, 'en_base', 'le même nom dans l\'autre sens, la même agence : en base, sans fiche');
  assert.match(luc.raison, /suivi par Maxime/);
  assert.equal(N.etiquetteDe({ agent: 'Anne Petit', agence: 'Autre', telephone: '07 00 00 00 01', ville: 'Lyon' }, BASE).etiquette, 'en_base', 'au carnet par son numéro');
  const autre = N.etiquetteDe({ agent: 'Claire Dubois', agence: 'Arthur Loyd', site_agence: 'arthur-loyd.com/paris', ville: 'Paris' }, BASE);
  assert.equal(autre.etiquette, 'agence_connue', 'l\'agence reconnue par son site, pas l\'agent');
  assert.match(autre.raison, /même site/);
  assert.equal(N.etiquetteDe({ agent: 'Paul Neuf', agence: 'Riviera Commerce', ville: 'Nice' }, BASE).etiquette, 'agence_connue', 'même agence, même ville');
  assert.equal(N.etiquetteDe({ agent: 'Paul Neuf', agence: 'Riviera Commerce', ville: 'Bordeaux' }, BASE).etiquette, 'inconnu', 'un homonyme d\'agence dans une autre ville');
  assert.equal(N.etiquetteDe({ agent: 'Jean Inconnu', agence: 'Nouvelle Agence', ville: 'Marseille' }, BASE).etiquette, 'inconnu');
  assert.equal(N.etiquetteDe({ agent: '', agence: 'Arthur Loyd', telephone: '01 44 44 44 44', ville: 'Paris' }, BASE).etiquette, 'en_base', 'une agence sans agent nommé, déjà chez nous');
  assert.equal(N.etiquetteDe({ agent: 'Anne Petit', agence: 'Petit Immo', ville: 'Lyon' }, { ...BASE, ficheEnvoyee: (f) => f.id === 'k1' }).etiquette, 'envoie', 'une fiche reçue au carnet');
});

test('le premier mail cite l\'annonce : type, ville, prix, loyer et rendement', () => {
  const f = { nom: 'Claire Dubois', ville: 'Paris', nouvelles_annonces: [
    { type: 'bureaux', ville: 'Paris', prix: 2000000, vue_le: '2026-12-17T10:00:00Z' },
    { type: 'murs_loues', ville: 'Paris 11e', prix: 850000, loyer: 48000, rendement: 5.6, vue_le: '2026-12-16T10:00:00Z' },
  ] };
  const m = N.mailPremierContact(f, { prenom: 'Claire' });
  assert.equal(m.objet, 'Votre annonce de murs loués à Paris 11e');
  assert.match(m.corps, /^Bonjour Claire,/);
  assert.match(m.corps, /murs commerciaux loués à Paris 11e, à 850 k€ avec un loyer de 48 k€ par an \(5,6 %\)/);
  assert.match(m.corps, /\(5,6 %\)\. Je travaille chez Klocka/, 'l\'annonce et la présentation dans le même paragraphe');
  assert.match(m.corps, /travailler régulièrement à Paris\./, 'la ville sans son arrondissement');
  assert.match(m.corps, /toujours disponible/);
  assert.match(m.corps, /\{signature\}$/);
  assert.equal(N.mailPremierContact({ nom: 'Agence X', nouvelles_annonces: [] }).objet, 'Klocka : investisseur en murs commerciaux');
});

test('« Analyser » puis « Ajouter » puis le premier mail, une seule fois', async () => {
  const page = { url: 'https://www.bureauxlocaux.com/vente/murs-commerciaux/paris', titre: 'Murs commerciaux Paris', texte: 'Murs loués 850 000 €', liens: [{ href: 'https://www.bureauxlocaux.com/annonce/123456', texte: 'Murs loués Paris 11e' }, { href: 'https://www.bureauxlocaux.com/annonce/123457', texte: 'Murs libres' }] };
  const lire = async () => ({ annonces: [
    { titre: 'Murs loués Paris 11e', lien: 1, ville: 'Paris 11e', type: 'murs_loues', prix: 850000, loyer: 48000, agence: 'Dubois Commerces', agent: 'Claire Dubois', telephone: '06 99 88 77 66', email: 'claire@dubois-commerces.fr' },
    { titre: 'Murs libres Paris 15e', lien: 2, ville: 'Paris 15e', type: 'murs_libres', prix: 400000, agence: 'Dubois Commerces', agent: 'Claire Dubois', telephone: '06 99 88 77 66' },
    { titre: 'Annonce sans agence', lien: 0, ville: 'Paris', type: 'autre', prix: 100000, agence: '', agent: '' },
  ] });
  const r = await N.analyserPage(JULES, page, { lire, base: { crm: [], carnet: [], agences: [], ficheEnvoyee: () => false } });
  assert.equal(r.annonces.length, 2, 'une annonce sans agence ni agent ne sert à rien');
  assert.deepEqual(r.compte, { inconnu: 1, agence_connue: 0, en_base: 0, envoie: 0 }, 'compté par agent : Claire Dubois, deux annonces');
  assert.equal(r.annonces[0].lien, 'https://www.bureauxlocaux.com/annonce/123456');
  assert.equal(r.annonces[0].rendement, 5.6);

  const a = await N.ajouter(JULES, r.annonces.map((x) => x.cle));
  assert.deepEqual([a.ok, a.ajoutes, a.crees], [true, 1, 1], 'deux annonces du même agent : une seule fiche');
  const f = Records.get('AgentImmo', a.ids[0]);
  assert.equal(f.nouvelles_annonces.length, 2);
  assert.ok(f.nouveau_le);
  const encore = await N.ajouter(JULES, [r.annonces[0].cle]);
  assert.deepEqual([encore.crees, encore.completes], [0, 1], 'ajouter de nouveau complète la fiche');
  assert.equal(Records.get('AgentImmo', a.ids[0]).nouvelles_annonces.length, 2, 'une annonce n\'est gardée qu\'une fois');

  const liste = await N.nouveaux();
  assert.equal(liste.a_ecrire.length, 1);
  const x = liste.a_ecrire[0];
  assert.equal(x.email, 'claire@dubois-commerces.fr');
  assert.match(x.mail.corps, /Bonjour Claire,/);

  const partis = [];
  Mails.brancherEnvoiPourTests(async (m) => { partis.push(m); return { success: true }; });
  const e = await N.envoyerPremier(JULES, { agent_id: x.id, a: x.email, objet: x.mail.objet, corps: x.mail.corps });
  assert.equal(e.ok, true);
  assert.equal(partis.length, 1);
  assert.match(partis[0].body, /Jules B\nKlocka/, 'la signature de qui envoie');
  assert.ok(Records.get('AgentImmo', x.id).premier_mail_le);
  assert.ok(Records.get('AgentImmo', x.id).dernier_mail_le, 'le mail compte comme un contact pour les relances');
  const deux = await N.envoyerPremier(JULES, { agent_id: x.id, a: x.email, objet: 'x', corps: 'y' });
  assert.equal(deux.ok, false, 'le premier mail ne part qu\'une fois');
  const apres = await N.nouveaux();
  assert.deepEqual([apres.a_ecrire.length, apres.ecrits.length], [0, 1]);
  assert.equal(N.retirer(x.id).ok, true);
  assert.equal((await N.nouveaux()).ecrits.length, 0);
  Mails.brancherEnvoiPourTests(null);
});

test('le premier mail refuse un canevas pas fini et une adresse manquante', async () => {
  const f = Records.create('AgentImmo', { nom: 'Marc Test', emails: [], telephones: [], nouveau_le: new Date().toISOString(), nouvelles_annonces: [] });
  assert.equal((await N.envoyerPremier(JULES, { agent_id: f.id, a: '', objet: 'o', corps: 'c' })).ok, false);
  const r = await N.envoyerPremier(JULES, { agent_id: f.id, a: 'marc@test.fr', objet: 'o', corps: 'Bonjour {prenom}' });
  assert.match(r.error, /À compléter/);
});

test("les fiches ouvertes une à une : un seul appel, l'extrait garde qui publie, le lien est celui de la fiche", async () => {
  const bavard = Array.from({ length: 200 }, (_, i) => `Paragraphe de description numéro ${i} sur le quartier et ses commerces de bouche.`).join('\n');
  const texte = `Murs commerciaux loués à Lyon\n420 000 €\n${bavard}\nAnnonce publiée par\nCabinet Rhône Commerces\nPaul Girard, négociateur\nVoir les annonces similaires`;
  const extrait = N.extraitDeFiche(texte);
  assert.ok(extrait.length <= 4000);
  assert.match(extrait, /Murs commerciaux loués à Lyon/);
  assert.match(extrait, /Cabinet Rhône Commerces/);
  assert.match(extrait, /Paul Girard/);
  let appels = 0; let vu = '';
  const lire = async ({ prompt }) => { appels += 1; vu = prompt; return { annonces: [
    { fiche: 1, titre: 'Murs loués Lyon 3e', ville: 'Lyon 3e', type: 'murs_loues', prix: 420000, loyer: 25000, agence: 'Cabinet Rhône Commerces', agent: 'Paul Girard' },
    { fiche: 2, titre: 'Murs loués Lyon 7e', ville: 'Lyon 7e', type: 'murs_loues', prix: 310000, loyer: 0, agence: 'Rhône Immo Pro', agent: '' },
  ] }; };
  const page = { url: 'https://annonces.exemple.test/lyon', texte: 'Murs commerciaux loués à Lyon\nMurs commerciaux loués à Lyon', liens: [],
    fiches: [{ url: 'https://annonces.exemple.test/a/1', texte }, { url: 'https://annonces.exemple.test/a/2', texte: 'Murs loués Lyon 7e\nRhône Immo Pro' }] };
  const r = await N.analyserPage(JULES, page, { lire, base: { crm: [], carnet: [], agences: [], ficheEnvoyee: () => false } });
  assert.equal(appels, 1);
  assert.match(vu, /=== FICHE 2 \(https:\/\/annonces\.exemple\.test\/a\/2\)/);
  assert.equal(r.annonces.length, 2);
  const paul = r.annonces.find((a) => a.agent === 'Paul Girard');
  assert.equal(paul.lien, 'https://annonces.exemple.test/a/1');
  assert.equal(paul.etiquette, 'inconnu');
});

test("un agent, une carte : les trois annonces d'Arthur Huyghe font un seul agent, même si une seule porte son numéro", async () => {
  const lire = async () => ({ annonces: [
    { fiche: 1, titre: 'Murs Lyon 2e', ville: 'Lyon (2e)', type: 'murs_loues', prix: 500000, agence: 'Huyghe Immobilier', agent: 'Arthur Huyghe', telephone: '06 12 34 56 78' },
    { fiche: 2, titre: 'Murs Lyon 6e', ville: 'Lyon (6e)', type: 'murs_loues', prix: 600000, agence: 'Huyghe Immobilier', agent: 'Arthur Huyghe' },
    { fiche: 3, titre: 'Murs Lyon 1er', ville: 'Lyon (1er)', type: 'murs_loues', prix: 700000, agence: 'Huyghe Immobilier', agent: 'Arthur Huyghe' },
  ] });
  const fiches = [1, 2, 3].map((n) => ({ url: `https://huyghe.exemple.test/a/${n}`, texte: `Annonce ${n}\nArthur Huyghe` }));
  const r = await N.analyserPage(JULES, { url: 'https://huyghe.exemple.test/liste', texte: 'Liste', liens: [], fiches }, { lire, base: { crm: [], carnet: [], agences: [], ficheEnvoyee: () => false } });
  assert.equal(r.annonces.length, 3);
  assert.equal(r.agents.length, 1);
  assert.equal(r.agents[0].cles.length, 3);
  assert.equal(r.agents[0].telephone, '06 12 34 56 78');
  assert.equal(r.compte.inconnu, 1);
});
