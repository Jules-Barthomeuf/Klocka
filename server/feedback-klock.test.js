import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyser, Q_PAGE, Q_QUOI } from './feedback-klock.js';

test('une remarque claire ne pose aucune question', () => {
  assert.deepEqual(analyser({ texte: 'Le bouton Envoyer du CRM ne répond plus quand on clique dessus', page: '/CRM' }), { clair: true });
  assert.deepEqual(analyser({ texte: "Sur la Prospection, la liste des agents met dix secondes à s'afficher" }), { clair: true });
});

test('« Bof » pose une question, et jamais plus de deux', () => {
  const a = analyser({ texte: 'Bof' });
  assert.equal(a.clair, false);
  assert.equal(a.question, Q_PAGE);
  const b = analyser({ texte: 'Bof', precisions: ['Dossiers'], questions: [Q_PAGE] });
  assert.equal(b.question, Q_QUOI);
  assert.deepEqual(analyser({ texte: 'Bof', precisions: ['Dossiers', 'Un bug'], questions: [Q_PAGE, Q_QUOI] }), { clair: true });
});

test('la page d’origine évite « C’est sur quelle page ? »', () => {
  const a = analyser({ texte: 'Bof', page: '/Dossiers' });
  assert.equal(a.question, Q_QUOI);
  assert.equal(analyser({ texte: 'Bof', page: '/Feedback' }).question, Q_PAGE);
});

test('« Je ne sais pas » ne compte pas comme une réponse, mais la question n’est pas reposée', () => {
  const a = analyser({ texte: 'Bof', precisions: ['Je ne sais pas'], questions: [Q_PAGE] });
  assert.equal(a.question, Q_QUOI);
});

test('dans le doute, c’est clair : une remarque assez longue passe même sans page', () => {
  assert.deepEqual(analyser({ texte: 'Les chiffres du haut ne sont pas les bons depuis ce matin' }), { clair: true });
});
