// Le rattrapage des résumés d'agents (17 déc. 2026) : qui est choisi, et le plafond qui arrête le passage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { agentsAResumer, consigneResume, resumerAgents, lancerUneFois } from './resumes-agents.js';

const parle = (id, agent_id, le) => ({ id, agent_id, le, issue: 'interesse', resume: 'Il a un local loué rue de France, à rappeler dans un mois.' });

test('agentsAResumer : seulement les agents appelés avec une vraie conversation et sans résumé, les plus récents d\'abord', () => {
  const v = agentsAResumer({
    agents: [{ id: 'a', nom: 'Ana' }, { id: 'b', nom: 'Bob' }, { id: 'c', nom: 'Cléo' }, { id: 'd', nom: 'Dan', essai: true }],
    appels: [parle('1', 'a', '2026-11-01'), parle('2', 'b', '2026-12-01'), { id: '3', agent_id: 'c', le: '2026-12-05', issue: 'repondeur' }, parle('4', 'd', '2026-12-06')],
    fiches: [],
  });
  assert.deepEqual(v.map((x) => x.agent.id), ['b', 'a']);
  const w = agentsAResumer({ agents: [{ id: 'a', nom: 'Ana' }], appels: [parle('1', 'a', '2026-11-01')], fiches: [{ cle: 'agent:a', resume: 'Déjà écrit' }] });
  assert.equal(w.length, 0);
});

test('consigneResume : le nom, l\'agence et les appels', () => {
  const c = consigneResume({ nom: 'Ana', agence: 'Imminopro', ville: 'Nice' }, 'Le 3 décembre, appel.');
  assert.match(c, /Ana/); assert.match(c, /Imminopro/); assert.match(c, /Le 3 décembre/);
});

test('resumerAgents : le plafond arrête le passage', async () => {
  const liste = [{ agent: { id: 'x1', nom: 'X1' }, appels: [] }, { agent: { id: 'x2', nom: 'X2' }, appels: [] }, { agent: { id: 'x3', nom: 'X3' }, appels: [] }];
  let n = 0;
  const r = await resumerAgents({ liste, pause: 0, plafond: 0.002, lire: async () => { n++; return { r: { resume: '' }, cout: 0.001 }; } });
  assert.equal(n, 2);
  assert.equal(r.arrete, true);
});

test('lancerUneFois : rien hors de Render ni pendant les tests', () => {
  assert.equal(lancerUneFois(), false);
});
