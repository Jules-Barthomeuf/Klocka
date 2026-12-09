// Le mode présentation (8 déc. 2026) : devant un client, l'onglet ne doit montrer que le projet présenté.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADRESSE_PRESENTATION, compteEnPresentation, gardePresentation, projetsPourPresentation } from './mode-presentation.js';
import { filtrerListe, verdictAcces } from './acces-entites.js';

const ADMIN = { id: 'a1', email: 'equipe@klocka.immo', role: 'admin', gere: true };
const PROJETS = [
  { id: 'p1', client_email: 'marie@exemple.fr', client_emails: ['marie@exemple.fr'] },
  { id: 'p2', client_email: 'paul@exemple.fr', created_by: 'equipe@klocka.immo', admin_principal: 'equipe@klocka.immo' },
];

test("l'admin qui présente devient un client, les autres comptes ne changent pas", () => {
  const c = compteEnPresentation(ADMIN, 'p1');
  assert.equal(c.role, 'user');
  assert.equal(c.email, ADRESSE_PRESENTATION);
  assert.equal(compteEnPresentation(ADMIN, null), ADMIN);
  const client = { id: 'u', email: 'marie@exemple.fr', role: 'user' };
  assert.equal(compteEnPresentation(client, 'p2'), client);
  assert.equal(compteEnPresentation(null, 'p1'), null);
});

test('il ne voit que le projet présenté, sans adresse de vrai client', () => {
  const c = compteEnPresentation(ADMIN, 'p1');
  const vus = projetsPourPresentation(c, filtrerListe(c, 'Project', PROJETS));
  assert.deepEqual(vus.map((p) => p.id), ['p1']);
  assert.ok(!JSON.stringify(vus).includes('marie'));
  assert.equal(PROJETS[0].client_email, 'marie@exemple.fr');
  assert.equal(verdictAcces(c, 'Deal').ok, false);
  assert.deepEqual(filtrerListe(compteEnPresentation(ADMIN, 'inconnu'), 'Project', PROJETS), []);
});

test("rien ne s'enregistre pendant la présentation", () => {
  const passer = (method, originalUrl, entete = 'p1', compte = ADMIN) => {
    const r = { suite: false, statut: 200, corps: null };
    const res = { status(s) { r.statut = s; return res; }, json(c) { r.corps = c; return res; } };
    gardePresentation(() => compte)({ method, originalUrl, headers: entete ? { 'x-klocka-presentation': entete } : {}, body: {} }, res, () => { r.suite = true; });
    return r;
  };
  assert.equal(passer('GET', '/api/entities/Project').suite, true);
  assert.equal(passer('POST', '/api/entities/Resource/filter').suite, true);
  assert.equal(passer('PUT', '/api/entities/Project/p1').statut, 403);
  assert.equal(passer('POST', '/api/auth/photo').statut, 403);
  assert.deepEqual(passer('POST', '/api/simulateur/activite').corps, { suivi: false });
  assert.equal(passer('POST', '/api/auth/updateMe').corps.role, 'user');
  assert.equal(passer('PUT', '/api/entities/Project/p1', null).suite, true);
  assert.equal(passer('PUT', '/api/entities/Project/p1', 'p1', { role: 'user' }).suite, true);
});
