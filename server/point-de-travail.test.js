// Le point de travail de l'extension (extensions/point-de-travail/presence.js, 17 déc. 2026, Jules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lireContexte, classer, avancer, travailEnCours, formaterDuree, cleDuJour, motif, lireVue, regardeLEcran, cadreDuRegard, pourcentageDuJour, departDepuis,
} from '../extensions/point-de-travail/presence.js';

test('point de travail : site, app du Mac, visio', () => {
  assert.deepEqual(lireContexte({ url: 'https://www.youtube.com/watch?v=1' }), { quoi: 'youtube.com', distraction: true, visio: false });
  assert.equal(lireContexte({ url: 'https://m.youtube.com/' }).distraction, true);
  assert.equal(lireContexte({ url: 'https://notyoutube.com/' }).distraction, false);
  assert.equal(lireContexte({ url: 'https://app.klocka.immo/Dashboard' }).distraction, false);
  assert.equal(lireContexte({ url: 'about:newtab' }).quoi, 'Navigateur');
  assert.equal(lireContexte({ app: 'Spotify' }).distraction, true);
  assert.equal(lireContexte({ app: 'Microsoft Excel' }).distraction, false);
  assert.equal(lireContexte({ app: 'zoom.us' }).visio, true);
  assert.equal(lireContexte({ url: 'https://meet.google.com/abc' }).visio, true);
  assert.equal(lireContexte({ app: null }).quoi, 'Autre app');
  assert.equal(lireContexte({ url: 'https://instagram.com/' }, { sites: ['youtube.com'], apps: [] }).distraction, false);
});

test("point de travail : l'état", () => {
  const travail = lireContexte({ app: 'Code' });
  assert.equal(classer({ mode: false, contexte: travail }), 'off');
  assert.equal(classer({ contexte: travail }), 'travail');
  assert.equal(classer({ contexte: travail, inactivite: 'idle' }), 'pause');
  assert.equal(classer({ contexte: travail, inactivite: 'locked' }), 'pause');
  // Une vidéo regardée sans toucher le clavier reste une distraction.
  assert.equal(classer({ contexte: lireContexte({ url: 'https://youtube.com/' }), inactivite: 'idle' }), 'distraction');
  // Une visio sans toucher l'ordi reste du travail ; l'écran verrouillé, non.
  assert.equal(classer({ contexte: lireContexte({ app: 'FaceTime' }), inactivite: 'idle' }), 'travail');
  assert.equal(classer({ contexte: lireContexte({ app: 'FaceTime' }), inactivite: 'locked' }), 'pause');
});

test('point de travail : le compteur, les distractions confirmées après 3 s, le trou de veille', () => {
  const t0 = new Date(2026, 11, 17, 9, 0, 0).getTime();
  const cle = cleDuJour(t0);
  let s = null; let j = {};
  const pas = (etat, quoi, dt) => {
    const r = avancer({ suivi: s, jours: j, etat, quoi, t: t0 + dt });
    s = r.suivi; j = r.jours; return r;
  };
  pas('travail', 'Code', 0);
  pas('travail', 'Code', 60_000);
  // Un passage d'une seconde sur YouTube : ni compté ni notifié.
  assert.equal(pas('distraction', 'youtube.com', 61_000).notifier, false);
  pas('travail', 'Code', 62_000);
  assert.equal(j[cle].distractions, 0);
  assert.equal(j[cle].travail, 62_000);
  // Une vraie distraction : confirmée au pas qui suit les 3 s, une notification, une seule.
  assert.equal(pas('distraction', 'youtube.com', 70_000).notifier, false);
  assert.equal(pas('distraction', 'youtube.com', 75_000).notifier, true);
  assert.equal(pas('distraction', 'youtube.com', 80_000).notifier, false);
  assert.equal(j[cle].distractions, 1);
  pas('travail', 'Code', 140_000);
  assert.equal(j[cle].distraction, 65_000);
  assert.equal(j[cle].travail, 62_000 + 8_000 + 5_000);
  // Ordi en veille 10 min : le trou va en pause, pas en travail.
  pas('travail', 'Code', 740_000);
  assert.equal(j[cle].pause, 600_000);
  assert.equal(j[cle].segments.at(-1).quoi, 'Ordi en veille');
  // Le compteur de la fenêtre ajoute le pas en cours.
  assert.equal(travailEnCours(j[cle], s, t0 + 750_000), j[cle].travail + 10_000);
  assert.equal(formaterDuree(252 * 60_000), '4 h 12');
  assert.equal(formaterDuree(37 * 60_000 + 59_000), '37 min');
});

test("point de travail : la caméra, 30 s sans regarder l'écran", () => {
  const t = 1_000_000;
  // Pas de mesure récente : la caméra ne décide rien.
  assert.equal(lireVue({ derniereMesure: t - 11_000, dernierVisage: t, dernierRegard: t, t }), null);
  const vue = (visage, regard) => lireVue({ derniereMesure: t, dernierVisage: t - visage, dernierRegard: t - regard, t });
  assert.deepEqual(vue(0, 0), { visage: true, regard: true, absent: false, ailleurs: false, vuA: t, regardaitA: t });
  // Un clignement (1 s) reste un regard.
  assert.equal(vue(0, 1_000).regard, true);
  const code = lireContexte({ app: 'Code' });
  // Il lit sans toucher le clavier : travail.
  assert.equal(classer({ contexte: code, inactivite: 'idle', vue: vue(0, 0) }), 'travail');
  // Il regarde ailleurs depuis 20 s : encore du travail ; depuis 31 s : pause.
  assert.equal(classer({ contexte: code, vue: vue(0, 20_000) }), 'travail');
  assert.equal(classer({ contexte: code, vue: vue(0, 31_000) }), 'pause');
  assert.equal(motif({ etat: 'pause', contexte: code, vue: vue(0, 31_000) }), "Tu ne regardes pas l'écran");
  // Parti depuis 11 s : déjà la pause.
  assert.equal(classer({ contexte: code, vue: vue(11_000, 11_000) }), 'pause');
  // Parti depuis 31 s : pause, même en visio ; en visio, regarder ses notes reste du travail.
  const visio = lireContexte({ url: 'https://meet.google.com/x' });
  assert.equal(classer({ contexte: visio, vue: vue(31_000, 31_000) }), 'pause');
  assert.equal(motif({ etat: 'pause', contexte: visio, vue: vue(31_000, 31_000) }), "Personne devant l'ordi");
  assert.equal(classer({ contexte: visio, vue: vue(0, 60_000) }), 'travail');
  // YouTube regardé les yeux sur l'écran reste une distraction.
  assert.equal(classer({ contexte: lireContexte({ url: 'https://youtube.com/' }), vue: vue(0, 0) }), 'distraction');
});

test('point de travail : le réglage du regard', () => {
  assert.equal(cadreDuRegard([{ visage: true, lacet: 0, tangage: 0.6, yeux: 0.3 }]), null);
  const mesures = [];
  for (let i = 0; i < 20; i++) mesures.push({ visage: true, lacet: -0.1 + i * 0.01, tangage: 0.55 + (i % 5) * 0.02, yeux: 0.3 });
  const cadre = cadreDuRegard(mesures);
  assert.ok(regardeLEcran({ visage: true, lacet: 0, tangage: 0.6, yeux: 0.3 }, cadre));
  // Tête tournée, tête baissée vers le téléphone, yeux fermés : non.
  assert.equal(regardeLEcran({ visage: true, lacet: 0.35, tangage: 0.6, yeux: 0.3 }, cadre), false);
  assert.equal(regardeLEcran({ visage: true, lacet: 0, tangage: 0.95, yeux: 0.3 }, cadre), false);
  assert.equal(regardeLEcran({ visage: true, lacet: 0, tangage: 0.6, yeux: 0.05 }, cadre), false);
  // Sans réglage, un visage suffit.
  assert.equal(regardeLEcran({ visage: true, lacet: 0.9 }), true);
  assert.equal(regardeLEcran({ visage: false }), false);
});

test('point de travail : le pourcentage du jour', () => {
  const t0 = new Date(2026, 11, 18, 9, 0, 0).getTime();
  const cle = cleDuJour(t0);
  let s = null; let j = {};
  const pas = (etat, vue, dt) => { const r = avancer({ suivi: s, jours: j, etat, quoi: 'Code', t: t0 + dt, vue }); s = r.suivi; j = r.jours; };
  const ecran = { visage: true, regard: true };
  const ailleurs = { visage: true, regard: false };
  pas('travail', ecran, 0);
  pas('travail', ailleurs, 60_000); // 60 s les yeux sur l'écran
  pas('pause', ailleurs, 80_000); // 20 s ailleurs (encore « travail » pendant les 30 s, mais pas concentré)
  pas('travail', null, 100_000); // 20 s de pause devant l'ordi ; puis caméra coupée
  pas('travail', null, 160_000);
  assert.equal(j[cle].devant, 100_000);
  assert.equal(j[cle].concentre, 60_000);
  assert.equal(pourcentageDuJour(j[cle]), 60);
  assert.equal(pourcentageDuJour({ devant: 30_000, concentre: 30_000 }), null);
});

test("point de travail : parti de devant la caméra, le temps depuis son départ repasse en pause", () => {
  const t0 = new Date(2026, 11, 18, 10, 0, 0).getTime();
  const code = lireContexte({ app: 'Code' });
  let suivi = null, jours = {};
  // Au travail 2 minutes, vu par la caméra, puis il part à 10 h 02 : 10 s plus tard la caméra le dit parti.
  for (let t = t0; t <= t0 + 120_000; t += 5_000) {
    const vue = lireVue({ derniereMesure: t, dernierVisage: t, dernierRegard: t, t });
    ({ suivi, jours } = avancer({ suivi, jours, etat: 'travail', quoi: 'Code', t, vue }));
  }
  const depart = t0 + 120_000;
  for (let t = depart + 5_000; t <= depart + 30_000; t += 5_000) {
    const vue = lireVue({ derniereMesure: t, dernierVisage: depart, dernierRegard: depart, t });
    const etat = classer({ contexte: code, vue });
    const quoi = motif({ etat, contexte: code, vue });
    ({ suivi, jours } = avancer({ suivi, jours, etat, quoi, t, vue, parti: departDepuis({ etat, vue, contexte: code }) }));
  }
  const jour = jours[cleDuJour(t0)];
  assert.equal(jour.travail, 120_000);
  assert.equal(jour.pause, 30_000);
  assert.deepEqual(jour.segments.map((s) => [s.etat, s.fin - s.debut]), [['travail', 120_000], ['pause', 30_000]]);
  assert.equal(jour.segments[1].quoi, "Personne devant l'ordi");
  // En visio, regarder ailleurs n'enlève rien.
  const v = lireVue({ derniereMesure: depart, dernierVisage: depart, dernierRegard: depart - 40_000, t: depart });
  assert.equal(departDepuis({ etat: 'travail', vue: v, contexte: lireContexte({ url: 'https://meet.google.com/x' }) }), null);
});
