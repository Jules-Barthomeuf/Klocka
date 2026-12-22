// Le menu en deux groupes (src/lib/menu.js) : origine, choix de la personne, entrées nouvelles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { repartir } from '../src/lib/menu.js';

const P = [{ cle: 'A', label: 'A' }, { cle: 'B', label: 'B' }];
const X = [{ cle: 'C', label: 'C' }, { cle: 'D', label: 'D' }];
const cles = (l) => l.map((e) => e.cle);

test('menu : sans choix, chaque entrée reste dans son groupe d\'origine', () => {
  const r = repartir(P, X);
  assert.deepEqual(cles(r.principal), ['A', 'B']);
  assert.deepEqual(cles(r.autre), ['C', 'D']);
});

test('menu : les entrées vont où la personne les a posées, dans son ordre, masques retirés', () => {
  const r = repartir(P, X, { ordre: ['C', 'A', 'B', 'D'], menuAutre: ['B', 'D'], masques: ['D'] });
  assert.deepEqual(cles(r.principal), ['C', 'A']);
  assert.deepEqual(cles(r.autre), ['B']);
});

test('menu : tout peut aller dans un seul groupe, et une entrée nouvelle garde son origine', () => {
  const r = repartir([...P, { cle: 'N', label: 'N' }], X, { ordre: ['A', 'B', 'C', 'D'], menuAutre: [] });
  assert.deepEqual(cles(r.principal), ['A', 'B', 'C', 'D', 'N']);
  assert.deepEqual(cles(r.autre), []);
});

test("le menu de l'équipe : ses pages, sans Administration (14 nov. 2026) ; Autre : Offres, Dossier bancaire, Feedback (26 oct.)", async () => {
  const { menuAdmin } = await import('../src/lib/menu.js');
  const { principal, autre } = menuAdmin();
  assert.deepEqual(principal.filter((x) => !x.groupe).map((x) => x.label), ['Dashboard', 'Assistant', 'Dossiers', 'Relation', 'Simulateur', 'Outils', 'Twenty CRM']);
  // Le Dashboard de l'équipe en tête (12 déc. 2026, Jules).
  // Jeux quitte la barre (27 nov. 2026, Jules) ; la page /Jeux reste.
  // Projets quitte la barre (26 nov. 2026, Jules) : « Dossiers » mène aux deux listes.
  // Le CRM (27 oct. 2026), toujours là ; dans Klocka depuis le 5 nov. 2026 (page /CRM), plus une entrée externe.
  assert.ok(principal.find((x) => x.cle === 'CRM') && !principal.find((x) => x.cle === 'CRM').externe);
  assert.ok(menuAdmin(['CRM']).principal.some((x) => x.cle === 'CRM'));
  // À valider quitte le menu (26 oct. 2026, Jules) ; la cloche et les dossiers y mènent encore.
  assert.ok(![...principal, ...autre].some((x) => x.cle === 'AValider'));
  const cles = autre.map((e) => e.cle);
  // Plus de groupe Administration (14 nov. 2026, Jules) : ses pages sont des onglets de Paramètres.
  assert.deepEqual(principal.filter((x) => x.groupe).map((x) => x.groupe), []);
  // 6 nov. 2026 : Accès CRM, Relations, Utilisateurs et Mandataires quittent le menu (les deux derniers sont des tableaux du
  // CRM) ; Intelligence et Automatismes cachés pour Jules seul.
  for (const hors of ['AdminMandataires', 'AdminUtilisateurs', 'AdminClients', 'AdminAccesCrm']) assert.ok(![...principal, ...autre].some((x) => x.cle === hors || x.entrees?.some((e) => e.cle === hors)), hors);
    for (const hors of ['Semaine', 'Monitoring', 'Personnalisation', 'Dashboard', 'Agents']) assert.ok(!cles.includes(hors), hors);
  assert.deepEqual(cles, ['Tokimo', 'Emailing'], 'Feedback en tête ; Offres, les Présentations bancaires et le Dossier bancaire reviennent (26 oct.) ; Tokimo (6 nov.) ; Emailing de retour (8 nov.) ; Lead magnets… restent hors du menu');
  // Autre ignore les masques (26 oct.) : d'anciens réglages de Paramètres cachaient Feedback, Offres et Présentations.
  assert.deepEqual(menuAdmin(['AdminSuggestions', 'Offres', 'AdminPresentations', 'AdminBanque']).autre.map((e) => e.cle), ['Tokimo', 'Emailing']);
});

test('une page sait son groupe : ce qui était Administration est sous Paramètres (14 nov. 2026)', async () => {
  const { groupeDe } = await import('../src/lib/menu.js');
  assert.equal(groupeDe('Agents'), null, 'Relations quitte le menu (6 nov. 2026)');
  for (const page of ['Personnalisation', 'AdminModeles', 'Monitoring', 'SuiviAppels', 'Automatismes']) assert.equal(groupeDe(page).groupe, 'Paramètres', page);
  // Intelligence retirée le 22 déc. 2026 (Jules : « ça sert à rien »).
  assert.deepEqual(groupeDe('Monitoring').entrees.map((e) => e.label), ['Paramètres', 'Modèles', 'Suivi', 'Automatismes', 'Monday'], 'Monday : la sauvegarde (25 nov. 2026)');
  assert.equal(groupeDe('Cerveau'), null);
  assert.equal(groupeDe('Dashboard'), null);
});

test('le menu des mandataires : la structure de l’équipe, Biens en une entrée, Feedback dans Autre', async () => {
  const { menuMandataire, groupeDe } = await import('../src/lib/menu.js');
  const { principal, autre } = menuMandataire();
  assert.deepEqual(principal.map((x) => x.label), ['Assistant', 'Tableau de bord', 'Prospection', 'Mes biens', 'Clients', 'Simulateur', 'Twenty CRM']);
  // Projets retiré (31 oct. 2026, PLAN.md 0.3) : ni au menu, ni dans « Autre ».
  assert.ok(!principal.some((x) => x.cle === 'MandataireProjets') && !autre.some((e) => e.cle === 'MandataireProjets'));
  // Biens, une seule entrée (24 oct. 2026) : les étapes sont dans la page, plus d'onglets en tête.
  assert.equal(principal.find((x) => x.label === 'Mes biens').cle, 'MandataireBiens');
  assert.deepEqual(autre.map((e) => e.cle), [], 'Feedback quitte la barre (25 nov. 2026) : il est dans la carte du compte');
  assert.equal(groupeDe('MandataireMandat', 'mandataire'), null);
  // L'Off-market est dans la Prospection (23 oct. 2026) : plus d'entrée à part, ni dans « Autre ».
  assert.ok(!principal.some((x) => x.cle === 'MandataireOffMarket' || (x.entrees || []).some((e) => e.cle === 'MandataireOffMarket')));
  assert.ok(!autre.some((e) => e.cle === 'MandataireOffMarket'));
  assert.equal(groupeDe('MandataireMandat'), null);
  // Une page masquée disparaît du groupe ; un groupe vidé disparaît.
  assert.ok(!menuMandataire(['MandataireProspection']).principal.some((x) => x.cle === 'MandataireProspection'));
});

test('le Simulateur reste dans les deux menus, même masqué dans d’anciennes préférences', async () => {
  const { menuAdmin, menuMandataire } = await import('../src/lib/menu.js');
  assert.ok(menuAdmin(['SimulateurRentabilite']).principal.some((x) => x.cle === 'SimulateurRentabilite'));
  assert.ok(menuMandataire(['SimulateurRentabilite']).principal.some((x) => x.cle === 'SimulateurRentabilite'));
});

