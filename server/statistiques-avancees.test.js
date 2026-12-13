import test from 'node:test';
import assert from 'node:assert/strict';
import { entonnoirDeLaPeriode } from './statistiques-avancees.js';
import { tauxEquipe } from './objectifs.js';

const lignes = (n, qui = 'a@k.immo', jour = '2026-12-01') => Array.from({ length: n }, () => ({ qui, jour }));

test('entonnoir : taux face aux cibles, et l\'étape où se concentrer', () => {
  const taux = tauxEquipe({ actes12: 0 });
  const donnees = { fiches: [...lignes(100), ...lignes(20, 'a@k.immo', '2026-10-01')], dossiers: lignes(20), projets: lignes(8) };
  const r = entonnoirDeLaPeriode({ donnees, lois: 3, actes: 1, depuis: '2026-11-16', jours: 30, taux });
  const par = Object.fromEntries(r.etapes.map((e) => [e.cle, e]));
  assert.equal(par.fiches.nombre, 100); // celles d'avant la période ne comptent pas
  assert.equal(par.fiches.cible_nombre, 110);
  assert.equal(par.dossiers.taux, 0.2);
  assert.equal(par.dossiers.attendu, 36);
  assert.equal(par.projets.taux, 0.4);
  assert.ok(par.projets.rapport > 1);
  assert.equal(par.lois.cible, null);
  assert.equal(par.actes.jugeable, false); // 8 projets : trop peu pour juger les actes
  // Fiches à 91 % de leur cible, dossiers à 55 % : on se concentre sur les dossiers.
  assert.equal(r.focus.cle, 'dossiers');
  assert.match(r.focus.phrase, /pré-analysées/);
  assert.equal(r.global, 0.08);
});

test('entonnoir : un taux au-dessus de 100 % ne s\'affiche pas, un petit volume ne choisit pas', () => {
  const taux = tauxEquipe({ actes12: 0 });
  const r = entonnoirDeLaPeriode({ donnees: { fiches: lignes(200), dossiers: lignes(3), projets: lignes(4) }, depuis: '2026-11-16', jours: 60, taux });
  const par = Object.fromEntries(r.etapes.map((e) => [e.cle, e]));
  assert.equal(par.projets.taux, null);
  assert.equal(par.projets.jugeable, false);
  assert.equal(r.focus.cle, 'dossiers');
  assert.equal(par.lois, undefined); // sans Twenty, l'entonnoir s'arrête aux projets
});

test('entonnoir d\'une personne : ses lignes seules, sans cible de volume', () => {
  const taux = tauxEquipe({ actes12: 0 });
  const donnees = { fiches: [...lignes(10), ...lignes(30, 'b@k.immo')], dossiers: lignes(5), projets: lignes(1) };
  const r = entonnoirDeLaPeriode({ donnees, depuis: '2026-11-16', jours: 30, taux, qui: 'a@k.immo' });
  assert.equal(r.etapes[0].nombre, 10);
  assert.equal(r.etapes[0].cible_nombre, null);
  assert.equal(r.etapes.length, 3);
  assert.equal(r.focus.cle, 'projets'); // 20 % des dossiers, pour 37,5 % visés
});
