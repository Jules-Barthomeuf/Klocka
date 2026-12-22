// Le service worker de Klocka.
//
// Il rend l'application installable (certains navigateurs exigent un gestionnaire « fetch »), et depuis le
// 26 nov. 2026 (Jules : « au lieu de 502 Bad Gateway, mets le jeu des loyers de la rue ») il remplace l'erreur d'un
// serveur qui redémarre par l'écran d'attente (public/attente.html, avec son jeu).
//
// L'application elle-même n'est jamais mise en cache : une version périmée qui survivrait à un déploiement ferait plus
// de mal que l'absence de mode hors-ligne. Seuls sont gardés de côté l'écran d'attente et la partie qu'il joue
// (/api/jeux/attente, réservée à l'équipe), et ils ne servent que quand le serveur ne répond pas.

// v2 (17 déc. 2026) : l'écran d'attente redessiné (la devanture) ; le changer fait reprendre l'écran gardé.
const CACHE = 'klocka-attente-v2';
const ECRAN = '/attente.html';
const PARTIE = '/api/jeux/attente';
const RAFRAICHIR_MS = 6 * 3600 * 1000;
let dernierRafraichissement = 0;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(ECRAN, { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k.startsWith('klocka-attente-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const enPanne = (r) => r && r.status >= 502 && r.status <= 504;

async function ecranDAttente(sinon) {
  const r = await caches.match(ECRAN);
  if (r) return r;
  if (sinon) return sinon;
  return Response.error();
}

// Pendant que tout marche, une fois toutes les six heures : l'écran à jour et une partie neuve. Un compte qui n'y a pas
// droit (401, 403) efface la partie gardée, pour qu'un autre compte du même navigateur ne la retrouve pas.
async function rafraichir() {
  if (Date.now() - dernierRafraichissement < RAFRAICHIR_MS) return;
  dernierRafraichissement = Date.now();
  const c = await caches.open(CACHE);
  try { await c.add(new Request(ECRAN, { cache: 'reload' })); } catch { /* l'ancien reste */ }
  try {
    const r = await fetch(PARTIE, { credentials: 'same-origin', cache: 'no-store' });
    if (r.ok) await c.put(PARTIE, r.clone());
    else if (r.status === 401 || r.status === 403) await c.delete(PARTIE);
  } catch { /* la partie d'avant reste */ }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Une page demandée : le réseau, toujours ; l'écran d'attente seulement si le serveur ne répond pas.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((r) => {
          if (enPanne(r)) return ecranDAttente(r);
          event.waitUntil(rafraichir());
          return r;
        })
        .catch(() => ecranDAttente(null)),
    );
    return;
  }

  // La partie de l'écran d'attente : le réseau d'abord, la partie gardée quand il ne répond pas.
  if (url.pathname === PARTIE) {
    event.respondWith(
      fetch(req)
        .then(async (r) => {
          if (r.ok) { const c = await caches.open(CACHE); await c.put(PARTIE, r.clone()); return r; }
          if (enPanne(r)) return (await caches.match(PARTIE)) || r;
          return r;
        })
        .catch(async () => (await caches.match(PARTIE)) || Response.error()),
    );
  }
  // Tout le reste : réseau, rien n'est intercepté.
});

// --- Le numéro envoyé sur le portable (9 déc. 2026, Jules : « on clique sur Appeler, ça envoie le numéro dans le téléphone,
// on clique dessus, ça appelle ») : la notification arrive vide ; on demande à Klocka l'appel qui attend ce portable, puis
// un tap ouvre /Appeler, qui lance l'appel (server/portable.js, src/pages/Appeler.jsx).
// L'icône : Klock pour les notifications de l'assistant chez l'équipe (« Appeler », « On t'appelle ? », 22 déc. 2026,
// server/portable.js) ; l'étoile de l'application pour le reste, et toujours chez les mandataires.
const ETOILE = '/icones/etoile-192.png?v=3';
const KLOCK = '/icones/klock-192.png?v=1';
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let appel = null;
    try {
      const r = await fetch('/api/portable/attente', { credentials: 'same-origin', cache: 'no-store' });
      if (r.ok) appel = (await r.json()).appel || null;
    } catch { /* la notification part quand même */ }
    // Une simple nouvelle pour l'équipe (11 déc. 2026 : un client se connecte) : son titre, un tap ouvre sa page.
    if (appel?.notif) {
      // Une notification à elle qui reste jusqu'au tap (20 déc. 2026 : « On t'appelle ? Touche ici », server/enregistrer-appel.js).
      await self.registration.showNotification(appel.titre || 'Klocka', {
        body: appel.corps || '', tag: appel.tag || 'klocka-nouvelle', renotify: true, requireInteraction: !!appel.garder,
        icon: appel.klock ? KLOCK : ETOILE, badge: '/icones/badge-etoile-96.png?v=1', data: { url: appel.url || '/' },
      });
      return;
    }
    // Jamais « Appeler undefined » (13 déc. 2026, Jules) : sans numéro ni nom, ce n'est pas un appel.
    if (appel && !appel.telephone && !appel.qui && !appel.affiche) appel = null;
    // Les coordonnées par SMS après un appel (9 déc. 2026) : la même notification, un SMS déjà écrit au lieu d'un appel.
    const sms = !!appel?.sms;
    await self.registration.showNotification(sms ? (appel.titre || `Envoyer vos coordonnées à ${appel.qui || appel.affiche} ?`) : appel ? `Appeler ${appel.qui || appel.affiche}` : 'Klocka', {
      body: sms ? 'Un tap ouvre le SMS déjà écrit, il ne reste qu\'à l\'envoyer.' : appel ? `${appel.affiche} · touchez pour appeler` : 'Un appel vous attend dans Klocka.',
      tag: 'klocka-appel', renotify: true, requireInteraction: true,
      // La petite icône d'Android n'est qu'une silhouette : l'étoile seule sur fond transparent, sinon un carré plein.
      icon: appel?.klock ? KLOCK : ETOILE, badge: '/icones/badge-etoile-96.png?v=1',
      data: { tel: appel?.telephone || null, qui: appel?.qui || null, sms, texte: appel?.texte || null },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { tel, qui, sms, texte, url: page } = event.notification.data || {};
  const url = page ? page : tel ? `/Appeler?tel=${encodeURIComponent(tel)}${qui ? `&qui=${encodeURIComponent(qui)}` : ''}${sms ? `&sms=1&texte=${encodeURIComponent(texte || '')}` : ''}` : '/';
  event.waitUntil((async () => {
    // « On t'appelle ? Touche ici » (21 déc. 2026, Jules) : le micro de l'ordinateur part avec le tap, sans attendre la page.
    if (page === '/Enregistrer?go=1') fetch('/api/appel-distant/demarrer', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    // « En appel · touche pour terminer » (22 déc. 2026, Jules) : le tap termine l'appel, d'où qu'on soit.
    if (page === '/Enregistrer?fin=1') fetch('/api/appel-distant/terminer', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const f = fenetres.find((x) => new URL(x.url).origin === self.location.origin);
    if (f && 'navigate' in f) { await f.focus(); return f.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
