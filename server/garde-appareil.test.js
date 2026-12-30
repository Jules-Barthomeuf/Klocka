import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUREE_MS, aRendre, alleger, changeDeCompte, gardable } from '../src/lib/garde-appareil.js';
import { cheminInterne } from '../src/lib/chemin-interne.js';
import { estEcriture } from '../src/lib/query-client.js';

const DOSSIERS = ['preanalyse-pipeline', 'page', 1, '', 'tous', 'activite'];

test('seules les listes prévues se gardent : première page, sans recherche', () => {
  assert.ok(gardable(DOSSIERS));
  assert.ok(gardable(['all-projects', 'pages', '', 'tous', 'recents', 'all']));
  assert.ok(gardable(['haka-competences', 'chat']));
  for (const k of [['preanalyse-pipeline', 'page', 2, '', 'tous', 'activite'], ['preanalyse-pipeline', 'page', 1, 'dupont', 'tous', 'activite'], ['preanalyse-pipeline'],
    ['all-projects', 'pages', 'lyon', 'tous'], ['crm-page', 'client', 'v1', 'martin'], ['agent-ia-listes', 'x'], ['mode-appel-file', 'x'], ['all-projects'], ['all-users'], ['current-user'], ['k-conversations'], 'texte', null]) assert.ok(!gardable(k), JSON.stringify(k));
});

test('une liste ne revient qu\'à son compte, à la même version, dans les 24 h', () => {
  const maintenant = 10 * DUREE_MS;
  const l = (x) => ({ id: 'x', compte: 'a', version: 'v1', cle: DOSSIERS, le: maintenant - 1000, donnees: {}, ...x });
  const rendues = (x, qui = 'a') => aRendre([l(x)], { compte: qui, version: 'v1', maintenant }).length;
  assert.equal(rendues({}), 1);
  assert.equal(rendues({}, 'b'), 0);
  assert.equal(rendues({}, null), 0);
  assert.equal(rendues({ version: 'v0' }), 0);
  assert.equal(rendues({ le: maintenant - DUREE_MS }), 0);
  assert.equal(rendues({ le: maintenant + 5000 }), 0);
  assert.equal(rendues({ cle: ['all-users'] }), 0);
});

test('une liste défilée ne garde que sa première page', () => {
  assert.deepEqual(alleger({ pages: [1, 2, 3], pageParams: [1, 2, 3] }), { pages: [1], pageParams: [1] });
  const simple = { dossiers: [] };
  assert.equal(alleger(simple), simple);
});

test('connexion et déconnexion vident l\'appareil, pas le reste', () => {
  assert.ok(changeDeCompte('POST', '/api/auth/logout'));
  assert.ok(changeDeCompte('post', '/api/auth/connexion'));
  for (const c of ['/api/auth/updateMe', '/api/auth/en-tant-que', '/api/auth/agenda/deconnecter']) assert.ok(!changeDeCompte('POST', c), c);
  assert.ok(!changeDeCompte('GET', '/api/auth/me'));
});

test('ouvrir un dossier ne périme pas toutes les autres pages ; le modifier, si', () => {
  assert.ok(!estEcriture('POST', '/api/preanalyse/dossiers/abc/ouvert'));
  assert.ok(estEcriture('PATCH', '/api/preanalyse/dossiers/abc'));
});

test('un lien interne s\'ouvre dans l\'application ; un fichier, un autre site ou la même page restent au navigateur', () => {
  const ici = 'https://app.klocka.immo/Dossiers?x=1';
  assert.equal(cheminInterne('/Projets?id=3', ici), '/Projets?id=3');
  assert.equal(cheminInterne('https://app.klocka.immo/CRM', ici), '/CRM');
  assert.equal(cheminInterne('/Brief', ici), '/Brief');
  assert.equal(cheminInterne('/Appeler', ici), null);
  for (const l of ['/Dossiers?deal_id=2', 'https://exemple.fr/Projets', '/api/fichier/Projets', '/uploads/a.pdf', '/PageQuiNExistePas', 'mailto:a@b.fr', 'javascript:void(0)', '/Projets#session=abc']) assert.equal(cheminInterne(l, ici), null, l);
});
