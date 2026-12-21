// Le numéro envoyé sur le portable (9 déc. 2026) : la clé publique, l'abonnement d'un portable, l'envoi, et l'appel qui
// attend le portable (server/portable.js). L'équipe seule.
import { ok, wrap, currentUser } from '../contexte.js';

export function monterPortable(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return null; }
    return user;
  };
  const P = () => import('../portable.js');
  app.get('/api/portable', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = await P();
    ok(res, { cle: p.cles().publique, portables: p.portablesDe(user).length });
  }));
  app.post('/api/portable/abonnement', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await P()).abonner(user, req.body?.abonnement, { appareil: req.get('user-agent') });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.delete('/api/portable/abonnement', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await P()).desabonner(user, req.body?.endpoint));
  }));
  app.post('/api/portable/appeler', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await P()).envoyerAuPortable(user, { telephone: req.body?.telephone, qui: req.body?.qui });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Les coordonnées par SMS (9 déc. 2026) : sa carte de contact, l'envoi de fin d'appel (ou l'essai), la carte publique.
  app.get('/api/portable/carte', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = await P();
    const c = p.carteDe(user);
    ok(res, { carte: c, apercu: p.texteSms(c, 'Léa Martin') });
  }));
  app.put('/api/portable/carte', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = await P();
    const r = p.poserCarte(user, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, { ...r, apercu: p.texteSms(r.carte, 'Léa Martin') });
  }));
  app.post('/api/portable/sms', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await P()).smsAuPortable(user, { telephone: req.body?.telephone, qui: req.body?.qui, essai: req.body?.essai === true, motif: req.body?.motif === 'sans_reponse' ? 'sans_reponse' : null });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Publique : la carte en lien, avec son image de partage (11 déc. 2026), lue par l'aperçu de Messages.
  app.get('/c/:slug', wrap(async (req, res) => {
    const p = await P();
    const c = p.carteParSlug(String(req.params.slug || ''));
    if (!c) return res.status(404).send('Carte introuvable.');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(p.pageCarte(c));
  }));
  // Publique : l'agent touche le lien du SMS, son téléphone propose d'ajouter le contact.
  app.get('/api/carte/:fichier', wrap(async (req, res) => {
    const p = await P();
    const c = p.carteParSlug(String(req.params.fichier || '').replace(/\.vcf$/i, ''));
    if (!c) return res.status(404).send('Carte introuvable.');
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${String(c.nom || 'contact').replace(/[^\w .-]/g, '').trim() || 'contact'}.vcf"`);
    res.send(p.vcard(c));
  }));
  // Enregistrer un appel depuis le portable (20 déc. 2026, server/enregistrer-appel.js) : les heures de bureau, la
  // télécommande (portable) et l'écoute de l'ordinateur.
  const EA = () => import('../enregistrer-appel.js');
  app.get('/api/appel-distant/heures', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const m = await EA();
    const heures = m.lireHeures(user);
    ok(res, { heures, maintenant: m.dansLesHeures(heures), portables: (await P()).portablesDe(user).length });
  }));
  app.put('/api/appel-distant/heures', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await EA()).poserHeures(user, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/appel-distant/essai', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await EA()).envoyerMaintenant(user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/appel-distant', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    res.setHeader('Cache-Control', 'no-store');
    ok(res, (await EA()).etatTelecommande(user));
  }));
  app.post('/api/appel-distant/demarrer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await EA()).demanderDemarrage(user));
  }));
  app.post('/api/appel-distant/terminer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await EA()).demanderFin(user));
  }));
  app.get('/api/appel-distant/ordre', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    res.setHeader('Cache-Control', 'no-store');
    let fini = false;
    req.on('close', () => { fini = true; });
    const ordre = await (await EA()).attendreOrdre(user, String(req.query.onglet || ''));
    if (fini && ordre) {
      // L'onglet est parti pendant l'attente : l'ordre est rendu au suivant.
      (await EA()).rendreOrdre(user, ordre);
      return;
    }
    if (!fini) ok(res, { ordre });
  }));
  app.post('/api/appel-distant/rapport', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await EA()).rapportOrdinateur(user, { onglet: String(req.body?.onglet || ''), etat: req.body?.etat, message: req.body?.message || null }));
  }));
  app.get('/api/portable/attente', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    res.setHeader('Cache-Control', 'no-store');
    ok(res, { appel: (await P()).appelEnAttente(user) });
  }));
}
