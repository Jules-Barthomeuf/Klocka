import test from 'node:test';
import assert from 'node:assert/strict';
import { VOIX_DEPART, direVoix, enPhrases, reglagesVoixPropres, texteALire, voixFrancaises, voixRetenue } from '../src/lib/voix-haute.js';
import { taillePropre } from '../src/lib/taille-klock.js';

test('la réponse se lit sans mise en forme, adresse ni pictogramme', () => {
  const t = texteALire("**Loyer** : 1,2 M€ ✅\n- voir https://exemple.fr/page\n- surface 80 m²");
  assert.ok(!/[*✅]|https?:/.test(t));
  assert.match(t, /1,2 millions d'euros/);
  assert.equal(texteALire('Voir le [dossier](https://x.fr)'), 'Voir le dossier');
  assert.match(t, /80 mètres carrés/);
});

test('une longue réponse part en phrases courtes, sans perdre un mot', () => {
  const long = `Bonjour. ${'mot '.repeat(150).trim()}. Fin !`;
  const p = enPhrases(long);
  assert.ok(p.every((x) => x.length <= 220));
  assert.equal(p.join(' '), long);
  assert.deepEqual(enPhrases(''), []);
});

const VOIX = [
  { name: 'Amélie', lang: 'fr-CA', voiceURI: 'amelie', localService: true },
  { name: 'Eddy (Français (France))', lang: 'fr-FR', voiceURI: 'eddy', localService: true },
  { name: 'Samantha', lang: 'en-US', voiceURI: 'sam', localService: true },
  { name: 'Google français', lang: 'fr-FR', voiceURI: 'google', localService: false },
  { name: 'Audrey (Premium)', lang: 'fr-FR', voiceURI: 'audrey', localService: true },
];

test('les voix françaises seules, celles de France et les plus soignées en tête', () => {
  assert.deepEqual(voixFrancaises(VOIX).map((v) => v.voiceURI), ['audrey', 'eddy', 'google', 'amelie']);
  assert.deepEqual(voixFrancaises(undefined), []);
});

test('la voix choisie parle ; absente de la machine, la première de France prend sa place', () => {
  assert.equal(voixRetenue(VOIX, 'amelie').voiceURI, 'amelie');
  assert.equal(voixRetenue(VOIX, 'partie').voiceURI, 'eddy');
  assert.equal(voixRetenue([], 'amelie'), null);
});

test('le nom d’une voix se dit sans sa langue', () => {
  assert.deepEqual(direVoix(VOIX[1]), { nom: 'Eddy', detail: '' });
  assert.deepEqual(direVoix(VOIX[4]), { nom: 'Audrey', detail: 'Voix soignée' });
  assert.equal(direVoix(VOIX[0]).detail, 'Accent canadien');
  assert.equal(direVoix(VOIX[3]).detail, 'Texte envoyé au service du navigateur');
  assert.equal(direVoix({ name: 'Microsoft Denise Online (Natural) - French (France)', lang: 'fr-FR' }).nom, 'Denise');
});

test('des réglages abîmés reviennent dans leurs bornes', () => {
  assert.deepEqual(reglagesVoixPropres(null), VOIX_DEPART);
  assert.deepEqual(reglagesVoixPropres({ voix: 3, vitesse: 9, hauteur: 0 }), { voix: '', vitesse: 1.6, hauteur: 0.5 });
  assert.equal(taillePropre(null), 96);
  assert.equal(taillePropre('900'), 200);
  assert.equal(taillePropre('120'), 120);
});

test('Callirrhoe reçoit la réponse en morceaux de 600 caractères au plus, sans perdre un mot', async () => {
  const { enMorceaux } = await import('../src/lib/voix-haute.js');
  const phrases = enPhrases(`Bonjour. ${'Une phrase de taille moyenne pour Klock. '.repeat(40)}Fin.`);
  const m = enMorceaux(phrases);
  assert.ok(m.length > 1 && m.every((x) => x.length <= 600));
  assert.equal(m.join(' '), phrases.join(' '));
  assert.deepEqual(enMorceaux([]), []);
});
