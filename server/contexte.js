// Le noyau partagé par toutes les familles de routes.
//
// index.js faisait près de trois mille lignes et cent soixante-quatorze routes.
// Les familles de routes vivent désormais dans server/routes/, et elles ont
// toutes besoin des mêmes quelques outils : qui parle, comment répondre,
// comment rattraper une erreur, où se déposent les fichiers. Les voici, une
// fois, pour que chaque module les importe au lieu de recevoir un sac de
// dépendances en paramètre.

import crypto from 'crypto';
import { estPanneIA, estSansCredit, messagePourLaPersonne } from './credit-ia.js';
import multer from 'multer';
import { CHEMIN_UPLOADS, Records } from './db.js';
import { ADMIN_EMAIL } from './seed.js';
import { sessionEmail } from './sessions.js';
import { compteEnPresentation, projetPresente } from './mode-presentation.js';
import { listAccounts } from './email.js';

// Les fichiers déposés suivent la base : sur un disque persistant quand
// KLOCKA_DATA_DIR le désigne, sinon à côté du code. Un document versé à un
// dossier ne doit pas survivre moins longtemps que le dossier lui-même.
export const UPLOAD_DIR = CHEMIN_UPLOADS;

export const PORT = process.env.PORT || 3001;

// APP_URL en https = déploiement : cookies Secure (sessions.js), CORS fermé,
// pas de données de démonstration. Derrière un proxy (Render, etc.), les
// en-têtes x-forwarded-* font foi.
// Chez Render, l'adresse publique est donnée au serveur (RENDER_EXTERNAL_URL) :
// elle sert quand APP_URL n'a pas été posée, pour que les liens que Klocka
// écrit (chat, mails) ne pointent pas sur localhost.
// L'adresse de l'application dans les mails et les liens (14 oct. 2026, Jules) : https://app.klocka.immo, jamais
// l'adresse technique de Render (klocka-unus….onrender.com). URL_PUBLIQUE la change si le domaine change.
export const URL_CANONIQUE = (process.env.URL_PUBLIQUE || 'https://app.klocka.immo').replace(/\/$/, '');
const urlBrute = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const estRender = (u) => /\.onrender\.com(:\d+)?$/i.test(String(u || '').replace(/^https?:\/\//, '').split('/')[0]);
export const APP_URL_PROD = estRender(urlBrute) ? URL_CANONIQUE : urlBrute;
export const EN_PRODUCTION = APP_URL_PROD.startsWith('https://');

// L'authentification est toujours exigée. AUTH_DESACTIVEE=true rétablit
// l'ancien comportement, uniquement pour du développement local — jamais sur
// un serveur accessible, et index.js refuse de démarrer si on essaie.
export const AUTH_DESACTIVEE = /^(1|true|oui|yes)$/i.test(process.env.AUTH_DESACTIVEE || '');

/**
 * L'utilisateur de la requête, résolu par le cookie de session. L'onglet d'un admin en mode présentation est celui d'un
 * client (mode-presentation.js) ; `compteReel` dit qui présente.
 */
export function currentUser(req) {
  return compteEnPresentation(compteReel(req), projetPresente(req));
}

export function compteReel(req) {
  if (AUTH_DESACTIVEE) {
    return Records.filter('User', { email: ADMIN_EMAIL })[0] || Records.list('User')[0] || null;
  }
  const email = req ? sessionEmail(req) : null;
  if (!email) return null;
  return Records.findBy('User', 'email', email) || null;
}

/** L'empreinte du mot de passe ne doit jamais quitter le serveur. */
export function sansSecret(user) {
  if (!user || typeof user !== 'object') return user;
  const { mot_de_passe, ...reste } = user;
  return { ...reste, mot_de_passe_defini: !!mot_de_passe };
}

// Champs qu'un utilisateur ne peut pas se donner à lui-même.
const CHAMPS_PROTEGES = [
  'role', 'mot_de_passe', 'mot_de_passe_defini', 'email', 'id', 'invitation_jeton',
  'invitation_expire_le', 'acces', 'inscrit_le', 'inscription_via', 'promu_client_le', 'promu_par',
  // La famille : qui voit le dossier de qui. Posé par l'équipe seule, sinon
  // un client verrait le dossier de n'importe quelle adresse.
  'est_compte_shadow', 'compte_maitre_email', 'comptes_lies',
  // Les pages qu'un admin peut ouvrir : Jules seul les pose (acces-pages.js).
  'pages_bloquees', 'pages_ouvertes', 'acces_modifies_le', 'acces_modifies_par',
  // Les pages du CRM que chacun voit (server/crm/ecran.js) : Jules seul les pose.
  'crm_pages_cachees',
];

export function retirerChampsProteges(patch) {
  const copie = { ...(patch || {}) };
  for (const c of CHAMPS_PROTEGES) delete copie[c];
  return copie;
}

export const normEmail = (e) => String(e || '').trim().toLowerCase();

/**
 * L'adresse publique de l'application, telle que le navigateur la voit : c'est
 * elle qui figure dans les liens envoyés. APP_URL seul casserait sur Codespaces.
 */
export function urlPublique(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  // Une requête arrivée par l'adresse de Render : les liens envoyés portent quand même app.klocka.immo.
  if (estRender(host)) return URL_CANONIQUE;
  return host ? `${proto}://${host}` : APP_URL_PROD || 'http://localhost:3001';
}

export const ok = (res, data) => res.json(data);

/** Une route asynchrone qui échoue répond 500 au lieu de laisser pendre la requête. */
export const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    console.error(e);
    // Plus de crédit chez Anthropic : une phrase, pas le JSON de l'API (16 oct. 2026, Jules).
    // Les autres pannes de l'IA (clé refusée, surcharge) : 503 et une phrase (1er déc. 2026).
    res.status(estSansCredit(e) ? 402 : estPanneIA(e) ? 503 : 500).json({ error: messagePourLaPersonne(e) });
  }
};

// Les dépôts sont bornés : sans limite, une seule requête peut remplir le disque
// de l'hébergeur — et avec lui la base, qui vit sur le même volume.
// 50 Mo couvre largement un bail scanné ; 20 fichiers, un dossier complet.
const TAILLE_MAX_FICHIER = 50 * 1024 * 1024;

export const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      // Une part d'aléa dans le nom : l'horodatage seul se devine, et tout
      // fichier déposé est servi à toute personne connectée qui a l'adresse.
      cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safe}`);
    },
  }),
  limits: { fileSize: TAILLE_MAX_FICHIER, files: 20 },
});

// L'audio d'un appel (26 nov. 2026, Jules : « trop de fichiers, 20 au maximum », l'appel n'a pas été lu) : un appel part
// en morceaux de 6 s au plus, ceux que la transcription en direct n'a pas lus arrivent en audio au raccrochage. La
// limite commune de 20 fichiers (un peu plus de 2 minutes) passait devant celle de la route : 400 morceaux, 40 minutes.
export const MORCEAUX_AUDIO_MAX = 400;
export const uploadAudio = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`),
  }),
  limits: { fileSize: TAILLE_MAX_FICHIER, files: MORCEAUX_AUDIO_MAX },
});

// La vidéo filmée d'un dossier (29 oct. 2026, Jules) : un seul fichier, une vidéo, 500 Mo au plus (quelques minutes
// filmées au téléphone). Elle remplace la précédente : le disque n'en garde qu'une par dossier.
export const TAILLE_MAX_VIDEO = 500 * 1024 * 1024;
export const uploadVideo = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`),
  }),
  limits: { fileSize: TAILLE_MAX_VIDEO, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^video\//.test(file.mimetype) || /\.(mp4|mov|m4v|webm)$/i.test(file.originalname)),
});

/**
 * Un utilisateur ne relève que les boîtes qu'il a lui-même connectées.
 * Partagé par les routes de la boîte de réception, des dossiers et de
 * l'assistant.
 */
export function compteAutorise(req, compte) {
  const user = currentUser(req);
  return listAccounts(user?.email).some((a) => a.id === String(compte || '').toLowerCase());
}
