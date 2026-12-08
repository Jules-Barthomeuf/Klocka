// Les outils propres à AK qui vont au-delà de la plateforme : le couperet de
// la renta, la recherche de biens, la lecture d'une pièce jointe, ALX, le
// brouillon au propriétaire. Chaque outil est du code ordinaire ; le modèle
// choisit, le code fait. Les fonctions pures sont testées sans réseau.

import { titreDossier } from '../deal/titre-dossier.js';
import { lotPourLecture } from '../deal/index.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Records } from '../db.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
export const SEUILS = JSON.parse(fs.readFileSync(path.join(ici, 'seuils.json'), 'utf8'));

const val = (x) => (x && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
const nombre = (x) => { const n = Number(val(x)); return Number.isFinite(n) && n > 0 ? n : null; };
const titreDeal = (d) => d?.nom || d?.lots?.[0]?.synthese?.titre || d?.source?.nom_fichier || d?.deal_id;

/** La date de fin d'un bail, lue dans ce qu'on a écrit : « 06/07/2034 », « 2028-01-31 », « janvier 2028 ». Pure. */
export function finDeBail(texte) {
  const t = String(val(texte) || '').trim();
  if (!t) return null;
  let m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const bas = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Le jour écrit compte (7 déc. 2026 : « 14 septembre 2029 » devenait le 30/09/2029 dans l'offre) ; sans jour, la fin du mois.
  m = bas.match(new RegExp(`\\b(\\d{1,2})(?:er)?\\s+(${MOIS.join('|')})\\s+(\\d{4})`));
  if (m && +m[1] >= 1 && +m[1] <= 31) return new Date(Date.UTC(+m[3], MOIS.indexOf(m[2]), +m[1]));
  m = bas.match(new RegExp(`(${MOIS.join('|')})\\s+(\\d{4})`));
  if (m) return new Date(Date.UTC(+m[2], MOIS.indexOf(m[1]) + 1, 0));
  m = bas.match(/\b(20\d{2})\b/);
  if (m) return new Date(Date.UTC(+m[1], 11, 31));
  return null;
}

const cran = (valeur, seuils, plusEstMieux = true) => {
  if (valeur == null) return null;
  if (plusEstMieux) return valeur >= seuils.tourne ? 'tourne' : valeur <= seuils.dead ? 'dead' : 'limite';
  return valeur <= seuils.tourne ? 'tourne' : valeur >= seuils.dead ? 'dead' : 'limite';
};

/**
 * Le couperet : ça tourne, c'est limite, ou c'est dead. Pure.
 * @param {{prix_fai:number, loyer:number, bail_fin?:Date|null, ca?:number|null, honoraires_inclus?:boolean, honoraires?:number|null}} b
 * @param {Date} [aujourdhui]
 */
export function couperet(b, aujourdhui = new Date(), seuils = SEUILS) {
  const prix = nombre(b.prix_fai); const loyer = nombre(b.loyer);
  if (!prix || !loyer) return { verdict: null, motif: !prix ? 'prix inconnu' : 'loyer inconnu' };
  const honoraires = b.honoraires_inclus === false && nombre(b.honoraires) ? nombre(b.honoraires) : 0;
  const aem = Math.round((prix + honoraires) * (1 + seuils.frais_acquisition_pct / 100));
  // L'acte en main de la fiche quand on l'a (droits, fees, honoraires réels) ; sinon le forfait des seuils.
  const rendement = Number(b.rendement_aem_fiche) > 0 ? Number(b.rendement_aem_fiche) : Math.round((loyer / aem) * 10000) / 100;
  const rendementFai = Math.round((loyer / prix) * 10000) / 100;
  const bailAns = b.bail_fin ? Math.round(((b.bail_fin - aujourdhui) / (365.25 * 86400000)) * 10) / 10 : null;
  const effort = nombre(b.ca) ? Math.round((loyer / nombre(b.ca)) * 1000) / 10 : null;
  // Le rendement global (net moyen sur la durée, indexation comprise) tranche
  // quand on l'a, contre le seuil de la grille du dossier : c'est celui de la
  // fiche. L'acte en main de la première année reste cité, il ne décide plus.
  const global = Number(b.rendement_global) > 0 ? Math.round(Number(b.rendement_global) * 10) / 10 : null;
  const seuilGlobal = { tourne: Number(b.vise_global) > 0 ? Number(b.vise_global) : seuils.rendement_net_moyen?.tourne ?? 6.5, dead: seuils.rendement_net_moyen?.dead ?? 5 };
  const crans = {
    rendement: global != null ? cran(global, seuilGlobal) : cran(rendement, seuils.rendement_aem),
    bail: cran(bailAns, seuils.bail_restant_ans),
    effort: cran(effort, seuils.taux_effort_pct, false),
  };
  const notes = Object.values(crans).filter(Boolean);
  const verdict = notes.includes('dead') ? 'dead' : notes.includes('limite') ? 'limite' : 'tourne';
  const raisons = [];
  const juge = crans.rendement === 'tourne' ? '' : crans.rendement === 'dead' ? ', trop bas' : ', juste';
  if (global != null) raisons.push(`rendement global ${String(global).replace('.', ',')} % sur la durée pour ${String(seuilGlobal.tourne).replace('.', ',')} % visés${juge} (${String(rendement).replace('.', ',')} % AEM la première année)`);
  else raisons.push(`rendement AEM ${String(rendement).replace('.', ',')} % (${String(rendementFai).replace('.', ',')} % FAI)${juge}`);
  if (bailAns != null) raisons.push(`bail restant ${String(bailAns).replace('.', ',')} an${bailAns > 1 ? 's' : ''}${crans.bail === 'dead' ? ', trop court' : crans.bail === 'limite' ? ', court' : ''}`);
  if (effort != null) raisons.push(`taux d'effort ${String(effort).replace('.', ',')} %${crans.effort === 'dead' ? ', le locataire tient pas' : crans.effort === 'limite' ? ', tendu' : ''}`);
  return { verdict, aem, rendement_global: global, rendement_aem: rendement, rendement_fai: rendementFai, bail_restant_ans: bailAns, taux_effort: effort, crans, raisons, seuils: { rendement_aem: seuils.rendement_aem, bail_restant_ans: seuils.bail_restant_ans, taux_effort_pct: seuils.taux_effort_pct } };
}

/** Le couperet d'un dossier ou d'un projet de la plateforme. */
export function verifierRenta({ deal_id = null, projet_id = null }) {
  if (deal_id) {
    const deal = Records.findBy('Deal', 'deal_id', deal_id);
    if (!deal) return { ok: false, error: 'Dossier introuvable.' };
    const l = deal.lots?.[0]?.lot || {};
    // Le rendement global et son seuil, tels que la fiche du bien les montre.
    const lu = lotPourLecture(deal.lots?.[0]);
    const seuil = (lu?.evaluation?.grille || []).find((c) => c.champ === 'rendement_net_moyen' && /\d/.test(String(c.attendu || '')));
    const vise = seuil ? Number(String(seuil.attendu).replace(',', '.').match(/(\d+(?:\.\d+)?)/)?.[1]) : null;
    const r = couperet({ prix_fai: val(l.prix_fai), loyer: val(l.loyer_annuel_ht_hc), bail_fin: finDeBail(l.bail_echeance), honoraires_inclus: val(l.honoraires_inclus), honoraires: val(l.montant_honoraires), ca: val(l.chiffre_affaires) ?? val(l.ca_ht), rendement_global: lu?.evaluation?.contexte?.rendement_net_moyen, vise_global: vise, rendement_aem_fiche: lu?.evaluation?.aem?.rendement_aem });
    return { ok: true, titre: titreDeal(deal), ...r };
  }
  if (projet_id) {
    const p = Records.get('Project', projet_id);
    if (!p) return { ok: false, error: 'Projet introuvable.' };
    const r = couperet({ prix_fai: p.prix_acquisition, loyer: p.loyer_annuel_ht, bail_fin: finDeBail(p.echeance_bail), rendement_global: Number(p.sim_rendement_locatif_global_net) || null });
    return { ok: true, titre: p.titre, ...r };
  }
  return { ok: false, error: 'Il faut un dossier ou un projet.' };
}

const norme = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Les biens de la plateforme qui répondent à des critères : dossiers de
 * préanalyse et projets, avec ce qu'on sait d'eux. Pure sur ses listes.
 */
export function chercherBiens(criteres = {}, { deals = Records.list('Deal'), projets = Records.list('Project') } = {}, aujourdhui = new Date()) {
  const c = criteres;
  const lignes = [];
  for (const d of deals) {
    if (d.archived || d.test) continue;
    const l = d.lots?.[0]?.lot || {};
    const adresse = val(l.adresse) || {};
    lignes.push({ genre: 'dossier', id: d.deal_id, titre: titreDeal(d), ville: adresse.ville || d.lots?.[0]?.enrichissement?.commune?.nom || '', prix: nombre(l.prix_fai), loyer: nombre(l.loyer_annuel_ht_hc), surface: nombre(l.surface_m2), activite: val(l.locataire_activite) || '', bail_fin: finDeBail(l.bail_echeance) });
  }
  for (const p of projets) {
    if (p.archived) continue;
    lignes.push({ genre: 'projet', id: p.id, titre: p.titre, ville: p.ville_secteur_champ1 || '', prix: nombre(p.prix_acquisition), loyer: nombre(p.loyer_annuel_ht), surface: nombre(p.surface_m2), activite: p.activite_locataire || '', bail_fin: finDeBail(p.echeance_bail) });
  }
  const ans = (x) => (x.bail_fin ? (x.bail_fin - aujourdhui) / (365.25 * 86400000) : null);
  return lignes
    .map((x) => ({ ...x, rendement: x.prix && x.loyer ? Math.round((x.loyer / x.prix) * 10000) / 100 : null, bail_restant_ans: ans(x) != null ? Math.round(ans(x) * 10) / 10 : null }))
    .filter((x) => !c.ville || norme(x.ville).includes(norme(c.ville)) || norme(x.titre).includes(norme(c.ville)))
    .filter((x) => !c.prix_max || (x.prix != null && x.prix <= c.prix_max))
    .filter((x) => !c.prix_min || (x.prix != null && x.prix >= c.prix_min))
    .filter((x) => !c.rendement_min || (x.rendement != null && x.rendement >= c.rendement_min))
    .filter((x) => !c.bail_min_ans || (x.bail_restant_ans != null && x.bail_restant_ans >= c.bail_min_ans))
    .filter((x) => !c.surface_min || (x.surface != null && x.surface >= c.surface_min))
    .filter((x) => !c.activite || norme(x.activite).includes(norme(c.activite)))
    .map(({ bail_fin, ...x }) => ({ ...x, bail_fin: bail_fin ? bail_fin.toISOString().slice(0, 10) : null }))
    .slice(0, 12);
}

/** Le texte d'une pièce jointe, pour la résumer sans rien créer. */
export async function lirePiece(chemin) {
  const buffer = fs.readFileSync(chemin);
  if (/\.pdf$/i.test(chemin)) {
    const { coucheTexteDuPdf } = await import('../deal/ingest.js');
    const lu = await coucheTexteDuPdf(buffer);
    if (!lu?.texte) return { ok: false, error: 'PDF sans texte lisible (un scan ?).' };
    return { ok: true, pages: lu.pages, texte: lu.texte.slice(0, 12000), tronque: lu.texte.length > 12000 };
  }
  if (/\.(txt|md|csv|eml)$/i.test(chemin)) return { ok: true, texte: buffer.toString('utf8').slice(0, 12000) };
  return { ok: false, error: 'Je ne sais lire que les PDF et les fichiers texte.' };
}

/** Les cibles ALX qui ressemblent à ce qu'on cherche : enseigne, adresse, ville. */
export function chercherCibles(recherche) {
  const mots = norme(recherche).split(/\s+/).filter((m) => m.length > 1);
  if (!mots.length) return [];
  const villes = new Map(Records.list('Ville').map((v) => [v.id, v.nom]));
  // Seulement les champs utiles, lus par la base (502 du 27 oct. 2026) : charger les 11 000 cibles entières pesait des centaines de Mo.
  return Records.champs('Cible', ['enseigne', 'adresse', 'ville_id', 'pile', 'classe', 'proprietaire.choix.nom', 'foncier.choix.nom'])
    .map((c) => ({ id: c.id, enseigne: c.enseigne || null, adresse: c.adresse, ville: villes.get(c.ville_id) || '', pile: c.pile, classe: c.classe ?? null, proprietaire: c['proprietaire.choix.nom'] || c['foncier.choix.nom'] || null }))
    .filter((c) => { const t = norme(`${c.enseigne} ${c.adresse} ${c.ville}`); return mots.every((m) => t.includes(m)); })
    .slice(0, 8);
}

/** Lance la prospection ALX d'une ville, en tâche de fond. */
export async function lancerAlx({ ville, code_postal = null, classes = null, user = null }) {
  const { creerVille, listerVillesLeger } = await import('../alx/index.js');
  const { lancer } = await import('../alx/parcours.js');
  const existante = listerVillesLeger().find((v) => norme(v.nom) === norme(ville));
  let id = existante?.id;
  if (!id) {
    const r = creerVille({ nom: ville, code_postal, user });
    if (!r.ok) return r;
    id = r.ville.id;
  }
  // Toutes les rues commerçantes, pas seulement les mieux classées : on veut tous les murs de commerce de la ville.
  const r = lancer(id, { user, tout: true, toutes_les_rues: !classes?.length, classes: Array.isArray(classes) && classes.length ? classes : null });
  if (!r.ok) return r;
  return { ok: true, ville_id: id, nom: r.ville.nom };
}


// --- Les mails, le Drive, l'agenda : par le compte de l'équipe (AK_COMPTE) ---

const COMPTE = (process.env.AK_COMPTE || 'sourcing@klocka.immo').trim().toLowerCase();

/**
 * Les mails reçus non traités, les plus récents d'abord. Avant de lister, la
 * boîte est relevée : « je viens de te l'envoyer » ne doit pas attendre le
 * passage suivant de la veille. Sans compte lisible, on liste ce qu'on a.
 */
export async function boiteRecue(mails = null, { limite = 10, non_rattaches = true, relever = mails == null } = {}) {
  if (relever) {
    try { const { releverBoite } = await import('../gmail-inbox.js'); await releverBoite(COMPTE, { repecher: true }); } catch { /* la boîte n'est pas lisible d'ici : on liste ce qu'on a */ }
  }
  return trierBoite(mails || Records.list('MailRecu'), { limite, non_rattaches });
}

/** Pure : le tri de la boîte, testé sans réseau. */
export function trierBoite(mails, { limite = 10, non_rattaches = true } = {}) {
  return mails
    .filter((m) => !non_rattaches || !m.deal_id)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, limite)
    .map((m) => ({ id: m.id, de: m.de || m.de_email, objet: m.objet, date: m.date, extrait: String(m.extrait || '').slice(0, 160), pieces_jointes: (m.pieces_jointes || []).map((p) => (typeof p === 'string' ? p : p?.nom)).filter(Boolean), interne: !!m.interne, deal_id: m.deal_id || null }));
}

export function lireMail(id) {
  const m = Records.get('MailRecu', id) || Records.list('MailRecu').find((x) => x.gmail_message_id === id);
  if (!m) return { ok: false, error: 'Mail introuvable.' };
  return { ok: true, id: m.id, de: m.de || m.de_email, objet: m.objet, date: m.date, texte: String(m.texte || m.extrait || '').slice(0, 8000), pieces_jointes: m.pieces_jointes || [], deal_id: m.deal_id || null };
}

/** Les mails d'un dossier : reçus et envoyés, dans l'ordre. */
export function mailsDuDossier(dealId, { limite = 8 } = {}) {
  if (!Records.findBy('Deal', 'deal_id', dealId)) return { ok: false, error: 'Dossier introuvable : cherche-le d\u2019abord (chercher_dossier).' };
  const recus = Records.filter('MailRecu', { deal_id: dealId }).map((m) => ({ sens: 'reçu', de: m.de || m.de_email, objet: m.objet, date: m.date, texte: String(m.texte || m.extrait || '').slice(0, 1500) }));
  const envoyes = Records.filter('EmailLog', { deal_id: dealId }).map((m) => ({ sens: 'envoyé', a: m.to || m.a || null, objet: m.subject || m.objet, date: m.sent_at || m.le || m.created_date, texte: String(m.text || m.corps || '').slice(0, 800) }));
  return [...recus, ...envoyes].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, limite);
}

export async function preanalyserMailRecu(id, user) {
  const m = Records.get('MailRecu', id);
  if (!m) return { ok: false, error: 'Mail introuvable.' };
  if (m.deal_id) return { ok: false, error: 'Ce mail a déjà été préanalysé.', deal_id: m.deal_id };
  const { preanalyserMail } = await import('../deal/preanalyser-mail.js');
  const { CHEMIN_UPLOADS } = await import('../db.js');
  // Une fiche transférée par l'équipe n'a pas d'agent dedans : l'expéditeur n'en devient pas un.
  const d = await preanalyserMail(m, { user, uploadDir: CHEMIN_UPLOADS, contactEmail: m.interne || estInterne(m.de_email) ? null : undefined });
  if (d.repris_conversation || d.doublon) {
    return {
      ok: true, cree: false, repris: true, deal_id: d.deal_id,
      titre: d.nom || d.lots?.[0]?.synthese?.titre || m.objet,
      motif: d.repris_conversation ? 'ce mail répond à la conversation du dossier' : 'sa fiche a déjà son dossier',
    };
  }
  const lot = d.lots?.[0];
  // Un mail à plusieurs fiches a donné plusieurs dossiers : les suivants aussi.
  const autres = (d.dossiers || []).slice(1).map((x) => ({ deal_id: x.deal_id, titre: nommer(x.deal_id) || x.lots?.[0]?.synthese?.titre || null }));
  return { ok: true, cree: true, deal_id: d.deal_id, titre: lot?.synthese?.titre || m.objet, verdict: lot?.synthese?.verdict || null, autres };
}

// --- Les agents immobiliers --------------------------------------------------

const PRENOMS = JSON.parse(fs.readFileSync(path.join(ici, 'prenoms.json'), 'utf8'));
const FEMININS = new Set(PRENOMS.feminins);
const MASCULINS = new Set(PRENOMS.masculins);

/** Pure : « femme », « homme » ou null, d'après le prénom. Un prénom inconnu ou mixte ne tranche pas. */
export function genreDuPrenom(nom) {
  const prenom = norme(String(nom || '').trim().split(/[\s<,]+/)[0]).replace(/[^a-z-]/g, '');
  if (!prenom) return null;
  if (FEMININS.has(prenom)) return 'femme';
  if (MASCULINS.has(prenom)) return 'homme';
  return null;
}

/** Pure : le nom affiché d'un en-tête « Laurent Sebban <laurent@…> », sans les guillemets. */
const nomDeLEntete = (de) => String(de || '').replace(/<[^>]*>/, '').replace(/["']/g, '').trim() || null;

/** Pure : un numéro réduit à ses neuf derniers chiffres — « 07 85… », « +33 7 85… », même clé. */
export const cleTelephone = (t) => {
  const chiffres = String(t || '').replace(/\D/g, '');
  return chiffres.length >= 9 ? chiffres.slice(-9) : null;
};

/**
 * Les agents immobiliers que la plateforme connaît : le carnet de contacts,
 * la grille de prospection (AgentImmo), les agents des dossiers et le nom
 * qu'ils signent dans leurs mails. Filtres : ville, genre (déduit du
 * prénom), un téléphone (sous n'importe quelle écriture), et une recherche
 * libre (nom, agence, adresse, numéro). Pure sur ses listes.
 */
export function chercherAgents({ ville = null, genre = null, recherche = null, telephone = null, limite = 30 } = {}, { contacts = Records.list('Contact'), deals = Records.list('Deal'), mails = Records.list('MailRecu'), agentsImmo = Records.list('AgentImmo') } = {}) {
  const parEmail = new Map();
  const prendre = (email) => {
    const e = String(email || '').toLowerCase().trim();
    if (!e.includes('@')) return null;
    if (!parEmail.has(e)) parEmail.set(e, { email: e, nom: null, agence: null, villes: new Set(), dossiers: [], telephones: new Set() });
    return parEmail.get(e);
  };
  // La grille de prospection : la seule source qui porte les numéros.
  for (const g of agentsImmo) {
    const a = prendre((g.emails || [])[0]) || (g.nom ? (parEmail.set(`grille:${g.id}`, { email: (g.emails || [])[0] || null, nom: null, agence: null, villes: new Set(), dossiers: [], telephones: new Set() }), parEmail.get(`grille:${g.id}`)) : null);
    if (!a) continue;
    a.nom = a.nom || g.nom || null;
    a.agence = a.agence || g.agence || null;
    a.statut_prospection = g.statut || null;
    for (const v of [g.ville, g.onglet]) if (v) a.villes.add(v);
    for (const t of g.telephones || []) if (t) a.telephones.add(String(t));
  }
  for (const c of contacts) {
    if (c.fonction && !/agent|n[ée]gociat|commercial|conseill|mandataire/i.test(c.fonction)) continue;
    const a = prendre(c.email);
    if (!a) continue;
    a.nom = a.nom || c.nom || null;
    a.agence = a.agence || c.entreprise || null;
    if (c.localisation) a.villes.add(c.localisation);
  }
  for (const d of deals) {
    if (d.archived || d.test || !d.contact_agent_email) continue;
    const a = prendre(d.contact_agent_email);
    if (!a) continue;
    // Le nom et l'agence relevés sur la fiche, quand le carnet ne les a pas.
    a.nom = a.nom || d.apercu?.agent_nom || null;
    a.agence = a.agence || d.apercu?.agence || null;
    const l = d.lots?.[0];
    const v = val(l?.lot?.adresse)?.ville || l?.enrichissement?.commune?.nom;
    if (v) a.villes.add(v);
    a.dossiers.push(titreDeal(d));
  }
  // Ceux qui nous envoient des fiches sont des agents, même sans fiche contact :
  // les mails gardés par le tri, hors équipe.
  for (const m of mails) {
    if (m.interne || estInterne(m.de_email)) continue;
    const a = prendre(m.de_email);
    if (!a) continue;
    const nom = nomDeLEntete(m.de);
    if (nom && (!a.nom || a.nom.split(' ').length < nom.split(' ').length)) a.nom = nom;
    const deal = m.deal_id ? deals.find((d) => d.deal_id === m.deal_id) : null;
    const v = deal ? val(deal.lots?.[0]?.lot?.adresse)?.ville || deal.lots?.[0]?.enrichissement?.commune?.nom : null;
    if (v) a.villes.add(v);
    if (!a.domaine) a.domaine = String(m.de_email).split('@')[1] || null;
  }
  const cherche = recherche ? norme(recherche) : null;
  // Un numéro glissé dans la recherche libre vaut filtre téléphone.
  const telCherche = cleTelephone(telephone) || cleTelephone(recherche);
  const villeCherchee = ville ? norme(ville) : null;
  return [...parEmail.values()]
    .map((a) => ({ ...a, villes: [...a.villes], telephones: [...(a.telephones || [])], genre: genreDuPrenom(a.nom) }))
    .filter((a) => !villeCherchee || a.villes.some((v) => norme(v).includes(villeCherchee)))
    .filter((a) => !genre || a.genre === genre)
    .filter((a) => !telCherche || a.telephones.some((t) => cleTelephone(t) === telCherche))
    .filter((a) => telCherche || !cherche || norme(`${a.nom || ''} ${a.agence || ''} ${a.domaine || ''} ${a.email || ''}`).includes(cherche))
    .sort((x, y) => y.dossiers.length - x.dossiers.length || String(x.nom || x.email).localeCompare(String(y.nom || y.email)))
    .slice(0, limite)
    .map((a) => ({ nom: a.nom, email: a.email, agence: a.agence || a.domaine || null, telephones: a.telephones, villes: a.villes, statut_prospection: a.statut_prospection || null, genre: a.genre || 'inconnu', dossiers: a.dossiers.length, exemples: a.dossiers.slice(0, 3) }));
}

/** Cherche un fichier sur le Drive partagé, dans le dossier d'un deal si on en a un. */
export async function chercherSurLeDrive({ recherche = '', deal_id = null }) {
  const { listerFichiers } = await import('../google-drive.js');
  const deal = deal_id ? Records.findBy('Deal', 'deal_id', deal_id) : null;
  const fichiers = await listerFichiers(COMPTE, { dossierId: deal?.drive_folder_id || null, recherche, limite: 12 });
  return { fichiers, dossier_url: deal?.drive_folder_url || null };
}

/** Range une pièce jointe du chat dans le dossier Drive d'un deal (créé au besoin). */
export async function rangerSurLeDrive({ deal_id, chemin, nom = null }) {
  const deal = Records.findBy('Deal', 'deal_id', deal_id);
  if (!deal) return { ok: false, error: 'Dossier introuvable.' };
  const { classerDansDrive } = await import('../google-drive.js');
  const { nomDossierDrive } = await import('../deal/nom-drive.js');
  const nomFichier = (nom || path.basename(chemin)).replace(/^ak-\d+-/, '');
  const r = await classerDansDrive(COMPTE, nomDossierDrive(deal), [{ nom: nomFichier, buffer: fs.readFileSync(chemin), mime: /\.pdf$/i.test(nomFichier) ? 'application/pdf' : undefined }]);
  if (!deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: r.folder_id, drive_folder_url: r.folder_url });
  return { ok: true, envoyes: r.envoyes, erreurs: r.erreurs, dossier_url: r.folder_url, chemin: r.chemin };
}

/**
 * Le compte Google qui tient l'agenda d'équipe (12 oct. 2026) : celui de la
 * personne qui parle s'il a autorisé l'agenda, sinon celui d'AK, sinon le
 * premier compte de l'équipe qui l'a fait. Aucun : null, et l'outil le dit.
 */
export function compteAgendaPour(email, { lire = null } = {}) {
  const lister = lire || (() => Records.list('MailAccount'));
  const comptes = lister().filter((a) => a.peut_agenda);
  const de = (x) => comptes.find((a) => a.email === String(x || '').toLowerCase());
  return (de(email) || de(COMPTE) || comptes[0])?.email || null;
}
const SANS_AGENDA = { ok: false, error: "Aucun compte Google de l'équipe n'a autorisé l'agenda : connectez le vôtre depuis le tableau de bord (Google, avec l'agenda), puis redemandez." };

/** Un rendez-vous dans l'agenda d'équipe. */
export async function bloquerRendezVous({ titre, debut, fin = null, lieu = null, description = null }, user = null) {
  const compte = compteAgendaPour(user?.email);
  if (!compte) return SANS_AGENDA;
  const { poserRendezVous } = await import('../google-calendar.js');
  return { ok: true, agenda_de: compte, ...(await poserRendezVous(compte, { titre, debut, fin, lieu, description })) };
}

/** Les rendez-vous d'un jour (AAAA-MM-JJ), pour le mot du matin ou une question. */
export async function agendaDuJour(jour, user = null) {
  const compte = compteAgendaPour(user?.email);
  if (!compte) return SANS_AGENDA;
  const { evenementsDuJour } = await import('../google-calendar.js');
  return evenementsDuJour(compte, jour);
}


// --- Le nom des dossiers ----------------------------------------------------

/**
 * Le nom d'un dossier, comme l'équipe le dit : « Devred - Firminy », l'enseigne
 * (ou l'activité, ou le nom donné) puis la ville. Pure.
 */
export function titreCourt({ nom = null, enseigne = null, activite = null, ville = null } = {}) {
  return titreDossier({ enseigne: enseigne || nom, activite, ville });
}

/** Un dossier tout juste né de la pré-analyse reçoit son nom court. */
export function nommer(dealId) {
  const deal = Records.findBy('Deal', 'deal_id', dealId);
  const l = deal?.lots?.[0]?.lot || {};
  const a = val(l.adresse) || {};
  const ville = (typeof a === 'object' && a.ville) || deal?.lots?.[0]?.enrichissement?.commune?.nom || null;
  const nom = titreCourt({ enseigne: val(l.locataire_nom), activite: val(l.locataire_activite), ville });
  if (deal && nom) Records.update('Deal', deal.id, { nom });
  return nom;
}

/** L'adresse d'un dossier en une ligne, pour K-Data. Pure. */
export function adresseDuDeal(deal) {
  const a = val(deal?.lots?.[0]?.lot?.adresse) || {};
  if (typeof a === 'string') return a.trim() || null;
  const ligne = [a.rue, [a.code_postal, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ').trim();
  return ligne || null;
}

/**
 * Un mail vient-il de l'équipe ? Alors son expéditeur n'est pas l'agent du
 * bien. Pure sur ses listes : les domaines des comptes de l'équipe, et
 * MAIL_DOMAINES_INTERNES.
 */
export function estInterne(email, { domaines = domainesInternes() } = {}) {
  const d = String(email || '').toLowerCase().split('@')[1];
  return !!d && domaines.includes(d);
}
function domainesInternes() {
  const env = String(process.env.MAIL_DOMAINES_INTERNES || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const equipe = Records.filter('User', { role: 'admin' }).map((u) => String(u.email || '').toLowerCase().split('@')[1]).filter((x) => x && !/gmail|outlook|hotmail|yahoo|klocka\.local/.test(x));
  return [...new Set([...env, ...equipe])];
}

// --- « Prends ce mail, fais tout » --------------------------------------------

/** Les outils K-Data du « fais tout » : ce qu'une due diligence commence par regarder. */
export const OUTILS_TOUT = ['kzoning', 'kexpertise', 'kestimation'];

/**
 * Pure : dans quel ordre traiter plusieurs mails. Celui qui porte la fiche
 * (un PDF) ouvre le dossier ; les autres y déposent leurs pièces. À pièces
 * égales, le plus ancien d'abord : c'est lui qui a lancé l'affaire.
 */
export function ordonnerMails(mails) {
  const pdfs = (m) => (m.pieces_jointes || []).filter((p) => /\.pdf$/i.test(p?.nom || '') || /pdf/i.test(p?.mime || '')).length;
  return [...(mails || [])].sort((a, b) => (pdfs(b) > 0) - (pdfs(a) > 0) || String(a.date || '').localeCompare(String(b.date || '')));
}

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const MOTS_VOIE = new Set(['rue', 'avenue', 'av', 'bd', 'boulevard', 'place', 'pl', 'cours', 'allee', 'chemin', 'quai', 'impasse', 'route', 'rte', 'square', 'passage', 'du', 'de', 'des', 'la', 'le', 'les', 'd', 'l', 'bis', 'ter']);
const FORMES = new Set(['sas', 'sasu', 'sarl', 'eurl', 'sa', 'sci', 'snc', 'la', 'le', 'les', 'societe', 'ste']);

/** Pure : ce qui nomme un bien dans un mail (le nom de sa rue, son enseigne, le début du nom du dossier). */
export function marqueursDuBien(deal) {
  const l = deal?.lots?.[0]?.lot || {};
  const a = val(l.adresse);
  const rue = typeof a === 'object' && a ? a.rue : typeof a === 'string' ? a.split(',')[0] : '';
  const voie = sansAccents(rue).split(' ').filter((m) => m && !/^\d+[a-z]?$/.test(m) && !MOTS_VOIE.has(m)).join(' ');
  const enseigne = sansAccents(val(l.locataire_nom)).split(' ').filter((m) => m && !FORMES.has(m)).join(' ');
  const nom = sansAccents(String(deal?.nom || deal?.titre || '').split(/\s+-\s+|\s+—\s+/)[0]);
  return [...new Set([voie, enseigne, nom].filter((m) => m.length >= 4))];
}

/**
 * Pure : un mail de plus va-t-il dans le dossier ? (19 oct. 2026, Jules : « tous les documents du projet MACSF »
 * avait pris toutes les fiches de Sébastien Robic, celles des autres adresses comprises.) Il y va s'il est déjà
 * rattaché à ce dossier, s'il est du même fil que le premier mail, ou s'il nomme le bien (sa rue, son enseigne,
 * le nom du dossier). Il n'y va pas s'il est rattaché à un autre dossier, ou s'il porte une autre fiche sans
 * nommer le bien. Un mail de compléments qui ne nomme rien (« voici le bail ») reste accepté.
 * @returns {{ garde: boolean, raison: string|null }}
 */
export function garderPourLeBien(mail, { premier = null, dealId = null, deal = null, dossierExiste = () => false, aUneFiche = () => false } = {}) {
  const siens = [mail?.deal_id, ...(mail?.deal_ids || [])].filter(Boolean);
  if (dealId && siens.includes(dealId)) return { garde: true, raison: null };
  if (premier?.thread_id && mail?.thread_id === premier.thread_id) return { garde: true, raison: null };
  const ailleurs = siens.find((id) => id !== dealId && dossierExiste(id));
  if (ailleurs) return { garde: false, raison: 'autre_dossier', dossier: ailleurs };
  const texte = sansAccents([mail?.objet, mail?.texte, ...(mail?.pieces_jointes || []).map((p) => p?.nom)].join(' '));
  if (marqueursDuBien(deal).some((m) => ` ${texte} `.includes(` ${m} `))) return { garde: true, raison: null };
  if (aUneFiche(mail)) return { garde: false, raison: 'autre_fiche' };
  return { garde: true, raison: null };
}

/**
 * D'un ou plusieurs mails reçus, ou de pièces jointes du chat : le dossier de
 * préanalyse, son dossier Drive avec les pièces d'origine, et K-Data lancé
 * dessus et rangé dedans. Avec plusieurs mails, le premier fait le dossier,
 * les autres y déposent leurs pièces. Chaque étape qui rate est dite, elle
 * n'arrête pas les suivantes.
 */
export async function faireTout({ mail_id = null, mail_ids = [], chemins = [], outils = null, user = null, fond = () => {} }) {
  const { CHEMIN_UPLOADS } = await import('../db.js');
  const etapes = [];
  const fichiers = [];
  let dealId = null;
  let agent = null;
  let repris = false;
  // Un mail à plusieurs fiches donne un dossier par fiche : chacune garde sa
  // pièce (son nom de fichier) pour son Drive.
  let parFiche = null;

  const ids = [...new Set([mail_id, ...(mail_ids || [])].filter(Boolean))];
  const mails = ids.map((id) => Records.get('MailRecu', id));
  if (ids.length && mails.some((m) => !m)) return { ok: false, error: 'Un des mails est introuvable.' };

  // 1. Le dossier.
  if (mails.length) {
    const [premier, ...autres] = ordonnerMails(mails);
    const interne = estInterne(premier.de_email);
    agent = interne ? null : premier.de_email || null;
    if (premier.deal_id && Records.findBy('Deal', 'deal_id', premier.deal_id)) {
      dealId = premier.deal_id;
      etapes.push('dossier déjà créé depuis ce mail, repris');
      // Un mail à plusieurs fiches préanalysé d'un bloc (avant la lecture fiche
      // par fiche) : les fiches restantes reçoivent leur dossier.
      const { piecesFiche } = await import('../deal/fiches-auto.js');
      if (piecesFiche(premier).length > 1 && !(premier.deal_ids?.length > 1)) {
        const { completerFichesDuMail } = await import('../deal/preanalyser-mail.js');
        const c = await completerFichesDuMail(premier, { user, uploadDir: CHEMIN_UPLOADS, contactEmail: agent });
        if (c.ok) {
          parFiche = c.dossiers.map((x) => ({ deal_id: x.deal_id, piece: Records.findBy('Deal', 'deal_id', x.deal_id)?.source_mail?.piece || null }));
          etapes.push(`${c.dossiers.length} autre${c.dossiers.length > 1 ? 's' : ''} fiche${c.dossiers.length > 1 ? 's' : ''} du mail : un dossier chacune (${c.ecartee} avait déjà le sien)`);
        } else etapes.push(`autres fiches du mail non traitées : ${c.error}`);
      }
    } else {
      const { preanalyserMail } = await import('../deal/preanalyser-mail.js');
      const d = await preanalyserMail(premier, { user, uploadDir: CHEMIN_UPLOADS, contactEmail: agent });
      dealId = d.deal_id;
      if (d.repris_conversation || d.doublon) {
        repris = true;
        etapes.push(`ce mail ${d.repris_conversation ? 'répond à la conversation' : 'porte une fiche déjà traitée'} du dossier « ${d.nom || dealId} » : rattaché, pas de nouveau dossier`);
      } else if (d.dossiers?.length > 1) {
        parFiche = d.dossiers.map((x) => ({ deal_id: x.deal_id, piece: Records.findBy('Deal', 'deal_id', x.deal_id)?.source_mail?.piece || null }));
        etapes.push(`${d.dossiers.length} fiches dans le mail de ${premier.de || premier.de_email} : un dossier par fiche`);
      } else {
        etapes.push(`dossier créé depuis le mail de ${premier.de || premier.de_email}`);
      }
      // Un agent par fiche, souvent le même : chaque phrase une seule fois.
      if (!repris) for (const p of new Set((d.dossiers || [d]).map((x) => x.agent_fiche?.phrase).filter(Boolean))) etapes.push(p);
    }
    // Les pièces de tous les mails du même bien, pour le Drive ; celles des autres mails sont aussi déposées sur
    // le dossier (bail, PV, diagnostics…). Un mail d'un autre bien est laissé de côté, et c'est dit.
    const { telechargerPieceJointe } = await import('../gmail-inbox.js');
    const { deposerDocument } = await import('../deal/deposer-document.js');
    const { piecesFiche } = await import('../deal/fiches-auto.js');
    const dealPremier = Records.findBy('Deal', 'deal_id', dealId);
    const retenus = autres.filter((m) => {
      const g = garderPourLeBien(m, { premier, dealId, deal: dealPremier, dossierExiste: (id) => !!Records.findBy('Deal', 'deal_id', id), aUneFiche: (x) => piecesFiche(x).length > 0 });
      if (g.garde) return true;
      const sujet = m.objet ? `« ${String(m.objet).slice(0, 80)} »` : `du ${String(m.date || '').slice(0, 10)}`;
      const autre = g.dossier ? Records.findBy('Deal', 'deal_id', g.dossier) : null;
      etapes.push(g.raison === 'autre_dossier'
        ? `mail ${sujet} laissé de côté : il appartient au dossier « ${autre?.nom || autre?.titre || g.dossier} »`
        : `mail ${sujet} laissé de côté : il porte une autre fiche et rien n'y nomme ce bien`);
      return false;
    });
    for (const m of [premier, ...retenus]) {
      let deposees = 0;
      for (const p of m.pieces_jointes || []) {
        if (!p?.piece_id) continue;
        let buffer;
        try { buffer = await telechargerPieceJointe(m.compte, m.gmail_message_id, p.piece_id); }
        catch (e) { etapes.push(`pièce ${p.nom} non lue : ${e?.message || e}`); continue; }
        fichiers.push({ nom: p.nom, buffer, mime: p.mime || undefined });
        if (m === premier) continue;
        try { await deposerDocument(dealId, { buffer, filename: p.nom, mimetype: p.mime || undefined }, { user }); deposees += 1; }
        catch (e) { etapes.push(`${p.nom} non déposé : ${e?.message || e}`); }
      }
      if (m !== premier) {
        if (!m.deal_id) Records.update('MailRecu', m.id, { deal_id: dealId });
        etapes.push(`mail de ${m.de || m.de_email} : ${deposees} pièce${deposees > 1 ? 's' : ''} déposée${deposees > 1 ? 's' : ''} sur le dossier`);
      }
    }
  } else {
    const pdfs = chemins.filter((c) => /\.pdf$/i.test(c));
    const fiche = pdfs[0] || chemins[0];
    const { analyserFiche } = await import('../deal/index.js');
    const nomDe = (c) => path.basename(c).replace(/^ak-\d+-/, '');
    const d = await analyserFiche({ buffer: fs.readFileSync(fiche), filename: nomDe(fiche), mimetype: /\.pdf$/i.test(fiche) ? 'application/pdf' : undefined, sourceUrl: `/uploads/${path.basename(fiche)}` }, { user });
    dealId = d.deal_id;
    etapes.push('dossier créé depuis la pièce jointe');
    if (d.agent_fiche?.phrase) etapes.push(d.agent_fiche.phrase);
    const { deposerDocument } = await import('../deal/deposer-document.js');
    for (const c of chemins) {
      fichiers.push({ nom: nomDe(c), buffer: fs.readFileSync(c), mime: /\.pdf$/i.test(c) ? 'application/pdf' : undefined });
      if (c === fiche) continue;
      try { await deposerDocument(dealId, { buffer: fs.readFileSync(c), filename: nomDe(c), mimetype: /\.pdf$/i.test(c) ? 'application/pdf' : undefined, url: `/uploads/${path.basename(c)}` }, { user }); etapes.push(`${nomDe(c)} déposé sur le dossier`); }
      catch (e) { etapes.push(`${nomDe(c)} non déposé : ${e?.message || e}`); }
    }
  }
  // Rattaché à un dossier existant : son Drive et son marché sont déjà là.
  if (repris) {
    const deal = Records.findBy('Deal', 'deal_id', dealId);
    return { ok: true, cree: false, repris: true, deal_id: dealId, titre: deal?.nom || null, agent, etapes };
  }

  // 2 et 3, pour chaque dossier : son Drive, puis son marché.
  const suite = async (idDossier, fichiersDossier, prefixe = '') => {
    const titre = nommer(idDossier);
    const deal = Records.findBy('Deal', 'deal_id', idDossier);

    // 2. Le Drive : le dossier du deal, avec les pièces d'origine dedans.
    let drive = null;
    try {
      const { classerDansDrive } = await import('../google-drive.js');
      const { nomDossierDrive } = await import('../deal/nom-drive.js');
      const r = await classerDansDrive(COMPTE, nomDossierDrive(deal), fichiersDossier, CHEMIN_UPLOADS);
      if (!deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: r.folder_id, drive_folder_url: r.folder_url });
      drive = r.folder_url;
      etapes.push(`${prefixe}Drive : ${r.envoyes.length} fichier${r.envoyes.length > 1 ? 's' : ''} rangé${r.envoyes.length > 1 ? 's' : ''}${r.erreurs.length ? `, ${r.erreurs.length} raté(s)` : ''}`);
    } catch (e) {
      etapes.push(`${prefixe}Drive raté : ${e?.message || e}`);
    }

    // 3. Le marché du bien sur Data-B, rangé dans le lot : la valeur locative
    // de la rue, du quartier et de la ville, et les cessions de fonds autour.
    // K-Data n'est pas au point (29 septembre 2026) : il ne part que si la
    // personne nomme ses outils.
    const adresse = adresseDuDeal(deal);
    let kdata = null;
    if (adresse && Array.isArray(outils) && outils.length) {
      const { lancerAnalyses, ranger } = await import('../kdata.js');
      const r = lancerAnalyses({ adresse, outils, reglages: {} }, user);
      if (r.ok) {
        ranger(r.ids, idDossier);
        kdata = outils;
        fond({ genre: 'kdata', libelle: `K-Data sur ${titre || adresse} : ${outils.join(', ')}`, ids: r.ids, deal_id: idDossier });
        etapes.push(`${prefixe}K-Data lancé : ${outils.join(', ')}`);
      } else etapes.push(`${prefixe}K-Data non lancé : ${r.error}`);
    } else if (adresse) {
      const { lectureDataB } = await import('../data-b-assistant.js');
      // Le loyer se lit chez Equimmox par les outils du Marché, lancés à la création du dossier (3 déc. 2026, Jules :
      // « le maximum sur Equimmox ») ; Data-B ne garde que les cessions de fonds, qu'Equimmox n'a pas.
      for (const [quoi, mot] of [['cessions_fonds', 'cessions de fonds']]) {
        try {
          const r = await lectureDataB({ quoi, deal_id: idDossier }, user);
          etapes.push(prefixe + (r.ok ? `Data-B : ${mot} rangée dans le dossier` : `Data-B, ${mot} non lue : ${r.message}`));
        } catch (e) { etapes.push(`${prefixe}Data-B, ${mot} non lue : ${e?.message || e}`); }
      }
    } else etapes.push(prefixe + "Marché non lu : le dossier n'a pas d'adresse lisible");
    return { titre, drive, kdata };
  };

  if (parFiche) {
    const dossiers = [];
    for (const f of parFiche) {
      const fichiersDossier = fichiers.filter((x) => x.nom === f.piece);
      const r = await suite(f.deal_id, fichiersDossier.length ? fichiersDossier : fichiers, `${f.piece || f.deal_id} · `);
      dossiers.push({ deal_id: f.deal_id, titre: r.titre, drive: r.drive });
    }
    return { ok: true, cree: true, deal_id: dossiers[0].deal_id, titre: dossiers[0].titre, dossiers, agent, etapes };
  }
  const { titre, drive, kdata } = await suite(dealId, fichiers);
  return { ok: true, cree: true, deal_id: dealId, titre, agent, drive, kdata, etapes };
}

/**
 * Les pièces d'un mail reçu, déposées sur un dossier qui existe déjà (les PV
 * d'AG, les avis d'échéance arrivés après la fiche), et sur son Drive. Le
 * mail est lié au dossier.
 */
export async function deposerMail({ mail_id, deal_id, user = null }) {
  const m = Records.get('MailRecu', mail_id);
  if (!m) return { ok: false, error: 'Mail introuvable.' };
  const deal = Records.findBy('Deal', 'deal_id', deal_id);
  if (!deal) return { ok: false, error: 'Dossier introuvable.' };
  // Le même garde-fou que « fais tout » (19 oct. 2026) : pas les pièces d'un autre bien dans ce dossier ni son Drive.
  const { piecesFiche } = await import('../deal/fiches-auto.js');
  const g = garderPourLeBien(m, { dealId: deal_id, deal, dossierExiste: (id) => !!Records.findBy('Deal', 'deal_id', id), aUneFiche: (x) => piecesFiche(x).length > 0 });
  if (!g.garde) {
    const autre = g.dossier ? Records.findBy('Deal', 'deal_id', g.dossier) : null;
    return { ok: false, error: g.raison === 'autre_dossier'
      ? `Ce mail appartient au dossier « ${autre?.nom || autre?.titre || g.dossier} », pas à « ${deal.nom || deal_id} » : rien n'est déposé.`
      : `Ce mail porte une autre fiche et rien n'y nomme « ${deal.nom || deal_id} » : rien n'est déposé. Si c'est bien ce bien, la pièce se dépose depuis la page du dossier.` };
  }
  const { telechargerPieceJointe } = await import('../gmail-inbox.js');
  const { deposerDocument } = await import('../deal/deposer-document.js');
  const { CHEMIN_UPLOADS } = await import('../db.js');
  const deposees = []; const ratees = []; const fichiers = [];
  for (const p of m.pieces_jointes || []) {
    if (!p?.piece_id) continue;
    try {
      const buffer = await telechargerPieceJointe(m.compte, m.gmail_message_id, p.piece_id);
      fichiers.push({ nom: p.nom, buffer, mime: p.mime || undefined });
      const r = await deposerDocument(deal_id, { buffer, filename: p.nom, mimetype: p.mime || undefined }, { user });
      if (r.ok) deposees.push(`${p.nom}${r.type ? ` (${r.type})` : ''}`); else ratees.push(`${p.nom} : ${r.error}`);
    } catch (e) { ratees.push(`${p.nom} : ${e?.message || e}`); }
  }
  let drive = null;
  if (fichiers.length) {
    try {
      const { classerDansDrive } = await import('../google-drive.js');
      const { nomDossierDrive } = await import('../deal/nom-drive.js');
      const r = await classerDansDrive(COMPTE, nomDossierDrive(deal), fichiers, CHEMIN_UPLOADS);
      if (!deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: r.folder_id, drive_folder_url: r.folder_url });
      drive = r.folder_url;
    } catch (e) { ratees.push(`Drive : ${e?.message || e}`); }
  }
  if (!m.deal_id) Records.update('MailRecu', m.id, { deal_id });
  return { ok: true, deal_id, titre: deal.nom || deal.lots?.[0]?.synthese?.titre || deal_id, deposees, ratees, drive };
}
