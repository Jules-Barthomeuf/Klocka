// La voix (16 déc. 2026) : une phrase que le code n'explique pas, comprise par Haiku (server/voix-comprendre.js).
// Réservée à l'équipe ; chaque appel est compté sous « voix comprendre ».
import fs from 'node:fs';
import path from 'node:path';
import { currentUser, ok, wrap } from '../contexte.js';
import { DATA_DIR } from '../db.js';

// Le journal de la voix (16 déc. 2026, Jules : « ça ne marche pas, c'est quoi le processus ? ») : chaque phrase entendue,
// ce que l'écran en a fait, où. Lu par `npm run journal:voix` ; les ratés deviennent des lignes du banc (voix-banc.json).
export const JOURNAL_VOIX = path.join(DATA_DIR, 'voix-journal.jsonl');
const court = (v, n) => String(v ?? '').slice(0, n);
// Jamais de son ni de contenu de mail : la phrase dite, la réponse, les libellés et les titres seulement. Gardé 7 jours.
const GARDE_MS = 7 * 24 * 3600e3;
let elague = 0;
/** Retire les lignes de plus de 7 jours (une fois par heure au plus, à l'écriture). */
export function elaguerJournalVoix(maintenant = Date.now(), fichier = JOURNAL_VOIX) {
  if (!fs.existsSync(fichier)) return 0;
  const lignes = fs.readFileSync(fichier, 'utf8').split('\n').filter(Boolean);
  const gardees = lignes.filter((l) => { try { return maintenant - Date.parse(JSON.parse(l).le) < GARDE_MS; } catch { return false; } });
  if (gardees.length !== lignes.length) fs.writeFileSync(fichier, gardees.length ? `${gardees.join('\n')}\n` : '');
  return lignes.length - gardees.length;
}
const nombre = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
/** La ligne du journal, propre et bornée (pure). */
export function ligneJournalVoix(b = {}, par = null, le = new Date().toISOString()) {
  const valeur = (v) => (v === null || v === undefined ? null : typeof v === 'number' ? v : court(v, 80));
  return {
    le, par, source: court(b.source, 12), ou: court(b.ou, 200), dit: court(b.dit, 500), fait: court(b.fait, 500),
    delai_ms: nombre(b.delai_ms),
    famille: court(b.famille, 20) || null,
    decideur: ['code', 'haiku'].includes(b.decideur) ? b.decideur : null,
    cibles: (Array.isArray(b.cibles) ? b.cibles : []).slice(0, 6).map((c) => ({ nom: court(c?.titre || c?.libelle, 120), ...(c?.genre ? { genre: court(c.genre, 12) } : {}), ...(nombre(c?.score) !== null ? { score: nombre(c.score) } : {}) })),
    ...(b.champ ? { champ: { libelle: court(b.champ.libelle, 120), avant: valeur(b.champ.avant), apres: valeur(b.champ.apres) } } : {}),
  };
}

export function monterVoix(app) {
  app.post('/api/voix/comprendre', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    if (user.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    const demande = req.body || {};
    if (!String(demande.phrase || '').trim()) { res.status(400).json({ error: 'Phrase vide.' }); return; }
    const { comprendreVoix } = await import('../voix-comprendre.js');
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: 'voix comprendre', par: user.email || null }, () => comprendreVoix(demande));
    ok(res, resultat);
  }));

  // La voix de Klock, Callirrhoe (server/voix-klock.js) : l'équipe seule ; le mandataire garde la voix de son navigateur.
  app.post('/api/voix/klock', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    if (user.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    const { direAvecCallirrhoe, coutVoix, texteVoix, MODELE_TTS } = await import('../voix-klock.js');
    const { mesurer, enregistrerUsage } = await import('../llm-couts.js');
    try {
      const { resultat } = await mesurer({ operation: 'voix de Klock', par: user.email || null }, async () => {
        const r = await direAvecCallirrhoe(req.body?.texte);
        if (r.nouveau) enregistrerUsage(MODELE_TTS, { cout_usd: coutVoix(texteVoix(req.body?.texte)) });
        return r;
      });
      ok(res, { audio: resultat.audio });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  }));

  app.post('/api/voix/journal', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    if (user.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    const b = req.body || {};
    if (!String(b.dit || '').trim()) { ok(res, { ok: true }); return; }
    if (Date.now() - elague > 3600e3) { elague = Date.now(); try { elaguerJournalVoix(); } catch { /* le journal reste */ } }
    fs.appendFile(JOURNAL_VOIX, `${JSON.stringify(ligneJournalVoix(b, user.email || null))}\n`, () => {});
    ok(res, { ok: true });
  }));
}
