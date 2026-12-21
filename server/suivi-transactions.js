// Le Suivi des transactions (9 déc. 2026, Jules : « suivre les projets dans un kanban : quel client est positionné dessus,
// depuis combien de temps, l'étape, et que chacun ait un compteur d'honoraires si tout va au bout » ; « à droite de Projets
// mets Suivi ; tu mets les trucs dans Transactions 2026 et 2027, c'est tout marqué »).
//
// Lu dans Twenty, sans IA : les objets Transactions 2026 et Transactions 2027. Une colonne par statut, dans l'ordre d'une
// vente (LOI en cours, Offre acceptée, Financement OK, Compromis, Finalisée) ; ce qui s'est arrêté (avortée, refusée,
// préemption) à part. Glisser une carte change le statut dans Twenty, et rien d'autre.
//
// « Depuis » : Twenty ne garde pas la date d'un changement de statut. Klocka retient, par transaction, le statut vu et le
// jour où il l'a vu changer (SuiviTransactionEtape) ; la première fois, la date du jalon de l'étape quand elle est écrite
// (LOI acceptée, compromis, acte), sinon la création dans Monday, sinon dans Twenty.
//
// Piloté d'ici (9 déc. 2026, Jules : « on va plus aller dans le CRM, on va tout piloter ici et ce sera juste synchronisé
// dans le CRM ») : une carte se crée (« + » sous une colonne) et se modifie (sa fiche à droite) depuis le Suivi ; chaque
// changement est écrit tout de suite dans la transaction de Twenty. Le statut entraîne le groupe (en cours, réalisée,
// avortée), comme dans le CRM.

import fs from 'node:fs';
import path from 'node:path';
import { Records, DATA_DIR } from './db.js';
import { PRIMES } from './primes.js';
import { dossiersLegers, projetsLegers } from './lectures-legeres.js';

export const OBJETS = [
  { pluriel: 'transactions2026Liste', singulier: 'transactions2026', annee: 2026 },
  { pluriel: 'transactions2027Liste', singulier: 'transactions2027', annee: 2027 },
];

/** Les colonnes, dans l'ordre d'une vente. `null` : une transaction sans statut. */
export const ETAPES = [
  { cle: 'LOI_EN_COURS', titre: 'LOI en cours' },
  { cle: 'OFFRE_ACCEPTEE', titre: 'Offre acceptée' },
  { cle: 'FINANCEMENT_OK', titre: 'Financement OK' },
  { cle: 'COMPROMIS', titre: 'Compromis' },
  { cle: 'FINALISEE', titre: 'Finalisée' },
];
export const ARRETS = [
  { cle: 'AVORTEE', titre: 'Avortée' },
  { cle: 'OFFRE_REFUSEE', titre: 'Offre refusée' },
  { cle: 'FINANCEMENT_OUT', titre: 'Financement refusé' },
  { cle: 'PREEMPTION', titre: 'Préemption' },
];
const STATUTS = new Set([...ETAPES, ...ARRETS].map((e) => e.cle));

/** Les champs que le Suivi écrit dans Twenty, et leur type. Rien d'autre ne part. */
export const CHAMPS = {
  name: 'TEXT', clients: 'TEXT', proprietes: 'TEXT', agentImmobilier: 'TEXT', apporteur: 'TEXT', personne: 'TEXT', prixAffiche: 'TEXT',
  prixNegocie: 'NUMBER', honoraires: 'NUMBER', retrocession: 'NUMBER',
  dateLoiAcceptee: 'DATE', dateCompromis: 'DATE', dateActeAuthentique: 'DATE',
  statut: 'SELECT',
};

/** Pure : le groupe de Twenty (celui de Monday) qui va avec un statut. */
export function groupeDuStatut(statut, annee) {
  if (statut === 'FINALISEE') return `TRANSACTIONS_REALISEE_${annee}`;
  if (ARRETS.some((a) => a.cle === statut)) return `TRANSACTION_AVORTEE_${annee}`;
  return 'TRANSACTIONS_EN_COURS';
}

/** Pure : les valeurs reçues de l'écran, ramenées aux champs et aux types de Twenty. Erreur 400 sur un statut inconnu. */
export function valeursPropres(valeurs, annee) {
  const out = {};
  for (const [k, v] of Object.entries(valeurs || {})) {
    const type = CHAMPS[k];
    if (!type) continue;
    if (type === 'TEXT') out[k] = String(v ?? '').trim();
    // Le prix affiché est un texte dans Twenty, écrit en chiffres seuls (« 180000 ») : « 180 000 € » y revient.
    if (k === 'prixAffiche' && /^[\d\s\u00a0\u202f€]+$/.test(out[k])) out[k] = out[k].replace(/\D/g, '');
    else if (type === 'NUMBER') {
      const n = Number(String(v ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.'));
      out[k] = String(v ?? '').trim() === '' || !Number.isFinite(n) ? null : n;
    } else if (type === 'DATE') out[k] = /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null;
    else if (type === 'SELECT') {
      if (v && !STATUTS.has(v)) throw Object.assign(new Error('Statut inconnu.'), { status: 400 });
      out[k] = v || null;
    }
  }
  if ('statut' in out) out.groupe = groupeDuStatut(out.statut, annee);
  return out;
}

/** L'équipe proposée dans « Suivi par » : le SPOC du CRM (crm/equipe.json), écrit avec les noms Monday que la synchro relie. */
export function equipeDuSuivi() {
  try {
    const f = JSON.parse(fs.readFileSync(new URL('../crm/equipe.json', import.meta.url), 'utf8'));
    return (f._spoc || []).map((p) => ({
      nom: p.nom, email: String(p.email || '').toLowerCase(),
      valeur: Object.entries(f).find(([k, e]) => !k.startsWith('_') && String(e).toLowerCase() === String(p.email).toLowerCase())?.[0] || p.nom,
    }));
  } catch { return []; }
}

const jour = (t) => {
  const s = String(t || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/** Pure : la date écrite de l'étape, quand Twenty la porte. */
export function dateDeLEtape(t) {
  switch (t.statut) {
    case 'OFFRE_ACCEPTEE': return jour(t.dateLoiAcceptee) || jour(t.loiAcceptee);
    case 'COMPROMIS': return jour(t.dateCompromis) || jour(t.compromis);
    case 'FINALISEE': return jour(t.dateActeAuthentique) || jour(t.acteDAuthentique);
    default: return null;
  }
}

/** Pure : les personnes qui suivent (« Maxime Pama, Paul De Zulueta »). */
export const suiveurs = (texte) => String(texte || '').split(/[,;/&]| et /).map((x) => x.trim()).filter(Boolean);

/** Pure : une ligne de Twenty, dite pour le tableau. `depuis` : le jour d'entrée dans l'étape. */
export function carte(t, objet, depuis) {
  const honoraires = Number(t.honoraires) || 0;
  const retrocession = Number(t.retrocession) || 0;
  // Sans le champ Clients, le client est le nom en tête de la transaction (« VIAULT - LUÇON - 26 » : VIAULT).
  const clients = String(t.clients || '').trim() || null;
  const tete = String(t.name || '').split(' - ')[0].trim();
  return {
    id: t.id, objet: objet.singulier, annee: objet.annee,
    nom: t.name || 'Sans nom', nom_crm: t.name || '', clients_crm: clients || '', personne: t.personne || '', prix_affiche: t.prixAffiche || '',
    prix_negocie: t.prixNegocie ?? null, date_loi: jour(t.dateLoiAcceptee), date_compromis: jour(t.dateCompromis), date_acte: jour(t.dateActeAuthentique),
    clients: clients || (tete && tete !== t.name ? tete : null), client_du_nom: !clients && !!tete && tete !== t.name, bien: String(t.proprietes || '').trim() || null,
    agent: t.agentImmobilier || null, apporteur: t.apporteur || null, suivi_par: suiveurs(t.personne),
    statut: STATUTS.has(t.statut) ? t.statut : null,
    prix: Number(t.prixNegocie) || Number(String(t.prixAffiche || '').replace(/[^\d.]/g, '')) || null,
    honoraires, retrocession, net: Math.max(0, honoraires - retrocession),
    depuis, cree_le: jour(t.mondayCreeLe) || jour(t.createdAt), lien: `/CRM?${new URLSearchParams({ t: objet.singulier, f: t.id })}`,
  };
}

// Le dossier de la plateforme d'une transaction (9 déc. 2026, Jules : « nom du client, nom du dossier dans la plateforme :
// Paul Test, MACSF - Lorient »). Twenty n'a pas de lien vers Klocka : on rapproche par l'adresse, sans IA. Même numéro, un
// mot de la rue en commun, et la ville de l'un dans l'adresse de l'autre.
const MOTS_VIDES = new Set(['rue', 'place', 'avenue', 'boulevard', 'bd', 'av', 'pl', 'chemin', 'route', 'quai', 'cours', 'allee', 'impasse', 'du', 'de', 'des', 'la', 'le', 'les', 'et', 'l', 'd', 'france']);
const mots = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Pure : une adresse découpée pour le rapprochement. Null sans numéro. */
export function cleAdresse(adresse, ville = null) {
  const m = mots(adresse);
  const num = m.find((x) => /^\d{1,4}$/.test(x) && !/^\d{5}$/.test(x));
  if (!num) return null;
  const rue = m.filter((x) => x.length > 2 && !/^\d+$/.test(x) && !MOTS_VIDES.has(x));
  return { num, rue: new Set(rue), ville: mots(ville).filter((x) => x.length > 2 && !MOTS_VIDES.has(x)), tous: new Set(m) };
}

/** Pure : la même adresse ? `a` est celle de la transaction, `b` celle du dossier. */
export function memeAdresse(a, b) {
  if (!a || !b || a.num !== b.num) return false;
  const rueCommune = [...b.rue].some((x) => a.rue.has(x) && !b.ville.includes(x));
  const villeOk = !b.ville.length || b.ville.every((x) => a.tous.has(x));
  return rueCommune && villeOk;
}

/** Les dossiers de la plateforme, avec leur adresse : les dossiers (Deal), puis les projets sans dossier. */
async function dossiersDeLaPlateforme() {
  const { adresseDuDeal } = await import('./ak/outils.js');
  const l = [];
  // En quelques champs (18 déc. 2026) : les dossiers entiers étaient décodés à chaque Dashboard.
  const deals = dossiersLegers().filter((d) => !d.test && d.nom);
  for (const d of deals) {
    const a = d.adresse;
    const v = a && typeof a === 'object' && 'valeur' in a ? a.valeur : a;
    const ville = (v && typeof v === 'object' && v.ville) || d.commune || null;
    const cle = cleAdresse(adresseDuDeal({ lots: [{ lot: { adresse: a } }] }), ville);
    if (cle) l.push({ nom: d.nom, cle, lien: `/Analyse?deal_id=${d.id}` });
  }
  const parId = new Map(deals.map((d) => [d.id, d]));
  for (const p of projetsLegers().filter((x) => !x.archive && x.adresse_complete)) {
    const deal = parId.get(p.deal_id);
    const ville = String(p.adresse_complete).split(',').pop().replace(/\d{5}/, '').trim();
    const cle = cleAdresse(p.adresse_complete, ville);
    if (cle) l.push({ nom: deal?.nom || p.titre, cle, lien: deal ? `/Analyse?deal_id=${deal.id}` : null });
  }
  return l;
}

/** Pure : le dossier d'une transaction ({ nom, lien }), ou null. */
export function dossierTrouve(adresseTransaction, dossiers) {
  const a = cleAdresse(adresseTransaction);
  const d = a && dossiers.find((x) => memeAdresse(a, x.cle));
  return d ? { nom: d.nom.replace(/\s*\(copie\)\s*$/i, '').trim(), lien: d.lien || null } : null;
}

/** Pure : le nom du dossier d'une transaction, ou null. */
export const dossierDe = (adresseTransaction, dossiers) => dossierTrouve(adresseTransaction, dossiers)?.nom || null;

// Les étapes déjà passées, gardées pour l'historique de la fiche (21 déc. 2026) : celle qu'on quitte s'ajoute.
const passagesApres = (vu) => [...(vu.passages || []), { statut: vu.statut, depuis: vu.depuis }].slice(-20);

/** Le jour d'entrée dans l'étape, retenu par Klocka ; posé ou déplacé quand le statut change. */
function depuisRetenu(t, objet, aujourdhui) {
  const cle = `${objet.singulier}:${t.id}`;
  const vu = Records.findBy('SuiviTransactionEtape', 'cle', cle);
  const statut = t.statut || null;
  if (vu && vu.statut === statut) return vu.depuis;
  const depuis = vu ? aujourdhui : (dateDeLEtape(t) || jour(t.mondayCreeLe) || jour(t.createdAt) || aujourdhui);
  if (vu) Records.update('SuiviTransactionEtape', vu.id, { statut, depuis, passages: passagesApres(vu) });
  else Records.create('SuiviTransactionEtape', { cle, statut, depuis });
  return depuis;
}

/** Pure : les totaux. « Si tout va au bout » : ce qui est en cours (ni finalisé ni arrêté) ; « encaissé » : finalisé. */
export function totaux(cartes) {
  const somme = (l, k = 'honoraires') => l.reduce((s, c) => s + (c[k] || 0), 0);
  const enCours = cartes.filter((c) => c.statut !== 'FINALISEE' && !ARRETS.some((a) => a.cle === c.statut));
  const finies = cartes.filter((c) => c.statut === 'FINALISEE');
  const parColonne = Object.fromEntries([...ETAPES.map((e) => e.cle), 'sans'].map((k) => {
    const l = cartes.filter((c) => (c.statut || 'sans') === k);
    return [k, { nombre: l.length, honoraires: somme(l), net: somme(l, 'net') }];
  }));
  // Par personne : une transaction suivie à deux compte pour moitié à chacun.
  const parPersonne = {};
  for (const c of [...enCours, ...finies]) {
    const qui = c.suivi_par.length ? c.suivi_par : ['Sans suivi'];
    for (const p of qui) {
      const x = parPersonne[p] || (parPersonne[p] = { nom: p, en_cours: 0, encaisse: 0, nombre: 0 });
      x[c.statut === 'FINALISEE' ? 'encaisse' : 'en_cours'] += c.honoraires / qui.length;
      if (c.statut !== 'FINALISEE') x.nombre += 1;
    }
  }
  return {
    en_cours: { nombre: enCours.length, honoraires: somme(enCours), net: somme(enCours, 'net') },
    encaisse: { nombre: finies.length, honoraires: somme(finies), net: somme(finies, 'net') },
    au_bout: somme(enCours) + somme(finies),
    par_colonne: parColonne,
    par_personne: Object.values(parPersonne).map((p) => ({ ...p, en_cours: Math.round(p.en_cours), encaisse: Math.round(p.encaisse) }))
      .sort((a, b) => b.en_cours + b.encaisse - (a.en_cours + a.encaisse)),
  };
}

// Les honoraires de chacun (10 déc. 2026, Jules) : une prime par deal qui va au bout, selon qu'on y est seul ou à deux.
// Seul : 500 € ; leader 350 €, co-leader 150 €. À partir de son 6e projet : 700 €, 450 €, 250 €. Le leader est le premier
// nommé dans « Personne » (Suivi par), le co-leader le second ; un troisième nom ne touche rien. Les projets se comptent
// par personne, depuis le début, dans l'ordre de leur création, en cours compris ; un deal arrêté ne compte pas et ne
// rapporte rien (« quand il y en a un qui casse, ça enlève de l'argent »).
// Le barème vit dans server/primes.js (pur, lu aussi par l'écran de l'objectif) ; repris ici tel quel.
export { PRIMES };

/** Pure : la prime de chacun sur chaque deal. `cartes` : toutes, des deux années. Rend Map(clé de carte → [{ nom, role, montant }]). */
export function primesDesDeals(cartes) {
  const comptes = {};
  const out = new Map();
  const vivantes = cartes.filter((c) => ETAPES.some((e) => e.cle === c.statut))
    .sort((a, b) => String(a.cree_le || '').localeCompare(String(b.cree_le || '')) || String(a.nom).localeCompare(String(b.nom)));
  for (const c of vivantes) {
    const qui = (c.suivi_par || []).slice(0, 2);
    out.set(`${c.objet}:${c.id}`, qui.map((nom, i) => {
      comptes[nom] = (comptes[nom] || 0) + 1;
      const role = qui.length === 1 ? 'seul' : i === 0 ? 'leader' : 'coleader';
      return { nom, role, rang: comptes[nom], montant: PRIMES[role][comptes[nom] >= PRIMES.palier ? 1 : 0] };
    }));
  }
  return out;
}

/** Pure : les honoraires prévisionnels de chacun (tout ce qui est en cours ou finalisé) et la part déjà acquise. */
export function honorairesDeChacun(cartes) {
  const par = {};
  for (const c of cartes) {
    for (const p of c.primes || []) {
      const x = par[p.nom] || (par[p.nom] = { nom: p.nom, prevision: 0, acquis: 0, deals: 0 });
      x.prevision += p.montant;
      x.deals += 1;
      if (c.statut === 'FINALISEE') x.acquis += p.montant;
    }
  }
  return par;
}

// Les honoraires saisis à la main (10 déc. 2026, Jules : « on peut mettre les honoraires qu'on veut, c'est nous qui
// calculons pour l'instant ») : un détail par personne (« 150 + 500 »), dont le total s'affiche à la place du calcul.
// Le point de départ est server/suivi-honoraires.json ; une saisie dans la page (SuiviHonoraires) passe devant.

/** Pure : le total d'un détail (« 500 + 350 + 150 »), ou null s'il ne se lit pas. Les espaces des milliers sont permis. */
export function sommeDetail(detail) {
  const parts = String(detail ?? '').split('+').map((x) => x.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.'));
  if (!parts.length || parts.some((x) => !/^\d+(\.\d+)?$/.test(x))) return null;
  return parts.reduce((t, x) => t + Number(x), 0);
}

function saisiesHonoraires() {
  let depart = {};
  try { depart = JSON.parse(fs.readFileSync(new URL('./suivi-honoraires.json', import.meta.url), 'utf8')); } catch { /* pas de point de départ */ }
  const out = Object.fromEntries(Object.entries(depart).filter(([k]) => !k.startsWith('_')).map(([nom, detail]) => [nom, { detail, par: null, le: null }]));
  for (const r of Records.list('SuiviHonoraires')) out[r.nom] = { detail: r.detail || '', par: r.par || null, le: r.le || null };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => String(x.detail).trim()).map(([nom, x]) => [nom, { ...x, total: sommeDetail(x.detail) }]).filter(([, x]) => x.total != null));
}

/** Une saisie d'honoraires pour une personne ; un détail vide rend la main au calcul. */
export function saisirHonoraires({ nom, detail, par = null }) {
  const n = String(nom || '').trim();
  if (!n) throw Object.assign(new Error('Personne inconnue.'), { status: 400 });
  const d = String(detail ?? '').trim();
  if (d && sommeDetail(d) == null) throw Object.assign(new Error('Écrivez des montants séparés par « + », par exemple 350 + 150.'), { status: 400 });
  const vu = Records.findBy('SuiviHonoraires', 'nom', n);
  const v = { nom: n, detail: d, par, le: new Date().toISOString() };
  if (vu) Records.update('SuiviHonoraires', vu.id, v); else Records.create('SuiviHonoraires', v);
  return { ok: true, total: d ? sommeDetail(d) : null };
}

// Les transactions lues dans Twenty, gardées (18 déc. 2026, Jules : « tout en dessous d'une seconde ») : le Dashboard les
// lisait deux fois par ouverture (le tableau, puis l'objectif), deux pages de Twenty l'une après l'autre, plus d'une seconde
// à chaque fois. Servies tout de suite si Klocka n'a rien écrit dans Twenty depuis, relues en fond passé 30 s (une
// modification faite dans Twenty même se voit donc à l'ouverture suivante) ; une seule lecture à la fois par liste.
const listesGardees = new Map(); // pluriel → { le, version, lignes }
const listesEnRoute = new Map(); // pluriel → promesse
// Les listes aussi sur le disque (18 déc. 2026, Jules, par son clone : « la vue d'ensemble charge lentement ») : après
// un redémarrage (chaque mise en ligne), la première ouverture n'attend plus Twenty, elle relit en fond.
const fichierListe = (pluriel) => path.join(DATA_DIR, `cache-${pluriel.replace(/[^a-zA-Z0-9]/g, '')}.json`);
const listeDuDisque = (pluriel) => { try { const l = JSON.parse(fs.readFileSync(fichierListe(pluriel), 'utf8')); return Array.isArray(l) ? l : null; } catch { return null; } };
function relireListe(pluriel, lister, version) {
  if (!listesEnRoute.has(pluriel)) {
    listesEnRoute.set(pluriel, lister(pluriel, { limite: 2000 })
      .then((lignes) => { listesGardees.set(pluriel, { le: Date.now(), version, lignes }); fs.promises.writeFile(fichierListe(pluriel), JSON.stringify(lignes)).catch(() => {}); return lignes; })
      .finally(() => listesEnRoute.delete(pluriel)));
  }
  return listesEnRoute.get(pluriel);
}
async function listerTransactions(pluriel) {
  const { lister, versionTwenty } = await import('./twenty.js');
  if (process.env.NODE_TEST_CONTEXT) return lister(pluriel, { limite: 2000 });
  const version = versionTwenty();
  if (!listesGardees.has(pluriel)) { const l = listeDuDisque(pluriel); if (l) listesGardees.set(pluriel, { le: 0, version, lignes: l }); }
  const g = listesGardees.get(pluriel);
  if (g && g.version === version) {
    if (Date.now() - g.le > 30_000) relireListe(pluriel, lister, version).catch(() => {});
    return g.lignes;
  }
  return relireListe(pluriel, lister, version);
}

/**
 * Les transactions des deux années, en quelques champs, lues dans la liste gardée (mémoire, puis disque) : rien n'est
 * écrit (pas de jour d'étape retenu). Pour la carte du Cerveau (19 déc. 2026). Vide si Twenty n'est pas branché.
 */
export async function transactionsGardees() {
  const { twentyConfigure } = await import('./twenty.js');
  if (!twentyConfigure()) return [];
  const listes = await Promise.all(OBJETS.map((o) => listerTransactions(o.pluriel).catch(() => [])));
  return OBJETS.flatMap((o, i) => (listes[i] || []).filter((t) => !t.deletedAt).map((t) => ({
    id: `${o.singulier}:${t.id}`, nom: t.name || 'Sans nom', bien: String(t.proprietes || '').trim() || null,
    suivi_par: suiveurs(t.personne), clients: String(t.clients || '').trim() || null,
    statut: STATUTS.has(t.statut) ? t.statut : null, etape: [...ETAPES, ...ARRETS].find((e) => e.cle === t.statut)?.titre || null,
  })));
}

/** Le tableau : les cartes des deux années (ou d'une seule), les colonnes et les totaux. */
export async function suiviTransactions({ annee = null, email = null } = {}) {
  const { twentyConfigure } = await import('./twenty.js');
  if (!twentyConfigure()) return { configure: false, etapes: ETAPES, arrets: ARRETS, cartes: [], totaux: totaux([]) };
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const toutes = [];
  const dossiers = await dossiersDeLaPlateforme();
  // Les deux années sont toujours lues : le 6e projet de chacun se compte sur tout. Ensemble, pas l'une après l'autre.
  const listes = await Promise.all(OBJETS.map((o) => listerTransactions(o.pluriel)));
  OBJETS.forEach((o, i) => {
    for (const t of listes[i]) toutes.push({ ...carte(t, o, depuisRetenu(t, o, aujourdhui)), dossier: dossierDe(t.proprietes, dossiers) });
  });
  const primes = primesDesDeals(toutes);
  for (const c of toutes) c.primes = primes.get(`${c.objet}:${c.id}`) || [];
  // Le tableau de bord (12 déc. 2026, server/suivi-deals.js) : ce qui menace chaque deal, la cause des arrêts.
  const D = await import('./suivi-deals.js');
  const suivis = D.suivisParCle();
  const lettres = await D.lettresAvecEcheances();
  for (const c of toutes) c.deal = D.infoDeal(c, suivis.get(`${c.objet}:${c.id}`), lettres, aujourdhui);
  // La priorité des deals en cours, tirée de leurs promesses (20 déc. 2026, server/promesses-deals.js).
  const P = await import('./promesses-deals.js');
  const promesses = P.promessesParCle();
  for (const c of toutes) if (D.EN_COURS_STATUTS.has(c.statut)) c.priorite = P.prioriteDe(promesses.get(`${c.objet}:${c.id}`) || [], aujourdhui);
  marquerDoublons(toutes);
  const cartes = toutes.filter((c) => !annee || c.annee === Number(annee));
  cartes.sort((a, b) => String(a.depuis).localeCompare(String(b.depuis)));
  const equipe = equipeDuSuivi();
  const tableau = D.tableauDeBord({ cartes, toutes, fait: await D.faitSurDouzeMois(aujourdhui), aujourdhui });
  return {
    configure: true, etapes: ETAPES, arrets: ARRETS, cartes, totaux: totaux(cartes), equipe, annees: OBJETS.map((o) => o.annee), tableau,
    honoraires: { moi: equipe.find((p) => p.email === String(email || '').toLowerCase())?.valeur || null, chacun: Object.values(honorairesDeChacun(cartes)), saisis: saisiesHonoraires(), bareme: PRIMES },
  };
}

// Le jour d'entrée dans l'étape ne bouge que si le statut change vraiment.
const retenirDepuis = (cle, statut) => {
  const depuis = new Date().toISOString().slice(0, 10);
  const vu = Records.findBy('SuiviTransactionEtape', 'cle', cle);
  if (vu && vu.statut === statut) return vu.depuis;
  if (vu) Records.update('SuiviTransactionEtape', vu.id, { statut, depuis, passages: passagesApres(vu) });
  else Records.create('SuiviTransactionEtape', { cle, statut, depuis });
  return depuis;
};

/** Une carte écrite dans Twenty, relue pour l'écran. */
async function carteFraiche(o, t) {
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const depuis = depuisRetenu(t, o, aujourdhui);
  const c = { ...carte(t, o, depuis), dossier: dossierDe(t.proprietes, await dossiersDeLaPlateforme()) };
  const D = await import('./suivi-deals.js');
  c.deal = D.infoDeal(c, D.suivisParCle().get(`${o.singulier}:${t.id}`), await D.lettresAvecEcheances(), aujourdhui);
  if (D.EN_COURS_STATUTS.has(c.statut)) {
    const P = await import('./promesses-deals.js');
    c.priorite = P.prioriteDe(P.promessesParCle().get(`${o.singulier}:${t.id}`) || [], aujourdhui);
  }
  return c;
}

/** Une nouvelle transaction, créée dans Twenty depuis le Suivi (« + » sous une colonne). */
export async function creerTransaction({ annee, valeurs }) {
  const o = OBJETS.find((x) => x.annee === Number(annee));
  if (!o) throw Object.assign(new Error('Année inconnue.'), { status: 400 });
  const v = valeursPropres(valeurs, o.annee);
  if (!v.name) v.name = v.clients || '';
  if (!v.name) throw Object.assign(new Error('Donnez un nom ou un client à la transaction.'), { status: 400 });
  if (!('statut' in v)) Object.assign(v, { statut: 'LOI_EN_COURS', groupe: groupeDuStatut('LOI_EN_COURS', o.annee) });
  const { creer } = await import('./twenty.js');
  const t = await creer(o.pluriel, v);
  retenirDepuis(`${o.singulier}:${t.id}`, t.statut || null);
  if (v.personne) (await import('./crm/membres.js')).apresEcriture(o.singulier, t.id, { personne: v.personne }).catch(() => {});
  return { carte: await carteFraiche(o, t) };
}

/** Des champs d'une transaction modifiés depuis sa fiche dans le Suivi : écrits dans Twenty tout de suite. */
export async function modifierTransaction({ objet, id, valeurs }) {
  const o = OBJETS.find((x) => x.singulier === objet);
  if (!o) throw Object.assign(new Error('Objet inconnu.'), { status: 400 });
  const v = valeursPropres(valeurs, o.annee);
  if (!Object.keys(v).length) throw Object.assign(new Error('Rien à écrire.'), { status: 400 });
  if ('name' in v && !v.name) throw Object.assign(new Error('Le nom ne peut pas être vide.'), { status: 400 });
  const { modifier } = await import('./twenty.js');
  const t = await modifier(o.pluriel, id, v);
  if ('statut' in v) retenirDepuis(`${o.singulier}:${id}`, v.statut);
  if ('personne' in v) (await import('./crm/membres.js')).apresEcriture(o.singulier, id, { personne: v.personne }).catch(() => {});
  return { carte: await carteFraiche(o, t) };
}

// Les doublons (18 déc. 2026, Jules : « pourquoi il y a deux fois certaines transactions ? c'est complètement con ; il
// faut pouvoir modifier, supprimer celles qu'on veut, très facilement ») : Twenty garde parfois deux lignes pour un même
// deal (« MACSF - LEPAS » sans statut à côté de « LEPAS - LORIENT », offre acceptée). Une carte sans statut qui a le même
// client ou le même nom qu'une autre carte de la même année porte `doublon` (le nom de l'autre) ; l'écran le dit et
// propose de la supprimer. Rien n'est supprimé seul.
const motsDe = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length > 2);
const memeClient = (a, b) => { const x = motsDe(a), y = motsDe(b); return x.length > 0 && y.length > 0 && (x.every((m) => y.includes(m)) || y.every((m) => x.includes(m))); };
export function marquerDoublons(cartes) {
  for (const c of cartes) {
    if (c.statut) continue;
    const autre = cartes.find((x) => x !== c && x.annee === c.annee
      && ((c.clients && x.clients && memeClient(c.clients, x.clients)) || motsDe(x.nom).join(' ') === motsDe(c.nom).join(' '))
      && (x.statut || String(x.cree_le || x.id) < String(c.cree_le || c.id)));
    if (autre) c.doublon = autre.nom || autre.clients || 'une autre transaction';
  }
  return cartes;
}

/** Une transaction supprimée depuis le Dashboard : mise à la corbeille de Twenty (récupérable là-bas). */
export async function supprimerTransaction({ objet, id }) {
  const o = OBJETS.find((x) => x.singulier === objet);
  if (!o) throw Object.assign(new Error('Objet inconnu.'), { status: 400 });
  const { supprimer } = await import('./twenty.js');
  await supprimer(o.pluriel, String(id || ''));
  return { supprime: true };
}

/** Une carte glissée dans une autre colonne : le statut (et son groupe) change dans Twenty, et Klocka retient le jour. */
export async function changerEtape({ objet, id, statut }) {
  if (!STATUTS.has(statut)) throw Object.assign(new Error('Statut inconnu.'), { status: 400 });
  return modifierTransaction({ objet, id, valeurs: { statut } });
}

// La fiche entière d'une transaction (10 déc. 2026, Jules : « qu'on ait toutes les informations remplies ») : la
// transaction de Twenty, et ce que portent ses fiches liées. La fiche Client (liée, sinon trouvée par le nom), la fiche
// Propriétés (liée, sinon trouvée par l'adresse), l'agent (Agent immobilier, par son nom) et le dossier de la plateforme.
// Un champ vide de la transaction se lit dans ces fiches ; il n'est écrit dans Twenty que si on le modifie.

let cacheListes = { t: 0, clients: null, proprietes: null };
async function listesLiees() {
  if (cacheListes.clients && Date.now() - cacheListes.t < 5 * 60_000) return cacheListes;
  const { lister } = await import('./twenty.js');
  const [clients, proprietes] = await Promise.all([lister('clientsListe', { limite: 2000 }), lister('proprietesListe', { limite: 5000 })]);
  cacheListes = { t: Date.now(), clients, proprietes };
  return cacheListes;
}

const norme = (t) => mots(t).join(' ');
const tel = (t) => (t?.primaryPhoneNumber ? `${t.primaryPhoneCallingCode || ''} ${t.primaryPhoneNumber}`.trim() : null);
const mail = (m) => m?.primaryEmail || null;
const lien = (l) => l?.primaryLinkUrl || null;
const adresseTexte = (a) => (a && typeof a === 'object' ? [a.addressStreet1, a.addressCity].filter(Boolean).filter((x, i, l) => i === 0 || !String(l[0]).includes(x)).join(', ') : a) || null;

/** Pure : la fiche Client d'une transaction, liée ou trouvée par le nom (un des noms du champ Clients ou la tête du nom). */
export function clientDe(t, clients) {
  return clientTrouve(t, clients)?.fiche || null;
}

/** Pure : { fiche, sur } ; `sur` quand la fiche est liée ou que son nom est exactement un des noms de la transaction. */
export function clientTrouve(t, clients) {
  if (t.clientsFicheId) { const c = clients.find((x) => x.id === t.clientsFicheId); if (c) return { fiche: c, sur: true }; }
  // « Thibaud Coessin et Mélisandre Sauze » et « Thibaud COESSIN & Mélisandre SAUZE » : le même nom (et, & ôtés).
  const sansEt = (x) => norme(x).split(' ').filter((m) => m !== 'et').join(' ');
  const noms = [t.clients, ...String(t.clients || '').split(/ et |,|&/), String(t.name || '').split(' - ')[0]].map(sansEt).filter((x) => x.length > 2);
  const exact = clients.find((c) => noms.includes(sansEt(c.name)));
  if (exact) return { fiche: exact, sur: true };
  const proche = clients.find((c) => { const n = norme(c.name); return n.length > 2 && noms.some((x) => x.split(' ').some((m) => m.length > 3 && n.split(' ').includes(m))); });
  return proche ? { fiche: proche, sur: false } : null;
}

/** Pure : la fiche Propriétés d'une transaction, liée ou trouvée par l'adresse. */
export function proprieteDe(t, proprietes) {
  if (t.proprietesFicheId) { const p = proprietes.find((x) => x.id === t.proprietesFicheId); if (p) return p; }
  const a = cleAdresse(t.proprietes);
  if (!a) return null;
  return proprietes.find((p) => [p.name, p.adresse?.addressStreet1].some((x) => { const b = cleAdresse(x); return b && b.num === a.num && [...b.rue].some((m) => a.rue.has(m)); })) || null;
}

export async function ficheTransaction({ objet, id, synchro: aSynchroniser = true }) {
  const o = OBJETS.find((x) => x.singulier === objet);
  if (!o) throw Object.assign(new Error('Objet inconnu.'), { status: 400 });
  const { lire, lister, modifier } = await import('./twenty.js');
  let [t, listes, dossiers] = await Promise.all([lire(o.pluriel, id), listesLiees(), dossiersDeLaPlateforme()]);
  const ct = clientTrouve(t, listes.clients);
  const c = ct?.fiche || null;
  const p = proprieteDe(t, listes.proprietes);
  const nomAgent = String(t.agentImmobilier || p?.agentImmobilier || '').trim();
  let a = null;
  if (nomAgent) {
    a = (await lister('agentImmobilierListe', { filtre: `name[ilike]:${JSON.stringify(nomAgent)}`, limite: 1 }).catch(() => []))[0] || null;
  }

  // La synchro (10 déc. 2026, Jules : « les synchronisations se font automatiquement ») : ce que la transaction n'a pas et
  // que ses fiches sûres savent s'y écrit à l'ouverture, avec le lien vers ces fiches. Un client trouvé par un seul mot
  // du nom n'est ni écrit ni lié : il se montre seulement.
  const vide = (k) => !String(t[k] ?? '').trim();
  const synchro = {};
  if (ct?.sur && !t.clientsFicheId) synchro.clientsFicheId = c.id;
  if (ct?.sur && vide('clients')) synchro.clients = c.name;
  if (p && !t.proprietesFicheId) synchro.proprietesFicheId = p.id;
  if (p && vide('proprietes')) synchro.proprietes = adresseTexte(p.adresse) || p.name;
  if (p?.agentImmobilier && vide('agentImmobilier')) synchro.agentImmobilier = p.agentImmobilier;
  if (p?.prix && vide('prixAffiche')) synchro.prixAffiche = String(p.prix);
  if (aSynchroniser && Object.keys(synchro).length) {
    try { t = { ...t, ...(await modifier(o.pluriel, id, synchro)) }; } catch (e) { console.error('[suivi] synchro :', e?.message || e); }
  }

  const dossier = dossierTrouve(t.proprietes || p?.name || adresseTexte(p?.adresse), dossiers);
  const loyer = Number(p?.loyer) || null;
  const prix = Number(t.prixNegocie) || Number(p?.prix) || null;
  return {
    carte: { ...carte(t, o, depuisRetenu(t, o, new Date().toISOString().slice(0, 10))), dossier: dossier?.nom || null },
    synchronise: aSynchroniser ? Object.keys(synchro) : [],
    client: c && {
      id: c.id, sur: !!ct.sur, nom: c.name, telephone: tel(c.telephone), email: mail(c.eMail), ville: c.localisation?.addressCity || null,
      budget: Number(c.budget) || null, fonds_propres: Number(c.fondPropre) || null, revenu: Number(c.revenu) || null,
      fonction: c.fonction || null, statut: c.statutClient || null, mandat: c.mandatSigne || null, lien: `/CRM?${new URLSearchParams({ t: 'clients', f: c.id })}`,
    },
    bien: p && {
      id: p.id, adresse: adresseTexte(p.adresse) || p.name, prix: Number(p.prix) || null, loyer, surface: Number(p.m) || null,
      rendement: loyer && prix ? Math.round((loyer / prix) * 1000) / 10 : null, activite: p.activiteLocataire || null,
      drive: lien(p.drive), annonce: lien(p.lienAnnonce), lien: `/CRM?${new URLSearchParams({ t: 'proprietes', f: p.id })}`,
    },
    agent: (a || nomAgent) ? {
      id: a?.id || null, nom: a ? (a.prenom && !norme(a.name).includes(norme(a.prenom)) ? `${a.prenom} ${a.name}` : a.name) : nomAgent, agence: a?.entreprise || null, ville: a?.ville || null,
      telephone: tel(a?.telephone), email: mail(a?.eMail), lien: a ? `/CRM?${new URLSearchParams({ t: 'agentImmobilier', f: a.id })}` : null,
    } : null,
    dossier,
    choix: { statutClient: STATUTS_CLIENT, mandatSigne: MANDATS },
  };
}

// Les fiches liées se modifient aussi depuis la fiche du Suivi (10 déc. 2026, Jules : « dans la carte, je dois pouvoir tout
// modifier »). Seuls ces champs partent, chacun écrit dans sa fiche du CRM ; un champ composé (téléphone, mail, lien,
// ville) garde ses autres parties.
const STATUTS_CLIENT = [['ABANDONNE', 'Abandonné'], ['PROJET_SIGNE', 'Projet signé'], ['COMPROMIS', 'Compromis'], ['NEGOCIATION', 'Négociation'], ['INTERET', 'Intérêt'], ['MANDAT_SIGNE', 'Mandat signé'], ['DEF_STRATEGIE', 'Définition de la stratégie'], ['STAND_BY', 'Stand-by'], ['FINANCEMENT', 'Financement'], ['RECHERCHE', 'Recherche']];
const MANDATS = [['MANDAT_SIGNE', 'Mandat signé'], ['OUI', 'Oui'], ['NON', 'Non']];
export const LIEES = {
  client: { pluriel: 'clientsListe', champs: { telephone: 'PHONES', email: ['eMail', 'EMAILS'], ville: ['localisation', 'VILLE'], fonction: 'TEXT', budget: 'NUMBER', fonds_propres: ['fondPropre', 'NUMBER'], revenu: 'NUMBER', statut: ['statutClient', 'SELECT', STATUTS_CLIENT], mandat: ['mandatSigne', 'SELECT', MANDATS] } },
  bien: { pluriel: 'proprietesListe', champs: { prix: 'NUMBER', loyer: 'NUMBER', surface: ['m', 'NUMBER'], activite: ['activiteLocataire', 'TEXT'], drive: 'LINKS', annonce: ['lienAnnonce', 'LINKS'] } },
  agent: { pluriel: 'agentImmobilierListe', champs: { agence: ['entreprise', 'TEXT'], ville: 'TEXT', telephone: 'PHONES', email: ['eMail', 'EMAILS'] } },
};

/** Pure : un numéro tapé, en champ Téléphone de Twenty (« 06 20 68 64 42 » : +33, 620686442). */
export function telephoneTwenty(texte) {
  let n = String(texte || '').replace(/[^\d+]/g, '');
  if (!n) return { primaryPhoneNumber: '', primaryPhoneCallingCode: '', primaryPhoneCountryCode: '' };
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  if (n.startsWith('+33')) return { primaryPhoneNumber: n.slice(3).replace(/^0/, ''), primaryPhoneCallingCode: '+33', primaryPhoneCountryCode: 'FR' };
  if (n.startsWith('+')) return { primaryPhoneNumber: n.slice(3), primaryPhoneCallingCode: n.slice(0, 3), primaryPhoneCountryCode: '' };
  return { primaryPhoneNumber: n.replace(/^0/, ''), primaryPhoneCallingCode: '+33', primaryPhoneCountryCode: 'FR' };
}

/** Pure : la valeur à écrire dans Twenty pour un champ d'une fiche liée ; `actuel` : la fiche telle qu'elle est. */
export function valeurLiee(fiche, cle, valeur, actuel = {}) {
  const def = LIEES[fiche]?.champs[cle];
  if (!def) throw Object.assign(new Error('Champ inconnu.'), { status: 400 });
  const [champ, type, options] = Array.isArray(def) ? def : [cle, def];
  const texte = String(valeur ?? '').trim();
  switch (type) {
    case 'TEXT': return { [champ]: texte };
    case 'NUMBER': { const n = Number(texte.replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.')); return { [champ]: texte === '' || !Number.isFinite(n) ? null : n }; }
    case 'SELECT':
      if (texte && !options.some(([v]) => v === texte)) throw Object.assign(new Error('Choix inconnu.'), { status: 400 });
      return { [champ]: texte || null };
    case 'PHONES': return { [champ]: { ...(actuel[champ] || {}), ...telephoneTwenty(texte) } };
    case 'EMAILS': return { [champ]: { additionalEmails: [], ...(actuel[champ] || {}), primaryEmail: texte } };
    case 'LINKS': return { [champ]: { primaryLinkLabel: '', secondaryLinks: [], ...(actuel[champ] || {}), primaryLinkUrl: texte } };
    case 'VILLE': return { [champ]: { ...(actuel[champ] || {}), addressCity: texte } };
    default: throw Object.assign(new Error('Champ inconnu.'), { status: 400 });
  }
}

/** Un champ d'une fiche liée (client, bien, agent), écrit dans le CRM. */
export async function modifierLiee({ fiche, id, cle, valeur }) {
  const f = LIEES[fiche];
  if (!f || !id) throw Object.assign(new Error('Fiche inconnue.'), { status: 400 });
  const { lire, modifier } = await import('./twenty.js');
  const actuel = await lire(f.pluriel, id);
  await modifier(f.pluriel, id, valeurLiee(fiche, cle, valeur, actuel));
  cacheListes = { t: 0, clients: null, proprietes: null };
  return { ok: true };
}
