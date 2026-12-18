// La caméra au travail (18 déc. 2026, Jules) : le catalogue et le contexte (src/lib/commandes-camera.js), le regard
// (src/lib/regard-ecran.js) et les lettres dans l'air (src/lib/lettres-air.js). Sans caméra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDES_CAMERA, catalogueCamera, contextesIci, motsIci, raccourciDe, lettresUtiles, lettresPropres, RACCOURCIS_DEFAUT } from '../src/lib/commandes-camera.js';
import { PAGES_ACTIONS } from '../src/lib/actions-vocales.js';
import { SITES_VOCAUX } from '../src/lib/commande-vocale.js';
import { traitsRegard, ajusterRegard, estimerRegard, precisionRegard, cibleProche, pointMedian, GESTE_RISQUE, regardRegle, REGARD_VERSION, ajouterEchantillons, mesuresRecentes, regardLisse, trajetRegard, POINTS_VERIF, ecartPx, regardAvecClics, espacer, MAX_CLICS, creerFiltreRegard, pointAvecTete, teteDe, TETE_MAX_PX, etiquettesAutour } from '../src/lib/regard-ecran.js';
import { estUneLettre, normaliserTrace, reconnaitreLettre, seuilLettres, distanceTraces } from '../src/lib/lettres-air.js';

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

test('regard : les clics affinent, le regard est lissé', () => {
  assert.equal(regardRegle({ modele: {}, version: 1 }), false);
  assert.equal(regardRegle({ modele: {}, version: REGARD_VERSION }), true);
  assert.equal(ajouterEchantillons(Array.from({ length: 5 }, (_, i) => i), [5, 6], 4).join(), '3,4,5,6');
  // Un clic : la moyenne des mesures des 200 dernières ms seulement.
  const tampon = [{ t: 0, f: [10, 10] }, { t: 900, f: [1, 3] }, { t: 1000, f: [3, 5] }];
  assert.deepEqual(mesuresRecentes(tampon, 1000), [2, 4]);
  assert.equal(mesuresRecentes(tampon, 5000), null);
  // Un clignement (un point loin) ne déplace pas le regard lissé.
  const pts = [{ t: 800, p: { x: 0.5, y: 0.5 } }, { t: 850, p: { x: 0.52, y: 0.5 } }, { t: 900, p: { x: 0.9, y: 0.1 } }, { t: 950, p: { x: 0.51, y: 0.49 } }, { t: 100, p: { x: 0, y: 0 } }];
  assert.deepEqual(regardLisse(pts, 1000), { x: 0.52, y: 0.5 });
});

test('regard : le réglage par lignes couvre tout l\'écran, et dit l\'écart vrai sur des points jamais appris', () => {
  const tr = trajetRegard(1440, 900);
  assert.ok(tr.duree > 25000 && tr.duree < 45000, `durée ${tr.duree}`);
  assert.equal(tr.position(tr.duree + 1), null);
  assert.equal(tr.position(100).garder, false); // l'œil se pose d'abord
  const ech = [];
  const vus = new Set();
  for (let t = 0; t < tr.duree; t += 25) {
    const p = tr.position(t);
    if (!p.garder) continue;
    vus.add(`${Math.round(p.x * 4)},${Math.round(p.y * 4)}`);
    ech.push({ f: traitsRegard(visage(p.x, p.y, 0.0004)), x: p.x, y: p.y });
  }
  assert.ok(ech.length > 900, `${ech.length} échantillons`);
  assert.ok(vus.size >= 20, `${vus.size} cases couvertes sur 25`);
  const m = ajusterRegard(espacer(ech));
  const verif = POINTS_VERIF.flatMap((p) => Array.from({ length: 10 }, () => ({ f: traitsRegard(visage(p.x, p.y, 0.0004)), x: p.x, y: p.y })));
  const e = ecartPx(m, verif, 1440, 900);
  assert.ok(e < 40, `écart ${e} px`);
});

test('regard : les clics sont gardés à part, comptent triple, et ne chassent jamais le réglage', () => {
  const ech = [];
  for (const x of [0.1, 0.5, 0.9]) for (const y of [0.1, 0.5, 0.9]) for (let i = 0; i < 4; i += 1) ech.push({ f: traitsRegard(visage(x, y, 0.0005)), x, y });
  let r = { version: REGARD_VERSION, echantillons: ech, modele: ajusterRegard(ech) };
  for (let i = 0; i < 70; i += 1) r = regardAvecClics(r, Array.from({ length: 5 }, () => ({ f: traitsRegard(visage(0.3, 0.3, 0.0005)), x: 0.3, y: 0.3 })));
  assert.equal(r.clics.length, MAX_CLICS);
  assert.equal(r.echantillons.length, ech.length);
  assert.ok(regardRegle(r));
  assert.equal(espacer([1, 2, 3, 4, 5, 6], 3).join(), '1,3,5');
});

test('regard : immobile, le point ne bouge plus ; un vrai saut d\'œil, il suit', () => {
  const f = creerFiltreRegard();
  const L = 1440, H = 900;
  let x = 0, t = 0;
  const premiers = [];
  // L'œil fixe (500, 400) ; chaque image tombe à ±50 px, avec un clignement de temps en temps.
  for (; t < 3000; t += 25) {
    const bruit = () => (Math.random() - 0.5) * 100;
    const cligne = t % 1000 === 500;
    const p = f.pousser({ x: (500 + bruit() + (cligne ? 400 : 0)) / L, y: (400 + bruit()) / H }, t, L, H);
    if (t >= 1000) premiers.push(p);
  }
  const ecarts = premiers.slice(1).map((p, i) => Math.hypot((p.x - premiers[i].x) * L, (p.y - premiers[i].y) * H));
  assert.ok(Math.max(...ecarts) < 3, `le point posé bouge encore de ${Math.max(...ecarts)} px`);
  x = f.point();
  assert.ok(Math.hypot(x.x * L - 500, x.y * H - 400) < 20);
  // Saut d'œil vers (1100, 300) : suivi en moins de 300 ms.
  let arrive = null;
  for (let u = t; u < t + 600; u += 25) {
    const p = f.pousser({ x: (1100 + (Math.random() - 0.5) * 60) / L, y: 300 / H }, u, L, H);
    if (arrive === null && Math.abs(p.x * L - 1100) < 60) arrive = u - t;
  }
  assert.ok(arrive !== null && arrive <= 300, `suivi après ${arrive} ms`);
});

test('regard : la tête finit ce que les yeux approchent (Ctrl tenue)', () => {
  const ancre = { x: 200, y: 300 };
  assert.deepEqual(pointAvecTete(ancre, null, [0, 0]), ancre);
  // Tête tournée vers sa droite : le nez part à gauche de l'image, le point va à droite de l'écran.
  const droite = pointAvecTete(ancre, [0.02, 0.1], [0.015, 0.1]);
  assert.ok(droite.x > ancre.x && droite.y === ancre.y);
  // Menton levé : le nez remonte dans l'image, le point monte à l'écran ; un grand geste reste borné.
  const haut = pointAvecTete(ancre, [0, 0.1], [0, 0.09]);
  assert.ok(haut.y < ancre.y);
  assert.equal(pointAvecTete(ancre, [0, 0], [-1, 0]).x, ancre.x + TETE_MAX_PX);
  assert.deepEqual(teteDe(traitsRegard(visage(0.5, 0.5))).length, 2);
  assert.equal(teteDe(null), null);
});

test('regard + lettres : les plus proches du regard reçoivent une lettre, un bouton dans sa ligne une seule fois', () => {
  const ligne = { x: 0, y: 100, w: 300, h: 40, id: 'ligne' };
  const bouton = { x: 250, y: 105, w: 40, h: 30, id: 'bouton' };
  const voisin = { x: 0, y: 150, w: 300, h: 40, id: 'voisin' };
  const loin = { x: 0, y: 800, w: 300, h: 40, id: 'loin' };
  const lies = (a, b) => a.id === 'ligne' && b.id === 'bouton' || a.id === 'bouton' && b.id === 'ligne';
  const e = etiquettesAutour({ x: 100, y: 120 }, [loin, voisin, bouton, ligne], { lies });
  assert.deepEqual(e.map((x) => `${x.lettre}:${x.r.id}`), ['A:ligne', 'S:voisin']);
  assert.equal(etiquettesAutour(null, [ligne]).length, 0);
  assert.equal(etiquettesAutour({ x: 0, y: 0 }, Array.from({ length: 20 }, (_, i) => ({ x: i, y: 0, w: 5, h: 5 }))).length, 9);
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

test("lettres : Ctrl lâchée, la main a-t-elle dessiné ?", () => {
  assert.equal(estUneLettre(tracer('M')), true);
  // La main posée, qui bouge à peine : ce n'est pas une lettre, c'étaient les lèvres.
  assert.equal(estUneLettre(Array.from({ length: 30 }, (_, i) => ({ x: 0.5 + (i % 2) * 0.001, y: 0.5 }))), false);
  assert.equal(estUneLettre(tracer('M').slice(0, 4)), false);
  assert.equal(estUneLettre([]), false);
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
