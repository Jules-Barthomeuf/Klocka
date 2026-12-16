// Les relances de chacun (1er déc. 2026, Jules) : un agent, un analyste ; cinq par jour dans « À faire », figées à la
// première lecture ; « 5 de plus » ; « Est-ce à toi ? » quand l'historique ne tranche pas ; la façon de reprendre.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.MONDAY_BOARD_AGENTS = '';
process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-mes-relances-'));
const M = await import('./mes-relances.js');
const RL = await import('./relances.js');
const { Records } = await import('../db.js');

const JOUR = new Date().toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
const MAINTENANT = new Date(`${JOUR}T09:00:00Z`);
const plus = (n) => { const d = new Date(`${JOUR}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const CORALIE = { email: 'coralie.g@klocka.immo', role: 'admin' };
const MAXIME = { email: 'maxime.p@klocka.immo', role: 'admin' };
const NORA = { email: 'nora.l@klocka.immo', role: 'admin' };

test("à qui est l'agent : le référent ; sinon le seul de l'équipe qui l'a appelé ; sinon on demande", () => {
  assert.deepEqual(M.proprietaireDe({ fiche: { referent: 'maxime.p@klocka.immo' }, appels: [{ par: 'coralie.g@klocka.immo' }] }).qui, 'maxime.p@klocka.immo');
  assert.equal(M.proprietaireDe({ appels: [{ par: 'coralie.g@klocka.immo', le: '1' }, { par: 'coralie.g@klocka.immo', le: '2' }] }).qui, 'coralie.g@klocka.immo');
  const deux = M.proprietaireDe({ appels: [{ par: 'coralie.g@klocka.immo', le: '1' }, { par: 'maxime.p@klocka.immo', le: '2' }] });
  assert.equal(deux.qui, null);
  assert.deepEqual(deux.candidats.sort(), ['coralie.g@klocka.immo', 'maxime.p@klocka.immo']);
  // Coralie a dit non : il est à Maxime.
  assert.equal(M.proprietaireDe({ fiche: { pas_a_moi: ['coralie.g@klocka.immo'] }, appels: [{ par: 'coralie.g@klocka.immo' }, { par: 'maxime.p@klocka.immo' }] }).qui, 'maxime.p@klocka.immo');
  // Un ancien de l'équipe (Alexis) : toute l'équipe est candidate.
  const ancien = M.proprietaireDe({ fiche: { referent: 'alexis@klocka.immo' }, appels: [{ par: 'alexis@klocka.immo' }] });
  assert.equal(ancien.qui, null);
  assert.equal(ancien.candidats.length, 4);
  // Le cas Sébastien Robic (15 déc. 2026) : un ancien référent, jamais appelé, mais il écrit à Jules seul : il est à Jules.
  const robic = M.proprietaireDe({ fiche: { referent: 'alexis.p@klocka.immo' }, appels: [], destinataires: ['jules.b@klocka.immo', 'sourcing@klocka.immo'] });
  assert.equal(robic.qui, 'jules.b@klocka.immo');
  // Il écrit à deux de l'équipe : on leur demande ; un appel passe devant ses mails ; Jules a dit non : à tout le monde.
  assert.deepEqual(M.proprietaireDe({ destinataires: ['jules.b@klocka.immo', 'nora.l@klocka.immo'] }).candidats, ['jules.b@klocka.immo', 'nora.l@klocka.immo']);
  assert.equal(M.proprietaireDe({ appels: [{ par: 'maxime.p@klocka.immo' }], destinataires: ['jules.b@klocka.immo'] }).qui, 'maxime.p@klocka.immo');
  assert.equal(M.proprietaireDe({ fiche: { pas_a_moi: ['jules.b@klocka.immo'] }, destinataires: ['jules.b@klocka.immo'] }).personne, true);
});

test("l'ordre du jour : biens jugés, puis engagement, retenter, point mensuel ; le lot se complète sans rien sortir", () => {
  const l = (cle, motif, le = null) => ({ cle, motif: { cle: motif }, le });
  const o = M.ordonner([l('a', 'point_mensuel', '2026-01-01'), l('b', 'retenter'), l('c', 'engagement', '2026-11-01'), l('d', 'bien_retenu'), l('e', 'engagement', '2026-10-01')]);
  // Depuis le 10 déc. 2026 : les fiches et biens jugés d'abord, puis les clients de la zone, les relances dues, les agents A.
  assert.deepEqual(o.map((x) => x.cle), ['d', 'e', 'c', 'b', 'a']);
  const n = M.ordonner([l('a', 'agent_a'), l('r', 'recherche_client'), l('p', 'point_mensuel'), l('f', 'fiche_sans_reponse')]);
  assert.deepEqual(n.map((x) => x.cle), ['f', 'r', 'p', 'a']);
  const lot = M.completerLot([{ cle: 'x' }], o, 3);
  assert.deepEqual(lot.map((x) => x.cle), ['x', 'd', 'e']);
  assert.equal(M.completerLot(lot, o, 3).length, 3, 'déjà plein');
  assert.equal(M.estFaite({ cle: 'e', agent_id: 'f1' }, { appelsDuJour: [{ agent_id: 'f1' }], duesCles: new Set(['e']) }), true);
  assert.equal(M.estFaite({ cle: 'e', agent_id: 'f1' }, { appelsDuJour: [], duesCles: new Set(['e']) }), false);
  assert.equal(M.estFaite({ cle: 'e' }, { appelsDuJour: [], duesCles: new Set() }), true, 'plus due : faite autrement');
  assert.equal(M.estFaite({ cle: 'e', faite_main: true }, { appelsDuJour: [], duesCles: new Set(['e']) }), true, 'Fait à la main');
});

test("mes relances : seulement les miennes, cinq figées dans la journée, « 5 de plus », et « Est-ce à toi ? »", async () => {
  RL.oublierPrises();
  const liste = Records.create('ListeAgences', { ville: 'Nice' });
  const mk = (n, { referent = null, par = [CORALIE.email], quoi = 'rappeler comme convenu', le = plus(-1) } = {}) => {
    const tel = `04930001${String(n).padStart(2, '0')}`;
    // Des agents déjà eus et intéressés (B) : leur relance datée reste due (10 déc. 2026, niveaux A/B/C).
    const f = Records.create('AgentImmo', { nom: `Agent ${n}`, telephones: [tel], referent, prochaine: { le, quoi }, statut: 'en_discussion', dernier_contact_le: `${plus(-20)}T10:00:00Z` });
    const a = Records.create('AgenceProspect', { liste_id: liste.id, nom: `Agence ${n}`, telephone: tel, carnet_id: f.id, sources: ['Google Maps'] });
    for (const p of par) Records.create('AppelAgent', { agent_id: f.id, agence_id: a.id, etat: 'valide', le: `${plus(-20)}T10:00:00Z`, par: p, issue: 'pas_de_murs' });
    return { f, a };
  };
  const coralie = Array.from({ length: M.PAR_JOUR + 2 }, (_, i) => mk(i + 1, { referent: CORALIE.email }));
  const maxime = mk(20, { referent: MAXIME.email, par: [MAXIME.email] });
  const partage = mk(30, { par: [CORALIE.email, MAXIME.email] });
  const engagement = mk(40, { par: [CORALIE.email], quoi: "faire le point sur le mandat annoncé : comme convenu", le: plus(-2) });

  const r = await M.mesRelances(CORALIE, { maintenantD: MAINTENANT });
  assert.equal(r.lot.length, M.PAR_JOUR);
  assert.equal(r.lot[0].agent_id, engagement.f.id, "l'engagement daté d'abord");
  assert.ok(!r.lot.some((x) => x.agent_id === maxime.f.id), "jamais l'agent de Maxime");
  assert.equal(r.restantes, 3, 'trois de plus que le lot');
  assert.equal(r.questions_total, 1);
  assert.equal(r.questions[0].agent_id, partage.f.id);
  assert.deepEqual(r.questions[0].autres, ['Maxime']);

  // Un appel fait la coche ; le lot ne bouge pas dans la journée, rien ne remplace la relance faite.
  Records.create('AppelAgent', { agent_id: r.lot[1].agent_id, agence_id: r.lot[1].agence_id, etat: 'valide', le: MAINTENANT.toISOString(), par: CORALIE.email, issue: 'pas_de_murs' });
  Records.update('AgentImmo', r.lot[1].agent_id, { prochaine: { le: plus(30), quoi: 'point du mois' } });
  const r2 = await M.mesRelances(CORALIE, { maintenantD: MAINTENANT });
  assert.deepEqual(r2.lot.map((x) => x.cle), r.lot.map((x) => x.cle));
  assert.equal(r2.faites, 1);
  assert.equal(r2.terminees, false);
  // Les quatre autres faites : « Bravo », toujours cinq.
  for (const x of r.lot.filter((_, i) => i !== 1)) Records.create('AppelAgent', { agent_id: x.agent_id, agence_id: x.agence_id, etat: 'valide', le: MAINTENANT.toISOString(), par: CORALIE.email, issue: 'pas_de_murs' });
  const fini = await M.mesRelances(CORALIE, { maintenantD: MAINTENANT });
  assert.equal(fini.lot.length, M.PAR_JOUR);
  assert.equal(fini.terminees, true);

  // « 5 de plus » : le reste arrive.
  const r3 = await M.cinqDePlus(CORALIE, { maintenantD: MAINTENANT });
  assert.equal(r3.lot.length, M.PAR_JOUR + 3);
  assert.equal(r3.restantes, 0);

  // Maxime ne voit que le sien, et la même question.
  const m = await M.mesRelances(MAXIME, { maintenantD: MAINTENANT });
  assert.deepEqual(m.lot.map((x) => x.agent_id), [maxime.f.id]);
  assert.equal(m.questions[0].agent_id, partage.f.id);
  // Nora n'a rien et ne se voit rien demander.
  const n = await M.mesRelances(NORA, { maintenantD: MAINTENANT });
  assert.equal(n.lot.length, 0);
  assert.equal(n.questions_total, 0);

  // Maxime dit oui : l'agent est à lui, la question disparaît chez Coralie ; Annuler la remet.
  const oui = M.repondreAMoi({ agent_id: partage.f.id, oui: true }, MAXIME);
  assert.equal(Records.get('AgentImmo', partage.f.id).referent, MAXIME.email);
  assert.equal((await M.mesRelances(CORALIE, { maintenantD: MAINTENANT })).questions_total, 0);
  M.annulerReponse(oui.avant);
  assert.equal(Records.get('AgentImmo', partage.f.id).referent, null);
  // Coralie dit non : il revient au seul autre, Maxime ; son lot du jour ne bouge pas, l'agent l'attend ensuite.
  M.repondreAMoi({ agent_id: partage.f.id, oui: false }, CORALIE);
  const m2 = await M.mesRelances(MAXIME, { maintenantD: MAINTENANT });
  assert.equal(m2.questions_total, 0);
  assert.equal(m2.lot.length, 1, 'rien ne se rajoute dans la journée');
  assert.equal(m2.restantes, 1);
  void coralie;
});

test('pour reprendre : le mail resté sans réponse, ce qui était convenu, écrit une fois puis gardé', async () => {
  const f = Records.create('AgentImmo', { nom: 'Julie Mer', telephones: ['0493009999'], prochaine: { le: plus(-1), quoi: 'rentrer un local à Antibes en septembre' } });
  const a = Records.create('AgenceProspect', { nom: 'Mer Immobilier', telephone: '0493009999', carnet_id: f.id, hors_liste: true });
  Records.create('AppelAgent', { agent_id: f.id, agence_id: a.id, etat: 'valide', le: '2026-09-10T10:00:00Z', par: CORALIE.email, issue: 'a_rappeler', resume: 'Elle va rentrer un local à Antibes en septembre.' });
  Records.create('ProspectionMail', { agent_id: f.id, etat: 'envoye', envoye_le: '2026-09-11T10:00:00Z', objet: 'Suite à notre échange' });
  let appels = 0;
  const lire = async (prompt) => { appels++; assert.match(prompt, /sans réponse/); assert.match(prompt, /local à Antibes/); return { resume: 'Le 10 septembre — elle annonçait un local.', angle: 'Vous m’aviez dit en septembre…', situation: 'Coralie l’a eue le 10 septembre — un local à Antibes annoncé.' }; };
  const r = await M.reprise(a.id, { motif: 'Engagement', lire });
  assert.equal(r.resume, 'Le 10 septembre, elle annonçait un local.');
  assert.equal(r.mail.sans_reponse, true);
  assert.equal(r.situation, 'Coralie l’a eue le 10 septembre, un local à Antibes annoncé.');
  await M.reprise(a.id, { motif: 'Engagement', lire });
  assert.equal(appels, 1, 'gardé tant que rien ne change');
  // Rien à résumer : la phrase simple, sans IA.
  const vide = Records.create('AgenceProspect', { nom: 'Rien', telephone: '0493008888' });
  const s = await M.reprise(vide.id, { lire: async () => { throw new Error('pas d’IA'); } });
  assert.match(s.angle, /murs de commerce/);
  assert.equal(M.angleSimple({ mail: { le: '2026-11-12T10:00:00Z', objet: 'Dossier Nice', sans_reponse: true } }).includes('indésirables'), true);
  assert.equal(M.situationSimple({ appels: [{ le: '2026-10-20T10:00:00Z', par: 'Maxime', issue: 'Pas de bien pour l\'instant' }], mail: null, convenu: null }, 'Point mensuel : nouveau client qui cherche des murs commerciaux.'),
    "Dernier appel le 20 octobre (Maxime) : pas de bien pour l'instant. Aucun mail envoyé. Aujourd'hui : nouveau client qui cherche des murs commerciaux.");
});

test('pour reprendre depuis l\'agent seul (page Relances) : sans agence, la fiche suffit, rien n\'est créé, gardé sur la fiche', async () => {
  const f = Records.create('AgentImmo', { nom: 'Paul Sansagence', agence: 'Solo Immo', telephones: ['0493007777'] });
  Records.create('AppelAgent', { agent_id: f.id, etat: 'valide', le: '2026-10-02T10:00:00Z', par: MAXIME.email, issue: 'a_rappeler', resume: 'Il cherche un acquéreur pour des murs loués à Grasse.' });
  const avant = Records.list('AgenceProspect').length;
  let appels = 0;
  const lire = async (prompt) => { appels++; assert.match(prompt, /Grasse/); return { resume: 'Le 2 octobre : des murs loués à Grasse.', angle: 'Les murs de Grasse, où en est-il ?', situation: 'Maxime l’a eu le 2 octobre.' }; };
  const r = await M.reprise('', { agentId: f.id, motif: 'Point de suivi', lire });
  assert.equal(r.ok, true);
  assert.equal(r.angle, 'Les murs de Grasse, où en est-il ?');
  assert.equal(Records.list('AgenceProspect').length, avant, 'aucune agence créée');
  assert.ok(Records.get('AgentImmo', f.id).reprise_relance?.sig, 'gardée sur la fiche');
  await M.reprise('', { agentId: f.id, motif: 'Point de suivi', lire });
  assert.equal(appels, 1, 'gardé tant que rien ne change');
  assert.equal((await M.reprise('', { agentId: 'inconnu' })).ok, false);
});

test('supprimer une relance de la carte : elle sort, rien ne la remplace ; Annuler la remet', async () => {
  const liste = Records.create('ListeAgences', { ville: 'Lyon' });
  const JULES = { email: 'jules.b@klocka.immo', role: 'admin' };
  const fs_ = Array.from({ length: M.PAR_JOUR + 1 }, (_, i) => {
    const tel = `04780002${String(i).padStart(2, '0')}`;
    const f = Records.create('AgentImmo', { nom: `Lyon ${i}`, telephones: [tel], referent: JULES.email, prochaine: { le: plus(-1 - i), quoi: 'rappeler comme convenu' }, statut: 'en_discussion', dernier_contact_le: `${plus(-20)}T10:00:00Z` });
    Records.create('AgenceProspect', { liste_id: liste.id, nom: `Agence Lyon ${i}`, telephone: tel, carnet_id: f.id });
    return f;
  });
  const r = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.equal(r.lot.length, M.PAR_JOUR);
  const vise = r.lot[0];
  const s = await M.supprimerRelance(vise.cle, JULES, { maintenantD: MAINTENANT });
  assert.equal(s.ok, true);
  assert.equal(Records.get('AgentImmo', vise.agent_id).prochaine, null);
  const r2 = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.equal(r2.lot.length, M.PAR_JOUR - 1, 'pas remplacée');
  assert.ok(!r2.lot.some((x) => x.cle === vise.cle));
  assert.equal((await M.supprimerRelance(vise.cle, JULES, { maintenantD: MAINTENANT })).ok, false, 'déjà supprimée');
  assert.equal((await M.supprimerRelance('inconnue', JULES, { maintenantD: MAINTENANT })).ok, false);
  M.remettreRelance(s.avant, JULES);
  const f = Records.get('AgentImmo', vise.agent_id);
  assert.equal(f.prochaine.quoi, 'rappeler comme convenu');
  assert.ok(!(f.journal || []).some((j) => j.texte === 'Retiré des relances'));
  const r3 = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.equal(r3.lot[0].cle, vise.cle, 'revenue à sa place');
  assert.equal(r3.lot.length, M.PAR_JOUR);
  void fs_;
});

test("« Pas à moi » : l'agent n'est plus à moi, sa place se remplit, il va à l'autre qui l'a appelé ; Annuler le remet", async () => {
  // Un référent qui a dit non ne fait plus foi.
  assert.equal(M.proprietaireDe({ fiche: { referent: CORALIE.email, pas_a_moi: [CORALIE.email] }, appels: [{ par: MAXIME.email, le: '1' }] }).qui, MAXIME.email);
  // Les agents de Lyon de Jules (test d'avant) : un lot plein, un qui attend.
  const JULES = { email: 'jules.b@klocka.immo', role: 'admin' };
  const r = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.equal(r.lot.length, M.PAR_JOUR);
  const vise = r.lot[1];
  Records.create('AppelAgent', { agent_id: vise.agent_id, agence_id: vise.agence_id, etat: 'valide', le: `${plus(-30)}T10:00:00Z`, par: MAXIME.email, issue: 'pas_de_murs' });
  const p = M.pasAMoi(vise.cle, JULES, { maintenantD: MAINTENANT });
  assert.equal(p.ok, true);
  const f = Records.get('AgentImmo', vise.agent_id);
  assert.equal(f.referent, null);
  assert.deepEqual(f.pas_a_moi, [JULES.email]);
  const r2 = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.ok(!r2.lot.some((x) => x.cle === vise.cle), 'sortie de mon lot');
  assert.equal(r2.lot.length, M.PAR_JOUR, 'sa place remplie par la suivante');
  const ctx = { fiche: f, agence: Records.get('AgenceProspect', vise.agence_id), appels: Records.list('AppelAgent').filter((x) => x.agent_id === vise.agent_id) };
  assert.equal(M.proprietaireDe(ctx).qui, MAXIME.email, "à Maxime, qui l'a appelé");
  assert.equal(M.pasAMoi(vise.cle, JULES, { maintenantD: MAINTENANT }).ok, false, 'plus dans mon lot');
  M.annulerPasAMoi(p.avant, JULES);
  assert.equal(Records.get('AgentImmo', vise.agent_id).referent, JULES.email);
  const r3 = await M.mesRelances(JULES, { maintenantD: MAINTENANT });
  assert.equal(r3.lot[1].cle, vise.cle, 'revenue à sa place');
});

test("les relances d'après : cinq par jour ouvré, jamais avant leur date", () => {
  // Le vendredi 4 déc. 2026 : le jour d'après est le lundi 7.
  const dues = Array.from({ length: 6 }, (_, i) => ({ cle: `d${i}`, le: '2026-11-20' }));
  const r = M.repartirParJour([...dues, { cle: 'v1', le: '2026-12-08' }, { cle: 'v2', le: '2026-12-12' }], '2026-12-04', 5);
  assert.deepEqual(r.map((x) => x.prevu), ['2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-08', '2026-12-08', '2026-12-14']);
  assert.deepEqual(r.slice(5).map((x) => x.cle), ['d5', 'v1', 'v2']);
  assert.deepEqual(M.repartirParJour([], '2026-12-04'), []);
});

test("le calendrier remonte le temps : les appels de chacun, jour par jour, avec l'agent retrouvé par son nom", async () => {
  const f = Records.create('AgentImmo', { nom: 'Lucien Passé', agence: 'Agence Hier', ville: 'Lyon' });
  const il_y_a = (n) => { const d = new Date(`${JOUR}T10:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d; };
  const jourDe = (d) => d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
  const vieux = il_y_a(40);
  Records.create('AppelAgent', { agent: 'lucien  passé', par: MAXIME.email, le: vieux.toISOString(), etat: 'valide', issue: 'pas_de_murs' });
  Records.create('AppelAgent', { agent: 'Essai', par: MAXIME.email, le: vieux.toISOString(), etat: 'valide', essai: true });
  const mois = jourDe(vieux).slice(0, 7);
  const c = await M.calendrier(CORALIE, { maintenantD: MAINTENANT, mois });
  assert.equal(c.debut, `${mois}-01`);
  const j = c.jours.find((x) => x.jour === jourDe(vieux));
  assert.equal(j.appels.length, 1, 'sans les essais');
  assert.equal(j.appels[0].agent_id, f.id, 'retrouvé par son nom');
  assert.equal(j.appels[0].par, 'Maxime');
  assert.equal(j.appels[0].moi, false);
  assert.equal(j.appels[0].issue, "Pas de bien pour l'instant");
  assert.equal(j.faits, 0, 'les miens seulement dans le chiffre');
  // Plus loin qu'un an : on s'arrête à un an.
  const loin = await M.calendrier(CORALIE, { maintenantD: MAINTENANT, mois: '2000-01' });
  assert.ok(loin.debut > '2000-01-01');
});

test("le calendrier montre aussi les relances du jour des autres, en lecture, avec leur prénom", async () => {
  Records.create('LotRelances', { par: NORA.email, jour: JOUR, items: [{ cle: 'autre-1', nom: 'Agent de Nora', motif: { cle: 'agent_a', libelle: 'Agent A' } }, { cle: 'autre-2', nom: 'Retiré', supprimee: true }] });
  const c = await M.calendrier(CORALIE, { maintenantD: MAINTENANT });
  const j = c.jours.find((x) => x.jour === JOUR);
  const x = j.items.find((y) => y.cle === 'autre-1');
  assert.ok(x, 'la relance de Nora est là');
  assert.equal(x.moi, false);
  assert.equal(x.par, 'Nora');
  assert.ok(!j.items.some((y) => y.cle === 'autre-2'), 'sans les retirées');
  assert.ok(j.items.filter((y) => y.moi).every((y) => y.par === 'Coralie'));
});

test("décaler une relance : elle quitte la liste du jour et tient le jour choisi dans le calendrier ; jamais dans le passé ni le week-end", async () => {
  const { ouvre } = await import('./regles.js');
  assert.equal(M.decalerRelance({ cle: 'x', jour: plus(-1) }, CORALIE, { maintenantD: MAINTENANT }).ok, false, 'pas dans le passé');
  assert.equal(M.decalerRelance({ jour: plus(3) }, CORALIE, { maintenantD: MAINTENANT }).ok, false, 'quelle relance');
  let samedi = plus(1); for (let i = 1; i < 8; i++) { const j = plus(i); if (new Date(`${j}T12:00:00Z`).getUTCDay() === 6) { samedi = j; break; } }
  assert.equal(M.decalerRelance({ cle: 'x', jour: samedi }, CORALIE, { maintenantD: MAINTENANT }).ok, false, 'pas le week-end');
  const avant = await M.mesRelances(CORALIE, { maintenantD: MAINTENANT });
  const x = avant.lot.find((l) => !l.fait);
  assert.ok(x, 'une relance à décaler');
  const cible = ouvre(plus(9));
  const d = M.decalerRelance({ cle: x.cle, agent_id: x.agent_id, jour: cible }, CORALIE, { maintenantD: MAINTENANT });
  assert.equal(d.ok, true);
  const apres = await M.mesRelances(CORALIE, { maintenantD: MAINTENANT });
  assert.ok(!apres.lot.some((l) => l.cle === x.cle), "elle quitte aujourd'hui");
  const c = await M.calendrier(CORALIE, { maintenantD: MAINTENANT });
  const j = c.jours.find((y) => y.jour === cible);
  const ici = j.items.find((y) => y.cle === x.cle);
  assert.ok(ici, 'elle est au jour choisi');
  assert.equal(ici.decale_au, cible);
  assert.equal(ici.decalee, false, 'pas « décalée faute de place »');
  // Annuler : elle revient.
  assert.equal(M.annulerDecalage(d.id, MAXIME).ok, false, "pas le report d'un autre");
  assert.equal(M.annulerDecalage(d.id, CORALIE).ok, true);
  assert.ok((await M.mesRelances(CORALIE, { maintenantD: MAINTENANT })).lot.some((l) => l.cle === x.cle));
});
