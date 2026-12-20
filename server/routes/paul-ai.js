// Paul AI (19 déc. 2026) : le chat qui répond comme Paul, et les questions posées à Paul (server/paul-ai/chat.js).
import { ok, wrap, currentUser } from '../contexte.js';
import { incarnePar } from '../sessions.js';
import { estSuperAdmin } from '../acces-pages.js';

export function monterPaulAI(app) {
  const P = () => import('../paul-ai/chat.js');
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  // L'accès par personne, donné par Jules dans les réglages du Dashboard (server/parties-cachees.js, 19 déc. 2026).
  const autorise = async (req, res) => {
    const user = equipe(req, res); if (!user) return null;
    const [{ aAcces }, { estPaul }] = await Promise.all([import('../parties-cachees.js'), P()]);
    if (!aAcces(user, 'paul', { superAdmin: estSuperAdmin(user), parDefaut: estPaul })) { res.status(403).json({ error: "Pas d'accès à Paul AI." }); return null; }
    return user;
  };
  // Les demandes reçues sur WhatsApp, traitées au « Oui » de l'extension (server/paul-ai/demande.js) : toute l'équipe.
  app.post('/api/extension/demande', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = req.body || {};
    const r = await (await import('../paul-ai/demande.js')).traiterDemande(user, {
      titre: String(b.titre || ''), fil: String(b.fil || '').slice(-30000), auteur: String(b.auteur || ''), demande: String(b.demande || ''),
      precedent: b.precedent && typeof b.precedent === 'object' ? b.precedent : null, consigne: b.consigne ? String(b.consigne) : null,
    });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Le « Oui » de la carte : les changements proposés (modifier le loyer, une note…) appliqués par la voie de l'assistant.
  app.post('/api/extension/demande/appliquer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await import('../paul-ai/demande.js')).appliquerActions(user, req.body?.actions_id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/paul-ai/demander', wrap(async (req, res) => {
    const user = await autorise(req, res); if (!user) return;
    const r = await (await P()).demander(user, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/paul-ai/questions', wrap(async (req, res) => {
    const user = await autorise(req, res); if (!user) return;
    const p = await P();
    ok(res, { ...p.questions(), peut_repondre: (p.estPaul(user) || estSuperAdmin(user)) && !incarnePar(req) });
  }));
  app.post('/api/paul-ai/questions', wrap(async (req, res) => {
    const user = await autorise(req, res); if (!user) return;
    const r = (await P()).poser(user, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Répondre : Paul, ou un super admin qui rapporte ses mots (un vocal recopié) ; jamais pendant un « en tant que ».
  app.post('/api/paul-ai/questions/:id/reponse', wrap(async (req, res) => {
    const user = await autorise(req, res); if (!user) return;
    const p = await P();
    if (!(p.estPaul(user) || estSuperAdmin(user)) || incarnePar(req)) return res.status(403).json({ error: 'Seul Paul répond.' });
    const r = p.repondre(user, req.params.id, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
