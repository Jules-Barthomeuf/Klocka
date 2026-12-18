// La caméra au travail (18 déc. 2026, Jules) : le catalogue et le contexte (src/lib/commandes-camera.js), le regard
// (src/lib/regard-ecran.js) et les lettres dans l'air (src/lib/lettres-air.js). Sans caméra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDES_CAMERA, catalogueCamera, contextesIci, motsIci, raccourciDe, lettresUtiles, lettresPropres, RACCOURCIS_DEFAUT } from '../src/lib/commandes-camera.js';
import { PAGES_ACTIONS } from '../src/lib/actions-vocales.js';
import { SITES_VOCAUX } from '../src/lib/commande-vocale.js';
import { traitsRegard, ajusterRegard, estimerRegard, precisionRegard, cibleProche, pointMedian, GESTE_RISQUE } from '../src/lib/regard-ecran.js';
import { crayonBaisse, normaliserTrace, reconnaitreLettre, seuilLettres, creerSuiviLettres, distanceTraces } from '../src/lib/lettres-air.js';

test('caméra : chaque commande mène quelque part de connu', () => {
  const cles = new Set();
  for (const c of COMMANDES_CAMERA) {
    assert.ok(!cles.has(c.cle), `clé en double : ${c.cle}`);
    cles.add(c.cle);
    if (c.action.type === 'page') assert.ok(PAGES_ACTIONS.includes(c.action.page), `page inconnue de la voix : ${c.action.page}`);
    if (c.action.type === 'site') assert.ok(SITES_VOCAUX.some((s) => s.cle === c.action.site), `site inconnu : ${c.action.site}`);
  }
  for (const r of RACCOURCIS_DEFAUT) assert.ok(cles.has(r.cle), `raccourci vers rien : ${r.lettres}`);
});

test('caméra : seuls les mots qui ont du sens ici, et assez appris', () => {
  const cat = catalogueCamera([{ id: 'a1', texte: 'Ouvre le dossier du KFC' }, { id: 'vide', texte: '  ' }]);
  assert.equal(cat.filter((c) => c.groupe === 'perso').length, 1);
  assert.deepEqual(cat.find((c) => c.cle === 'perso-a1').action, { type: 'dire', texte: 'Ouvre le dossier du KFC' });
  const ex = { simulateur: [1, 2], 'd-simulateur': [1, 2], 'd-bail': [1, 2], relances: [1], crm: [1, 2, 3] };
  assert.deepEqual(contextesIci('Relances', {}), ['partout']);
  assert.deepEqual(contextesIci('Analyse', { deal_id: 'x' }), ['partout', 'dossier']);
  // Hors d'un dossier : pas les onglets ; « relances » n'a qu'un exemple.
  assert.deepEqual(motsIci(cat, ['partout'], ex).sort(), ['crm', 'simulateur']);
  // Dans un dossier : « Simulateur » est l'onglet du dossier, pas la page.
  assert.deepEqual(motsIci(cat, ['partout', 'dossier'], ex).sort(), ['crm', 'd-bail', 'd-simulateur']);
});

test('caméra : les raccourcis en lettres', () => {
  assert.equal(lettresPropres(' m-n '), 'MN');
  assert.deepEqual(raccourciDe('MN'), { etat: 'exact', cle: 'site-mynotary' });
  assert.deepEqual(raccourciDe('GM'), { etat: 'exact', cle: 'site-gmail' });
  // « G » seul attend la suite ; « M » seul attend aussi (« MN ») ; « Z » n'est rien.
  assert.equal(raccourciDe('G').etat, 'attendre');
  assert.equal(raccourciDe('M').etat, 'attendre');
  assert.deepEqual(raccourciDe('S'), { etat: 'exact', cle: 'simulateur' });
  assert.equal(raccourciDe('Z').etat, 'inconnu');
  assert.deepEqual(lettresUtiles(), ['A', 'C', 'D', 'G', 'M', 'N', 'R', 'S', 'W', 'Y']);
});

// Un visage de 478 points dont les pupilles et la tête bougent avec le point regardé (gx, gy de 0 à 1).
function visage(gx, gy, bruit = 0) {
  const p = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const b = () => (Math.random() - 0.5) * bruit;
  const oeil = (ext, int, haut, bas, iris, cx) => {
    p[ext] = { x: cx - 0.03, y: 0.45 }; p[int] = { x: cx + 0.03, y: 0.45 };
    p[haut] = { x: cx, y: 0.44 }; p[bas] = { x: cx, y: 0.46 };
    p[iris] = { x: cx - 0.012 + gx * 0.024 + b(), y: 0.445 + gy * 0.01 + b() };
  };
  oeil(33, 133, 159, 145, 468, 0.42);
  oeil(263, 362, 386, 374, 473, 0.58);
  p[1] = { x: 0.5 + (gx - 0.5) * 0.02, y: 0.52 + (gy - 0.5) * 0.02 };
  return p;
}

test('regard : appris sur 9 points, il retrouve un point jamais vu', () => {
  assert.equal(traitsRegard([]), null);
  const ech = [];
  for (const x of [0.1, 0.5, 0.9]) for (const y of [0.1, 0.5, 0.9]) for (let i = 0; i < 6; i += 1) ech.push({ f: traitsRegard(visage(x, y, 0.0005)), x, y });
  const m = ajusterRegard(ech);
  assert.ok(m);
  const r = estimerRegard(m, traitsRegard(visage(0.3, 0.7)));
  assert.ok(Math.hypot(r.x - 0.3, r.y - 0.7) < 0.08, JSON.stringify(r));
  assert.ok(precisionRegard(ech) < 0.1);
  assert.deepEqual(pointMedian([{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }, null]), { x: 0.5, y: 0.4 });
});

test("regard : l'élément visé est le plus proche, jamais trop loin", () => {
  const ligne = { x: 0, y: 100, w: 800, h: 50, id: 'ligne' };
  const carte = { x: 0, y: 0, w: 800, h: 400, id: 'carte' };
  assert.equal(cibleProche({ x: 300, y: 120 }, [carte, ligne]).id, 'ligne');
  assert.equal(cibleProche({ x: 300, y: 600 }, [ligne], 140), null);
  assert.equal(cibleProche({ x: 300, y: 200 }, [ligne], 140).id, 'ligne');
  assert.ok(GESTE_RISQUE.test('Supprimer le dossier'));
  assert.ok(!GESTE_RISQUE.test('Ouvrir le dossier'));
});

// Une lettre tracée : une suite de points, avec un peu de tremblement.
const FORMES = {
  M: [[0, 1], [0, 0], [0.5, 0.6], [1, 0], [1, 1]],
  N: [[0, 1], [0, 0], [1, 1], [1, 0]],
  C: [[1, 0.1], [0.5, 0], [0.05, 0.3], [0.05, 0.7], [0.5, 1], [1, 0.9]],
  L: [[0, 0], [0, 1], [0.7, 1]],
};
function tracer(lettre, { echelle = 0.2, dx = 0.3, bruit = 0.004 } = {}) {
  const f = FORMES[lettre];
  const pts = [];
  for (let i = 1; i < f.length; i += 1) {
    for (let k = 0; k < 10; k += 1) {
      const t = k / 10;
      pts.push({ x: dx + (f[i - 1][0] + t * (f[i][0] - f[i - 1][0])) * echelle + (Math.random() - 0.5) * bruit, y: 0.3 + (f[i - 1][1] + t * (f[i][1] - f[i - 1][1])) * echelle + (Math.random() - 0.5) * bruit });
    }
  }
  return pts;
}

test("lettres : le crayon, c'est l'index levé seul", () => {
  const main = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.9 }));
  main[0] = { x: 0.5, y: 1 };
  const doigt = (milieu, bout, tendu) => { main[milieu] = { x: 0.5, y: 0.8 }; main[bout] = { x: 0.5, y: tendu ? 0.6 : 0.88 }; };
  doigt(6, 8, true); doigt(10, 12, false); doigt(14, 16, false); doigt(18, 20, false);
  assert.equal(crayonBaisse(main), true);
  doigt(10, 12, true); // la main ouverte : pas de crayon
  assert.equal(crayonBaisse(main), false);
  assert.equal(crayonBaisse(null), false);
});

test('lettres : apprises trois fois, reconnues à une autre taille et ailleurs', () => {
  const modeles = Object.fromEntries(Object.keys(FORMES).map((l) => [l, [0.15, 0.2, 0.25].map((e) => normaliserTrace(tracer(l, { echelle: e })))]));
  assert.ok(seuilLettres(modeles) > 0);
  for (const l of Object.keys(FORMES)) {
    const r = reconnaitreLettre(tracer(l, { echelle: 0.3, dx: 0.5 }), modeles);
    assert.equal(r.lettre, l, `${l} lu ${r.lettre} (${r.raison})`);
  }
  assert.ok(distanceTraces(normaliserTrace(tracer('M')), normaliserTrace(tracer('M').reverse())) < 0.05);
  assert.equal(reconnaitreLettre(tracer('M').slice(0, 4), modeles).raison, 'trop court');
  // Un gribouillis : aucune lettre.
  const gribouillis = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random() }));
  assert.equal(reconnaitreLettre(gribouillis, modeles).lettre, null);
});

test('lettres : M puis N, séparées par une pause, puis le mot fini', () => {
  const s = creerSuiviLettres();
  let t = 0;
  for (const p of tracer('M')) s.pousser({ t: (t += 30), ...p, crayon: true });
  // Immobile une demi-seconde : M est finie.
  for (let i = 0; i < 20; i += 1) s.pousser({ t: (t += 30), x: 0.5, y: 0.3, crayon: true });
  assert.equal(s.traits.length, 1);
  for (const p of tracer('N', { dx: 0.55 })) s.pousser({ t: (t += 30), ...p, crayon: true });
  s.pousser({ t: (t += 30), x: 0, y: 0, crayon: false }); // la main se baisse : N est finie
  assert.equal(s.traits.length, 2);
  assert.equal(s.finir(t + 100), null); // trop tôt
  const traits = s.finir(t + 1300);
  assert.equal(traits.length, 2);
  assert.equal(s.traits.length, 0);
});
