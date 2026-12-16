// Le catalogue des actions de la voix (src/lib/actions-vocales.js) : vérifier, faire, garder, annuler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerExecuteur, horsBornes, montrerValeur, valeurNumerique, valeurRefusee } from '../src/lib/actions-vocales.js';
import { demandeAnnulation } from '../src/lib/commande-vocale.js';

const ecran = () => {
  const champs = [
    { id: 'c1', libelle: 'Loyer', valeur: '12 000 €', unite: '€' },
    { id: 'c2', libelle: 'Indexation', valeur: '1,5 %', unite: '%' },
    { id: 'c3', libelle: 'Prix négocié FAI', valeur: '380 000 €', unite: '€', verrouille: true },
  ];
  const fait = [];
  const env = {
    cibles: () => [{ genre: 'dossier', id: 'd1', titre: 'KFC Lyon' }],
    compte: () => ({ email: 'moi@klocka.immo' }),
    champs: () => champs,
    ouvrir: (a) => fait.push(a),
    ecrire: async (c, v) => { champs.find((x) => x.id === c.id).valeur = String(v); },
    confier: async () => ({ ok: true, texte: 'Confiée.' }),
  };
  return { env, champs, fait };
};

test('actions de la voix : modifier un champ garde l\'ancienne valeur, « annuler » la remet', async () => {
  const { env, champs } = ecran();
  const x = creerExecuteur(env);
  const r = await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 12500, dit: 'mets le loyer à 12 500' });
  assert.equal(r.ok, true);
  assert.equal(r.annulable, true);
  assert.equal(r.texte.replace(/[\s\u00a0\u202f]/g, ' '), 'Loyer : 12 000 € → 12 500 €');
  assert.equal(champs[0].valeur, '12500');
  const a = await x.executer({ type: 'annuler' });
  assert.equal(a.ok, true);
  assert.equal(champs[0].valeur, '12000');
  assert.equal((await x.executer({ type: 'annuler' })).texte, 'Rien à annuler.');
});

test('actions de la voix : les bornes, le verrou et les actions inconnues sont refusés sans rien écrire', async () => {
  const { env, champs } = ecran();
  const x = creerExecuteur(env);
  assert.match((await x.executer({ type: 'modifier_champ', id: 'c2', valeur: 50000, dit: 'indexation à 50 000' })).texte, /pourcentage/);
  assert.equal(champs[1].valeur, '1,5 %');
  assert.match((await x.executer({ type: 'modifier_champ', id: 'c3', valeur: 400000 })).texte, /verrouillé/);
  assert.equal((await x.executer({ type: 'supprimer_tout' })).ok, false);
  assert.equal((await x.executer({ type: 'ouvrir_dossier', id: 'inconnu' })).ok, false);
  assert.equal(horsBornes({ unite: 'ans' }, 120), '120 ans n\'est pas une durée possible');
  assert.equal(horsBornes({ unite: '€' }, 12500), null);
});

test("actions de la voix : un champ chiffré n'accepte qu'un nombre, et un nombre dit dans la phrase (16 déc. 2026, Jules)", async () => {
  const { env, champs } = ecran();
  const x = creerExecuteur(env);
  // « Le loyer me paraît élevé » : Haiku avait écrit « sans », puis « Loyer annuel » dans le loyer.
  assert.match((await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 'sans', dit: 'le loyer me paraît élevé' })).texte, /qu'un nombre/);
  assert.match((await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 11000, dit: 'le loyer me paraît élevé' })).texte, /pas été dit/);
  assert.match((await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 11000 })).texte, /pas été dit/);
  assert.equal(champs[0].valeur, '12 000 €');
  assert.equal((await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 12500, dit: 'mets le loyer à douze mille cinq cents' })).ok, true);
  assert.equal(valeurRefusee({ unite: '%' }, 2, 'passe l’indexation à deux pour cent'), null);
  assert.equal(valeurRefusee({ unite: 'ans' }, 25, 'la durée à vingt-cinq ans'), null);
  assert.equal(valeurRefusee({ unite: '€' }, 14000, 'mets le loyer à 13 000, non, 14 000'), null);
  assert.equal(valeurRefusee({ unite: '' }, 'assujetti à TVA', 'note assujetti à TVA'), null);
});

test('actions de la voix : ouvrir, chercher, et les valeurs lues et montrées', async () => {
  const { env, fait } = ecran();
  const x = creerExecuteur(env);
  await x.executer({ type: 'ouvrir_dossier', id: 'd1' });
  await x.executer({ type: 'rechercher', site: 'gmail', requete: 'paul' });
  assert.deepEqual(fait[0], { genre: 'dossier', page: 'Analyse', params: { deal_id: 'd1' } });
  assert.equal(fait[1].url, 'https://mail.google.com/mail/u/?authuser=moi%40klocka.immo#search/paul');
  assert.equal(x.dernieres().length, 2);
  assert.equal(valeurNumerique('1 100 000 €'), 1100000);
  assert.equal(valeurNumerique('1,5 %'), 1.5);
  assert.equal(montrerValeur(20, 'ans'), '20 ans');
  for (const t of ['annule', 'Remets comme avant.', 'non, remets comme avant', 'reviens en arrière']) assert.ok(demandeAnnulation(t), t);
  assert.ok(!demandeAnnulation('annule le rendez-vous de demain avec Paul'));
});

test("actions de la voix : la valeur déjà affichée n'est pas réécrite (16 déc. 2026, Jules, n° 33)", async () => {
  const { env } = ecran();
  const x = creerExecuteur(env);
  const r = await x.executer({ type: 'modifier_champ', id: 'c1', valeur: 12000, dit: 'mets le loyer à 12 000' });
  assert.equal(r.ok, true);
  assert.match(r.fait, /^déjà/);
  assert.equal(x.peutAnnuler, false);
});
