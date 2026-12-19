// Paul AI (19 déc. 2026) : le texte système, le marqueur « à demander », les questions à Paul devenues règles.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-paul-chat-'));
process.env.ANTHROPIC_API_KEY = '';
const P = await import('./chat.js');
const L = await import('../llm.js');

const jules = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules' };
const paul = { email: 'paul.dz@klocka.immo', role: 'admin', full_name: 'Paul de Zulueta' };

test('le marqueur « à demander » est retiré du texte et signalé', () => {
  assert.deepEqual(P.lireReponse('Je pense que oui.\n[A_DEMANDER]'), { texte: 'Je pense que oui.', a_demander: true });
  assert.deepEqual(P.lireReponse('Écoute, on y va.'), { texte: 'Écoute, on y va.', a_demander: false });
});

test('le profil et les réponses de Paul entrent dans le texte système', () => {
  const s = P.systeme({ texteProfil: 'PROFIL-ICI', reponses: [{ question: 'Offre basse ?', reponse: 'On sonde l\'agent.', repondu_le: '2026-12-20T10:00:00Z' }] });
  assert.match(s, /PROFIL-ICI/);
  assert.match(s, /Offre basse \?/);
  assert.match(s, /On sonde l'agent\./);
});

test('poser, répondre : la réponse de Paul devient une règle ; rapportée si ce n\'est pas lui', () => {
  assert.equal(P.poser(jules, { question: '  ' }).ok, false);
  const q = P.poser(jules, { question: 'Deux clients pour un dossier : qui en premier ?', essai: 'Celui qui est prêt.' }).question;
  assert.equal(P.questions().ouvertes.length, 1);
  const r = P.repondre(paul, q.id, { reponse: 'Celui qui a le financement le plus solide.' }).question;
  assert.equal(r.statut, 'repondue');
  assert.equal(r.rapportee, false);
  assert.equal(P.questions().ouvertes.length, 0);
  assert.match(P.systeme({ texteProfil: '' }), /financement le plus solide/);
  const q2 = P.poser(jules, { question: 'Autre' }).question;
  assert.equal(P.repondre(jules, q2.id, { reponse: 'Vocal recopié' }).question.rapportee, true);
});

test('demander : une réponse du modèle, marqueur lu', async () => {
  L.brancherClientAgentPourTests({ messages: { create: async () => ({ usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pas sûr.\n[A_DEMANDER]' }] }) } });
  const r = await P.demander(jules, { question: 'On baisse les honoraires ?' });
  assert.equal(r.ok, true);
  assert.equal(r.a_demander, true);
  assert.equal(r.texte, 'Pas sûr.');
  assert.equal((await P.demander(jules, { question: '' })).ok, false);
});

test('les rendez-vous d\'un client, par son nom, sans accents ; les outils de Paul AI ne font que lire', async () => {
  const { Records } = await import('../db.js');
  Records.create('SeanceVisio', { client_nom: 'Benjamin MARIE', titre_visio: 'Visio avec Klocka', debut: '2026-12-16T09:30:00Z', repliques: [{ nom: 'Paul de Zulueta', texte: 'OK ?' }] });
  const r = P.rendezVousClient('benjamin marie');
  assert.equal(r.rendez_vous.length, 1);
  assert.match(r.rendez_vous[0].echanges, /Paul de Zulueta : OK \?/);
  assert.equal(P.rendezVousClient('Inconnu Total').rendez_vous.length, 0);
  assert.equal(P.LECTURES_PAUL.some((n) => /noter|pousser|envoyer|creer|mail/.test(n)), false);
});
