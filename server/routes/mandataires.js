// La prospection des mandataires (10 déc. 2026, server/prospection-mandataires.js) : la page lue depuis l'extension (au clic),
// le classement, les critères, « Ajouter à la liste ». L'équipe seule.
import { ok, wrap, currentUser } from '../contexte.js';

export function monterMandataires(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  const M = () => import('../prospection-mandataires.js');
  app.post('/api/extension/mandataires/page', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = req.body?.page && typeof req.body.page === 'object' ? req.body.page : {};
    const page = {
      url: String(p.url || '').slice(0, 600), titre: String(p.titre || '').slice(0, 300), texte: String(p.texte || '').slice(0, 24000),
      telephones: Array.isArray(p.telephones) ? p.telephones.slice(0, 15) : [], mails: Array.isArray(p.mails) ? p.mails.slice(0, 15) : [],
      donnees: String(p.donnees || '').slice(0, 4000), liens: Array.isArray(p.liens) ? p.liens.slice(0, 200) : [],
    };
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: 'page de mandataires', par: user.email }, async () => (await M()).analyserPage(user, page));
    if (!resultat?.ok) return res.status(400).json({ error: resultat?.error || 'Page illisible.' });
    ok(res, resultat);
  }));
  app.get('/api/mandataires', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await M()).classement());
  }));
  app.put('/api/mandataires/criteres', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { criteres: (await M()).poserCriteres(req.body || {}) });
  }));
  app.post('/api/mandataires/ajouter', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await M()).ajouterALaListe(user, req.body?.cles);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
