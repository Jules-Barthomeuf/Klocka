// La page Secrets (server/secrets.js, 21 déc. 2026).
import { ok, wrap, currentUser } from '../contexte.js';
import { aAccesSecrets, ajouterSecret, listerSecrets } from '../secrets.js';

export function monterSecrets(app) {
  const garde = (req, res) => {
    const user = currentUser(req);
    if (!user) { res.status(401).json({ error: 'Connexion requise.' }); return false; }
    if (!aAccesSecrets(user)) { res.status(403).json({ error: "Réservé à l'équipe." }); return false; }
    return true;
  };
  app.get('/api/secrets', wrap(async (req, res) => {
    if (garde(req, res)) ok(res, { secrets: listerSecrets() });
  }));
  app.post('/api/secrets', wrap(async (req, res) => {
    if (!garde(req, res)) return;
    const r = ajouterSecret(req.body?.texte);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
}
