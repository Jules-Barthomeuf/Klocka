// Les discussions de l'extension : le chat gardé après chaque échange, réuni d'un envoi à l'autre (le chat local n'en
// garde que 60), sans ce qui ne se lit pas ; la liste du Suivi et la lecture d'une discussion.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-discussions-'));
const D = await import('./extension-discussions.js');

const maxime = { email: 'Maxime.B@klocka.immo' };
const le = (min) => Date.parse('2026-12-01T09:00:00Z') + min * 60000;

test('le chat se garde, se complète et se lit ; la liste du Suivi le résume', () => {
  assert.equal(D.garder(null, { cle: 'ext-abcd' }).ok, false);
  assert.equal(D.garder(maxime, { cle: 'x', messages: [] }).ok, false, 'clé trop courte');
  assert.equal(D.garder(maxime, { cle: 'ext-vide', messages: [{ id: 'a1', de: 'assistant', texte: 'Bonjour' }] }).ok, false, 'rien demandé, rien à garder');
  const premier = [
    { id: 'm1', de: 'moi', texte: 'Résume le dossier de la Comtesse du Barry à Jules', le: le(0) },
    { id: 'm2', de: 'assistant', texte: '', brouillon: { texte: 'Bonjour Jules, …', pose: true, site: 'gmail', a: 'jules@klocka.immo', objet: 'Comtesse du Barry' }, le: le(1), etapes: ['Je lis'] },
  ];
  const r = D.garder(maxime, { cle: 'ext-abcd', mode: 'message', canal: 'gmail', titre: 'Re: Comtesse du Barry', messages: premier }, { maintenant: new Date(le(1)) });
  assert.equal(r.ok, true);
  // Le chat local a perdu m1 (plus de 60 messages) : la discussion gardée le garde.
  D.garder(maxime, { cle: 'ext-abcd', mode: 'message', canal: 'gmail', messages: [
    { ...premier[1], note: 4.5 },
    { id: 'm3', de: 'moi', texte: 'Plus court', le: le(2) },
    { id: 'm4', de: 'assistant', texte: 'Klocka ne répond pas.', erreur: true, le: le(3) },
  ] }, { maintenant: new Date(le(3)) });
  const liste = D.lister({ jours: 7, maintenant: new Date(le(10)), nomDe: (e) => (e === 'maxime.b@klocka.immo' ? 'Maxime B.' : null) });
  assert.equal(liste.length, 1);
  assert.deepEqual(
    { par: liste[0].par, par_nom: liste[0].par_nom, nb: liste[0].nb, premiere: liste[0].premiere, moyenne: liste[0].moyenne, brouillons: liste[0].brouillons, erreurs: liste[0].erreurs, titre: liste[0].titre },
    { par: 'maxime.b@klocka.immo', par_nom: 'Maxime B.', nb: 2, premiere: 'Résume le dossier de la Comtesse du Barry à Jules', moyenne: 4.5, brouillons: 1, erreurs: 1, titre: 'Re: Comtesse du Barry' },
  );
  const d = D.lire(liste[0].id);
  assert.deepEqual(d.messages.map((m) => m.id), ['m1', 'm2', 'm3', 'm4']);
  assert.equal(d.messages[1].brouillon.a, 'jules@klocka.immo');
  assert.equal(d.messages[1].etapes, undefined, 'les étapes de travail ne se gardent pas');
  assert.equal(D.lister({ jours: 1, maintenant: new Date(le(60 * 24 * 3)) }).length, 0, 'hors de la période');
  assert.equal(D.lire('inconnue'), null);
});

test('un message réduit à ce qui se lit ; un ancien pouce vaut sa note', () => {
  assert.equal(D.messagePropre({ id: 'z', de: 'assistant' }), null, 'vide');
  assert.equal(D.messagePropre({ de: 'moi', texte: 'sans id' }), null);
  assert.equal(D.messagePropre({ id: 'p', de: 'assistant', texte: 'Ok', avis: 'bon' }).note, 5);
  assert.equal(D.messagePropre({ id: 'p', de: 'assistant', texte: 'Ok', note: 3.3 }).note, null);
  assert.deepEqual(D.reunir([{ id: 'a', le: '2' }], [{ id: 'b', le: '1' }, { id: 'a', le: '2', note: 4 }]).map((m) => [m.id, m.note ?? null]), [['b', null], ['a', 4]]);
});

test('l\'historique de l\'extension : chacun ne voit et n\'ouvre que ses conversations', () => {
  const nora = { email: 'nora.l@klocka.immo' };
  const maintenant = new Date();
  const a = D.garder(nora, { cle: 'ext-nora-1', messages: [{ id: 'n1', de: 'moi', texte: 'Où en est le dossier Krys ?', le: Date.now() }] }, { maintenant });
  const b = D.garder(maxime, { cle: 'ext-maxime-9', messages: [{ id: 'x1', de: 'moi', texte: 'Fais le projet', le: Date.now() }] }, { maintenant });
  const siennes = D.mesDiscussions(nora, { maintenant });
  assert.deepEqual(siennes.map((d) => d.premiere), ['Où en est le dossier Krys ?']);
  assert.equal(D.maDiscussion(a.id, nora).messages[0].texte, 'Où en est le dossier Krys ?');
  assert.equal(D.maDiscussion(b.id, nora), null, 'pas celle d\'un autre');
  assert.deepEqual(D.mesDiscussions(null), []);
});

test('reprendre une conversation : sa clé et sa conversation de l\'Assistant reviennent, la suite s\'y ajoute', () => {
  const ines = { email: 'ines.r@klocka.immo' };
  const a = D.garder(ines, { cle: 'ext-ines-1', conversation_id: 'conv-42', messages: [{ id: 'i1', de: 'moi', texte: 'Le bail de Suez ?', le: 1 }] });
  const d = D.maDiscussion(a.id, ines);
  assert.equal(d.cle, 'ext-ines-1');
  assert.equal(d.conversation_id, 'conv-42');
  const b = D.garder(ines, { cle: d.cle, messages: [{ id: 'i1', de: 'moi', texte: 'Le bail de Suez ?', le: 1 }, { id: 'i2', de: 'moi', texte: 'Et la suite ?', le: 2 }] });
  assert.equal(b.id, a.id, 'la même discussion');
  assert.equal(D.maDiscussion(a.id, ines).conversation_id, 'conv-42', 'gardée sans être renvoyée');
  assert.equal(D.maDiscussion(a.id, ines).messages.length, 2);
});
