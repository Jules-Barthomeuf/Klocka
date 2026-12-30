// Drop-in local replacement for `@base44/sdk`'s createClient().
// Mirrors the base44 client surface the app uses (entities, auth, integrations,
// functions, appLogs) but talks to the local Express backend at /api.
//
// Wired in via Vite alias (@base44/sdk -> this file), so the application source
// keeps importing `createClient` from '@base44/sdk' unchanged.

import { PRESENTATION, quitterPresentation } from '../presentation.js';
import { reponsePrete } from '../depart.js';

function normalizeBase(serverUrl) {
  // Default to same-origin ('') so requests hit '/api/...' (Vite dev proxy).
  if (!serverUrl || serverUrl === 'null' || serverUrl === 'undefined') return '';
  return serverUrl.replace(/\/$/, '');
}

// La session « de fenêtre » : un jeton gardé dans sessionStorage — propre à la
// fenêtre — envoyé en en-tête à la place du cookie. Le drapeau `klocka_fenetre`
// dit au serveur d'ignorer le cookie dans cette fenêtre, même sans jeton :
// c'est ce qui permet d'ouvrir un second compte à côté du premier.
const CLE_JETON = 'klocka_session_fenetre';
const CLE_DRAPEAU = 'klocka_fenetre';
const stockage = () => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
};
const fenetre = {
  active: () => stockage()?.getItem(CLE_DRAPEAU) === '1',
  jeton: () => stockage()?.getItem(CLE_JETON) || null,
  poserJeton: (j) => {
    const st = stockage();
    if (!st) return;
    st.setItem(CLE_DRAPEAU, '1');
    if (j) st.setItem(CLE_JETON, j);
  },
  ouvrir: () => {
    const st = stockage();
    if (!st) return;
    st.setItem(CLE_DRAPEAU, '1');
    st.removeItem(CLE_JETON);
    window.location.href = '/Connexion';
  },
  fermer: () => {
    const st = stockage();
    if (!st) return;
    st.removeItem(CLE_DRAPEAU);
    st.removeItem(CLE_JETON);
  },
};
// Retour de Google en mode fenêtre : le jeton arrive dans le fragment.
if (typeof window !== 'undefined') {
  const m = /[#&]session=([a-f0-9]{16,})/.exec(window.location.hash || '');
  if (m) {
    fenetre.poserJeton(m[1]);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

export function createClient(config = {}) {
  const base = normalizeBase(config.serverUrl);

/**
 * Une erreur renvoyee par le serveur. Le statut et le corps sont ce que
 * l'appelant regarde pour decider quoi afficher : ils font partie du contrat,
 * pas d'un attribut pose au passage sur un Error nu.
 */
class ErreurHttp extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {any} [data]
   */
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ErreurHttp';
    this.status = status;
    this.data = data;
  }
}

  /**
   * L'appel HTTP de l'application. Le type de retour est déclaré : sans lui,
   * TypeScript déduisait `void` pour tout ce qui passe par ici — et signalait
   * comme fautives des comparaisons et des tests parfaitement légitimes dans
   * une centaine d'endroits.
   * @param {string} method
   * @param {string} url
   * @param {{body?: any, isForm?: boolean, signal?: AbortSignal}} [options]
   * @returns {Promise<any>}
   */
  /**
   * Ce qu'on dit quand la réponse n'a pas de message à elle.
   *
   * 502, 503 et 504 ne viennent pas de l'application : ils viennent de ce qui
   * est devant elle, quand le serveur ne répond pas — un redémarrage, un
   * déploiement, une coupure. Dire « erreur interne, voir ses journaux »
   * envoyait chercher dans des journaux où il n'y a rien. Seul un vrai 500
   * est de nous.
   */
  const messageDe = (statut) => {
    if (statut === 502 || statut === 503 || statut === 504) {
      return `Le serveur n'a pas répondu (${statut}) : il redémarre peut-être. Réessayez dans quelques secondes.`;
    }
    return `Le serveur a répondu ${statut}${statut >= 500 ? ' (erreur interne — voir ses journaux)' : ''}`;
  };

  async function request(method, url, { body, isForm, signal, keepalive = false } = {}) {
    // Un FormData part toujours en multipart, même sans `isForm` (27 oct. 2026 : le dépôt des pièces partait vide).
    if (typeof FormData !== 'undefined' && body instanceof FormData) isForm = true;
    /** @type {Record<string, string>} */
    const headers = {};
    // Seul le jeton de fenêtre part en Authorization : le jeton hérité de
    // Base44 (config.token) ne correspond à rien côté serveur.
    const jetonFenetre = fenetre.jeton();
    if (jetonFenetre) headers['Authorization'] = `Bearer ${jetonFenetre}`;
    if (fenetre.active()) headers['X-Klocka-Fenetre'] = '1';
    if (PRESENTATION) headers['X-Klocka-Presentation'] = PRESENTATION.id;
    if (config.appId) headers['X-App-Id'] = config.appId;
    let payload;
    if (isForm) {
      payload = body; // FormData
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    // Même origine : le cookie de session part de lui-même. `credentials` le
    // dit explicitement — un hébergeur qui sert le front sous un autre nom
    // que l'API ne doit pas perdre la session en silence.
    // `signal` : l'appelant peut interrompre la requête — une analyse longue
    // qu'on ne veut plus attendre. `keepalive` : la requête survit à la
    // fermeture de la page (des réglages envoyés en partant).
    // La session et les réglages, déjà demandés par index.html (src/lib/depart.js).
    const resp = (await reponsePrete(method, `${base}${url}`)) || await fetch(`${base}${url}`, { method, headers, body: payload, credentials: 'include', signal, keepalive });
    if (!resp.ok) {
      let data = null;
      try {
        data = await resp.json();
      } catch {
        /* no body */
      }
      // Une session qui disparaît en cours de route — serveur redémarré sur
      // un disque éphémère, cookie expiré — ne doit pas laisser l'écran
      // afficher « Not authenticated » sur chaque clic : on revient à la
      // connexion, en le disant. Les routes d'authentification s'en occupent
      // elles-mêmes.
      if (resp.status === 401 && typeof window !== 'undefined' && !url.startsWith('/api/auth/')) {
        // La connexion et l'invitation, sous leur adresse française ou l'ancienne.
        const ici = window.location.pathname;
        if (!/^\/(home|connexion|bienvenue)?(\/|$)/i.test(ici)) {
          window.location.href = '/Connexion?session=expiree';
        }
      }
      throw new ErreurHttp(
        resp.status === 401 ? 'Votre session a expiré : reconnectez-vous.' : data?.error || messageDe(resp.status),
        resp.status,
        data
      );
    }
    if (resp.status === 204) return null;
    const ct = resp.headers.get('content-type') || '';
    return ct.includes('application/json') ? resp.json() : resp.text();
  }

  /**
   * Une requête dont la réponse arrive par lignes JSON (les étapes, puis le
   * résultat) : `surEtape` reçoit chaque étape au moment où le serveur la
   * franchit. Rend le résultat final, ou lève l'erreur du serveur.
   * @param {string} url
   * @param {{body?: any, signal?: AbortSignal, surEtape?: (texte: string) => void}} [options]
   */
  async function flux(url, { body, signal, surEtape, surAction, surTexte, isForm = false } = {}) {
    /** @type {Record<string, string>} */
    // Un FormData porte sa propre frontière multipart : pas de Content-Type à la main.
    const headers = isForm ? {} : { 'Content-Type': 'application/json' };
    const jetonFenetre = fenetre.jeton();
    if (jetonFenetre) headers['Authorization'] = `Bearer ${jetonFenetre}`;
    if (fenetre.active()) headers['X-Klocka-Fenetre'] = '1';
    if (PRESENTATION) headers['X-Klocka-Presentation'] = PRESENTATION.id;
    if (config.appId) headers['X-App-Id'] = config.appId;
    const resp = await fetch(`${base}${url}`, { method: 'POST', headers, body: isForm ? body : JSON.stringify(body ?? {}), credentials: 'include', signal });
    if (!resp.ok || !resp.body) {
      let data = null;
      try { data = await resp.json(); } catch { /* pas de corps */ }
      throw new ErreurHttp(data?.error || messageDe(resp.status), resp.status);
    }
    const lecteur = resp.body.getReader();
    const decodeur = new TextDecoder();
    let reste = '';
    let resultat;
    for (;;) {
      const { value, done } = await lecteur.read();
      if (value) reste += decodeur.decode(value, { stream: true });
      const lignes = reste.split('\n');
      reste = done ? '' : lignes.pop();
      for (const ligne of lignes) {
        if (!ligne.trim()) continue;
        // Une ligne illisible (un proxy qui insère autre chose) ne fait plus tomber toute la réponse.
        let evt;
        try { evt = JSON.parse(ligne); } catch { continue; }
        if (evt.etape) surEtape?.(evt.etape);
        if (evt.action) surAction?.(evt.action);
        if (evt.texte) surTexte?.(evt.texte, evt.tour || 0);
        if (evt.erreur) throw new ErreurHttp(evt.erreur, 500);
        if ('resultat' in evt) resultat = evt.resultat;
      }
      if (done) break;
    }
    if (resultat === undefined) throw new ErreurHttp('La réponse a été coupée en route.', 502);
    return resultat;
  }

  /**
   * Rapporte un fichier servi par l'API (par ex. /uploads/xxx.pdf) sous forme
   * de Blob, avec la session en cours.
   * @param {string} chemin - chemin absolu côté serveur, ancre comprise ou non
   * @returns {Promise<Blob>}
   */
  async function fichier(chemin) {
    /** @type {Record<string, string>} */
    const headers = {};
    const jetonFenetre = fenetre.jeton();
    if (jetonFenetre) headers['Authorization'] = `Bearer ${jetonFenetre}`;
    if (fenetre.active()) headers['X-Klocka-Fenetre'] = '1';
    if (PRESENTATION) headers['X-Klocka-Presentation'] = PRESENTATION.id;
    if (config.appId) headers['X-App-Id'] = config.appId;
    // L'ancre (#page=9) ne regarde que le navigateur : on ne l'envoie pas.
    const sansAncre = String(chemin || '').split('#')[0];
    // Un lien complet vers un autre site (les pièces restées sur l'ancien hébergement, 26 nov. 2026) : demandé tel quel,
    // sans nos en-têtes ni nos cookies ; le préfixer de notre adresse le rendait introuvable.
    const externe = /^https?:\/\//i.test(sansAncre) && !(typeof window !== 'undefined' && sansAncre.startsWith(`${window.location.origin}/`));
    const resp = externe
      ? await fetch(sansAncre, { credentials: 'omit' })
      : await fetch(`${base}${sansAncre}`, { headers, credentials: 'include' });
    if (!resp.ok) {
      throw new ErreurHttp(
        resp.status === 401 ? 'Votre session a expiré : reconnectez-vous.' : `Le serveur a répondu ${resp.status}`,
        resp.status
      );
    }
    return resp.blob();
  }

  const qs = (params) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null);
    if (!entries.length) return '';
    return '?' + entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  };

  // --- Entities: base44 methods (list/filter/get/create/update/delete) ---
  function makeEntity(name) {
    return {
      // champs (tableau) : ces champs seuls, l'id toujours compris.
      list: (sort, limit, skip, champs) =>
        request('GET', `/api/entities/${name}${qs({ sort, limit, skip, champs: champs?.length ? champs.join(',') : undefined })}`),
      filter: (query, sort, limit) =>
        request('POST', `/api/entities/${name}/filter`, { body: { query, sort, limit } }),
      get: (id) => request('GET', `/api/entities/${name}/${id}`),
      create: (data) => request('POST', `/api/entities/${name}`, { body: data }),
      update: (id, data) => request('PUT', `/api/entities/${name}/${id}`, { body: data }),
      delete: (id) => request('DELETE', `/api/entities/${name}/${id}`),
      bulkCreate: async (items) => {
        const out = [];
        for (const it of items || []) out.push(await request('POST', `/api/entities/${name}`, { body: it }));
        return out;
      },
    };
  }

  const entities = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (typeof prop !== 'string') return undefined;
        return makeEntity(prop);
      },
    }
  );

  // --- Auth ---
  const auth = {
    me: () => request('GET', '/api/auth/me'),
    updateMe: (data) => request('POST', '/api/auth/updateMe', { body: data }),
    updateMyUserData: (data) => request('POST', '/api/auth/updateMe', { body: data }),
    logout: async (redirectUrl) => {
      // En présentation, se déconnecter ramène à son compte, sans fermer la session de la personne qui présente.
      if (PRESENTATION) { quitterPresentation(); return { success: true }; }
      // Await the call so the session cookie is cleared before we navigate,
      // otherwise the reload can land back on an authenticated page.
      try {
        await request('POST', '/api/auth/logout');
      } catch {
        /* logging out is best-effort */
      }
      // Fermer une session de fenêtre rend la fenêtre au cookie commun.
      fenetre.fermer();
      if (typeof window !== 'undefined') {
        window.location.href = redirectUrl || '/Connexion';
      }
      return { success: true };
    },
    redirectToLogin: (fromUrl) => {
      // Google sign-in: it authenticates the user AND grants mail sending.
      if (typeof window === 'undefined') return;
      let returnTo = '/TableauDeBord';
      try {
        if (fromUrl) returnTo = new URL(fromUrl, window.location.origin).pathname || '/TableauDeBord';
      } catch {
        /* keep the default */
      }
      // Never bounce back to the landing page — it would look like a no-op.
      if (/^\/(home|connexion)?\/?$/i.test(returnTo)) returnTo = '/TableauDeBord';
      window.location.href = `/api/auth/google/login?returnTo=${encodeURIComponent(returnTo)}`;
    },
    isAuthenticated: async () => {
      try {
        await request('GET', '/api/auth/me');
        return true;
      } catch {
        return false;
      }
    },
    deleteMe: () => request('POST', '/api/auth/logout'),
    fenetre,
  };

  // --- Integrations (Core) ---
  const Core = {
    InvokeLLM: (params) => request('POST', '/api/integrations/invoke-llm', { body: params }),
    SendEmail: (params) => request('POST', '/api/integrations/send-email', { body: params }),
    SendSMS: (params) => request('POST', '/api/integrations/send-sms', { body: params }),
    GenerateImage: (params) => request('POST', '/api/integrations/generate-image', { body: params }),
    ExtractDataFromUploadedFile: (params) =>
      request('POST', '/api/integrations/extract-data', { body: params }),
    UploadFile: ({ file }) => {
      const form = new FormData();
      form.append('file', file);
      return request('POST', '/api/integrations/upload-file', { body: form, isForm: true });
    },
  };

  // --- Functions ---
  const functions = {
    invoke: (name, params) => request('POST', `/api/functions/${name}`, { body: params }),
  };

  // --- Agents ---

  // --- App logs (no-op locally) ---
  const appLogs = {
    // Consigne la page ouverte : c'est la matière du centre de suivi. Un échec
    // est avalé — un journal ne doit jamais gêner la navigation.
    logUserInApp: (page) =>
      request('POST', '/api/journal/page', { body: { page, url: window.location.href } }).catch(() => ({
        success: false,
      })),
  };

  return {
    appId: config.appId,
    entities,
    auth,
    integrations: { Core },
    functions,
    appLogs,
    // Accès direct pour les endpoints hors surface Base44 (préanalyse, etc.).
    request,
    // Un fichier déposé, rapporté en binaire. Un <iframe src="/uploads/…">
    // n'emporte ni le jeton de fenêtre ni la bonne origine : le document
    // restait blanc alors que le passage cité s'affichait. Ici la requête
    // passe par le même chemin que les autres, donc avec la session.
    fichier,
    flux,
  };
}

export default { createClient };
