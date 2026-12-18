// Les fiches qu'un agent nous a envoyées, sur sa fiche (24 nov. 2026, Jules : « il y a des agents qui nous ont envoyé
// des fiches mais leur fiche est vide ; ce serait trop long de remplir manuellement à chaque fois »).
//
// Ce qui est sûr, sans IA et sans OK : la Mémoire garde, pour chaque fiche reçue, l'agent lu dessus (nom, adresse,
// téléphone, agence). La fiche de l'agent va les chercher à chaque ouverture : par son adresse, sinon son téléphone,
// sinon son nom (avec la même agence quand les deux la disent). Une fiche supprimée de la Mémoire en sort d'elle-même ;
// rien n'est écrit, rien n'est à rattraper. Les fiches se comptent comme le record et les statistiques
// (record-memoire.js, `lignesFiches`) : même bien revenu par un autre envoi la même semaine compté une fois.
// Pur pour le rapprochement et le résumé ; `envoisDeLAgent` lit la base.

import db, { Records } from '../db.js';
import { ENTITE } from '../memoire/memoire.js';
import { lignesFiches } from '../memoire/record-memoire.js';
import { montant } from '../montants.js';
import { promesseDe } from '../prospection/fiches-promises.js';
import { projetsLegers } from '../lectures-legeres.js';

const ORIGINES = ['transfert', 'scraper', 'veille', 'whatsapp', 'dossier', 'drive'];
const min = (e) => String(e || '').trim().toLowerCase();
const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const mots = (t) => sansAccents(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((m) => m.length > 1);
// Le téléphone par ses neuf derniers chiffres : « +33 6 20 41 12 06 » et « 06 20 41 12 06 » sont le même.
const tel = (t) => { const c = String(t || '').replace(/\D/g, ''); return c.length >= 9 ? c.slice(-9) : null; };
const estEquipe = (e) => /@klocka\.immo$/.test(e);
// Les mots d'une agence qui ne la distinguent pas.
const VIDES = new Set(['immobilier', 'immo', 'agence', 'groupe', 'commerce', 'commerces', 'conseil', 'transaction', 'transactions', 'entreprise', 'entreprises', 'sas', 'sarl', 'the', 'les', 'des', 'and']);

/** Pure : ce qui reconnaît un agent : ses adresses, ses téléphones, son nom en mots triés, les mots de son agence. */
export function identiteAgent({ nom = null, emails = [], telephones = [], agence = null, twentyIds = [] } = {}) {
  const m = mots(nom);
  return {
    twentyIds: new Set(twentyIds.filter(Boolean)),
    emails: new Set(emails.map(min).filter((e) => e && !estEquipe(e))),
    telephones: new Set(telephones.map(tel).filter(Boolean)),
    nom: m.length >= 2 ? [...m].sort().join(' ') : null,
    agence: new Set(mots(agence).filter((x) => !VIDES.has(x))),
  };
}

/** Pure : ce bien de la Mémoire vient-il de cet agent ? `par` : comment on l'a reconnu, ou null. */
export function venuDe(b, id) {
  const ag = b?.agent || {};
  // Le lien posé par la Mémoire vers sa ligne d'Agent immobilier (memoire/twenty.js) : le plus sûr.
  if (b?.twenty_agent_id && id.twentyIds?.has(b.twenty_agent_id)) return 'twenty';
  const e = min(b?.agent_email || ag.email);
  if (e && id.emails.has(e)) return 'adresse';
  const t = tel(ag.telephone);
  if (t && id.telephones.has(t)) return 'telephone';
  const m = mots(ag.nom);
  if (id.nom && m.length >= 2 && [...m].sort().join(' ') === id.nom) {
    // Le même nom : il faut que l'agence ne le contredise pas (deux « Sophie Martin » de deux agences).
    const a = mots(ag.agence).filter((x) => !VIDES.has(x));
    if (!a.length || !id.agence.size || a.some((x) => id.agence.has(x))) return 'nom';
  }
  return null;
}

const libelleBien = (b) => {
  const quoi = b.locataire_nom || b.locataire_activite || b.type_actif || 'Fiche';
  const ou = [b.adresse?.rue, b.ville || b.adresse?.ville].filter(Boolean).join(', ');
  return { titre: `${quoi.charAt(0).toUpperCase()}${quoi.slice(1)}`, ou: ou || null };
};

const jourCourt = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Pure : la phrase en tête : combien, d'où, quoi, la dernière, par qui elles nous sont venues le plus souvent. */
export function resumeDesEnvois(lignes = [], { prenomDe = (e) => e } = {}) {
  if (!lignes.length) return null;
  const compte = (cles) => { const m = new Map(); for (const k of cles.filter(Boolean)) m.set(k, (m.get(k) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  const villes = compte(lignes.map((l) => l.ville));
  const types = compte(lignes.map((l) => l.type));
  const via = compte(lignes.map((l) => l.qui).filter((q) => q && q !== 'personne'));
  const n = lignes.length;
  const phrase = [`${n} fiche${n > 1 ? 's' : ''} envoyée${n > 1 ? 's' : ''}`];
  if (villes.length) phrase.push(`${villes.slice(0, 4).map(([v, k]) => (k > 1 ? `${v} (${k})` : v)).join(', ')}${villes.length > 4 ? '…' : ''}`);
  const fin = [];
  if (types.length) fin.push(types.slice(0, 2).map(([t, k]) => (k > 1 && types.length > 1 ? `${t} (${k})` : t)).join(', '));
  fin.push(`la dernière le ${jourCourt(lignes[0].jour)}${via.length ? `, via ${prenomDe(via[0][0])}` : ''}`);
  return `${phrase.join(' : ')} ; ${fin.join(' ; ')}.`;
}

const lienGmail = (m) => (m?.gmail_message_id ? `https://mail.google.com/mail/u/${encodeURIComponent(m.compte || 0)}/#all/${m.gmail_message_id}` : null);

/** Pure : les fiches de l'agent, de la plus récente à la plus ancienne, et ses coordonnées lues dessus. */
export function fichesDeLAgent(biens = [], id, ctx = {}) {
  const siennes = biens.filter((b) => !b.supprime_le && venuDe(b, id));
  const comptees = new Map(lignesFiches(siennes, ctx).map((l) => [l.id, l]));
  const lignes = siennes.filter((b) => comptees.has(b.id)).map((b) => {
    const l = comptees.get(b.id);
    const { titre, ou } = libelleBien(b);
    return {
      id: b.id, jour: l.jour, qui: l.qui, titre, ou, ville: b.ville || b.adresse?.ville || null, type: b.type_actif || null,
      prix: montant(b.prix), loyer: b.loyer_annuel ? `${montant(b.loyer_annuel)} de loyer` : null,
      // Le rendement brut, à droite de chaque fiche dans la nouvelle fiche (1er déc. 2026, Jules).
      rendement: Number(b.prix) > 0 && Number(b.loyer_annuel) > 0 ? Math.round((Number(b.loyer_annuel) / Number(b.prix)) * 1000) / 10 : null,
      fiche: b.fiche?.url ? { url: b.fiche.url, nom: b.fiche.nom || null } : null, par: venuDe(b, id),
      // De quoi ouvrir chaque fiche et la supprimer (18 déc. 2026, Jules : « pas possible de cliquer sur certaines, pas
      // possible de supprimer ») : son dossier, sinon le mail qui l'a apportée dans Gmail ; son id dans la Mémoire.
      memoire_id: b.id, deal_id: b.deal_id || null, mail_url: lienGmail(ctx.mails?.get?.(b.mail_recu_id)),
      // Pour l'historique : l'envoi qui l'a apportée (un mail en porte parfois plusieurs), quand et par où.
      envoi: b.mail_recu_id || b.envoi_id || (b.deal_id ? `deal:${b.deal_id}` : `id:${b.id}`), recu_le: b.recu_le || b.created_date || null, origine: b.origine || null,
    };
  }).sort((a, b) => b.jour.localeCompare(a.jour));
  // Ses coordonnées, de la fiche la plus récente qui les dit.
  const recentes = [...siennes].sort((a, b) => String(b.recu_le || '').localeCompare(String(a.recu_le || '')));
  const lu = (f) => recentes.map((b) => f(b.agent || {}, b)).find(Boolean) || null;
  return {
    lignes,
    contact: { telephone: lu((a) => a.telephone), email: lu((a, b) => min(b.agent_email || a.email) || null), agence: lu((a) => a.agence) },
  };
}

/**
 * Pure : ce que sont devenues les fiches d'un agent (18 déc. 2026, Jules, planche /PlancheChoix, choix A pour la fiche
 * agent). `lignes` : ses fiches (fichesDeLAgent) ; `projetsParDeal` : les dossiers devenus projet (Set de deal_id). Un
 * dossier qui porte deux fiches compte une fois.
 */
export function devenirDesFiches(lignes = [], projetsParDeal = new Set()) {
  const dossiers = new Set(lignes.map((l) => l.deal_id).filter(Boolean));
  return { fiches: lignes.length, dossiers: dossiers.size, projets: [...dossiers].filter((d) => projetsParDeal.has(d)).length };
}

/**
 * Pure : ses promesses tenues. `appels` : ses AppelAgent ; `jours` : les jours de ses fiches reçues (AAAA-MM-JJ). Une
 * promesse (il dit qu'il envoie une fiche, ou qu'il va regarder ce qu'il a : fiches-promises.js, sans IA) est tenue quand
 * une fiche arrive le jour même ou après, avant la promesse suivante. Rend null s'il n'a jamais rien promis.
 */
export function promessesDeLAgent(appels = [], jours = []) {
  const recus = [...jours].filter(Boolean).sort();
  const promesses = appels.filter((x) => x?.le && !x.essai && !x.annule_le && x.etat !== 'remplace')
    .map((x) => ({ x, p: promesseDe(x) })).filter(({ p }) => p?.genre === 'promis')
    .map(({ x, p }) => ({ le: String(x.le).slice(0, 10), phrase: p.phrase }))
    .sort((a, b) => a.le.localeCompare(b.le));
  if (!promesses.length) return null;
  const marquees = promesses.map((pr, i) => {
    const fin = promesses[i + 1]?.le || '9999-12-31';
    return { ...pr, tenue: recus.some((j) => j >= pr.le && (j < fin || (j === fin && fin === pr.le))) };
  });
  const derniere = marquees.at(-1);
  return { total: marquees.length, tenues: marquees.filter((m) => m.tenue).length, derniere };
}

/** Ses promesses quand il n'a encore envoyé aucune fiche : toutes en attente (18 déc. 2026). */
export function promessesSansFiche(cle) {
  const a = agentDe(String(cle || ''));
  return a?.id ? promessesDeLAgent(Records.filter('AppelAgent', { agent_id: a.id }), []) : null;
}

/**
 * Pure : les projets nés des dossiers de ses fiches (`lignes` : fichesDeLAgent ; `projets` : { id, titre, deal_id,
 * adresse_complete, ville, prix_acquisition, sim_prix_bien_fai, created_date }), le plus récent d'abord, avec la fiche
 * d'où chacun vient.
 */
export function projetsDuDossierDesFiches(lignes = [], projets = []) {
  const ficheDe = new Map();
  for (const l of [...lignes].sort((a, b) => String(a.jour).localeCompare(String(b.jour)))) if (l.deal_id && !ficheDe.has(l.deal_id)) ficheDe.set(l.deal_id, l);
  return projets.filter((p) => !p.archive && !p.archived && ficheDe.has(p.deal_id))
    .sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')))
    .map((p) => {
      const f = ficheDe.get(p.deal_id);
      const prix = Number(p.prix_acquisition) || Number(p.sim_prix_bien_fai) || null;
      return { id: p.id, titre: p.titre || f.titre || 'Projet', ou: p.adresse_complete || p.ville || f.ou || null, prix: prix ? montant(prix) : null,
        le: p.created_date || null, deal_id: p.deal_id, fiche: { titre: f.titre, ou: f.ou, jour: f.jour } };
    });
}

/** L'agent derrière une clé de fiche : celui de la Prospection, ou celui que Twenty a lié (`twenty_id`). */
function agentDe(cle) {
  if (cle.startsWith('agent:')) return Records.get('AgentImmo', cle.slice(6));
  if (cle.startsWith('twenty:agentImmobilier:')) {
    const tid = cle.slice(23);
    return Records.findBy('AgentImmo', 'twenty_id', tid) || null;
  }
  return null;
}

/**
 * Les fiches reçues d'un agent, pour sa fiche : `{ lignes, resume, contact }`, ou null s'il n'en a envoyé aucune.
 * `nom` : le nom de la fiche, quand l'agent n'est connu que de Twenty.
 */
export function envoisDeLAgent(cle, { nom = null, prenomDe = (e) => e, toutes = false, emails = [], telephones = [] } = {}) {
  const c = String(cle || '');
  const a = agentDe(c);
  // L'agent connu de Twenty seul (18 déc. 2026, Jules : « des agents dont j'ai reçu plein de fiches, ça ne me les met
  // pas ») : son adresse et son téléphone de Twenty (`emails`, `telephones`, lus par la route) et l'id de sa ligne, pas
  // seulement son nom ; Twenty, lui, les compte par l'adresse.
  const twentyIds = [a?.twenty_id, c.startsWith('twenty:agentImmobilier:') ? c.slice(23) : null].filter(Boolean);
  if (!a && !nom && !twentyIds.length && !emails.length) return null;
  const id = identiteAgent({
    nom: a?.nom_crm || a?.nom || nom, emails: [...(a?.emails || []), ...emails.filter(Boolean)],
    telephones: [...(a?.telephones || []), ...telephones.filter(Boolean)], agence: a?.agence || null, twentyIds,
  });
  if (!id.emails.size && !id.telephones.size && !id.nom && !id.twentyIds.size) return null;
  const biens = db.prepare(`SELECT id, data FROM records WHERE entity = ? AND json_extract(data, '$.origine') IN (${ORIGINES.map(() => '?').join(',')}) AND json_extract(data, '$.supprime_le') IS NULL`)
    .all(ENTITE, ...ORIGINES).map((r) => ({ ...JSON.parse(r.data), id: r.id }));
  const candidats = biens.filter((b) => venuDe(b, id));
  if (!candidats.length) return null;
  const mails = new Map();
  for (const mid of new Set(candidats.map((b) => b.mail_recu_id).filter(Boolean))) { const m = Records.get('MailRecu', mid); if (m) mails.set(mid, m); }
  const deals = new Map();
  for (const did of new Set(candidats.map((b) => b.deal_id).filter(Boolean))) { const d = Records.findBy('Deal', 'deal_id', did); if (d) deals.set(did, d); }
  const { lignes, contact } = fichesDeLAgent(candidats, id, { mails, deals });
  if (!lignes.length) return null;
  // Les coordonnées de la plateforme d'abord ; celles des fiches comblent ce qui manque, et se disent « lues sur ses fiches ».
  const coord = {
    telephone: a?.telephones?.[0] || contact.telephone, email: a?.emails?.find((e) => !estEquipe(min(e))) || contact.email, agence: a?.agence || contact.agence,
  };
  const luesSurFiches = ['telephone', 'email', 'agence'].filter((k) => coord[k] && coord[k] === contact[k] && !(k === 'telephone' ? a?.telephones?.length : k === 'email' ? a?.emails?.length : a?.agence));
  // Ce que sont devenues ses fiches et ses promesses (18 déc. 2026) : lu à l'ouverture, rien n'est écrit.
  const projetsDesDossiers = projetsLegers().filter((x) => !x.test && !x.essai && x.deal_id);
  const projetsParDeal = new Set(projetsDesDossiers.map((x) => x.deal_id));
  // Les projets faits avec lui (18 déc. 2026, Jules : « on doit aussi voir les projets qu'on a faits avec cette personne,
  // dans Fiches, un peu les deux ») : ceux nés du dossier d'une de ses fiches, le plus récent d'abord.
  const projets = projetsDuDossierDesFiches(lignes, projetsDesDossiers);
  const promesses = a?.id ? promessesDeLAgent(Records.filter('AppelAgent', { agent_id: a.id }), lignes.map((l) => l.jour)) : null;
  return {
    lignes: (toutes ? lignes : lignes.slice(0, 40)).map((l) => ({ ...l, qui: l.qui && l.qui !== 'personne' ? prenomDe(l.qui) : null })),
    total: lignes.length,
    devenir: devenirDesFiches(lignes, projetsParDeal),
    projets,
    promesses,
    resume: resumeDesEnvois(lignes, { prenomDe }),
    contact: { ...coord, lues_sur_fiches: luesSurFiches },
  };
}

// ---------------------------------------------------------------------------
// Les envois dans l'historique de l'agent (27 nov. 2026, Jules : « dès qu'il nous envoie des fiches, dans l'historique
// ça rajoute un échange de mail ; là Maxime l'avait appelé, et ensuite c'était marqué directement fiche reçue »). Une
// ligne par envoi (un mail qui porte deux fiches fait une ligne), datée de sa réception, à côté des appels. Écrit une
// fois par envoi (EntreeDossier.envoi_cle) ; rien d'autre n'est touché sur la fiche, ni réécrit, ni effacé.
// ---------------------------------------------------------------------------

const CANAL = { transfert: 'Mail reçu', scraper: 'Mail reçu', veille: 'Mail reçu', dossier: 'Mail reçu', whatsapp: 'Message WhatsApp reçu', drive: 'Fiche déposée dans le Drive' };

/** Pure : les lignes d'historique des envois d'un agent, une par envoi, de la plus ancienne à la plus récente. */
export function lignesDesEnvois(lignes = []) {
  const parEnvoi = new Map();
  for (const l of lignes) {
    if (!l.envoi) continue;
    if (!parEnvoi.has(l.envoi)) parEnvoi.set(l.envoi, []);
    parEnvoi.get(l.envoi).push(l);
  }
  return [...parEnvoi.entries()].map(([envoi, ls]) => {
    const tries = [...ls].sort((a, b) => String(a.recu_le || a.jour).localeCompare(String(b.recu_le || b.jour)));
    const l0 = tries[0];
    const le = l0.recu_le && String(l0.recu_le).slice(0, 10) === l0.jour ? l0.recu_le : `${l0.jour}T12:00:00.000Z`;
    const quoi = tries.map((l) => {
      const chiffres = [l.prix, l.loyer].filter(Boolean).join(', ');
      return `${l.titre}${l.ou ? ` à ${l.ou}` : ''}${chiffres ? ` (${chiffres})` : ''}`;
    });
    const n = tries.length;
    const qui = l0.qui && l0.qui !== 'personne' ? l0.qui : null;
    const texte = `${CANAL[l0.origine] || 'Fiche reçue'}${qui ? ` par ${qui}` : ''} : ${n > 1 ? `${n} fiches, ` : 'une fiche, '}${quoi.join(' ; ')}`;
    return { envoi, le, par: qui, texte };
  }).sort((a, b) => String(a.le).localeCompare(String(b.le)));
}

/**
 * Écrit dans l'historique d'une fiche d'agent les envois qui n'y sont pas encore ; la fiche doit exister. Rend le nombre
 * de lignes écrites.
 */
export function historiqueDesEnvois(cle, { nom = null, emails = [], telephones = [] } = {}) {
  const c = String(cle || '');
  if (!Records.findBy('FicheDossier', 'cle', c)) return 0;
  // `qui` reste l'adresse de l'analyste (prenomDe par défaut la rend telle quelle) : `par` de la ligne.
  const e = envoisDeLAgent(c, { nom, toutes: true, emails, telephones });
  if (!e) return 0;
  let n = 0;
  for (const l of lignesDesEnvois(e.lignes)) {
    const k = `${c}|${l.envoi}`;
    if (Records.findBy('EntreeDossier', 'envoi_cle', k)) continue;
    Records.create('EntreeDossier', { fiche_cle: c, genre: 'evenement', texte: l.texte.replace(/ par ([a-z0-9._-]+)@klocka\.immo/i, (_, p) => ` par ${p.split('.')[0].replace(/^./, (x) => x.toUpperCase())}`), raison: null, note_id: null, par: l.par && /@/.test(l.par) ? l.par : null, le: l.le, ordre: 0, source: 'fiches', envoi_cle: k });
    n += 1;
  }
  return n;
}
