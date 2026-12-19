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

test('agentsDuCarnet : mes agents = une fiche reçue par moi (Mémoire) ; prospectés = appelés par moi sans fiche ; ni ceux des autres', async () => {
  const { agentsDuCarnet, adressesDe } = await import('./dashboard-equipe.js');
  const moi = adressesDe({ email: 'jules.btmf@gmail.com', full_name: 'Jules Barthomeuf' }, [{ prenom: 'Jules', email: 'jules.b@klocka.immo' }, { prenom: 'Nora', email: 'nora.l@klocka.immo' }]);
  assert.deepEqual([...moi], ['jules.btmf@gmail.com', 'jules.b@klocka.immo']);
  const carnet = [{ id: 'a', nom: 'Ana', emails: ['ana@x.fr'] }, { id: 'b', nom: 'Bob', emails: ['bob@x.fr'] }, { id: 'c', nom: 'Cléo', emails: [] }, { id: 'd', nom: 'Dan', emails: ['dan@x.fr'] }];
  const { agents, fiches_moi } = agentsDuCarnet({
    carnet, moi,
    fiches: [{ id: 'f1', jour: '2026-12-10', qui: 'jules.b@klocka.immo', agent_email: 'ANA@x.fr' }, { id: 'f2', jour: '2026-12-12', qui: 'nora.l@klocka.immo', agent_email: 'dan@x.fr' }],
    appels: [{ agent_id: 'b', par: 'jules.b@klocka.immo', le: '2026-12-01', resume: 'Rien en ce moment' }, { agent_id: 'c', par: 'nora.l@klocka.immo', le: '2026-12-02' }],
    resumes: new Map([['agent:a', 'Envoie des murs à Nice']]),
  });
  const par = Object.fromEntries(agents.map((x) => [x.id, x]));
  assert.equal(par.a.mes, true); assert.equal(par.a.fiches, 1); assert.equal(par.a.resume, 'Envoie des murs à Nice'); assert.equal(par.a.cle, 'agent:a');
  assert.equal(par.b.prospecte, true); assert.equal(par.b.resume, 'Rien en ce moment');
  assert.equal(par.c.mes || par.c.prospecte, false);
  assert.equal(par.d.mes, false); assert.equal(par.d.fiches_equipe, 1);
  // 18 déc. 2026, Jules : « il faut que tout le monde ait un résumé » : sans résumé écrit ni appel résumé, celui du code.
  assert.equal(par.d.resume, "Agent. 1 fiche envoyée à l'équipe, la dernière le 12 décembre 2026.");
  assert.equal(par.c.resume, 'Agent. Appelé 1 fois, le dernier appel le 2 décembre 2026.');
  assert.deepEqual(fiches_moi.map((f) => f.id), ['f1']);
  assert.equal(agents[0].id, 'a');
});

// 18 déc. 2026, Jules : « j'ai des agents qui ne sont pas à moi » : le référent décide ; la boîte commune n'est à personne.
test('agentsDuCarnet : mes agents = ceux dont je suis le référent ; sourcing@ ne rend personne « à moi »', async () => {
  const { agentsDuCarnet } = await import('./dashboard-equipe.js');
  const moi = new Set(['sourcing@klocka.immo', 'jules.b@klocka.immo']);
  const carnet = [
    { id: 'n', nom: 'Chez Nora', emails: ['n@x.fr'], referent: 'nora.l@klocka.immo' },
    { id: 'j', nom: 'Chez Jules', emails: ['j@x.fr'], referent: 'jules.b@klocka.immo' },
    { id: 's', nom: 'Sans référent', emails: ['s@x.fr'] },
  ];
  const { agents } = agentsDuCarnet({ carnet, moi, fiches: [
    { id: 'f1', jour: '2026-12-10', qui: 'jules.b@klocka.immo', agent_email: 'n@x.fr' },
    { id: 'f2', jour: '2026-12-11', qui: 'nora.l@klocka.immo', agent_email: 'j@x.fr' },
    { id: 'f3', jour: '2026-12-12', qui: 'sourcing@klocka.immo', agent_email: 's@x.fr' },
  ] });
  const par = Object.fromEntries(agents.map((x) => [x.id, x]));
  assert.equal(par.n.mes, false, 'agent de Nora, même si j’ai transféré sa fiche');
  assert.equal(par.j.mes, true, 'mon agent, même si Nora a transféré sa fiche');
  assert.equal(par.j.fiches, 1);
  assert.equal(par.s.mes, false, 'lu dans sourcing@ seulement');
});


// 18 déc. 2026, Jules : « plein d'agents où je ne peux pas aller dessus et cliquer ».
test('ouvrir un agent connu seulement par ses fiches : trouvé dans Twenty par son adresse, sinon créé', async () => {
  const { ouvrirAgentSansFiche } = await import('./dashboard-equipe.js');
  const lignes = [{ id: 'tw1', name: 'Ana Lys', eMail: { primaryEmail: 'ana@x.fr' } }];
  const crees = [];
  const T = {
    twentyConfigure: () => true,
    trouver: async (pl, eg) => lignes.find((l) => (eg['eMail.primaryEmail'] && l.eMail?.primaryEmail === eg['eMail.primaryEmail']) || (eg.name && l.name === eg.name)) || null,
    creer: async (pl, v) => { const l = { id: `tw${lignes.length + 1}`, ...v }; lignes.push(l); crees.push(v); return l; },
  };
  const a = await ouvrirAgentSansFiche({ email: 'ANA@x.fr', nom: 'Ana' }, { T });
  assert.equal(a.cle, 'twenty:agentImmobilier:tw1'); assert.equal(a.cree, false);
  const b = await ouvrirAgentSansFiche({ email: 'bob@y.fr', nom: 'Bob Roc', agence: 'Roc Immo', fiches: 3 }, { T });
  assert.equal(b.cree, true);
  assert.deepEqual(crees[0], { name: 'Bob Roc', eMail: { primaryEmail: 'bob@y.fr', additionalEmails: [] }, entreprise: 'Roc Immo', fichesRecues: 3 });
  assert.equal((await ouvrirAgentSansFiche({ email: 'bob@y.fr' }, { T })).cree, false, 'pas deux fois');
});

test('agents : un agent fusionné passe dans l’autre, le même nom fait une ligne, un retiré disparaît', async () => {
  const { agentsDuCarnet } = await import('./dashboard-equipe.js');
  const moi = new Set(['jules.b@klocka.immo']);
  const carnet = [
    { id: 'a1', nom: 'Paul Durand', agence: 'Barnes', emails: ['p.durand@barnes.fr'] },
    { id: 'a2', nom: 'P. Durand', agence: 'Barnes', emails: ['paul@gmail.com'], fusionne_dans: 'a1' },
    { id: 'a3', nom: 'Marie Leroy', agence: 'Orpi', emails: ['m@orpi.fr'] },
    { id: 'a4', nom: 'Luc Petit', emails: ['luc@x.fr'], retire_le: '2026-12-18' },
  ];
  const fiches = [
    { id: 'f1', jour: '2026-12-10', qui: 'jules.b@klocka.immo', agent_email: 'paul@gmail.com', agent_nom: 'P. Durand' },
    { id: 'f2', jour: '2026-12-11', qui: 'jules.b@klocka.immo', agent_email: 'marie.leroy@gmail.com', agent_nom: 'Marie Leroy' },
    { id: 'f3', jour: '2026-12-12', qui: 'jules.b@klocka.immo', agent_email: 'luc@x.fr', agent_nom: 'Luc Petit' },
    { id: 'f4', jour: '2026-12-12', qui: 'jules.b@klocka.immo', agent_email: 'inconnu@x.fr', agent_nom: 'Anne Roy' },
  ];
  const { agents } = agentsDuCarnet({ fiches, carnet, moi, retires: new Set(['mail:inconnu@x.fr']) });
  const par = Object.fromEntries(agents.map((a) => [a.nom, a]));
  assert.equal(par['Paul Durand'].fiches, 1);
  assert.equal(par['P. Durand'], undefined);
  assert.equal(par['Marie Leroy'].fiches, 1);
  assert.equal(par['Marie Leroy'].cle, 'agent:a3');
  assert.equal(agents.filter((a) => a.nom === 'Marie Leroy').length, 1);
  assert.equal(par['Luc Petit'], undefined);
  assert.equal(par['Anne Roy'], undefined);
});

// 18 déc. 2026, Jules : un agent, un analyste. Le premier de l'équipe (appel ou fiche reçue) devient son référent pour
// de bon ; un agent d'un ancien de l'équipe est à personne ; « Pas à moi » est respecté.
test('agentsDuCarnet : le premier de l’équipe devient référent, un ancien laisse l’agent à personne', async () => {
  const { agentsDuCarnet } = await import('./dashboard-equipe.js');
  const equipe = new Set(['jules.b@klocka.immo', 'nora.l@klocka.immo', 'maxime.p@klocka.immo']);
  const carnet = [
    { id: 'p', nom: 'Premier Nora', emails: ['p@x.fr'] },
    { id: 'x', nom: 'Chez Alexis', emails: ['x@x.fr'], referent: 'alexis.p@klocka.immo' },
    { id: 'r', nom: 'Refusé Nora', emails: ['r@x.fr'], pas_a_moi: ['nora.l@klocka.immo'] },
    { id: 'c', nom: 'Commune seule', emails: ['c@x.fr'] },
  ];
  const appels = [
    { agent_id: 'p', par: 'jules.b@klocka.immo', le: '2026-12-05' },
    { agent_id: 'x', par: 'jules.b@klocka.immo', le: '2026-12-05' },
  ];
  const fiches = [
    { id: 'f1', jour: '2026-12-01', qui: 'nora.l@klocka.immo', agent_email: 'p@x.fr' },
    { id: 'f2', jour: '2026-12-02', qui: 'jules.b@klocka.immo', agent_email: 'x@x.fr' },
    { id: 'f3', jour: '2026-12-01', qui: 'nora.l@klocka.immo', agent_email: 'r@x.fr' },
    { id: 'f4', jour: '2026-12-03', qui: 'maxime.p@klocka.immo', agent_email: 'r@x.fr' },
    { id: 'f5', jour: '2026-12-03', qui: 'sourcing@klocka.immo', agent_email: 'c@x.fr' },
  ];
  const { agents, a_poser } = agentsDuCarnet({ carnet, appels, fiches, moi: new Set(['jules.b@klocka.immo']), equipe });
  const par = Object.fromEntries(agents.map((a) => [a.id, a]));
  assert.equal(par.p.suivi_par, 'nora.l@klocka.immo', 'sa première fiche est arrivée chez Nora, avant l’appel de Jules');
  assert.equal(par.p.mes, false);
  assert.equal(par.x.suivi_par, null, 'agent d’Alexis : à personne, même rappelé par Jules');
  assert.equal(par.x.mes || par.x.prospecte, false);
  assert.equal(par.r.suivi_par, 'maxime.p@klocka.immo', 'Nora a dit « Pas à moi »');
  assert.equal(par.c.suivi_par, null, 'lu dans sourcing@ seulement');
  assert.deepEqual(a_poser.sort((a, b) => a.id.localeCompare(b.id)), [
    { id: 'p', referent: 'nora.l@klocka.immo', le: '2026-12-01' },
    { id: 'r', referent: 'maxime.p@klocka.immo', le: '2026-12-03' },
  ]);
});
