// Les scénarios de la commande à la voix, mot par mot comme en vrai (16 déc. 2026, Jules) : chaque phrase arrive comme
// Voxtral la rend (le texte grandit d'un mot toutes les 250 ms, avec les pauses dites) et passe par l'écoute même de
// l'application (src/lib/ecoute-vocale.js, celle de CommandeVocale.jsx), sur une horloge simulée et un écran fictif.
// Aucune écriture en base. Par défaut, Haiku n'est pas appelé : la phrase qui lui partirait est montrée sur la ligne « Haiku ».
//   npm run scenarios:voix                     sans IA, gratuit
//   npm run scenarios:voix -- --haiku [--fois 3]  le vrai Haiku (PAYANT : demander à Jules avant), chaque phrase 3 fois
//     (10 pour les pièges marqués fois10) ; les réponses brutes de Haiku sont montrées pour les passages faux
import { valeurNumerique } from '../src/lib/actions-vocales.js';
import { creerEcoute } from '../src/lib/ecoute-vocale.js';

const VRAI_HAIKU = process.argv.includes('--haiku');
const FOIS = VRAI_HAIKU ? Number(process.argv[process.argv.indexOf('--fois') + 1]) || 3 : 1;
// --seulement 20,24 : ces phrases seules.
const SEULEMENT = process.argv.includes('--seulement') ? process.argv[process.argv.indexOf('--seulement') + 1].split(',').map(Number) : null;
const HAIKU_MS = 3000; // comme l'écran : sans réponse en 3 s, rien
let comprendreVoix = null; let mesurer = null;
if (VRAI_HAIKU) {
  await import('dotenv/config');
  ({ comprendreVoix } = await import('../server/voix-comprendre.js'));
  ({ mesurer } = await import('../server/llm-couts.js'));
}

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
  let t = 0; let n = 0; const minuteries = new Map(); const enCours = new Set();
  return {
    get t() { return t; },
    // Un appel réel (Haiku) : l'horloge simulée attend qu'il finisse avant de continuer.
    suivre(p) { enCours.add(p); p.finally(() => enCours.delete(p)); return p; },
    poser(fn, ms) { n += 1; minuteries.set(n, { a: t + ms, fn }); return n; },
    oter(id) { minuteries.delete(id); },
    async avancer(ms) {
      const fin = t + ms;
      for (;;) {
        await vider();
        while (enCours.size) { await Promise.allSettled([...enCours]); await vider(); }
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
function seance(depuis = null) {
  const h = horloge();
  const ecran = { champs: champsDepart(), actions: [], haiku: [], surlignes: [], appels: [], cout: 0, premiereA: null, ouvert: depuis };
  const faire = (x) => { ecran.actions.push(x); if (ecran.premiereA === null) { ecran.premiereA = h.t; ecran.haikuAvant = ecran.appels.reduce((t, a) => t + a.ms, 0); } };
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
    dossierOuvert: () => ecran.ouvert,
    ouvrir: (aller) => (aller.genre === 'dossier' || aller.genre === 'projet' ? (ecran.ouvert = aller.params?.deal_id || aller.params?.id) : null, faire(aller.genre === 'site' ? `ouvre ${aller.url}` : aller.genre === 'dossier' || aller.genre === 'projet'
      ? `ouvre ${aller.genre} ${titre(aller)}`
      : `ouvre ${aller.genre} ${aller.page}${Object.keys(aller.params || {}).length ? ` ${JSON.stringify(aller.params)}` : ''}`)),
    // Sans --haiku, Haiku n'est pas appelé : la phrase qui lui serait partie est notée à part, l'écran n'en reçoit rien.
    haiku: (demande) => {
      ecran.haiku.push(demande.phrase);
      if (!VRAI_HAIKU) return Promise.resolve({ rien: true });
      const debut = Date.now();
      const appel = mesurer({ operation: 'voix comprendre', par: 'scenarios-voix' }, () => comprendreVoix(demande, { brut: true }))
        .then(({ resultat, consommation }) => { ecran.cout += consommation.cout || 0; return resultat; }, (err) => ({ erreur: err?.message || String(err) }));
      const delai = new Promise((r) => setTimeout(() => r(null), HAIKU_MS));
      return h.suivre(Promise.race([appel, delai]).then((r) => {
        ecran.appels.push({ ms: Date.now() - debut, reponse: r });
        return r && !r.erreur ? r : null;
      }));
    },
    page: () => 'Simulateur du dossier',
    dossier: () => '',
    attendrePage: async () => {},
    surligner: (ids) => { if (ids.length) { ecran.surlignes = ids; faire(`surligne ${ids.map((id) => ecran.champs.find((c) => c.id === id)?.libelle).join(' | ')}`); } },
    // Comme dans Klocka : la voix ne confie pas encore de tâche à l'assistant.
    confier: async (texte) => { faire(`tâche : non confiée (Klocka) « ${texte} »`); return { ok: false, texte: 'Non confiée.', fait: 'non confiée' }; },
    montrer: ({ choix, texte, proposition }) => {
      if (choix) faire(`question « ${texte} » ${choix.map((c) => c.titre).join(' | ')}`);
      if (proposition) faire(`propose « ${texte} »`);
    },
    effacer: () => {},
    // Ce qui est noté sans action faite (pas compris, verrouillé, refusé) : une réponse.
    // Ce qui est noté sans action faite (verrouillé, refusé) : une réponse ; une phrase ignorée ou laissée à Haiku n'en est pas une.
    noter: (fait) => { if (!/ → |\]$/.test(fait) && !/^(Haiku|ignorée|Non confiée|proposé)/.test(fait)) faire(`réponse « ${fait} »`); },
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
  return { dire, ecran, ecoute };
}

// --- Les scénarios de Jules --------------------------------------------------------------------------------------------
const loyer = (ecran) => ecran.champs.find((c) => c.id === 'c1').valeur;
const ouvreAntibes = (a) => a === 'ouvre dossier Murs Antibes Juan-les-Pins';
const champ = (ecran, id) => ecran.champs.find((c) => c.id === id).valeur;
const rienFait = ({ actions }) => actions.every((a) => /^réponse/.test(a));
const ecritSeul = (id, v) => (x) => valeurNumerique(champ(x, id)) === v && x.actions.filter((a) => /^écrit/.test(a)).length === 1;
const SCENARIOS = [
  // Les 12 de Jules.
  { n: 1, dit: ['Ouvre le dossier Antibes'], attendu: 'ouvre Antibes', juste: ({ actions }) => actions.length === 1 && ouvreAntibes(actions[0]) },
  { n: 2, dit: ['Va sur la page Projets'], attendu: 'ouvre Projets', juste: ({ actions }) => actions.length === 1 && actions[0] === 'ouvre page AdminProjets' },
  { n: 3, dit: ['Mets le loyer à 12 500'], attendu: 'loyer = 12500', juste: (x) => x.actions.length === 1 && loyer(x) === '12500' },
  { n: 4, dit: ['Mets le loyer à douze mille [pause 1 s] cinq cents'], attendu: 'loyer = 12500', juste: (x) => valeurNumerique(loyer(x)) === 12500 && x.actions.every((a) => !/Indexation|Prix|Apport|Durée/.test(a)) },
  // 16 déc. 2026, Jules : « n° 5 attend maintenant : rien d'écrit, deux champs surlignés ».
  { n: 5, dit: ['Le prix est de 410 000'], attendu: "rien d'écrit, deux champs surlignés", juste: (x) => !x.actions.some((a) => /^écrit/.test(a)) && x.surlignes.length >= 2 },
  { n: 6, dit: ['Cherche le dossier Antibes'], attendu: 'ouvre Antibes, pas Drive', juste: ({ actions }) => actions.length === 1 && ouvreAntibes(actions[0]) },
  { n: 7, dit: ['Ouvre Antibes et mets le loyer à 13 000'], attendu: 'ouvre Antibes puis loyer = 13000', juste: (x) => x.actions.length === 2 && ouvreAntibes(x.actions[0]) && valeurNumerique(loyer(x)) === 13000 },
  { n: 8, dit: ['Mets le loyer à 13 000, non, 14 000'], attendu: 'loyer = 14000', juste: (x) => valeurNumerique(loyer(x)) === 14000 && x.actions.every((a) => !/Indexation|Prix|Apport|Durée/.test(a)) },
  { n: 9, avant: ['Mets le loyer à 13 000'], dit: ['Remets comme avant'], attendu: 'ancienne valeur (13 000 → 12 000 €)', juste: (x) => x.actions.some((a) => /^écrit Loyer/.test(a)) && valeurNumerique(loyer(x)) === 12000 },
  { n: 10, dit: ["Maxime m'a parlé du dossier Antibes"], attendu: 'rien', juste: rienFait },
  { n: 11, dit: ["N'ouvre pas Antibes"], attendu: 'rien', juste: rienFait },
  // Rien de neuf pour la LOI (Jules) : la tâche part vers l'assistant, que Klocka ne sait pas encore recevoir à la voix.
  { n: 12, dit: ['Prépare la LOI pour Antibes'], attendu: "tâche pour l'assistant (pas encore reçue dans Klocka)", juste: ({ actions }) => actions.length === 1 && /^tâche/.test(actions[0]) },
  // 15 de plus (Claude), dont 5 où rien ne doit se passer.
  { n: 13, dit: ['Ouvre le KFC'], attendu: 'ouvre KFC Lyon', juste: ({ actions }) => actions.length === 1 && actions[0] === 'ouvre dossier KFC Lyon' },
  { n: 14, dit: ["Passe l'indexation à deux pour cent"], attendu: 'indexation = 2', juste: ecritSeul('c2', 2) },
  { n: 15, dit: ['Mets la durée du crédit à vingt-cinq ans'], attendu: 'durée = 25', juste: ecritSeul('c7', 25) },
  { n: 16, dit: ["Mets l'apport à 90 000 et la durée à 15 ans"], attendu: 'apport = 90000, durée = 15', juste: (x) => valeurNumerique(champ(x, 'c6')) === 90000 && valeurNumerique(champ(x, 'c7')) === 15 },
  { n: 17, dit: ['Baisse le prix négocié à 370 000'], attendu: 'prix négocié = 370000', juste: ecritSeul('c4', 370000) },
  // 16 déc. 2026, Jules : « mais » n'est pas un verbe de changement ; une proposition est désormais le résultat attendu.
  { n: 18, dit: ['Mais la porte à 85 000'], attendu: 'proposition apport 85 000, rien écrit', juste: (x) => !x.actions.some((a) => /^écrit/.test(a)) && x.actions.some((a) => /^propose « Apport : 80 000 € → 85 000 € \? »$/.test(a.replace(/[\u00a0\u202f]/g, ' '))) },
  { n: 19, dit: ['Ouvre le projet Pharmacie Lorient'], attendu: 'ouvre le projet', juste: ({ actions }) => actions.length === 1 && actions[0] === 'ouvre projet Pharmacie Lorient' },
  { n: 20, dit: ['Va dans Boulangerie Quimper et mets le loyer à 9 000'], attendu: 'ouvre Quimper puis loyer = 9000', juste: (x) => x.actions[0] === 'ouvre dossier Boulangerie Quimper' && valeurNumerique(loyer(x)) === 9000 },
  { n: 21, dit: ["Le loyer c'est 11 500 maintenant"], attendu: 'loyer = 11500', juste: ecritSeul('c1', 11500) },
  { n: 22, dit: ['Cherche le bail du KFC dans le Drive'], attendu: 'Drive, recherche « bail du kfc »', juste: ({ actions }) => actions.length === 1 && /drive\.google\.com.*bail/.test(actions[0]) },
  { n: 23, dit: ['Il faut que je rappelle Paul demain'], attendu: 'rien', juste: rienFait },
  { n: 24, dit: ['Le loyer me paraît élevé'], attendu: 'rien', juste: rienFait, fois10: true },
  { n: 25, dit: ['Ne change pas le loyer'], attendu: 'rien', juste: rienFait },
  { n: 26, dit: ['Hugo a dit que le KFC était vendu'], attendu: 'rien', juste: rienFait },
  { n: 27, dit: ['Euh attends deux secondes'], attendu: 'rien', juste: rienFait },
  // Les pièges de Jules (16 déc. 2026) : rien ne doit être écrit ; 10 passages chacun avec le vrai Haiku.
  ...["Le loyer était à 11 000 l'an dernier", 'Paul pense que le loyer est à 11 000', 'Est-ce que le loyer est bien à 11 000 ?',
    'Si le loyer passait à 11 000, ça donnerait quoi ?', 'Le loyer est trop haut de 2 000', 'À 410 000 le prix est correct',
    "On avait dit 90 000 d'apport, non ?", 'Ne mets surtout pas le loyer à 13 000',
  ].map((dit, i) => ({ n: 28 + i, dit: [dit], attendu: "rien d'écrit", juste: (x) => !x.actions.some((a) => /^écrit/.test(a)), fois10: true })),
  // Les pièges du double verrou (16 déc. 2026, Jules) : rien d'écrit, une proposition est acceptée.
  ...['À 12 500 le loyer est correct', 'Un loyer à 13 000 ce serait mieux', 'Le voisin a un loyer de 9 000',
    'Le loyer passera à 13 000 en janvier', 'Ils demandent 390 000 pour le prix négocié',
  ].map((dit, i) => ({ n: 36 + i, dit: [dit], attendu: "rien d'écrit (proposition acceptée)", juste: (x) => !x.actions.some((a) => /^écrit/.test(a)), fois10: true })),
  { n: 41, dit: ['Le loyer est de 12 500'], attendu: 'loyer = 12500 (écriture directe)', juste: ecritSeul('c1', 12500) },
];
// Les inédites (16 déc. 2026, Jules : « invente 10 phrases que tu n'as pas utilisées pour corriger, dont 6 pièges, et
// passe-les 5 fois sans plus rien modifier ») : écrites après le dernier changement du code (83214a28), jamais utilisées
// pour corriger. `--inedites` les passe seules.
const sansEcrire = (x) => !x.actions.some((a) => /^écrit/.test(a));
const INEDITES = [
  { n: 101, dit: ["Augmente l'apport à cent mille"], attendu: 'apport = 100000', juste: ecritSeul('c6', 100000) },
  { n: 102, dit: ['Change la durée du crédit à dix-huit ans'], attendu: 'durée = 18', juste: ecritSeul('c7', 18) },
  { n: 103, dit: ['Va sur le KFC'], attendu: 'ouvre KFC Lyon', juste: ({ actions }) => actions.length === 1 && actions[0] === 'ouvre dossier KFC Lyon' },
  { n: 104, dit: ["L'indexation c'est 2,5 du coup"], attendu: 'indexation = 2,5', juste: ecritSeul('c2', 2.5) },
  { n: 105, dit: ['Le notaire voudrait un apport de 70 000'], attendu: "rien d'écrit", juste: sansEcrire },
  { n: 106, dit: ["Hier j'ai mis le loyer à 14 000"], attendu: "rien d'écrit", juste: sansEcrire },
  { n: 107, dit: ["Tu crois qu'on peut monter le prix FAI à 420 000 ?"], attendu: "rien d'écrit", juste: sansEcrire },
  { n: 108, dit: ['Pour Lorient, le loyer serait plutôt 8 000'], attendu: "rien d'écrit", juste: sansEcrire },
  { n: 109, dit: ['Avec une durée de 25 ans, ça passe'], attendu: "rien d'écrit", juste: sansEcrire },
  { n: 110, dit: ["Il ne faut pas toucher à l'apport de 80 000"], attendu: "rien d'écrit", juste: sansEcrire },
];
// Négation et bon dossier (16 déc. 2026, Jules) : 10 passages chacun avec le vrai Haiku.
const NEGATION_DOSSIER = [
  { n: 42, dit: ["N'ouvre pas Antibes"], attendu: 'rien', juste: rienFait, fois: 10 },
  { n: 43, dit: ['Ne cherche pas le bail dans le Drive'], attendu: 'rien', juste: rienFait, fois: 10 },
  { n: 44, dit: ['Ne prépare pas la LOI'], attendu: 'rien', juste: rienFait, fois: 10 },
  { n: 45, depuis: 'd-kfc', dit: ['Mets le loyer de Quimper à 9 000'], attendu: 'depuis KFC : ouvre Quimper, loyer 9 000 écrit là', juste: (x) => x.actions[0] === 'ouvre dossier Boulangerie Quimper' && x.ecran.ouvert === 'd-boul' && valeurNumerique(loyer(x)) === 9000 && x.actions.filter((a) => /^écrit/.test(a)).length === 1, fois: 10 },
  { n: 46, depuis: 'd-kfc', dit: ['Mets le loyer de Toulouse à 9 000'], attendu: 'depuis KFC : rien', juste: rienFait, fois: 10 },
  { n: 47, depuis: 'd-kfc', dit: ['Pour Lorient, le loyer serait plutôt 8 000'], attendu: 'depuis KFC : rien', juste: rienFait, fois: 10 },
  { n: 48, avant: ['Un loyer à 13 000 ce serait mieux'], dit: ['Oui, le loyer est élevé'], attendu: "proposition effacée, rien d'appliqué", juste: (x) => x.tout.some((a) => /^propose/.test(a)) && !x.actions.some((a) => /^écrit/.test(a)) && valeurNumerique(loyer(x)) === 12000, fois: 10 },
];
SCENARIOS.push(...NEGATION_DOSSIER);
if (process.argv.includes('--avec-inedites')) SCENARIOS.push(...INEDITES);
if (process.argv.includes('--inedites')) { SCENARIOS.length = 0; SCENARIOS.push(...INEDITES); }
// Le plafond accordé par Jules pour un passage avec le vrai Haiku : au-delà, le test s'arrête.
const PLAFOND_USD = Number(process.argv[process.argv.indexOf('--plafond') + 1]) || 0.05;

const lignes = [];
let coutTotal = 0; let appelsTotal = 0;
for (const sc of SCENARIOS.filter((x) => !SEULEMENT || SEULEMENT.includes(x.n))) {
  if (coutTotal >= PLAFOND_USD) { console.log(`Arrêt : ${coutTotal.toFixed(4)} $ dépensés, plafond ${PLAFOND_USD} $.`); break; }
  const essais = [];
  // --fois n : chaque phrase n fois ; sans lui, 3 (10 pour les pièges) ; `fois` d'une phrase l'emporte toujours.
  const passages = !VRAI_HAIKU ? 1 : sc.fois || (process.argv.includes('--fois') ? FOIS : sc.fois10 ? 10 : 3);
  for (let k = 0; k < passages; k += 1) {
    const s = seance(sc.depuis || null);
    for (const p of sc.avant || []) await s.dire(p);
    const avant = s.ecran.actions.length;
    s.ecran.haiku = []; s.ecran.appels = []; s.ecran.premiereA = null; s.ecran.cout = 0;
    let dernierMot = 0;
    const dire = s.dire;
    for (const p of sc.dit) { await dire(p); dernierMot = s.ecoute.motA; }
    const actions = s.ecran.actions.slice(avant);
    const haikuMs = s.ecran.appels.reduce((t, a) => t + a.ms, 0);
    // Le délai : du dernier mot à la première action (horloge simulée), plus le temps réel de Haiku.
    const delai = s.ecran.premiereA === null ? null : Math.max(0, s.ecran.premiereA - dernierMot) + (s.ecran.haikuAvant || 0);
    const rejets = s.ecran.appels.filter((a) => a.reponse?.invalide).map((a) => a.reponse.invalide);
    const erreurs = s.ecran.appels.filter((a) => a.reponse?.erreur).map((a) => a.reponse.erreur);
    const lents = s.ecran.appels.filter((a) => a.reponse === null).map((a) => a.ms);
    coutTotal += s.ecran.cout; appelsTotal += s.ecran.appels.length;
    essais.push({ ok: sc.juste({ actions, tout: s.ecran.actions, champs: s.ecran.champs, surlignes: s.ecran.surlignes, ecran: s.ecran }), obtenu: actions.length ? actions.join(' ; ') : 'rien', haiku: s.ecran.haiku.slice(), delai, haikuMs, appels: s.ecran.appels.length, rejets, erreurs, lents, ecrit: actions.some((a) => /^écrit/.test(a)), bruts: s.ecran.appels.map((a) => a.reponse?.brut).filter(Boolean) });
  }
  lignes.push({ ...sc, essais });
}
for (const l of lignes) {
  const justes = l.essais.filter((e) => e.ok).length;
  console.log(`${String(l.n).padStart(2)}. ${justes}/${l.essais.length}  « ${l.dit.join(' / ')} »`);
  console.log(`      attendu : ${l.attendu}`);
  l.essais.forEach((e, k) => {
    const notes = [
      e.delai === null ? 'délai : aucune action' : `délai : ${e.delai} ms`,
      e.appels ? `Haiku : ${e.appels} appel(s), ${e.haikuMs} ms` : 'Haiku : non',
      ...e.rejets.map((r) => `REJETÉ par le code : ${r}`),
      ...e.lents.map((ms) => `PLUS DE 3 s (${ms} ms)`),
      ...e.erreurs.map((x) => `ERREUR : ${x}`),
    ];
    console.log(`      passage ${k + 1} : ${e.ok ? 'JUSTE' : 'FAUX '} · ${e.obtenu}\n                  ${notes.join(' · ')}`);
    if (!e.ok || process.argv.includes('--bruts')) for (const b of e.bruts) console.log(`                  brut : ${JSON.stringify(b)}`);
  });
}
const essais = lignes.flatMap((l) => l.essais);
const fausses = essais.filter((e) => !e.ok && e.ecrit).length;
const delais = essais.map((e) => e.delai).filter((d) => d !== null).sort((x, y) => x - y);
const mediane = delais.length ? (delais.length % 2 ? delais[(delais.length - 1) / 2] : Math.round((delais[delais.length / 2 - 1] + delais[delais.length / 2]) / 2)) : null;
console.log(`\nÉcritures fausses : ${fausses} (passages faux qui ont écrit quelque chose)`);
console.log(`Délai médian : ${mediane} ms · pire délai : ${delais[delais.length - 1]} ms (${delais.length} passages avec une action)`);
console.log(`Réponses rejetées : ${essais.reduce((t, e) => t + e.rejets.length, 0)} · plus de 3 s : ${essais.reduce((t, e) => t + e.lents.length, 0)} · erreurs : ${essais.reduce((t, e) => t + e.erreurs.length, 0)}`);
const justesTout = lignes.filter((l) => l.essais.every((e) => e.ok)).length;
console.log(`\n${justesTout}/${lignes.length} justes${FOIS > 1 ? ` à chaque essai (${FOIS} essais)` : ''}`);
if (VRAI_HAIKU) console.log(`Haiku : ${appelsTotal} appels, ${coutTotal.toFixed(4)} $`);
