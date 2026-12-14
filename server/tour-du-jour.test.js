import test from 'node:test';
import assert from 'node:assert/strict';
import { tourDuJour, JOURS_VISIBLE } from '../src/lib/tour-du-jour.js';

const TOURS = [{ id: 'a', date: '2026-12-14', slides: [{}] }, { id: 'b', date: '2026-12-20', slides: [{}] }];
const le = (j) => Date.parse(`${j}T09:00:00+01:00`);

test('Tour du jour : le plus récent déjà daté, pendant quelques jours, puis plus rien', () => {
  assert.equal(tourDuJour(le('2026-12-13'), TOURS), null, 'pas avant sa date');
  assert.equal(tourDuJour(le('2026-12-14'), TOURS).id, 'a');
  assert.equal(tourDuJour(le(`2026-12-${14 + JOURS_VISIBLE - 1}`), TOURS).id, 'a');
  assert.equal(tourDuJour(le(`2026-12-${14 + JOURS_VISIBLE}`), TOURS), null, 'trop vieux');
  assert.equal(tourDuJour(le('2026-12-21'), TOURS).id, 'b', 'le suivant remplace le précédent');
});
