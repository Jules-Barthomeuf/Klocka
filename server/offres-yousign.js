// Les offres, comptées sur Yousign (13 déc. 2026, Jules, avec l'export « RequestsList » de Yousign : « il faut exclure MDI
// parce que ce n'est pas un client ; que les trucs LOI ; et s'il y en a 2 ou 3, tu comptes juste en une, c'est juste une
// modification de la première LOI »). Twenty datait les offres au jour où la transaction y était saisie : beaucoup de LOI
// anciennes y sont entrées fin novembre, après Monday, et l'entonnoir affichait 52 % au lieu d'environ 17 %.
//
// Klocka n'a pas de compte Yousign : l'export CSV se dépose depuis les Statistiques ; on n'en garde que la date du premier
// envoi de chaque offre, si elle est signée et son nombre de versions : ni nom, ni mail, ni adresse.
//
// Une offre : une demande Yousign dont le nom dit LOI, lettre d'intention, offre ou proposition d'achat, avec au moins un
// signataire hors Klocka, ni brouillon ni MDI. Ses versions (V2, (1), (2)…) : même client et même bien (les mots du nom du
// document, sans ceux du client), à moins de 120 jours de la précédente ; un nom sans bien se rattache à l'offre du même
// client faite dans les 60 jours. Une offre
// compte si une de ses versions est signée ; elle date de son premier envoi.

import fs from 'fs';
import { Records } from './db.js';

// Le premier export (13 déc. 2026, Jules : « dépose le bon export ») : livré avec le code, réduit à la date et à « signée »
// de chaque offre, sans nom ni mail ni adresse. Il sert tant qu'aucun export n'a été déposé depuis l'écran.
const DEPART = new URL('./offres-yousign-depart.json', import.meta.url);

const ENTITE = 'ImportYousign';
const JOUR = 864e5;

/** Pure : le texte d'un CSV (guillemets doublés, virgules et retours dans les guillemets) en lignes d'objets. */
export function lireCsv(texte) {
  const lignes = [];
  let champ = '', ligne = [], dedans = false;
  const t = String(texte || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (dedans) {
      if (c === '"' && t[i + 1] === '"') { champ += '"'; i += 1; } else if (c === '"') dedans = false; else champ += c;
    } else if (c === '"') dedans = true;
    else if (c === ',') { ligne.push(champ); champ = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i += 1;
      ligne.push(champ); champ = '';
      if (ligne.some((x) => x !== '')) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  ligne.push(champ);
  if (ligne.some((x) => x !== '')) lignes.push(ligne);
  const [tete, ...reste] = lignes;
  if (!tete) return [];
  return reste.map((l) => Object.fromEntries(tete.map((k, i) => [k.trim(), (l[i] ?? '').trim()])));
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const OFFRE = /\bloi\b|lettre (d.?)?intention|offre d.?achat|^offre\b|offre achat|proposition d.?achat/;
const VIDES = new Set(['loi', 'lettre', 'intention', 'achat', 'offre', 'proposition', 'de', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'bien',
  'immobilier', 'docx', 'pdf', 'copie', 'vf', 'trame', 'pr', 'et', 'and', 'murs', 'commerce', 'rue', 'av', 'avenue', 'pl', 'place', 'bd', 'boulevard', 'cours', 'france', 'oc', 'yj', 'lb', 'am', 'ml', 'md', 'vb', 'cf']);
const estKlocka = (r) => /@klocka\./i.test(r.email) || /zulueta/i.test(r.nom);
const estMdi = (r) => /degli/i.test(r.nom) || /degli|lecoindesinvestisseurs|tokimo/i.test(r.email);

/** Pure : les mots du bien dans le nom du document, sans ceux du client ni les mots de forme. */
export function motsDuBien(nomDocument, client = '') {
  const duClient = new Set(norm(client).split(/[^a-z0-9]+/));
  return [...new Set(norm(nomDocument).replace(/\.(docx|pdf)\b/g, ' ').split(/[^a-z0-9]+/)
    .filter((m) => m.length > 1 && !VIDES.has(m) && !/^v\d+$/.test(m) && !duClient.has(m)))];
}

// Deux noms parlent du même bien s'ils ont la moitié de leurs mots en commun, ou un mot de lieu (quatre lettres au moins,
// pas un nombre) : « 63 rue du Taur » et « offre rue le Taur - Black and White Burger ».
const proches = (a, b) => {
  if (!a.length || !b.length) return false;
  const communs = a.filter((m) => b.includes(m));
  return communs.length / Math.min(a.length, b.length) >= 0.5 || communs.some((m) => m.length >= 4 && !/^\d+$/.test(m));
};
// Une version vient au plus 120 jours après la précédente ; au-delà, c'est une nouvelle offre.
const ECART_MAX = 120;

/** Pure : les lignes de l'export (une par signataire) en offres, une par client et par bien. */
export function offresDeLExport(lignes) {
  const demandes = new Map();
  for (const l of lignes) {
    const id = l['Signature Request Id'];
    if (!id) continue;
    const d = demandes.get(id) || { id, nom: l['Signature Request Name'] || '', statut: l.Status || '', envoi: (l['Sent At'] || l['Created At'] || '').slice(0, 10), signataires: [] };
    if (l['Recipient Email'] || l['Recipient Name']) d.signataires.push({ nom: l['Recipient Name'] || '', email: norm(l['Recipient Email']) });
    demandes.set(id, d);
  }
  const retenues = [...demandes.values()]
    .filter((d) => d.statut !== 'Draft' && d.envoi && OFFRE.test(norm(d.nom).replace(/_/g, ' ')))
    .map((d) => ({ ...d, clients: d.signataires.filter((r) => !estKlocka(r)) }))
    .filter((d) => d.clients.length && !d.signataires.some(estMdi))
    .map((d) => ({ ...d, cle: d.clients.map((r) => r.email || norm(r.nom)).sort()[0], mots: motsDuBien(d.nom, d.clients.map((r) => r.nom).join(' ')) }))
    .sort((a, b) => a.envoi.localeCompare(b.envoi));
  const offres = [];
  for (const d of retenues) {
    const o = offres.find((x) => x.cle === d.cle && ((proches(x.mots, d.mots) && Date.parse(d.envoi) - Date.parse(x.dernier) <= ECART_MAX * JOUR)
      || ((!x.mots.length || !d.mots.length) && Date.parse(d.envoi) - Date.parse(x.dernier) <= 60 * JOUR)));
    if (o) {
      o.versions += 1; o.dernier = d.envoi; o.signee ||= d.statut === 'Done';
      if (!o.mots.length) o.mots = d.mots;
    } else {
      offres.push({ cle: d.cle, client: d.clients[0].nom, document: d.nom, mots: d.mots, envoi: d.envoi, dernier: d.envoi, versions: 1, signee: d.statut === 'Done' });
    }
  }
  return offres.map(({ cle: _c, mots: _m, dernier: _d, ...o }) => o);
}

/** Garde les offres d'un export (le précédent est remplacé : l'export Yousign donne tout l'historique). */
export function importerExportYousign(texte, par = null) {
  const lignes = lireCsv(texte);
  if (!lignes.length || !('Signature Request Name' in lignes[0])) throw Object.assign(new Error("Ce fichier n'est pas l'export des demandes de Yousign."), { status: 400 });
  // On ne garde que ce que les comptes lisent : ni client, ni document.
  const offres = offresDeLExport(lignes).map((o) => ({ envoi: o.envoi, signee: o.signee, versions: o.versions }));
  const jusqua = lignes.reduce((m, l) => ((l['Created At'] || '') > m ? l['Created At'].slice(0, 10) : m), '');
  const donnees = { offres, jusqua, par, importe_le: new Date().toISOString() };
  const vu = Records.list(ENTITE)[0];
  if (vu) Records.update(ENTITE, vu.id, donnees); else Records.create(ENTITE, donnees);
  return { offres: offres.length, signees: offres.filter((o) => o.signee).length, jusqua };
}

/** Les offres signées gardées du dernier export, ou null s'il n'y en a pas. */
export function offresYousign() {
  let vu = Records.list(ENTITE)[0];
  if (!vu?.offres) {
    try { vu = JSON.parse(fs.readFileSync(DEPART, 'utf8')); } catch { return null; }
  }
  if (!vu?.offres) return null;
  return { offres: vu.offres.filter((o) => o.signee), jusqua: vu.jusqua, importe_le: vu.importe_le || null };
}
