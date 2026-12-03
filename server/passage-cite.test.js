import test from 'node:test';
import assert from 'node:assert/strict';
import { chercherPassage, trouverPassage, lettresAvecCarte } from '../src/lib/passage-cite.js';

// 3 déc. 2026, Jules : « parfois ça source mal dans l'analyse, ça highlight pas tout ou rien même ». Les cas viennent
// de vraies pièces de la base locale (diagnostics, quittances, procès-verbaux d'AG).
const lu = (texte, r) => r.fragments.map(([d, f]) => texte.slice(d, f)).join(' | ');

test('la citation entière, mots coupés par la couche texte du PDF', () => {
  const page = 'Conclusion\nD ans le cadre de la mission objet du présent rapport, il n’a pas été repéré de matériaux';
  const r = chercherPassage(page, "Dans le cadre de la mission objet du présent rapport, il n'a pas été repéré de matériaux");
  assert.equal(r.couverture, 1);
  assert.equal(page.slice(r.debut, r.fin), 'D ans le cadre de la mission objet du présent rapport, il n’a pas été repéré de matériaux');
});

test('césure en fin de ligne et ligature', () => {
  const page = 'Le pre-\nneur s’engage à justiﬁer de son assurance chaque année.';
  const r = chercherPassage(page, 'Le preneur s’engage à justifier de son assurance');
  assert.equal(r.couverture, 1);
  assert.match(page.slice(r.debut, r.fin), /^Le pre-\nneur.*assurance$/s);
});

test('un mot de travers au début ne fait plus tout rater', () => {
  const page = 'Le présent examen fait état d\'absence de Termite le jour de la visite.';
  const r = chercherPassage(page, 'Le présent rapport fait état d\'absence de Termite le jour de la visite.');
  assert.ok(r.couverture > 0.7);
  assert.equal(page.slice(r.debut, r.fin), 'Le présent examen fait état d\'absence de Termite le jour de la visite');
});

test('les morceaux entre « […] » se surlignent chacun, pas ce qu’il y a entre eux', () => {
  const page = 'Présent(s) et représenté(s) Dont votant(s) par correspondance 9 copropriétaire(s) 2 copropriétaire(s) Représentant 652 / 900 tantièmes';
  const r = chercherPassage(page, 'Présent(s) et représenté(s) [...] 9 copropriétaire(s) Représentant 652 / 900 tantièmes');
  assert.equal(r.couverture, 1);
  assert.equal(r.fragments.length, 3);
  assert.equal(lu(page, r), "Présent(s) et représenté(s | 9 copropriétaire(s | Représentant 652 / 900 tantièmes");
});

test('un montant écrit dans une autre colonne, en mot entier (pas « 06000 »)', () => {
  const page = 'Loyer Septembre 2026 Provision Taxes Foncières 1 Mois 06000 Nice 100,00 € 60,00 € Montant 1200,00 €';
  const r = chercherPassage(page, 'Provision Taxes Foncières 1 Mois 60,00 €');
  assert.equal(r.couverture, 1);
  assert.equal(lu(page, r), 'Provision Taxes Foncières 1 Mois | 60,00');
});

test('une citation qui n’est pas sur la page ne surligne rien', () => {
  assert.equal(chercherPassage('Entre les soussignés, la société X et la société Y.', 'Le loyer est fixé à vingt-quatre mille euros'), null);
  assert.equal(trouverPassage('', 'abc'), null);
  assert.equal(chercherPassage('texte', 'court'), null);
});

test('la carte des lettres retombe sur le texte d’origine', () => {
  const { texte, carte } = lettresAvecCarte('Éte ﬁn');
  assert.equal(texte, 'etefin');
  assert.deepEqual(carte, [0, 1, 2, 4, 4, 5]);
});
