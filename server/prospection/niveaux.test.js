// Les niveaux A, B, C et leurs relances (10 déc. 2026, Jules).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-niveaux-'));
const N = await import('./niveaux.js');
const M = await import('./mes-relances.js');
const RL = await import('./relances.js');
const { Records } = await import('../db.js');

const JOUR = '2026-12-10';

test('le niveau : A une fiche depuis six mois, B intéressé sans fiche, C les tièdes, N les jamais appelés ; le résidentiel jamais B', () => {
  const eu = { dernier_contact_le: '2026-11-01T10:00:00Z' };
  assert.equal(N.niveauDe({ derniere_fiche_le: '2026-10-01T10:00:00Z' }, { jour: JOUR }), 'A');
  assert.equal(N.niveauDe({ derniere_fiche_le: '2026-03-01T10:00:00Z' }, { jour: JOUR }), 'C', 'fiche trop ancienne');
  assert.equal(N.niveauDe({}, { jour: JOUR }), 'N', 'jamais appelé ni écrit : un nouveau, pas un C');
  assert.equal(N.niveauDe({ statut: 'nouveau' }, { jour: JOUR, issue: 'pas_de_reponse' }), 'C', 'déjà appelé');
  assert.equal(N.niveauDe({ journal: [{ type: 'fiche', le: '2026-11-20T10:00:00Z' }] }, { jour: JOUR }), 'A', 'la date du journal');
  assert.equal(N.niveauDe({ statut: 'en_discussion', ...eu }, { jour: JOUR }), 'B');
  assert.equal(N.niveauDe({}, { jour: JOUR, issue: 'a_des_murs' }), 'B');
  assert.equal(N.niveauDe({ statut: 'en_discussion', remarques: 'Fait surtout du résidentiel', ...eu }, { jour: JOUR }), 'C');
  assert.equal(N.niveauDe({ statut: 'pas_de_murs', ...eu }, { jour: JOUR }), 'C');
});

test('les relances du niveau : 24 h pour une fiche ou une réponse, A chaque semaine, mails B et C', () => {
  // Une fiche reçue après le dernier contact : réponse le lendemain, avant tout le reste.
  const f = { derniere_fiche_le: '2026-12-08T10:00:00Z', dernier_contact_le: '2026-12-01T10:00:00Z' };
  const a = N.relanceDuNiveau(f, { niveau: 'A', jour: JOUR });
  assert.equal(a.appel.motif, 'fiche_sans_reponse');
  assert.equal(a.appel.le, '2026-12-09');
  // Un agent A dont la fiche a moins d'un mois, appelé il y a huit jours : l'appel de la semaine.
  const s = N.relanceDuNiveau({ derniere_fiche_le: '2026-11-25T10:00:00Z', dernier_contact_le: '2026-12-02T10:00:00Z' }, { niveau: 'A', jour: JOUR });
  assert.equal(s.appel.motif, 'agent_a');
  assert.equal(s.prochaine, '2026-12-09');
  // Appelé hier : rien de dû, la prochaine relance dans une semaine.
  const h = N.relanceDuNiveau({ derniere_fiche_le: '2026-11-25T10:00:00Z', dernier_contact_le: '2026-12-09T10:00:00Z' }, { niveau: 'A', jour: JOUR });
  assert.equal(h.appel, null);
  assert.equal(h.prochaine, '2026-12-16');
  // Sa dernière fiche a plus d'un mois : toutes les deux semaines (11 déc. 2026, Jules).
  const e = N.relanceDuNiveau({ derniere_fiche_le: '2026-10-01T10:00:00Z', dernier_contact_le: '2026-12-02T10:00:00Z', dernier_mail_le: '2026-12-02T10:00:00Z' }, { niveau: 'A', jour: JOUR });
  assert.equal(e.appel, null);
  assert.equal(e.prochaine, '2026-12-16');
  // Un A a aussi son mail des recherches clients toutes les deux semaines, en brouillon.
  assert.equal(N.relanceDuNiveau({ derniere_fiche_le: '2026-10-01T10:00:00Z', dernier_contact_le: '2026-12-09T10:00:00Z', dernier_mail_le: '2026-11-20T10:00:00Z' }, { niveau: 'A', jour: JOUR }).mail.motif, 'mail_a');
  // Il a répondu à notre mail après le dernier contact.
  assert.equal(N.relanceDuNiveau({ derniere_reponse_le: '2026-12-09T08:00:00Z', dernier_contact_le: '2026-12-05T10:00:00Z' }, { niveau: 'C', jour: JOUR }).appel.motif, 'reponse_mail');
  // B : un client dans sa zone, un appel ; sinon le mail toutes les deux semaines. C : le mail du mois, jamais d'appel.
  assert.equal(N.relanceDuNiveau({ dernier_contact_le: '2026-12-08T10:00:00Z' }, { niveau: 'B', jour: JOUR, recherches: ['murs de restaurant'] }).appel.motif, 'recherche_client');
  const b = N.relanceDuNiveau({ dernier_mail_le: '2026-11-20T10:00:00Z', dernier_contact_le: '2026-11-20T10:00:00Z' }, { niveau: 'B', jour: JOUR });
  assert.equal(b.appel, null);
  assert.equal(b.mail.motif, 'mail_b');
  // Un B sans déclencheur depuis trois mois : le point de suivi, pour ne pas refroidir.
  assert.equal(N.relanceDuNiveau({ dernier_contact_le: '2026-09-01T10:00:00Z', dernier_mail_le: '2026-12-01T10:00:00Z' }, { niveau: 'B', jour: JOUR }).appel.motif, 'point_b', 'les mails ne repoussent pas le point de suivi');
  // Un nouveau : ni appel de rythme ni mail.
  const n = N.relanceDuNiveau({}, { niveau: 'N', jour: JOUR });
  assert.equal(n.appel, null);
  assert.equal(n.mail, null);
  // Un rappel promis (« rappelez-moi le 15 janvier ») suspend le rythme et devient la prochaine relance ; une fiche reçue passe quand même.
  const promis = { derniere_fiche_le: '2026-11-25T10:00:00Z', dernier_contact_le: '2026-11-30T10:00:00Z', prochaine: { le: '2027-01-15', quoi: "rappeler à l'échéance qu'il a donnée" } };
  assert.equal(N.rappelPromisDe(promis), '2027-01-15');
  const p = N.relanceDuNiveau(promis, { niveau: 'A', jour: JOUR, recherches: ['murs de restaurant'] });
  assert.equal(p.appel, null, 'ni appel de la semaine ni client de la zone avant sa date');
  assert.equal(p.prochaine, '2027-01-15');
  assert.equal(N.relanceDuNiveau({ ...promis, derniere_fiche_le: '2026-12-08T10:00:00Z' }, { niveau: 'A', jour: JOUR }).appel.motif, 'fiche_sans_reponse');
  assert.equal(N.rappelPromisDe({ prochaine: { le: '2027-01-15', quoi: 'point du mois' } }), null, 'une date par défaut n\'est pas une promesse');
  const c = N.relanceDuNiveau({ dernier_mail_le: '2026-11-20T10:00:00Z' }, { niveau: 'C', jour: JOUR, recherches: ['x'] });
  assert.equal(c.appel, null);
  assert.equal(c.mail, null, 'pas encore un mois');
  assert.equal(c.prochaine, '2026-12-20');
});

test("Paul garde ses agents, sans relances ; un agent A sans analyste est en tête de la liste de tous", async () => {
  assert.equal(M.proprietaireDe({ fiche: { referent: 'paul.dz@klocka.immo' } }).sans_relances, true);
  assert.equal(M.proprietaireDe({ fiche: { referent: 'paul.dz@klocka.immo' } }).candidats.length, 0, 'on ne demande à personne');
  assert.equal(M.proprietaireDe({}).personne, true);

  RL.oublierPrises();
  const MAINTENANT = new Date();
  const hier = new Date(Date.now() - 864e5).toISOString();
  const tel = (n) => `04930099${String(n).padStart(2, '0')}`;
  const vieux = new Date(Date.now() - 20 * 864e5).toISOString();
  // Un A sans analyste, un A de Paul, un A de Coralie : tous appelés il y a vingt jours.
  const orphelin = Records.create('AgentImmo', { nom: 'Orphelin A', telephones: [tel(1)], derniere_fiche_le: vieux, dernier_contact_le: vieux });
  const dePaul = Records.create('AgentImmo', { nom: 'Agent de Paul', telephones: [tel(2)], referent: 'paul.dz@klocka.immo', derniere_fiche_le: vieux, dernier_contact_le: vieux });
  const deCoralie = Records.create('AgentImmo', { nom: 'Agent de Coralie', telephones: [tel(3)], referent: 'coralie.g@klocka.immo', derniere_fiche_le: vieux, dernier_contact_le: vieux });
  void hier;
  const coralie = await M.mesRelances({ email: 'coralie.g@klocka.immo' }, { maintenantD: MAINTENANT });
  const nora = await M.mesRelances({ email: 'nora.l@klocka.immo' }, { maintenantD: MAINTENANT });
  assert.equal(coralie.lot[0].agent_id, orphelin.id, 'le A sans analyste en tête');
  assert.ok(coralie.lot.some((x) => x.agent_id === deCoralie.id));
  assert.equal(nora.lot[0].agent_id, orphelin.id, 'chez Nora aussi');
  assert.ok(![...coralie.lot, ...nora.lot].some((x) => x.agent_id === dePaul.id), 'jamais un agent de Paul');
  assert.equal(coralie.lot.find((x) => x.agent_id === deCoralie.id).motif.cle, 'agent_a');
  // Nora l'appelle : chez Coralie, la ligne partagée est faite.
  Records.create('AppelAgent', { agent_id: orphelin.id, etat: 'valide', le: MAINTENANT.toISOString(), par: 'nora.l@klocka.immo', issue: 'pas_de_murs' });
  const apres = await M.mesRelances({ email: 'coralie.g@klocka.immo' }, { maintenantD: MAINTENANT });
  assert.equal(apres.lot.find((x) => x.agent_id === orphelin.id).fait, true);
});

test('la vue Agents : niveau, fiches, dernier contact, prochaine relance et analyste', () => {
  const v = N.vueAgents({ maintenantD: new Date() });
  assert.ok(v.total >= 3);
  const p = v.lignes.find((l) => l.nom === 'Agent de Paul');
  assert.equal(p.niveau, 'A');
  assert.equal(p.analyste, 'Paul');
  assert.equal(p.sans_relances, true);
  assert.equal(v.lignes[0].niveau, 'A', 'les A en tête');
});

test('le mail des recherches clients : la liste de la zone, une réponse promise sous 24 h', () => {
  const m = RL.mailRecherches({ nom: 'Julie Mer', ville: 'Nice' }, ['murs de restaurant, 300 k€ à 500 k€', 'murs de boulangerie']);
  assert.match(m.objet, /Nice/);
  assert.match(m.corps, /- murs de restaurant/);
  assert.match(m.corps, /sous 24 h/);
});

test("le calendrier : le lot du jour, puis le rythme à venir de mes agents, au plafond ; Aujourd'hui : l'appel et le mail de chaque agent", async () => {
  RL.oublierPrises();
  const CORALIE = { email: 'coralie.g@klocka.immo', role: 'admin' };
  const maintenant = new Date();
  const jour = maintenant.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
  const ilYA = (n) => new Date(Date.now() - n * 864e5).toISOString();
  // Un A appelé il y a trois jours, fiche récente : son appel de la semaine vient dans quatre jours.
  const a = Records.create('AgentImmo', { nom: 'Rythme A', telephones: ['0493007701'], referent: CORALIE.email, derniere_fiche_le: ilYA(10), dernier_contact_le: ilYA(3) });
  const c = await M.calendrier(CORALIE, { maintenantD: maintenant, jours: 20 });
  const ou = c.jours.find((j) => j.items.some((x) => x.agent_id === a.id));
  assert.ok(ou, 'le rythme du A est dans le calendrier');
  assert.ok(ou.jour > jour, 'à venir');
  assert.equal(ou.items.find((x) => x.agent_id === a.id).groupe, 'rythme');
  assert.ok(c.jours.every((j) => j.n <= c.par_jour), 'jamais plus que le plafond');
  assert.equal(c.jours[0].jour.slice(8), '01', 'depuis le début du mois');
  assert.equal(M.groupeDuMotif('fiche_sans_reponse'), 'urgent');
  assert.equal(M.groupeDuMotif('engagement'), 'dues');

  // Aujourd'hui : un mail préparé pour un agent de Coralie fait une carte, avec son mail modifiable.
  const b = Records.create('AgentImmo', { nom: 'Mail B', telephones: ['0493007702'], emails: ['b@exemple.invalid'], referent: CORALIE.email, statut: 'en_discussion', dernier_contact_le: ilYA(20) });
  Records.create('ProspectionMail', { etat: 'pret', genre: 'relance', sous_genre: 'recherches_b', niveau: 'B', cle: `t:${b.id}`, agent_id: b.id, nom: b.nom, a: 'b@exemple.invalid', objet: 'Nos clients', corps: 'Bonjour', cree_le: maintenant.toISOString() });
  const t = await M.aujourdhui(CORALIE, { maintenantD: maintenant });
  const carte = t.cartes.find((x) => x.agent_id === b.id);
  assert.ok(carte, 'une carte pour son mail');
  assert.equal(carte.mail.objet, 'Nos clients');
  assert.equal(carte.appel, false);
  const nora = await M.aujourdhui({ email: 'nora.l@klocka.immo' }, { maintenantD: maintenant });
  assert.ok(!nora.cartes.some((x) => x.agent_id === b.id), 'pas chez Nora');
});

test('les promesses des deux côtés, tenues ou non ; le récap du jour', () => {
  assert.equal(M.promesseDeNous('Coralie envoie la présentation avec le cahier des charges'), true);
  assert.equal(M.promesseDeNous("Il envoie la fiche commerciale à cette adresse"), false);
  assert.equal(M.promesseDeNous("L'agent envoie les adresses et les loyers"), false);
  const appels = [
    { etat: 'valide', le: '2026-12-01T10:00:00Z', compris: { champs: { prochaine_etape: { valeur: 'Coralie envoie la présentation avec le cahier des charges' } } } },
    { etat: 'valide', le: '2026-12-02T10:00:00Z', compris: { champs: { prochaine_etape: { valeur: 'Il envoie la fiche du local de Grasse' } } } },
  ];
  const p = M.promessesDe({ derniere_fiche_le: null }, { appels, mails: [{ le: '2026-12-01T11:00:00Z' }] });
  assert.deepEqual(p.map((x) => [x.nous, x.tenue]), [[false, false], [true, true]], 'sa fiche pas reçue, notre mail parti');
  const r = M.recapDuJour('coralie.g@klocka.immo', { suivantes: [] }, new Map(), new Date());
  assert.equal(typeof r.appels, 'number');
  assert.equal(r.relances_demain, 0);
});

test("la fiche montre les relances d'un agent : niveau, dernier appel et qui, prochain appel", async () => {
  const { relancesDeLaFiche } = await import('./niveaux.js');
  const { Records } = await import('../db.js');
  assert.equal(relancesDeLaFiche(null), null);
  const f = Records.create('AgentImmo', { nom: 'Fiche Testée', ville: 'Nice' });
  Records.create('AppelAgent', { agent: 'fiche  testée', par: 'maxime.p@klocka.immo', le: '2026-11-30T10:00:00Z', etat: 'valide', issue: 'a_rappeler' });
  const r = relancesDeLaFiche(f, { maintenantD: new Date('2026-12-11T09:00:00Z') });
  assert.equal(r.dernier_appel.le, '2026-11-30');
  assert.equal(r.dernier_appel.par, 'Maxime');
  assert.ok('niveau' in r && 'prochain_appel' in r && 'prochain_mail' in r);
});

test("un agent A partagé qui n'écrit qu'à Jules quitte le lot de Maxime et entre dans celui de Jules (15 déc. 2026)", async () => {
  RL.oublierPrises();
  const MAINTENANT = new Date();
  const vieux = new Date(Date.now() - 20 * 864e5).toISOString();
  const robic = Records.create('AgentImmo', { nom: 'Agent de Lorient', telephones: ['0493009955'], emails: ['lorient@agence.test'], referent: 'alexis.p@klocka.immo', derniere_fiche_le: vieux, dernier_contact_le: vieux });
  // Maxime a tiré son lot avant que ses mails ne soient connus : il y est, partagé.
  const avant = await M.mesRelances({ email: 'maxime.p@klocka.immo' }, { maintenantD: MAINTENANT });
  assert.ok(avant.lot.some((x) => x.agent_id === robic.id && x.partagee));
  Records.create('MailRecu', { compte: 'jules.b@klocka.immo', de_email: 'lorient@agence.test', objet: 'Murs loués' });
  M.oublierBoites();
  const apres = await M.mesRelances({ email: 'maxime.p@klocka.immo' }, { maintenantD: MAINTENANT });
  assert.ok(!apres.lot.some((x) => x.agent_id === robic.id), 'plus chez Maxime');
  const jules = await M.mesRelances({ email: 'jules.b@klocka.immo' }, { maintenantD: MAINTENANT });
  assert.ok(jules.lot.some((x) => x.agent_id === robic.id && !x.partagee), 'chez Jules, à lui');
});
