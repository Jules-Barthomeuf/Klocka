// Le dossier du chat et la correction d'une carte (30 nov. 2026, Jules : le mail à Jordan Galy « pour ce bien », écrit
// après l'analyse de 2 rue Biscarra, parti sur KOKOON ; « Je ne comprends pas pourquoi tu l'as liée au projet KOKOON »
// n'a rien corrigé).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-fiche-corriger-'));
process.env.NODE_TEST_CONTEXT = '1';
const { Records } = await import('../db.js');
const F = await import('./fil-du-chat.js');
const { proposer } = await import('./ranger.js');
const { corrigerNote, lireReperes } = await import('./corriger.js');

const coralie = { email: 'coralie@klocka.immo', role: 'admin' };
const maintenant = new Date('2026-11-30T10:00:00Z');

function bien(dealId, titre) {
  const p = Records.create('Project', { titre, deal_id: dealId });
  Records.create('Deal', { deal_id: dealId, projet_id: p.id, statut: 'analyse' });
  return { cle: `deal:${dealId}`, genre: 'bien', nom: titre };
}
const biscarra = bien('d-biscarra', '2 rue biscarra - Nice');
const kokoon = bien('d-kokoon', 'KOKOON - Avenue du Maréchal Lyautey, 06210 Mandelieu-la-Napoule');
const vide = { nature: 'note', titre: null, fiches: [], actions: [], questions: [], mentions: [] };

const filBiscarra = [
  { role: 'user', contenu: "que peux-tu me dire sur l'analyse du bien rue biscarra à Nice" },
  { role: 'assistant', contenu: 'Deux dossiers correspondent…', memoire: '- chercher_dossier({"q":"biscarra"}) → [2 résultats]' },
  { role: 'user', contenu: 'le 2' },
  { role: 'assistant', contenu: 'Voici les points à retenir sur 2 rue Biscarra, Nice…', memoire: `- etat_dossier({"deal_id":"d-biscarra"}) → {"ok":true,"loyer":13884}\n- verifier_renta({"deal_id":"d-biscarra"}) → {"ok":true}` },
];

test('le dossier du chat se lit dans la mémoire des outils de la dernière réponse', () => {
  assert.deepEqual(F.idsDeLaMemoire('- a({"deal_id":"x1"}) → {"deal_id":"pas-lui"}\n- b({"projet_id":"p2"}) → {}'), [{ projet_id: 'p2' }, { deal_id: 'x1' }]);
  assert.deepEqual(F.dossiersDuFil(filBiscarra).map((d) => d.cle), [biscarra.cle]);
  // Un dossier lié à la main à un message plus récent l'emporte.
  assert.deepEqual(F.dossiersDuFil([...filBiscarra, { role: 'user', contenu: 'et celui-là', liens: [{ cle: kokoon.cle }] }]).map((d) => d.cle), [kokoon.cle]);
  assert.deepEqual(F.dossiersDuFil([{ role: 'assistant', contenu: 'Bonjour' }]), []);
  assert.equal(F.nommeDans('le mail pour Kokoon', kokoon.nom), true);
  assert.equal(F.nommeDans('un mail à Jordan Gali pour ce bien, le sujet des toilettes', kokoon.nom), false);
  assert.equal(F.nommeDans('rue de la paix', 'Rue Biscarra'), false, 'les mots de voirie ne nomment rien');
});

test("une note libre écrite après l'analyse d'un bien va sur ce bien, pas sur le dossier d'un agent qu'elle cite", async () => {
  const r = await proposer({
    texte: "Rédige-moi un mail à l'agent Jordan Gali pour ce bien, sur le sujet des toilettes du local d'à côté.",
    liens: [], libre: true, fil: filBiscarra, devinees: [kokoon],
  }, coralie, { maintenant, lire: async () => ({ ...vide, actions: [{ genre: 'mail', titre: 'Écrire un mail à Jordan Galy', liens: ['L1'], brouillon: { canal: 'mail', a: 'Jordan Galy', objet: '2 rue Biscarra, Nice : les toilettes', texte: 'Bonjour Jordan,' } }] }) });
  assert.equal(r.ok, true);
  assert.deepEqual(r.liens.map((l) => l.cle), [biscarra.cle], 'KOKOON, ni nommé ni du chat, est écarté');
});

test('la consigne dit le dossier du chat et ses derniers échanges', async () => {
  const { consigne } = await import('./ranger.js');
  const prompt = consigne('un mail pour ce bien', [biscarra], coralie, { maintenant, libre: true, chat: { texte: F.texteDuFil(filBiscarra, { auteur: 'Coralie' }), dossiers: [biscarra] } });
  assert.match(prompt, /Le dossier dont parlait ce chat : « 2 rue biscarra - Nice »/);
  assert.match(prompt, /« Ce bien »/);
  assert.match(prompt, /Coralie : le 2/);
});

test('« pourquoi tu l\'as liée à KOKOON » retire KOKOON, lie le dossier du chat et remplace la carte', async () => {
  const note = Records.create('NoteDossier', { etat: 'proposee', texte: 'Rédige-moi un mail à Jordan Gali pour ce bien.', par: coralie.email, le: maintenant.toISOString(), liens: [kokoon], proposition: { ...vide, actions: [{ id: 'a1', genre: 'mail', titre: 'Écrire un mail à Jordan Galy', brouillon: { canal: 'mail', a: 'Jordan Galy', objet: 'KOKOON : les toilettes', texte: 'Bonjour' } }] } });
  let refait = null;
  const r = await corrigerNote(note, "Je ne comprends pas pourquoi tu l'as liée au projet KOKOON de Mandelieu-la-Napoule alors que ce n'est pas du tout le cas.", coralie, {
    fil: filBiscarra,
    devinees: async () => [kokoon],
    lire: async () => ({ genre: 'correction', retirer: ['L1'], ajouter: ['C1'], mention: '', consigne: '', reponse: "Jordan Galy est l'agent de KOKOON. Je mets la note sur 2 rue biscarra - Nice." }),
    refaire: async (args) => { refait = args; return { ok: true, nature: 'note', note_id: 'n2', liens: args.liens, proposition: vide }; },
  });
  assert.equal(r.genre, 'correction');
  assert.deepEqual(refait.liens.map((l) => l.cle), [biscarra.cle]);
  assert.deepEqual(refait.exclure, [kokoon.cle]);
  assert.equal(refait.forcerNote, true);
  assert.match(refait.texte, /ne concerne pas « KOKOON/);
  assert.equal(Records.get('NoteDossier', note.id).etat, 'remplacee');
  assert.equal(Records.get('NoteDossier', note.id).remplacee_par, 'n2');
  assert.match(r.reponse, /2 rue biscarra/);
});

test('un message sans rapport avec la carte la laisse telle quelle', async () => {
  const note = Records.create('NoteDossier', { etat: 'proposee', texte: 'x', par: coralie.email, liens: [kokoon], proposition: vide });
  let refait = false;
  const r = await corrigerNote(note, 'Et le loyer de Vannes, il est à combien ?', coralie, { fil: filBiscarra, devinees: async () => [], lire: async () => ({ genre: 'autre', retirer: [], ajouter: [], consigne: '', reponse: '' }), refaire: async () => { refait = true; return { ok: true }; } });
  assert.equal(r.genre, 'autre');
  assert.equal(refait, false);
  assert.equal(Records.get('NoteDossier', note.id).etat, 'proposee');
  // Une carte écartée, ou celle d'un autre, ne se lit même pas.
  const ecartee = Records.create('NoteDossier', { etat: 'ecartee', texte: 'x', par: coralie.email, liens: [], proposition: vide });
  assert.equal((await corrigerNote(ecartee, 'enlève KOKOON', coralie, { lire: async () => { throw new Error('pas appelé'); } })).genre, 'autre');
  const autre = Records.create('NoteDossier', { etat: 'proposee', texte: 'x', par: 'nora@klocka.immo', liens: [], proposition: vide });
  assert.equal((await corrigerNote(autre, 'enlève KOKOON', coralie, { lire: async () => { throw new Error('pas appelé'); } })).genre, 'autre');
});

test('une carte déjà validée est défaite, puis refaite sans le dossier retiré', async () => {
  const note = Records.create('NoteDossier', { etat: 'rangee', texte: 'Mail à Jordan pour ce bien', par: coralie.email, liens: [kokoon, biscarra], proposition: vide, creees: { entrees: [], actions: [] } });
  let refait = null;
  const r = await corrigerNote(note, 'enlève le dossier lié à KOKOON', coralie, {
    fil: filBiscarra, devinees: async () => [kokoon],
    lire: async () => ({ genre: 'correction', retirer: ['L1'], ajouter: [], consigne: '', reponse: 'Je retire KOKOON.' }),
    refaire: async (args) => { refait = args; return { ok: true, nature: 'note', note_id: 'n3', liens: args.liens, proposition: vide }; },
  });
  assert.equal(r.defaite, true);
  assert.deepEqual(refait.liens.map((l) => l.cle), [biscarra.cle]);
  const avant = Records.get('NoteDossier', note.id);
  assert.equal(avant.etat, 'annulee');
  assert.equal(avant.remplacee_par, 'n3');
});

test('les repères rendus par le modèle se lisent sans doublon', () => {
  assert.deepEqual(lireReperes(['L2', 'l2', 'L9', 'C1'], [{ cle: 'a' }, { cle: 'b' }], 'L').map((x) => x.cle), ['b']);
});
