// Le dossier du fil (29 nov. 2026) : le client en face et le bien dont il parle, reconnus avant le modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { adressesDuFil, biensDuFil, clientEnFace, lignesDuDossier, MAX_BIENS } from './extension-dossier.js';
import { cadreExtension } from './ak/extension.js';

test('dossier du fil : les adresses du fil, sans celles de l\'équipe', () => {
  const fil = 'De : Christophe <c.lepas@gmail.com>, 29 nov.\nBonjour\n\n---\n\nDe : Paul <paul.dz@klocka.immo>\nOk\n\n---\n\nDe : Christophe <C.Lepas@gmail.com>\nMerci';
  assert.deepEqual(adressesDuFil(fil), ['c.lepas@gmail.com']);
  assert.deepEqual(adressesDuFil(''), []);
});

test('dossier du fil : la personne en face est celle que le titre nomme, sinon la seule repérée', () => {
  const christophe = { cle: 'twenty:clients:1', nom: 'Christophe LEPAS' };
  const kilian = { cle: 'twenty:clients:2', nom: 'Kilian ZANCHI' };
  assert.equal(clientEnFace([kilian, christophe], { titre: 'Christophe Lepas', participants: [] }), christophe);
  // Le nom de famille seul, dans le titre WhatsApp (« Lepas Christophe 🏠 » ou « M. Lepas »).
  assert.equal(clientEnFace([kilian, christophe], { titre: 'M. Lepas' }), christophe);
  assert.equal(clientEnFace([kilian], { titre: 'Groupe Team Klocka' }), kilian);
  // Deux clients nommés dans le fil, aucun en face : on ne choisit pas.
  assert.equal(clientEnFace([kilian, christophe], { titre: 'Notaire Thoraval' }), null);
  assert.equal(clientEnFace([], { titre: 'X' }), null);
});

test('dossier du fil : le bien nommé passe devant ; sinon ceux du client, le plus avancé d\'abord', () => {
  const a = { cle: 'deal:a', nom: 'MACSF', position: 'abandon' };
  const b = { cle: 'deal:b', nom: 'Devred', position: 'presente' };
  const c = { cle: 'deal:c', nom: 'Basic-Fit', position: 'offre' };
  assert.deepEqual(biensDuFil({ nommes: [b], duClient: [a, c] }), { biens: [b], pistes: [a, c], devines: false });
  assert.deepEqual(biensDuFil({ duClient: [b] }), { biens: [b], pistes: [], devines: false });
  const r = biensDuFil({ duClient: [a, b, c] });
  assert.deepEqual(r.biens.map((x) => x.nom), ['Basic-Fit', 'Devred']);
  assert.deepEqual(r.pistes.map((x) => x.nom), ['MACSF']);
  assert.equal(r.devines, true);
  assert.equal(biensDuFil({ nommes: [a, b, c] }).biens.length, MAX_BIENS);
  assert.deepEqual(biensDuFil({}), { biens: [], pistes: [], devines: false });
});

test('dossier du fil : la consigne dit le client, le bien et son analyse, et ce qui ne va pas au client', () => {
  assert.deepEqual(lignesDuDossier(null), []);
  const dossier = { client: { nom: 'Christophe LEPAS', texte: 'Sa recherche : Bretagne' }, biens: [{ nom: 'MACSF', position: 'offre faite', texte: 'NOTRE ANALYSE DES PIÈCES :\n- Taxe foncière : refacturée (Bail, p. 7)' }], pistes: [{ nom: 'Devred' }] };
  const t = lignesDuDossier(dossier).join('\n');
  assert.match(t, /La personne en face : Christophe LEPAS/);
  assert.match(t, /LE BIEN DONT IL EST QUESTION : « MACSF » \(pour ce client : offre faite\)/);
  assert.match(t, /Taxe foncière : refacturée/);
  assert.match(t, /« Devred »/);
  assert.match(t, /ne va pas au client/);
  assert.match(t, /tu ne l'inventes pas/);
  // Dans la consigne de l'extension, avant le fil.
  const cadre = cadreExtension({ canal: 'whatsapp', titre: 'Christophe Lepas', fil: '[10:12] Christophe Lepas: le bail ?', dossier });
  assert.ok(cadre.indexOf('LE BIEN DONT IL EST QUESTION') < cadre.indexOf('LA CONVERSATION OUVERTE'));
  // Sans dossier, la consigne d'avant.
  assert.doesNotMatch(cadreExtension({ canal: 'whatsapp', fil: 'x' }), /CE QUE KLOCKA SAIT DE CE FIL/);
});

test('dossier du fil : « le local de Lorient » est le bien du client à Lorient, pas les autres dossiers de Lorient', () => {
  const macsf = { cle: 'deal:m', nom: 'MACSF', mots: '5 Place de la Libération, 56100 Lorient MACSF', position: 'offre' };
  const devred = { cle: 'deal:d', nom: 'Devred', mots: '3 Av. de la Gare, Firminy Devred' };
  const roadside = { cle: 'deal:r', nom: 'Roadside - Lorient' };
  const fil = "Sur le local de Lorient, le bail court jusqu'à quand ?";
  assert.deepEqual(biensDuFil({ nommes: [roadside], duClient: [macsf, devred], fil }).biens, [macsf]);
  // Un mot creux (« local », « gare ») ne suffit pas ; un numéro non plus.
  assert.equal(biensDuFil({ duClient: [macsf, devred], fil: 'le local près de la gare, au 3' }).devines, true);
  // Sans client, le repérage par la plateforme fait foi.
  assert.deepEqual(biensDuFil({ nommes: [roadside], fil }).biens, [roadside]);
});

test('dossier du fil : la pilule « Répondre » répond aux questions de fait d\'après le dossier', async () => {
  const { consigneReponse } = await import('./fiche-dossier/repondre.js');
  const dossier = { client: { nom: 'Christophe LEPAS', texte: '' }, biens: [{ nom: 'MACSF', texte: '- Taxe foncière : refacturée (Bail, p. 7)' }], pistes: [] };
  const avec = consigneReponse({ canal: 'whatsapp', titre: 'Christophe Lepas', fil: '[10:12] Christophe Lepas: la taxe foncière ?', dossier });
  assert.match(avec, /Taxe foncière : refacturée/);
  assert.match(avec, /question de fait sur ce bien/);
  assert.doesNotMatch(consigneReponse({ canal: 'whatsapp', fil: 'x' }), /question de fait sur ce bien/);
});

test('extension : « Résumer » a sa forme, en trois parties, dans WhatsApp comme dans Gmail', () => {
  for (const canal of ['whatsapp', 'mail']) {
    const c = cadreExtension({ canal, titre: 'Paul', fil: '[10:12] Paul Dz: on fait le point ?' });
    assert.match(c, /« En bref : »/);
    assert.match(c, /« Décidé : »/);
    assert.match(c, /« En suspens : »/);
  }
});

test('extension : un mail s\'écrit dans Gmail (nouveau message pour un autre destinataire), jamais dans le chat de la plateforme', async () => {
  const N = await import('./ak/extension.js');
  for (const nom of ['mail', 'mail_agent', 'mail_libre', 'preparer_mail', 'envoyer_mail']) assert.ok(N.OUTILS_MAIL_PLATEFORME.has(nom), nom);
  const poser = N.OUTILS_NAVIGATEUR.find((o) => o.name === 'poser_brouillon');
  assert.deepEqual(Object.keys(poser.input_schema.properties), ['texte', 'nouveau', 'a', 'objet', 'canal', 'pour']);
  const c = cadreExtension({ canal: 'mail', titre: 'Facture Qonto', fil: 'De : Qonto\nVotre facture.' });
  assert.match(c, /poser_brouillon avec nouveau, a .* et objet/);
  assert.match(c, /ne lui dis jamais d'écrire « envoie »/);
  assert.equal(N.LIBELLES_NAVIGATEUR.poser_brouillon({ nouveau: true, a: 'jean.bozec@sesam.immo' }), "J'ouvre un nouveau message pour jean.bozec@sesam.immo dans Gmail");
  assert.equal(N.LIBELLES_NAVIGATEUR.poser_brouillon({ canal: 'gchat', pour: 'Jules' }), "J'écris le message dans Google Chat, pour Jules");
});
