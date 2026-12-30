// Relève de la boîte Gmail d'un compte connecté (portée gmail.readonly).
//
// Pas de polling : la relève est déclenchée par l'utilisateur (bouton
// « Actualiser » ou ouverture de l'onglet Boîte de réception). Les en-têtes
// sont stockés dans l'entité MailRecu, dédupliqués par (compte, message
// Gmail). Le contenu complet n'est pas conservé : il est re-téléchargé au
// format brut (RFC 822) au moment de la préanalyse, puis suit le pipeline
// .eml existant qui traite le texte ET les pièces jointes.

import { Records } from './db.js';
import { referentielTri, trierMail, jugerParIA } from './deal/tri-mails.js';
import { storedAccount, accessTokenFor } from './google-oauth.js';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function gmailGet(token, path) {
  const resp = await fetch(`${GMAIL_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gmail a répondu ${resp.status}`);
  }
  return data;
}

function compteLisible(email) {
  const account = storedAccount(email);
  if (!account) throw new Error(`Compte Google non connecté : ${email}`);
  if (!account.peut_lire) {
    throw new Error(
      `Le compte ${account.email} n'a pas autorisé la lecture de la boîte. Reconnectez-le depuis le dashboard (GOOGLE_GMAIL_READ doit être actif).`
    );
  }
  return account;
}

const entete = (payload, nom) =>
  (payload?.headers || []).find((h) => h.name?.toLowerCase() === nom)?.value || '';

// Le texte du message, extrait de l'arbre MIME. Conservé en base — c'est de
// lui que le registre des engagements tire les promesses de l'agent, et le
// relire ne doit pas coûter un appel Gmail. On préfère text/plain ; à défaut,
// le HTML débarrassé de ses balises. Plafonné : un mail de 20 000 caractères
// a déjà tout dit.
function texteDuMessage(payload) {
  const morceaux = { plain: [], html: [] };
  const parcourir = (part) => {
    if (!part) return;
    if (part.body?.data && !part.filename) {
      const texte = Buffer.from(part.body.data, 'base64url').toString('utf8');
      if (part.mimeType === 'text/plain') morceaux.plain.push(texte);
      else if (part.mimeType === 'text/html') morceaux.html.push(texte);
    }
    for (const p of part.parts || []) parcourir(p);
  };
  parcourir(payload);
  const brut = morceaux.plain.length
    ? morceaux.plain.join('\n')
    : morceaux.html
        .join('\n')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/[ \t]+/g, ' ');
  return brut.trim().slice(0, 20000);
}

// Les pièces jointes vivent dans l'arbre MIME, à plat ou imbriquées. On garde
// leur identifiant : c'est lui qui permettra de télécharger le fichier sans
// recharger tout le message.
function nomsPiecesJointes(payload, acc = []) {
  for (const part of payload?.parts || []) {
    if (part.filename) {
      acc.push({
        nom: part.filename,
        mime: part.mimeType || null,
        taille: part.body?.size || null,
        piece_id: part.body?.attachmentId || null,
      });
    }
    if (part.parts) nomsPiecesJointes(part, acc);
  }
  return acc;
}

function extraireAdresse(de) {
  const m = /<([^>]+)>/.exec(de || '');
  return (m ? m[1] : de || '').trim().toLowerCase() || null;
}

/** Pure : un message Gmail (format=full) ramené à la forme d'un MailRecu. */
export function resumerMessage(msg, compte) {
  const de = entete(msg.payload, 'from');
  return {
    compte,
    gmail_message_id: msg.id,
    thread_id: msg.threadId || null,
    message_id_rfc: entete(msg.payload, 'message-id') || null,
    de,
    de_email: extraireAdresse(de),
    objet: entete(msg.payload, 'subject') || '(sans objet)',
    date: msg.internalDate ? new Date(Number(msg.internalDate)).toISOString() : null,
    extrait: msg.snippet || '',
    texte: texteDuMessage(msg.payload),
    pieces_jointes: nomsPiecesJointes(msg.payload),
    lu: !(msg.labelIds || []).includes('UNREAD'),
    deal_id: null,
  };
}

/**
 * La Mémoire Klocka (30 oct. 2026) : une page de la boîte entière, filtrée par Gmail (`q`), avec le jeton de la page
 * suivante. Rien n'est écrit : c'est au lecteur de nuit de garder son point de reprise.
 * @returns {Promise<{ ids: string[], suivant: string|null, estimation: number|null }>}
 */
export async function listerMessagesGmail(compteEmail, { q = '', pageToken = null, max = 25 } = {}) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const params = new URLSearchParams({ maxResults: String(Math.min(500, Math.max(1, max))), includeSpamTrash: 'false' });
  if (q) params.set('q', q);
  if (pageToken) params.set('pageToken', pageToken);
  const liste = await gmailGet(token, `/messages?${params}`);
  return { ids: (liste.messages || []).map((m) => m.id), suivant: liste.nextPageToken || null, estimation: liste.resultSizeEstimate ?? null };
}

/**
 * Les derniers mails de la réception encore jamais vus, ni gardés ni écartés (19 nov. 2026) : une lecture de la liste,
 * rien d'écrit, rien de lu en entier. Le coup d'oeil de chaque minute sur sourcing@ (deal/veille-mails.js).
 * @returns {Promise<string[]>}
 */
export async function idsInconnus(compteEmail, { max = 10 } = {}) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const liste = await gmailGet(token, `/messages?labelIds=INBOX&maxResults=${max}`);
  return (liste.messages || []).map((m) => m.id)
    .filter((id) => !Records.existe('MailRecu', 'gmail_message_id', id) && !Records.existe('MailEcarte', 'gmail_message_id', id));
}

/** Un message lu en entier, à la forme d'un MailRecu, sans l'enregistrer. */
export async function lireMessage(compteEmail, gmailMessageId) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  return resumerMessage(await gmailGet(token, `/messages/${gmailMessageId}?format=full`), account.email);
}

/** Un fil lu en entier (29 nov. 2026, l'extension : les pièces jointes du mail ouvert), chaque message à la forme d'un MailRecu. */
export async function lireFil(compteEmail, threadId) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const fil = await gmailGet(token, `/threads/${encodeURIComponent(threadId)}?format=full`);
  return (fil.messages || []).map((m) => resumerMessage(m, account.email));
}

/** Les mails d'une recherche Gmail (`q`), lus en entier : de quoi retrouver un fil par son objet. */
export async function chercherMessages(compteEmail, q, { max = 5 } = {}) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const liste = await gmailGet(token, `/messages?${new URLSearchParams({ q, maxResults: String(max) })}`);
  const out = [];
  for (const { id } of liste.messages || []) out.push(resumerMessage(await gmailGet(token, `/messages/${id}?format=full`), account.email));
  return out;
}

/**
 * Relève les derniers messages de la boîte et crée les MailRecu inconnus.
 * @returns {{ nouveaux: number, total: number }}
 */
export async function releverBoite(compteEmail, { max = 25, repecher = false } = {}) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);

  // Les mails de l'équipe étaient tous écartés, pièces comprises ; ceux qui
  // l'ont été sous l'ancienne règle repassent une fois devant le tri.
  if (repecher) {
    for (const e of Records.filter('MailEcarte', { compte: account.email, raison: 'échange interne' })) Records.delete('MailEcarte', e.id);
  }

  const liste = await gmailGet(token, `/messages?labelIds=INBOX&maxResults=${max}`);
  const ids = (liste.messages || []).map((m) => m.id);
  if (!ids.length) return { nouveaux: 0, total: 0 };

  // Les mails déjà vus : ceux qu'on a gardés, et ceux qu'on a écartés. Sans
  // cette seconde liste, un mail refusé restait inconnu et repassait devant le
  // modèle à chaque relève — toutes les cinq minutes, tant qu'il dormait dans
  // la boîte. Une décision se prend une fois.
  // Cherchés un par un dans la table des identifiants (29 déc. 2026) : toute la boîte était décodée à chaque relève.
  const connus = new Set(ids.filter((id) => ['MailRecu', 'MailEcarte'].some((e) => Records.filter(e, { gmail_message_id: id, compte: account.email }).length)));

  // Référentiel de tri chargé une fois : qui est interne, qui est un agent connu.
  const ref = referentielTri();

  let nouveaux = 0;
  let ecartes = 0;
  for (const id of ids) {
    if (connus.has(id)) continue;
    try {
      const msg = await gmailGet(token, `/messages/${id}?format=full`);
      const mail = resumerMessage(msg, account.email);

      // Une alerte d'un site d'annonces (SeLoger, Leboncoin…) n'est pas une
      // fiche : elle part à la prospection, qui en tire les agences à appeler.
      const { garderAlerte } = await import('./prospection/alertes.js');
      if (garderAlerte(mail)) {
        Records.create('MailEcarte', { compte: account.email, gmail_message_id: msg.id, de_email: mail.de_email, objet: String(mail.objet || '').slice(0, 200), raison: 'alerte d\'annonces, gardée pour la prospection', juge_par_ia: false, le: new Date().toISOString() });
        ecartes++;
        continue;
      }

      // Un mail sans rapport avec un dossier n'entre pas : la boîte de
      // l'application reste le reflet des dossiers, pas une copie de Gmail.
      let { garder, raison, incertain, interne: interneTri, commande } = trierMail(mail, ref);

      // Un signal ambigu — une pièce jointe qui peut être un bail comme un RIB
      // — est le seul cas où l'on fait lire le mail.
      if (incertain) {
        const juge = await jugerParIA(mail, ref);
        garder = juge.garder;
        raison = juge.garder ? `lu : ${juge.raison}` : juge.raison;
      }

      if (!garder) {
        // On garde la trace de la décision, pas le mail : de quoi ne plus
        // jamais le relire. Le tri qui a coûté un appel au modèle est noté.
        Records.create('MailEcarte', {
          compte: account.email,
          gmail_message_id: msg.id,
          de_email: mail.de_email,
          objet: String(mail.objet || '').slice(0, 200),
          raison: String(raison || '').slice(0, 200),
          juge_par_ia: !!incertain,
          le: new Date().toISOString(),
        });
        ecartes++;
        continue;
      }

      const recu = Records.create('MailRecu', { ...mail, retenu_parce_que: raison, juge_par_ia: !!incertain, interne: !!interneTri, ...(commande ? { commande: true } : {}) });
      // Un mail retenu entre dans l'Intelligence (Layer, phase 9).
      if (!process.env.NODE_TEST_CONTEXT) import('./layer-sources.js').then((m) => m.depuisMail(recu, { sens: 'recu' })).catch((e) => console.error('[layer] mail reçu :', e?.message || e));
      // Le mail d'un agent s'inscrit aussitôt sur son contact Twenty CRM (16 nov. 2026, Jules).
      if (!process.env.NODE_TEST_CONTEXT) import('./prospection/mail-vers-crm.js').then((m) => m.mailRecuVersCrm(recu)).catch((e) => console.error('[crm] mail reçu :', e?.message || e));
      nouveaux++;
    } catch (e) {
      // Un message illisible ne doit pas bloquer la relève des autres.
      console.error(`[gmail] lecture du message ${id} impossible :`, e?.message || e);
    }
  }

  elaguerEcartes(account.email);
  return { nouveaux, ecartes, total: ids.length };
}

// Au-delà, la liste des mails écartés pèse sans rien apprendre de plus : seuls
// comptent ceux qui peuvent encore remonter dans la boîte de réception.
const PLAFOND_ECARTES = 2000;
function elaguerEcartes(compte) {
  const tout = Records.filter('MailEcarte', { compte });
  if (tout.length <= PLAFOND_ECARTES) return;
  const trop = tout
    .sort((a, b) => String(a.le || '').localeCompare(String(b.le || '')))
    .slice(0, tout.length - PLAFOND_ECARTES);
  for (const m of trop) Records.delete('MailEcarte', m.id);
}

/**
 * Télécharge une pièce jointe d'un message.
 * @returns {Buffer}
 */
export async function telechargerPieceJointe(compteEmail, messageId, pieceId) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const data = await gmailGet(token, `/messages/${messageId}/attachments/${pieceId}`);
  if (!data?.data) throw new Error('Pièce jointe vide');
  // Gmail renvoie du base64url.
  return Buffer.from(String(data.data).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** Liste les mails relevés d'un compte, du plus récent au plus ancien. */
export function listerBoite(compteEmail, { limit = 50 } = {}) {
  return Records.filter('MailRecu', { compte: String(compteEmail || '').toLowerCase() })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, limit)
    .map(({ id, compte, gmail_message_id, de, de_email, objet, date, extrait, pieces_jointes, deal_id }) => ({
      id, compte, gmail_message_id, de, de_email, objet, date, extrait, pieces_jointes, deal_id,
    }));
}

/**
 * Télécharge le message complet au format RFC 822 (pièces jointes incluses),
 * prêt à entrer dans le pipeline .eml de la préanalyse.
 * @returns {Buffer}
 */
export async function telechargerRaw(compteEmail, gmailMessageId) {
  const account = compteLisible(compteEmail);
  const token = await accessTokenFor(account);
  const msg = await gmailGet(token, `/messages/${gmailMessageId}?format=raw`);
  if (!msg.raw) throw new Error('Gmail n’a pas renvoyé le contenu du message.');
  return Buffer.from(msg.raw, 'base64url');
}
