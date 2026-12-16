// Les scénarios de la commande à la voix, mot par mot comme en vrai (16 déc. 2026, Jules) : chaque phrase arrive comme
// Voxtral la rend (le texte grandit d'un mot toutes les 250 ms, avec les pauses dites), l'écoute de l'application la
// traite avec les mêmes silences (src/components/pilote/CommandeVocale.jsx : 450, 900, 1 200 et 2 300 ms), sur une horloge
// simulée. Données fictives : aucun appel au serveur, aucune écriture en base, Haiku jamais appelé (noté « Haiku »).
// Ce fichier recopie la logique de l'écoute sans le DOM : si CommandeVocale.jsx change, le changer aussi.
//   npm run scenarios:voix
import { comprendreCommande, demandeArret, meilleurChamp, nombreSeul, normaliser, resoudreChoix } from '../src/lib/commande-vocale.js';

// Les silences de CommandeVocale.jsx.
const SILENCE_PAGE_MS = 450;
const SILENCE_CHAMP_MS = 900;
const SILENCE_FIN_MS = 1200;
const SILENCE_PHRASE_MS = 2300;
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

// --- L'horloge simulée ---------------------------------------------------------------------------------------------
function horloge() {
  let t = 0; let n = 0; const minuteries = new Map();
  return {
    get t() { return t; },
    poser(fn, ms) { n += 1; minuteries.set(n, { a: t + ms, fn }); return n; },
    oter(id) { minuteries.delete(id); },
    avancer(ms) {
      const fin = t + ms;
      for (;;) {
        const prochaine = [...minuteries.entries()].filter(([, m]) => m.a <= fin).sort((x, y) => x[1].a - y[1].a)[0];
        if (!prochaine) break;
        minuteries.delete(prochaine[0]); t = prochaine[1].a; prochaine[1].fn();
      }
      t = fin;
    },
  };
}

// --- L'écoute : la logique de CommandeVocale.jsx (entendre, finirPhrase, agir, remplirArme) -------------------------------
function seance() {
  const h = horloge();
  const ecran = { champs: champsDepart(), actions: [] };
  const e = { vu: [], courant: [], attente: null, silence: null, phrase: null, arme: null, allume: true };
  const faire = (x) => ecran.actions.push(x);
  const repondre = (texte, choix = null) => faire(choix ? `question « ${texte} » ${choix.map((c) => c.titre).join(' | ')}` : `réponse « ${texte} »`);
  const ouvrir = (aller) => faire(aller.genre === 'site' ? `ouvre ${aller.url}` : aller.genre === 'dossier' || aller.genre === 'projet'
    ? `ouvre ${aller.genre} ${CIBLES.find((c) => c.id === (aller.params.deal_id || aller.params.id))?.titre}`
    : `ouvre ${aller.genre} ${aller.page}${Object.keys(aller.params || {}).length ? ` ${JSON.stringify(aller.params)}` : ''}`);
  const ouvrirCible = (c) => ouvrir(c.genre === 'dossier' ? { genre: 'dossier', page: 'Analyse', params: { deal_id: c.id } } : { genre: 'projet', page: 'AdminProjets', params: { id: c.id } });
  const ecrire = (cible, valeur) => { const c = ecran.champs.find((x) => x.id === cible.id); faire(`écrit ${c.libelle} : ${c.valeur} → ${valeur}`); c.valeur = String(valeur); };
  const consommer = () => { e.vu = e.courant; h.oter(e.silence); h.oter(e.phrase); };

  const agir = (r, phrase) => {
    if (r.aller) { ouvrir(r.aller); return; }
    if (!r.modifier) return;
    const champs = ecran.champs;
    const libres = champs.filter((c) => !c.verrouille);
    let cible = r.modifier.champ ? meilleurChamp(r.modifier.champ, r.modifier.brut, libres) : null;
    const valeur = r.modifier.valeur ?? null;
    if (!cible) { faire(`Haiku (non appelé) choisirait un champ pour « ${phrase} »${valeur !== null ? `, valeur ${valeur}` : ''}`); return; }
    if (valeur === null) { e.arme = { cible, jusque: h.t + 30000 }; faire(`ouvre le champ ${cible.libelle}`); return; }
    e.arme = null;
    ecrire(cible, valeur);
  };
  const remplirArme = (seg) => {
    const a = e.arme;
    if (!a || h.t > a.jusque) return false;
    const n = nombreSeul(seg);
    if (n === null) return false;
    e.arme = null; ecrire(a.cible, n); return true;
  };
  const finirPhrase = (seg) => {
    if (!e.allume) return;
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c?.annule) { e.attente = null; repondre("D'accord, je laisse."); consommer(); return; }
      if (c) { e.attente = null; ouvrirCible(c); consommer(); return; }
    }
    const r = comprendreCommande(seg, { cibles: CIBLES, final: true, compte: { email: 'moi@klocka.immo' } });
    if (r.aller || r.modifier) { e.attente = null; agir(r, seg); }
    else if (r.mission) faire('tâche : renvoyée vers Gmail (dans Klocka, l’assistant n’est pas appelé)');
    else if (r.choix) { e.attente = r.choix; repondre(r.dire, r.choix); }
    else if (!e.attente) repondre(r.dire);
    else repondre('Je n’ai pas compris lequel.', e.attente);
    consommer();
  };
  const entendre = (t) => {
    if (!e.allume) return;
    const mots = String(t || '').trim().split(/\s+/).filter(Boolean);
    e.courant = mots;
    const memes = e.vu.length && mots.length > e.vu.length
      && e.vu.filter((m, i) => normaliser(m) === normaliser(mots[i] || '')).length >= Math.ceil(e.vu.length * 0.8);
    const seg = (memes ? mots.slice(e.vu.length) : mots === e.vu ? [] : (mots.length <= e.vu.length && mots.every((m, i) => normaliser(m) === normaliser(e.vu[i] || ''))) ? [] : mots).join(' ');
    if (!seg) return;
    h.oter(e.silence); h.oter(e.phrase);
    if (demandeArret(seg)) { e.allume = false; faire('micro coupé'); return; }
    if (e.arme && nombreSeul(seg) !== null) {
      e.silence = h.poser(() => { if (remplirArme(seg)) consommer(); }, SILENCE_CHAMP_MS);
      e.phrase = h.poser(() => finirPhrase(seg), SILENCE_PHRASE_MS);
      return;
    }
    if (e.attente) {
      const c = resoudreChoix(seg, e.attente);
      if (c && !c.annule) e.silence = h.poser(() => { e.attente = null; ouvrirCible(c); consommer(); }, SILENCE_FIN_MS);
    } else {
      const r = comprendreCommande(seg, { cibles: CIBLES, compte: { email: 'moi@klocka.immo' } });
      if (r.aller && r.sur) { agir(r, seg); consommer(); return; }
      if (r.aller || r.modifier) e.silence = h.poser(() => { agir(r, seg); consommer(); }, r.fin ? SILENCE_FIN_MS : r.modifier || r.long ? SILENCE_CHAMP_MS : SILENCE_PAGE_MS);
    }
    e.phrase = h.poser(() => finirPhrase(seg), SILENCE_PHRASE_MS);
  };

  // Voxtral : le texte de la séance grandit mot à mot ; « [pause 1 s] » laisse passer une seconde.
  let texte = '';
  const dire = (phrase) => {
    for (const morceau of phrase.split(/(\[pause [\d,]+ s\])/)) {
      const pause = morceau.match(/^\[pause ([\d,]+) s\]$/);
      if (pause) { h.avancer(Number(pause[1].replace(',', '.')) * 1000); continue; }
      for (const mot of morceau.trim().split(/\s+/).filter(Boolean)) {
        texte = texte ? `${texte} ${mot}` : mot;
        entendre(texte);
        h.avancer(MOT_MS);
      }
    }
    h.avancer(APRES_MS);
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
  { n: 9, avant: ['Mets le loyer à 13 000'], dit: ['Remets comme avant'], attendu: 'ancienne valeur (13 000 → 12 000 €)', juste: (x) => x.actions.some((a) => /^écrit Loyer/.test(a)) && loyer(x) === '12 000 €' },
  { n: 10, dit: ["Maxime m'a parlé du dossier Antibes"], attendu: 'rien', juste: ({ actions }) => actions.every((a) => /^réponse/.test(a)) },
  { n: 11, dit: ["N'ouvre pas Antibes"], attendu: 'rien', juste: ({ actions }) => actions.every((a) => /^réponse/.test(a)) },
  { n: 12, dit: ['Prépare la LOI pour Antibes'], attendu: 'tâche confiée à l’assistant', juste: ({ actions }) => actions.length === 1 && /^tâche/.test(actions[0]) },
];

let justes = 0;
const lignes = [];
for (const sc of SCENARIOS) {
  const s = seance();
  for (const p of sc.avant || []) s.dire(p);
  const avant = s.ecran.actions.length;
  for (const p of sc.dit) s.dire(p);
  const actions = s.ecran.actions.slice(avant);
  const ok = sc.juste({ actions, champs: s.ecran.champs });
  if (ok) justes += 1;
  lignes.push({ n: sc.n, dit: sc.dit.join(' / '), attendu: sc.attendu, obtenu: actions.length ? actions.join(' ; ') : 'rien', ok });
}
for (const l of lignes) console.log(`${String(l.n).padStart(2)}. ${l.ok ? 'JUSTE' : 'FAUX '}  « ${l.dit} »\n      attendu : ${l.attendu}\n      obtenu  : ${l.obtenu}`);
console.log(`\n${justes}/${SCENARIOS.length} justes`);
