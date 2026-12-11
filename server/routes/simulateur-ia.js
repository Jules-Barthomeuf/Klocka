// La route de l'IA du simulateur (5 déc. 2026) : la demande et l'état du simulateur entrent, les changements de réglages
// sortent (server/simulateur-ia.js). Réservée aux comptes connectés ; chaque appel est compté (llm-couts.js).
import { currentUser, ok, wrap } from '../contexte.js';
import { incarnePar } from '../sessions.js';

export function monterSimulateurIA(app) {
  app.post('/api/simulateur/ia', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    const { message, etat = {}, historique = [], chiffres = {}, contexte = {} } = req.body || {};
    if (!String(message || '').trim()) { res.status(400).json({ error: 'Écrivez une demande.' }); return; }
    const { demanderSimulateurIA } = await import('../simulateur-ia.js');
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: 'simulateur', par: user.presentation?.par || user.email || null }, () => demanderSimulateurIA({ message, etat, chiffres, contexte, historique: Array.isArray(historique) ? historique : [] }));
    // Le suivi des clients (Suivi > Simulateur) : la question et la réponse, mot pour mot ; jamais une session « en tant que » ni une présentation.
    if (!incarnePar(req) && !user.presentation) {
      const { noterEchange } = await import('../simulateur-suivi.js');
      noterEchange(user, req.body?.session, message, resultat?.reponse);
    }
    ok(res, resultat);
  }));

  // L'ouverture du simulateur, les vues regardées, le pouls, le départ et les réglages changés, par les comptes hors équipe
  // (server/simulateur-suivi.js). Le pouls rend les consignes de l'écran en direct (server/ecran-direct.js).
  app.post('/api/simulateur/activite', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user || incarnePar(req) || user.presentation) { ok(res, { suivi: false }); return; }
    const suivi = await import('../simulateur-suivi.js');
    const b = req.body || {};
    if (b.type === 'pouls') {
      const p = suivi.pouls(user, b);
      if (!p) { ok(res, { suivi: false }); return; }
      const { consignes } = await import('../ecran-direct.js');
      ok(res, { suivi: true, ...consignes(b.session) });
      return;
    }
    if (b.type === 'depart') { ok(res, { suivi: suivi.depart(user, b.session) }); return; }
    if (b.type === 'reglages') { ok(res, { suivi: !!suivi.noterReglages(user, b.session, b.changements) }); return; }
    if (b.type === 'comparaison') { ok(res, { suivi: !!suivi.noterComparaison(user, b.session, b) }); return; }
    ok(res, { suivi: !!suivi.noterActivite(user, b) });
  }));

  // L'écran du client, décrit par rrweb pendant qu'un admin regarde : il dépose, l'admin lit (en mémoire seulement).
  app.post('/api/simulateur/ecran/:session', wrap(async (req, res) => {
    const user = currentUser(req);
    const { appartient } = await import('../simulateur-suivi.js');
    if (!user || incarnePar(req) || user.presentation || !appartient(user, req.params.session)) { ok(res, { diffuser: false }); return; }
    const { deposer } = await import('../ecran-direct.js');
    ok(res, deposer(req.params.session, req.body?.evenements));
  }));

  // Le projet préféré du client dans la comparaison (10 déc. 2026) : gardé sur son compte, retrouvé d'un appareil à
  // l'autre ; jamais écrit par une session « en tant que » ni en mode présentation.
  app.post('/api/comparaison/preference', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return; }
    if (incarnePar(req) || user.presentation) { ok(res, { enregistre: false }); return; }
    const { Records } = await import('../db.js');
    const projet = req.body?.projet;
    const projet_prefere = projet?.id ? { id: String(projet.id).slice(0, 80), titre: String(projet.titre || '').slice(0, 120), le: new Date().toISOString() } : null;
    Records.update('User', user.id, { projet_prefere });
    ok(res, { enregistre: true, projet_prefere });
  }));

  // Pour l'équipe : les clients là en ce moment (la notification en bas de l'écran), les sessions, et l'écran en direct.
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  app.get('/api/simulateur/direct', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const { direct } = await import('../simulateur-suivi.js');
    ok(res, direct());
  }));
  app.get('/api/simulateur/sessions', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const { sessions } = await import('../simulateur-suivi.js');
    ok(res, { sessions: sessions(Math.min(500, Number(req.query.limite) || 300)) });
  }));
  app.get('/api/simulateur/ecran/:session', wrap(async (req, res) => {
    const admin = equipe(req, res);
    if (!admin) return;
    const { lire } = await import('../ecran-direct.js');
    const { direct } = await import('../simulateur-suivi.js');
    const present = direct().presents.find((p) => p.session === String(req.params.session).slice(0, 80)) || null;
    ok(res, { ...lire(req.params.session, admin, { apres: req.query.apres, segment: req.query.segment }), present });
  }));
  app.post('/api/simulateur/ecran/:session/relacher', wrap(async (req, res) => {
    const admin = equipe(req, res);
    if (!admin) return;
    const { relacher } = await import('../ecran-direct.js');
    relacher(req.params.session, admin.email);
    ok(res, { ok: true });
  }));
}
