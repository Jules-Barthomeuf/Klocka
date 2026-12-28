// La visite virtuelle d'un projet (28 déc. 2026, Jules) : l'onglet Visite (équipe Klocka seule pour déposer et lancer)
// et la session Claude Code qui pose la visite (clé du clone). Voir server/visite-3d.js.
import express from 'express';
import { currentUser, ok, upload, wrap } from '../contexte.js';
import { Records } from '../db.js';
import * as V from '../visite-3d.js';

const base = '/api/projets/:id/visite';
const admin = (req) => currentUser(req)?.role === 'admin';
const reserve = (res) => res.status(403).json({ error: "Réservé à l'équipe Klocka." });
// Chaque geste rend l'état de l'onglet, pour que l'écran suive sans relire le projet.
const repondre = (res, r, id) => (r.ok ? ok(res, { ...r, etat: id ? V.etatVisite(Records.get('Project', id)) : undefined }) : res.status(r.statut || 400).json({ error: r.error }));

export function monterVisite3D(app) {
  // L'état de l'onglet pour l'équipe (photos, demande, temps estimé) ; le client lit la visite sur le projet.
  app.get(base, wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    const p = Records.get('Project', req.params.id);
    if (!p) return res.status(404).json({ error: 'Projet introuvable' });
    ok(res, V.etatVisite(p));
  }));
  app.post(`${base}/photos`, upload.array('fichiers', 20), wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    const fichiers = (req.files || []).map((f) => ({ url: `/uploads/${f.filename}`, nom: f.originalname, mime: f.mimetype }));
    repondre(res, V.ajouterPhotos(req.params.id, fichiers, currentUser(req)), req.params.id);
  }));
  app.post(`${base}/photos/retirer`, wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    repondre(res, V.retirerPhoto(req.params.id, String(req.body?.url || '')), req.params.id);
  }));
  app.post(`${base}/lancer`, wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    repondre(res, V.lancerVisite(req.params.id, currentUser(req), req.body?.note), req.params.id);
  }));
  app.post(`${base}/message`, wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    repondre(res, V.envoyerMessage(req.params.id, currentUser(req), req.body?.texte), req.params.id);
  }));
  app.post(`${base}/retirer`, wrap((req, res) => {
    if (!admin(req)) return reserve(res);
    repondre(res, V.retirerVisite(req.params.id), req.params.id);
  }));

  // La session Claude Code, à la clé du clone seule.
  const C = () => import('../clone.js');
  const refuse = (res) => res.status(403).json({ error: 'Réservé.' });
  app.get('/api/clone/visites', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    ok(res, { demandes: V.demandesEnAttente() });
  }));
  app.get('/api/clone/visites/:id/photo/:n', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    const chemin = V.cheminPhoto(req.params.id, Number(req.params.n));
    if (!chemin) return res.status(404).json({ error: 'Photo introuvable' });
    res.sendFile(chemin);
  }));
  // Un fichier de la visite en place, pour la modifier (visite.json, p/, m/, r/).
  app.get('/api/clone/visites/:id/en-place', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    const chemin = V.cheminFichierVisite(req.params.id, String(req.query.chemin || ''));
    if (!chemin) return res.status(404).json({ error: 'Fichier introuvable' });
    res.sendFile(chemin);
  }));
  // Une retouche : seules les images changées, puis « fin » (visite.json neuf ou celui en place). Avant les routes à
  // version, que « en-place » ne prenne pas la place d'une version.
  app.put('/api/clone/visites/:id/en-place/fichier', express.raw({ type: () => true, limit: '40mb' }), wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    repondre(res, V.retoucherFichier(req.params.id, String(req.query.chemin || ''), req.body));
  }));
  app.post('/api/clone/visites/:id/en-place/fin', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    repondre(res, V.finirRetouche(req.params.id, { visite: req.body?.visite || null, fichiers: Array.isArray(req.body?.fichiers) ? req.body.fichiers : [], reponse: req.body?.reponse }));
  }));
  app.post('/api/clone/visites/:id/reponse', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    repondre(res, V.repondreVisite(req.params.id, req.body?.texte));
  }));
  // Un fichier à la fois, en corps brut : un panorama pèse un à deux Mo, une maquette jusqu'à quatre.
  app.put('/api/clone/visites/:id/:version/fichier', express.raw({ type: () => true, limit: '40mb' }), wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    repondre(res, V.ecrireFichier(req.params.id, req.params.version, String(req.query.chemin || ''), req.body));
  }));
  app.post('/api/clone/visites/:id/:version/fin', wrap(async (req, res) => {
    if (!(await C()).parLeClone(req)) return refuse(res);
    repondre(res, V.poserVisite(req.params.id, req.params.version, req.body?.visite || req.body, req.body?.reponse));
  }));
}
