// La fiche d'un mail rentrée depuis la carte de Gmail : un dossier par fiche, la fiche dans sa Data Room, sans IA ; le fil
// reconnu ensuite ; la pré-analyse en fond, et son état.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-fiche-mail-'));
const M = await import('./extension-fiche-mail.js');
const { Records } = await import('./db.js');

const JULES = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules Barthomeuf' };
Records.create('MailAccount', { email: 'jules.b@klocka.immo', owner_email: 'jules.b@klocka.immo', peut_lire: true });
const mail = { compte: 'jules.b@klocka.immo', gmail_message_id: 'm1', thread_id: 't1', de: 'Léa Martin', de_email: 'lea@agence-essai.fr', objet: 'Murs loués à Nice', texte: 'Bonjour, ci-joint la fiche des murs.', date: '2026-12-09T09:00:00Z', pieces_jointes: [{ nom: 'Fiche murs glacier Nice.pdf', mime: 'application/pdf', taille: 9, piece_id: 'p1' }] };
const gmail = { lireFil: async () => [mail], lireMessage: async () => mail, chercherMessages: async () => [], telechargerPieceJointe: async () => Buffer.from('%PDF-essai') };
const vu = { compte: 'Jules.B@klocka.immo', fil_id: 't1', messages_ids: ['m1'], pieces: ['Fiche murs glacier Nice.pdf'], titre: 'Murs loués à Nice' };

test('« Oui » : le dossier naît avec la fiche dans sa Data Room, sans lecture par le modèle ; le fil est reconnu ensuite', async () => {
  assert.equal(M.dejaRentree(M.contexteDeGmail(vu)), null);
  const r = await M.rentrer(JULES, vu, { gmail });
  assert.equal(r.ok, true);
  assert.equal(r.dossiers.length, 1);
  const d = Records.findBy('Deal', 'deal_id', r.dossiers[0].deal_id);
  assert.equal(d.nom, 'Fiche murs glacier Nice');
  assert.deepEqual(d.responsables, ['Jules']);
  assert.equal(d.documents_espace.length, 1);
  assert.equal(d.lots?.length || 0, 0, 'rien de pré-analysé');
  assert.equal(d.contact_agent_email, 'lea@agence-essai.fr');
  assert.equal(M.dejaRentree(M.contexteDeGmail(vu)).deal_id, d.deal_id);
  const encore = await M.rentrer(JULES, vu, { gmail });
  assert.equal(encore.deja.deal_id, d.deal_id, 'pas de second dossier');
});

test('« Je pré-analyse ? Oui » : la fiche du dossier est lue en fond, et la carte suit son état', async () => {
  const [d] = Records.list('Deal');
  let recu = null;
  let fin;
  const fini = new Promise((ok) => { fin = ok; });
  const analyser = async (entree, ctx) => { recu = [entree.buffer.toString(), entree.filename, ctx.dealId]; Records.update('Deal', d.id, { lots: [{ lot: { prix_fai: { valeur: 250000 } }, evaluation: { rendement_brut: 7.2 } }] }); fin(); };
  const r = M.preanalyser(JULES, [d.deal_id], { analyser });
  assert.deepEqual(r.lances, [d.deal_id]);
  assert.equal(M.etat(JULES, [d.deal_id])[0].etat, 'en_cours');
  await fini; await new Promise((ok) => setTimeout(ok, 30));
  assert.deepEqual(recu, ['%PDF-essai', 'Fiche murs glacier Nice.pdf', d.deal_id]);
  const e = M.etat(JULES, [d.deal_id])[0];
  assert.equal(e.etat, 'fait');
  assert.equal(e.resume.replace(/\s/g, ' '), '250 000 €, rendement 7,2 %');
});
