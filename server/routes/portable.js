// Le numéro envoyé sur le portable (9 déc. 2026) : la clé publique, l'abonnement d'un portable, l'envoi, et l'appel qui
// attend le portable (server/portable.js). L'équipe seule.
import { ok, wrap, currentUser } from '../contexte.js';

export function monterPortable(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  const P = () => import('../portable.js');
  app.get('/api/portable', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = await P();
    ok(res, { cle: p.cles().publique, portables: p.portablesDe(user).length });
  }));
  app.post('/api/portable/abonnement', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await P()).abonner(user, req.body?.abonnement, { appareil: req.get('user-agent') });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.delete('/api/portable/abonnement', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await P()).desabonner(user, req.body?.endpoint));
  }));
  app.post('/api/portable/appeler', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await P()).envoyerAuPortable(user, { telephone: req.body?.telephone, qui: req.body?.qui });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/portable/attente', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    res.setHeader('Cache-Control', 'no-store');
    ok(res, { appel: (await P()).appelEnAttente(user) });
  }));
}
