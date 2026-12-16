import test from 'node:test';
import assert from 'node:assert/strict';
import { ciblesProches, cibleDite, comprendreCommande, normaliser, pageNommee } from '../src/lib/commande-vocale.js';

const cibles = [
  { genre: 'dossier', id: 'd1', titre: 'KFC Brest', detail: 'Brest' },
  { genre: 'dossier', id: 'd2', titre: 'Pharmacie Antibes', detail: 'Antibes' },
  { genre: 'projet', id: 'p1', titre: 'Murs commerciaux Lorient', detail: '12 rue du Port, 56100 Lorient' },
  { genre: 'projet', id: 'p2', titre: 'Pharmacie Antibes', detail: '3 boulevard Wilson, Antibes' },
  { genre: 'projet', id: 'p3', titre: 'Boulangerie Antibes', detail: '8 rue de Fersen, Antibes' },
];

test('commande vocale : les lettres épelées se recollent', () => {
  assert.equal(normaliser('Ouvre le dossier du K F C.'), 'ouvre le dossier du kfc');
  assert.equal(normaliser('le dossier d’Antibes'), 'le dossier d antibes');
});

test('commande vocale : une page nommée par la phrase entière', () => {
  assert.equal(pageNommee('Va sur le CRM')?.cle, 'CrmTwenty');
  assert.equal(pageNommee('ouvre les relances')?.cle, 'Relances');
  assert.equal(pageNommee('montre-moi la page agenda, s\'il te plaît')?.cle, 'Semaine');
  assert.equal(pageNommee('le CRM de Paul'), null);
  assert.equal(pageNommee('ouvre le dossier'), null);
});

test('commande vocale : ce qui est nommé, avec ou sans « dossier »', () => {
  assert.deepEqual(cibleDite('Ouvre le dossier du KFC'), { genre: 'dossier', nom: 'kfc' });
  assert.deepEqual(cibleDite('va sur le projet pharmacie Antibes'), { genre: 'projet', nom: 'pharmacie antibes' });
  assert.deepEqual(cibleDite('ouvre KFC'), { genre: null, nom: 'kfc' });
  assert.equal(cibleDite('KFC'), null);
  assert.equal(cibleDite('ouvre les relances'), null);
});

test('commande vocale : tous les mots dits doivent se trouver', () => {
  assert.deepEqual(ciblesProches('kfc', cibles).map((c) => c.id), ['d1']);
  assert.deepEqual(ciblesProches('pharmacie antibes', cibles, 'projet').map((c) => c.id), ['p2']);
  assert.deepEqual(ciblesProches('antibes', cibles, 'projet').map((c) => c.id), ['p2', 'p3']);
  assert.deepEqual(ciblesProches('kfc nice', cibles).map((c) => c.id), ['d1']); // un mot en trop : le titre dit suffit
  assert.deepEqual(ciblesProches('nice', cibles), []);
});

test('commande vocale : un dossier trouvé seul s\'ouvre sans attendre la fin', () => {
  const r = comprendreCommande('ouvre le dossier du KFC', { cibles });
  assert.deepEqual(r.aller, { genre: 'dossier', page: 'Analyse', params: { deal_id: 'd1' } });
  assert.equal(r.sur, true);
  assert.deepEqual(comprendreCommande('Ouvre le projet de Lorient', { cibles }).aller.params, { id: 'p1' });
});

test('commande vocale : en cours de phrase, on attend ; Option lâchée, on répond', () => {
  assert.equal(comprendreCommande('ouvre le dossier du', { cibles }).attendre, true);
  assert.equal(comprendreCommande('ouvre le projet Antibes', { cibles }).attendre, true);
  assert.equal(comprendreCommande('ouvre le projet Antibes', { cibles, final: true }).choix.length, 2);
  assert.equal(comprendreCommande('va sur les dossiers', { cibles }).sur, false);
  assert.equal(comprendreCommande('écris une offre pour Paul', { cibles, final: true }).inconnu, true);
  assert.equal(comprendreCommande('  ', { cibles, final: true }).inconnu, true);
});

test('commande vocale : les mots de l\'oral avant l\'ordre et les mots en trop', () => {
  assert.deepEqual(comprendreCommande('Euh, tu peux ouvrir le dossier du KFC ?', { cibles }).aller?.params, { deal_id: 'd1' });
  assert.deepEqual(comprendreCommande('alors là ouvre le dossier KFC à Paris', { cibles }).aller?.params, { deal_id: 'd1' });
  assert.deepEqual(comprendreCommande('le dossier du KFC', { cibles }).aller?.params, { deal_id: 'd1' });
  assert.deepEqual(comprendreCommande('ouvre le projet KFC', { cibles }).aller?.params, { deal_id: 'd1' });
});

test('commande vocale : le titre dit tel quel passe devant', () => {
  const avec = [...cibles, { genre: 'projet', id: 'p9', titre: 'Essai comparaison · Lorient', detail: '' }];
  assert.deepEqual(ciblesProches('murs commerciaux lorient', avec, 'projet').map((c) => c.id), ['p1']);
  assert.deepEqual(ciblesProches('lorient', [{ genre: 'projet', id: 'a', titre: 'Lorient' }, { genre: 'projet', id: 'b', titre: 'Essai · Lorient' }]).map((c) => c.id), ['a']);
});

test('commande vocale : plusieurs dossiers, la question puis la réponse', async () => {
  const { resoudreChoix, demandeArret } = await import('../src/lib/commande-vocale.js');
  const quimper = [
    { genre: 'dossier', id: 'q1', titre: 'Kawe Quimper', detail: 'Quimper' },
    { genre: 'dossier', id: 'q2', titre: 'Boulangerie Quimper', detail: 'Quimper' },
    { genre: 'dossier', id: 'q3', titre: 'Tabac Quimper centre', detail: 'Quimper' },
  ];
  const r = comprendreCommande('va dans le dossier de Quimper', { cibles: quimper, final: true });
  assert.equal(r.choix.length, 3);
  assert.match(r.dire, /^Quel dossier \?/);
  assert.equal(resoudreChoix('le deuxième', quimper).id, 'q2');
  assert.equal(resoudreChoix('numéro 3', quimper).id, 'q3');
  assert.equal(resoudreChoix('le dernier', quimper).id, 'q3');
  assert.equal(resoudreChoix('Kawe', quimper).id, 'q1');
  assert.equal(resoudreChoix('celui de la boulangerie', quimper).id, 'q2');
  assert.equal(resoudreChoix('un instant je regarde', quimper), null);
  assert.deepEqual(resoudreChoix('laisse tomber', quimper), { annule: true });
  assert.equal(demandeArret('Arrête d\'écouter.'), true);
  assert.equal(demandeArret('arrête le loyer à 30 000'), false);
});

test('commande vocale : modifier un champ visible', async () => {
  const { commandeChamp, nombreDit } = await import('../src/lib/commande-vocale.js');
  assert.deepEqual(commandeChamp('Modifie le loyer à 30 000 €.'), { champ: 'loyer', brut: 'le loyer', valeur: 30000, verbe: true });
  assert.deepEqual(commandeChamp("Mets l'apport à 50 k"), { champ: 'apport', brut: 'l apport', valeur: 50000, verbe: true });
  assert.equal(commandeChamp('passe le taux à 4,5 %').valeur, 4.5);
  assert.equal(commandeChamp('euh tu peux changer la durée du crédit à 20 ans').champ, 'duree du credit');
  assert.equal(commandeChamp('modifie le prix 295000').valeur, 295000);
  assert.equal(commandeChamp('ouvre le dossier du KFC'), null);
  assert.equal(commandeChamp('modifie le loyer'), null);
  assert.equal(nombreDit('30.000'), 30000);
  assert.equal(comprendreCommande('modifie le loyer à 30', { cibles }).sur, false);
  assert.equal(comprendreCommande('modifie le loyer à 30 000', { cibles }).modifier.valeur, 30000);
});

test('commande vocale : ce que la dictée déforme (« mais » pour « mets », « la porte » pour « l\'apport »)', async () => {
  const { commandeChamp, cleSon, sonneComme } = await import('../src/lib/commande-vocale.js');
  assert.deepEqual(commandeChamp('Mais le loyer à 50 000 €.'), { champ: 'loyer', brut: 'le loyer', valeur: 50000, verbe: true });
  assert.deepEqual(commandeChamp('Mais la porte à 80 000 €'), { champ: 'porte', brut: 'la porte', valeur: 80000, verbe: true });
  assert.deepEqual(commandeChamp('le loyer à 50 000'), { champ: 'loyer', brut: 'le loyer', valeur: 50000, verbe: false });
  assert.equal(commandeChamp('ouvre le projet 12'), null);
  assert.equal(cleSon('la porte'), cleSon("l'apport"));
  assert.equal(sonneComme('Apport', ['porte', 'la porte']), true);
  assert.equal(sonneComme('Taux intérêt', ['to']), false);
  assert.equal(sonneComme('Loyer initial HC HT', ['loyer']), true);
  assert.equal(sonneComme('Prix négocié FAI', ['la porte']), false);
});

test('commande vocale : un verbe inconnu devant l\'article est sauté', async () => {
  const { commandeChamp } = await import('../src/lib/commande-vocale.js');
  assert.equal(commandeChamp('Mé la durée du crédit à 20 ans').champ, 'duree du credit');
  assert.equal(commandeChamp('ouvre le projet 12'), null);
});
