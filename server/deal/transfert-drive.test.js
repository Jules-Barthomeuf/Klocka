// Une data room transférée à sourcing@ « dans le Drive » (1er déc. 2026) : le dossier du bien dans Klocka Projets
// (retrouvé, sinon créé « Adresse - Ville »), les pièces nommées et rangées par sous-dossier, le mail de réponse avec le
// lien. Drive et modèle simulés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-transfert-drive-'));
const { Records } = await import('../db.js');
const D = await import('./transfert-drive.js');

const faux = (projets, envois, crees = []) => ({
  lireDossier: async (_c, id) => projets.find((d) => d.id === id) || null,
  dossiersDesProjets: async () => ({ racine: { id: 'R' }, dossiers: projets }),
  creerDossierProjet: async (_c, nom) => { const d = { id: `N${crees.length + 1}`, nom, url: `https://drive.google.com/drive/folders/N${crees.length + 1}` }; crees.push(d); projets.push(d); return d; },
  rangerDataRoom: async (_c, o) => {
    envois.push(o);
    const liens = {};
    for (const g of o.groupes) for (const f of g.fichiers) liens[f.id] = { drive_file_id: `x${f.id}`, drive_url: `https://drive/${f.id}`, deja: f.nom.startsWith('Kbis') };
    return { folder_id: o.dossierId, folder_url: `https://drive.google.com/drive/folders/${o.dossierId}`, liens, erreurs: [] };
  },
});
const ICI = { adresse: '12 rue Foch', ville: 'Lorient' };
const classer = async ({ nom }) => (/bail/i.test(nom) ? { type: 'bail', intitule: 'Bail commercial', precision: 'SARL RIMEL', date: '16.03.2026', ...ICI }
  : /ag/i.test(nom) ? { type: 'pv_ag', intitule: "PV d'AG", precision: '', date: '12.05.2024', adresse: '3 place du syndic', ville: 'Vannes' }
    : /rcp/i.test(nom) ? { type: 'rcp', intitule: 'Règlement de copropriété', precision: '', date: '', ...ICI }
      : /kbis/i.test(nom) ? { type: 'kbis', intitule: 'Kbis', precision: '', date: '', adresse: '', ville: '' } : null);
const fichiers = ['scan bail.pdf', 'AG 2024.pdf', 'rcp.pdf', 'Kbis.pdf', 'permis.pdf'].map((nom) => ({ nom, mime: 'application/pdf', buffer: Buffer.from(nom) }));
const membre = { email: 'nora@klocka.immo' };
// L'arbitrage de l'adresse simulé : le même bien que le dossier pressenti, à l'adresse des pièces.
const memeBien = async () => ({ adresse: '', ville: '', dossier_klocka_meme_bien: true });

test("l'adresse du bien d'après les pièces, le bail d'abord ; le nom « Adresse - Ville » ; un dossier reconnu dans un ordre ou l'autre", () => {
  assert.deepEqual(D.bienDesPieces([{ type: 'pv_ag', adresse: '3 place X', ville: 'Vannes' }, { type: 'bail', ...ICI }]), ICI);
  assert.equal(D.bienDesPieces([{ type: 'bail', adresse: '', ville: '' }]), null);
  assert.equal(D.nomAdresseVille(ICI), '12 RUE FOCH - LORIENT');
  assert.equal(D.dossierDuBien('LORIENT - 12, rue Foch', ICI), true);
  assert.equal(D.dossierDuBien('12 rue Foch - Lorient', ICI), true);
  assert.equal(D.dossierDuBien('14 rue Foch - Lorient', ICI), false, 'un autre numéro');
  assert.equal(D.dossierDuBien('Post recrutement - Analyste en immobilier commercial', ICI), false);
});

test("pas de dossier du bien dans Klocka Projets : il est créé « Adresse - Ville », chaque pièce dans son sous-dossier, le mail le dit", async () => {
  const envois = [];
  const crees = [];
  const projets = [{ id: 'P1', nom: 'Post recrutement - Analyste en immobilier commercial', url: 'u' }];
  const r = await D.rangerFichiersDansDrive(fichiers, { membre, lu: { note: 'rentre cette data room dans le drive' }, drive: faux(projets, envois, crees), classer, adresser: memeBien });
  assert.equal(r.trouve, true);
  assert.equal(r.cree, true);
  assert.deepEqual(crees.map((d) => d.nom), ['12 RUE FOCH - LORIENT']);
  const sous = Object.fromEntries(envois[0].groupes.map((g) => [g.sousDossier, g.fichiers.map((f) => f.nom)]));
  assert.deepEqual(sous['Bail'], ['Bail commercial - SARL RIMEL - 16.03.2026.pdf']);
  assert.deepEqual(sous["PV d'AG"], ["PV d'AG - 12.05.2024.pdf"]);
  assert.deepEqual(sous['Copropriété'], ['Règlement de copropriété.pdf']);
  assert.deepEqual(sous['Autres pièces'], ['permis.pdf']);
  const m = D.mailDeReponse(r, { objet: 'TR: Data room', prenom: 'Maxime' });
  assert.equal(m.objet, 'Re: TR: Data room', 'la réponse au mail transféré, dans son fil');
  assert.match(m.corps, /^Salut Maxime,\n\nJ'ai bien rentré dans le dossier voici le lien pour que tu checkes que tout va bien : https:\/\/drive\.google\.com\/drive\/folders\/N1/);
  assert.match(m.corps, /clique sur importer depuis google drive, sélectionne le dossier et ça va importer tous les documents directement\./);
  assert.match(m.corps, /Déjà dans le dossier, pas remises : Kbis\.pdf/);
  assert.match(m.corps, /Asta la vista$/);

  // Un second envoi retrouve le dossier, sans en créer un autre.
  const r2 = await D.rangerFichiersDansDrive(fichiers.slice(0, 1), { membre, drive: faux(projets, envois, crees), classer, adresser: memeBien });
  assert.equal(r2.par, 'trouve');
  assert.equal(crees.length, 1);
});

test("le dossier Klocka reconnu : son Drive retenu d'abord, sinon son adresse ; sans adresse nulle part, rien n'est rangé", async () => {
  const deal = Records.create('Deal', { deal_id: 'd-nantes', nom: 'Nantes', documents_espace: [], lots: [{ lot: { adresse: { valeur: { rue: '3 quai de la Fosse', ville: 'NANTES' } } } }] });
  const envois = [];
  const projets = [{ id: 'F-NANTES', nom: 'NANTES - 3 quai de la Fosse', url: 'u' }];
  const r = await D.rangerFichiersDansDrive(fichiers.slice(0, 1), { membre, vise: 'd-nantes', drive: faux(projets, envois), classer, adresser: memeBien });
  assert.equal(r.dossier.id, 'F-NANTES', "l'adresse du dossier Klocka prime sur celle des pièces");
  assert.equal(Records.get('Deal', deal.id).drive_folder_id, 'F-NANTES');
  const crees = [];
  const r2 = await D.rangerFichiersDansDrive(fichiers.slice(0, 1), { membre, vise: 'd-nantes', drive: faux([{ id: 'F-NANTES', nom: 'x', url: 'u' }], envois, crees), classer, adresser: memeBien });
  assert.equal(r2.par, 'dossier', 'le Drive retenu, même renommé');
  assert.equal(crees.length, 0);

  const rien = await D.rangerFichiersDansDrive([fichiers[3]], { membre, drive: faux([], envois), classer, adresser: memeBien });
  assert.equal(rien.trouve, false);
  assert.match(D.mailDeReponse(rien).corps, /Je n'ai rien rangé/);
});

test('les sous-dossiers par type', () => {
  assert.equal(D.sousDossierDe('pv_ag'), "PV d'AG");
  assert.equal(D.sousDossierDe('rcp'), 'Copropriété');
  assert.equal(D.sousDossierDe('avenants'), 'Bail');
  assert.equal(D.sousDossierDe('inconnu'), 'Autres pièces');
});

test("une image passe par la lecture (un document photographié n'est pas une photo) ; un HEIC reste une photo", async () => {
  // Sans clé de modèle sous les tests, la lecture d'une image échoue ; elle doit échouer à la lecture, pas avant.
  await assert.rejects(() => D.classerPourDrive({ buffer: Buffer.from('x'), mime: 'image/png', nom: 'avenant bail .png' }), (e) => !/before initialization|is not defined/.test(e.message));
  assert.deepEqual(await D.classerPourDrive({ buffer: Buffer.from('x'), mime: 'image/heic', nom: 'facade.heic' }), { type: 'photos' });
});

test("l'adresse tranchée par le modèle : la phrase de chaque pièce et le mail ; un dossier pressenti qui n'est pas le même bien est écarté", async () => {
  Records.create('Deal', { deal_id: 'd-creche', nom: 'Crèche', documents_espace: [], lots: [{ lot: { adresse: { valeur: { rue: '200 boulevard Albert 1er', ville: 'BORDEAUX' } } } }] });
  const envois = [];
  const crees = [];
  let prompt = '';
  const r = await D.rangerFichiersDansDrive(fichiers.slice(0, 1), { membre, vise: 'd-creche', mail: { objet: 'TR: Crèche', texte: 'Bonjour, la data room de la crèche du 5 rue Victor Hugo à Pessac.' }, drive: faux([], envois, crees), classer,
    adresser: async (p) => { prompt = p; return { adresse: '5 rue Victor Hugo', ville: 'Pessac', dossier_klocka_meme_bien: false }; } });
  assert.match(prompt, /5 rue Victor Hugo à Pessac/, 'le mail est lu');
  assert.match(prompt, /« scan bail\.pdf » \(bail\) : 12 rue Foch, Lorient/, 'les adresses des pièces aussi');
  assert.match(prompt, /« Crèche », adresse 200 BOULEVARD ALBERT 1ER - BORDEAUX/);
  assert.deepEqual(crees.map((d) => d.nom), ['5 RUE VICTOR HUGO - PESSAC']);
  assert.equal(r.deal_id, null);
  assert.equal(Records.findBy('Deal', 'deal_id', 'd-creche').drive_folder_id, undefined, "le dossier écarté ne retient pas ce Drive");
});

test("l'IA en panne : rien n'est rangé, et le mail dit que c'est l'IA, pas l'adresse", async () => {
  const envois = [];
  const panne = async () => { throw new Error('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'); };
  const r = await D.rangerFichiersDansDrive(fichiers.slice(0, 2), { membre, drive: faux([], envois), classer: panne, adresser: memeBien });
  assert.equal(r.trouve, false);
  assert.equal(envois.length, 0);
  assert.match(D.mailDeReponse(r).corps, /l'IA ne répond pas en ce moment/);
});
