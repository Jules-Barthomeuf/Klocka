// Les mails échangés avec un agent, lus dans les boîtes Gmail de l'équipe (11 déc. 2026, Jules : « tout l'historique des
// conversations », « je ne veux pas que ça consomme énormément »). Sans IA : une recherche Gmail sur ses adresses dans
// chaque boîte de l'équipe qui a autorisé la lecture, les messages lus en entier. L'API Gmail n'est pas facturée.
// Gardé une heure par agent (entité FilGmailAgent), relu seulement quand on ouvre son fil.

import { Records } from '../db.js';

const CACHE = 'FilGmailAgent';
export const GARDE_MS = 60 * 60 * 1000;
export const MAX_PAR_BOITE = 15;
const TEXTE_MAX = 8000;

const bas = (e) => String(e || '').trim().toLowerCase();

/** Pure : la recherche Gmail des mails reçus de l'agent ou envoyés à lui, sur deux ans. */
export function rechercheDe(emails = []) {
  const a = [...new Set(emails.map(bas).filter((e) => /@/.test(e)))].slice(0, 5);
  if (!a.length) return null;
  return `(${a.map((e) => `from:${e} OR to:${e}`).join(' OR ')}) newer_than:2y`;
}

/** Pure : le texte d'un mail sans l'échange précédent qu'il recopie (« Le 3 déc. 2026, X a écrit : », lignes en « > »). */
export function sansCitation(texte) {
  const lignes = String(texte || '').replace(/\r/g, '').split('\n');
  const coupe = lignes.findIndex((l) => /^\s*>/.test(l) || /^\s*(Le|On)\s.{4,200}(a écrit|wrote)\s*:\s*$/i.test(l) || /^-{2,}\s*(Message d'origine|Original Message|Forwarded message|Message transféré)/i.test(l) || /^\s*(De|From)\s*:\s.+@/.test(l));
  return (coupe > 0 ? lignes.slice(0, coupe) : coupe === 0 ? [] : lignes).join('\n').trim();
}

/** Pure : les messages de plusieurs boîtes, sans doublon (le même mail est dans la boîte de l'envoyeur et du destinataire). */
export function fusionner(listes = [], emails = []) {
  const siens = new Set(emails.map(bas));
  const vus = new Set();
  const out = [];
  for (const m of listes.flat()) {
    const cle = m.message_id_rfc || m.gmail_message_id;
    if (!cle || vus.has(cle)) continue;
    vus.add(cle);
    out.push({
      sens: siens.has(bas(m.de_email)) ? 'recu' : 'envoye', id: m.gmail_message_id || null, rfc: m.message_id_rfc || null,
      le: m.date, de: m.de || m.de_email || null, de_email: bas(m.de_email), compte: m.compte || null,
      objet: m.objet || null, texte: (sansCitation(m.texte) || String(m.extrait || '')).slice(0, TEXTE_MAX), pieces: (m.pieces_jointes || []).length,
    });
  }
  return out.sort((x, y) => String(x.le).localeCompare(String(y.le)));
}

/** Pure : les dates tirées des mails (le dernier échange, notre dernier envoi, sa dernière réponse). */
export function datesDesMails(mails = []) {
  const max = (l) => l.map((m) => m.le).filter(Boolean).sort().pop() || null;
  return { dernier_echange_gmail_le: max(mails), dernier_envoi_gmail_le: max(mails.filter((m) => m.sens === 'envoye')), derniere_reponse_gmail_le: max(mails.filter((m) => m.sens === 'recu')) };
}

/**
 * Un échange par Gmail compte comme un contact (11 déc. 2026, relecture « un vrai assistant ») : un collègue qui lui a
 * écrit hier pour un dossier décale la relance ; sa réponse le remet en tête sous 24 h. Écrit seulement ce qui change.
 */
function poserDates(agent, mails) {
  const d = datesDesMails(mails);
  const f = Records.get('AgentImmo', agent.id);
  if (!f) return;
  const changes = Object.fromEntries(Object.entries(d).filter(([k, v]) => v && v !== f[k]));
  if (Object.keys(changes).length) Records.update('AgentImmo', f.id, changes);
}

/** Les mails du jour relus en arrière-plan, un agent après l'autre (le lot du jour, à sa création). Sans IA. */
export async function rafraichirAgents(ids = [], { pause = 300 } = {}) {
  for (const id of ids) {
    const f = Records.get('AgentImmo', id);
    if (!f) continue;
    try { await mailsGmailDe(f, { frais: true }); } catch { /* une boîte en panne : la relance garde ses dates */ }
    await new Promise((r) => setTimeout(r, pause));
  }
}

/**
 * Les mails Gmail échangés avec un agent. `ok: false` quand aucune boîte ne peut être lue (le fil retombe alors sur ce
 * que Klocka a gardé). `lire` remplace la lecture Gmail dans les tests.
 */
export async function mailsGmailDe(agent, { frais = false, maintenant = new Date(), lire = null } = {}) {
  const q = rechercheDe(agent?.emails || []);
  if (!q) return { ok: false, mails: [] };
  const deja = Records.filter(CACHE, { agent_id: agent.id })[0] || null;
  if (deja && !frais && deja.q === q && maintenant.getTime() - Date.parse(deja.le) < GARDE_MS) return { ok: true, mails: deja.mails || [], cache: true };
  let chercher = lire;
  let comptes = [];
  if (!chercher) {
    const { comptesEquipe } = await import('../google-oauth.js');
    const { chercherMessages } = await import('../gmail-inbox.js');
    comptes = comptesEquipe().filter((c) => c.peut_lire).map((c) => c.email);
    chercher = (compte) => chercherMessages(compte, q, { max: MAX_PAR_BOITE });
  } else {
    comptes = ['essai'];
  }
  const listes = [];
  let lues = 0;
  for (const c of comptes) {
    try { listes.push(await chercher(c)); lues += 1; } catch { /* une boîte non lisible : les autres suffisent */ }
  }
  if (!lues) return { ok: false, mails: [] };
  const mails = fusionner(listes, agent.emails || []);
  const val = { agent_id: agent.id, q, le: maintenant.toISOString(), mails };
  if (deja) Records.update(CACHE, deja.id, val); else Records.create(CACHE, val);
  poserDates(agent, mails);
  return { ok: true, mails };
}
