// Le mode visio : les répliques, la lecture en direct du questionnaire, la fiche de sortie et le OK vers la fiche client.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.MONDAY_TOKEN = '';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-visio-'));
const S = await import('./seance.js');
const Q = await import('./questionnaire.js');
const J = await import('./jetons.js');
const { Records } = await import('../db.js');

const PAUL = { email: 'paul.z@klocka.immo', full_name: 'Paul de Zulueta', role: 'admin' };
const T0 = new Date('2026-11-28T10:00:00Z');
const plus = (s) => new Date(T0.getTime() + s * 1000);

function fauxCrm() {
  const fait = [];
  return {
    fait,
    m: {
      tableau: 'T',
      lire: async (id) => ({ id, colonnes: {} }),
      maj: async (t, id, colonnes) => { fait.push(['maj', id, colonnes]); return { id }; },
      creer: async (t, nom, colonnes) => { fait.push(['creer', nom, colonnes]); return { id: '777' }; },
      commenter: async (id, texte) => { fait.push(['note', id, texte]); return {}; },
    },
  };
}

test("l'appel de stratégie : 16 indispensables, des codes uniques, le ressenti à part", () => {
  assert.equal(Q.INDISPENSABLES.length, 16);
  assert.equal(new Set(Q.QUESTIONS.map((q) => q.code)).size, Q.QUESTIONS.length);
  assert.ok(Q.SUIVIES.every((q) => !q.code.startsWith('R')));
  for (const f of Q.FICHE_SORTIE) assert.ok(Q.PAR_CODE[f.source], `${f.cle} vient d'une question connue`);
  const p = Q.questionnairePublic();
  assert.equal(p.sections.find((s) => s.cle === 'ressenti').apres, true);
});

test('les répliques : une réplique renvoyée ne compte pas deux fois, Klocka est corrigé', () => {
  const a = S.ajouterRepliques([], [{ n: 1, qui: 'paul', texte: 'Bonjour, ici Paul de Cloaca' }, { n: 2, qui: 'client', texte: 'Bonjour' }]);
  const b = S.ajouterRepliques(a, [{ n: 2, qui: 'client', texte: 'Bonjour' }, { n: 3, qui: 'x', texte: '  ' }, { n: 4, qui: 'client', texte: 'Je suis en SCI.' }]);
  assert.deepEqual(b.map((r) => r.n), [1, 2, 4]);
  assert.match(b[0].texte, /Klocka/);
  assert.equal(b[2].qui, 'client');
  assert.equal(S.transcription(b, { client: 'Marc' }).split('\n')[2], 'Marc : Je suis en SCI.');
});

test('la relecture : du nouveau, pas plus d’une fois toutes les quatre secondes ; un « Oui. » attend la suite cinq secondes', () => {
  const s = { repliques: [{ n: 1, qui: 'client', texte: 'Oui.', t: T0.toISOString() }], lu_jusqua: 0 };
  assert.equal(S.aRelire(s, { maintenant: plus(1) }), false, 'trop court, trop récent');
  assert.equal(S.aRelire(s, { maintenant: plus(6) }), true, 'court, mais il attend depuis cinq secondes');
  assert.equal(S.aRelire(s, { maintenant: T0, force: true }), true);
  const long = { repliques: [{ n: 1, qui: 'client', texte: 'On a une SCI à l’IS, déjà créée.', t: T0.toISOString() }], lu_jusqua: 0, lu_le: plus(-2).toISOString() };
  assert.equal(S.aRelire(long, { maintenant: T0 }), false, 'lu il y a deux secondes');
  assert.equal(S.aRelire(long, { maintenant: plus(3) }), true);
});

test('la fusion : une réponse nette ne redevient pas floue, un changement d’avis garde l’ancienne valeur', () => {
  let { reponses, changes } = S.fusionner({}, [
    { code: 'p2', etat: 'repondu', valeur: 'SCI à l’IS', citation: 'on a une SCI à l’IS', confiance: 'haute' },
    { code: 'F1', etat: 'a_creuser', valeur: 'autour de 800 k', citation: 'peut-être 800', confiance: 'basse' },
    { code: 'R1', etat: 'repondu', valeur: 'prêt', citation: '', confiance: 'haute' },
    { code: 'ZZ', etat: 'repondu', valeur: 'x', citation: '', confiance: 'haute' },
  ], { maintenant: T0 });
  assert.deepEqual(changes, ['P2', 'F1'], 'le ressenti et les codes inconnus ne se suivent pas en direct');
  ({ reponses, changes } = S.fusionner(reponses, [
    { code: 'P2', etat: 'a_creuser', valeur: 'peut-être une holding', citation: '', confiance: 'basse' },
    { code: 'F1', etat: 'repondu', valeur: '900 k€ frais compris', citation: 'disons 900 tout compris', confiance: 'haute' },
  ], { maintenant: plus(60) }));
  assert.deepEqual(changes, ['F1']);
  assert.equal(reponses.P2.valeur, 'SCI à l’IS');
  assert.equal(reponses.F1.etat, 'repondu');
  assert.equal(reponses.F1.avant[0].valeur, 'autour de 800 k');
});

test('la fiche de sortie : les nombres, les listes, les options fermées', () => {
  const f = S.nettoyerFiche([
    { cle: 'budget_max', valeur: '900 k€', confiance: 'haute' },
    { cle: 'rendement_min', valeur: '6,5', confiance: 'moyenne' },
    { cle: 'zones', valeur: 'Alpes-Maritimes, Lyon', confiance: 'haute' },
    { cle: 'structure', valeur: 'sci is', confiance: 'haute' },
    { cle: 'inconnu', valeur: 'x', confiance: 'haute' },
    { cle: 'apport', valeur: '', confiance: 'haute' },
  ]);
  assert.equal(f.budget_max.valeur, 900000);
  assert.equal(f.rendement_min.valeur, 6.5);
  assert.deepEqual(f.zones.valeur, ['Alpes-Maritimes', 'Lyon']);
  assert.equal(f.structure.valeur, 'SCI IS');
  assert.equal('inconnu' in f, false);
  assert.equal('apport' in f, false);
  const c = S.ficheCorrigee(f, { budget_max: '950000', zones: '', rendement_min: '6.5' });
  assert.equal(c.budget_max.valeur, 950000);
  assert.equal(c.budget_max.corrige, true);
  assert.equal('zones' in c, false, 'vidée par Paul');
  assert.equal(c.rendement_min.corrige, undefined, 'inchangée');
});

test('les ★ à compléter', () => {
  const r = Object.fromEntries(Q.INDISPENSABLES.filter((c) => !['D3', 'N2'].includes(c)).map((c) => [c, { etat: 'repondu', valeur: 'x' }]));
  r.D3 = { etat: 'a_creuser', valeur: 'bientôt' };
  assert.deepEqual(S.aCompleter(r), ['D3', 'N2']);
});

test('une visio de bout en bout : suivie, terminée, validée vers la fiche client et le CRM', async () => {
  let s = S.creer(PAUL, { client_nom: 'Marc Delaunay', plateforme: 'meet' }, { maintenant: T0 });
  assert.equal(S.lire(s.id, { email: 'autre@klocka.immo' }), null, 'une visio est à celui qui l’a lancée');
  s = S.poserRepliques(s, [
    { n: 1, qui: 'paul', texte: 'Vous investiriez comment, en nom propre ou en société ?' },
    { n: 2, qui: 'client', texte: 'On a une SCI à l’IS avec mon associé, déjà créée. Budget 900 000 frais compris, apport 250 000.' },
  ]);
  const lues = [];
  const r1 = await S.suivre(s, PAUL, { maintenant: plus(60), lire: async () => { lues.push(1); return { reponses: [
    { code: 'P2', etat: 'repondu', valeur: 'SCI à l’IS, déjà créée', citation: 'On a une SCI à l’IS', confiance: 'haute' },
    { code: 'F1', etat: 'repondu', valeur: '900 k€ frais compris', citation: 'Budget 900 000 frais compris', confiance: 'haute' },
  ] }; } });
  assert.deepEqual(r1.changes, ['P2', 'F1']);
  assert.equal(r1.seance.lu_jusqua, 2);
  const r2 = await S.suivre(r1.seance, PAUL, { maintenant: plus(65), lire: async () => { lues.push(2); return { reponses: [] }; } });
  assert.equal(lues.length, 1, 'rien de nouveau : pas de relecture');
  assert.deepEqual(r2.changes, []);

  const fin = await S.terminer(r1.seance, PAUL, { ressenti: 'Prêt à acheter, confiance 4 sur 5.', maintenant: plus(1800), lire: async () => ({
    reponses: [{ code: 'R1', etat: 'repondu', valeur: 'prêt', citation: '', confiance: 'haute' }],
    fiche: [
      { cle: 'structure', valeur: 'SCI IS', citation: 'On a une SCI à l’IS', confiance: 'haute' },
      { cle: 'budget_max', valeur: '900000', citation: 'Budget 900 000', confiance: 'haute' },
      { cle: 'apport', valeur: '250000', citation: 'apport 250 000', confiance: 'haute' },
      { cle: 'zones', valeur: 'Nice, Antibes', confiance: 'moyenne' },
      { cle: 'objectif', valeur: 'revenu', confiance: 'moyenne' },
      { cle: 'arbitrage', valeur: 'emplacement', confiance: 'moyenne' },
      { cle: 'prochaine_action', valeur: 'Envoyer 3 biens', confiance: 'haute' },
    ],
    resume: 'Marc, dirigeant, achète en SCI avec son associé.',
    pour_mandataires: 'Un investisseur cherche des murs loués à Nice ou Antibes, autour de 900 k€.',
  }) });
  assert.equal(fin.ok, true);
  assert.equal(fin.seance.etat, 'a_valider');
  assert.equal(fin.seance.reponses.R1.valeur, 'prêt');
  assert.ok(fin.seance.a_completer.includes('N2'), 'la prochaine étape datée manque');

  const crm = fauxCrm();
  const v = await S.valider(fin.seance, PAUL, { corrections: { budget_max: '950000' }, maintenant: plus(1900), monday: crm.m });
  assert.equal(v.ok, true, v.error);
  assert.equal(v.nouveau, true);
  assert.equal(v.client.client_nom, 'Marc Delaunay');
  assert.equal(v.client.budget, 950000);
  assert.equal(v.client.apport, 250000);
  assert.deepEqual(v.client.zones, ['Nice', 'Antibes']);
  assert.equal(v.client.objectif, 'Cashflow');
  assert.equal(v.client.profil_investisseur, 'collectionneur');
  assert.equal(v.client.decouverte.reponses.P2.citation, 'On a une SCI à l’IS');
  assert.equal(v.client.decouverte.fiche.budget_max.corrige, true);
  const note = crm.fait.find((f) => f[0] === 'note');
  assert.match(note[2], /Stratégie :/);
  assert.match(note[2], /Budget max frais compris \(€\) : 950/);
  assert.equal(Records.get('AppelClient', v.appel.id).visio.seance_id, s.id);
  assert.equal((await S.valider(v.seance, PAUL, { monday: crm.m })).ok, false, 'une seule fois');
});

test('les jetons d’écoute : dix minutes, puis plus rien', () => {
  const { jeton } = J.donnerJeton(PAUL, { maintenant: 1000 });
  assert.equal(J.personneDuJeton(jeton, { maintenant: 2000 }).email, PAUL.email);
  assert.equal(J.personneDuJeton(jeton, { maintenant: 1000 + 11 * 60 * 1000 }), null);
  assert.equal(J.personneDuJeton('faux'), null);
});

test('la découverte lisible sur la fiche client', () => {
  const d = S.decouverteLisible({ le: '2026-11-28T10:30:00Z', reponses: { F1: { etat: 'repondu', valeur: '900 k€', citation: 'Budget 900 000' }, P1: { etat: 'a_creuser', valeur: 'dirigeant' } }, a_completer: ['N2'], fiche: { budget_max: { valeur: 900000 } } });
  assert.deepEqual(d.lignes.map((l) => l.code), ['P1', 'F1'], "dans l'ordre du questionnaire");
  assert.equal(d.lignes[1].indispensable, true);
  assert.equal(d.a_completer[0].titre, 'Prochaine étape datée');
  assert.match(d.fiche[0], /^Budget max/);
  assert.equal(S.decouverteLisible(null), null);
});

test('le mode haut-parleur : une voix pour la pièce, sans nom, et la consigne pour démêler', () => {
  const r = S.ajouterRepliques([], [{ n: 1, qui: 'salle', texte: 'Vous investiriez comment ? En SCI à l’IS.' }]);
  assert.equal(r[0].qui, 'salle');
  assert.equal(S.transcription(r), '— Vous investiriez comment ? En SCI à l’IS.');
  assert.match(S.consigneSuivi({ avant: '', nouveau: S.transcription(r), reponses: {} }), /Déduis qui parle par le sens/);
  assert.doesNotMatch(S.consigneSuivi({ avant: '', nouveau: 'Marc : Bonjour', reponses: {} }), /Déduis qui parle/);
});

test('la fiche se prépare en arrière-plan : la route rend tout de suite, la séance passe à « a_valider » ou garde l’erreur', async () => {
  let s = S.creer(PAUL, { client_nom: 'Léa Martin' }, { maintenant: T0 });
  s = S.poserRepliques(s, [{ n: 1, qui: 'salle', texte: 'On investirait en SCI à l’IS, budget huit cent mille frais compris.' }]);
  let fini;
  const attendu = new Promise((ok) => { fini = ok; });
  const r = S.lancerPreparation(s, PAUL, { ressenti: 'Prête.', lire: async () => { await attendu; return { reponses: [], fiche: [{ cle: 'budget_max', valeur: '800000', confiance: 'haute' }], resume: 'Léa.' }; } });
  assert.equal(r.seance.etat, 'preparation');
  fini();
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(S.lire(s.id, PAUL).etat, 'a_valider');
  assert.equal(S.lire(s.id, PAUL).fiche.budget_max.valeur, 800000);

  let t = S.creer(PAUL, { client_nom: 'Léa Martin' });
  t = S.poserRepliques(t, [{ n: 1, qui: 'salle', texte: 'On investirait en SCI à l’IS, budget huit cent mille frais compris.' }]);
  S.lancerPreparation(t, PAUL, { lire: async () => { throw new Error('modèle indisponible'); } });
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(S.lire(t.id, PAUL).etat, 'en_cours');
  assert.match(S.lire(t.id, PAUL).preparation_erreur, /modèle indisponible/);

  let u = S.creer(PAUL, { client_nom: 'Léa Martin' });
  u = S.poserRepliques(u, [{ n: 1, qui: 'salle', texte: 'On investirait en SCI à l’IS, budget huit cent mille frais compris.' }]);
  let lacher;
  const retenu = new Promise((ok) => { lacher = ok; });
  S.lancerPreparation(u, PAUL, { lire: async () => { await retenu; return { reponses: [], fiche: [], resume: 'x' }; } });
  S.abandonner(S.lire(u.id, PAUL));
  lacher();
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(S.lire(u.id, PAUL).etat, 'abandonnee', 'recommencée pendant la lecture, elle le reste');
});

test('après la visio : la relance datée, le mail signé, le chat qui coche et corrige', async () => {
  const A = await import('./apres.js');
  // Dimanche 29 novembre 2026 : trois jours ouvrés mènent au mercredi 2 décembre ; un vendredi, au mercredi suivant.
  assert.equal(S.troisJoursOuvres(new Date('2026-11-29T10:00:00Z')), '2026-12-02');
  assert.equal(S.troisJoursOuvres(new Date('2026-11-27T10:00:00Z')), '2026-12-02');
  assert.equal(S.jourDit(new Date('2026-11-29T10:00:00Z')), 'dimanche 29 novembre 2026 (2026-11-29)');
  const p = S.propositionsLues({ mail: { objet: 'Suite à notre échange', corps: 'Bonjour Marc,\nBien à vous,\n{signature}' }, relance: { titre: 'Envoyer trois biens', echeance: 'jeudi' } }, { maintenant: new Date('2026-11-29T10:00:00Z'), signature: 'Paul de Zulueta' });
  assert.match(p.mail.corps, /Paul de Zulueta$/);
  assert.equal(p.relance.echeance, '2026-12-02', 'une date illisible prend trois jours ouvrés');
  assert.equal(S.propositionsLues({}).mail, null);
  const d = A.nettoyerDecision({ reponse: 'Mail retiré, relance lundi.', decocher: ['mail', 'fiche'], fiche: [{ cle: 'confiance', valeur: '4' }, { cle: 'inconnu', valeur: 'x' }], relance: { echeance: 'lundi' }, valider: 'oui' });
  assert.deepEqual(d.decocher, ['mail'], 'la fiche ne se décoche pas');
  assert.deepEqual(d.fiche, { confiance: '4' });
  assert.equal(d.relance, null, 'une date pas au format est ignorée');
  assert.equal(d.valider, false);
  assert.equal(A.nettoyerDecision({}).reponse, "C'est noté.");
});

test('le OK avec les actions : fiche, Twenty, mail, relance dans À faire, et le reçu ligne à ligne', async () => {
  let s = S.creer(PAUL, { client_nom: 'Léa Martin', plateforme: 'meet' }, { maintenant: T0 });
  s = S.poserRepliques(s, [{ n: 1, qui: 'salle', texte: 'Je cherche des murs à Lyon, un million, crédit à obtenir, je vous écris lea@exemple.fr.' }]);
  const fin = await S.terminer(s, PAUL, { maintenant: plus(600), lire: async () => ({
    reponses: [], fiche: [{ cle: 'zones', valeur: 'Lyon', confiance: 'haute' }], resume: 'Léa cherche à Lyon.', email: 'lea@exemple.fr',
    raisonnement: ['Elle cherche à Lyon.'], mail: { objet: 'Suite à notre échange', corps: 'Bonjour Léa,\nBien à vous,\n{signature}' },
    relance: { titre: 'Envoyer deux biens à Léa', echeance: '2026-12-02', contexte: ['Son apport'] },
  }) });
  assert.equal(fin.seance.raisonnement[0], 'Elle cherche à Lyon.');
  assert.equal(S.vue(fin.seance).propositions.relance.echeance, '2026-12-02');
  // Le chat : « confiance 4, pas de Twenty » ; le ressenti reste sur la séance.
  const A = await import('./apres.js');
  const r = await A.repondre(fin.seance, PAUL, { message: 'Confiance 4 sur 5, elle est prête.', lire: async () => ({ reponse: 'Noté.', fiche: [{ cle: 'confiance', valeur: '4' }], ressenti: 'Prête, confiance 4 sur 5.' }) });
  assert.equal(r.ok, true);
  assert.equal(r.seance.ressenti, 'Prête, confiance 4 sur 5.');
  const envois = [];
  const crm = fauxCrm();
  const sans = await S.valider(r.seance, PAUL, { actions: { twenty: true, mail: { on: true, a: '', objet: 'x', corps: 'y' } }, monday: crm.m });
  assert.equal(sans.ok, false, 'un mail sans adresse ne part pas');
  const v = await S.valider(r.seance, PAUL, {
    corrections: r.decision.fiche, maintenant: plus(700), monday: crm.m,
    envoyerMail: async (m) => { envois.push(m); return { success: true }; },
    actions: { twenty: false, mail: { on: true, ...fin.seance.propositions.mail, a: 'lea@exemple.fr' }, relance: { on: true, ...fin.seance.propositions.relance } },
  });
  assert.equal(v.ok, true, v.error);
  assert.equal(crm.fait.length, 0, 'Twenty décoché : rien n’y est écrit');
  assert.equal(envois[0].to, 'lea@exemple.fr');
  assert.match(envois[0].body, /Paul de Zulueta$/);
  assert.deepEqual(v.recu.map((l) => l.cle), ['fiche', 'mail', 'relance']);
  assert.equal(v.recu[2].resultat, 'Mercredi 2 décembre, dans À faire');
  const a = Records.list('ActionDossier').find((x) => x.source === 'visio');
  assert.equal(a.titre, 'Envoyer deux biens à Léa');
  assert.deepEqual(a.fiches, [`client:${v.client.id}`]);
  assert.equal(a.responsable, PAUL.email);
  assert.equal(v.client.decouverte.fiche.confiance.valeur, 4);
  assert.equal(S.vue(v.seance).recu.length, 3);
});

test('l’agenda : la visio ouverte retrouvée par son lien, le client nommé par l’invitation ou le titre', async () => {
  const G = await import('./agenda.js');
  assert.equal(G.codeDeLaVisio('https://meet.google.com/abc-defg-hij?authuser=0'), 'abc-defg-hij');
  assert.equal(G.codeDeLaVisio('https://app.zoom.us/wc/81234567890/join'), '81234567890');
  const maintenant = new Date('2026-12-01T14:32:00Z');
  const ev = (id, debut, fin, plus = {}) => ({ id, start: { dateTime: debut }, end: { dateTime: fin }, ...plus });
  const evs = [
    ev('a', '2026-12-01T14:30:00Z', '2026-12-01T15:00:00Z', { summary: 'Point équipe', hangoutLink: 'https://meet.google.com/zzz-zzzz-zzz' }),
    ev('b', '2026-12-01T14:30:00Z', '2026-12-01T15:15:00Z', { summary: 'Visio découverte – Christophe Lepas / Paul', hangoutLink: 'https://meet.google.com/abc-defg-hij', attendees: [{ email: 'paul.z@klocka.immo', self: true }, { email: 'c.lepas@exemple.fr' }] }),
    ev('c', '2026-12-01T18:00:00Z', '2026-12-01T19:00:00Z', { summary: 'Dîner' }),
  ];
  assert.equal(G.choisirEvenement(evs, { code: 'abc-defg-hij', maintenant }).id, 'b', 'le lien de la visio ouverte fait foi');
  assert.equal(G.choisirEvenement(evs, { code: null, maintenant }).id, 'a', 'sans lien reconnu : la visio en cours la plus proche');
  assert.equal(G.choisirEvenement(evs, { code: null, maintenant: new Date('2026-12-01T10:00:00Z') }), null);
  // c.lepas@ ne donne pas de nom sûr : le titre le dit, sans le prénom de Paul.
  assert.deepEqual(G.clientDeLEvenement(evs[1], { equipe: [{ email: 'paul.z@klocka.immo', nom: 'Paul de Zulueta' }] }), { nom: 'Christophe Lepas', email: 'c.lepas@exemple.fr' });
  assert.equal(G.nomDuMail('marc.delaunay@exemple.fr'), 'Marc Delaunay');
  assert.equal(G.nomDuMail('contact@exemple.fr'), null);
  assert.equal(G.clientDeLEvenement({ attendees: [{ email: 'lea.martin@exemple.fr', displayName: 'Léa Martin' }] }).nom, 'Léa Martin');
  const r = await G.visioDuMoment(PAUL, { url: 'https://meet.google.com/abc-defg-hij', maintenant, lire: async () => evs });
  assert.equal(r.client.nom, 'Christophe Lepas');
  assert.equal(r.client.email, 'c.lepas@exemple.fr');
  // L'adresse de l'invitation suit la séance jusqu'au mail de suite.
  const s = S.creer(PAUL, { client_nom: r.client.nom, client_email: r.client.email }, { maintenant });
  assert.equal(s.contact.email, 'c.lepas@exemple.fr');
});

test('la présentation : pas de questionnaire suivi, l’avis du client sur chaque projet, gardé sur sa fiche avec l’historique', async () => {
  let s = S.creer(PAUL, { client_nom: 'Hugo Bernard', type: 'presentation' }, { maintenant: T0 });
  assert.equal(s.type, 'presentation');
  s = S.poserRepliques(s, [{ n: 1, qui: 'salle', texte: 'La boulangerie de Mâcon me plaît beaucoup, le rendement est bon. Le local de Lyon, trop cher pour moi.' }]);
  const lu = [];
  const r0 = await S.suivre(s, PAUL, { force: true, maintenant: plus(30), lire: async () => { lu.push(1); return { reponses: [] }; } });
  assert.equal(lu.length, 0, 'une présentation ne lit pas le questionnaire');
  assert.deepEqual(r0.changes, []);
  const fin = await S.terminer(s, PAUL, { maintenant: plus(900), lire: async () => ({
    projets: [
      { nom: 'Boulangerie, Mâcon', avis: 'intéressé', ressenti: 'Le rendement lui plaît.', citation: 'me plaît beaucoup' },
      { nom: 'Local, Lyon', avis: 'n’importe quoi', ressenti: 'Trop cher.' },
    ],
    resume: 'Hugo veut Mâcon.', relance: { titre: 'Envoyer le bail de Mâcon à Hugo', echeance: '2026-12-02' },
  }) });
  assert.equal(fin.seance.etat, 'a_valider');
  assert.equal(fin.seance.projets[1].avis, 'à creuser', 'un avis inconnu devient « à creuser »');
  assert.equal(S.vue(fin.seance).type, 'presentation');
  // Corrigé dans l'œil : Lyon, finalement pas intéressé.
  const v = await S.valider(fin.seance, PAUL, { monday: fauxCrm().m, maintenant: plus(1000), corrections: { projets: [{}, { avis: 'pas intéressé' }] }, actions: { twenty: true, relance: { on: true, ...fin.seance.propositions.relance } } });
  assert.equal(v.ok, true, v.error);
  assert.equal(v.client.presentations[0].projets[1].avis, 'pas intéressé');
  assert.equal(v.client.decouverte, undefined, 'une présentation ne remplace pas la découverte');
  assert.match(Records.get('AppelClient', v.appel.id).resume || '', /Boulangerie, Mâcon : intéressé/);
  assert.equal(Records.get('AppelClient', v.appel.id).visio.type, 'presentation');
  assert.equal(v.client.prochaine_etape.texte, 'Envoyer le bail de Mâcon à Hugo');
});
