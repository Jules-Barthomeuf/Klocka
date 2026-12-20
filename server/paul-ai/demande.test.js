// Les demandes reçues sur WhatsApp (19 déc. 2026) : le résultat lu, la question si ce n'est pas sûr, les outils en lecture.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-demande-'));
process.env.ANTHROPIC_API_KEY = '';
const D = await import('./demande.js');
const L = await import('../llm.js');
const jules = { email: 'jules.b@klocka.immo', role: 'admin', full_name: 'Jules' };

test('le bloc résultat : fait, question, ou texte libre', () => {
  const fait = D.lireResultat('…\n<resultat>{"statut":"fait","constat":"Loyer 28 800 € contre 27 500 € au simulateur.","brouillon":"Oui, conforme.","question":"","choix":[],"suite":"Mettre à jour le simulateur"}</resultat>');
  assert.equal(fait.statut, 'fait');
  assert.equal(fait.brouillon, 'Oui, conforme.');
  assert.equal(fait.suite, 'Mettre à jour le simulateur');
  const q = D.lireResultat('<resultat>{"statut":"question","constat":"Deux dossiers à Lorient.","brouillon":"x","question":"Lequel ?","choix":["MACSF","Galaxy","a","b","c"]}</resultat>');
  assert.equal(q.statut, 'question');
  assert.equal(q.brouillon, '', 'pas de brouillon sur une question');
  assert.equal(q.choix.length, 4);
  assert.equal(D.lireResultat('Texte sans bloc').constat, 'Texte sans bloc');
});

test('la consigne et le message : BP = simulateur, la proposition précédente et la consigne de l\'équipe', () => {
  const c = D.consigneDemande({ nom: 'Jules', texteProfil: 'PROFIL' });
  assert.match(c, /BP, c'est le simulateur/);
  assert.match(c, /PROFIL/);
  const m = D.messageDemande({ titre: 'Paul', fil: 'f', auteur: 'Paul', demande: 'Compare à la LOI', precedent: { constat: 'a' }, consigne: 'va dans la data room' });
  assert.match(m, /Compare à la LOI/);
  assert.match(m, /va dans la data room/);
  assert.equal(D.OUTILS_DEMANDE.some((n) => /noter|pousser|envoyer|creer|preparer/.test(n)), false);
});

test('traiter : une réponse du modèle devient le résultat', async () => {
  L.brancherClientAgentPourTests({ messages: { create: async () => ({ usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: '<resultat>{"statut":"fait","constat":"c","brouillon":"b","choix":[]}</resultat>' }] }) } });
  const r = await D.traiterDemande(jules, { titre: 'Paul', fil: 'x', auteur: 'Paul', demande: 'Compare' });
  assert.equal(r.ok, true);
  assert.equal(r.brouillon, 'b');
  assert.equal((await D.traiterDemande(jules, { demande: ' ' })).ok, false);
});

test('modifier : une écriture est proposée, pas faite ; appliquée au Oui de la même personne seulement', async () => {
  assert.match(D.libelleAction({ name: 'modifier_projet', input: { projet_id: 'p', changements: [{ champ: 'sim_loyer_initial_ht', valeur: 28000, raison: 'le client hésite' }] } }), /Loyer du simulateur.*28.000/);
  assert.match(D.refusAvant({ name: 'modifier_projet', input: { changements: [{ champ: 'sim_loyer_initial_ht', valeur: 28000 }] } }), /Source manquante/);
  let tour = 0;
  L.brancherClientAgentPourTests({ messages: { create: async () => {
    tour += 1;
    if (tour === 1) return { usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'noter_bien', input: { projet_id: 'introuvable', texte: 'le client hésite' } }] };
    return { usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: '<resultat>{"statut":"fait","constat":"c","brouillon":"C\'est noté.","choix":[]}</resultat>' }] };
  } } });
  const r = await D.traiterDemande(jules, { titre: 'Paul', fil: 'x', auteur: 'Paul', demande: 'Note que le client hésite' });
  assert.deepEqual(r.actions, ['Note sur le bien : « le client hésite »']);
  assert.ok(r.actions_id);
  assert.equal((await D.appliquerActions({ email: 'autre@klocka.immo', role: 'admin' }, r.actions_id)).ok, false, "pas la sienne");
  assert.equal((await D.appliquerActions(jules, 'inconnu')).ok, false);
});
