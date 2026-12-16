import test from 'node:test';
import assert from 'node:assert/strict';
import { creerEcoute } from '../src/lib/ecoute-vocale.js';

// L'écoute avec un Haiku fictif (aucun appel) : minuteries à 0 ms, la phrase entière d'un coup.
function seance(reponses, { ouvert = null } = {}) {
  const fait = []; const champs = [
    { id: 'c1', libelle: 'Loyer annuel HT HC', valeur: '12 000 €', unite: '€' },
    { id: 'c3', libelle: 'Prix FAI', valeur: '400 000 €', unite: '€' },
    { id: 'c4', libelle: 'Prix négocié FAI', valeur: '380 000 €', unite: '€' },
  ];
  const demandes = []; let surlignes = [];
  const ecoute = creerEcoute({
    poser: (fn) => setTimeout(fn, 0), oter: (id) => clearTimeout(id), maintenant: () => Date.now(),
    cibles: () => [{ genre: 'dossier', id: 'd1', titre: 'Murs Antibes Juan-les-Pins' }, { genre: 'dossier', id: 'd2', titre: 'KFC Lyon' }, { genre: 'dossier', id: 'd3', titre: 'Boulangerie Quimper' }], compte: () => ({}),
    dossierOuvert: () => ouvert,
    champs: () => champs,
    ecrire: async (c, v) => { fait.push(`écrit ${c.id}=${v}`); champs.find((x) => x.id === c.id).valeur = String(v); },
    ouvrirChamp: async (c) => c, champVivant: () => true,
    ouvrir: (aller) => { if (aller.params?.deal_id) ouvert = aller.params.deal_id; fait.push(`ouvre ${aller.params?.deal_id || aller.page}`); },
    confier: async () => ({ ok: false, texte: 'non' }),
    haiku: async (d) => { demandes.push(d); return reponses.shift() ?? null; },
    attendrePage: async () => { fait.push('attend la page'); },
    surligner: (ids) => { surlignes = ids; },
    montrer: () => {}, noter: () => {}, entendu: () => {}, arreter: () => {}, reveiller: () => {},
  });
  ecoute.allumer();
  let texte = '';
  const dire = async (p) => { texte = texte ? `${texte} ${p}` : p; ecoute.entendre(texte); await new Promise((r) => setTimeout(r, 20)); };
  return { dire, fait, demandes, get surlignes() { return surlignes; } };
}

test("écoute : après une ouverture, la page est attendue puis Haiku rappelé pour la suite", async () => {
  const s = seance([
    { actions: [{ type: 'ouvrir_dossier', id: 'd1' }], reste: 'mets le loyer à 13 000', hesite: null, rien: false },
    { actions: [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }], reste: '', hesite: null, rien: false },
  ]);
  await s.dire('ouvre Antibes et mets le loyer à 13 000');
  assert.deepEqual(s.fait, ['ouvre d1', 'attend la page', 'écrit c1=13000']);
  assert.equal(s.demandes[1].phrase, 'ouvre Antibes et mets le loyer à 13 000');
});

test("écoute : Haiku hésite, rien n'est écrit, les champs sont surlignés et la phrase suivante choisit", async () => {
  const s = seance([{ actions: [], reste: '', hesite: { ids: ['c3', 'c4'], valeur: 410000 }, rien: false }]);
  await s.dire('le prix est de 410 000');
  assert.deepEqual(s.fait, []);
  assert.deepEqual(s.surlignes, ['c3', 'c4']);
  await s.dire('le deuxième');
  assert.deepEqual(s.fait, ['écrit c4=410000']);
  assert.deepEqual(s.surlignes, []);
});

test("écoute : sans réponse de Haiku, ou une réponse refusée, rien n'est écrit", async () => {
  const s = seance([null, { actions: [], rien: true, invalide: 'champ verrouillé' }]);
  await s.dire('le prix est de 410 000');
  await s.dire('mets le prix négocié FAI à douze');
  assert.deepEqual(s.fait, []);
});

test("écoute : après une ouverture, Haiku est rappelé même sans « reste », avec la phrase entière et ce qui est fait (n° 20)", async () => {
  const s = seance([
    // Ce que Haiku a vraiment rendu le 16 déc. : l'écriture derrière l'ouverture, « reste » vide.
    { actions: [{ type: 'ouvrir_dossier', id: 'd1' }], reste: '', hesite: null, rien: false },
    { actions: [{ type: 'modifier_champ', id: 'c1', valeur: 9000 }], reste: '', hesite: null, rien: false },
    { actions: [], rien: true },
  ]);
  await s.dire('va dans Antibes et mets le loyer à 9 000');
  assert.deepEqual(s.fait, ['ouvre d1', 'attend la page', 'écrit c1=9000']);
  assert.equal(s.demandes[1].phrase, 'va dans Antibes et mets le loyer à 9 000');
  assert.deepEqual(s.demandes[1].faites.map((f) => f.type), ['ouvrir_dossier']);
});

test("écoute : une écriture de Haiku sans forme d'ordre est proposée ; « oui » l'applique, une autre phrase l'efface", async () => {
  const ecrire = { genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c1', valeur: 13000 }], rien: false };
  const s = seance([ecrire, ecrire]);
  await s.dire('un loyer à 13 000 ce serait mieux');
  assert.deepEqual(s.fait, []);
  await s.dire('oui');
  assert.deepEqual(s.fait, ['écrit c1=13000']);
  const t = seance([{ ...ecrire, actions: [{ type: 'modifier_champ', id: 'c1', valeur: 14000 }] }]);
  await t.dire('un loyer à 14 000 ce serait mieux');
  await t.dire('il fait beau');
  await t.dire('oui');
  assert.deepEqual(t.fait, []);
});

test("écoute : un ordre nié ne fait rien, même si Haiku propose d'agir", async () => {
  const s = seance([{ genre: 'ordre', actions: [{ type: 'ouvrir_dossier', id: 'd1' }], rien: false }]);
  await s.dire("n'ouvre pas Antibes");
  assert.deepEqual(s.fait, []);
});

test("écoute : un autre dossier nommé ; ordre clair = ouvert puis écrit dedans ; inconnu ou remarque = rien", async () => {
  const ecrire = (v) => ({ genre: 'ordre', actions: [{ type: 'modifier_champ', id: 'c1', valeur: v }], rien: false });
  const s = seance([ecrire(9000), ecrire(9000)], { ouvert: 'd2' });
  await s.dire('mets le loyer de Quimper à 9 000');
  assert.deepEqual(s.fait, ['ouvre d3', 'attend la page', 'écrit c1=9000']);
  const t = seance([ecrire(9000)], { ouvert: 'd2' });
  await t.dire('mets le loyer de Toulouse à 9 000');
  assert.deepEqual(t.fait, []);
  const u = seance([ecrire(8000)], { ouvert: 'd2' });
  await u.dire('pour Quimper, le loyer serait plutôt 8 000');
  assert.deepEqual(u.fait, []);
});
