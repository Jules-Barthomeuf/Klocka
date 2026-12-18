// Les parties cachées de l'écran (18 déc. 2026, server/parties-cachees.js) : lues par toute l'équipe, changées par Jules seul.
import { currentUser, ok, wrap } from '../contexte.js';

export function monterPartiesCachees(app) {
  const P = () => import('../parties-cachees.js');
  app.get('/api/parties-cachees', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Connexion requise.' });
    const { estSuperAdmin } = await import('../acces-pages.js');
    const p = await P();
    ok(res, { cachees: p.partiesCachees(), peut_modifier: estSuperAdmin(user), parties: estSuperAdmin(user) ? p.PARTIES.map(([id, mot, groupe]) => ({ id, mot, groupe })) : [] });
  }));
  app.put('/api/parties-cachees', wrap(async (req, res) => {
    const user = currentUser(req);
    const { estSuperAdmin } = await import('../acces-pages.js');
    if (!estSuperAdmin(user)) return res.status(403).json({ error: 'Seul Jules cache ou montre les parties.' });
    const r = (await P()).poserPartie(String(req.body?.id || ''), !!req.body?.cachee);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
