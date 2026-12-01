// La lecture des autres pièces (1er déc. 2026, Jules : « sur les documents qu'on n'a pas mis sous forme de tableau, comme
// Gemini : à gauche le document, à droite le résumé direct. Pas besoin d'envoyer de message. Ça va créer un tableau. Un
// onglet Autres avec les tableaux, en haut de chacun Voir le résumé » ; puis « il faut que le système fonctionne pour
// tous les projets et documents »).
//
// Toute pièce de la Data Room qu'aucune grille ne lit (un type ajouté par l'analyste, « Sans type », les plans) se lit
// d'une façon générale : un résumé court, et un tableau des faits qui comptent pour un investissement en murs
// commerciaux, chaque ligne avec sa page et sa citation, retrouvées dans le texte comme pour les grilles. Les lignes
// que l'analyste a vérifiées ou écrites ne bougent pas à la relecture. Rien ne part seul : « Analyser », comme les
// autres pièces. L'état vit dans analyse_pieces.docs[id].libre.

import { Records } from '../db.js';
import { lireDepots, pagesDuTexte, trouverPage, ZONES_SANS_LECTURE } from './analyse-pieces.js';

const dealDe = (dealId) => Records.findBy('Deal', 'deal_id', dealId) || null;
export const zoneLibre = (zone) => !!zone && !zone.lue && !ZONES_SANS_LECTURE.has(zone.id);

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const court = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Les pièces lues de cette façon, chacune avec sa zone, son état de lecture et ce qu'elle a donné. */
export function piecesLibres(dealId) {
  const d = lireDepots(dealId);
  const brut = dealDe(dealId);
  if (!d || !brut) return null;
  const etat = brut.analyse_pieces?.docs || {};
  return d.emplacements.filter(zoneLibre).flatMap((z) => z.documents.map((p) => ({ ...p, zone: z.id, zone_titre: z.titre, libre: etat[p.id]?.libre || null })));
}

function majLibre(dealId, docId, fn) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const ap = structuredClone(brut.analyse_pieces || {});
  ap.docs = ap.docs || {};
  const d = ap.docs[docId] || (ap.docs[docId] = { type: null, valeurs: {}, questions: [] });
  if (fn(d) === false) return null;
  Records.update('Deal', brut.id, { analyse_pieces: ap });
  return d.libre;
}

export const consigneLibre = ({ nom, zone, contexte }) => [
  `Tu lis « ${nom} », une pièce d'un dossier d'investissement en murs commerciaux, rangée par l'analyste dans « ${zone} ».`,
  contexte ? `Ce que l'analyste en dit : « ${contexte} »` : null,
  `L'analyste ne veut pas ouvrir le document : dis-lui ce qu'il contient et ce qui compte pour l'investisseur.`,
  `Rends en JSON :`,
  `- "titre" : ce qu'est le document, en quelques mots (« Plan du rez-de-chaussée », « Attestation d'assurance du locataire », « État locatif ») ;`,
  `- "resume" : cinq phrases courtes au plus, en français simple, une par ligne, commençant par « - » : de quoi il s'agit, qui sont les parties, les chiffres et dates qui comptent, ce qui doit alerter (risque, échéance, montant anormal, contradiction) ;`,
  `- "lignes" : le tableau des faits utiles, 4 à 15 lignes, chacune { "libelle": court (« Surface », « Assureur », « Échéance »), "valeur": telle que le document la donne, "page": la page où elle se lit (les marques « --- page N --- » la donnent quand elles sont là), "citation": la phrase du document qui la prouve, mot pour mot, 200 caractères au plus }.`,
  `N'invente rien : ce que le document ne dit pas n'a pas de ligne.`,
].filter(Boolean).join('\n');

/** La réponse du modèle, ramenée à un titre, un résumé et des lignes propres. */
export function lireReponseLibre(brut) {
  const texte = typeof brut === 'string' ? brut : JSON.stringify(brut || {});
  const a = texte.indexOf('{');
  const b = texte.lastIndexOf('}');
  if (a === -1 || b <= a) throw new Error("Le modèle n'a pas rendu de réponse lisible.");
  const o = JSON.parse(texte.slice(a, b + 1));
  const resume = Array.isArray(o.resume) ? o.resume.map((x) => `- ${court(x, 400).replace(/^-\s*/, '')}`).join('\n') : String(o.resume || '').trim().slice(0, 2500);
  const lignes = (Array.isArray(o.lignes) ? o.lignes : [])
    .map((l) => ({ libelle: court(l?.libelle, 80), valeur: String(l?.valeur ?? '').trim().slice(0, 1000), page: Number(l?.page) > 0 ? Math.round(Number(l.page)) : null, citation: court(l?.citation, 400) || null }))
    .filter((l) => l.libelle && l.valeur)
    .slice(0, 20);
  return { titre: court(o.titre, 120), resume, lignes };
}

async function lireParDefaut({ buffer, mimetype, nom, prompt }) {
  const { generateFromDocument } = await import('../llm.js');
  return generateFromDocument({ buffer, mimetype, nom, prompt: `${prompt}\nRéponds UNIQUEMENT en JSON : {"titre": "...", "resume": "...", "lignes": [{"libelle": "...", "valeur": "...", "page": 1, "citation": "..."}]}` });
}

/** Lit une pièce : résumé et tableau. Les lignes vérifiées ou écrites par l'analyste restent telles quelles. */
export async function lireLibre(dealId, docId, { uploadDir, user = null, lire = lireParDefaut } = {}) {
  const p = (piecesLibres(dealId) || []).find((x) => x.id === docId);
  if (!p) return { ok: false, error: 'Cette pièce ne se lit pas ici.' };
  const { chargerPiece } = await import('./espace.js');
  const piece = chargerPiece(dealId, docId, uploadDir);
  if (!piece?.buffer) {
    majLibre(dealId, docId, (d) => { d.libre = { ...(d.libre || {}), statut: 'erreur', erreur: "Le fichier n'est plus sur le serveur : déposez-le à nouveau.", le: new Date().toISOString() }; });
    return { ok: false, error: "Le fichier n'est plus sur le serveur." };
  }
  majLibre(dealId, docId, (d) => { d.libre = { ...(d.libre || {}), statut: 'en_cours', erreur: null, le: new Date().toISOString() }; });
  try {
    const { mesurer } = await import('../llm-couts.js');
    const prompt = consigneLibre({ nom: p.nom_propose || p.nom, zone: p.zone_titre, contexte: p.contexte });
    const { resultat } = await mesurer({ operation: "résumé d'une pièce", par: user?.email || null, sur: dealId, libelle: piece.nom }, () =>
      lire({ buffer: piece.buffer, mimetype: piece.mimetype || 'application/pdf', nom: piece.nom, prompt }));
    const lu = lireReponseLibre(resultat);
    let pages = null;
    if (piece.mimetype === 'application/pdf') {
      const { coucheTexteDuPdf } = await import('./ingest.js');
      const couche = await coucheTexteDuPdf(piece.buffer).catch(() => null);
      pages = couche ? pagesDuTexte(couche.texte) : null;
    }
    const nouvelles = lu.lignes.map((l, i) => ({ id: `l${Date.now().toString(36)}${i}`, ...l, ...(pages ? trouverPage(pages, l.citation, l.page) : { verifiee: null }), statut: 'ia' }));
    majLibre(dealId, docId, (d) => {
      // Une ligne décidée par l'analyste reste ; la lecture n'ajoute que ce qu'elle ne couvre pas déjà.
      const gardees = (d.libre?.lignes || []).filter((l) => l.statut === 'verifie' || l.main);
      const pris = new Set(gardees.map((l) => norm(l.libelle)));
      d.libre = { statut: 'fait', le: new Date().toISOString(), par: user?.email || null, titre: lu.titre, resume: lu.resume, erreur: null, lignes: [...gardees, ...nouvelles.filter((l) => !pris.has(norm(l.libelle)))] };
    });
    return { ok: true };
  } catch (e) {
    majLibre(dealId, docId, (d) => { d.libre = { ...(d.libre || {}), statut: 'erreur', erreur: String(e?.message || e).slice(0, 300), le: new Date().toISOString() }; });
    return { ok: false, error: String(e?.message || e) };
  }
}

// Une file à deux lectures à la fois : une Data Room de vingt pièces ne lance pas vingt appels d'un coup.
const file = [];
let actives = 0;
export function enfilerLibre(dealId, docId, opts = {}) {
  if (file.some((t) => t.dealId === dealId && t.docId === docId)) return;
  majLibre(dealId, docId, (d) => { d.libre = { ...(d.libre || {}), statut: 'en_attente', erreur: null, le: new Date().toISOString() }; });
  file.push({ dealId, docId, opts });
  tourner();
}
function tourner() {
  while (actives < 2 && file.length) {
    const t = file.shift();
    actives += 1;
    lireLibre(t.dealId, t.docId, t.opts).catch((e) => console.warn(`[lecture-libre] ${e?.message || e}`)).finally(() => { actives -= 1; tourner(); });
  }
}

/** Au démarrage : les lectures laissées en route reprennent. */
export function reprendreLibres(uploadDir) {
  let n = 0;
  for (const d of Records.list('Deal')) {
    for (const [docId, x] of Object.entries(d.analyse_pieces?.docs || {})) {
      if (['en_attente', 'en_cours'].includes(x.libre?.statut)) { enfilerLibre(d.deal_id, docId, { uploadDir }); n += 1; }
    }
  }
  return n;
}

/** L'onglet Autres : chaque pièce, son résumé et son tableau. */
export function lireAutres(dealId) {
  const pieces = piecesLibres(dealId);
  if (!pieces) return null;
  return {
    pieces: pieces.map((p) => ({ id: p.id, nom: p.nom_propose || p.nom, url: p.url, mime: p.mime, zone: p.zone, zone_titre: p.zone_titre, libre: p.libre })),
    en_lecture: pieces.filter((p) => ['en_attente', 'en_cours'].includes(p.libre?.statut)).length,
  };
}

/** Le geste de l'analyste sur une ligne : écrire la valeur, la vérifier ou revenir à la lecture, la renommer, l'ajouter, la retirer. */
export function deciderLigneLibre(dealId, docId, ligneId, { action, valeur, libelle } = {}, user = null) {
  if (!(piecesLibres(dealId) || []).some((p) => p.id === docId)) return { ok: false, error: 'Pièce introuvable' };
  let erreur = null;
  majLibre(dealId, docId, (d) => {
    d.libre = d.libre || { statut: null, lignes: [] };
    d.libre.lignes = d.libre.lignes || [];
    if (action === 'ajouter') { d.libre.lignes.push({ id: `m${Date.now().toString(36)}`, libelle: court(libelle, 80) || '', valeur: '', page: null, citation: null, verifiee: null, statut: 'verifie', main: true, par: user?.email || null }); return; }
    const l = d.libre.lignes.find((x) => x.id === ligneId);
    if (!l) { erreur = 'Ligne introuvable'; return false; }
    if (action === 'retirer') { d.libre.lignes = d.libre.lignes.filter((x) => x.id !== ligneId); return; }
    if (action === 'valeur') Object.assign(l, { valeur: String(valeur ?? '').trim().slice(0, 1000), statut: 'verifie', main: true, par: user?.email || null });
    else if (action === 'libelle') l.libelle = court(libelle, 80);
    else if (action === 'statut') Object.assign(l, { statut: l.statut === 'verifie' ? 'ia' : 'verifie', par: user?.email || null });
    else { erreur = 'Geste inconnu'; return false; }
  });
  return erreur ? { ok: false, error: erreur } : { ok: true };
}
