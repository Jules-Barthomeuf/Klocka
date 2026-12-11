// Les programmes d'emailing : qui est dû, ce qu'il reçoit, le plafond par analyste, l'arrêt à la réponse, le webinaire.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-programmes-'));
process.env.APP_URL = 'https://klocka.test';
process.env.EMAILING_TEST_TO = '';

const { Records } = await import('../db.js');
const J = await import('./journal.js');
const P = await import('./programmes.js');
const N = await import('../prospection/niveaux.js');

const NORA = 'nora.l@klocka.immo';
const ilYa = (j) => new Date(Date.now() - j * 86400000).toISOString();
const agent = (x) => Records.create('AgentImmo', { statut: 'en_discussion', referent: NORA, ...x });
const prog = (regle) => P.assurerProgrammes().find((p) => p.regle === regle);
const lignes = (pid) => J.aValider(500).filter((l) => l.automatisation_id === pid);

Records.create('DemandeClient', { active: true, client_nom: 'DUPONT', type_commerce: 'boulangerie', budget_max: 900000, rendement_min: 6, zones: ['Cannes'] });
P.poserSignature(NORA, { nom: 'Nora Lorinquer', telephone: '06 12 34 56 78' });

test('le contenu : recherches de sa ville, sinon critères généraux ; sans mois, la phrase disparaît', () => {
  const m = P.MODELES.reactivation;
  const avec = P.rendre(m, P.varsAgent({ prenom: 'Marc', ville: 'Cannes' }, [{ quoi: 'Murs de boulangerie', budget_max: 900000, rendement_min: 6 }], { signature: { analyste: 'Nora Lorinquer', telephone: '06 12' }, dernierEchange: '2026-09-10' }));
  assert.equal(avec.objet, 'Recherche de murs commerciaux à Cannes');
  assert.match(avec.texte, /^Bonjour Marc,\n\nNous avions échangé en septembre\. Je reviens vers vous car nous avons en ce moment un investisseur en recherche active à Cannes :\n- Murs de boulangerie, budget jusqu'à 900 k€, rendement visé 6 %/);
  assert.match(avec.texte, /Bien à vous,\nNora Lorinquer, Klocka\n06 12$/);
  const sans = P.rendre(m, P.varsAgent({}, [], { signature: { analyste: 'Nora' } }));
  assert.match(sans.texte, /^Bonjour,\n\nJe reviens vers vous car nous avons en ce moment des investisseurs en recherche active dans votre secteur :\n- Murs commerciaux loués, budget jusqu'à 3 M€, rendement dès 5 %/);
  assert.match(sans.texte, /Nora, Klocka$/);
});

test('la réactivation : plus de 60 jours sans contact, hors résidentiel, ne plus appeler et agents sans analyste', async () => {
  const dormant = agent({ prenom: 'Marc', ville: 'Cannes', emails: ['marc@a.fr'], dernier_contact_le: ilYa(90) });
  agent({ prenom: 'Lou', emails: ['lou@a.fr'], dernier_contact_le: ilYa(10) });
  agent({ prenom: 'Rés', emails: ['res@a.fr'], dernier_contact_le: ilYa(90), remarques: 'Fait surtout du résidentiel' });
  agent({ prenom: 'Stop', emails: ['stop@a.fr'], dernier_contact_le: ilYa(90), ne_plus_appeler: true });
  agent({ prenom: 'Seul', emails: ['seul@a.fr'], dernier_contact_le: ilYa(90), referent: null });
  agent({ prenom: 'Paul', emails: ['p@a.fr'], dernier_contact_le: ilYa(90), referent: 'paul.dz@klocka.immo' });
  const n = await P.preparer();
  assert.ok(n >= 1);
  const r = lignes(prog('reactivation').id);
  assert.deepEqual(r.map((l) => l.email), ['marc@a.fr']);
  assert.equal(r[0].canal, 'gmail');
  assert.equal(r[0].boite, NORA);
  assert.equal(r[0].etat, 'a_valider');
  assert.match(r[0].texte, /un investisseur en recherche active à Cannes/);
  assert.match(r[0].texte, /Nora Lorinquer, Klocka\n06 12 34 56 78\n\nSi vous préférez ne plus recevoir ces messages : https:\/\/klocka\.test\//);
  // Le même jour, rien en double ; la réactivation ne repasse jamais.
  assert.equal(await P.preparer(), 0);
  J.majFile(r[0].id, { etat: 'envoye', envoye_le: new Date().toISOString() });
  assert.equal(await P.preparer(), 0);
  assert.equal(dormant.id.length > 0, true);
});

test('le plafond par analyste et par jour', async () => {
  const p = prog('reactivation');
  P.modifier(p.id, { plafond_jour: 1 });
  agent({ prenom: 'A1', emails: ['a1@b.fr'], dernier_contact_le: ilYa(100) });
  agent({ prenom: 'A2', emails: ['a2@b.fr'], dernier_contact_le: ilYa(100) });
  await P.preparer();
  // Un seul de plus aujourd'hui : Marc était déjà compté ce jour.
  assert.equal(lignes(p.id).length, 0);
  P.modifier(p.id, { plafond_jour: 2 });
  await P.preparer();
  assert.equal(lignes(p.id).length, 1);
  P.modifier(p.id, { plafond_jour: 40 });
});

test('les recherches : B toutes les deux semaines, A jamais', async () => {
  const p = prog('recherches');
  agent({ prenom: 'Bea', emails: ['bea@c.fr'], ville: 'Cannes', dernier_contact_le: ilYa(20) });
  agent({ prenom: 'Ana', emails: ['ana@c.fr'], ville: 'Cannes', dernier_contact_le: ilYa(20), derniere_fiche_le: ilYa(30) });
  agent({ prenom: 'Bob', emails: ['bob@c.fr'], ville: 'Cannes', dernier_contact_le: ilYa(5) });
  await P.preparer();
  const emails = lignes(p.id).map((l) => l.email);
  assert.ok(emails.includes('bea@c.fr'));
  assert.ok(!emails.includes('ana@c.fr'));
  assert.ok(!emails.includes('bob@c.fr'));
  assert.match(lignes(p.id).find((l) => l.email === 'bea@c.fr').objet, /^Nos clients cherchent à Cannes$/);
});

test('une réponse arrête le programme et met « le rappeler » dans les relances', async () => {
  const p = prog('recherches');
  const l = lignes(p.id).find((x) => x.email === 'bea@c.fr');
  J.majFile(l.id, { etat: 'envoye', envoye_le: ilYa(1) });
  const r = await P.apresReponse('bea@c.fr', { main: true, par: NORA });
  assert.equal(r.ok, true);
  const f = Records.get('AgentImmo', r.agent);
  const rel = N.relanceDuNiveau(f, { niveau: 'B', jour: new Date().toISOString().slice(0, 10) });
  assert.equal((rel.appel || rel.suivante)?.motif, 'reponse_mail');
  assert.ok(Records.list(P.ARRET).some((a) => a.email === 'bea@c.fr' && a.raison === 'reponse'));
  const s = await P.statistiques(p);
  assert.equal(s.reponses, 1);
});

test('le webinaire : replay aux absents, simulateur aux présents, au nom de Paul', async () => {
  const w = Records.create('EmailingWebinaire', { nom: 'Murs 101', date: ilYa(3), liste_id: 'L1', replay: 'https://replay.test/x' });
  const pr = J.contactPour('present@d.fr', { prenom: 'Pia', listes: ['L1'] });
  J.contactPour('absent@d.fr', { prenom: 'Abel', listes: ['L1'] });
  J.emettre('webinaire_present', { email: 'present@d.fr', contact_id: pr.id, charge: { webinaire_id: w.id }, cle: 'wp1' });
  const { programme } = P.creerWebinaire(w.id);
  assert.equal(programme.repondre_a, P.PAUL);
  await P.preparer();
  const r = lignes(programme.id);
  assert.equal(r.length, 2);
  assert.equal(r.find((l) => l.email === 'present@d.fr').objet, 'Votre simulateur, comme promis');
  assert.equal(r.find((l) => l.email === 'absent@d.fr').objet, 'Le replay du webinaire');
  assert.equal(r[0].canal, 'resend');
  assert.ok(r[0].html && r[0].html.includes('<'));
  const e = await P.aEnvoyer();
  assert.ok(e.lots.some((x) => x.programme.id === programme.id && x.lignes.length === 2));
});

test('un passage entre crochets bloque le mail ; un bouton n\'en est pas un', () => {
  assert.equal(P.aCompleter('acheté [prix] pour'), true);
  assert.equal(P.aCompleter('[[Réserver un appel|https://x]]'), false);
  assert.equal(P.aCompleter('Bonjour {{prenom}}'), false);
});

