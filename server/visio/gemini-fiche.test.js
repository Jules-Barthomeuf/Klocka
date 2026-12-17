// La fiche d'un client remplie par ses rendez-vous (17 déc. 2026) : un faux modèle, une fausse ligne de Twenty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Records } from '../db.js';
import { champsTwenty, consigneFiche, remplirDepuisRendezVous, texteDesNotes } from './gemini-fiche.js';

const notes = { accroche: 'Profil validé', resume: [{ titre: 'Moyens', texte: '150 000 € de liquidités.' }], decisions: ['Mandat simple'], etapes: [{ qui: 'Paul', texte: 'Envoyer le lien' }], details: [{ titre: 'Profil', texte: 'Infirmier à Bordeaux.' }] };

test('champsTwenty : seulement les cases vides, jamais le revenu', () => {
  const p = champsTwenty({ budget: 400000, apport: 50000, ville: 'Bordeaux', metier: 'Infirmier', patrimoine: 'Un appartement', revenus_mensuels: 2000 },
    { budget: null, fondPropre: 30000, lieuDeRecherche: '', fonction: null, patrimoine: '', revenu: null });
  assert.deepEqual(p, { budget: 400000, lieuDeRecherche: 'Bordeaux', fonction: 'Infirmier', patrimoine: 'Un appartement' });
});

test('consigneFiche : les notes, le type et l’ancien résumé', () => {
  const s = { client_nom: 'Alice', type: 'presentation', debut: '2027-01-08T13:00:00Z', notes };
  assert.match(texteDesNotes(s), /Décisions : Mandat simple/);
  const c = consigneFiche(s, { ancien: 'Cherche à Lyon.' });
  assert.match(c, /présentation de projets/);
  assert.match(c, /Cherche à Lyon\./);
  assert.match(c, /Infirmier à Bordeaux/);
});

test('remplirDepuisRendezVous : une seule lecture, le résumé et Twenty remplis, le résumé écrit à la main gardé', async () => {
  const id = `essai-${Date.now()}`;
  const s = Records.create('SeanceVisio', { essai: true, source: 'gemini', client_twenty_id: id, client_nom: 'Alice Essai', debut: '2027-01-08T13:00:00Z', type: 'decouverte', notes, repliques: [] });
  let appels = 0;
  const ecrits = [];
  const lire = async () => { appels += 1; return { r: { resume: 'Alice — infirmière, cherche des murs.', budget: 300000, apport: null, revenus_mensuels: 2000, ville: 'Bordeaux', metier: null, patrimoine: null, objectif: 'Revenus', projets: [] }, cout: 0.0004 }; };
  const twenty = { lire: async () => ({ budget: null, fondPropre: 20000, lieuDeRecherche: 'Paris' }), modifier: async (x, v) => { ecrits.push([x, v]); } };
  const r = await remplirDepuisRendezVous(s.id, null, { lire, twenty });
  assert.equal(r.fait, true);
  assert.deepEqual(r.twenty, ['budget']);
  assert.deepEqual(ecrits, [[id, { budget: 300000 }]]);
  const f = Records.findBy('FicheDossier', 'cle', `twenty:clients:${id}`);
  assert.equal(f.resume, 'Alice, infirmière, cherche des murs.');
  assert.equal(f.resume_source, 'haiku-rendez-vous');
  // Une seconde fois : rien n'est relu.
  assert.equal((await remplirDepuisRendezVous(s.id, null, { lire, twenty })).raison, 'deja');
  assert.equal(appels, 1);
  // Un autre rendez-vous, mais le résumé a été écrit à la main : il reste.
  Records.update('FicheDossier', f.id, { resume: 'Écrit par Jules', resume_source: 'main' });
  const s2 = Records.create('SeanceVisio', { essai: true, source: 'gemini', client_twenty_id: id, client_nom: 'Alice Essai', debut: '2027-02-01T13:00:00Z', type: 'presentation', notes, repliques: [] });
  const r2 = await remplirDepuisRendezVous(s2.id, null, { lire, twenty });
  assert.equal(r2.resume, false);
  assert.equal(Records.get('FicheDossier', f.id).resume, 'Écrit par Jules');
});

test('remplirDepuisRendezVous : sans client de Twenty, aucune lecture', async () => {
  const s = Records.create('SeanceVisio', { essai: true, source: 'gemini', client_nom: 'Personne', notes, repliques: [] });
  let appels = 0;
  const r = await remplirDepuisRendezVous(s.id, null, { lire: async () => { appels += 1; return { r: {} }; } });
  assert.equal(r.raison, 'sans client');
  assert.equal(appels, 0);
});
