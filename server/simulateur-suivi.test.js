// Le suivi des clients sur le simulateur (5 déc. 2026), la présence, les réglages et l'écran en direct (10 déc. 2026).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-simulateur-'));
const S = await import('./simulateur-suivi.js');
const E = await import('./ecran-direct.js');

const client = { email: 'paul@exemple.fr', full_name: 'Paul Martin', role: 'user' };

test("estSuivi : l'équipe n'est pas suivie", () => {
  assert.equal(S.estSuivi({ role: 'admin' }), false);
  assert.equal(S.estSuivi({ role: 'user' }), true);
  assert.equal(S.estSuivi(null), false);
});

test('decrireReglage : le nom, l\'avant et l\'après, au plus juste', () => {
  assert.equal(S.decrireReglage('prixBienNegocie', 1200000, 1050000).texte, 'Prix négocié : 1,2 M€ → 1,05 M€');
  assert.equal(S.decrireReglage('tauxInteret', 3.5, 4.2).texte, "Taux d'intérêt : 3,5 % → 4,2 %");
  assert.equal(S.decrireReglage('apport', 50000, 80000).texte, 'Apport : 50 k€ → 80 k€');
  assert.equal(S.decrireReglage('chargesCopropriete', 800, 1200).texte.replace(/\s/g, ' '), 'Charges copro : 800 € → 1 200 €');
  assert.equal(S.decrireReglage('sansCredit', false, true).texte, 'Sans crédit : non → oui');
  assert.equal(S.decrireReglage('inconnu', 1, 2), null);
  assert.equal(S.decrireReglage('apport', 5, 5), null);
});

test('presentsParmi : là si un pouls actif depuis moins de 20 s', () => {
  const t = Date.parse('2026-12-10T10:00:00Z');
  const p = (session, il_y_a_s, actif_il_y_a_s = il_y_a_s) => ({ session, nom: session, ouverte_le: '2026-12-10T09:50:00Z', vu_ms: t - il_y_a_s * 1000, actif_ms: t - actif_il_y_a_s * 1000, actif_s: 12.4 });
  const r = S.presentsParmi([p('a', 3), p('b', 30), p('c', 3, 200)], t);
  assert.deepEqual(r.map((x) => x.session), ['a']);
  assert.equal(r[0].actif_s, 12);
});

test('pouls, réglages, question, départ : la présence et le temps par onglet', () => {
  S._viderPresence();
  S.noterActivite(client, { session: 'sess-1', vue: 'graphiques', projet: 'KFC Antibes' });
  S.pouls(client, { session: 'sess-1', actif: true, vue: 'revente' });
  let la = S.direct().presents;
  assert.equal(la.length, 1);
  assert.equal(la[0].projet, 'KFC Antibes');
  assert.equal(la[0].vue, 'revente');
  S.noterReglages(client, 'sess-1', [{ cle: 'prixBienNegocie', avant: 1200000, apres: 1050000 }, { cle: 'bidon', avant: 1, apres: 2 }]);
  assert.equal(S.direct().presents[0].dernier.texte, 'Prix négocié : 1,2 M€ → 1,05 M€');
  S.noterEchange(client, 'sess-1', 'Et si le locataire part ?', 'Réponse');
  assert.equal(S.direct().presents[0].dernier.type, 'message');
  // Un autre compte ne peut pas toucher à cette session.
  assert.equal(S.appartient({ ...client, email: 'autre@exemple.fr' }, 'sess-1'), false);
  assert.equal(S.appartient(client, 'sess-1'), true);
  assert.equal(S.depart({ ...client, email: 'autre@exemple.fr' }, 'sess-1'), false);
  assert.equal(S.depart(client, 'sess-1'), true);
  la = S.direct().presents;
  assert.equal(la.length, 0);
  const [s] = S.sessions();
  assert.equal(s.reglages.length, 1);
  assert.equal(s.messages.length, 1);
  assert.equal(s.en_ce_moment, false);
});

test("pouls : l'équipe n'est jamais suivie", () => {
  assert.equal(S.pouls({ email: 'jules@klocka.immo', role: 'admin' }, { session: 'x' }), null);
});

test("écran en direct : rien sans regard, un segment par image complète, le client prévenu seulement si l'admin l'a choisi", () => {
  E._vider();
  // Personne ne regarde : la page ne diffuse pas, ce qu'elle enverrait est ignoré.
  assert.deepEqual(E.consignes('s1'), { diffuser: false, instantane: false, observe: [] });
  assert.equal(E.deposer('s1', [{ type: 4, timestamp: 1 }]).diffuser, false);

  const maxime = { email: 'maxime@klocka.immo', full_name: 'Maxime Dupont', preferences: {} };
  E.observer('s1', maxime);
  let c = E.consignes('s1');
  assert.equal(c.diffuser, true);
  assert.equal(c.instantane, true);
  assert.deepEqual(c.observe, []);
  // La demande d'image complète n'est servie qu'une fois.
  assert.equal(E.consignes('s1').instantane, false);

  // Avant la première image complète, rien n'est gardé.
  E.deposer('s1', [{ type: 3, timestamp: 1 }]);
  let r = E.lire('s1', maxime, { apres: 0, segment: 0 });
  assert.equal(r.evenements.length, 0);

  E.deposer('s1', [{ type: 4, timestamp: 10 }, { type: 2, timestamp: 11 }, { type: 3, timestamp: 12 }]);
  r = E.lire('s1', maxime, { apres: 0, segment: 0 });
  assert.equal(r.nouveau, true);
  assert.equal(r.evenements.length, 3);
  const { segment, dernier } = r;
  E.deposer('s1', [{ type: 3, timestamp: 13 }]);
  r = E.lire('s1', maxime, { apres: dernier, segment });
  assert.equal(r.nouveau, false);
  assert.deepEqual(r.evenements.map((e) => e.timestamp), [13]);

  // Un second admin qui a choisi de prévenir : nouvelle image demandée, son prénom part au client.
  E.observer('s1', { email: 'lea@klocka.immo', full_name: 'Léa Roux', preferences: { prevenir_observation: true } });
  c = E.consignes('s1');
  assert.equal(c.instantane, true);
  assert.deepEqual(c.observe, ['Léa']);
  E.relacher('s1', 'lea@klocka.immo');
  E.relacher('s1', 'maxime@klocka.immo');
  assert.equal(E.consignes('s1').diffuser, false);
});

test('consignesPour : un regard de plus de 15 s est oublié', () => {
  const r = { observateurs: new Map([['a', { email: 'a', prenom: 'A', prevenir: true, vu_ms: 0 }]]), instantane: true };
  assert.deepEqual(E.consignesPour(r, 20000), { diffuser: false, instantane: false, observe: [] });
});

test('comparaison : les projets, la préférence, le rendez-vous, et le lieu dans la présence', () => {
  S._viderPresence();
  const c = { email: 'lea@exemple.fr', full_name: 'Léa Martin', role: 'user' };
  S.pouls(c, { session: 'cmp-1', actif: true, vue: 'comparaison', lieu: 'comparaison' });
  const projets = [{ id: 'p1', titre: 'KFC Antibes' }, { id: 'p2', titre: 'Pharmacie Nice' }];
  S.noterComparaison(c, 'cmp-1', { projets });
  let la = S.direct().presents.find((p) => p.session === 'cmp-1');
  assert.equal(la.lieu, 'comparaison');
  assert.equal(la.dernier.texte, 'Compare KFC Antibes, Pharmacie Nice');
  S.noterComparaison(c, 'cmp-1', { projets, prefere: { id: 'p2', titre: 'Pharmacie Nice' } });
  la = S.direct().presents.find((p) => p.session === 'cmp-1');
  assert.equal(la.dernier.texte, 'Préfère Pharmacie Nice (face à KFC Antibes)');
  S.noterComparaison(c, 'cmp-1', { projets, rendezVous: true });
  const s = S.sessions().find((x) => x.session === 'cmp-1');
  assert.equal(s.lieu, 'comparaison');
  assert.equal(s.comparaisons.length, 3);
  assert.equal(s.comparaisons[1].prefere, 'Pharmacie Nice');
  assert.equal(s.comparaisons[2].rendez_vous, true);
  // Un lieu inconnu retombe sur le simulateur.
  S.pouls(c, { session: 'cmp-2', actif: true, lieu: 'ailleurs' });
  assert.equal(S.sessions().find((x) => x.session === 'cmp-2').lieu, 'simulateur');
});

test('projet : le temps va à l\'onglet ouvert', () => {
  S._viderPresence();
  const c = { email: 'tom@exemple.fr', full_name: 'Tom', role: 'user' };
  S.noterActivite(c, { session: 'prj-1', vue: 'documents_projet', projet: 'KFC', projet_id: 'p1', lieu: 'projet' });
  const p = S.pouls(c, { session: 'prj-1', actif: true, vue: 'documents_projet' });
  p.actif_ms -= 6000;
  S.pouls(c, { session: 'prj-1', actif: true, vue: 'documents_projet' });
  const la = S.direct().presents.find((x) => x.session === 'prj-1');
  assert.equal(la.lieu, 'projet');
  assert.equal(la.projet_id, 'p1');
  assert.ok(S.sessions().find((x) => x.session === 'prj-1').temps_vues.documents_projet >= 5);
});
