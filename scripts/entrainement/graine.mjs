// La graine du terrain d'entraînement : un dossier et un projet fictifs, complets, dans la base séparée (jamais la vraie).
// Lancée par scripts/entrainement/terrain.mjs, sous la garde (réseau coupé). Le dossier reprend le dossier de
// démonstration du code (src/components/preanalyse/dossierDemo.js, inventé), avec ses pièces lues et une valeur fictive
// sur chaque ligne des grilles ; le projet naît par la fonction de l'app (creerProjetDepuisDeal), comme au clic.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';

if (!process.env.KLOCKA_DATA_DIR || !process.env.KLOCKA_ENTRAINEMENT) throw new Error('Graine : seulement dans le terrain d\'entraînement.');
const { Records, Meta, CHEMIN_UPLOADS, DATA_DIR } = await import('../../server/db.js');
if (!path.resolve(DATA_DIR).startsWith(path.resolve(process.env.KLOCKA_ENTRAINEMENT))) throw new Error(`Graine : la base ${DATA_DIR} n'est pas celle du terrain.`);

const { dossierDemo } = await import('../../src/components/preanalyse/dossierDemo.js');
const { pdfSimple } = await import('../../server/mandataire-exemples.js');
const { GRILLES } = await import('../../server/deal/grilles.js');

const ADMIN = 'admin@klocka.local';
const admin = Records.findBy('User', 'email', ADMIN) || Records.create('User', { email: ADMIN, full_name: 'Essai (terrain)', role: 'admin', etape_actuelle: 5 });

let dealId = Meta.get('terrain_deal_id');
if (!dealId || !Records.findBy('Deal', 'deal_id', dealId)) {
  dealId = randomUUID();
  // Les pièces : un PDF d'une page chacune, et ce que l'analyse y aurait lu (une valeur inventée par ligne de grille).
  const PIECES = [
    { type: 'bail', nom: 'bail-commercial.pdf', grille: 'bail' },
    { type: 'quittances', nom: 'quittances-2026.pdf', grille: 'quittances' },
    { type: 'pv_ag', nom: 'pv-ag-2025.pdf', grille: 'pv_ag' },
    { type: 'rcp', nom: 'reglement-copropriete.pdf', grille: 'rcp' },
    { type: 'diagnostics', nom: 'diagnostics.pdf', grille: 'diagnostics' },
    { type: 'taxe_fonciere', nom: 'taxe-fonciere-2025.pdf', grille: 'taxe_fonciere' },
  ];
  const VALEURS = {
    type_bail: 'Bail commercial 3/6/9', echeance: 'du 01/07/2021 au 30/06/2030', parties: 'SCI Victor Hugo Invest (bailleur) / SARL Optique Presqu\'île (preneur)',
    loyer_signature: '28 000 € HT HC par an', tva: 'NON', indexation: 'ILC, annuelle', depot: '7 000 €, soit 3 mois de loyer', loyer_hc_ht: '2 333 € par mois',
    provision: '150 € par mois', dpe: 'D', quote_part: '4,2 %', travaux_votes: 'Ravalement de façade, 82 000 €', impayes: 'Aucun',
  };
  const documents = [];
  const docs = {};
  for (const p of PIECES) {
    const id = randomUUID();
    const fichier = `terrain-${p.type}.pdf`;
    fs.writeFileSync(path.join(CHEMIN_UPLOADS, fichier), pdfSimple([`Piece fictive du terrain d'entrainement : ${p.nom}`]));
    documents.push({ id, nom: p.nom, url: `/uploads/${fichier}`, mime: 'application/pdf', ajoute_le: '2026-12-01T09:00:00.000Z' });
    const criteres = GRILLES[p.grille]?.criteres || [];
    const valeurs = Object.fromEntries(criteres.map((c) => [c.id, { valeur: VALEURS[c.id] || `Exemple : ${c.libelle}`, page: 1, citation: `Exemple (${p.nom})` }]));
    docs[id] = { type: p.type, par: 'terrain', extraction: { statut: 'fait', le: '2026-12-01T09:05:00.000Z' }, valeurs };
  }
  const { lots, ...reste } = dossierDemo;
  Records.create('Deal', {
    ...reste,
    deal_id: dealId,
    nom: 'Optique Presqu\'île - Lyon 2e (terrain)',
    cree_le: new Date().toISOString(),
    cree_par: ADMIN,
    responsables: [ADMIN],
    dossier_doc_id: null,
    projet_id: null,
    terrain: true,
    lots: lots.map((l) => ({ ...l, lot: { ...l.lot } })),
    documents_espace: documents,
    analyse_pieces: { docs },
  });
  Meta.set('terrain_deal_id', dealId);
}

const deal = Records.findBy('Deal', 'deal_id', dealId);
if (!deal.projet_id || !Records.get('Project', deal.projet_id)) {
  const { creerProjetDepuisDeal } = await import('../../server/deal/projet.js');
  const r = creerProjetDepuisDeal(dealId, 0, admin);
  if (!r.ok) throw new Error(`Projet : ${r.error}`);
  Records.update('Project', r.project.id, {
    description: 'Local commercial fictif en rez-de-chaussée, loué à un opticien. Projet du terrain d\'entraînement.',
    statut_bail: 'occupe', type_bien: 'Local commercial',
  });
}

// Le dossier de démonstration porte des chiffres écrits à la main : le serveur les recalcule une fois, comme après une
// saisie, pour que l'exploration parte d'un état qu'aucun premier enregistrement ne vient bouleverser.
if (!Meta.get('terrain_recalcule')) {
  const { reevaluerLot } = await import('../../server/deal/index.js');
  const r = await reevaluerLot(dealId, 0, {});
  if (r.error) throw new Error(`Recalcul : ${r.error}`);
  const { projetSuitLeDossier } = await import('../../server/deal/projet.js');
  await projetSuitLeDossier(dealId, admin);
  Meta.set('terrain_recalcule', new Date().toISOString());
}

// Une session d'une journée pour le navigateur du terrain.
const token = randomBytes(32).toString('hex');
Records.create('Session', { token, user_email: ADMIN, expires_at: new Date(Date.now() + 24 * 3600e3).toISOString(), renouvelee_le: new Date().toISOString(), fenetre: false });
fs.writeFileSync(path.join(process.env.KLOCKA_ENTRAINEMENT, 'jeton.txt'), token);
const d = Records.findBy('Deal', 'deal_id', dealId);
console.log(JSON.stringify({ deal_id: dealId, projet_id: d.projet_id, base: DATA_DIR }));
process.exit(0);
