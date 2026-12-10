// Le résumé d'un client par l'IA, en tête de sa fiche dans Suivi > Clients (10 déc. 2026, Jules : « lorsqu'on ouvre un
// client, un résumé IA de sa session avec l'analyse de l'IA » ; « je veux mettre le processus à 2 centimes »).
//
// Le dossier du client (ses visites page par page, ses réglages du simulateur, ses questions à l'IA mot pour mot) est
// mis en texte par le code, coupé à 14 000 signes, puis lu par Sonnet 5.5 en une demande courte : environ 4 000 jetons
// lus et 700 écrits au plus, soit 1,5 centime de dollar, sous les 2 centimes voulus. Le résumé est gardé : il ne se
// refait que si le client a bougé depuis (une visite, une page, une question). Jamais de tâche de fond : il se fait à
// l'ouverture de la fiche, par un admin.

import { Records } from './db.js';
import { visites, echangesIA } from './visites-clients.js';

const ENTITE = 'ResumeClient';
export const MODELE_RESUME = (process.env.RESUME_CLIENT_MODELE || 'claude-sonnet-5-5').trim();
export const SIGNES_MAX = 14000;
const SORTIE_MAX = 700;

const date = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
};
const duree = (s) => { const n = Math.round(Number(s) || 0); return n < 60 ? `${n} s` : `${Math.round(n / 60)} min`; };
const court = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };

/** Ce que le client a fait, de quoi signer le résumé (un résumé gardé reste bon tant que la signature ne change pas). */
export function activiteDe(par) {
  const email = String(par || '').toLowerCase();
  const vs = visites({ par: email, limite: 60 });
  const sessions = Records.list('SessionSimulateur').filter((s) => String(s.par || '').toLowerCase() === email)
    .sort((a, b) => String(b.ouverte_le).localeCompare(String(a.ouverte_le))).slice(0, 40);
  const echanges = echangesIA(email);
  const dernier = [...vs.map((v) => v.vu_le), ...sessions.map((s) => s.vu_le), ...echanges.map((e) => e.le)].filter(Boolean).sort().pop() || '';
  const pages = vs.reduce((n, v) => n + (v.pages || []).length, 0);
  return { email, nom: vs[0]?.nom || sessions[0]?.nom || email, visites: vs, sessions, echanges, signature: `${dernier}|${vs.length}|${pages}|${sessions.length}|${echanges.length}` };
}

/** Pure : le dossier du client en texte, le plus récent d'abord, coupé à `max` signes. */
export function dossierTexte({ nom, visites: vs = [], sessions = [], echanges = [] }, max = SIGNES_MAX) {
  const l = [`Client : ${nom}`];
  if (echanges.length) {
    l.push('', `Ses questions aux IA de la plateforme (${echanges.length}, de la plus récente à la plus ancienne) :`);
    for (const e of [...echanges].reverse().slice(0, 40)) l.push(`- ${date(e.le)} · ${e.ou}${e.projet ? ` (${court(e.projet, 60)})` : ''} : « ${court(e.question, 400)} » → réponse : ${court(e.reponse, 220)}`);
  }
  if (sessions.length) {
    l.push('', 'Le simulateur de rentabilité :');
    for (const s of sessions.slice(0, 15)) {
      const onglets = Object.entries(s.temps_vues || {}).filter(([, t]) => t >= 5).sort((a, b) => b[1] - a[1]).map(([v, t]) => `${v} ${duree(t)}`).join(', ');
      const reglages = (s.reglages || []).slice(-12).map((r) => r.texte).join(' ; ');
      l.push(`- ${date(s.ouverte_le)}${s.projet ? ` · ${court(s.projet, 60)}` : ''} · ${duree(s.actif_s)} actif${onglets ? ` · onglets : ${onglets}` : ''}${reglages ? ` · réglages changés : ${reglages}` : ''}`);
    }
  }
  if (vs.length) {
    l.push('', 'Ses visites, page par page (temps actif) :');
    for (const v of vs.slice(0, 25)) {
      const pages = (v.pages || []).map((p) => `${p.page} ${duree(p.actif_s)}`).join(' → ');
      l.push(`- ${date(v.debut)} · ${duree(v.actif_s)} actif : ${court(pages, 500) || 'aucune page notée'}`);
    }
  }
  const texte = l.join('\n');
  return texte.length > max ? `${texte.slice(0, max)}\n[…coupé]` : texte;
}

const SCHEMA = {
  type: 'object',
  properties: {
    resume: { type: 'string', description: "Trois à cinq phrases : ce qu'il a regardé, ce qui l'a retenu, ce qu'il cherche." },
    inquietudes: { type: 'array', items: { type: 'string' }, description: 'Ses inquiétudes probables, une par élément, courtes (prix, locataire, financement…).' },
    interet: { type: 'string', enum: ['froid', 'tiède', 'chaud'] },
    pourquoi_interet: { type: 'string', description: "Une phrase : ce qui fonde ce niveau d'intérêt." },
    accroche: { type: 'string', description: "La phrase pour ouvrir l'appel avec lui, au vouvoiement, naturelle, sans dire qu'on a vu son écran." },
  },
  required: ['resume', 'inquietudes', 'interet', 'pourquoi_interet', 'accroche'],
};

export function consigne(dossier) {
  return `Tu aides un conseiller de Klocka (investissement en murs commerciaux) à comprendre un client avant de l'appeler.
Voici ce que le client a fait sur la plateforme. Lis ses questions mot pour mot : ce qu'il demande et ce qu'il teste (baisser le prix, monter l'apport, simuler une vacance) dit ce qui l'inquiète. Le temps passé et les retours disent son intérêt.
Analyse en français, concret, sans jargon. Écris « probablement » quand tu déduis. N'invente rien qui ne soit pas dans le dossier. L'accroche ne doit jamais laisser deviner qu'on a suivi ses visites : elle part d'un sujet naturel pour un conseiller.

${dossier}`;
}

/** Le résumé gardé, s'il y en a un (sans rien demander au modèle). */
export function resumeGarde(par) {
  return Records.findBy(ENTITE, 'par', String(par || '').toLowerCase()) || null;
}

/**
 * Le résumé du client : le gardé s'il est à jour, sinon une demande à Sonnet (comptée « resume_client »).
 * `admin` : qui l'a demandé, pour le compte des coûts.
 */
export async function resumer(par, { admin = null, forcer = false } = {}) {
  const a = activiteDe(par);
  if (!a.visites.length && !a.sessions.length && !a.echanges.length) return { ok: false, error: "Rien à résumer : ce client n'a encore rien fait sur la plateforme." };
  const garde = resumeGarde(a.email);
  if (garde && !forcer && garde.signature === a.signature) return { ok: true, ...garde, a_jour: true };
  const { invokeLLM } = await import('./llm.js');
  const { mesurer } = await import('./llm-couts.js');
  const { resultat } = await mesurer({ operation: 'resume_client', par: admin }, () => invokeLLM({ prompt: consigne(dossierTexte(a)), response_json_schema: SCHEMA, modele: MODELE_RESUME, effort: 'low', max_tokens: SORTIE_MAX, reflexion: false }));
  const r = resultat || {};
  const champs = {
    par: a.email, signature: a.signature, le: new Date().toISOString(),
    resume: String(r.resume || '').slice(0, 1500),
    inquietudes: (Array.isArray(r.inquietudes) ? r.inquietudes : []).map((x) => String(x).slice(0, 160)).slice(0, 6),
    interet: ['froid', 'tiède', 'chaud'].includes(r.interet) ? r.interet : null,
    pourquoi_interet: String(r.pourquoi_interet || '').slice(0, 300),
    accroche: String(r.accroche || '').slice(0, 400),
  };
  const fait = garde ? Records.update(ENTITE, garde.id, champs) : Records.create(ENTITE, champs);
  return { ok: true, ...fait, a_jour: true };
}
