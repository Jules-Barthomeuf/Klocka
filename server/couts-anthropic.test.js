import test from 'node:test';
import assert from 'node:assert/strict';
import { nomDuModele, tableauParJour, coutsAnthropic } from './couts-anthropic.js';

test('nom du modèle lisible', () => {
  assert.equal(nomDuModele('claude-sonnet-5-5'), 'Claude Sonnet 5.5');
  assert.equal(nomDuModele('claude-haiku-4-5'), 'Claude Haiku 4.5');
  assert.equal(nomDuModele('claude-opus-5'), 'Claude Opus 5');
  assert.equal(nomDuModele('claude-haiku-4-5-20251001'), 'Claude Haiku 4.5');
  assert.equal(nomDuModele('gpt-x'), 'gpt-x');
});

test('la facture rangée par jour, la recherche web à part, la journée en cours hors moyenne', () => {
  const ligne = (jour, model, cost_type, cents) => ({ starting_at: `${jour}T00:00:00Z`, group: { model, cost_type }, cost: { amount: String(cents) } });
  const t = tableauParJour([
    ligne('2026-12-01', 'claude-sonnet-5-5', 'tokens', 4600),
    ligne('2026-12-01', 'claude-sonnet-5-5', 'web_search', 1770),
    ligne('2026-12-02', 'claude-sonnet-5-5', 'tokens', 3203),
    ligne('2026-12-02', 'claude-sonnet-5-5', 'web_search', 1245),
    ligne('2026-12-02', 'claude-haiku-4-5', 'tokens', 75),
    ligne('2026-12-03', 'claude-sonnet-5-5', 'tokens', 80),
  ], { aujourdhui: '2026-12-03' });
  assert.deepEqual(t.colonnes, ['Claude Sonnet 5.5', 'Recherche web', 'Claude Haiku 4.5']);
  const deux = t.jours.find((j) => j.jour === '2026-12-02');
  assert.equal(Math.round(deux.total * 100), 4523);
  assert.equal(deux.montants['Recherche web'], 12.45);
  assert.equal(t.jours.at(-1).en_cours, true);
  // Moyenne sur les deux jours complets : (63,70 + 45,23) / 2.
  assert.equal(t.moyenne.jours, 2);
  assert.equal(Math.round(t.moyenne.total * 100), Math.round(((4600 + 1770 + 3203 + 1245 + 75) / 100 / 2) * 100));
});

test('sans clé d\'administration, la page le dit', async () => {
  const avant = process.env.ANTHROPIC_ADMIN_KEY;
  delete process.env.ANTHROPIC_ADMIN_KEY;
  try {
    assert.deepEqual(await coutsAnthropic(), { configure: false });
  } finally {
    if (avant !== undefined) process.env.ANTHROPIC_ADMIN_KEY = avant;
  }
});
