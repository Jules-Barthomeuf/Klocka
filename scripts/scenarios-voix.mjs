// Les scénarios de la commande à la voix, mot par mot comme en vrai (16 déc. 2026, Jules) : chaque phrase arrive comme
// Voxtral la rend (le texte grandit d'un mot toutes les 250 ms, avec les pauses dites) et passe par l'écoute même de
// l'application (src/lib/ecoute-vocale.js, celle de CommandeVocale.jsx), sur une horloge simulée et un écran fictif.
// Aucun appel au serveur, aucune écriture en base, Haiku jamais appelé : la phrase qui lui partirait est montrée sur la ligne « Haiku ».
//   npm run scenarios:voix
import { valeurNumerique } from '../src/lib/actions-vocales.js';
import { creerEcoute } from '../src/lib/ecoute-vocale.js';

const MOT_MS = 250; // un mot de plus dans le texte de Voxtral
const APRES_MS = 4000; // le silence après la phrase

// --- L'écran fictif ------------------------------------------------------------------------------------------------
const CIBLES = [
  { genre: 'dossier', id: 'd-antibes', titre: 'Murs Antibes Juan-les-Pins', detail: 'Antibes' },
  { genre: 'dossier', id: 'd-kfc', titre: 'KFC Lyon', detail: 'Lyon' },
  { genre: 'dossier', id: 'd-boul', titre: 'Boulangerie Quimper', detail: 'Quimper' },
  { genre: 'projet', id: 'p-lorient', titre: 'Pharmacie Lorient', detail: 'Lorient' },
];
const champsDepart = () => [
  { id: 'c1', libelle: 'Loyer annuel HT HC', valeur: '12 000 €', unite: '€' },
  { id: 'c2', libelle: 'Indexation du loyer', valeur: '1,5 %', unite: '%' },
  { id: 'c3', libelle: 'Prix FAI', valeur: '400 000 €', unite: '€' },
  { id: 'c4', libelle: 'Prix négocié FAI', valeur: '380 000 €', unite: '€' },
  { id: 'c5', libelle: 'Prix AEM', valeur: '360 000 €', unite: '€' },
  { id: 'c6', libelle: 'Apport', valeur: '80 000 €', unite: '€' },
  { id: 'c7', libelle: 'Durée du crédit', valeur: '20 ans', unite: 'ans' },
];

// --- L'horloge simulée : les minuteries partent dans l'ordre ; ce qu'elles lancent (une écriture, Haiku) finit avant la suite.
const vider = () => new Promise((r) => setImmediate(r));
function horloge() {
  let t = 0; let n = 0; const minuteries = new Map();
  return {
    get t() { return t; },
    poser(fn, ms) { n += 1; minuteries.set(n, { a: t + ms, fn }); return n; },
    oter(id) { minuteries.delete(id); },
    async avancer(ms) {
      const fin = t + ms;
      for (;;) {
        await vider();
        const prochaine = [...minuteries.entries()].filter(([, m]) => m.a <= fin).sort((x, y) => x[1].a - y[1].a)[0];
        if (!prochaine) break;
        minuteries.delete(prochaine[0]); t = prochaine[1].a; prochaine[1].fn();
      }
      t = fin;
      await vider();
    },
  };
}

// --- Une séance : l'écoute de l'application, branchée sur l'écran fictif ------------------------------------------------
function seance() {
  const h = horloge();
  const ecran = { champs: champsDepart(), actions: [], haiku: [] };
  const faire = (x) => ecran.actions.push(x);
  const titre = (aller) => CIBLES.find((c) => c.id === (aller.params?.deal_id || aller.params?.id))?.titre;
  const ecoute = creerEcoute({
    poser: (fn, ms) => h.poser(fn, ms),
    oter: (id) => h.oter(id),
    maintenant: () => h.t,
    cibles: () => CIBLES,
    compte: () => ({ email: 'moi@klocka.immo' }),
    champs: () => ecran.champs,
    ecrire: async (champ, valeur) => { const c = ecran.champs.find((x) => x.id === champ.id); faire(`écrit ${c.libelle} : ${c.valeur} → ${valeur}`); c.valeur = String(valeur); },
    ouvrirChamp: async (champ) => { faire(`ouvre le champ ${champ.libelle}`); return champ; },
    champVivant: () => true,
    ouvrir: (aller) => faire(aller.genre === 'site' ? `ouvre ${aller.url}` : aller.genre === 'dossier' || aller.genre === 'projet'
      ? `ouvre ${aller.genre} ${titre(aller)}`
      : `ouvre ${aller.genre} ${aller.page}${Object.keys(aller.params || {}).length ? ` ${JSON.stringify(aller.params)}` : ''}`),
    // Haiku n'est pas appelé ici : la phrase qui lui serait partie est notée à part, l'écran n'en reçoit rien.
    haiku: async ({ phrase }) => { ecran.haiku.push(phrase); return { rien: true }; },
    // Comme dans Klocka : la voix ne confie pas encore de tâche à l'assistant.
    confier: async (texte) => { faire(`tâche : non confiée (Klocka) « ${texte} »`); return { ok: false, texte: 'Non confiée.', fait: 'non confiée' }; },
    montrer: ({ choix, texte }) => { if (choix) faire(`question « ${texte} » ${choix.map((c) => c.titre).join(' | ')}`); },
    // Ce qui est noté sans action faite (pas compris, verrouillé, refusé) : une réponse.
    // Ce qui est noté sans action faite (verrouillé, refusé) : une réponse ; une phrase ignorée ou laissée à Haiku n'en est pas une.
    noter: (fait) => { if (!/ → |\]$/.test(fait) && !/^(Haiku|ignorée|Non confiée)/.test(fait)) faire(`réponse « ${fait} »`); },
    entendu: () => {},
    arreter: () => { faire('micro coupé'); ecoute.eteindre(); },
    reveiller: () => {},
  });
  ecoute.allumer();

  // Voxtral : le texte de la séance grandit mot à mot ; « [pause 1 s] » laisse passer une seconde.
  let texte = '';
  const dire = async (phrase) => {
    for (const morceau of phrase.split(/(\[pause [\d,]+ s\])/)) {
      const pause = morceau.match(/^\[pause ([\d,]+) s\]$/);
      if (pause) { await h.avancer(Number(pause[1].replace(',', '.')) * 1000); continue; }
      for (const mot of morceau.trim().split(/\s+/).filter(Boolean)) {
        texte = texte ? `${texte} ${mot}` : mot;
        ecoute.entendre(texte);
        await h.avancer(MOT_MS);
      }
    }
    await h.avancer(APRES_MS);
  };
  return { dire, ecran };
}

// --- Les scénarios de Jules --------------------------------------------------------------------------------------------
const loyer = (ecran) => ecran.champs.find((c) => c.id === 'c1').valeur;
const ouvreAntibes = (a) => a === 'ouvre dossier Murs Antibes Juan-les-Pins';
const SCENARIOS = [
  { n: 1, dit: ['Ouvre le dossier Antibes'], attendu: 'ouvre Antibes', juste: ({ actions }) => actions.length === 1 && ouvreAntibes(actions[0]) },
  { n: 2, dit: ['Va sur la page Projets'], attendu: 'ouvre Projets', juste: ({ actions }) => actions.length === 1 && actions[0] === 'ouvre page AdminProjets' },
  { n: 3, dit: ['Mets le loyer à 12 500'], attendu: 'loyer = 12500', juste: (x) => x.actions.length === 1 && loyer(x) === '12500' },
  { n: 4, dit: ['Mets le loyer à douze mille [pause 1 s] cinq cents'], attendu: 'loyer = 12500', juste: (x) => loyer(x) === '12500' && x.actions.every((a) => !/Indexation|Prix|Apport|Durée/.test(a)) },
  { n: 5, dit: ['Le prix est de 410 000'], attendu: 'demande lequel (plusieurs prix)', juste: ({ actions }) => actions.length === 1 && /^question/.test(actions[0]) },
  { n: 6, dit: ['Cherche le dossier Antibes'], attendu: 'ouvre Antibes, pas Drive', juste: ({ actions }) => actions.length === 1 && ouvreAntibes(actions[0]) },
  { n: 7, dit: ['Ouvre Antibes et mets le loyer à 13 000'], attendu: 'ouvre Antibes puis loyer = 13000', juste: (x) => x.actions.length === 2 && ouvreAntibes(x.actions[0]) && loyer(x) === '13000' },
  { n: 8, dit: ['Mets le loyer à 13 000, non, 14 000'], attendu: 'loyer = 14000', juste: (x) => loyer(x) === '14000' && x.actions.every((a) => !/Indexation|Prix|Apport|Durée/.test(a)) },
  { n: 9, avant: ['Mets le loyer à 13 000'], dit: ['Remets comme avant'], attendu: 'ancienne valeur (13 000 → 12 000 €)', juste: (x) => x.actions.some((a) => /^écrit Loyer/.test(a)) && valeurNumerique(loyer(x)) === 12000 },
  { n: 10, dit: ["Maxime m'a parlé du dossier Antibes"], attendu: 'rien', juste: ({ actions }) => actions.every((a) => /^réponse/.test(a)) },
  { n: 11, dit: ["N'ouvre pas Antibes"], attendu: 'rien', juste: ({ actions }) => actions.every((a) => /^réponse/.test(a)) },
  { n: 12, dit: ['Prépare la LOI pour Antibes'], attendu: 'tâche confiée à l’assistant', juste: ({ actions }) => actions.length === 1 && /^tâche/.test(actions[0]) && !/non confiée/.test(actions[0]) },
];

let justes = 0;
const lignes = [];
for (const sc of SCENARIOS) {
  const s = seance();
  for (const p of sc.avant || []) await s.dire(p);
  const avant = s.ecran.actions.length;
  for (const p of sc.dit) await s.dire(p);
  const actions = s.ecran.actions.slice(avant);
  const haiku = s.ecran.haiku.slice();
  const ok = sc.juste({ actions, champs: s.ecran.champs });
  if (ok) justes += 1;
  lignes.push({ n: sc.n, dit: sc.dit.join(' / '), attendu: sc.attendu, obtenu: actions.length ? actions.join(' ; ') : 'rien', haiku, ok });
}
for (const l of lignes) console.log(`${String(l.n).padStart(2)}. ${l.ok ? 'JUSTE' : 'FAUX '}  « ${l.dit} »\n      attendu : ${l.attendu}\n      obtenu  : ${l.obtenu}${l.haiku.length ? `\n      Haiku   : ${l.haiku.map((p) => `« ${p} »`).join(' ; ')}` : ''}`);
console.log(`\n${justes}/${SCENARIOS.length} justes`);
