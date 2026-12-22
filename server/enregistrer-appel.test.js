// Enregistrer un appel depuis le portable : les heures de bureau, la télécommande (portable → ordinateur) et la
// notification du début des heures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-enregistrer-appel-'));
const E = await import('./enregistrer-appel.js');
const P = await import('./portable.js');

const maxime = { email: 'Maxime.P@klocka.immo' };
// Lundi 21 déc. 2026, 10 h à Paris (9 h UTC) ; samedi 26 déc., 10 h ; lundi 21, 18 h.
const LUNDI_10H = new Date('2026-12-21T09:00:00Z');
const SAMEDI_10H = new Date('2026-12-26T09:00:00Z');
const LUNDI_18H = new Date('2026-12-21T17:00:00Z');

test('les heures : propres, et dedans ou dehors selon le jour et l\'heure à Paris', () => {
  assert.equal(E.heurePropre('9h'), '09:00');
  assert.equal(E.heurePropre('17:30'), '17:30');
  assert.equal(E.heurePropre('25:00'), null);
  const r = E.reglagePropre({ actif: true, jours: [1, 2, 3, 4, 5, 9], debut: '9', fin: '17h' });
  assert.deepEqual(r, { actif: true, jours: [1, 2, 3, 4, 5], debut: '09:00', fin: '17:00' });
  assert.equal(E.dansLesHeures(r, LUNDI_10H), true);
  assert.equal(E.dansLesHeures(r, SAMEDI_10H), false);
  assert.equal(E.dansLesHeures(r, LUNDI_18H), false);
  assert.equal(E.dansLesHeures({ ...r, actif: false }, LUNDI_10H), false);
  // Une fin avant le début est remise d'aplomb.
  assert.ok(E.reglagePropre({ debut: '18:00', fin: '08:00' }).fin > '18:00');
});

test('les heures se gardent par personne', () => {
  const r = E.poserHeures(maxime, { actif: true, jours: [1, 3], debut: '08:30', fin: '12:00' });
  assert.equal(r.ok, true);
  assert.deepEqual(E.lireHeures({ email: 'maxime.p@klocka.immo' }), { actif: true, jours: [1, 3], debut: '08:30', fin: '12:00' });
  assert.equal(E.lireHeures({ email: 'personne@klocka.immo' }).actif, false);
});

test('la télécommande : Enregistrer part vers l\'onglet qui attend, Terminer revient au même onglet', async () => {
  E._remettre();
  const u = { email: 'nora.l@klocka.immo' };
  // Deux onglets ouverts ; le premier prend l'ordre.
  const a = E.attendreOrdre(u, 'onglet-a', { delai: 500 });
  const b = E.attendreOrdre(u, 'onglet-b', { delai: 500 });
  assert.equal(E.etatTelecommande(u).ordi_present, true);
  assert.equal(E.demanderDemarrage(u).etat, 'demande');
  const ordreA = await a;
  assert.deepEqual([ordreA.type, ordreA.pour], ['demarrer', null]);
  E.rapportOrdinateur(u, { onglet: 'onglet-a', etat: 'en_cours' });
  assert.equal(E.etatTelecommande(u).etat, 'en_cours');
  // Terminer : l'onglet b ne le reçoit pas, il attend jusqu'au bout.
  assert.equal(E.demanderFin(u).etat, 'fin_demandee');
  assert.equal(await b, null);
  const fin = await E.attendreOrdre(u, 'onglet-a', { delai: 500 });
  assert.equal(fin.type, 'terminer');
  E.rapportOrdinateur(u, { onglet: 'onglet-a', etat: 'fini' });
  const e = E.etatTelecommande(u);
  assert.equal(e.etat, 'repos');
  assert.equal(e.message, 'envoye');
});

test('la télécommande : un ordre donné avant que l\'ordinateur écoute l\'attend ; annuler avant le départ', async () => {
  E._remettre();
  const u = { email: 'coralie.g@klocka.immo' };
  E.demanderDemarrage(u);
  const o = await E.attendreOrdre(u, 'x', { delai: 500 });
  assert.equal(o.type, 'demarrer');
  // Un onglet fermé avec l'ordre en main le rend au suivant.
  E.rendreOrdre(u, o);
  assert.equal((await E.attendreOrdre(u, 'y', { delai: 500 })).type, 'demarrer');
  E._remettre();
  E.demanderDemarrage(u);
  assert.equal(E.demanderFin(u).etat, 'repos');
  assert.equal(await E.attendreOrdre(u, 'z', { delai: 100 }), null);
});

test('la télécommande : l\'onglet qui attend qu\'on le regarde le dit au portable ; une demande périmée ne bloque pas', async () => {
  E._remettre();
  const u = { email: 'essai.attente@klocka.immo' };
  const a = E.attendreOrdre(u, 'onglet-a', { delai: 500 });
  E.demanderDemarrage(u);
  await a;
  E.rapportOrdinateur(u, { onglet: 'onglet-a', etat: 'attente', message: 'Clique sur l\'onglet Klocka.' });
  let e = E.etatTelecommande(u);
  assert.equal(e.etat, 'demande');
  assert.equal(e.message, 'Clique sur l\'onglet Klocka.');
  E.rapportOrdinateur(u, { onglet: 'onglet-a', etat: 'en_cours' });
  e = E.etatTelecommande(u);
  assert.deepEqual([e.etat, e.message], ['en_cours', null]);
  // Une demande vieille de trois minutes, jamais prise : un nouveau tap repart.
  E._remettre();
  E.demanderDemarrage(u);
  const vieux = Date.now;
  Date.now = () => vieux() + 180_000;
  try {
    assert.equal(E.demanderDemarrage(u).etat, 'demande');
    assert.equal((await E.attendreOrdre(u, 'onglet-b', { delai: 200 }))?.type, 'demarrer');
  } finally { Date.now = vieux; }
});

test('la notification du début des heures : une fois par jour, seulement dans les heures, et qui reste affichée', async () => {
  E._remettre();
  const u = { email: 'paul.test@klocka.immo' };
  P.abonner(u, { endpoint: 'https://web.push.apple.com/paul' });
  E.poserHeures(u, { actif: true, jours: [1, 2, 3, 4, 5], debut: '09:00', fin: '17:00' });
  const envois = [];
  const envoyer = async (url) => { envois.push(url); return { ok: true, status: 201, text: async () => '' }; };
  assert.equal(await E.tour({ maintenant: SAMEDI_10H, envoyer }), 0);
  assert.equal(await E.tour({ maintenant: LUNDI_10H, envoyer }) >= 1, true);
  const n = envois.length;
  await E.tour({ maintenant: LUNDI_10H, envoyer });
  assert.equal(envois.length, n, 'pas deux fois le même jour');
  const attente = P.appelEnAttente(u);
  assert.equal(attente.url, '/Enregistrer?go=1', 'un seul tap : l\'enregistrement part avec lui');
  assert.equal(attente.tag, 'klocka-enregistrer');
  assert.equal(attente.garder, true);
});

test("22 déc. : la notification change de forme pendant l'appel, puis revient", () => {
  assert.equal(E.NOTIF_EN_APPEL.tag, 'klocka-enregistrer', 'la même : elle remplace « On t\'appelle ? »');
  assert.equal(E.NOTIF_EN_APPEL.url, '/Enregistrer?fin=1');
  assert.equal(E.NOTIF_EN_APPEL.garder, true);
  const heures = { actif: true, jours: [1, 2, 3, 4, 5], debut: '09:00', fin: '17:00' };
  const mardi10h = new Date('2026-12-22T09:00:00Z'); // 10 h à Paris
  const mardi18h = new Date('2026-12-22T17:00:00Z'); // 18 h à Paris
  assert.match(E.notifApresAppel(heures, mardi10h).titre, /On t'appelle/);
  assert.equal(E.notifApresAppel(heures, mardi18h), E.NOTIF_FINIE, 'hors des heures : « Terminer » ne reste pas');
  assert.equal(E.notifApresAppel(heures, mardi18h).garder, false);
  assert.equal(E.notifApresAppel(null, mardi10h), E.NOTIF_FINIE);
});
