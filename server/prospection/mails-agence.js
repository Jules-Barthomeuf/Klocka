// Les mails échangés avec une agence (7 déc. 2026, Jules : « dans Résumé IA, mets bien aussi les échanges d'emails, si on
// leur a envoyé des mails, quels échanges on a eus »). Lus dans ce que Klocka garde déjà : les mails partis de la plateforme
// (EmailLog, ProspectionMail) et ceux reçus dans les boîtes relevées (MailRecu). Aucun appel à l'IA ni à Gmail : un mail
// écrit directement dans Gmail n'y est pas, sa réponse si.

import { Records } from '../db.js';
import { agentsDeLAgence } from './fiche-contact.js';

const bas = (x) => String(x || '').trim().toLowerCase();
const adresses = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,;]/)).map((x) => { const m = String(x).match(/<([^>]+)>/); return bas(m ? m[1] : x); }).filter((x) => x.includes('@'));
const prenom = (email) => { const p = bas(email).split('@')[0].split(/[._-]/)[0]; return p ? p.charAt(0).toUpperCase() + p.slice(1) : null; };
const DIX_MINUTES = 10 * 60000;

/** Pure : le début d'un mail, sans le message cité dessous ni la formule d'ouverture. */
export function debutDuMail(texte, n = 150) {
  let t = String(texte || '').replace(/\r/g, '');
  const coupe = t.search(/(^|\n|\s)(Le [^\n]{5,120}a écrit\s*:|On [^\n]{5,120}wrote:|-{3,}\s*(Message|Original|Forwarded)|De\s*:\s[^\n]+(\n|\s)(Envoyé|Date)\s*:)/i);
  if (coupe >= 0) t = t.slice(0, coupe);
  t = t.split('\n').filter((l) => !/^\s*>/.test(l)).join(' ').replace(/\s*—\s*/g, ', ').replace(/\s+/g, ' ').trim()
    .replace(/^(bonjour|bonsoir|hello|cher|chère)\b[^,.!]{0,40}[,.!]\s*/i, '');
  if (t.length <= n) return t || null;
  return `${t.slice(0, n).replace(/\s+\S*$/, '')}…`;
}

/** Pure : les échanges en chiffres et les plus récents ; null sans aucun mail. Un même envoi gardé deux fois compte une fois. */
export function echangesDeMails({ envoyes = [], recus = [] } = {}, { max = 4 } = {}) {
  const tri = (l) => l.filter((x) => x.le).sort((x, y) => String(y.le).localeCompare(String(x.le)));
  const partis = [];
  for (const m of tri([...envoyes])) {
    if (!partis.some((y) => bas(y.objet) === bas(m.objet) && Math.abs(Date.parse(y.le) - Date.parse(m.le)) < DIX_MINUTES)) partis.push(m);
  }
  const venus = tri([...recus]);
  if (!partis.length && !venus.length) return null;
  return {
    envoyes: partis.length,
    recus: venus.length,
    dernier_envoi: partis[0] ? { le: partis[0].le, objet: partis[0].objet || null } : null,
    dernier_recu: venus[0]?.le || null,
    sans_reponse: !!partis[0] && !(venus[0] && String(venus[0].le) > String(partis[0].le)),
    derniers: tri([...partis.map((x) => ({ ...x, sens: 'envoye' })), ...venus.map((x) => ({ ...x, sens: 'recu' }))]).slice(0, max),
  };
}

/** Les mails échangés avec l'agence et ses agents, ou null. */
export function mailsDeLAgence(a) {
  const agents = agentsDeLAgence(a);
  const fiche = a.carnet_id && !agents.some((x) => x.id === a.carnet_id) ? Records.get('AgentImmo', a.carnet_id) : null;
  const tous = fiche ? [...agents, fiche] : agents;
  const ids = new Set(tous.map((x) => x.id));
  const siennes = new Set([a.email, ...(a.agents || []).map((x) => x?.email), ...tous.flatMap((x) => x.emails || [])].map(bas).filter((x) => x.includes('@')));
  const lui = (v) => adresses(v).some((e) => siennes.has(e));
  const envoyes = Records.list('ProspectionMail')
    .filter((m) => !m.essai && m.etat === 'envoye' && (ids.has(m.agent_id) || m.agence_id === a.id || lui(m.a)))
    .map((m) => ({ le: m.envoye_le, qui: prenom(m.par), objet: m.objet || null, extrait: null }));
  let recus = [];
  if (siennes.size) {
    // Les champs utiles seulement : le corps des mails n'est lu que pour les quelques messages montrés.
    for (const m of Records.champs('EmailLog', ['statut', 'to', 'destinataire', 'sent_at', 'expediteur', 'subject', 'sujet'])) {
      if (m.statut === 'envoye' && lui(m.to || m.destinataire)) envoyes.push({ le: m.sent_at, qui: prenom(m.expediteur), objet: m.subject || m.sujet || null, extrait: null });
    }
    recus = Records.champs('MailRecu', ['de_email', 'de', 'date', 'objet']).filter((m) => siennes.has(bas(m.de_email)))
      .map((m) => ({ id: m.id, le: m.date, qui: String(m.de || '').replace(/<[^>]*>/, '').replace(/"/g, '').trim() || m.de_email, objet: m.objet || null }));
  }
  const r = echangesDeMails({ envoyes, recus });
  if (!r) return null;
  r.derniers = r.derniers.map(({ id, ...x }) => {
    const m = id ? Records.get('MailRecu', id) : null;
    return { ...x, extrait: m ? debutDuMail(m.texte || m.extrait) : null };
  });
  return r;
}
