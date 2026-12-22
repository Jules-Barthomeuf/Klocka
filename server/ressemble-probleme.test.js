import test from 'node:test';
import assert from 'node:assert/strict';
import { ressembleAUnProbleme } from '../src/lib/ressemble-probleme.js';

test('Klock reconnaît un problème signalé, pas une question de travail', () => {
  for (const t of ['la plateforme bug', 'Ça beugue sur la page Projets', "le bouton Envoyer ne marche pas", "la carte ne s'affiche plus",
    'page blanche quand j\'ouvre un dossier', "j'ai un message d'erreur", 'erreur 502 sur le CRM', 'ça a planté', 'rien ne se passe quand je clique']) {
    assert.equal(ressembleAUnProbleme(t), true, t);
  }
  for (const t of ['Qui dois-je rappeler ce matin ?', 'Prépare le mail pour Claire', 'Le locataire est-il solide ?', 'bug', '',
    'Il marche à pied jusqu\'au local', 'Le loyer est trop haut pour lui']) {
    assert.equal(ressembleAUnProbleme(t), false, t);
  }
});
