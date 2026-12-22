// Le numéro envoyé sur le portable (9 déc. 2026, Jules : « on clique sur Appeler, ça envoie le numéro dans le téléphone, on
// clique dessus, ça appelle sur notre portable, on met en haut-parleur, et l'ordinateur enregistre comme actuellement »).
// Une notification de Klocka, installée sur l'écran d'accueil du portable : la notification part vide (aucun chiffrement à
// faire) ; le service worker du portable demande alors l'appel qui l'attend (public/sw.js), et un tap le lance.
// Les notifications passent par Apple ou Google, sans frais ; elles sont signées par une paire de clés VAPID créée ici une
// fois et gardée en base (rien à poser dans l'environnement).

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
  return pousser(user, portables, envoyer);
}

async function pousser(user, portables, envoyer) {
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

// Klock sur les notifications de l'assistant (22 déc. 2026, Jules : « l'application, c'est l'application ; la notification
// pour cliquer sur le numéro, et celle qui reste pour enregistrer un appel, ça touche à l'assistant : je veux Klock ») :
// l'appel (et le SMS) envoyés depuis l'ordinateur, et « On t'appelle ? ». Pour l'équipe seulement : les mandataires ne
// voient jamais Klock. Le service worker prend l'icône de Klock quand `klock` est là ; sinon l'étoile, comme l'application.
const TAG_ENREGISTRER = 'klocka-enregistrer';
const deLEquipe = (user, k) => (user?.role || Records.findBy('User', 'email', k)?.role) === 'admin';

/** Ce que le portable demande en recevant la notification : l'appel qui l'attend, une fois. */
export function appelEnAttente(user) {
  const k = bas(user?.email);
  const a = ATTENTES.get(k);
  if (!a || Date.now() - a.le > ATTENTE_MS) return null;
  const klock = (a.notif ? a.tag === TAG_ENREGISTRER : true) && deLEquipe(user, k) ? { klock: true } : {};
  if (a.notif) return { notif: true, titre: a.titre, corps: a.corps || '', url: a.url || '/', ...(a.tag ? { tag: a.tag } : {}), ...(a.garder ? { garder: true } : {}), ...klock };
  return { telephone: a.telephone, affiche: a.affiche, qui: a.qui, ...(a.sms ? { sms: true, texte: a.texte, titre: a.titre || null } : {}), ...klock };
}

// --- Une simple nouvelle pour l'équipe (11 déc. 2026, Jules : « lorsqu'un client se connecte à la plateforme, ça nous
// met une notification sur le téléphone ») : à chaque membre de l'équipe dont un portable est relié ; un tap ouvre `url`.
export async function notifierEquipe({ titre, corps = '', url = '/' }, { envoyer = fetch } = {}) {
  const pars = [...new Set(Records.list(ABONNEMENTS).map((x) => x.par).filter(Boolean))];
  let envoye = 0;
  for (const par of pars) {
    if (Records.findBy('User', 'email', par)?.role !== 'admin') continue;
    envoye += (await notifierPersonne(par, { titre, corps, url }, { envoyer })).envoye;
  }
  return { ok: true, envoye };
}

/** Une nouvelle pour une personne, sur chacun de ses portables reliés (aucun : rien ne part). */
// `tag` et `garder` (20 déc. 2026, l'enregistrement d'un appel depuis le portable) : une notification à elle, qui reste
// affichée jusqu'au tap (server/enregistrer-appel.js).
export async function notifierPersonne(email, { titre, corps = '', url = '/', tag = null, garder = false }, { envoyer = fetch } = {}) {
  const user = { email: bas(email) };
  const portables = portablesDe(user);
  if (!user.email || !portables.length) return { ok: true, envoye: 0 };
  ATTENTES.set(user.email, { notif: true, titre: net(titre, 120), corps: net(corps, 200), url: String(url || '/').slice(0, 300), tag: tag ? net(tag, 40) : null, garder: !!garder, le: Date.now() });
  return pousser(user, portables, envoyer);
}

// --- Les coordonnées par SMS après un appel (9 déc. 2026, Jules : « quand la transcription entend « envoyez-moi vos
// coordonnées » ou « je vous envoie le bien », le téléphone reçoit une notification à la fin de l'appel : « Envoyer vos
// coordonnées à [agent] ? » ; un tap ouvre le SMS déjà rempli au bon numéro ; une carte de contact pour que l'agent
// t'enregistre en un tap »). Le SMS part du portable de la personne : Klocka ne l'envoie jamais. La carte de contact se
// lit à une adresse publique et difficile à deviner, la même tant que la personne garde sa carte.
const CARTES = 'CarteContact';
const SITE = (process.env.PUBLIC_URL || 'https://app.klocka.immo').replace(/\/+$/, '');
const net = (v, n = 120) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Pure : la phrase de la transcription qui demande nos coordonnées, ou annonce un envoi. */
export const DEMANDE_COORDONNEES = /(envoy|transmett|laiss|donn)\w*[- ](moi|nous)\s+(vos|tes|votre|ton)\s+(coordonn|contact|num[ée]ro|mail|e-?mail|carte)|je vous (envoie|transmets|fais passer) (le|la|les|ce|cette|un|une)\b|on vous (envoie|transmet) (le|la|les)\b|vos coordonn[ée]es|votre (num[ée]ro|mail|e-?mail|adresse mail)\b/i;
export const demandeCoordonnees = (texte) => DEMANDE_COORDONNEES.test(String(texte || ''));

export function carteDe(user) {
  const par = bas(user?.email);
  const c = Records.filter(CARTES, { par })[0];
  return { nom: c?.nom || net(user?.full_name) || '', fonction: c?.fonction || '', societe: c?.societe || 'Klocka', telephone: c?.telephone || '', email: c?.email || par, slug: c?.slug || null, id: c?.id || null };
}

export function poserCarte(user, champs = {}) {
  const par = bas(user?.email);
  if (!par) return { ok: false, error: 'Connexion requise.' };
  const avant = carteDe(user);
  const fiche = { par, nom: net(champs.nom ?? avant.nom, 80), fonction: net(champs.fonction ?? avant.fonction, 80), societe: net(champs.societe ?? avant.societe, 80), telephone: net(champs.telephone ?? avant.telephone, 30), email: net(champs.email ?? avant.email, 120), slug: avant.slug || crypto.randomBytes(9).toString('base64url') };
  if (avant.id) Records.update(CARTES, avant.id, fiche); else Records.create(CARTES, fiche);
  return { ok: true, carte: carteDe(user) };
}

const echapper = (t) => String(t || '').replace(/([,;\\])/g, '\\$1');
/** Pure : la carte de contact au format vCard, que le téléphone de l'agent ouvre et enregistre. */
export function vcard(c) {
  const [prenom, ...reste] = String(c.nom || '').split(' ');
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:${echapper(reste.join(' '))};${echapper(prenom)};;;`, `FN:${echapper(c.nom)}`, c.societe ? `ORG:${echapper(c.societe)}` : null, c.fonction ? `TITLE:${echapper(c.fonction)}` : null, c.telephone ? `TEL;TYPE=CELL:${c.telephone.replace(/[^\d+]/g, '')}` : null, c.email ? `EMAIL:${c.email}` : null, 'URL:https://klocka.immo', 'END:VCARD'].filter(Boolean).join('\r\n');
}
export const carteParSlug = (slug) => { const c = Records.filter(CARTES, { slug: String(slug || '') })[0]; return c ? { ...c } : null; };

// --- La carte en lien avec aperçu (11 déc. 2026, Jules : « créer une image qu'on envoie avec le message, avec notre photo »).
// Un SMS rempli d'avance ne porte pas d'image ; un lien en fin de message, si : iMessage (et la plupart des Android) affiche
// l'image de partage de la page (og:image, 1200 × 630). L'image d'une personne : public/cartes/<prénom>.png, sinon celle de
// Klocka. Essai : celle de Jules ; le dessin final viendra de lui.
const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = (t) => String(t ?? '').replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
export const lienDeCarte = (c) => (c?.slug ? `${SITE}/c/${c.slug}` : null);
export function imageDeCarte(c) {
  const prenom = bas(c?.par || c?.email).split('@')[0].split('.')[0].replace(/[^a-z0-9-]/g, '');
  if (prenom && ['dist', 'public'].some((d) => fs.existsSync(path.join(RACINE, d, 'cartes', `${prenom}.png`)))) return `/cartes/${prenom}.png`;
  return '/og-klocka.png';
}
/** Pure : la page de la carte, lue par l'aperçu de Messages (balises og) puis par l'agent qui la touche. */
export function pageCarte(c) {
  const image = `${SITE}${imageDeCarte(c)}`;
  const titre = [c.nom, c.societe || 'Klocka'].filter(Boolean).join(' · ');
  const desc = 'Murs commerciaux loués · klocka.immo';
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${html(titre)}</title>
<meta property="og:type" content="profile"><meta property="og:title" content="${html(titre)}"><meta property="og:description" content="${html(desc)}">
<meta property="og:image" content="${html(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${html(lienDeCarte(c))}"><meta name="twitter:card" content="summary_large_image">
</head><body style="margin:0;background:#050703;color:#f2f2f0;font-family:-apple-system,Helvetica,Arial,sans-serif;display:flex;flex-direction:column;align-items:center;gap:20px;padding:24px">
<img src="${html(image)}" alt="${html(titre)}" style="width:100%;max-width:600px;border-radius:16px">
<a href="/api/carte/${html(c.slug)}.vcf" style="background:#f2f2f0;color:#000;padding:14px 28px;border-radius:999px;text-decoration:none;font-size:17px">Ajouter le contact</a>
<a href="https://klocka.immo" style="color:#c9cbc7;font-size:15px">klocka.immo</a>
</body></html>`;
}

/** Pure : le SMS déjà écrit, en une phrase, avec le lien de la carte de contact. */
export function texteSms(c, qui = null) {
  const prenom = String(qui || '').trim().split(/\s+/)[0];
  const moi = [c.nom, c.fonction, c.societe].filter(Boolean).join(', ');
  const joindre = [c.telephone, c.email].filter(Boolean).join(' · ');
  return `Bonjour${prenom ? ` ${prenom}` : ''}, comme convenu, voici mes coordonnées : ${moi}${joindre ? `. ${joindre}` : ''}.${c.slug ? ` Ma carte de contact : ${SITE}/api/carte/${c.slug}.vcf` : ''}`;
}

/** Pure : le SMS après un appel sans réponse (11 déc. 2026, Jules : « une notification avec un SMS déjà préparé »). */
export function texteSmsSansReponse(c, qui = null) {
  const prenom = String(qui || '').trim().split(/\s+/)[0];
  const moi = String(c?.nom || '').trim().split(/\s+/)[0];
  return `Bonjour${prenom ? ` ${prenom}` : ''}, ${moi ? `${moi} de Klocka` : 'Klocka'}. J'ai essayé de vous joindre : nous cherchons des murs commerciaux loués pour nos investisseurs. Quand puis-je vous rappeler ?${c?.telephone ? ` ${c.telephone}` : ''}`;
}

/**
 * Fin d'un appel où l'on a demandé nos coordonnées : la notification « Envoyer vos coordonnées à … ? » part sur ses
 * portables. `motif: 'sans_reponse'` : après un appel où l'agent n'a pas décroché, le SMS « j'ai essayé de vous joindre ».
 */
export async function smsAuPortable(user, { telephone, qui = null, essai = false, motif = null, texte = null }, { envoyer = fetch } = {}) {
  let c = carteDe(user);
  if (!c.slug) c = poserCarte(user, {}).carte;
  const numero = numeroPropre(telephone) || (essai ? numeroPropre(c.telephone) || '0600000000' : null);
  if (!numero) return { ok: false, error: 'Numéro illisible.' };
  const portables = portablesDe(user);
  if (!portables.length) return { ok: true, envoye: 0 };
  const nomQui = net(qui) || (essai ? "Agent d'essai" : null);
  const sansReponse = motif === 'sans_reponse';
  ATTENTES.set(bas(user.email), { sms: true, telephone: numero, affiche: String(telephone || numero).trim().slice(0, 40), qui: nomQui,
    // Le SMS de la ligne « SMS » des actions d'après-appel (11 déc. 2026) : son texte, tel que relu à l'écran.
    texte: texte ? String(texte).slice(0, 1000) : sansReponse ? texteSmsSansReponse(c, nomQui) : texteSms(c, nomQui),
    titre: texte ? `SMS à ${nomQui || numero}` : sansReponse ? `SMS à ${nomQui || numero} : il n'a pas décroché` : null, le: Date.now() });
  return pousser(user, portables, envoyer);
}
