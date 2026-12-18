// Parler à l'API du clone avec sa clé (18 déc. 2026) : node scripts/clone-api.mjs <GET|POST> <chemin> [fichier.json]
// Le chemin commence par http pour le site en ligne, sinon il vise le serveur local.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secret = (fs.readFileSync(path.join(racine, '.env'), 'utf8').match(/^KLOCKA_SEED_KEY=(.*)$/m)?.[1] || '').replace(/^["']|["']$/g, '');
const cle = crypto.createHmac('sha256', secret).update('klocka-clone-feedback-v1').digest('hex');
const [methode = 'GET', chemin = '/api/clone/propositions', fichier] = process.argv.slice(2);
const url = /^https?:/.test(chemin) ? chemin : `http://localhost:3001${chemin}`;
const r = await fetch(url, { method: methode, headers: { 'x-klocka-clone': cle, 'Content-Type': 'application/json' }, body: fichier ? fs.readFileSync(fichier, 'utf8') : methode === 'POST' ? '{}' : undefined });
console.log(r.status, (await r.text()).slice(0, 2000));
