// Une offre à faire signer sur Yousign (8 déc. 2026, Jules : « mettre le bon signataire, la bonne case au bon endroit, et
// qu'on ait juste à dire ok » ; « vraiment, je veux que ça n'envoie rien »). Ici, ce qu'il faut pour préparer la demande :
// l'acquéreur et ses mails connus du CRM, la lettre en PDF et la place de sa signature. L'extension remplit Yousign dans la
// session de la personne (extensions/klocka/yousign.js) et s'arrête avant l'envoi. Klocka n'a ni compte ni mot de passe Yousign.

import { Records } from './db.js';
import { ENTITE, fichierDe, modeleDe } from './offres.js';

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9@.+_-]+/g, ' ').trim();
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Pure : « Olivier LUCCIONI » → { prenom, nom } ; les mots en capitales font le nom, sinon tout ce qui suit le premier mot. */
export function prenomEtNom(complet) {
  const mots = String(complet || '').replace(/^(m\.|mr|mme|monsieur|madame)\s+/i, '').trim().split(/\s+/).filter(Boolean);
  if (mots.length < 2) return { prenom: '', nom: mots[0] || '' };
  const capitales = mots.filter((m) => m.length > 1 && m === m.toUpperCase() && /\p{L}/u.test(m));
  if (capitales.length && capitales.length < mots.length) return { prenom: mots.filter((m) => !capitales.includes(m)).join(' '), nom: capitales.join(' ') };
  return { prenom: mots[0], nom: mots.slice(1).join(' ') };
}

/** Pure : les mails des fiches qui portent tous les mots du nom, une fois chacun. */
export function mailsPour(complet, lignes = []) {
  const mots = norm(complet).split(' ').filter((m) => m.length > 1);
  if (mots.length < 2) return [];
  const vus = new Map();
  for (const l of lignes) {
    const noms = norm(l.nom).split(' ');
    if (!mots.every((m) => noms.includes(m))) continue;
    for (const v of Object.values(l.colonnes || {})) for (const m of String(v || '').match(MAIL) || []) if (!vus.has(m.toLowerCase())) vus.set(m.toLowerCase(), { email: m.toLowerCase(), fiche: l.nom, tableau: l.tableau || null });
  }
  return [...vus.values()].slice(0, 5);
}

/**
 * Pure : la place de la signature de l'acquéreur, en points depuis le haut à gauche de la page. `pages` : les morceaux de
 * texte de chaque page ({ t, x, y }, y depuis le haut). Le repère est « Bon pour accord » à gauche, au-dessus du cadre ;
 * Chromium coupe le texte en morceaux, on recolle donc la ligne sans ses espaces. Sans repère : null, la personne pose la case.
 */
export function placeSignature(pages = [], { modele = 'classique', largeurPage = 595 } = {}) {
  for (let n = pages.length - 1; n >= 0; n -= 1) {
    const lignes = new Map();
    for (const m of pages[n]) if (m.x < largeurPage / 2) { const k = Math.round(m.y); lignes.set(k, [...(lignes.get(k) || []), m]); }
    for (const [y, morceaux] of [...lignes].sort((a, b) => b[0] - a[0])) {
      const tri = morceaux.sort((a, b) => a.x - b.x);
      if (!/^bonpouraccord/.test(norm(tri.map((m) => m.t).join('')).replace(/ /g, ''))) continue;
      const x = Math.min(...tri.filter((m) => m.t.trim()).map((m) => m.x));
      // Le cadre du classique commence 14 points sous la ligne et fait 238 sur 79 ; la case de Yousign, 184 sur 80, au milieu.
      return { page: n + 1, x: Math.round(x + 27), y: Math.round(y + (modele === 'menthe' ? 3 : 14)), largeur: 184, hauteur: 80 };
    }
  }
  return null;
}

async function textesDuPdf(contenu) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(contenu) }).promise;
  try {
    const pages = [];
    let largeur = 595; let hauteur = 842;
    for (let n = 1; n <= doc.numPages; n += 1) {
      const p = await doc.getPage(n);
      const v = p.getViewport({ scale: 1 });
      largeur = v.width; hauteur = v.height;
      pages.push((await p.getTextContent()).items.map((i) => ({ t: i.str || '', x: i.transform[4], y: v.height - i.transform[5] })));
    }
    return { pages, largeur, hauteur };
  } finally { await doc.destroy(); }
}

// Clients et prospects relus au plus toutes les cinq minutes : deux tableaux entiers du CRM, plusieurs secondes.
let garde = { le: 0, lignes: null };
async function fichesDuCrm() {
  if (garde.lignes && Date.now() - garde.le < 5 * 60 * 1000) return garde.lignes;
  const { mondayConfigure, TABLEAUX, lireTableau } = await import('./monday.js');
  if (!mondayConfigure()) return [];
  const parts = await Promise.all([['investisseurs', 'Clients'], ['prospects', 'Prospects']].filter(([k]) => TABLEAUX[k]).map(async ([k, t]) => (await lireTableau(TABLEAUX[k])).map((x) => ({ nom: x.nom, colonnes: x.colonnes, tableau: t }))));
  garde = { le: Date.now(), lignes: parts.flat() };
  return garde.lignes;
}

/** L'acquéreur d'une offre et les mails que le CRM lui connaît, à vérifier avant d'ouvrir Yousign. */
export async function signataireDe(id, { lire = null } = {}) {
  const l = Records.get(ENTITE, id);
  if (!l) return null;
  const nom = l.champs?.acquereur_nom || '';
  let mails = [];
  try {
    const lignes = await (lire ? lire() : fichesDuCrm());
    mails = mailsPour(nom, lignes);
  } catch (e) { console.warn('[signature] CRM non lu :', e?.message || e); }
  return { loi_id: id, adresse: l.champs?.adresse_bien || null, acquereur: nom || null, ...prenomEtNom(nom), mails };
}

/** La lettre en PDF et la place de la signature dans CE fichier-là. */
export async function lettreASigner(id, { base = null } = {}) {
  const l = Records.get(ENTITE, id);
  if (!l) return null;
  const f = await fichierDe(id, 'pdf', { base });
  let place = null; let page = { largeur: 595, hauteur: 842 };
  try {
    const t = await textesDuPdf(f.contenu);
    page = { largeur: t.largeur, hauteur: t.hauteur };
    place = placeSignature(t.pages, { modele: modeleDe(l) || 'classique', largeurPage: t.largeur });
  } catch (e) { console.warn('[signature] place non trouvée :', e?.message || e); }
  return { nom: f.nom, pdf: Buffer.from(f.contenu).toString('base64'), place, page };
}
