// Les objectifs de chacun (11 déc. 2026) : voir server/objectifs.js. Réservé à l'équipe ; chacun ses chiffres, Jules tous.

import { currentUser, ok, wrap } from '../contexte.js';

const O = () => import('../objectifs.js');

export function monterObjectifs(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  app.get('/api/objectifs', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, await (await O()).suiviObjectifs({ user, email: req.query.email || null }));
  }));
  // Les présentations de la semaine, de toute l'équipe (le chiffre du lundi).
  app.get('/api/objectifs/presentations', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, await (await O()).presentationsDeLaSemaine());
  }));
  // Mon objectif dans le Dashboard : la question de la première arrivée (l'écran refait le calcul), la bande.
  app.get('/api/objectifs/mien', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    ok(res, await (await O()).monObjectif({ user }));
  }));
  // Son objectif : { montant, echeance?, parts?, confirme? }. Jules peut poser celui d'un autre ({ email, montant }).
  app.put('/api/objectifs', wrap(async (req, res) => {
    const user = equipe(req, res);
    if (!user) return;
    const { estSuperAdmin } = await import('../acces-pages.js');
    const email = req.body?.email && estSuperAdmin(user) ? req.body.email : user.email;
    ok(res, (await O()).poserObjectif({ email, montant: req.body?.montant, echeance: req.body?.echeance ?? null, parts: req.body?.parts ?? null, par: user.email, confirme: req.body?.confirme === true && String(email || '').toLowerCase() === String(user.email || '').toLowerCase() }));
  }));
}
