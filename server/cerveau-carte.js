// La carte du Cerveau, dans le Dashboard (19 déc. 2026, Jules : « au centre Klocka, autour nous, et chaque personne :
// on clique dessus, on voit tous les projets qu'il a rentrés, et toutes ses fiches ; dans chaque projet, les clients
// assignés ; qui collabore sur quel dossier. Une map entière de l'entreprise »).
//
// Sans IA, sans appel à Twenty : ce qui est déjà en base (projets, assignations, dossiers, fiches de la Mémoire) et la
// liste des transactions gardée par le Suivi. Un projet revient à qui l'a créé ; travaillent dessus : lui, le responsable
// de son dossier, qui a assigné ses clients, et le « Suivi par » de sa transaction (rapprochée par l'adresse, comme le
// Suivi rapproche un dossier). Deux personnes collaborent quand elles travaillent sur un même projet.

import { cleAdresse, memeAdresse } from './suivi-transactions.js';

const min = (e) => String(e || '').trim().toLowerCase();
const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const AUTRES = 'autres';

/** Pure : la ville d'une adresse complète (« 12 rue X, 69002 Lyon » → « Lyon »). */
export function villeDe(adresse) {
  const fin = String(adresse || '').split(',').map((x) => x.trim()).filter(Boolean).pop() || '';
  return fin.replace(/\b\d{5}\b/, '').replace(/,?\s*France$/i, '').trim() || null;
}

/** Pure : un projet à garder sur la carte (pas d'essai, pas d'archive, un titre). */
export function projetVisible(p) {
  if (!p || p.test || p.essai || p.archive || p.archived) return false;
  return !/^essai\b/i.test(String(p.titre || '').trim());
}

/**
 * Pure : un nom du « Suivi par » (« Maxime Pama », « Paul ») vers l'adresse d'une des personnes de la carte, ou null.
 * `suivi` : [{ nom, email, valeur }] de crm/equipe.json ; `equipe` : [{ email, prenom }].
 */
export function adresseDuNom(nom, { suivi = [], equipe = [] } = {}) {
  const n = sansAccents(nom);
  if (!n) return null;
  const connues = new Set(equipe.map((p) => min(p.email)));
  const s = suivi.find((x) => sansAccents(x.nom) === n || sansAccents(x.valeur) === n);
  if (s && connues.has(min(s.email))) return min(s.email);
  const premier = n.split(/\s+/)[0];
  const p = equipe.find((x) => sansAccents(x.prenom) === premier);
  return p ? min(p.email) : null;
}

/**
 * Pure : la carte entière.
 *   equipe : [{ email, prenom, photo }] dans l'ordre voulu ;
 *   projets : [{ id, titre, adresse_complete, ville, prix_acquisition, statut, deal_id, photo, created_date, created_by, locataire }] ;
 *   assignations : [{ projet_id, email, le, par, estimee }] (une par client présenté, retirés compris) ;
 *   clients : Map email → { nom, cle } ;
 *   dossiers : Map deal_id → { responsable_email, nom } ;
 *   transactions : [{ id, nom, bien, suivi_par: [noms], clients, etape }] ;
 *   fiches : les fiches courtes du cercle de la Mémoire ({ id, qui, deal_id, … }) ;
 *   suivi : l'équipe du « Suivi par ».
 * Rend { personnes, projets, fiches, liens } ; `liens` : [{ a, b, n, projets: [ids] }], les collaborations.
 */
export function carteCerveau({ equipe = [], projets = [], assignations = [], clients = new Map(), dossiers = new Map(), transactions = [], fiches = [], suivi = [], alias = new Map() } = {}) {
  const connus = new Set(equipe.map((p) => min(p.email)));
  // `alias` : les autres comptes d'une personne (Jules sur son adresse Gmail) → son adresse Klocka.
  const quiConnu = (e) => { const x = alias.get(min(e)) || min(e); return connus.has(x) ? x : null; };
  const parProjet = new Map();
  for (const a of assignations) {
    if (!parProjet.has(a.projet_id)) parProjet.set(a.projet_id, []);
    parProjet.get(a.projet_id).push(a);
  }
  const tx = transactions.map((t) => ({ ...t, cle: cleAdresse(t.bien) })).filter((t) => t.cle);

  const sortie = [];
  for (const p of projets) {
    if (!projetVisible(p)) continue;
    const qui = quiConnu(p.created_by) || AUTRES;
    const equipeDuProjet = new Set(qui === AUTRES ? [] : [qui]);
    const dossier = p.deal_id ? dossiers.get(p.deal_id) : null;
    if (quiConnu(dossier?.responsable_email)) equipeDuProjet.add(quiConnu(dossier.responsable_email));
    // Les clients : un par adresse, la première présentation gardée.
    const vus = new Map();
    for (const a of (parProjet.get(p.id) || []).sort((x, y) => String(x.le || '').localeCompare(String(y.le || '')))) {
      const e = min(a.email);
      if (quiConnu(a.par)) equipeDuProjet.add(quiConnu(a.par));
      if (vus.has(e)) continue;
      const c = clients.get(e) || {};
      vus.set(e, { email: e, nom: c.nom || e, cle: c.cle || null, le: a.le || null, estimee: !!a.estimee, par: quiConnu(a.par) });
    }
    // La transaction de Twenty à la même adresse : son « Suivi par » et son étape.
    const cle = cleAdresse(p.adresse_complete, villeDe(p.adresse_complete));
    const t = cle ? tx.find((x) => memeAdresse(x.cle, cle)) : null;
    for (const nom of t?.suivi_par || []) { const e = adresseDuNom(nom, { suivi, equipe }); if (e) equipeDuProjet.add(e); }
    const fiche = p.deal_id ? fiches.find((f) => f.deal_id && f.deal_id === p.deal_id) : null;
    sortie.push({
      id: p.id, titre: String(p.titre || '').trim() || p.adresse_complete || 'Projet sans nom',
      ville: villeDe(p.adresse_complete) || p.ville || null, adresse: p.adresse_complete || null,
      prix: Number(p.prix_acquisition) || null, statut: p.statut || null, photo: p.photo || null,
      locataire: p.locataire || null, cree_le: String(p.created_date || '').slice(0, 10) || null, qui, auteur: min(p.created_by) || null,
      equipe: [...equipeDuProjet], clients: [...vus.values()],
      transaction: t ? { id: t.id, nom: t.nom, etape: t.etape, clients: t.clients } : null,
      dossier: dossier ? { id: p.deal_id, nom: dossier.nom || null } : null,
      fiche_id: fiche?.id || null,
    });
  }
  // Le plus récent d'abord : au plus près de la personne.
  sortie.sort((a, b) => String(b.cree_le || '').localeCompare(String(a.cree_le || '')));

  // Les collaborations : chaque paire de personnes sur un même projet.
  const paires = new Map();
  for (const p of sortie) {
    const l = p.equipe.slice().sort();
    for (let i = 0; i < l.length; i += 1) for (let j = i + 1; j < l.length; j += 1) {
      const k = `${l[i]}|${l[j]}`;
      if (!paires.has(k)) paires.set(k, { a: l[i], b: l[j], n: 0, projets: [] });
      const x = paires.get(k); x.n += 1; x.projets.push(p.id);
    }
  }

  const compter = (cle) => { const m = new Map(); for (const x of cle) m.set(x, (m.get(x) || 0) + 1); return m; };
  const nProjets = compter(sortie.map((p) => p.qui));
  const nFiches = compter(fiches.map((f) => f.qui));
  const clientsDe = new Map();
  for (const p of sortie) {
    if (!clientsDe.has(p.qui)) clientsDe.set(p.qui, new Set());
    for (const c of p.clients) clientsDe.get(p.qui).add(c.email);
  }
  const personnes = equipe.map((p) => {
    const e = min(p.email);
    return { email: e, prenom: p.prenom, photo: p.photo || null, projets: nProjets.get(e) || 0, fiches: nFiches.get(e) || 0, clients: clientsDe.get(e)?.size || 0 };
  });
  if (nProjets.get(AUTRES) || nFiches.get(AUTRES)) {
    personnes.push({ email: AUTRES, prenom: 'Autres', photo: null, projets: nProjets.get(AUTRES) || 0, fiches: nFiches.get(AUTRES) || 0, clients: clientsDe.get(AUTRES)?.size || 0 });
  }
  return { personnes, projets: sortie, fiches, liens: [...paires.values()].sort((a, b) => b.n - a.n) };
}

/** Lit la base, puis `carteCerveau`. */
export async function lireCarteCerveau() {
  const { Records } = await import('./db.js');
  const { cercleMemoire, ORDRE } = await import('./memoire/cercle.js');
  const { ENTITE } = await import('./memoire/memoire.js');
  const { equipe: listeEquipe } = await import('./fiche-dossier/modele.js');
  const { toutesLesAssignations } = await import('./assignations-projets.js');
  const { transactionsGardees, equipeDuSuivi } = await import('./suivi-transactions.js');
  let photoDe = () => null;
  try { photoDe = (await import('./prospection/agent-ia.js')).photoDe; } catch { /* l'initiale */ }

  const prenoms = new Map(listeEquipe().map((p) => [p.email, p.prenom]));
  const users = new Map(Records.list('User').map((u) => [min(u.email), u]));
  const equipe = ORDRE.map((email) => ({ email, prenom: prenoms.get(email) || email.split('@')[0].split('.')[0].replace(/^./, (c) => c.toUpperCase()), photo: users.has(email) ? photoDe(users.get(email)) : null }));

  // Les autres comptes admin d'une des personnes : même nom complet que son compte Klocka.
  const nomDe = (u) => sansAccents(u?.full_name).replace(/\s+/g, ' ');
  const alias = new Map();
  for (const p of equipe) {
    const n = nomDe(users.get(p.email));
    if (!n || !n.includes(' ')) continue;
    for (const u of users.values()) if (u.role === 'admin' && min(u.email) !== p.email && nomDe(u) === n) alias.set(min(u.email), p.email);
  }

  // Les fiches : celles du cercle de la Mémoire, rangées par personne de la même façon.
  const ctx = { mails: new Map(Records.list('MailRecu').map((m) => [m.id, m])), deals: new Map(Records.list('Deal').map((d) => [d.deal_id, d])) };
  const { fiches } = cercleMemoire(Records.list(ENTITE), { equipe, ctx });

  const projets = Records.champs('Project', ['titre', 'test', 'essai', 'archive', 'archived', 'adresse_complete', 'ville', 'prix_acquisition', 'statut', 'deal_id', 'photos[0]', 'nom_locataire'], { colonnes: true })
    .map((p) => ({ ...p, photo: p['photos[0]'] || null, locataire: p.nom_locataire || null }));

  // Les clients : le nom de leur fiche (et sa clé, pour l'ouvrir), sinon celui de leur compte.
  const clients = new Map();
  for (const u of users.values()) if (u.full_name) clients.set(min(u.email), { nom: u.full_name, cle: null });
  for (const f of Records.champs('FicheDossier', ['cle', 'nom', 'compte_email', 'genre'])) {
    if (f.genre !== 'client' || !f.compte_email) continue;
    clients.set(min(f.compte_email), { nom: f.nom || clients.get(min(f.compte_email))?.nom || null, cle: f.cle });
  }
  // Project.deal_id est le deal_id du dossier (pas l'id de sa ligne).
  const dossiers = new Map(Records.champs('Deal', ['deal_id', 'nom', 'responsable_email', 'test']).filter((d) => d.deal_id && !d.test)
    .map((d) => [d.deal_id, { responsable_email: d.responsable_email || null, nom: d.nom || null }]));
  // La liste gardée des transactions ; si elle n'est pas là en deux secondes, la carte part sans.
  const transactions = await Promise.race([transactionsGardees().catch(() => []), new Promise((r) => setTimeout(() => r([]), 2000))]);

  const carte = carteCerveau({ equipe, projets, assignations: toutesLesAssignations().lignes, clients, dossiers, transactions, fiches, suivi: equipeDuSuivi(), alias });
  // Les leçons : les faits validés du Cerveau et les règles validées des assistants (server/ak/regles.json).
  let regles = 0;
  try {
    const fs = await import('fs');
    const r = JSON.parse(fs.readFileSync(new URL('./ak/regles.json', import.meta.url), 'utf8'));
    regles = (Array.isArray(r) ? r : r.regles || Object.values(r)).filter((x) => x?.etat === 'validee').length;
  } catch { /* sans règles */ }
  const faits = Records.champs('CerveauFait', ['statut']).filter((f) => f.statut === 'valide').length;
  return { ...carte, lecons: { faits, regles } };
}

// La dernière carte, gardée trente secondes : la vue se rouvre sans tout relire.
let gardee = null; // { t, carte }
export async function carteCerveauGardee({ maintenant = Date.now() } = {}) {
  if (gardee && maintenant - gardee.t < 30_000) return gardee.carte;
  const carte = await lireCarteCerveau();
  gardee = { t: maintenant, carte };
  return carte;
}
