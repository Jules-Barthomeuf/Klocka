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

  // Les nouveaux agents (17 déc. 2026, server/prospection/nouveaux-agents.js) : la page de résultats lue au clic depuis
  // l'extension (mode Annonces), les annonces cochées ajoutées au carnet, puis le premier mail, envoyé un par un.
  const N = () => import('../prospection/nouveaux-agents.js');
  app.post('/api/extension/annonces/page', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = req.body?.page && typeof req.body.page === 'object' ? req.body.page : {};
    const page = {
      url: String(p.url || '').slice(0, 600), titre: String(p.titre || '').slice(0, 300), texte: String(p.texte || '').slice(0, 24000),
      telephones: Array.isArray(p.telephones) ? p.telephones.slice(0, 30) : [], mails: Array.isArray(p.mails) ? p.mails.slice(0, 30) : [],
      donnees: String(p.donnees || '').slice(0, 4000), liens: Array.isArray(p.liens) ? p.liens.slice(0, 200) : [],
      // Les annonces ouvertes une à une par l'extension (17 déc. 2026) : l'agence et l'agent y sont.
      fiches: (Array.isArray(req.body?.fiches) ? req.body.fiches : []).slice(0, 30).filter((f) => f && typeof f === 'object' && /^https?:\/\//.test(String(f.url || ''))).map((f) => ({
        url: String(f.url).slice(0, 600), titre: String(f.titre || '').slice(0, 300), texte: String(f.texte || '').slice(0, 9000),
        telephones: Array.isArray(f.telephones) ? f.telephones.slice(0, 10).map(String) : [], mails: Array.isArray(f.mails) ? f.mails.slice(0, 10).map(String) : [],
        donnees: String(f.donnees || '').slice(0, 1500),
      })),
    };
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: "page d'annonces", par: user.email }, async () => (await N()).analyserPage(user, page));
    if (!resultat?.ok) return res.status(400).json({ error: resultat?.error || 'Page illisible.' });
    ok(res, resultat);
  }));
  app.post('/api/extension/annonces/ajouter', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await N()).ajouter(user, req.body?.cles);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/nouveaux', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await N()).nouveaux());
  }));
  app.post('/api/prospection/nouveaux/envoyer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = req.body || {};
    const r = await (await N()).envoyerPremier(user, { agent_id: b.agent_id, a: b.a, objet: b.objet, corps: b.corps });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/nouveaux/:id/retirer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await N()).retirer(req.params.id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
