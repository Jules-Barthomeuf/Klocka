// L'immeuble en 3D de l'onglet Copropriété (22 déc. 2026) : les résolutions rangées par partie, notre part, les conseils,
// la fiche de Claude refusée hors bornes, la demande qui attend la veille.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-immeuble-3d-'));
const { Records } = await import('../db.js');
const I = await import('./immeuble-3d.js');

test('chaque résolution de travaux va sur sa partie de l\'immeuble', () => {
  assert.equal(I.partieDe('Ravalement de la façade sur rue'), 'facade');
  assert.equal(I.partieDe('Réfection de la toiture et des chéneaux'), 'toit');
  assert.equal(I.partieDe('Étanchéité de la toiture terrasse'), 'toit');
  assert.equal(I.partieDe('Remplacement des colonnes d\'eaux usées'), 'cana');
  assert.equal(I.partieDe('Étude du plancher de cave'), 'cave');
  assert.equal(I.partieDe('Modernisation de l\'ascenseur'), 'asc');
  assert.equal(I.partieDe('Peinture de la cage d\'escalier'), 'parties_communes');
  assert.equal(I.partieDe('Approbation des comptes 2025'), null);
});

test('notre part vient de la quote-part du règlement', () => {
  assert.deepEqual(I.partDuLot('12 % (120/1 000)'), { pct: 12, detail: '120/1000' });
  assert.equal(I.partDuLot('Non trouvé'), null);
  const assemblees = [
    { annee: 2025, document_id: 'd1', resolutions: [
      { cle: 'd1:1', nom: 'Approbation des comptes', issue: 'adoptee', montant: null },
      { cle: 'd1:2', nom: 'Réfection de la toiture', issue: 'ajournee', montant: 120000 },
      { cle: 'd1:3', nom: 'Désignation du syndic', issue: 'adoptee', montant: 4200 },
    ] },
    { annee: 2026, document_id: 'd2', resolutions: [
      { cle: 'd2:1', nom: 'Ravalement de la façade', issue: 'adoptee', montant: 95000 },
      { cle: 'd2:2', nom: 'Colonnes d\'eau', issue: 'rejetee', montant: 40000, cachee: true },
      { cle: 'd2:3', nom: 'Changement de la porte d\'entrée', issue: 'adoptee', montant: null },
    ] },
  ];
  const im = I.immeubleDe({ assemblees, quotePartTexte: '12 % (120/1 000)' });
  assert.deepEqual(im.resolutions.map((r) => [r.cle, r.partie, r.notre_part]), [['d1:2', 'toit', 14400], ['d2:1', 'facade', 11400], ['d2:3', 'parties_communes', null]]);
  assert.deepEqual(im.annees, [2025, 2026]);
  assert.match(im.resolutions[0].conseil, /reviendra/);
  assert.match(im.resolutions[1].conseil, /11\s400 €/);
  assert.match(im.resolutions[2].conseil, /devis au syndic/);
  // Sans quote-part, les montants de l'immeuble restent, notre part est inconnue.
  assert.equal(I.immeubleDe({ assemblees }).resolutions[0].notre_part, null);
});

const fiche = {
  etages: 5, travees: 4, largeur_m: 12, profondeur_m: 11, facade: '#e8dcc2', volets: '#5d7382',
  toit: { type: 'ardoise', couleur: '#3c4450', mansarde: true }, vitrine: { couleur: '#1f2a2e', store: '#7a2e2a' },
  corniche: true, balcons: [2, 5], voisins: [{ cote: 'gauche', etages: 4, couleur: '#d9b98c' }],
};

test('une fiche hors bornes est refusée, rien ne change', () => {
  assert.equal(I.ficheValide(fiche), true);
  assert.equal(I.ficheValide({ ...fiche, etages: 40 }), false);
  assert.equal(I.ficheValide({ ...fiche, facade: 'beige' }), false);
  assert.equal(I.ficheValide({ ...fiche, toit: { type: 'chaume', couleur: '#aaaaaa' } }), false);
  assert.equal(I.ficheValide({ ...fiche, voisins: [{ cote: 'dessus', etages: 2, couleur: '#aaaaaa' }] }), false);
});

test('la demande attend la veille, la fiche de Claude la clôt, retirer la garde à côté', () => {
  Records.create('Deal', { deal_id: 'deal-3d', titre: 'Optique Lumen' });
  assert.equal(I.demanderModele('deal-3d', [{ url: '/uploads/a.pdf', nom: 'a.pdf', mime: 'application/pdf' }]).ok, false);
  const r = I.demanderModele('deal-3d', [{ url: '/uploads/a.png', nom: 'a.png', mime: 'image/png' }], { email: 'x@klocka.immo' });
  assert.equal(r.ok, true);
  assert.deepEqual(I.demandesEnAttente().map((d) => [d.deal_id, d.captures]), [['deal-3d', ['/uploads/a.png']]]);
  assert.equal(I.poserModele('deal-3d', { ...fiche, etages: 0 }).ok, false);
  assert.equal(I.demandesEnAttente().length, 1);
  assert.equal(I.poserModele('deal-3d', { ...fiche, facade: '#E8DCC2', inconnu: 1 }).ok, true);
  assert.equal(I.demandesEnAttente().length, 0);
  const brut = Records.findBy('Deal', 'deal_id', 'deal-3d');
  const im = I.immeubleDe({ brut });
  assert.equal(im.modele.facade, '#e8dcc2');
  assert.equal(im.modele.inconnu, undefined);
  assert.equal(im.demande.statut, 'fait');
  I.retirerModele('deal-3d');
  const apres = Records.findBy('Deal', 'deal_id', 'deal-3d');
  assert.equal(I.immeubleDe({ brut: apres }).modele, null);
  assert.equal(apres.immeuble_3d.modele_retire.etages, 5);
});

test("le local : activité tirée de la fiche du bien, intérieur lu sur les photos borné", async () => {
  const { activiteDe, localDe, interieurValide } = await import('./immeuble-3d.js');
  assert.equal(activiteDe('Restauration traditionnelle'), 'restaurant');
  assert.equal(activiteDe('Café, bar'), 'cafe');
  assert.equal(activiteDe("Société de mutuelle d'assurance"), 'bureau');
  assert.equal(activiteDe('Boulangerie'), 'boutique');
  assert.deepEqual(localDe({ lots: [{ lot: { surface_m2: { valeur: 96.4 }, locataire_activite: { valeur: 'Pizzeria' } } }] }), { surface: 96, activite: 'restaurant', metier: 'Pizzeria', locataire: null });
  assert.equal(interieurValide({ activite: 'cafe', sol: 'tomettes', murs: '#f2e8d8', elements: ['bar', 'tables', 'plantes'] }), true);
  assert.equal(interieurValide({ sol: 'marbre' }), false);
  assert.equal(interieurValide({ elements: ['piscine'] }), false);
  assert.equal(interieurValide({ murs: 'blanc' }), false);
});

test('ajouter et retirer des photos ne demande rien ; seul Lancer pose la demande', () => {
  Records.create('Deal', { deal_id: 'deal-3d-lancer', titre: 'Fleuriste' });
  const png = (n) => ({ url: `/uploads/${n}.png`, nom: `${n}.png`, mime: 'image/png' });
  assert.equal(I.ajouterCaptures('deal-3d-lancer', [png('a'), png('b')]).ok, true);
  assert.equal(I.demandesEnAttente().some((d) => d.deal_id === 'deal-3d-lancer'), false);
  assert.equal(I.retirerCapture('deal-3d-lancer', '/uploads/a.png').captures, 1);
  assert.equal(I.retirerCapture('deal-3d-lancer', '/uploads/a.png').ok, false);
  assert.equal(I.lancerModele('deal-3d-lancer').ok, true);
  assert.deepEqual(I.demandesEnAttente().find((d) => d.deal_id === 'deal-3d-lancer').captures, ['/uploads/b.png']);
  assert.equal(I.ajouterCaptures('deal-3d-lancer', Array.from({ length: 12 }, (_, i) => png(`x${i}`))).ok, false);
  I.retirerCapture('deal-3d-lancer', '/uploads/b.png');
  Records.create('Deal', { deal_id: 'deal-3d-vide' });
  assert.equal(I.lancerModele('deal-3d-vide').ok, false);
});

test("fini : la personne qui a lancé est notifiée, l'attente estimée apprend", () => {
  assert.equal(I.medianeAttente([]), 600);
  assert.equal(I.medianeAttente([300, 900, 420]), 420);
  Records.create('Deal', { deal_id: 'deal-3d-notif', titre: 'Boulangerie' });
  I.demanderModele('deal-3d-notif', [{ url: '/uploads/n.png', nom: 'n.png', mime: 'image/png' }], { email: 'Lea@klocka.immo' });
  assert.equal(I.poserModele('deal-3d-notif', fiche).ok, true);
  const n = Records.list('Notification').filter((x) => x.cle?.startsWith('immeuble-3d:deal-3d-notif:'));
  assert.equal(n.length, 1);
  assert.equal(n[0].pour, 'lea@klocka.immo');
  assert.match(n[0].titre, /^C'est prêt : l'immeuble de Boulangerie/);
  assert.equal(n[0].montrer, true);
  assert.match(n[0].lien, /partie=copropriete/);
  // Reposer une fiche après coup ne notifie pas une seconde fois.
  I.poserModele('deal-3d-notif', fiche);
  assert.equal(Records.list('Notification').filter((x) => x.cle?.startsWith('immeuble-3d:deal-3d-notif:')).length, 1);
});
