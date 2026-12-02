// Importer un dossier Drive dans la Data Room (1er déc. 2026, Jules : « on doit actuellement mettre un à un les
// documents ; on fait import depuis un dossier Drive, ça nous propose de mettre chaque fichier dans une certaine case,
// on valide et ça les rentre avec les bons noms. On doit pouvoir regarder rapidement chaque document et enlever ceux
// qu'on ne veut pas. On doit voir le nombre de fichiers du Drive d'origine et le nombre qu'on importe »).
//
// Trois temps :
//   1. lancerImport : le dossier choisi est parcouru (sous-dossiers compris) avec le compte Google de la personne, en
//      lecture seule. Chaque fichier est rapatrié sur le serveur, puis une case et un nom sont proposés en lisant ses
//      deux premières pages (une photo va aux Images sans lecture). Le travail tourne en fond, l'écran suit
//      l'avancement par lireImport.
//   2. L'analyste regarde chaque pièce, change la case ou le nom, décoche ce qu'il ne veut pas.
//   3. validerImport : les pièces cochées entrent dans la Data Room sous leur nom, dans leur case ; les autres fichiers
//      rapatriés sont effacés. Rien n'est lu par la grille : l'analyse se lance comme après un dépôt à la main.
//
// Le Drive d'origine n'est jamais modifié. L'état vit sur le dossier (Deal.import_drive) le temps de l'import.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Records } from '../db.js';
import { lireDepots, rangerPiece, suggestion, pagesDuTexte, typeExiste } from './analyse-pieces.js';
import { assemblerNom } from './data-room.js';

const dealDe = (dealId) => Records.findBy('Deal', 'deal_id', dealId) || null;
const TAILLE_MAX = 50 * 1024 * 1024;
// Au-delà, l'import est figé : l'écran propose de recommencer.
const SILENCE_MAX_MS = 5 * 60 * 1000;
// Les fichiers Google qui sortent en PDF ; les autres (formulaires, raccourcis, cartes…) ne s'importent pas.
const GOOGLE_EXPORTABLES = new Set([
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.drawing',
]);
const estImage = (mime, nom) => /^image\//i.test(mime || '') || /\.(png|jpe?g|webp|heic|gif)$/i.test(nom || '');
const extension = (nom) => (String(nom || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '').toLowerCase();

/**
 * Les comptes Google qui peuvent lire le Drive, du meilleur au moins bon (2 déc. 2026, Jules : « Importer depuis Google
 * Drive ne marche pas ») : d'abord ceux qui ont l'accès Drive complet (celui de la personne, puis ceux de l'équipe), qui
 * voient les dossiers et leur contenu ; en dernier ceux qui n'ont que l'accès limité aux fichiers choisis. Un compte
 * connecté avant l'accès complet passait en premier et ne voyait rien. `propre` : le compte de la personne, en tête de
 * son rang (celui du sélecteur de Google).
 */
export async function comptesPourImport(user, { propre = null } = {}) {
  const { comptesEquipe } = await import('../google-oauth.js');
  const moi = String(user?.email || '').toLowerCase();
  const tous = comptesEquipe().filter((a) => a.peut_drive && a.refresh_token !== null);
  const sien = (a) => String(a.owner_email || a.email || '').toLowerCase() === moi || String(a.email || '').toLowerCase() === moi;
  const rang = (a) => (a.peut_drive_partage ? 0 : 2) + (sien(a) || String(a.email).toLowerCase() === String(propre || '').toLowerCase() ? 0 : 1);
  const emails = tous.sort((a, b) => rang(a) - rang(b)).map((a) => String(a.email).toLowerCase());
  if (propre && !emails.includes(String(propre).toLowerCase())) emails.push(String(propre).toLowerCase());
  return [...new Set(emails)];
}
async function compteImport(user) {
  return (await comptesPourImport(user))[0] || null;
}

/** Les cases où une pièce peut aller : celles de la Data Room du dossier, puis « Sans type ». */
export function casesDe(dealId) {
  const d = lireDepots(dealId);
  if (!d) return [];
  return [...d.emplacements.filter((e) => e.id !== 'autre').map((e) => ({ id: e.id, titre: e.titre })), { id: 'autre', titre: 'Sans type' }];
}

const consigne = ({ nom, chemin, cases }) => [
  `Un dossier Google Drive d'un dossier d'investissement en murs commerciaux est importé dans la Data Room de Klocka. Voici le début d'un de ses fichiers : « ${nom} »${chemin ? `, rangé dans le sous-dossier « ${chemin} »` : ''}.`,
  `Choisis la case où il va, parmi : ${cases.map((c) => `${c.id} (${c.titre})`).join(', ')}.`,
  `« fiche » est la fiche commerciale, la plaquette ou l'annonce qui présente le bien ; « autre » quand aucune case ne convient.`,
  `Puis de quoi le nommer proprement :`,
  `- "intitule" : ce qu'est le document, court, avec les mots du métier (« Bail commercial », « Avenant n°2 au bail », « Quittance de loyer », « PV d'AG », « État descriptif de division », « Diagnostic amiante », « DPE », « Avis de taxe foncière », « Kbis »…) ;`,
  `- "precision" : ce qui le distingue des autres pièces du dossier, cinq mots au plus (le locataire d'un bail ou d'une quittance, le type d'un diagnostic) ; jamais le syndic, la ville ni l'adresse complète ; chaîne vide si rien d'utile ;`,
  `- "date" : la date qui le situe, JJ.MM.AAAA (signature d'un bail, assemblée d'un PV, rapport d'un diagnostic), « mois AAAA » pour une quittance, « AAAA » pour un avis d'impôt ; chaîne vide si le document n'en dit pas.`,
  `N'invente rien : ce que le document ne dit pas reste vide.`,
].join('\n');

const SCHEMA = (cases) => ({
  type: 'object',
  properties: { type: { type: 'string', enum: cases.map((c) => c.id) }, intitule: { type: 'string' }, precision: { type: 'string' }, date: { type: 'string' } },
  required: ['type', 'intitule', 'precision', 'date'],
});

/** La proposition par défaut : une photo va aux Images sans lecture ; un PDF texte se lit sur deux pages ; le reste par le modèle. */
export async function classerParDefaut({ buffer, mime, nom, chemin, cases }) {
  if (estImage(mime, nom)) return cases.some((c) => c.id === 'photos') ? { type: 'photos' } : null;
  const prompt = consigne({ nom, chemin, cases });
  if (mime === 'application/pdf') {
    const { coucheTexteDuPdf } = await import('./ingest.js');
    const couche = await coucheTexteDuPdf(buffer).catch(() => null);
    if (couche) {
      const debut = pagesDuTexte(couche.texte).slice(0, 2).join('\n').slice(0, 8000);
      const { invokeLLM } = await import('../llm.js');
      return invokeLLM({ prompt: `Début du document :\n${debut}\n\n${prompt}`, response_json_schema: SCHEMA(cases), effort: 'low' });
    }
  }
  if (!/pdf|word|officedocument|text\/|rtf|opendocument/i.test(mime || '')) return null;
  const { generateFromDocument } = await import('../llm.js');
  const brut = String(await generateFromDocument({ buffer, mimetype: mime, nom, prompt: `${prompt}\nRéponds UNIQUEMENT en JSON : {"type": "...", "intitule": "...", "precision": "...", "date": "..."}` }) || '');
  return JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1));
}

// --- L'état ------------------------------------------------------------------------------------------
function majImport(dealId, jeton, fn) {
  const brut = dealDe(dealId);
  const etat = brut?.import_drive;
  if (!etat || (jeton && etat.jeton !== jeton)) return null;
  const copie = structuredClone(etat);
  if (fn(copie) === false) return null;
  copie.maj_le = new Date().toISOString();
  Records.update('Deal', brut.id, { import_drive: copie });
  return copie;
}

function effacer(uploadDir, url) {
  if (!uploadDir || !String(url || '').startsWith('/uploads/')) return;
  try { fs.unlinkSync(path.join(uploadDir, path.basename(url))); } catch { /* déjà parti */ }
}

/** L'import en cours, pour l'écran : les fichiers, l'avancement, les cases possibles. Null s'il n'y en a pas. */
export function lireImport(dealId) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const etat = brut.import_drive || null;
  if (!etat) return { import: null };
  const fige = etat.statut === 'lecture' && Date.now() - new Date(etat.maj_le || etat.le).getTime() > SILENCE_MAX_MS;
  const { jeton: _j, ...vue } = etat;
  const f = vue.fichiers || [];
  return {
    import: {
      ...vue,
      statut: fige ? 'interrompu' : vue.statut,
      lus: f.filter((x) => x.etat !== 'attente').length,
      prets: f.filter((x) => x.etat === 'pret').length,
    },
    cases: casesDe(dealId),
  };
}

/** Le compte qui lit le Drive pour cette personne (rendu pour être dit), ou null. */
export const compteDuDrive = (user) => compteImport(user);

/**
 * Ce que l'import lit : un dossier (son identifiant), ou ce qu'on a choisi dans Google Drive (1er déc. 2026, Jules :
 * « ça ouvre le Drive direct ») : des fichiers et des dossiers, chaque dossier lu en entier, rangé sous son nom.
 */
const MIME_DOSSIER = 'application/vnd.google-apps.folder';
async function contenuDeLaSource(G, compte, source) {
  if (typeof source === 'string') return G.contenuDossier(compte, source);
  const choix = (source?.selection || []).filter((x) => x?.drive_id).slice(0, 300);
  const dossiers = choix.filter((x) => x.mime === MIME_DOSSIER);
  const fichiers = choix.filter((x) => x.mime !== MIME_DOSSIER).map((x) => ({ drive_id: String(x.drive_id), nom: String(x.nom || 'Sans nom').slice(0, 300), mime: String(x.mime || ''), taille: Number(x.taille) || 0, chemin: '' }));
  let sousDossiers = 0;
  let tronque = false;
  for (const d of dossiers) {
    const c = await G.contenuDossier(compte, String(d.drive_id));
    const nom = c.dossier?.nom || d.nom || 'Dossier';
    for (const f of c.fichiers) fichiers.push({ ...f, chemin: [nom, f.chemin].filter(Boolean).join(' / ') });
    sousDossiers += 1 + (Number(c.sous_dossiers) || 0);
    tronque = tronque || !!c.tronque;
  }
  // Un seul dossier choisi : c'est lui la source ; sinon, le choix.
  const seul = dossiers.length === 1 && !choix.some((x) => x.mime !== MIME_DOSSIER);
  const dossier = seul
    ? { id: String(dossiers[0].drive_id), nom: dossiers[0].nom || null, url: `https://drive.google.com/drive/folders/${dossiers[0].drive_id}` }
    : { id: null, nom: `${choix.length} élément${choix.length > 1 ? 's' : ''} choisi${choix.length > 1 ? 's' : ''} dans Google Drive`, url: null };
  // Les fichiers d'un seul dossier gardent leur chemin à partir de lui, comme un dossier collé.
  if (seul) for (const f of fichiers) f.chemin = f.chemin.split(' / ').slice(1).join(' / ');
  return { dossier, fichiers, sous_dossiers: seul ? Math.max(0, sousDossiers - 1) : sousDossiers, tronque };
}

/**
 * L'inventaire d'un dossier Drive, sans rien télécharger : chaque fichier (sous-dossiers compris), avec ce qui ne
 * s'importera pas et pourquoi (fichier Google non exportable, plus de 50 Mo, déjà dans la Data Room).
 */
async function inventaire(G, compte, source, dealId) {
  const contenu = await contenuDeLaSource(G, compte, source);
  const deja = dealDe(dealId)?.documents_espace || [];
  const dejaLa = (f) => deja.some((d) => d.drive_source_id === f.drive_id || (f.taille > 0 && d.taille === f.taille && String(d.nom_origine || d.nom).toLowerCase() === String(f.nom).toLowerCase()));
  const fichiers = contenu.fichiers.map((f, i) => {
    const base = { id: `f${i + 1}`, drive_id: f.drive_id, nom_origine: f.nom, chemin: f.chemin || '', mime: f.mime, taille: f.taille, url: null, type: null, nom: f.nom, etat: 'attente', raison: null };
    if (String(f.mime).startsWith('application/vnd.google-apps') && !GOOGLE_EXPORTABLES.has(f.mime)) return { ...base, etat: 'ecarte', raison: 'Fichier Google qui ne se télécharge pas (formulaire, raccourci, carte…)' };
    if (f.taille > TAILLE_MAX) return { ...base, etat: 'ecarte', raison: 'Plus de 50 Mo' };
    if (dejaLa(f)) return { ...base, etat: 'deja', raison: 'Déjà dans la Data Room' };
    return base;
  });
  return { dossier: contenu.dossier, fichiers, sous_dossiers: contenu.sous_dossiers, tronque: !!contenu.tronque };
}

/** Ce que contient un dossier Drive, pour cocher les fichiers à importer (1er déc. 2026, Jules : « ou tout le dossier »). */
export async function contenuPourImport(dealId, ref, { user = null, compte = null, drive = null } = {}) {
  if (!dealDe(dealId)) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  const G = drive || (await import('../google-drive.js'));
  const dossierId = G.idDeDossier(ref);
  if (!dossierId) return { ok: false, error: "Collez le lien d'un dossier Google Drive, ou choisissez-en un dans la liste." };
  const qui = compte || (await compteImport(user));
  if (!qui) return { ok: false, error: SANS_COMPTE };
  const inv = await inventaire(G, qui, dossierId, dealId);
  return { ok: true, compte: qui, ...inv, fichiers: inv.fichiers.map(({ id, drive_id, nom_origine, chemin, mime, taille, etat, raison }) => ({ id, drive_id, nom: nom_origine, chemin, mime, taille, importable: etat === 'attente', raison })) };
}

const SANS_COMPTE = "Aucun compte Google de l'équipe n'a l'accès Drive. Connectez-en un depuis le dashboard, en accordant l'accès Drive.";

/**
 * Lance l'import d'un dossier Drive (son lien ou son identifiant) : tout le dossier, ou les seuls fichiers `choisis`
 * (identifiants Drive), ou `selection` : ce qu'on a choisi dans le sélecteur de Google ([{ drive_id, nom, mime, taille }],
 * dossiers compris). Rend aussitôt ; `travail` est la promesse du rapatriement et des propositions (les tests
 * l'attendent, la route non). Les fichiers non choisis restent comptés : le total est celui du Drive.
 * @param {{ uploadDir: string, user?: object, compte?: string, choisis?: string[]|null, drive?: object, classer?: Function }} options
 */
export async function lancerImport(dealId, ref, { uploadDir, user = null, compte = null, choisis = null, selection = null, type = null, drive = null, classer = classerParDefaut } = {}) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  const G = drive || (await import('../google-drive.js'));
  const choixDrive = Array.isArray(selection) && selection.some((x) => x?.drive_id) ? selection : null;
  const dossierId = choixDrive ? null : G.idDeDossier(ref);
  if (!dossierId && !choixDrive) return { ok: false, error: "Collez le lien d'un dossier Google Drive, ou choisissez-en un dans la liste." };
  const comptes = drive ? [compte || 'test@klocka.test'] : await comptesPourImport(user, { propre: compte });
  const qui = comptes[0] || null;
  if (!qui) return { ok: false, error: SANS_COMPTE };
  // Un import laissé en plan : ses fichiers rapatriés partent avant le nouveau.
  if (brut.import_drive) annulerImport(dealId, { uploadDir });
  const jeton = crypto.randomUUID();
  const le = new Date().toISOString();
  Records.update('Deal', dealDe(dealId).id, { import_drive: { jeton, statut: 'lecture', dossier: { id: dossierId, nom: null, url: null }, compte: qui, par: user?.email || null, le, maj_le: le, total: null, fichiers: [], type_impose: type && typeExiste(dealId, type) ? type : null } });
  const voulus = Array.isArray(choisis) ? new Set(choisis.map(String)) : null;
  const travail = preparer(dealId, jeton, choixDrive ? { selection: choixDrive } : dossierId, { uploadDir, user, compte: qui, comptes, G, classer, voulus, impose: type && typeExiste(dealId, type) ? type : null }).catch((e) => {
    console.warn(`[import-drive] ${dealId} : ${e?.message || e}`);
    majImport(dealId, jeton, (x) => { x.statut = 'erreur'; x.erreur = String(e?.message || e); });
  });
  return { ok: true, travail, ...lireImport(dealId) };
}

/** Rapatrie un fichier du Drive et propose sa case et son nom ; rend ce qui change sur sa ligne de l'import. */
async function lireUnFichier(f, { dealId, uploadDir, user, compte, comptes, G, classer, cases, mesurer, impose = null }) {
  let maj;
  try {
    // Le compte qui a lu le dossier, puis les autres : un fichier choisi dans un Drive que l'un ne voit pas.
    let t = null;
    let refus = null;
    for (const c of [compte, ...comptes.filter((x) => x !== compte)]) {
      try { t = await G.telechargerFichier(c, f.drive_id, { propre: true }); break; } catch (e) { refus = e; }
    }
    if (!t) throw refus || new Error('fichier illisible');
    const nomFichier = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${String(t.nom).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    fs.writeFileSync(path.join(uploadDir, nomFichier), t.buffer);
    const url = `/uploads/${nomFichier}`;
    let lu = null;
    try {
      const { resultat } = await mesurer({ operation: 'classer une pièce du Drive', par: user?.email || null, sur: dealId, libelle: t.nom }, () =>
        classer({ buffer: t.buffer, mime: t.mime, nom: t.nom, chemin: f.chemin, cases }));
      lu = resultat && typeof resultat === 'object' ? resultat : null;
    } catch (e) {
      console.warn(`[import-drive] proposition pour « ${t.nom} » : ${e?.message || e}`);
    }
    // Importé depuis une case de la Data Room (1er déc. 2026, Jules) : tout va dans cette case, le nom reste proposé.
    const type = impose || (cases.some((c) => c.id === lu?.type) ? lu.type : (suggestion({ nom: t.nom }) || (estImage(t.mime, t.nom) && cases.some((c) => c.id === 'photos') ? 'photos' : 'autre')));
    const nom = lu?.intitule ? assemblerNom({ intitule: lu.intitule, precision: lu.precision, date: lu.date }, t.nom) : t.nom;
    maj = { url, mime: t.mime, taille: t.buffer.length, nom_origine: t.nom, type, nom, etat: 'pret' };
  } catch (e) {
    maj = { etat: 'ecarte', raison: `Téléchargement impossible : ${e?.message || e}` };
  }
  return maj;
}

async function preparer(dealId, jeton, source, { uploadDir, user, compte, comptes = [compte], G, classer, voulus, impose = null }) {
  // Le premier compte qui voit le dossier ; un refus de Google passe au suivant.
  let inv = null;
  let erreur = null;
  for (const c of comptes) {
    try { inv = await inventaire(G, c, source, dealId); compte = c; break; } catch (e) { erreur = e; console.warn(`[import-drive] ${c} ne lit pas le dossier : ${e?.message || e}`); }
  }
  if (!inv) throw erreur || new Error(SANS_COMPTE);
  majImport(dealId, jeton, (x) => { x.compte = compte; });
  const fichiers = inv.fichiers.map((f) => (voulus && f.etat === 'attente' && !voulus.has(f.drive_id) ? { ...f, etat: 'non_choisi', raison: 'Non coché dans le Drive' } : f));
  if (!majImport(dealId, jeton, (x) => { x.dossier = inv.dossier; x.total = fichiers.length; x.sous_dossiers = inv.sous_dossiers; x.tronque = inv.tronque; x.fichiers = fichiers; })) return;

  const cases = casesDe(dealId);
  const { mesurer } = await import('../llm-couts.js');
  const aFaire = fichiers.filter((f) => f.etat === 'attente');
  let i = 0;
  let annule = false;
  const travailleur = async () => {
    while (i < aFaire.length && !annule) {
      const f = aFaire[i++];
      const maj = await lireUnFichier(f, { dealId, uploadDir, user, compte, comptes, G, classer, cases, mesurer, impose });
      const ok = majImport(dealId, jeton, (x) => { const g = x.fichiers.find((y) => y.id === f.id); if (g) Object.assign(g, maj); });
      // Annulé ou remplacé pendant la lecture : le fichier rapatrié ne sert plus.
      if (!ok) { annule = true; effacer(uploadDir, maj.url); }
    }
  };
  await Promise.all([1, 2, 3].map(travailleur));
  if (!annule) majImport(dealId, jeton, (x) => { x.statut = 'pret'; });
}

/** Pure : une pièce restée dans le Drive peut-elle encore être importée ? Non coché, ou un téléchargement raté ; pas un
 * fichier trop lourd ni un fichier Google qui ne se télécharge pas. */
export const importableEnRelecture = (f) => !!f && (f.etat === 'non_choisi' || (f.etat === 'ecarte' && /^Téléchargement impossible/.test(f.raison || '')));

/**
 * Importer, depuis la relecture, une pièce restée dans le Drive (2 déc. 2026, Jules : « on doit pouvoir cocher les pièces
 * non importées ; ça les importe ; elles passent en haut des importées »). La ligne passe « en attente » (avec l'heure,
 * pour monter en tête), puis le fichier est rapatrié et lu comme les autres. Rend aussitôt ; `travail` est la lecture.
 */
export async function importerUnFichier(dealId, fichierId, { uploadDir, user = null, drive = null, classer = classerParDefaut } = {}) {
  const brut = dealDe(dealId);
  const etat = brut?.import_drive;
  if (!etat) return { ok: false, statut: 404, error: "Pas d'import en cours." };
  const f = (etat.fichiers || []).find((x) => x.id === fichierId);
  if (!importableEnRelecture(f)) return { ok: false, error: f?.raison ? `Ce fichier reste dans le Drive : ${f.raison}.` : 'Fichier introuvable.' };
  const G = drive || (await import('../google-drive.js'));
  const comptes = drive ? [etat.compte || 'test@klocka.test'] : await comptesPourImport(user, { propre: etat.compte });
  if (!comptes.length) return { ok: false, error: SANS_COMPTE };
  const jeton = etat.jeton;
  majImport(dealId, jeton, (x) => { const g = x.fichiers.find((y) => y.id === fichierId); if (g) Object.assign(g, { etat: 'attente', raison: null, ajoute_le: new Date().toISOString() }); });
  const { mesurer } = await import('../llm-couts.js');
  const travail = lireUnFichier(f, { dealId, uploadDir, user, compte: comptes[0], comptes, G, classer, cases: casesDe(dealId), mesurer, impose: etat.type_impose || null })
    .then((maj) => {
      const ok = majImport(dealId, jeton, (x) => { const g = x.fichiers.find((y) => y.id === fichierId); if (g) Object.assign(g, maj); });
      if (!ok) effacer(uploadDir, maj.url);
    })
    .catch((e) => console.warn(`[import-drive] ${fichierId} : ${e?.message || e}`));
  return { ok: true, travail, ...lireImport(dealId) };
}

/**
 * Les pièces gardées entrent dans la Data Room : `choix` = [{ id, type, nom }] (les fichiers décochés n'y sont pas).
 * Le nom validé garde l'extension du fichier. Les fichiers rapatriés non gardés sont effacés.
 */
export async function validerImport(dealId, choix = [], { uploadDir, user = null } = {}) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  const etat = brut.import_drive;
  if (!etat) return { ok: false, error: 'Aucun import en cours.' };
  if (etat.statut !== 'pret') return { ok: false, error: 'Les fichiers du Drive se lisent encore.' };
  const voulus = new Map((Array.isArray(choix) ? choix : []).map((c) => [String(c?.id), c]));
  const { ajouterDocument } = await import('./espace.js');
  const importes = [];
  for (const f of etat.fichiers || []) {
    if (f.etat !== 'pret') continue;
    const c = voulus.get(f.id);
    if (!c) { effacer(uploadDir, f.url); continue; }
    const type = c.type && typeExiste(dealId, c.type) ? c.type : f.type;
    let nom = String(c.nom || f.nom || f.nom_origine).replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim() || f.nom_origine;
    if (!extension(nom) && extension(f.nom_origine)) nom += extension(f.nom_origine);
    const r = ajouterDocument(dealId, { nom, url: f.url, mime: f.mime, taille: f.taille }, user);
    if (!r.ok) continue;
    importes.push({ docId: r.document.id, type, nom, f });
  }
  // L'origine Drive sur chaque pièce : un second import du même dossier la reconnaît.
  const frais = dealDe(dealId);
  const parDoc = new Map(importes.map((x) => [x.docId, x]));
  Records.update('Deal', frais.id, {
    import_drive: null,
    documents_espace: (frais.documents_espace || []).map((d) => (parDoc.has(d.id) ? { ...d, nom_origine: parDoc.get(d.id).f.nom_origine, drive_source_id: parDoc.get(d.id).f.drive_id } : d)),
  });
  for (const x of importes) {
    if (x.type !== 'autre') rangerPiece(dealId, x.docId, x.type, user, { lire: false });
    // Le nom validé est aussi celui que la Data Room montre et que le Drive du dossier prendra.
    const b = dealDe(dealId);
    const ap = structuredClone(b.analyse_pieces || {});
    ap.docs = ap.docs || {};
    ap.docs[x.docId] = { ...(ap.docs[x.docId] || { type: null, valeurs: {}, questions: [] }), nom_propose: x.nom };
    Records.update('Deal', b.id, { analyse_pieces: ap });
  }
  return { ok: true, importes: importes.length, total: etat.total || 0, dossier: etat.dossier };
}

/** Abandonne l'import : les fichiers rapatriés sont effacés, le Drive d'origine n'a jamais bougé. */
export function annulerImport(dealId, { uploadDir } = {}) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  for (const f of brut.import_drive?.fichiers || []) effacer(uploadDir, f.url);
  Records.update('Deal', brut.id, { import_drive: null });
  return { ok: true };
}
