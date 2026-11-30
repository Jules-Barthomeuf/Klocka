// L'historique du chat du dashboard : une conversation par échange entamé,
// que chacun retrouve, rouvre et continue. Le fil vivait dans l'onglet et se
// perdait au rechargement ; il est maintenant enregistré tel quel — textes
// et blocs (fiche analysée, compte rendu client) — au fil de la discussion.
//
// À part du fil de la bulle flottante (assistant-fil.js), qui reste une
// conversation courante unique : ici, c'est la bibliothèque.

import { Conversations } from './db.js';

// Un espace par chat : celui du dashboard admin, celui du mandataire. Un
// admin qui regarde la vue mandataire n'y retrouve pas ses conversations d'équipe.
const AGENT = 'dashboard';
const agentDe = (espace) => (espace && espace !== 'dashboard' ? `dashboard-${espace}` : AGENT);
const MAX_MESSAGES = 80;
const MAX_MESSAGES_FIL = 600;
const MAX_CONVERSATIONS = 30;
const ROLES = new Set(['user', 'assistant', 'bloc']);

const proprietaire = (user) => user?.email || 'anonyme';
// Conversations.list rend les plus récentes d'abord (updated_date DESC).
const miennes = (user, espace) => Conversations.list(agentDe(espace)).filter((c) => c.metadata?.utilisateur === proprietaire(user));

/** Pure : le titre d'une conversation, son premier message. */
export function titreDe(messages) {
  const premier = (messages || []).find((m) => m?.role === 'user' && m.contenu);
  // Un enregistrement (20 nov. 2026, Jules : « Enregistrement avec X ») : les personnes liées d'abord, sinon le bien ;
  // sans rien de lié, sa date (« Enregistrement du 20 nov., 14 h 05 »).
  const enr = (messages || []).find((m) => m?.role === 'bloc' && m.type === 'enregistrement' && m.donnees?.debut);
  if (enr) {
    // Les liens du bloc, sinon ceux de la note rangée à la fin de l'enregistrement.
    const note = (messages || []).find((m) => m?.role === 'bloc' && m.type === 'note_dossier' && Array.isArray(m.donnees?.liens) && m.donnees.liens.length);
    const sources = Array.isArray(enr.donnees.liens) && enr.donnees.liens.length ? enr.donnees.liens : note?.donnees?.liens || [];
    const liens = sources.filter((l) => l && l.nom);
    const gens = liens.filter((l) => l.genre !== 'bien').map((l) => l.nom);
    const biens = liens.filter((l) => l.genre === 'bien').map((l) => l.nom);
    const et = (noms) => (noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}` : noms[0]);
    if (gens.length) return `Enregistrement avec ${et(gens.slice(0, 3))}${gens.length > 3 ? '…' : ''}`.slice(0, 80);
    if (biens.length) return `Enregistrement · ${et(biens.slice(0, 2))}`.slice(0, 80);
  }
  if (enr && !premier) {
    const d = new Date(enr.donnees.debut);
    if (!Number.isNaN(d.getTime())) return `Enregistrement du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })}, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ')}`;
  }
  return String(premier?.contenu || '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Conversation';
}

/** Pure : ne garde que ce qui se range — textes et blocs sérialisables. */
export function serialisables(messages) {
  const propres = [];
  for (const m of messages || []) {
    if (!m || !ROLES.has(m.role)) continue;
    if (m.role === 'bloc') {
      try {
        const donnees = m.donnees === undefined ? null : JSON.parse(JSON.stringify(m.donnees));
        propres.push({ role: 'bloc', type: String(m.type || ''), donnees });
      } catch { /* un bloc non sérialisable ne vaut pas de perdre la conversation */ }
    } else if (typeof m.contenu === 'string' && m.contenu.trim()) {
      const propre = { role: m.role, contenu: m.contenu };
      // Le fil de conversation garde ses étapes d'analyse et ce qui a été fait.
      if (Array.isArray(m.etapes)) propre.etapes = m.etapes.filter((e) => typeof e === 'string').slice(0, 8).map((e) => e.slice(0, 140));
      if (Array.isArray(m.cartes)) {
        propre.cartes = m.cartes
          .filter((c) => c && typeof c.titre === 'string')
          .slice(0, 8)
          .map((c) => ({ titre: c.titre.slice(0, 160), detail: typeof c.detail === 'string' ? c.detail.slice(0, 400) : null, etat: ['fait', 'annule', 'rate'].includes(c.etat) ? c.etat : 'fait', lien: typeof c.lien === 'string' ? c.lien.slice(0, 400) : null, ...(typeof c.action === 'string' ? { action: c.action.slice(0, 40) } : {}) }));
      }
      // L'heure d'un message, et ce qu'AK a écrit de lui-même (assistant Klocka) : sans elles, l'heure et les non-lus se perdent au premier enregistrement.
      for (const k of ['le', 'ak_le']) if (typeof m[k] === 'string' && !Number.isNaN(Date.parse(m[k]))) propre[k] = m[k].slice(0, 40);
      if (typeof m.ak_cle === 'string') propre.ak_cle = m.ak_cle.slice(0, 120);
      // La mémoire des outils d'une réponse d'AK : elle revient au tour suivant, même dans une conversation rouverte.
      if (m.role === 'assistant' && typeof m.memoire === 'string' && m.memoire.trim()) propre.memoire = m.memoire.slice(0, 8000);
      // Les réponses en un tap d'un message que l'assistant écrit de lui-même (« Appeler », « Mettre en vente ») :
      // elles reviennent avec le fil (2 nov. 2026).
      if (m.role === 'assistant' && Array.isArray(m.boutons)) {
        const boutons = m.boutons.filter((b) => b && typeof b.libelle === 'string').slice(0, 4)
          .map((b) => ({ libelle: b.libelle.slice(0, 60), ...(typeof b.texte === 'string' ? { texte: b.texte.slice(0, 300) } : {}), ...(typeof b.href === 'string' ? { href: b.href.slice(0, 400) } : {}), ...(b.principal ? { principal: true } : {}) }));
        if (boutons.length) propre.boutons = boutons;
      }
      // Les sources d'une LOI : la lettre et les titres, la fenêtre relit le reste.
      if (m.sources && typeof m.sources.loi_id === 'string' && Array.isArray(m.sources.liens)) {
        propre.sources = {
          loi_id: m.sources.loi_id.slice(0, 80),
          liens: m.sources.liens.filter((x) => x && typeof x.id === 'string' && typeof x.titre === 'string').slice(0, 8)
            .map((x) => ({ id: x.id.slice(0, 20), titre: x.titre.slice(0, 160), detail: typeof x.detail === 'string' ? x.detail.slice(0, 80) : null })),
        };
      }
      propres.push(propre);
    }
  }
  return propres;
}

export function listerConversations(user, { espace = null } = {}) {
  return miennes(user, espace).map((c) => ({
    id: c.id,
    titre: c.metadata?.titre || 'Conversation',
    maj_le: c.updated_date,
    nb: (c.messages || []).filter((m) => m.role !== 'bloc').length,
  }));
}

// Les conversations de tout le monde, pour Jules (30 nov. 2026, Jules : « que j'aie accès à l'historique des conversations
// de tout le monde ») : l'assistant de l'équipe et ceux des mandataires (dashboard, estimation, mandat, prospection, fil
// d'un bien). La route vérifie que la personne gère les accès ; ici, rien ne se modifie.
const LIEU = (agent) => (agent === AGENT ? 'Équipe'
  : agent === 'dashboard-mandataire' ? 'Mandataire'
  : agent === 'dashboard-mandataire-estimation' ? 'Estimation'
  : agent === 'dashboard-mandataire-mandat' ? 'Mandat'
  : agent === 'dashboard-mandataire-prospection' ? 'Prospection'
  : agent.startsWith('dashboard-mandataire-fiche-') ? "Fil d'un bien"
  : agent.startsWith('dashboard-mandataire') ? 'Mandataire' : null);
const deQuelquUn = (c) => !!c && !!LIEU(c.agent_name) && !!c.metadata?.utilisateur;

/** Toutes les conversations des autres, la plus récente en haut ; `nomDe(email)` donne le nom de la personne. */
export function conversationsDeTous(user, { nomDe = (e) => e, limite = 400 } = {}) {
  const moi = proprietaire(user);
  return Conversations.list()
    .filter((c) => deQuelquUn(c) && c.metadata.utilisateur !== moi && (c.messages || []).some((m) => m.role === 'user'))
    .slice(0, limite)
    .map((c) => ({
      id: c.id,
      titre: c.metadata?.titre || 'Conversation',
      maj_le: c.updated_date,
      nb: (c.messages || []).filter((m) => m.role !== 'bloc').length,
      par: c.metadata.utilisateur,
      par_nom: nomDe(c.metadata.utilisateur) || c.metadata.utilisateur,
      lieu: LIEU(c.agent_name),
    }));
}

/** Une conversation de quelqu'un d'autre, ouverte en lecture. */
export function lireConversationDeQuelquUn(id, { nomDe = (e) => e } = {}) {
  const c = Conversations.get(id);
  if (!deQuelquUn(c)) return null;
  return { id: c.id, titre: c.metadata?.titre || 'Conversation', messages: c.messages || [], par: c.metadata.utilisateur, par_nom: nomDe(c.metadata.utilisateur) || c.metadata.utilisateur, lieu: LIEU(c.agent_name) };
}

export function lireConversation(user, id, { espace = null } = {}) {
  const c = Conversations.get(id);
  if (!c || c.agent_name !== agentDe(espace) || c.metadata?.utilisateur !== proprietaire(user)) return null;
  return { id: c.id, titre: c.metadata?.titre || 'Conversation', messages: c.messages || [] };
}

/**
 * Enregistre la conversation entière (le client l'envoie telle qu'affichée).
 * Sans identifiant, ou si l'identifiant n'est pas à la personne, une
 * conversation naît — et les plus vieilles au-delà du plafond s'effacent.
 */
export function enregistrerConversation(user, { id = null, messages = [], espace = null } = {}) {
  // Le fil d'un bien court de la prospection à la vente (1er nov. 2026, Jules) : il garde bien plus que 80 messages.
  const max = String(espace || '').startsWith('mandataire-fiche-') ? MAX_MESSAGES_FIL : MAX_MESSAGES;
  const propres = serialisables(messages).slice(-max);
  if (!propres.some((m) => m.role === 'user' || (m.role === 'bloc' && m.type === 'enregistrement'))) return { ok: false, error: 'Rien à garder.' };
  let c = id ? Conversations.get(id) : null;
  if (c && (c.agent_name !== agentDe(espace) || c.metadata?.utilisateur !== proprietaire(user))) c = null;
  if (!c) {
    c = Conversations.create({ agent_name: agentDe(espace), metadata: { utilisateur: proprietaire(user), titre: titreDe(propres) } });
    // Le fil d'un bien (metadata.bien) ne s'efface jamais avec les vieilles conversations (25 oct. 2026).
    for (const vieille of miennes(user, espace).filter((x) => x.id !== c.id && !x.metadata?.bien).slice(MAX_CONVERSATIONS - 1)) {
      Conversations.delete(vieille.id);
    }
  }
  Conversations.setMessages(c.id, propres);
  // Le titre d'un enregistrement suit ce qui y est lié (les noms arrivent après le début), tant qu'on ne l'a pas renommé.
  if (!c.metadata?.renommee && /^Enregistrement\b/.test(c.metadata?.titre || '')) {
    const titre = titreDe(propres);
    if (titre !== c.metadata.titre) { Conversations.setMetadata(c.id, { ...(c.metadata || {}), titre }); c = Conversations.get(c.id); }
  }
  return { ok: true, id: c.id, titre: c.metadata?.titre || titreDe(propres) };
}

/**
 * Une conversation que l'assistant ouvre lui-même (23 nov. 2026 : le compte rendu d'un transfert à sourcing@), avec son
 * titre : elle n'attend pas de message de la personne pour exister dans l'Historique.
 */
export function ouvrirConversationAssistant(user, { titre, messages = [], espace = null } = {}) {
  const propres = serialisables(messages);
  if (!propres.length) return { ok: false, error: 'Rien à garder.' };
  const c = Conversations.create({ agent_name: agentDe(espace), metadata: { utilisateur: proprietaire(user), titre: String(titre || titreDe(propres)).slice(0, 80), renommee: true } });
  for (const vieille of miennes(user, espace).filter((x) => x.id !== c.id && !x.metadata?.bien).slice(MAX_CONVERSATIONS - 1)) Conversations.delete(vieille.id);
  Conversations.setMessages(c.id, propres);
  return { ok: true, id: c.id };
}

/**
 * Un message de l'assistant ajouté à une conversation existante, sans attendre la personne (24 nov. 2026 : la suite d'un
 * transfert, les dossiers d'un portefeuille pré-analysés après sa réponse). Rend false si la conversation n'existe plus.
 */
export function ajouterMessageAssistant(id, message) {
  const c = id ? Conversations.get(id) : null;
  if (!c) return false;
  const propres = serialisables([{ role: 'assistant', ...message }]);
  if (!propres.length) return false;
  Conversations.setMessages(c.id, [...(c.messages || []), ...propres].slice(-MAX_MESSAGES));
  return true;
}

export function supprimerConversation(user, id, { espace = null } = {}) {
  const c = Conversations.get(id);
  if (!c || c.agent_name !== agentDe(espace) || c.metadata?.utilisateur !== proprietaire(user)) return { ok: false, error: 'Conversation introuvable.' };
  Conversations.delete(id);
  return { ok: true };
}

/** Renommer une conversation : le titre choisi remplace le premier message. */
export function renommerConversation(user, id, titre, { espace = null } = {}) {
  const c = Conversations.get(id);
  if (!c || c.agent_name !== agentDe(espace) || c.metadata?.utilisateur !== proprietaire(user)) return { ok: false, error: 'Conversation introuvable.' };
  const propre = String(titre || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!propre) return { ok: false, error: 'Un titre, même court.' };
  Conversations.setMetadata(c.id, { ...(c.metadata || {}), titre: propre, renommee: true });
  return { ok: true, id: c.id, titre: propre };
}

/**
 * La conversation où une note a été rangée (20 nov. 2026, Jules : « on clique sur une chose à faire et on revient à la
 * conversation ») : celle de la personne qui contient la réponse à cette note.
 */
export function conversationDeLaNote(user, noteId, { espace = null } = {}) {
  if (!noteId) return null;
  const c = miennes(user, espace).find((x) => (x.messages || []).some((m) => m?.role === 'bloc' && m.donnees?.note_id === noteId));
  return c ? c.id : null;
}
