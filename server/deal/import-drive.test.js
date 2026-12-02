// Importer un dossier Drive dans la Data Room (1er déc. 2026) : inventaire, fichiers cochés ou tout le dossier, case et
// nom proposés, validation. Drive et modèle simulés : rien ne part chez Google ni chez le modèle.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-import-drive-'));
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-import-drive-up-'));
const { Records } = await import('../db.js');
const I = await import('./import-drive.js');
const G = await import('../google-drive.js');

const FICHIERS = [
  { drive_id: 'd-bail', nom: 'scan001.pdf', mime: 'application/pdf', taille: 10, chemin: '' },
  { drive_id: 'd-pv', nom: 'AG 2024.pdf', mime: 'application/pdf', taille: 12, chemin: 'Copro' },
  { drive_id: 'd-photo', nom: 'facade.jpg', mime: 'image/jpeg', taille: 8, chemin: 'Photos' },
  { drive_id: 'd-form', nom: 'Questionnaire', mime: 'application/vnd.google-apps.form', taille: 0, chemin: '' },
  { drive_id: 'd-gros', nom: 'video.mp4', mime: 'video/mp4', taille: 80 * 1024 * 1024, chemin: '' },
];
const drive = {
  idDeDossier: G.idDeDossier,
  contenuDossier: async () => ({ dossier: { id: 'DOSSIER12345', nom: 'Lorient - docs', url: 'https://drive.google.com/drive/folders/DOSSIER12345' }, fichiers: FICHIERS, sous_dossiers: 2, tronque: false }),
  telechargerFichier: async (_c, id) => { const f = FICHIERS.find((x) => x.drive_id === id); return { nom: f.nom, mime: f.mime, buffer: Buffer.from(`contenu ${id}`) }; },
};
const classer = async ({ nom }) => (nom === 'scan001.pdf' ? { type: 'bail', intitule: 'Bail commercial', precision: 'SARL RIMEL', date: '16.03.2026' } : nom === 'AG 2024.pdf' ? { type: 'pv_ag', intitule: "PV d'AG", precision: '', date: '12.05.2024' } : { type: 'photos' });
const opts = { uploadDir, compte: 'equipe@klocka.test', drive, classer };
const deal = (id) => Records.create('Deal', { deal_id: id, nom: 'Lorient', documents_espace: [] });

test('le lien collé donne le dossier', () => {
  assert.equal(G.idDeDossier('https://drive.google.com/drive/folders/1AbC_def-GhIjKlMn?usp=sharing'), '1AbC_def-GhIjKlMn');
  assert.equal(G.idDeDossier('https://drive.google.com/open?id=1AbC_def-GhIjKlMn'), '1AbC_def-GhIjKlMn');
  assert.equal(G.idDeDossier('pas un lien'), null);
});

test("l'inventaire dit tout ce que le Drive contient, et ce qui ne s'importera pas", async () => {
  deal('ID0');
  const r = await I.contenuPourImport('ID0', 'DOSSIER12345', opts);
  assert.equal(r.fichiers.length, 5);
  assert.deepEqual(r.fichiers.filter((f) => !f.importable).map((f) => f.drive_id), ['d-form', 'd-gros']);
});

test('tout le dossier : case et nom proposés, puis seuls les fichiers gardés entrent, sous leur nom', async () => {
  deal('ID1');
  const r = await I.lancerImport('ID1', 'https://drive.google.com/drive/folders/DOSSIER12345', opts);
  assert.equal(r.ok, true);
  await r.travail;
  const { import: etat } = I.lireImport('ID1');
  assert.equal(etat.statut, 'pret');
  assert.equal(etat.total, 5);
  assert.equal(etat.prets, 3);
  const parId = Object.fromEntries(etat.fichiers.map((f) => [f.drive_id, f]));
  assert.equal(parId['d-bail'].type, 'bail');
  assert.equal(parId['d-bail'].nom, 'Bail commercial - SARL RIMEL - 16.03.2026.pdf');
  assert.equal(parId['d-photo'].type, 'photos');
  assert.equal(parId['d-form'].etat, 'ecarte');
  const photo = parId['d-photo'].url;

  // La photo est enlevée, le PV renommé sans extension : l'extension revient.
  const v = await I.validerImport('ID1', [{ id: parId['d-bail'].id, type: 'bail', nom: parId['d-bail'].nom }, { id: parId['d-pv'].id, type: 'pv_ag', nom: 'PV AG 2024' }], { uploadDir });
  assert.equal(v.importes, 2);
  assert.equal(v.total, 5);
  const d = Records.findBy('Deal', 'deal_id', 'ID1');
  assert.equal(d.import_drive, null);
  assert.deepEqual(d.documents_espace.map((x) => x.nom), ['Bail commercial - SARL RIMEL - 16.03.2026.pdf', 'PV AG 2024.pdf']);
  assert.equal(d.documents_espace[0].drive_source_id, 'd-bail');
  const bail = d.documents_espace[0].id;
  assert.equal(d.analyse_pieces.docs[bail].type, 'bail');
  assert.equal(d.analyse_pieces.docs[bail].extraction, null, 'rien ne se lit avant « Analyser »');
  assert.equal(fs.existsSync(path.join(uploadDir, path.basename(photo))), false, 'le fichier enlevé est effacé');

  // Un second import du même dossier reconnaît ce qui est déjà là.
  const r2 = await I.lancerImport('ID1', 'DOSSIER12345', opts);
  await r2.travail;
  const e2 = I.lireImport('ID1').import;
  assert.equal(e2.fichiers.find((f) => f.drive_id === 'd-bail').etat, 'deja');
  I.annulerImport('ID1', { uploadDir });
});

test('les fichiers cochés seuls sont rapatriés ; les autres restent comptés', async () => {
  deal('ID2');
  const r = await I.lancerImport('ID2', 'DOSSIER12345', { ...opts, choisis: ['d-pv'] });
  await r.travail;
  const e = I.lireImport('ID2').import;
  assert.equal(e.total, 5);
  assert.equal(e.prets, 1);
  assert.equal(e.fichiers.find((f) => f.drive_id === 'd-bail').etat, 'non_choisi');
  const url = e.fichiers.find((f) => f.drive_id === 'd-pv').url;
  I.annulerImport('ID2', { uploadDir });
  assert.equal(Records.findBy('Deal', 'deal_id', 'ID2').import_drive, null);
  assert.equal(fs.existsSync(path.join(uploadDir, path.basename(url))), false);
});

test('sans proposition du modèle : le nom de fichier et la case devinée par le nom', async () => {
  deal('ID3');
  const r = await I.lancerImport('ID3', 'DOSSIER12345', { ...opts, classer: async () => { throw new Error('modèle absent'); } });
  await r.travail;
  const e = I.lireImport('ID3').import;
  const bail = e.fichiers.find((f) => f.drive_id === 'd-bail');
  assert.equal(bail.etat, 'pret');
  assert.equal(bail.nom, 'scan001.pdf');
  assert.equal(e.fichiers.find((f) => f.drive_id === 'd-photo').type, 'photos');
});

test('ce qu\'on a choisi dans Google Drive : un fichier seul et un dossier lu en entier, rangé sous son nom', async () => {
  deal('ID9');
  const telecharger = async (_c, id) => ({ nom: id === 'seul' ? 'Kbis.pdf' : FICHIERS.find((x) => x.drive_id === id).nom, mime: 'application/pdf', buffer: Buffer.from(`contenu ${id}`) });
  const r = await I.lancerImport('ID9', '', { ...opts, drive: { ...drive, telechargerFichier: telecharger }, selection: [
    { drive_id: 'seul', nom: 'Kbis.pdf', mime: 'application/pdf', taille: 5 },
    { drive_id: 'DOSSIER12345', nom: 'Lorient - docs', mime: 'application/vnd.google-apps.folder', taille: 0 },
  ] });
  assert.equal(r.ok, true);
  await r.travail;
  const e = I.lireImport('ID9').import;
  assert.equal(e.total, 6, 'le fichier seul et les cinq du dossier');
  assert.equal(e.dossier.nom, '2 éléments choisis dans Google Drive');
  assert.equal(e.fichiers.find((f) => f.drive_id === 'seul').etat, 'pret');
  assert.equal(e.fichiers.find((f) => f.drive_id === 'd-pv').chemin, 'Lorient - docs / Copro');
  I.annulerImport('ID9', { uploadDir });

  // Un seul dossier choisi : c'est lui la source, comme un lien collé.
  const r2 = await I.lancerImport('ID9', '', { ...opts, selection: [{ drive_id: 'DOSSIER12345', nom: 'Lorient - docs', mime: 'application/vnd.google-apps.folder' }] });
  await r2.travail;
  const e2 = I.lireImport('ID9').import;
  assert.equal(e2.dossier.nom, 'Lorient - docs');
  assert.equal(e2.fichiers.find((f) => f.drive_id === 'd-pv').chemin, 'Copro');
  I.annulerImport('ID9', { uploadDir });
});

test("les comptes du Drive : l'accès complet d'abord (le sien, puis l'équipe), l'accès limité en dernier", async () => {
  Records.create('User', { email: 'nora@klocka.test', role: 'admin' });
  Records.create('User', { email: 'jules@klocka.test', role: 'admin' });
  Records.create('MailAccount', { email: 'nora@klocka.test', owner_email: 'nora@klocka.test', peut_drive: true, peut_drive_partage: false, refresh_token: 'x', connected_at: '2026-10-01' });
  Records.create('MailAccount', { email: 'jules@klocka.test', owner_email: 'jules@klocka.test', peut_drive: true, peut_drive_partage: true, refresh_token: 'x', connected_at: '2026-11-01' });
  assert.deepEqual(await I.comptesPourImport({ email: 'nora@klocka.test' }), ['jules@klocka.test', 'nora@klocka.test'], "le compte limité de Nora passe après l'accès complet de l'équipe");
  assert.deepEqual(await I.comptesPourImport({ email: 'jules@klocka.test' }), ['jules@klocka.test', 'nora@klocka.test']);
});

test("une pièce restée dans le Drive, cochée dans la relecture, est importée à son tour ; un fichier trop lourd, non", async () => {
  deal('ID-R');
  const r = await I.lancerImport('ID-R', 'DOSSIER12345', { ...opts, choisis: ['d-bail'] });
  await r.travail;
  let e = I.lireImport('ID-R').import;
  const pv = e.fichiers.find((f) => f.drive_id === 'd-pv');
  assert.equal(pv.etat, 'non_choisi');
  const a = await I.importerUnFichier('ID-R', pv.id, opts);
  assert.equal(a.ok, true);
  await a.travail;
  e = I.lireImport('ID-R').import;
  const apres = e.fichiers.find((f) => f.drive_id === 'd-pv');
  assert.deepEqual([apres.etat, apres.type], ['pret', 'pv_ag']);
  assert.ok(apres.ajoute_le);
  const gros = e.fichiers.find((f) => f.drive_id === 'd-gros');
  assert.equal((await I.importerUnFichier('ID-R', gros.id, opts)).ok, false);
  I.annulerImport('ID-R', { uploadDir });
});
