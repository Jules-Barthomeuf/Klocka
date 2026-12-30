// L'immeuble 3D de l'onglet Copropriété (29 déc. 2026, Jules) : l'équipe dépose et lance, la session Claude Code pose
// (clé du clone). Voir server/copro-3d.js.
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { currentUser, ok, upload, wrap } from '../contexte.js';
import { Records } from '../db.js';
import * as C3 from '../copro-3d.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const THREE_DIR = path.join(ici, '..', '..', 'node_modules', 'three');

export function monterCopro3D(app) {
  // Les scènes écrites par Claude (29 déc. 2026) : servies dans un cadre isolé, sans la session. `sandbox` dans l'en-tête :
  // même ouverte seule, la page n'a pas l'origine de Klocka. Ses imports (three, le kit) viennent d'une origine opaque,
  // d'où le CORS ouvert ; rien de privé ici, et le dossier d'une scène porte un nom impossible à deviner.
  const ouvert = (req, res, suite) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    suite();
  };
  const fichiers = (dossier, o = {}) => express.static(dossier, { fallthrough: false, index: false, dotfiles: 'deny', ...o });
  app.use('/scene-3d/three/build', ouvert, fichiers(path.join(THREE_DIR, 'build'), { maxAge: '7d' }));
  app.use('/scene-3d/three/examples/jsm', ouvert, fichiers(path.join(THREE_DIR, 'examples', 'jsm'), { maxAge: '7d' }));
  app.get('/scene-3d/kit.js', ouvert, (req, res) => res.type('text/javascript').sendFile(path.join(ici, '..', 'scene-3d', 'kit.js')));
  app.use('/scene-3d/s', ouvert, (req, res, suite) => {
    if (/\.html$/i.test(req.path)) res.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
    suite();
  }, fichiers(C3.DOSSIER_SCENES, { maxAge: 0 }));
  app.use('/scene-3d', (req, res) => res.status(404).end());

  const base = '/api/projets/:id/copro-3d';
  const repondre = (res, r, id) => (r.ok ? ok(res, { ...r, etat: C3.etat(Records.get('Project', id)) }) : res.status(r.statut || 400).json({ error: r.error }));
  const equipe = (req, res, suite) => (currentUser(req)?.role === 'admin' ? suite() : res.status(403).json({ error: "Réservé à l'équipe Klocka." }));
  app.get(base, equipe, wrap((req, res) => {
    const p = Records.get('Project', req.params.id);
    if (!p) return res.status(404).json({ error: 'Projet introuvable' });
    ok(res, C3.etat(p));
  }));
  app.post(`${base}/photos`, equipe, upload.array('fichiers', C3.PHOTOS_MAX), wrap((req, res) => {
    const fichiers = (req.files || []).map((f) => ({ url: `/uploads/${f.filename}`, nom: f.originalname, mime: f.mimetype }));
    repondre(res, C3.ajouterPhotos(req.params.id, fichiers, currentUser(req)), req.params.id);
  }));
  app.post(`${base}/photos/retirer`, equipe, wrap((req, res) => repondre(res, C3.retirerPhoto(req.params.id, String(req.body?.url || '')), req.params.id)));
  app.post(`${base}/lancer`, equipe, wrap((req, res) => repondre(res, C3.lancer(req.params.id, currentUser(req), req.body?.note), req.params.id)));
  app.post(`${base}/retirer`, equipe, wrap((req, res) => repondre(res, C3.retirer(req.params.id), req.params.id)));

  const clone = async (req, res, suite) => {
    try { if ((await import('../clone.js')).parLeClone(req)) return suite(); } catch (e) { return suite(e); }
    return res.status(403).json({ error: 'Réservé.' });
  };
  app.get('/api/clone/copro-3d', clone, wrap((req, res) => ok(res, { demandes: C3.demandesEnAttente() })));
  app.get('/api/clone/copro-3d/:id/photo/:n', clone, wrap((req, res) => {
    const chemin = C3.cheminPhoto(req.params.id, Number(req.params.n));
    if (!chemin) return res.status(404).json({ error: 'Photo introuvable' });
    res.sendFile(chemin);
  }));
  app.post('/api/clone/copro-3d/:id/etape', clone, wrap((req, res) => repondre(res, C3.etape(req.params.id, req.body?.texte), req.params.id)));
  app.post('/api/clone/copro-3d/:id', clone, express.json({ limit: '32mb' }), wrap((req, res) => repondre(res, C3.poser(req.params.id, req.body), req.params.id)));
}
