// Le Dashboard de l'équipe : les semaines, les fiches de la semaine, les clients à servir (sans IA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-dashboard-equipe-'));
const D = await import('./dashboard-equipe.js');

test('la semaine commence le lundi, et la précédente sept jours avant', () => {
  assert.deepEqual(D.semaines('2026-12-12'), { lundi: '2026-12-07', lundi_avant: '2026-11-30' });
  assert.deepEqual(D.semaines('2026-12-07'), { lundi: '2026-12-07', lundi_avant: '2026-11-30' });
});

test('les fiches de la semaine : les siennes seulement, cette semaine et la précédente', () => {
  const lignes = [
    { qui: 'Nora.L@klocka.immo', jour: '2026-12-08' }, { qui: 'nora.l@klocka.immo', jour: '2026-12-11' },
    { qui: 'nora.l@klocka.immo', jour: '2026-12-02' }, { qui: 'hugo@klocka.immo', jour: '2026-12-09' },
  ];
  assert.deepEqual(D.fichesDeLaSemaine(lignes, 'nora.l@klocka.immo', D.semaines('2026-12-12')), { cette_semaine: 2, semaine_derniere: 1 });
});

test('nos clients : les clients en cours de Twenty, ceux qui ont une stratégie d\'abord', () => {
  const lignes = [
    { id: 'a', name: 'Adrien MINA', groupe: 'CLIENTS_EN_COURS', budget: 500000, localisation: { addressCity: 'Lyon' }, statutClient: 'RECHERCHE', personnes: 'Paul De Zulueta, JulesB', updatedAt: '2026-12-10T10:00:00Z' },
    { id: 'b', name: 'Bruno THIRIET', groupe: 'CLIENTS_EN_COURS', budget: 800000, localisation: { addressStreet1: 'Bourgogne, France' }, updatedAt: '2026-11-01T10:00:00Z' },
    { id: 'c', name: 'Théo NUNES', groupe: 'CLIENTS_STAND_BY_ARCHIVEE', updatedAt: '2026-12-12T10:00:00Z' },
  ];
  const strategies = new Map([['nom:bruno thiriet', { resume: 'Murs de santé', le: '2026-12-12T09:00:00Z', exemple: true }]]);
  const l = D.nosClientsDe(lignes, strategies, (n) => `nom:${n.toLowerCase()}`);
  assert.deepEqual(l.map((x) => x.id), ['b', 'a']);
  assert.equal(l[0].lieu, 'Bourgogne');
  assert.equal(l[0].strategie.resume, 'Murs de santé');
  assert.equal(l[1].statut, 'En recherche');
  assert.deepEqual(l[1].suivi_par, ['Paul', 'JulesB']);
  assert.equal(l[1].cle, 'twenty:clients:a');
});

test('la courbe de la semaine : un compte par jour, rien pour les jours à venir', () => {
  const r = D.parJour(['2026-12-07', '2026-12-07', '2026-12-09', '2026-12-30'], { lundi: '2026-12-07', aujourdhui: '2026-12-10' });
  assert.deepEqual(r, [2, 0, 1, 0, null, null, null]);
});

test('la vue Clients du Dashboard : tous les clients, avec leur groupe, sans limite (16 déc. 2026)', async () => {
  const { nosClientsDe } = await import('./dashboard-equipe.js');
  const lignes = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, name: `Client ${i}`, groupe: ['CLIENTS_EN_COURS', 'CLIENTS_SIGNES', 'CLIENTS_STAND_BY_ARCHIVEE'][i % 3] }));
  lignes.push({ id: 'efface', name: 'Effacé', groupe: 'CLIENTS_EN_COURS', deletedAt: '2026-12-01' });
  assert.equal(nosClientsDe(lignes).length, 5);
  const tous = nosClientsDe(lignes, new Map(), (n) => n, { tous: true, limite: Infinity });
  assert.equal(tous.length, 14);
  assert.deepEqual([...new Set(tous.map((c) => c.groupe))].sort(), ['en_cours', 'pause', 'signes']);
});

test('parJourGlissant : les 30 derniers jours, le plus ancien d\'abord, aujourd\'hui en dernier', async () => {
  const { parJourGlissant } = await import('./dashboard-equipe.js');
  const r = parJourGlissant(['2026-12-17', '2026-12-17', { jour: '2026-11-18', n: 2 }, '2026-11-17', '2026-12-18'], '2026-12-17');
  assert.equal(r.length, 30);
  assert.equal(r[0], 2); // 18 nov.
  assert.equal(r[29], 2); // 17 déc.
  assert.equal(r.reduce((a, v) => a + v, 0), 4); // le 17 nov. et le 18 déc. hors fenêtre
});

test('agentsDe : Mes agents (une fiche ou « Dans Mes agents ») d\'abord, la dernière fiche en tête, le résumé du carnet au même mail', async () => {
  const { agentsDe } = await import('./dashboard-equipe.js');
  const v = agentsDe([
    { id: 'a', name: 'Ana Prospect', fichesRecues: 0 },
    { id: 'b', name: 'Bob Ancien', fichesRecues: 2, dernierEnvoi: '2026-11-01', eMail: { primaryEmail: 'BOB@x.fr' } },
    { id: 'c', name: 'Cléa Recente', fichesRecues: 1, dernierEnvoi: '2026-12-10' },
    { id: 'd', name: 'Dan Range', dansMesAgents: true },
  ], [{ id: 'k0', email: 'bob@x.fr', resume: 'Rappeler lundi', appels: 3 }]);
  assert.deepEqual(v.map((x) => x.id), ['c', 'b', 'd', 'a']);
  assert.deepEqual(v.map((x) => x.mes), [true, true, true, false]);
  assert.equal(v[1].resume, 'Rappeler lundi');
  assert.equal(v[1].cle, 'agent:k0');
  assert.equal(v[0].cle, 'twenty:agentImmobilier:c');
  // Au carnet (par son id Twenty ou l'un de ses mails), la fiche du carnet : ses appels.
  const w = agentsDe([{ id: 't1', name: 'Eva', fichesRecues: 1 }, { id: 't2', name: 'Féo', eMail: { primaryEmail: 'feo@y.fr' } }],
    [{ id: 'k1', resume: 'Appel du 3' }, { id: 'k2' }], { parTwenty: new Map([['t1', 'k1']]), parMail: new Map([['feo@y.fr', 'k2']]) });
  assert.deepEqual(w.map((x) => x.cle), ['agent:k1', 'agent:k2']);
  assert.equal(w[0].resume, 'Appel du 3');
});
