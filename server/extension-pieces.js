// Les pièces jointes du mail ouvert dans Gmail (30 nov. 2026, Jules : « mets en place la une » : lire une pièce jointe
// depuis l'extension). Un compromis, un acte, une offre de prêt, un bail reçus en PDF : l'assistant de l'extension les
// lit (le texte du PDF, page par page) et s'en sert avec le dossier reconnu du fil (server/extension-dossier.js) pour
// écrire les observations au client ou au notaire, comparer à la LOI et à notre analyse, relever un taux. Sur demande,
// il range la pièce dans le dossier du bien : le même dépôt que l'écran (deposerDocument), qui la classe et la fait lire
// par l'analyse des pièces. Le fichier vient de Gmail par l'accès de lecture de la boîte connectée, jamais du navigateur.

import { Records } from './db.js';

const propre = (t, n) => String(t ?? '').replace(/\r/g, '').trim().slice(0, n);
const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// Ce qu'une lecture rend au modèle : de quoi lire un compromis d'une trentaine de pages d'un coup.
export const LIMITE_LECTURE = 60000;
// Les pièces d'un fil, gardées dix minutes : la liste puis la lecture ne refont pas l'appel à Gmail.
const CACHE = new Map();
const DUREE_CACHE = 10 * 60 * 1000;

export const OUTILS_PIECES = [
  {
    name: 'lire_piece_jointe',
    description: "Lit une pièce jointe du mail ouvert dans Gmail (compromis, acte, offre de prêt, bail, diagnostic, PV d'AG…) : le texte du PDF, page par page (« --- page 3 --- »). Sans `nom`, rend la liste des pièces du fil. Un long document se lit par morceaux avec `pages` (« 21-40 »). Pour répondre à une question sur la pièce, écrire des observations au client ou au notaire, la comparer à la LOI, au dossier ou à notre analyse des pièces : cite la page. Seulement dans Gmail, un mail ouvert.",
    input_schema: {
      type: 'object',
      properties: {
        nom: { type: 'string', description: 'le nom du fichier, tel que dans la liste des pièces (un morceau du nom suffit)' },
        pages: { type: 'string', description: 'facultatif : les pages à lire, « 1-20 », « 5 », « 30-45 »' },
      },
    },
  },
  {
    name: 'ranger_piece_jointe',
    description: "Range des pièces jointes du mail ouvert dans la Data Room d'un dossier Klocka : chacune dans sa case (bail, diagnostic, taxe foncière, PV…), puis lue par notre analyse des pièces. Depuis l'extension, l'écran le fait sous les yeux de la personne. Seulement quand elle le demande (« range-le », « mets ces documents dans la data room »). `nom` pour une pièce, `noms` pour quelques-unes, rien pour toutes. `deal_id` : le dossier du bien reconnu dans le fil, ou trouvé par chercher_dossier.",
    input_schema: {
      type: 'object',
      properties: {
        nom: { type: 'string', description: 'le nom du fichier' },
        noms: { type: 'array', items: { type: 'string' }, description: 'plusieurs fichiers' },
        deal_id: { type: 'string', description: 'le dossier où les ranger' },
      },
      required: ['deal_id'],
    },
  },
];
OUTILS_PIECES.push({
  name: 'mettre_dans_le_drive',
  description: "Range les pièces jointes du mail ouvert dans le Google Drive du bien (« mets ces documents dans le Drive », « rentre ça dans le Drive », « range la data room »). Trouve ou crée le bon dossier « ADRESSE - VILLE » dans Klocka Projets, lit chaque pièce, la nomme et la met dans son sous-dossier (Bail, Diagnostics, PV d'AG…). Part tout de suite : l'écran montre le Drive se remplir, puis demande s'il faut aussi les mettre dans la plateforme. Toutes les pièces du fil par défaut ; `noms` pour quelques-unes seulement ; `deal_id` si la personne nomme un dossier Klocka. Jamais si elle dit de ne pas les y mettre. Pas pour une seule pièce à mettre dans un dossier Klocka sans Drive : ranger_piece_jointe.",
  input_schema: { type: 'object', properties: { noms: { type: 'array', items: { type: 'string' }, description: 'facultatif : seulement ces pièces' }, deal_id: { type: 'string', description: 'facultatif : le dossier Klocka de ce bien' } } },
});
const NOMS = new Set(OUTILS_PIECES.map((o) => o.name));
export const estOutilPiece = (nom) => NOMS.has(nom);
export const LIBELLES_PIECES = {
  lire_piece_jointe: (i) => (i?.nom ? `Je lis la pièce jointe « ${propre(i.nom, 60)} »${i.pages ? `, pages ${propre(i.pages, 12)}` : ''}` : 'Je regarde les pièces jointes du mail'),
  mettre_dans_le_drive: () => 'Je prends les pièces du mail pour le Drive',
  ranger_piece_jointe: (i) => `Je range « ${propre(i?.nom, 60)} » dans le dossier`,
};

/** Pure : la boîte ouverte peut-elle être lue pour cette personne ? La sienne, une boîte qu'elle a connectée, ou admin. */
export function peutLireLaBoite(compte, user) {
  if (!compte || !user?.email) return false;
  const moi = String(user.email).toLowerCase();
  return compte.email === moi || String(compte.owner_email || '').toLowerCase() === moi || user.role === 'admin';
}

/** Pure : la pièce qui répond à un nom (exact, puis contenu, accents et casse oubliés). */
export function trouverPiece(pieces = [], nom = '') {
  const n = sansAccent(nom);
  if (!n) return null;
  return pieces.find((p) => sansAccent(p.nom) === n) || pieces.find((p) => sansAccent(p.nom).includes(n)) || pieces.find((p) => n.includes(sansAccent(p.nom).replace(/\.[a-z0-9]+$/, ''))) || null;
}

/** Pure : « 3 », « 1-20 », « 21 à 40 » en bornes (1-indexées) ; null si rien de lisible. */
export function bornesDePages(pages, total) {
  const m = /^\s*(\d+)\s*(?:[-àa]\s*(\d+))?\s*$/.exec(String(pages ?? ''));
  if (!m) return null;
  const debut = Math.max(1, Number(m[1]));
  const fin = Math.min(total || Infinity, Math.max(debut, Number(m[2] || m[1])));
  return { debut, fin };
}

/** Pure : les pages d'un PDF en un texte borné ; dit jusqu'où on a lu, pour la suite. */
export function texteDesPages(pages = [], { debut = 1, fin = pages.length, limite = LIMITE_LECTURE } = {}) {
  let texte = '';
  let derniere = debut - 1;
  for (let i = debut; i <= Math.min(fin, pages.length); i += 1) {
    const bloc = `--- page ${i} ---\n${String(pages[i - 1] || '').trim()}\n`;
    if (texte && texte.length + bloc.length > limite) break;
    texte += bloc.length > limite ? `${bloc.slice(0, limite)}\n(page coupée)\n` : bloc;
    derniere = i;
  }
  return { texte, lues: derniere >= debut ? `${debut}-${derniere}` : null, reste: derniere < pages.length ? `${derniere + 1}-${pages.length}` : null };
}

/** Les pièces du fil ouvert : lues dans Gmail (le fil, sinon ses messages, sinon une recherche par l'objet). */
export async function piecesDuFil(contexte, user, { gmail = null } = {}) {
  const G = gmail || await import('./gmail-inbox.js');
  const { storedAccount } = await import('./google-oauth.js');
  const adresse = String(contexte?.compte || '').toLowerCase();
  if (!adresse) return { ok: false, error: "Je ne vois pas quelle boîte Gmail est ouverte : recharge la page de Gmail." };
  const compte = storedAccount(adresse);
  if (!compte) return { ok: false, error: `La boîte ${adresse} n'est pas connectée à Klocka : connecte-la depuis le Dashboard (Mes boîtes), avec la lecture.` };
  if (!compte.peut_lire) return { ok: false, error: `La boîte ${adresse} est connectée sans la lecture des mails : reconnecte-la en autorisant la lecture.` };
  if (!peutLireLaBoite(compte, user)) return { ok: false, error: `La boîte ${adresse} n'est pas la tienne : seule la personne qui l'a connectée peut en lire les pièces.` };
  const cle = `${adresse}|${contexte.fil_id || ''}|${(contexte.messages_ids || []).join(',')}|${contexte.titre || ''}`;
  const vu = CACHE.get(cle);
  if (vu && Date.now() - vu.le < DUREE_CACHE) return { ok: true, adresse, pieces: vu.pieces };
  let mails = [];
  try {
    if (contexte.fil_id) mails = await G.lireFil(adresse, contexte.fil_id);
  } catch { mails = []; }
  if (!mails.length && contexte.messages_ids?.length) {
    for (const id of contexte.messages_ids.slice(-10)) { try { mails.push(await G.lireMessage(adresse, id)); } catch { /* un message de moins */ } }
  }
  if (!mails.length && contexte.titre) {
    try { mails = await G.chercherMessages(adresse, `subject:(${String(contexte.titre).replace(/[()"]/g, ' ').slice(0, 120)}) has:attachment newer_than:180d`, { max: 5 }); } catch { mails = []; }
  }
  const pieces = [];
  for (const m of mails) {
    for (const p of m.pieces_jointes || []) {
      if (!p.piece_id || !p.nom) continue;
      // Les logos et signatures des mails ne comptent pas.
      if (/^image\//.test(p.mime || '') && (p.taille || 0) < 60000) continue;
      pieces.push({ nom: p.nom, mime: p.mime || null, taille: p.taille || null, piece_id: p.piece_id, message_id: m.gmail_message_id, de: m.de || m.de_email || null, date: m.date || null });
    }
  }
  CACHE.set(cle, { le: Date.now(), pieces });
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  return { ok: true, adresse, pieces };
}

// Un scan transcrit une fois par pièce (le modèle relit le document en image) : les lectures suivantes, par morceaux de
// pages, reprennent ce texte sans repayer.
const TRANSCRITS = new Map();
export const PAGES_SCAN_MAX = 40;

/** Pure : un texte « --- page N --- » rendu en pages ; un texte sans marques fait une seule page. */
export function pagesDuTranscrit(texte) {
  const t = String(texte || '');
  const morceaux = t.split(/^-{3}\s*page\s*\d+\s*-{3}\s*$/im).map((x) => x.trim());
  const pages = morceaux[0] ? morceaux : morceaux.slice(1);
  return pages.filter((x, i) => x || i < pages.length - 1);
}

/** Un scan ou une photo transcrits par le modèle, page par page. */
async function transcrire(buffer, mime, nom, user, cle) {
  if (TRANSCRITS.has(cle)) return TRANSCRITS.get(cle);
  const { generateFromDocument } = await import('./llm.js');
  const { mesurer } = await import('./llm-couts.js');
  const consigne = `Transcris fidèlement tout le texte de ce document (${PAGES_SCAN_MAX} premières pages au plus), dans l'ordre, sans résumer ni commenter. Avant chaque page, une ligne « --- page N --- ». Les tableaux en lignes « libellé : valeur ». Ce qui est illisible : [illisible].`;
  const { resultat } = await mesurer({ operation: 'lire une pièce jointe scannée', par: user?.email || null }, () => generateFromDocument({ buffer, mimetype: mime, prompt: consigne, nom }));
  const pages = pagesDuTranscrit(resultat);
  TRANSCRITS.set(cle, pages);
  if (TRANSCRITS.size > 50) TRANSCRITS.delete(TRANSCRITS.keys().next().value);
  return pages;
}

/** Le texte d'un PDF, page par page ; [] s'il n'en a pas (un scan). */
async function pagesDuPdf(buffer) {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try { return ((await parser.getText()).pages || []).map((p) => p.text || ''); } finally { await parser.destroy().catch(() => {}); }
}

/** Un outil des pièces jointes, exécuté par le serveur pour l'assistant de l'extension. */
export async function executerPiece({ name, input = {} }, user, contexte = {}, { gmail = null, deposer = null, lirePdf = pagesDuPdf, lireScan = transcrire, surEtape = () => {}, ranger = null } = {}) {
  if (contexte?.canal !== 'mail' || !contexte?.fil) return { ok: false, error: "Il n'y a pas de mail ouvert dans Gmail : les pièces jointes se lisent depuis un mail ouvert." };
  const r = await piecesDuFil(contexte, user, { gmail });
  if (!r.ok) return r;
  const liste = r.pieces.map((p) => ({ nom: p.nom, type: p.mime, taille_ko: p.taille ? Math.round(p.taille / 1024) : null, de: p.de, le: p.date ? String(p.date).slice(0, 10) : null }));
  if (!r.pieces.length) return { ok: false, error: "Ce fil n'a pas de pièce jointe lisible dans Gmail.", pieces: [] };
  if (name === 'lire_piece_jointe' && !input.nom) return { ok: true, pieces: liste };
  if (name === 'mettre_dans_le_drive') {
    const voulus = Array.isArray(input.noms) ? input.noms.map((n) => trouverPiece(r.pieces, n)).filter(Boolean) : null;
    if (input.noms?.length && !voulus.length) return { ok: false, error: 'Aucune de ces pièces dans ce fil.', pieces: liste };
    const { lancerRangement } = await import('./extension-drive.js');
    const biens = contexte.dossier?.biens?.filter((b) => b.deal_id) || [];
    return lancerRangement({ user, adresse: r.adresse, pieces: voulus?.length ? voulus : r.pieces, mail: { objet: contexte.titre || '', texte: contexte.fil || '' }, vise: propre(input.deal_id, 80) || (biens.length === 1 ? biens[0].deal_id : null) }, { gmail, ranger });
  }
  // La Data Room sous les yeux (9 déc. 2026, Jules : « envoyer les documents dans la data room, ça doit prendre le contrôle de
  // l'écran ») : depuis l'extension, l'écran dépose chaque pièce dans sa case, puis lance la lecture.
  if (name === 'ranger_piece_jointe' && contexte.pilote) return versLaDataRoom(input, user, r);
  const piece = trouverPiece(r.pieces, input.nom);
  if (!piece) return { ok: false, error: `Pas de pièce « ${propre(input.nom, 80)} » dans ce fil.`, pieces: liste };
  const G = gmail || await import('./gmail-inbox.js');
  let buffer;
  try { buffer = await G.telechargerPieceJointe(r.adresse, piece.message_id, piece.piece_id); } catch (e) { return { ok: false, error: `Gmail n'a pas rendu la pièce : ${e?.message || e}` }; }

  if (name === 'ranger_piece_jointe') {
    const dealId = propre(input.deal_id, 80);
    const deal = dealId ? Records.findBy('Deal', 'deal_id', dealId) : null;
    if (!deal) return { ok: false, error: 'Dossier introuvable : chercher_dossier pour son identifiant.' };
    const D = deposer || (await import('./deal/deposer-document.js')).deposerDocument;
    const d = await D(dealId, { buffer, filename: piece.nom, mimetype: piece.mime || undefined }, { user });
    if (!d?.ok) return { ok: false, error: d?.error || "La pièce n'a pas été rangée." };
    return { ok: true, range: piece.nom, dossier: deal.nom || deal.titre || dealId, classee_comme: d.type || null, lien: `/Dossiers?deal_id=${dealId}` };
  }

  const pdf = /pdf/i.test(piece.mime || '') || /\.pdf$/i.test(piece.nom);
  const photo = /^image\/(jpeg|png|gif|webp)$/i.test(piece.mime || '');
  if (!pdf && !photo) {
    if (/^text\//.test(piece.mime || '')) return { ok: true, nom: piece.nom, texte: buffer.toString('utf8').slice(0, LIMITE_LECTURE) };
    return { ok: false, nom: piece.nom, error: `« ${piece.nom} » n'est ni un PDF ni une photo : je ne le lis pas ici. Rangé dans le dossier (ranger_piece_jointe), notre analyse des pièces le lit.` };
  }
  let pages = [];
  let scan = photo;
  if (pdf) {
    try { pages = await lirePdf(buffer); } catch (e) { return { ok: false, nom: piece.nom, error: `Le PDF ne se lit pas : ${e?.message || e}` }; }
    scan = !pages.filter((t) => String(t).trim().length > 40).length;
  }
  // Un scan (ou une photo) : le modèle le lit en image, une fois.
  if (scan) {
    if (!TRANSCRITS.has(`${piece.message_id}|${piece.piece_id}`)) surEtape(`C'est un scan : je le lis en image, une minute environ`);
    try { pages = await lireScan(buffer, pdf ? 'application/pdf' : piece.mime, piece.nom, user, `${piece.message_id}|${piece.piece_id}`); } catch (e) { return { ok: false, nom: piece.nom, error: `Le scan ne se lit pas : ${e?.message || e}` }; }
    if (!pages.length) return { ok: false, nom: piece.nom, error: `« ${piece.nom} » est un scan illisible.` };
  }
  const b = bornesDePages(input.pages, pages.length) || { debut: 1, fin: pages.length };
  const t = texteDesPages(pages, b);
  return { ok: true, nom: piece.nom, de: piece.de, le: piece.date ? String(piece.date).slice(0, 10) : null, ...(scan ? { scan: true, lu_en_image: 'transcrit par le modèle : un chiffre important se vérifie sur la pièce' } : {}), pages_total: pages.length, pages_lues: t.lues, pages_restantes: t.reste, texte: t.texte };
}

async function versLaDataRoom(input, user, r) {
  const dealId = propre(input.deal_id, 80);
  const deal = dealId ? Records.findBy('Deal', 'deal_id', dealId) : null;
  if (!deal || deal.archived) return { ok: false, error: 'Dossier introuvable : chercher_dossier pour son identifiant.' };
  const { piecesARanger } = await import('./extension-drive.js');
  const { suggestion, TYPES } = await import('./deal/analyse-pieces.js');
  const voulus = [input.nom, ...(Array.isArray(input.noms) ? input.noms : [])].filter(Boolean);
  const choisies = voulus.length ? voulus.map((n) => trouverPiece(r.pieces, n)).filter(Boolean) : piecesARanger(r.pieces);
  if (!choisies.length) return { ok: false, error: voulus.length ? 'Aucune de ces pièces dans ce fil.' : 'Aucune pièce à ranger dans ce fil (PDF, Word, Excel, photo).', pieces: r.pieces.map((p) => p.nom) };
  const deja = new Set((deal.documents_espace || []).map((d) => String(d.nom || '').toLowerCase()));
  const neuves = choisies.filter((p) => !deja.has(String(p.nom).toLowerCase()));
  const titre = deal.nom || deal.titre || 'le dossier';
  if (!neuves.length) return { ok: false, error: `Ces pièces sont déjà dans la Data Room de « ${titre} ».`, dire: `Ces pièces sont déjà dans la Data Room de « ${titre} ».` };
  const cases = new Set(TYPES.map((t) => t.id));
  const { creerMission } = await import('./extension-missions.js');
  const fiches = neuves.slice(0, 15).map((p) => ({ fichier: p.nom, mime: p.mime, piece: p }));
  const plan = { tache: 'pieces', deal_id: dealId, titre, pieces: fiches.map((f, i) => { const c = suggestion({ nom: f.fichier }); return { i, fichier: f.fichier, case: cases.has(c) ? c : 'autre' }; }), deja: choisies.length - neuves.length, memoire: `Pièces du mail versées dans la Data Room du dossier ${dealId}.` };
  return { ok: true, mission: creerMission(user, plan, { adresse: r.adresse, fiches }), tache: 'pieces', a_dire: "C'est parti à l'écran : Klocka s'ouvre, montre le travail, et sa réponse s'affiche ensuite dans le chat. N'ajoute rien, réponds seulement « ok »." };
}

/** Pure : la ligne de consigne sur les pièces jointes du mail ouvert, d'après ce que l'écran en montre. */
export function lignePieces(contexte = {}) {
  if (contexte.canal !== 'mail' || !contexte.fil) return '';
  const noms = (Array.isArray(contexte.pieces) ? contexte.pieces : []).map((n) => propre(n, 100)).filter(Boolean).slice(0, 20);
  return noms.length
    ? `Pièces jointes à l'écran dans ce fil : ${noms.map((n) => `« ${n} »`).join(', ')}. lire_piece_jointe les lit ; ranger_piece_jointe les range dans la Data Room d'un dossier Klocka, sur demande ; mettre_dans_le_drive les met toutes dans le Google Drive du bien (« mets ça dans le Drive »).`
    : "Si la personne parle d'une pièce jointe de ce fil, lire_piece_jointe la lit (sans nom : la liste) ; ranger_piece_jointe la range dans un dossier Klocka, sur demande ; mettre_dans_le_drive met les pièces dans le Google Drive du bien (« mets ça dans le Drive »).";
}
