// Le dossier d'accueil des projets (17 déc. 2026, Jules : la Data Room se rangeait dans « KLOCKA > COMMUNICATION > Motion
// Design > projets ») : cherché à la racine du Drive partagé, et un dossier de deal posé sous l'autre « projets » y revient.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-drive-projets-'));
process.env.GOOGLE_DRIVE_NOM = 'KLOCKA';
process.env.GOOGLE_DRIVE_DOSSIER = 'PROJETS';
process.env.SUPER_ADMIN_EMAILS = 'jules.b@klocka.immo';
delete process.env.GOOGLE_DRIVE_ID;
const { Records } = await import('./db.js');
const D = await import('./google-drive.js');
Records.create('MailAccount', { email: 'jules.b@klocka.immo', access_token: 'tok', expires_at: new Date(Date.now() + 3600e3).toISOString(), refresh_token: 'r', peut_drive: true });

// Le faux Drive : PROJETS à la racine, et un « projets » dans Motion Design où un deal avait été rangé.
const fichiers = {
  P1: { id: 'P1', name: 'PROJETS', parents: ['D1'], dossier: true },
  MD: { id: 'MD', name: 'Motion Design', parents: ['CO'], dossier: true },
  P2: { id: 'P2', name: 'projets', parents: ['MD'], dossier: true },
  X: { id: 'X', name: 'Murs Lyon 3e', parents: ['P2'], dossier: true },
};
const deplacements = [];
const vrai = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
  const u = new URL(url);
  const rep = (x) => ({ ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x) });
  if (u.pathname.endsWith('/drives')) return rep({ drives: [{ id: 'D1', name: 'KLOCKA' }] });
  const id = u.pathname.match(/\/files\/([^/]+)$/)?.[1];
  if (id && options.method === 'PATCH') {
    const f = fichiers[id];
    deplacements.push({ id, vers: u.searchParams.get('addParents'), de: u.searchParams.get('removeParents') });
    f.parents = [u.searchParams.get('addParents')];
    return rep({ id });
  }
  if (id) return rep(fichiers[id] || {});
  const qq = u.searchParams.get('q') || '';
  const nom = qq.match(/name='([^']+)'/)?.[1];
  const parent = qq.match(/'([^']+)' in parents/)?.[1];
  // Drive compare les noms sans tenir compte des majuscules.
  const trouves = Object.values(fichiers).filter((f) => (!nom || f.name.toLowerCase() === nom.toLowerCase()) && (!parent || f.parents.includes(parent)));
  return rep({ files: trouves });
};
test.after(() => { globalThis.fetch = vrai; });

test('le dossier PROJETS est celui de la racine, pas le « projets » de Motion Design', async () => {
  D.oublierComptesDrive();
  const r = await D.rangerDataRoom('jules.b@klocka.immo', { titre: 'Murs Lyon 3e', dossierId: 'X', groupes: [] });
  assert.equal(r.folder_id, 'X', 'le même dossier, son lien ne change pas');
  assert.deepEqual(deplacements, [{ id: 'X', vers: 'P1', de: 'P2' }]);
  assert.deepEqual(fichiers.X.parents, ['P1']);
});

test('un dossier déjà au bon endroit ne bouge pas', async () => {
  deplacements.length = 0;
  await D.rangerDataRoom('jules.b@klocka.immo', { titre: 'Murs Lyon 3e', dossierId: 'X', groupes: [] });
  assert.deepEqual(deplacements, []);
});
