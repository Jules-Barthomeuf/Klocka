// Les parties cachées de l'écran (18 déc. 2026, server/parties-cachees.js) : lues par toute l'équipe, changées par Jules seul.
import { currentUser, ok, wrap } from '../contexte.js';

export function monterPartiesCachees(app) {
  const P = () => import('../parties-cachees.js');
  app.get('/api/parties-cachees', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Connexion requise.' });
    const { estSuperAdmin } = await import('../acces-pages.js');
    const p = await P();
    const sa = estSuperAdmin(user);
    const { estPaul } = await import('../paul-ai/chat.js');
    // L'accès aux vues par personne (19 déc. 2026) : ce que la personne voit, et pour Jules la liste de l'équipe.
    const acces = Object.fromEntries(p.VUES_ACCES.map(([v]) => [v, p.aAcces(user, v, { superAdmin: sa, parDefaut: estPaul })]));
    let equipe = [];
    if (sa) {
      const { Records } = await import('../db.js');
      equipe = Records.filter('User', { role: 'admin' })
        .filter((u) => u.email && !/@klocka\.local$/i.test(u.email))
        .map((u) => ({ email: u.email, nom: u.full_name || u.email, super_admin: estSuperAdmin(u),
          acces: Object.fromEntries(p.VUES_ACCES.map(([v]) => [v, p.aAcces(u, v, { superAdmin: estSuperAdmin(u), parDefaut: estPaul })])) }))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    }
    ok(res, { cachees: p.partiesCachees(), peut_modifier: sa, parties: sa ? p.PARTIES.map(([id, mot, groupe]) => ({ id, mot, groupe })) : [],
      acces, vues_acces: sa ? p.VUES_ACCES.map(([id, mot]) => ({ id, mot })) : [], equipe });
  }));
  app.put('/api/parties-cachees/acces', wrap(async (req, res) => {
    const user = currentUser(req);
    const { estSuperAdmin } = await import('../acces-pages.js');
    if (!estSuperAdmin(user)) return res.status(403).json({ error: 'Seul Jules donne les accès.' });
    const { Records } = await import('../db.js');
    const { estPaul } = await import('../paul-ai/chat.js');
    // Si rien n'a encore été posé, on part de l'accès par défaut (Paul) pour ne retirer personne sans le vouloir.
    const depart = Records.filter('User', { role: 'admin' }).filter((u) => estPaul(u)).map((u) => u.email);
    const r = (await P()).poserAcces(String(req.body?.vue || ''), String(req.body?.email || ''), !!req.body?.oui, { depart });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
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
