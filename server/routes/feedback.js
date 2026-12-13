// Les réponses de l'équipe aux remarques du Feedback (server/feedback-reponses.js, 12 déc. 2026).
import { ok, wrap, currentUser } from '../contexte.js';
import { incarnePar } from '../sessions.js';

export function monterFeedback(app) {
  const F = () => import('../feedback-reponses.js');
  app.post('/api/feedback/:id/reponse', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    const r = await (await F()).repondre(user, req.params.id, req.body?.texte);
    if (!r.ok) return res.status(r.error === 'Remarque introuvable.' ? 404 : 403).json({ error: r.error });
    ok(res, r);
  }));
  // Ce que l'auteur n'a pas encore vu ; jamais pendant une session « en tant que » (rien ne se marque à sa place).
  app.get('/api/feedback/reponses', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || incarnePar(req) || user.presentation) return ok(res, { reponses: [] });
    ok(res, { reponses: (await F()).nonVuesDe(user) });
  }));
  app.post('/api/feedback/reponses/vues', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || incarnePar(req) || user.presentation) return ok(res, { ok: true, vues: 0 });
    ok(res, (await F()).marquerVues(user, req.body?.ids));
  }));
}
