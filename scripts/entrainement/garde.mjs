// Le terrain d'entraînement (16 déc. 2026, Jules : « une base séparée ; coupe toute sortie : Twenty, Google, Resend,
// Yousign ; prouve-le par un test »). Chargé avant le serveur (node --import), ce module :
//   1. coupe le réseau : toute connexion qui ne va pas à cette machine (127.0.0.1, ::1, localhost, un fichier de socket)
//      échoue avant même la résolution du nom. Twenty, Google, Resend, Yousign, Anthropic, Mistral : tout est dehors ;
//   2. garde le disque : une écriture hors du dossier d'entraînement (docs/etat-plateforme.md, server/data/…) part dans
//      KLOCKA_ENTRAINEMENT/hors-base/ au lieu du vrai fichier, sans casser le code qui écrit.
// Chaque tentative bloquée est notée dans KLOCKA_ENTRAINEMENT/sorties-bloquees.log.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const RACINE = path.resolve(process.env.KLOCKA_ENTRAINEMENT || '');
if (!process.env.KLOCKA_ENTRAINEMENT) throw new Error('KLOCKA_ENTRAINEMENT manque : la garde refuse de démarrer sans dossier.');
const JOURNAL = path.join(RACINE, 'sorties-bloquees.log');
const HORS_BASE = path.join(RACINE, 'hors-base');

const ecrireBrut = fs.appendFileSync.bind(fs);
const noter = (genre, quoi) => { try { ecrireBrut(JOURNAL, `${new Date().toISOString()} ${genre} ${quoi}\n`); } catch { /* le journal ne bloque rien */ } };

// --- Réseau ------------------------------------------------------------------------------------------------------------
const LOCAL = new Set(['127.0.0.1', '::1', 'localhost', '::ffff:127.0.0.1']);
export const estLocal = (hote) => !hote || LOCAL.has(String(hote).replace(/^\[|\]$/g, '').toLowerCase());

/** Les arguments de net.Socket#connect, sous toutes leurs formes : (options), (port, host), (path). */
function cibleDe(args) {
  const a = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (a && typeof a === 'object') return a.path ? { local: true, texte: a.path } : { hote: a.host || 'localhost', port: a.port };
  if (typeof a === 'string' && Number.isNaN(Number(a))) return { local: true, texte: a };
  return { hote: typeof args[1] === 'string' ? args[1] : 'localhost', port: a };
}

const connecter = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connectGarde(...args) {
  const c = cibleDe(args);
  if (c.local || estLocal(c.hote)) return connecter.apply(this, args);
  noter('reseau', `${c.hote}:${c.port}`);
  const err = Object.assign(new Error(`Terrain d'entraînement : sortie bloquée vers ${c.hote}`), { code: 'ECONNREFUSED' });
  process.nextTick(() => this.destroy(err));
  return this;
};

const fetchOrigine = globalThis.fetch;
globalThis.fetch = async function fetchGarde(entree, init) {
  const url = new URL(typeof entree === 'string' || entree instanceof URL ? String(entree) : entree.url);
  if (!estLocal(url.hostname)) {
    noter('fetch', url.origin);
    throw new TypeError(`Terrain d'entraînement : sortie bloquée vers ${url.hostname}`);
  }
  return fetchOrigine(entree, init);
};

// --- Disque ------------------------------------------------------------------------------------------------------------
const DEPOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
export const dansLeTerrain = (p) => { const r = path.resolve(String(p)); return r === RACINE || r.startsWith(RACINE + path.sep) || r.startsWith('/tmp/') || r.startsWith('/private/') || r.startsWith('/var/folders/'); };
/** Un chemin du dépôt hors du terrain : son double dans hors-base/, dossiers créés. */
export function detourner(p) {
  if (typeof p !== 'string' && !(p instanceof URL)) return p;
  const r = path.resolve(p instanceof URL ? p.pathname : p);
  if (dansLeTerrain(r)) return p;
  const double = path.join(HORS_BASE, path.relative(DEPOT, r).replace(/^(\.\.[/\\])+/, 'dehors/'));
  noter('disque', r);
  fs.mkdirSync(path.dirname(double), { recursive: true });
  return double;
}
for (const nom of ['writeFileSync', 'appendFileSync', 'createWriteStream', 'writeFile', 'appendFile', 'renameSync', 'copyFileSync', 'unlinkSync', 'rmSync']) {
  const origine = fs[nom];
  if (typeof origine !== 'function') continue;
  fs[nom] = function disqueGarde(cible, ...reste) {
    if (nom === 'renameSync' || nom === 'copyFileSync') return origine.call(fs, cible, detourner(reste[0]), ...reste.slice(1));
    // Effacer un vrai fichier : rien ne se passe (le double n'existe pas, et le vrai reste).
    if ((nom === 'unlinkSync' || nom === 'rmSync') && !dansLeTerrain(path.resolve(String(cible)))) { noter('disque-efface', cible); return undefined; }
    return origine.call(fs, detourner(cible), ...reste);
  };
}
for (const nom of ['writeFile', 'appendFile', 'rm', 'unlink']) {
  const origine = fs.promises[nom];
  fs.promises[nom] = function disqueGardeP(cible, ...reste) {
    if ((nom === 'rm' || nom === 'unlink') && !dansLeTerrain(path.resolve(String(cible)))) { noter('disque-efface', cible); return Promise.resolve(); }
    return origine.call(fs.promises, detourner(cible), ...reste);
  };
}

export const GARDE_ACTIVE = true;
