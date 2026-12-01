// Ce qui suit le dépôt dans la Data Room (29 oct. 2026, Jules) : deux gestes, dans l'ordre du travail.
//
//   1. « Ranger dans le Drive » : le système propose un nom pour chaque pièce (« Bail commercial - SARL RIMEL -
//      16.03.2026.pdf ») en lisant ses deux premières pages, seulement à ce clic ; l'analyste relit, corrige,
//      valide ; alors les pièces prennent ce nom dans Klocka et partent dans le Drive du dossier, un sous-dossier
//      par famille, avec le Google Doc « Contexte du dossier » (le contexte écrit sous chaque pièce).
//   2. « Lancer l'analyse » : chaque pièce pas encore lue est lue, seule, sur la grille de sa zone.
//
// Rien de cela ne part tout seul : le dépôt, lui, ne fait toujours rien.

import fs from 'fs';
import path from 'path';
import { Records } from '../db.js';
import { lireDepots, rangerPiece, enfiler, grilleDe, TYPES, pagesDuTexte, CRITERES_BIEN, ongletDuType } from './analyse-pieces.js';
import { nomDossierDrive } from './nom-drive.js';

const dealDe = (dealId) => Records.findBy('Deal', 'deal_id', dealId) || null;

// Le début du nom, par zone, quand la pièce ne dit pas mieux.
const INTITULE = {
  bail: 'Bail commercial', avenants: 'Avenant au bail', quittances: 'Quittance de loyer', pv_ag: "PV d'AG",
  rcp: 'Règlement de copropriété', diagnostics: 'Diagnostic', taxe_fonciere: 'Avis de taxe foncière', kbis: 'Kbis', fiche: 'Fiche du bien',
};
// Les sous-dossiers du Drive : une famille par dossier, dans l'ordre où on les ouvre.
// Les PV d'AG à part de la copropriété (1er déc. 2026, Jules : « un sous-dossier PV, un sous-dossier copropriété, avec le
// règlement de copro ») ; le numéro 03 garde l'ordre d'avant.
export const SOUS_DOSSIER = {
  fiche: '00 Fiche du bien', bail: '01 Bail', avenants: '01 Bail', quittances: '02 Quittances', pv_ag: "03 PV d'AG", rcp: '03 Copropriété',
  diagnostics: '04 Diagnostics', taxe_fonciere: '05 Fiscalité et société', kbis: '05 Fiscalité et société', photos: '07 Photos', plans: '08 Plans',
};
export const AUTRES = '06 Autres pièces';

const propre = (s) => String(s || '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const extension = (nom) => (String(nom || '').match(/\.[a-z0-9]{2,5}$/i)?.[0] || '').toLowerCase();

/** Le nom assemblé : intitulé, précision, date, puis l'extension d'origine. Jamais plus de 120 caractères. */
export function assemblerNom({ intitule, precision, date }, nomOrigine) {
  const corps = [intitule, precision, date].map(propre).filter(Boolean).join(' - ').slice(0, 120).trim();
  return `${corps || propre(String(nomOrigine || 'Pièce').replace(/\.[a-z0-9]{2,5}$/i, ''))}${extension(nomOrigine)}`;
}

/** Toutes les pièces de la Data Room, chacune avec sa zone. Une pièce d'avant, placée par sa catégorie, y est rangée pour de bon. */
function piecesRangees(dealId, user) {
  const d = lireDepots(dealId);
  if (!d) return null;
  const brut = dealDe(dealId);
  const etat = brut.analyse_pieces?.docs || {};
  const pieces = [];
  for (const e of d.emplacements) {
    for (const p of e.documents) {
      if (e.id !== 'autre' && etat[p.id]?.type !== e.id) rangerPiece(dealId, p.id, e.id, user, { lire: false });
      pieces.push({ ...p, zone: e.id, zone_titre: e.titre, perso: e.perso });
    }
  }
  return { pieces, depots: d };
}

const consigneNom = (zone, contexte) => [
  `Ce document a été rangé par l'analyste dans « ${zone} » d'un dossier d'investissement en murs commerciaux. On veut le nommer proprement pour le Google Drive du dossier.`,
  contexte ? `Ce que l'analyste en dit : « ${contexte} »` : null,
  `Rends en JSON :`,
  `- "intitule" : ce qu'est le document, court, avec les mots du métier (« Bail commercial », « Avenant n°2 au bail », « Quittance de loyer », « PV d'AG », « État descriptif de division », « Diagnostic amiante », « DPE », « Avis de taxe foncière », « Kbis »…) ;`,
  `- "precision" : ce qui le distingue des autres pièces du même dossier, cinq mots au plus : le locataire d'un bail ou d'une quittance (« SARL RIMEL »), le type d'un diagnostic, la rue d'une copropriété quand le dossier en a plusieurs (« rue Foch ») ; jamais le syndic, la ville ni l'adresse complète ; chaîne vide si rien d'utile ;`,
  `- "date" : la date qui le situe, au format JJ.MM.AAAA (date de signature d'un bail, de l'assemblée d'un PV, du rapport d'un diagnostic) ou « mois AAAA » pour une quittance (« mars 2026 »), « AAAA » pour un avis d'impôt ; chaîne vide si le document n'en dit pas.`,
  `N'invente rien : ce que le document ne dit pas reste vide.`,
].filter(Boolean).join('\n');

async function lireDebut(piece) {
  if (piece.mimetype === 'application/pdf') {
    const { coucheTexteDuPdf } = await import('./ingest.js');
    const couche = await coucheTexteDuPdf(piece.buffer).catch(() => null);
    if (couche) return pagesDuTexte(couche.texte).slice(0, 2).join('\n').slice(0, 8000);
  }
  return null;
}

async function proposerParDefaut({ piece, zone, contexte }) {
  const prompt = consigneNom(zone, contexte);
  const debut = await lireDebut(piece);
  if (debut != null) {
    const { invokeLLM } = await import('../llm.js');
    return invokeLLM({
      prompt: `Début du document « ${piece.nom} » :\n${debut}\n\n${prompt}`,
      response_json_schema: { type: 'object', properties: { intitule: { type: 'string' }, precision: { type: 'string' }, date: { type: 'string' } }, required: ['intitule', 'precision', 'date'] },
      effort: 'low',
    });
  }
  // Un scan n'a pas de texte : le modèle lit le fichier lui-même.
  const { generateFromDocument } = await import('../llm.js');
  const brut = await generateFromDocument({ buffer: piece.buffer, mimetype: piece.mimetype, nom: piece.nom, prompt: `${prompt}\nRéponds UNIQUEMENT en JSON : {"intitule": "...", "precision": "...", "date": "..."}` });
  const t = String(brut || '');
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
}

/**
 * Propose un nom pour chaque pièce qui n'en a pas encore (toutes avec `force`). Quatre lectures à la fois.
 * Une pièce illisible garde une proposition faite de sa zone et de son nom d'origine.
 */
export async function proposerNoms(dealId, { uploadDir, user, force = false, seulement = null, proposer = proposerParDefaut } = {}) {
  const r = piecesRangees(dealId, user);
  if (!r) return { ok: false, error: 'Dossier introuvable' };
  const { chargerPiece } = await import('./espace.js');
  const { mesurer } = await import('../llm-couts.js');
  const aFaire = r.pieces.filter((p) => (!seulement || seulement.includes(p.id)) && (force || !p.nom_propose));
  const resultats = {};
  let i = 0;
  const travailleur = async () => {
    while (i < aFaire.length) {
      const p = aFaire[i++];
      const base = { intitule: INTITULE[p.zone] || (p.perso ? p.zone_titre : ''), precision: '', date: '' };
      let lu = null;
      try {
        const piece = chargerPiece(dealId, p.id, uploadDir);
        if (piece?.buffer) {
          const { resultat } = await mesurer({ operation: "nommer une pièce", par: user?.email || null, sur: dealId, libelle: p.nom }, () => proposer({ piece, zone: p.zone_titre, contexte: p.contexte }));
          lu = resultat;
        }
      } catch (e) {
        console.warn(`[data-room] nom de « ${p.nom} » : ${e?.message || e}`);
      }
      resultats[p.id] = assemblerNom({ ...base, ...(lu && typeof lu === 'object' ? Object.fromEntries(Object.entries(lu).filter(([, v]) => propre(v))) : {}) }, p.nom);
    }
  };
  await Promise.all([1, 2, 3, 4].map(travailleur));
  const brut = dealDe(dealId);
  const etat = structuredClone(brut.analyse_pieces || {});
  etat.docs = etat.docs || {};
  for (const [id, nom] of Object.entries(resultats)) etat.docs[id] = { ...(etat.docs[id] || { type: null, valeurs: {}, questions: [] }), nom_propose: nom };
  Records.update('Deal', brut.id, { analyse_pieces: etat });
  return { ok: true, ...lireDepots(dealId), proposes: Object.keys(resultats).length };
}

/** Le texte du Google Doc « Contexte du dossier » : chaque pièce et ce que l'analyste en a dit. */
export function texteContexte(deal, pieces) {
  const avec = pieces.filter((p) => p.contexte);
  if (!avec.length) return null;
  return [
    `Contexte du dossier : ${nomDossierDrive(deal)}`,
    `Écrit par l'équipe dans la Data Room de Klocka. Mis à jour le ${new Date().toLocaleDateString('fr-FR')}.`,
    '',
    ...avec.flatMap((p) => [`${p.nom} (${p.zone_titre})`, p.contexte, '']),
  ].join('\n');
}

/**
 * Range la Data Room dans le Drive sous les noms validés (`noms` : { docId: nom }) : la pièce est renommée dans
 * Klocka, déposée dans le sous-dossier de sa famille, et le Doc du contexte refait. Un dossier de test ne touche
 * jamais Google.
 */
export async function rangerDansDrive(dealId, noms = {}, { uploadDir, user, drive = null, seulement = null } = {}) {
  const r = piecesRangees(dealId, user);
  if (!r) return { ok: false, error: 'Dossier introuvable' };
  // Ajouter au Drive les seules pièces cochées (29 oct. 2026, Jules : les pièces reçues après coup, une fois les
  // premières rangées) : les autres ne sont ni renommées ni renvoyées ; le Doc du contexte reprend tout le dossier.
  const toutes = r.pieces;
  if (Array.isArray(seulement)) {
    r.pieces = r.pieces.filter((p) => seulement.includes(p.id));
    if (!r.pieces.length) return { ok: false, error: 'Aucune pièce cochée.' };
  }
  // Les noms validés deviennent les noms de Klocka d'abord, quoi qu'il arrive au Drive ensuite (29 oct. 2026, Jules :
  // « les documents renommés avec le nom choisi pour le Drive ») : un seul nom par pièce, partout.
  const { renommerDocument } = await import('./espace.js');
  let renommees = 0;
  for (const p of r.pieces) {
    const voulu = propre(noms[p.id] || p.nom_propose || '');
    if (voulu && voulu !== p.nom && renommerDocument(dealId, p.id, voulu)?.ok !== false) { p.nom = voulu; renommees += 1; }
  }
  // Le nom validé devient aussi le nom proposé gardé : la Data Room, la colonne Source et le Drive disent le même.
  if (r.pieces.length) {
    const brutNoms = dealDe(dealId);
    const etatNoms = structuredClone(brutNoms.analyse_pieces || {});
    etatNoms.docs = etatNoms.docs || {};
    for (const p of r.pieces) if (etatNoms.docs[p.id]) etatNoms.docs[p.id] = { ...etatNoms.docs[p.id], nom_propose: p.nom };
    Records.update('Deal', brutNoms.id, { analyse_pieces: etatNoms });
  }
  const deal = dealDe(dealId);
  if (deal.test) return { ok: true, renommees, ranges: 0, test: true, erreurs: [], ...lireDepots(dealId) };
  const { comptesEquipe } = await import('../google-oauth.js');
  const comptes = comptesEquipe().filter((a) => a.peut_drive);
  const compte = comptes.find((a) => String(a.email).toLowerCase() === String(user?.email || '').toLowerCase())?.email || comptes[0]?.email || null;
  if (!compte && !drive) return { ok: false, renommees, error: `${renommees} pièce${renommees > 1 ? 's' : ''} renommée${renommees > 1 ? 's' : ''}, mais aucun compte Google de l'équipe n'autorise le Drive.` };
  const groupes = new Map();
  for (const p of r.pieces) {
    const doc = (deal.documents_espace || []).find((d) => d.id === p.id);
    let buffer = null;
    try { buffer = fs.readFileSync(path.join(uploadDir, path.basename(doc?.url || ''))); } catch { /* signalé plus bas */ }
    const sous = SOUS_DOSSIER[p.zone] || AUTRES;
    if (!groupes.has(sous)) groupes.set(sous, []);
    if (buffer) groupes.get(sous).push({ id: p.id, nom: p.nom, buffer, mime: doc?.mime || 'application/octet-stream' });
    else groupes.get(sous).push({ id: p.id, nom: p.nom, manquant: true });
  }
  const erreurs = [];
  for (const [, fichiers] of groupes) for (const f of fichiers.filter((x) => x.manquant)) erreurs.push(`${f.nom} : le fichier n'est plus sur le serveur`);
  const G = drive || (await import('../google-drive.js'));
  const fait = await G.rangerDataRoom(compte, {
    titre: nomDossierDrive(deal),
    dossierId: deal.drive_folder_id || null,
    groupes: [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sousDossier, fichiers]) => ({ sousDossier, fichiers: fichiers.filter((f) => !f.manquant) })),
    contexte: texteContexte(deal, toutes),
  });
  const frais = dealDe(dealId);
  const le = new Date().toISOString();
  Records.update('Deal', frais.id, {
    drive_folder_id: fait.folder_id,
    drive_folder_url: fait.folder_url,
    drive_range_le: le,
    documents_espace: (frais.documents_espace || []).map((d) => (fait.liens[d.id] ? { ...d, drive_file_id: fait.liens[d.id].drive_file_id, drive_url: fait.liens[d.id].drive_url, drive_copie_le: d.drive_copie_le || le, drive_range_le: le } : d)),
  });
  const tous = [...erreurs, ...(fait.erreurs || [])];
  if (tous.length) console.warn(`[data-room] Drive ${dealId} : ${tous.join(' ; ')}`);
  return { ok: true, renommees, folder_url: fait.folder_url, ranges: Object.keys(fait.liens).length, erreurs: tous, ...lireDepots(dealId) };
}

/**
 * Lance la lecture des seules pièces jamais lues (ou en échec), sur la grille de leur zone : une pièce reçue après
 * coup (les PV d'AG arrivés une semaine plus tard) ne relance pas l'analyse des autres (29 oct. 2026, Jules). Une
 * pièce déjà lue à qui manquent les informations du Bien ne relit que celles-là.
 */
export function aLire(dealId) {
  const brut = dealDe(dealId);
  const d = lireDepots(dealId);
  if (!brut || !d) return null;
  const lisibles = new Set(TYPES.filter((t) => grilleDe(t.grille)).map((t) => t.id));
  const etat = brut.analyse_pieces?.docs || {};
  const pieces = d.emplacements.filter((e) => lisibles.has(e.id)).flatMap((e) => e.documents.map((p) => ({ ...p, zone: e.id })));
  const nouvelles = pieces.filter((p) => !etat[p.id]?.extraction || etat[p.id].extraction.statut === 'erreur');
  const completer = pieces
    .filter((p) => etat[p.id]?.extraction?.statut === 'fait')
    .map((p) => ({ ...p, manque: (CRITERES_BIEN[p.zone] || []).map((c) => c.id).filter((id) => !(id in (etat[p.id].valeurs || {}))) }))
    .filter((p) => p.manque.length);
  return { pieces, nouvelles, completer, lues: pieces.length - nouvelles.length };
}

export async function lancerAnalyse(dealId, { uploadDir, user } = {}) {
  if (!piecesRangees(dealId, user)) return { ok: false, error: 'Dossier introuvable' };
  const a = aLire(dealId);
  for (const p of a.nouvelles) enfiler(dealId, p.id, { uploadDir, user });
  for (const p of a.completer) enfiler(dealId, p.id, { uploadDir, user, seulement: p.manque });
  // Les autres pièces (1er déc. 2026, Jules : « il faut que le système fonctionne pour tous les documents ») : celles
  // qu'aucune grille ne lit partent au résumé et au tableau, si elles n'en ont pas encore.
  const L = await import('./lecture-libre.js');
  const libres = (L.piecesLibres(dealId) || []).filter((p) => !p.libre || p.libre.statut === 'erreur');
  for (const p of libres) L.enfilerLibre(dealId, p.id, { uploadDir, user });
  // L'onglet où regarder ensuite : celui de la première pièce nouvelle (un PV mène à Copropriété), sinon Autres.
  const onglet = a.nouvelles.map((p) => ongletDuType(p.zone)).find(Boolean) || (libres.length ? `libre:${libres[0].zone}` : null);
  suivreAnalyse(dealId, [...a.nouvelles, ...a.completer, ...libres].map((p) => p.id), { user, onglet });
  return { ok: true, lancees: a.nouvelles.length + libres.length, completees: a.completer.length, deja: a.lues, onglet };
}

// La pastille de l'analyse en cours (1er déc. 2026, Jules : « une notification en bas à gauche : votre dossier est en train
// d'être analysé, le nombre de pièces analysées sur le total, qui augmente petit à petit, un rond autour en couleur
// système ; quand c'est fini, un check ; on clique, on va dessus »). L'analyse lancée est retenue sur le dossier
// (`analyse_suivie` : qui, quelles pièces) ; l'avancement se lit sur l'état de lecture de chaque pièce.

/** Retient les pièces parties à la lecture ; une analyse encore en cours s'agrandit des nouvelles. */
export function suivreAnalyse(dealId, ids, { user = null, onglet = null } = {}) {
  const brut = dealDe(dealId);
  if (!brut || !ids.length || !user?.email) return;
  const avant = brut.analyse_suivie && !brut.analyse_suivie.ferme && !avancementAnalyse(brut).fini ? brut.analyse_suivie : null;
  Records.update('Deal', brut.id, {
    analyse_suivie: { par: String(user.email).toLowerCase(), le: avant?.le || new Date().toISOString(), ids: [...new Set([...(avant?.ids || []), ...ids])], onglet: avant?.onglet || onglet || null, ferme: false },
  }, { garderDate: true });
}

const FINIS = new Set(['fait', 'erreur']);
/** Pure : où en est l'analyse retenue d'un dossier : { total, lues, erreurs, fini }. Une pièce retirée depuis ne compte plus. */
export function avancementAnalyse(deal) {
  const s = deal?.analyse_suivie;
  if (!s) return { total: 0, lues: 0, erreurs: 0, fini: true };
  const presents = new Set((deal.documents_espace || []).map((d) => d.id));
  const docs = deal.analyse_pieces?.docs || {};
  const ids = (s.ids || []).filter((id) => presents.has(id));
  const etat = (id) => docs[id]?.libre?.statut || docs[id]?.extraction?.statut || null;
  const lues = ids.filter((id) => FINIS.has(etat(id))).length;
  return { total: ids.length, lues, erreurs: ids.filter((id) => etat(id) === 'erreur').length, fini: lues >= ids.length };
}

/** Les analyses lancées par cette personne et pas encore fermées, pour la pastille. */
export function analysesSuivies(email) {
  const moi = String(email || '').toLowerCase();
  if (!moi) return [];
  return Records.list('Deal')
    .filter((d) => d.analyse_suivie && !d.analyse_suivie.ferme && d.analyse_suivie.par === moi)
    .map((d) => ({ deal_id: d.deal_id, nom: d.nom || d.deal_id, le: d.analyse_suivie.le, onglet: d.analyse_suivie.onglet || null, ...avancementAnalyse(d) }))
    .filter((a) => a.total > 0)
    .sort((a, b) => String(b.le).localeCompare(String(a.le)));
}

/** La pastille fermée (vue une fois finie). */
export function fermerAnalyseSuivie(dealId) {
  const brut = dealDe(dealId);
  if (!brut?.analyse_suivie) return false;
  Records.update('Deal', brut.id, { analyse_suivie: { ...brut.analyse_suivie, ferme: true } }, { garderDate: true });
  return true;
}

/**
 * Analyser une seule pièce (10 nov. 2026, Jules : « on importe un fichier dans la data room, on peut analyser ce
 * document sans toucher aux autres lignes ») : elle seule part à la lecture, sur la grille de sa zone. Ce qu'elle lit
 * remplit les lignes vides ; une ligne déjà remplie ou décidée à la main ne change pas (lireGrille, analyse-pieces.js).
 */
export function analyserUnePiece(dealId, docId, { uploadDir, user, lire } = {}) {
  const r = piecesRangees(dealId, user);
  if (!r) return { ok: false, error: 'Dossier introuvable' };
  const p = r.pieces.find((x) => x.id === docId);
  if (!p) return { ok: false, error: 'Pièce introuvable' };
  // Une pièce sans grille se lit en résumé et tableau (1er déc. 2026, lecture-libre.js).
  if (!grilleDe(TYPES.find((t) => t.id === p.zone)?.grille) && !['photos', 'fiche'].includes(p.zone)) {
    import('./lecture-libre.js').then((L) => L.enfilerLibre(dealId, docId, { uploadDir, user })).catch(() => {});
    return { ok: true, onglet: `libre:${p.zone}` };
  }
  if (!grilleDe(TYPES.find((t) => t.id === p.zone)?.grille)) return { ok: false, error: `« ${p.zone_titre} » ne se lit pas : rangez la pièce dans l'emplacement de son type.` };
  enfiler(dealId, docId, { uploadDir, user, ...(lire ? { lire } : {}) });
  return { ok: true, onglet: ongletDuType(p.zone) };
}

/**
 * Le transfert d'un mail (2 nov. 2026, Jules : « l'IA va chercher ses documents, les met dans la Data Room, les range
 * dans le Drive et lance l'analyse ») : pour les pièces `ids` qui viennent d'arriver, les trois gestes de la Data Room
 * à la suite, sans relecture des noms (le transfert est la décision). Le Drive qui échoue n'empêche pas l'analyse.
 */
export async function rangerEtAnalyser(dealId, ids = [], { uploadDir, user, drive = null, sansDrive = false, proposer } = {}) {
  if (!ids.length) return { ok: true, nommees: 0, drive: null, lancees: 0 };
  const noms = await proposerNoms(dealId, { uploadDir, user, seulement: ids, ...(proposer ? { proposer } : {}) });
  let rangement = null;
  if (!sansDrive) {
    try {
      const r = await rangerDansDrive(dealId, {}, { uploadDir, user, drive, seulement: ids });
      rangement = r.ok ? { ok: true, folder_url: r.folder_url || null, ranges: r.ranges || 0, test: !!r.test } : { ok: false, erreur: r.error };
    } catch (e) {
      rangement = { ok: false, erreur: e?.message || String(e) };
    }
  }
  const a = await lancerAnalyse(dealId, { uploadDir, user });
  return { ok: true, nommees: noms.ok ? noms.proposes : 0, drive: rangement, lancees: a.ok ? a.lancees : 0 };
}
