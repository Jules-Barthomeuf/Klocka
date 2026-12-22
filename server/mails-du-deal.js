// Les mails d'un deal (22 déc. 2026, Jules : « est-ce que ça regarde bien à chaque fois les messages sur Gmail ? ») :
// à l'ouverture de l'onglet Historique, les mails échangés avec le client, l'agent et les personnes du deal, cherchés
// dans les boîtes Gmail reliées de l'équipe (lecture seule, sans IA, Gmail ne facture rien). Rien n'est enregistré :
// l'objet, l'expéditeur, la date et les premières lignes, gardés cinq minutes en mémoire.

import { Records } from './db.js';

const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const INTERNES = /@klocka\.immo$/i;
const MAX_ADRESSES = 8;
const MAX_MAILS = 20;
const CACHE_MS = 5 * 60_000;
const cache = new Map();

const sansAccents = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const adresseValide = (a) => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(a);

/**
 * Pure : les adresses du deal, sans doublon ni adresse de l'équipe. `donnees` : celles que la fiche connaît (Twenty, les
 * personnes du deal) ; s'y ajoutent celle du client dans ses recherches et celles de l'agent dans le carnet.
 */
export function adressesDuDeal({ donnees = [], client = null, agent = null, demandes = [], agents = [] }) {
  const out = new Set();
  const ajouter = (a) => {
    const x = String(a || '').trim().toLowerCase();
    if (x && adresseValide(x) && !INTERNES.test(x)) out.add(x);
  };
  for (const a of donnees) ajouter(a);
  const c = sansAccents(client);
  if (c) for (const d of demandes) if (sansAccents(d.client_nom) === c) ajouter(d.client_email);
  const g = sansAccents(agent);
  if (g) for (const a of agents) if (sansAccents(a.nom) === g) for (const e of a.emails || []) ajouter(e);
  return [...out].slice(0, MAX_ADRESSES);
}

/** Pure : la recherche Gmail, un mail venu de l'une des adresses ou envoyé à l'une d'elles, sur un an. */
export function rechercheGmail(adresses) {
  return `{${adresses.flatMap((a) => [`from:${a}`, `to:${a}`, `cc:${a}`]).join(' ')}} newer_than:1y`;
}

const entete = (msg, nom) => (msg.payload?.headers || []).find((h) => h.name.toLowerCase() === nom)?.value || '';
const nomSeul = (de) => String(de || '').replace(/<[^>]*>/g, '').replace(/"/g, '').trim() || String(de || '').replace(/[<>]/g, '');
const adresseDe = (de) => (String(de || '').match(/<([^>]+)>/)?.[1] || String(de || '')).trim().toLowerCase();

/** Pure : un message Gmail (format metadata) à la forme d'une ligne de l'historique. */
export function ligneDuMail(msg, compte) {
  const de = entete(msg, 'from');
  const envoye = adresseDe(de) === String(compte || '').toLowerCase() || (msg.labelIds || []).includes('SENT');
  return {
    id: msg.id,
    rfc: entete(msg, 'message-id') || msg.id,
    le: msg.internalDate ? new Date(Number(msg.internalDate)).toISOString() : null,
    envoye,
    de: nomSeul(de),
    a: nomSeul(entete(msg, 'to')).split(',')[0]?.trim() || '',
    objet: entete(msg, 'subject') || '(sans objet)',
    extrait: String(msg.snippet || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
    compte,
    lien: `https://mail.google.com/mail/u/${encodeURIComponent(compte)}/#all/${msg.threadId || msg.id}`,
  };
}

async function lireBoite(compte, q, { jeton, appeler }) {
  const get = async (chemin) => {
    const r = await appeler(`${GMAIL_API}${chemin}`, { headers: { Authorization: `Bearer ${jeton}` } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message || `Gmail a répondu ${r.status}`);
    return d;
  };
  const liste = await get(`/messages?${new URLSearchParams({ q, maxResults: String(MAX_MAILS) })}`);
  const champs = ['From', 'To', 'Subject', 'Message-ID'].map((h) => `metadataHeaders=${h}`).join('&');
  return Promise.all((liste.messages || []).map(async ({ id }) => ligneDuMail(await get(`/messages/${id}?format=metadata&${champs}`), compte)));
}

/**
 * Les mails du deal, de toutes les boîtes reliées de l'équipe qui peuvent être lues ; un même mail reçu par deux boîtes
 * ne compte qu'une fois. `jetonDe` et `appeler` : pour les essais.
 */
export async function mailsDuDeal({ donnees = [], client = null, agent = null, jetonDe = null, comptes = null, appeler = fetch, maintenant = Date.now() } = {}) {
  const adresses = adressesDuDeal({ donnees, client, agent, demandes: Records.list('DemandeClient'), agents: agent ? Records.list('AgentImmo') : [] });
  if (!adresses.length) return { adresses, boites: 0, mails: [], raison: 'Aucune adresse mail connue pour ce deal.' };
  const oauth = await import('./google-oauth.js');
  const boites = (comptes || oauth.comptesEquipe()).filter((a) => a.peut_lire);
  if (!boites.length) return { adresses, boites: 0, mails: [], raison: 'Aucune boîte Gmail reliée.' };
  const cle = `${adresses.join(',')}|${boites.map((b) => b.email).join(',')}`;
  const vu = cache.get(cle);
  if (vu && maintenant - vu.le < CACHE_MS) return vu.res;
  const q = rechercheGmail(adresses);
  const erreurs = [];
  const lus = await Promise.all(boites.map(async (b) => {
    try { return await lireBoite(b.email, q, { jeton: await (jetonDe || oauth.accessTokenFor)(b), appeler }); } catch (e) { erreurs.push(`${b.email} : ${e.message}`); return []; }
  }));
  const parRfc = new Map();
  for (const m of lus.flat()) if (!parRfc.has(m.rfc)) parRfc.set(m.rfc, m);
  const mails = [...parRfc.values()].filter((m) => m.le).sort((a, b) => b.le.localeCompare(a.le)).slice(0, MAX_MAILS);
  const res = { adresses, boites: boites.length, mails, ...(erreurs.length ? { erreurs } : {}) };
  if (!erreurs.length) cache.set(cle, { le: maintenant, res });
  return res;
}

/** Pour les essais. */
export function _viderCache() { cache.clear(); }
