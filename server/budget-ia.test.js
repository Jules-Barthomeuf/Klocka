import test from 'node:test';
import assert from 'node:assert/strict';
import { ajouterDepense, verifierBudget, etatBudget, jourDeParis, remettreAZeroPourTests, ErreurBudget } from './budget-ia.js';
import { coutDe } from './llm-couts.js';

test('budget IA : le fond s\'arrête à 10 €, les personnes à 15 €', () => {
  remettreAZeroPourTests();
  ajouterDepense(9.99, { fond: true });
  verifierBudget({ fond: true });
  ajouterDepense(0.02, { fond: true });
  assert.throws(() => verifierBudget({ fond: true }), (e) => e instanceof ErreurBudget && e.palier === 'fond');
  // Une personne connectée passe encore.
  verifierBudget({ fond: false });
  ajouterDepense(5, { fond: false });
  assert.throws(() => verifierBudget({ fond: false }), (e) => e instanceof ErreurBudget && e.palier === 'jour');
  assert.equal(Math.round(etatBudget().depense * 100), 1501);
});

test('budget IA : les plafonds se règlent par l\'environnement', () => {
  remettreAZeroPourTests();
  process.env.BUDGET_IA_JOUR_EUR = '2';
  process.env.BUDGET_IA_FOND_EUR = '5';
  try {
    // Le fond ne dépasse jamais le plafond du jour.
    assert.equal(etatBudget().plafond_fond, 2);
    ajouterDepense(2);
    assert.throws(() => verifierBudget());
  } finally {
    delete process.env.BUDGET_IA_JOUR_EUR;
    delete process.env.BUDGET_IA_FOND_EUR;
    remettreAZeroPourTests();
  }
});

test('budget IA : le jour est celui de Paris', () => {
  // 23 h 30 UTC le 3 décembre, c'est déjà le 4 à Paris.
  assert.equal(jourDeParis('2026-12-03T23:30:00Z'), '2026-12-04');
});

test('une recherche web coûte un centime en plus de ses jetons', () => {
  const sans = coutDe('claude-sonnet-5-5', { entree: 1000, sortie: 100 });
  const avec = coutDe('claude-sonnet-5-5', { entree: 1000, sortie: 100, recherches: 3 });
  assert.equal(Math.round((avec - sans) * 1000) / 1000, 0.03);
});
