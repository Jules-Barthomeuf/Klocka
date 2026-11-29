// Notre analyse des pièces en lignes, pour les messages de l'assistant (28 nov. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseEnLignes } from './analyse-en-clair.js';
import { consigne } from '../fiche-dossier/ranger.js';

test('analyse en clair : chaque ligne lue, sa pièce, sa page, son état ; rien si rien n\'est lu', () => {
  const analyse = { grilles: [
    { id: 'bail', titre: 'Bail', lignes: [
      { libelle: 'Durée', valeur: '9 ans, du 23/04/2024 au 22/04/2033', statut: 'verifie', retenue: 'd1', sources: [{ document_id: 'd1', document_titre: 'Bail commercial', page: 1, citation: 'Il prendra effet le 23 avril 2024.' }] },
      { libelle: 'Taxe foncière', valeur: 'Refacturée au preneur', statut: 'ia', note: 'à revoir avec le notaire', sources: [{ document_id: 'd1', document_titre: 'Bail commercial', page: 2 }] },
      { libelle: 'Pas-de-porte', valeur: '' },
    ] },
    { id: 'quittances', titre: 'Quittances', lignes: [] },
  ] };
  const t = analyseEnLignes(analyse);
  assert.match(t, /^Bail :/);
  assert.match(t, /- Durée : 9 ans, du 23\/04\/2024 au 22\/04\/2033 \(Bail commercial, p\. 1\) \[vérifié\] « Il prendra effet le 23 avril 2024\. »/);
  assert.match(t, /- Taxe foncière : Refacturée au preneur \(Bail commercial, p\. 2\) \[lu par l'IA, à confirmer\] Note de l'équipe : à revoir avec le notaire/);
  assert.doesNotMatch(t, /Pas-de-porte|Quittances/);
  assert.equal(analyseEnLignes({ grilles: [] }), '');
  assert.equal(analyseEnLignes(null), '');
});

test('analyse en clair : la consigne du rangement la donne quand un bien en a une', () => {
  const avec = consigne('Le client a des questions sur le bail', [{ cle: 'deal:x', genre: 'bien', nom: 'KFC Lyon' }], { email: 'maxime.p@klocka.immo' }, { analyses: [{ nom: 'KFC Lyon', texte: 'Bail :\n- Durée : 9 ans' }] });
  assert.match(avec, /Ce que notre analyse des pièces dit de « KFC Lyon »/);
  assert.match(avec, /- Durée : 9 ans/);
  const sans = consigne('Le client a des questions sur le bail', [{ cle: 'deal:x', genre: 'bien', nom: 'KFC Lyon' }], { email: 'maxime.p@klocka.immo' });
  assert.doesNotMatch(sans, /Ce que notre analyse des pièces dit de/);
});

test('analyse en clair : une alerte { statut, motif } se lit par son motif, jamais « [object Object] »', () => {
  const t = analyseEnLignes({ grilles: [{ id: 'bail', titre: 'Bail', lignes: [
    { libelle: 'Échéance', valeur: '30/04/2014', statut: 'verifie', alerte: { statut: 'warning', motif: 'Bail échu, en tacite reconduction.' } },
    { libelle: 'Indexation', valeur: 'ICC', statut: 'verifie', alerte: 'Indice ancien.' },
  ] }] });
  assert.doesNotMatch(t, /object Object/);
  assert.match(t, /Point d'attention : Bail échu, en tacite reconduction\./);
  assert.match(t, /Point d'attention : Indice ancien\./);
});
