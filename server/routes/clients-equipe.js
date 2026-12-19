// Les clients de l'équipe (16 oct. 2026) : la liste, la fiche, l'appel
// enregistré ou collé, et son annulation. Réservé à l'équipe ;
// server/clients-equipe.js fait le travail.

import fs from 'fs';
import { ok, wrap, currentUser, upload } from '../contexte.js';

export function monterClientsEquipe(app) {
  const admin = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  const C = () => import('../clients-equipe.js');
  const refus = (res, r) => res.status(400).json({ error: r.error || 'Impossible.' });

  app.get('/api/clients-equipe', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { clients: (await C()).listerClients() });
  }));
  // Le Dashboard de l'équipe (12 déc. 2026, server/dashboard-equipe.js) : hors de /api/clients-equipe, pour s'ouvrir avec
  // le Dashboard même quand la page Clients est fermée à la personne (server/acces-pages.js).
  const D = () => import('../dashboard-equipe.js');
  app.get('/api/dashboard-equipe/clients', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await D()).clientsDuDashboard({ tous: req.query.tous === '1' }));
  }));
  // Les agents du Dashboard (17 déc. 2026) : Mes agents (au moins une fiche) et les agents prospectés, depuis Twenty.
  app.get('/api/dashboard-equipe/agents', wrap(async (req, res) => {
    const user = admin(req, res); if (!user) return;
    ok(res, await (await D()).agentsDuDashboard({ user }));
  }));
  // Un agent connu seulement par ses fiches : sa ligne de Twenty, trouvée ou créée au clic, et la clé de sa fiche (18 déc. 2026).
  app.post('/api/dashboard-equipe/agents/ouvrir', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await D()).ouvrirAgentSansFiche(req.body || {});
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    ok(res, r);
  }));
  // Corriger Mes agents (18 déc. 2026, Jules) : fusionner deux lignes, dire à qui est un agent, retirer une ligne.
  for (const [chemin, fn] of [['fusionner', 'fusionnerAgents'], ['referent', 'poserReferent'], ['retirer', 'retirerAgent']]) {
    app.post(`/api/dashboard-equipe/agents/${chemin}`, wrap(async (req, res) => {
      if (!admin(req, res)) return;
      const r = await (await D())[fn](req.body || {});
      if (!r.ok) return res.status(400).json({ error: r.error });
      ok(res, r);
    }));
  }
  // La petite carte de France des clients (17 déc. 2026, Jules : « une carte de France avec où sont les clients, ce qu'ils
  // recherchent ») : leurs villes, placées par l'API Géo de l'État (gratuite, sans clé) et gardées (server/carte.js).
  app.get('/api/dashboard-equipe/clients-carte', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { clients = [] } = await (await D()).clientsDuDashboard({ tous: true });
    const { geolocaliser, villePropre } = await import('../carte.js');
    const parVille = new Map();
    // « Paris ou Cannes » : la première ville nommée.
    const villeDe = (lieu) => villePropre(String(lieu || '').split(/\s+ou\s+/i)[0]);
    for (const c of clients) {
      const v = villeDe(c.lieu);
      if (!v) continue;
      if (!parVille.has(v.toLowerCase())) parVille.set(v.toLowerCase(), { ville: v, ids: [] });
      parVille.get(v.toLowerCase()).ids.push(c.id);
    }
    const points = [];
    for (const p of parVille.values()) {
      const g = await geolocaliser(p.ville);
      if (g) points.push({ ...p, ville: g.nom || p.ville, lat: g.lat, lon: g.lon });
    }
    ok(res, { points, sans_lieu: clients.filter((c) => !villeDe(c.lieu)).length });
  }));
  app.get('/api/dashboard-equipe/chiffres', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await D()).chiffres(user));
  }));
  // Les flèches de Projets présentés (15 déc. 2026) : chacun ajuste son propre chiffre de la semaine, de un.
  app.post('/api/dashboard-equipe/presentations', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await import('../objectifs.js')).ajusterPresentation(user.email, req.body?.sens);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Le plateau : qui travaille sur quoi, toute l'équipe le voit (12 déc. 2026).
  // La carte du Cerveau (19 déc. 2026, server/cerveau-carte.js) : Klocka, l'équipe, ses projets, ses fiches, leurs clients.
  app.get('/api/dashboard-equipe/cerveau', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await import('../cerveau-carte.js')).carteCerveauGardee());
  }));
  app.get('/api/dashboard-equipe/plateau', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await import('../plateau.js')).plateauEnDirect());
  }));
  // Le pouls du navigateur pour le plateau (server/plateau.js) : hors des pages, chacun déclare son propre passage.
  app.post('/api/plateau/pouls', wrap(async (req, res) => {
    const { noterPouls } = await import('../plateau.js');
    const { incarnePar } = await import('../sessions.js');
    // Une session « en tant que » ne dit pas ce que fait la personne : c'est quelqu'un d'autre derrière l'écran.
    ok(res, { note: incarnePar(req) ? false : noterPouls(currentUser(req), req.body || {}) });
  }));
  app.post('/api/clients-equipe', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await C()).creerClient(req.body || {}, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // L'enregistrement en direct : un morceau de huit secondes, transcrit et rendu ; l'audio n'est pas gardé.
  app.post('/api/clients-equipe/morceau', upload.single('audio'), wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!req.file) return res.status(400).json({ error: 'Morceau vide.' });
    const audio = fs.readFileSync(req.file.path);
    fs.promises.unlink(req.file.path).catch(() => {});
    try {
      ok(res, { ok: true, i: Number(req.body?.i) || 0, texte: await (await import('../prospection/appel.js')).transcrire(audio) });
    } catch (e) {
      res.status(502).json({ error: `Morceau non transcrit : ${e?.message || e}` });
    }
  }));
  app.post('/api/clients-equipe/appels', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    const r = await (await C()).noterAppelClient({ client_id: b.client_id || null, contenu: b.contenu, source: b.source === 'enregistre' ? 'enregistre' : 'colle', duree_s: b.duree_s, user });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/clients-equipe/appels/:id/annuler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await C()).annulerAppelClient(req.params.id, { user });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.get('/api/clients-equipe/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const f = await (await C()).ficheClient(req.params.id);
    if (!f) return res.status(404).json({ error: 'Client introuvable.' });
    ok(res, { client: f });
  }));
  app.patch('/api/clients-equipe/:id', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await C()).retoucherClient(req.params.id, req.body || {}, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
}
