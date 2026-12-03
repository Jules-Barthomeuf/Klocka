import test from 'node:test';
import assert from 'node:assert/strict';
import { ajouterDepense, verifierBudget, etatBudget, jourDeParis, remettreAZeroPourTests, ErreurBudget, prevoirLeSoir, minutesDeParis, poserFacture } from './budget-ia.js';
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

// Une journée type : rien la nuit, 1 € par heure de 9 h à 19 h (10 € dans la journée).
const journeeType = (jour) => ({ jour, creneaux: Array.from({ length: 144 }, (_, i) => (i >= 54 && i < 114 ? 1 / 6 : 0)) });
const semaine = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].map(journeeType);

test('prévision du soir : calée sur nos heures de travail, pas sur 24 heures', () => {
  // Mercredi 14 h : la moitié d'une journée habituelle est passée. 9 € dépensés : 18 € ce soir, pas 15,4 € (24 h).
  const p = prevoirLeSoir({ depense: 9, minutes: 14 * 60, plafond: 15, aujourdhui: '2026-12-02', passes: semaine });
  assert.equal(p.methode, 'rythme');
  assert.equal(Math.round(p.part * 100), 50);
  assert.equal(Math.round(p.prevue * 100), 1800);
  // 9 € à 14 h, 1,80 € par heure : 15 € vers 17 h 20.
  assert.equal(p.plafond_vers, '17 h 20');
});

test('prévision du soir : trop tôt, une journée habituelle ; plafond atteint ; sans historique', () => {
  // 8 h, rien n'est encore parti d'une journée habituelle : 0,50 € dépensés + 10 € habituels.
  const tot = prevoirLeSoir({ depense: 0.5, minutes: 8 * 60, plafond: 15, aujourdhui: '2026-12-02', passes: semaine });
  assert.equal(tot.methode, 'habitude');
  assert.equal(Math.round(tot.prevue * 100), 1050);
  assert.equal(tot.plafond_vers, null);
  assert.equal(prevoirLeSoir({ depense: 16, minutes: 15 * 60, plafond: 15, aujourdhui: '2026-12-02', passes: semaine }).plafond_vers, 'atteint');
  assert.equal(prevoirLeSoir({ depense: 1, minutes: 600, plafond: 15, aujourdhui: '2026-12-02', passes: [] }).prevue, null);
});

test('prévision du soir : minutes depuis minuit, heure de Paris', () => {
  assert.equal(minutesDeParis(new Date('2026-12-03T08:30:00Z')), 9 * 60 + 30);
  assert.equal(minutesDeParis(new Date('2026-07-03T08:30:00Z')), 10 * 60 + 30);
});

test('plafond : la facture compte quand elle dépasse le compteur, au jour de Paris seulement', () => {
  remettreAZeroPourTests();
  ajouterDepense(2);
  const aujourdhui = jourDeParis();
  poserFacture({ jour: aujourdhui, euros: 15.2 });
  assert.equal(Math.round(etatBudget().depense * 10), 152);
  assert.throws(() => verifierBudget(), (e) => e instanceof ErreurBudget && e.palier === 'jour');
  // Une facture d'un autre jour (la veille UTC, entre minuit et une heure) ne compte pas.
  poserFacture({ jour: '2000-01-01', euros: 99 });
  verifierBudget();
  assert.equal(Math.round(etatBudget().depense), 2);
  // Débranchée.
  poserFacture({ jour: aujourdhui, euros: 99 });
  process.env.BUDGET_IA_FACTURE = '0';
  try { verifierBudget(); } finally { delete process.env.BUDGET_IA_FACTURE; }
  remettreAZeroPourTests();
});

test('une écriture en cache d\'une heure coûte deux fois l\'entrée', () => {
  assert.equal(coutDe('claude-sonnet-5-5', { cache_ecriture: 1e6, cache_ecriture_1h: 1e6 }), 4);
  assert.equal(coutDe('claude-sonnet-5-5', { cache_ecriture: 1e6 }), 2.5);
});
