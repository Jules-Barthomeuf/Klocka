// Le Dashboard de l'équipe (12 déc. 2026, Jules : « un tableau de bord pour savoir exactement quoi faire et consulter les
// derniers clients rentrés » ; refait le même jour après « c'est juste horrible ») : la bande de chiffres de la semaine,
// Nos clients (Twenty, et leur stratégie). Le plateau vit dans plateau.js. Sans IA : tout se lit dans la base ; les deals et les honoraires
// du Dashboard viennent de /api/suivi-transactions, comme la page Suivi.

const bas = (e) => String(e || '').trim().toLowerCase();
const jourParis = (d) => d.toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
const jourIso = (d) => d.toISOString().slice(0, 10);
const moinsJours = (d, n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() - n); return x; };

/** Pure : le lundi de la semaine de `aujourdhui` (AAAA-MM-JJ) et celui d'avant. */
export function semaines(aujourdhui) {
  const ici = new Date(`${aujourdhui}T12:00:00Z`);
  const lundi = jourIso(moinsJours(ici, (ici.getUTCDay() + 6) % 7));
  return { lundi, lundi_avant: jourIso(moinsJours(new Date(`${lundi}T12:00:00Z`), 7)) };
}

/** Pure : les fiches reçues par `email` cette semaine et la semaine d'avant. `lignes` : [{ qui, jour }] de la Mémoire. */
export function fichesDeLaSemaine(lignes, email, { lundi, lundi_avant }) {
  const moi = bas(email);
  const siennes = lignes.filter((l) => bas(l.qui) === moi).map((l) => String(l.jour || '').slice(0, 10));
  return { cette_semaine: siennes.filter((j) => j >= lundi).length, semaine_derniere: siennes.filter((j) => j >= lundi_avant && j < lundi).length };
}

/**
 * Pure : jour par jour, du lundi au dimanche, combien de `jours` (AAAA-MM-JJ) tombent sur chacun ; null pour les jours à
 * venir (13 déc. 2026, Jules : « une petite courbe pour voir sur cette semaine le nombre de présentations »).
 */
// Un jour vaut un, ou { jour, n } vaut n (les flèches de Projets présentés, 15 déc. 2026).
export function parJour(jours, { lundi, aujourdhui }) {
  const base = Date.parse(`${lundi}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => {
    const j = new Date(base + i * 86400000).toISOString().slice(0, 10);
    return j > aujourdhui ? null : Math.max(0, jours.reduce((t, x) => t + (typeof x === 'string' ? (x === j ? 1 : 0) : (x.jour === j ? x.n : 0)), 0));
  });
}

/**
 * Pure : jour par jour sur les `n` derniers jours glissants jusqu'à `aujourdhui` compris, le plus ancien d'abord (17 déc.
 * 2026, Jules : « au survol, le graphique qui se trace ; sur un mois glissant »). Mêmes entrées que parJour.
 */
export function parJourGlissant(jours, aujourdhui, n = 30) {
  const fin = Date.parse(`${aujourdhui}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => {
    const j = new Date(fin - (n - 1 - i) * 86400000).toISOString().slice(0, 10);
    return Math.max(0, jours.reduce((t, x) => t + (typeof x === 'string' ? (x === j ? 1 : 0) : (x.jour === j ? x.n : 0)), 0));
  });
}

/** Les chiffres rapides : présentations et fiches de la semaine, et leur courbe jour par jour. */
export async function chiffres(user, { maintenant = new Date() } = {}) {
  const { presentationsDeLaSemaine, presentationsAjoutees } = await import('./objectifs.js');
  const { lignesDeLaMemoire } = await import('./memoire/record-memoire.js');
  const p = await presentationsDeLaSemaine({ maintenant });
  const moi = (p.personnes || []).find((x) => x.email === bas(user?.email)) || null;
  const s = semaines(jourParis(maintenant));
  const aujourdhui = jourParis(maintenant);
  let fiches = null;
  let fichesEquipe = null;
  let fichesMois = null;
  try {
    const lignes = lignesDeLaMemoire();
    fiches = fichesDeLaSemaine(lignes, user?.email, s);
    fiches.par_jour = parJour(lignes.filter((l) => bas(l.qui) === bas(user?.email)).map((l) => String(l.jour || '').slice(0, 10)), { lundi: s.lundi, aujourdhui });
    // Tout le monde (17 déc. 2026, Jules : « on peut changer, moi ou tout le monde ») : toutes les fiches de la Mémoire.
    const jours = lignes.map((l) => String(l.jour || '').slice(0, 10));
    fichesEquipe = { cette_semaine: jours.filter((j) => j >= s.lundi).length, semaine_derniere: jours.filter((j) => j >= s.lundi_avant && j < s.lundi).length, par_jour: parJour(jours, { lundi: s.lundi, aujourdhui }) };
    fichesMois = { moi: parJourGlissant(lignes.filter((l) => bas(l.qui) === bas(user?.email)).map((l) => String(l.jour || '').slice(0, 10)), aujourdhui), equipe: parJourGlissant(jours, aujourdhui) };
  } catch { /* sans la Mémoire, la case se tait */ }
  // Les projets présentés jour par jour : les siens, ou ceux de l'équipe (comptés comme presentationsDeLaSemaine).
  const { Records } = await import('./db.js');
  const equipe = new Set((p.personnes || []).map((x) => x.email));
  const qui = moi ? new Set([moi.email]) : equipe;
  const projetsTous = Records.list('Project').filter((x) => !x.test && !x.essai && x.created_date);
  const ajouts = presentationsAjoutees();
  const joursDe = (q) => projetsTous.filter((x) => q.has(bas(x.created_by))).map((x) => jourParis(new Date(x.created_date))).concat(ajouts.filter((x) => q.has(x.qui)));
  const projets = joursDe(qui);
  // Les projets entrés dans la plateforme (17 déc. 2026, Jules : « les nouveaux projets qu'on a rentrés cette semaine, ce
  // mois-ci ; moi et équipe ») : les projets créés seuls, sans les présentations ajoutées aux flèches.
  const mois = aujourdhui.slice(0, 7);
  const entres = (filtre) => {
    const jours = projetsTous.filter(filtre).map((x) => jourParis(new Date(x.created_date)));
    return { cette_semaine: jours.filter((j) => j >= s.lundi).length, ce_mois: jours.filter((j) => j.startsWith(mois)).length, par_jour: parJour(jours, { lundi: s.lundi, aujourdhui }) };
  };
  // Les noms qui me désignent dans « Suivi par » des transactions (equipe.json du CRM), pour « Mes dossiers ».
  const { equipeDuSuivi } = await import('./suivi-transactions.js');
  const mesNoms = equipeDuSuivi().filter((x) => x.email === bas(user?.email)).flatMap((x) => [x.nom, x.valeur]).filter(Boolean);
  return {
    // Les 30 derniers jours, jour par jour, pour le graphique du survol (17 déc. 2026).
    fiches_mois: fichesMois,
    presentations_mois: { moi: moi ? parJourGlissant(joursDe(new Set([moi.email])), aujourdhui) : null, equipe: parJourGlissant(joursDe(equipe), aujourdhui) },
    projets_moi: entres((x) => bas(x.created_by) === bas(user?.email)),
    projets_equipe: entres(() => true),
    mes_noms: [...new Set(mesNoms)],
    // Moi et tout le monde, côte à côte (17 déc. 2026) : la colonne du Dashboard bascule de l'un à l'autre sans relire.
    presentations_moi: moi ? { fait: moi.cette_semaine, cible: p.cible, semaine_derniere: moi.semaine_derniere, ajustable: true, par_jour: parJour(projets, { lundi: s.lundi, aujourdhui }) } : null,
    presentations_equipe: { fait: p.equipe.cette_semaine, cible: p.equipe.cible, semaine_derniere: p.equipe.semaine_derniere, par_jour: parJour(joursDe(equipe), { lundi: s.lundi, aujourdhui }) },
    fiches_equipe: fichesEquipe,
    ok: true,
    presentations: { ...(moi ? { fait: moi.cette_semaine, cible: p.cible, equipe: false, semaine_derniere: moi.semaine_derniere, ajustable: true }
      : { fait: p.equipe.cette_semaine, cible: p.equipe.cible, equipe: true, semaine_derniere: p.equipe.semaine_derniere }), par_jour: parJour(projets, { lundi: s.lundi, aujourdhui }) },
    fiches,
  };
}

/**
 * Pure : Nos clients (13 déc. 2026, Jules : « pas Clients à servir : Nos clients ; des cartes en hauteur, comme des
 * documents, cinq par ligne ; un clic ouvre sa fiche directement sur Stratégie »). Les clients en cours de Twenty, ceux qui
 * ont une stratégie d'abord (la plus récente), puis les plus récemment touchés ; au plus `limite`.
 * `strategies` : Map (id de Twenty, ou `nom:<nom normé>`) → { resume, le, exemple } ; `cleNom` : nom → sa clé.
 */
const STATUTS = { RECHERCHE: 'En recherche', STAND_BY: 'En pause', OFFRE: 'Offre en cours', SIGNE: 'Signé', NEGOCIATION: 'Négociation', PROJET_SIGNE: 'Projet signé', ABANDONNE: 'Abandonné', DEF_STRATEGIE: 'Stratégie en cours', FINANCEMENT: 'Financement', DECOUVERTE: 'Découverte' };
const lisible = (v) => (v ? STATUTS[v] || String(v).charAt(0) + String(v).slice(1).toLowerCase().replace(/_/g, ' ') : null);
// `tous` (16 déc. 2026, Jules : « dans Clients, on doit juste voir les différents clients ; un clic, chaque champ se
// modifie ») : tous les clients de Twenty, leur groupe avec eux (en cours, signés, en pause), sans limite.
const GROUPES = { CLIENTS_EN_COURS: 'en_cours', CLIENTS_SIGNES: 'signes', CLIENTS_STAND_BY_ARCHIVEE: 'pause' };
export function nosClientsDe(lignes = [], strategies = new Map(), cleNom = (n) => n, { limite = 10, tous = false } = {}) {
  return lignes
    .filter((c) => (tous || c.groupe === 'CLIENTS_EN_COURS') && !c.deletedAt)
    .map((c) => {
      const nom = typeof c.name === 'string' ? c.name : [c.name?.firstName, c.name?.lastName].filter(Boolean).join(' ');
      const st = strategies.get(c.id) || strategies.get(cleNom(nom)) || null;
      const l = c.localisation || {};
      return {
        id: c.id, cle: `twenty:clients:${c.id}`, nom: nom || 'Client sans nom',
        budget: Number(c.budget) || null, apport: Number(c.fondPropre) || null,
        lieu: l.addressCity || String(l.addressStreet1 || '').replace(/,\s*France$/, '') || c.lieuDeRecherche || null,
        // Son entrée (17 déc. 2026, Jules : « rentré il y a moins d'une semaine : Nouveau client ») : la date de Monday gardée
        // dans Twenty, sinon sa création dans Twenty.
        entre_le: [c.mondayCreeLe, c.createdAt].find((d) => d && !Number.isNaN(Date.parse(d))) || null,
        statut: lisible(c.statutClient), suivi_par: String(c.personnes || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean),
        information: String(c.information || c.remarque || '').trim().slice(0, 220) || null,
        strategie: st, maj: c.updatedAt || null, photo: c.photo_klocka || null, groupe: GROUPES[c.groupe] || null,
      };
    })
    .sort((a, b) => (!!b.strategie - !!a.strategie) || String(b.strategie?.le || '').localeCompare(String(a.strategie?.le || '')) || String(b.maj || '').localeCompare(String(a.maj || '')))
    .slice(0, limite);
}

let gardes = null; // { t, lignes } : la liste de Twenty, gardée deux minutes
/** Un champ d'un client changé depuis une fiche : la liste se relit à la demande suivante. */
export const oublierClients = () => { gardes = null; };
export async function clientsDuDashboard({ maintenant = Date.now(), tous = false } = {}) {
  const { twentyConfigure, lister } = await import('./twenty.js');
  if (!twentyConfigure()) return { ok: true, twenty: false, clients: [] };
  if (!gardes || maintenant - gardes.t > 120000) gardes = { t: maintenant, lignes: await lister('clientsListe', { limite: 2000 }) };
  const { strategiesParClient, cleNom } = await import('./visio/strategie-client.js');
  // Leur tête (13 déc. 2026, Jules : « qu'il y ait leur tête à chaque fois ») : celle que Klocka a déjà en base, comme dans
  // le CRM (crm/photos-lignes.js, rien cherché dehors) ; sinon les initiales.
  const { avecPhotos } = await import('./crm/photos-lignes.js');
  const clients = nosClientsDe(gardes.lignes, strategiesParClient(), cleNom, tous ? { tous: true, limite: Infinity } : undefined);
  const ids = new Set(clients.map((c) => c.id));
  const photos = new Map(avecPhotos('clients', gardes.lignes.filter((l) => ids.has(l.id))).map((l) => [l.id, l.photo_klocka || null]));
  return { ok: true, twenty: true, clients: clients.map((c) => ({ ...c, photo: photos.get(c.id) || null })) };
}

// La vue Agents du Dashboard (17 déc. 2026, Jules : « on arrive, on voit mes agents, ceux qui ont envoyé des fiches ; à
// droite, Mes agents, Agents prospectés, Fiches au total ») : le tableau Twenty « Agent immobilier », partagé comme dans le
// CRM par la case « Fiches reçues » (server/crm/agents-fiches.js) : au moins une, ou « Dans Mes agents », c'est Mes agents ;
// sinon l'agent est prospecté. Le résumé et les appels viennent du carnet de Klocka, au même mail. Rien ne s'écrit d'ici.
let agentsGardes = null;
const titreNom = (t) => String(t || '').trim();
/** Pure : les lignes de Twenty, avec le carnet de Klocka (par mail), Mes agents d'abord, la dernière fiche en tête. */
export function agentsDe(lignes, carnet = [], liens = {}) {
  // `liens` : { parTwenty: Map(id Twenty → id du carnet), parMail: Map(mail → id du carnet) }, tous les mails de chacun ;
  // à défaut, le premier mail des lignes du carnet.
  const parId = new Map(carnet.filter((a) => a.id).map((a) => [a.id, a]));
  const parMail = new Map(carnet.filter((a) => a.email).map((a) => [String(a.email).toLowerCase(), a]));
  const viaId = (id) => (id ? parId.get(id) : null);
  const duCarnet = (l, email) => viaId(liens.parTwenty?.get(l.id)) || (email ? viaId(liens.parMail?.get(email)) || parMail.get(email) : null) || null;
  return lignes.map((l) => {
    const email = String(l.eMail?.primaryEmail || '').toLowerCase() || null;
    const k = duCarnet(l, email);
    const fiches = Number(l.fichesRecues) || 0;
    const contact = [l.dernierContact, k?.dernier_contact].filter(Boolean).sort().at(-1) || null;
    return {
      // Au carnet, la fiche de l'agent du carnet (ses appels, leurs transcriptions, ses relances ; sa ligne Twenty reliée à
      // l'ouverture) ; sinon celle de sa ligne Twenty (17 déc. 2026, Jules : « dans l'historique, ses appels »).
      id: l.id, cle: k?.id ? `agent:${k.id}` : `twenty:agentImmobilier:${l.id}`, agent_id: k?.id || null, nom: titreNom(l.name) || titreNom(l.prenom) || 'Agent',
      agence: titreNom(l.entreprise) || null, ville: titreNom(l.ville) || null, email,
      fiches, mes: fiches >= 1 || l.dansMesAgents === true, dernier_envoi: l.dernierEnvoi || null,
      villes_fiches: l.villesFiches || null, dernier_contact: contact, dernier_par: k?.dernier_par || null,
      appels: k?.appels || 0, resume: k?.resume || titreNom(l.remarques) || null, spoc: l.spoc || null,
    };
  }).sort((a, b) => (b.mes - a.mes) || String(b.dernier_envoi || '').localeCompare(String(a.dernier_envoi || ''))
    || String(b.dernier_contact || '').localeCompare(String(a.dernier_contact || '')) || a.nom.localeCompare(b.nom, 'fr'));
}

export async function agentsDuDashboard({ maintenant = Date.now() } = {}) {
  const { twentyConfigure, lister } = await import('./twenty.js');
  if (!twentyConfigure()) return { ok: true, twenty: false, agents: [] };
  if (!agentsGardes || maintenant - agentsGardes.t > 120000) agentsGardes = { t: maintenant, lignes: await lister('agentImmobilierListe', { limite: 5000 }) };
  let carnet = [];
  const liens = { parTwenty: new Map(), parMail: new Map() };
  try {
    carnet = (await import('./prospection/agents-liste.js')).listerAgents();
    const { Records } = await import('./db.js');
    for (const a of Records.list('AgentImmo')) {
      if (a.essai) continue;
      if (a.twenty_id) liens.parTwenty.set(a.twenty_id, a.id);
      for (const m of a.emails || []) if (m && !liens.parMail.has(String(m).toLowerCase())) liens.parMail.set(String(m).toLowerCase(), a.id);
    }
  } catch { /* sans carnet : Twenty seul */ }
  return { ok: true, twenty: true, agents: agentsDe(agentsGardes.lignes, carnet, liens) };
}

// Le plateau (qui travaille sur quoi, en direct) vit dans server/plateau.js depuis le 13 déc. 2026.
