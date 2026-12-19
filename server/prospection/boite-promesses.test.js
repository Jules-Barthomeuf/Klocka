// La boîte des fiches promises (19 déc. 2026, Jules) : qui a vraiment appelé, la règle « peut-être », le mail préparé.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-boite-promesses-'));
const { appelantDe } = await import('./appelant.js');
const P = await import('./fiches-promises.js');
const B = await import('./boite-promesses.js');

test('appelantDe : la transcription dit qui parle, même enregistrée sur un autre compte', () => {
  const x = { par: 'nora.l@klocka.immo', transcription: 'Pour que vous puissiez me transmettre la fiche. Oui, donc c\'est maxime.p@klocka.immo. Voilà.' };
  const a = appelantDe(x);
  assert.equal(a.qui, 'Maxime');
  assert.equal(a.compte, 'Nora');
  assert.equal(a.comment, 'transcription');
  // Un nom épelé.
  assert.equal(appelantDe({ par: 'jules.b@klocka.immo', transcription: 'Madame Guillaud, G-U-I-L-L-A-U-D, de chez Klocka.' }).qui, 'Coralie');
  // Sans indice dans un enregistrement : le compte, dit comme tel.
  const sans = appelantDe({ par: 'coralie.g@klocka.immo', transcription: 'Oui bonjour, c\'est pour les locaux commerciaux.' });
  assert.deepEqual([sans.qui, sans.comment], ['Coralie', 'compte']);
  // Un récit tapé n'est pas un enregistrement ; le résumé peut le dire.
  assert.equal(appelantDe({ par: 'jules.b@klocka.immo', transcription: 'Résumé de l\'appel par l\'analyste (…) : a un bien', resume: 'Coralie a promis un mail.' }).qui, 'Coralie');
  assert.equal(appelantDe({ par: 'jules.b@klocka.immo', transcription: 'Résumé de l\'appel par l\'analyste (…) : a un bien' }).comment, 'pas_enregistre');
});

test('peutEtreDe : « j\'en ai de temps en temps », « il faut que je regarde » ; jamais une phrase de l\'équipe', () => {
  assert.equal(P.peutEtreDe({ issue: 'veut_mail', citations: { biens: 'J\'en ai, j\'en ai, de temps en temps, oui.' } })?.genre, 'peut_etre');
  assert.ok(P.peutEtreDe({ issue: 'veut_mail', resume: 'Il faut que je regarde ça, là, je n\'ai pas tout de tête.' }));
  assert.ok(P.peutEtreDe({ issue: 'a_rappeler', resume: 'L\'agent traite parfois des locaux commerciaux avec locataire en place.' }));
  assert.equal(P.peutEtreDe({ issue: 'veut_mail', resume: 'Nora a présenté notre recherche pour un portefeuille d\'investisseurs.' }), null);
  assert.equal(P.peutEtreDe({ issue: 'veut_mail', resume: 'Maxime a présenté nos critères, il en a de temps en temps.' }), null);
  // Une porte fermée ou un répondeur ne comptent pas.
  assert.equal(P.peutEtreDe({ issue: 'pas_interesse', resume: 'J\'en ai de temps en temps.' }), null);
});

test('fichesPromises : « peut-être » seulement à la demande ; une fiche contact n\'est pas une fiche', () => {
  const carnet = [{ id: 'a1', nom: 'Gregory Hevin' }, { id: 'a2', nom: 'Sandra Lescieux' }];
  const appels = [
    { id: 'x1', agent_id: 'a1', le: '2026-12-01T10:00:00Z', issue: 'veut_mail', par: 'coralie.g@klocka.immo', citations: { biens: 'J\'en ai, de temps en temps, oui.' } },
    { id: 'x2', agent_id: 'a2', le: '2026-12-01T10:00:00Z', issue: 'veut_mail', par: 'coralie.g@klocka.immo', citations: { prochaine_etape: 'Moi aussi, je vous envoie ma fiche contact.' } },
  ];
  assert.equal(P.fichesPromises({ appels, carnet, jour: '2026-12-19' }).lignes.length, 0);
  const r = P.fichesPromises({ appels, carnet, jour: '2026-12-19', avecPeutEtre: true });
  assert.deepEqual(r.lignes.map((l) => [l.agent_id, l.genre, l.appel_id]), [['a1', 'peut_etre', 'x1']]);
  assert.equal(r.peut_etre, 1);
});

test('le mail : la date, ce qu\'il avait évoqué, madame ou monsieur seulement quand le prénom le dit', () => {
  const m = B.mailDeLaPromesse({ nom: 'Laura Delhomel', le: '2026-10-19', genre: 'interesse', biens: ['Boutique de fleuriste, 38 m², réserve de 24 m², 235 000 €'], a: 'laura@agence.fr' });
  assert.equal(m.objet, 'Suite à notre échange du 19 octobre');
  assert.match(m.corps, /^Bonjour madame,\n/);
  assert.match(m.corps, /Nous nous étions appelés le 19 octobre et vous aviez évoqué ce bien : boutique de fleuriste\./);
  assert.match(m.corps, /Pour rappel, je travaille pour un portefeuille d'investisseurs privés/);
  assert.match(m.corps, /Bien à vous,$/);
  assert.match(B.mailDeLaPromesse({ nom: 'Agence du Port', le: '2026-12-01', genre: 'peut_etre', phrase: 'Il faut que je regarde.' }).corps, /^Bonjour,\n[\s\S]*1er décembre et vous m'aviez dit : « Il faut que je regarde »\./);
  // Un résumé à la troisième personne ne se cite pas.
  assert.match(B.evoqueDe({ genre: 'peut_etre', phrase: 'L\'agent fait le tour avec ses collègues.' }), /^vous deviez regarder si vous aviez des murs commerciaux loués/);
  assert.match(B.evoqueDe({ genre: 'interesse', biens: ['Deux locaux commerciaux à 199 000 €'] }), /^vous aviez évoqué deux locaux commerciaux à 199 000 €$/);
  // Un bien « sans détail » ne se cite pas.
  assert.match(B.evoqueDe({ genre: 'interesse', biens: ['un bien intéressant, sans détail donné'] }), /un bien qui pouvait nous intéresser/);
});

test('cartesDeLaBoite : sept jours au moins, un appel de l\'équipe, le mail parti en fin de liste, écarté hors de la boîte', () => {
  const ligne = (id, le, jours) => ({ cle: `agent:${id}`, agent_id: id, nom: `Agent ${id}`, genre: 'promis', phrase: 'Je vous envoie la fiche.', le, jours, appel_id: `x${id}` });
  const lignes = [ligne('a', '2026-12-17', 2), ligne('b', '2026-12-01', 18), ligne('c', '2026-11-20', 29), ligne('d', '2026-11-10', 39), ligne('e', '2026-11-05', 44)];
  const appels = new Map([
    ['xa', { par: 'coralie.g@klocka.immo' }], ['xb', { par: 'coralie.g@klocka.immo' }], ['xc', { par: 'paul.dz@klocka.immo' }],
    ['xd', { par: 'maxime.p@klocka.immo' }], ['xe', { par: 'nora.l@klocka.immo' }],
  ]);
  const carnet = new Map([['b', { emails: ['jules.btmf@gmail.com', 'b@agence.fr'] }], ['d', { emails: ['d@agence.fr'] }]]);
  const mails = [
    { genre: 'promesse', agent_id: 'd', etat: 'envoye', cree_le: '2026-12-18T09:00:00Z', envoye_le: '2026-12-18T09:00:00Z', par: 'maxime.p@klocka.immo' },
    { genre: 'promesse', agent_id: 'e', etat: 'ecarte', cree_le: '2026-12-18T09:00:00Z' },
  ];
  const c = B.cartesDeLaBoite({ lignes, appels, carnet, mails });
  assert.deepEqual(c.map((x) => x.agent_id), ['b', 'd']);
  assert.equal(c[0].email, 'b@agence.fr');
  assert.equal(c[0].mail.a, 'b@agence.fr');
  assert.equal(c[0].groupe, 'A promis d\'envoyer');
  assert.ok(c[1].envoye_le);
  // Un local seulement vide n'est pas une carte.
  assert.equal(B.seulementVide('On a un local vide actuellement.'), true);
  assert.equal(B.seulementVide('Il est actuellement loué à 850 euros.'), false);
});

test('liste figée : même ordre, mail écrit, envoyé ou écarté depuis le jour de la liste', async () => {
  const { cartesDeLaListe, lireListe } = await import('./boite-promesses.js');
  const liste = { fige_le: '2026-12-18', lignes: [
    { rang: 1, genre: 'bien', groupe: 'Bien cité', agent_id: 'a1', appel_id: 'x1', nom: 'B', le: '2026-12-11 10:00', dit: 'un retail park', a: 'b@x.fr', objet: 'Suite', corps: 'Bonjour,' },
    { rang: 2, genre: 'promis', groupe: 'A promis', agent_id: 'a2', appel_id: 'x2', nom: 'A', le: '2026-12-01 10:00', dit: 'deux fiches', a: '', objet: 'Suite', corps: 'Bonjour madame,' },
    { rang: 3, genre: 'peut_etre', groupe: 'Peut-être', agent_id: 'a3', appel_id: 'x3', nom: 'C', le: '2026-11-01 10:00', dit: 'peut-être', a: 'c@x.fr', objet: 'Suite', corps: 'Bonjour,' },
  ] };
  const mails = [
    { agent_id: 'a1', etat: 'envoye', cree_le: '2026-12-19T08:00:00Z', envoye_le: '2026-12-19T08:00:01Z', par: 'jules.b@klocka.immo' },
    { agent_id: 'a2', etat: 'envoye', cree_le: '2026-12-02T08:00:00Z' },
    { agent_id: 'a3', etat: 'ecarte', cree_le: '2026-12-19T09:00:00Z' },
  ];
  const c = cartesDeLaListe({ liste, mails });
  assert.deepEqual(c.map((x) => x.nom), ['B', 'A', 'C']);
  assert.equal(c[0].envoye_le, '2026-12-19T08:00:01Z');
  assert.equal(c[1].envoye_le, null, 'un mail d\'avant la liste ne compte pas');
  assert.equal(c[2].ecarte_le, '2026-12-19T09:00:00Z');
  assert.equal(c[1].mail.corps, 'Bonjour madame,');
  assert.equal(lireListe('/nulle/part'), null);
});

test('réécrire le mail : la demande et le mail partent au modèle, le mail revient complet', async () => {
  let vu = null;
  const lire = async ({ prompt, modele }) => { vu = { prompt, modele }; return { objet: 'Suite à notre échange', corps: 'Bonjour,\n\nPlus court.\n\nBien à vous,' }; };
  const r = await B.reecrireMail({ agent_id: 'a1', objet: 'Suite', corps: 'Bonjour,\n\nLong mail.\n\nBien à vous,', demande: 'plus court' }, { email: 'jules.b@klocka.immo' }, { lire });
  assert.equal(r.ok, true);
  assert.equal(r.corps, 'Bonjour,\n\nPlus court.\n\nBien à vous,');
  assert.match(vu.prompt, /plus court/);
  assert.match(vu.prompt, /Long mail/);
  assert.match(vu.modele, /haiku/);
  const vide = await B.reecrireMail({ agent_id: 'a1', objet: 'x', corps: 'y', demande: '  ' }, null, { lire });
  assert.equal(vide.ok, false);
});
