// Le Suivi de l'extension (29 nov. 2026, Jules : « mesurer pour moi le taux d'adoption », d'après une grille en trois
// parties). Adoption : utilisateurs actifs par semaine rapportés à l'équipe, rétention semaine après semaine, et la part
// des mails clients écrits avec l'extension. Qualité : brouillons envoyés presque tels quels, régénérations, pouces.
// Impact : heures gagnées par semaine, d'après le temps d'un mail sans et avec l'extension (saisis par Jules, après un
// chronométrage). Tout se lit dans ce qui est déjà gardé : les lignes d'usage de l'IA (CoutIA), les messages envoyés
// après un brouillon (MessageEnvoye, source extension), les pouces (AvisExtension) et les demandes (UsageExtension).

import { Records, Meta } from './db.js';

// Les gestes de l'extension, tels que server/llm-couts.js les nomme.
export const OPERATIONS = ["assistant de l'extension", "répondre depuis l'extension", 'suivre une visio', 'fiche de sortie visio', 'chat après une visio'];
const USAGE = 'UsageExtension';
const CLE_TEMPS = 'extension_temps_mail';
const bas = (v) => String(v || '').trim().toLowerCase();

/** Une demande à l'assistant de l'extension : réécrit-elle un brouillon déjà là, en a-t-elle posé un ? */
export function noterDemande(user, { canal = null, regeneration = false, brouillon_pose = false } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return null;
  return Records.create(USAGE, { par: bas(user.email), le: maintenant.toISOString(), canal: canal || null, regeneration: !!regeneration, brouillon_pose: !!brouillon_pose });
}

// --- Les semaines --------------------------------------------------------------------------------------------------

/** Pure : le lundi (AAAA-MM-JJ, UTC) de la semaine d'une date. */
export function lundiDe(iso) {
  const d = new Date(iso);
  const j = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - j)).toISOString().slice(0, 10);
}
const plusSemaines = (lundi, n) => new Date(Date.parse(`${lundi}T00:00:00Z`) + n * 7 * 86400000).toISOString().slice(0, 10);

/** Pure : les utilisateurs actifs de chaque semaine, des `semaines` dernières. */
export function actifsParSemaine(evenements = [], { semaines = 8, equipe = 0, maintenant = new Date() } = {}) {
  const fin = lundiDe(maintenant.toISOString());
  const liste = Array.from({ length: semaines }, (_, i) => plusSemaines(fin, i - semaines + 1));
  return liste.map((s) => {
    const qui = new Set(evenements.filter((e) => lundiDe(e.le) === s).map((e) => e.par));
    return { semaine: s, actifs: qui.size, taux: equipe ? Math.round((qui.size / equipe) * 100) : null };
  });
}

/**
 * Pure : la rétention. Une cohorte = ceux dont la première semaine d'usage est la même ; pour chacune, la part encore
 * active une, deux et trois semaines après. Une semaine pas encore arrivée reste vide (null).
 */
export function retention(evenements = [], { maintenant = new Date(), cohortes = 6 } = {}) {
  const semainesDe = new Map();
  for (const e of evenements) {
    if (!e.par || !e.le) continue;
    if (!semainesDe.has(e.par)) semainesDe.set(e.par, new Set());
    semainesDe.get(e.par).add(lundiDe(e.le));
  }
  const cetteSemaine = lundiDe(maintenant.toISOString());
  const parCohorte = new Map();
  for (const [par, s] of semainesDe) {
    const premiere = [...s].sort()[0];
    if (!parCohorte.has(premiere)) parCohorte.set(premiere, []);
    parCohorte.get(premiere).push({ par, s });
  }
  return [...parCohorte.keys()].sort().slice(-cohortes).map((debut) => {
    const gens = parCohorte.get(debut);
    const apres = [1, 2, 3].map((k) => {
      const s = plusSemaines(debut, k);
      if (s > cetteSemaine) return null;
      return Math.round((gens.filter((g) => g.s.has(s)).length / gens.length) * 100);
    });
    return { semaine: debut, personnes: gens.length, s1: apres[0], s2: apres[1], s3: apres[2] };
  });
}

// --- La qualité --------------------------------------------------------------------------------------------------

const mots = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]+/g) || [];
/** Pure : la part du brouillon retrouvée dans ce qui est parti (0 à 1), mot à mot, dans l'ordre (plus longue sous-suite). */
export function partGardee(brouillon, envoye) {
  const a = mots(brouillon).slice(0, 600);
  const b = mots(envoye).slice(0, 600);
  if (!a.length || !b.length) return 0;
  let prec = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    const cour = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j += 1) cour[j] = a[i - 1] === b[j - 1] ? prec[j - 1] + 1 : Math.max(prec[j], cour[j - 1]);
    prec = cour;
  }
  return prec[b.length] / Math.max(a.length, b.length);
}
// « Peu de modifications » : au moins 80 % du texte gardé tel quel.
export const SEUIL_ACCEPTE = 0.8;

/** Pure : brouillons envoyés presque tels quels, part réécrite en moyenne. */
export function acceptation(envois = []) {
  const avec = envois.filter((m) => m.initial && m.texte);
  if (!avec.length) return { envoyes: 0, acceptes: 0, taux: null, reecrit_moyen: null };
  const parts = avec.map((m) => partGardee(m.initial, m.texte));
  const acceptes = parts.filter((p) => p >= SEUIL_ACCEPTE).length;
  return { envoyes: avec.length, acceptes, taux: Math.round((acceptes / avec.length) * 100), reecrit_moyen: Math.round((1 - parts.reduce((x, y) => x + y, 0) / parts.length) * 100) };
}

/** Pure : régénérations rapportées aux brouillons écrits. */
export function regeneration({ demandes = [], reponses = 0 } = {}) {
  const regenerations = demandes.filter((d) => d.regeneration).length;
  const brouillons = reponses + demandes.filter((d) => d.brouillon_pose && !d.regeneration).length;
  return { brouillons, regenerations, par_brouillon: brouillons ? Math.round((regenerations / brouillons) * 100) / 100 : null };
}

// --- L'impact ------------------------------------------------------------------------------------------------------

export function tempsMail() {
  try { const t = JSON.parse(Meta.get(CLE_TEMPS) || 'null'); if (t) return t; } catch { /* rien de saisi */ }
  return { sans_min: null, avec_min: null, le: null, par: null };
}
export function poserTempsMail(user, { sans_min, avec_min } = {}, { maintenant = new Date() } = {}) {
  const n = (v) => (v === '' || v == null ? null : Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 240 ? Math.round(Number(v) * 10) / 10 : NaN);
  const sans = n(sans_min);
  const avec = n(avec_min);
  if (Number.isNaN(sans) || Number.isNaN(avec)) return { ok: false, error: 'Un temps en minutes, entre 0 et 240.' };
  const t = { sans_min: sans, avec_min: avec, le: maintenant.toISOString(), par: user?.email || null };
  Meta.set(CLE_TEMPS, JSON.stringify(t));
  return { ok: true, temps: t };
}
/** Pure : heures gagnées par semaine = mails de la semaine × (temps sans − temps avec). */
export function heuresGagnees(mailsParSemaine, { sans_min, avec_min } = {}) {
  if (sans_min == null || avec_min == null || mailsParSemaine == null) return null;
  return Math.round(((mailsParSemaine * (sans_min - avec_min)) / 60) * 10) / 10;
}

// --- Le tout -------------------------------------------------------------------------------------------------------

export async function suivi({ jours = 30, maintenant = new Date() } = {}) {
  const depuis = new Date(maintenant.getTime() - jours * 86400000).toISOString();
  let equipe = [];
  try { equipe = (await import('./fiche-dossier/modele.js')).equipe(); } catch { /* sans la liste, pas de taux */ }
  const taille = equipe.length || null;
  const usageIa = Records.list('CoutIA').filter((l) => OPERATIONS.includes(l.operation) && l.par);
  const envois = Records.list('MessageEnvoye').filter((m) => m.source === 'extension');
  const avis = Records.list('AvisExtension');
  const demandes = Records.list(USAGE);
  // Une activité, c'est un geste de l'extension, quel qu'il soit.
  const evenements = [...usageIa, ...envois, ...avis, ...demandes].map((e) => ({ par: bas(e.par), le: e.le })).filter((e) => e.par && e.le);
  const dans = (x) => (x.le || '') >= depuis;
  const { bilanDe } = await import('./extension-avis.js');
  const semaines = actifsParSemaine(evenements, { semaines: 8, equipe: taille || 0, maintenant });
  const mails = envois.filter((m) => m.canal === 'mail');
  const mailsSemaine = mails.filter((m) => lundiDe(m.le) === lundiDe(maintenant.toISOString())).length;
  // Les mails de la période ramenés à une semaine, pour l'impact.
  const mailsParSemaine = Math.round((mails.filter(dans).length / Math.max(1, jours / 7)) * 10) / 10;
  const temps = tempsMail();
  return {
    jours, equipe: taille,
    adoption: {
      actifs_semaine: semaines.at(-1)?.actifs || 0, taux_semaine: semaines.at(-1)?.taux ?? null, semaines,
      retention: retention(evenements, { maintenant }),
      // La part des mails clients écrits avec l'extension : le total des mails envoyés n'est pas encore lu (il faudrait
      // compter les envoyés de chaque boîte). Le numérateur seul, en attendant.
      penetration: { avec_extension: mails.filter(dans).length, total: null, taux: null, a_brancher: 'Le total des mails clients envoyés n’est pas encore compté : il faut lire les envoyés de chaque boîte Gmail connectée.' },
    },
    qualite: {
      acceptation: acceptation(envois.filter(dans)),
      regeneration: regeneration({ demandes: demandes.filter(dans), reponses: usageIa.filter((l) => l.operation === "répondre depuis l'extension" && dans(l)).length }),
      avis: bilanDe(avis, { jours, maintenant }),
    },
    impact: {
      temps, mails_semaine: mailsSemaine, mails_par_semaine: mailsParSemaine, heures_semaine: heuresGagnees(mailsParSemaine, temps),
      minutes_semaine: temps.sans_min == null || temps.avec_min == null ? null : Math.round(mailsParSemaine * (temps.sans_min - temps.avec_min)),
    },
  };
}
