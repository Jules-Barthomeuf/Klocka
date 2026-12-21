// La boîte des fiches promises (19 déc. 2026, Jules : « ce tableau-là, avec des cartes pleines, dans Fiche promise des
// Relances, à la place de ce qu'on a ; à gauche comme une boîte mail, le contexte ; à droite le mail ; et on doit pouvoir
// envoyer directement »). Les agents qui ont promis une fiche, cité un bien, ou dit en avoir peut-être (fiches-promises.js,
// `avecPeutEtre`), sans fiche reçue depuis, appelés il y a au moins sept jours par un membre de l'équipe (le vrai appelant,
// lu dans la transcription : appelant.js). Pour chacun, un mail prêt sur le modèle de Jules, rempli sans IA : la date de
// l'appel et ce qu'il avait évoqué. Rien ne part sans un clic ; il part de la boîte Gmail de qui clique (mails.js).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Records, DATA_DIR } from '../db.js';
import { EQUIPE } from './equipe.js';
import { appelantDe } from './appelant.js';
import { prenomDeLAgent } from './mails.js';

export const JOURS_AVANT = 7;
const ENTITE_MAIL = 'ProspectionMail';
const GENRE = 'promesse';
export const GROUPES = { promis: 'A promis d\'envoyer', interesse: 'Bien cité', peut_etre: 'Peut-être, veut un mail' };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const ici = path.dirname(fileURLToPath(import.meta.url));
const SEXES = (() => {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ici, '../ak/prenoms.json'), 'utf8'));
    const mixtes = new Set(p.mixtes || []);
    return { f: new Set((p.feminins || []).filter((x) => !mixtes.has(x))), m: new Set((p.masculins || []).filter((x) => !mixtes.has(x))) };
  } catch { return { f: new Set(), m: new Set() }; }
})();
const sansAccents = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Pure : « 20 octobre », « 1er décembre ». */
export function dateDuMail(jour) {
  const d = new Date(`${String(jour).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}

/** Pure : « Bonjour madame, », « Bonjour monsieur, » quand le prénom le dit sans doute (pas un mixte), sinon « Bonjour, ». */
export function bonjourDe(nom, sexes = SEXES) {
  const p = prenomDeLAgent(nom);
  const k = sansAccents(p);
  return `Bonjour${k && sexes.f.has(k) ? ' madame' : k && sexes.m.has(k) ? ' monsieur' : ''},`;
}

// Un bien noté sur l'appel qui n'en est pas un (« sans détail », « rien en vente ») ne se cite pas.
const BIEN_VIDE = /\b(sans detail|aucun|rien en vente|pas de bien|vide actuellement|vendus? vides?|deja presente)\b/;
const DETERMINANT = /^(un|une|des|deux|trois|quatre|cinq|plusieurs|quelques|le|la|les|l'|son|sa|ses|votre|vos)\b/i;
// Ses propres mots : un « je », un « j' » ou un « nous » ; jamais un résumé (« L'agent… », « Maxime a… »).
const PREMIERE_PERSONNE = /(^|[\s,«(])(je|j'|j’|nous)(?=[\s'’]|$)/i;
const RESUME = new RegExp(`^(l'agent|l’agent|l'agente|l'agence|${EQUIPE.map((m) => m.prenom).join('|')})\\b`, 'i');

/** Pure : ce qu'il avait évoqué, pour « Nous nous étions appelés le … et ___. » */
export function evoqueDe({ genre, phrase = '', biens = [] } = {}) {
  const b = (Array.isArray(biens) ? biens : []).map((x) => String(typeof x === 'string' ? x : x?.titre || x?.description || '').trim())
    .filter((x) => x && !BIEN_VIDE.test(sansAccents(x)))[0];
  if (b) {
    // La première partie seulement (« Retail park à Aubenas (Ardèche), environ 16 boîtes… » → « … (Ardèche) »).
    let court = b.split(/,\s|\s;\s/)[0].trim();
    if (court.length > 120) court = `${court.slice(0, 117).replace(/\s+\S*$/, '')}…`;
    return DETERMINANT.test(court) ? `vous aviez évoqué ${court.charAt(0).toLowerCase()}${court.slice(1)}` : `vous aviez évoqué ce bien : ${court.charAt(0).toLowerCase()}${court.slice(1)}`;
  }
  const p = String(phrase || '').trim().replace(/\s+/g, ' ');
  // Ses propres mots, cités tels quels ; un résumé à la troisième personne ne se cite pas.
  if (p && PREMIERE_PERSONNE.test(p) && !RESUME.test(p) && p.length <= 200) return `vous m'aviez dit : « ${p.replace(/[.…]+$/, '')} »`;
  if (genre === 'promis') return 'vous deviez m\'envoyer les biens que vous aviez';
  if (genre === 'interesse') return 'vous aviez évoqué un bien qui pouvait nous intéresser';
  return 'vous deviez regarder si vous aviez des murs commerciaux loués à nous proposer';
}

/** Pure : le mail, sur le modèle de Jules (19 déc. 2026). La signature de qui envoie s'ajoute à l'envoi. */
export function mailDeLaPromesse({ nom, le, genre, phrase, biens, a = '' } = {}) {
  const date = dateDuMail(le) || 'récemment';
  return {
    a,
    objet: `Suite à notre échange du ${date}`,
    corps: [
      bonjourDe(nom),
      '',
      `Je me permets de vous recontacter au sujet de ma recherche de murs commerciaux. Nous nous étions appelés le ${date} et ${evoqueDe({ genre, phrase, biens })}.`,
      '',
      'Pour rappel, je travaille pour un portefeuille d\'investisseurs privés cherchant des murs commerciaux loués, donc n\'hésitez pas à m\'envoyer les biens que vous avez actuellement et je me ferai un plaisir de vous faire un retour rapide à ce sujet.',
      '',
      'Bien à vous,',
    ].join('\n'),
  };
}

// Une adresse de l'équipe posée par erreur sur une fiche d'agent (« jules.btmf@gmail.com ») ne reçoit pas le mail.
const PRENOMS_EQUIPE = EQUIPE.map((m) => m.prenom.toLowerCase());
const adresseDeLEquipe = (e) => /@(klocka|cloka)\.immo$/i.test(e) || PRENOMS_EQUIPE.some((p) => new RegExp(`^${p}[._]`, 'i').test(e));
/** Pure : la première adresse de l'agent qui n'est pas de l'équipe. */
export const adresseDe = (agent) => (agent?.emails || []).map((e) => String(e || '').trim()).find((e) => /@/.test(e) && !adresseDeLEquipe(e)) || '';

const VIDE = /\b(vides?|libres?|pas (de )?locataires?|sans locataire|pas (deja )?loues?|non loues?|a relouer|fonds de commerce)\b/;
const LOUE = /\b(loue|louee|loues|louees|locataires? en place|bail en cours|occupes?)\b/;
/** Pure : ce qu'il a cité n'est-il que du vide (« un local vide », « mais pas loués ») ? */
export function seulementVide(phrase, biens = []) {
  const textes = [phrase, ...(Array.isArray(biens) ? biens : []).map((b) => (typeof b === 'string' ? b : b?.titre || b?.description || ''))].map(sansAccents).filter(Boolean);
  if (!textes.length) return false;
  return textes.some((t) => VIDE.test(t)) && !textes.some((t) => LOUE.test(t.replace(/\b(pas|non) (deja )?loue\w*/g, '')));
}

/**
 * Pure : les cartes de la boîte. `lignes` : fichesPromises(…, avecPeutEtre) ; `appels` : Map id → appel ; `carnet` : Map
 * id → agent ; `mails` : les ProspectionMail de genre « promesse ». Une carte dont le mail est parti reste, cochée ; une
 * carte écartée sort.
 */
export function cartesDeLaBoite({ lignes = [], appels = new Map(), carnet = new Map(), mails = [], jours = JOURS_AVANT } = {}) {
  const prenoms = new Set(EQUIPE.map((m) => m.prenom));
  const parAgent = new Map();
  for (const m of mails) {
    if (!m.agent_id || !['envoye', 'simule', 'ecarte'].includes(m.etat)) continue;
    const avant = parAgent.get(m.agent_id);
    if (!avant || String(m.cree_le) > String(avant.cree_le)) parAgent.set(m.agent_id, m);
  }
  const cartes = [];
  for (const l of lignes) {
    if (!l.agent_id || l.jours < jours) continue;
    const x = appels.get(l.appel_id) || {};
    // Un bien cité qui n'est qu'un local vide ou libre : Klocka n'achète que du loué, pas de relance pour lui.
    if (l.genre === 'interesse' && seulementVide(l.phrase, x.biens)) continue;
    const appelant = appelantDe(x);
    if (!prenoms.has(appelant.qui)) continue;
    const fait = parAgent.get(l.agent_id);
    // Un mail parti (ou écarté) après l'appel de la carte : la carte est traitée.
    const traite = fait && String(fait.cree_le).slice(0, 10) >= l.le ? fait : null;
    if (traite?.etat === 'ecarte') continue;
    const agent = carnet.get(l.agent_id) || {};
    cartes.push({
      ...l, groupe: GROUPES[l.genre] || l.genre, appelant, email: adresseDe(agent),
      mail: mailDeLaPromesse({ nom: l.nom, le: l.le, genre: l.genre, phrase: l.phrase, biens: x.biens, a: adresseDe(agent) }),
      envoye_le: traite ? traite.envoye_le || traite.cree_le : null, envoye_par: traite?.par || null,
    });
  }
  // Les plus récents d'abord ; ceux dont le mail est parti en fin de liste.
  return cartes.sort((p, q) => (!!p.envoye_le - !!q.envoye_le) || String(q.le).localeCompare(String(p.le)) || p.nom.localeCompare(q.nom, 'fr'));
}

/** La boîte en direct, d'après la base. */
/**
 * La liste figée (18 déc. 2026, Jules : « exactement la même liste que le tableau »).
 * Les 63 lignes du tableau des cibles faciles, triées à la main, avec leur mail écrit une fois.
 * Elle vit dans le dossier des données (noms et numéros réels : jamais dans le dépôt).
 */
export const FICHIER_LISTE = 'fiches-promises-liste.json';
export function lireListe(dossier = DATA_DIR) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dossier, FICHIER_LISTE), 'utf8'));
    return Array.isArray(j?.lignes) && j.lignes.length ? j : null;
  } catch { return null; }
}

/** Pure : les cartes de la liste figée, dans son ordre, avec ce qui est déjà parti ou écarté. */
export function cartesDeLaListe({ liste, mails = [] } = {}) {
  const depuis = String(liste?.fige_le || '');
  const parAgent = new Map();
  for (const m of mails) {
    if (!m.agent_id || !['envoye', 'simule', 'ecarte'].includes(m.etat) || String(m.cree_le || '') < depuis) continue;
    const avant = parAgent.get(m.agent_id);
    if (!avant || String(m.cree_le) > String(avant.cree_le)) parAgent.set(m.agent_id, m);
  }
  return (liste?.lignes || []).map((l) => {
    const fait = parAgent.get(l.agent_id) || null;
    const ecarte = fait?.etat === 'ecarte';
    return {
      cle: String(l.rang), rang: l.rang, genre: l.genre, groupe: l.groupe, agent_id: l.agent_id, appel_id: l.appel_id,
      nom: l.nom, agence: l.agence, ville: null, telephone: l.tel, le: l.le, appelant: l.appelant || {}, source: l.source,
      phrase: l.dit, email: l.a, doute: !!l.doute, mail: { a: l.a || '', objet: l.objet, corps: l.corps },
      envoye_le: fait && !ecarte ? fait.envoye_le || fait.cree_le : null, envoye_par: fait && !ecarte ? fait.par || null : null,
      ecarte_le: ecarte ? fait.cree_le : null,
    };
  });
}

export async function boiteEnDirect({ maintenant = new Date() } = {}) {
  const liste = lireListe();
  if (liste) return { ok: true, figee: true, fige_le: liste.fige_le, cartes: cartesDeLaListe({ liste, mails: Records.filter(ENTITE_MAIL, { genre: GENRE }) }) };
  const { fichesPromises } = await import('./fiches-promises.js');
  let fiches = [];
  try {
    const { lignesDeLaMemoire } = await import('../memoire/record-memoire.js');
    const { ENTITE } = await import('../memoire/memoire.js');
    const biens = new Map(Records.list(ENTITE).map((b) => [b.id, b]));
    fiches = lignesDeLaMemoire().map((l) => {
      const b = biens.get(String(l.id).split('#')[0]) || {};
      return { jour: l.jour, agent_email: b.agent_email || b.agent?.email || null, agent_nom: b.agent?.nom || null };
    });
  } catch (e) { console.warn('[boîte des promesses] Mémoire :', e?.message || e); }
  const tousAppels = Records.list('AppelAgent');
  const carnetListe = Records.list('AgentImmo');
  const r = fichesPromises({ appels: tousAppels, carnet: carnetListe, fiches, jour: maintenant.toISOString().slice(0, 10), avecPeutEtre: true });
  const cartes = cartesDeLaBoite({
    lignes: r.lignes, appels: new Map(tousAppels.map((x) => [x.id, x])), carnet: new Map(carnetListe.map((a) => [a.id, a])),
    mails: Records.filter(ENTITE_MAIL, { genre: GENRE }),
  });
  return { ok: true, jours: JOURS_AVANT, cartes };
}

/** Les appels d'un agent, pour la carte : le plus récent d'abord, avec leur transcription quand elle est gardée. */
// Depuis l'écran d'appel des Relances aussi (20 déc. 2026, Jules : « relire la transcription de chaque appel, en tout
// cas le résumé complet ») : il ne connaît que l'agence de prospection ; on prend son agent du carnet, et les appels
// notés sur l'agence.
export function appelsDeLAgent(agentId, { agenceId = null } = {}) {
  const ag = agenceId ? Records.get('AgenceProspect', agenceId) : null;
  const agent = agentId || ag?.carnet_id || null;
  if (!agent && !ag) return [];
  return Records.list('AppelAgent')
    .filter((x) => (agent && x.agent_id === agent) || (ag && x.agence_id === ag.id))
    .filter((x) => !x.essai && !x.essai_archive && x.etat !== 'remplace' && !x.annule_le && x.le)
    .sort((a, b) => String(b.le).localeCompare(String(a.le)))
    .map((x) => {
      const t = String(x.transcription_gardee || x.transcription || '').trim();
      return {
        id: x.id, le: x.le, issue: x.issue || null, appelant: appelantDe(x), resume: x.resume || x.passe || null,
        notes: typeof x.notes === 'string' ? x.notes : null,
        citations: [...new Set(Object.values(x.citations || {}).filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))],
        transcription: t || null,
      };
    });
}

const raison = (r, status, error) => ({ ok: false, status, error, ...r });

/** Envoie le mail d'une carte, tel que relu, depuis la boîte Gmail de qui clique. */
export async function envoyerPromesse({ agent_id, appel_id = null, a, objet, corps }, user) {
  const agent = Records.get('AgentImmo', agent_id);
  if (!agent) return raison({}, 404, 'Agent introuvable.');
  const R = await import('./regles.js');
  const adresse = R.normEmail(a);
  if (!adresse) return raison({}, 400, 'Adresse invalide.');
  if (!String(objet || '').trim() || !String(corps || '').trim()) return raison({}, 400, 'Le mail est vide.');
  const { mettreEnAttente, envoyerMails } = await import('./mails.js');
  const m = mettreEnAttente({
    genre: GENRE, agent_id, appel_id, nom: agent.nom || null, agence: agent.agence || null, a: adresse,
    objet: String(objet).slice(0, 300), corps: String(corps).slice(0, 20000), signature_auto: true, prepare_par: user?.email || null,
  });
  const r = await envoyerMails([m.id], user);
  const x = r.resultats?.[0];
  if (!x?.ok) {
    // Un envoi raté ne reste pas « prêt » ailleurs (À envoyer) : la carte garde le mail, on réessaie d'ici.
    Records.update(ENTITE_MAIL, m.id, { etat: 'rate', ferme_le: new Date().toISOString(), erreur: x?.error || null });
    return raison({}, 400, x?.error || 'Le mail n\'est pas parti.');
  }
  return { ok: true, ...x };
}

/** Écarte une carte : elle sort de la boîte jusqu'au prochain appel où il promet. */
export function ecarterPromesse({ agent_id, appel_id = null }, user) {
  const agent = Records.get('AgentImmo', agent_id);
  if (!agent) return raison({}, 404, 'Agent introuvable.');
  Records.create(ENTITE_MAIL, { genre: GENRE, agent_id, appel_id, nom: agent.nom || null, etat: 'ecarte', cree_le: new Date().toISOString(), ferme_le: new Date().toISOString(), par: user?.email || null });
  return { ok: true };
}

/**
 * Réécrire le mail d'une ligne selon ce qu'on demande (19 déc. 2026, Jules : « on dit ce qu'on veut et ça modifie
 * directement l'email »). Haiku 5.5, au clic seulement, moins d'un centime ; accord de Jules le même jour.
 * Le mail revient complet, l'utilisateur le relit avant Envoyer.
 */
const SCHEMA_MAIL = { type: 'object', properties: { objet: { type: 'string' }, corps: { type: 'string' } }, required: ['objet', 'corps'] };
export function consigneDuMail({ objet, corps, demande, ligne = null, appel = null }) {
  const contexte = [
    ligne?.nom && `Destinataire : ${ligne.nom}${ligne.agence ? ` (${ligne.agence})` : ''}.`,
    ligne?.dit && `Ce qu'il a dit au téléphone : ${ligne.dit}`,
    appel?.resume && `Résumé de l'appel : ${String(appel.resume).slice(0, 1200)}`,
  ].filter(Boolean).join('\n');
  return `Tu retouches un mail de relance d'un analyste de Klocka (murs commerciaux loués, pour des investisseurs privés) à un agent immobilier.
Fais exactement ce que l'analyste demande, et rien de plus : garde le reste du mail tel quel.
Règles : français, vouvoiement, ton simple et poli, pas de tiret long, pas d'emoji, n'invente aucun fait (bien, prix, date) absent du mail ou du contexte, finis par « Bien à vous, » sans signature ni nom.
${contexte ? `\nContexte de l'appel :\n${contexte}\n` : ''}
Objet actuel : ${objet}
Mail actuel :
${corps}

Ce que l'analyste demande : ${demande}

Rends l'objet et le mail complets.`;
}

export async function reecrireMail({ agent_id, appel_id = null, objet, corps, demande }, user, { lire = null } = {}) {
  const ask = String(demande || '').trim().slice(0, 600);
  if (!ask) return raison({}, 400, 'Dis ce que tu veux changer.');
  if (!String(corps || '').trim()) return raison({}, 400, 'Le mail est vide.');
  const ligne = (lireListe()?.lignes || []).find((l) => l.agent_id === agent_id) || null;
  const appel = appel_id ? Records.get('AppelAgent', appel_id) : null;
  const prompt = consigneDuMail({ objet: String(objet || '').slice(0, 300), corps: String(corps).slice(0, 6000), demande: ask, ligne, appel });
  const { invokeLLM, MODELE_LEGER } = await import('../llm.js');
  const { mesurer } = await import('../llm-couts.js');
  const { resultat } = await mesurer({ operation: 'réécrire un mail de relance', par: user?.email || null, sur: agent_id ? `agent:${agent_id}` : null },
    () => (lire || invokeLLM)({ prompt, response_json_schema: SCHEMA_MAIL, modele: MODELE_LEGER, max_tokens: 2000 }));
  const r = typeof resultat === 'string' ? (() => { try { return JSON.parse(resultat); } catch { return null; } })() : resultat;
  const nouveau = String(r?.corps || '').replace(/\u2014/g, ',').trim();
  if (!nouveau) return raison({}, 502, "Le mail n'a pas pu être réécrit.");
  return { ok: true, objet: String(r?.objet || objet || '').trim(), corps: nouveau };
}
