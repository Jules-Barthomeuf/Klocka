// Le brief avant une présentation (19 déc. 2026, Jules : « lorsqu'on assigne un projet à un client, on a directement le
// briefing, qu'on reçoit sur l'application ; une page de résumé »). À chaque client ajouté à un projet (noterAssignations),
// un brief attend celui de l'équipe qui l'a assigné : une carte « Brief prêt » dans l'app, un clic ouvre la page, qui
// s'imprime en PDF d'une page.
//
// Écrit par le code, sans IA, à chaque ouverture (rien de figé, donc toujours à jour) : le client (sa fiche, comment lui
// parler, son budget dans Twenty), ce qu'il a dit en rendez-vous (les moments forts déjà lus), les projets déjà présentés
// et son avis, le projet, et les points à préparer tirés de tout ça. Seule la ligne BriefPresentation est écrite :
// { projet_id, email, pour, le, lu_le }.

import { Records } from './db.js';
import { montant } from './montants.js';

const ENTITE = 'BriefPresentation';
const JOUR = 86400000;
const bas = (e) => String(e || '').trim().toLowerCase();
const nombre = (x) => (Number(x) > 0 ? Number(x) : null);
const pourcent = (x) => (Number(x) > 0 ? `${String(Math.round(Number(x) * 100) / 100).replace('.', ',')} %` : null);
const jourLong = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : null);
// Une phrase reprise après deux-points : minuscule au début (sauf un sigle ou un nom en capitales), un point à la fin.
const phrase = (t) => { const x = String(t || '').trim().replace(/[.\s]+$/, ''); return `${/^\p{Lu}\p{Ll}/u.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x}.`; };
const prixDuProjet = (p) => nombre(p?.prix_acquisition) || nombre(p?.sim_prix_bien_fai) || nombre(p?.sim_prix_bien_negocie);

/** Un brief par client ajouté à un projet, pour celui qui l'a assigné. Ne lève jamais : l'assignation passe avant. */
export function noterBriefs(projet, emails = [], par = null, { le = new Date().toISOString() } = {}) {
  try {
    const pour = bas(par) || bas(projet?.admin_principal) || null;
    if (!projet?.id || !pour || projet.essai || projet.test) return 0;
    let n = 0;
    for (const email of emails.map(bas).filter(Boolean)) {
      const deja = Records.filter(ENTITE, { projet_id: projet.id, email }).find((b) => !b.lu_le && Date.now() - Date.parse(b.le) < 7 * JOUR);
      if (deja) continue;
      Records.create(ENTITE, { projet_id: projet.id, email, pour, le });
      n += 1;
    }
    return n;
  } catch (e) {
    console.warn('[brief] note impossible :', e?.message || e);
    return 0;
  }
}

/**
 * La fiche d'un client derrière une adresse : son compte relié, sa demande, sinon sa ligne de Twenty (une lecture). `cle` :
 * la clé de sa fiche (`twenty:clients:…`), quand on part d'elle ; l'adresse est alors facultative.
 */
async function ficheDuClient(email, { lire = null, cle = null } = {}) {
  let f = cle ? Records.findBy('FicheDossier', 'cle', cle) : null;
  const e = bas(email) || bas(f?.compte_email);
  if (!f && e) f = Records.findBy('FicheDossier', 'compte_email', e);
  const deLaCle = cle?.startsWith('twenty:clients:') ? cle.slice('twenty:clients:'.length) : null;
  const d = Records.list('DemandeClient').find((x) => !x.essai && ((e && bas(x.client_email) === e) || (deLaCle && x.twenty_id === deLaCle))) || null;
  let twentyId = deLaCle || (f?.cle?.startsWith('twenty:clients:') ? f.cle.slice('twenty:clients:'.length) : d?.twenty_id || null);
  let ligne = null;
  const tw = lire || await import('./twenty.js').catch(() => null);
  if (tw?.twentyConfigure?.()) {
    ligne = twentyId ? await tw.lire('clientsListe', twentyId).catch(() => null) : e ? await tw.trouver('clientsListe', { 'eMail.primaryEmail': e }).catch(() => null) : null;
    if (!twentyId && ligne?.id) twentyId = ligne.id;
  }
  if (!f && twentyId) f = Records.findBy('FicheDossier', 'cle', `twenty:clients:${twentyId}`);
  return { f, d, twentyId, ligne, email: e || bas(ligne?.eMail?.primaryEmail) || bas(d?.client_email) || null };
}

/**
 * Pure : les points à préparer. `prix`, `budget` : des nombres ; `moments` : [{ sorte, titre }] ; `deja` : [{ nom, avis, dit }]
 * (les autres projets présentés) ; `ditsCeluiCi` : ce qu'il a déjà dit de ce projet.
 */
export function pointsAPreparer({ prix = null, budget = null, moments = [], deja = [], ditsCeluiCi = [] } = {}) {
  const points = [];
  if (prix && budget) {
    if (prix > budget) points.push(`Le prix (${montant(prix)}) dépasse son budget (${montant(budget)}) de ${montant(prix - budget)} : préparer la marge de négociation ou le montage.`);
    else points.push(`Dans son budget : ${montant(prix)} pour ${montant(budget)}.`);
  } else if (prix && !budget) points.push('Son budget n\'est pas noté dans le CRM : le lui faire confirmer.');
  if (ditsCeluiCi.length) points.push(`Il a déjà vu ce projet${ditsCeluiCi[0].avis ? `, ${String(ditsCeluiCi[0].avis).toLowerCase()}` : ''} : ${phrase(ditsCeluiCi[0].dit || 'en rendez-vous')}`);
  const titres = (sorte, n) => [...new Set(moments.filter((m) => m.sorte === sorte).map((m) => m.titre).filter(Boolean))].slice(0, n);
  for (const t of titres('crainte', 2)) points.push(`Sa crainte : ${phrase(t)} Dire en quoi ce projet y répond.`);
  for (const t of titres('objection', 2)) points.push(`Son objection : ${phrase(t)} Avoir la réponse prête.`);
  for (const t of titres('question', 2)) points.push(`Sa question restée ouverte : ${phrase(t)}`);
  for (const p of deja.filter((x) => /réserv|pas int/i.test(String(x.avis || ''))).slice(0, 2)) {
    const avis = /pas int/i.test(p.avis) ? 'Pas intéressé par' : 'Réservé sur';
    points.push(`${avis} ${p.nom}${p.dit ? ` : ${phrase(p.dit)}` : '.'} Montrer ce qui change ici.`);
  }
  return points.slice(0, 7);
}

/** Le contenu d'un brief, lu à l'ouverture. */
export async function contenuDuBrief(b, { lire = null } = {}) {
  const p = Records.get('Project', b.projet_id);
  const { f, d, twentyId, ligne, email } = await ficheDuClient(b.email, { lire, cle: b.cle || null });
  const u = email ? Records.findBy('User', 'email', email) : null;
  const nomLigne = typeof ligne?.name === 'string' ? ligne.name : [ligne?.name?.firstName, ligne?.name?.lastName].filter(Boolean).join(' ');
  const budget = nombre(ligne?.budget) || nombre(d?.budget) || nombre(d?.budget_max);
  const seances = twentyId ? Records.filter('SeanceVisio', { client_twenty_id: twentyId }).filter((s) => !s.essai && s.etat !== 'abandonnee')
    .sort((x, y) => String(y.debut || '').localeCompare(String(x.debut || ''))) : [];
  const moments = seances.flatMap((s) => (Array.isArray(s.moments) ? s.moments : []).map((m) => ({ sorte: m.sorte, titre: m.titre, citation: m.citation || null, le: s.debut || null })));
  const dits = f?.dits?.projets || [];
  const ditsCeluiCi = dits.filter((x) => x.projet_id === b.projet_id);
  const deja = [];
  const vus = new Set([b.projet_id]);
  for (const x of dits) {
    if (vus.has(x.projet_id || x.nom)) continue;
    vus.add(x.projet_id || x.nom);
    deja.push({ nom: x.nom, avis: x.avis || null, dit: x.dit || null });
  }
  const prix = prixDuProjet(p);
  const rendement = nombre(p?.rendement_locatif) || nombre(p?.sim_rendement_locatif_global_net);
  return {
    id: b.id, le: b.le, pour: b.pour, lu_le: b.lu_le || null,
    client: {
      nom: nomLigne || f?.nom || u?.full_name || d?.client_nom || email || 'Client', email, cle: f?.cle || (twentyId ? `twenty:clients:${twentyId}` : null),
      budget: budget ? montant(budget) : null, apport: nombre(ligne?.fondPropre) ? montant(nombre(ligne.fondPropre)) : nombre(d?.apport) ? montant(nombre(d.apport)) : null,
      resume: f?.resume || d?.information || d?.remarque || null, comment_parler: f?.comment_parler || null,
      rdv: seances.length, dernier_rdv: seances[0]?.debut ? jourLong(seances[0].debut) : null,
    },
    projet: p ? {
      id: p.id, titre: p.titre || String(p.adresse_complete || '').split(',')[0] || 'Projet', adresse: p.adresse_complete || p.ville || null,
      prix: prix ? montant(prix) : null, loyer: nombre(p.sim_loyer_initial_ht) ? `${montant(nombre(p.sim_loyer_initial_ht))} HT par an` : null,
      rendement: pourcent(rendement), locataire: [p.nom_locataire, p.activite_locataire].filter(Boolean).join(' · ') || null,
      surface: nombre(p.surface_m2) ? `${Math.round(nombre(p.surface_m2))} m²` : null,
    } : null,
    moments: moments.filter((m) => ['crainte', 'objection', 'interet', 'question'].includes(m.sorte)).slice(0, 6),
    deja: deja.slice(0, 4),
    points: pointsAPreparer({ prix, budget, moments, deja, ditsCeluiCi }),
  };
}

/** Les briefs à lire de quelqu'un : les siens, pas encore ouverts, des sept derniers jours. */
export function briefsALire(email, { maintenant = Date.now() } = {}) {
  const e = bas(email);
  if (!e) return [];
  return Records.filter(ENTITE, { pour: e }).filter((b) => !b.lu_le && maintenant - Date.parse(b.le) < 7 * JOUR)
    .sort((x, y) => String(y.le).localeCompare(String(x.le)))
    .map((b) => {
      const p = Records.get('Project', b.projet_id);
      const u = Records.findBy('User', 'email', b.email);
      const f = Records.findBy('FicheDossier', 'compte_email', b.email);
      return { id: b.id, le: b.le, client: f?.nom || u?.full_name || b.email, projet: p?.titre || 'Projet' };
    });
}

/** Un brief ouvert : son contenu ; ouvert par celui à qui il était, il ne se montre plus dans la carte. */
export async function ouvrirBrief(id, user, { lire = null } = {}) {
  const b = Records.get(ENTITE, String(id || ''));
  if (!b) return null;
  if (!b.lu_le && bas(user?.email) === b.pour) Records.update(ENTITE, b.id, { lu_le: new Date().toISOString() });
  return contenuDuBrief(b, { lire });
}

/**
 * Le bouton « Brief » de la fiche client (21 déc. 2026, oui de Jules : « on le rouvre quand on veut, juste avant l'appel ») :
 * le même brief, pour un projet et un client, écrit à la demande. Rien n'est enregistré : ni carte « Brief prêt », ni lecture.
 */
export async function briefDuProjet({ projet_id, email = null, cle = null, pour = null } = {}, { lire = null } = {}) {
  if (!projet_id || !(email || cle) || !Records.get('Project', String(projet_id))) return null;
  return contenuDuBrief({ id: null, projet_id: String(projet_id), email: bas(email) || null, cle: cle || null, pour, le: new Date().toISOString() }, { lire });
}

/** « Plus tard » : la carte se ferme sans ouvrir le brief, qui reste lisible depuis sa page. */
export function mettreDeCote(id, user) {
  const b = Records.get(ENTITE, String(id || ''));
  if (!b || bas(user?.email) !== b.pour) return false;
  Records.update(ENTITE, b.id, { lu_le: new Date().toISOString(), de_cote: true });
  return true;
}
