// Le mode appel écrit dans « Agents immobiliers » (MONDAY_BOARD_AGENTS), le
// tableau de référence de l'équipe : une ligne = un contact chez une agence
// (spec du 7 oct. 2026, qui remplace la décision du 25 sept. de ne pas y
// écrire). Seuls les appels aboutis y entrent ; les sans-réponse restent dans
// la plateforme.
//
//   Retrouver la ligne : téléphone, puis mail, puis agence + ville, puis nom
//     du contact. Un doute entre deux lignes se demande à l'écran ; jamais de
//     doublon créé en silence.
//   Écrire, relire, comparer chaque champ : le reçu ne passe au vert que si
//     Monday a ce qu'on voulait y mettre.
//   Annuler : les valeurs d'avant reviennent, une ligne créée à l'instant est
//     retirée.
//
// Propriétés et Priorité ne sont jamais touchées. Remarques s'allonge d'une
// ligne datée par appel, sans rien écraser.

import * as R from './regles.js';
import { telephoneInternational } from './compris.js';
import { lienMonday } from '../monday.js';

const TITRES = {
  prenom: ['Prénom'], spoc: ['SPOC', 'Analyste'], email: ['E-mail', 'Email'], telephone: ['Téléphone'],
  ville: ['Ville'], entreprise: ['Entreprise', 'Agence'], remarques: ['Remarques'], relance: ['Prochaine relance'],
  // Date : le jour du dernier appel abouti.
  date_contact: ['Date'],
  // Les colonnes ajoutées le 7 oct. 2026 : Statut (la dernière issue), Dernier
  // contact (« 07/10/2026 · Nora »), Liste de diffusion (Oui / Non).
  statut: ['Statut'], dernier_contact: ['Dernier contact'], diffusion: ['Liste de diffusion'],
};

export const CONTACT_VIDE = '\u200b';
// Une fiche sans contact sûr : le nom de l'agence (13 oct. 2026, Jules ; avant, « À préciser · <agence> »),
// que l'on renomme dans Monday ou que Klocka remplace dès qu'il entend un nom.
export const aPreciser = (agence) => String(agence || 'Agence').trim().slice(0, 250);
const nomProvisoire = (nom, agence = null) => { const n = R.norm(nom); return n === '' || n === 'accueil' || n.startsWith('a preciser') || (!!agence && n === R.norm(agence)); };
export const tableauAgents = () => (fauxMonday ? 'faux-tableau' : (process.env.MONDAY_BOARD_AGENTS || '').trim());
export const lienLigne = (id, tableau = tableauAgents()) => lienMonday(tableau, id);

/** Les colonnes d'« Agents immobiliers » telles qu'elles sont (8 oct. 2026), pour montrer en essai ce qui serait écrit. */
export const COLONNES_DU_TABLEAU = [
  { id: 'spoc', title: 'SPOC', type: 'people' }, { id: 'prenom', title: 'Prénom', type: 'text' }, { id: 'date_contact', title: 'Date', type: 'date' },
  { id: 'email', title: 'E-mail', type: 'email' }, { id: 'phone', title: 'Téléphone', type: 'phone' }, { id: 'statut', title: 'Statut', type: 'status' },
  { id: 'dernier', title: 'Dernier contact', type: 'text' }, { id: 'diffusion', title: 'Liste de diffusion', type: 'status' }, { id: 'ville', title: 'Ville', type: 'text' },
  { id: 'entreprise', title: 'Entreprise', type: 'dropdown' }, { id: 'remarques', title: 'Remarques', type: 'text' }, { id: 'relance', title: 'Prochaine relance', type: 'date' },
];

/** Pure : l'aperçu d'une nouvelle ligne, sans Monday (le mode essai). */
// Le SPOC s'y montre aussi : l'identifiant Monday ne sert qu'à l'écriture.
export const apercuSansMonday = (donnees) => valeursPour(null, colonnesParTitre(COLONNES_DU_TABLEAU), { ...donnees, analyste_monday_id: donnees.analyste_monday_id || -1, analyste_nom: donnees.analyste_nom || null }).apercu;

/** Pure : les colonnes du tableau par leur titre, avec leur type. */
export function colonnesParTitre(liste) {
  const out = {};
  for (const [cle, titres] of Object.entries(TITRES)) {
    const voulus = titres.map(R.norm);
    const c = liste.find((x) => voulus.includes(R.norm(x.title)));
    if (c) out[cle] = { id: c.id, type: c.type };
  }
  return out;
}

const emailsDe = (t) => String(t || '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
const nomNorm = (n) => R.norm(n).replace(/\b(madame|monsieur|mme|m)\b/g, '').replace(/\s+/g, ' ').trim();

/** Pure : les lignes du tableau, lisibles. */
export function lignesDuTableau(items, cols) {
  const t = (it, k) => (cols[k] ? String(it.colonnes?.[cols[k].id] ?? '').trim() : '');
  return (items || []).map((it) => ({
    id: String(it.id), nom: it.nom || '', telephone: t(it, 'telephone'), emails: emailsDe(t(it, 'email')),
    entreprise: t(it, 'entreprise'), ville: t(it, 'ville'), remarques: t(it, 'remarques'), relance: t(it, 'relance'),
    spoc: t(it, 'spoc'), prenom: t(it, 'prenom'),
    statut: t(it, 'statut'), diffusion: t(it, 'diffusion'), date_contact: t(it, 'date_contact'), dernier_contact: t(it, 'dernier_contact'),
    ...(it.fiches_recues != null ? { fiches_recues: it.fiches_recues, dans_mes_agents: !!it.dans_mes_agents } : {}),
  }));
}

const resume = (l) => ({ id: l.id, nom: l.nom, entreprise: l.entreprise || null, ville: l.ville || null, telephone: l.telephone || null, email: l.emails[0] || null, lien: lienLigne(l.id) });

/**
 * Pure : la ligne d'un contact. Rend { etat: 'trouvee' | 'doute' | 'nouvelle',
 * ligne?, par?, candidates? }. Le téléphone d'abord, puis le mail, puis
 * l'agence et la ville, puis le nom du contact.
 */
export function trouverLigne(lignes, cible = {}) {
  const m = trouverLigne0(lignes, cible);
  if (!cible.contact_choisi || !cible.contact) return m;
  // La personne choisie à l'écran (« Qui a décroché ? », 24 nov. 2026) : une ligne = un contact. La ligne trouvée par le
  // standard ou l'agence est la sienne si elle porte son nom (ou un nom provisoire, qui se complète) ; sinon sa ligne à
  // elle dans l'agence, sinon une nouvelle ligne, plutôt que d'écrire sur celle d'un collègue.
  const sienne = (l) => memePersonne(l.nom, cible.contact) || nomProvisoire(l.nom, l.entreprise || cible.agence);
  if (m.etat === 'trouvee') {
    const l = lignes.find((x) => x.id === m.ligne.id);
    if (!l || sienne(l)) return m;
  }
  if (m.etat === 'nouvelle') return m;
  const a = R.norm(cible.agence);
  const v = R.norm(cible.ville);
  const siennes = lignes.filter((l) => memePersonne(l.nom, cible.contact) && ((a && R.norm(l.entreprise) === a) || (m.candidates || []).some((c) => c.id === l.id) || (!a && v && R.norm(l.ville) === v)));
  if (siennes.length === 1) return { etat: 'trouvee', ligne: resume(siennes[0]), par: 'nom choisi' };
  if (siennes.length > 1) return { etat: 'doute', par: 'nom choisi', candidates: siennes.slice(0, 4).map(resume) };
  const provisoires = m.etat === 'doute' ? (m.candidates || []).filter((c) => nomProvisoire(c.nom, c.entreprise || cible.agence)) : [];
  if (provisoires.length === 1) return { etat: 'trouvee', ligne: provisoires[0], par: 'ligne à compléter' };
  return { etat: 'nouvelle', par: 'nom choisi' };
}

/**
 * Pure : deux noms pour la même personne. Même nom, ou même prénom quand l'un des deux n'a que le prénom ou l'initiale
 * du nom (« Sophie L. », « Sophie »).
 */
export function memePersonne(x, y) {
  const mots = (n) => nomNorm(n).replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const a = mots(x);
  const b = mots(y);
  if (!a.length || !b.length) return false;
  if (a.join(' ') === b.join(' ')) return true;
  if (a[0] !== b[0]) return false;
  if (a.length === 1 || b.length === 1) return true;
  return a[1][0] === b[1][0] && (a[1].length === 1 || b[1].length === 1);
}

function trouverLigne0(lignes, { telephones = [], emails = [], agence = null, ville = null, contact = null } = {}) {
  const contactN = contact ? nomNorm(contact) : '';
  const parContact = (l) => contactN && nomNorm(l.nom) === contactN;
  const trancher = (trouvees, par) => {
    if (trouvees.length === 1) return { etat: 'trouvee', ligne: resume(trouvees[0]), par };
    const memeContact = trouvees.filter(parContact);
    if (memeContact.length === 1) return { etat: 'trouvee', ligne: resume(memeContact[0]), par: `${par} et nom` };
    return { etat: 'doute', par, candidates: trouvees.slice(0, 4).map(resume) };
  };
  const tels = telephones.map(R.normTel).filter(Boolean);
  if (tels.length) {
    const t = lignes.filter((l) => R.normTel(l.telephone) && tels.includes(R.normTel(l.telephone)));
    if (t.length) return trancher(t, 'téléphone');
  }
  const mails = emails.map(R.normEmail).filter(Boolean);
  if (mails.length) {
    const t = lignes.filter((l) => l.emails.some((e) => mails.includes(e)));
    if (t.length) return trancher(t, 'mail');
  }
  if (agence) {
    const a = R.norm(agence);
    const v = R.norm(ville);
    const t = lignes.filter((l) => R.norm(l.entreprise) === a && (!v || !l.ville || R.norm(l.ville) === v));
    if (t.length) {
      const memeContact = t.filter(parContact);
      if (memeContact.length === 1) return { etat: 'trouvee', ligne: resume(memeContact[0]), par: 'agence et nom' };
      // Une ligne = un contact : un autre interlocuteur de la même agence est
      // une ligne de plus, mais on le demande plutôt que de le décider.
      return { etat: 'doute', par: 'agence', candidates: t.slice(0, 4).map(resume) };
    }
  }
  if (contactN) {
    const t = lignes.filter(parContact);
    const memeVille = t.filter((l) => ville && R.norm(l.ville) === R.norm(ville));
    if (memeVille.length === 1) return { etat: 'trouvee', ligne: resume(memeVille[0]), par: 'nom et ville' };
    if (t.length) return { etat: 'doute', par: 'nom', candidates: t.slice(0, 4).map(resume) };
  }
  return { etat: 'nouvelle' };
}

/** Pure : la ligne datée des Remarques : « 07/10/2026 · Nora · Pas de bien pour l'instant · résumé ». */
// La remarque dit ce que l'agent a dit et ce qui compte (8 oct. 2026, Jules) :
// ni qui a appelé (le SPOC le dit), ni l'issue, seulement la date et le
// résumé. L'issue ne sert qu'à défaut de résumé.
export function ligneDeRemarque({ jour, issue, resume: r = '', ne_plus_appeler = false }) {
  const j = String(jour || '').slice(0, 10);
  const date = j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : '';
  const texte = String(r || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  return [date, ne_plus_appeler ? 'Ne plus appeler' : null, texte || issue].filter(Boolean).join(' · ');
}

/**
 * Pure : ce qu'on écrit sur la ligne, ce qu'on doit y relire, et l'aperçu
 * « avant → après » de l'écran d'actions. `ligne` : la ligne existante, ou
 * null pour en créer une.
 */
export function valeursPour(ligne, cols, d) {
  const valeurs = {};
  const attendus = [];
  const apercu = [];
  const avant = ligne || {};
  const poser = (cle, titre, valeur, attendu, montre, mode = 'egal') => {
    if (!cols[cle]) return;
    valeurs[cols[cle].id] = valeur;
    attendus.push({ cle, titre, colonne: cols[cle].id, attendu, mode });
    apercu.push({ titre, avant: avant[cle] ?? '', apres: montre ?? attendu });
  };
  // Le nom de la ligne : l'interlocuteur, sinon « À préciser · <agence> » (12 oct. 2026 ; l'espace invisible
  // d'avant ne se laissait pas compléter). Une ligne existante garde le sien, sauf s'il est provisoire
  // (vide, « Accueil », « À préciser ») et qu'un nom sûr arrive.
  const contact = d.contact || null;
  // Un rappel entrant d'un autre interlocuteur : son nom remplace celui de la ligne (13 oct. 2026).
  const rp = ligne && d.remplacer ? d.remplacer : null;
  const provisoire = ligne ? nomProvisoire(ligne.nom, ligne.entreprise || d.agence) : false;
  const autreNom = !!(rp?.contact && !provisoire && R.norm(rp.contact) !== R.norm(ligne.nom));
  const nom = !ligne ? contact || aPreciser(d.agence) : ((provisoire && contact) || autreNom ? contact || rp.contact : null);
  if (nom) { valeurs.name = nom; attendus.push({ cle: 'nom', titre: 'Contact', colonne: 'name', attendu: nom }); apercu.push({ titre: 'Contact', avant: ligne?.nom || '', apres: nom }); }
  // Une ligne au nom provisoire, sans nom sûr cette fois : la case Contact se montre quand même, pour qu'on y tape le nom.
  else if (ligne && provisoire) apercu.push({ titre: 'Contact', avant: ligne.nom || '', apres: '' });
  if (d.ville && R.norm(avant.ville) !== R.norm(d.ville)) poser('ville', 'Ville', String(d.ville), String(d.ville));
  if (d.agence && !avant.entreprise) poser('entreprise', 'Entreprise', cols.entreprise?.type === 'dropdown' ? { labels: [String(d.agence).slice(0, 100)] } : String(d.agence), String(d.agence).slice(0, 100));
  if (d.remarque && !String(avant.remarques || '').includes(d.remarque)) {
    // Les lignes vides en tête (13 oct. 2026, Jules : « des lignes blanches en haut ») ne se recopient plus.
    const texte = [String(avant.remarques || '').replace(/\u200b/g, '').trim(), d.remarque].filter(Boolean).join('\n');
    poser('remarques', 'Remarques', cols.remarques?.type === 'long_text' ? { text: texte } : texte, d.remarque, `+ ${d.remarque}`, 'contient');
  }
  // Prochaine relance : la date, ou vide pour « Pas intéressé ».
  const relance = d.relance || '';
  if (String(avant.relance || '').slice(0, 10) !== relance) poser('relance', 'Prochaine relance', relance ? { date: relance } : '', relance);
  const tel = telephoneInternational(d.telephone);
  const telNouveau = rp?.telephone ? telephoneInternational(rp.telephone) : null;
  const autreTel = !!(telNouveau && avant.telephone && R.normTel(avant.telephone) !== R.normTel(telNouveau));
  if (autreTel) poser('telephone', 'Téléphone', cols.telephone?.type === 'phone' ? { phone: telNouveau, countryShortName: 'FR' } : telNouveau, telNouveau, rp.telephone, 'telephone');
  else if (tel && !avant.telephone) poser('telephone', 'Téléphone', cols.telephone?.type === 'phone' ? { phone: tel, countryShortName: 'FR' } : tel, tel, d.telephone, 'telephone');
  const email = R.normEmail(d.email);
  const emailNouveau = rp?.email ? R.normEmail(rp.email) : null;
  const autreEmail = !!(emailNouveau && (avant.emails || []).length && !(avant.emails || []).map(R.normEmail).includes(emailNouveau));
  if (autreEmail) poser('email', 'E-mail', cols.email?.type === 'email' ? { email: emailNouveau, text: emailNouveau } : emailNouveau, emailNouveau, emailNouveau, 'contient');
  else if (email && !(avant.emails || []).length) poser('email', 'E-mail', cols.email?.type === 'email' ? { email, text: email } : email, email, email, 'contient');
  // Un SPOC choisi à l'écran (`spoc_force`, 15 nov. 2026) remplace celui de la ligne ; sinon on ne pose que sur une case vide.
  if (d.analyste_monday_id && (!avant.spoc || d.spoc_force)) poser('spoc', 'SPOC', { personsAndTeams: [{ id: Number(d.analyste_monday_id), kind: 'person' }] }, d.analyste_nom || '', d.analyste_nom || '', 'non_vide');
  const prenom = contact ? String(contact).replace(/^(madame|monsieur)\s+/i, '').split(/\s+/)[0] : null;
  // Le prénom se complète aussi plus tard, quand le nom arrive sur une ligne qui n'en avait pas.
  if (prenom && (!avant.prenom || autreNom) && (!ligne || nom) && R.norm(prenom) !== R.norm(avant.prenom)) poser('prenom', 'Prénom', prenom, prenom);
  const jourFr = d.dernier_contact ? `${d.dernier_contact.slice(8, 10)}/${d.dernier_contact.slice(5, 7)}/${d.dernier_contact.slice(0, 4)}` : null;
  // « Date » sur le tableau, « Dernier contact » à l'écran (8 oct. 2026) : c'est le jour du dernier contact.
  if (d.dernier_contact && cols.date_contact) poser('date_contact', 'Dernier contact', cols.date_contact.type === 'date' ? { date: d.dernier_contact } : jourFr, cols.date_contact.type === 'date' ? d.dernier_contact : jourFr);
  if (d.statut) poser('statut', 'Statut', cols.statut?.type === 'status' ? { label: d.statut } : d.statut, d.statut);
  if (d.dernier_contact && cols.dernier_contact) {
    const t = cols.dernier_contact.type;
    const texte = [jourFr, d.analyste_nom].filter(Boolean).join(' · ');
    poser('dernier_contact', cols.date_contact ? 'Dernier contact, par qui' : 'Dernier contact', t === 'date' ? { date: d.dernier_contact } : t === 'long_text' ? { text: texte } : texte, t === 'date' ? d.dernier_contact : texte);
  }
  if (d.diffusion != null && cols.diffusion) {
    const t = cols.diffusion.type;
    const oui = d.diffusion ? 'Oui' : 'Non';
    if (t === 'checkbox') poser('diffusion', 'Liste de diffusion', d.diffusion ? { checked: 'true' } : '', d.diffusion ? 'v' : '', null, 'non_vide');
    else poser('diffusion', 'Liste de diffusion', t === 'status' ? { label: oui } : t === 'dropdown' ? { labels: [oui] } : oui, oui);
  }
  appliquerForcees({ valeurs, attendus, apercu, avant, cols, forcees: d.forcees, contact: nom || null });
  return { valeurs, attendus, apercu, contact_modifie: autreNom || autreTel || autreEmail };
}

// Les cases corrigées à l'écran d'actions (16 oct. 2026, Jules : « je veux pouvoir modifier chaque case dans
// Monday ») : sous leur titre d'aperçu, elles remplacent ce que le calcul proposait, telles qu'elles sont tapées.
// Contact, téléphone et e-mail passent par les corrections ; SPOC (une personne) ne se tape pas.
const CLE_DU_TITRE = { Ville: 'ville', Entreprise: 'entreprise', Remarques: 'remarques', 'Prochaine relance': 'relance', Statut: 'statut', 'Liste de diffusion': 'diffusion', 'Dernier contact': 'date_contact', 'Dernier contact, par qui': 'dernier_contact', 'Prénom': 'prenom' };
const OUI = /^(oui|v|true|1|x)$/i;

/** Pure : la valeur Monday d'une colonne, d'après le texte tapé. */
export function valeurDeColonne(col, texte) {
  const v = String(texte ?? '').trim();
  const t = col?.type;
  if (t === 'checkbox') return { valeur: OUI.test(v) ? { checked: 'true' } : '', attendu: OUI.test(v) ? 'v' : '', mode: 'non_vide' };
  if (!v) return { valeur: t === 'people' ? { personsAndTeams: [] } : '', attendu: '', mode: 'egal' };
  if (t === 'date') return { valeur: /^\d{4}-\d{2}-\d{2}$/.test(v) ? { date: v } : '', attendu: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '', mode: 'egal' };
  if (t === 'status') return { valeur: { label: v }, attendu: v, mode: 'egal' };
  if (t === 'dropdown') return { valeur: { labels: [v.slice(0, 100)] }, attendu: v.slice(0, 100), mode: 'contient' };
  if (t === 'long_text') return { valeur: { text: v }, attendu: v, mode: 'contient' };
  if (t === 'phone') return { valeur: { phone: telephoneInternational(v) || v, countryShortName: 'FR' }, attendu: telephoneInternational(v) || v, mode: 'telephone' };
  if (t === 'email') return { valeur: { email: v, text: v }, attendu: v, mode: 'contient' };
  return { valeur: v, attendu: v, mode: 'egal' };
}

/** Pure : applique les cases corrigées à ce que `valeursPour` allait écrire (en place). */
export function appliquerForcees({ valeurs, attendus, apercu, avant = {}, cols, forcees }) {
  if (!forcees || typeof forcees !== 'object') return;
  const retirer = (cle) => {
    const k = attendus.findIndex((x) => x.cle === cle);
    if (k >= 0) attendus.splice(k, 1);
  };
  for (const [titre, brut] of Object.entries(forcees)) {
    // Contact, Téléphone, E-mail corrigés sur une ligne existante (15 nov. 2026, Jules : « chaque champ se modifie »).
    const special = { Contact: 'nom', 'Téléphone': 'telephone', 'E-mail': 'email' }[titre];
    if (special) {
      const texte = String(brut ?? '').trim();
      if (!texte) continue;
      if (special === 'nom') { valeurs.name = texte; retirer('nom'); attendus.push({ cle: 'nom', titre, colonne: 'name', attendu: texte }); }
      else {
        const col = cols[special];
        if (!col) continue;
        valeurs[col.id] = special === 'telephone' ? (col.type === 'phone' ? { phone: texte, countryShortName: 'FR' } : texte) : (col.type === 'email' ? { email: texte, text: texte } : texte);
        retirer(special); attendus.push({ cle: special, titre, colonne: col.id, attendu: texte, mode: special === 'telephone' ? 'telephone' : 'contient' });
      }
      const k = apercu.findIndex((x) => x.titre === titre);
      const l = { titre, avant: special === 'nom' ? avant.nom ?? '' : special === 'email' ? (avant.emails || [])[0] ?? '' : avant[special] ?? '', apres: texte, corrige: true };
      if (k >= 0) apercu[k] = l; else apercu.push(l);
      continue;
    }
    const cle = CLE_DU_TITRE[titre];
    const col = cle ? cols[cle] : null;
    if (!col) continue;
    let texte = String(brut ?? '').trim();
    const titreApercu = titre;
    // Les remarques : la ligne de cet appel, ajoutée aux remarques d'avant (rien si on l'a vidée).
    if (cle === 'remarques') {
      const avantTexte = String(avant.remarques || '').replace(/\u200b/g, '').trim();
      if (!texte) {
        delete valeurs[col.id]; retirer(cle);
        const k = apercu.findIndex((x) => x.titre === titreApercu); if (k >= 0) apercu.splice(k, 1);
        continue;
      }
      const tout = [avantTexte, texte.replace(/^\+\s*/, '')].filter(Boolean).join('\n');
      valeurs[col.id] = col.type === 'long_text' ? { text: tout } : tout;
      retirer(cle); attendus.push({ cle, titre, colonne: col.id, attendu: texte.replace(/^\+\s*/, ''), mode: 'contient' });
    } else {
      if (cle === 'diffusion' && col.type !== 'checkbox') texte = OUI.test(texte) ? 'Oui' : texte ? 'Non' : '';
      const v = valeurDeColonne(col, texte);
      // Une case vidée sur une colonne déjà vide : rien à écrire.
      if (!texte && !String(avant[cle] ?? '').trim() && !(cle in valeurs)) {
        delete valeurs[col.id]; retirer(cle);
        const k = apercu.findIndex((x) => x.titre === titreApercu); if (k >= 0) apercu.splice(k, 1);
        continue;
      }
      valeurs[col.id] = v.valeur;
      retirer(cle); attendus.push({ cle, titre, colonne: col.id, attendu: v.attendu, mode: v.mode });
    }
    const k = apercu.findIndex((x) => x.titre === titreApercu);
    const ligne = { titre: titreApercu, avant: avant[cle] ?? '', apres: texte, corrige: true };
    if (k >= 0) apercu[k] = ligne; else apercu.push(ligne);
  }
}

/** Pure : les écarts entre la ligne relue et ce qu'on voulait y lire. */
export function ecartsDe(lu, attendus) {
  const ecarts = [];
  for (const x of attendus) {
    const v = x.colonne === 'name' ? String(lu?.nom || '') : String(lu?.colonnes?.[x.colonne] ?? '');
    const ok = x.mode === 'contient' ? R.norm(v).includes(R.norm(x.attendu))
      : x.mode === 'telephone' ? R.normTel(v) === R.normTel(x.attendu)
        : x.mode === 'non_vide' ? (!x.attendu ? !v.trim() : !!v.trim())
          : R.norm(v) === R.norm(x.attendu);
    if (!ok) ecarts.push(`${x.titre} : Twenty CRM affiche « ${v.slice(0, 60) || 'rien'} »`);
  }
  return ecarts;
}

/** Pure : de quoi remettre une ligne comme avant, d'après ses valeurs relues avant l'écriture. */
export function valeursDeRetour(avantLu, attendus, cols) {
  const v = {};
  const type = (colId) => Object.values(cols).find((c) => c.id === colId)?.type;
  for (const x of attendus) {
    if (x.colonne === 'name') { v.name = avantLu?.nom || CONTACT_VIDE; continue; }
    const texte = String(avantLu?.colonnes?.[x.colonne] ?? '');
    const t = type(x.colonne);
    if (!texte) v[x.colonne] = t === 'people' ? { personsAndTeams: [] } : '';
    else if (t === 'date') v[x.colonne] = { date: texte.slice(0, 10) };
    else if (t === 'dropdown') v[x.colonne] = { labels: texte.split(',').map((s) => s.trim()).filter(Boolean) };
    else if (t === 'phone') v[x.colonne] = { phone: texte.replace(/\s/g, ''), countryShortName: 'FR' };
    else if (t === 'email') v[x.colonne] = { email: texte, text: texte };
    else if (t === 'status') v[x.colonne] = { label: texte };
    else if (t === 'long_text') v[x.colonne] = { text: texte };
    else if (t !== 'people') v[x.colonne] = texte;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Avec Monday
// ---------------------------------------------------------------------------

let colonnesCache = null;
let lignesCache = null;

// Les tests rejouent tout le parcours sur un faux tableau (actions-proposees.test.js) :
// il remplace l'API Monday, jamais en dehors de node --test.
let fauxMonday = null;
export function brancherPourTests(faux) { fauxMonday = process.env.NODE_TEST_CONTEXT ? faux : null; colonnesCache = null; lignesCache = null; personnes.clear(); }

async function api() { return fauxMonday || import('../monday.js'); }

export async function colonnes() {
  if (colonnesCache) return colonnesCache;
  const M = await api();
  colonnesCache = colonnesParTitre(await M.colonnesDuTableau(tableauAgents()));
  return colonnesCache;
}

/**
 * Les lignes du tableau, relues au plus toutes les deux minutes (et après
 * chaque écriture). `ageMax` : un aperçu accepte des lignes plus anciennes
 * (l'écriture, elle, relit toujours le tableau frais).
 */
let relectureEnCours = null;
export async function lignes({ frais = false, ageMax = 120000 } = {}) {
  if (!frais && lignesCache && Date.now() - lignesCache.le < ageMax) return lignesCache.lignes;
  if (!frais && relectureEnCours) return relectureEnCours;
  const M = await api();
  const lire = (async () => {
    const cols = await colonnes();
    const l = lignesDuTableau(await M.lireTableau(tableauAgents(), 10000), cols);
    lignesCache = { le: Date.now(), lignes: l };
    return l;
  })();
  if (!frais) {
    relectureEnCours = lire;
    lire.then(() => {}, () => {}).finally(() => { if (relectureEnCours === lire) relectureEnCours = null; });
  }
  return lire;
}

/**
 * Au début d'un appel (9 oct. 2026) : les colonnes et les lignes se relisent
 * en fond, pour que l'aperçu du raccrochage n'attende pas Monday. Ne bloque
 * rien, ne lève jamais ; rien en test.
 */
export function prechauffer() {
  if (fauxMonday || process.env.NODE_TEST_CONTEXT) return;
  mondayAgentsBranche().then((b) => (b ? Promise.all([colonnes(), lignes({ ageMax: 60000 })]) : null)).catch(() => {});
}

// Le SPOC de l'aperçu : la personne Monday d'une adresse, gardée pour la journée.
const personnes = new Map();
async function personneDe(M, email) {
  const k = String(email || '').toLowerCase();
  const x = personnes.get(k);
  if (x && Date.now() - x.le < 86400000) return x.p;
  const p = await M.personneMonday({ email: k });
  if (p?.id) personnes.set(k, { p, le: Date.now() });
  return p;
}

// Les tests (node --test) n'écrivent jamais dans le vrai tableau, même si le
// .env est chargé par une dépendance : le 7 oct. 2026, un essai y a laissé une ligne.
export const mondayAgentsBranche = async () => (fauxMonday ? true : !process.env.NODE_TEST_CONTEXT && !!tableauAgents() && (await api()).mondayConfigure());

/** La ligne d'un contact et l'aperçu de ce qui va changer, pour l'écran d'actions. Ne lève jamais : Monday absent rend « indisponible ». */
/**
 * Pure : les cases d'une ligne existante que l'appel ne change pas, avec leur valeur actuelle (15 nov. 2026, Jules :
 * « on doit pouvoir tout modifier ») : elles se montrent dans l'aperçu, marquées `inchange`, pour qu'on les corrige.
 */
export function casesInchangees(ligne, cols, apercu) {
  const deja = new Set(apercu.map((x) => x.titre));
  const cases = [
    ['Contact', ligne.nom, true], ['SPOC', ligne.spoc, cols.spoc], ['E-mail', (ligne.emails || [])[0], cols.email], ['Téléphone', ligne.telephone, cols.telephone],
    ['Statut', ligne.statut, cols.statut], ['Liste de diffusion', ligne.diffusion, cols.diffusion], ['Ville', ligne.ville, cols.ville], ['Entreprise', ligne.entreprise, cols.entreprise],
  ];
  return cases.filter(([titre, , col]) => col && !deja.has(titre) && !(titre === 'Contact' && deja.has('Contact')))
    .map(([titre, valeur]) => ({ titre, avant: String(valeur || '').replace(/\u200b/g, '').trim(), apres: String(valeur || '').replace(/\u200b/g, '').trim(), inchange: true }));
}

export async function preparer(cible, donnees) {
  try {
    if (!(await mondayAgentsBranche())) return { etat: 'indisponible', texte: "Twenty CRM n'est pas branché ici : voici ce qui serait écrit sur une nouvelle ligne", apercu: apercuSansMonday(donnees) };
    // L'aperçu se contente de lignes lues dans le quart d'heure (relues en fond au début de l'appel) ;
    // l'écriture relit toujours le tableau frais avant de choisir la ligne.
    const M = await api();
    const [cols, toutes, spoc] = await Promise.all([
      colonnes(),
      lignes({ ageMax: 15 * 60000 }),
      donnees.analyste_email && !donnees.analyste_monday_id && M.personneMonday ? personneDe(M, donnees.analyste_email).catch(() => null) : null,
    ]);
    if (lignesCache && Date.now() - lignesCache.le > 120000) lignes({ ageMax: 120000 }).catch(() => {});
    // Le SPOC dans l'aperçu : l'analyste, retrouvé dans Monday par son adresse (comme à l'écriture).
    if (spoc?.id) donnees = { ...donnees, analyste_monday_id: spoc.id, analyste_nom: donnees.analyste_nom || spoc.name };
    const m = trouverLigne(toutes, cible);
    const ligne = m.etat === 'trouvee' ? toutes.find((l) => l.id === m.ligne.id) : null;
    const v = valeursPour(ligne, cols, donnees);
    return { ...m, apercu: ligne ? [...v.apercu, ...casesInchangees(ligne, cols, v.apercu)] : v.apercu, contact_modifie: v.contact_modifie };
  } catch (e) {
    return { etat: 'indisponible', texte: 'Twenty CRM ne répond pas : la ligne sera retrouvée à la validation. Voici ce qui serait écrit sur une nouvelle ligne', erreur: String(e?.message || e).slice(0, 200), apercu: apercuSansMonday(donnees) };
  }
}

/**
 * Écrit le contact sur sa ligne (ou en crée une), relit, compare. Rend
 * { etat: 'ok' | 'attente', item_id, cree, avant, attendus, texte, lien, ecarts? }.
 * `ligne_id` : la ligne choisie à l'écran ('nouvelle' pour en créer une).
 */
/** Pure : le SPOC choisi à l'écran (une adresse de l'équipe, case « SPOC » des corrections) devient l'analyste de la ligne. */
export function spocChoisi(donnees) {
  const e = String(donnees?.forcees?.SPOC || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(e) || e === String(donnees.analyste_email || '').toLowerCase()) return donnees;
  return { ...donnees, analyste_email: e, analyste_monday_id: null, analyste_nom: null, spoc_force: true };
}

export async function ecrire({ cible, donnees: donnees0, ligne_id = null, item_cree = null }, { fonctions = null } = {}) {
  let donnees = spocChoisi(donnees0);
  const M = fonctions || (await api());
  const tableau = tableauAgents();
  const cols = fonctions?.cols || (await colonnes());
  // Le tableau lu il y a moins d'une minute suffit (12 oct. 2026) : le relire en entier à chaque validation la faisait tourner ; la ligne visée est relue juste après.
  const toutes = fonctions?.lignes || (await lignes({ ageMax: 60000 }));
  // Un nouvel essai après une création dont la relecture a échoué : on reprend la ligne créée.
  let id = item_cree || (ligne_id && ligne_id !== 'nouvelle' ? String(ligne_id) : null);
  if (!id && ligne_id !== 'nouvelle') {
    const m = trouverLigne(toutes, cible);
    if (m.etat === 'trouvee') id = m.ligne.id;
    else if (m.etat === 'doute') return { etat: 'doute', candidates: m.candidates, texte: "C'est bien cette ligne ? Choisissez-la à l'écran" };
  }
  const ligne = id ? toutes.find((l) => l.id === id) || null : null;
  const avantLu = id ? await M.lireElement(id) : null;
  // Le SPOC : l'analyste, retrouvé dans Monday par son adresse.
  if (donnees.analyste_email && !donnees.analyste_monday_id && M.personneMonday) {
    try { const p = await M.personneMonday({ email: donnees.analyste_email }); if (p?.id) donnees = { ...donnees, analyste_monday_id: p.id, analyste_nom: donnees.analyste_nom || p.name }; } catch { /* le SPOC attendra */ }
  }
  if (id && !avantLu) return { etat: 'attente', texte: 'La ligne Twenty CRM choisie ne se relit plus', erreur: 'ligne introuvable' };
  const { valeurs, attendus } = valeursPour(ligne, cols, donnees);
  const cree = !id;
  if (cree) {
    const { name, ...reste } = valeurs;
    const it = await M.creerElement(tableau, String(name || CONTACT_VIDE).slice(0, 250), reste, { labels: true });
    id = it?.id ? String(it.id) : null;
    if (!id) throw new Error("Twenty CRM n'a pas rendu d'identifiant");
  } else if (Object.keys(valeurs).length) {
    await M.majElement(tableau, id, valeurs, { labels: true });
  }
  lignesCache = null;
  const lu = await M.lireElement(id);
  if (!lu) return { etat: 'attente', item_id: id, cree, avant: avantLu, attendus, texte: 'Twenty CRM en attente, nouvel essai en cours', erreur: 'la ligne écrite ne se relit pas' };
  const ecarts = ecartsDe(lu, attendus);
  const base = { item_id: id, cree, avant: avantLu, attendus, lien: lienLigne(id, tableau) };
  if (ecarts.length) return { ...base, etat: 'attente', texte: 'Twenty CRM en attente, nouvel essai en cours', erreur: ecarts.join(' ; '), ecarts };
  const entreprise = cols.entreprise ? lu.colonnes?.[cols.entreprise.id] : null;
  return { ...base, etat: 'ok', texte: [entreprise || donnees.agence, lu.nom, donnees.issue].filter((x) => String(x || '').replace(/\u200b/g, '').trim()).join(' · '), relu_le: new Date().toISOString() };
}

/** Annuler : la ligne reprend ses valeurs d'avant ; une ligne créée à l'instant est retirée. */
export async function restaurer({ item_id, cree, avant, attendus }, { fonctions = null } = {}) {
  if (!item_id) return { ok: true, rien: true };
  const M = fonctions || (await api());
  if (cree) { await M.supprimerElement(item_id); lignesCache = null; return { ok: true, retiree: true }; }
  const cols = fonctions?.cols || (await colonnes());
  const v = valeursDeRetour(avant, attendus || [], cols);
  if (Object.keys(v).length) await M.majElement(tableauAgents(), item_id, v, { labels: true });
  lignesCache = null;
  return { ok: true };
}

/** La relance annulée (la fiche est arrivée) : « Prochaine relance » passe à la suivante, ou se vide. */
export async function viderRelance(itemId, suivante = null) {
  if (!(await mondayAgentsBranche())) return { ok: false };
  const cols = await colonnes();
  if (!cols.relance || !itemId) return { ok: false };
  const M = await api();
  await M.majElement(tableauAgents(), itemId, { [cols.relance.id]: suivante ? { date: suivante } : '' });
  lignesCache = null;
  return { ok: true };
}
