// Le journal de la voix (server/routes/voix.js) : la ligne bornée, rien d'autre que ce qui est prévu, effacée après 7 jours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('journal de la voix : la ligne garde la famille, les candidats, le décideur, le champ avant → après', async () => {
  const { ligneJournalVoix } = await import('./routes/voix.js');
  const l = ligneJournalVoix({ source: 'app', ou: '/Simulateur', dit: 'mets le loyer à 12 500', fait: 'Loyer : 12 500.', delai_ms: 912, famille: 'champ', decideur: 'code', cibles: [{ libelle: 'Loyer annuel', score: 6.2 }, { libelle: 'Indexation du loyer', score: 1.9 }], champ: { libelle: 'Loyer annuel', avant: '12 000 €', apres: 12500 }, son: 'AAAA', corps_mail: 'secret' }, 'a@b.fr', '2026-12-16T10:00:00.000Z');
  assert.equal(l.delai_ms, 912);
  assert.equal(l.famille, 'champ');
  assert.equal(l.decideur, 'code');
  assert.deepEqual(l.cibles, [{ nom: 'Loyer annuel', score: 6.2 }, { nom: 'Indexation du loyer', score: 1.9 }]);
  assert.deepEqual(l.champ, { libelle: 'Loyer annuel', avant: '12 000 €', apres: 12500 });
  // Rien d'autre ne passe : ni son, ni contenu de mail.
  assert.equal(l.son, undefined);
  assert.equal(l.corps_mail, undefined);
  assert.equal(ligneJournalVoix({ decideur: 'quelquun' }).decideur, null);
});

test('journal de la voix : les lignes de plus de 7 jours sont effacées', async () => {
  const { elaguerJournalVoix } = await import('./routes/voix.js');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'voix-')), 'j.jsonl');
  const maintenant = Date.parse('2026-12-16T10:00:00Z');
  const ligne = (jours) => JSON.stringify({ le: new Date(maintenant - jours * 86400e3).toISOString(), dit: `${jours} j` });
  fs.writeFileSync(f, `${[ligne(9), ligne(8), ligne(6), ligne(0)].join('\n')}\n`);
  assert.equal(elaguerJournalVoix(maintenant, f), 2);
  assert.deepEqual(fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l).dit), ['6 j', '0 j']);
});
