import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attendApres, derniersContacts, echeancesDuContrat, friseDuDeal, joursPerdusParNous, limiteDuPret, nomCourt, roleDuTexte, titreDuDeal, villeDuDeal } from './fiche-deal-calcul.js';
import { ordonner, prioriteDe, valeursPromesse } from './promesses-deals.js';
import { ligneChangee, valeursDuSuivi } from './suivi-deals.js';

const J = '2026-12-21';

test('le titre : initiale et nom, puis la ville', () => {
  assert.equal(nomCourt('Christophe LEPAS'), 'C. Lepas');
  assert.equal(nomCourt('Tony & Aurélie Pitiot'), 'Tony & Aurélie Pitiot');
  assert.equal(villeDuDeal({ bien: '12 rue du Port, 56100 Lorient, France' }), 'Lorient');
  assert.equal(villeDuDeal({ nom: 'LEPAS - LORIENT' }), 'Lorient');
  assert.equal(titreDuDeal({ clients: 'Christophe Lepas', bien: '12 rue du Port 56100 Lorient' }), 'C. Lepas - Lorient');
  assert.equal(titreDuDeal({}), 'Client à préciser');
});

test('les jours perdus par nous : nos retards seulement, un jour compté une fois', () => {
  assert.equal(joursPerdusParNous([
    { cote: 'nous', echeance: '2026-12-18' }, { cote: 'nous', echeance: '2026-12-19' },
    { cote: 'eux', echeance: '2026-12-01' }, { cote: 'nous', echeance: '2026-12-01', faite_le: '2026-12-03' },
    { cote: 'nous', echeance: '2026-11-01', annulee: true },
  ], J), 5);
  assert.equal(joursPerdusParNous([{ cote: 'nous', echeance: '2026-12-24' }], J), 0);
});

test('les échéances : celles de l\'étape, le prêt à 45 jours du compromis, une estimée passée se tait', () => {
  const e = { validite: '2027-01-16', exclusivite: '2026-12-10', source: 'estimees', saisies: ['validite'] };
  assert.deepEqual(echeancesDuContrat({ statut: 'LOI_EN_COURS', e }, J).map((x) => x.cle), ['validite']);
  assert.deepEqual(limiteDuPret({ date_compromis: '2026-12-01' }), { date: '2027-01-15', estimee: true });
  assert.deepEqual(echeancesDuContrat({ statut: 'COMPROMIS', e, pret: '2026-12-10', date_acte: '2027-03-01' }, J).map((x) => [x.cle, x.estimee]), [['pret', false], ['acte', false]]);
  assert.deepEqual(echeancesDuContrat({ statut: 'FINALISEE', e, date_compromis: '2026-12-01', date_acte: '2027-03-01' }, J), []);
});

test('la frise : le passé et les retards, puis l\'avenir, puis sans date', () => {
  const f = friseDuDeal({
    ouvertes: [{ id: 'r', echeance: '2026-12-15' }, { id: 'j', echeance: J }, { id: 's' }], tenues: [{ id: 't', faite_le: '2026-12-02' }],
    echeances: [{ cle: 'pret', date: '2027-02-23' }],
  }, J);
  assert.deepEqual(f.passe.map((l) => l.x.id), ['t', 'r']);
  assert.deepEqual(f.avenir.map((l) => l.type), ['promesse', 'echeance']);
  assert.deepEqual(f.sansDate.map((l) => l.x.id), ['s']);
});

test('une promesse qui en attend une autre passe en dernier, puis se libère', () => {
  const a = { id: 'a', cote: 'eux', texte: 'Dossier banque', apres_id: 'b', created_date: '1' };
  const b = { id: 'b', cote: 'eux', texte: 'PV', created_date: '2' };
  assert.deepEqual(ordonner([a, b]).map((x) => x.id), ['b', 'a']);
  assert.equal(attendApres(a, [a, b]), b);
  assert.equal(attendApres(a, [a, { ...b, faite_le: J }]), null);
});

test('sans date mais à relancer : le jour venu passé, le deal est à sauver', () => {
  const p = { id: 'x', cote: 'eux', qui: 'le vendeur', texte: 'le bail', relance_le: '2026-12-18' };
  const r = prioriteDe([p], J);
  assert.equal(r.groupe, 'a_sauver');
  assert.match(r.raison, /à relancer depuis le 18 déc/);
  assert.equal(prioriteDe([{ ...p, relance_le: '2026-12-28' }], J).groupe, 'on_attend');
  assert.deepEqual(valeursPromesse({ relance_le: '2026-12-28', apres_id: '' }), { relance_le: '2026-12-28', apres_id: null });
});

test('à qui parle un échange, et le dernier contact de chacun', () => {
  assert.equal(roleDuTexte("Appel à l'agent : il relance le notaire"), 'agent');
  assert.equal(roleDuTexte('Visite faite'), null);
  const c = derniersContacts({ echanges: [{ texte: 'Le notaire confirme', le: '2026-12-10' }], appels: [{ le: '2026-12-18' }], agent: '2026-12-20' });
  assert.deepEqual([c.client, c.agent, c.notaire, c.vendeur], ['2026-12-18', '2026-12-20', '2026-12-10', null]);
});

test('une banque ou une personne : ajoutée, changée seule, retirée sans être effacée', () => {
  let l = ligneChangee(null, { nom: ' BNP ' }, { quoi: 'banque', neufId: '1' });
  assert.deepEqual(l, [{ id: '1', nom: 'BNP', statut: 'consultee' }]);
  l = ligneChangee(l, { id: '1', statut: 'accord' }, { quoi: 'banque', neufId: '2' });
  assert.deepEqual([l[0].nom, l[0].statut], ['BNP', 'accord']);
  l = ligneChangee(l, { id: '1', retire: true }, { quoi: 'banque', neufId: '2' });
  assert.equal(l[0].retire, true);
  assert.throws(() => ligneChangee(l, { id: '9' }, { quoi: 'banque' }), /introuvable/);
  assert.throws(() => ligneChangee(l, { nom: '' }, { quoi: 'personne' }), /nom/);
  assert.deepEqual(valeursDuSuivi({ pret: '240 000 €', apport: '' }), { pret: 240000, apport: null });
});
