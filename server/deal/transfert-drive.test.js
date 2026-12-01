// Une data room transférée à sourcing@ « dans le Drive » (1er déc. 2026) : le dossier Drive se cherche sans se créer, les
// pièces sont nommées et rangées par sous-dossier, le mail de réponse donne le lien. Drive et modèle simulés.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-transfert-drive-'));
const { Records } = await import('../db.js');
const D = await import('./transfert-drive.js');

const DOSSIERS = [
  { id: 'F-LORIENT', nom: 'LORIENT - 12 rue Foch', url: 'https://drive.google.com/drive/folders/F-LORIENT' },
  { id: 'F-BAIL', nom: '01 Bail', url: 'u' },
  { id: 'F-NANTES', nom: 'NANTES - 3 quai de la Fosse', url: 'u' },
];
const faux = (envois) => ({
  lireDossier: async (_c, id) => DOSSIERS.find((d) => d.id === id) || null,
  listerDossiers: async (_c, { recherche }) => DOSSIERS.filter((d) => d.nom.toLowerCase().includes(String(recherche).toLowerCase())),
  rangerDataRoom: async (_c, o) => {
    envois.push(o);
    const liens = {};
    for (const g of o.groupes) for (const f of g.fichiers) liens[f.id] = { drive_file_id: `x${f.id}`, drive_url: `https://drive/${f.id}`, deja: f.nom.startsWith('Kbis') };
    return { folder_id: o.dossierId, folder_url: `https://drive.google.com/drive/folders/${o.dossierId}`, liens, erreurs: [] };
  },
});
const classer = async ({ nom }) => (/bail/i.test(nom) ? { type: 'bail', intitule: 'Bail commercial', precision: 'SARL RIMEL', date: '16.03.2026' }
  : /ag/i.test(nom) ? { type: 'pv_ag', intitule: "PV d'AG", precision: '', date: '12.05.2024' }
    : /rcp/i.test(nom) ? { type: 'rcp', intitule: 'Règlement de copropriété', precision: '', date: '' }
      : /kbis/i.test(nom) ? { type: 'kbis', intitule: 'Kbis', precision: '', date: '' } : null);
const fichiers = ['scan bail.pdf', 'AG 2024.pdf', 'rcp.pdf', 'Kbis.pdf', 'permis.pdf'].map((nom) => ({ nom, mime: 'application/pdf', buffer: Buffer.from(nom) }));

test('les mots du message nomment le dossier ; les sous-dossiers de rangement ne comptent pas', () => {
  assert.deepEqual(D.motsDuMessage('Rentre cette data room dans le dossier Drive Lorient 12 rue Foch'), ['lorient', 'foch']);
  assert.equal(D.meilleurDossier(DOSSIERS, ['lorient', 'foch']).id, 'F-LORIENT');
  assert.equal(D.meilleurDossier(DOSSIERS, ['lorient', 'nantes']), null, 'à égalité : personne');
  assert.equal(D.meilleurDossier(DOSSIERS, ['bail']), null);
});

test('trouvé par le message : chaque pièce nommée dans son sous-dossier, le mail donne le lien', async () => {
  const envois = [];
  const r = await D.rangerFichiersDansDrive(fichiers, { membre: { email: 'nora@klocka.immo' }, lu: { note: 'rentre cette data room dans le drive Lorient Foch' }, drive: faux(envois), classer });
  assert.equal(r.trouve, true);
  assert.equal(r.dossier.id, 'F-LORIENT');
  const sous = Object.fromEntries(envois[0].groupes.map((g) => [g.sousDossier, g.fichiers.map((f) => f.nom)]));
  assert.deepEqual(sous['01 Bail'], ['Bail commercial - SARL RIMEL - 16.03.2026.pdf']);
  assert.deepEqual(sous["03 PV d'AG"], ["PV d'AG - 12.05.2024.pdf"]);
  assert.deepEqual(sous['03 Copropriété'], ['Règlement de copropriété.pdf']);
  assert.deepEqual(sous['06 Autres pièces'], ['permis.pdf']);
  const m = D.mailDeReponse(r, { objet: 'TR: Data room' });
  assert.equal(m.objet, 'Re: Data room');
  assert.match(m.corps, /J'ai bien mis 4 pièces dans le Drive de « LORIENT - 12 rue Foch »/);
  assert.match(m.corps, /Déjà présentes, non redéposées : Kbis\.pdf/);
  assert.match(m.corps, /https:\/\/drive\.google\.com\/drive\/folders\/F-LORIENT/);
});

test('le dossier Klocka reconnu retient son Drive ; sans dossier Drive, rien n\'est rangé', async () => {
  Records.create('Deal', { deal_id: 'd-nantes', nom: 'Nantes', ville: 'NANTES', documents_espace: [] });
  const envois = [];
  const r = await D.rangerFichiersDansDrive(fichiers.slice(0, 1), { membre: { email: 'nora@klocka.immo' }, lu: { note: 'dans le drive', objet_origine: 'Nantes quai Fosse' }, vise: 'd-nantes', drive: faux(envois), classer });
  assert.equal(r.dossier.id, 'F-NANTES');
  assert.equal(Records.findBy('Deal', 'deal_id', 'd-nantes').drive_folder_id, 'F-NANTES');

  const rien = await D.rangerFichiersDansDrive(fichiers, { membre: { email: 'nora@klocka.immo' }, lu: { note: 'mets ça dans le drive de Brest' }, drive: faux(envois), classer });
  assert.equal(rien.trouve, false);
  assert.equal(envois.length, 1, 'rien ne part');
  assert.match(D.mailDeReponse(rien).corps, /Je n'ai pas trouvé le dossier Google Drive de ce bien \(cherché : « brest » \) ?: je n'ai rien rangé|Je n'ai pas trouvé le dossier Google Drive de ce bien \(cherché : « brest »\) : je n'ai rien rangé/);
});

test('les sous-dossiers par type', () => {
  assert.equal(D.sousDossierDe('pv_ag'), "03 PV d'AG");
  assert.equal(D.sousDossierDe('rcp'), '03 Copropriété');
  assert.equal(D.sousDossierDe('avenants'), '01 Bail');
  assert.equal(D.sousDossierDe('inconnu'), '06 Autres pièces');
});
