import test from 'node:test';
import assert from 'node:assert/strict';
import { lireCsv, offresDeLExport, motsDuBien } from './offres-yousign.js';

// Un export inventé, aux colonnes de Yousign : une ligne par signataire.
const TETE = '"Signature Request Id","Signature Request Name","Workspace Name",Status,Labels,Sender,"Created At","Sent At","Recipient Name","Recipient Email"';
const l = (id, nom, statut, jour, client, mail) => `${id},"${nom}",Klocka,${statut},,"PAUL",${jour} 10:00:00,${jour} 10:05:00,"${client}",${mail}`;
const CSV = [TETE,
  l('a1', 'LOI 4 Rue Saint-François, 29000 Quimper (2)', 'Canceled', '2026-12-02', 'Harold Essai', 'h@essai.fr'),
  l('a2', 'LOI 4 Rue Saint-François, 29000 Quimper (3)', 'Done', '2026-12-02', 'Harold Essai', 'h@essai.fr'),
  l('a3', 'LOI 4 Rue Saint-François, 29000 Quimper', 'Done', '2026-12-07', 'Harold Essai', 'h@essai.fr'),
  l('b1', 'LOI 8 Pl. Saint-Étienne, Toulouse', 'Done', '2026-11-24', 'Adrien Essai', 'a@essai.fr'),
  l('b2', 'LOI 21 place aux Huiles, Marseille', 'Done', '2026-12-10', 'Adrien Essai', 'a@essai.fr'),
  l('c1', 'LOI pr MDI', 'Done', '2026-12-02', 'Matthieu Degli Innocenti', 'm@essai.fr'),
  l('d1', 'Mandat non exclusif de recherche', 'Done', '2026-12-01', 'Client Essai', 'c@essai.fr'),
  l('e1', 'Lettre d\'intention d\'achat - 63 rue du Taur Toulouse', 'Done', '2025-12-19', 'Maxime Essai', 'x@essai.fr'),
  l('e2', 'OFFRE ACHAT MURS DE COMMERCE RUE LE TAUR - BURGER', 'Done', '2025-12-24', 'Maxime Essai', 'x@essai.fr'),
  l('f1', 'Lettre_intention_2_Rue_de_Metz', 'Expired', '2026-07-24', 'Laurent Essai', 'l@essai.fr'),
  l('g1', 'Copie de LOI_QUIMPER', 'Expired', '2026-03-19', 'Jules', 'jules.b@klocka.immo'),
  '"h1","Nouvelle invitation",Klocka,Draft,," ","2026-12-02 15:18:59",,,',
].join('\n');

test("les offres de l'export : LOI seules, une par client et par bien, MDI à part", () => {
  const offres = offresDeLExport(lireCsv(CSV));
  const q = offres.find((o) => /Quimper/.test(o.document));
  assert.equal(q.versions, 3); assert.equal(q.envoi, '2026-12-02'); assert.equal(q.signee, true);
  // Le même client sur deux biens : deux offres.
  assert.equal(offres.filter((o) => o.client === 'Adrien Essai').length, 2);
  // L'offre d'achat après la LOI, même bien (rue du Taur) : une seule.
  assert.equal(offres.filter((o) => o.client === 'Maxime Essai').length, 1);
  // Ni MDI, ni mandat, ni envoi au seul Klocka, ni brouillon ; la lettre non signée est gardée, non signée.
  assert.equal(offres.length, 5);
  assert.equal(offres.find((o) => o.client === 'Laurent Essai').signee, false);
});

test('les mots du bien : sans les mots de forme ni le nom du client', () => {
  assert.deepEqual(motsDuBien('V2-LOI_LURE_Louis_Vidal.docx', 'Louis VIDAL'), ['lure']);
  assert.deepEqual(motsDuBien("Lettre d'intention d'achat - Sabine Perdereau - Draguignan", 'Sabine PERDEREAU'), ['draguignan']);
});

test('le CSV : guillemets doublés et virgules dans les guillemets', () => {
  const [r] = lireCsv('a,b\n"x, ""y""",z');
  assert.equal(r.a, 'x, "y"'); assert.equal(r.b, 'z');
});

test("sans export déposé, le premier export livré avec le code : des dates et « signée », rien d'autre", async () => {
  const fs = await import('fs');
  const depart = JSON.parse(fs.readFileSync(new URL('./offres-yousign-depart.json', import.meta.url), 'utf8'));
  assert.ok(depart.offres.length > 0);
  for (const o of depart.offres) assert.deepEqual(Object.keys(o).sort(), ['envoi', 'signee', 'versions']);
  // Du 13 nov. au 13 déc. 2026 : les 5 LOI comptées avec Jules.
  assert.equal(depart.offres.filter((o) => o.signee && o.envoi >= '2026-11-13' && o.envoi <= '2026-12-13').length, 5);
});
