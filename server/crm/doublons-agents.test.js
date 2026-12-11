import test from 'node:test';
import assert from 'node:assert/strict';
import { groupesDoublons, planFusion, spocReuni } from './doublons-agents.js';

const tel = (n) => ({ primaryPhoneNumber: n, primaryPhoneCountryCode: 'FR', primaryPhoneCallingCode: '+33', additionalPhones: [] });
const mail = (m) => ({ primaryEmail: m, additionalEmails: [] });

test('même personne par téléphone ou mail, la plus ancienne gardée, le reste réuni', () => {
  const g = groupesDoublons([
    { id: 'a', prenom: 'Lucien', name: 'Lucien ISART', telephone: tel('674975448'), eMail: mail('contact@x.fr'), mondayCreeLe: '2025-09-15', spoc: 'Maxime Pama', fichesRecues: 2 },
    { id: 'b', name: 'Lucien ISART', telephone: tel('0674975448'), eMail: mail('isart@x.fr'), createdAt: '2026-11-09', fichesRecues: 7, statut: 'NE_PLUS_APPELER' },
  ]);
  assert.equal(g.length, 1);
  const { garde, autres, valeurs } = planFusion(g[0]);
  assert.equal(garde.id, 'a');
  assert.deepEqual(autres.map((x) => x.id), ['b']);
  assert.deepEqual(valeurs.eMail, { primaryEmail: 'contact@x.fr', additionalEmails: ['isart@x.fr'] });
  assert.equal(valeurs.fichesRecues, 7);
  assert.equal(valeurs.statut, 'NE_PLUS_APPELER');
  assert.equal(valeurs.telephone, undefined);
});

test("un standard d'agence partagé par deux personnes n'est pas un doublon ; les essais sont laissés", () => {
  assert.equal(groupesDoublons([
    { id: 'a', prenom: 'Ornella', name: 'Ornella Montella', entreprise: 'ATC', telephone: tel('667452233') },
    { id: 'b', prenom: 'Valérie', name: 'Valérie MANIN', entreprise: 'ATC', telephone: tel('667452233') },
    { id: 'c', name: '(test) Accueil', telephone: tel('612345678') },
    { id: 'd', name: '(test) Accueil (copie)', telephone: tel('612345678') },
  ]).length, 0);
});

test("la ligne de la personne est gardée plutôt que celle de l'agence", () => {
  const [g] = groupesDoublons([
    { id: 'ag', name: 'Antigone Immobilier', entreprise: 'Antigone Immobilier', telephone: tel('673910699'), createdAt: '2026-12-01' },
    { id: 'p', name: 'Viktoriya BAZARBAEVA', telephone: tel('673910699'), createdAt: '2026-12-02' },
  ]);
  assert.equal(planFusion(g).garde.id, 'p');
});

test("le SPOC posé à toute l'équipe cède la place au vrai analyste", () => {
  assert.equal(spocReuni([{ spoc: 'JulesB, Nora LORINQUER, Coralie GUILLAUD, Maxime Pama' }, { spoc: 'Coralie GUILLAUD' }]), 'Coralie GUILLAUD');
  assert.equal(spocReuni([{ spoc: 'JulesB, Nora LORINQUER, Coralie GUILLAUD, Maxime Pama' }, { spoc: '' }]), 'JulesB, Nora LORINQUER, Coralie GUILLAUD, Maxime Pama');
});
