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

test('les prévisions : la semaine prochaine, le mois, le mois dernier sans son jour hors norme', async () => {
  const { projeter, joursAutomatiques, remplir } = await import('../src/lib/projection-couts.js');
  // Novembre : 40 $ par jour, 942 $ le 18. Décembre : 50 $ par jour jusqu'au 5, puis 1 $ le dimanche 6 et 6 $ le lundi 7.
  const historique = [
    ...remplir([], '2026-11-01', '2026-11-30').map((j) => ({ ...j, total: j.jour === '2026-11-18' ? 942 : 40 })),
    ...remplir([], '2026-12-01', '2026-12-05').map((j) => ({ ...j, total: 50 })),
    { jour: '2026-12-06', total: 1 }, { jour: '2026-12-07', total: 6 }, { jour: '2026-12-08', total: 2 },
  ];
  // Sans rien choisir : seulement les jours depuis que les tests ne paient plus.
  assert.deepEqual(joursAutomatiques(historique.filter((j) => j.jour < '2026-12-08')), ['2026-12-06', '2026-12-07']);
  const p = projeter({ historique, aujourdhui: '2026-12-08' });
  assert.equal(p.semaineProchaine.de, '2026-12-14');
  assert.equal(p.semaineProchaine.total, 5 * 6 + 2 * 1);
  // Cette semaine : 6 $ lundi, 6 $ attendus ce mardi (2 $ pour l'instant), 3 x 6 $, 2 x 1 $.
  assert.equal(p.cetteSemaine.total, 6 + 6 + 18 + 2);
  assert.equal(p.cetteSemaine.depense, 8);
  // Décembre : 257 $ jusqu'au 7, puis 18 jours de semaine et 6 de week-end.
  assert.equal(p.mois.total, 257 + 18 * 6 + 6 * 1);
  assert.equal(p.moisAvant.total, 1200);
  assert.deepEqual(p.moisAvant.exclus.map((j) => j.jour), ['2026-11-18']);
  assert.equal(p.economie.montant, 1200 - 371);
  assert.equal(p.moisProchain.de, '2027-01-01');
  assert.equal(p.moisProchain.a, '2027-01-31');
  assert.equal(p.courbe.length, 31);
  assert.equal(p.courbe[6].reel, 257);
  assert.equal(p.courbe[7].reel, undefined);
  assert.equal(p.courbe.at(-1).prevu, 371);
  // Le plafond de 500 $ : un repère, avec le jour où il serait passé.
  assert.equal(p.plafond.montant, 500);
  assert.equal(p.plafond.partPrevue, 371 / 500);
  assert.equal(p.plafond.depasseLe, null);
  assert.equal(projeter({ historique, aujourdhui: '2026-12-08', choisis: ['2026-12-01'] }).plafond.depasseLe, '2026-12-14');

  // Deux jours de semaine choisis : leur moyenne ; le week-end garde ses jours automatiques.
  const q = projeter({ historique, aujourdhui: '2026-12-08', choisis: ['2026-12-04', '2026-12-07'] });
  assert.equal(q.semaine.valeur, 28);
  assert.equal(q.weekend.valeur, 1);
  assert.equal(q.weekend.repli, true);
  assert.equal(q.semaineProchaine.total, 5 * 28 + 2);
  // Une journée déjà plus chère que prévu garde son montant ; une facture trop courte ne compare pas les mois.
  assert.equal(projeter({ historique: [...historique.slice(0, -1), { jour: '2026-12-08', total: 20 }], aujourdhui: '2026-12-08' }).cetteSemaine.total, 6 + 20 + 18 + 2);
  assert.equal(projeter({ historique: historique.slice(-5), aujourdhui: '2026-12-08' }).economie, null);
  assert.equal(projeter({ historique: [], aujourdhui: '2026-12-08' }), null);
});

test('ce que la dépense du mois a produit : fiches, dossiers, decks, appels, sans les essais', async () => {
  const { produitDuMois } = await import('./produit-du-mois.js');
  const lu = { ia: true };
  const piece = (le, statut = 'fait') => ({ docs: { a: { extraction: { statut, le } } } });
  const r = produitDuMois({
    mois: '2026-12',
    deals: [
      { cree_le: '2026-12-02T10:00:00Z', extraction: lu, lots: [{}, {}, {}] },
      // Minuit passé à Paris, encore novembre en UTC : décembre.
      { cree_le: '2026-11-30T23:30:00Z', extraction: lu, lots: [] },
      { cree_le: '2026-12-03T10:00:00Z', extraction: lu, lots: [{}], test: true, analyse_pieces: piece('2026-12-03T10:00:00Z') },
      { cree_le: '2026-12-03T10:00:00Z', lots: [{}] },
      { cree_le: '2026-11-10T10:00:00Z', extraction: lu, lots: [{}], analyse_pieces: piece('2026-12-04T10:00:00Z') },
      { cree_le: '2026-11-10T10:00:00Z', analyse_pieces: piece('2026-12-04T10:00:00Z', 'echec') },
    ],
    presentations: [{ cree_le: '2026-12-01T09:00:00Z' }, { cree_le: '2026-11-20T09:00:00Z' }],
    appels: [
      { etat: 'valide', le: '2026-12-07T15:00:00Z', issue: 'a_des_murs' },
      { etat: 'valide', le: '2026-12-07T15:10:00Z', issue_tapee: 'repondeur' },
      { etat: 'a_valider', le: '2026-12-07T15:20:00Z' },
      { etat: 'valide', le: '2026-12-07T15:30:00Z', essai: true },
      { etat: 'valide', le: '2026-11-07T15:00:00Z', issue: 'a_des_murs' },
    ],
  });
  assert.deepEqual(r, { mois: '2026-12', fiches: 4, dossiers: 1, decks: 1, appels: 2, conversations: 1 });
});

test('les paliers par mois du graphique : ceux sous la courbe et le suivant, les noms trop proches décalés', async () => {
  const { paliersDuMois } = await import('../src/lib/projection-couts.js');
  const grand = paliersDuMois(64, { hauteur: 340 });
  assert.deepEqual(grand.paliers.map((p) => p.mois), [100, 200, 500, 1000, 2000]);
  assert.equal(Math.round(grand.paliers[0].jour * 100), 329);
  assert.ok(grand.haut > 64);
  // Une petite dépense n'est pas écrasée par les 2 000 $ ; une grosse garde les cinq paliers, le plus bas décalé.
  assert.deepEqual(paliersDuMois(6, { hauteur: 340 }).paliers.map((p) => p.mois), [100, 200]);
  const trois = paliersDuMois(102, { hauteur: 340 }).paliers.map((p) => p.decale);
  assert.ok(trois[0] > 0 && trois[0] < 8);
  assert.deepEqual(trois.slice(1), [0, 0, 0, 0]);
  assert.deepEqual(paliersDuMois(0).paliers.map((p) => p.mois), [100]);
});
