// Les fiches de Klocka retrouvées depuis une ligne de Twenty (6 nov. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-crm-klocka-'));
const { agentPour, clientPour, pointClient } = await import('./klocka.js');

const agents = [
  { id: 'a1', prenom: 'Léa', nom_famille: 'Martin', emails: ['lea@agence.fr'], telephones: ['06 12 34 56 78'] },
  { id: 'a2', nom: 'Paul Durand', emails: [], telephones: ['+33 7 11 22 33 44'] },
  { id: 'a3', nom: 'Agence du Port', monday_ligne_id: '42' },
];

test('un agent se retrouve par son id Monday, son mail, son téléphone, puis son nom', () => {
  assert.equal(agentPour({ mondayId: '42', name: 'X' }, agents).id, 'a3');
  assert.equal(agentPour({ name: 'Martin', eMail: { primaryEmail: 'LEA@agence.fr' } }, agents).id, 'a1');
  assert.equal(agentPour({ name: 'P. DURAND', telephone: { primaryPhoneNumber: '0711223344' } }, agents).id, 'a2');
  assert.equal(agentPour({ name: 'Martin', prenom: 'Léa' }, agents).id, 'a1');
  assert.equal(agentPour({ name: 'Inconnu' }, agents), null);
});

test('un client se retrouve par son id Twenty, sinon par son id Monday', () => {
  const demandes = [{ id: 'd1', twenty_id: 't1' }, { id: 'd2', monday_id: '99' }];
  assert.equal(clientPour({ id: 't1' }, demandes).id, 'd1');
  assert.equal(clientPour({ id: 'tx', mondayId: '99' }, demandes).id, 'd2');
  assert.equal(clientPour({ id: 'ty' }, demandes), null);
});

test('le point d\'un client : sa ville et son statut en clair', () => {
  const p = pointClient({ id: 't1', name: 'Dupont', statutClient: 'PROJET_SIGNE', localisation: { addressCity: 'Lorient' } }, { lat: 47.7, lon: -3.4 }, 'd1');
  assert.deepEqual(p, { id: 't1', lat: 47.7, lon: -3.4, titre: 'Dupont', sous: 'Lorient · Projet Signé', klocka: 'd1' });
  assert.equal(pointClient({ id: 't2' }, null), null);
});

test('le nom de Twenty fait foi sur la fiche d\'un agent né d\'une adresse mail (23 nov. 2026)', async () => {
  const { Records } = await import('../db.js');
  const { ficheKlocka, nomTwenty } = await import('./klocka.js');
  const { ficheVue } = await import('../fiche-dossier/modele.js');
  assert.equal(nomTwenty({ name: '  Alexis  Petit ' }), 'Alexis Petit');
  assert.equal(nomTwenty({ name: { firstName: 'Léa', lastName: 'Martin' } }), 'Léa Martin');
  assert.equal(nomTwenty({}), null);

  const a = Records.create('AgentImmo', { nom: 'apetit.agducentre@orpi.com', emails: ['apetit.agducentre@orpi.com'] });
  Records.create('FicheDossier', { cle: `agent:${a.id}`, genre: 'agent', nom: 'Apetit Agducentre', liees: [] });
  assert.equal(ficheVue(`agent:${a.id}`).nom, 'Apetit Agducentre');
  const lire = async () => ({ id: 't9', name: 'Alexis Petit', eMail: { primaryEmail: 'apetit.agducentre@orpi.com' } });
  assert.deepEqual(await ficheKlocka('agentImmobilier', 't9', { lire }), { type: 'agent', id: a.id });
  assert.equal(ficheVue(`agent:${a.id}`).nom, 'Alexis Petit');
  // Le carnet garde son nom ; seul le nom du CRM s'ajoute.
  assert.equal(Records.get('AgentImmo', a.id).nom, 'apetit.agducentre@orpi.com');

  const d = Records.create('DemandeClient', { client_nom: 'dupont', twenty_id: 'c1' });
  await ficheKlocka('clients', 'c1', { lire: async () => ({ id: 'c1', name: 'Jean Dupont' }) });
  assert.equal(ficheVue(`client:${d.id}`).nom, 'Jean Dupont');
});

test('un numéro ou une adresse d\'agence partagés ne rattachent pas un collègue (23 nov. 2026)', () => {
  const carnet = [
    { id: 's', nom: 'Sophie Martin', telephones: ['04 93 00 00 00'], emails: ['contact@agence.fr'] },
    { id: 'p', nom: 'Madame PICOT', emails: ['m.picot@adresse.fr'] },
    { id: 'e', nom: 'apetit.agducentre@orpi.com', emails: ['apetit.agducentre@orpi.com'] },
  ];
  assert.equal(agentPour({ name: 'Claire Vasseur', telephone: { primaryPhoneNumber: '0493000000' } }, carnet), null);
  assert.equal(agentPour({ name: 'AC Invest group', eMail: { primaryEmail: 'contact@agence.fr' } }, carnet), null);
  assert.equal(agentPour({ name: 'Sophie MARTIN', telephone: { primaryPhoneNumber: '0493000000' } }, carnet).id, 's');
  assert.equal(agentPour({ name: 'Mélanie Picot', eMail: { primaryEmail: 'm.picot@adresse.fr' } }, carnet).id, 'p');
  assert.equal(agentPour({ name: 'Alexis Petit', eMail: { primaryEmail: 'apetit.agducentre@orpi.com' } }, carnet).id, 'e');
  assert.equal(agentPour({ mondayId: '7', name: 'Autre' }, [{ id: 'm', nom: 'Paul', monday_ligne_id: '7' }]).id, 'm');
});

test('tous les agents rattachés prennent le nom de Twenty, sans clic', async () => {
  const { Records } = await import('../db.js');
  const { nommerDepuisTwenty } = await import('./klocka.js');
  const a = Records.create('AgentImmo', { nom: 'Olivier Predial', telephones: ['06 99 88 77 66'] });
  const autre = Records.create('AgentImmo', { nom: 'Sophie Martin', telephones: ['04 93 11 11 11'] });
  const lignes = { agentImmobilierListe: [{ id: 'x1', name: 'Olivier PRÉDIAL', telephone: { primaryPhoneNumber: '0699887766' } }, { id: 'x2', name: 'Claire Vasseur', telephone: { primaryPhoneNumber: '0493111111' } }], clientsListe: [] };
  const r = await nommerDepuisTwenty({ lister: async (p) => lignes[p] });
  assert.equal(r.agents, 1);
  assert.equal(Records.get('AgentImmo', a.id).nom_crm, 'Olivier PRÉDIAL');
  assert.equal(Records.get('AgentImmo', autre.id).nom_crm, undefined);
  assert.equal((await nommerDepuisTwenty({ lister: async (p) => lignes[p] })).agents, 0);
});

test('les agents préférés en ids de Twenty, les miens d\'abord ; un agent de Klocka retrouvé par son adresse (23 nov. 2026)', async () => {
  const { Records } = await import('../db.js');
  const { favorisTwenty } = await import('./klocka.js');
  const { basculerPrefere } = await import('../fiche-dossier/preferes.js');
  const lie = Records.create('AgentImmo', { nom: 'Léa Roux', twenty_id: 'tw-lea' });
  const aTrouver = Records.create('AgentImmo', { nom: 'Marc Petit', emails: ['marc@agence.fr'] });
  const moi = { email: 'moi@klocka.immo' };
  const collegue = { email: 'nora@klocka.immo' };
  assert.equal(basculerPrefere(collegue, `agent:${lie.id}`, { maintenant: new Date('2026-11-20') }).ok, true);
  assert.equal(basculerPrefere(moi, 'twenty:agentImmobilier:tw-alexis', { maintenant: new Date('2026-11-21') }).ok, true);
  assert.equal(basculerPrefere(moi, `agent:${aTrouver.id}`, { maintenant: new Date('2026-11-22') }).ok, true);
  assert.equal(basculerPrefere(moi, 'projet:1').ok, false);
  let appels = 0;
  const requete = async (m, chemin) => { appels++; assert.match(decodeURIComponent(chemin), /eMail\.primaryEmail\[in\]:\["marc@agence\.fr"\]/); return { data: { agentImmobilierListe: [{ id: 'tw-marc', name: 'Marc PETIT', eMail: { primaryEmail: 'marc@agence.fr' } }] } }; };
  assert.deepEqual(await favorisTwenty('moi@klocka.immo', { requete }), ['tw-marc', 'tw-alexis', 'tw-lea']);
  assert.equal(Records.get('AgentImmo', aTrouver.id).twenty_id, 'tw-marc');
  // Retrouvé une fois, il n'est plus cherché.
  assert.deepEqual(await favorisTwenty('nora@klocka.immo', { requete }), ['tw-lea', 'tw-marc', 'tw-alexis']);
  assert.equal(appels, 1);
});

test("la fiche d'un agent du carnet retrouve sa ligne du CRM par son mail, puis ne recherche plus avant sept jours", async () => {
  const { Records } = await import('../db.js');
  const { relierAgentAuCrm } = await import('./klocka.js');
  const a = Records.create('AgentImmo', { prenom: 'Inès', nom_famille: 'Roux', nom: 'Inès Roux', emails: ['ines@cabinet.fr'] });
  let lectures = 0;
  const requete = async () => { lectures += 1; return { data: { agentImmobilierListe: [{ id: 'tw-ines', name: 'Roux', prenom: 'Inès', eMail: { primaryEmail: 'ines@cabinet.fr' } }] } }; };
  assert.equal(await relierAgentAuCrm(a.id, { requete }), 'tw-ines');
  assert.equal(Records.get('AgentImmo', a.id).twenty_id, 'tw-ines');
  assert.equal(await relierAgentAuCrm(a.id, { requete }), 'tw-ines');
  assert.equal(lectures, 1);

  const b = Records.create('AgentImmo', { nom: 'Marc Blanc', emails: ['marc@blanc.fr'] });
  const vide = async () => { lectures += 1; return { data: { agentImmobilierListe: [] } }; };
  const t0 = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(await relierAgentAuCrm(b.id, { requete: vide, maintenant: t0 }), null);
  assert.equal(await relierAgentAuCrm(b.id, { requete: vide, maintenant: t0 + 86400000 }), null);
  assert.equal(lectures, 2);
  assert.equal(await relierAgentAuCrm(b.id, { requete: vide, maintenant: t0 + 8 * 86400000 }), null);
  assert.equal(lectures, 3);
});

test("mettre un agent au CRM : sa ligne retrouvée par son nom, sinon créée ; un essai n'est pas mis", async () => {
  const { Records } = await import('../db.js');
  const { mettreAgentAuCrm } = await import('./klocka.js');
  const crees = [];
  const T = (lignes) => ({
    twentyConfigure: () => true,
    trouver: async (pl, eg) => lignes.find((l) => (eg.name && l.name === eg.name) || (eg['eMail.primaryEmail'] && l.eMail?.primaryEmail === eg['eMail.primaryEmail'])) || null,
    creer: async (pl, v) => { const l = { id: `tw-cree-${crees.length + 1}`, ...v }; crees.push(l); return l; },
  });
  const a = Records.create('AgentImmo', { nom: 'Lucie Ferrand', emails: ['lucie@agence-test.fr'], agence: 'Agence Test', essai: false });
  const r1 = await mettreAgentAuCrm(a.id, { T: T([{ id: 'tw-lucie', name: 'Lucie Ferrand' }]) });
  assert.deepEqual([r1.ok, r1.twenty_id, r1.cree], [true, 'tw-lucie', false]);
  assert.equal(Records.get('AgentImmo', a.id).twenty_id, 'tw-lucie');

  const b = Records.create('AgentImmo', { nom: 'Hugo Merle', emails: ['hugo@merle-test.fr'], agence: 'Merle Immo', ville: 'Lyon' });
  const r2 = await mettreAgentAuCrm(b.id, { T: T([{ id: 'tw-autre', name: 'Paul Autre', eMail: { primaryEmail: 'hugo@merle-test.fr' } }]) });
  assert.equal(r2.cree, true);
  assert.equal(crees[0].name, 'Hugo Merle');
  assert.equal(crees[0].eMail.primaryEmail, 'hugo@merle-test.fr');
  assert.equal(r2.cle, `twenty:agentImmobilier:${crees[0].id}`);

  const c = Records.create('AgentImmo', { nom: 'Essai Seul', essai: true });
  assert.equal((await mettreAgentAuCrm(c.id, { T: T([]) })).ok, false);
  for (const x of [a, b]) Records.update('AgentImmo', x.id, { essai: true });
});
