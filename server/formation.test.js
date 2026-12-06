import test from 'node:test';
import assert from 'node:assert/strict';
import { pseudoValide, pseudoPropose, lignesAnonymes, faceALaVille, explicationLoyer, explicationPrix } from './formation.js';

test('formation : un pseudo lisible, jamais celui de l\'équipe', () => {
  assert.deepEqual(pseudoValide('  Arpenteur   27 '), { ok: true, pseudo: 'Arpenteur 27' });
  assert.equal(pseudoValide('ab').ok, false);
  assert.equal(pseudoValide('x'.repeat(25)).ok, false);
  assert.equal(pseudoValide('<script>').ok, false);
  assert.equal(pseudoValide('Équipe Klocka').ok, false);
  assert.equal(pseudoValide('klocka fan').ok, false);
  assert.equal(pseudoValide("Jean-Marc L'investisseur").ok, true);
  const p = pseudoPropose(() => 0);
  assert.equal(p, 'Arpenteur 10');
  assert.equal(pseudoValide(p).ok, true);
});

test('formation : le classement d\'un client ne montre ni nom ni email', () => {
  const scores = [
    { id: 'a', rang: 1, points: 520, sur: 600, par: 'jules.b@klocka.immo' },
    { id: 'b', rang: 2, points: 480, sur: 600, par: 'paul.client@gmail.com', equipe: false },
    { id: 'c', rang: 3, points: 300, sur: 600, par: 'marie.cliente@gmail.com', equipe: false },
    { id: 'd', rang: 4, points: 200, sur: 600, par: 'sans.pseudo@gmail.com', equipe: false },
    { id: 'e', rang: 5, points: 100, sur: 600, par: 'nora.l@klocka.immo', equipe: true },
  ];
  const pseudos = new Map([['paul.client@gmail.com', 'Arpenteur 27'], ['marie.cliente@gmail.com', 'Bailleur 41']]);
  const l = lignesAnonymes(scores, { moi: 'Marie.Cliente@gmail.com', pseudos });
  assert.deepEqual(l.map((x) => x.nom), ['Équipe Klocka', 'Arpenteur 27', 'Vous', 'Investisseur', 'Équipe Klocka']);
  assert.deepEqual(l.map((x) => x.moi), [false, false, true, false, false]);
  for (const x of l) assert.equal(JSON.stringify(x).includes('@'), false, 'aucun email ne sort');
});

test('formation : une rue face aux autres de sa ville, seulement avec assez de relevés', () => {
  assert.equal(faceALaVille(500, [300, 320], { ville: 'Lyon', unite: '€', quoi: 'X' }), null);
  const r = faceALaVille(500, [300, 320, 340, 400], { ville: 'Lyon', unite: '€ / m² / an', quoi: 'Cette rue se loue' });
  assert.equal(r.sens, 'plus');
  assert.match(r.texte, /^Cette rue se loue 52 % au-dessus de la médiane des 4 autres relevés à Lyon \(330 € \/ m² \/ an\)\.$/);
  const egal = faceALaVille(330, [300, 320, 340, 400], { ville: 'Lyon', unite: '€', quoi: 'X' });
  assert.equal(egal.sens, 'egal');
  assert.match(egal.texte, /^X au niveau de la médiane/);
  assert.equal(faceALaVille(200, [300, 320, 340, 400], { ville: 'Lyon', unite: '€', quoi: 'X' }).sens, 'moins');
});

test('formation : l\'explication d\'un loyer reprend les faits de l\'Emplacement, avec leur leçon', () => {
  const m = { adresse: '12 rue A 69002 Lyon', ville: 'Lyon', loyer: { milieu: 600 } };
  const rues = [m, ...[300, 320, 340].map((v, k) => ({ adresse: `${k} rue B 69003 Lyon`, ville: 'Lyon', loyer: { milieu: v } })), { adresse: '1 rue C Nice', ville: 'Nice', loyer: { milieu: 2000 } }];
  const analyse = { resultat: { passage: { signaux: [
    { cle: 'commerces', nom: 'Commerces de la rue', valeur: 0.8, texte: '13 commerces ouverts dans la rue, plus que 81 % des rues' },
    { cle: 'vacance', nom: 'Locaux vides', valeur: 0.2, texte: '38 % de locaux vides dans la rue' },
    { cle: 'loyer', nom: 'Loyer de la rue', valeur: null, texte: null },
    { cle: 'voie', nom: 'Type de voie', valeur: 0.3, texte: 'voie : rue' },
  ] } } };
  const e = explicationLoyer(m, { analyse, rues });
  assert.match(e.ville.texte, /au-dessus de la médiane des 3 autres rues relevées à Lyon/);
  assert.deepEqual(e.lignes.map((l) => [l.cle, l.sens]), [['commerces', 'plus'], ['vacance', 'moins']]);
  assert.equal(e.lignes[0].fait, '13 commerces ouverts dans la rue, plus que 81 % des rues.');
  assert.ok(e.lignes.every((l) => l.lecon));
  assert.deepEqual(explicationLoyer(m, {}).lignes, []);
});

test('formation : l\'explication d\'un prix de murs dit le rendement d\'un local loué', () => {
  const m = { id: '1', ville: 'Lyon', prix: 400000, surface: 50, prix_m2: 8000, loue: true, loyer: 24000 };
  const e = explicationPrix(m, { annonces: [m] });
  assert.equal(e.ville, null);
  assert.match(e.lignes[0].fait, /rapporte 6 % brut/);
  assert.equal(e.lignes[1].sens, 'plus');
  const libre = explicationPrix({ ...m, loue: false, loyer: null, surface: 400 }, {});
  assert.deepEqual(libre.lignes.map((l) => l.cle), ['libre', 'surface']);
  assert.equal(libre.lignes[1].sens, 'moins');
});

test('formation : les contenus inventés se tiennent', async () => {
  const { PAIRES, BAUX } = await import('./formation-contenus.js');
  const { duels, bauxAJouer } = await import('./formation.js');
  assert.ok(PAIRES.length >= 6 && BAUX.length >= 6, 'six manches au moins par partie');
  for (const p of PAIRES) {
    assert.ok(['a', 'b'].includes(p.choix), p.id);
    assert.ok(p.pourquoi.length >= 2 && p.lecon, p.id);
    for (const x of [p.a, p.b]) assert.ok(x.prix > 0 && x.loyer > 0 && x.faits.length >= 3, p.id);
  }
  const d = duels(PAIRES, 6, () => 0.3);
  assert.equal(d.length, 6);
  assert.equal(new Set(d.map((x) => x.id)).size, 6, 'jamais deux fois la même paire');
  const brut = d.find((x) => x.id === 'brut-net') || duels(PAIRES.filter((x) => x.id === 'brut-net'), 1)[0];
  assert.equal(brut.a.rendement, 7);
  assert.equal(brut.b.rendement, 6.5);
  const b = bauxAJouer(BAUX, 6, () => 0.7);
  for (const x of b) {
    assert.equal(x.clauses.length, 4, x.id);
    assert.equal(x.clauses.filter((c) => c.piege).length, 1, x.id);
    assert.ok(x.clauses.every((c) => c.texte && (c.piege ? c.explication : c.note)), x.id);
  }
});

test('formation : la progression par exercice et le rang de la meilleure partie', async () => {
  const { progression } = await import('./formation.js');
  const scores = [
    { jeu: 'rue', par: 'a@x.fr', points: 300, sur: 600, le: '2026-12-01' },
    { jeu: 'rue', par: 'a@x.fr', points: 450, sur: 600, le: '2026-12-03' },
    { jeu: 'rue', par: 'b@x.fr', points: 500, sur: 600, le: '2026-12-02' },
    { jeu: 'bail', par: 'a@x.fr', points: 600, sur: 600, le: '2026-12-04' },
  ];
  const p = progression(scores, 'A@x.fr', ['rue', 'bail', 'actifs']);
  assert.deepEqual(p.rue, { parties: 2, meilleur: 450, moyenne: 375, sur: 600, rang: 2, derniere: '2026-12-03' });
  assert.equal(p.bail.rang, 1);
  assert.deepEqual(p.actifs, { parties: 0, meilleur: null, moyenne: null, sur: null, rang: null, derniere: null });
});

test('formation : le rendement face aux annonces de la ville', async () => {
  const { explicationRendement } = await import('./formation.js');
  const annonces = [5, 6, 6.5, 7].map((r, k) => ({ id: String(k), ville: 'Lyon', rendement: r, loyer_m2: 200 }));
  const m = { id: 'x', ville: 'Lyon', rendement: 9, loyer_m2: 300 };
  const e = explicationRendement(m, { annonces });
  assert.equal(e.ville.sens, 'plus');
  assert.match(e.ville.texte, /2,8 points au-dessus de la médiane des 4 autres annonces de murs loués à Lyon \(6,3 %\)/);
  assert.deepEqual(e.lignes.map((l) => [l.cle, l.sens]), [['risque', 'plus'], ['loyer_m2', 'plus']]);
});
