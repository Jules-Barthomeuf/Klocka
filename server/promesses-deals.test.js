import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messagePret, ordonner, prioriteDe, valeursPromesse } from './promesses-deals.js';

const J = '2026-12-20';
const p = (x) => ({ id: x.id || Math.random().toString(36).slice(2), created_date: '2026-12-01T10:00:00Z', ...x });

test('sans promesse ouverte : rien de prévu, personne n\'a la balle', () => {
  const r = prioriteDe([p({ cote: 'nous', texte: 'Envoyer la LOI', faite_le: '2026-12-10' })], J);
  assert.equal(r.groupe, 'rien_de_prevu');
  assert.equal(r.balle, null);
  assert.equal(r.prochaine, null);
});

test('une promesse dépassée, d\'un côté ou de l\'autre : à sauver, avec la raison', () => {
  const r = prioriteDe([
    p({ cote: 'nous', texte: 'Envoyer le compromis', echeance: '2026-12-28' }),
    p({ cote: 'eux', qui: 'le vendeur', texte: "les PV d'AG", echeance: '2026-12-12' }),
  ], J);
  assert.equal(r.groupe, 'a_sauver');
  assert.equal(r.balle, 'eux');
  assert.equal(r.prochaine.retard, 8);
  assert.match(r.raison, /Eux \(le vendeur\) : les PV d'AG, promis le 12 déc, 8 jours de retard/);
});

test('la prochaine est la leur, à temps : on attend ; la nôtre : dans les temps', () => {
  assert.equal(prioriteDe([p({ cote: 'eux', texte: 'Réponse à l\'offre', echeance: '2026-12-22' }), p({ cote: 'nous', texte: 'Relancer', echeance: '2026-12-26' })], J).groupe, 'on_attend');
  const r = prioriteDe([p({ cote: 'nous', texte: 'Relancer la banque', echeance: J })], J);
  assert.equal(r.groupe, 'dans_les_temps');
  assert.equal(r.balle, 'nous');
  assert.match(r.raison, /aujourd'hui/);
});

test('les promesses datées passent devant celles sans date ; annulées et tenues écartées', () => {
  const l = ordonner([p({ id: 'a', cote: 'nous', texte: 'x' }), p({ id: 'b', cote: 'eux', texte: 'y', echeance: '2027-01-05' }), p({ id: 'c', cote: 'eux', texte: 'z', echeance: '2026-12-01', annulee: true })]);
  assert.deepEqual(l.map((x) => x.id), ['b', 'a']);
});

test('les valeurs d\'une promesse neuve : côté et texte obligatoires, date lue en français', () => {
  assert.throws(() => valeursPromesse({ texte: 'x' }, { neuve: true }), /Nous ou Eux/);
  assert.throws(() => valeursPromesse({ cote: 'eux', texte: ' ' }, { neuve: true }), /Écrivez/);
  assert.deepEqual(valeursPromesse({ cote: 'eux', texte: ' PV ', echeance: '5/1/2027', qui: '' }, { neuve: true }), { cote: 'eux', texte: 'PV', echeance: '2027-01-05', qui: null });
});

test('le message prêt relance celui qui est en retard, sans IA', () => {
  const priorite = prioriteDe([p({ cote: 'eux', qui: 'Maître Durand', texte: 'le projet de compromis', echeance: '2026-12-15' })], J);
  const m = messagePret({ carte: { clients: 'Bruno Thiriet', dossier: 'MACSF - Lorient' }, priorite, signature: 'Paul' });
  assert.match(m, /^Bonjour Maître Durand,/);
  assert.match(m, /pour MACSF - Lorient : le projet de compromis était prévu pour le 15 déc/);
  assert.match(m, /Paul$/);
  assert.match(messagePret({ carte: { clients: 'Bruno THIRIET' }, priorite: prioriteDe([], J) }), /^Bonjour Bruno Thiriet,/);
});
