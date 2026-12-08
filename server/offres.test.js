// Les offres (LOI) : AK les rédige depuis le chat de l'application, la
// lettre est gardée pour la page Offres, une notification « Relire » y mène,
// et le chat la corrige ensuite. Sans réseau ni modèle.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-offres-'));
process.env.ANTHROPIC_API_KEY = '';
process.env.GEMINI_API_KEY = '';
process.env.MISTRAL_API_KEY = '';
process.env.MONDAY_TOKEN = '';
const { Records } = await import('./db.js');
const O = await import('./offres.js');
const { executerOutil } = await import('./ak/agent.js');

const JULES = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules B' };
const APP = { message: { espace: `app:${JULES.email}`, auteur: { nom: JULES.email } } };
const OFFRE = {
  acquereur_nom: 'Olivier LUCCIONI', acquereur_societe: 'FONCIERE ANGULARIS', acquereur_adresse: 'LOT 12, STILETTO, 20090 AJACCIO',
  vendeur_societe: 'PAX AVENUE', attention_representant: 'Monsieur Jérôme ABECASSIS', attention_adresse: '85 rue de France, 06000 Nice',
  adresse_bien: '1 avenue Mirabeau, 06000 Nice', surface_m2: 40, locataire: 'Cookietelier', fin_bail: '2032-04-30', prix: 200000, apport: 40000,
};
let id;

test('il manque le prix : AK le demande, rien ne se crée', async () => {
  const { prix, ...sansPrix } = OFFRE;
  assert.ok(prix);
  const r = await executerOutil({ name: 'rediger_loi', input: sansPrix }, JULES, APP);
  assert.equal(r.ok, false);
  assert.ok(r.manque.some((m) => /prix/.test(m)));
  assert.equal(Records.list(O.ENTITE).length, 0);
});

test("depuis l'application : la LOI est gardée, et l'écran s'ouvre sur Offres, sans notification ni lien (24 nov. 2026)", async () => {
  const r = await executerOutil({ name: 'rediger_loi', input: OFFRE }, JULES, APP);
  assert.equal(r.ok, true, r.error);
  id = r.loi_id;
  assert.equal(r.nouvelle, true);
  assert.equal(r.lien, undefined);
  assert.match(r.note, /s'ouvre tout seul sur la page Offres/);
  assert.equal(Records.list('Notification').find((x) => x.pour === JULES.email && x.titre === 'Votre LOI est prête'), undefined);
  assert.equal(O.listerLettres()[0].acquereur, 'Olivier LUCCIONI · FONCIERE ANGULARIS');
  const d = await O.lireLettre(id);
  assert.match(d.blocs.find((b) => b.cle === 'offre-liste').texte, /\*\*200[\s\u202f]000 € \(deux cent mille euros\)\*\*/);
  assert.equal(d.parties.attention[1][1], 'Monsieur Jérôme ABECASSIS');
  // Le vendeur n'est que dans la signature : « À l'attention de » ne le reprend pas.
  assert.equal(d.parties.attention[0][1], '');
  assert.ok(d.blocs.find((b) => b.type === 'signatures').droite.includes('PAX AVENUE'));
  // La page d'impression lit la lettre par un jeton du serveur ; un jeton inconnu ne donne rien.
  const { jetonImpression } = await import('./presentation-pdf.js');
  const imp = await O.loiParJeton(jetonImpression(`loi:${id}:kp`));
  assert.equal(imp.lettre.id, id);
  assert.equal(imp.cadre.marque, 'kp');
  assert.equal(await O.loiParJeton('inconnu'), null);
});

test('le chat corrige la lettre ouverte : un champ, puis un paragraphe', async () => {
  const r = await executerOutil({ name: 'rediger_loi', input: { loi_id: id, prix: 190000 } }, JULES, APP);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.loi_id, id);
  assert.equal(Records.list(O.ENTITE).length, 1, 'pas de seconde lettre');
  let d = await O.lireLettre(id);
  assert.match(d.blocs.find((b) => b.cle === 'offre-liste').texte, /cent quatre-vingt-dix mille euros/);
  assert.equal(d.lettre.champs.acquereur_nom, 'Olivier LUCCIONI', 'le reste ne bouge pas');
  await executerOutil({ name: 'rediger_loi', input: { loi_id: id, textes: { substitution: 'Aucune substitution ne sera possible.' } } }, JULES, APP);
  d = await O.lireLettre(id);
  assert.equal(d.blocs.find((b) => b.cle === 'substitution').texte, 'Aucune substitution ne sera possible.');
  // Le paragraphe retouché survit à un changement de champ ; vide, il revient au modèle.
  O.modifierLettre(id, { champs: { apport: 50000 } });
  d = await O.lireLettre(id);
  assert.equal(d.blocs.find((b) => b.cle === 'substitution').texte, 'Aucune substitution ne sera possible.');
  assert.match(d.blocs.find((b) => b.cle === 'financement').texte, /cinquante mille euros/);
  O.modifierLettre(id, { textes: { substitution: '' } });
  d = await O.lireLettre(id);
  assert.match(d.blocs.find((b) => b.cle === 'substitution').texte, /me substituer/);
});

test('la lettre sort en Word et en PDF, retouches comprises', async () => {
  const p = await O.fichierDe(id, 'pdf');
  assert.equal(p.contenu.slice(0, 5).toString(), '%PDF-');
  assert.match(p.nom, /^LOI 1 avenue Mirabeau, 06000 Nice\.pdf$/);
  const w = await O.fichierDe(id, 'docx');
  assert.equal(w.contenu.slice(0, 2).toString(), 'PK');
});

test("le bien vient d'un projet : adresse, surface, locataire, bail, prix", async () => {
  const projet = Records.create('Project', { titre: 'Boulangerie Dieppe', adresse_complete: '12 Grande Rue, 76200 Dieppe', ville_secteur_champ1: 'Dieppe', nom_locataire: 'Au Bon Pain', echeance_bail: '2031-06-30', surface_m2: 85, prix_acquisition: 310000 });
  const r = await executerOutil({ name: 'rediger_loi', input: { projet_id: projet.id, acquereur_nom: 'Claire FONTAINE', vendeur_societe: 'SCI DU PORT', apport: 60000 } }, JULES, APP);
  assert.equal(r.ok, true, r.error);
  const d = await O.lireLettre(r.loi_id);
  assert.equal(d.lettre.champs.adresse_bien, '12 Grande Rue, 76200 Dieppe');
  assert.equal(d.lettre.champs.locataire, 'Au Bon Pain');
  assert.equal(d.lettre.champs.prix, 310000);
  assert.equal(d.lettre.projet_id, projet.id);
  assert.match(d.blocs.find((b) => b.cle === 'offre-liste').texte, /environ 85 m²\.\nLocal actuellement loué à l'enseigne Au Bon Pain/);
  const faux = await executerOutil({ name: 'rediger_loi', input: { projet_id: 'nimporte', acquereur_nom: 'X', vendeur_societe: 'Y', apport: 1, prix: 1 } }, JULES, APP);
  assert.equal(faux.ok, false);
});

test('depuis la page Offres : la lettre s\'ouvre à droite, sans notification', async () => {
  const avant = Records.list('Notification').length;
  const r = await executerOutil({ name: 'rediger_loi', input: { ...OFFRE, adresse_bien: '3 rue Neuve, 06000 Nice' } }, JULES, { message: { ...APP.message, page: 'offres' } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.nouvelle, true);
  assert.equal(Records.list('Notification').length, avant, 'pas de notification');
});

test("le modèle : le classique d'office ; « Changer de modèle » montre les deux versions ; choisi, Word et PDF le suivent", async () => {
  let d = await O.lireLettre(id);
  assert.equal(d.lettre.modele, 'classique');
  assert.equal(d.versions, undefined, 'rien à choisir en arrivant');
  assert.equal(O.modeleDe({}), 'classique', "une lettre d'avant, sans modèle, non plus");
  O.modifierLettre(id, { modele: null });
  d = await O.lireLettre(id);
  assert.equal(d.lettre.modele, null);
  assert.deepEqual(Object.keys(d.versions), ['classique', 'menthe']);
  assert.equal(d.versions.menthe.blocs.find((b) => b.cle === 'h-offre').num, '01');
  assert.equal(d.versions.classique.blocs.find((b) => b.cle === 'h-offre').num, 'I.');
  assert.match(d.versions.menthe.blocs.find((b) => b.cle === 'offre-liste').texte, /\*\*85 m²\*\*|\*\*40 m²\*\*/);
  assert.equal(d.versions.menthe.cadre.adresse_courte, '1 avenue Mirabeau, Nice');
  assert.equal(O.modifierLettre(id, { modele: 'bleu' }).ok, false, 'un modèle inconnu est refusé');
  O.modifierLettre(id, { modele: 'menthe' });
  d = await O.lireLettre(id);
  assert.equal(d.lettre.modele, 'menthe');
  assert.equal(d.versions, undefined, 'choisi : plus de choix à montrer');
  const p = await O.fichierDe(id, 'pdf');
  assert.equal(p.contenu.slice(0, 5).toString(), '%PDF-');
  const w = await O.fichierDe(id, 'docx');
  assert.equal(w.contenu.slice(0, 2).toString(), 'PK');
  O.modifierLettre(id, { modele: null });
  assert.ok((await O.lireLettre(id)).versions, 'changer de modèle rouvre le choix');
});

test("le contexte du chat dit la lettre ouverte et ses paragraphes", async () => {
  const c = await O.contexteLettre(id);
  assert.match(c, new RegExp(`loi_id=${id}`));
  assert.match(c, /substitution : /);
  assert.match(c, /prix=190000/);
});

test("les sources : la fiche du dossier et sa phrase, le chat, le modèle ; une retouche dans la lettre se dit saisie", async () => {
  const deal = Records.create('Deal', {
    deal_id: 'D-SOURCES', source: { nom_fichier: 'fiche Neyret.pdf', url: '/uploads/fiche-neyret.pdf', texte_source: 'Local commercial Lyon 69009. Prix de vente | 360 000 € ttc. Surface | 142 m².' },
    lots: [{ lot: { adresse: { valeur: { rue: '4 rue Masaryk', code_postal: '69009', ville: 'Lyon' }, citation: 'Lyon 69009' }, prix_fai: { valeur: 360000, citation: 'Prix de vente | 360 000 € ttc' }, surface_m2: { valeur: 142, citation: 'Surface | 142 m²' } } }],
  });
  const r = await executerOutil({ name: 'rediger_loi', input: { deal_id: deal.deal_id, acquereur_nom: 'Claire FONTAINE', vendeur_societe: 'SCI MASARYK', apport: 70000 } }, JULES, APP);
  assert.equal(r.ok, true, r.error);
  let s = await O.sourcesDe(r.loi_id);
  const dossier = s.find((x) => x.id === 'dossier');
  assert.equal(dossier.titre, 'fiche Neyret.pdf');
  assert.equal(dossier.document.url, '/uploads/fiche-neyret.pdf');
  assert.equal(dossier.champs.find((c) => c.cle === 'prix').citation, 'Prix de vente | 360 000 € ttc');
  assert.deepEqual(s.find((x) => x.id === 'chat').champs.map((c) => c.cle).sort(), ['acquereur_nom', 'apport', 'vendeur_societe']);
  assert.ok(s.find((x) => x.id === 'modele').champs.some((c) => c.cle === 'taux'));
  // Le prix corrigé au chat quitte le dossier ; la surface retouchée dans la lettre est saisie.
  await executerOutil({ name: 'rediger_loi', input: { loi_id: r.loi_id, prix: 340000 } }, JULES, APP);
  O.modifierLettre(r.loi_id, { champs: { surface_m2: 140 } });
  s = await O.sourcesDe(r.loi_id);
  assert.ok(s.find((x) => x.id === 'chat').champs.some((c) => c.cle === 'prix'));
  assert.deepEqual(s.find((x) => x.id === 'main').champs.map((c) => c.cle), ['surface_m2']);
  assert.deepEqual(s.find((x) => x.id === 'dossier').champs.map((c) => c.cle), ['adresse_bien']);
});

test('la lettre se relie à sa conversation, sans remonter dans la liste', async () => {
  const avant = Records.get(O.ENTITE, id).maj_le;
  assert.equal(O.modifierLettre(id, { conversation_id: 'conv-1' }).ok, true);
  const l = O.listerLettres().find((x) => x.id === id);
  assert.equal(l.conversation_id, 'conv-1');
  assert.equal(l.maj_le, avant);
});

test('la lettre vierge : le modèle à trous, rien de gardé ; le premier geste la crée', async () => {
  const avant = Records.list(O.ENTITE).length;
  const v = await O.lettreVierge();
  assert.equal(v.lettre.id, null);
  assert.equal(v.lettre.modele, 'classique');
  assert.equal(Records.list(O.ENTITE).length, avant, 'rien de gardé');
  const texte = v.blocs.map((b) => b.texte || '').join(' ');
  assert.doesNotMatch(texte, /undefined/);
  assert.match(v.blocs.find((b) => b.cle === 'offre-liste').texte, /\[prix FAI TTC\]/);
  // Les lignes des parties restent, vides, pour se remplir sur place.
  assert.deepEqual(v.parties.acquereur.map(([k]) => k), ['acquereur_nom', 'acquereur_societe', 'acquereur_adresse']);
  const r = await O.creerLettreVierge({ champs: { acquereur_nom: 'Jeanne Martin' }, user: JULES });
  assert.equal(r.ok, true);
  const d = await O.lireLettre(r.lettre.id);
  assert.equal(d.lettre.modele, 'classique');
  assert.equal(d.lettre.cree_par, JULES.email);
  assert.match(d.blocs.find((b) => b.cle === 'offre-1').texte, /Jeanne Martin/);
  assert.match(await O.contexteLettre(r.lettre.id), /partie vierge/);
  assert.equal((await O.fichierDe(r.lettre.id, 'pdf')).contenu.slice(0, 5).toString(), '%PDF-');
});

test("l'étape Offre d'un dossier : la lettre vierge part du dossier et s'y rattache au premier geste", async () => {
  Records.create('Deal', { deal_id: 'D-OFFRE', lots: [] });
  const v = await O.lettreVierge({ deal_id: 'D-OFFRE' });
  assert.equal(v.lettre.id, null);
  assert.equal(v.lettre.deal_id, 'D-OFFRE');
  assert.equal(O.derniereLettreDuDossier('D-OFFRE'), null);
  const r = await O.creerLettreVierge({ champs: { prix: 150000 }, deal_id: 'D-OFFRE', user: JULES });
  assert.equal(r.ok, true);
  assert.equal(O.derniereLettreDuDossier('D-OFFRE').id, r.lettre.id);
  assert.equal(r.lettre.origines.prix, 'main');
  // Le mode Sources de l'Éditeur : d'où vient chaque champ.
  assert.equal(v.sources_champs.prix.nature, 'a_remplir');
  const d = await O.lireLettre(r.lettre.id);
  assert.equal(d.sources_champs.prix.nature, 'main');
  assert.match(d.sources_champs.prix.origine, /150[\s\u202f]000 €/);
  assert.equal(d.sources_champs.validite.nature, 'modele');
});

// Le pilote (7 déc. 2026) : sur un dossier, la lettre naît avec ce qu'il sait, et l'écran y écrit ce qui a été dit.
test("depuis un écran qui sait le montrer : la lettre attend ce que le pilote va écrire, une correction passe toujours par le chat", async () => {
  const deal = Records.create('Deal', { deal_id: 'D-PILOTE', etape_max: 4, titre: 'Cookietelier Nice', lots: [{ lot: { adresse: { valeur: { rue: '1 avenue Mirabeau', code_postal: '06000', ville: 'Nice' } }, prix_fai: { valeur: 220000 }, surface_m2: { valeur: 40 } } }] });
  const ecran = { message: { ...APP.message, pilote: true } };
  const manque = await executerOutil({ name: 'rediger_loi', input: { deal_id: deal.deal_id } }, JULES, ecran);
  assert.equal(manque.ok, false, "sans acquéreur, rien ne se lance");
  assert.equal(manque.pilote, undefined);
  const r = await executerOutil({ name: 'rediger_loi', input: { deal_id: deal.deal_id, acquereur_nom: 'Olivier LUCCIONI', prix: 200000 } }, JULES, ecran);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.pilote.champs, { acquereur_nom: 'Olivier LUCCIONI', prix: 200000 });
  assert.equal(r.pilote.deal_id, 'D-PILOTE');
  const avant = (await O.lireLettre(r.loi_id)).lettre;
  assert.equal(avant.champs.surface_m2, 40);
  assert.equal(avant.champs.acquereur_nom, undefined);
  assert.equal(avant.champs.prix, undefined, "le prix du dossier ne passe pas pour celui de l'offre");
  const c = await executerOutil({ name: 'rediger_loi', input: { loi_id: r.loi_id, acquereur_nom: 'Olivier LUCCIONI', prix: 190000 } }, JULES, ecran);
  assert.equal(c.pilote, undefined);
  assert.equal((await O.lireLettre(r.loi_id)).lettre.champs.prix, 190000);
  // L'étape Offre encore fermée : on le dit, et aucune lettre ne naît.
  Records.create('Deal', { deal_id: 'D-FERME', etape_max: 2, titre: 'Sans fiche', lots: [{ lot: { adresse: { valeur: { rue: '2 rue Neuve', ville: 'Nice' } } } }] });
  const nb = O.listerLettres().length;
  const ferme = await executerOutil({ name: 'rediger_loi', input: { deal_id: 'D-FERME', acquereur_nom: 'Claire FONTAINE', prix: 100000 } }, JULES, ecran);
  assert.equal(ferme.ok, false);
  assert.match(ferme.error, /étape Offre/);
  assert.equal(O.listerLettres().length, nb);
});

test("la fin du bail garde son jour quand il est écrit en lettres", async () => {
  const { finDeBail } = await import('./ak/outils.js');
  const iso = (t) => finDeBail(t).toISOString().slice(0, 10);
  assert.equal(iso('14 septembre 2029'), '2029-09-14');
  assert.equal(iso('1er janvier 2028'), '2028-01-01');
  assert.equal(iso('janvier 2028'), '2028-01-31');
});

test("demandée depuis l'extension, l'offre attend le pilote dans Klocka : son plan se prend une fois, par la même personne", async () => {
  const ecran = { message: { ...APP.message, pilote: true, page: 'extension' } };
  // Sans dossier : la lettre s'ouvrira dans la page Offres.
  const r = await executerOutil({ name: 'rediger_loi', input: { ...OFFRE, adresse_bien: '8 rue Paradis, 13001 Marseille' } }, JULES, ecran);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.pilote.deal_id, null);
  assert.equal(O.prendrePlan(r.loi_id, { email: 'coralie.g@klocka.immo' }), null);
  assert.equal(O.prendrePlan(r.loi_id, JULES).champs.prix, 200000);
  assert.equal(O.prendrePlan(r.loi_id, JULES), null);
});
