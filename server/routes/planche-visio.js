// La planche des écrans de l'appel de stratégie (12 déc. 2026, Jules : « une page avec les écrans, avant, pendant et les
// différents écrans après l'appel ; naviguer entre les étapes et dans chaque écran »). La page /PlancheVisio fait tourner
// le vrai panneau de l'extension (extensions/klocka/visio.js) dans un cadre (public/planche-visio.html), avec une fausse
// extension et un faux serveur qui rejouent un appel : ni IA, ni Twenty, ni mail. Ici, seulement les fichiers du panneau,
// lus dans le dossier de l'extension, pour l'équipe.

import fs from 'node:fs';
import { currentUser } from '../contexte.js';

const PERMIS = {
  'visio.js': 'text/javascript; charset=utf-8',
  'apparence.js': 'text/javascript; charset=utf-8',
  'etoiles.js': 'text/javascript; charset=utf-8',
  'polices/inter.woff2': 'font/woff2',
  'polices/dm-sans.woff2': 'font/woff2',
  'polices/instrument-sans.woff2': 'font/woff2',
};

export function monterPlancheVisio(app) {
  app.get('/api/planche-visio/ext/*', (req, res) => {
    if (currentUser(req)?.role !== 'admin') { res.status(403).json({ error: "Réservé à l'équipe." }); return; }
    const f = req.params[0];
    if (!PERMIS[f]) { res.status(404).end(); return; }
    res.type(PERMIS[f]).set('Cache-Control', 'no-store');
    res.send(fs.readFileSync(new URL(`../../extensions/klocka/${f}`, import.meta.url)));
  });
}
