// Le Dashboard de l'équipe (12 déc. 2026, Jules : « un tableau de bord pour savoir exactement quoi faire et consulter les
// derniers clients rentrés » ; refait le même jour après « c'est juste horrible ») : la bande de chiffres de la semaine,
// Nos clients (Twenty, et leur stratégie). Le plateau vit dans plateau.js. Sans IA : tout se lit dans la base ; les deals et les honoraires
// du Dashboard viennent de /api/suivi-transactions, comme la page Suivi.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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
let clientsEnRoute = null; // une seule lecture de Twenty à la fois
// La dernière liste lue, aussi sur le disque (18 déc. 2026, Jules : « ça prend encore trop de temps de lire les clients
// dans Twenty ») : après un redémarrage (chaque mise en ligne), la première ouverture la sert tout de suite et Twenty
// se relit en fond. Hors des tests.
// Le même dossier que la base (db.js), sans l'ouvrir ici.
const FICHIER = path.join((process.env.KLOCKA_DATA_DIR || '').trim() || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data'), 'cache-clients-twenty.json');
const surDisque = !process.env.NODE_TEST_CONTEXT;
const lireDisque = () => { if (!surDisque) return null; try { const g = JSON.parse(fs.readFileSync(FICHIER, 'utf8')); return Array.isArray(g?.lignes) ? { t: 0, lignes: g.lignes } : null; } catch { return null; } };
const ecrireDisque = (lignes) => { if (surDisque) fs.promises.writeFile(FICHIER, JSON.stringify({ le: new Date().toISOString(), lignes })).catch(() => {}); };
const relireClients = (lister) => (clientsEnRoute ??= lister('clientsListe', { limite: 2000 })
  .then((lignes) => { gardes = { t: Date.now(), lignes }; ecrireDisque(lignes); return lignes; })
  .finally(() => { clientsEnRoute = null; }));
/**
 * Un champ d'un client changé depuis une fiche : la liste se relit tout de suite, en fond ; la demande suivante attend
 * cette lecture si elle est encore en route, sinon elle a la liste à jour. Plus de liste vidée qui fait tout attendre.
 */
export const oublierClients = () => {
  if (gardes) gardes = { ...gardes, t: 0 };
  import('./twenty.js').then(({ twentyConfigure, lister }) => (twentyConfigure() ? relireClients(lister) : null)).catch(() => {});
};
/** Au démarrage du serveur : la liste lue d'avance, pour que la première ouverture n'attende pas Twenty. */
export async function prechaufferClients() {
  const { twentyConfigure, lister } = await import('./twenty.js');
  if (!twentyConfigure()) return;
  if (!gardes) await relireClients(lister);
  // Ce que la vue Clients calcule à côté (où on en est avec chacun) se prépare aussi.
  await clientsDuDashboard({ tous: true }).catch(() => {});
}
export async function clientsDuDashboard({ maintenant = Date.now(), tous = false } = {}) {
  const { twentyConfigure, lister } = await import('./twenty.js');
  if (!twentyConfigure()) return { ok: true, twenty: false, clients: [] };
  // Servie tout de suite une fois lue (18 déc. 2026, Jules : « Lecture des clients dans Twenty, beaucoup trop long ») :
  // passé deux minutes, la liste se relit en fond et la suivante ouverture a la nouvelle. Seule attend la toute première
  // ouverture sans liste sur le disque, ou celle qui suit un changement encore en route.
  gardes ??= lireDisque();
  if (!gardes) await relireClients(lister);
  else if (gardes.t === 0 && clientsEnRoute) await clientsEnRoute.catch(() => {});
  else if (maintenant - gardes.t > 120000) relireClients(lister).catch(() => {});
  const { strategiesParClient, cleNom } = await import('./visio/strategie-client.js');
  // Leur tête (13 déc. 2026, Jules : « qu'il y ait leur tête à chaque fois ») : celle que Klocka a déjà en base, comme dans
  // le CRM (crm/photos-lignes.js, rien cherché dehors) ; sinon les initiales.
  const { avecPhotos } = await import('./crm/photos-lignes.js');
  const clients = nosClientsDe(gardes.lignes, strategiesParClient(), cleNom, tous ? { tous: true, limite: Infinity } : undefined);
  const ids = new Set(clients.map((c) => c.id));
  const photos = new Map(avecPhotos('clients', gardes.lignes.filter((l) => ids.has(l.id))).map((l) => [l.id, l.photo_klocka || null]));
  // Où on en est avec chacun (18 déc. 2026, Jules : le Kanban des clients) : la liste entière seulement, sans IA.
  let etapes = new Map();
  if (tous) {
    const emails = new Map(gardes.lignes.map((l) => [l.id, [l.eMail?.primaryEmail, ...(l.eMail?.additionalEmails || [])].filter(Boolean)]));
    try { etapes = await (await import('./fiche-dossier/ou-on-en-est.js')).etapesDesClients(clients.map((c) => ({ ...c, emails: emails.get(c.id) || [] }))); } catch (e) { console.warn('[dashboard] étapes des clients', e?.message || e); }
  }
  return { ok: true, twenty: true, clients: clients.map((c) => ({ ...c, photo: photos.get(c.id) || null, ou: etapes.get(c.id) || null })) };
}

// La vue Agents du Dashboard (17 déc. 2026, Jules). D'abord : les agents de Twenty qui ont des « Fiches reçues ». Puis, le
// même jour (Jules : « tu m'as mis des agents à qui je n'ai jamais parlé, même pas à moi ; on n'a pas reçu de fiche de
// lui ; regarde dans la Mémoire qui a reçu quoi, de qui ; chaque appel, c'est une personne ») : tout part de la personne
// qui regarde.
//   - Mes agents : ceux dont elle a reçu au moins une fiche, selon la Mémoire (la règle de la carte « Fiches reçues » :
//     le collègue qui l'a transférée, le titulaire de la boîte, le responsable du dossier ; record-memoire.js) ;
//   - Agents prospectés : ceux qu'elle a appelés (un appel est à qui l'a passé), sans fiche reçue par elle ;
//   - Tous : les agents de toute l'équipe, appelés ou qui ont envoyé une fiche.
// Les fiches, leur nombre et la dernière viennent de la Mémoire, plus des « Fiches reçues » de Twenty (gonflées par la
// reprise de Monday). Le résumé vient de la fiche de l'agent, sinon de ses appels. Rien ne s'écrit d'ici.
const titreNom = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const bas2 = (e) => String(e || '').trim().toLowerCase();

/** Les adresses qui désignent une personne : la sienne, et celle de l'équipe au même prénom (Jules se connecte avec une
 *  autre adresse que celle de ses appels). */
export function adressesDe(user, equipe = []) {
  const moi = bas2(user?.email);
  const out = new Set(moi ? [moi] : []);
  const prenom = bas2(String(user?.full_name || '').split(/\s+/)[0]);
  if (prenom && !equipe.some((m) => bas2(m.email) === moi)) for (const m of equipe) if (bas2(m.prenom) === prenom) out.add(bas2(m.email));
  return out;
}

const jourCourtFr = (j) => (j ? new Date(`${String(j).slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : null);

/**
 * Pure : le résumé d'un agent qui n'en a pas (18 déc. 2026, Jules : « il faut que tout le monde ait un résumé »), écrit
 * par le code, sans IA : qui il est, ce qu'il nous a envoyé et où, la dernière fiche, le dernier appel.
 */
export function resumeSansIa(l) {
  const qui = [l.agence ? `Agent chez ${l.agence}` : 'Agent', l.ville ? `à ${l.ville}` : null].filter(Boolean).join(' ');
  const villes = [...new Map((l.villes_fiches || []).filter(Boolean).map((v) => [v.toLowerCase(), v])).values()];
  const n = l.fiches_equipe || 0;
  const phrases = [`${qui}.`];
  if (n) phrases.push(`${n} fiche${n > 1 ? 's' : ''} envoyée${n > 1 ? 's' : ''} à l'équipe${villes.length ? ` (${villes.slice(0, 4).join(', ')}${villes.length > 4 ? '…' : ''})` : ''}${l.dernier_envoi_equipe ? `, la dernière le ${jourCourtFr(l.dernier_envoi_equipe)}` : ''}.`);
  if (l.appels_equipe) phrases.push(`Appelé ${l.appels_equipe} fois, le dernier appel le ${jourCourtFr(l.dernier_contact)}.`);
  if (!n && !l.appels_equipe) phrases.push("Ni fiche reçue ni appel pour l'instant.");
  return phrases.join(' ');
}

/**
 * Pure : les agents de la vue. `fiches` : [{ id, jour, qui, agent_email, agent_nom, agence, titre, ville }] (la Mémoire) ;
 * `appels` : les vrais appels ({ agent_id, par, le, issue, resume }) ; `carnet` : les agents de Klocka ({ id, nom, agence,
 * ville, emails, resume_fiche }) ; `moi` : un Set d'adresses. Rend { agents, fiches_moi }.
 */
export function agentsDuCarnet({ fiches = [], appels = [], carnet: carnetBrut = [], moi: moiBrut = new Set(), resumes = new Map(), communes = new Set(['sourcing@klocka.immo']), retires = new Set(), equipe = null, mois = new Date().toISOString().slice(0, 7) } = {}) {
  // Les doublons (18 déc. 2026, Jules : « j'en ai deux qui sont les mêmes ; comment je fais ? ») : un agent fusionné dans un
  // autre (AgentImmo.fusionne_dans) lui donne ses adresses, ses appels et ses fiches ; il n'a plus de ligne à lui.
  const parIdBrut = new Map(carnetBrut.map((a) => [a.id, a]));
  const cible = (a) => { let x = a; for (let i = 0; i < 6 && x?.fusionne_dans && parIdBrut.has(x.fusionne_dans); i += 1) x = parIdBrut.get(x.fusionne_dans); return x; };
  const carnet = carnetBrut.filter((a) => !a.fusionne_dans || !parIdBrut.has(a.fusionne_dans));
  // La boîte commune n'est à personne (18 déc. 2026, Jules : « j'ai des agents qui ne sont pas à moi ») : une fiche lue dans
  // sourcing@ sans collègue qui l'y a transférée ne rend pas l'agent « à moi », même connecté sur cette boîte.
  const moi = new Set([...moiBrut].filter((e) => !communes.has(e)));
  // Un agent, un analyste (18 déc. 2026, Jules) : celui de l'équipe qui l'a appelé le premier ou a reçu sa première fiche,
  // pour de bon. `equipe` : les adresses de l'équipe (EQUIPE) ; sans elle, toute adresse @klocka.immo hors boîte commune.
  const deLEquipe = (e) => { const x = bas2(e); return !!x && !communes.has(x) && (equipe ? equipe.has(x) : /@klocka\.immo$/.test(x)); };
  const premierContact = (l, qui, le) => { if (!deLEquipe(qui) || !le || (l.pas_a_moi || []).includes(bas2(qui))) return; if (!l.premier || String(le) < l.premier.le) l.premier = { qui: bas2(qui), le: String(le) }; };
  const prenoms = new Set([...moi].map((e) => e.split('@')[0].split('.')[0]).filter(Boolean));
  // Son référent (un agent = un analyste, page Relances) : une adresse, parfois un prénom.
  const aMoi = (ref) => { const r = bas2(ref); return !r ? null : r.includes('@') ? moi.has(r) : prenoms.has(r.split(/\s+/)[0]); };
  const parMail = new Map();
  for (const a of carnet) for (const m of a.emails || []) if (m && !parMail.has(bas2(m))) parMail.set(bas2(m), a);
  for (const a of carnetBrut) if (a.fusionne_dans) for (const m of a.emails || []) if (m && !parMail.has(bas2(m))) parMail.set(bas2(m), cible(a));
  // Une fiche reçue d'une autre adresse retrouve l'agent du carnet au même nom (deux mots au moins, même agence ou sans).
  const cleNom = (n) => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const carnetParNom = new Map();
  for (const a of carnet) { const k = cleNom(a.nom); if (k.split(' ').length >= 2) carnetParNom.set(k, carnetParNom.has(k) ? null : a); }
  const parNomCarnet = (nom, agence) => {
    const a = carnetParNom.get(cleNom(nom));
    return a && (!a.agence || !agence || String(a.agence).toLowerCase() === String(agence).toLowerCase()) ? a : null;
  };
  const lignes = new Map();
  const ligne = (cle, base) => { if (!lignes.has(cle)) lignes.set(cle, { fiches: 0, fiches_equipe: 0, fiches_mois: 0, fiches_mois_equipe: 0, appels: 0, appels_equipe: 0, dernier_envoi: null, dernier_envoi_equipe: null, villes_fiches: [], dernier_contact: null, dernier_par: null, resume_appel: null, ...base }); return lignes.get(cle); };
  const deCarnet = (a) => ligne(`agent:${a.id}`, { id: a.id, cle: `agent:${a.id}`, nom: titreNom(a.nom) || 'Agent', agence: titreNom(a.agence) || null, ville: titreNom(a.ville) || null, email: bas2((a.emails || [])[0]) || null, referent: bas2(a.referent) || null, a_personne: !!a.a_personne, pas_a_moi: (a.pas_a_moi || []).map(bas2) });
  const fichesMoi = [];
  for (const f of fiches) {
    const mail = bas2(f.agent_email);
    if (!mail && !titreNom(f.agent_nom)) continue;
    const a = (mail ? parMail.get(mail) : null) || parNomCarnet(f.agent_nom, f.agence);
    const l = a ? deCarnet(a) : ligne(`mail:${mail || titreNom(f.agent_nom).toLowerCase()}`, { id: mail || titreNom(f.agent_nom), cle: null, nom: titreNom(f.agent_nom) || mail, agence: titreNom(f.agence) || null, ville: null, email: mail || null });
    if (!l.ville && f.ville) l.ville = titreNom(f.ville);
    premierContact(l, f.qui, f.jour);
    l.fiches_equipe += 1;
    const duMois = String(f.jour || '').startsWith(mois);
    if (duMois) l.fiches_mois_equipe += 1;
    if (f.ville) l.villes_fiches.push(titreNom(f.ville));
    if (!l.dernier_envoi_equipe || String(f.jour) > l.dernier_envoi_equipe) l.dernier_envoi_equipe = String(f.jour);
    if (moi.has(bas2(f.qui))) {
      l.fiches += 1;
      if (duMois) l.fiches_mois += 1;
      if (!l.dernier_envoi || String(f.jour) > l.dernier_envoi) l.dernier_envoi = String(f.jour);
      fichesMoi.push({ ...f, agent_cle: l.cle, agent_nom: l.nom });
    }
  }
  const parId = new Map(carnetBrut.map((a) => [a.id, cible(a)]));
  for (const x of appels) {
    const a = parId.get(x.agent_id);
    if (!a) continue;
    const l = deCarnet(a);
    l.appels_equipe += 1;
    premierContact(l, x.par, x.le);
    const mien = moi.has(bas2(x.par));
    if (mien) l.appels += 1;
    if (!l.dernier_contact || String(x.le) > l.dernier_contact) { l.dernier_contact = String(x.le); l.dernier_par = bas2(x.par) || null; if (x.resume) l.resume_appel = x.resume; }
  }
  // Le même nom deux fois (deux fiches du carnet, ou une fiche reçue d'une autre adresse) : une seule ligne, celle du
  // carnet d'abord, les chiffres additionnés ; « Fusionner » rend la chose durable (18 déc. 2026).
  const parNom = new Map();
  for (const [k, l] of [...lignes.entries()].sort(([, x], [, y]) => Number(!!y.cle) - Number(!!x.cle))) {
    const n = String(l.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    if (n.split(' ').length < 2) continue;
    const g = parNom.get(n);
    const memeAgence = !g || !g.agence || !l.agence || g.agence.toLowerCase() === l.agence.toLowerCase();
    if (!g || !memeAgence) { if (!g) parNom.set(n, l); continue; }
    for (const c of ['fiches', 'fiches_equipe', 'fiches_mois', 'fiches_mois_equipe', 'appels', 'appels_equipe']) g[c] += l[c];
    for (const c of ['dernier_envoi', 'dernier_envoi_equipe', 'dernier_contact']) if (l[c] && (!g[c] || l[c] > g[c])) { g[c] = l[c]; if (c === 'dernier_contact') { g.dernier_par = l.dernier_par; g.resume_appel = l.resume_appel || g.resume_appel; } }
    g.villes_fiches.push(...l.villes_fiches);
    g.agence ||= l.agence; g.ville ||= l.ville; g.email ||= l.email;
    g.referent ||= l.referent;
    if (l.premier && (!g.premier || l.premier.le < g.premier.le)) g.premier = l.premier;
    for (const f of fichesMoi) if ((f.agent_cle || null) === (l.cle || null) && f.agent_nom === l.nom) { f.agent_cle = g.cle; f.agent_nom = g.nom; }
    lignes.delete(k);
  }
  // Retirés de la liste (18 déc. 2026) : ni supprimés ni oubliés, seulement plus montrés.
  const retiresCarnet = new Set(carnetBrut.filter((a) => a.retire_le).map((a) => `agent:${a.id}`));
  for (const [k, l] of lignes) if (retires.has(l.cle || `mail:${l.id}`) || retiresCarnet.has(l.cle)) lignes.delete(k);
  // À qui il est (18 déc. 2026, Jules) : son référent quand il en a un, même un ancien de l'équipe (alors à personne :
  // ni réparti ni repris d'office) ; sinon celui de l'équipe qui l'a eu le premier (appel ou fiche reçue), sauf s'il a dit
  // « Pas à moi ». Ce premier devient son référent pour de bon : `a_poser`, écrit par agentsDuDashboard.
  const aPoser = [];
  // Un référent noté par son prénom (« nora ») retrouve son adresse dans l'équipe.
  const deLEquipeQui = (qui) => { const x = bas2(qui); if (!x) return null; if (x.includes('@')) return deLEquipe(x) ? x : null; return [...(equipe || [])].find((e) => e.split('@')[0].split('.')[0] === x.split(/\s+/)[0]) || null; };
  const agents = [...lignes.values()].map(({ villes_fiches, dernier_envoi_equipe, referent, a_personne, pas_a_moi: _pas, premier, ...l }) => {
    const nouveau = !referent && !a_personne && premier ? premier.qui : null;
    if (nouveau && l.cle) aPoser.push({ id: l.id, referent: nouveau, le: premier.le });
    const qui = referent || nouveau || null;
    const aMoiLui = qui ? aMoi(qui) : false;
    return {
      ...l,
      ...(aMoiLui ? { fiches: l.fiches_equipe, fiches_mois: l.fiches_mois_equipe, dernier_envoi: l.dernier_envoi || dernier_envoi_equipe } : {}),
      mes: aMoiLui && l.fiches_equipe > 0,
      prospecte: aMoiLui && l.fiches_equipe === 0 && l.appels_equipe > 0,
      // Qui le suit, pour voir d'un coup d'œil une erreur : une adresse de l'équipe, ou rien (à personne).
      suivi_par: deLEquipeQui(qui),
      resume: resumes.get(l.cle) || l.resume_appel || resumeSansIa({ ...l, villes_fiches, dernier_envoi_equipe }),
      ref: l.cle || `mail:${l.id}`,
    };
  }).sort((x, y) => (y.mes - x.mes) || (y.prospecte - x.prospecte) || String(y.dernier_envoi || '').localeCompare(String(x.dernier_envoi || ''))
    || String(y.dernier_contact || '').localeCompare(String(x.dernier_contact || '')) || x.nom.localeCompare(y.nom, 'fr'));
  fichesMoi.sort((x, y) => String(y.jour).localeCompare(String(x.jour)));
  return { agents, fiches_moi: fichesMoi, a_poser: aPoser };
}

export async function agentsDuDashboard({ user = null } = {}) {
  const { Records } = await import('./db.js');
  const { EQUIPE } = await import('./prospection/equipe.js');
  const moi = adressesDe(user, EQUIPE);
  // La Mémoire : une ligne par fiche comptée, ramenée à son bien pour savoir de quel agent elle vient.
  let fiches = [];
  try {
    const { lignesDeLaMemoire } = await import('./memoire/record-memoire.js');
    const { ENTITE } = await import('./memoire/memoire.js');
    // Les seuls champs utiles des fiches de la Mémoire (18 déc. 2026, Jules : « Lecture des agents, beaucoup trop long »).
    const biens = new Map(Records.champs(ENTITE, ['agent_email', 'agent.email', 'agent.nom', 'agent.agence', 'objet_mail', 'fiche.nom', 'adresse.rue', 'ville']).map((b) => [b.id, b]));
    fiches = lignesDeLaMemoire().map((l) => {
      const b = biens.get(String(l.id).split('#')[0]) || {};
      return { id: l.id, jour: l.jour, qui: l.qui, agent_email: b.agent_email || b['agent.email'] || null, agent_nom: b['agent.nom'] || null, agence: b['agent.agence'] || null,
        titre: titreNom(b.objet_mail || b['fiche.nom'] || [b['adresse.rue'], b.ville].filter(Boolean).join(', ')) || 'Fiche', ville: b.ville || null };
    });
  } catch (e) { console.warn('[dashboard agents] Mémoire :', e?.message || e); }
  const { appelReel } = await import('./prospection/fiche-contact.js');
  const appels = Records.list('AppelAgent').filter((x) => x.agent_id && !x.essai && appelReel(x));
  const carnet = Records.list('AgentImmo').filter((a) => !a.essai);
  const resumes = new Map(Records.champs('FicheDossier', ['cle', 'resume']).filter((f) => String(f.cle || '').startsWith('agent:') && String(f.resume || '').trim()).map((f) => [f.cle, String(f.resume).trim()]));
  const { Meta } = await import('./db.js');
  let retires = new Set();
  try { retires = new Set(JSON.parse(Meta.get('agents_retires') || '[]')); } catch { /* liste illisible : rien de retiré */ }
  const r = agentsDuCarnet({ fiches, appels, carnet, moi, resumes, retires, equipe: new Set(EQUIPE.map((m) => m.email)) });
  // Le premier de l'équipe devient son référent pour de bon (18 déc. 2026, Jules) : écrit une fois, la page Relances le lit
  // aussi (un référent de l'équipe y fait foi) ; « À qui est cet agent ? » le change à la main.
  const maintenant = new Date().toISOString();
  for (const x of r.a_poser) { try { Records.update('AgentImmo', x.id, { referent: x.referent, referent_le: maintenant, referent_par: 'premier_contact' }); } catch (e) { console.warn('[dashboard agents] référent :', e?.message || e); } }
  delete r.a_poser;
  return { ok: true, ...r, fiches_total: r.fiches_moi.length, fiches_moi: r.fiches_moi.slice(0, 60), equipe: EQUIPE.map((m) => ({ prenom: m.prenom, email: m.email })) };
}

// Le plateau (qui travaille sur quoi, en direct) vit dans server/plateau.js depuis le 13 déc. 2026.

/**
 * Ouvrir un agent qui n'est connu que par ses fiches (18 déc. 2026, Jules : « plein d'agents où je ne peux pas aller
 * dessus et cliquer ») : sa ligne d'Agent immobilier dans Twenty, retrouvée par son adresse, sinon par son nom ; créée
 * au clic quand il n'y est pas (il nous a envoyé une fiche : sa place est dans Mes agents). Rend la clé de sa fiche.
 */
export async function ouvrirAgentSansFiche({ email = null, nom = null, agence = null, ville = null, fiches = 0 } = {}, { T = null } = {}) {
  const mail = bas2(email);
  const propre = String(nom || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!mail && !propre) return { ok: false, status: 400, error: 'Ni adresse ni nom pour cet agent.' };
  const tw = T || (await import('./twenty.js'));
  if (!tw.twentyConfigure()) return { ok: false, status: 503, error: 'Twenty n’est pas joignable.' };
  const PL = 'agentImmobilierListe';
  let ligne = mail ? await tw.trouver(PL, { 'eMail.primaryEmail': mail }) : null;
  if (!ligne && propre) ligne = await tw.trouver(PL, { name: propre });
  let cree = false;
  if (!ligne) {
    ligne = await tw.creer(PL, {
      name: propre || mail, ...(mail ? { eMail: { primaryEmail: mail, additionalEmails: [] } } : {}),
      ...(agence ? { entreprise: String(agence).slice(0, 160) } : {}), ...(ville ? { ville: String(ville).slice(0, 80) } : {}),
      fichesRecues: Math.max(1, Number(fiches) || 0),
    });
    cree = true;
  }
  if (!ligne?.id) return { ok: false, status: 502, error: 'Twenty n’a pas répondu.' };
  const cle = `twenty:agentImmobilier:${ligne.id}`;
  const { fiche } = await import('./fiche-dossier/modele.js');
  fiche(cle, { genre: 'agent', nom: ligne.name || propre || mail });
  return { ok: true, cle, nom: ligne.name || propre || mail, cree };
}


// Corriger la liste des agents (18 déc. 2026, Jules : « comment tu sais que Mes agents sont les bons agents de chacun ? ;
// deux qui sont les mêmes, comment je fais ? »). Une ligne se nomme par `ref` : `agent:<id>` (le carnet) ou `mail:<adresse>`
// (connu seulement par ses fiches). Rien n'est supprimé : une fusion se lit dans le carnet (fusionne_dans), un retrait se
// défait.
async function ficheDuCarnet(ref, { nom = null, agence = null, ville = null } = {}) {
  const { Records } = await import('./db.js');
  if (String(ref).startsWith('agent:')) return Records.get('AgentImmo', String(ref).slice(6));
  if (!String(ref).startsWith('mail:')) return null;
  const mail = bas2(String(ref).slice(5));
  if (!mail.includes('@')) return null;
  const deja = Records.list('AgentImmo').find((a) => (a.emails || []).some((m) => bas2(m) === mail));
  if (deja) return deja;
  const C = await import('./prospection/carnet.js');
  return Records.create('AgentImmo', C.ficheDuCandidat({ nom: nom || mail, agence, ville, email: mail, source: 'Dashboard (correction)' }));
}

/** Deux lignes pour une même personne : `de` passe dans `vers` (adresses, téléphones ; ses appels et fiches suivent). */
export async function fusionnerAgents({ de, vers, nom_de = null, nom_vers = null } = {}) {
  const { Records } = await import('./db.js');
  if (!de || !vers || de === vers) return { ok: false, error: 'Choisissez deux agents différents.' };
  let b = await ficheDuCarnet(vers, { nom: nom_vers });
  let a = await ficheDuCarnet(de, { nom: nom_de });
  if (!b && a && String(vers).startsWith('mail:')) [a, b] = [null, a];
  if (!b) return { ok: false, error: 'Agent introuvable.' };
  if (String(de).startsWith('mail:') && (!a || a.id === b.id)) {
    const mail = bas2(String(de).slice(5));
    Records.update('AgentImmo', b.id, { emails: [...new Set([...(b.emails || []), mail])] });
    return { ok: true, vers: `agent:${b.id}` };
  }
  if (!a || a.id === b.id) return { ok: false, error: 'Agent introuvable.' };
  Records.update('AgentImmo', b.id, {
    emails: [...new Set([...(b.emails || []), ...(a.emails || [])].map(bas2).filter(Boolean))],
    telephones: [...new Set([...(b.telephones || []), ...(a.telephones || [])].filter(Boolean))],
    agence: b.agence || a.agence || null, ville: b.ville || a.ville || null, referent: b.referent || a.referent || null,
  });
  Records.update('AgentImmo', a.id, { fusionne_dans: b.id, fusionne_le: new Date().toISOString() });
  return { ok: true, vers: `agent:${b.id}` };
}

/** À qui est cet agent : son référent dans le carnet (un agent = un analyste). `email` vide : plus de référent. */
export async function poserReferent({ ref, email = null, nom = null, agence = null, ville = null } = {}) {
  const { Records } = await import('./db.js');
  const { EQUIPE } = await import('./prospection/equipe.js');
  const e = bas2(email);
  if (e && !EQUIPE.some((m) => m.email === e)) return { ok: false, error: "Cette personne n'est pas dans l'équipe." };
  const a = await ficheDuCarnet(ref, { nom, agence, ville });
  if (!a) return { ok: false, error: 'Agent introuvable.' };
  // « Personne », choisi à la main, reste à personne : le premier contact ne le reprend pas (18 déc. 2026).
  Records.update('AgentImmo', a.id, { referent: e || null, a_personne: !e, referent_le: new Date().toISOString(), referent_par: 'main' });
  return { ok: true, ref: `agent:${a.id}` };
}

/** Retirer une ligne de la liste (ou la remettre). */
export async function retirerAgent({ ref, retire = true } = {}) {
  const { Records, Meta } = await import('./db.js');
  if (String(ref).startsWith('agent:')) {
    const a = Records.get('AgentImmo', String(ref).slice(6));
    if (!a) return { ok: false, error: 'Agent introuvable.' };
    Records.update('AgentImmo', a.id, { retire_le: retire ? new Date().toISOString() : null });
    return { ok: true };
  }
  if (!String(ref).startsWith('mail:')) return { ok: false, error: 'Agent introuvable.' };
  let l = [];
  try { l = JSON.parse(Meta.get('agents_retires') || '[]'); } catch { l = []; }
  const s2 = new Set(l);
  if (retire) s2.add(ref); else s2.delete(ref);
  Meta.set('agents_retires', JSON.stringify([...s2]));
  return { ok: true };
}
