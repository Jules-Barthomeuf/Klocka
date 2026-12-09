// Les pièces jointes du mail ouvert dans Gmail, lues et rangées depuis l'extension (30 nov. 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-pieces-'));
const P = await import('./extension-pieces.js');
const { Records } = await import('./db.js');
const { cadreExtension } = await import('./ak/extension.js');

const JULES = { email: 'jules.b@klocka.immo', role: 'admin' };
const NORA = { email: 'nora.l@klocka.immo', role: 'equipe' };
Records.create('MailAccount', { email: 'jules.b@klocka.immo', owner_email: 'jules.b@klocka.immo', peut_lire: true });
Records.create('MailAccount', { email: 'sourcing@klocka.immo', owner_email: 'jules.b@klocka.immo', peut_lire: true });
Records.create('MailAccount', { email: 'nora.l@klocka.immo', owner_email: 'nora.l@klocka.immo', peut_lire: false });
Records.create('Deal', { deal_id: 'deal-macsf', nom: 'MACSF', lots: [] });

const fil = { titre: 'Compromis MACSF', fil: 'De : Maître Thoraval <m.thoraval@notaires.fr>\nVeuillez trouver le projet de compromis.' };
function fauxGmail({ pieces = [{ nom: 'Projet compromis MACSF.pdf', mime: 'application/pdf', taille: 400000, piece_id: 'att1' }, { nom: 'logo.png', mime: 'image/png', taille: 3000, piece_id: 'att2' }] } = {}) {
  const appels = [];
  return {
    appels,
    lireFil: async (compte, id) => { appels.push(['fil', compte, id]); return [{ gmail_message_id: 'm1', de: 'Maître Thoraval', date: '2026-11-29T09:00:00Z', pieces_jointes: pieces }]; },
    lireMessage: async () => { throw new Error('pas ici'); },
    chercherMessages: async () => [],
    telechargerPieceJointe: async (compte, mid, pid) => { appels.push(['piece', compte, mid, pid]); return Buffer.from('%PDF-faux'); },
  };
}
const pages = ['COMPROMIS DE VENTE entre les soussignés ' + 'x'.repeat(60), 'Prix : 295 000 euros. Condition suspensive de prêt au taux maximum de 4 %. ' + 'y'.repeat(40), 'Date de réitération : 15 mars 2027. ' + 'z'.repeat(60)];

test('pièces : la boîte se lit par la personne qui l\'a connectée, ou un admin', () => {
  assert.equal(P.peutLireLaBoite({ email: 'sourcing@klocka.immo', owner_email: 'jules.b@klocka.immo' }, { email: 'jules.b@klocka.immo' }), true);
  assert.equal(P.peutLireLaBoite({ email: 'sourcing@klocka.immo', owner_email: 'jules.b@klocka.immo' }, NORA), false);
  assert.equal(P.peutLireLaBoite({ email: 'nora.l@klocka.immo', owner_email: 'nora.l@klocka.immo' }, NORA), true);
  assert.equal(P.peutLireLaBoite({ email: 'x@y.fr' }, { email: 'a@b.fr', role: 'admin' }), true);
  assert.equal(P.peutLireLaBoite(null, JULES), false);
});

test('pièces : un nom retrouve sa pièce, un morceau suffit, accents et casse oubliés', () => {
  const l = [{ nom: 'Projet compromis MACSF.pdf' }, { nom: 'Offre de prêt Crédit Agricole.pdf' }];
  assert.equal(P.trouverPiece(l, 'compromis').nom, 'Projet compromis MACSF.pdf');
  assert.equal(P.trouverPiece(l, 'offre de pret').nom, 'Offre de prêt Crédit Agricole.pdf');
  assert.equal(P.trouverPiece(l, 'le fichier Projet compromis MACSF').nom, 'Projet compromis MACSF.pdf');
  assert.equal(P.trouverPiece(l, 'bail'), null);
});

test('pièces : les pages se lisent par morceaux, et la suite est dite', () => {
  assert.deepEqual(P.bornesDePages('21-40', 30), { debut: 21, fin: 30 });
  assert.deepEqual(P.bornesDePages('5', 30), { debut: 5, fin: 5 });
  assert.deepEqual(P.bornesDePages('3 à 4', 30), { debut: 3, fin: 4 });
  assert.equal(P.bornesDePages('tout', 30), null);
  const t = P.texteDesPages(['a'.repeat(50), 'b'.repeat(50), 'c'.repeat(50)], { limite: 140 });
  assert.match(t.texte, /--- page 1 ---/);
  assert.equal(t.lues, '1-2');
  assert.equal(t.reste, '3-3');
});

test('pièces : lire le compromis du mail ouvert, page par page, sans les logos', async () => {
  const gmail = fauxGmail();
  const ctx = { canal: 'mail', ...fil, compte: 'sourcing@klocka.immo', fil_id: '18c0a1b2c3d4' };
  const liste = await P.executerPiece({ name: 'lire_piece_jointe', input: {} }, JULES, ctx, { gmail });
  assert.deepEqual(liste.pieces.map((p) => p.nom), ['Projet compromis MACSF.pdf']);
  const r = await P.executerPiece({ name: 'lire_piece_jointe', input: { nom: 'compromis' } }, JULES, ctx, { gmail, lirePdf: async () => pages });
  assert.equal(r.ok, true);
  assert.equal(r.pages_total, 3);
  assert.match(r.texte, /--- page 2 ---\nPrix : 295 000 euros/);
  // La liste du fil est gardée : la lecture ne relit pas le fil dans Gmail.
  assert.equal(gmail.appels.filter((a) => a[0] === 'fil').length, 1);
  assert.deepEqual(gmail.appels.find((a) => a[0] === 'piece'), ['piece', 'sourcing@klocka.immo', 'm1', 'att1']);
});

test('pièces : un scan, une boîte d\'un autre, une boîte sans lecture, pas de mail ouvert : dit clairement', async () => {
  const gmail = fauxGmail();
  const ctx = { canal: 'mail', ...fil, compte: 'sourcing@klocka.immo', fil_id: 'abc123456' };
  // Un scan : transcrit par le modèle (une fois), puis lu par pages comme un autre.
  const vus = [];
  const lireScan = async (buf, mime, nom, u, cle) => { vus.push([mime, nom, cle]); return ['Bail commercial', 'Loyer : 16 464 € HT'] };
  const scan = await P.executerPiece({ name: 'lire_piece_jointe', input: { nom: 'compromis', pages: '2' } }, JULES, ctx, { gmail, lirePdf: async () => ['', ' '], lireScan });
  assert.equal(scan.ok, true);
  assert.equal(scan.scan, true);
  assert.match(scan.texte, /--- page 2 ---\nLoyer : 16 464/);
  assert.deepEqual(vus, [['application/pdf', 'Projet compromis MACSF.pdf', 'm1|att1']]);
  assert.deepEqual(P.pagesDuTranscrit('--- page 1 ---\nA\n--- page 2 ---\nB'), ['A', 'B']);
  assert.deepEqual(P.pagesDuTranscrit('Texte sans marques'), ['Texte sans marques']);
  const autre = await P.executerPiece({ name: 'lire_piece_jointe', input: {} }, NORA, ctx, { gmail });
  assert.match(autre.error, /n'est pas la tienne/);
  const sansLecture = await P.executerPiece({ name: 'lire_piece_jointe', input: {} }, NORA, { ...ctx, compte: 'nora.l@klocka.immo' }, { gmail });
  assert.match(sansLecture.error, /sans la lecture/);
  const inconnue = await P.executerPiece({ name: 'lire_piece_jointe', input: {} }, JULES, { ...ctx, compte: 'qui@ailleurs.fr' }, { gmail });
  assert.match(inconnue.error, /pas connectée/);
  const whatsapp = await P.executerPiece({ name: 'lire_piece_jointe', input: {} }, JULES, { canal: 'whatsapp', fil: 'x' }, { gmail });
  assert.match(whatsapp.error, /pas de mail ouvert/);
});

test('pièces : ranger la pièce dans le dossier passe par le dépôt de l\'écran', async () => {
  const gmail = fauxGmail();
  const deposes = [];
  const deposer = async (dealId, f) => { deposes.push([dealId, f.filename, f.buffer.length]); return { ok: true, type: 'compromis' }; };
  const ctx = { canal: 'mail', ...fil, compte: 'sourcing@klocka.immo', fil_id: 'rangement1' };
  const r = await P.executerPiece({ name: 'ranger_piece_jointe', input: { nom: 'compromis', deal_id: 'deal-macsf' } }, JULES, ctx, { gmail, deposer });
  assert.equal(r.ok, true);
  assert.equal(r.dossier, 'MACSF');
  assert.deepEqual(deposes, [['deal-macsf', 'Projet compromis MACSF.pdf', 9]]);
  const sans = await P.executerPiece({ name: 'ranger_piece_jointe', input: { nom: 'compromis', deal_id: 'inconnu' } }, JULES, ctx, { gmail, deposer });
  assert.match(sans.error, /Dossier introuvable/);
});

test('pièces : depuis l\'extension, la Data Room se remplit à l\'écran, une case par pièce, sans doublon', async () => {
  const gmail = fauxGmail({ pieces: [{ nom: 'Bail commercial MACSF.pdf', mime: 'application/pdf', taille: 1, piece_id: 'b1' }, { nom: 'DPE.pdf', mime: 'application/pdf', taille: 2, piece_id: 'b2' }, { nom: 'logo.png', mime: 'image/png', taille: 3, piece_id: 'b3' }] });
  const deposer = async () => { throw new Error('rien ne se dépose côté serveur'); };
  const ctx = { canal: 'mail', ...fil, compte: 'sourcing@klocka.immo', fil_id: 'dataroom1', pilote: true };
  const r = await P.executerPiece({ name: 'ranger_piece_jointe', input: { deal_id: 'deal-macsf' } }, JULES, ctx, { gmail, deposer });
  assert.equal(r.ok, true);
  assert.equal(r.tache, 'pieces');
  const { prendreMission, priveDe } = await import('./extension-missions.js');
  const plan = prendreMission(r.mission, JULES);
  const prive = priveDe(r.mission, JULES);
  assert.deepEqual(plan.pieces.map((x) => [x.fichier, x.case]), [['Bail commercial MACSF.pdf', 'bail'], ['DPE.pdf', 'diagnostics']]);
  assert.equal(prive.fiches.length, 2);
  const d = Records.findBy('Deal', 'deal_id', 'deal-macsf');
  Records.update('Deal', d.id, { documents_espace: [{ id: 'x', nom: 'Bail commercial MACSF.pdf' }, { id: 'y', nom: 'DPE.pdf' }] });
  const deja = await P.executerPiece({ name: 'ranger_piece_jointe', input: { deal_id: 'deal-macsf' } }, JULES, ctx, { gmail, deposer });
  assert.equal(deja.ok, false);
  assert.match(deja.dire, /déjà dans la Data Room/);
  Records.update('Deal', d.id, { documents_espace: [] });
});

test('pièces : la consigne de Gmail les annonce, pas celle de WhatsApp', () => {
  const avec = cadreExtension({ canal: 'mail', ...fil, pieces: ['Projet compromis MACSF.pdf'] });
  assert.match(avec, /Pièces jointes à l'écran dans ce fil : « Projet compromis MACSF\.pdf »/);
  assert.match(cadreExtension({ canal: 'mail', ...fil }), /lire_piece_jointe la lit/);
  assert.doesNotMatch(cadreExtension({ canal: 'whatsapp', fil: 'x' }), /lire_piece_jointe/);
});
