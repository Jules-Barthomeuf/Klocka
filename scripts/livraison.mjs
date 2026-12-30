// Ce que la construction prépare pour que les pages s'ouvrent vite (29 déc. 2026, Jules : « réduis les temps de chargement
// au maximum possible »). Trois choses, appelées par vite.config.js :
//   - paquetDe : le socle (React, requêtes, animations, icônes) dans ses propres fichiers. Leur empreinte ne change pas
//     d'une mise en ligne à l'autre : le navigateur ne les retélécharge plus. Les icônes étaient un fichier chacune.
//   - dist/pages-fichiers.json : les fichiers de chaque page, que le serveur annonce dans le HTML (server/page-html.js).
//   - un double .br de chaque fichier d'assets, compressé une fois pour toutes, au lieu d'à chaque demande.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { ADRESSES } from '../src/lib/adresses.js';

const SOCLE = /^(react|react-dom|scheduler|react-router|react-router-dom|@tanstack\/(react-query|query-core))$/;
const ANIMATION = /^(framer-motion|motion-dom|motion-utils)$/;

/** Le paquet npm d'un module (« @radix-ui/react-dialog »), ou null. */
export function paquetNpm(id) {
  const m = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(String(id).replace(/\\/g, '/'));
  return m ? m[1] : null;
}

/** Pure : le fichier commun où ranger un module, ou undefined (Rollup décide). */
export function paquetDe(id) {
  const p = paquetNpm(id);
  if (!p) return undefined;
  if (SOCLE.test(p)) return 'socle';
  if (ANIMATION.test(p)) return 'animation';
  if (p === 'lucide-react') return 'icones';
  return undefined;
}

/** Pure : adresse en minuscules → les fichiers (js et css) de sa page, sans ceux que l'entrée charge déjà. */
export function fichiersDesPages(bundle, adresses = ADRESSES) {
  const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
  const par = new Map(chunks.map((c) => [c.fileName, c]));
  const fermer = (f, vus = new Set()) => {
    if (vus.has(f) || !par.has(f)) return vus;
    vus.add(f);
    for (const i of par.get(f).imports) fermer(i, vus);
    return vus;
  };
  const entree = new Set();
  for (const c of chunks) if (c.isEntry) for (const f of fermer(c.fileName)) entree.add(f);
  const css = (f) => [...(par.get(f)?.viteMetadata?.importedCss || [])];
  const cssEntree = new Set([...entree].flatMap(css));
  const pages = new Map();
  // Par les modules que porte chaque fichier, pas par son nom : Rollup réunit de petites pages dans un même fichier.
  for (const c of chunks) {
    let f = null;
    for (const id of c.moduleIds || Object.keys(c.modules || {})) {
      const nom = /\/src\/pages\/([A-Za-z0-9_]+)\.jsx$/.exec(String(id).replace(/\\/g, '/'))?.[1];
      if (!nom) continue;
      if (!f) { const js = [...fermer(c.fileName)].filter((x) => !entree.has(x)); f = { js, css: [...new Set(js.flatMap(css))].filter((x) => !cssEntree.has(x)) }; }
      pages.set(nom, f);
    }
  }
  const table = {};
  for (const [page, adresse] of Object.entries(adresses)) if (pages.has(page)) table[adresse.toLowerCase()] = pages.get(page);
  return table;
}

const brotli = promisify(zlib.brotliCompress);
async function compresser(dossier) {
  const file = fs.readdirSync(dossier).filter((f) => /\.(m?js|css|svg)$/.test(f));
  const suivant = async () => {
    for (let f = file.pop(); f; f = file.pop()) {
      const p = path.join(dossier, f);
      const b = fs.readFileSync(p);
      if (b.length < 1024) continue;
      fs.writeFileSync(`${p}.br`, await brotli(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }));
    }
  };
  await Promise.all([suivant(), suivant(), suivant(), suivant()]);
}

export function preparerLivraison() {
  let sortie = null;
  return {
    name: 'klocka-livraison',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      this.emitFile({ type: 'asset', fileName: 'pages-fichiers.json', source: JSON.stringify(fichiersDesPages(bundle)) });
    },
    writeBundle(options) { sortie = options.dir; },
    async closeBundle() { if (sortie) await compresser(path.join(sortie, 'assets')); },
  };
}
