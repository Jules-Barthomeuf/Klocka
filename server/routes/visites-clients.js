// Les visites des clients (server/visites-clients.js) et leur résumé par l'IA (server/resume-client.js), 10 déc. 2026.
// Le client dépose ses pages, son pouls et son écran ; l'équipe lit dans Suivi > Clients. Jamais une session « en tant
// que » ni le mode présentation : la route répond comme si de rien n'était, sans rien garder.
import express from 'express';
import { currentUser, ok, wrap } from '../contexte.js';
import { incarnePar } from '../sessions.js';

export function monterVisitesClients(app) {
  const client = (req) => {
    const user = currentUser(req);
    if (!user || incarnePar(req) || user.presentation) return null;
    return user;
  };
  app.post('/api/visites/activite', wrap(async (req, res) => {
    const user = client(req);
    const V = await import('../visites-clients.js');
    if (!user || !V.estClientSuivi(user)) { ok(res, { suivi: false }); return; }
    const b = req.body || {};
    const v = b.type === 'page' ? V.noterPage(user, b) : V.pouls(user, b);
    ok(res, { suivi: !!v });
  }));
  app.post('/api/visites/:visite/ecran', express.raw({ type: ['application/octet-stream', 'application/json', 'text/plain'], limit: '8mb' }), wrap(async (req, res) => {
    const user = client(req);
    const V = await import('../visites-clients.js');
    if (!user || !V.estClientSuivi(user) || !Buffer.isBuffer(req.body)) { ok(res, { ok: false }); return; }
    ok(res, V.deposerEcran(user, req.params.visite, req.body, { evenements: req.query.evenements }));
  }));

  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  app.get('/api/suivi/clients', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, { clients: (await import('../visites-clients.js')).clients() });
  }));
  app.get('/api/suivi/clients/:email', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const V = await import('../visites-clients.js');
    const { resumeGarde, activiteDe } = await import('../resume-client.js');
    const a = activiteDe(req.params.email);
    const garde = resumeGarde(a.email);
    ok(res, { par: a.email, nom: a.nom, visites: V.visites({ par: a.email, limite: 200 }), echanges: a.echanges, resume: garde ? { ...garde, a_jour: garde.signature === a.signature } : null });
  }));
  app.post('/api/suivi/clients/:email/resume', wrap(async (req, res) => {
    const admin = equipe(req, res);
    if (!admin) return;
    const r = await (await import('../resume-client.js')).resumer(req.params.email, { admin: admin.email, forcer: !!req.body?.forcer });
    if (!r.ok) { res.status(400).json({ error: r.error }); return; }
    ok(res, r);
  }));
  app.get('/api/suivi/visites/:id/ecran', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const e = (await import('../visites-clients.js')).lireEcran(req.params.id);
    if (!e) { res.status(404).json({ error: 'Visite introuvable (effacée après 90 jours ?).' }); return; }
    res.json(e);
  }));
}
