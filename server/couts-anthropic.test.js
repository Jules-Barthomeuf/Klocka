import test from 'node:test';
import assert from 'node:assert/strict';
import { nomDuModele, tableauParJour, coutsAnthropic, previsionDeLaFacture } from './couts-anthropic.js';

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

test('les cinq plus gros postes d\'un jour, nommés et décrits', async () => {
  const { Records } = await import('./db.js');
  const { postesDuJour } = await import('./llm-couts.js');
  // Un jour qui ne sert à rien d'autre, et les lignes du test retirées à la fin : la base des tests est celle du poste.
  const jour = '2030-01-02';
  const poses = [];
  const poser = (operation, cout, par = null) => poses.push(Records.create('CoutIA', { operation, cout, appels: 1, par, le: `${jour}T10:00:00.000Z` }).id);
  try {
  poser("noms de l'équipe (recherche web)", 0.30);
  poser("noms de l'équipe (recherche web)", 0.20);
  poser('POST /api/prospection/mode-appel/issue', 0.02, 'maxime@klocka.immo');
  poser('GET /api/prospection/mode-appel/agences/:id/resume (suite)', 0.01, 'maxime@klocka.immo');
  poser('opération inconnue', 0.005);
  const r = postesDuJour(jour, 2);
  assert.equal(r.postes.length, 2);
  assert.equal(r.postes[0].libelle, "Retrouver les noms complets de l'équipe d'une agence");
  assert.match(r.postes[0].description, /Apollo masque les noms/);
  assert.equal(r.postes[0].fois, 2);
  assert.equal(r.postes[1].libelle, 'Lire un appel et proposer la suite');
  assert.equal(r.postes[1].surtout, 'maxime@klocka.immo');
  assert.equal(Math.round(r.reste * 1000), 15);
  assert.deepEqual(postesDuJour('pas un jour').postes, []);
  } finally {
    for (const id of poses) Records.delete('CoutIA', id);
  }
});

test('prévision du soir sur la facture : rapportée à l\'heure où la facture a été lue', () => {
  // Cinq jours de semaine : 2 $ par heure de 8 h à 18 h UTC (20 $ par jour). Aujourd'hui, 10 $ à 13 h : la moitié
  // d'une journée habituelle, donc 20 $ ce soir, même si la page est ouverte à 16 h.
  const ligne = (jour, h, dollars) => ({ starting_at: `${jour}T${String(h).padStart(2, '0')}:00:00Z`, cost: { amount: String(dollars * 100) } });
  const lignes = [];
  for (const jour of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']) for (let h = 8; h < 18; h += 1) lignes.push(ligne(jour, h, 2));
  for (let h = 8; h < 13; h += 1) lignes.push(ligne('2026-12-02', h, 2));
  const p = previsionDeLaFacture(lignes, { aujourdhui: '2026-12-02', lue_a: '2026-12-02T13:00:00Z' });
  assert.equal(Math.round(p.depense * 100), 1000);
  assert.equal(p.methode, 'rythme');
  assert.equal(Math.round(p.prevue * 100), 2000);
  // Jamais moins que ce qui est déjà dépensé.
  assert.ok(previsionDeLaFacture(lignes, { aujourdhui: '2026-12-02', lue_a: '2026-12-01T23:00:00Z' }).prevue >= 10);
});
