// La visio de l'heure, lue dans l'agenda de Paul (29 nov. 2026, Jules : « Paul connecte son agenda ; quand il va sur
// Google Meet, avec l'heure, on peut déjà marquer le nom du client : on sait qu'on fait une visio avec Christophe ; il n'a
// plus qu'à démarrer l'enregistrement »). L'agenda est celui que chacun connecte dans Klocka (lecture seule de ses
// événements, entité AgendaAnalyste, /api/auth/google/agenda). L'événement se reconnaît au lien de la visio ouverte
// (le code Meet, la réunion Teams, le numéro Zoom) ; à défaut, la visio en cours ou qui commence dans le quart d'heure.
// Le client : le premier invité hors de l'équipe, sinon le nom écrit dans le titre. Rien n'est écrit dans l'agenda.

import { Records } from '../db.js';

const bas = (v) => String(v || '').trim().toLowerCase();
const sansAccent = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const AVANT_MS = 20 * 60000;

/** Pure : ce qui identifie la visio dans une adresse (code Meet, numéro Zoom, fil de réunion Teams). */
export function codeDeLaVisio(url) {
  const u = String(url || '');
  const meet = u.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
  if (meet) return meet[1].toLowerCase();
  const zoom = u.match(/zoom\.us\/(?:j|wc(?:\/join)?)\/(\d{9,12})/i) || u.match(/zoom\.us\/wc\/(\d{9,12})/i);
  if (zoom) return zoom[1];
  const teams = u.match(/19(?:%3a|:)meeting_([A-Za-z0-9]+)/i);
  if (teams) return teams[1];
  return null;
}

/** Pure : tout ce qu'un événement dit de son lien de visio (Meet, entrées de conférence, lieu, description). */
export const liensDe = (ev) => [ev?.hangoutLink, ...(ev?.conferenceData?.entryPoints || []).map((e) => e?.uri), ev?.location, ev?.description].filter(Boolean).join(' ');
const aUneVisio = (ev) => /meet\.google\.com|teams\.(microsoft|live)\.com|zoom\.us|whereby\.com|meet\.jit\.si|webex\.com/i.test(liensDe(ev));

/** Pure : l'événement de la visio ouverte ; à défaut, la visio en cours ou toute proche. */
export function choisirEvenement(evs = [], { code = null, maintenant = new Date() } = {}) {
  const t = maintenant.getTime();
  const avecHeures = evs.filter((ev) => ev?.start?.dateTime && ev.status !== 'cancelled')
    .map((ev) => ({ ev, debut: Date.parse(ev.start.dateTime), fin: Date.parse(ev.end?.dateTime || ev.start.dateTime) }))
    .filter((x) => Number.isFinite(x.debut));
  const ecart = (x) => Math.abs(x.debut - t);
  if (code) {
    const memes = avecHeures.filter((x) => liensDe(x.ev).toLowerCase().includes(String(code).toLowerCase()));
    if (memes.length) return memes.sort((a, b) => ecart(a) - ecart(b))[0].ev;
  }
  const proches = avecHeures.filter((x) => aUneVisio(x.ev) && x.debut - AVANT_MS <= t && t <= x.fin + 10 * 60000);
  return proches.sort((a, b) => ecart(a) - ecart(b))[0]?.ev || null;
}

const MOTS_DU_TITRE = /\b(visio(conf[ée]rence)?|rdv|rendez[- ]vous|d[ée]couverte|premier|appel|call|r[ée]union|point|[ée]change|meet|teams|zoom|klocka|investisseur|investissement|murs?|commerce|avec|pour|et)\b/gi;

/** Pure : « marc.delaunay@exemple.fr » donne « Marc Delaunay » ; une adresse sans séparateur ne donne rien. */
export function nomDuMail(email) {
  const local = String(email || '').split('@')[0];
  if (!/[._-]/.test(local)) return null;
  const mots = local.split(/[._-]+/).filter((m) => /^[a-zà-ÿ]{2,}$/i.test(m));
  return mots.length >= 2 ? mots.map((m) => m[0].toUpperCase() + m.slice(1).toLowerCase()).join(' ') : null;
}

/** Pure : le nom du client écrit dans le titre (« Visio découverte – Marc Delaunay / Paul »), sans les noms de l'équipe. */
export function nomDuTitre(titre, { equipe = [] } = {}) {
  const prenoms = new Set(equipe.map((n) => sansAccent(bas(String(n).split(/\s+/)[0]))).filter(Boolean));
  const parties = String(titre || '').split(/\s*(?:[/|:–—<>+]|\s-\s|\bx\b|&)\s*/i);
  for (const p of parties) {
    const propre = p.replace(MOTS_DU_TITRE, ' ').replace(/[()[\]"«»]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[a-zà-ÿ]{2,}/i.test(propre)) continue;
    const mots = propre.split(' ').filter((m) => !prenoms.has(sansAccent(bas(m))));
    if (mots.length && mots.length <= 4) return mots.join(' ');
  }
  return null;
}

/** Pure : le client d'un événement : le premier invité hors de l'équipe, sinon le nom du titre. */
export function clientDeLEvenement(ev, { equipe = [], moi = null } = {}) {
  const exclus = new Set([bas(moi), ...equipe.map((x) => bas(x.email))].filter(Boolean));
  const invites = (ev?.attendees || []).filter((a) => a?.email && !a.self && !a.resource && !exclus.has(bas(a.email)) && !/@klocka\.immo$/i.test(a.email));
  const premier = invites[0] || null;
  const nom = (premier?.displayName && !/@/.test(premier.displayName) ? premier.displayName.trim() : null)
    || nomDuMail(premier?.email) || nomDuTitre(ev?.summary, { equipe: equipe.map((x) => x.nom || '') });
  return { nom: nom || null, email: premier ? bas(premier.email) : null };
}

/** La fiche client de Klocka qui va avec : par l'adresse, sinon par le nom exact. */
function ficheClient({ nom, email }) {
  const norme = (x) => sansAccent(bas(x)).replace(/\s+/g, ' ');
  const toutes = Records.list('DemandeClient');
  return (email && toutes.find((d) => bas(d.client_email) === email)) || (nom && toutes.find((d) => norme(d.client_nom) === norme(nom))) || null;
}

/** La visio de l'heure pour cette personne, d'après son agenda. Rend `connecte: false` sans agenda branché. */
export async function visioDuMoment(user, { url = '', maintenant = new Date(), lire = null } = {}) {
  const compte = Records.filter('AgendaAnalyste', { owner_email: bas(user?.email) })[0] || null;
  if (!compte && !lire) return { connecte: false };
  let evs;
  try {
    if (lire) evs = await lire();
    else {
      const { accessTokenFor } = await import('../google-oauth.js');
      const jeton = await accessTokenFor(compte, 'AgendaAnalyste');
      const p = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '50', timeMin: new Date(maintenant - 12 * 3600000).toISOString(), timeMax: new Date(maintenant.getTime() + 12 * 3600000).toISOString() });
      const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${p}`, { headers: { Authorization: `Bearer ${jeton}` }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) return { connecte: true, lisible: false };
      evs = (await r.json()).items || [];
    }
  } catch { return { connecte: true, lisible: false }; }
  const ev = choisirEvenement(evs, { code: codeDeLaVisio(url), maintenant });
  if (!ev) return { connecte: true, lisible: true, evenement: null };
  let equipe = [];
  try { equipe = (await import('../fiche-dossier/modele.js')).equipe().map((m) => ({ email: m.email, nom: m.nom || m.full_name || '' })); } catch { /* sans la liste, les adresses @klocka.immo restent écartées */ }
  const c = clientDeLEvenement(ev, { equipe, moi: user?.email });
  const fiche = c.nom || c.email ? ficheClient(c) : null;
  return {
    connecte: true, lisible: true,
    evenement: { titre: ev.summary || null, debut: ev.start?.dateTime || null, fin: ev.end?.dateTime || null },
    client: { nom: fiche?.client_nom || c.nom, email: c.email || fiche?.client_email || null, id: fiche?.id || null },
  };
}
