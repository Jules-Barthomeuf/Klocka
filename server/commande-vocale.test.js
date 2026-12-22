import test from 'node:test';
import assert from 'node:assert/strict';
import { aiguiller, ciblesProches, cibleDite, comprendreCommande, normaliser, pageNommee } from '../src/lib/commande-vocale.js';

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

test('commande vocale : un dossier trouvé seul attend la fin de la phrase, jamais au milieu', () => {
  const r = comprendreCommande('ouvre le dossier du KFC', { cibles });
  assert.deepEqual(r.aller, { genre: 'dossier', page: 'Analyse', params: { deal_id: 'd1' } });
  // 16 déc. 2026, Jules : « il va dans un dossier au pif au milieu de la phrase ».
  assert.equal(r.sur, false);
  assert.equal(r.fin, true);
  assert.deepEqual(comprendreCommande('Ouvre le projet de Lorient', { cibles }).aller.params, { id: 'p1' });
});

test('commande vocale : en cours de phrase, on attend ; Option lâchée, on répond', () => {
  assert.equal(comprendreCommande('ouvre le dossier du', { cibles }).attendre, true);
  assert.equal(comprendreCommande('ouvre le projet Antibes', { cibles }).attendre, true);
  assert.equal(comprendreCommande('ouvre le projet Antibes', { cibles, final: true }).choix.length, 2);
  assert.equal(comprendreCommande('va sur les dossiers', { cibles }).sur, false);
  assert.equal(comprendreCommande('quelle heure est-il', { cibles, final: true }).inconnu, true);
  assert.equal(comprendreCommande('mets dans la note que le loyer est assujetti', { cibles, final: true }).modifier.libre, true);
  assert.equal(comprendreCommande('mais non pas celui-là', { cibles, final: true }).inconnu, true);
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

test('commande vocale : le champ modifiable le plus probable, sans IA ni question', async () => {
  const { meilleurChamp, commandeSansValeur, nombreSeul } = await import('../src/lib/commande-vocale.js');
  const champs = [
    { id: 'a', libelle: 'Indexation annuelle du loyer' },
    { id: 'b', libelle: 'Loyer initial HC HT' },
    { id: 'c', libelle: 'Apport' },
    { id: 'd', libelle: 'Loyer net moyen', verrouille: true },
  ];
  assert.equal(meilleurChamp('loyer', 'le loyer', champs).id, 'b');
  assert.equal(meilleurChamp('porte', 'la porte', champs).id, 'c');
  assert.equal(meilleurChamp('indexation', 'l indexation', champs).id, 'a');
  assert.equal(meilleurChamp('loyer', 'le loyer', [{ id: 'x', libelle: 'Loyer', verrouille: true }, { id: 'y', libelle: 'Loyer annuel' }]).id, 'y');
  assert.equal(meilleurChamp('taxe fonciere', 'la taxe fonciere', champs), null);
  assert.deepEqual(commandeSansValeur('Modifie le loyer.'), { champ: 'loyer', brut: 'le loyer' });
  assert.equal(commandeSansValeur('modifie le loyer à 50 000'), null);
  assert.equal(commandeSansValeur('ouvre le dossier du KFC'), null);
  assert.equal(nombreSeul('50 000 €'), 50000);
  assert.equal(nombreSeul('à 4,5 %'), 4.5);
  assert.equal(nombreSeul('le dossier de Quimper'), null);
});

test('commande vocale : à égalité, le champ qui montre un chiffre', async () => {
  const { meilleurChamp } = await import('../src/lib/commande-vocale.js');
  const champs = [{ id: 'vide', libelle: 'Loyer annuel HT HC', valeur: '' }, { id: 'plein', libelle: 'Loyer initial HC HT', valeur: '90 000€' }];
  assert.equal(meilleurChamp('loyer', 'le loyer', champs).id, 'plein');
});

// L'extension garde sa propre copie, figée au commit 9d4e9d8a (16 déc. 2026, Jules : « ne touche pas à l'extension »
// pendant la refonte de la voix) : elle doit seulement avoir ce que voix.js appelle.
test('commande vocale : la copie de l\'extension a tout ce que voix.js appelle', async () => {
  const fs = await import('node:fs');
  const ext = await import('../extensions/klocka/commande-vocale.js');
  const voix = fs.readFileSync(new URL('../extensions/klocka/voix.js', import.meta.url), 'utf8');
  const appels = [...new Set([...voix.matchAll(/\bcv\.([a-zA-Z]+)/g)].map((m) => m[1]))];
  assert.ok(appels.length >= 4);
  for (const f of appels) assert.equal(typeof ext[f], 'function', f);
});

test('commande vocale : ouvrir MyNotary, comme la dictée l\'écrit', async () => {
  const { siteNomme } = await import('../src/lib/commande-vocale.js');
  for (const t of ['Ouvre un mandat sur MyNotary', 'va sur My Notary', 'ouvre mynotari', 'un mandat sur mi notary']) {
    const r = comprendreCommande(t, { cibles });
    assert.equal(r.aller?.genre, 'site', t);
    assert.equal(r.long, true); // un court silence d'abord : « ouvre Maps » peut devenir « ouvre Maps à Nice »
    assert.match(r.aller.url, /^https:\/\/app\.mynotary\.fr\//);
  }
  assert.equal(siteNomme('My Notary a appelé ce matin'), null);
});

test('commande vocale : les sites (Gmail, Drive, Maps), les recherches, sur le compte de la personne', async () => {
  const { comprendreCommande } = await import('../src/lib/commande-vocale.js');
  const moi = { email: 'jules@klocka.immo' };
  const aller = (t, compte = moi) => comprendreCommande(t, { final: true, compte }).aller;
  // Son compte Google, pas la première boîte du navigateur (Jules : « avec notre compte, pas sourcing »).
  assert.equal(aller('trouve le mail de Paul Durand').url, 'https://mail.google.com/mail/u/?authuser=jules%40klocka.immo#search/paul%20durand');
  assert.equal(aller('ouvre Gmail').url, 'https://mail.google.com/mail/u/?authuser=jules%40klocka.immo#inbox');
  assert.equal(aller('cherche le bail du KFC dans le Drive').url, 'https://drive.google.com/drive/search?q=bail%20du%20kfc&authuser=jules%40klocka.immo');
  assert.equal(aller('ouvre le drive').url, 'https://drive.google.com/drive/my-drive?authuser=jules%40klocka.immo');
  // Une boîte nommée par son rang l'emporte.
  assert.equal(aller('ouvre ma deuxième boîte gmail').url, 'https://mail.google.com/mail/u/1/#inbox');
  assert.equal(aller('ouvre l\'autre gmail', { ...moi, rang: 1 }).url, 'https://mail.google.com/mail/u/0/#inbox');
  // Sans adresse connue : la première boîte.
  assert.equal(aller('ouvre Gmail', {}).url, 'https://mail.google.com/mail/u/0/#inbox');
  assert.equal(aller('ouvre Maps à Nice').url, 'https://www.google.com/maps/search/nice');
  assert.equal(aller('ouvre google drive').cle, 'drive');
  assert.equal(aller('itinéraire vers Antibes').url, 'https://www.google.com/maps/dir/?api=1&destination=antibes');
  assert.equal(aller('ouvre l\'agenda').page, 'Semaine'); // l'agenda de Klocka, pas Google
  // Un site attend un court silence : « ouvre Maps » peut devenir « ouvre Maps à Nice ».
  assert.equal(comprendreCommande('ouvre Maps').sur, false);
});

test('commande vocale : une tâche pour l\'assistant, seulement la phrase finie (elle coûte un appel)', async () => {
  const { comprendreCommande, missionDite } = await import('../src/lib/commande-vocale.js');
  assert.ok(missionDite('mets les documents dans le drive'));
  assert.ok(missionDite('range les pièces jointes dans la data room'));
  assert.ok(missionDite('réponds à ce mail que c\'est bon'));
  assert.ok(!missionDite('mets le loyer à 12 000'));
  assert.ok(!missionDite('ouvre le drive'));
  assert.deepEqual(comprendreCommande('mets les documents dans le drive'), { attendre: true });
  assert.ok(comprendreCommande('mets les documents dans le drive', { final: true }).mission);
});

test('commande vocale : créer un dossier, le nom tel qu\'il a été dit, la phrase finie', async () => {
  const { comprendreCommande, creationDite } = await import('../src/lib/commande-vocale.js');
  assert.equal(creationDite('Crée un dossier pour la Boulangerie de Quimper, s’il te plaît').nom, 'Boulangerie de Quimper');
  assert.equal(creationDite('ouvre un nouveau dossier pour l’Hôtel des Arts').nom, 'Hôtel des Arts');
  assert.equal(creationDite('nouveau dossier KFC Lyon').nom, 'KFC Lyon');
  assert.equal(creationDite('crée un nouveau dossier').nom, '');
  assert.equal(creationDite('ouvre le dossier KFC'), null);
  assert.deepEqual(comprendreCommande('crée un dossier pour KFC'), { attendre: true });
  assert.deepEqual(comprendreCommande('crée un dossier pour KFC', { final: true }).aller, { genre: 'creation', page: 'Analyse', params: { creer: 'KFC' } });
});

test("aiguiller : le code agit seul sur une phrase entièrement expliquée, sinon Haiku ou rien (16 déc. 2026, Jules)", () => {
  const cibles = [
    { genre: 'dossier', id: 'a', titre: 'Murs Antibes Juan-les-Pins' },
    { genre: 'dossier', id: 'k', titre: 'KFC Lyon' },
  ];
  const champs = [
    { id: 'c1', libelle: 'Loyer annuel HT HC', valeur: '12 000 €' },
    { id: 'c3', libelle: 'Prix FAI', valeur: '400 000 €' },
    { id: 'c4', libelle: 'Prix négocié FAI', valeur: '380 000 €' },
    { id: 'c6', libelle: 'Apport', valeur: '80 000 €' },
  ];
  const a = (t, plus = {}) => aiguiller(t, { cibles, champs, ...plus });
  // Verbe connu, cible au nom exact et unique, valeur en chiffres : le code.
  assert.deepEqual(a('ouvre le dossier Antibes').code.map((x) => x.type), ['ouvrir_dossier']);
  assert.deepEqual(a('mets le loyer à 12 500').code, [{ type: 'modifier_champ', id: 'c1', valeur: 12500 }]);
  assert.equal(a('annule').code[0].type, 'annuler');
  assert.equal(a('modifie le loyer').ouvrirChamp.id, 'c1');
  // Valeur en lettres, deux champs possibles, deux ordres, négation, correction : Haiku.
  for (const t of ['mets le loyer à douze mille', 'le prix est de 410 000', 'ouvre Antibes et mets le loyer à 13 000', "n'ouvre pas Antibes", 'mets le loyer à 13 000, non, 14 000']) {
    assert.ok(a(t).haiku, t);
  }
  // Plus de ressemblance sonore pour écrire : « la porte » n'est pas « l'apport », c'est Haiku qui juge.
  assert.ok(a('mais la porte à 80 000').haiku);
  // Juste après une action, une phrase sans verbe part à Haiku ; sinon, rien et pas de carte.
  assert.ok(a('quatorze mille plutôt', { depuisAction: 4000 }).haiku);
  assert.equal(a('quatorze mille plutôt', { depuisAction: 30000 }).ignorer, true);
  assert.equal(a("il fait beau aujourd'hui").ignorer, true);
});

test("un nombre en lettres en fin de phrase attend la suite ; la réponse à une hésitation choisit le champ", async () => {
  const { finitParNombreEnLettres, choixDuChamp } = await import('../src/lib/commande-vocale.js');
  assert.equal(finitParNombreEnLettres('mets le loyer à douze mille'), true);
  assert.equal(finitParNombreEnLettres('vingt et un'), true);
  assert.equal(finitParNombreEnLettres('mets le loyer à 12 000'), false);
  assert.equal(finitParNombreEnLettres('ouvre le dossier un'), false);
  const ch = [{ id: 'c3', libelle: 'Prix FAI' }, { id: 'c4', libelle: 'Prix négocié FAI' }];
  assert.equal(choixDuChamp('le premier', ch).id, 'c3');
  assert.equal(choixDuChamp('prix négocié', ch).id, 'c4');
  assert.deepEqual(choixDuChamp('aucun', ch), { annule: true });
});

test("double verrou : forme d'un ordre d'écriture, accord, champs que le mot dit ne départage pas (16 déc. 2026, Jules)", async () => {
  const { ecritureDirecte, accordDit, champsAmbigus } = await import('../src/lib/commande-vocale.js');
  const champs = [
    { id: 'c1', libelle: 'Loyer annuel HT HC' }, { id: 'c2', libelle: 'Indexation du loyer' },
    { id: 'c3', libelle: 'Prix FAI' }, { id: 'c4', libelle: 'Prix négocié FAI' }, { id: 'c5', libelle: 'Prix AEM' }, { id: 'c6', libelle: 'Apport' },
  ];
  for (const t of ['Mets le loyer à 12 500', 'Ouvre Antibes et mets le loyer à 13 000', "Passe l'indexation à deux pour cent", 'Le loyer est de 12 500', "Le loyer c'est 11 500 maintenant", 'en fait le loyer est à douze mille']) {
    assert.equal(ecritureDirecte(t, champs), true, t);
  }
  for (const t of ['Mais la porte à 85 000', 'À 410 000 le prix est correct', 'Un loyer à 13 000 ce serait mieux', 'Le voisin a un loyer de 9 000', 'Le loyer passera à 13 000 en janvier', 'Ils demandent 390 000 pour le prix négocié', 'Paul pense que le loyer est à 11 000', 'Est-ce que le loyer est bien à 11 000 ?', 'Ne mets surtout pas le loyer à 13 000']) {
    assert.equal(ecritureDirecte(t, champs), false, t);
  }
  assert.equal(accordDit('Oui.'), true);
  assert.equal(accordDit('ok'), true);
  assert.equal(accordDit('oui mets le loyer'), false);
  assert.deepEqual(champsAmbigus('le prix est de 410 000', champs[2], champs).map((c) => c.id), ['c3', 'c4', 'c5']);
  assert.equal(champsAmbigus('mets le loyer à 12 500', champs[0], champs), null);
  assert.equal(champsAmbigus('baisse le prix négocié à 370 000', champs[3], champs), null);
  assert.equal(champsAmbigus('mais la porte à 85 000', champs[5], champs), null);
});

test("négation de l'ordre et dossier nommé (16 déc. 2026, Jules)", async () => {
  const { ordreNie, dossierNomme } = await import('../src/lib/commande-vocale.js');
  for (const t of ["N'ouvre pas Antibes", 'Ne cherche pas le bail dans le Drive', 'Ne prépare pas la LOI', 'Ne mets surtout pas le loyer à 13 000', 'Ouvre pas Antibes']) assert.equal(ordreNie(t), true, t);
  for (const t of ['Ouvre Antibes', 'Mets le loyer à 12 500', "Ouvre Antibes, je n'ai plus le temps"]) assert.equal(ordreNie(t), false, t);
  const cibles = [
    { genre: 'dossier', id: 'a', titre: 'Murs Antibes Juan-les-Pins' }, { genre: 'dossier', id: 'k', titre: 'KFC Lyon' },
    { genre: 'dossier', id: 'q', titre: 'Boulangerie Quimper' }, { genre: 'projet', id: 'l', titre: 'Pharmacie Lorient' },
  ];
  const ctx = { cibles, ouvert: 'k', champs: [{ libelle: 'Loyer annuel HT HC' }] };
  assert.equal(dossierNomme('Mets le loyer de Quimper à 9 000', ctx).autre.id, 'q');
  assert.equal(dossierNomme('Mets le loyer de Toulouse à 9 000', ctx).inconnu, 'Toulouse');
  assert.equal(dossierNomme('Pour Lorient, le loyer serait plutôt 8 000', ctx).autre.id, 'l');
  assert.equal(dossierNomme('Mets le loyer du KFC à 9 000', ctx), null);
  assert.equal(dossierNomme('Paul pense que le loyer est à 11 000', ctx), null);
});

test('« enlève l’incentive Klocka » remet ce champ à zéro, sans IA ; sans champ à ce nom, rien en code (22 déc. 2026)', () => {
  const champs = [{ id: 'c1', libelle: 'Incentive Klocka', valeur: '20%' }, { id: 'c2', libelle: 'Prix FAI', valeur: '300 000 €' }];
  assert.deepEqual(aiguiller("Enlève l'incentive Klocka", { champs }).code, [{ type: 'modifier_champ', id: 'c1', valeur: 0 }]);
  assert.deepEqual(aiguiller('retire l incentive', { champs }).code, [{ type: 'modifier_champ', id: 'c1', valeur: 0 }]);
  assert.equal(aiguiller('supprime le dossier KFC', { champs }).code, undefined);
});
