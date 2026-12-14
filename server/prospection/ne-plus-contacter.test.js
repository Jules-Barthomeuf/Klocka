// « Ne plus le contacter » depuis un mail de relance (14 déc. 2026, Jules) : l'agent passe en « Ne plus appeler », sort
// des relances, son agence aussi, et une ligne le dit dans son journal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-stop-'));
const { Records } = await import('../db.js');
const { nePlusContacter } = await import('./relances.js');

const nora = { role: 'admin', email: 'nora@klocka.immo' };

test('ne plus contacter : drapeau, agence, journal, hors des relances', async () => {
  const f = Records.create('AgentImmo', { nom: 'Axel Martin', statut: 'a_rappeler', prochaine: '2026-12-20' });
  const g = Records.create('AgenceProspect', { nom: 'Agence du Port', carnet_id: f.id });
  const r = await nePlusContacter({ agent_id: f.id }, nora, { maintenantD: new Date('2026-12-14T10:00:00Z') });
  assert.equal(r.ok, true);
  const apres = Records.get('AgentImmo', f.id);
  assert.equal(apres.ne_plus_appeler, true);
  assert.equal(apres.prochaine, null);
  assert.ok(apres.hors_relances);
  assert.ok((apres.journal || []).some((j) => /Ne plus contacter/.test(j.texte)));
  assert.equal(Records.get('AgenceProspect', g.id).ne_plus_appeler, true);
});

test('ne plus contacter : un agent inconnu est refusé', async () => {
  const r = await nePlusContacter({ agent_id: 'inconnu' }, nora);
  assert.equal(r.ok, false);
});
