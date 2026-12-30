// L'immeuble 3D de l'onglet Copropriété d'un projet (29 déc. 2026, Jules : « on a souvent assez d'images de l'extérieur,
// mais pas assez de l'intérieur : je veux un module d'import séparé pour la visite 3D et la copropriété »).
//
// Le circuit est celui de la visite (visite-3d.js), avec ses propres photos : l'équipe dépose des images de l'extérieur,
// « Lancer », la veille du clone écrit COPRO_3D, la session Claude Code du Mac de Jules (son abonnement, aucune facture)
// décrit l'immeuble (docs/recette-copro-3d.md) et le pose. Tant qu'il n'est pas fait, l'onglet reste comme avant.
//
// Rangement : Project.copro_3d = { photos, demande, scene, immeuble, lot, assemblees, copropriete, exemple, le, avant }.
// `scene` (29 déc. 2026, Jules : « je veux faire pareil que sur claude.ai, mais dans la plateforme ») : Claude écrit
// librement la page 3D de CET immeuble d'après ses photos, sur le kit commun (server/scene-3d/kit.js) ; elle est rangée
// dans uploads/scenes-copro/<projet>-<jeton>/ et servie sous /scene-3d/s/, dans un cadre isolé. `immeuble` : l'ancienne
// description en chiffres (src/lib/copro-3d-moteur.js), encore lue pour Nancy. `demande.etapes` : où en est Klock.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { CHEMIN_UPLOADS, Meta, Records } from './db.js';
import { notifier } from './notifications.js';
import { lireCases } from './projet-cases.js';
import { medianeAttente } from './visite-3d.js';

export const PHOTOS_MAX = 20;
export const DOSSIER_SCENES = path.join(CHEMIN_UPLOADS, 'scenes-copro');
const FICHIER_SCENE = /^[a-z0-9][a-z0-9._-]{0,80}\.(jpe?g|png|webp|json|glb|bin|js)$/i;
const SCENE_MAX_OCTETS = 16 * 1024 * 1024; // en base64 sous les 25 Mo du corps JSON
const CLES = ['scene', 'immeuble', 'lot', 'assemblees', 'copropriete', 'exemple', 'le'];
const garder = (e) => Object.fromEntries(CLES.filter((c) => e[c] !== undefined).map((c) => [c, e[c]]));
const CLE_DUREES = 'copro3d.durees';
const ATTENTE_DEFAUT_S = 20 * 60;
const ISSUES = ['vote', 'reporte', 'refuse', 'information'];
const introuvable = { ok: false, error: 'Projet introuvable', statut: 404 };
const projet = (id) => (id ? Records.get('Project', id) : null);

function maj(id, fn) {
  const p = projet(id);
  if (!p) return null;
  const v = structuredClone(p.copro_3d || {});
  fn(v);
  Records.update('Project', p.id, { copro_3d: v });
  return v;
}
const lireDurees = () => { try { const d = JSON.parse(Meta.get(CLE_DUREES) || '[]'); return Array.isArray(d) ? d.filter((x) => Number.isFinite(x) && x > 0) : []; } catch { return []; } };
const attente = () => { const d = lireDurees(); return d.length ? medianeAttente(d) : ATTENTE_DEFAUT_S; };

/** Des images ajoutées ; rien ne part avant « Lancer ». */
export function ajouterPhotos(id, fichiers, user) {
  const images = (fichiers || []).filter((f) => /^image\/(png|jpe?g|webp)$/.test(f.mime));
  if (!images.length) return { ok: false, error: 'Des images seulement (PNG, JPEG, WebP)' };
  if ((projet(id)?.copro_3d?.photos || []).length + images.length > PHOTOS_MAX) return { ok: false, error: `${PHOTOS_MAX} photos au plus : retirez-en avant d'en ajouter` };
  const le = new Date().toISOString();
  const v = maj(id, (e) => { e.photos = [...(e.photos || []), ...images.map((f) => ({ url: f.url, nom: f.nom, le, par: user?.email || null }))]; });
  return v ? { ok: true, photos: v.photos.length } : introuvable;
}

/** Retirer une photo de la liste ; le fichier reste dans les dépôts. */
export function retirerPhoto(id, url) {
  const p = projet(id);
  if (!p) return introuvable;
  if (!(p.copro_3d?.photos || []).some((c) => c.url === url)) return { ok: false, error: 'Photo introuvable' };
  const v = maj(id, (e) => { e.photos = e.photos.filter((c) => c.url !== url); });
  return { ok: true, photos: v.photos.length };
}

export function lancer(id, user, note = null) {
  const p = projet(id);
  if (!p) return introuvable;
  if (!(p.copro_3d?.photos || []).length) return { ok: false, error: 'Ajoutez au moins une photo' };
  if (p.copro_3d.demande?.statut === 'en_attente') return { ok: false, error: 'Déjà lancé' };
  const texte = typeof note === 'string' && note.trim() ? note.trim().slice(0, 600) : null;
  const v = maj(id, (e) => { e.demande = { statut: 'en_attente', le: new Date().toISOString(), par: user?.email || null, note: texte }; });
  return { ok: true, demande: v.demande };
}

/** Ôter l'immeuble de l'onglet : il revient comme avant. La description est gardée dans `avant`. */
export function retirer(id) {
  const v = maj(id, (e) => {
    if (e.immeuble || e.scene) e.avant = garder(e);
    for (const c of CLES) delete e[c];
  });
  return v ? { ok: true } : introuvable;
}

/** Ce que la zone de dépôt lit. `fait` : la date de l'immeuble en place, ou null. */
export function etat(p) {
  const v = p?.copro_3d || {};
  return { photos: v.photos || [], demande: v.demande || null, fait: v.immeuble || v.scene ? v.le || true : null, attente: attente() };
}

// --- La session Claude Code (clé du clone) --------------------------------------------------------------------------

/** Les demandes en attente, avec les PV d'AG déjà lus dans l'Analyse : Klock n'a pas à en inventer. */
export function demandesEnAttente() {
  return Records.list('Project').filter((p) => p.copro_3d?.demande?.statut === 'en_attente').map((p) => {
    let assemblees = [];
    try { assemblees = lireCases(p).assemblees || []; } catch { /* sans dossier lu */ }
    return {
      projet_id: p.id, titre: p.titre || null, adresse: p.adresse_complete || null, quote_part: p.quote_part_lot || null,
      le: p.copro_3d.demande.le, note: p.copro_3d.demande.note || null,
      photos: p.copro_3d.photos.map((c) => ({ url: c.url, nom: c.nom || null })),
      visite: p.visite_3d?.visite || null, assemblees,
    };
  });
}

/** Où en est Klock : une ligne courte, vue en direct dans l'onglet. Seulement pendant une demande en attente. */
export function etape(id, texte) {
  const p = projet(id);
  if (!p) return introuvable;
  const t = typeof texte === 'string' ? texte.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  if (!t) return { ok: false, error: 'Étape vide' };
  if (p.copro_3d?.demande?.statut !== 'en_attente') return { ok: false, error: 'Aucune demande en cours' };
  maj(id, (e) => { e.demande.etapes = [...(e.demande.etapes || []), { texte: t, le: new Date().toISOString() }].slice(-12); });
  return { ok: true };
}

/** Le fichier d'une photo déposée ; null si le nom sort du dossier des dépôts. */
export function cheminPhoto(id, n) {
  const c = (projet(id)?.copro_3d?.photos || [])[n];
  if (!c?.url?.startsWith('/uploads/')) return null;
  const chemin = path.join(CHEMIN_UPLOADS, path.basename(c.url));
  return fs.existsSync(chemin) ? path.resolve(chemin) : null;
}

const nombres = (l, n) => Array.isArray(l) && l.length === n && l.every((x) => Number.isFinite(x) && Math.abs(x) < 500);
const vueValide = (v) => !!v && [v.a, v.b, v.r].every(Number.isFinite) && v.r > 0 && nombres(v.c, 3);

/** Pure : la description se dessine et les résolutions tiennent debout ; sinon, pourquoi. */
export function coproValide(x) {
  const non = (error) => ({ ok: false, error });
  if (x?.scene) return sceneValide(x, non);
  const I = x?.immeuble;
  if (!I || typeof I !== 'object') return non('Immeuble absent');
  if (JSON.stringify(x).length > 400_000) return non('Description trop lourde');
  if (![I.y0, I.y1, I.profondeur, I.egout, I.faitage].every(Number.isFinite)) return non('Dimensions incomplètes');
  if (I.y1 - I.y0 < 2 || I.y1 - I.y0 > 120 || I.profondeur < 2 || I.profondeur > 120 || I.egout < 2 || I.egout > 120 || I.faitage < I.egout) return non('Dimensions hors bornes');
  if (!Number.isInteger(I.facade)) return non('Couleur de façade absente');
  if (!Array.isArray(I.fenetres) || I.fenetres.length > 400 || I.fenetres.some((f) => ![f?.y0, f?.y1, f?.z0, f?.z1].every(Number.isFinite) || f.y1 <= f.y0 || f.z1 <= f.z0)) return non('Une fenêtre est incomplète');
  if (!vueValide(I.vue)) return non('Vue de départ incomplète');
  if (I.maquettes && !/^\/uploads\/visites\/[a-z0-9-]+\/[a-z0-9-]+\/$/i.test(I.maquettes.dossier || '')) return non('Dossier des maquettes refusé');
  const zones = new Set();
  for (const z of I.zones || []) {
    if (!z?.id || zones.has(z.id) || !String(z.nom || '').trim()) return non(`Zone sans nom ou en double : ${z?.id || '?'}`);
    if (!Array.isArray(z.boites) || !z.boites.length || !z.boites.every((b) => nombres(b, 6)) || !vueValide(z.vue)) return non(`Zone incomplète : ${z.id}`);
    zones.add(z.id);
  }
  return assembleesValides(x, zones, non);
}

/** Pure : la page de la scène, ses fichiers et ses zones ; les assemblées comme pour une description. */
function sceneValide(x, non) {
  const S = x.scene;
  if (typeof S.html !== 'string' || !/^\s*<!doctype html>/i.test(S.html)) return non('La scène doit être une page HTML complète');
  if (S.html.length > 2_000_000) return non('Page de la scène trop lourde');
  if (!/\/scene-3d\/kit\.js/.test(S.html)) return non('La scène doit se monter avec le kit (/scene-3d/kit.js)');
  const fichiers = S.fichiers || {};
  if (typeof fichiers !== 'object' || Array.isArray(fichiers)) return non('Fichiers de la scène illisibles');
  let octets = S.html.length;
  for (const [nom, b64] of Object.entries(fichiers)) {
    if (!FICHIER_SCENE.test(nom) || typeof b64 !== 'string') return non(`Fichier refusé : ${nom}`);
    octets += Math.floor((b64.length * 3) / 4);
  }
  if (octets > SCENE_MAX_OCTETS) return non('Scène trop lourde (16 Mo au plus)');
  const zones = new Set();
  for (const z of S.zones || []) {
    if (!z?.id || !/^[a-z0-9_-]{1,40}$/i.test(z.id) || zones.has(z.id) || !String(z.nom || '').trim()) return non(`Zone sans nom ou en double : ${z?.id || '?'}`);
    zones.add(z.id);
  }
  return assembleesValides(x, zones, non);
}

function assembleesValides(x, zones, non) {
  const A = x.assemblees || [];
  // Sans quote-part lue, les résolutions restent montrées ; seul le coût pour le lot n'est pas calculé.
  const L = x.lot;
  if (L != null && !(L.total > 0 && (L.tantiemes == null || (L.tantiemes >= 0 && L.tantiemes <= L.total)))) return non('Tantièmes du lot incohérents');
  for (const a of A) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a?.date || '') || !Array.isArray(a.resolutions)) return non('Une assemblée est incomplète');
    for (const r of a.resolutions) {
      if (!r?.titre || !ISSUES.includes(r.issue)) return non(`Résolution incomplète : AG ${a.date}, n° ${r?.n ?? '?'}`);
      if (r.zone && !zones.has(r.zone)) return non(`Zone inconnue : ${r.zone}`);
      if (r.votes && ![r.votes.pour, r.votes.contre, r.votes.abstention].every((n) => Number.isFinite(n) && n >= 0)) return non(`Votes incomplets : AG ${a.date}, n° ${r.n}`);
    }
  }
  return { ok: true };
}

const CARTE_IMPORTS = '<script type="importmap">{"imports":{"three":"/scene-3d/three/build/three.module.js","three/addons/":"/scene-3d/three/examples/jsm/"}}</script>';

/** Range la page et ses fichiers dans un dossier neuf, au nom impossible à deviner ; l'ancien reste. */
function ecrireScene(id, S) {
  const dossier = `${String(id).replace(/[^a-z0-9-]/gi, '')}-${crypto.randomBytes(12).toString('hex')}`;
  const ici = path.join(DOSSIER_SCENES, dossier);
  fs.mkdirSync(ici, { recursive: true });
  // La carte des imports est la même pour toutes les scènes : ajoutée si la page ne l'a pas.
  let html = S.html;
  if (!/type=["']importmap["']/i.test(html)) html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}${CARTE_IMPORTS}`) : html.replace(/<html[^>]*>/i, (m) => `${m}<head>${CARTE_IMPORTS}</head>`);
  fs.writeFileSync(path.join(ici, 'index.html'), html);
  for (const [nom, b64] of Object.entries(S.fichiers || {})) fs.writeFileSync(path.join(ici, path.basename(nom)), Buffer.from(b64, 'base64'));
  return { url: `/scene-3d/s/${dossier}/index.html`, zones: (S.zones || []).map((z) => ({ id: z.id, nom: String(z.nom).trim() })) };
}

/** L'immeuble est posé dans l'onglet ; celui d'avant est gardé, et la personne qui a lancé est prévenue. */
export function poser(id, x) {
  const p = projet(id);
  if (!p) return introuvable;
  const verif = coproValide(x);
  if (!verif.ok) return verif;
  const le = new Date().toISOString();
  const demande = p.copro_3d?.demande || null;
  const attendait = demande?.statut === 'en_attente';
  const scene = x.scene ? ecrireScene(id, x.scene) : null;
  maj(id, (e) => {
    if (e.immeuble || e.scene) e.avant = garder(e);
    for (const c of CLES) delete e[c];
    Object.assign(e, { lot: x.lot || null, assemblees: x.assemblees || [], copropriete: x.copropriete || null, exemple: !!x.exemple, le });
    if (scene) e.scene = scene; else e.immeuble = x.immeuble;
    if (attendait) e.demande = { ...e.demande, statut: 'fait', fait_le: le };
  });
  if (attendait) {
    const s = (Date.parse(le) - Date.parse(demande.le)) / 1000;
    if (s > 0 && s < 12 * 3600) { try { Meta.set(CLE_DUREES, JSON.stringify([...lireDurees(), Math.round(s)].slice(-10))); } catch { /* sans mémoire */ } }
    notifier({
      pour: demande.par || null, titre: `C'est prêt : l'immeuble de ${p.titre || 'ce projet'} est dessiné`,
      texte: "Klock l'a fait d'après vos photos, dans l'onglet Copropriété du projet.",
      lien: `/ProjetDetail?id=${encodeURIComponent(id)}&onglet=copropriete`, action: 'Voir', cle: `copro-3d:${id}:${demande.le}`,
    });
  }
  return { ok: true, le };
}
