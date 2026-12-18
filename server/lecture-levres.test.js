// La lecture sur les lèvres (src/lib/lecture-levres.js, 18 déc. 2026, Jules) : sans caméra, sur des mouvements fabriqués.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traitsImage, rogner, distanceDTW, reconnaitre, seuilDuModele, bilanEssais, exempleAGarder } from '../src/lib/lecture-levres.js';

// Un hasard fixe : les tests donnent toujours le même résultat.
let graine = 7;
const hasard = () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };

// Un « mot » : pour chacune des 15 mesures, une courbe en cloche placée à son moment. Dit à une vitesse donnée, avec du
// repos avant et après, et du bruit.
const MOTS = {
  simulateur: [[0, 0.2, 0.5], [2, 0.4, 0.6], [3, 0.6, 0.5], [13, 0.8, 0.3]],
  dossiers: [[3, 0.15, 0.7], [0, 0.5, 0.5], [4, 0.85, 0.4]],
  relances: [[4, 0.3, 0.5], [0, 0.6, 0.7], [5, 0.8, 0.4]],
};
function dire(mot, { vitesse = 1, bruit = 0.02, repos = 6 } = {}) {
  const n = Math.round(30 / vitesse);
  const seq = [];
  for (let i = 0; i < repos; i += 1) seq.push(Array.from({ length: 15 }, () => hasard() * bruit));
  for (let i = 0; i < n; i += 1) {
    const t = i / n;
    const v = Array.from({ length: 15 }, () => hasard() * bruit);
    for (const [k, centre, haut] of MOTS[mot]) v[k] += haut * Math.exp(-(((t - centre) / 0.1) ** 2));
    seq.push(v);
  }
  for (let i = 0; i < repos; i += 1) seq.push(Array.from({ length: 15 }, () => hasard() * bruit));
  return seq;
}
const apprendre = () => Object.fromEntries(Object.keys(MOTS).map((m) => [m, [0.9, 1, 1.1, 0.95, 1.05].map((v) => exempleAGarder(dire(m, { vitesse: v })))]));

test('lèvres : une image devient 15 nombres, sans dépendre de la distance à la caméra', () => {
  const points = [];
  points[13] = { x: 0.5, y: 0.6 }; points[14] = { x: 0.5, y: 0.64 };
  points[61] = { x: 0.45, y: 0.62 }; points[291] = { x: 0.55, y: 0.62 };
  points[234] = { x: 0.3, y: 0.5 }; points[454] = { x: 0.7, y: 0.5 };
  const v = traitsImage({ jawOpen: 0.4, mouthSmileLeft: 0.2, mouthSmileRight: 0.4 }, points);
  assert.equal(v.length, 15);
  assert.equal(v[0], 0.4);
  assert.equal(v[4], 0.3);
  // Deux fois plus près de la caméra : mêmes nombres.
  const pres = points.map((p) => p && { x: p.x * 2, y: p.y * 2 });
  assert.deepEqual(traitsImage({ jawOpen: 0.4, mouthSmileLeft: 0.2, mouthSmileRight: 0.4 }, pres), v);
  assert.equal(traitsImage({}).length, 15);
});

test('lèvres : le repos avant et après est retiré', () => {
  const seq = dire('dossiers', { repos: 10, bruit: 0 });
  const r = rogner(seq);
  assert.ok(r.length < seq.length - 10, `${r.length} sur ${seq.length}`);
  assert.ok(r.length >= 15);
});

test('lèvres : un mot dit plus vite ou plus lentement reste le même mot', () => {
  const a = exempleAGarder(dire('simulateur'));
  assert.ok(distanceDTW(a, exempleAGarder(dire('simulateur', { vitesse: 1.3 }))) < distanceDTW(a, exempleAGarder(dire('dossiers'))));
});

test('lèvres : chaque mot appris est reconnu, le reste ne fait rien', () => {
  const exemples = apprendre();
  const seuil = seuilDuModele(exemples);
  assert.ok(seuil > 0);
  let bons = 0;
  for (const m of Object.keys(MOTS)) {
    for (const vitesse of [0.85, 1, 1.15, 1.25]) {
      const r = reconnaitre(dire(m, { vitesse, bruit: 0.03 }), exemples, seuil);
      assert.notEqual(r.cle && r.cle !== m, true, `${m} lu comme ${r.cle}`);
      if (r.cle === m) bons += 1;
    }
  }
  assert.ok(bons >= 11, `${bons} sur 12`);
  // Une bouche qui bouge au hasard, ou presque pas : aucun mot.
  const hasardSeq = Array.from({ length: 30 }, () => Array.from({ length: 15 }, () => hasard() * 0.8));
  assert.equal(reconnaitre(hasardSeq, exemples, seuil).cle, null);
  assert.equal(reconnaitre(dire('dossiers').slice(0, 3), exemples, seuil).raison, 'trop court');
  assert.equal(reconnaitre(dire('dossiers'), {}).raison, 'aucun mot appris');
});

test("lèvres : le bilan des essais (18 sur 20, aucune mauvaise action)", () => {
  const essais = Array.from({ length: 20 }, (_, i) => ({ attendu: 'crm', reconnu: i < 18 ? 'crm' : null }));
  assert.deepEqual(bilanEssais(essais), { total: 20, bons: 18, faux: 0, rates: 2, reussi: true });
  essais[0].reconnu = 'agenda';
  assert.equal(bilanEssais(essais).reussi, false);
  assert.equal(bilanEssais(essais).faux, 1);
});

test("lèvres : on ne cherche que les mots de l'endroit", () => {
  const exemples = apprendre();
  // « relances » dit, mais seuls « simulateur » et « dossiers » ont du sens ici : rien, ou pas « relances ».
  const r = reconnaitre(dire('relances'), exemples, seuilDuModele(exemples), ['simulateur', 'dossiers']);
  assert.notEqual(r.cle, 'relances');
  const bon = reconnaitre(dire('dossiers'), exemples, seuilDuModele(exemples), ['simulateur', 'dossiers']);
  assert.equal(bon.cle, 'dossiers');
  assert.equal(typeof bon.net, 'boolean');
});

test("lèvres : Ctrl tenue sans parler n'est pas un mot (c'est un clic au regard)", async () => {
  const { boucheABouge } = await import('../src/lib/lecture-levres.js');
  assert.equal(boucheABouge(dire('simulateur')), true);
  assert.equal(boucheABouge(Array.from({ length: 20 }, () => Array.from({ length: 15 }, () => hasard() * 0.02))), false);
  assert.equal(boucheABouge([]), false);
});
