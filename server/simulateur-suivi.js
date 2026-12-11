// Le suivi des clients sur le simulateur (5 déc. 2026, Jules : « le simulateur, c'est une mine d'or : ce que le client
// cherche à voir, ses doutes, ses craintes ; une notification en direct quand un client est sur le simulateur, et ses
// messages à l'IA en direct »). Choix de Jules : toute l'équipe est prévenue, par une notification en bas de l'écran ;
// tout se relit dans Suivi > Simulateur ; rien n'est affiché au client.
//
// Une session par ouverture du simulateur (identifiant tiré par la page) : qui, quel projet, les vues ouvertes, les
// réglages changés (avant et après), les échanges avec l'IA mot pour mot, le temps passé actif. Seuls les comptes hors
// équipe (role ≠ admin) sont suivis. Aucun appel au modèle.
//
// La présence (10 déc. 2026, Jules : « la notification reste tant qu'il reste sur la page et est actif ») : la page
// envoie un pouls toutes les 5 secondes tant qu'elle est visible ; il est gardé en mémoire, et la base n'est écrite
// qu'une fois toutes les 30 secondes. Sans pouls actif depuis 20 secondes, le client n'est plus « là ».
//
// Les lieux (10 déc. 2026, Jules : « dans le projet, voir sur quel onglet il a passé le plus de temps » ; « surtout le
// module de comparaison ») : la même session suit le simulateur, la page d'un projet (le temps par onglet) et la
// comparaison de projets (ceux qu'il compare, celui qu'il préfère). `lieu` : simulateur | projet | comparaison.

import { Records } from './db.js';

const ENTITE = 'SessionSimulateur';
const maintenant = () => new Date().toISOString();
const PRESENT_MS = 20000;
const ECRIRE_MS = 30000;
const ECART_MAX_S = 20;

/** Pure : un compte suivi ? Hors équipe (la session « en tant que » d'un admin est écartée par la route). */
export function estSuivi(user) {
  return !!user && user.role !== 'admin';
}

const cleSession = (id) => (id ? String(id).slice(0, 80) : null);

function trouver(id) {
  return id ? Records.findBy(ENTITE, 'session', cleSession(id)) : null;
}

// --- Les réglages changés (10 déc. 2026, Jules : « on voit les chiffres qu'il change ») ---

/** Les réglages du simulateur qu'on raconte, avec leur nom à l'écran (SimControlRail) et leur unité. */
export const LIEUX = new Set(['simulateur', 'projet', 'comparaison']);
const lieuDe = (l) => (LIEUX.has(l) ? l : 'simulateur');

export const REGLAGES = {
  prixBienFAI: ['Prix FAI', '€'],
  prixBienNegocie: ['Prix négocié', '€'],
  loyerInitialHTHC: ['Loyer', '€'],
  surface: ['Surface pondérée', 'm²'],
  apport: ['Apport', '€'],
  dureeCredit: ['Durée du crédit', 'ans'],
  tauxInteret: ["Taux d'intérêt", '%'],
  tauxAssuranceCredit: ['Taux assurance', '%'],
  anneeRevente: ['Année de revente', 'ans'],
  rendementBrutAcheteur: ['Rendement acquéreur', '%'],
  tauxCommissionAgentRevente: ['Honoraire revente', '%'],
  indexation: ['Indexation des loyers', '%'],
  chargesCopropriete: ['Charges copro', '€'],
  taxeFonciere: ['Taxe foncière', '€'],
  coutCreationSociete: ['Frais de société', '€'],
  fraisDossierBancaire: ['Frais de dossier', '€'],
  fraisCourtage: ['Frais de courtage', '€'],
  comptabilite: ['Comptabilité', '€'],
  assurancePNE: ['Assurance PNE', '€'],
  gestionLocative: ['Gestion locative', '%'],
  chargesDiverses: ['Charges diverses', '€'],
  sansCredit: ['Sans crédit', 'oui/non'],
  pretInFine: ['Prêt in fine', 'oui/non'],
  renegociationActive: ['Renégociation', 'oui/non'],
  revalorisationActive: ['Revalorisation du loyer', 'oui/non'],
};

// Les euros au plus juste : un prix négocié de 1 050 000 € se dit 1,05 M€ (la règle des M€ de server/montants.js arrondit
// à 1,1 M€, trop grossier pour une négociation) ; sous 10 000 €, le montant entier.
function euros(v) {
  const n = Number(v);
  if (Math.abs(n) >= 1e6) return `${(Math.round(n / 1e4) / 100).toLocaleString('fr-FR')} M€`;
  if (Math.abs(n) >= 1e4) return `${(Math.round(n / 100) / 10).toLocaleString('fr-FR')} k€`;
  return `${Math.round(n).toLocaleString('fr-FR')} €`;
}

function valeurDite(v, unite) {
  if (unite === 'oui/non') return v ? 'oui' : 'non';
  if (unite === '€') return euros(v);
  const n = Number(v);
  const txt = Number.isInteger(n) ? String(n) : n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  return unite === '%' ? `${txt} %` : `${txt} ${unite}`;
}

/** Pure : « Prix négocié : 1,2 M€ → 1,05 M€ », ou null pour un réglage qu'on ne raconte pas. */
export function decrireReglage(cle, avant, apres) {
  const r = REGLAGES[cle];
  if (!r) return null;
  const [libelle, unite] = r;
  const ok = (v) => (unite === 'oui/non' ? typeof v === 'boolean' : Number.isFinite(Number(v)) && v !== null && v !== '');
  if (!ok(apres) || avant === apres) return null;
  const texte = ok(avant) ? `${libelle} : ${valeurDite(avant, unite)} → ${valeurDite(apres, unite)}` : `${libelle} : ${valeurDite(apres, unite)}`;
  return { cle, libelle, avant: ok(avant) ? avant : null, apres, texte };
}

// --- La présence, en mémoire ---

const PRESENCE = new Map();

function presenceDe(session) {
  return PRESENCE.get(cleSession(session)) || null;
}

function poser(s, user, patch = {}) {
  const cle = s.session;
  let p = PRESENCE.get(cle);
  if (!p) {
    // Les visites : combien de sessions ce client a déjà ouvertes (une fois, à son arrivée).
    let visites = 1;
    try { visites = s.par ? Records.filter(ENTITE, { par: s.par }).length : 1; } catch { /* une base qui hésite ne coupe pas le suivi */ }
    p = { session: cle, id: s.id, par: s.par, nom: s.nom, projet: s.projet, projet_id: s.projet_id || null, lieu: lieuDe(s.lieu), ouverte_le: s.ouverte_le, visites, actif_s: Number(s.actif_s) || 0, temps_vues: { ...(s.temps_vues || {}) }, vu_ms: 0, actif_ms: 0, ecrit_ms: Date.now(), vue: null, dernier: null };
    PRESENCE.set(cle, p);
  }
  Object.assign(p, patch);
  if (user?.full_name && !p.nom) p.nom = user.full_name;
  return p;
}

function ecrire(p, { force = false } = {}) {
  if (!p?.id) return;
  if (!force && Date.now() - p.ecrit_ms < ECRIRE_MS) return;
  p.ecrit_ms = Date.now();
  try { Records.update(ENTITE, p.id, { vu_le: new Date(p.vu_ms || Date.now()).toISOString(), actif_s: Math.round(p.actif_s), temps_vues: Object.fromEntries(Object.entries(p.temps_vues || {}).map(([k, v]) => [k, Math.round(v)])) }); } catch { /* relu au prochain pouls */ }
}

/** L'ouverture du simulateur ou le passage à une vue (Graphiques, Revente…). */
export function noterActivite(user, { session, type = 'vue', vue = null, projet = null, projet_id = null, lieu = null } = {}) {
  if (!estSuivi(user) || !session) return null;
  const le = maintenant();
  const s = trouver(session);
  if (!s) {
    const cree = Records.create(ENTITE, {
      session: cleSession(session), par: user.email || null, nom: user.full_name || user.email || 'Un client',
      role: user.role || 'client', projet: projet ? String(projet).slice(0, 160) : null,
      projet_id: projet_id ? String(projet_id).slice(0, 80) : null, lieu: lieuDe(lieu),
      ouverte_le: le, vu_le: le, actif_s: 0, vues: vue ? [{ vue, le }] : [], reglages: [], messages: [], comparaisons: [],
    });
    poser(cree, user, { vue, vu_ms: Date.now(), actif_ms: Date.now() });
    return cree;
  }
  const vues = vue && type === 'vue' ? [...(s.vues || []), { vue, le }].slice(-60) : s.vues || [];
  const maj = Records.update(ENTITE, s.id, { vu_le: le, vues, ...(projet && !s.projet ? { projet: String(projet).slice(0, 160) } : {}) });
  poser(maj, user, { vue: vue || presenceDe(session)?.vue || null, vu_ms: Date.now(), ...(projet && !s.projet ? { projet: String(projet).slice(0, 160) } : {}) });
  return maj;
}

/**
 * Le pouls de la page, toutes les 5 secondes tant qu'elle est visible. `actif` : le client a bougé la souris, tapé ou
 * fait défiler dans les 2 dernières minutes. Le temps actif s'additionne entre deux pouls actifs proches.
 */
export function pouls(user, { session, actif = true, vue = null, projet = null, projet_id = null, lieu = null } = {}) {
  if (!estSuivi(user) || !session) return null;
  let p = presenceDe(session);
  if (!p) {
    const s = trouver(session) || noterActivite(user, { session, type: 'ouverture', vue, projet, projet_id, lieu });
    if (!s) return null;
    p = poser(s, user);
  }
  if (p.par && user.email && p.par !== user.email) return null;
  const t = Date.now();
  if (actif) {
    const ecart = (t - (p.actif_ms || 0)) / 1000;
    if (p.actif_ms && ecart > 0 && ecart <= ECART_MAX_S) {
      p.actif_s += ecart;
      // Le temps par onglet (10 déc. 2026, Jules : « voir sur quel onglet il a passé le plus de temps ») : l'écart va à
      // l'onglet ouvert pendant cet écart.
      const ou = p.vue || (p.lieu === 'simulateur' ? 'graphiques' : p.lieu);
      p.temps_vues[ou] = (p.temps_vues[ou] || 0) + ecart;
    }
    p.actif_ms = t;
  }
  p.vu_ms = t;
  if (vue) p.vue = vue;
  if (projet && projet !== p.projet && p.lieu === 'comparaison') p.projet = String(projet).slice(0, 160);
  ecrire(p);
  return p;
}

/** Le client a quitté la page (fermée, autre page) : il n'est plus là, tout de suite. */
export function depart(user, session) {
  const p = presenceDe(session);
  if (!p || (p.par && user?.email && p.par !== user.email)) return false;
  ecrire(p, { force: true });
  PRESENCE.delete(p.session);
  return true;
}

/** Les réglages changés, avec l'avant et l'après (envoyés par la page, regroupés après 2 secondes de calme). */
export function noterReglages(user, session, changements = []) {
  if (!estSuivi(user) || !session || !Array.isArray(changements)) return null;
  const s = trouver(session) || noterActivite(user, { session, type: 'ouverture' });
  if (!s) return null;
  const le = maintenant();
  const dits = changements.slice(0, 30).map((c) => decrireReglage(c?.cle, c?.avant, c?.apres)).filter(Boolean).map((d) => ({ ...d, le }));
  if (!dits.length) return s;
  const maj = Records.update(ENTITE, s.id, { vu_le: le, reglages: [...(s.reglages || []), ...dits].slice(-200) });
  poser(maj, user, { dernier: { type: 'reglage', texte: dits.map((d) => d.texte).join(' · '), le }, vu_ms: Date.now() });
  return maj;
}

/**
 * La comparaison de projets : ceux qu'il met côte à côte, celui qu'il préfère (ou plus aucun). `projets` et `prefere` :
 * { id, titre }. Gardé dans la session (le fil de Suivi) ; la préférence va aussi sur son compte (la route).
 */
export function noterComparaison(user, session, { projets = [], prefere, rendezVous = false } = {}) {
  if (!estSuivi(user) || !session) return null;
  const s = trouver(session) || noterActivite(user, { session, type: 'ouverture', lieu: 'comparaison' });
  if (!s) return null;
  const le = maintenant();
  const titres = (Array.isArray(projets) ? projets : []).slice(0, 6).map((x) => String(x?.titre || '').slice(0, 120)).filter(Boolean);
  const e = { le, projets: titres };
  if (prefere !== undefined) e.prefere = prefere ? String(prefere.titre || '').slice(0, 120) : null;
  if (rendezVous) e.rendez_vous = true;
  const texte = rendezVous ? `Demande un rendez-vous pour en parler (${titres.join(', ')})`
    : prefere ? `Préfère ${e.prefere}${titres.length > 1 ? ` (face à ${titres.filter((t) => t !== e.prefere).join(', ')})` : ''}`
      : prefere === null ? 'Retire sa préférence' : `Compare ${titres.join(', ')}`;
  const maj = Records.update(ENTITE, s.id, { vu_le: le, comparaisons: [...(s.comparaisons || []), { ...e, texte }].slice(-100), ...(titres.length ? { projet: titres.join(' · ').slice(0, 160) } : {}) });
  poser(maj, user, { dernier: { type: 'comparaison', texte, le }, vu_ms: Date.now(), ...(titres.length ? { projet: titres.join(' · ').slice(0, 160) } : {}) });
  return maj;
}

/** Un échange avec l'IA du simulateur, gardé mot pour mot. */
export function noterEchange(user, session, question, reponse) {
  if (!estSuivi(user) || !session) return null;
  const s = trouver(session) || noterActivite(user, { session, type: 'ouverture' });
  if (!s) return null;
  const le = maintenant();
  const q = String(question || '').slice(0, 2000);
  const messages = [...(s.messages || []), { le, question: q, reponse: String(reponse || '').slice(0, 3000) }].slice(-200);
  const maj = Records.update(ENTITE, s.id, { vu_le: le, messages });
  poser(maj, user, { dernier: { type: 'message', texte: q, le }, vu_ms: Date.now() });
  return maj;
}

/** Pure : les présences encore là (pouls actif depuis moins de 20 s), la plus ancienne arrivée d'abord. */
export function presentsParmi(presences, t = Date.now()) {
  return [...presences]
    .filter((p) => t - (p.actif_ms || 0) < PRESENT_MS && t - (p.vu_ms || 0) < PRESENT_MS)
    .sort((a, b) => String(a.ouverte_le).localeCompare(String(b.ouverte_le)))
    .map((p) => ({ session: p.session, nom: p.nom, par: p.par, projet: p.projet, projet_id: p.projet_id || null, lieu: p.lieu || 'simulateur', ouverte_le: p.ouverte_le, visites: p.visites, actif_s: Math.round(p.actif_s), vue: p.vue, dernier: p.dernier }));
}

/** Pour la notification de l'équipe : les clients sur le simulateur en ce moment. */
export function direct() {
  const t = Date.now();
  for (const [cle, p] of PRESENCE) if (t - (p.vu_ms || 0) > 10 * 60 * 1000) PRESENCE.delete(cle);
  return { maintenant: maintenant(), presents: presentsParmi(PRESENCE.values(), t) };
}

/** Les sessions pour Suivi > Simulateur, la plus récente d'abord ; « en ce moment » si le client est là. */
export function sessions(limite = 300) {
  const t = Date.now();
  return Records.list(ENTITE, { sort: '-updated_date', limit: limite }).map((s) => {
    const p = PRESENCE.get(s.session);
    const la = !!p && t - (p.actif_ms || 0) < PRESENT_MS && t - (p.vu_ms || 0) < PRESENT_MS;
    return { ...s, actif_s: p ? Math.round(p.actif_s) : s.actif_s, temps_vues: p ? Object.fromEntries(Object.entries(p.temps_vues || {}).map(([k, v]) => [k, Math.round(v)])) : s.temps_vues || {}, en_ce_moment: la };
  });
}

/** Pour les tests : vider la mémoire. */
export function _viderPresence() {
  PRESENCE.clear();
}

/** La session est-elle bien celle de ce client ? (avant d'accepter la description de son écran) */
export function appartient(user, session) {
  if (!estSuivi(user) || !session) return false;
  const p = presenceDe(session);
  if (p) return !!p.par && p.par === user.email;
  const s = trouver(session);
  return !!s && s.par === user.email;
}
