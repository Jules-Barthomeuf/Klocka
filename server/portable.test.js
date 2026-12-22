// Le numéro envoyé sur le portable : la signature VAPID, les portables d'une personne, l'envoi et l'appel qui attend.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-portable-'));
const P = await import('./portable.js');

const jules = { email: 'Jules.B@klocka.immo' };
const nora = { email: 'nora.l@klocka.immo' };

test('la paire de clés : créée une fois, et le jeton se vérifie avec la clé publique', () => {
  const a = P.cles(); const b = P.cles();
  assert.equal(a.publique, b.publique);
  const jeton = P.jetonVapid('https://web.push.apple.com/abc', { jwk: a.jwk });
  const [tete, corps, sig] = jeton.split('.');
  assert.equal(JSON.parse(Buffer.from(corps, 'base64url')).aud, 'https://web.push.apple.com');
  const brute = Buffer.from(a.publique, 'base64url');
  const pub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: brute.subarray(1, 33).toString('base64url'), y: brute.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${tete}.${corps}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});

test('un portable se relie à son compte ; le numéro part vers lui seul, et il le retrouve une fois', async () => {
  assert.equal(P.abonner(jules, { endpoint: 'http://pas-https' }).ok, false);
  assert.equal(P.abonner(jules, { endpoint: 'https://fcm.googleapis.com/fcm/send/1' }).portables, 1);
  assert.equal(P.abonner(jules, { endpoint: 'https://fcm.googleapis.com/fcm/send/1' }).portables, 1, 'le même portable une fois');
  P.abonner(nora, { endpoint: 'https://web.push.apple.com/nora' });
  const appels = [];
  const envoyer = async (url, o) => { appels.push([url, o.headers.Authorization.startsWith('vapid t=')]); return { ok: true, status: 201 }; };
  assert.equal(P.appelEnAttente(jules), null);
  const r = await P.envoyerAuPortable(jules, { telephone: '06 39 98 77 66', qui: 'Zoé Martel' }, { envoyer });
  assert.deepEqual([r.envoye, appels], [1, [['https://fcm.googleapis.com/fcm/send/1', true]]]);
  assert.deepEqual(P.appelEnAttente(jules), { telephone: '0639987766', affiche: '06 39 98 77 66', qui: 'Zoé Martel' });
  assert.equal(P.appelEnAttente(nora), null, 'pas celui d\'un autre');
  assert.equal((await P.envoyerAuPortable(jules, { telephone: 'abc' }, { envoyer })).ok, false);
  assert.equal((await P.envoyerAuPortable({ email: 'x@y.fr' }, { telephone: '0102030405' }, { envoyer })).envoye, 0, 'sans portable, rien ne part');
});

test('un portable que le service ne connaît plus (410) est oublié', async () => {
  const u = { email: 'paul@klocka.immo' };
  P.abonner(u, { endpoint: 'https://fcm.googleapis.com/fcm/send/vieux' });
  const r = await P.envoyerAuPortable(u, { telephone: '+33 1 40 00 00 00' }, { envoyer: async () => ({ ok: false, status: 410 }) });
  assert.equal(r.envoye, 0);
  assert.equal(P.portablesDe(u).length, 0);
  assert.equal(P.numeroPropre('+33 (0)1 40 00 00 00'), '+33140000000');
});

test('les coordonnées par SMS : la phrase entendue, la carte de contact, le SMS déjà écrit, la notification', async () => {
  for (const t of ['Envoyez-moi vos coordonnées par SMS', 'je vous envoie le bien ce soir', 'vous pouvez me laisser votre numéro ?', 'donnez-moi votre mail']) assert.ok(P.demandeCoordonnees(t), t);
  for (const t of ['je vous rappelle demain', 'le bien est loué 24 000 €']) assert.equal(P.demandeCoordonnees(t), false, t);
  const u = { email: 'zoe@klocka.immo', full_name: 'Zoé Martel' };
  const { carte } = P.poserCarte(u, { fonction: 'Analyste', telephone: '06 11 22 33 44' });
  assert.equal(carte.nom, 'Zoé Martel');
  assert.match(carte.slug, /^[\w-]{12}$/);
  assert.match(P.texteSms(carte, 'Léa Martin'), /^Bonjour Léa, comme convenu, voici mes coordonnées : Zoé Martel, Analyste, Klocka\. 06 11 22 33 44 · zoe@klocka\.immo\. Ma carte de contact : https:\/\/.+\/api\/carte\/[\w-]+\.vcf$/);
  const v = P.vcard(P.carteParSlug(carte.slug));
  assert.match(v, /BEGIN:VCARD/); assert.match(v, /FN:Zoé Martel/); assert.match(v, /TEL;TYPE=CELL:0611223344/); assert.match(v, /TITLE:Analyste/);
  P.abonner(u, { endpoint: 'https://fcm.googleapis.com/fcm/send/zoe' });
  const r = await P.smsAuPortable(u, { telephone: '07 85 27 19 24', qui: 'Léa Martin' }, { envoyer: async () => ({ ok: true, status: 201 }) });
  assert.equal(r.envoye, 1);
  const a = P.appelEnAttente(u);
  assert.deepEqual([a.sms, a.telephone, a.qui], [true, '0785271924', 'Léa Martin']);
  assert.match(a.texte, /^Bonjour Léa/);
  const essai = await P.smsAuPortable(u, { essai: true }, { envoyer: async () => ({ ok: true, status: 201 }) });
  assert.equal(essai.envoye, 1);
  assert.deepEqual([P.appelEnAttente(u).qui, P.appelEnAttente(u).telephone], ["Agent d'essai", '0611223344'], 'l\'essai s\'adresse à son propre numéro');
});

test("11 déc. : la ligne « SMS » des actions d'après-appel arrive sur le portable avec son texte relu", async () => {
  const u = { email: 'sms-apres-appel@klocka.immo', full_name: 'Yann Roux' };
  P.abonner(u, { endpoint: 'https://fcm.googleapis.com/fcm/send/yann' });
  const r = await P.smsAuPortable(u, { telephone: '06 12 34 56 78', qui: 'Marc Petit', texte: 'Bonjour Marc, texte relu.' }, { envoyer: async () => ({ ok: true, status: 201 }) });
  assert.equal(r.envoye, 1);
  const a = P.appelEnAttente(u);
  assert.deepEqual([a.sms, a.telephone, a.texte, a.titre], [true, '0612345678', 'Bonjour Marc, texte relu.', 'SMS à Marc Petit']);
});

test("11 déc. : la carte en lien, avec son image de partage (1200 × 630) et le contact à ajouter", () => {
  const { carte } = P.poserCarte({ email: 'jules.b@klocka.immo', full_name: 'Jules Barthomeuf' }, {});
  assert.match(P.lienDeCarte(carte), /\/c\/[\w-]{12}$/);
  assert.equal(P.imageDeCarte(carte), '/cartes/jules.png', "l'image de la personne");
  assert.equal(P.imageDeCarte({ par: 'personne@klocka.immo' }), '/og-klocka.png', 'sinon celle de Klocka');
  const page = P.pageCarte(carte);
  assert.match(page, /<meta property="og:image" content="https:\/\/[^"]+\/cartes\/jules\.png">/);
  assert.match(page, /og:image:width" content="1200"/);
  assert.match(page, new RegExp(`/api/carte/${carte.slug}\\.vcf`));
});

test("11 déc. : un client se connecte, l'équipe reçoit la nouvelle sur ses portables (pas un client abonné)", async () => {
  const { Records } = await import('./db.js');
  Records.create('User', { email: 'paul.equipe@klocka.immo', role: 'admin' });
  Records.create('User', { email: 'client.abonne@gmail.com', role: 'user' });
  P.abonner({ email: 'paul.equipe@klocka.immo' }, { endpoint: 'https://fcm.googleapis.com/fcm/send/paul' });
  P.abonner({ email: 'client.abonne@gmail.com' }, { endpoint: 'https://fcm.googleapis.com/fcm/send/client' });
  const vers = [];
  const r = await P.notifierEquipe({ titre: 'Marie Client est sur Klocka', corps: 'Un client vient de se connecter', url: '/SuiviSimulateur' }, { envoyer: async (url) => { vers.push(url); return { ok: true, status: 201 }; } });
  assert.ok(vers.includes('https://fcm.googleapis.com/fcm/send/paul'));
  assert.ok(!vers.includes('https://fcm.googleapis.com/fcm/send/client'), 'jamais vers un client');
  assert.ok(r.envoye >= 1);
  assert.deepEqual(P.appelEnAttente({ email: 'paul.equipe@klocka.immo' }), { notif: true, titre: 'Marie Client est sur Klocka', corps: 'Un client vient de se connecter', url: '/SuiviSimulateur' });
});

test("22 déc. : Klock sur « Appeler » et « On t'appelle ? » pour l'équipe, jamais pour un mandataire", async () => {
  const envoyer = async () => ({ ok: true, status: 201 });
  const admin = { email: 'klock-equipe@klocka.immo', role: 'admin' };
  const mandataire = { email: 'klock-mandataire@kpartners.immo', role: 'mandataire' };
  for (const u of [admin, mandataire]) P.abonner(u, { endpoint: `https://fcm.googleapis.com/fcm/send/${u.role}` });
  await P.envoyerAuPortable(admin, { telephone: '06 12 34 56 78', qui: 'Marc Petit' }, { envoyer });
  assert.equal(P.appelEnAttente(admin).klock, true, 'Appeler : Klock');
  await P.envoyerAuPortable(mandataire, { telephone: '06 12 34 56 78', qui: 'Marc Petit' }, { envoyer });
  assert.equal(P.appelEnAttente(mandataire).klock, undefined, 'un mandataire garde l\'étoile');
  await P.notifierPersonne(admin.email, { titre: "On t'appelle ? Touche ici", url: '/Enregistrer?go=1', tag: 'klocka-enregistrer', garder: true }, { envoyer });
  assert.equal(P.appelEnAttente(admin).klock, true, "On t'appelle ? : Klock");
  await P.notifierPersonne(admin.email, { titre: 'Marie Client est sur Klocka' }, { envoyer });
  assert.equal(P.appelEnAttente(admin).klock, undefined, 'une autre nouvelle garde l\'étoile');
});
