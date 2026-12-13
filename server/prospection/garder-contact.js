// Garder le contact (13 déc. 2026, Jules : « quand on arrive sur la plateforme, nous les admins hors Paul, on a 5 relances
// par mail à faire pour garder contact avec nos agents ; le mail dessous, on peut le modifier ; on peut passer une relance,
// elle est remplacée par une autre : des fois on a déjà discuté avec l'agent ; un bouton pour écrire le même message que le
// précédent ; on envoie, la suivante arrive ; on fait 5 fois ça, ça prend 30 secondes »).
//
// Les agents : ceux dont la personne est l'analyste référente, sans contact de Klocka depuis 30 jours (appel, mail, relance),
// le plus ancien d'abord ; jamais un agent résidentiel, « ne plus appeler », désinscrit, ni jamais contacté (niveau N, qui
// relève de la Prospection). « Passer » l'écarte 60 jours. Cinq envois par jour : passer n'en compte pas.
// Le mail part de la boîte Gmail de la personne (gratuit), sans IA ; rien ne part sans « Envoyer ». Le texte vient du modèle
// que chacun enregistre le premier jour à partir de quatre propositions (modele-relance.js).

import { Records } from '../db.js';
import * as J from '../emailing/journal.js';
import { destinataireGarde, adresseDeTest, jourParis } from '../emailing/envoi.js';
import { ligneRecherche, signatureDe } from '../emailing/programmes.js';
import { MODELES_PROPOSES, variablesRelance, remplirModele } from './modele-relance.js';
import { SANS_RELANCES, dernierContactDe } from './niveaux.js';
import { prenomEtNom } from '../offres-signature.js';

export const PAR_JOUR = 5;
export const SANS_CONTACT_JOURS = 30;
export const PASSE_JOURS = 60;
const ENTITE = 'GarderContact';
const MODELE = 'ModeleRelanceMail';
const JOUR = 864e5;
const RESIDENTIEL = /r[ée]sidenti/i;

/** Les variables d'un agent pour le modèle : son prénom (sinon celui du nom complet, « Geoffrey DUHAYON »), sa ville, nos
 *  recherches dans sa ville, la signature de l'analyste. */
export function variablesAgent(f, { clients = [], signature = {} } = {}) {
  const prenom = String(f?.prenom || '').trim() || prenomEtNom(f?.nom || '').prenom;
  return variablesRelance({ prenom, ville: f?.ville, recherches: clients.map(ligneRecherche), analyste: signature.analyste, telephone: signature.telephone });
}

/** Le mail d'un agent : son modèle rempli (le premier proposé tant que la personne n'a pas enregistré le sien). */
export function mailGarderContact(f, { clients = [], signature = {}, modele = MODELES_PROPOSES[0] } = {}) {
  return remplirModele(modele, variablesAgent(f, { clients, signature }));
}

/** Le modèle enregistré d'une personne, ou null. */
export function modeleDe(email) {
  const m = Records.list(MODELE).find((x) => x.email === J.norm(email));
  return m ? { objet: m.objet, texte: m.texte } : null;
}

/** « Enregistrer comme modèle » : remplace le précédent. */
export function enregistrerModele(user, { objet, texte }) {
  if (!concerne(user)) throw Object.assign(new Error('Réservé aux analystes.'), { status: 403 });
  const o = String(objet || '').trim(), t = String(texte || '').trim();
  if (!o || !t) throw Object.assign(new Error('Il manque l\'objet ou le texte.'), { status: 400 });
  const email = J.norm(user.email);
  const vu = Records.list(MODELE).find((x) => x.email === email);
  const champs = { email, objet: o, texte: t, le: new Date().toISOString() };
  if (vu) Records.update(MODELE, vu.id, champs); else Records.create(MODELE, champs);
  return { ok: true, modele: { objet: o, texte: t } };
}

/** Pure : le message précédent repris pour un autre agent, la salutation à son prénom. */
export function memeMessage(texte, prenom) {
  const salut = prenom ? `Bonjour ${prenom},` : 'Bonjour,';
  return /^\s*(Bonjour|Hello|Salut)[^\n]*\n/i.test(texte) ? texte.replace(/^\s*(Bonjour|Hello|Salut)[^\n]*\n/i, `${salut}\n`) : `${salut}\n\n${texte}`;
}

export const concerne = (user) => user?.role === 'admin' && !SANS_RELANCES.has(J.norm(user.email));

const jourIso = (t) => new Date(t).toISOString().slice(0, 10);

/** Les agents à relancer pour une personne, dans l'ordre (le contact le plus ancien d'abord). */
export function candidats(email, { maintenant = new Date() } = {}) {
  const moi = J.norm(email);
  const limite = jourIso(maintenant.getTime() - SANS_CONTACT_JOURS * JOUR);
  const finPasse = new Date(maintenant.getTime() - PASSE_JOURS * JOUR).toISOString();
  const passes = new Set(Records.list(ENTITE).filter((x) => x.par === moi && x.action === 'passe' && x.le >= finPasse).map((x) => x.agent_id));
  const out = [];
  for (const f of Records.list('AgentImmo')) {
    if (f.essai || f.statut === 'archive' || f.ne_plus_appeler || J.norm(f.referent) !== moi || passes.has(f.id)) continue;
    const mail = J.norm((f.emails || [])[0] || f.email);
    if (!J.emailValide(mail) || !J.peutEcrire(mail, { nature: 'prospection' }).ok) continue;
    if (RESIDENTIEL.test(`${f.remarques || ''} ${f.specialite || ''} ${f.resume_dernier_appel || ''}`)) continue;
    const contact = dernierContactDe(f);
    if (!contact || contact > limite) continue;
    out.push({ f, mail, contact });
  }
  return out.sort((a, b) => a.contact.localeCompare(b.contact) || String(a.f.nom || '').localeCompare(String(b.f.nom || '')));
}

const envoisDuJour = (moi, jour) => Records.list(ENTITE).filter((x) => x.par === moi && x.action === 'envoye' && jourParis(new Date(x.le)) === jour);

/** Ce que l'écran montre : les relances qui restent aujourd'hui, chacune avec son mail, et le dernier message envoyé. */
export async function mesRelancesMail(user, { maintenant = new Date() } = {}) {
  if (!concerne(user)) return { ok: true, concerne: false };
  const moi = J.norm(user.email);
  const faits = envoisDuJour(moi, jourParis(maintenant)).length;
  const reste = Math.max(0, PAR_JOUR - faits);
  const { clientsDeLaZone } = await import('./mode-appel.js');
  const demandes = Records.list('DemandeClient').filter((d) => d.active && d.visible !== false && !d.test);
  const signature = signatureDe(moi);
  const modele = modeleDe(moi);
  const relances = candidats(moi, { maintenant }).slice(0, reste).map(({ f, mail, contact }) => {
    const clients = f.ville ? clientsDeLaZone(demandes, f.ville, { limite: 20 }).filter((c) => !c.ailleurs) : [];
    return {
      id: f.id, nom: f.nom || [f.prenom, f.nom_famille].filter(Boolean).join(' ') || mail, prenom: f.prenom || prenomEtNom(f.nom || '').prenom,
      agence: String(f.agence || '').replace(/\s*\([^)]*\)\s*$/, '') || null, ville: f.ville || null, photo: f.photo || null,
      email: mail, dernier_contact: contact, vars: variablesAgent(f, { clients, signature }),
      ...mailGarderContact(f, { clients, signature, modele: modele || MODELES_PROPOSES[0] }),
    };
  });
  const precedent = Records.list(ENTITE).filter((x) => x.par === moi && x.action === 'envoye' && x.texte).sort((a, b) => String(b.le).localeCompare(String(a.le)))[0];
  return { ok: true, concerne: true, par_jour: PAR_JOUR, faits, reste, relances, modele, propositions: MODELES_PROPOSES, precedent: precedent ? { objet: precedent.objet, texte: precedent.texte } : null };
}

/** Envoie la relance par la boîte Gmail de la personne, puis la note sur la fiche de l'agent. */
export async function envoyerRelanceMail(user, { agent_id, objet, texte }, { envoyer = null, maintenant = new Date() } = {}) {
  if (!concerne(user)) throw Object.assign(new Error('Réservé aux analystes.'), { status: 403 });
  const moi = J.norm(user.email);
  const f = Records.get('AgentImmo', agent_id);
  if (!f) throw Object.assign(new Error('Agent introuvable.'), { status: 404 });
  const mail = J.norm((f.emails || [])[0] || f.email);
  const o = String(objet || '').trim(), t = String(texte || '').trim();
  if (!o || !t) throw Object.assign(new Error('Il manque l\'objet ou le texte.'), { status: 400 });
  if (!J.peutEcrire(mail, { nature: 'prospection' }).ok) throw Object.assign(new Error('Cet agent ne veut plus recevoir de mails.'), { status: 400 });
  // Hors de Render, le mail ne part jamais chez l'agent : il revient à la personne, l'objet préfixé (envoi.js).
  const garde = destinataireGarde(mail, adresseDeTest(moi));
  let r = { success: true, simule: true };
  if (garde) {
    const sendEmail = envoyer || (await import('../email.js')).sendEmail;
    r = await sendEmail({ from: moi, owner: moi, to: garde.a, subject: `${garde.objetPrefixe}${o}`, body: t, intention: 'garder_contact' });
    if (!r?.success) throw Object.assign(new Error(r?.error || 'Gmail a refusé l\'envoi. Votre boîte est-elle reliée ?'), { status: 400 });
  }
  const le = maintenant.toISOString();
  Records.create(ENTITE, { par: moi, agent_id: f.id, action: 'envoye', objet: o, texte: t, le });
  const { majAgent, journal } = await import('./carnet.js');
  majAgent(f.id, { dernier_mail_le: le });
  journal(f.id, { type: 'mail', texte: `Mail « ${o} » (garder le contact).`, par: moi, le });
  return { ok: true };
}

/** « Passer » : déjà en contact par ailleurs ; l'agent sort de la liste pour 60 jours, un autre prend sa place. */
export function passerRelanceMail(user, { agent_id }, { maintenant = new Date() } = {}) {
  if (!concerne(user)) throw Object.assign(new Error('Réservé aux analystes.'), { status: 403 });
  if (!Records.get('AgentImmo', agent_id)) throw Object.assign(new Error('Agent introuvable.'), { status: 404 });
  Records.create(ENTITE, { par: J.norm(user.email), agent_id, action: 'passe', le: maintenant.toISOString() });
  return { ok: true };
}
