// La prospection des mandataires : la cible, la page lue (le modèle joué ici), le regroupement toutes sources confondues, le
// classement, puis « Ajouter à la liste » une fois par mandataire.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-mandataires-'));
const M = await import('./prospection-mandataires.js');
const { Records } = await import('./db.js');
const JULES = { email: 'jules.b@klocka.immo', role: 'admin' };

test('la cible : un prix sous le plafond, des murs ou un fonds, ni bureaux ni profession libérale', () => {
  assert.equal(M.dansLaCible({ type: 'murs_loues', prix: 450000 }), true);
  assert.equal(M.dansLaCible({ type: 'murs_loues', prix: 3500000 }), false);
  assert.equal(M.dansLaCible({ type: 'bureaux', prix: 300000 }), false);
  assert.equal(M.dansLaCible({ type: 'murs_libres', prix: null }), false, 'sans prix connu, pas dans la cible');
  assert.equal(M.cleMandataire('Paul DURAND'), M.cleMandataire('durand paul'), 'le même conseiller, dans les deux sens');
  assert.equal(M.cleMandataire('SAFTI'), null, 'un seul mot ne fait pas un mandataire');
});

test('« Analyser la page » : les annonces gardées une fois, celles sans conseiller proposées à ouvrir', async () => {
  const page = { url: 'https://www.leboncoin.fr/recherche?category=33&locations=Nice', titre: 'Locaux commerciaux Nice', texte: 'Murs loués glacier 450 000 € ...', liens: [{ href: 'https://www.leboncoin.fr/ad/bureaux_commerces/2900000001', texte: 'Murs loués glacier' }, { href: 'https://www.leboncoin.fr/ad/bureaux_commerces/2900000002', texte: 'Local libre' }, { href: 'https://www.leboncoin.fr/aide', texte: 'Aide' }] };
  let prompt = null;
  const lire = async (o) => { prompt = o.prompt; return { annonces: [
    { titre: 'Murs loués glacier', lien: 1, ville: 'Nice', type: 'murs_loues', prix: 450000, loyer: 30000, conseiller: 'Paul Durand', reseau: 'iad' },
    { titre: 'Local libre centre', lien: 2, ville: 'Nice', type: 'murs_libres', prix: 300000, conseiller: '', reseau: '' },
    { titre: 'Plateau de bureaux', lien: 0, ville: 'Nice', type: 'bureaux', prix: 900000, conseiller: 'Marc Olivier', reseau: 'SAFTI' },
  ] }; };
  const r = await M.analyserPage(JULES, page, { lire });
  assert.match(prompt, /1\. Murs loués glacier https:\/\/www\.leboncoin\.fr\/ad\/bureaux_commerces\/2900000001/);
  assert.doesNotMatch(prompt, /\/aide/);
  assert.deepEqual([r.annonces, r.dans_la_cible, r.mandataires], [3, 2, 2]);
  assert.deepEqual(r.sans_nom.map((x) => x.lien), ['https://www.leboncoin.fr/ad/bureaux_commerces/2900000002']);
  const encore = await M.analyserPage(JULES, page, { lire });
  assert.equal(encore.annonces, 3);
  assert.equal(Records.list('AnnonceMandataire').length, 3, 'une annonce relue ne se garde pas deux fois');
  const murs = Records.list('AnnonceMandataire').find((a) => a.type === 'murs_loues');
  assert.equal(murs.rendement, 6.7, 'le rendement se calcule du loyer et du prix');
});

test('le classement : le même mandataire vu sur deux sites, les murs loués comptent fort, un client qui cherche là donne un bonus', () => {
  const annonces = [
    { conseiller: 'Paul Durand', reseau: 'iad', site: 'leboncoin.fr', ville: 'Nice', type: 'murs_loues', prix: 450000, rendement: 6.7, titre: 'A' },
    { conseiller: 'DURAND Paul', reseau: 'iad France', site: 'iadfrance.fr', ville: 'Nice', type: 'murs_loues', prix: 600000, rendement: 5.5, titre: 'B' },
    { conseiller: 'Léa Martin', reseau: 'SAFTI', site: 'safti.fr', ville: 'Antibes', type: 'fonds', prix: 200000, titre: 'C' },
    { conseiller: 'Léa Martin', reseau: 'SAFTI', site: 'safti.fr', ville: 'Antibes', type: 'murs_libres', prix: 350000, titre: 'D' },
    { conseiller: 'Marc Olivier', site: 'leboncoin.fr', ville: 'Nice', type: 'bureaux', prix: 900000, titre: 'E' },
  ];
  const l = M.classer(annonces, M.CRITERES_DE_BASE, { clientsDe: (ville) => (ville === 'Nice' ? [{ nom: 'Dupont', raisons: ['cherche : Nice'] }] : []) });
  assert.deepEqual(l.map((m) => [m.nom, m.score, m.dans_la_cible]), [['Paul Durand', 25, 2], ['Léa Martin', 5, 2], ['Marc Olivier', 0, 0]]);
  assert.deepEqual(l[0].sites.sort(), ['iadfrance.fr', 'leboncoin.fr']);
  assert.equal(l[0].client.nom, 'Dupont');
  assert.equal(l[0].exemple.titre, 'A', 'la meilleure annonce : des murs loués au meilleur rendement');
});

test('« Ajouter à la liste » : la liste Mandataires de la Prospection, une fois par mandataire, avec ses annonces dans la cible', async () => {
  const cle = M.cleMandataire('Paul Durand');
  const r = await M.ajouterALaListe(JULES, [cle, M.cleMandataire('Marc Olivier')]);
  assert.equal(r.ok, true);
  assert.equal(r.ajoutes, 2);
  const liste = Records.list('ListeAgences').find((l) => l.source === 'mandataires');
  assert.equal(liste.ville, 'Mandataires');
  const a = Records.filter('AgenceProspect', { liste_id: liste.id }).find((x) => x.mandataire_cle === cle);
  assert.deepEqual([a.nom, a.ville, a.mandataire.reseau, a.mandataire.annonces.length], ['Paul Durand', 'Nice', 'iad', 1]);
  assert.equal((await M.ajouterALaListe(JULES, [cle])).ajoutes, 0, 'pas deux fois');
  const { villeDeLAgence } = await import('./prospection/ville-agence.js');
  assert.equal(villeDeLAgence(a, liste), 'Nice', 'la liste Mandataires n\'est pas une ville');
});
