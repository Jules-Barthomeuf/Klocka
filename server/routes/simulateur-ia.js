// La route de l'IA du simulateur (5 déc. 2026) : la demande et l'état du simulateur entrent, les changements de réglages
// sortent (server/simulateur-ia.js). Réservée aux comptes connectés ; chaque appel est compté (llm-couts.js).
import { currentUser, ok, wrap } from '../contexte.js';
import { incarnePar } from '../sessions.js';

export function monterSimulateurIA(app) {
  app.post('/api/simulateur/ia', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    const { message, etat = {}, historique = [], chiffres = {}, contexte = {} } = req.body || {};
    if (!String(message || '').trim()) { res.status(400).json({ error: 'Écrivez une demande.' }); return; }
    const { demanderSimulateurIA } = await import('../simulateur-ia.js');
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: 'simulateur', par: user.presentation?.par || user.email || null }, () => demanderSimulateurIA({ message, etat, chiffres, contexte, historique: Array.isArray(historique) ? historique : [] }));
    // Le suivi des clients (Suivi > Simulateur) : la question et la réponse, mot pour mot ; jamais une session « en tant que » ni une présentation.
    if (!incarnePar(req) && !user.presentation) {
      const { noterEchange } = await import('../simulateur-suivi.js');
      noterEchange(user, req.body?.session, message, resultat?.reponse);
    }
    ok(res, resultat);
  }));

  // L'ouverture du simulateur et les vues regardées, par les comptes hors équipe (server/simulateur-suivi.js).
  app.post('/api/simulateur/activite', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || incarnePar(req)) { ok(res, { suivi: false }); return; }
    const { noterActivite } = await import('../simulateur-suivi.js');
    const s = noterActivite(user, req.body || {});
    ok(res, { suivi: !!s });
  }));

  // Pour l'équipe : ce qui s'est passé depuis la dernière lecture (la notification en bas de l'écran), et les sessions.
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  app.get('/api/simulateur/direct', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const { direct } = await import('../simulateur-suivi.js');
    ok(res, direct(req.query.depuis || null));
  }));
  app.get('/api/simulateur/sessions', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const { sessions } = await import('../simulateur-suivi.js');
    ok(res, { sessions: sessions(Math.min(300, Number(req.query.limite) || 100)) });
  }));
}
