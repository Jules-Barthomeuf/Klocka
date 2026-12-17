// Le point de travail de l'extension (extensions/bloqueur-productivite/presence.js, 17 déc. 2026, Jules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireContexte, classer, avancer, travailEnCours, formaterDuree, cleDuJour } from '../extensions/bloqueur-productivite/presence.js';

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
