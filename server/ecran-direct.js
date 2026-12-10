// Voir l'écran d'un client en direct (10 déc. 2026, Jules : « je voudrais qu'on puisse observer son écran live ; dans la
// notification on peut juste cliquer sur voir son écran »). Le navigateur du client ne filme rien : rrweb décrit la page
// (sa structure, puis chaque changement, la souris, le défilement ; les mots de passe masqués) et l'admin la reconstruit
// chez lui, comme le lecteur des appels (server/enregistrements-ecran.js), mais en direct.
//
// Tout passe par la mémoire du serveur, rien n'est écrit sur disque ni gardé après : un relais par session du
// simulateur. La page du client ne décrit son écran que si quelqu'un regarde (un admin relu depuis moins de 15 s) ;
// à chaque nouvel observateur, elle reprend une image complète, d'où repart le lecteur (un « segment »).
//
// Prévenir le client : choix de chaque admin dans Paramètres > Suivi (« Prévenir le client quand je regarde son
// écran »), décoché par défaut. Décoché, le client ne voit rien ; coché, « Maxime regarde votre écran ».

const OBSERVATEUR_MS = 15000;
const MAX_EVENEMENTS = 20000;
const RELAIS = new Map();

const cle = (session) => (session ? String(session).slice(0, 80) : null);

function relaisDe(session, creer = false) {
  const k = cle(session);
  if (!k) return null;
  let r = RELAIS.get(k);
  if (!r && creer) {
    r = { session: k, evenements: [], suivant: 1, segment: 0, observateurs: new Map(), instantane: false, client_ms: 0 };
    RELAIS.set(k, r);
  }
  return r;
}

function observateursActifs(r, t = Date.now()) {
  for (const [email, o] of r.observateurs) if (t - o.vu_ms > OBSERVATEUR_MS) r.observateurs.delete(email);
  return [...r.observateurs.values()];
}

const prenomDe = (user) => String(user?.full_name || user?.email || "Quelqu'un").trim().split(/[\s@.]+/)[0] || "Quelqu'un";

/** Un admin commence à regarder (ou continue : chaque lecture le garde présent). */
export function observer(session, admin) {
  const r = relaisDe(session, true);
  if (!r || !admin?.email) return null;
  const deja = r.observateurs.has(admin.email);
  r.observateurs.set(admin.email, { email: admin.email, prenom: prenomDe(admin), prevenir: admin.preferences?.prevenir_observation === true, vu_ms: Date.now() });
  // Un nouveau regard : la page reprend une image complète, d'où son lecteur part.
  if (!deja) r.instantane = true;
  return r;
}

/** L'admin ferme la fenêtre. */
export function relacher(session, email) {
  const r = relaisDe(session);
  if (!r) return;
  r.observateurs.delete(email);
  if (!r.observateurs.size) { r.evenements = []; r.segment = 0; }
}

/**
 * Pure : ce que la page du client doit faire, à chaque pouls ou envoi : décrire son écran (quelqu'un regarde), reprendre
 * une image complète, et le nom de qui regarde quand il a choisi de prévenir.
 */
export function consignesPour(r, t = Date.now()) {
  if (!r) return { diffuser: false, instantane: false, observe: [] };
  const obs = observateursActifs(r, t);
  const instantane = obs.length > 0 && r.instantane;
  return { diffuser: obs.length > 0, instantane, observe: [...new Set(obs.filter((o) => o.prevenir).map((o) => o.prenom))] };
}

/** Pour la page du client (le pouls) : ses consignes ; la demande d'image complète est servie une fois. */
export function consignes(session) {
  const r = relaisDe(session);
  const c = consignesPour(r);
  if (c.instantane) r.instantane = false;
  if (r && !c.diffuser) { r.evenements = []; r.segment = 0; }
  return c;
}

/**
 * Les événements rrweb envoyés par la page du client. Une image complète (Meta, type 4) ouvre un nouveau segment : ce
 * qui précède est oublié. Au-delà de 20 000 événements, une nouvelle image complète est demandée.
 */
export function deposer(session, evenements = []) {
  const r = relaisDe(session);
  if (!r || !observateursActifs(r).length) return consignes(session);
  r.client_ms = Date.now();
  for (const e of Array.isArray(evenements) ? evenements : []) {
    if (!e || typeof e !== 'object' || typeof e.type !== 'number') continue;
    const n = r.suivant++;
    if (e.type === 4) { r.evenements = []; r.segment = n; }
    if (!r.segment) continue;
    r.evenements.push({ n, e });
  }
  if (r.evenements.length > MAX_EVENEMENTS) r.instantane = true;
  return consignes(session);
}

/** Pour l'admin qui regarde : les événements du segment en cours après `apres`, et s'il faut repartir d'un nouveau segment. */
export function lire(session, admin, { apres = 0, segment = 0 } = {}) {
  const r = observer(session, admin);
  if (!r) return { segment: 0, evenements: [], dernier: 0 };
  const nouveau = Number(segment) !== r.segment;
  const depuis = nouveau ? 0 : Number(apres) || 0;
  const evenements = r.evenements.filter((x) => x.n > depuis);
  return {
    segment: r.segment,
    nouveau: nouveau && r.segment > 0,
    evenements: evenements.map((x) => x.e),
    dernier: evenements.length ? evenements[evenements.length - 1].n : depuis,
    client_vu_il_y_a_s: r.client_ms ? Math.round((Date.now() - r.client_ms) / 1000) : null,
  };
}

/** Pour les tests : vider la mémoire. */
export function _vider() {
  RELAIS.clear();
}
