// Les réponses de l'équipe aux remarques du Feedback (server/feedback-reponses.js, 12 déc. 2026).
import { ok, wrap, currentUser } from '../contexte.js';
import { incarnePar } from '../sessions.js';
import { estSuperAdmin } from '../acces-pages.js';

export function monterFeedback(app) {
  const F = () => import('../feedback-reponses.js');
  app.post('/api/feedback/:id/reponse', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    const r = await (await F()).repondre(user, req.params.id, req.body?.texte);
    if (!r.ok) return res.status(r.error === 'Remarque introuvable.' ? 404 : 403).json({ error: r.error });
    ok(res, r);
  }));
  // Klock (18 déc. 2026) : la remarque est-elle assez claire ? Des règles, sans IA (server/feedback-klock.js).
  app.post('/api/feedback/analyse', wrap(async (req, res) => {
    if (!currentUser(req)) return res.status(401).json({ error: 'Not authenticated' });
    const { texte, precisions, questions, page } = req.body || {};
    ok(res, (await import('../feedback-klock.js')).analyser({ texte: String(texte || '').slice(0, 4000), precisions, questions, page: page ? String(page) : null }));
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

  // Le clone (server/clone.js, 18 déc. 2026). Le Feedback, lu et passé à « Fait » par la clé du clone seule.
  const C = () => import('../clone.js');
  const refuse = (res) => res.status(403).json({ error: 'Réservé.' });
  app.get('/api/clone/feedbacks', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    ok(res, { remarques: c.remarquesPour({ depuis: req.query.depuis ? String(req.query.depuis) : null }) });
  }));
  app.post('/api/clone/feedbacks/:id/fait', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const r = await c.marquerFait(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Paul AI (19 déc. 2026) : les transcriptions des rendez-vous, en lecture seule, à la clé du clone seule.
  app.get('/api/clone/rendez-vous', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const { rendezVousPour } = await import('../paul-ai/corpus.js');
    ok(res, rendezVousPour({ offset: req.query.offset, limite: req.query.limite, paul: req.query.paul === '1' }));
  }));
  // L'immeuble en 3D (22 déc. 2026, Jules) : les demandes de modèle réaliste, lues par la veille ; la fiche de l'immeuble,
  // posée par Claude Code. À la clé du clone seule. Voir deal/immeuble-3d.js.
  app.get('/api/clone/immeuble-3d', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    ok(res, { demandes: (await import('../deal/immeuble-3d.js')).demandesEnAttente() });
  }));
  // Une capture, le n-ième fichier de la demande : Claude Code la télécharge pour la regarder (scripts/immeuble-3d.mjs).
  app.get('/api/clone/immeuble-3d/:dealId/capture/:n', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const { cheminCapture } = await import('../deal/immeuble-3d.js');
    const chemin = cheminCapture(req.params.dealId, Number(req.params.n));
    if (!chemin) return res.status(404).json({ error: 'Capture introuvable' });
    res.sendFile(chemin);
  }));
  app.post('/api/clone/immeuble-3d/:dealId', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const r = (await import('../deal/immeuble-3d.js')).poserModele(req.params.dealId, req.body?.fiche || req.body || {});
    if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
    ok(res, r);
  }));
  // Les propositions : écrites et avancées par Claude (la clé), lues et répondues par Jules (super admin).
  app.get('/api/clone/propositions', wrap(async (req, res) => {
    const c = await C();
    const user = currentUser(req);
    if (!c.parLeClone(req) && !(user && estSuperAdmin(user) && !incarnePar(req))) return ok(res, { propositions: [] });
    if (req.query.reponses === '1') return ok(res, { propositions: c.reponsesNonLues() });
    if (req.query.carte === '1') return ok(res, { propositions: c.aMontrer() });
    ok(res, { propositions: c.propositions({ ouvertes: req.query.ouvertes === '1' }) });
  }));
  app.post('/api/clone/propositions', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const r = c.proposer(req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/clone/propositions/:id/reponse', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || !estSuperAdmin(user) || incarnePar(req)) return refuse(res);
    const r = (await C()).repondre(req.params.id, req.body || {}, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Jules a vu « C'est bon » sur la carte (22 déc. 2026).
  app.post('/api/clone/propositions/:id/vu', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || !estSuperAdmin(user) || incarnePar(req)) return refuse(res);
    const r = (await C()).marquerVu(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Les limites de Klock (server/clone-limites.js, 22 déc. 2026) : lues par le clone et par Jules, cochées par Jules seul.
  app.get('/api/clone/limites', wrap(async (req, res) => {
    const c = await C();
    const user = currentUser(req);
    if (!c.parLeClone(req) && !(user && estSuperAdmin(user) && !incarnePar(req))) return refuse(res);
    ok(res, (await import('../clone-limites.js')).limites());
  }));
  app.post('/api/clone/limites', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || !estSuperAdmin(user) || incarnePar(req)) return refuse(res);
    ok(res, (await import('../clone-limites.js')).cocher(req.body?.choix || {}, user));
  }));
  app.post('/api/clone/propositions/:id/avancer', wrap(async (req, res) => {
    const c = await C(); if (!c.parLeClone(req)) return refuse(res);
    const r = c.avancer(req.params.id, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
