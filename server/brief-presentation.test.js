import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Une base jetable : sans elle, chaque npm test laissait deux projets « Murs essai brief » dans la vraie base
// (retirés le 28 déc. 2026 à la demande de Jules).
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-brief-'));

test('les points à préparer : budget dépassé, crainte, avis réservé sur un autre projet', async () => {
  const { pointsAPreparer } = await import('./brief-presentation.js');
  const pts = pointsAPreparer({
    prix: 700000, budget: 650000,
    moments: [{ sorte: 'crainte', titre: 'La vacance du local' }, { sorte: 'interet', titre: 'La santé' }],
    deja: [{ nom: '55 rue des Poteaux', avis: 'réservé', dit: 'Rendement sous ses 6,5 %.' }],
  });
  assert.match(pts[0], /dépasse son budget/);
  assert.ok(pts.some((t) => /la vacance du local/.test(t)));
  assert.ok(pts.some((t) => /Réservé sur 55 rue des Poteaux/.test(t)));
  assert.match(pointsAPreparer({ prix: 500000, budget: null })[0], /pas noté/);
});

test("assigner un client à un projet prépare un brief pour celui qui assigne, lu une fois, puis plus dans la carte", async () => {
  const { Records } = await import('./db.js');
  const { noterAssignations } = await import('./assignations-projets.js');
  const B = await import('./brief-presentation.js');
  const p = Records.create('Project', { titre: 'Murs essai brief', prix_acquisition: 400000, essai_brief: true });
  const apres = { ...p, client_emails: ['client.brief@exemple.fr'] };
  try {
    noterAssignations(p, apres, 'nora.brief@klocka.immo');
    const a = B.briefsALire('nora.brief@klocka.immo');
    assert.equal(a.length, 1);
    assert.equal(a[0].projet, 'Murs essai brief');
    const lire = { twentyConfigure: () => false };
    const b = await B.ouvrirBrief(a[0].id, { email: 'nora.brief@klocka.immo' }, { lire });
    assert.equal(b.projet.prix, '400 k€');
    assert.equal(B.briefsALire('nora.brief@klocka.immo').length, 0);
    // Réassigné dans la semaine : pas de second brief tant que le premier n'est pas lu ; lu, un nouveau.
    noterAssignations(p, apres, 'nora.brief@klocka.immo');
    assert.equal(B.briefsALire('nora.brief@klocka.immo').length, 1);
  } finally {
    Records.update('Project', p.id, { essai: true });
    for (const x of Records.filter('BriefPresentation', { projet_id: p.id })) Records.update('BriefPresentation', x.id, { essai: true, lu_le: x.lu_le || new Date().toISOString() });
    for (const x of Records.filter('AssignationProjet', { projet_id: p.id })) Records.update('AssignationProjet', x.id, { essai: true });
  }
});

test('le bouton « Brief » de la fiche client : le même brief à la demande, sans rien enregistrer', async () => {
  const { Records } = await import('./db.js');
  const B = await import('./brief-presentation.js');
  const p = Records.create('Project', { titre: 'Murs essai bouton brief', prix_acquisition: 500000, essai: true });
  const lire = {
    twentyConfigure: () => true,
    lire: async (_t, id) => (id === 'c-essai-brief' ? { id, name: 'Client Essai', budget: 450000, eMail: { primaryEmail: 'client.bouton@exemple.fr' } } : null),
    trouver: async () => null,
  };
  const avant = Records.list('BriefPresentation').length;
  const parFiche = await B.briefDuProjet({ projet_id: p.id, cle: 'twenty:clients:c-essai-brief' }, { lire });
  assert.equal(parFiche.projet.prix, '500 k€');
  assert.equal(parFiche.client.nom, 'Client Essai');
  assert.equal(parFiche.client.email, 'client.bouton@exemple.fr');
  assert.match(parFiche.points[0], /dépasse son budget/);
  const parAdresse = await B.briefDuProjet({ projet_id: p.id, email: 'Client.Bouton@exemple.fr' }, { lire: { twentyConfigure: () => false } });
  assert.equal(parAdresse.client.email, 'client.bouton@exemple.fr');
  assert.equal(await B.briefDuProjet({ projet_id: 'inconnu', email: 'a@b.fr' }, { lire }), null);
  assert.equal(await B.briefDuProjet({ projet_id: p.id }, { lire }), null);
  assert.equal(Records.list('BriefPresentation').length, avant);
});
