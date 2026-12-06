// Se former (5 déc. 2026, Jules) : les parties des exercices d'un client, leurs scores, le classement anonyme, son pseudo
// et sa progression ; pour l'équipe, la progression des clients. Ouvert à tout compte connecté ; une partie jouée par
// l'équipe compte sous « Équipe Klocka ». server/formation.js, server/formation-contenus.js.

import { Records } from '../db.js';
import { currentUser, ok, wrap } from '../contexte.js';
import { incarnePar } from '../sessions.js';

const connecte = (req, res) => {
  const u = currentUser(req);
  if (!u) res.status(401).json({ error: 'Not authenticated' });
  return u;
};

export function monterFormation(app) {
  // Une partie d'un exercice : La rue et Le rendement sur de vraies annonces, Deux actifs et Le bail piégé inventés.
  app.get('/api/formation/partie/:jeu', wrap(async (req, res) => {
    if (!connecte(req, res)) return;
    const F = await import('../formation.js');
    const n = Math.min(12, Math.max(1, Number(req.query.n) || 6));
    const jeu = req.params.jeu;
    if (jeu === 'rue') return ok(res, { manches: await F.partieRue(n) });
    if (jeu === 'rendement') return ok(res, { manches: await F.partieRendement(n) });
    const { PAIRES, BAUX } = await import('../formation-contenus.js');
    if (jeu === 'actifs') return ok(res, { manches: F.duels(PAIRES, n) });
    if (jeu === 'bail') return ok(res, { manches: F.bauxAJouer(BAUX, n) });
    res.status(404).json({ error: 'Exercice inconnu.' });
  }));

  // Une partie terminée.
  app.post('/api/formation/score', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    // Jules connecté en tant qu'un client ne joue pas à sa place (« Se connecter en tant que » : aucun usage compté).
    if (incarnePar(req)) return ok(res, { id: null });
    const J = await import('../jeux-immo.js');
    const r = J.garderScore(req.body || {}, u.email, { equipe: u.role === 'admin' });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, { id: r.score.id });
  }));

  // Le classement d'un exercice (?jeu=) : les dix meilleures parties, et la sienne (?partie=) même plus bas. Des pseudos,
  // jamais un nom.
  app.get('/api/formation/classement', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    const J = await import('../jeux-immo.js');
    const F = await import('../formation.js');
    const jeu = J.JEUX.includes(req.query.jeu) ? req.query.jeu : 'rue';
    const tout = J.classement(Records.list(J.SCORE).filter((s) => s.jeu === jeu));
    const pseudos = new Map(Records.list('User').filter((x) => x.pseudo_formation).map((x) => [String(x.email).toLowerCase(), x.pseudo_formation]));
    const lignes = F.lignesAnonymes(tout, { moi: u.email, pseudos });
    const partie = req.query.partie ? lignes.find((l) => l.id === String(req.query.partie)) : null;
    ok(res, { lignes: lignes.slice(0, 10), partie: partie && partie.rang > 10 ? partie : null, total: tout.length, pseudo: F.pseudoDe(u) });
  }));

  // Sa progression, exercice par exercice, et son pseudo.
  app.get('/api/formation/moi', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    const J = await import('../jeux-immo.js');
    const F = await import('../formation.js');
    ok(res, { pseudo: F.pseudoDe(u), progression: F.progression(Records.list(J.SCORE), u.email, J.JEUX) });
  }));

  // Pour l'équipe : les clients qui s'entraînent, avec leur vrai nom et leur progression par exercice.
  app.get('/api/formation/suivi', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    if (u.role !== 'admin') return res.status(403).json({ error: 'Réservé à l\'équipe Klocka.' });
    const J = await import('../jeux-immo.js');
    const F = await import('../formation.js');
    const scores = Records.list(J.SCORE).filter((s) => s.equipe === false);
    const emails = [...new Set(scores.map((s) => s.par))];
    const clients = emails.map((email) => {
      const x = Records.findBy('User', 'email', email);
      const progression = F.progression(Records.list(J.SCORE), email, J.JEUX);
      const derniere = Object.values(progression).map((p) => p.derniere).filter(Boolean).sort().pop() || null;
      return { email, nom: x?.full_name || email, pseudo: x?.pseudo_formation || null, progression, derniere };
    }).sort((a, b) => String(b.derniere).localeCompare(String(a.derniere)));
    ok(res, { clients });
  }));

  // Le pseudo : le lire (il est proposé à la première lecture), le changer.
  app.get('/api/formation/pseudo', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    const F = await import('../formation.js');
    ok(res, { pseudo: F.pseudoDe(u) });
  }));
  app.post('/api/formation/pseudo', wrap(async (req, res) => {
    const u = connecte(req, res);
    if (!u) return;
    if (incarnePar(req)) return res.status(403).json({ error: 'Le pseudo se choisit par la personne elle-même.' });
    const F = await import('../formation.js');
    const r = F.changerPseudo(u, req.body?.pseudo);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, { pseudo: r.pseudo });
  }));
}
