// Le numéro envoyé sur le portable (9 déc. 2026, Jules : « on clique sur Appeler, ça envoie le numéro dans le téléphone, on
// clique dessus, ça appelle sur notre portable, on met en haut-parleur, et l'ordinateur enregistre comme actuellement »).
// Une notification de Klocka, installée sur l'écran d'accueil du portable : la notification part vide (aucun chiffrement à
// faire) ; le service worker du portable demande alors l'appel qui l'attend (public/sw.js), et un tap le lance.
// Les notifications passent par Apple ou Google, sans frais ; elles sont signées par une paire de clés VAPID créée ici une
// fois et gardée en base (rien à poser dans l'environnement).

import crypto from 'crypto';
import { Records } from './db.js';

const CLES = 'ClePortable';
const ABONNEMENTS = 'PortableAbonnement';
const ATTENTE_MS = 3 * 60000;
const SUJET = 'https://app.klocka.immo';
const bas = (v) => String(v || '').trim().toLowerCase();
const b64 = (buf) => Buffer.from(buf).toString('base64url');

/** La paire de clés de Klocka : créée au premier usage, puis toujours la même (les portables abonnés en dépendent). */
export function cles() {
  const deja = Records.list(CLES)[0];
  if (deja?.publique && deja?.jwk) return deja;
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const brute = publicKey.export({ format: 'der', type: 'spki' }).subarray(-65);
  return Records.create(CLES, { publique: b64(brute), jwk, cree_le: new Date().toISOString() });
}

/** Pure : le jeton qui signe un envoi vers un service de notifications (RFC 8292). */
export function jetonVapid(endpoint, { jwk, maintenant = Date.now() }) {
  const aud = new URL(endpoint).origin;
  const tete = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const corps = b64(JSON.stringify({ aud, exp: Math.floor(maintenant / 1000) + 12 * 3600, sub: SUJET }));
  const cle = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  const signature = crypto.sign('sha256', Buffer.from(`${tete}.${corps}`), { key: cle, dsaEncoding: 'ieee-p1363' });
  return `${tete}.${corps}.${b64(signature)}`;
}

/** Pure : un abonnement envoyé par le navigateur du portable, réduit à ce qui sert. */
export function abonnementPropre(a) {
  const endpoint = String(a?.endpoint || '');
  if (!/^https:\/\/[^\s]+$/.test(endpoint) || endpoint.length > 1000) return null;
  return { endpoint };
}

export function abonner(user, brut, { appareil = null } = {}) {
  const a = abonnementPropre(brut);
  if (!user?.email || !a) return { ok: false, error: 'Abonnement illisible.' };
  const deja = Records.filter(ABONNEMENTS, { endpoint: a.endpoint })[0];
  const fiche = { par: bas(user.email), endpoint: a.endpoint, appareil: String(appareil || '').slice(0, 160) || null, le: new Date().toISOString() };
  if (deja) Records.update(ABONNEMENTS, deja.id, fiche); else Records.create(ABONNEMENTS, fiche);
  return { ok: true, portables: portablesDe(user).length };
}

export function desabonner(user, endpoint) {
  for (const x of Records.filter(ABONNEMENTS, { endpoint: String(endpoint || '') })) if (x.par === bas(user?.email)) Records.delete(ABONNEMENTS, x.id);
  return { ok: true, portables: portablesDe(user).length };
}

export const portablesDe = (user) => Records.filter(ABONNEMENTS, { par: bas(user?.email) });

// L'appel qui attend son portable : un par personne, trois minutes.
const ATTENTES = new Map();

/** Pure : un numéro gardé tel qu'il se compose (chiffres et « + »), ou null. */
export function numeroPropre(t) {
  const n = String(t || '').replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  return /^\+?\d{6,15}$/.test(n) ? n : null;
}

/** « Appeler » : le numéro attend le portable, et une notification part vers chacun de ses portables. */
export async function envoyerAuPortable(user, { telephone, qui = null }, { envoyer = fetch } = {}) {
  const numero = numeroPropre(telephone);
  if (!numero) return { ok: false, error: 'Numéro illisible.' };
  const portables = portablesDe(user);
  if (!portables.length) return { ok: true, envoye: 0 };
  ATTENTES.set(bas(user.email), { telephone: numero, affiche: String(telephone).trim().slice(0, 40), qui: String(qui || '').trim().slice(0, 120) || null, le: Date.now() });
  const { publique, jwk } = cles();
  let envoye = 0;
  await Promise.all(portables.map(async (p) => {
    try {
      const r = await envoyer(p.endpoint, { method: 'POST', headers: { TTL: '120', Urgency: 'high', Authorization: `vapid t=${jetonVapid(p.endpoint, { jwk })}, k=${publique}`, 'Content-Length': '0' } });
      if (r.status === 404 || r.status === 410) Records.delete(ABONNEMENTS, p.id);
      else if (r.ok) envoye += 1;
      else console.warn(`[portable] ${r.status} pour ${user.email} : ${String(await r.text().catch(() => '')).slice(0, 200)}`);
    } catch (e) { console.warn('[portable]', e?.message || e); }
  }));
  return { ok: true, envoye };
}

/** Ce que le portable demande en recevant la notification : l'appel qui l'attend, une fois. */
export function appelEnAttente(user) {
  const k = bas(user?.email);
  const a = ATTENTES.get(k);
  if (!a || Date.now() - a.le > ATTENTE_MS) return null;
  return { telephone: a.telephone, affiche: a.affiche, qui: a.qui };
}
