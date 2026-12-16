// L'extension porte les sept couleurs de la plateforme (7 déc. 2026, Jules) : mêmes noms, mêmes valeurs que src/index.css.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../extensions/klocka/apparence.js';

const A = globalThis.klockaApparence;
const lire = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test("les couleurs de l'extension sont celles de la plateforme", () => {
  const css = lire('../src/index.css');
  const options = lire('../src/lib/personnalisation.js').match(/halo_teinte: \[(\[.*\])\],/)[1];
  assert.deepEqual(Object.entries(A.TEINTES).map(([k, t]) => [k, t.nom]), JSON.parse(`[${options}]`));
  const racine = { sombre: ':root:not([data-theme="clair"])', clair: ':root[data-theme="clair"]' };
  const valeur = (selecteur, nom) => css.split('\n').find((l) => l.startsWith(`${selecteur} {`) && l.includes(nom))?.match(/: ([\d ]+);/)?.[1];
  for (const [k, t] of Object.entries(A.TEINTES)) {
    for (const theme of ['sombre', 'clair']) {
      assert.equal(t[theme].halo, valeur(k === 'sauge' ? racine[theme] : `${racine[theme]}[data-halo-teinte="${k}"]`, '--k-halo-rgb'), `${k} ${theme}`);
      const pastille = `.k-carte-profil-pastille[data-teinte="${k}"]`;
      assert.equal(t[theme].pastille, (theme === 'clair' && valeur(`${racine.clair} ${pastille}`, '--k-pastille-rgb')) || valeur(pastille, '--k-pastille-rgb'), `${k} ${theme}`);
    }
  }
});

test('un réglage inconnu ou gardé d\'avant retombe sur Prusse, et la couleur choisie teinte le halo', () => {
  assert.deepEqual(A.propre({ theme: 'clair', accent: 'rose', design: 2 }), { theme: 'clair', teinte: 'pervenche' });
  assert.equal(A.propre({ teinte: 'toString' }).teinte, 'pervenche');
  assert.match(A.variables({ teinte: 'bleu' })['--halo'], /20 38 74/);
  assert.match(A.variables({ theme: 'clair', teinte: 'bleu' })['--halo'], /168 190 236/);
});
