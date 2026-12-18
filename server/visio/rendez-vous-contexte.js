// La lecture complète d'un rendez-vous (17 déc. 2026, Jules : « il faut beaucoup plus de détails partout ; les cases
// super remplies, avec le plus d'informations possible ; on voit budget, un chiffre, et dès qu'on clique dessus on doit
// voir ce qui s'est dit exactement » ; « sur chaque projet présenté, ce qui s'est dit »). Elle remplace la lecture des
// seules notes (gemini-fiche.js) : Haiku lit les notes ET la transcription d'un rendez-vous relié à un client de Twenty,
// et rend, pour chaque case de la fiche Twenty dont il a été question, la valeur, ce qui s'est dit, la phrase exacte et le
// moment ; pour chaque projet présenté, l'avis du client, ce qui s'en est dit, la phrase et le moment.
// - Klocka garde tout sur la fiche du client (FicheDossier `dits`) : un clic sur une case le montre, rendez-vous par rendez-vous.
// - Twenty : la valeur va dans les cases vides seulement ; une case déjà remplie n'est jamais réécrite.
// - Le résumé de la fiche n'est écrit que s'il n'y en a pas (le résumé existant reste tel quel).
// Une lecture par rendez-vous, jamais deux (`contexte_lu`).

import { Records, Meta } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'SeanceVisio';
const PLAFOND_TRANSCRIPTION = 90000;
// Les cases que la lecture ne touche pas : l'identité, le rangement, ce que Monday ou l'équipe tient.
const HORS = new Set(['name', 'eMail', 'telephone', 'personnes', 'groupe', 'mondayGroupe', 'mondayId', 'mondayCreeLe', 'linkToTestPropriete', 'entrepriseFicheId',
  'deplacerVers', 'position', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'deletedAt', 'searchVector', 'id', 'statutClient', 'mandatSigne', 'source', 'formationLcdi']);
const TYPES_LUS = new Set(['TEXT', 'NUMBER', 'SELECT', 'MULTI_SELECT', 'BOOLEAN', 'RICH_TEXT']);

export const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string', description: 'Le client en 4 à 8 phrases' },
    champs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          champ: { type: 'string', description: 'Le nom technique de la case' },
          valeur: { type: 'string', description: 'La valeur à mettre dans la case' },
          dit: { type: 'string', description: "Ce qui s'est dit sur ce point, précis et complet, 1 à 4 phrases" },
          citation: { type: 'string', description: 'La phrase exacte de la transcription, mot pour mot' },
          moment: { type: 'string', description: 'HH:MM:SS dans la transcription' },
        },
        required: ['champ', 'valeur', 'dit', 'citation', 'moment'],
      },
    },
    projets: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          projet_id: { type: ['string', 'null'] },
          nom: { type: 'string' },
          avis: { type: 'string', enum: ['intéressé', 'réservé', 'pas intéressé', 'à revoir'] },
          dit: { type: 'string', description: "Ce qui s'en est dit : ses chiffres, ses points forts, les questions et réserves du client, la suite" },
          citation: { type: 'string' },
          moment: { type: 'string' },
        },
        required: ['projet_id', 'nom', 'avis', 'dit', 'citation', 'moment'],
      },
    },
  },
  required: ['resume', 'champs', 'projets'],
};

const hms = (s) => { const x = Math.max(0, Math.round(Number(s) || 0)); return `${String(Math.floor(x / 3600)).padStart(2, '0')}:${String(Math.floor((x % 3600) / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const secondesDe = (m) => { const r = String(m || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); if (!r) return null; return r[3] != null ? Number(r[1]) * 3600 + Number(r[2]) * 60 + Number(r[3]) : Number(r[1]) * 60 + Number(r[2]); };
const propre = (v, max = 1200) => (typeof v === 'string' && v.trim() ? v.replace(/\s+—\s+/g, ', ').replace(/—/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max) : null);

/** Pure : la transcription d'une séance, une réplique par ligne avec son moment. */
export function transcriptionDatee(s, max = PLAFOND_TRANSCRIPTION) {
  const debut = Date.parse(s?.debut);
  const lignes = (s?.repliques || []).map((r) => {
    const sec = Number.isFinite(r.s) ? r.s : (Number.isFinite(debut) && Date.parse(r.t) ? (Date.parse(r.t) - debut) / 1000 : null);
    const nom = r.nom || (r.qui === 'client' ? s.client_nom || 'Client' : 'Klocka');
    return `${sec != null ? `[${hms(sec)}] ` : ''}${nom}: ${r.texte}`;
  });
  let t = lignes.join('\n');
  if (t.length > max) t = `${t.slice(0, Math.round(max * 0.6))}\n[…]\n${t.slice(-Math.round(max * 0.4))}`;
  return t;
}

/** Pure : les cases que la lecture peut remplir, avec leur valeur actuelle. */
export function casesLisibles(champs = [], ligne = {}) {
  return champs.filter((c) => c && c.modifiable !== false && TYPES_LUS.has(c.type) && !HORS.has(c.nom)).map((c) => ({
    nom: c.nom, libelle: c.libelle || c.nom, type: c.type, options: (c.options || []).map((o) => o.valeur), actuelle: ligne?.[c.nom] ?? null,
  }));
}

/** Pure : la consigne de Haiku. */
export function consigneContexte(s, { cases = [], projets = [], notes = '' } = {}) {
  const sorte = s.type === 'presentation' ? 'une présentation de projets immobiliers' : 'un appel de stratégie (découverte)';
  const lignesCases = cases.map((c) => `- ${c.nom} (« ${c.libelle} », ${c.type}${c.options.length ? ` parmi : ${c.options.join(', ')}` : ''})${c.actuelle != null && c.actuelle !== '' ? ` : aujourd'hui « ${String(typeof c.actuelle === 'object' ? JSON.stringify(c.actuelle) : c.actuelle).slice(0, 200)} »` : ' : vide'}`).join('\n');
  const lignesProjets = projets.map((p) => `- ${p.id} : ${p.titre}${p.ville ? `, ${p.ville}` : ''}${p.prix ? `, ${p.prix} €` : ''}${p.locataire ? `, loué à ${p.locataire}` : ''}`).join('\n');
  return `Tu lis un rendez-vous de Klocka (conseil en investissement dans les murs de commerce) avec le client ${s.client_nom || ''} : ${sorte}, le ${String(s.debut || '').slice(0, 10)}.
But : remplir sa fiche avec le PLUS d'informations possible, chacune prouvée par ce qui a été dit.

Les cases de sa fiche :
${lignesCases || '- (aucune)'}

${lignesProjets ? `Les projets qui lui ont été présentés (id : description) :\n${lignesProjets}\n\n` : ''}Les notes du rendez-vous :
${notes || '(aucune)'}

La transcription :
${transcriptionDatee(s)}

Rends :
- champs : une entrée pour CHAQUE case dont il a été question, même un peu. valeur : ce qu'il faut écrire dans la case (un nombre seul en euros pour un NUMBER, une option exacte de la liste pour un SELECT, sinon un texte complet et précis, plusieurs phrases si besoin). dit : ce qui s'est dit sur ce point, avec les nuances, les chiffres, les hésitations. citation : la phrase de la transcription, mot pour mot. moment : l'horodatage de la citation.
- projets : chaque projet ou bien dont on a parlé ; projet_id quand il est dans la liste, sinon null. dit : ses chiffres, ce qui a plu ou inquiété, les questions du client, ce qui a été convenu.
- resume : le client en 4 à 8 phrases simples : qui il est, ses moyens, ce qu'il cherche, où on en est, la suite.
Français simple, sans tiret long. N'invente rien : ce qui n'a pas été dit n'apparaît pas.`;
}

/** Pure : ce qu'on écrit dans Twenty : les cases vides seulement, à la forme du champ. */
export function ecrituresTwenty(lus = [], cases = []) {
  const par = new Map(cases.map((c) => [c.nom, c]));
  const out = {};
  for (const l of lus) {
    const c = par.get(l.champ);
    if (!c || out[c.nom] != null) continue;
    const vide = c.actuelle == null || c.actuelle === '' || c.actuelle === 0 || (Array.isArray(c.actuelle) && !c.actuelle.length);
    if (!vide) continue;
    const v = String(l.valeur ?? '').trim();
    if (!v) continue;
    if (c.type === 'NUMBER') { const n = Number(v.replace(/[^\d,.-]/g, '').replace(',', '.')); if (Number.isFinite(n) && n > 0) out[c.nom] = String(Math.round(n)); }
    else if (c.type === 'SELECT') { if (c.options.includes(v)) out[c.nom] = v; }
    else if (c.type === 'MULTI_SELECT') { const l2 = v.split(/[,;]/).map((x) => x.trim()).filter((x) => c.options.includes(x)); if (l2.length) out[c.nom] = l2.join(', '); }
    else if (c.type === 'BOOLEAN') { if (/^(oui|true|vrai)$/i.test(v)) out[c.nom] = 'true'; }
    else out[c.nom] = v.slice(0, 4000);
  }
  return out;
}

/** Pure : les dits d'une séance posés sur ceux de la fiche (ceux d'une même séance remplacés, le plus récent d'abord). */
export function fusionnerDits(avant = {}, s, lu) {
  const source = { seance_id: s.id, le: s.debut || null, sorte: s.type === 'presentation' ? 'Présentation' : 'Appel de stratégie', titre: s.titre_visio || null };
  const champs = {};
  for (const [nom, l] of Object.entries(avant.champs || {})) champs[nom] = (l || []).filter((x) => x.seance_id !== s.id);
  for (const c of lu.champs || []) {
    if (!c?.champ) continue;
    (champs[c.champ] ||= []).push({ ...source, valeur: propre(c.valeur, 4000), dit: propre(c.dit), citation: propre(c.citation, 600), s: secondesDe(c.moment) });
  }
  for (const nom of Object.keys(champs)) { champs[nom].sort((a, b) => String(b.le || '').localeCompare(String(a.le || ''))); if (!champs[nom].length) delete champs[nom]; }
  const projets = [...(avant.projets || []).filter((x) => x.seance_id !== s.id),
    ...(lu.projets || []).filter((p) => p?.nom).map((p) => ({ ...source, projet_id: p.projet_id || null, nom: propre(p.nom, 200), avis: propre(p.avis, 40), dit: propre(p.dit, 2000), citation: propre(p.citation, 600), s: secondesDe(p.moment) }))]
    .sort((a, b) => String(b.le || '').localeCompare(String(a.le || '')));
  return { champs, projets };
}

/** Les projets présentés au client : ceux qui portent son adresse. */
export function projetsDuClient(email) {
  const e = String(email || '').toLowerCase().trim();
  if (!e) return [];
  return Records.list('Project').filter((p) => [p.client_email, ...(p.client_emails || [])].some((x) => String(x || '').toLowerCase().trim() === e))
    .map((p) => ({ id: p.id, titre: p.titre || 'Projet', ville: p.ville_secteur_champ1 || String(p.adresse_complete || '').split(',').slice(-1)[0]?.trim() || null, prix: Number(p.prix_acquisition) || null, locataire: p.nom_locataire || null }))
    .slice(0, 40);
}

/**
 * Lit un rendez-vous et remplit la fiche de son client. `lire(prompt)` : le modèle (tests) ; `crm` : `{ champs(), ligne(id),
 * ecrire(id, champ, valeur) }` (tests). Rend `{ ok, fait, cout, twenty: [cases écrites], champs, projets }`.
 */
export async function lireRendezVousComplet(seanceId, user = null, { lire = null, crm = null, maintenant = new Date() } = {}) {
  const s = Records.get(ENTITE, String(seanceId || ''));
  if (!s || s.etat === 'abandonnee') return { ok: false, error: 'Rendez-vous introuvable.' };
  if (s.contexte_lu) return { ok: true, fait: false, raison: 'deja' };
  if (!s.client_twenty_id) return { ok: true, fait: false, raison: 'sans client' };
  if (!(s.repliques || []).length && !s.notes) return { ok: true, fait: false, raison: 'vide' };
  const qui = { email: user?.email || s.importe_par || s.par, admin: true };
  const C = crm || {
    champs: async () => (await import('../crm/ecran.js')).champsDuTableau(qui, 'clients'),
    ligne: async (id) => (await import('../twenty.js')).lire('clientsListe', id),
    ecrire: async (id, champ, valeur) => (await import('../crm/ecran.js')).changer(qui, 'clients', id, champ, valeur),
  };
  const [champs, ligne] = await Promise.all([C.champs().catch(() => []), C.ligne(s.client_twenty_id).catch(() => null)]);
  const cases = casesLisibles(champs, ligne || {});
  // Les projets à reconnaître dans le rendez-vous : tous ceux qu'on sait présentés (18 déc. 2026 : toutes ses adresses de
  // Twenty, son compte, le journal des assignations, ses offres), plus ceux de son adresse principale comme avant.
  const email = ligne?.eMail?.primaryEmail || s.contact?.email || null;
  let projets = projetsDuClient(email);
  try {
    const O = await import('../fiche-dossier/ou-on-en-est.js');
    const emails = O.adressesDuClient({ cle: `twenty:clients:${s.client_twenty_id}`, twentyId: s.client_twenty_id, emails: [email, ...(ligne?.eMail?.additionalEmails || [])] });
    const connus = new Set(projets.map((p) => p.id));
    for (const x of await O.projetsDuClient({ emails })) {
      const p = connus.has(x.id) ? null : Records.get('Project', x.id);
      if (p) projets.push({ id: p.id, titre: p.titre || 'Projet', ville: p.ville_secteur_champ1 || String(p.adresse_complete || '').split(',').slice(-1)[0]?.trim() || null, prix: Number(p.prix_acquisition) || null, locataire: p.nom_locataire || null });
    }
    projets = projets.slice(0, 40);
  } catch { /* la liste d'avant suffit */ }
  const { texteDesNotes } = await import('./gemini-fiche.js');
  const prompt = consigneContexte(s, { cases, projets, notes: texteDesNotes(s) });
  const appeler = lire || (async (p) => {
    const { invokeLLM } = await import('../llm.js');
    const { mesurer } = await import('../llm-couts.js');
    const m = await mesurer({ operation: 'lecture complète d’un rendez-vous (Haiku)', par: user?.email || null, sur: s.id },
      () => invokeLLM({ prompt: p, response_json_schema: SCHEMA, modele: MODELE_LEGER, max_tokens: 6000 }));
    return { r: m.resultat, cout: m.consommation?.cout || 0 };
  });
  const { r, cout } = await appeler(prompt);
  const nomsCases = new Set(cases.map((c) => c.nom));
  const ids = new Set(projets.map((p) => p.id));
  const lu = {
    champs: (Array.isArray(r?.champs) ? r.champs : []).filter((c) => nomsCases.has(c?.champ)),
    projets: (Array.isArray(r?.projets) ? r.projets : []).map((p) => ({ ...p, projet_id: ids.has(p?.projet_id) ? p.projet_id : null })),
  };
  // La fiche de Klocka : tout ce qui s'est dit, case par case et projet par projet ; le résumé s'il n'y en a pas.
  const { fiche } = await import('../fiche-dossier/modele.js');
  const f = fiche(`twenty:clients:${s.client_twenty_id}`, { genre: 'client', nom: s.client_nom });
  const patch = { dits: fusionnerDits(f.dits || {}, s, lu), maj_le: maintenant.toISOString() };
  const resume = propre(r?.resume, 3000);
  if (resume && !String(f.resume || '').trim()) Object.assign(patch, { resume, resume_source: 'haiku-rendez-vous', resume_points: null });
  Records.update('FicheDossier', f.id, patch);
  // Twenty : les cases vides seulement.
  const ecrits = [];
  for (const [champ, valeur] of Object.entries(ecrituresTwenty(lu.champs, cases))) {
    try { await C.ecrire(s.client_twenty_id, champ, valeur); ecrits.push(champ); } catch (e) { console.warn('[rendez-vous] Twenty', champ, e?.message || e); }
  }
  const bilan = { le: maintenant.toISOString(), cout: Math.round((cout || 0) * 10000) / 10000, champs: lu.champs.length, projets: lu.projets.length, twenty: ecrits };
  Records.update(ENTITE, s.id, { contexte_lu: bilan });
  return { ok: true, fait: true, ...bilan };
}

/** Ce qui s'est dit sur la fiche d'un client : par case, par projet. */
export function ditsDuClient(twentyId) {
  const f = Records.findBy('FicheDossier', 'cle', `twenty:clients:${String(twentyId || '')}`);
  return { champs: f?.dits?.champs || {}, projets: f?.dits?.projets || [] };
}

/**
 * Le rattrapage (17 déc. 2026) : chaque rendez-vous relié à un client de Twenty et pas encore lu en entier, l'un après
 * l'autre, une pause entre deux, arrêt au plafond. Rend { faits, sautes, cout, arrete, total }.
 */
export async function rattraper({ plafond = 3, pause = 800, lire = null, crm = null } = {}) {
  const liste = Records.list(ENTITE).filter((s) => !s.essai && s.etat !== 'abandonnee' && s.client_twenty_id && !s.contexte_lu && ((s.repliques || []).length || s.notes))
    .sort((a, b) => String(a.debut || '').localeCompare(String(b.debut || '')));
  let cout = 0, faits = 0, sautes = 0, arrete = false;
  for (const s of liste) {
    if (cout >= plafond) { arrete = true; break; }
    try { const r = await lireRendezVousComplet(s.id, null, { lire, crm }); if (r.fait) { faits++; cout += r.cout || 0; } else sautes++; } catch (e) { sautes++; console.warn('[rendez-vous] rattrapage', s.id, e?.message || e); }
    if (pause) await new Promise((ok) => setTimeout(ok, pause));
  }
  return { faits, sautes, cout: Math.round(cout * 10000) / 10000, arrete, total: liste.length };
}

const CLE_RATTRAPAGE = 'rendez-vous.lecture_complete_17dec';
/** En ligne seulement, une seule fois (Meta), 60 s après le démarrage : les rendez-vous déjà importés, plafond 3 $. */
export function lancerRattrapageUneFois() {
  if (process.env.NODE_TEST_CONTEXT || !process.env.RENDER || Meta.get(CLE_RATTRAPAGE)) return false;
  Meta.set(CLE_RATTRAPAGE, JSON.stringify({ lance_le: new Date().toISOString() }));
  setTimeout(() => {
    rattraper()
      .then((r) => { Meta.set(CLE_RATTRAPAGE, JSON.stringify({ ...r, fini_le: new Date().toISOString() })); console.log('[rendez-vous] rattrapage', JSON.stringify(r)); })
      .catch((e) => console.error('[rendez-vous] rattrapage', e?.message || e));
  }, 60_000);
  return true;
}

// Relier après coup les rendez-vous restés sans client (18 déc. 2026, Jules : « plein de clients pas remplis
// complètement » ; 39 rendez-vous reliés sur 300) : une fois, en ligne, sans IA. Leur lecture par Haiku (ce qui remplit
// la fiche) : accord de Jules le 18 déc. (plafond 3 $), voir lancerLectureDesReliesUneFois.
export const CLE_RELIER = 'rendez-vous.relier_18dec';

export function lancerRelienceUneFois() {
  if (process.env.NODE_TEST_CONTEXT || !process.env.RENDER || Meta.get(CLE_RELIER)) return false;
  Meta.set(CLE_RELIER, JSON.stringify({ lance_le: new Date().toISOString() }));
  setTimeout(() => {
    import('./gemini.js').then((g) => g.relierRendezVous())
      .then(({ relies, restes }) => { Meta.set(CLE_RELIER, JSON.stringify({ relies, restes, fini_le: new Date().toISOString() })); console.log('[rendez-vous] reliés', JSON.stringify({ relies, restes })); })
      .catch((e) => console.error('[rendez-vous] reliés', e?.message || e));
  }, 45_000);
  return true;
}

// La lecture par Haiku des rendez-vous reliés le 18 déc. (41 en ligne), une fois, plafond 3 $ : accord de Jules le
// 18 déc. 2026 (« Vas-y »). Même rattrapage que le 17 : seuls les reliés pas encore lus.
const CLE_LECTURE_RELIES = 'rendez-vous.lecture_relies_18dec';
export function lancerLectureDesReliesUneFois() {
  if (process.env.NODE_TEST_CONTEXT || !process.env.RENDER || Meta.get(CLE_LECTURE_RELIES)) return false;
  Meta.set(CLE_LECTURE_RELIES, JSON.stringify({ lance_le: new Date().toISOString() }));
  setTimeout(() => {
    rattraper({ plafond: 3 })
      .then((r) => { Meta.set(CLE_LECTURE_RELIES, JSON.stringify({ ...r, fini_le: new Date().toISOString() })); console.log('[rendez-vous] lecture des reliés', JSON.stringify(r)); })
      .catch((e) => console.error('[rendez-vous] lecture des reliés', e?.message || e));
  }, 90_000);
  return true;
}

// La lecture d'un rendez-vous relié à la main (18 déc. 2026, Jules : « vas-y ») : tout de suite, tant que le total de ces
// lectures reste sous 3 $ ; au-delà, le rendez-vous reste relié, sans lecture, et l'écran le dit.
const CLE_A_LA_MAIN = 'rendez-vous.lecture_a_la_main_18dec';
export const PLAFOND_A_LA_MAIN = 3;
export async function lireApresRelier(id, user, { lire = null, crm = null } = {}) {
  const total = Number(JSON.parse(Meta.get(CLE_A_LA_MAIN) || '{}').cout) || 0;
  if (total >= PLAFOND_A_LA_MAIN) return { ok: true, fait: false, raison: 'plafond' };
  try {
    const r = await lireRendezVousComplet(id, user, { lire, crm });
    if (r.fait) Meta.set(CLE_A_LA_MAIN, JSON.stringify({ cout: Math.round((total + (r.cout || 0)) * 10000) / 10000, le: new Date().toISOString() }));
    return r;
  } catch (e) { return { ok: false, error: e?.message || 'Lecture impossible.' }; }
}
