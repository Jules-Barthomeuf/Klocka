// Les programmes d'emailing (11 déc. 2026, spec de Jules). Un seul moteur, chaque programme est une carte à cinq
// réglages : à qui, quoi, à quel rythme, qui envoie, quand ça s'arrête. Deux audiences : les agents du carnet (texte
// brut de cinq lignes, parti de la boîte Gmail de l'analyste qui suit l'agent) et les leads d'un webinaire (modèle
// Klocka par Resend, au nom de Paul).
//
// Chaque jour, à l'ouverture de « À envoyer », les mails dus sont préparés dans la file du moteur (mail_file) à l'état
// « à valider » : rien ne part sans « Envoyer ». Une fois validés, le moteur les fait partir un par boîte et par minute,
// de 9 h à 18 h en semaine, sous le plafond de la boîte. Une réponse arrête le programme pour ce contact et met
// « le rappeler sous 24 h » dans les relances de son analyste. Le contenu se fait sans IA : les recherches clients
// croisées avec la ville de l'agent, sinon nos critères généraux.

import db, { Records } from '../db.js';
import { remplir } from '../../src/lib/email-design.js';
import * as J from './journal.js';
import { jourParis } from './envoi.js';
import { montant } from '../montants.js';

export const PROGRAMME = 'EmailingProgramme';
export const ARRET = 'EmailingArret';
export const SIGNATURE = 'EmailingSignature';
const JOUR = 86400000;
const PARTIS = ['envoye', 'redirige', 'simule'];
const RESIDENTIEL = /r[ée]sidenti/i;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const CRITERES_GENERAUX = ['Murs commerciaux loués, budget jusqu\'à 3 M€, rendement dès 5 %'];
export const PAUL = 'paul.dz@klocka.immo';
const CALENDLY = 'https://calendly.com/paul-dezulueta-klocka/definition-de-la-strategie-45';

const SIGNE = '\n\nBien à vous,\n{{analyste}}, Klocka\n{{telephone}}';

/** Les programmes de départ. Le texte reste modifiable dans la carte. */
export const MODELES = {
  reactivation: {
    nom: 'Réactivation', audience: 'agents', regle: 'reactivation', ponctuel: true, inactif_jours: 60, plafond_jour: 40,
    objet: 'Recherche de murs commerciaux {{a_ville}}',
    texte: `Bonjour {{prenom}},\n\nNous avions échangé en {{mois_echange}}. Je reviens vers vous car nous avons en ce moment {{n_investisseurs}} en recherche active {{a_ville}} :\n{{recherches}}\n\nAvez-vous un bien loué de ce type en portefeuille, ou qui arrive bientôt ?${SIGNE}`,
  },
  recherches: {
    nom: 'Recherches clients', audience: 'agents', regle: 'recherches', ponctuel: false, rythme: { B: 14, C: 30 }, plafond_jour: 40,
    objet: 'Nos clients cherchent {{a_ville}}',
    texte: `Bonjour {{prenom}},\n\nNous avons en ce moment {{n_investisseurs}} en recherche active {{a_ville}} :\n{{recherches}}\n\nAvez-vous un bien loué de ce type en portefeuille, ou qui arrive bientôt ?${SIGNE}`,
  },
  webinaire: {
    nom: 'Webinaire', audience: 'webinaire', regle: 'webinaire', rythme_jours: 14, expediteur: PAUL, expediteur_nom: 'Paul de Klocka', repondre_a: PAUL,
    messages: [
      {
        presents: { objet: 'Votre simulateur, comme promis', texte: `Bonjour {{prenom}},\n\nMerci d'avoir suivi le webinaire. Comme promis, voici votre simulateur : entrez un bien, il vous donne sa rentabilité réelle, frais et fiscalité compris.\n\n[[Ouvrir mon simulateur|{{lien_simulateur}}]]\n\nSi vous avez un projet en tête, réservons 20 minutes pour en parler.\n\n[[Réserver un appel|${CALENDLY}]]` },
        absents: { objet: 'Le replay du webinaire', texte: `Bonjour {{prenom}},\n\nVous n'avez pas pu être là : voici le replay du webinaire, à regarder quand vous voulez.\n\n[[Voir le replay|{{lien_replay}}]]\n\nEt votre simulateur, pour tester un bien de votre côté.\n\n[[Ouvrir mon simulateur|{{lien_simulateur}}]]` },
      },
      { objet: 'Un exemple de dossier, chiffres à l\'appui', texte: `Bonjour {{prenom}},\n\nUn exemple récent : des murs de commerce loués à une enseigne nationale, achetés [prix] pour un loyer de [loyer] par an, soit [rendement] % net. Voici comment nous l'avons trouvé et financé.\n\n[[En parler avec Paul|${CALENDLY}]]` },
      { objet: 'Votre projet en 20 minutes', texte: `Bonjour {{prenom}},\n\nSi vous pensez à investir dans des murs commerciaux, le plus simple est d'en parler : 20 minutes pour définir votre stratégie, sans engagement.\n\n[[Réserver un appel|${CALENDLY}]]` },
    ],
  },
};

// --- Les programmes -------------------------------------------------------------------------

export function assurerProgrammes() {
  const tous = Records.list(PROGRAMME);
  for (const regle of ['reactivation', 'recherches']) {
    if (!tous.some((p) => p.regle === regle)) Records.create(PROGRAMME, { ...MODELES[regle], statut: 'active', cree_le: new Date().toISOString() });
  }
  return Records.list(PROGRAMME);
}

export function creerWebinaire(webinaireId) {
  const w = Records.get('EmailingWebinaire', webinaireId);
  if (!w) return { ok: false, error: 'Webinaire introuvable.' };
  const deja = Records.list(PROGRAMME).find((p) => p.webinaire_id === w.id);
  if (deja) return { ok: true, programme: deja };
  return { ok: true, programme: Records.create(PROGRAMME, { ...MODELES.webinaire, nom: `Webinaire : ${w.nom}`, webinaire_id: w.id, statut: 'active', cree_le: new Date().toISOString() }) };
}

const CHAMPS = ['nom', 'objet', 'texte', 'messages', 'plafond_jour', 'inactif_jours', 'rythme', 'rythme_jours', 'statut', 'expediteur', 'expediteur_nom', 'repondre_a'];
export function modifier(id, patch = {}) {
  const p = Records.get(PROGRAMME, id);
  if (!p) return null;
  const champs = Object.fromEntries(Object.entries(patch).filter(([k]) => CHAMPS.includes(k)));
  if (champs.plafond_jour != null) champs.plafond_jour = Math.max(1, Math.min(100, Number(champs.plafond_jour) || 40));
  if (champs.statut && !['active', 'pause'].includes(champs.statut)) delete champs.statut;
  return { ok: true, programme: Records.update(PROGRAMME, id, champs) };
}

// --- Les signatures --------------------------------------------------------------------------

export const signatures = () => Records.list(SIGNATURE);
export function poserSignature(email, { telephone = '', nom = '' } = {}) {
  const e = J.norm(email);
  const s = Records.list(SIGNATURE).find((x) => x.email === e);
  const champs = { telephone: String(telephone || '').trim(), nom: String(nom || '').trim() };
  return { ok: true, signature: s ? Records.update(SIGNATURE, s.id, champs) : Records.create(SIGNATURE, { email: e, ...champs }) };
}
export function signatureDe(email) {
  const e = J.norm(email);
  const s = Records.list(SIGNATURE).find((x) => x.email === e) || {};
  const u = Records.list('User').find((x) => J.norm(x.email) === e);
  const nom = s.nom || u?.full_name || e.split('@')[0].split('.')[0].replace(/^./, (c) => c.toUpperCase());
  return { analyste: nom, telephone: s.telephone || '' };
}

// --- Le contenu -----------------------------------------------------------------------------

/** Pure : la ligne d'une recherche, « Murs de boulangerie, budget jusqu'à 900 k€, rendement visé 6 % ». */
export function ligneRecherche(c) {
  const budget = c.budget_max || c.budget;
  return [c.quoi || 'Murs commerciaux', budget ? `budget jusqu'à ${montant(budget)}` : null, c.rendement_min ? `rendement visé ${String(c.rendement_min).replace('.', ',')} %` : null].filter(Boolean).join(', ');
}

/** Pure : les variables d'un agent. `clients` : les recherches de sa zone (clientsDeLaZone). */
export function varsAgent(f, clients = [], { signature = {}, dernierEchange = null } = {}) {
  const ville = String(f?.ville || '').trim();
  const lignes = clients.length ? clients.slice(0, 3).map(ligneRecherche) : CRITERES_GENERAUX;
  const n = clients.length;
  const d = dernierEchange ? new Date(`${dernierEchange}T12:00:00Z`) : null;
  const mois = d ? `${MOIS[d.getUTCMonth()]}${d.getUTCFullYear() !== new Date().getUTCFullYear() ? ` ${d.getUTCFullYear()}` : ''}` : '';
  return {
    prenom: String(f?.prenom || '').trim(), ville: ville || 'votre secteur', a_ville: ville ? `à ${ville}` : 'dans votre secteur',
    agence: String(f?.agence || '').replace(/\s*\([^)]*\)\s*$/, '').trim() || 'votre agence',
    n_investisseurs: n === 0 ? 'des investisseurs' : n === 1 ? 'un investisseur' : `${n} investisseurs`,
    recherches: lignes.map((l) => `- ${l}`).join('\n'), mois_echange: mois,
    analyste: signature.analyste || 'L\'équipe', telephone: signature.telephone || '',
  };
}

/** Pure : le mail rendu. Une phrase dont la variable manque (« Nous avions échangé en . ») disparaît. */
export function rendre({ objet, texte }, vars) {
  const t = remplir(texte, vars)
    .replace(/[^.!?\n]*échangé en\.\s*/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { objet: remplir(objet, vars).replace(/\s+/g, ' ').trim(), texte: t };
}

// --- Qui est dû --------------------------------------------------------------------------------

/** Pure : un passage entre crochets reste à compléter ([prix]) ; les boutons [[texte|lien]] n'en sont pas. */
export const aCompleter = (t) => /(^|[^[])\[[^[\]|]+\](?!\])/.test(String(t || ''));
const messageIncomplet = (m) => !m || [m, m.presents, m.absents].filter((x) => x && x.texte != null).some((x) => aCompleter(`${x.objet}\n${x.texte}`));

const lignesDu = (id) => db.prepare('SELECT * FROM mail_file WHERE automatisation_id = ? ORDER BY cree_le').all(id);
const enAttente = (email) => !!db.prepare(`SELECT 1 FROM mail_file WHERE email = ? AND etat IN ('a_valider', 'a_partir') LIMIT 1`).get(J.norm(email));
const arrete = (pid, email) => Records.list(ARRET).some((a) => a.programme_id === pid && a.email === J.norm(email));

export function arreter(pid, email, raison, le = new Date().toISOString()) {
  if (arrete(pid, email)) return;
  Records.create(ARRET, { programme_id: pid, email: J.norm(email), raison, le });
}

async function contexteAgents(quand) {
  const N = await import('../prospection/niveaux.js');
  const { clientsDeLaZone } = await import('../prospection/mode-appel.js');
  const { EQUIPE } = await import('../prospection/equipe.js');
  const demandes = Records.list('DemandeClient').filter((d) => d.active && d.visible !== false && !d.test);
  const memo = new Map();
  const clients = (ville) => {
    const v = String(ville || '').trim();
    if (!v) return [];
    if (!memo.has(v)) memo.set(v, clientsDeLaZone(demandes, v, { limite: 20 }).filter((c) => !c.ailleurs));
    return memo.get(v);
  };
  const equipe = new Set(EQUIPE.map((m) => m.email).filter((e) => !N.SANS_RELANCES.has(e)));
  const reac = Records.list(PROGRAMME).find((p) => p.regle === 'reactivation' && p.statut === 'active');
  return { N, clients, equipe, niveaux: N.niveauxDesAgents({ maintenantD: quand }), jour: jourParis(quand), reactivation: reac ? reac.inactif_jours || 60 : null };
}

/** Les agents qu'un programme toucherait aujourd'hui, dans l'ordre (le plus de recherches d'abord). */
export async function candidatsAgents(p, { quand = new Date(), ctx = null, apercu = false } = {}) {
  const c = ctx || (await contexteAgents(quand));
  const { N } = c;
  const lignes = lignesDu(p.id);
  const parEmail = new Map();
  for (const l of lignes) { if (!parEmail.has(l.email)) parEmail.set(l.email, []); parEmail.get(l.email).push(l); }
  const stops = new Set(Records.list(ARRET).filter((a) => a.programme_id === p.id).map((a) => a.email));
  const out = [];
  for (const f of Records.list('AgentImmo')) {
    if (f.essai || f.statut === 'archive' || f.ne_plus_appeler) continue;
    const email = J.norm((f.emails || [])[0] || f.email);
    if (!J.emailValide(email)) continue;
    const referent = J.norm(f.referent);
    if (!c.equipe.has(referent)) continue;
    if (RESIDENTIEL.test(`${f.remarques || ''} ${f.specialite || ''} ${f.resume_dernier_appel || ''}`)) continue;
    if (stops.has(email) || !J.peutEcrire(email, { nature: 'prospection' }).ok || (!apercu && enAttente(email))) continue;
    const niveau = c.niveaux.get(f.id)?.niveau || null;
    if (!niveau || niveau === 'N') continue;
    // En aperçu, ceux déjà préparés aujourd'hui comptent : on voit le mail qu'ils vont recevoir.
    const siennes = (parEmail.get(email) || []).filter((l) => !(apercu && l.etat === 'a_valider'));
    // Une réponse ou une fiche après notre premier mail arrête le programme pour lui.
    const premier = siennes.find((l) => PARTIS.includes(l.etat));
    if (premier) {
      const depuis = jourParis(new Date(premier.envoye_le));
      if ((N.derniereReponseDe(f) || '') >= depuis || J.evenementDepuis(email, 'reponse', premier.envoye_le)) { arreter(p.id, email, 'reponse'); continue; }
      if ((N.derniereFicheDe(f) || '') >= depuis) { arreter(p.id, email, 'fiche'); continue; }
    }
    const contact = N.dernierContactDe(f);
    if (p.regle === 'reactivation') {
      if (siennes.length) continue;
      if (!contact || contact > jourParis(new Date(quand.getTime() - (p.inactif_jours || 60) * JOUR))) continue;
    } else if (p.regle === 'recherches') {
      // Les règles B et C des relances (niveaux.js) : le mail des recherches est dû ; A n'en reçoit pas, il est appelé.
      // Un agent endormi attend la réactivation, s'il y en a une en marche.
      if (c.reactivation && (!contact || contact <= jourParis(new Date(quand.getTime() - c.reactivation * JOUR)))) continue;
      const jours = (p.rythme || {})[niveau];
      const du = c.niveaux.get(f.id)?.mail;
      if (!jours || !du || du.motif === 'mail_a') continue;
      const limite = jourParis(new Date(quand.getTime() - jours * JOUR));
      const parti = J.dernierEnvoiA(email)?.envoye_le;
      const dernier = [...siennes.map((l) => l.cree_le), parti].filter(Boolean).map((d) => jourParis(new Date(d))).sort().pop();
      if (dernier && dernier > limite) continue;
    } else continue;
    const clients = c.clients(f.ville);
    out.push({ f, email, referent, niveau, contact, clients });
  }
  return out.sort((a, b) => b.clients.length - a.clients.length || String(b.contact || '').localeCompare(String(a.contact || '')));
}

/** Les leads d'un webinaire dus aujourd'hui, avec le numéro du mail qui leur revient. */
export function candidatsWebinaire(p, { quand = new Date(), apercu = false } = {}) {
  const w = Records.get('EmailingWebinaire', p.webinaire_id);
  if (!w?.date || !w.liste_id) return [];
  const lignes = lignesDu(p.id);
  const stops = new Set(Records.list(ARRET).filter((a) => a.programme_id === p.id).map((a) => a.email));
  const out = [];
  for (const c of Records.list('EmailingContact')) {
    if (!(c.listes || []).includes(w.liste_id) || c.statut !== 'abonne' || c.call_pris_le) continue;
    if (stops.has(c.email) || !J.peutEcrire(c.email, { nature: 'diffusion' }).ok || (!apercu && enAttente(c.email))) continue;
    const i = lignes.filter((l) => l.email === c.email && !(apercu && l.etat === 'a_valider')).length;
    if (i >= (p.messages || []).length || messageIncomplet(p.messages[i])) continue;
    const du = Date.parse(w.date) + JOUR + i * (p.rythme_jours || 14) * JOUR;
    if (quand.getTime() < du) continue;
    const present = db.prepare(`SELECT 1 FROM mail_evenement WHERE email = ? AND type = 'webinaire_present' AND charge LIKE ? LIMIT 1`).get(c.email, `%${w.id}%`);
    out.push({ c, i, present: !!present, w });
  }
  return out;
}

// --- La préparation du jour ------------------------------------------------------------------

/** Ce qu'un expéditeur a déjà reçu à envoyer aujourd'hui, tous programmes agents confondus. */
function dejaPrepareAujourdhui(pids, boite, jour) {
  if (!pids.length) return 0;
  return db.prepare(`SELECT COUNT(*) n FROM mail_file WHERE automatisation_id IN (${pids.map(() => '?').join(',')}) AND boite = ? AND substr(cree_le, 1, 10) = ?`).get(...pids, boite, jour).n;
}

async function mailAgent(p, x) {
  const contact = J.contactPour(x.email, { prenom: x.f.prenom || '', nom: x.f.nom_famille || '', entreprise: String(x.f.agence || '').replace(/\s*\([^)]*\)\s*$/, ''), ville: x.f.ville || '', type: 'partenaire', source: `programme:${p.regle}`, suivi_par: x.referent });
  const vars = varsAgent(x.f, x.clients, { signature: signatureDe(x.referent), dernierEchange: x.contact });
  const m = rendre({ objet: p.objet, texte: p.texte }, vars);
  const { lienDesinscription } = await import('./campagnes.js');
  const pied = contact?.jeton ? `\n\nSi vous préférez ne plus recevoir ces messages : ${lienDesinscription(contact, `programme:${p.id}`)}` : '';
  return { contact, objet: m.objet, texte: `${m.texte}${pied}`, html: null };
}

async function mailWebinaire(p, x) {
  const { rendrePour } = await import('./campagnes.js');
  const { designDepuisTexte } = await import('./moteur.js');
  const msg = p.messages[x.i];
  const variante = msg.presents ? (x.present ? msg.presents : msg.absents) : msg;
  const contact = { ...x.c, champs: { ...(x.c.champs || {}), lien_replay: x.w.replay || '' } };
  const r = rendrePour({ id: `prog-${p.id}`, objet: variante.objet, apercu: '', design: designDepuisTexte(remplir(variante.texte, { lien_replay: x.w.replay || '' })) }, contact);
  return { contact: x.c, objet: r.objet, texte: r.texte, html: r.html };
}

/** Prépare les mails dus du jour, à valider. Idempotent : une clé par contact et par jour. */
export async function preparer({ quand = new Date() } = {}) {
  const jour = jourParis(quand);
  let n = 0;
  const programmes = assurerProgrammes().filter((p) => p.statut === 'active');
  const agents = programmes.filter((p) => p.audience === 'agents');
  const ctx = agents.length ? await contexteAgents(quand) : null;
  // La réactivation d'abord : un agent dû aux deux reçoit la réactivation, l'autre attendra.
  for (const p of [...agents.filter((x) => x.regle === 'reactivation'), ...agents.filter((x) => x.regle !== 'reactivation'), ...programmes.filter((x) => x.audience === 'webinaire')]) {
    if (p.audience === 'agents') {
      if (aCompleter(`${p.objet}\n${p.texte}`)) continue;
      for (const x of await candidatsAgents(p, { quand, ctx })) {
        if (enAttente(x.email)) continue;
        const pris = dejaPrepareAujourdhui(agents.map((y) => y.id), x.referent, quand.toISOString().slice(0, 10));
        if (pris >= (p.plafond_jour || 40)) continue;
        const m = await mailAgent(p, x);
        if (J.enFile({ cle: `prog:${p.id}:${x.email}:${jour}`, automatisation_id: p.id, contact_id: m.contact?.id || null, email: x.email, canal: 'gmail', boite: x.referent, objet: m.objet, texte: m.texte, etat: 'a_valider', prevu_le: quand.toISOString(), cree_le: quand.toISOString() })) n += 1;
      }
    } else {
      for (const x of candidatsWebinaire(p, { quand })) {
        const m = await mailWebinaire(p, x);
        if (J.enFile({ cle: `prog:${p.id}:${x.c.email}:${x.i}`, automatisation_id: p.id, contact_id: x.c.id, email: x.c.email, canal: 'resend', boite: null, objet: m.objet, texte: m.texte, html: m.html, etat: 'a_valider', prevu_le: quand.toISOString(), cree_le: quand.toISOString() })) n += 1;
      }
    }
  }
  return n;
}

// --- Les écrans --------------------------------------------------------------------------------

const nomContact = (l) => {
  const c = l.contact_id ? Records.get('EmailingContact', l.contact_id) : null;
  return [c?.prenom, c?.nom].filter(Boolean).join(' ') || c?.entreprise || l.email;
};

/** « À envoyer » : les lots à valider, par programme ; ce qui vient d'ailleurs à part. */
export async function aEnvoyer({ quand = new Date() } = {}) {
  await preparer({ quand });
  const ORDRE = { reactivation: 0, recherches: 1, webinaire: 2 };
  const programmes = Records.list(PROGRAMME).sort((a, b) => (ORDRE[a.regle] ?? 3) - (ORDRE[b.regle] ?? 3) || String(a.cree_le).localeCompare(String(b.cree_le)));
  const ids = new Set(programmes.map((p) => p.id));
  const lignes = J.aValider(2000).map((l) => ({ id: l.id, email: l.email, nom: nomContact(l), objet: l.objet, texte: l.texte, html: l.html, boite: l.boite, canal: l.canal, cree_le: l.cree_le, programme_id: ids.has(l.automatisation_id) ? l.automatisation_id : null }));
  const lots = programmes.map((p) => ({ programme: resume(p), lignes: lignes.filter((l) => l.programme_id === p.id) })).filter((x) => x.lignes.length);
  return { ok: true, lots, autres: lignes.filter((l) => !l.programme_id) };
}

function resume(p) {
  return { id: p.id, nom: p.nom, audience: p.audience, regle: p.regle, statut: p.statut, ponctuel: !!p.ponctuel, plafond_jour: p.plafond_jour || null, inactif_jours: p.inactif_jours || null, rythme: p.rythme || null, rythme_jours: p.rythme_jours || null, expediteur: p.expediteur || null, expediteur_nom: p.expediteur_nom || null, webinaire_id: p.webinaire_id || null, objet: p.objet || '', texte: p.texte || '', messages: p.messages || null,
    a_completer: p.audience === 'agents' ? (aCompleter(`${p.objet}\n${p.texte}`) ? [1] : []) : (p.messages || []).map((m, i) => (messageIncomplet(m) ? i + 1 : null)).filter(Boolean) };
}

/** Pure à la base près : ce qu'un programme a donné. Agents : fiches reçues sous 30 jours. Webinaire : calls pris. */
export async function statistiques(p) {
  const lignes = lignesDu(p.id);
  const partis = lignes.filter((l) => PARTIS.includes(l.etat));
  const emails = [...new Set(partis.map((l) => l.email))];
  const arrets = Records.list(ARRET).filter((a) => a.programme_id === p.id);
  const repondu = new Set([...partis.filter((l) => l.repondu_le).map((l) => l.email), ...arrets.filter((a) => a.raison === 'reponse').map((a) => a.email)]);
  let resultat = 0;
  if (p.audience === 'agents') {
    const N = await import('../prospection/niveaux.js');
    const { agentParEmail } = await import('../prospection/carnet.js');
    for (const e of emails) {
      const f = agentParEmail(e);
      const d = partis.find((l) => l.email === e)?.envoye_le;
      const fiche = f ? N.derniereFicheDe(f) : null;
      if (fiche && d && fiche >= d.slice(0, 10) && Date.parse(`${fiche}T12:00:00Z`) - Date.parse(d) <= 30 * JOUR) resultat += 1;
    }
  } else {
    for (const e of emails) {
      const c = J.contactParEmail(e);
      const d = partis.find((l) => l.email === e)?.envoye_le;
      if (c?.call_pris_le && d && c.call_pris_le >= d) resultat += 1;
    }
  }
  return { envoyes: partis.length, contacts: emails.length, reponses: repondu.size, resultat, a_envoyer: lignes.filter((l) => l.etat === 'a_valider').length, en_route: lignes.filter((l) => l.etat === 'a_partir').length, arretes: arrets.length };
}

/** Les signaux chauds d'un webinaire : un clic dans nos mails, sans call pris. Pour Paul. */
export function chauds(p) {
  const lignes = lignesDu(p.id).filter((l) => PARTIS.includes(l.etat));
  const vus = new Map();
  for (const l of lignes) {
    if (vus.has(l.email)) continue;
    const c = J.contactParEmail(l.email);
    if (c?.call_pris_le) continue;
    const clic = db.prepare(`SELECT le FROM mail_evenement WHERE email = ? AND type = 'clique' AND le >= ? ORDER BY le DESC LIMIT 1`).get(l.email, l.envoye_le);
    if (clic || l.clique_le) vus.set(l.email, { email: l.email, nom: [c?.prenom, c?.nom].filter(Boolean).join(' ') || l.email, le: clic?.le || l.clique_le });
  }
  return [...vus.values()].sort((a, b) => String(b.le).localeCompare(String(a.le)));
}

export async function liste() {
  const programmes = assurerProgrammes();
  const webinaires = Records.list('EmailingWebinaire').map((w) => ({ id: w.id, nom: w.nom, date: w.date, programme: programmes.some((p) => p.webinaire_id === w.id) }));
  const out = [];
  const ORDRE = { reactivation: 0, recherches: 1, webinaire: 2 };
  for (const p of programmes.sort((a, b) => (ORDRE[a.regle] ?? 3) - (ORDRE[b.regle] ?? 3) || String(a.cree_le).localeCompare(String(b.cree_le)))) {
    out.push({ ...resume(p), stats: await statistiques(p), chauds: p.audience === 'webinaire' ? chauds(p) : [] });
  }
  const { EQUIPE } = await import('../prospection/equipe.js');
  const sig = signatures();
  const equipe = EQUIPE.map((m) => ({ email: m.email, prenom: m.prenom, ...signatureDe(m.email), telephone: sig.find((x) => x.email === m.email)?.telephone || '' }));
  return { ok: true, programmes: out, webinaires, equipe };
}

/** Trois aperçus réels d'un programme, avec le texte en cours d'édition. */
export async function apercus(id, { objet = null, texte = null, messages = null } = {}, { quand = new Date() } = {}) {
  const p = Records.get(PROGRAMME, id);
  if (!p) return null;
  const q = { ...p, ...(objet != null ? { objet } : {}), ...(texte != null ? { texte } : {}), ...(messages ? { messages } : {}) };
  if (p.audience === 'agents') {
    const cands = (await candidatsAgents(q, { quand, apercu: true })).slice(0, 3);
    return { ok: true, total: null, apercus: cands.map((x) => ({ a: x.email, nom: [x.f.prenom, x.f.nom_famille].filter(Boolean).join(' ') || String(x.f.agence || '').replace(/\s*\([^)]*\)\s*$/, '') || x.email, de: x.referent, ...rendre({ objet: q.objet, texte: q.texte }, varsAgent(x.f, x.clients, { signature: signatureDe(x.referent), dernierEchange: x.contact })) })) };
  }
  const cands = candidatsWebinaire(q, { quand, apercu: true }).slice(0, 3);
  const out = [];
  for (const x of cands) { const m = await mailWebinaire(q, x); out.push({ a: x.c.email, nom: [x.c.prenom, x.c.nom].filter(Boolean).join(' ') || x.c.email, de: q.expediteur_nom, objet: m.objet, texte: m.texte, html: m.html }); }
  return { ok: true, apercus: out };
}

/** Combien un programme toucherait aujourd'hui (avant plafond). */
export async function audience(id, { quand = new Date() } = {}) {
  const p = Records.get(PROGRAMME, id);
  if (!p) return null;
  return { ok: true, n: p.audience === 'agents' ? (await candidatsAgents(p, { quand })).length : candidatsWebinaire(p, { quand }).length };
}

// --- Les réponses --------------------------------------------------------------------------------

/**
 * Un contact a répondu (lu par la veille des boîtes, ou « A répondu » à la main) : chaque programme s'arrête pour lui,
 * et un agent passe en « le rappeler sous 24 h » dans les relances de son analyste.
 */
export async function apresReponse(email, { le = new Date().toISOString(), main = false, par = null } = {}) {
  const e = J.norm(email);
  if (!J.emailValide(e)) return { ok: false, error: 'Adresse invalide.' };
  const touches = db.prepare(`SELECT DISTINCT automatisation_id FROM mail_file WHERE email = ? AND automatisation_id IS NOT NULL`).all(e).map((r) => r.automatisation_id);
  const ids = new Set(Records.list(PROGRAMME).map((p) => p.id));
  for (const pid of touches) if (ids.has(pid)) arreter(pid, e, 'reponse', le);
  db.prepare(`UPDATE mail_file SET etat = 'annule', erreur = 'a répondu' WHERE email = ? AND etat IN ('a_valider', 'a_partir') AND automatisation_id IN (${[...ids].map(() => '?').join(',') || "''"})`).run(e, ...ids);
  const dernier = J.dernierEnvoiA(e);
  if (main) {
    if (dernier && !dernier.repondu_le) J.majFile(dernier.id, { repondu_le: le });
    J.emettre('reponse', { email: e, contact_id: J.contactParEmail(e)?.id || null, source: 'a_repondu', charge: { main: true, par }, le, cle: `reponse-main:${e}:${le.slice(0, 10)}` });
  }
  const { agentParEmail, majAgent, journal } = await import('../prospection/carnet.js');
  const f = agentParEmail(e);
  if (f && (!f.derniere_reponse_le || f.derniere_reponse_le < le)) {
    majAgent(f.id, { derniere_reponse_le: le });
    journal(f.id, { type: 'reponse', texte: `A répondu à notre mail${dernier?.objet ? ` « ${dernier.objet} »` : ''}.`, par, le });
  }
  return { ok: true, agent: f ? f.id : null };
}

/** Un mail d'un programme est parti vers un agent : il entre dans son journal, comme un mail écrit à la main. */
export async function journaliserEnvoi(l, quand = new Date()) {
  if (!l?.automatisation_id || !Records.get(PROGRAMME, l.automatisation_id)) return;
  const { agentParEmail, majAgent, journal } = await import('../prospection/carnet.js');
  const f = agentParEmail(l.email);
  if (!f) return;
  const le = quand.toISOString();
  majAgent(f.id, { dernier_mail_le: le });
  journal(f.id, { type: 'mail', texte: `Mail « ${l.objet} » (programme).`, par: l.boite || null, le });
}
