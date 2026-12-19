// Paul AI (19 déc. 2026, Jules : « un clone de Paul qui a tout le contexte et prend les mêmes décisions »). Le corpus :
// les rendez-vous de l'équipe (SeanceVisio, notes et transcriptions Gemini ou visios enregistrées), servis en lecture
// seule au clone (clé `x-klocka-clone`) pour que Claude les lise sur l'abonnement de Jules, sans aucun appel d'IA payant.
import { Records } from '../db.js';

const court = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/**
 * Les rendez-vous qui ont une transcription, du plus récent au plus ancien, par pages.
 * Rend `{ total, rendez_vous: [{ id, titre, client, debut, source, parle_paul, resume, repliques: [{ qui, nom, texte }] }] }`.
 * `paul: true` ne garde que ceux où Paul parle.
 */
export function rendezVousPour({ offset = 0, limite = 20, paul = false } = {}) {
  const lim = Math.min(Math.max(Number(limite) || 20, 1), 50);
  const debut = Math.max(Number(offset) || 0, 0);
  const tous = Records.list('SeanceVisio')
    .filter((s) => Array.isArray(s.repliques) && s.repliques.length > 1)
    .map((s) => ({ s, parle_paul: s.repliques.some((r) => r?.qui === 'paul' || /paul de zulueta/i.test(String(r?.nom || ''))) }))
    .filter((x) => !paul || x.parle_paul)
    .sort((a, b) => String(b.s.debut || '').localeCompare(String(a.s.debut || '')));
  return {
    total: tous.length,
    rendez_vous: tous.slice(debut, debut + lim).map(({ s, parle_paul }) => ({
      id: s.id,
      titre: s.titre_visio || null,
      client: s.client_nom || null,
      debut: s.debut || null,
      source: s.source || null,
      parle_paul,
      resume: typeof s.resume === 'string' ? s.resume : s.resume ? JSON.stringify(s.resume) : null,
      repliques: s.repliques.map((r) => ({ qui: r?.qui || null, nom: court(r?.nom, 60) || null, texte: String(r?.texte || '') })),
    })),
  };
}
