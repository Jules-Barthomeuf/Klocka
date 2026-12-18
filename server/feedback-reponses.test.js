// Répondre à un Feedback : la réponse sur la remarque, l'auteur qui la voit une fois, son portable prévenu.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-feedback-'));
const F = await import('./feedback-reponses.js');
const { Records } = await import('./db.js');

const jules = { email: 'jules.b@klocka.immo', full_name: 'Jules Barthomeuf', role: 'admin' };
const client = { email: 'Marie@Gmail.com', role: 'user' };

test("12 déc. : l'équipe répond, l'auteur la voit une fois, son portable est prévenu", async () => {
  const r = Records.create('Suggestion', { contenu: 'Le bouton Envoyer ne marche pas', client_email: client.email, statut: 'nouveau' });
  const envois = [];
  const v = await F.repondre(jules, r.id, "C'est bon, j'ai réglé le problème", { notifier: async (a, n) => { envois.push([a, n]); return { envoye: 1 }; } });
  assert.equal(v.ok, true);
  assert.deepEqual([v.remarque.reponse.texte, v.remarque.reponse.nom, v.remarque.reponse_vue], ["C'est bon, j'ai réglé le problème", 'Jules', false]);
  assert.deepEqual(envois[0][0], 'marie@gmail.com');
  assert.equal(envois[0][1].titre, 'Jules a répondu à votre remarque');
  assert.equal(envois[0][1].url, '/Feedback');
  const nonVues = F.nonVuesDe(client);
  assert.equal(nonVues.length, 1);
  assert.equal(nonVues[0].remarque, 'Le bouton Envoyer ne marche pas');
  assert.equal(F.nonVuesDe({ email: 'autre@x.fr' }).length, 0, "personne d'autre ne la voit");
  assert.equal(F.marquerVues({ email: 'autre@x.fr' }, [r.id]).vues, 0, "un autre ne peut pas la marquer vue");
  assert.equal(F.marquerVues(client, [r.id]).vues, 1);
  assert.equal(F.nonVuesDe(client).length, 0, 'vue : elle ne revient plus');
  // Corrigée, elle redevient nouvelle ; vide, elle est retirée.
  await F.repondre(jules, r.id, 'Réglé, et testé sur iPhone', { notifier: async () => ({ envoye: 0 }) });
  assert.equal(F.nonVuesDe(client).length, 1);
  await F.repondre(jules, r.id, '', { notifier: async () => ({ envoye: 0 }) });
  assert.equal(Records.get('Suggestion', r.id).reponse, null);
  assert.equal(F.nonVuesDe(client).length, 0);
});

test("seule l'équipe répond", async () => {
  const r = Records.create('Suggestion', { contenu: 'x', client_email: client.email });
  assert.equal((await F.repondre(client, r.id, 'moi')).ok, false);
  assert.equal((await F.repondre(jules, 'inconnu', 'x')).error, 'Remarque introuvable.');
});

test("18 déc. : une remarque passée à « Fait » s'annonce une fois à son auteur, dans l'app seulement", () => {
  const r = Records.create('Suggestion', { contenu: 'La fiche client est trop collée au bord', client_email: client.email, statut: 'nouveau' });
  const fait = Records.update('Suggestion', r.id, { statut: 'termine' });
  F.apresStatut(r, fait, jules);
  const nonVues = F.nonVuesDe(client);
  assert.deepEqual(nonVues.map((x) => [x.genre, x.remarque]), [['fait', 'La fiche client est trop collée au bord']]);
  assert.equal(F.marquerVues(client, [r.id]).vues, 1);
  assert.equal(F.nonVuesDe(client).length, 0, 'vue : elle ne revient plus');
  // Repassée « En cours » avant d'être vue : elle ne s'annonce plus.
  const r2 = Records.create('Suggestion', { contenu: 'Autre chose', client_email: client.email, statut: 'nouveau' });
  const f2 = Records.update('Suggestion', r2.id, { statut: 'termine' });
  F.apresStatut(r2, f2, jules);
  const e2 = Records.update('Suggestion', r2.id, { statut: 'en_cours' });
  F.apresStatut(f2, e2, jules);
  assert.equal(F.nonVuesDe(client).length, 0);
  // Sa propre remarque marquée faite par lui-même : rien.
  const r3 = Records.create('Suggestion', { contenu: 'Ma note', client_email: jules.email, statut: 'nouveau' });
  F.apresStatut(r3, Records.update('Suggestion', r3.id, { statut: 'termine' }), jules);
  assert.equal(F.nonVuesDe(jules).length, 0);
});
