// Prospection Agent Immo et Mes agents (2 déc. 2026, Jules : « tous ceux qu'on appelle ; ceux qui nous envoient des
// fiches passent dans mes agents »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { aEcrire, fichesParAgent } from './agents-fiches.js';
import { A_ENVOYE, PROSPECTION_AGENTS, SANS_FICHE, avecProspection, baseDe, reel } from './ecran.js';

const agents = [
  { id: 'a1', name: 'Claire Vasseur', eMail: { primaryEmail: 'claire@agence.fr', additionalEmails: ['c.vasseur@agence.fr'] } },
  { id: 'a2', name: 'Paul Appelé', telephone: { primaryPhoneNumber: '612345678' } },
  { id: 'a3', name: 'Marc Ancien', proprietes: '10 Place Abel Surchamp, Libourne' },
  { id: 'a4', name: 'Lucie Lien', fichesRecues: 1 },
  { id: 'a5', name: 'Agence', eMail: { primaryEmail: '' } },
];

test('un agent appelé sans fiche reste en Prospection ; une fiche, de quelque source, le range dans Mes agents', () => {
  const c = fichesParAgent({
    agents,
    proprietes: [{ agentId: 'a4' }, { agentId: 'a4' }, { agentId: 'a4' }],
    proprietesKlocka: [{ agentImmobilier: 'CLAIRE  VASSEUR' }, { agentImmobilier: 'Agence' }],
    fiches: [{ agent_email: 'C.Vasseur@agence.fr' }, { agent_email: 'claire@agence.fr' }, { agent_email: 'autre@x.fr' }],
  });
  assert.equal(c.get('a1'), 2); // deux fiches à ses mails ; la ligne des Fiches à son nom compte moins
  assert.equal(c.get('a2'), 0);
  assert.equal(c.get('a3'), 1); // un ancien lien Monday : au moins une
  assert.equal(c.get('a4'), 3);
  assert.equal(c.get('a5'), 0); // « Agence » est trop vague pour rattacher une fiche
});

test('la case ne baisse jamais : seules les montées s’écrivent', () => {
  const plan = aEcrire([{ id: 'a', name: 'A', fichesRecues: 5 }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', fichesRecues: 1 }], new Map([['a', 2], ['b', 1], ['c', 1]]));
  assert.deepEqual(plan, [{ id: 'b', nom: 'B', avant: 0, apres: 1 }]);
});

test('la page Prospection se pose devant Mes agents et lit le même tableau', () => {
  const espaces = avecProspection([{ nom: 'Klocka', objets: [{ singulier: 'clients', nom: 'Clients' }, { singulier: 'agentImmobilier', nom: 'Agent immobilier', champs: [] }, { singulier: 'prospectionAgentImmo', nom: 'Prospection Agent Immo' }] }]);
  assert.deepEqual(espaces[0].objets.map((o) => [o.singulier, o.nom]), [['clients', 'Clients'], [PROSPECTION_AGENTS, 'Prospection Agent Immo'], ['agentImmobilier', 'Agent immobilier'], ['prospectionAgentImmo', 'Prospection (ancien tableau)']]);
  assert.equal(espaces[0].objets[1].reel, 'agentImmobilier');
  assert.equal(reel(PROSPECTION_AGENTS), 'agentImmobilier');
  assert.equal(reel('clients'), 'clients');
});

test('filtres de base : Prospection sans fiche, Mes agents avec ; l’assistant lit tous les agents', () => {
  assert.equal(baseDe(PROSPECTION_AGENTS), SANS_FICHE);
  assert.equal(baseDe('agentImmobilier', true), A_ENVOYE);
  assert.equal(baseDe('agentImmobilier'), null);
  assert.equal(baseDe('clients', true), null);
});

test('une ligne à 4 SPOC n’entre dans le portefeuille de personne ; les Fiches gardent la leur', async () => {
  const { PORTEFEUILLES, filtreTwenty, vuesPortefeuille } = await import('./ecran.js');
  const equipe = { JulesB: 'jules.b@klocka.immo' };
  const vues = [{ id: 'v-tout', nom: 'Tout', colonnes: ['name'], filtres: [], tri: null }];
  const agents = vuesPortefeuille(vues, 'jules.b@klocka.immo', equipe, {}, PORTEFEUILLES.prospectionAgents);
  assert.deepEqual(agents.find((v) => v.nom === 'Mes agents').filtres.at(-1), { champ: 'spoc', op: 'pas_a_tous' });
  assert.deepEqual(agents.find((v) => v.nom === 'Tout').filtres, []);
  const fiches = vuesPortefeuille(vues, 'jules.b@klocka.immo', equipe, {}, PORTEFEUILLES.proprietesKlocka);
  assert.ok(!fiches.find((v) => v.nom === 'Mes fiches').filtres.some((f) => f.op === 'pas_a_tous'));
  assert.equal(filtreTwenty({ nom: 'spoc', type: 'TEXT' }, { op: 'pas_a_tous' }), 'not(spoc[ilike]:"%,%,%,%")');
});

// 5 déc. 2026, Jules : « il faut que sourcing identifie l'agent ; souvent on transfère juste ».
test('une fiche transférée compte à l’agent appelé sans mail, par son nom d’origine', () => {
  const agents = [{ id: 'a1', name: 'Francis ZANY', eMail: { primaryEmail: '' } }, { id: 'a2', name: 'Agence', eMail: {} }];
  const m = fichesParAgent({ agents, fiches: [{ agent: 'Francis Zany', agent_email: 'zf.cessiopro@orange.fr' }, { agent: 'Agence', agent_email: 'x@y.fr' }] });
  assert.equal(m.get('a1'), 1);
  assert.equal(m.get('a2'), 0);
});
