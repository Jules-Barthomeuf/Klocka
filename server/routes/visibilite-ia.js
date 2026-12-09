// Suivi > AEO (8 déc. 2026, Jules) : la part des réponses d'une IA qui citent Klocka. Voir server/visibilite-ia.js.

import { ok, wrap, currentUser } from '../contexte.js';
import * as V from '../visibilite-ia.js';

export function monterVisibiliteIa(app) {
  const admin = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  app.get('/api/monitoring/aeo', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, V.etat());
  }));
  app.put('/api/monitoring/aeo/questions', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = V.poserQuestions(req.body?.questions);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, V.etat());
  }));
  // Payant : chaque question part à chaque IA qui a une clé. Au clic seulement.
  app.post('/api/monitoring/aeo/mesurer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = V.lancer(user);
    if (!r.ok) return res.status(409).json({ error: r.error });
    ok(res, V.etat());
  }));
}
