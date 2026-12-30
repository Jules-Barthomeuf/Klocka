// Local ports of the Base44 Deno backend functions (base44/functions/*).
// Each takes (params, ctx) where ctx carries the current user + helpers.

import { Records } from './db.js';
import { sendEmail, mailStatus, listAccounts } from './email.js';
import { composeMail } from './mail.js';
import { llmEnabled, llmStatus } from './llm.js';
import { googleStatus, disconnectAccount } from './google-oauth.js';
import { changerStatut, repousserRelance, ajouterSuivi, statutDe } from './deal/lifecycle.js';
import { alimenterBaseMarche } from './deal/marche.js';
import { lireCases } from './projet-cases.js';
import { secteurGarde } from './projet-secteur.js';
import { projetDeLaCle, projetPourLePublic } from './lien-public.js';
import { parcelleGardee } from './parcelle-projet.js';

// Fait avancer le cycle de vie d'un deal après l'envoi d'un mail d'intention :
// trace l'envoi dans `suivi`, applique la transition de statut correspondante
// et capitalise dans la base marché quand le deal se clôt.
export async function avancerDealApresMail(dealId, intention, sujet, destinataire, user) {
  const deal = Records.findBy('Deal', 'deal_id', dealId);
  if (!deal) return;

  ajouterSuivi(
    deal,
    {
      type: 'mail_envoye',
      intention: intention || null,
      detail: sujet,
      destinataire: Array.isArray(destinataire) ? destinataire.join(', ') : destinataire || null,
    },
    user
  );

  // Mémorise le contact agent si on ne le connaissait pas encore.
  const premierDest = (Array.isArray(destinataire) ? destinataire[0] : destinataire) || null;
  if (premierDest && !deal.contact_agent_email) {
    Records.update('Deal', deal.id, { contact_agent_email: premierDest });
  }

  if (intention === 'demande_documents') {
    changerStatut(deal, 'documents_demandes', { user, note: 'Demande de documents envoyée' });
  } else if (intention === 'relance' && statutDe(deal) === 'documents_demandes') {
    repousserRelance(deal, user);
  }

  // La demande entre au registre des engagements : une attente datée, avec ce
  // qui a été réclamé et à qui. C'est elle — plus un minuteur — qui portera la
  // relance. Après changerStatut : l'échéance hérite de relance_prevue_le.
  if (['demande_documents', 'relance'].includes(intention)) {
    try {
      const { ouvrirDepuisEnvoi } = await import('./deal/engagements.js');
      ouvrirDepuisEnvoi(dealId, { intention, objet: sujet, destinataire, user });
    } catch (e) {
      console.warn('[engagements] ouverture impossible :', e?.message || e);
    }
  } else if (intention === 'refus' || intention === 'abandon') {
    // Un deal de test n'alimente jamais la base marché.
    if (!deal.test) for (const lot of deal.lots || []) alimenterBaseMarche(deal, lot, user);
    // Le bien écarté entre dans la mémoire commerciale : Monday garde ce que
    // Klocka a analysé puis refusé, motif compris. Jamais bloquant.
    if (!deal.test) {
      import('./deal/monday-sync.js')
        .then(({ pousserBien }) =>
          pousserBien(Records.findBy('Deal', 'deal_id', dealId), {
            motif: intention === 'refus' ? 'Refusé après préanalyse' : 'Abandonné après étude des documents',
          })
        )
        .catch((e) => {
          console.warn('[monday] mise à jour impossible :', e?.message || e);
          // Jamais bloquant, mais jamais muet : le suivi du dossier le dit, et
          // le bouton Monday du dossier permet de relancer.
          const d = Records.findBy('Deal', 'deal_id', dealId);
          if (d) ajouterSuivi(d, { type: 'monday_echec', detail: `Twenty CRM non mis à jour : ${e?.message || e}` }, user);
        });
    }
    changerStatut(deal, 'abandonne', {
      user,
      note: intention === 'refus' ? 'Refusé après préanalyse' : 'Abandonné après étude des documents',
    });
  }
}

function normalize(str) {
  return (str || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slimProject(p) {
  return {
    id: p.id,
    titre: p.titre,
    adresse_complete: p.adresse_complete,
    nom_locataire: p.nom_locataire,
    activite_locataire: p.activite_locataire,
    surface_m2: p.surface_m2,
    rendement_locatif: p.rendement_locatif,
    prix_acquisition: p.prix_acquisition,
    statut: p.statut,
    sim_prix_bien_negocie: p.sim_prix_bien_negocie,
    sim_prix_revient: p.sim_prix_revient,
    sim_apport: p.sim_apport,
    sim_montant_credit: p.sim_montant_credit,
    sim_loyer_initial_ht: p.sim_loyer_initial_ht,
    sim_surface: p.sim_surface,
    sim_indexation_loyers: p.sim_indexation_loyers,
    sim_rendement_locatif_global_net: p.sim_rendement_locatif_global_net,
    sim_cashflow_cumule: p.sim_cashflow_cumule,
    sim_creation_richesse_nette: p.sim_creation_richesse_nette,
    sim_multiple_fonds_propres: p.sim_multiple_fonds_propres,
    sim_rendement_net_fonds_propres: p.sim_rendement_net_fonds_propres,
    sim_annee_revente: p.sim_annee_revente,
    sim_prix_vente_net: p.sim_prix_vente_net,
  };
}

// Projects visible to the current user (admins see all).
function accessibleProjects(user) {
  const all = Records.list('Project', { sort: '-created_date' });
  if (user && user.role === 'admin') return all.filter((p) => !p.archived);
  const email = user?.email;
  const master = user?.est_compte_shadow && user?.compte_maitre_email ? user.compte_maitre_email : email;
  return all.filter(
    (p) =>
      !p.archived &&
      (p.client_email === email ||
        p.client_email === master ||
        (Array.isArray(p.client_emails) && (p.client_emails.includes(email) || p.client_emails.includes(master))))
  );
}

export const functions = {
  getMesProjects({ search } = {}, { user }) {
    const accessible = accessibleProjects(user);
    const total = accessible.length;
    let projects = accessible;

    if (search && search.trim()) {
      const q = normalize(search);
      const terms = q.split(' ').filter(Boolean);
      projects = accessible
        .map((p) => {
          const hay = normalize(`${p.titre} ${p.adresse_complete} ${p.nom_locataire} ${p.activite_locataire}`);
          const score = terms.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0);
          return { p, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.p);
    }

    projects = projects.slice(0, 8).map(slimProject);
    return { projects, count: projects.length, total_accessible: total };
  },

  // Le lien public : une clé créée depuis le projet, qu'on peut couper (server/lien-public.js, 25 nov. 2026). Les liens
  // d'avant, faits avec l'identifiant du projet, s'ouvrent encore : ils ont déjà été envoyés.
  async getPublicProject({ id, cle } = {}) {
    if (!id && !cle) return { success: false, error: 'Missing project id' };
    const project = cle ? projetDeLaCle(cle) : Records.get('Project', id);
    if (!project) return { success: false, error: 'Project not found' };
    // Le lien public montre les cases, sans les pièces : /uploads exige un compte.
    // Le secteur gardé aussi (le loyer Equimmox de l'onglet Marché), sans
    // relancer de recherche pour un visiteur.
    // La parcelle déjà lue pour l'onglet Bien : le visiteur ne lance pas le cadastre.
    const cases = lireCases(project, { sansSources: true });
    // La fiche de la société déjà lue (aperçu Pappers de l'onglet Locataire) : le visiteur ne lance pas l'annuaire.
    const { ficheGardee, liensTrouvesGardes, avisGoogleGarde } = await import('./liens-locataire.js');
    const societe_locataire = await ficheGardee(cases?.siren_locataire).catch(() => null);
    const liens_trouves = liensTrouvesGardes(project)?.liens || [];
    // Les actualités gardées du dossier (onglet Bien, 30 nov. 2026) : le visiteur ne lance pas la recherche.
    const presse = (await import('./deal/presse.js')).presseGardee(project.deal_id);
    // Le lien du rapport Géorisques de l'adresse (30 nov. 2026) : la route /api/marche/georisques exige un compte, et son
    // refus renvoyait le visiteur à la connexion dès l'onglet Bien.
    const georisques_url = project.adresse_complete ? await (await import('./parcelle-projet.js')).lienGeorisques(project.adresse_complete).catch(() => null) : null;
    return { success: true, project: { ...projetPourLePublic(project), cases, secteur: secteurGarde(project.id), parcelle_cadastre: parcelleGardee(project), vie_du_local: (await import('./vie-du-local.js')).vieDuLocalGardee(project), societe_locataire, liens_trouves, avis_google: avisGoogleGarde(project), presse, georisques_url } };
  },

  searchProjects({ searchTerm } = {}, { user }) {
    if (!searchTerm) return { error: 'searchTerm is required' };
    const q = normalize(searchTerm);
    const all = accessibleProjects(user);
    const results = all.filter((p) =>
      normalize(`${p.titre} ${p.adresse_complete} ${p.nom_locataire}`).includes(q)
    );
    return { results };
  },

  // --- Mails page ---------------------------------------------------------

  // Turn "envoie le template présentation à Marc" into a ready-to-send draft.
  composeMail(params, ctx) {
    return composeMail(params, ctx);
  },

  // Send a (possibly hand-edited) draft and record it in the history.
  async sendMail(params, { user }) {
    const { from, to, cc, subject, body, template_id, template_titre, replyTo, deal_id, intention, projet_id, pieces } =
      params || {};
    if (!subject || !subject.trim()) return { success: false, error: 'Objet manquant' };
    if (!body || !body.trim()) return { success: false, error: 'Corps du mail vide' };

    // Les pièces d'un projet : on reçoit leurs identifiants, jamais un chemin,
    // et on ne charge que celles du projet. Réservé à l'équipe.
    let attachments = [];
    let jointes = [];
    let ratees = [];
    if (projet_id && Array.isArray(pieces) && pieces.length) {
      if (user?.role !== 'admin') return { success: false, error: "Seule l'équipe peut joindre les pièces d'un projet." };
      const projet = Records.get('Project', projet_id);
      if (!projet) return { success: false, error: 'Projet introuvable' };
      const { chargerPieces } = await import('./pieces-projet.js');
      ({ attachments, jointes, ratees } = await chargerPieces(projet, pieces, { user }));
      // Rien ne part à moitié en silence : une pièce manquante bloque l'envoi,
      // l'analyste la retire ou réessaie.
      if (ratees.length) return { success: false, error: `Pièces impossibles à joindre : ${ratees.join(' ; ')}`, ratees };
    }

    // Deal de test : rien ne part jamais, même avec une boîte connectée.
    // Le cycle de vie avance comme pour un envoi simulé.
    if (deal_id) {
      const deal = Records.findBy('Deal', 'deal_id', deal_id);
      if (deal?.test) {
        await avancerDealApresMail(deal_id, intention, subject, to, user);
        return { success: false, simulated: true, test: true };
      }
    }

    // `owner` restricts the sendable mailboxes to the caller's own.
    const resultat = await sendEmail({
      from,
      owner: user?.email,
      to,
      cc,
      subject,
      body,
      replyTo,
      template_id,
      template_titre,
      deal_id,
      intention,
      attachments,
      projet_id: projet_id || null,
    });
    if (jointes.length) resultat.pieces_jointes = jointes;

    // Un envoi lié à un deal fait avancer son cycle de vie. Le mode simulé
    // (aucun compte connecté) avance aussi : en local, le flux prime.
    if (deal_id && (resultat.success || resultat.simulated)) {
      try {
        await avancerDealApresMail(deal_id, intention, subject, to, user);
      } catch (e) {
        console.error('[deal] suivi après envoi impossible :', e?.message || e);
      }
    }
    return resultat;
  },

  // Sender accounts + config banner on the Mails page.
  async getMailStatus(params, { user }) {
    return { ...(await mailStatus(user?.email)), llm: llmEnabled, ia: llmStatus(), google: googleStatus() };
  },

  /**
   * Les mails partis de la plateforme, du plus récent au plus ancien.
   *
   * Chacun ne voit que ce qui est sorti de ses propres boîtes ; le registre
   * (EmailLog) garde aussi les envois simulés et les échecs, et c'est
   * justement ce qu'on veut lire quand un mail n'arrive pas.
   */
  getMailHistory({ limite = 50 } = {}, { user }) {
    const miennes = new Set(listAccounts(user?.email).map((a) => String(a.id).toLowerCase()));
    const envois = Records.list('EmailLog', { sort: '-sent_at' })
      .filter((m) => (m.direction || 'sortant') === 'sortant')
      .filter((m) => miennes.has(String(m.expediteur || m.from || '').toLowerCase()))
      .slice(0, Math.min(200, Math.max(1, Number(limite) || 50)))
      .map((m) => ({
        id: m.id,
        le: m.sent_at || m.created_date || null,
        de: m.expediteur || m.from || null,
        a: m.destinataire || m.to || '',
        sujet: m.sujet || m.subject || '(sans objet)',
        statut: m.statut || 'envoye',
        erreur: m.error || null,
        deal_id: m.deal_id || null,
        intention: m.intention || null,
      }));
    return { envois, total: envois.length };
  },

  // La boîte qui envoie par défaut pour la personne connectée. Seule une boîte
  // qu'elle a elle-même rattachée peut l'être.
  setDefaultMailAccount({ email } = {}, { user }) {
    if (!user?.email) return { success: false, error: 'Non connecté' };
    const cible = String(email || '').toLowerCase();
    if (!listAccounts(user.email).some((a) => a.id === cible)) return { success: false, error: 'Ce compte ne vous appartient pas.' };
    const moi = Records.filter('User', { email: String(user.email).toLowerCase() })[0];
    if (!moi) return { success: false, error: 'Compte introuvable' };
    Records.update('User', moi.id, { boite_envoi: cible });
    return { success: true, email: cible };
  },

  // Unlink a Google mailbox (revokes nothing on Google's side, just forgets it).
  disconnectMailAccount({ email } = {}, { user }) {
    if (!email) return { success: false, error: 'Adresse manquante' };
    // Never let someone unlink a colleague's mailbox.
    const mine = listAccounts(user?.email).some((a) => a.id === String(email).toLowerCase());
    if (!mine) return { success: false, error: 'Ce compte ne vous appartient pas.' };
    // La boîte d'AK porte ses jetons Chat, Gmail et Drive : la retirer ferait
    // taire l'assistant. On choisit une autre boîte par défaut à la place.
    const ak = (process.env.AK_COMPTE || 'sourcing@klocka.immo').trim().toLowerCase();
    if (String(email).toLowerCase() === ak) {
      return { success: false, error: `${ak} est la boîte de l'assistant AK : elle reste connectée. Choisissez une autre boîte pour vos envois.` };
    }
    return disconnectAccount(email);
  },

  // Import Drive « à l'ancienne » de la page Projets : conservé tant que le
  // bouton existe côté admin. Le vrai classement Drive du workflow d'analyse
  // passe, lui, par /api/preanalyse/dossiers/:dealId/drive.
  importFromGoogleDrive() {
    return {
      success: false,
      error: "Import Drive indisponible ici : utilisez « Classer dans le Drive » depuis l'analyse du deal.",
    };
  },
};

export function callFunction(name, params, ctx) {
  const fn = functions[name];
  if (!fn) return { error: `Unknown function: ${name}` };
  return fn(params || {}, ctx || {});
}
