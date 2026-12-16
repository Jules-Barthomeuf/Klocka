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

/** Les chiffres rapides : présentations et fiches de la semaine, et leur courbe jour par jour. */
export async function chiffres(user, { maintenant = new Date() } = {}) {
  const { presentationsDeLaSemaine, presentationsAjoutees } = await import('./objectifs.js');
  const { lignesDeLaMemoire } = await import('./memoire/record-memoire.js');
  const p = await presentationsDeLaSemaine({ maintenant });
  const moi = (p.personnes || []).find((x) => x.email === bas(user?.email)) || null;
  const s = semaines(jourParis(maintenant));
  const aujourdhui = jourParis(maintenant);
  let fiches = null;
  try {
    const lignes = lignesDeLaMemoire();
    fiches = fichesDeLaSemaine(lignes, user?.email, s);
    fiches.par_jour = parJour(lignes.filter((l) => bas(l.qui) === bas(user?.email)).map((l) => String(l.jour || '').slice(0, 10)), { lundi: s.lundi, aujourdhui });
  } catch { /* sans la Mémoire, la case se tait */ }
  // Les projets présentés jour par jour : les siens, ou ceux de l'équipe (comptés comme presentationsDeLaSemaine).
  const { Records } = await import('./db.js');
  const qui = moi ? new Set([moi.email]) : new Set((p.personnes || []).map((x) => x.email));
  const projets = Records.list('Project').filter((x) => !x.test && !x.essai && qui.has(bas(x.created_by)) && x.created_date)
    .map((x) => jourParis(new Date(x.created_date)))
    .concat(presentationsAjoutees().filter((x) => qui.has(x.qui)));
  return {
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
export function nosClientsDe(lignes = [], strategies = new Map(), cleNom = (n) => n, { limite = 10 } = {}) {
  return lignes
    .filter((c) => c.groupe === 'CLIENTS_EN_COURS' && !c.deletedAt)
    .map((c) => {
      const nom = typeof c.name === 'string' ? c.name : [c.name?.firstName, c.name?.lastName].filter(Boolean).join(' ');
      const st = strategies.get(c.id) || strategies.get(cleNom(nom)) || null;
      const l = c.localisation || {};
      return {
        id: c.id, cle: `twenty:clients:${c.id}`, nom: nom || 'Client sans nom',
        budget: Number(c.budget) || null, apport: Number(c.fondPropre) || null,
        lieu: l.addressCity || String(l.addressStreet1 || '').replace(/,\s*France$/, '') || c.lieuDeRecherche || null,
        statut: lisible(c.statutClient), suivi_par: String(c.personnes || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean),
        information: String(c.information || c.remarque || '').trim().slice(0, 220) || null,
        strategie: st, maj: c.updatedAt || null, photo: c.photo_klocka || null,
      };
    })
    .sort((a, b) => (!!b.strategie - !!a.strategie) || String(b.strategie?.le || '').localeCompare(String(a.strategie?.le || '')) || String(b.maj || '').localeCompare(String(a.maj || '')))
    .slice(0, limite);
}

let gardes = null; // { t, lignes } : la liste de Twenty, gardée deux minutes
export async function clientsDuDashboard({ maintenant = Date.now() } = {}) {
  const { twentyConfigure, lister } = await import('./twenty.js');
  if (!twentyConfigure()) return { ok: true, twenty: false, clients: [] };
  if (!gardes || maintenant - gardes.t > 120000) gardes = { t: maintenant, lignes: await lister('clientsListe', { limite: 2000 }) };
  const { strategiesParClient, cleNom } = await import('./visio/strategie-client.js');
  // Leur tête (13 déc. 2026, Jules : « qu'il y ait leur tête à chaque fois ») : celle que Klocka a déjà en base, comme dans
  // le CRM (crm/photos-lignes.js, rien cherché dehors) ; sinon les initiales.
  const { avecPhotos } = await import('./crm/photos-lignes.js');
  const clients = nosClientsDe(gardes.lignes, strategiesParClient(), cleNom);
  const ids = new Set(clients.map((c) => c.id));
  const photos = new Map(avecPhotos('clients', gardes.lignes.filter((l) => ids.has(l.id))).map((l) => [l.id, l.photo_klocka || null]));
  return { ok: true, twenty: true, clients: clients.map((c) => ({ ...c, photo: photos.get(c.id) || null })) };
}

// Le plateau (qui travaille sur quoi, en direct) vit dans server/plateau.js depuis le 13 déc. 2026.
