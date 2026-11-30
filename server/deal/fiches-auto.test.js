// La fiche qui arrive devient un dossier toute seule : ce qui est une fiche,
// ce qui est un complément, et les doublons. Sans Gmail ni modèle.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-fiches-auto-'));
const { Records, Meta } = await import('../db.js');
const { nomDitFiche, parleDUnBien, piecesFiche, dossierDeLaConversation, porteUneFiche, estUneNouvelleFiche, doublonDe, preanalyserLesNouvellesFiches } = await import('./fiches-auto.js');
const { rattacherMailsOrphelins } = await import('./veille-mails.js');

const piece = (nom) => ({ nom, piece_id: `p-${nom}` });

test('la fiche est un PDF ou un Word qui n\'est pas un document de dossier', () => {
  const noms = (m) => piecesFiche(m).map((p) => p.nom);
  assert.deepEqual(noms({ pieces_jointes: [piece('Fiche_produit_358147.pdf'), piece('image001.png'), piece('logo.pdf')] }), ['Fiche_produit_358147.pdf']);
  assert.deepEqual(noms({ pieces_jointes: [piece('BAIL_COM_2024.pdf'), piece('PV AG 2023.pdf'), piece('6902 (DIAG DT).pdf'), piece('DPE.pdf')] }), []);
  assert.deepEqual(noms({ pieces_jointes: [piece('Teaser murs Lyon.docx'), piece('photo.jpg')] }), ['Teaser murs Lyon.docx']);
});

test('une fiche fait un dossier, sauf si elle continue la conversation d\'un dossier', () => {
  const fiche = { id: 'x', objet: 'Murs occupés par un glacier', de_email: 'agent@agence.fr', pieces_jointes: [piece('fiche.pdf')], deal_id: null };
  const deals = [{ deal_id: 'd1' }];
  assert.equal(estUneNouvelleFiche(fiche), true);
  // Un « Re: » ne suffit pas : il faut répondre à un de nos mails.
  assert.equal(estUneNouvelleFiche({ ...fiche, objet: 'Re: Opportunité murs glacier' }, { deals }), true);
  const envois = [{ deal_id: 'd1', subject: 'Klocka - Intérêt pour votre local', to: 'agent@agence.fr', thread_id: 't9' }];
  assert.equal(estUneNouvelleFiche({ ...fiche, objet: 'RE : Klocka - Intérêt pour votre local' }, { envois, deals }), false);
  assert.equal(estUneNouvelleFiche({ ...fiche, thread_id: 't9' }, { envois, deals }), false);
  assert.equal(estUneNouvelleFiche({ ...fiche, thread_id: 't1' }, { mails: [{ id: 'y', thread_id: 't1', deal_id: 'd1' }], deals }), false);
  assert.equal(estUneNouvelleFiche({ ...fiche, objet: 'Fwd: doc complémentaire pour mur mirabeau nice' }), false);
  assert.equal(estUneNouvelleFiche({ ...fiche, deal_id: 'd1' }), false);
  assert.equal(estUneNouvelleFiche({ ...fiche, preanalyse_auto: { essais: 2 } }), false, 'deux échecs : on laisse au dashboard');
  assert.equal(estUneNouvelleFiche({ ...fiche, pieces_jointes: [] }), false);
  // Un dossier archivé ne retient plus sa conversation.
  assert.equal(dossierDeLaConversation({ ...fiche, thread_id: 't9' }, { envois, deals: [{ deal_id: 'd1', archived: true }] }), null);
});

test('la même fiche arrivée dans une autre boîte rejoint le premier dossier', () => {
  const maintenant = Date.parse('2026-09-24T12:00:00Z');
  const mails = [
    { id: 'm1', date: '2026-09-23T18:00:00Z', pieces_jointes: [piece('Fiche_produit_358147.pdf')], deal_id: 'd1' },
    { id: 'm2', date: '2026-09-24T11:00:00Z', pieces_jointes: [piece('fiche_produit_358147.PDF')] },
  ];
  const deals = [{ deal_id: 'd1', source_mail: { mail_recu_id: 'm1' } }];
  assert.equal(doublonDe(mails[1], { mails, deals, maintenant }), 'd1');
  assert.equal(doublonDe({ id: 'm3', pieces_jointes: [piece('autre.pdf')] }, { mails, deals, maintenant }), null);
  assert.equal(doublonDe(mails[1], { mails, deals, maintenant: Date.parse('2026-10-30T12:00:00Z') }), null, 'au-delà de quatorze jours, c\'est une nouvelle fiche');
});

test('la passe : une fiche nouvelle devient un dossier nommé, avant tout rattachement', async () => {
  const maintenant = new Date();
  Meta.set('mail.preanalyse_auto.depuis', new Date(maintenant - 3600000).toISOString());
  // Un agent qui a déjà un dossier ouvert : sa nouvelle fiche fait un nouveau dossier.
  Records.create('Deal', { deal_id: 'ancien', contact_agent_email: 'agent@agence.fr', statut: 'documents_recus', lots: [] });
  const fiche = Records.create('MailRecu', { compte: 'jules.b@klocka.immo', de_email: 'agent@agence.fr', objet: 'Glacier Reaumur', date: new Date(maintenant - 60000).toISOString(), pieces_jointes: [piece('Fiche_produit_358147.pdf')], deal_id: null });
  Records.create('MailRecu', { compte: 'jules.b@klocka.immo', de_email: 'agent@agence.fr', objet: 'Re: le bail', date: new Date(maintenant - 30000).toISOString(), pieces_jointes: [piece('bail.pdf')], deal_id: null });
  Records.create('MailRecu', { compte: 'jules.b@klocka.immo', de_email: 'vieux@agence.fr', objet: 'Fiche d\'avant', date: new Date(maintenant - 2 * 3600000).toISOString(), pieces_jointes: [piece('ancienne.pdf')], deal_id: null });

  const appels = [];
  const preanalyser = async (mail, opts) => {
    appels.push({ mail: mail.id, contact: opts.contactEmail });
    const d = Records.create('Deal', { deal_id: 'nouveau', lots: [{ lot: { locataire_nom: { valeur: null }, locataire_activite: { valeur: 'glacier' }, adresse: { valeur: { ville: 'Paris 2e' } } } }], suivi: [], source_mail: { mail_recu_id: mail.id } });
    Records.update('MailRecu', mail.id, { deal_id: d.deal_id });
    return { deal_id: d.deal_id };
  };
  const bilan = await preanalyserLesNouvellesFiches({ actif: true, preanalyser, maintenant });
  assert.equal(bilan.crees, 1);
  assert.deepEqual(appels, [{ mail: fiche.id, contact: undefined }], 'seule la fiche nouvelle, reçue après la mise en route');
  const d = Records.findBy('Deal', 'deal_id', 'nouveau');
  assert.equal(d.nom, 'Glacier - Paris 2e');
  assert.ok(d.suivi.some((s) => s.type === 'preanalyse_auto'));
  assert.equal(bilan.lignes[0].dossier, 'Glacier - Paris 2e');

  // Un second passage ne refait rien.
  assert.equal((await preanalyserLesNouvellesFiches({ actif: true, preanalyser, maintenant })).crees, 0);
});

test('une fiche transférée par l\'équipe n\'a pas d\'agent, et un échec est retenté une fois', async () => {
  const maintenant = new Date();
  const m = Records.create('MailRecu', { compte: 'sourcing@klocka.immo', de_email: 'jules.b@klocka.immo', interne: true, objet: 'Fwd: murs Nice', date: new Date(maintenant - 1000).toISOString(), pieces_jointes: [piece('Gambetta_122_mur.pdf')], deal_id: null });
  let contact = 'pas appelé';
  let essais = 0;
  const rate = async (mail, opts) => { contact = opts.contactEmail; essais += 1; throw new Error('PDF illisible'); };
  const b1 = await preanalyserLesNouvellesFiches({ actif: true, preanalyser: rate, maintenant });
  assert.equal(contact, null);
  assert.equal(b1.crees, 0);
  assert.match(b1.erreurs[0], /PDF illisible/);
  await preanalyserLesNouvellesFiches({ actif: true, preanalyser: rate, maintenant });
  await preanalyserLesNouvellesFiches({ actif: true, preanalyser: rate, maintenant });
  assert.equal(essais, 2, 'deux essais, puis la fiche reste au dashboard');
  assert.equal(Records.get('MailRecu', m.id).preanalyse_auto.essais, 2);
});

test('éteinte, la passe ne fait rien', async () => {
  const b = await preanalyserLesNouvellesFiches({ actif: false, preanalyser: async () => { throw new Error('pas appelé'); } });
  assert.equal(b.crees, 0);
});

test('le rattachement par l\'agent ne prend jamais une fiche : elle fait un nouveau dossier', async () => {
  const agent = 'jules.btmf@gmail.com';
  Records.create('Deal', { deal_id: 'lyon-aout', contact_agent_email: agent, statut: 'documents_recus', lots: [] });
  Records.create('EmailLog', { deal_id: 'lyon-aout', subject: 'Klocka - Intérêt pour votre local commercial à Lyon (69009)', to: agent, thread_id: 'fil-lyon', sent_at: '2026-08-16T10:35:34Z' });
  const fiche = Records.create('MailRecu', { de_email: agent, objet: 'Glacier Reaumur', date: new Date().toISOString(), thread_id: 'fil-glacier', pieces_jointes: [piece('Fiche_produit_358147.pdf')], deal_id: null });
  const reponse = Records.create('MailRecu', { de_email: agent, objet: 'Re: Klocka - Intérêt pour votre local commercial à Lyon (69009)', date: new Date().toISOString(), thread_id: 'fil-lyon', pieces_jointes: [piece('Dossier complet.pdf')], deal_id: null });
  const bail = Records.create('MailRecu', { de_email: agent, objet: 'le bail', date: new Date().toISOString(), pieces_jointes: [piece('BAIL_2024.pdf')], deal_id: null });
  const texte = Records.create('MailRecu', { de_email: agent, objet: 'petite question', texte: 'le locataire est bien en place', date: new Date().toISOString(), pieces_jointes: [], deal_id: null });

  await rattacherMailsOrphelins();
  assert.equal(Records.get('MailRecu', fiche.id).deal_id, null, 'la fiche reste libre pour un nouveau dossier');
  assert.equal(Records.get('MailRecu', reponse.id).deal_id, 'lyon-aout', 'la réponse à notre mail entre dans son dossier, même avec un PDF');
  assert.equal(Records.get('MailRecu', bail.id).deal_id, 'lyon-aout', 'un bail de l\'agent suit l\'agent');
  assert.equal(Records.get('MailRecu', texte.id).deal_id, 'lyon-aout', 'un mail sans fiche suit l\'agent');
  assert.equal(porteUneFiche(Records.get('MailRecu', fiche.id)), true);
});

// Le cas de Nora (30 nov. 2026, Jules) : trois fiches du même agent, trois dossiers, puis les pièces de chacun dans trois
// mails à part. Sans fil ni sujet commun, le plus récent dossier les prenait toutes.
test('un agent qui a plusieurs dossiers ouverts : ses mails hors fil ne se rattachent à aucun', async () => {
  const agent = 'agent.trois@exemple.fr';
  for (const id of ['brest-1', 'brest-2', 'brest-3']) Records.create('Deal', { deal_id: id, contact_agent_email: agent, statut: 'analyse', lots: [] });
  const mails = ['Documents rue de Siam', 'Documents Kerinou', 'Docs Recouvrance'].map((objet) => Records.create('MailRecu', { de_email: agent, objet, date: new Date().toISOString(), pieces_jointes: [piece('BAIL.pdf')], deal_id: null }));
  await rattacherMailsOrphelins();
  for (const m of mails) assert.equal(Records.get('MailRecu', m.id).deal_id, null);
});

// La détection reprise (19 oct. 2026, Jules : « ça ne détecte pas bien ce qu'est une fiche commerciale »).
test('un nom qui dit la fiche l\'emporte ; devis, CV, mandat, présentation d\'agence n\'en sont pas', () => {
  const noms = (m) => piecesFiche(m).map((p) => p.nom);
  // « vente » ou « loyer » dans le nom d'une fiche n'en font ni un acte ni une quittance.
  assert.deepEqual(noms({ pieces_jointes: [piece('Fiche vente murs Lorient.pdf'), piece('Présentation local loyer 24k.pdf')] }), ['Fiche vente murs Lorient.pdf', 'Présentation local loyer 24k.pdf']);
  assert.deepEqual(noms({ pieces_jointes: [piece('Devis travaux.pdf'), piece('CV Paul.pdf'), piece('Mandat de vente.pdf'), piece('Présentation agence Robic.pdf'), piece('Facture 1234.pdf'), piece('Attestation assurance.pdf')] }), []);
  assert.equal(nomDitFiche(piece('Teaser_murs_Nice.pdf')), true);
  assert.equal(nomDitFiche(piece('scan001.pdf')), false);
});

test('un PDF au nom muet n\'est une fiche que si le mail parle d\'un bien à vendre', () => {
  const muet = { pieces_jointes: [piece('scan001.pdf')] };
  assert.equal(porteUneFiche({ ...muet, objet: 'Document', texte: 'Bonjour, voici le document signé.' }), false);
  assert.equal(porteUneFiche({ ...muet, objet: 'Murs occupés à Lorient', texte: 'Local loué à la MACSF, rendement 6,5 %.' }), true);
  assert.equal(parleDUnBien({ objet: 'Réunion jeudi', texte: 'On se voit à 10 h.' }), false);
  // Un nom qui dit la fiche suffit, même sans un mot du bien.
  assert.equal(porteUneFiche({ pieces_jointes: [piece('Fiche_produit_1.pdf')], objet: 'Pour vous', texte: '' }), true);
});
