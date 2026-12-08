// Les pièces d'un mail dans le Drive du bien, sous les yeux de la personne (8 déc. 2026, Jules : « on est dans les mails, on
// dit mets ces documents dans le Drive ; ça crée ou cherche le bon dossier et met les documents dedans ; puis : je les mets
// dans la plateforme aussi ? Oui, Non »). Le rangement est celui d'un transfert à sourcing@ (deal/transfert-drive.js) ; ici,
// on le suit pas à pas pour l'extension. Dans la plateforme, les pièces gardent le classement déjà fait : aucune relecture
// par l'IA. La tâche vit en mémoire une heure : un serveur relancé l'oublie, les pièces déjà posées restent dans le Drive.

import { randomBytes } from 'crypto';
import { Records, CHEMIN_UPLOADS } from './db.js';
import { bienDuDossier, dossierDuBien } from './deal/transfert-drive.js';

const TACHES = new Map();
const DUREE = 60 * 60 * 1000;
const UTILES = /\.(pdf|docx?|xlsx?|odt|ods|jpe?g|png|webp|zip)$/i;
const PARASITES = /^(image\d+|logo|signature|banniere|banner|icon|unnamed|outlook-)/i;
const ARRETE = "Arrêté : aucune pièce n'a été mise dans le Drive.";
const garder = (nom) => UTILES.test(nom || '') && !PARASITES.test(nom || '');
const moi = (user) => String(user?.email || '').toLowerCase();

/** Pure : les pièces utiles d'un fil, une fois chacune (la même pièce revient dans chaque réponse). */
export function piecesARanger(pieces = []) {
  const vues = new Set();
  return pieces.filter((p) => {
    const cle = `${String(p.nom || '').toLowerCase()}|${p.taille || ''}`;
    if (!garder(p.nom) || vues.has(cle)) return false;
    vues.add(cle);
    return true;
  });
}

async function telecharger(adresse, pieces, G) {
  const { fichesDuZip } = await import('./deal/zip-fiches.js');
  const lots = await Promise.all(pieces.map(async (p) => {
    const buffer = await G.telechargerPieceJointe(adresse, p.message_id, p.piece_id);
    if (/\.zip$/i.test(p.nom)) return fichesDuZip(buffer, (nom) => garder(nom) && !/\.zip$/i.test(nom));
    return [{ nom: p.nom, mime: p.mime || null, buffer }];
  }));
  return lots.flat();
}

/** Lance le rangement et rend aussitôt son identifiant. `ranger` et `gmail` : pour les tests. */
export function lancerRangement({ user, adresse, pieces, mail = {}, vise = null }, { gmail = null, ranger = null, racine = null } = {}) {
  for (const [k, t] of TACHES) if (Date.now() - t.le > DUREE) TACHES.delete(k);
  const utiles = piecesARanger(pieces);
  if (!utiles.length) return { ok: false, error: "Aucune pièce à ranger dans ce fil (PDF, Word, Excel, photo ou ZIP)." };
  // Deux demandes pour les mêmes pièces : celle qui tourne continue, rien n'est rangé en double.
  const cle = `${moi(user)}|${utiles.map((p) => `${p.message_id}:${p.piece_id}`).sort().join(',')}`;
  const deja = [...TACHES.values()].find((t) => t.cle === cle && t.etat === 'en_cours');
  if (deja) return { ok: true, drive_tache: deja.id, n: utiles.length, note: 'Le rangement de ces pièces est déjà en cours.' };
  const t = { id: randomBytes(9).toString('hex'), cle, par: moi(user), le: Date.now(), etat: 'en_cours', total: utiles.length, pieces: [], dossier: null, cree: false, deal_id: null, erreur: null, erreurs: [], resultat: null, versement: null, racine: null, arret: false };
  TACHES.set(t.id, t);
  // « Klocka Projets », pour ouvrir le Drive tout de suite, avant de savoir où vont les pièces.
  const trouverRacine = racine || (ranger ? null : async () => {
    const compte = await (await import('./deal/transfert-drive.js')).compteDrive(user?.email);
    return compte ? (await import('./google-drive.js')).racineDesProjets(compte) : null;
  });
  if (trouverRacine) Promise.resolve().then(trouverRacine).then((r) => { t.racine = r?.url || null; }, (e) => console.warn('[extension-drive] racine :', e?.message || e));
  t.travail = (async () => {
    try {
      const fichiers = await telecharger(adresse, utiles, gmail || await import('./gmail-inbox.js'));
      t.total = fichiers.length;
      if (!fichiers.length) throw new Error('les archives de ce mail ne contiennent aucune pièce utile');
      const faire = ranger || (await import('./deal/transfert-drive.js')).rangerFichiersDansDrive;
      const r = await faire(fichiers, { membre: user, mail, vise, surEtape: (e) => {
        // Arrêté par la personne : tant qu'aucune pièce n'est partie, rien ne se dépose.
        if (t.arret && e.quoi !== 'posee') throw new Error(ARRETE);
        if (e.quoi === 'lue') t.pieces.push({ id: e.id, nom: e.nom, sous: e.sous, etat: 'lue' });
        if (e.quoi === 'dossier') { t.dossier = e.dossier; t.cree = e.cree; t.deal_id = e.deal_id; }
        if (e.quoi === 'posee') { const p = t.pieces.find((x) => x.id === e.id); if (p) p.etat = e.erreur ? 'erreur' : e.deja ? 'deja' : 'posee'; }
      } });
      if (!r.trouve) throw new Error(r.erreur || "je n'ai pas trouvé le dossier du bien");
      t.resultat = r;
      t.dossier = r.dossier;
      t.erreurs = r.erreurs || [];
      t.deal_id = r.deal_id || dealDuDrive(r.dossier)?.deal_id || null;
      t.etat = 'fini';
    } catch (e) {
      if (e?.message !== ARRETE) console.warn('[extension-drive]', e?.message || e);
      t.erreur = e?.message === ARRETE ? ARRETE : `Je n'ai pas fini : ${e?.message || e}.`;
      t.etat = 'erreur';
    }
  })();
  return { ok: true, drive_tache: t.id, n: utiles.length, note: "Le rangement part : l'écran ouvre le Drive et montre les pièces arriver, puis demande s'il faut aussi les mettre dans la plateforme. Dis en une ligne courte que tu t'en occupes, sans dire que c'est fini ni proposer la plateforme toi-même." };
}

/** Le dossier Klocka de ce Drive : celui qui le retient, sinon celui du même bien, s'il n'y en a qu'un. */
export function dealDuDrive(dossier) {
  if (!dossier?.id) return null;
  const actifs = Records.list('Deal').filter((d) => !d.archived && d.statut !== 'abandonne');
  const lie = actifs.find((d) => d.drive_folder_id === dossier.id);
  if (lie) return lie;
  const memes = actifs.filter((d) => { const b = bienDuDossier(d); return b && dossierDuBien(dossier.nom, b); });
  return memes.length === 1 ? memes[0] : null;
}
const nomDuDeal = (id) => { const d = id ? Records.findBy('Deal', 'deal_id', id) : null; return d ? d.nom || d.titre || d.lots?.[0]?.synthese?.titre || 'ce dossier' : null; };

/** L'avancement, pour la personne qui l'a lancé seulement. */
export function lireRangement(id, user) {
  const t = TACHES.get(String(id || ''));
  if (!t || t.par !== moi(user)) return null;
  return { id: t.id, etat: t.etat, total: t.total, pieces: t.pieces.map((p) => ({ ...p })), dossier: t.dossier ? { id: t.dossier.id, nom: t.dossier.nom, url: t.dossier.url } : null, cree: t.cree, dossier_klocka: nomDuDeal(t.deal_id), erreur: t.erreur, erreurs: t.erreurs, racine: t.racine };
}

/** « Arrêter » : vrai si le rangement s'arrête avant d'avoir rien déposé ; faux si les pièces partent déjà. */
export function arreterRangement(id, user) {
  const t = TACHES.get(String(id || ''));
  if (!t || t.par !== moi(user) || t.etat !== 'en_cours' || t.dossier) return { ok: true, arrete: false };
  t.arret = true;
  return { ok: true, arrete: true };
}

/**
 * « Oui » : les pièces du Drive vont à la Data Room du dossier Klocka, créé s'il n'existe pas. L'import est celui de
 * « Importer depuis Google Drive », avec le classement déjà fait ; l'écran le montre et l'ajoute (src/lib/pilote-dataroom.js).
 */
export async function verserDansLaPlateforme(id, user, { importer = null, uploadDir = CHEMIN_UPLOADS } = {}) {
  const t = TACHES.get(String(id || ''));
  if (!t || t.par !== moi(user)) return { ok: false, error: "Ce rangement n'est plus suivi : importe les pièces depuis la Data Room." };
  if (t.etat !== 'fini') return { ok: false, error: 'Le Drive se remplit encore.' };
  if (t.versement) return t.versement;
  const poses = (t.resultat.pieces || []).filter((p) => p.drive_id);
  if (!poses.length) return { ok: false, error: "Aucune pièce n'est arrivée dans le Drive." };
  t.versement = (async () => {
    let deal = t.deal_id ? Records.findBy('Deal', 'deal_id', t.deal_id) : dealDuDrive(t.dossier);
    const cree = !deal;
    if (!deal) {
      const { creerCoquille } = await import('./deal/index.js');
      const prenom = String(user?.full_name || '').trim().split(/\s+/)[0];
      const d = creerCoquille({ nom: t.dossier.nom, responsables: prenom ? [prenom] : [], user });
      deal = Records.findBy('Deal', 'deal_id', d.deal_id);
      t.deal_id = d.deal_id;
    }
    if (deal.import_drive && deal.import_drive.statut !== 'erreur') return { ok: false, error: `Un import est déjà en cours dans « ${nomDuDeal(deal.deal_id)} » : termine-le d'abord.` };
    if (!deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: t.dossier.id, drive_folder_url: t.dossier.url });
    const types = new Map(poses.map((p) => [String(p.nom).toLowerCase(), p.type]));
    const lancer = importer || (await import('./deal/import-drive.js')).lancerImport;
    const r = await lancer(deal.deal_id, t.dossier.id, {
      uploadDir, user, choisis: poses.map((p) => p.drive_id),
      // Déjà lues et nommées au rangement : la case suit le sous-dossier, le nom reste.
      classer: async ({ nom }) => ({ type: types.get(String(nom).toLowerCase()) || 'autre' }),
    });
    if (!r.ok) return { ok: false, error: r.error };
    const frais = Records.findBy('Deal', 'deal_id', deal.deal_id);
    if (frais.import_drive) Records.update('Deal', frais.id, { import_drive: { ...frais.import_drive, origine: 'mail' } });
    return { ok: true, deal_id: deal.deal_id, cree, n: poses.length };
  })();
  const r = await t.versement;
  t.versement = r.ok ? r : null;
  return r;
}
