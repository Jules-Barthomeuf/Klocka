import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phraseDe, equipeDuPlateau, recitDe, clientsDeLaSemaine, noterPouls, _viderPouls } from './plateau.js';

const noms = { dossier: (id) => (id === 'd1' ? 'KFC - Lyon' : null), projet: () => null, client: (id) => (id === 'c1' ? 'Bruno Thierry' : null) };

test('la phrase : ce que dit l\'écran passe devant ce que dit la page', () => {
  assert.equal(phraseDe({ page: 'Analyse', url: 'http://x/Dossiers?deal_id=d1' }, noms), "est en train d'analyser le dossier « KFC - Lyon »");
  assert.equal(phraseDe({ page: 'Analyse', url: 'http://x/Dossiers?nouveau=1' }, noms), 'est en train de rentrer un dossier');
  assert.equal(phraseDe({ page: 'AdminClients', url: 'http://x/Clients?client=c1' }, noms), 'est en train de gérer la relation client avec Bruno Thierry');
  assert.equal(phraseDe({ page: 'Prospection', url: 'http://x/Prospection', activite: 'est en train de passer un appel avec Agence Martin à Nancy' }, noms), 'est en train de passer un appel avec Agence Martin à Nancy');
  assert.equal(phraseDe({ page: 'Inconnue' }, noms), 'est en train de travailler sur Klocka');
});

test("l'équipe : en ligne, ce qu'il fait ; sinon le récit de sa dernière connexion ; trois mails liés au plus", () => {
  const t = Date.parse('2026-12-13T10:00:00Z');
  const personnes = [{ email: 'maxime.p@klocka.immo', prenom: 'Maxime' }, { email: 'nora.l@klocka.immo', prenom: 'Nora' }, { email: 'coralie.g@klocka.immo', prenom: 'Coralie' }, { email: 'paul.dz@klocka.immo', prenom: 'Paul' }];
  const pouls = new Map([['maxime.p@klocka.immo', { page: 'Prospection', url: null, activite: 'est en train de passer un appel avec X à Nancy', vu_ms: t - 30000, depuis_ms: t - 4 * 60000 }]]);
  const pages = [
    { par: 'nora.l@klocka.immo', page: 'Analyse', url: 'http://x/Dossiers?deal_id=d1', le: '2026-12-13T09:55:00Z' },
    // Coralie, vendredi : 20 min sur un dossier, 5 min de prospection, le Dashboard (sans intérêt).
    { par: 'coralie.g@klocka.immo', page: 'DashboardEquipe', url: null, le: '2026-12-11T14:00:00Z' },
    { par: 'coralie.g@klocka.immo', page: 'Prospection', url: null, le: '2026-12-11T14:01:00Z' },
    { par: 'coralie.g@klocka.immo', page: 'Analyse', url: 'http://x/Dossiers?deal_id=d1', le: '2026-12-11T14:06:00Z' },
    { par: 'coralie.g@klocka.immo', page: 'SuiviTransactions', url: null, le: '2026-12-11T14:26:00Z' },
    // Paul : venu il y a deux mois, hors du plateau.
    { par: 'paul.dz@klocka.immo', page: 'Prospection', url: null, le: '2026-10-01T09:00:00Z' },
  ];
  const appels = [{ par: 'coralie.g@klocka.immo', le: '2026-12-11T14:03:00Z', agent: 'Agence du Port' }];
  const mails = [1, 2, 3, 4].map((n) => ({ compte: 'coralie.g@klocka.immo', de: `Nicolas Lardeux <n${n}@agence.fr>`, objet: `Murs ${n}`, date: `2026-12-13T0${n}:00:00Z` }))
    .concat([{ compte: 'coralie.g@klocka.immo', de: 'x@klocka.immo', objet: 'Interne', date: '2026-12-13T09:00:00Z', interne: true }, { compte: 'coralie.g@klocka.immo', de: 'Vieux <v@x.fr>', objet: 'Hier', date: '2026-12-12T08:00:00Z' }]);
  const l = equipeDuPlateau({ personnes, pages, appels, mails, pouls, noms, t });
  assert.deepEqual(l.map((x) => [x.prenom, x.en_ligne]), [['Maxime', true], ['Nora', true], ['Coralie', false]]);
  assert.equal(l[0].depuis, '4 min');
  assert.match(l[1].phrase, /^est en train d'analyser le dossier « KFC - Lyon »$/);
  assert.equal(l[2].phrase, "a appelé Agence du Port, analysé le dossier « KFC - Lyon » et prospecté des agents");
  assert.equal(l[2].derniere.le, '2026-12-11T14:00:00.000Z');
  assert.deepEqual(l[2].liens.map((x) => [x.qui, x.texte, x.sujet]), [['Nicolas Lardeux', 'a envoyé un mail à Coralie', 'Murs 4'], ['Nicolas Lardeux', 'a envoyé un mail à Coralie', 'Murs 3'], ['Nicolas Lardeux', 'a envoyé un mail à Coralie', 'Murs 2']]);
  assert.equal(recitDe([]), 'a ouvert Klocka');
  assert.equal(recitDe(['suivre les transactions']), 'a suivi les transactions');
});

test('le pouls : réservé à l\'équipe, et la durée court tant que l\'activité ne change pas', () => {
  _viderPouls();
  assert.equal(noterPouls({ email: 'client@x.fr', role: 'user' }, { page: 'Dashboard' }), false);
  assert.equal(noterPouls({ email: 'Nora.L@klocka.immo', role: 'admin' }, { page: 'Prospection' }, 1000), true);
  _viderPouls();
});

test('les clients de la semaine : connexions, temps, ce qu\'ils ont regardé, leurs questions', () => {
  const t = Date.parse('2026-12-13T10:00:00Z');
  const pages = [
    { par: 'a@x.fr', page: 'SimulateurRentabilite', url: 'http://x/Simulateur', le: '2026-12-10T09:00:00Z' },
    { par: 'a@x.fr', page: 'ProjetDetail', url: 'http://x/ProjetDetail?id=p1', le: '2026-12-10T09:05:00Z' },
    { par: 'a@x.fr', page: 'MesProjets', url: 'http://x/MesProjets', le: '2026-12-10T09:20:00Z' },
  ];
  const [c] = clientsDeLaSemaine({ pages, questions: new Map([['a@x.fr', 2]]), noms: new Map([['a@x.fr', 'Anne']]), projets: new Map([['p1', 'Pharmacie Nice']]), t });
  assert.equal(c.nom, 'Anne');
  assert.equal(c.en_ce_moment, false);
  assert.match(c.resume, /^1 connexion, /);
  assert.match(c.resume, /« Pharmacie Nice » \(15 min\)/);
  assert.match(c.resume, /2 questions posées à l'IA/);
});
