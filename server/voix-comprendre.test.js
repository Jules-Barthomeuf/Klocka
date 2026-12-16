import test from 'node:test';
import assert from 'node:assert/strict';
import { ciblesProchesVoix, consigneVoix, verifierVoix } from './voix-comprendre.js';

const champs = [
  { id: 'c1', libelle: 'Loyer annuel HT HC', valeur: '12 000 €', unite: '€' },
  { id: 'c2', libelle: 'Indexation du loyer', valeur: '1,5 %', unite: '%' },
  { id: 'c3', libelle: 'Prix FAI', valeur: '400 000 €', unite: '€' },
  { id: 'c4', libelle: 'Prix négocié FAI', valeur: '380 000 €', unite: '€', verrouille: true },
];
const cibles = [
  { genre: 'dossier', id: 'd1', titre: 'Murs Antibes Juan-les-Pins' },
  { genre: 'dossier', id: 'd2', titre: 'KFC Lyon' },
  { genre: 'projet', id: 'p1', titre: 'Pharmacie Lorient' },
];
const ctx = { champs, cibles, phrase: 'ouvre Antibes et mets le loyer à 13 000, le prix à 410 000, l’indexation à 50 000' };

test('voix comprendre : la consigne porte la phrase, les champs (verrouillés marqués), les dossiers et les dernières actions', () => {
  const c = consigneVoix({ phrase: 'ouvre Antibes et mets le loyer à 13 000', page: 'Simulateur', champs, cibles, dernieres: [{ type: 'modifier_champ', resume: 'Loyer : 12 000 → 12 500' }] });
  assert.match(c, /« ouvre Antibes et mets le loyer à 13 000 »/);
  assert.match(c, /c4 \| Prix négocié FAI \| 380 000 € \| verrouillé/);
  assert.match(c, /d1 \| dossier \| Murs Antibes Juan-les-Pins/);
  assert.match(c, /Loyer : 12 000 → 12 500/);
  // Les dossiers nommés dans la phrase passent devant.
  assert.equal(ciblesProchesVoix('le KFC', cibles)[0].id, 'd2');
});

test('voix comprendre : une réponse juste est gardée, la suite après une ouverture va dans reste', () => {
  assert.deepEqual(verifierVoix({ genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c1', valeur: '13 000' }], rien: false }, ctx).actions, [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }]);
  const r = verifierVoix({ genre: 'ordre', actions: [{ type: 'ouvrir_dossier', id: 'd1' }, { type: 'modifier_champ', id: 'c1', valeur: 13000 }], reste: 'mets le loyer à 13 000', rien: false }, ctx);
  assert.deepEqual(r.actions, [{ type: 'ouvrir_dossier', id: 'd1' }]);
  assert.equal(r.reste, 'mets le loyer à 13 000');
  assert.equal(verifierVoix({ genre: 'remarque', actions: [], rien: true }, ctx).rien, true);
});

test('voix comprendre : une seule faute et rien n’est écrit', () => {
  for (const brut of [
    null,
    { actions: 'ouvre' },
    { actions: [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }] },
    { genre: 'ordre', actions: [{ type: 'supprimer_dossier', id: 'd1' }] },
    { genre: 'ordre', actions: [{ type: 'ouvrir_dossier', id: 'inconnu' }] },
    { genre: 'ordre', actions: [{ type: 'ouvrir_projet', id: 'd1' }] },
    { genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c4', valeur: 370000 }] },
    { genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c2', valeur: 50000 }] },
    { genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }, { type: 'modifier_champ', id: 'zz', valeur: 1 }] },
    { genre: 'ordre', actions: [{ type: 'ouvrir_page', page: 'Effacer' }] },
  ]) {
    const r = verifierVoix(brut, ctx);
    assert.deepEqual(r.actions, [], JSON.stringify(brut));
    assert.ok(r.invalide, JSON.stringify(brut));
  }
});

test('voix comprendre : une hésitation entre deux champs n’écrit rien et les nomme', () => {
  const r = verifierVoix({ genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c3', valeur: 410000 }], hesite: { ids: ['c3', 'c1'], valeur: 410000 }, rien: false }, ctx);
  assert.deepEqual(r.actions, []);
  assert.deepEqual(r.hesite, { ids: ['c3', 'c1'], valeur: 410000 });
  // Un champ verrouillé ne compte pas : une seule possibilité, pas d'hésitation.
  assert.equal(verifierVoix({ genre: 'ordre', actions: [], hesite: { ids: ['c3', 'c4'], valeur: 13000 }, rien: true }, ctx).hesite, null);
});

test('voix comprendre : seul un ordre agit ; un nombre écrit doit avoir été dit (16 déc. 2026, Jules)', () => {
  const ecrire = { actions: [{ type: 'modifier_champ', id: 'c1', valeur: 11000 }], rien: false };
  // « Paul pense que le loyer est à 11 000 » : une remarque ne fait rien, même si une écriture est proposée.
  assert.deepEqual(verifierVoix({ genre: 'remarque', ...ecrire }, { ...ctx, phrase: 'Paul pense que le loyer est à 11 000' }).actions, []);
  assert.deepEqual(verifierVoix({ genre: 'question', ...ecrire }, { ...ctx, phrase: 'est-ce que le loyer est à 11 000 ?' }).actions, []);
  // Un texte dans le loyer, un nombre jamais dit : refusé.
  assert.ok(verifierVoix({ genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c1', valeur: 'sans' }], rien: false }, { ...ctx, phrase: 'le loyer me paraît élevé' }).invalide);
  assert.ok(verifierVoix({ genre: 'ordre', ...ecrire }, { ...ctx, phrase: 'le loyer me paraît élevé' }).invalide);
  assert.deepEqual(verifierVoix({ genre: 'ordre', ...ecrire }, { ...ctx, phrase: 'mets le loyer à onze mille' }).actions, [{ type: 'modifier_champ', id: 'c1', valeur: 11000 }]);
});

test("voix comprendre : une ouverture déjà faite pour la phrase n'arrête pas la suite (n° 20)", () => {
  const r = verifierVoix({ genre: 'ordre', actions: [{ type: 'ouvrir_dossier', id: 'd1' }, { type: 'modifier_champ', id: 'c1', valeur: 13000 }], rien: false }, { ...ctx, faites: [{ type: 'ouvrir_dossier', id: 'd1' }] });
  assert.deepEqual(r.actions, [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }]);
});

test("voix comprendre : l'appel se construit sans erreur (modèle simulé sous node --test, aucun frais)", async () => {
  const { comprendreVoix } = await import('./voix-comprendre.js');
  const r = await comprendreVoix({ phrase: 'mets le loyer à 9 000', champs, cibles, faites: [{ type: 'ouvrir_dossier', id: 'd1', resume: 'ouvre' }] }, { brut: true });
  assert.ok(Array.isArray(r.actions));
});
