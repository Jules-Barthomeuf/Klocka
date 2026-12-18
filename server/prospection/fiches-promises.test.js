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

test('phrasePromesse : ce que dit un agent qui va envoyer, pas ce que l\'équipe envoie', () => {
  assert.ok(P.phrasePromesse('Je vous envoie la fiche ce soir.'));
  assert.ok(P.phrasePromesse('Bon voilà, écoutez, je vous envoie tout, et puis on en reparle.'));
  assert.ok(P.phrasePromesse('il a deux fiches de murs à m\'envoyer cette semaine'));
  assert.ok(P.phrasePromesse('Écoutez, je vais regarder ce que j\'ai.'));
  assert.ok(P.phrasePromesse('L\'agent va nous envoyer le dossier du local.'));
  assert.equal(P.phrasePromesse('Je vous envoie une présentation de notre activité par mail.'), null);
  assert.equal(P.phrasePromesse('Je vous envoie un mail.'), null);
  assert.equal(P.phrasePromesse('Rappelez-moi jeudi prochain.'), null);
  // Dans une transcription brute, l'analyste parle aussi : « je vais regarder » seul n'y suffit pas.
  assert.equal(P.phrasePromesse('Je vais regarder ça.', { strict: true }), null);
  assert.ok(P.phrasePromesse('Je vous envoie la fiche demain.', { strict: true }));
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
    appel({ agent_id: 'a4', le: '2026-12-12T09:00:00Z', issue: 'interesse', resume: 'Intéressée par notre activité.' }),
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
