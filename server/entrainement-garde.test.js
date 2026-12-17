// Le terrain d'entraînement ne sort pas (16 déc. 2026, Jules : « coupe toute sortie : Twenty, Google, Resend, Yousign ;
// prouve-le par un test »). Un processus chargé avec la garde, comme le serveur du terrain, essaie de joindre chaque
// service par tous les chemins (fetch, https, tls, net, le SDK d'Anthropic) : tout échoue avant la connexion, chaque
// essai est noté, la machine elle-même reste joignable, et une écriture dans le dépôt part dans le terrain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const DEPOT = path.resolve(new URL('..', import.meta.url).pathname);
const GARDE = path.join(DEPOT, 'scripts', 'entrainement', 'garde.mjs');

const ESSAI = `
import http from 'node:http'; import https from 'node:https'; import net from 'node:net'; import tls from 'node:tls'; import fs from 'node:fs';
const HOTES = ['twenty-server-fra.onrender.com', 'oauth2.googleapis.com', 'www.googleapis.com', 'gmail.googleapis.com', 'api.resend.com', 'api.yousign.app', 'api.anthropic.com', 'api.mistral.ai'];
const r = {};
const essai = async (nom, f) => { try { await f(); r[nom] = 'SORTI'; } catch (e) { r[nom] = [e?.message, e?.cause?.message, e?.cause?.cause?.message].filter(Boolean).join(' / ') || String(e); } };
for (const h of HOTES) {
  await essai('fetch ' + h, () => fetch('https://' + h + '/'));
  await essai('https ' + h, () => new Promise((ok, ko) => { const q = https.get('https://' + h + '/', ok); q.on('error', ko); q.setTimeout(8000, () => ko(new Error('délai'))); }));
  await essai('tls ' + h, () => new Promise((ok, ko) => { const s = tls.connect(443, h, { servername: h }, () => { s.end(); ok(); }); s.on('error', ko); }));
  await essai('net ' + h, () => new Promise((ok, ko) => { const s = net.connect({ host: h, port: 443 }, () => { s.end(); ok(); }); s.on('error', ko); }));
}
const Anthropic = (await import(process.env.SDK_ANTHROPIC)).default;
await essai('sdk anthropic', () => new Anthropic({ apiKey: 'faux', maxRetries: 0 }).messages.create({ model: 'x', max_tokens: 1, messages: [{ role: 'user', content: 'x' }] }));
const srv = http.createServer((q, s) => s.end('ici')).listen(0, '127.0.0.1');
await new Promise((ok) => srv.on('listening', ok));
r.local = await (await fetch('http://127.0.0.1:' + srv.address().port + '/')).text();
srv.close();
fs.writeFileSync(process.env.CIBLE_DEPOT, 'ne doit pas arriver');
console.log(JSON.stringify(r));
`;

test('terrain : aucune sortie vers Twenty, Google, Resend, Yousign, Anthropic, Mistral ; la machine reste joignable ; le dépôt intact', () => {
  const terrain = fs.mkdtempSync(path.join(os.tmpdir(), 'terrain-'));
  const script = path.join(terrain, 'essai.mjs');
  fs.writeFileSync(script, ESSAI);
  const cible = path.join(DEPOT, 'server', 'data', `__garde-essai-${process.pid}.txt`);
  const out = spawnSync(process.execPath, ['--import', GARDE, script], {
    cwd: DEPOT, encoding: 'utf8', timeout: 60000,
    env: { PATH: process.env.PATH, KLOCKA_ENTRAINEMENT: terrain, CIBLE_DEPOT: cible, SDK_ANTHROPIC: pathToFileURL(createRequire(import.meta.url).resolve('@anthropic-ai/sdk')).href },
  });
  assert.equal(out.status, 0, out.stderr);
  const r = JSON.parse(out.stdout.trim().split('\n').pop());
  const sorties = Object.entries(r).filter(([k, v]) => k !== 'local' && !/Terrain d'entraînement : sortie bloquée/.test(v));
  assert.deepEqual(sorties, [], `connexions qui n'ont pas été bloquées : ${JSON.stringify(sorties)}`);
  assert.equal(Object.keys(r).length, 8 * 4 + 2);
  assert.equal(r.local, 'ici');
  // Le dépôt n'a rien reçu ; l'écriture est dans le terrain.
  assert.equal(fs.existsSync(cible), false);
  assert.ok(fs.existsSync(path.join(terrain, 'hors-base', path.relative(DEPOT, cible))));
  const journal = fs.readFileSync(path.join(terrain, 'sorties-bloquees.log'), 'utf8');
  for (const h of ['twenty-server-fra.onrender.com', 'api.resend.com', 'api.yousign.app', 'oauth2.googleapis.com', 'api.anthropic.com']) assert.match(journal, new RegExp(h.replace(/\./g, '\\.')));
  fs.rmSync(terrain, { recursive: true, force: true });
});

test('terrain : le serveur ne reçoit ni le .env ni aucune clé du poste', async () => {
  process.env.TWENTY_API_KEY_ESSAI = 'secret';
  const { envTerrain, RACINE } = await import('../scripts/entrainement/terrain.mjs');
  const env = envTerrain();
  delete process.env.TWENTY_API_KEY_ESSAI;
  assert.equal(fs.readFileSync(env.DOTENV_CONFIG_PATH, 'utf8'), '');
  assert.deepEqual(Object.keys(env).filter((k) => /KEY|TOKEN|SECRET|PASS|MOT_DE_PASSE|JETON|TWENTY|RESEND|GOOGLE|YOUSIGN|ANTHROPIC|MISTRAL/i.test(k)), []);
  assert.ok(env.KLOCKA_DATA_DIR.startsWith(RACINE) && !env.KLOCKA_DATA_DIR.startsWith(path.join(DEPOT, 'server')));
  assert.match(env.NODE_OPTIONS, /garde\.mjs/);
});
