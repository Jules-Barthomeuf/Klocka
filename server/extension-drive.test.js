// Les pièces d'un mail dans le Drive, puis dans la plateforme. Gmail, Drive et modèle simulés : rien ne part.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-ext-drive-'));
process.env.ANTHROPIC_API_KEY = '';
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-ext-drive-up-'));
const { Records } = await import('./db.js');
const E = await import('./extension-drive.js');
const { executerPiece } = await import('./extension-pieces.js');
const { rangerFichiersDansDrive } = await import('./deal/transfert-drive.js');
const I = await import('./deal/import-drive.js');
const G = await import('./google-drive.js');

const JULES = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules B' };
const PIECES = [
  { nom: 'scan001.pdf', mime: 'application/pdf', taille: 10, piece_id: 'a', message_id: 'm1' },
  { nom: 'scan001.pdf', mime: 'application/pdf', taille: 10, piece_id: 'b', message_id: 'm2' },
  { nom: 'AG 2024.pdf', mime: 'application/pdf', taille: 12, piece_id: 'c', message_id: 'm1' },
  { nom: 'logo.png', mime: 'image/png', taille: 90000, piece_id: 'd', message_id: 'm1' },
];
const gmail = { telechargerPieceJointe: async (_a, _m, id) => Buffer.from(`contenu ${id}`) };
let lectures = 0;
const classer = async ({ nom }) => { lectures += 1; return nom === 'scan001.pdf' ? { type: 'bail', intitule: 'Bail commercial', precision: 'RIMEL', date: '', adresse: '12 rue Foch', ville: 'Lorient' } : { type: 'pv_ag', intitule: "PV d'AG", precision: '2024', date: '', adresse: '', ville: '' }; };
const adresser = async () => ({ adresse: '12 rue Foch', ville: 'Lorient', dossier_klocka_meme_bien: true });
const poses = new Map();
const drive = {
  idDeDossier: G.idDeDossier,
  lireDossier: async () => null,
  dossiersDesProjets: async () => ({ dossiers: [] }),
  creerDossierProjet: async (_c, nom) => ({ id: 'DRIVELORIENT1', nom, url: 'https://drive.google.com/drive/folders/DRIVELORIENT1' }),
  rangerDataRoom: async (_c, { groupes, surFichier }) => {
    const liens = {};
    for (const g of groupes) for (const f of g.fichiers) { const id = `f-${f.id}`; poses.set(id, { ...f, chemin: g.sousDossier }); liens[f.id] = { drive_file_id: id, drive_url: 'u' }; surFichier({ id: f.id }); }
    return { folder_url: 'https://drive.google.com/drive/folders/DRIVELORIENT1', liens, erreurs: [] };
  },
  contenuDossier: async () => ({ dossier: { id: 'DRIVELORIENT1', nom: '12 RUE FOCH - LORIENT', url: 'u' }, fichiers: [...poses].map(([drive_id, f]) => ({ drive_id, nom: f.nom, mime: f.mime, taille: 10, chemin: f.chemin })), sous_dossiers: 2, tronque: false }),
  telechargerFichier: async (_c, id) => ({ nom: poses.get(id).nom, mime: 'application/pdf', buffer: poses.get(id).buffer }),
};
const ranger = (fichiers, o) => rangerFichiersDansDrive(fichiers, { ...o, drive, classer, adresser });
const importer = (deal, ref, o) => I.lancerImport(deal, ref, { ...o, uploadDir, drive, compte: 'equipe@klocka.test' });
const finie = async (id) => { for (let i = 0; i < 200; i += 1) { const t = E.lireRangement(id, JULES); if (t.etat !== 'en_cours') return t; await new Promise((r) => setTimeout(r, 10)); } throw new Error('trop long'); };

test('les pièces utiles du fil, une fois chacune, sans les logos', () => {
  assert.deepEqual(E.piecesARanger(PIECES).map((p) => p.piece_id), ['a', 'c']);
});

let tache;
test('« mets ça dans le Drive » : le dossier est créé, chaque pièce suivie jusqu\'à son sous-dossier, pour soi seul', async () => {
  const r = E.lancerRangement({ user: JULES, adresse: 'x@klocka.immo', pieces: PIECES, mail: { objet: 'Data room' } }, { gmail, ranger });
  assert.equal(r.ok, true);
  assert.equal(E.lancerRangement({ user: JULES, adresse: 'x@klocka.immo', pieces: PIECES }, { gmail, ranger }).drive_tache, r.drive_tache, 'deux demandes, un seul rangement');
  assert.equal(E.lireRangement(r.drive_tache, { email: 'paul@klocka.immo' }), null);
  tache = r.drive_tache;
  const t = await finie(tache);
  assert.equal(t.etat, 'fini', t.erreur);
  assert.equal(t.dossier.nom, '12 RUE FOCH - LORIENT');
  assert.equal(t.cree, true);
  assert.equal(t.dossier_klocka, null);
  assert.deepEqual(t.pieces.map((p) => [p.sous, p.etat]).sort(), [['Bail', 'posee'], ["PV d'AG", 'posee']]);
});

test("« Oui » : le dossier Klocka naît, l'import garde le classement sans relire, et se valide comme les autres", async () => {
  const avant = lectures;
  const [r, encore] = await Promise.all([E.verserDansLaPlateforme(tache, JULES, { importer, uploadDir }), E.verserDansLaPlateforme(tache, JULES, { importer, uploadDir })]);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.cree, true);
  assert.equal(encore.deal_id, r.deal_id, 'un double clic ne crée pas deux dossiers');
  for (let i = 0; i < 100 && I.lireImport(r.deal_id).import.statut !== 'pret'; i += 1) await new Promise((x) => setTimeout(x, 10));
  const imp = I.lireImport(r.deal_id).import;
  assert.equal(imp.statut, 'pret');
  assert.equal(imp.origine, 'mail', "l'écran sait que cet import vient d'un mail");
  assert.deepEqual(imp.fichiers.map((f) => f.type).sort(), ['bail', 'pv_ag']);
  assert.equal(lectures, avant, 'aucune pièce relue');
  const deal = Records.findBy('Deal', 'deal_id', r.deal_id);
  assert.equal(deal.drive_folder_id, 'DRIVELORIENT1');
  assert.equal(E.dealDuDrive({ id: 'DRIVELORIENT1', nom: 'x' }).deal_id, r.deal_id, 'la prochaine fois, ce dossier est reconnu');
  const v = await I.validerImport(r.deal_id, imp.fichiers.map((f) => ({ id: f.id, type: f.type, nom: f.nom })), { uploadDir, user: JULES });
  assert.equal(v.importes, 2);
});

test("un import laissé en relecture par un collègue n'est jamais écrasé", async () => {
  const r = E.lancerRangement({ user: JULES, adresse: 'x@klocka.immo', pieces: [PIECES[2]] }, { gmail, ranger });
  await finie(r.drive_tache);
  const deal = E.dealDuDrive({ id: 'DRIVELORIENT1', nom: 'x' });
  Records.update('Deal', deal.id, { import_drive: { jeton: 'autre', statut: 'pret', fichiers: [] } });
  const v = await E.verserDansLaPlateforme(r.drive_tache, JULES, { importer, uploadDir });
  assert.equal(v.ok, false);
  assert.match(v.error, /déjà en cours/);
  assert.equal(Records.findBy('Deal', 'deal_id', deal.deal_id).import_drive.jeton, 'autre');
});

test("l'outil du mail ouvert, et l'erreur dite en clair", async () => {
  const G2 = { ...gmail, lireFil: async () => [{ gmail_message_id: 'm1', pieces_jointes: PIECES.slice(0, 1) }] };
  const sans = await executerPiece({ name: 'mettre_dans_le_drive' }, JULES, { canal: 'libre' }, { gmail: G2, ranger });
  assert.equal(sans.ok, false);
  const r = E.lancerRangement({ user: JULES, adresse: 'x', pieces: [PIECES[0]] }, { gmail, ranger: async () => ({ trouve: false, erreur: "je n'ai pas trouvé l'adresse" }) });
  const t = await finie(r.drive_tache);
  assert.equal(t.etat, 'erreur');
  assert.match(t.erreur, /adresse/);
  assert.equal((await E.verserDansLaPlateforme(r.drive_tache, JULES, { importer })).ok, false);
});

test("« Arrêter » pendant la lecture : rien n'arrive dans le Drive ; une fois les pièces parties, on finit", async () => {
  const avant = poses.size;
  const lent = async (x) => { await new Promise((r) => setTimeout(r, 60)); return classer(x); };
  const r = E.lancerRangement({ user: JULES, adresse: 'x', pieces: [{ ...PIECES[0], piece_id: 'z', nom: 'autre.pdf' }] }, { gmail, ranger: (f, o) => rangerFichiersDansDrive(f, { ...o, drive, classer: lent, adresser }), racine: async () => ({ url: 'https://drive.google.com/drive/folders/RACINE' }) });
  assert.equal(E.arreterRangement(r.drive_tache, { email: 'paul@klocka.immo' }).arrete, false, "seule la personne qui l'a lancé l'arrête");
  assert.equal(E.arreterRangement(r.drive_tache, JULES).arrete, true);
  const t = await finie(r.drive_tache);
  assert.equal(t.etat, 'erreur');
  assert.match(t.erreur, /aucune pièce/);
  assert.equal(t.racine, 'https://drive.google.com/drive/folders/RACINE', "le Drive s'ouvre avant de connaître le dossier");
  assert.equal(poses.size, avant);
  assert.equal(E.arreterRangement(tache, JULES).arrete, false);
});
