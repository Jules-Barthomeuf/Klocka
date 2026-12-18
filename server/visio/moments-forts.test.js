import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Records, Meta } from '../db.js';
import { momentsPropres, transcriptionNumerotee, lireMomentsForts, CLE_COUT, PLAFOND } from './moments-forts.js';

const rep = (k) => ({ n: 100 + k, qui: k % 2 ? 'client' : 'paul', nom: k % 2 ? 'Thomas' : 'Paul', texte: `phrase ${k}`, s: k * 10 });

test('transcription numérotée par place dans la liste', () => {
  const t = transcriptionNumerotee({ repliques: [rep(0), rep(1)] });
  assert.match(t, /^\[0\] 0:00 Paul: phrase 0\n\[1\] 0:10 Thomas: phrase 1$/);
});

test('moments rattachés aux numéros des répliques, triés, sans chevauchement ni sorte inconnue', () => {
  const R = Array.from({ length: 20 }, (_, k) => rep(k));
  const m = momentsPropres([
    { sorte: 'interet', titre: 'B', de: 10, a: 11 },
    { sorte: 'crainte', titre: 'A — peur', de: 2, a: 4 },
    { sorte: 'crainte', titre: 'chevauche', de: 3, a: 5 },
    { sorte: 'autre', titre: 'X', de: 6, a: 6 },
    { sorte: 'chiffre', titre: 'hors', de: 50, a: 51 },
    { sorte: 'etape', titre: 'fin à l’envers', de: 15, a: 12 },
  ], R);
  assert.deepEqual(m.map((x) => [x.titre, x.de, x.a]), [['A, peur', 102, 104], ['B', 110, 111], ['fin à l’envers', 115, 115]]);
});

test('une seule lecture par rendez-vous, et plus rien au plafond', async () => {
  const s = Records.create('SeanceVisio', { client_nom: 'Essai Moments', type: 'presentation', repliques: Array.from({ length: 10 }, (_, k) => rep(k)) });
  const avant = Meta.get(CLE_COUT);
  const crees = [s.id];
  try {
    let appels = 0;
    const lire = async () => { appels++; return { r: { moments: [{ sorte: 'question', titre: 'Q', de: 1, a: 2, citation: 'c', lecture: 'l', reponse: 'r' }] }, cout: 0.01 }; };
    Meta.set(CLE_COUT, JSON.stringify({ cout: 0 }));
    const a = await lireMomentsForts(s.id, null, { lire });
    assert.equal(a.fait, true);
    assert.equal(a.moments[0].de, 101);
    const b = await lireMomentsForts(s.id, null, { lire });
    assert.equal(b.raison, 'deja');
    assert.equal(appels, 1);
    const s2 = Records.create('SeanceVisio', { client_nom: 'Essai Moments 2', repliques: Array.from({ length: 10 }, (_, k) => rep(k)) });
    crees.push(s2.id);
    Meta.set(CLE_COUT, JSON.stringify({ cout: PLAFOND }));
    const c = await lireMomentsForts(s2.id, null, { lire });
    assert.equal(c.raison, 'plafond');
    assert.equal(appels, 1);
  } finally {
    // Gardées (jamais supprimées), mais marquées essai : hors de la liste des rendez-vous.
    for (const id of crees) Records.update('SeanceVisio', id, { essai: true });
    if (avant == null) Meta.set(CLE_COUT, JSON.stringify({ cout: 0 })); else Meta.set(CLE_COUT, avant);
  }
});

test('lecture de tous : saute les essais et les déjà lus, s’arrête au plafond', async () => {
  const { aLire } = await import('./moments-forts.js');
  const R = Array.from({ length: 10 }, (_, k) => rep(k));
  const l = aLire([
    { id: 'a', repliques: R, debut: '2026-12-01' },
    { id: 'b', repliques: R, debut: '2026-12-05' },
    { id: 'c', repliques: R, essai: true },
    { id: 'd', repliques: R, moments: [] },
    { id: 'e', repliques: R.slice(0, 3) },
  ]);
  assert.deepEqual(l.map((s) => s.id), ['b', 'a']);
});
