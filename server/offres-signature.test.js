// Préparer une offre pour Yousign : le bon signataire, la bonne place. Sans réseau ni modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-signature-'));
process.env.ANTHROPIC_API_KEY = '';
const O = await import('./offres.js');
const S = await import('./offres-signature.js');

test('le prénom et le nom : les capitales, sinon le premier mot', () => {
  assert.deepEqual(S.prenomEtNom('Olivier LUCCIONI'), { prenom: 'Olivier', nom: 'LUCCIONI' });
  assert.deepEqual(S.prenomEtNom('Monsieur DE LA TOUR Jean Marc'), { prenom: 'Jean Marc', nom: 'DE LA TOUR' });
  assert.deepEqual(S.prenomEtNom('Claire Fontaine'), { prenom: 'Claire', nom: 'Fontaine' });
  assert.deepEqual(S.prenomEtNom(''), { prenom: '', nom: '' });
});

test('les mails : la fiche doit porter tout le nom, jamais un homonyme partiel', () => {
  const lignes = [
    { nom: 'LUCCIONI Olivier', tableau: 'Clients', colonnes: { a: 'Olivier@Exemple.fr', b: '06 00 00 00 00' } },
    { nom: 'Olivier Martin', colonnes: { a: 'martin@exemple.fr' } },
    { nom: 'Olivier Luccioni', colonnes: { a: 'olivier@exemple.fr, pro@exemple.fr' } },
  ];
  assert.deepEqual(S.mailsPour('Olivier LUCCIONI', lignes).map((x) => x.email), ['olivier@exemple.fr', 'pro@exemple.fr']);
  assert.deepEqual(S.mailsPour('Olivier', lignes), [], 'un prénom seul ne suffit pas');
});

test("la place : « Bon pour accord » à gauche, en morceaux ; celui du vendeur ne compte pas", () => {
  const ligne = [{ t: 'B', x: 45, y: 585 }, { t: 'on pour', x: 50, y: 585 }, { t: ' acc', x: 80, y: 585 }, { t: 'ord', x: 95, y: 585 }, { t: 'Bon pour accord', x: 312, y: 585 }];
  assert.deepEqual(S.placeSignature([[{ t: 'Objet', x: 45, y: 100 }], ligne]), { page: 2, x: 72, y: 599, largeur: 184, hauteur: 80 });
  assert.equal(S.placeSignature([[{ t: 'Bon pour accord', x: 312, y: 585 }]]), null);
});

test("une vraie lettre : le PDF et une place dans la page ; le mail vient du CRM, sinon rien n'est inventé", async () => {
  const l = O.creerLettre({ champs: { acquereur_nom: 'Claire FONTAINE', adresse_bien: '45 rue Sainte-Catherine, 33000 Bordeaux', prix: 760000 } });
  const s = await S.signataireDe(l.id, { lire: async () => [] });
  assert.equal(s.nom, 'FONTAINE');
  assert.deepEqual(s.mails, []);
  const f = await S.lettreASigner(l.id);
  assert.equal(Buffer.from(f.pdf, 'base64').slice(0, 5).toString(), '%PDF-');
  assert.ok(f.place, 'la place est trouvée');
  assert.ok(f.place.x > 0 && f.place.x < f.page.largeur / 2 && f.place.y + 80 <= f.page.hauteur, JSON.stringify(f.place));
  assert.equal(await S.lettreASigner('inconnue'), null);
});

test("dans le chat : la signature s'ouvre à l'écran pour une LOI complète, jamais sans écran ni sans prix", async () => {
  const { executerOutil } = await import('./ak/agent.js');
  const JULES = { email: 'jules.b@klocka.immo', role: 'admin' };
  const ecran = { message: { espace: `app:${JULES.email}`, pilote: true } };
  const l = O.creerLettre({ champs: { acquereur_nom: 'Claire FONTAINE', adresse_bien: '45 rue Sainte-Catherine, 33000 Bordeaux', prix: 760000 }, deal_id: 'D-SIGNE' });
  assert.equal((await executerOutil({ name: 'preparer_signature', input: { deal_id: 'D-SIGNE' } }, JULES, ecran)).signer, l.id);
  assert.equal((await executerOutil({ name: 'preparer_signature', input: { loi_id: l.id } }, JULES, { message: { espace: 'x' } })).ok, false);
  const sansPrix = O.creerLettre({ champs: { acquereur_nom: 'Claire FONTAINE', adresse_bien: '1 rue Neuve' } });
  assert.equal((await executerOutil({ name: 'preparer_signature', input: { loi_id: sansPrix.id } }, JULES, ecran)).ok, false);
});

test("l'extension : les seuls clics permis sur Yousign, et jamais « Suivant » ni un envoi", () => {
  const code = fs.readFileSync(new URL('../extensions/klocka/yousign.js', import.meta.url), 'utf8');
  const clics = code.match(/const CLICS = \{([\s\S]*?)\};/)[1];
  assert.deepEqual([...clics.matchAll(/(\w+): \//g)].map((m) => m[1]), ['nouvelle', 'signataire', 'creer']);
  assert.doesNotMatch(clics, /suivant|envo|activ|lancer/i);
  assert.equal((code.match(/\bel\.click\(\)/g) || []).length, 1, 'un seul endroit clique');
  assert.equal((code.match(/\.click\(\)/g) || []).length, 1);
  assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|requestSubmit|\.submit\(/, "aucun appel direct à Yousign");
});
