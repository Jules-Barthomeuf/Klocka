// Classement des documents d'un deal dans Google Drive.
//
// Deux destinations possibles :
//
//  - Un Drive partagé (recommandé en équipe) : les documents appartiennent à
//    l'organisation, pas à la personne qui a connecté son compte. Configuré par
//    GOOGLE_DRIVE_NOM (nom du Drive partagé, ex. « Klocka ») ou GOOGLE_DRIVE_ID,
//    et GOOGLE_DRIVE_DOSSIER pour le dossier d'accueil (défaut « Projets »).
//    Retrouver un Drive partagé créé par quelqu'un d'autre suppose la portée
//    drive complète : voir GOOGLE_DRIVE_COMPLET.
//
//  - Le Drive personnel du compte connecté, à défaut de configuration. Les
//    documents partent alors dans « Klocka Projets/<titre du deal> ».
//
// TOUT appel touchant un Drive partagé doit porter supportsAllDrives : sans ce
// paramètre l'API répond comme si le Drive partagé n'existait pas.
// Un échec Drive n'est jamais bloquant pour le reste du flux.

import fs from 'fs';
import path from 'path';
import { Records } from './db.js';
import { storedAccount, accessTokenFor } from './google-oauth.js';
import { SUPER_ADMINS } from './acces-pages.js';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true';
const DOSSIER_RACINE = 'Klocka Projets';

// Drive partagé visé, par nom ou par identifiant.
const DRIVE_PARTAGE_NOM = (process.env.GOOGLE_DRIVE_NOM || '').trim();
const DRIVE_PARTAGE_ID = (process.env.GOOGLE_DRIVE_ID || '').trim();
const DOSSIER_PROJETS = (process.env.GOOGLE_DRIVE_DOSSIER || 'Projets').trim();
export const drivePartageDemande = !!(DRIVE_PARTAGE_NOM || DRIVE_PARTAGE_ID);

function compteDrive(email) {
  const account = storedAccount(email);
  if (!account) throw new Error(`Compte Google non connecté : ${email}`);
  if (!account.peut_drive) {
    throw new Error(
      `Le compte ${account.email} n'a pas autorisé l'accès Drive. Reconnectez-le depuis le dashboard (GOOGLE_DRIVE doit être actif).`
    );
  }
  return account;
}

// Le compte qui voit le Drive partagé (16 oct. 2026, Jules : « il doit bien être connecté au drive Klocka »).
// Le compte de la personne qui parle d'abord : c'est son autorisation qui est engagée. S'il n'est pas membre
// du Drive partagé (sourcing@ ne l'était pas), le compte déclaré par GOOGLE_DRIVE_COMPTE, puis les comptes de
// Jules connectés qui le voient : le Drive de l'équipe n'est pas celui d'une personne. Le compte utilisé est
// toujours rendu, pour être dit. Retenu dix minutes. Personne ne le voit : l'erreur dit qui ajouter.
const GARDE_COMPTE_MS = 10 * 60 * 1000;
const comptesRetenus = new Map();
export const oublierComptesDrive = () => comptesRetenus.clear();

async function voitLeDrive(account) {
  try { return !!(await trouverDrivePartage(await accessTokenFor(account))); } catch { return false; }
}

export async function compteDriveEffectif(email) {
  const demande = compteDrive(email);
  if (!drivePartageDemande) return demande;
  const cle = String(email || '').toLowerCase();
  const garde = comptesRetenus.get(cle);
  if (garde && Date.now() - garde.le < GARDE_COMPTE_MS) return garde.compte;
  let choisi = null;
  if (await voitLeDrive(demande)) choisi = demande;
  else {
    const autres = [...new Set([process.env.GOOGLE_DRIVE_COMPTE, ...SUPER_ADMINS].map((x) => String(x || '').trim().toLowerCase()).filter((x) => x && x !== demande.email))];
    for (const e of autres) {
      const a = Records.filter('MailAccount', { email: e })[0];
      if (a?.peut_drive && (await voitLeDrive(a))) { choisi = a; break; }
    }
  }
  if (!choisi) {
    throw new Error(`Drive partagé « ${DRIVE_PARTAGE_NOM || DRIVE_PARTAGE_ID} » introuvable depuis ${demande.email}, et aucun compte de Jules connecté ne le voit. Ajoutez ${demande.email} comme membre du Drive (Drive, KLOCKA, Gérer les membres), ou connectez un compte qui en est membre.`);
  }
  comptesRetenus.set(cle, { le: Date.now(), compte: choisi });
  return choisi;
}

async function driveFetch(token, url, options = {}) {
  const resp = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data?.error?.message || `Drive a répondu ${resp.status}`);
  return data;
}

// Échappe les apostrophes pour la clause q de l'API Drive.
const q = (s) => String(s).replace(/'/g, "\\'");

/**
 * Retrouve le Drive partagé visé, par identifiant ou par nom.
 * @returns {{id, name} | null} null si aucun Drive partagé n'est configuré
 */
export async function trouverDrivePartage(token) {
  if (DRIVE_PARTAGE_ID) {
    const d = await driveFetch(token, `${DRIVE_API}/drives/${encodeURIComponent(DRIVE_PARTAGE_ID)}`);
    return { id: d.id, name: d.name };
  }
  if (!DRIVE_PARTAGE_NOM) return null;

  const liste = await driveFetch(
    token,
    `${DRIVE_API}/drives?q=${encodeURIComponent(`name='${q(DRIVE_PARTAGE_NOM)}'`)}&pageSize=10&fields=drives(id,name)`
  );
  const exact = (liste.drives || []).find(
    (d) => d.name.toLowerCase() === DRIVE_PARTAGE_NOM.toLowerCase()
  );
  if (!exact) {
    throw new Error(
      `Drive partagé « ${DRIVE_PARTAGE_NOM} » introuvable depuis ce compte. Vérifiez qu'il en est membre, ou renseignez GOOGLE_DRIVE_ID.`
    );
  }
  return { id: exact.id, name: exact.name };
}

/**
 * Retrouve ou crée un dossier par nom, dans un parent donné.
 * @param {string} [driveId] - identifiant du Drive partagé, s'il y en a un
 */
export async function assurerDossier(token, nom, parentId = null, driveId = null) {
  const clauses = [
    `name='${q(nom)}'`,
    "mimeType='application/vnd.google-apps.folder'",
    'trashed=false',
    ...(parentId ? [`'${q(parentId)}' in parents`] : []),
  ];
  // Dans un Drive partagé, la recherche doit être explicitement cadrée sur lui.
  const portee = driveId
    ? `&corpora=drive&driveId=${encodeURIComponent(driveId)}&includeItemsFromAllDrives=true&supportsAllDrives=true`
    : '';
  const trouve = await driveFetch(
    token,
    `${DRIVE_API}/files?q=${encodeURIComponent(clauses.join(' and '))}&fields=files(id,name,webViewLink)&pageSize=1${portee}`
  );
  if (trouve.files?.length) return trouve.files[0];

  return driveFetch(token, `${DRIVE_API}/files?fields=id,name,webViewLink&supportsAllDrives=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: nom,
      mimeType: 'application/vnd.google-apps.folder',
      // Racine d'un Drive partagé : son identifiant sert de parent.
      ...(parentId ? { parents: [parentId] } : driveId ? { parents: [driveId] } : {}),
    }),
  });
}

/**
 * Dossier d'accueil des projets : « <Drive partagé>/Projets » si un Drive
 * partagé est configuré, sinon « Klocka Projets » dans le Drive personnel.
 * @returns {{ dossier, driveId, chemin }}
 */
export async function assurerDossierProjets(token) {
  const partage = await trouverDrivePartage(token);
  if (partage) {
    const dossier = await dossierALaRacine(token, DOSSIER_PROJETS, partage.id);
    return { dossier, driveId: partage.id, chemin: `${partage.name}/${DOSSIER_PROJETS}` };
  }
  const dossier = await dossierALaRacine(token, DOSSIER_RACINE, null);
  return { dossier, driveId: null, chemin: DOSSIER_RACINE };
}

/**
 * Le dossier d'accueil, cherché à la racine du Drive (17 déc. 2026, Jules : la Data Room se rangeait dans « KLOCKA >
 * COMMUNICATION > Motion Design > projets ») : cherché sans parent, « PROJETS » trouvait n'importe quel dossier de ce nom,
 * Drive ne tenant pas compte des majuscules. À la racine d'abord ; sinon le seul dossier qui porte exactement ce nom ;
 * sinon il est créé à la racine.
 */
async function dossierALaRacine(token, nom, driveId) {
  const portee = driveId ? `&corpora=drive&driveId=${encodeURIComponent(driveId)}&includeItemsFromAllDrives=true&supportsAllDrives=true` : '';
  const chercher = (clauses) => driveFetch(token, `${DRIVE_API}/files?q=${encodeURIComponent(clauses.join(' and '))}&fields=files(id,name,webViewLink,parents)&pageSize=50${portee}`).then((r) => r.files || []);
  const base = [`name='${q(nom)}'`, "mimeType='application/vnd.google-apps.folder'", 'trashed=false'];
  const aLaRacine = await chercher([...base, `'${q(driveId || 'root')}' in parents`]);
  const exact = aLaRacine.find((f) => f.name === nom) || aLaRacine[0];
  if (exact) return exact;
  const ailleurs = (await chercher(base)).filter((f) => f.name === nom);
  if (ailleurs.length === 1) return ailleurs[0];
  return assurerDossier(token, nom, null, driveId);
}

/**
 * Un dossier de deal posé sous un autre « projets » que le dossier d'accueil (le rangement d'avant le 17 déc. 2026) :
 * déplacé dans le bon, son lien ne change pas. Rien d'autre ne bouge.
 */
async function remettreSousProjets(token, dossier, racine) {
  const parents = dossier?.parents || [];
  if (!parents.length || parents.includes(racine.id)) return dossier;
  let parent = null;
  try { parent = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(parents[0])}?fields=id,name&supportsAllDrives=true`); } catch { return dossier; }
  if (String(parent?.name || '').toLowerCase() !== String(racine.name || '').toLowerCase()) return dossier;
  try {
    await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(dossier.id)}?addParents=${encodeURIComponent(racine.id)}&removeParents=${encodeURIComponent(parents.join(','))}&supportsAllDrives=true&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    console.log(`[drive] dossier « ${dossier.name} » remis dans ${racine.name}`);
  } catch (e) { console.warn(`[drive] dossier « ${dossier.name} » pas déplacé : ${e?.message || e}`); }
  return dossier;
}

/**
 * Met un fichier ou un dossier à la corbeille.
 * Sert à annuler une création : la corbeille se récupère, la suppression non.
 * @param {string} compteEmail - le compte qui a créé le dossier
 */
export async function corbeille(compteEmail, fileId) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  return driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
}

/** Upload multipart d'un fichier binaire dans un dossier Drive. */
export async function uploaderFichier(token, { nom, buffer, mime, parentId }) {
  const boundary = `klocka${Date.now()}`;
  const meta = JSON.stringify({ name: nom, ...(parentId ? { parents: [parentId] } : {}) });
  const corps = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: ${mime || 'application/octet-stream'}\r\n\r\n`
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  return driveFetch(token, `${DRIVE_UPLOAD}&fields=id,name,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: corps,
  });
}

/** Dépose un fichier dans un dossier Drive déjà connu (son identifiant), sans le rechercher par nom. */
export async function deposerDansDossier(compteEmail, dossierId, { nom, buffer, mime }) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  return uploaderFichier(token, { nom, buffer, mime, parentId: dossierId });
}

/**
 * Crée « Klocka Projets/<titre> » et y téléverse les fichiers donnés.
 * @param {string} compteEmail
 * @param {string} titre - nom du sous-dossier (titre du deal)
 * @param {Array<{nom, chemin?, buffer?, mime?}>} fichiers - chemin local OU buffer
 * @param {string} uploadDir - racine des uploads locaux (sécurise les chemins)
 * @returns {{ folder_id, folder_url, envoyes: string[], erreurs: string[] }}
 */
export async function classerDansDrive(compteEmail, titre, fichiers, uploadDir) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);

  const { dossier: racine, driveId, chemin } = await assurerDossierProjets(token);
  const dossier = await assurerDossier(token, titre || 'Deal sans titre', racine.id, driveId);

  const envoyes = [];
  const erreurs = [];
  for (const f of fichiers) {
    try {
      let buffer = f.buffer;
      if (!buffer && f.chemin) {
        // Seuls les fichiers du répertoire d'uploads sont lisibles ici.
        const absolu = path.join(uploadDir, path.basename(f.chemin));
        buffer = fs.readFileSync(absolu);
      }
      if (!buffer) throw new Error('contenu introuvable');
      await uploaderFichier(token, { nom: f.nom, buffer, mime: f.mime, parentId: dossier.id });
      envoyes.push(f.nom);
    } catch (e) {
      erreurs.push(`${f.nom} : ${e?.message || e}`);
    }
  }

  return {
    folder_id: dossier.id,
    folder_url: dossier.webViewLink || `https://drive.google.com/drive/folders/${dossier.id}`,
    chemin: `${chemin}/${titre || 'Deal sans titre'}`,
    drive_partage: !!driveId,
    compte: account.email,
    envoyes,
    erreurs,
  };
}

/**
 * Téléverse un PPTX en le convertissant en Google Slides (modifiable en
 * ligne). Rangé dans « Klocka Projets/Présentations banque ».
 * @returns {{ id, slides_url }}
 */
export async function uploaderEnSlides(compteEmail, { nom, buffer }) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);

  const { dossier: racine, driveId } = await assurerDossierProjets(token);
  const dossier = await assurerDossier(token, 'Présentations banque', racine.id, driveId);

  const boundary = `klocka${Date.now()}`;
  // Le mimeType Google du meta déclenche la conversion PPTX → Slides.
  const meta = JSON.stringify({
    name: nom,
    mimeType: 'application/vnd.google-apps.presentation',
    parents: [dossier.id],
  });
  const corps = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: application/vnd.openxmlformats-officedocument.presentationml.presentation\r\n\r\n`
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);

  const fichier = await driveFetch(token, `${DRIVE_UPLOAD}&fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: corps,
  });

  return { id: fichier.id, slides_url: `https://docs.google.com/presentation/d/${fichier.id}/edit` };
}

/**
 * Téléverse un Word en le convertissant en Google Doc (modifiable en ligne,
 * à plusieurs). Rangé dans le dossier Drive donné, sinon dans
 * « Klocka Projets/Lettres d'intention ».
 * @returns {{ id, doc_url }}
 */
export async function uploaderEnDoc(compteEmail, { nom, buffer, parentId = null }) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);

  let parent = parentId;
  if (!parent) {
    // Le Drive partagé quand le compte y a accès ; sinon le Drive du compte
    // lui-même : une lettre qu'on peut ouvrir vaut mieux qu'une lettre bien
    // rangée nulle part.
    try {
      const { dossier: racine, driveId } = await assurerDossierProjets(token);
      parent = (await assurerDossier(token, "Lettres d'intention", racine.id, driveId)).id;
    } catch {
      parent = (await assurerDossier(token, "Lettres d'intention")).id;
    }
  }

  const boundary = `klocka${Date.now()}`;
  // Le mimeType Google du meta déclenche la conversion DOCX → Doc.
  const meta = JSON.stringify({ name: nom, mimeType: 'application/vnd.google-apps.document', parents: [parent] });
  const corps = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n`
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const fichier = await driveFetch(token, `${DRIVE_UPLOAD}&fields=id,name`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: corps,
  });
  return { id: fichier.id, doc_url: `https://docs.google.com/document/d/${fichier.id}/edit` };
}

/**
 * Les fichiers du Drive qu'on peut importer dans un dossier : ceux du dossier
 * du deal s'il existe, sinon les documents récents du compte. Les Google Docs
 * natifs sont exclus : seuls les fichiers binaires se rapatrient tels quels.
 * @param {string} compteEmail
 * @param {{ dossierId?: string, recherche?: string, limite?: number }} options
 */
export async function listerFichiers(compteEmail, { dossierId = null, recherche = '', limite = 50, propre = false } = {}) {
  // `propre` (4 nov. 2026, le « + » partout) : le compte de la personne seul, jamais un autre qui verrait le Drive partagé.
  const account = propre ? compteDrive(compteEmail) : await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const clauses = ["trashed = false", "not mimeType contains 'application/vnd.google-apps'"];
  if (dossierId) clauses.push(`'${q(dossierId)}' in parents`);
  if (recherche) clauses.push(`name contains '${q(recherche)}'`);
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink,parents)',
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(200, limite)),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    corpora: 'allDrives',
  });
  const data = await driveFetch(token, `${DRIVE_API}/files?${params}`);
  return (data.files || []).map((f) => ({
    id: f.id,
    nom: f.name,
    mime: f.mimeType,
    taille: Number(f.size) || 0,
    modifie_le: f.modifiedTime || null,
    url: f.webViewLink || null,
  }));
}

// --- L'import d'un dossier Drive dans la Data Room (1er déc. 2026, Jules : « on clique sur le Drive qu'on veut et hop
// ça met les docs ») : le compte de la personne seul, en lecture ; rien n'est écrit dans le Drive. Voir deal/import-drive.js.
const DOSSIER_MIME = 'application/vnd.google-apps.folder';

/** L'identifiant d'un dossier Drive dans un lien collé (« …/folders/<id> », « …?id=<id> ») ou l'identifiant lui-même. */
export function idDeDossier(texte) {
  const t = String(texte || '').trim();
  const m = t.match(/\/folders\/([\w-]{10,})/) || t.match(/[?&]id=([\w-]{10,})/);
  if (m) return m[1];
  return /^[\w-]{10,}$/.test(t) ? t : null;
}

/** Un dossier du Drive par son identifiant : { id, nom, url }, ou null s'il n'existe plus, est à la corbeille ou n'est pas un dossier. */
export async function lireDossier(compteEmail, dossierId) {
  if (!dossierId) return null;
  const token = await accessTokenFor(await compteDriveEffectif(compteEmail));
  try {
    const f = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(dossierId)}?fields=id,name,mimeType,webViewLink,trashed&supportsAllDrives=true`);
    if (f.trashed || f.mimeType !== DOSSIER_MIME) return null;
    return { id: f.id, nom: f.name, url: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}` };
  } catch {
    return null;
  }
}

/**
 * Les dossiers de « Klocka Projets » (le dossier d'accueil des projets : Projets du Drive partagé, sinon Klocka Projets),
 * par le compte qui le voit (1er déc. 2026 : un compte sans accès cherchait dans son propre Drive et tombait n'importe où).
 * @returns {{ racine: {id, url, chemin}, dossiers: Array<{id, nom, url}>, compte: string }}
 */
export async function dossiersDesProjets(compteEmail) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const { dossier: racine, driveId, chemin } = await assurerDossierProjets(token);
  const dossiers = [];
  let pageToken = null;
  do {
    const params = new URLSearchParams({
      q: `'${q(racine.id)}' in parents and mimeType = '${DOSSIER_MIME}' and trashed = false`,
      fields: 'nextPageToken,files(id,name,webViewLink)',
      pageSize: '500',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      ...(driveId ? { corpora: 'drive', driveId } : {}),
      ...(pageToken ? { pageToken } : {}),
    });
    const data = await driveFetch(token, `${DRIVE_API}/files?${params}`);
    for (const f of data.files || []) dossiers.push({ id: f.id, nom: f.name, url: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}` });
    pageToken = data.nextPageToken || null;
  } while (pageToken && dossiers.length < 5000);
  return { racine: { id: racine.id, url: racine.webViewLink || `https://drive.google.com/drive/folders/${racine.id}`, chemin }, dossiers, compte: account.email };
}

/** Crée (ou retrouve, au même nom) un dossier dans « Klocka Projets ». */
/** « Klocka Projets » seul, sans la liste de ses dossiers : où l'extension ouvre le Drive dès la demande (8 déc. 2026). */
export async function racineDesProjets(compteEmail) {
  const token = await accessTokenFor(await compteDriveEffectif(compteEmail));
  const { dossier } = await assurerDossierProjets(token);
  return { id: dossier.id, url: dossier.webViewLink || `https://drive.google.com/drive/folders/${dossier.id}` };
}

export async function creerDossierProjet(compteEmail, nom) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const { dossier: racine, driveId } = await assurerDossierProjets(token);
  const d = await assurerDossier(token, nom, racine.id, driveId);
  return { id: d.id, nom: d.name || nom, url: d.webViewLink || `https://drive.google.com/drive/folders/${d.id}` };
}

/** Les dossiers du Drive, les plus récemment modifiés d'abord, filtrés par nom. Les Drive partagés compris. */
export async function listerDossiers(compteEmail, { recherche = '', limite = 40 } = {}) {
  const token = await accessTokenFor(compteDrive(compteEmail));
  const clauses = ['trashed = false', `mimeType = '${DOSSIER_MIME}'`];
  if (recherche) clauses.push(`name contains '${q(recherche)}'`);
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,modifiedTime,webViewLink,driveId)',
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(100, limite)),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    corpora: 'allDrives',
  });
  const data = await driveFetch(token, `${DRIVE_API}/files?${params}`);
  return (data.files || []).map((f) => ({ id: f.id, nom: f.name, modifie_le: f.modifiedTime || null, url: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}` }));
}

/**
 * Tout ce que contient un dossier, sous-dossiers compris (cinq niveaux, 300 fichiers au plus) : chaque fichier avec le
 * chemin du sous-dossier où il est. Les dossiers ne comptent pas comme des fichiers.
 * @returns {{ dossier: {id, nom, url}, fichiers: Array<{drive_id, nom, mime, taille, chemin}>, sous_dossiers: number, tronque: boolean }}
 */
export async function contenuDossier(compteEmail, dossierId, { maxFichiers = 300, profondeur = 5 } = {}) {
  const token = await accessTokenFor(compteDrive(compteEmail));
  const racine = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(dossierId)}?fields=id,name,mimeType,webViewLink,trashed&supportsAllDrives=true`);
  if (racine.mimeType !== DOSSIER_MIME) throw new Error(`« ${racine.name} » n'est pas un dossier.`);
  const fichiers = [];
  let sousDossiers = 0;
  let tronque = false;
  const file = [{ id: racine.id, chemin: '', niveau: 0 }];
  while (file.length && !tronque) {
    const d = file.shift();
    let pageToken = null;
    do {
      const params = new URLSearchParams({
        q: `'${q(d.id)}' in parents and trashed = false`,
        fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink)',
        orderBy: 'folder,name',
        pageSize: '200',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
        ...(pageToken ? { pageToken } : {}),
      });
      const data = await driveFetch(token, `${DRIVE_API}/files?${params}`);
      for (const f of data.files || []) {
        if (f.mimeType === DOSSIER_MIME) {
          sousDossiers += 1;
          if (d.niveau + 1 <= profondeur) file.push({ id: f.id, chemin: d.chemin ? `${d.chemin}/${f.name}` : f.name, niveau: d.niveau + 1 });
          continue;
        }
        if (fichiers.length >= maxFichiers) { tronque = true; break; }
        fichiers.push({ drive_id: f.id, nom: f.name, mime: f.mimeType, taille: Number(f.size) || 0, chemin: d.chemin, cree_le: f.createdTime || null, modifie_le: f.modifiedTime || null, url: f.webViewLink || null });
      }
      pageToken = tronque ? null : data.nextPageToken || null;
    } while (pageToken);
  }
  return { dossier: { id: racine.id, nom: racine.name, url: racine.webViewLink || `https://drive.google.com/drive/folders/${racine.id}` }, fichiers, sous_dossiers: sousDossiers, tronque };
}

/**
 * Une page des PDF et des Word du Drive partagé (8 nov. 2026, la lecture du Drive par la Mémoire), du plus ancien au
 * plus récent : l'ordre ne bouge pas pendant une lecture qui dure.
 */
export async function pageDuDrive(compteEmail, { pageToken = null, taille = 100 } = {}) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const partage = await trouverDrivePartage(token);
  const params = new URLSearchParams({
    q: "trashed = false and (mimeType = 'application/pdf' or mimeType = 'application/msword' or mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')",
    fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink)',
    orderBy: 'createdTime',
    pageSize: String(Math.min(1000, taille)),
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
    ...(partage ? { corpora: 'drive', driveId: partage.id } : { corpora: 'allDrives' }),
    ...(pageToken ? { pageToken } : {}),
  });
  const data = await driveFetch(token, `${DRIVE_API}/files?${params}`);
  return {
    compte: account.email,
    suivant: data.nextPageToken || null,
    fichiers: (data.files || []).map((f) => ({ id: f.id, nom: f.name, mime: f.mimeType, taille: Number(f.size) || 0, cree_le: f.createdTime || f.modifiedTime || null, url: f.webViewLink || null })),
  };
}

/**
 * Rapatrie un fichier du Drive : son contenu et son nom. Un Google Doc, Sheet
 * ou Slides n'a pas de contenu binaire : il sort en PDF, comme on l'enverrait
 * à la main.
 */
export async function telechargerFichier(compteEmail, fileId, { propre = false } = {}) {
  const account = propre ? compteDrive(compteEmail) : await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const meta = await driveFetch(
    token,
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size&supportsAllDrives=true`
  );
  if (String(meta.mimeType || '').startsWith('application/vnd.google-apps')) {
    const exp = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(fileId)}/export?mimeType=application%2Fpdf&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!exp.ok) throw new Error(`Drive a refusé l'export PDF de « ${meta.name} » (${exp.status})`);
    return { nom: `${meta.name}.pdf`, mime: 'application/pdf', buffer: Buffer.from(await exp.arrayBuffer()) };
  }
  const resp = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!resp.ok) throw new Error(`Drive a répondu ${resp.status} au téléchargement de « ${meta.name} »`);
  const buffer = Buffer.from(await resp.arrayBuffer());
  return { nom: meta.name, mime: meta.mimeType, buffer };
}

/**
 * Le rangement d'une Data Room (29 oct. 2026, Jules : « créer le Google Drive avec les bons noms ») : le dossier
 * du deal (connu, ou créé à son nom dans Projets), un sous-dossier par famille de pièces, chaque pièce sous son nom
 * validé, et le Google Doc « Contexte du dossier » remplacé par sa version du jour. Une pièce dont le nom est déjà
 * dans son sous-dossier ne repart pas en double.
 * @param {string} compteEmail
 * @param {{ titre: string, dossierId?: string|null, groupes: Array<{ sousDossier: string, fichiers: Array<{ id, nom, buffer, mime }> }>, contexte?: string|null }} options
 * @returns {{ folder_id, folder_url, compte, liens: Record<string, { drive_file_id, drive_url, deja?: boolean }>, erreurs: string[] }}
 */
// `surFichier({ id, deja, erreur })` : chaque pièce dès qu'elle est posée, pour qui regarde le rangement se faire (8 déc. 2026).
export async function rangerDataRoom(compteEmail, { titre, dossierId = null, groupes = [], contexte = null, surFichier = null }) {
  const account = await compteDriveEffectif(compteEmail);
  const token = await accessTokenFor(account);
  const { dossier: racine, driveId } = await assurerDossierProjets(token);
  let dossier = null;
  if (dossierId) {
    try { dossier = await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(dossierId)}?fields=id,name,webViewLink,trashed,parents&supportsAllDrives=true`); } catch { dossier = null; }
    if (dossier?.trashed) dossier = null;
    if (dossier) dossier = await remettreSousProjets(token, dossier, racine);
  }
  if (!dossier) dossier = await assurerDossier(token, titre || 'Deal sans titre', racine.id, driveId);
  const portee = driveId ? `&corpora=drive&driveId=${encodeURIComponent(driveId)}&includeItemsFromAllDrives=true&supportsAllDrives=true` : '';
  const nomsDans = async (parentId) => {
    const r = await driveFetch(token, `${DRIVE_API}/files?q=${encodeURIComponent(`'${q(parentId)}' in parents and trashed=false`)}&fields=files(id,name,webViewLink)&pageSize=200${portee}`);
    return new Map((r.files || []).map((f) => [String(f.name).toLowerCase(), f]));
  };
  const liens = {};
  const erreurs = [];
  // Les sous-dossiers en même temps (1er déc. 2026 : un par un, le dépôt d'une data room prenait vingt-cinq secondes).
  await Promise.all(groupes.filter((g) => g.fichiers.length).map(async (g) => {
    let sous;
    try { sous = await assurerDossier(token, g.sousDossier, dossier.id, driveId); } catch (e) { erreurs.push(`${g.sousDossier} : ${e?.message || e}`); return; }
    const presents = await nomsDans(sous.id).catch(() => new Map());
    // Six envois à la fois (1er déc. 2026) : une data room de trente pièces ne part plus une à une.
    let k = 0;
    const envoyer = async () => {
      while (k < g.fichiers.length) {
        const f = g.fichiers[k++];
        try {
          const deja = presents.get(String(f.nom).toLowerCase());
          if (deja) { liens[f.id] = { drive_file_id: deja.id, drive_url: deja.webViewLink || null, deja: true }; surFichier?.({ id: f.id, deja: true }); continue; }
          const u = await uploaderFichier(token, { nom: f.nom, buffer: f.buffer, mime: f.mime, parentId: sous.id });
          liens[f.id] = { drive_file_id: u.id, drive_url: u.webViewLink || null };
          surFichier?.({ id: f.id });
        } catch (e) {
          erreurs.push(`${f.nom} : ${e?.message || e}`);
          surFichier?.({ id: f.id, erreur: true });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, g.fichiers.length) }, envoyer));
  }));
  if (contexte) {
    try {
      const NOM = 'Contexte du dossier';
      const ancien = (await nomsDans(dossier.id)).get(NOM.toLowerCase());
      if (ancien) await driveFetch(token, `${DRIVE_API}/files/${encodeURIComponent(ancien.id)}?supportsAllDrives=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
      const boundary = `klocka${Date.now()}`;
      const meta = JSON.stringify({ name: NOM, mimeType: 'application/vnd.google-apps.document', parents: [dossier.id] });
      const corps = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n`),
        Buffer.from(contexte, 'utf8'),
        Buffer.from(`\r\n--${boundary}--`),
      ]);
      await driveFetch(token, `${DRIVE_UPLOAD}&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: corps });
    } catch (e) {
      erreurs.push(`Contexte du dossier : ${e?.message || e}`);
    }
  }
  return { folder_id: dossier.id, folder_url: dossier.webViewLink || `https://drive.google.com/drive/folders/${dossier.id}`, compte: account.email, liens, erreurs };
}
