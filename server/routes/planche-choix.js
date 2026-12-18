// Les choix faits sur une planche (18 déc. 2026, Jules : « une planche, trois possibilités pour chaque truc, et un bouton
// pour choisir définitivement, comme ça tu as directement le résultat »). Un fichier par planche dans server/data (hors
// git), relu par Claude pour poser les versions choisies. Réservé à l'équipe ; rien d'autre ne s'y branche.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentUser } from '../contexte.js';

const DOSSIER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'planches');
const fichier = (nom) => path.join(DOSSIER, `${nom}.json`);
const nomValide = (n) => /^[a-z0-9-]{1,40}$/.test(String(n || ''));

export function monterPlancheChoix(app) {
  app.get('/api/planche-choix/:nom', (req, res) => {
    if (currentUser(req)?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    if (!nomValide(req.params.nom)) { res.status(400).json({ error: 'Planche inconnue.' }); return; }
    try { res.json(JSON.parse(fs.readFileSync(fichier(req.params.nom), 'utf8'))); } catch { res.json({ choix: {} }); }
  });
  app.post('/api/planche-choix/:nom', (req, res) => {
    const u = currentUser(req);
    if (u?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    if (!nomValide(req.params.nom)) { res.status(400).json({ error: 'Planche inconnue.' }); return; }
    const choix = req.body?.choix;
    if (!choix || typeof choix !== 'object') { res.status(400).json({ error: 'Aucun choix.' }); return; }
    const propre = Object.fromEntries(Object.entries(choix).filter(([k, v]) => nomValide(k) && /^[A-Z]$/.test(String(v))).slice(0, 20));
    const notes = Object.fromEntries(Object.entries(req.body?.notes || {}).filter(([k]) => nomValide(k)).map(([k, v]) => [k, String(v || '').slice(0, 2000)]));
    const valide = !!req.body?.valide;
    fs.mkdirSync(DOSSIER, { recursive: true });
    const r = { choix: propre, notes, valide, par: u.email || null, le: new Date().toISOString() };
    fs.writeFileSync(fichier(req.params.nom), JSON.stringify(r, null, 2));
    res.json(r);
  });
}
