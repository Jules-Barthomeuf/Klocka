#!/usr/bin/env node
// Le terrain d'entraînement (16 déc. 2026, Jules) : un second Klocka, à côté du vrai, sur sa propre base et sans aucune
// sortie. Serveur sur :3101, page sur :5174 ; la base, les fichiers et le journal des sorties bloquées dans .entrainement/.
//   node scripts/entrainement/terrain.mjs graine     pose le dossier et le projet fictifs (une fois), et un jeton
//   node scripts/entrainement/terrain.mjs serveur    lance le serveur et la page du terrain
//   node scripts/entrainement/terrain.mjs neuf       efface le terrain (jamais la vraie base) puis le regraine
// Rien du .env n'est lu : aucune clé (Twenty, Google, Resend, Yousign, Anthropic, Mistral) n'arrive au serveur, et la
// garde (garde.mjs) coupe en plus toute connexion qui sort de la machine.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEPOT = path.resolve(new URL('../..', import.meta.url).pathname);
export const RACINE = path.join(DEPOT, '.entrainement');
export const PORT_SERVEUR = 3101;
export const PORT_PAGE = 5174;
const GARDE = path.join(DEPOT, 'scripts', 'entrainement', 'garde.mjs');

/** L'environnement du terrain : rien hérité du .env ni des clés du poste. */
export function envTerrain() {
  fs.mkdirSync(path.join(RACINE, 'data'), { recursive: true });
  const vide = path.join(RACINE, 'vide.env');
  if (!fs.existsSync(vide)) fs.writeFileSync(vide, '');
  const garder = ['PATH', 'HOME', 'USER', 'SHELL', 'TMPDIR', 'LANG', 'TERM'];
  return {
    ...Object.fromEntries(garder.filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
    KLOCKA_ENTRAINEMENT: RACINE,
    KLOCKA_DATA_DIR: path.join(RACINE, 'data'),
    DOTENV_CONFIG_PATH: vide,
    PORT: String(PORT_SERVEUR),
    APP_URL: `http://localhost:${PORT_PAGE}`,
    NODE_OPTIONS: `--import=${GARDE}`,
    LLM_PROVIDER: 'none',
    // Les tâches de fond du serveur (veille, boucles, rattrapages) dorment, comme dans le bac à sable de l'agent testeur.
    KLOCKA_BAC_A_SABLE: '1',
  };
}

function graine() {
  const r = spawnSync(process.execPath, [path.join(DEPOT, 'scripts', 'entrainement', 'graine.mjs')], { env: envTerrain(), cwd: DEPOT, encoding: 'utf8' });
  if (r.status !== 0) { process.stderr.write(r.stderr || ''); process.exit(1); }
  process.stdout.write(r.stdout.split('\n').filter((l) => l.startsWith('{')).join('\n') + '\n');
}

function serveur() {
  const env = envTerrain();
  const log = fs.openSync(path.join(RACINE, 'serveur.log'), 'a');
  const s = spawn(process.execPath, [path.join(DEPOT, 'server', 'index.js')], { env, cwd: DEPOT, stdio: ['ignore', log, log] });
  // La page : le même code que l'app, son proxy vers le serveur du terrain. Vite n'a pas besoin de la garde.
  const pageEnv = { ...process.env, VITE_BACKEND_URL: `http://localhost:${PORT_SERVEUR}` };
  const v = spawn(path.join(DEPOT, 'node_modules', '.bin', 'vite'), ['--port', String(PORT_PAGE), '--strictPort'], { env: pageEnv, cwd: DEPOT, stdio: ['ignore', log, log] });
  const fin = () => { s.kill(); v.kill(); process.exit(0); };
  process.on('SIGINT', fin); process.on('SIGTERM', fin);
  s.on('exit', (c) => { console.error(`[terrain] serveur arrêté (${c})`); v.kill(); process.exit(1); });
  console.log(`[terrain] serveur :${PORT_SERVEUR}, page http://localhost:${PORT_PAGE} (journal : .entrainement/serveur.log)`);
}

const quoi = process.argv[2];
if (quoi === 'graine') graine();
else if (quoi === 'serveur') serveur();
else if (quoi === 'neuf') {
  if (!RACINE.endsWith(`${path.sep}.entrainement`)) throw new Error('Refus : ce n\'est pas le dossier du terrain.');
  fs.rmSync(RACINE, { recursive: true, force: true });
  graine();
} else if (import.meta.url === `file://${process.argv[1]}`) console.log('Usage : terrain.mjs graine | serveur | neuf');
