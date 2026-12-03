import test from 'node:test';
import assert from 'node:assert/strict';
import { ajouterDepense, etatBudget, jourDeParis, remettreAZeroPourTests, prevoirLeSoir } from './budget-ia.js';
import { coutDe } from './llm-couts.js';

test('compte du jour : tout, et la part des tâches de fond, sans plafond', () => {
  remettreAZeroPourTests();
  ajouterDepense(9.99, { fond: true });
  ajouterDepense(50);
  const e = etatBudget();
  assert.equal(Math.round(e.depense * 100), 5999);
  assert.equal(Math.round(e.fond * 100), 999);
  remettreAZeroPourTests();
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

test('une écriture en cache d\'une heure coûte deux fois l\'entrée', () => {
  assert.equal(coutDe('claude-sonnet-5-5', { cache_ecriture: 1e6, cache_ecriture_1h: 1e6 }), 4);
  assert.equal(coutDe('claude-sonnet-5-5', { cache_ecriture: 1e6 }), 2.5);
});

// Une journée type, en tranches de dix minutes : rien la nuit, 1 € par heure de 9 h à 19 h (10 € dans la journée).
const journeeType = (jour) => ({ jour, creneaux: Array.from({ length: 144 }, (_, i) => (i >= 54 && i < 114 ? 1 / 6 : 0)) });
const semaine = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].map(journeeType);

test('prévision du soir : calée sur nos heures de travail, pas sur 24 heures', () => {
  // Mercredi 14 h : la moitié d'une journée habituelle est passée. 9 € dépensés : 18 € ce soir, pas 15,4 € (24 h).
  const p = prevoirLeSoir({ depense: 9, minutes: 14 * 60, aujourdhui: '2026-12-02', passes: semaine, pas: 10 });
  assert.equal(p.methode, 'rythme');
  assert.equal(Math.round(p.part * 100), 50);
  assert.equal(Math.round(p.prevue * 100), 1800);
});

test('prévision du soir : trop tôt, une journée habituelle ; sans historique', () => {
  // 8 h, rien n'est encore parti d'une journée habituelle : 0,50 € dépensés + 10 € habituels.
  const tot = prevoirLeSoir({ depense: 0.5, minutes: 8 * 60, aujourdhui: '2026-12-02', passes: semaine, pas: 10 });
  assert.equal(tot.methode, 'habitude');
  assert.equal(Math.round(tot.prevue * 100), 1050);
  assert.equal(prevoirLeSoir({ depense: 1, minutes: 600, aujourdhui: '2026-12-02', passes: [] }).prevue, null);
});
