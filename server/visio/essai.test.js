// Le mode essai de la visio (30 nov. 2026) : un prospect ou un client simulé, et un OK qui ne fait rien partir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-essai-'));
const E = await import('./essai.js');
const S = await import('./seance.js');
const { Records } = await import('../db.js');

const JULES = { email: 'jules.b@klocka.immo', full_name: 'Jules Barthomeuf', role: 'admin' };

test('essai : un prospect tiré au sort a un nom, un profil et son caractère', () => {
  const p = E.prospectAuHasard({ caractere: 'mefiant' }, () => 0);
  assert.equal(p.nom, 'Thomas Garnier');
  assert.match(p.profil, /Médecin/);
  assert.equal(p.caractere, 'mefiant');
  assert.equal(E.prospectAuHasard({ caractere: 'inconnu' }, () => 0.99).caractere, 'ouvert');
});

test('essai : la consigne joue le rôle, oralement, et ne dit pas les honoraires', () => {
  const c = E.consigneDuPersonnage({ type: 'presentation', nom: 'Christophe LEPAS', profil: 'Ancien pharmacien.', caractere: 'presse', projets: ['« MACSF », Lorient, prix 295000 €'] });
  assert.match(c, /Tu joues Christophe LEPAS, un client/);
  assert.match(c, /« MACSF », Lorient/);
  assert.match(c, /donne ton avis net sur chacun/);
  assert.match(c, /Pressé/);
  assert.match(c, /jamais que tu es une IA/);
  assert.doesNotMatch(c, /\d+ à \d+ %/);
  assert.match(E.consigneDuPersonnage({ type: 'decouverte', nom: 'X', profil: 'Y', caractere: 'ouvert' }), /appel de stratégie/);
});

test('essai : un client de la plateforme est joué d\'après sa recherche', () => {
  const t = E.profilDuClient({ profil: 'Investisseur privé', zones: ['Bretagne'], budget_max: 800000, apport: 130000, rendement_min: 7 }, 'Ancien pharmacien, offre refusée sur Lorient.');
  assert.match(t, /Bretagne/);
  assert.match(t, /800000 €/);
  assert.match(t, /Ancien pharmacien/);
  assert.equal(E.projetEnLigne({ titre: 'MACSF', ville: 'Lorient', prix: 295000, loyer_annuel_ht: 27500, rendement_brut: 9.32, locataire: 'MACSF' }), '« MACSF », Lorient, prix 295000 €, loyer 27500 € HT par an, rendement brut 9.32 %, locataire MACSF');
});

test('essai : la réplique du client part de l\'appel jusqu\'ici, et l\'essai est à son auteur', async () => {
  const e = await E.creerEssai(JULES, { type: 'decouverte', caractere: 'bavard' }, { hasard: () => 0.4 });
  assert.equal(e.type, 'decouverte');
  assert.ok(e.nom);
  assert.equal(e.consigne, undefined);
  const brut = E.lireEssai(e.id, JULES);
  assert.equal(E.lireEssai(e.id, { email: 'nora.l@klocka.immo' }), null);
  let vu = null;
  const r = await E.repliqueDuClient(brut, { historique: [{ qui: 'moi', texte: 'Bonjour, Jules de Klocka.' }, { qui: 'client', texte: 'Bonjour !' }, { qui: 'moi', texte: 'Vous cherchez quoi ?' }] }, { lire: async () => { vu = true; return { texte: 'Eh bien — un local, disons.', fin: false }; } });
  assert.deepEqual(r, { ok: true, texte: 'Eh bien , un local, disons.', fin: false });
  assert.ok(vu);
  assert.equal((await E.repliqueDuClient(brut, { historique: [] })).ok, false);
});

test('essai : au OK, la fiche va sur un client de test, sans Twenty, ni mail, ni relance', async () => {
  const vrai = Records.create('DemandeClient', { client_nom: 'Christophe LEPAS', twenty_id: 'tw-1' });
  let s = S.creer(JULES, { client_nom: 'Christophe LEPAS', client_id: vrai.id, type: 'presentation', essai: 'e1' });
  assert.equal(S.vue(s).essai, true);
  s = Records.update('SeanceVisio', s.id, { etat: 'a_valider', fin: new Date().toISOString(), resume: 'Présentation de MACSF, il hésite.', projets: [{ nom: 'MACSF', avis: 'a_voir', ressenti: 'Il hésite sur le bail.' }], fiche: {}, repliques: [{ n: 1, qui: 'paul', texte: 'Je vous présente MACSF à Lorient.' }, { n: 2, qui: 'client', texte: 'Le bail court jusqu\'à quand ?' }] });
  let envoye = false;
  const r = await S.valider(s, JULES, { actions: { twenty: true, mail: { a: '', objet: 'Suite', corps: 'Bonjour' }, relance: { titre: 'Relancer Christophe', echeance: '2026-12-03' } }, envoyerMail: async () => { envoye = true; return { success: true }; }, monday: { creer: () => { throw new Error('Twenty touché'); } } });
  assert.equal(r.ok, true, r.error);
  assert.equal(envoye, false);
  assert.equal(r.client.client_nom, 'Essai · Christophe LEPAS');
  assert.equal(Records.get('DemandeClient', r.client.id).test, true);
  assert.notEqual(r.client.id, vrai.id);
  assert.equal(Records.get('DemandeClient', vrai.id).presentations, undefined);
  assert.ok(r.recu.some((x) => x.cle === 'mail' && /Essai : pas envoyé/.test(x.resultat)));
  assert.ok(r.recu.some((x) => x.cle === 'relance' && /Essai : pas posée/.test(x.resultat)));
  assert.equal(Records.list('ActionDossier').length, 0);
});

test('appel joué : Paul et le client écrits par morceaux, le questionnaire dans la consigne d\'un appel de stratégie', async () => {
  const e = E.lireEssai((await E.creerEssaiJoue(JULES, { type: 'decouverte' }, { hasard: () => 0.1 })).id, JULES);
  assert.equal(e.joue, true);
  const debut = E.consigneDialogue(e, { questionnaire: 'P2 ★ : SCI ?' });
  assert.match(debut, /APPEL DE STRATÉGIE/);
  assert.match(debut, /P2 ★ : SCI \?/);
  assert.match(debut, /les 6 premières répliques/);
  let vu = '';
  const r = await E.dialogueEssai(e, { deja: [{ qui: 'paul', texte: 'Bonjour.' }, { qui: 'client', texte: 'Bonjour !' }] }, { lire: async () => { vu = 'oui'; return { repliques: [{ qui: 'paul', texte: 'Vous investiriez comment ?' }, { qui: 'client', texte: 'Via une SCI — à l\'IS.' }, { qui: 'x', texte: '' }], fin: false }; } });
  assert.equal(vu, 'oui');
  assert.deepEqual(r, { ok: true, repliques: [{ qui: 'paul', texte: 'Vous investiriez comment ?' }, { qui: 'client', texte: 'Via une SCI , à l\'IS.' }], fin: false });
  const plein = Array.from({ length: E.MAX_REPLIQUES }, (_, i) => ({ qui: i % 2 ? 'client' : 'paul', texte: 'x' }));
  assert.deepEqual(await E.dialogueEssai(e, { deja: plein }), { ok: true, repliques: [], fin: true });
  assert.match(E.consigneDialogue({ ...e, type: 'presentation', projets: ['MACSF'] }, {}), /PRÉSENTATION : Paul présente ces projets : MACSF/);
});
