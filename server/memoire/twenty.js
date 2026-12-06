// La Mémoire dans Twenty CRM (30 oct. 2026, Jules : « ça va aussi mettre dans Twenty l'adresse du bien avec l'agent
// lié, le loyer, le prix »). Chaque bien de la Mémoire devient une « Propriété » au statut Mémoire, reliée à son
// « Agent immobilier » (retrouvé ou créé par son adresse mail) ; les chiffres d'un agent se posent sur sa fiche.
// Le schéma (statut, relation, champs) est posé par scripts/crm/memoire-twenty.mjs.
//
// Twenty seulement en CRM=twenty ou CRM=double ; en CRM=monday on passe et on le dit. Rejouer ne crée rien deux
// fois : la propriété garde son id Twenty, l'agent se retrouve par mail.

import { Records } from '../db.js';
import { TWENTY } from './drapeaux.js';
import { ENTITE, jourIso } from './memoire.js';
import { normaliserAdresse } from '../haka/doublons.js';

const PROPRIETES = 'proprietesListe';
const AGENTS = 'agentImmobilierListe';

async function pret() {
  const T = await import('../twenty.js');
  const { crmTwenty, crmDouble } = await import('../monday.js');
  if (!(crmTwenty() || crmDouble())) return { ok: false, raison: 'CRM=monday : Twenty sauté' };
  if (!T.twentyConfigure()) return { ok: false, raison: 'Twenty non configuré' };
  return { ok: true, T };
}

const nomDe = (b) => [b.ville, b.adresse?.rue].filter(Boolean).join(' - ') || b.cle_adresse || 'Bien';
const adresseTwenty = (a) => ({ addressStreet1: a?.rue || '', addressCity: a?.ville || '', addressPostcode: a?.code_postal || '', addressCountry: 'France' });

/** L'agent dans Twenty : retrouvé par mail, sinon créé avec ce que la fiche dit. Rend son id, ou null. */
export async function agentTwenty(agent, T) {
  const email = String(agent?.email || '').trim().toLowerCase();
  if (!email) return null;
  const existant = await T.trouver(AGENTS, { 'eMail.primaryEmail': email });
  if (existant?.id) return existant.id;
  const { versTwenty } = await import('../crm/monday-sur-twenty.js');
  // L'agent appelé avant d'avoir envoyé une fiche a souvent sa ligne sans mail (5 déc. 2026, Jules : « il faut que
  // sourcing identifie l'agent ») : la ligne au même nom, sans mail, prend ce mail au lieu d'un doublon qui serait seul à
  // passer dans Mes agents, l'agent appelé restant en Prospection.
  if (agent?.nom) {
    const homonyme = await T.trouver(AGENTS, { name: String(agent.nom).trim() }).catch(() => null);
    if (homonyme?.id && !homonyme.eMail?.primaryEmail) {
      await T.modifier(AGENTS, homonyme.id, { eMail: versTwenty('EMAILS', email) });
      return homonyme.id;
    }
  }
  const cree = await T.creer(AGENTS, {
    name: agent.nom || email,
    eMail: versTwenty('EMAILS', email),
    ...(agent.telephone ? { telephone: versTwenty('PHONES', agent.telephone) } : {}),
    ...(agent.agence ? { entreprise: agent.agence } : {}),
  });
  if (cree?.id) await versMonday('agentImmobilier', cree);
  return cree?.id || null;
}

// En CRM=double, ce que la Mémoire crée dans Twenty naît aussi dans Monday (5 nov. 2026, Jules : « Monday et Twenty,
// tout mis ensemble »). Un agent, et un bien en dossier ; un bien au statut Mémoire reste dans Twenty seul (donnée de
// marché, hors pipeline, sans statut dans Monday).
async function versMonday(singulier, fiche, champs = []) {
  const M = await import('../monday.js');
  if (!M.crmDouble() || !fiche?.id) return;
  const S = await import('../crm/synchro.js');
  const o = S.objetSchema(singulier);
  if (o) M.enFileCrm(`Mémoire → Monday (${singulier})`, () => S.ficheVersMonday(o, fiche.mondayId ? 'updated' : 'created', fiche, champs));
}

/** Pose ou met à jour un bien de la Mémoire dans « Propriétés ». */
export async function pousserBienMemoire(bien) {
  const p = await pret();
  if (!p.ok) return { ignore: true, raison: p.raison };
  const { T } = p;
  const agentId = await agentTwenty(bien.agent, T);
  const valeurs = {
    name: nomDe(bien),
    adresse: adresseTwenty(bien.adresse),
    statut: bien.statut === 'dossier' ? undefined : 'MEMOIRE',
    loyer: bien.loyer_annuel ?? null,
    prix: bien.prix ?? null,
    m: bien.surface_m2 ?? null,
    activiteLocataire: [bien.locataire_nom, bien.locataire_activite].filter(Boolean).join(' · ') || null,
    agentImmobilier: bien.agent?.nom || bien.agent?.agence || bien.agent_email || null,
    ...(agentId ? { agentId } : {}),
    date: jourIso(bien.recu_le),
    notes: [bien.bail_type ? `Bail ${bien.bail_type}` : null, bien.bail_echeance ? `échéance ${bien.bail_echeance}` : null, bien.type_actif, bien.compte ? `reçu sur ${bien.compte}` : null].filter(Boolean).join(' · ') || null,
  };
  for (const k of Object.keys(valeurs)) if (valeurs[k] === undefined) delete valeurs[k];
  const r = await T.poser(PROPRIETES, { id: bien.twenty_id || null, valeurs });
  if (valeurs.statut !== 'MEMOIRE') await versMonday('proprietes', await T.lire(PROPRIETES, r.id).catch(() => null), Object.keys(valeurs));
  Records.update(ENTITE, bien.id, { twenty_id: r.id, twenty_le: new Date().toISOString(), twenty_agent_id: agentId });
  return { id: r.id, cree: !!r.cree, agent_id: agentId };
}

/** Les chiffres d'un agent (server/memoire/agents.js) sur sa fiche Twenty. */
export async function pousserChiffresAgent(email, chiffres) {
  const p = await pret();
  if (!p.ok) return { ignore: true, raison: p.raison };
  const { T } = p;
  const a = await T.trouver(AGENTS, { 'eMail.primaryEmail': String(email || '').toLowerCase() });
  if (!a?.id) return { ignore: true, raison: 'agent absent de Twenty' };
  const f = (x) => (x?.min != null ? `${Math.round(x.min).toLocaleString('fr-FR')} · ${Math.round(x.mediane).toLocaleString('fr-FR')} · ${Math.round(x.max).toLocaleString('fr-FR')}` : null);
  await T.modifier(AGENTS, a.id, {
    // Jamais à la baisse : la case range l'agent dans Mes agents ou en Prospection (server/crm/agents-fiches.js), et
    // compte aussi des fiches que la Mémoire ne voit pas.
    fichesRecues: Math.max(Number(a.fichesRecues) || 0, chiffres.nb_fiches || 0),
    villesFiches: (chiffres.villes || []).join(', ') || null,
    loyersFiches: f(chiffres.loyers),
    prixFiches: f(chiffres.prix),
    dernierEnvoi: chiffres.dernier_envoi ? String(chiffres.dernier_envoi).slice(0, 10) : null,
    tauxRetenu: chiffres.taux_retenu == null ? null : Math.round(chiffres.taux_retenu * 100),
  });
  return { id: a.id };
}

// « Propriétés Klocka » (8 nov. 2026, Jules : « toutes les fiches qu'on a reçues, avec les 4 personnes, l'adresse ou la
// ville, le loyer, le prix ; remplir au maximum ») : chaque bien de la Mémoire y a sa ligne, dans le groupe « Mémoire »
// (posé par scripts/crm/memoire-klocka-twenty.mjs). Un bien déjà dans ce tableau, à la même adresse, ne crée pas de
// ligne : ses cases vides se remplissent, rien de ce qui est écrit n'est remplacé.
const KLOCKA = 'proprietesKlockaListe';
export const PERSONNES_MEMOIRE = 'JulesB, Nora LORINQUER, Coralie GUILLAUD, Maxime Pama';
const ESSAIS_KLOCKA = 3;

/** Pure : la clé d'une adresse (numéro, voie, ville) ; null sans voie ou sans ville. */
export function cleLieu(adresse) {
  const n = normaliserAdresse(adresse);
  return n.voie && n.ville ? `${n.numero}|${n.voie}|${n.ville}` : null;
}

/** Pure : la clé d'une ligne de Propriétés Klocka (la rue y est parfois l'adresse entière, « 23 Rue X, Orsay, France »). */
export const cleLigneKlocka = (l) => cleLieu({ rue: String(l?.adresse?.addressStreet1 || '').split(',')[0], ville: l?.adresse?.addressCity });

/** Pure : la ligne de Propriétés Klocka d'un bien de la Mémoire, sans les cases dont on ne sait rien. */
export function valeursKlocka(bien) {
  const a = { ...(bien.adresse || {}), ville: bien.adresse?.ville || bien.ville || null, code_postal: bien.adresse?.code_postal || bien.code_postal || null };
  const agent = bien.agent || {};
  const v = {
    name: nomDe({ ...bien, ville: a.ville }) === 'Bien' ? String(bien.objet_mail || bien.fiche?.nom || 'Bien').slice(0, 120) : nomDe({ ...bien, ville: a.ville }),
    groupe: 'MEMOIRE',
    personnes: PERSONNES_MEMOIRE,
    ...(a.rue || a.ville ? { adresse: adresseTwenty(a) } : {}),
    date: jourIso(bien.recu_le),
    loyer: bien.loyer_annuel ?? null,
    prix: bien.prix ?? null,
    m: bien.surface_m2 ?? null,
    activiteLocataire: [bien.locataire_nom, bien.locataire_activite].filter(Boolean).join(' · ') || null,
    agentImmobilier: agent.nom || agent.agence || bien.agent_email || null,
    ...(bien.drive_url ? { drive: { primaryLinkUrl: bien.drive_url, primaryLinkLabel: '', secondaryLinks: [] } } : {}),
    notes: [
      bien.type_actif,
      bien.rendement_annonce ? `Rendement annoncé ${bien.rendement_annonce} %` : null,
      bien.bail_type ? `Bail ${bien.bail_type}` : null,
      bien.bail_echeance ? `échéance ${bien.bail_echeance}` : null,
      [agent.nom, agent.agence, agent.telephone, agent.email].filter(Boolean).join(', ') || null,
      bien.origine === 'drive' ? 'trouvé dans le Drive Klocka' : bien.compte ? `reçu sur ${bien.compte}` : null,
    ].filter(Boolean).join(' · ') || null,
  };
  for (const k of Object.keys(v)) if (v[k] == null) delete v[k];
  return v;
}

const caseVide = (x) => x == null || x === '' || (typeof x === 'object' && !Object.values(x).some((y) => y != null && y !== '' && !(Array.isArray(y) && !y.length)));

/** Pure : ce qui peut s'écrire sur une ligne qui existe déjà : seulement ses cases vides, jamais son groupe ni son nom. */
export function seulementVides(valeurs, ligne) {
  return Object.fromEntries(Object.entries(valeurs).filter(([k]) => k !== 'groupe' && k !== 'name').filter(([k]) => caseVide(ligne?.[k])));
}

/** Pose les biens de la Mémoire dans Propriétés Klocka, par paquets ; `restants` dit ce qu'il reste à poser. */
let klockaEnCours = false;
export async function synchroniserKlocka({ max = 50 } = {}) {
  if (!TWENTY) return { ignore: true, raison: 'MEMOIRE_TWENTY éteint' };
  // Un seul passage à la fois : deux passages simultanés créaient la même ligne deux fois.
  if (klockaEnCours) return { occupe: true, poses: 0, restants: null };
  klockaEnCours = true;
  try { return await synchroniserKlockaVraiment({ max }); } finally { klockaEnCours = false; }
}

async function synchroniserKlockaVraiment({ max }) {
  const p = await pret();
  if (!p.ok) return { ignore: true, raison: p.raison };
  const { T } = p;
  // Les annonces lues dans Equimmox (17 nov. 2026) restent dans la Mémoire : ni Propriétés, ni chiffres des agents.
  const aPoser = () => Records.list(ENTITE).filter((b) => b.origine !== 'equimmox' && !b.supprime_le && (b.twenty_klocka_essais || 0) < ESSAIS_KLOCKA && (!b.twenty_klocka_le || String(b.maj_le || '') > String(b.twenty_klocka_le)));
  // Une fiche retirée de la Mémoire quitte aussi Propriétés Klocka (24 nov. 2026, Jules : « les deux doivent être en
  // synchronisation ») : à la corbeille de Twenty, récupérable.
  let retires = 0;
  for (const b of Records.list(ENTITE).filter((x) => x.supprime_le && x.twenty_klocka_id).slice(0, max)) {
    try { await T.supprimer(KLOCKA, b.twenty_klocka_id); } catch (e) { if (e?.status !== 404) { console.warn(`[mémoire] Propriétés Klocka, retrait ${b.id} :`, e?.message || e); continue; } }
    Records.update(ENTITE, b.id, { twenty_klocka_id: null, twenty_klocka_retire_le: new Date().toISOString() });
    retires += 1;
  }
  const lot = aPoser().slice(0, max);
  if (!lot.length) return { poses: 0, retires, restants: 0 };
  const lignes = new Map();
  for (const l of await T.lister(KLOCKA)) { const c = cleLigneKlocka(l); if (c && !lignes.has(c)) lignes.set(c, l); }
  const { apresEcriture } = await import('../crm/membres.js');
  let poses = 0;
  for (const b of lot) {
    try {
      const valeurs = valeursKlocka(b);
      const cle = cleLieu({ ...(b.adresse || {}), ville: b.adresse?.ville || b.ville });
      const meme = (cle && lignes.get(cle)) || null;
      const id = b.twenty_klocka_id || meme?.id || null;
      // Une ligne déjà posée reprend les valeurs du bien, jamais son groupe, son nom ni ses personnes : on a pu la passer
      // en Vendu ou la renommer à la main (18 nov. 2026).
      const sansMain = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !['groupe', 'name', 'personnes'].includes(k)));
      const aEcrire = id ? (b.twenty_klocka_id ? sansMain(valeurs) : seulementVides(valeurs, meme)) : valeurs;
      let idPose = id;
      if (!id) idPose = (await T.creer(KLOCKA, aEcrire)).id;
      else if (Object.keys(aEcrire).length) await T.modifier(KLOCKA, id, aEcrire);
      if ('personnes' in aEcrire) await apresEcriture('proprietesKlocka', idPose, { personnes: aEcrire.personnes }).catch(() => {});
      if (cle && !meme) lignes.set(cle, { id: idPose, ...aEcrire });
      Records.update(ENTITE, b.id, { twenty_klocka_id: idPose, twenty_klocka_le: new Date().toISOString(), twenty_klocka_essais: 0 });
      poses += 1;
    } catch (e) {
      Records.update(ENTITE, b.id, { twenty_klocka_essais: (b.twenty_klocka_essais || 0) + 1 });
      console.warn(`[mémoire] Propriétés Klocka ${b.id} :`, e?.message || e);
    }
  }
  return { poses, retires, restants: aPoser().length };
}

// ---------------------------------------------------------------------------
// Propriétés Klocka → Mémoire (24 nov. 2026, Jules : « les deux doivent être en synchronisation »). Un geste de
// l'équipe dans Twenty (le webhook porte son workspaceMemberId ; les écritures de Klocka n'en ont pas) revient dans la
// Mémoire : une ligne créée dans le groupe Mémoire y devient une fiche, une ligne liée modifiée change sa fiche, une
// ligne supprimée retire sa fiche de la Mémoire (gardée en base, comme tout retrait de la Mémoire).
// ---------------------------------------------------------------------------

const nombreOuNul = (x) => { const n = Number(x?.amountMicros != null ? x.amountMicros / 1e6 : x); return Number.isFinite(n) && n > 0 ? n : null; };
const texteOuNul = (x) => (x == null ? null : String(x).trim() || null);

/** Pure : ce qu'une ligne de Propriétés Klocka dit d'un bien, aux noms de la Mémoire ; seulement les champs donnés. */
export function bienDepuisLigne(ligne, champs = null) {
  const l = ligne || {};
  const a = l.adresse || {};
  const rue = texteOuNul(String(a.addressStreet1 || '').split(',')[0]);
  const ville = texteOuNul(a.addressCity);
  const cp = texteOuNul(a.addressPostcode);
  const [locNom, ...locAct] = String(l.activiteLocataire || '').split(' · ');
  const tout = {
    adresse: { adresse: { rue, ville, code_postal: cp }, ville, code_postal: cp, cle_adresse: normaliserAdresse({ rue, ville, code_postal: cp }).cle },
    loyer: { loyer_annuel: nombreOuNul(l.loyer) },
    prix: { prix: nombreOuNul(l.prix) },
    m: { surface_m2: nombreOuNul(l.m) },
    activiteLocataire: locAct.length ? { locataire_nom: texteOuNul(locNom), locataire_activite: texteOuNul(locAct.join(' · ')) } : { locataire_activite: texteOuNul(locNom) },
    date: l.date ? { recu_le: jourIso(l.date) || String(l.date).slice(0, 10) } : {},
    name: { objet_mail: texteOuNul(l.name)?.slice(0, 200) || null },
  };
  const garder = champs?.length ? champs.filter((c) => tout[c]) : Object.keys(tout);
  return Object.assign({}, ...garder.map((c) => tout[c]));
}

/** Le webhook de Twenty pour Propriétés Klocka. Rend ce qui a été fait, pour le journal du webhook. */
export function depuisTwenty(ev) {
  const [objet, geste] = String(ev?.eventName || '').split('.');
  if (objet !== 'proprietesKlocka') return null;
  if (!ev.workspaceMemberId) return { ignore: 'écrit par Klocka' };
  const r = ev.record || {};
  if (!r.id) return { ignore: 'sans id' };
  const bien = Records.findBy(ENTITE, 'twenty_klocka_id', r.id);
  const le = new Date().toISOString();
  // La Mémoire changée depuis Twenty ne repart pas vers Twenty : sa date de pose suit sa date de changement.
  const suivi = { maj_le: le, twenty_klocka_le: le, twenty_klocka_essais: 0 };
  if (geste === 'deleted' || geste === 'destroyed') {
    if (!bien || bien.supprime_le) return { ignore: 'aucune fiche liée' };
    Records.update(ENTITE, bien.id, { supprime_le: le, supprime_par: 'Twenty CRM', twenty_klocka_id: null, twenty_klocka_retire_le: le });
    return { retire: bien.id };
  }
  if (geste === 'updated' && bien) {
    const champs = (ev.updatedFields || []).filter((c) => c !== 'deplacerVers');
    const patch = bienDepuisLigne(r, champs.length ? champs : null);
    if (!Object.keys(patch).length) return { ignore: 'rien qui touche la Mémoire' };
    Records.update(ENTITE, bien.id, { ...patch, ...suivi });
    return { modifie: bien.id };
  }
  // Une ligne née (ou passée) dans le groupe Mémoire sans fiche : la fiche naît dans la Mémoire.
  if ((geste === 'created' || geste === 'updated') && !bien && r.groupe === 'MEMOIRE') {
    const b = Records.create(ENTITE, { ...bienDepuisLigne(r), recu_le: jourIso(r.date) || le.slice(0, 10), origine: 'crm', statut: 'memoire', agent: { nom: texteOuNul(r.agentImmobilier) }, twenty_klocka_id: r.id, ...suivi });
    return { cree: b.id };
  }
  return { ignore: 'hors du groupe Mémoire' };
}

/**
 * Les biens pas encore dans Twenty (ou modifiés depuis), par paquets ; puis les chiffres des agents touchés.
 * Appelé par le tour du lecteur de nuit ; éteint sans MEMOIRE_TWENTY.
 */
export async function synchroniser({ max = 50 } = {}) {
  if (!TWENTY) return { ignore: true, raison: 'MEMOIRE_TWENTY éteint' };
  const p = await pret();
  if (!p.ok) return { ignore: true, raison: p.raison };
  const aFaire = Records.list(ENTITE).filter((b) => b.origine !== 'equimmox' && (!b.twenty_le || String(b.maj_le || '') > String(b.twenty_le))).slice(0, max);
  let poses = 0;
  const agents = new Set();
  for (const b of aFaire) {
    try {
      await pousserBienMemoire(b);
      poses += 1;
      if (b.agent_email) agents.add(b.agent_email);
    } catch (e) { console.warn(`[mémoire] Twenty ${b.id} :`, e?.message || e); }
  }
  let chiffres = 0;
  if (agents.size) {
    const { chiffresAgent } = await import('./agents.js');
    const tous = Records.list(ENTITE).filter((b) => b.origine !== 'equimmox');
    for (const email of agents) {
      try { await pousserChiffresAgent(email, chiffresAgent(tous.filter((b) => b.agent_email === email))); chiffres += 1; } catch (e) { console.warn(`[mémoire] chiffres ${email} :`, e?.message || e); }
    }
  }
  return { poses, chiffres, restants: Math.max(0, Records.list(ENTITE).filter((b) => b.origine !== 'equimmox' && !b.twenty_le).length) };
}

/**
 * Une fois (18 nov. 2026, Jules : « update les Propriétés Klocka avec toutes les fiches sauf les annonces Equimmox ») :
 * chaque fiche de la Mémoire, hors annonces Equimmox, se repose dans Propriétés Klocka, refus passés oubliés (les dates
 * « lun. 16 nov. » refusées trois fois ne repartaient plus), lot après lot jusqu'au bout. Sa ligne reprend ses valeurs ;
 * une ligne d'un autre groupe à la même adresse ne reçoit que ses cases vides, comme avant.
 */
export async function reposerKlocka({ cle = 'memoire.klocka.repose.2026-11-18', journal = console.log, pause = 2000 } = {}) {
  if (!TWENTY) return { ignore: true };
  const { Meta } = await import('../db.js');
  if (cle && Meta.get(cle)) return { deja: true };
  const fiches = Records.list(ENTITE).filter((b) => b.origine !== 'equimmox');
  for (const b of fiches) Records.update(ENTITE, b.id, { twenty_klocka_le: null, twenty_klocka_essais: 0 });
  journal(`[mémoire] Propriétés Klocka : ${fiches.length} fiche(s) à reposer (annonces Equimmox à part)`);
  let poses = 0;
  for (let tour = 0; tour < 400; tour += 1) {
    const r = await synchroniserKlocka({ max: 50 });
    if (r.ignore) return r;
    poses += r.poses || 0;
    if (r.restants === 0) break;
    await new Promise((ok) => setTimeout(ok, r.occupe ? 15_000 : pause));
  }
  const refusees = Records.list(ENTITE).filter((b) => b.origine !== 'equimmox' && (b.twenty_klocka_essais || 0) >= ESSAIS_KLOCKA).length;
  if (cle) Meta.set(cle, new Date().toISOString());
  journal(`[mémoire] Propriétés Klocka : ${poses} fiche(s) reposée(s), ${refusees} refusée(s) trois fois`);
  return { poses, refusees };
}
