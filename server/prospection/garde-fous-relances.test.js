// Les garde-fous de la file des relances lus dans la base, et « Passer » avec sa raison (19 déc. 2026, Jules).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-garde-fous-'));
const { Records } = await import('../db.js');
const { gardeFous, passerRelance } = await import('./garde-fous-relances.js');

const nora = { role: 'admin', email: 'nora@klocka.immo' };
const maxime = { role: 'admin', email: 'maxime.p@klocka.immo' };
const midi = new Date('2026-12-17T11:00:00Z');

test('deux mails de relance sans réponse bloquent ; ne plus appeler aussi ; un mail récent espace de quatorze jours', async () => {
  const a = Records.create('AgentImmo', { nom: 'Axel Martin', agence: 'Agence du Port' });
  const b = Records.create('AgentImmo', { nom: 'Bea Roux', ne_plus_appeler: true });
  const c = Records.create('AgentImmo', { nom: 'Chloé Vidal' });
  Records.create('ProspectionMail', { genre: 'relance', etat: 'envoye', agent_id: a.id, envoye_le: '2026-11-02T10:00:00Z', par: 'nora@klocka.immo' });
  Records.create('ProspectionMail', { genre: 'promesse', etat: 'envoye', agent_id: a.id, envoye_le: '2026-11-25T10:00:00Z', par: 'nora@klocka.immo' });
  Records.create('ProspectionMail', { genre: 'relance', etat: 'envoye', agent_id: c.id, envoye_le: '2026-12-10T10:00:00Z', par: 'nora@klocka.immo' });
  const g = await gardeFous(nora, { maintenantD: midi });
  assert.equal(g.bloques[a.id].raison, 'deux_sans_reponse');
  assert.equal(g.bloques[b.id].raison, 'ne_plus_appeler');
  assert.deepEqual(g.bloques[c.id], { raison: 'espace', jusqu_au: '2026-12-24' });
});

test('une agence touchée aujourd\'hui par un collègue sort de ma file, pas de la sienne ; mes mails comptent pour l\'objectif', async () => {
  const d = Records.create('AgentImmo', { nom: 'Dan Petit', agence: 'Cabinet Lumière' });
  Records.create('AppelAgent', { etat: 'valide', agent_id: d.id, par: 'maxime.p@klocka.immo', le: '2026-12-17T09:00:00Z' });
  Records.create('ProspectionMail', { genre: 'relance', etat: 'envoye', agent_id: d.id, envoye_le: '2026-12-17T09:30:00Z', par: 'nora@klocka.immo' });
  const moi = await gardeFous(nora, { maintenantD: midi });
  assert.ok(moi.agences_prises.includes('nom:cabinet lumiere'));
  assert.ok(moi.faits_jour >= 1);
  const lui = await gardeFous(maxime, { maintenantD: midi });
  assert.ok(lui.agences_prises.includes(`agent:${d.id}`));
});

test('passer : la raison est gardée ; pas maintenant demande une date future, ramenée à un jour ouvré', async () => {
  assert.equal((await passerRelance({ type: 'mail', cle_file: 'm:x', raison: 'pas_maintenant' }, nora, { maintenantD: midi })).ok, false);
  assert.equal((await passerRelance({ type: 'mail', cle_file: 'm:x', raison: 'autre' }, nora, { maintenantD: midi })).ok, false);
  const r = await passerRelance({ type: 'mail', cle_file: 'm:x', agent_id: 'A1', raison: 'pas_maintenant', jour: '2026-12-26' }, nora, { maintenantD: midi });
  assert.equal(r.ok, true);
  assert.equal(r.jusqu_au, '2026-12-28');
  const e = Records.create('AgentImmo', { nom: 'Eve Blanc' });
  await passerRelance({ type: 'promesse', cle_file: 'p:3', agent_id: e.id, raison: 'deja_envoye' }, nora, { maintenantD: midi });
  const g = await gardeFous(nora, { maintenantD: midi });
  assert.ok(g.passees.some((p) => p.cle_file === 'm:x' && p.jusqu_au === '2026-12-28'));
  // « Déjà envoyé » : les quatorze jours partent d'aujourd'hui.
  assert.equal(g.bloques[e.id].raison, 'espace');
  assert.ok(Records.list('RelancePassee').some((p) => p.raison === 'deja_envoye' && p.par === 'nora@klocka.immo'));
});
