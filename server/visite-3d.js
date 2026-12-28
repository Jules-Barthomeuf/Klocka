// La visite virtuelle d'un projet (28 déc. 2026, Jules : « un onglet Visite à droite de Marché ; les admins mettent les
// photos qu'ils veulent, ça fait le truc et on le voit en 3D directement dans la page »), au modèle de sa « Visite du
// local Nancy » faite sur claude.ai : des panoramas à 360° rendus d'après les photos et le plan, une maquette par
// niveau, le plan, les surfaces, les vraies photos.
//
// Le circuit est celui de l'immeuble 3D (deal/immeuble-3d.js) : les admins déposent des photos sur le projet puis
// « Lancer » ; la veille du clone (scripts/veille-clone.mjs, ligne VISITE_3D) réveille la session Claude Code du Mac de
// Jules, sur son abonnement, sans facture ; elle fabrique la visite (docs/recette-visite-3d.md), l'envoie fichier par
// fichier (scripts/visite-3d.mjs), puis « fin » avec visite.json : la visite paraît dans l'onglet.
//
// Rangement : Project.visite_3d = { photos: [{url, nom, le, par}], demande: {statut, type, le, maj, par, note, fait_le},
// visite: {dossier, le}, visite_retiree, fil: [{de: 'equipe'|'klock', texte, le, par, nom}] }.
//
// Le chat (28 déc. 2026, Jules : « les admins vont pouvoir chatter et modifier la visite virtuelle comme ils veulent ») :
// un message de l'équipe sur une visite faite devient une demande de modification (type 'modification', la note = les
// messages en attente) ; la même veille réveille la session, qui modifie la visite en place puis la repose avec sa
// réponse, ou répond seulement (une question, un refus). Rien d'IA côté serveur. Les fichiers d'une visite vivent sous uploads/visites/<projet>/<version>/,
// servis par /uploads aux personnes connectées. Une nouvelle visite prend un nouveau dossier : l'ancienne reste sur le
// disque, rien n'est effacé.

import fs from 'fs';
import path from 'path';
import { CHEMIN_UPLOADS, Meta, Records } from './db.js';
import { notifier } from './notifications.js';
import { comprendre } from './visite-3d-ordres.js';

export const PHOTOS_MAX = 40;
const CLE_DUREES = 'visite3d.durees';
const ATTENTE_DEFAUT_S = 45 * 60;
const FIL_MAX = 200;
const TEXTE_MAX = 2000;
const texteDe = (t, max = TEXTE_MAX) => (typeof t === 'string' && t.trim() ? t.trim().slice(0, max) : null);
const versFil = (e, m) => { e.fil = [...(e.fil || []), m].slice(-FIL_MAX); };

const projet = (id) => (id ? Records.get('Project', id) : null);

function maj(id, fn) {
  const p = projet(id);
  if (!p) return null;
  const v = structuredClone(p.visite_3d || {});
  fn(v);
  Records.update('Project', p.id, { visite_3d: v });
  return v;
}

// --- Le temps d'attente : la médiane des dix dernières visites, de « Lancer » à la visite posée ---------------------
const lireDurees = () => { try { const d = JSON.parse(Meta.get(CLE_DUREES) || '[]'); return Array.isArray(d) ? d.filter((x) => Number.isFinite(x) && x > 0) : []; } catch { return []; } };
/** Pure : la médiane de durées en secondes, arrondie à la minute, ou la valeur par défaut. */
export function medianeAttente(durees = []) {
  if (!durees.length) return ATTENTE_DEFAUT_S;
  const t = [...durees].sort((a, b) => a - b);
  const m = t.length % 2 ? t[(t.length - 1) / 2] : (t[t.length / 2 - 1] + t[t.length / 2]) / 2;
  return Math.max(60, Math.round(m / 60) * 60);
}
export const attenteEstimee = () => medianeAttente(lireDurees());
function noterDuree(s) {
  if (!(s > 0 && s < 12 * 3600)) return;
  try { Meta.set(CLE_DUREES, JSON.stringify([...lireDurees(), Math.round(s)].slice(-10))); } catch { /* sans mémoire */ }
}

// --- Ce que l'équipe fait : ajouter, retirer, lancer --------------------------------------------------------------

/** Les admins ajoutent des photos (et le plan, en image). Rien ne part à Klock avant « Lancer ». */
export function ajouterPhotos(id, fichiers, user) {
  const images = (fichiers || []).filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.mime));
  if (!images.length) return { ok: false, error: 'Des images seulement (PNG, JPEG, WebP)' };
  const avant = (projet(id)?.visite_3d?.photos || []).length;
  if (avant + images.length > PHOTOS_MAX) return { ok: false, error: `${PHOTOS_MAX} photos au plus : retirez-en avant d'en ajouter` };
  const le = new Date().toISOString();
  const v = maj(id, (e) => { e.photos = [...(e.photos || []), ...images.map((f) => ({ url: f.url, nom: f.nom, le, par: user?.email || null }))]; });
  if (!v) return { ok: false, error: 'Projet introuvable', statut: 404 };
  return { ok: true, photos: v.photos.length };
}

/** Retirer une photo de la liste ; le fichier reste dans les dépôts. */
export function retirerPhoto(id, url) {
  let trouve = false;
  const v = maj(id, (e) => {
    const n = (e.photos || []).length;
    e.photos = (e.photos || []).filter((c) => c.url !== url);
    trouve = e.photos.length < n;
  });
  if (!v) return { ok: false, error: 'Projet introuvable', statut: 404 };
  return trouve ? { ok: true, photos: v.photos.length } : { ok: false, error: 'Photo introuvable' };
}

/** « Lancer » : la demande attend la veille du clone, avec les photos et la note de ce moment. */
export function lancerVisite(id, user, note = null) {
  const p = projet(id);
  if (!p) return { ok: false, error: 'Projet introuvable', statut: 404 };
  if (!(p.visite_3d?.photos || []).length) return { ok: false, error: 'Ajoutez au moins une photo' };
  const texte = texteDe(note, 600);
  const le = new Date().toISOString();
  const v = maj(id, (e) => { e.demande = { statut: 'en_attente', type: 'creation', le, maj: le, par: user?.email || null, note: texte }; });
  return { ok: true, demande: v.demande };
}

/** Ôter la visite de l'onglet ; ses fichiers et sa trace restent (visite_retiree). */
export function retirerVisite(id) {
  const v = maj(id, (e) => {
    if (e.visite) e.visite_retiree = e.visite;
    delete e.visite;
    if (e.demande) e.demande = { ...e.demande, statut: 'retire' };
  });
  return v ? { ok: true } : { ok: false, error: 'Projet introuvable', statut: 404 };
}

/**
 * Un message de l'équipe dans le chat de la visite. Une demande simple (renommer, départ, cacher une pièce, titre,
 * surface, à vérifier, annuler) est faite tout de suite, sans IA (visite-3d-ordres.js) : visite.json seul change, sur
 * place. Le reste part à Klock comme demande de modification ; si une modification attend déjà, le message s'y ajoute.
 */
export function envoyerMessage(id, user, texte) {
  const p = projet(id);
  if (!p) return { ok: false, error: 'Projet introuvable', statut: 404 };
  const t = texteDe(texte);
  if (!t) return { ok: false, error: 'Message vide' };
  if (!p.visite_3d?.visite) return { ok: false, error: "Pas encore de visite à modifier : ajoutez les photos puis Lancer" };
  const le = new Date().toISOString();
  const deLui = { de: 'equipe', texte: t, le, par: user?.email || null, nom: user?.full_name || null };
  const actuelle = lireVisiteEnPlace(id);
  const r = actuelle ? comprendre(t, actuelle) : null;
  if (r) {
    let reponse = r.reponse;
    if (r.annuler) reponse = annulerRetouche(id) ? "C'est fait : la visite est revenue comme avant la dernière retouche." : "Il n'y a pas de retouche à annuler.";
    else if (r.visite) {
      const ok = ecrireVisiteEnPlace(id, r.visite, t);
      if (!ok.ok) reponse = `Pas fait : ${ok.error}.`;
    }
    maj(id, (e) => { versFil(e, deLui); versFil(e, { de: 'klock', texte: reponse, le: new Date().toISOString(), instant: true }); });
    return { ok: true, instant: true };
  }
  const v = maj(id, (e) => {
    versFil(e, deLui);
    const d = e.demande;
    if (d?.statut === 'en_attente' && d.type === 'modification') e.demande = { ...d, maj: le, note: `${d.note}\n${t}`.slice(-TEXTE_MAX) };
    else e.demande = { statut: 'en_attente', type: 'modification', le, maj: le, par: user?.email || null, note: t };
  });
  return { ok: true, demande: v.demande };
}

/** Ce que l'onglet lit. `attente` : le temps estimé, en secondes. */
export function etatVisite(p) {
  const v = p?.visite_3d || {};
  return { photos: v.photos || [], demande: v.demande || null, visite: v.visite || null, fil: v.fil || [], attente: attenteEstimee() };
}

// --- Ce que fait la session Claude Code (clé du clone) ------------------------------------------------------------

/** Les demandes qui attendent, pour la veille du clone. */
export function demandesEnAttente() {
  return Records.list('Project')
    .filter((p) => p.visite_3d?.demande?.statut === 'en_attente')
    .map((p) => ({
      projet_id: p.id, titre: p.titre || null, adresse: p.adresse_complete || null, surface_m2: p.surface_m2 || p.sim_surface || null,
      type: p.visite_3d.demande.type || 'creation', le: p.visite_3d.demande.le, maj: p.visite_3d.demande.maj || p.visite_3d.demande.le,
      note: p.visite_3d.demande.note || null,
      photos: (p.visite_3d.photos || []).map((c) => ({ url: c.url, nom: c.nom || null })),
      visite: p.visite_3d.visite || null,
      fil: (p.visite_3d.fil || []).slice(-12).map((m) => ({ de: m.de, texte: m.texte, le: m.le })),
    }));
}

/** Le fichier d'une photo déposée, pour la route du clone ; null si le nom sort du dossier des dépôts. */
export function cheminPhoto(id, n) {
  const c = (projet(id)?.visite_3d?.photos || [])[n];
  if (!c?.url?.startsWith('/uploads/')) return null;
  const chemin = path.join(CHEMIN_UPLOADS, path.basename(c.url));
  return fs.existsSync(chemin) ? path.resolve(chemin) : null;
}

/** Un fichier de la visite en place (pour la modifier), ou null. */
export function cheminFichierVisite(id, chemin) {
  const ver = versionValide(projet(id)?.visite_3d?.visite?.version), c = cheminVisiteValide(chemin);
  if (!ver || !c) return null;
  const f = path.join(dossierVisite(id, ver), c);
  return fs.existsSync(f) ? path.resolve(f) : null;
}

// Les fichiers d'une visite : visite.json, les panoramas (p/), les maquettes (m/), les vraies photos (r/).
const CHEMIN_VISITE = /^(visite\.json|[pmr]\/[a-z0-9][a-z0-9_-]{0,60}\.(jpe?g|png|webp|json))$/i;
const VERSION = /^[a-z0-9][a-z0-9-]{3,40}$/i;
/** Pure : un chemin de fichier de visite accepté, ou null. */
export const cheminVisiteValide = (c) => (CHEMIN_VISITE.test(String(c || '')) ? String(c) : null);
export const versionValide = (v) => (VERSION.test(String(v || '')) ? String(v) : null);
const dossierVisite = (id, version) => path.join(CHEMIN_UPLOADS, 'visites', path.basename(String(id)), version);

/** Un fichier de la visite en cours d'envoi, écrit sous sa version. */
export function ecrireFichier(id, version, chemin, contenu) {
  if (!projet(id)) return { ok: false, error: 'Projet introuvable', statut: 404 };
  const v = versionValide(version), c = cheminVisiteValide(chemin);
  if (!v || !c) return { ok: false, error: 'Chemin ou version refusés' };
  if (!Buffer.isBuffer(contenu) || !contenu.length) return { ok: false, error: 'Fichier vide' };
  const cible = path.join(dossierVisite(id, v), c);
  fs.mkdirSync(path.dirname(cible), { recursive: true });
  fs.writeFileSync(cible, contenu);
  return { ok: true, octets: contenu.length };
}

/**
 * Pure : visite.json tient debout. Les pièces ont un id, un nom, un niveau existant et une position ; le départ est une
 * pièce ; les liens et les escaliers relient des pièces connues. Renvoie la liste des fichiers qu'elle demande, ou une
 * erreur.
 */
export function visiteValide(x) {
  if (!x || typeof x !== 'object') return { ok: false, error: 'visite.json absent' };
  const niveaux = Array.isArray(x.niveaux) ? x.niveaux : [];
  const pieces = Array.isArray(x.pieces) ? x.pieces : [];
  if (!niveaux.length || niveaux.length > 6) return { ok: false, error: 'De 1 à 6 niveaux' };
  if (!pieces.length || pieces.length > 40) return { ok: false, error: 'De 1 à 40 pièces' };
  const ids = new Set();
  for (const p of pieces) {
    if (!/^[a-z0-9_-]{1,40}$/i.test(String(p?.id || '')) || ids.has(p.id)) return { ok: false, error: `Pièce sans id ou en double : ${p?.id || '?'}` };
    if (!String(p.nom || '').trim()) return { ok: false, error: `Pièce sans nom : ${p.id}` };
    if (!Number.isInteger(p.niveau) || p.niveau < 0 || p.niveau >= niveaux.length) return { ok: false, error: `Niveau inconnu pour ${p.id}` };
    if (![p.x, p.y, p.sol].every(Number.isFinite)) return { ok: false, error: `Position incomplète pour ${p.id}` };
    ids.add(p.id);
  }
  if (!ids.has(x.depart)) return { ok: false, error: 'Le départ doit être une pièce' };
  for (const l of x.liens || []) if (!Array.isArray(l) || !ids.has(l[0]) || !ids.has(l[1])) return { ok: false, error: 'Un lien relie une pièce inconnue' };
  for (const e of x.escaliers || []) if (!ids.has(e?.de) || !ids.has(e?.vers) || !(Array.isArray(e.pos) && e.pos.length === 3 && e.pos.every(Number.isFinite))) return { ok: false, error: 'Un escalier est incomplet' };
  const fichiers = new Set();
  for (const p of pieces) { fichiers.add(`p/${p.id}.jpg`); fichiers.add(`p/${p.id}-s.jpg`); }
  for (const n of niveaux) if (n.maquette) { fichiers.add(`m/${n.maquette}.json`); fichiers.add(`m/${n.maquette}.jpg`); }
  for (const ph of x.photos || []) if (cheminVisiteValide(ph?.src)) fichiers.add(ph.src);
  return { ok: true, fichiers: [...fichiers] };
}

/** La visite est complète : visite.json vérifiée, chaque fichier qu'elle demande présent. Elle remplace l'ancienne. */
export function poserVisite(id, version, visite, reponse = null) {
  const avant = projet(id);
  if (!avant) return { ok: false, error: 'Projet introuvable', statut: 404 };
  const v = versionValide(version);
  if (!v) return { ok: false, error: 'Version refusée' };
  const verif = visiteValide(visite);
  if (!verif.ok) return verif;
  const dossier = dossierVisite(id, v);
  const manquants = verif.fichiers.filter((f) => !fs.existsSync(path.join(dossier, f)));
  if (manquants.length) return { ok: false, error: `Fichiers manquants : ${manquants.slice(0, 6).join(', ')}${manquants.length > 6 ? '…' : ''}` };
  fs.mkdirSync(dossier, { recursive: true });
  fs.writeFileSync(path.join(dossier, 'visite.json'), JSON.stringify(visite));
  const le = new Date().toISOString();
  const demande = avant.visite_3d?.demande || null;
  const modif = demande?.statut === 'en_attente' && demande.type === 'modification';
  const mot = texteDe(reponse) || (modif ? "C'est fait : la visite est à jour." : null);
  const e = maj(id, (x) => {
    x.visite = { dossier: `/uploads/visites/${path.basename(String(id))}/${v}/`, le, version: v };
    if (x.demande) x.demande = { ...x.demande, statut: 'fait', fait_le: le };
    if (mot) versFil(x, { de: 'klock', texte: mot, le });
  });
  if (demande?.statut === 'en_attente') {
    noterDuree((Date.parse(le) - Date.parse(demande.le)) / 1000);
    notifier({
      pour: demande.par || null,
      titre: modif ? `C'est prêt : la visite de ${avant.titre || 'ce projet'} est modifiée` : `C'est prêt : la visite de ${avant.titre || 'ce projet'} est faite`,
      texte: modif ? (mot || '').slice(0, 200) : "Klock l'a faite d'après vos photos, dans l'onglet Visite du projet.",
      lien: `/ProjetDetail?id=${encodeURIComponent(id)}&onglet=visite`, action: 'Voir',
      cle: `visite-3d:${id}:${demande.le}`,
    });
  }
  return { ok: true, visite: e.visite };
}

/** Klock répond sans reposer la visite (une question, ce qu'il ne peut pas faire) : la demande n'attend plus. */
export function repondreVisite(id, texte) {
  const avant = projet(id);
  if (!avant) return { ok: false, error: 'Projet introuvable', statut: 404 };
  const t = texteDe(texte);
  if (!t) return { ok: false, error: 'Réponse vide' };
  const le = new Date().toISOString();
  const demande = avant.visite_3d?.demande || null;
  maj(id, (x) => {
    versFil(x, { de: 'klock', texte: t, le });
    if (x.demande?.statut === 'en_attente') x.demande = { ...x.demande, statut: 'repondu', fait_le: le };
  });
  if (demande?.statut === 'en_attente') {
    notifier({
      pour: demande.par || null, titre: `Klock a répondu sur la visite de ${avant.titre || 'ce projet'}`, texte: t.slice(0, 200),
      lien: `/ProjetDetail?id=${encodeURIComponent(id)}&onglet=visite`, action: 'Voir', cle: `visite-3d-reponse:${id}:${le}`,
    });
  }
  return { ok: true };
}

// --- Les retouches sur place : visite.json ou quelques images, jamais toute la visite ------------------------------
// L'ancienne version de chaque fichier retouché est gardée dans .historique/ du dossier de la visite (rien n'est
// effacé) ; « annule » dans le chat remet le visite.json d'avant.
const HISTORIQUE_MAX = 50;
const enPlace = (id) => { const ver = versionValide(projet(id)?.visite_3d?.visite?.version); return ver ? dossierVisite(id, ver) : null; };
const horodatage = () => new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 17);

/** visite.json de la visite en place, ou null. */
export function lireVisiteEnPlace(id) {
  const d = enPlace(id);
  try { return d ? JSON.parse(fs.readFileSync(path.join(d, 'visite.json'), 'utf8')) : null; } catch { return null; }
}

function garderAncien(dossier, chemin, h) {
  const f = path.join(dossier, chemin);
  if (!fs.existsSync(f)) return null;
  const cible = path.join(dossier, '.historique', h, chemin);
  fs.mkdirSync(path.dirname(cible), { recursive: true });
  fs.copyFileSync(f, cible);
  return path.relative(dossier, cible);
}

/** Écrire un visite.json retouché, vérifié, l'ancien gardé ; la date de retouche fait relire visite.json aux écrans. */
export function ecrireVisiteEnPlace(id, visite, pourquoi = null) {
  const d = enPlace(id);
  if (!d) return { ok: false, error: 'Pas de visite en place' };
  const verif = visiteValide(visite);
  if (!verif.ok) return verif;
  const manquants = verif.fichiers.filter((f) => !fs.existsSync(path.join(d, f)));
  if (manquants.length) return { ok: false, error: `Fichiers manquants : ${manquants.slice(0, 6).join(', ')}` };
  const h = horodatage();
  const ancien = garderAncien(d, 'visite.json', h);
  fs.writeFileSync(path.join(d, 'visite.json'), JSON.stringify(visite));
  const le = new Date().toISOString();
  maj(id, (e) => {
    if (!e.visite) return;
    e.visite = { ...e.visite, modifie_le: le, historique: [...(e.visite.historique || []), { le, ancien, pourquoi: texteDe(pourquoi, 200) }].slice(-HISTORIQUE_MAX) };
  });
  return { ok: true, modifie_le: le };
}

/** « annule » : le visite.json d'avant la dernière retouche revient. */
export function annulerRetouche(id) {
  const d = enPlace(id);
  const hist = projet(id)?.visite_3d?.visite?.historique || [];
  const dernier = hist.at(-1);
  if (!d || !dernier?.ancien) return false;
  const f = path.join(d, dernier.ancien);
  if (!f.startsWith(path.join(d, '.historique')) || !fs.existsSync(f)) return false;
  fs.copyFileSync(f, path.join(d, 'visite.json'));
  const le = new Date().toISOString();
  maj(id, (e) => { if (e.visite) e.visite = { ...e.visite, modifie_le: le, historique: hist.slice(0, -1) }; });
  return true;
}

/** La session du Mac remplace une image de la visite en place (l'ancienne gardée). */
export function retoucherFichier(id, chemin, contenu) {
  const d = enPlace(id), c = cheminVisiteValide(chemin);
  if (!d) return { ok: false, error: 'Pas de visite en place', statut: 404 };
  if (!c || c === 'visite.json') return { ok: false, error: 'Chemin refusé' };
  if (!Buffer.isBuffer(contenu) || !contenu.length) return { ok: false, error: 'Fichier vide' };
  garderAncien(d, c, horodatage());
  fs.mkdirSync(path.dirname(path.join(d, c)), { recursive: true });
  fs.writeFileSync(path.join(d, c), contenu);
  return { ok: true, octets: contenu.length };
}

/**
 * La retouche de la session du Mac est finie : les fichiers changés prennent leur date (les écrans relisent ceux-là
 * seuls), visite.json (le nouveau, ou celui en place) est vérifié puis écrit, la réponse va dans le chat.
 */
export function finirRetouche(id, { visite = null, fichiers = [], reponse = null } = {}) {
  const avant = projet(id);
  if (!avant) return { ok: false, error: 'Projet introuvable', statut: 404 };
  const base = visite || lireVisiteEnPlace(id);
  if (!base) return { ok: false, error: 'Pas de visite en place', statut: 404 };
  const h = horodatage();
  const retouches = { ...(base.retouches || {}) };
  for (const f of fichiers) if (cheminVisiteValide(f) && f !== 'visite.json') retouches[f] = h;
  const r = ecrireVisiteEnPlace(id, { ...base, retouches }, avant.visite_3d?.demande?.note);
  if (!r.ok) return r;
  const demande = avant.visite_3d?.demande || null;
  const mot = texteDe(reponse) || "C'est fait : la visite est à jour.";
  const le = new Date().toISOString();
  maj(id, (x) => {
    if (x.demande?.statut === 'en_attente') x.demande = { ...x.demande, statut: 'fait', fait_le: le };
    versFil(x, { de: 'klock', texte: mot, le });
  });
  if (demande?.statut === 'en_attente') {
    notifier({
      pour: demande.par || null, titre: `C'est prêt : la visite de ${avant.titre || 'ce projet'} est modifiée`, texte: mot.slice(0, 200),
      lien: `/ProjetDetail?id=${encodeURIComponent(id)}&onglet=visite`, action: 'Voir', cle: `visite-3d-retouche:${id}:${le}`,
    });
  }
  return { ok: true, modifie_le: r.modifie_le };
}
