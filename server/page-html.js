// La page de l'application et ses fichiers, servis au plus vite (29 déc. 2026, Jules : « réduis les temps de chargement au
// maximum possible »).
//
//   - Le HTML annonce les fichiers de la page demandée (<link rel="modulepreload">) : le navigateur les prend en même temps
//     que l'application, au lieu de les découvrir un à un une fois la session vérifiée. La table vient de la construction
//     (dist/pages-fichiers.json, scripts/livraison.mjs) ; sans elle, la page part telle quelle.
//   - Les fichiers d'assets partent dans leur double .br, compressé à la construction, sans rien recompresser.

import fs from 'fs';
import path from 'path';

/** Pure : index.html, avec les fichiers de la page de ce chemin annoncés dans <head>. */
export function avecFichiersDeLaPage(html, chemin, table) {
  const segment = String(chemin || '').replace(/^\/+/, '').split(/[/?#]/)[0].toLowerCase();
  const f = segment && table && Object.hasOwn(table, segment) ? table[segment] : null;
  if (!f) return html;
  const liens = [
    ...(f.css || []).map((x) => `<link rel="preload" as="style" crossorigin href="/${x}">`),
    ...(f.js || []).map((x) => `<link rel="modulepreload" crossorigin fetchpriority="low" href="/${x}">`),
  ].join('');
  return String(html).replace('</head>', () => `${liens}</head>`);
}

/**
 * Pure : la session et les réglages posés dans la page (29 déc. 2026) : l'application s'ouvrait, puis attendait un
 * aller-retour de plus pour savoir qui l'ouvre. `le` : index.html ignore une page ressortie de la mémoire du navigateur.
 * « < » est échappé : rien de ce que contient un compte ne peut fermer la balise.
 */
export function avecDepart(html, reponses, maintenant = Date.now()) {
  if (!reponses) return html;
  const json = JSON.stringify({ le: maintenant, reponses }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return String(html).replace('<!--klocka-depart-->', () => `<script type="application/json" id="klocka-depart">${json}</script>`);
}

/** Lit index.html et sa table, relus seulement quand la construction les a changés. */
export function lecteurDePage(dist) {
  let garde = null;
  return (chemin) => {
    const index = path.join(dist, 'index.html');
    const sig = fs.statSync(index).mtimeMs;
    if (!garde || garde.sig !== sig) {
      let table = null;
      try { table = JSON.parse(fs.readFileSync(path.join(dist, 'pages-fichiers.json'), 'utf8')); } catch { /* construction d'avant */ }
      garde = { sig, html: fs.readFileSync(index, 'utf8'), table };
    }
    return avecFichiersDeLaPage(garde.html, chemin, garde.table);
  };
}

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

/** Middleware : le double .br d'un fichier d'assets, si le navigateur l'accepte et s'il existe. */
export function assetsCompresses(dist) {
  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const nom = /^\/assets\/([A-Za-z0-9_.-]+)$/.exec(req.path)?.[1];
    const type = nom && TYPES[path.extname(nom)];
    if (!type || !/\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) return next();
    const fichier = path.join(dist, 'assets', `${nom}.br`);
    fs.access(fichier, fs.constants.R_OK, (absent) => {
      if (absent) return next();
      res.vary('Accept-Encoding');
      return res.sendFile(fichier, { cacheControl: false, headers: { 'Content-Type': type, 'Content-Encoding': 'br', 'Cache-Control': 'public, max-age=31536000, immutable' } }, (e) => { if (e && !res.headersSent) next(e); });
    });
  };
}
