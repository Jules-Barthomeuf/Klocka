// Le suivi des clients sur le simulateur (5 déc. 2026, Jules : « le simulateur, c'est une mine d'or : ce que le client
// cherche à voir, ses doutes, ses craintes ; une notification en direct quand un client est sur le simulateur, et ses
// messages à l'IA en direct »). Choix de Jules : toute l'équipe est prévenue, par une notification en bas de l'écran qu'on
// ferme facilement ; tout se relit dans Suivi > Simulateur ; rien n'est affiché au client.
//
// Une session par ouverture du simulateur (identifiant tiré par la page) : qui, quel projet, les vues ouvertes, les
// échanges avec l'IA mot pour mot. Seuls les comptes hors équipe (role ≠ admin) sont suivis. Aucun appel au modèle.

import { Records } from './db.js';

const ENTITE = 'SessionSimulateur';
const maintenant = () => new Date().toISOString();

/** Pure : un compte suivi ? Hors équipe (la session « en tant que » d'un admin est écartée par la route). */
export function estSuivi(user) {
  return !!user && user.role !== 'admin';
}

function trouver(id) {
  return id ? Records.findBy(ENTITE, 'session', String(id).slice(0, 80)) : null;
}

/** L'ouverture du simulateur ou le passage à une vue (Graphiques, Revente…). */
export function noterActivite(user, { session, type = 'vue', vue = null, projet = null } = {}) {
  if (!estSuivi(user) || !session) return null;
  const le = maintenant();
  const s = trouver(session);
  if (!s) {
    return Records.create(ENTITE, {
      session: String(session).slice(0, 80), par: user.email || null, nom: user.full_name || user.email || 'Un client',
      role: user.role || 'client', projet: projet ? String(projet).slice(0, 160) : null,
      ouverte_le: le, vu_le: le, vues: vue ? [{ vue, le }] : [], messages: [],
    });
  }
  const vues = vue && type === 'vue' ? [...(s.vues || []), { vue, le }].slice(-60) : s.vues || [];
  return Records.update(ENTITE, s.id, { vu_le: le, vues, ...(projet && !s.projet ? { projet: String(projet).slice(0, 160) } : {}) });
}

/** Un échange avec l'IA du simulateur, gardé mot pour mot. */
export function noterEchange(user, session, question, reponse) {
  if (!estSuivi(user) || !session) return null;
  const s = trouver(session) || noterActivite(user, { session, type: 'ouverture' });
  if (!s) return null;
  const messages = [...(s.messages || []), { le: maintenant(), question: String(question || '').slice(0, 2000), reponse: String(reponse || '').slice(0, 3000) }].slice(-200);
  return Records.update(ENTITE, s.id, { vu_le: maintenant(), messages });
}

/**
 * Pure : ce qui s'est passé depuis `depuis` (ISO), pour la notification de l'équipe : une ouverture de session, puis
 * chaque question à l'IA. Du plus ancien au plus récent.
 */
export function evenementsDepuis(sessions, depuis) {
  const t = depuis ? Date.parse(depuis) : 0;
  const ev = [];
  for (const s of sessions) {
    if (Date.parse(s.ouverte_le) > t) ev.push({ type: 'ouverture', le: s.ouverte_le, session: s.session, nom: s.nom, projet: s.projet });
    for (const m of s.messages || []) if (Date.parse(m.le) > t) ev.push({ type: 'message', le: m.le, session: s.session, nom: s.nom, projet: s.projet, question: m.question });
  }
  return ev.sort((a, b) => Date.parse(a.le) - Date.parse(b.le));
}

/** Les sessions vues depuis `depuis` (la notification). */
export function direct(depuis) {
  const recentes = Records.list(ENTITE, { sort: '-updated_date', limit: 50 }).filter((s) => !depuis || Date.parse(s.vu_le) > Date.parse(depuis));
  return { maintenant: maintenant(), evenements: evenementsDepuis(recentes, depuis) };
}

/** Les sessions pour Suivi > Simulateur, la plus récente d'abord ; « en ce moment » si vue il y a moins de 3 minutes. */
export function sessions(limite = 100) {
  const ilYa = Date.now() - 3 * 60 * 1000;
  return Records.list(ENTITE, { sort: '-updated_date', limit: limite }).map((s) => ({ ...s, en_ce_moment: Date.parse(s.vu_le) > ilYa }));
}
