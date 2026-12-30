// Les listes gardées sur l'appareil (29 déc. 2026, Jules : « je veux que ce soit hyper rapide ») : l'application rouverte
// montre la dernière liste connue tout de suite, et la relit au serveur dans la foulée. Avant, fermer ou recharger
// l'onglet oubliait tout, et chaque ouverture attendait le serveur.
//
// Ce qui protège :
//   - seules les clés de GARDEES sont écrites (première page, sans recherche), jamais un dossier ni un document ;
//   - chaque liste porte le compte qui l'a lue, et ne revient qu'à lui, une fois sa session vérifiée ;
//   - 24 h au plus, effacées à la déconnexion, à la connexion et quand le serveur refuse la session ;
//   - un déploiement les jette (version) : une liste d'une autre forme ne tombe jamais sur le nouveau code ;
//   - rendue, une liste est périmée d'office : elle se relit toujours. Les montants et les étapes attendent cette
//     relecture quand la liste a plus de cinq minutes (useAncienne, `data-ancien` dans index.css).
// Rien en présentation, dans un cadre d'aperçu ni dans une session de fenêtre (« en tant que »).

export const DUREE_MS = 24 * 3600 * 1000;
/** En mémoire, d'une page à l'autre : une liste quittée depuis plus de cinq minutes s'attendait de nouveau. */
export const EN_MEMOIRE_MS = 4 * 3600 * 1000;
const BASE = 'klocka-listes';
const TABLE = 'listes';
const ATTENTE_LECTURE_MS = 150;

const GARDEES = [
  // Dossiers : [.., "page", page, recherche, groupe, tri].
  { debut: ['preanalyse-pipeline', 'page'], ok: (k) => k[2] === 1 && k[3] === '' },
  // Projets : [.., "pages", recherche, vue, tri, statut].
  { debut: ['all-projects', 'pages'], ok: (k) => k[2] === '' },
  // Le CRM : [.., objet, vue, recherche, tri, sens, filtres], les 50 premières fiches.
  { debut: ['crm-page'], ok: (k) => k[3] === '' },
  // La Prospection : ses villes seulement. La file d'appels se lit toujours au serveur.
  { debut: ['agent-ia-listes'], ok: (k) => k.length === 1 },
  // Les raccourcis de l'Assistant : aucune donnée de client.
  { debut: ['haka-competences', 'chat'], ok: () => true },
];

/** Pure : cette lecture se garde-t-elle sur l'appareil ? */
export function gardable(cle) {
  return Array.isArray(cle) && GARDEES.some((g) => g.debut.every((x, i) => cle[i] === x) && g.ok(cle));
}

/** Pure : une liste chargée au fil du défilement ne garde que sa première page. */
export function alleger(donnees) {
  if (!Array.isArray(donnees?.pages) || donnees.pages.length <= 1) return donnees;
  return { ...donnees, pages: donnees.pages.slice(0, 1), pageParams: (donnees.pageParams || []).slice(0, 1) };
}

/** Pure : ce qui revient à ce compte, avec cette version, dans les 24 h. */
export function aRendre(lignes, { compte, version, maintenant = Date.now() }) {
  if (!compte) return [];
  return (lignes || []).filter((l) => l && l.compte === compte && l.version === version && gardable(l.cle)
    && l.le <= maintenant && maintenant - l.le < DUREE_MS);
}

/** Pure : une connexion ou une déconnexion, qui vide l'appareil. */
export const changeDeCompte = (methode, chemin) => String(methode).toUpperCase() === 'POST' && /^\/api\/auth\/(logout|connexion)$/.test(chemin);

const enLigne = typeof window !== 'undefined';
const permis = () => {
  if (!enLigne || typeof indexedDB === 'undefined') return false;
  try {
    const s = window.sessionStorage;
    return window.top === window && !s.getItem('klocka_presentation') && !s.getItem('klocka_fenetre') && !s.getItem('klocka_session_fenetre');
  } catch { return false; }
};
// L'empreinte du fichier d'entrée change à chaque construction.
const version = () => (enLigne && document.querySelector('script[type="module"][src]')?.getAttribute('src')) || '';

let base = null;
function ouvrir() {
  base ??= new Promise((res, rej) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('base occupée'));
  });
  base.catch(() => { base = null; });
  return base;
}
async function dansLaTable(mode, faire) {
  const b = await ouvrir();
  return new Promise((res, rej) => {
    const t = b.transaction(TABLE, mode);
    const r = faire(t.objectStore(TABLE));
    t.oncomplete = () => res(r?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}

let ferme = false;
let lecture = null;
const minuteries = new Map();
const canal = enLigne && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('klocka-listes') : null;
function cesser() {
  ferme = true;
  lecture = null;
  for (const t of minuteries.values()) clearTimeout(t);
  minuteries.clear();
}
if (canal) canal.onmessage = (e) => { if (e.data === 'vide') cesser(); };

/** Lit l'appareil dès le démarrage, pendant que la session se vérifie. */
export function lireAppareil() {
  if (permis()) lecture = dansLaTable('readonly', (t) => t.getAll()).catch(() => []);
}

/** Efface tout, et n'écrit plus rien jusqu'à la prochaine session vérifiée (les autres onglets aussi). */
export async function viderAppareil() {
  cesser();
  canal?.postMessage('vide');
  if (!enLigne) return;
  // Les gardes d'avant (garde-navigateur.js, crm-barre.js) partent aussi avec la session.
  try { for (const k of Object.keys(localStorage)) if (/^(k-garde-|crm-barre-)/.test(k)) localStorage.removeItem(k); } catch { /* stockage refusé */ }
  if (typeof indexedDB === 'undefined') return;
  try { await dansLaTable('readwrite', (t) => t.clear()); } catch { /* rien à effacer */ }
}

/** Rend ses listes au compte dont la session vient d'être vérifiée. N'attend jamais longtemps. */
export async function rendreListes(client, compte) {
  if (!compte || !permis()) return;
  ferme = false;
  const lue = lecture;
  lecture = null;
  if (!lue) return;
  const lignes = await Promise.race([lue, new Promise((r) => { setTimeout(() => r(null), ATTENTE_LECTURE_MS); })]);
  if (!lignes || ferme) return;
  const bonnes = aRendre(lignes, { compte, version: version() });
  for (const l of bonnes) {
    if (client.getQueryData(l.cle) !== undefined) continue;
    client.setQueryData(l.cle, l.donnees, { updatedAt: l.le });
    client.invalidateQueries({ queryKey: l.cle, exact: true, refetchType: 'none' });
  }
  if (bonnes.length < lignes.length) {
    const gardees = new Set(bonnes.map((l) => l.id));
    dansLaTable('readwrite', (t) => { for (const l of lignes) if (!gardees.has(l.id)) t.delete(l.id); }).catch(() => {});
  }
}

const auRepos = (f) => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(f, { timeout: 3000 }) : f());

/** Suit les lectures : celles qui se gardent s'écrivent au repos ; une lecture refusée s'efface. */
export function suivreLectures(client) {
  for (const g of GARDEES) client.setQueryDefaults(g.debut, { gcTime: EN_MEMOIRE_MS });
  const garde = permis();
  client.getQueryCache().subscribe((e) => {
    const q = e.query;
    if (!gardable(q.queryKey)) return;
    // La page quittée, une liste défilée loin ne garde que son début : au retour, elle relirait toutes ses pages.
    if (e.type === 'observerRemoved') {
      setTimeout(() => {
        const court = alleger(q.state.data);
        if (q.getObserversCount() === 0 && court !== q.state.data && q.state.fetchStatus === 'idle') q.setState({ ...q.state, data: court });
      }, 0);
      return;
    }
    if (!garde) return;
    if (e.type === 'updated' && e.action.type === 'error' && [401, 403].includes(e.action.error?.status)) {
      clearTimeout(minuteries.get(q.queryHash));
      minuteries.delete(q.queryHash);
      const qui = client.getQueryData(['current-user'])?.id;
      if (qui) dansLaTable('readwrite', (t) => t.delete(`${qui}|${q.queryHash}`)).catch(() => {});
      return;
    }
    // Une lecture du serveur seulement : ni une liste qu'on vient de rendre, ni une retouche en attente de confirmation.
    if (ferme || e.type !== 'updated' || e.action.type !== 'success' || e.action.manual) return;
    const compte = client.getQueryData(['current-user'])?.id;
    if (!compte) return;
    clearTimeout(minuteries.get(q.queryHash));
    minuteries.set(q.queryHash, setTimeout(() => auRepos(() => {
      minuteries.delete(q.queryHash);
      if (ferme || q.state.data === undefined || client.getQueryData(['current-user'])?.id !== compte) return;
      const id = `${compte}|${q.queryHash}`;
      const ligne = { id, compte, version: version(), cle: q.queryKey, le: q.state.dataUpdatedAt, donnees: alleger(q.state.data) };
      dansLaTable('readwrite', (t) => t.put(ligne, id)).catch(() => {});
    }), 800));
  });
}
