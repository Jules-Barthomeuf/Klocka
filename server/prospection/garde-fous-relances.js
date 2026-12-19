// Les garde-fous de la file des relances, lus dans la base (19 déc. 2026, Jules). Les règles elles-mêmes sont pures,
// dans file-relances-regles.js (partagé avec la page) ; ici, ce qu'il leur faut : les mails partis, les relances faites,
// les réponses, les « Ne plus appeler », les désinscrits, ce que les collègues ont touché aujourd'hui, et les « Passer »
// avec leur raison (RelancePassee, gardés pour trouver les erreurs de détection).

import { Records } from '../db.js';
import * as R from './regles.js';
import { derniereReponseDe } from './niveaux.js';
import { blocageDeLAgent, cleAgence, ESPACE_JOURS, LIBELLE_PASSER } from './file-relances-regles.js';

export const PASSEE = 'RelancePassee';
const MAIL = 'ProspectionMail';
const GENRES_RELANCE = new Set(['relance', 'promesse']);
const bas = (e) => String(e || '').trim().toLowerCase();
const jourIso = (iso) => (iso ? R.jourDe(new Date(iso)) : null);

async function desinscrits() {
  try {
    const J = await import('../emailing/journal.js');
    return new Set(J.oppositions({ limite: 1_000_000 }).map((o) => bas(o.email)));
  } catch { return null; }
}

/**
 * Ce que la file du jour doit écarter, pour qui lit : { bloques, agences_prises, passees }, et les relances faites
 * aujourd'hui (`faits_jour` : appels de la liste et mails de relance partis), pour l'objectif.
 */
export async function gardeFous(user, { maintenantD = new Date(), lot = [] } = {}) {
  const moi = bas(user?.email);
  const jour = R.jourDe(maintenantD);
  const depuis = R.plusJours(jour, -(ESPACE_JOURS + 60));
  const fiches = Records.list('AgentImmo').filter((f) => !f.essai);
  const parId = new Map(fiches.map((f) => [f.id, f]));
  const agences = Records.list('AgenceProspect');
  const nePlusAgence = new Set(agences.filter((a) => a.ne_plus_appeler && a.carnet_id).map((a) => a.carnet_id));
  const appels = Records.list('AppelAgent').filter((x) => !x.essai && x.etat === 'valide' && x.le && jourIso(x.le) >= depuis);

  const envois = new Map();
  const touches = new Map();
  const poser = (m, id, j) => { if (id && j) m.set(id, [...(m.get(id) || []), j]); };
  const mails = Records.list(MAIL).filter((m) => !m.essai && m.agent_id && GENRES_RELANCE.has(m.genre) && ['envoye', 'simule'].includes(m.etat));
  for (const m of mails) { const j = jourIso(m.envoye_le || m.cree_le); poser(envois, m.agent_id, j); poser(touches, m.agent_id, j); }
  // Un appel d'une relance : l'agent était dans la liste du jour de l'analyste, qui l'a appelé ce jour-là (ou « Fait »).
  const appelsPar = new Map();
  for (const x of appels) {
    const k = `${bas(x.par)}|${jourIso(x.le)}`;
    if (!appelsPar.has(k)) appelsPar.set(k, new Set());
    if (x.agent_id) appelsPar.get(k).add(`a:${x.agent_id}`);
    if (x.agence_id) appelsPar.get(k).add(`g:${x.agence_id}`);
  }
  for (const l of Records.list('LotRelances').filter((x) => x.jour >= R.plusJours(jour, -ESPACE_JOURS))) {
    const ceJour = appelsPar.get(`${bas(l.par)}|${l.jour}`) || new Set();
    for (const it of l.items || []) {
      if (!it.agent_id || it.supprimee) continue;
      const appele = ceJour.has(`a:${it.agent_id}`) || (it.agence_id && ceJour.has(`g:${it.agence_id}`));
      if (it.faite_main || appele) poser(touches, it.agent_id, l.jour);
    }
  }
  const passees = Records.list(PASSEE);
  for (const p of passees) if (p.raison === 'deja_envoye' && p.agent_id) poser(touches, p.agent_id, jourIso(p.le));

  const opposes = await desinscrits();
  const bloques = {};
  for (const f of fiches) {
    const desinscrit = opposes ? (f.emails || []).some((e) => opposes.has(bas(e))) : false;
    const b = blocageDeLAgent({ nePlus: !!f.ne_plus_appeler || nePlusAgence.has(f.id), desinscrit, envois: envois.get(f.id) || [], touches: touches.get(f.id) || [], reponse: derniereReponseDe(f), jour });
    if (b) bloques[f.id] = b;
  }

  // Ce qu'un collègue a appelé ou écrit aujourd'hui : l'agence entière sort de ma file.
  const prises = new Set();
  const prendre = (agentId, agenceId, nomAgence) => {
    if (agentId) prises.add(`agent:${agentId}`);
    if (agenceId) prises.add(`id:${agenceId}`);
    const k = cleAgence(nomAgence || parId.get(agentId)?.agence);
    if (k) prises.add(k);
  };
  const agenceParId = new Map(agences.map((a) => [a.id, a]));
  for (const x of appels) if (jourIso(x.le) === jour && bas(x.par) !== moi) prendre(x.agent_id, x.agence_id, agenceParId.get(x.agence_id)?.nom);
  for (const m of mails) if (jourIso(m.envoye_le) === jour && m.par && bas(m.par) !== moi) prendre(m.agent_id, null, m.agence);

  // L'objectif : les relances de mon lot appelées (ou « Fait ») aujourd'hui, et mes mails de relance partis aujourd'hui.
  const mesAppels = appels.filter((x) => bas(x.par) === moi && jourIso(x.le) === jour);
  const appelesLot = lot.filter((it) => it.faite_main || mesAppels.some((x) => (it.agent_id && x.agent_id === it.agent_id) || (it.agence_id && x.agence_id === it.agence_id))).length;
  const mesMails = mails.filter((m) => bas(m.par) === moi && jourIso(m.envoye_le) === jour).length;

  return {
    bloques,
    agences_prises: [...prises],
    passees: passees.filter((p) => !p.jusqu_au || p.jusqu_au > jour).map((p) => ({ cle_file: p.cle_file || null, agent_id: p.agent_id || null, raison: p.raison, jusqu_au: p.jusqu_au || null })),
    faits_jour: appelesLot + mesMails,
  };
}

/**
 * « Passer » avec sa raison, en un geste (19 déc. 2026, Jules). Gardé (RelancePassee) pour trouver les erreurs de
 * détection. Déjà envoyé : la relance compte comme faite ailleurs (les quatorze jours partent d'aujourd'hui) ; pas
 * maintenant : l'agent revient au jour choisi ; mauvais agent : la ligne ne revient plus.
 */
export async function passerRelance(b = {}, user, { maintenantD = new Date() } = {}) {
  const raison = String(b.raison || '');
  if (!LIBELLE_PASSER[raison]) return { ok: false, error: 'Quelle raison ?' };
  const type = ['appel', 'mail', 'promesse'].includes(b.type) ? b.type : null;
  if (!type || !b.cle_file) return { ok: false, error: 'Quelle relance ?' };
  const auj = R.jourDe(maintenantD);
  let jusquAu = null;
  if (raison === 'pas_maintenant') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.jour || ''))) return { ok: false, error: 'Choisis une date.' };
    if (b.jour <= auj) return { ok: false, error: 'Choisis une date après aujourd\'hui.' };
    jusquAu = R.ouvre(b.jour);
  }
  const par = bas(user?.email) || null;
  const x = Records.create(PASSEE, {
    cle_file: String(b.cle_file), cle: b.cle ? String(b.cle) : null, type, agent_id: b.agent_id ? String(b.agent_id) : null,
    motif: b.motif ? String(b.motif).slice(0, 80) : null, raison, jusqu_au: jusquAu, par, le: maintenantD.toISOString(),
  });
  // Les effets dans les autres vues : la relance d'appel faite ou décalée, le mail préparé écarté.
  try {
    if (type === 'appel' && b.cle) {
      const MR = await import('./mes-relances.js');
      if (raison === 'deja_envoye') MR.marquerFaite(String(b.cle), user, { maintenantD });
      if (raison === 'pas_maintenant') MR.decalerRelance({ cle: String(b.cle), agent_id: b.agent_id || null, jour: jusquAu }, user, { maintenantD });
    }
    if (type === 'mail' && b.mail_id && raison !== 'pas_maintenant') (await import('./mails.js')).ecarterMail(String(b.mail_id), par);
    if (type === 'promesse' && b.agent_id && raison !== 'pas_maintenant') (await import('./boite-promesses.js')).ecarterPromesse({ agent_id: String(b.agent_id), appel_id: b.appel_id || null }, user);
  } catch (e) { console.warn('[passer une relance]', e?.message || e); }
  return { ok: true, id: x.id, jusqu_au: jusquAu };
}

/** Les « Passer » avec leur raison, du plus récent au plus ancien (pour relire les erreurs de détection). */
export function passees({ limite = 200 } = {}) {
  return Records.list(PASSEE).sort((x, y) => String(y.le).localeCompare(String(x.le))).slice(0, limite);
}
