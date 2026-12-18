// Les fiches promises et pas reçues (18 déc. 2026, Jules).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-promises-'));
const P = await import('./fiches-promises.js');

test('phrasePromesse : c\'est l\'agent qui envoie ou qui regarde, jamais l\'équipe ni une demande de mail', () => {
  // Lui.
  assert.ok(P.phrasePromesse('Je vous envoie la fiche ce soir.'));
  assert.ok(P.phrasePromesse('Je vous envoie la fiche commerciale dans la journée.'));
  assert.ok(P.phrasePromesse('il a deux fiches de murs à m\'envoyer cette semaine'));
  assert.ok(P.phrasePromesse('Écoutez, je vais regarder ce que j\'ai et je reviens vers vous.'));
  assert.ok(P.phrasePromesse('Je regarde si j\'ai quelque chose dans mon portefeuille.'));
  assert.ok(P.phrasePromesse('L\'agent va nous envoyer le dossier du local.'));
  assert.ok(P.phrasePromesse('Il a deux fiches à nous envoyer.'));
  assert.ok(P.phrasePromesse('Elle va regarder ce qu\'elle a et nous recontacte.'));
  // L'équipe, ou une demande de mail (18 déc. 2026, Jules : « c'est l'inverse »).
  assert.equal(P.phrasePromesse('Je vous envoie une présentation de notre activité par mail.'), null);
  assert.equal(P.phrasePromesse('Je vous envoie un mail.'), null);
  assert.equal(P.phrasePromesse('Bon voilà, je vous envoie tout ça par mail.'), null);
  assert.equal(P.phrasePromesse('L\'agent demande un mail décrivant ce que Klocka recherche.'), null);
  assert.equal(P.phrasePromesse('Jules a promis d\'envoyer une présentation de son activité par mail avant de rappeler.'), null);
  assert.equal(P.phrasePromesse('Coralie va lui envoyer la fiche de nos recherches.'), null);
  assert.equal(P.phrasePromesse('Elle veut d\'abord recevoir nos critères par mail.'), null);
  assert.equal(P.phrasePromesse('Envoyez-moi vos critères, je regarderai.'), null);
  assert.equal(P.phrasePromesse('Je vais regarder ce que j\'ai comme clients pour ce bien.'), null);
  assert.equal(P.phrasePromesse('Elle prévoit un bien d\'ici un mois.'), null);
  assert.equal(P.phrasePromesse('Rappelez-moi jeudi prochain.'), null);
  // Dans une transcription brute, l'analyste parle aussi : « je vais regarder » seul n'y suffit pas.
  assert.equal(P.phrasePromesse('Je vais regarder ça.', { strict: true }), null);
  assert.ok(P.phrasePromesse('Je vous envoie la fiche demain.', { strict: true }));
});

test('promesseDe : demander un mail ne fait pas un intéressé ; un bien cité, si', () => {
  assert.equal(P.promesseDe({ issue: 'veut_mail', resume: 'L\'agent demande un mail décrivant ce que Klocka recherche.' }), null);
  assert.equal(P.promesseDe({ issue: 'interesse', resume: 'Intéressé par notre activité, veut un mail.' }), null);
  assert.equal(P.promesseDe({ issue: 'a_des_murs', resume: 'A un local loué.' }).genre, 'interesse');
  assert.equal(P.promesseDe({ issue: 'pas_de_murs', biens: ['une boulangerie louée, d\'ici un mois'], resume: 'Rien pour l\'instant.' }).genre, 'interesse');
  assert.equal(P.promesseDe({ issue: 'veut_mail', citations: { prochaine_etape: 'elle a des fiches à m\'envoyer, elle veut un mail' } }).genre, 'promis');
  assert.equal(P.promesseDe({ issue: 'a_des_murs', citations: { prochaine_etape: 'Je vous envoie la fiche ce soir.' } }).genre, 'promis');
});

const appel = (o) => ({ id: Math.random().toString(36), etat: 'valide', par: 'coralie@klocka.immo', ...o });

test('fichesPromises : promis sans fiche reste, fiche reçue après sort, porte fermée sort, intéressé à part', () => {
  const carnet = [
    { id: 'a1', nom: 'Anne Promet', emails: ['anne@x.fr'] },
    { id: 'a2', nom: 'Bruno Envoie', emails: ['bruno@x.fr'] },
    { id: 'a3', nom: 'Carl Ferme' },
    { id: 'a4', nom: 'Dora Curieuse' },
    { id: 'a5', nom: 'Eve Rien' },
    { id: 'a6', nom: 'Fred Stop', ne_plus_appeler: true },
  ];
  const appels = [
    appel({ agent_id: 'a1', le: '2026-12-10T09:00:00Z', issue: 'a_des_murs', citations: { prochaine_etape: 'Je vous envoie la fiche ce soir.' } }),
    appel({ agent_id: 'a2', le: '2026-12-10T09:00:00Z', issue: 'a_des_murs', citations: { prochaine_etape: 'Je vous envoie la fiche.' } }),
    appel({ agent_id: 'a3', le: '2026-12-01T09:00:00Z', issue: 'a_des_murs', resume: 'Il va nous envoyer le dossier.' }),
    appel({ agent_id: 'a3', le: '2026-12-08T09:00:00Z', issue: 'pas_interesse', resume: 'Plus intéressé.' }),
    appel({ agent_id: 'a4', le: '2026-12-12T09:00:00Z', issue: 'a_des_murs', resume: 'A un local loué à une banque.' }),
    appel({ agent_id: 'a5', le: '2026-12-12T09:00:00Z', issue: 'pas_de_murs', resume: 'Rien pour l\'instant.' }),
    appel({ agent_id: 'a6', le: '2026-12-12T09:00:00Z', issue: 'a_des_murs', resume: 'Je vous envoie la fiche.' }),
    appel({ agent_id: 'a1', le: '2026-12-11T09:00:00Z', issue: 'a_des_murs', essai: true, resume: 'Je vous envoie la fiche.' }),
  ];
  const fiches = [{ jour: '2026-12-11', agent_email: 'bruno@x.fr' }, { jour: '2026-12-01', agent_email: 'anne@x.fr' }];
  const r = P.fichesPromises({ appels, carnet, fiches, jour: '2026-12-18' });
  assert.deepEqual(r.lignes.map((l) => [l.nom, l.genre]), [['Anne Promet', 'promis'], ['Dora Curieuse', 'interesse']]);
  assert.equal(r.lignes[0].jours, 8);
  assert.equal(r.lignes[0].par, 'Coralie');
  assert.equal(r.lignes[0].derniere_fiche, '2026-12-01');
});
