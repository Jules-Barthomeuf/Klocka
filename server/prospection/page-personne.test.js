// La page de la personne de l'appel : la page équipe parmi les pages lues, l'adresse d'une réponse.

import test from 'node:test';
import assert from 'node:assert/strict';
import { pageEquipe, premiereUrl } from './page-personne.js';

test('la page équipe parmi les pages lues du site, puis qui sommes-nous', () => {
  assert.equal(pageEquipe(['https://a.fr/', 'https://a.fr/qui-sommes-nous/', 'https://a.fr/notre-equipe/']), 'https://a.fr/notre-equipe/');
  assert.equal(pageEquipe(['https://a.fr/', 'https://a.fr/qui-sommes-nous/']), 'https://a.fr/qui-sommes-nous/');
  assert.equal(pageEquipe(['https://a.fr/contact']), null);
  assert.equal(premiereUrl('La page : https://www.agence.fr/equipe/martin-durand.'), 'https://www.agence.fr/equipe/martin-durand');
  assert.equal(premiereUrl('aucune'), null);
});

test('la personne de l\'appel : son nom dans son mail, la même personne écrite autrement', async () => {
  const { nomDuMail, memePersonne, cleNom, consigneReperage } = await import('./page-personne.js');
  assert.equal(nomDuMail('paul.martin@cw-rennes.fr'), 'Paul Martin');
  assert.equal(nomDuMail('yveslaurent.martin@cw-rennes.fr'), 'Yveslaurent Martin');
  assert.equal(nomDuMail('contact@cw-rennes.fr'), null);
  assert.equal(nomDuMail('agence.rennes@x.fr'), null);
  assert.equal(nomDuMail('pmartin@x.fr'), null);
  assert.equal(cleNom('Stéphane  DAUPHIN'), 'stephane dauphin');
  assert.ok(memePersonne('Martin', 'Paul Martin'));
  assert.ok(memePersonne('Stéphane Dauphin', 'stephane dauphin'));
  assert.ok(!memePersonne('Paul Martin', 'Pierre Durand'));
  assert.ok(memePersonne('Philippe Menouri', 'Philippe Menoury'));
  assert.ok(!memePersonne('Paul Martin', 'Paul Morin'));
  assert.ok(!memePersonne('', 'Paul'));
  const c = consigneReperage({ texte: 'Oui, c\'est Paul Martin.', notes: 'paul.martin@x.fr', agence: 'Agence X' });
  assert.match(c, /Agence X/);
  assert.match(c, /paul\.martin@x\.fr/);
});

test('une personne introuvable ne se recherche pas deux fois dans la journée, sauf nom plus complet', async () => {
  const { dejaIntrouvable } = await import('./page-personne.js');
  const t = Date.now();
  const essais = [{ nom: 'Martin', le: t - 3600_000 }, { nom: 'Philippe Menouri', le: t - 3600_000 }];
  assert.ok(dejaIntrouvable(essais, 'Martin', t));
  assert.ok(dejaIntrouvable(essais, 'Philippe Menoury', t));
  assert.ok(!dejaIntrouvable(essais, 'Paul Martin', t));
  assert.ok(!dejaIntrouvable(essais, 'Claire Durand', t));
  assert.ok(!dejaIntrouvable(essais, 'Martin', t + 24 * 3600_000));
  assert.ok(!dejaIntrouvable(undefined, 'Martin', t));
});

test('la page ne se cherche que si quelqu\'un a répondu', async () => {
  const { aRepondu } = await import('./page-personne.js');
  const echange = 'Agence du Port bonjour. Oui bonjour, je cherche des murs commerciaux loués pour nos investisseurs. D\'accord, alors en ce moment j\'en ai deux, un restaurant et une pharmacie dans le centre.';
  assert.ok(aRepondu(echange));
  assert.ok(!aRepondu('Allô ?'));
  assert.ok(!aRepondu(''));
  assert.ok(!aRepondu(`Bonjour, vous êtes bien sur la messagerie de l'agence. ${echange}`));
  assert.ok(!aRepondu(`Nous ne pouvons pas vous répondre pour le moment. Laissez-nous votre message après le bip sonore. ${echange}`));
});
