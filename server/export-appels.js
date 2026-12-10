// Le CSV de tous les appels (10 déc. 2026, Jules : « un CSV avec l'ensemble des données de chaque appel : toute la
// transcription, ce qu'on a préparé, si on a mis un contact, un mail, un SMS… vraiment toutes les données possibles ;
// juste un bouton Télécharger le CSV »).
//
// Une ligne par appel (AppelAgent), du plus récent au plus ancien, toutes ses données telles qu'elles sont gardées
// (transcription comprise) ; puis ce qui s'y rattache : l'agent appelé (sa fiche), son agence, la séance du mode appel,
// les mails et SMS préparés ou envoyés, l'enregistrement d'écran, les rappels. Une colonne par champ rencontré : un
// champ ajouté plus tard au modèle apparaît tout seul. Les listes et les objets s'écrivent en JSON dans leur cellule.
// Séparateur « ; » et BOM UTF-8 : Excel l'ouvre en français sans réglage. Aucun appel au modèle.

import { Records } from './db.js';

const cellule = (v) => {
  if (v === null || v === undefined) return '';
  const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** Pure : des objets à plat (clé → valeur) en CSV, les colonnes de `premieres` d'abord, puis les autres dans l'ordre vu. */
export function enCsv(lignes, premieres = []) {
  const colonnes = [...premieres];
  const vues = new Set(colonnes);
  for (const l of lignes) for (const k of Object.keys(l)) if (!vues.has(k)) { vues.add(k); colonnes.push(k); }
  const corps = [colonnes.map(cellule).join(';'), ...lignes.map((l) => colonnes.map((c) => cellule(l[c])).join(';'))];
  return `\uFEFF${corps.join('\r\n')}\r\n`;
}

const prefixer = (o, p) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [`${p}${k}`, v]));

/** Pure : les lignes, une par appel, avec ce qui s'y rattache. `donnees` : les listes de la base (injectées pour les tests). */
export function lignesAppels({ appels = [], agents = [], agences = [], seances = [], mails = [], ecrans = [], rappels = [] } = {}) {
  const parId = (l) => new Map(l.map((x) => [x.id, x]));
  const A = parId(agents);
  const G = parId(agences);
  const S = parId(seances);
  const grouper = (l) => { const m = new Map(); for (const x of l) if (x.appel_id) { if (!m.has(x.appel_id)) m.set(x.appel_id, []); m.get(x.appel_id).push(x); } return m; };
  const M = grouper(mails);
  const E = grouper(ecrans);
  const R = grouper(rappels);
  return [...appels].sort((a, b) => String(b.le || b.created_date || '').localeCompare(String(a.le || a.created_date || ''))).map((x) => {
    const agent = A.get(x.agent_id) || null;
    const agence = G.get(x.agence_id || agent?.agence_id) || null;
    const seance = S.get(x.session_id || x.seance_id) || null;
    const lies = M.get(x.id) || [];
    const sms = lies.filter((m) => m.genre === 'sms');
    const mailsDe = lies.filter((m) => m.genre !== 'sms');
    const ecran = E.get(x.id) || [];
    return {
      ...prefixer(x, 'appel_'),
      mail_prepare: mailsDe.length ? 'oui' : 'non',
      mail_envoye: mailsDe.some((m) => m.etat === 'envoye' || m.envoye_le) ? 'oui' : 'non',
      mail_a: mailsDe.map((m) => m.a).filter(Boolean).join(', '),
      mail_objet: mailsDe.map((m) => m.objet).filter(Boolean).join(' | '),
      mail_corps: mailsDe.map((m) => m.corps).filter(Boolean).join('\n---\n'),
      mail_etat: mailsDe.map((m) => m.etat).filter(Boolean).join(', '),
      mails_complets: mailsDe.length ? mailsDe : null,
      sms_prepare: sms.length ? 'oui' : 'non',
      sms_envoye: sms.some((m) => m.etat === 'envoye' || m.envoye_le) ? 'oui' : 'non',
      sms_a: sms.map((m) => m.a).filter(Boolean).join(', '),
      sms_texte: sms.map((m) => m.corps).filter(Boolean).join('\n---\n'),
      sms_complets: sms.length ? sms : null,
      ecran_enregistre: ecran.length ? 'oui' : 'non',
      ecran_duree_s: ecran[0]?.duree_s ?? null,
      rappels: (R.get(x.id) || []).length ? R.get(x.id) : null,
      ...prefixer(agent, 'agent_'),
      ...prefixer(agence, 'agence_'),
      ...prefixer(seance, 'seance_'),
    };
  });
}

/** Le CSV de tous les appels, lu dans la base. */
export function csvAppels() {
  const lire = (e) => { try { return Records.list(e); } catch { return []; } };
  const lignes = lignesAppels({
    appels: lire('AppelAgent'), agents: lire('AgentImmo'), agences: lire('AgenceProspect'), seances: lire('SessionAppel'),
    mails: lire('ProspectionMail'), ecrans: lire('EnregistrementEcran'), rappels: lire('RappelEntrant'),
  });
  return { csv: enCsv(lignes, ['appel_le', 'appel_par', 'appel_agent', 'appel_issue', 'appel_duree_s', 'appel_resume', 'appel_transcription_gardee']), n: lignes.length };
}
