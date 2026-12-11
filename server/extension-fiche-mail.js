// La fiche d'un mail rentrée depuis Gmail, sans quitter le mail (9 déc. 2026, Jules : « lorsqu'on ouvre un mail d'une fiche
// commerciale, une notification de l'extension : je rentre cette fiche dans l'application ? oui, non ; puis si oui : je
// préanalyse ? oui, non ; zéro friction »). La carte de Gmail (extensions/klocka/gmail-fiche.js) pose les deux questions.
// « Rentrer » crée le dossier et range la fiche dans la case « Fiche du bien » de sa Data Room, sans IA ; « Pré-analyser »
// lit la fiche dans ce même dossier (un appel au modèle, comme la pré-analyse de la plateforme), en fond. Le transfert à
// sourcing@ reste possible à côté.

import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { Records, CHEMIN_UPLOADS } from './db.js';

const propre = (t, n = 200) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const titreDe = (d) => d?.nom || d?.titre || d?.lots?.[0]?.synthese?.titre || 'ce dossier';
const dealDe = (id) => { const d = id ? Records.findBy('Deal', 'deal_id', propre(id, 80)) : null; return d && !d.archived && d.statut !== 'abandonne' ? d : null; };
const bas = (v) => String(v || '').trim().toLowerCase();
const EN_COURS = new Map();

/** Pure : le contexte que lit le serveur, depuis ce que la carte voit dans Gmail. */
export function contexteDeGmail(b = {}) {
  return {
    canal: 'mail', fil: 'Gmail', compte: bas(b.compte), fil_id: propre(b.fil_id, 80) || null,
    messages_ids: (Array.isArray(b.messages_ids) ? b.messages_ids : []).map((x) => propre(x, 80)).filter(Boolean).slice(-20),
    pieces: (Array.isArray(b.pieces) ? b.pieces : []).map((x) => propre(x, 160)).filter(Boolean).slice(0, 20),
    titre: propre(b.titre, 300),
  };
}

/** Le fil déjà rentré : on ne repose pas la question. Rien n'est lu dans Gmail ici. */
export function dejaRentree({ compte, fil_id } = {}) {
  if (!compte || !fil_id) return null;
  const m = Records.list('MailRecu').find((x) => bas(x.compte) === bas(compte) && x.thread_id === fil_id && x.deal_id);
  const d = dealDe(m?.deal_id);
  return d ? { deal_id: d.deal_id, titre: titreDe(d) } : null;
}

/** « Oui » : un dossier par fiche, la fiche dans sa Data Room, le mail relié ; rien n'est lu par le modèle. */
export async function rentrer(user, brut, { gmail = null, uploadDir = CHEMIN_UPLOADS } = {}) {
  const contexte = contexteDeGmail(brut);
  const T = await import('./extension-taches.js');
  const t = await T.fichesDuMail({}, user, contexte, { gmail });
  if (t.deja) return { ok: true, deja: { deal_id: t.deja.deal_id, titre: titreDe(t.deja) } };
  if (!t.ok) return t;
  return rentrerLesFiches(user, t, contexte, { gmail, uploadDir });
}

/** Les fiches déjà trouvées dans le mail (fichesDuMail) : un dossier chacune, la fiche dans sa Data Room, le mail relié. */
export async function rentrerLesFiches(user, t, contexte, { gmail = null, uploadDir = CHEMIN_UPLOADS } = {}) {
  const T = await import('./extension-taches.js');
  if (!t.fiches.length) return { ok: false, error: "Je ne trouve pas de fiche jointe à ce mail : rentre-la depuis l'assistant." };
  const G = gmail || await import('./gmail-inbox.js');
  const { creerCoquille } = await import('./deal/index.js');
  const { ajouterDocument } = await import('./deal/espace.js');
  const A = await import('./deal/analyse-pieces.js');
  const prenom = propre(user?.full_name, 60).split(' ')[0];
  const prive = { mail: t.mail, mail_id: t.garde?.id || null, fiches: t.fiches };
  const dossiers = [];
  for (const [i, f] of t.fiches.entries()) {
    const buffer = f.buffer || await G.telechargerPieceJointe(t.adresse, f.piece.message_id, f.piece.piece_id);
    const ext = (path.extname(f.fichier || '') || '.pdf').toLowerCase().slice(0, 6);
    const nomFichier = `${Date.now()}-${randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(uploadDir, nomFichier), buffer);
    const d = creerCoquille({ nom: T.nommeFiche(f) || propre(t.mail.objet, 90) || 'Nouveau dossier', responsables: prenom ? [prenom] : [], user });
    const doc = ajouterDocument(d.deal_id, { nom: f.fichier, url: `/uploads/${nomFichier}`, mime: f.mime || 'application/pdf', taille: buffer.length }, user);
    if (doc.ok) A.rangerPiece(d.deal_id, doc.document.id, 'fiche', user, { lire: false });
    await T.lierDossier(prive, { i, deal_id: d.deal_id, fini: false }, user);
    dossiers.push({ deal_id: d.deal_id, titre: titreDe(Records.findBy('Deal', 'deal_id', d.deal_id)), fichier: f.fichier });
  }
  // Le fil se reconnaît ensuite : la carte ne repose pas la question, la veille ne le rentre pas une seconde fois.
  if (prive.mail_id) Records.update('MailRecu', prive.mail_id, { deal_id: dossiers[0].deal_id, ...(dossiers.length > 1 ? { deal_ids: dossiers.map((x) => x.deal_id) } : {}), ...(contexte.fil_id && !Records.get('MailRecu', prive.mail_id)?.thread_id ? { thread_id: contexte.fil_id } : {}) });
  return { ok: true, dossiers };
}

/** « Je pré-analyse ? Oui » : chaque dossier lit sa fiche, en fond ; la carte suit avec etat(). */
export function preanalyser(user, ids = [], { analyser = null, uploadDir = CHEMIN_UPLOADS } = {}) {
  const lances = [];
  const travaux = [];
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 10)) {
    const deal = dealDe(id);
    if (!deal || EN_COURS.get(deal.deal_id)?.etat === 'en_cours') continue;
    const doc = (deal.documents_espace || []).find((x) => /^\/uploads\//.test(x.url || ''));
    if (!doc) { EN_COURS.set(deal.deal_id, { etat: 'erreur', erreur: "La fiche n'est plus dans la Data Room.", par: bas(user?.email) }); continue; }
    EN_COURS.set(deal.deal_id, { etat: 'en_cours', par: bas(user?.email), le: Date.now() });
    lances.push(deal.deal_id);
    travaux.push(async () => {
      try {
        const faire = analyser || (await import('./deal/index.js')).analyserFiche;
        const buffer = fs.readFileSync(path.join(uploadDir, doc.url.replace(/^\/uploads\//, '')));
        await faire({ buffer, filename: doc.nom, mimetype: doc.mime || undefined, sourceUrl: doc.url, contactEmail: deal.contact_agent_email || undefined }, { user, dealId: deal.deal_id });
        const { ajouterSuivi } = await import('./deal/lifecycle.js');
        const frais = Records.findBy('Deal', 'deal_id', deal.deal_id);
        if (frais) ajouterSuivi(frais, { type: 'preanalyse', detail: 'Pré-analysé depuis Gmail (carte de l\'extension)' }, user);
        EN_COURS.set(deal.deal_id, { etat: 'fait', par: bas(user?.email) });
      } catch (e) {
        console.warn('[fiche-mail]', e?.message || e);
        EN_COURS.set(deal.deal_id, { etat: 'erreur', erreur: String(e?.message || e).slice(0, 200), par: bas(user?.email) });
      }
    });
  }
  // Quatre à la fois (11 déc. 2026, Jules : jusqu'à dix fiches d'un mail, « juste envoie ces fiches en préanalyse »).
  import('./par-paquets.js').then(({ parPaquets }) => parPaquets(travaux, 4, (faire) => faire())).catch((e) => console.warn('[fiche-mail]', e?.message || e));
  return { ok: true, lances };
}

/** Pure : ce que la carte dit d'un dossier pré-analysé (le prix et le rendement, s'ils sont lus). */
export function resumeDe(deal) {
  const lot = deal?.lots?.[0] || {};
  const val = (x) => (x && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
  const prix = val(lot.lot?.prix_fai);
  const rdt = val(lot.evaluation?.rendement_brut ?? lot.lot?.rendement);
  return [typeof prix === 'number' ? `${Math.round(prix).toLocaleString('fr-FR')} €` : null, typeof rdt === 'number' ? `rendement ${String(Math.round(rdt * 10) / 10).replace('.', ',')} %` : null].filter(Boolean).join(', ') || null;
}

export function etat(user, ids = []) {
  return (Array.isArray(ids) ? ids : []).slice(0, 10).map((id) => {
    const d = dealDe(id);
    if (!d) return { deal_id: id, etat: 'absent' };
    const e = EN_COURS.get(d.deal_id);
    const mien = e && e.par === bas(user?.email) ? e : null;
    const etatD = mien?.etat || (d.lots?.length ? 'fait' : 'attente');
    return { deal_id: d.deal_id, titre: titreDe(d), etat: etatD, erreur: mien?.erreur || null, resume: etatD === 'fait' ? resumeDe(d) : null };
  });
}

// --- Les documents d'un dossier reçus par mail (9 déc. 2026, Jules : « rentrer ces documents dans la plateforme ? oui ; ça
// prend le contrôle de l'écran, ça revient au mail : je le mets aussi dans le Drive ? oui ; ça reprend le contrôle »).
const UTILES = /\.(pdf|docx?|xlsx?|odt|ods|jpe?g|png|webp|zip)$/i;
const PARASITES = /^(image\d+|logo|signature|banniere|banner|icon|unnamed|outlook-)/i;

/** Le dossier auquel le mail ouvert apporte des pièces, et celles qu'il n'a pas encore ; sans IA (le fil relié, ou le
 *  dossier que le fil désigne seul, comme l'assistant le reconnaît). Rien n'est lu dans Gmail ici. */
export async function dossierDesDocuments(user, b = {}, { dossierDuFil = null } = {}) {
  const ctx = contexteDeGmail(b);
  const utiles = ctx.pieces.filter((n) => UTILES.test(n) && !PARASITES.test(n));
  if (!utiles.length) return { deal: null };
  const relie = Records.list('MailRecu').find((x) => bas(x.compte) === ctx.compte && x.thread_id && x.thread_id === ctx.fil_id && x.deal_id);
  let deal = dealDe(relie?.deal_id);
  if (!deal) {
    const lire = dossierDuFil || (await import('./extension-dossier.js')).dossierDuFil;
    const fil = String(b.fil || '').slice(-20000);
    const d = await lire({ canal: 'mail', titre: ctx.titre, fil, participants: Array.isArray(b.participants) ? b.participants.slice(0, 8).map((x) => propre(x, 80)) : [] }, user).catch(() => null);
    const biens = (d?.biens || []).filter((x) => x.deal_id);
    if (biens.length === 1 && !d.devines) deal = dealDe(biens[0].deal_id);
  }
  if (!deal) return { deal: null };
  const deja = new Set((deal.documents_espace || []).map((x) => bas(x.nom)));
  const nouvelles = utiles.filter((n) => !deja.has(bas(n)));
  return nouvelles.length ? { deal: { deal_id: deal.deal_id, titre: titreDe(deal) }, pieces: nouvelles } : { deal: null };
}

/** « Oui » : la mission de l'écran qui glisse les pièces dans la Data Room (extension-pieces.js, versLaDataRoom). */
export async function verserDocuments(user, b = {}, { gmail = null } = {}) {
  const deal = dealDe(b.deal_id);
  if (!deal) return { ok: false, error: 'Dossier introuvable.' };
  const { executerPiece } = await import('./extension-pieces.js');
  return executerPiece({ name: 'ranger_piece_jointe', input: { deal_id: deal.deal_id } }, user, { ...contexteDeGmail(b), pilote: true }, { gmail });
}

/** « Aussi dans le Drive ? Oui » : le rangement du Drive, montré à l'écran (extension-drive.js). */
export async function documentsDansLeDrive(user, b = {}, { gmail = null } = {}) {
  const deal = dealDe(b.deal_id);
  const { executerPiece } = await import('./extension-pieces.js');
  return executerPiece({ name: 'mettre_dans_le_drive', input: deal ? { deal_id: deal.deal_id } : {} }, user, { ...contexteDeGmail(b), ...(deal ? { dossier: { biens: [{ deal_id: deal.deal_id }] } } : {}) }, { gmail });
}
