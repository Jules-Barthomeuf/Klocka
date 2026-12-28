// L'analyse pièce par pièce : emplacements, lecture d'une pièce, cases, écarts, question libre.
// Voir deal/analyse-pieces.js. Sous /api/preanalyse : la même garde que le reste du dossier.

import { UPLOAD_DIR, currentUser, ok, upload, wrap } from '../contexte.js';
import { ajouterDocument } from '../deal/espace.js';
import * as A from '../deal/analyse-pieces.js';

const base = '/api/preanalyse/dossiers/:dealId/analyse-pieces';

export function monterAnalysePieces(app) {
  app.get(base, wrap((req, res) => {
    const r = A.lireAnalyse(req.params.dealId);
    if (!r) return res.status(404).json({ error: 'Dossier introuvable' });
    ok(res, r);
  }));

  // Dupliquer le dossier (30 nov. 2026, Jules) : voir duplication.js.
  app.post('/api/preanalyse/dossiers/:dealId/dupliquer', wrap(async (req, res) => {
    const { dupliquerDossier } = await import('../duplication.js');
    const r = dupliquerDossier(req.params.dealId, { user: currentUser(req), uploadDir: UPLOAD_DIR });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));

  // La presse du dossier (30 nov. 2026, Jules) : ce qui est gardé ; ?lancer=1 cherche si rien ne l'est. Voir deal/presse.js.
  app.get('/api/preanalyse/dossiers/:dealId/presse', wrap(async (req, res) => {
    const { presseDuDossier } = await import('../deal/presse.js');
    const r = await presseDuDossier(req.params.dealId, { lancer: req.query.lancer === '1' });
    if (r.statut) return res.status(r.statut).json({ error: r.error });
    ok(res, r);
  }));
  // Masquer ou remontrer un article (30 nov. 2026, Jules : « masquer article par article ») : vaut pour l'Analyse et
  // les Actualités du projet ; le client ne voit plus l'article.
  app.post('/api/preanalyse/dossiers/:dealId/presse/masquer', wrap(async (req, res) => {
    const { masquerArticle } = await import('../deal/presse.js');
    const r = masquerArticle(req.params.dealId, String(req.body?.url || ''), req.body?.masque !== false);
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/preanalyse/dossiers/:dealId/presse', wrap(async (req, res) => {
    const { presseDuDossier } = await import('../deal/presse.js');
    const r = await presseDuDossier(req.params.dealId, { relancer: true });
    if (r.statut) return res.status(r.statut).json({ error: r.error });
    ok(res, r);
  }));

  // L'immeuble en 3D (22 déc. 2026, Jules) : les captures Google Earth déposées demandent le modèle réaliste, que Claude
  // Code écrit sur le Mac de Jules (veille du clone, ligne MODELE_3D). Voir deal/immeuble-3d.js.
  // Déposer n'envoie plus rien à Klock (28 déc. 2026, Jules) : on ajoute, on retire, puis « Lancer ».
  app.post('/api/preanalyse/dossiers/:dealId/immeuble-3d/captures', upload.array('fichiers', 12), wrap(async (req, res) => {
    const { ajouterCaptures } = await import('../deal/immeuble-3d.js');
    const fichiers = (req.files || []).map((f) => ({ url: `/uploads/${f.filename}`, nom: f.originalname, mime: f.mimetype }));
    const r = ajouterCaptures(req.params.dealId, fichiers, currentUser(req));
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/preanalyse/dossiers/:dealId/immeuble-3d/captures/retirer', wrap(async (req, res) => {
    const { retirerCapture } = await import('../deal/immeuble-3d.js');
    const r = retirerCapture(req.params.dealId, String(req.body?.url || ''));
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/preanalyse/dossiers/:dealId/immeuble-3d/lancer', wrap(async (req, res) => {
    const { lancerModele } = await import('../deal/immeuble-3d.js');
    const r = lancerModele(req.params.dealId, currentUser(req));
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/preanalyse/dossiers/:dealId/immeuble-3d/retirer', wrap(async (req, res) => {
    const { retirerModele } = await import('../deal/immeuble-3d.js');
    const r = retirerModele(req.params.dealId);
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));

  app.get(`${base}/depots`, wrap((req, res) => {
    const r = A.lireDepots(req.params.dealId);
    if (!r) return res.status(404).json({ error: 'Dossier introuvable' });
    ok(res, r);
  }));

  // Déposer une ou plusieurs pièces dans un emplacement de la Data Room : elles y sont rangées, rien d'autre
  // (29 oct. 2026, Jules) : ni lecture, ni classement par le modèle, ni copie Drive.
  app.post(`${base}/emplacements/:type`, upload.array('fichiers', 20), wrap(async (req, res) => {
    const user = currentUser(req);
    if (!A.typeExiste(req.params.dealId, req.params.type)) return res.status(400).json({ error: 'Emplacement inconnu' });
    if (!req.files?.length) return res.status(400).json({ error: 'Aucun fichier' });
    const noms = [].concat(req.body?.noms || []);
    const ajoutes = [];
    for (const [i, f] of req.files.entries()) {
      const r = ajouterDocument(req.params.dealId, { nom: noms[i] || f.originalname, url: `/uploads/${f.filename}`, mime: f.mimetype, taille: f.size }, user);
      if (!r.ok) return res.status(404).json({ error: r.error });
      A.rangerPiece(req.params.dealId, r.document.id, req.params.type, user, { lire: false });
      if (req.body?.contexte) A.poserContexte(req.params.dealId, r.document.id, req.body.contexte, user);
      ajoutes.push(r.document.id);
    }
    import('../deal/projet.js').then((m) => m.projetSuitLeDossier(req.params.dealId, user)).catch(() => {});
    ok(res, { ok: true, documents: ajoutes });
  }));

  // Importer depuis un Drive (1er déc. 2026, Jules) : choisir un dossier, cocher ses fichiers (ou tout le dossier), relire
  // la case et le nom proposés pour chacun, valider. Voir deal/import-drive.js.
  app.get(`${base}/import-drive`, wrap(async (req, res) => {
    const { lireImport } = await import('../deal/import-drive.js');
    const r = lireImport(req.params.dealId);
    if (!r) return res.status(404).json({ error: 'Dossier introuvable' });
    ok(res, r);
  }));

  app.get(`${base}/import-drive/dossiers`, wrap(async (req, res) => {
    const { compteDuDrive } = await import('../deal/import-drive.js');
    const { lireDepots } = A;
    const depots = lireDepots(req.params.dealId);
    if (!depots) return res.status(404).json({ error: 'Dossier introuvable' });
    const compte = await compteDuDrive(currentUser(req));
    if (!compte) return ok(res, { compte: null, dossiers: [] });
    const { listerDossiers } = await import('../google-drive.js');
    const dossiers = await listerDossiers(compte, { recherche: String(req.query?.recherche || '').trim() });
    ok(res, { compte, dossiers, dossier_du_deal: depots.drive_folder_url || null });
  }));

  app.get(`${base}/import-drive/contenu`, wrap(async (req, res) => {
    const { contenuPourImport } = await import('../deal/import-drive.js');
    const r = await contenuPourImport(req.params.dealId, String(req.query?.dossier || ''), { user: currentUser(req) });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/import-drive`, wrap(async (req, res) => {
    const { lancerImport } = await import('../deal/import-drive.js');
    const choisis = Array.isArray(req.body?.fichiers) ? req.body.fichiers.map(String) : null;
    const type = req.body?.type ? String(req.body.type) : null;
    // Ce qu'on a choisi dans Google Drive (le sélecteur de Google, ouvert avec le propre compte de la personne) : le même
    // compte le rapatrie, celui qui a le droit de lire ces fichiers.
    const selection = Array.isArray(req.body?.selection) ? req.body.selection.slice(0, 300) : null;
    // Le compte du sélecteur passe en tête de son rang ; les comptes à l'accès Drive complet restent devant (comptesPourImport).
    let compte = null;
    if (selection) {
      const { listAccounts } = await import('../email.js');
      compte = (listAccounts(currentUser(req)?.email) || []).find((a) => a.peut_drive)?.id || null;
    }
    const { travail: _t, ...r } = await lancerImport(req.params.dealId, String(req.body?.dossier || ''), { uploadDir: UPLOAD_DIR, user: currentUser(req), choisis, selection, compte, type });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));

  // Une pièce restée dans le Drive, cochée dans la relecture : elle est importée à son tour (2 déc. 2026).
  app.post(`${base}/import-drive/fichiers/:fichierId/importer`, wrap(async (req, res) => {
    const { importerUnFichier } = await import('../deal/import-drive.js');
    const { travail: _t, ...r } = await importerUnFichier(req.params.dealId, req.params.fichierId, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post(`${base}/import-drive/valider`, wrap(async (req, res) => {
    const { validerImport } = await import('../deal/import-drive.js');
    const user = currentUser(req);
    const r = await validerImport(req.params.dealId, req.body?.fichiers || [], { uploadDir: UPLOAD_DIR, user });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    if (r.importes) import('../deal/projet.js').then((m) => m.projetSuitLeDossier(req.params.dealId, user)).catch(() => {});
    ok(res, r);
  }));

  app.post(`${base}/import-drive/annuler`, wrap(async (req, res) => {
    const { annulerImport } = await import('../deal/import-drive.js');
    const r = annulerImport(req.params.dealId, { uploadDir: UPLOAD_DIR });
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));

  // L'onglet Autres (1er déc. 2026, Jules) : les pièces qu'aucune grille ne lit, leur résumé et leur tableau. Voir deal/lecture-libre.js.
  app.get(`${base}/autres`, wrap(async (req, res) => {
    const { lireAutres } = await import('../deal/lecture-libre.js');
    const r = lireAutres(req.params.dealId);
    if (!r) return res.status(404).json({ error: 'Dossier introuvable' });
    ok(res, r);
  }));
  // Refaire le tableau commun d'un type (ses pièces toutes lues) : attendu, il rend la main après.
  app.post(`${base}/autres/types/:zone/commun`, wrap(async (req, res) => {
    const { harmoniserZone } = await import('../deal/lecture-libre.js');
    const r = await harmoniserZone(req.params.dealId, req.params.zone, { user: currentUser(req) });
    if (!r.ok) return res.status(400).json({ error: r.attente ? 'Toutes les pièces de ce type doivent être lues (deux au moins).' : r.error });
    ok(res, r);
  }));
  app.post(`${base}/autres/:docId/lire`, wrap(async (req, res) => {
    const L = await import('../deal/lecture-libre.js');
    if (!(L.piecesLibres(req.params.dealId) || []).some((p) => p.id === req.params.docId)) return res.status(400).json({ error: 'Cette pièce ne se lit pas ici.' });
    L.enfilerLibre(req.params.dealId, req.params.docId, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    ok(res, { ok: true });
  }));
  app.post(`${base}/autres/:docId/lignes/:ligneId`, wrap(async (req, res) => {
    const { deciderLigneLibre } = await import('../deal/lecture-libre.js');
    const r = deciderLigneLibre(req.params.dealId, req.params.docId, req.params.ligneId, req.body || {}, currentUser(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Après le dépôt (29 oct. 2026, Jules) : des noms proposés, le rangement dans le Drive, puis la lecture. Voir deal/data-room.js.
  app.post(`${base}/depots/noms`, wrap(async (req, res) => {
    const { proposerNoms } = await import('../deal/data-room.js');
    const r = await proposerNoms(req.params.dealId, { uploadDir: UPLOAD_DIR, user: currentUser(req), force: !!req.body?.force, seulement: Array.isArray(req.body?.seulement) ? req.body.seulement.map(String) : null });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/depots/drive`, wrap(async (req, res) => {
    const { rangerDansDrive } = await import('../deal/data-room.js');
    const r = await rangerDansDrive(req.params.dealId, req.body?.noms || {}, { uploadDir: UPLOAD_DIR, user: currentUser(req), seulement: Array.isArray(req.body?.seulement) ? req.body.seulement.map(String) : null });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/depots/analyser`, wrap(async (req, res) => {
    const { lancerAnalyse } = await import('../deal/data-room.js');
    const r = await lancerAnalyse(req.params.dealId, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Analyser une seule pièce de la Data Room (10 nov. 2026, Jules) : les autres gardent leur analyse.
  app.post(`${base}/documents/:docId/analyser`, wrap(async (req, res) => {
    const { analyserUnePiece } = await import('../deal/data-room.js');
    const r = analyserUnePiece(req.params.dealId, req.params.docId, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Un type de document nommé par l'analyste (le « + » de la Data Room), et son retrait quand il est vide.
  app.post(`${base}/types`, wrap((req, res) => {
    const r = A.creerType(req.params.dealId, req.body?.titre, currentUser(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/types/:id/retirer`, wrap((req, res) => {
    const r = A.retirerType(req.params.dealId, req.params.id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/documents/:docId/contexte`, wrap((req, res) => {
    const r = A.poserContexte(req.params.dealId, req.params.docId, req.body?.contexte, currentUser(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Ranger une pièce déjà dans la Data Room (ou la retirer de l'analyse, type vide).
  app.post(`${base}/documents/:docId/ranger`, wrap((req, res) => {
    const user = currentUser(req);
    const r = A.rangerPiece(req.params.dealId, req.params.docId, req.body?.type || null, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    if (r.lire) A.enfiler(req.params.dealId, req.params.docId, { uploadDir: UPLOAD_DIR, user });
    ok(res, r);
  }));

  // Relire une pièce : ses valeurs lues sont refaites, les cases décidées par l'analyste ne bougent pas.
  app.post(`${base}/documents/:docId/relire`, wrap((req, res) => {
    const d = A.lireAnalyse(req.params.dealId)?.emplacements.flatMap((e) => e.documents).find((x) => x.id === req.params.docId);
    if (!d?.type) return res.status(400).json({ error: "Rangez d'abord la pièce dans un emplacement." });
    A.enfiler(req.params.dealId, req.params.docId, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    ok(res, { ok: true });
  }));

  app.post(`${base}/documents/:docId/question`, wrap(async (req, res) => {
    const r = await A.poserQuestion(req.params.dealId, req.params.docId, req.body?.question, { uploadDir: UPLOAD_DIR, user: currentUser(req) });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Le titre d'un tableau (5 déc. 2026, Jules) : /titre passe avant /:critere.
  app.post(`${base}/cases/:grille/titre`, wrap((req, res) => {
    const r = A.renommerTableau(req.params.dealId, req.params.grille, req.body?.titre);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Les lignes ajoutées à la main sous un tableau (9 nov. 2026, Jules) : /lignes passe avant /:critere.
  app.post(`${base}/cases/:grille/lignes`, wrap((req, res) => {
    const r = A.ajouterLigne(req.params.dealId, req.params.grille, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post(`${base}/cases/:grille/lignes/:id/supprimer`, wrap((req, res) => {
    const r = A.supprimerLigne(req.params.dealId, req.params.grille, req.params.id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post(`${base}/cases/:grille/lignes/:id`, wrap((req, res) => {
    const r = A.renommerLigne(req.params.dealId, req.params.grille, req.params.id, req.body?.libelle);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Une ligne ajoutée à la main sous un tableau de l'analyse (9 nov. 2026, Jules) : les routes /lignes passent avant /:critere.
  app.post(`${base}/cases/:grille/:critere/relire`, wrap((req, res) => {
    const ids = A.piecesDeLaGrille(req.params.dealId, req.params.grille);
    if (!ids.length) return res.status(400).json({ error: 'Aucune pièce rangée pour cette grille.' });
    for (const id of ids) A.enfiler(req.params.dealId, id, { uploadDir: UPLOAD_DIR, user: currentUser(req), seulement: [req.params.critere] });
    ok(res, { ok: true, pieces: ids.length });
  }));

  // Écrire ou trancher une case (valeur, OK, introuvable, note…).
  app.post(`${base}/cases/:grille/:critere`, wrap((req, res) => {
    const r = A.deciderCase(req.params.dealId, req.params.grille, req.params.critere, req.body || {}, currentUser(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  // Le statut d'une résolution de PV d'AG (À vérifier, Vérifié), ou la cacher ; sur l'id du PV, tout réafficher.
  app.post(`${base}/resolutions/:cle`, wrap((req, res) => {
    const r = A.statuerResolution(req.params.dealId, req.params.cle, req.body?.statut ?? null, currentUser(req), { cachee: req.body?.cachee });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));


  // Les versions du dossier : Annuler et Rétablir, les flèches à droite de « Tous les dossiers » (29 oct. 2026, Jules).
  app.get(`${base}/versions`, wrap((req, res) => ok(res, A.versionsDe(req.params.dealId))));
  app.post(`${base}/versions/:sens(annuler|retablir)`, wrap((req, res) => {
    const r = A.changerDeVersion(req.params.dealId, req.params.sens);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, { ...r, ...A.versionsDe(req.params.dealId) });
  }));

  // Une chose à vérifier dans les pièces (le Recoupement, commande en bas) : { mot, retirer? }.
  app.post(`${base}/recoupement/verifier`, wrap((req, res) => {
    const r = A.verifierDansLesPieces(req.params.dealId, req.body?.mot, { retirer: !!req.body?.retirer });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));

  app.post(`${base}/ecarts/:cle`, wrap((req, res) => {
    const r = A.deciderEcart(req.params.dealId, req.params.cle, req.body?.retenu || null, currentUser(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
