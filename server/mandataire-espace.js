// L'espace mandataire : ses objets (spécification V1 du 30 septembre 2026).
//
// Le secteur (un polygone tracé par un admin, jamais par le mandataire), la
// fiche du mandataire (RSAC, RC pro, attestation — avec l'alerte avant
// expiration), les demandes des clients Klocka (saisies par l'admin, servies
// anonymisées), les propriétaires démarchés et la séquence de relance.
//
// Deux règles que le code impose, pas la consigne :
//  - un mandataire ne voit que SON secteur, SES propriétaires, SES
//    prospections : tout est filtré par son adresse mail ;
//  - une demande client sort d'ici sans nom, sans mail, sans société — le
//    mandataire ne doit jamais pouvoir joindre un client Klocka.

import { Records, Meta } from './db.js';
import { dansNJoursParis } from './rappels.js';
import { ANALYSTES } from './fil-dossier.js';
import { exclusionsDe, veutEmplacement1, veutEnseigneNationale } from '../src/lib/clients-commerces.js';
import { estVilleCotee } from './villes-cotees.js';

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const aMidi = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); return x; };
const dansJours = (iso) => Math.round((aMidi(new Date(iso)) - aMidi(new Date())) / 86400000);

// ---------------------------------------------------------------------------
// Géométrie — le secteur est un polygone de [lat, lon].
// ---------------------------------------------------------------------------

/** Pure : le point est-il dans le polygone (lancer de rayon) ? */
export function dansPolygone([lat, lon], points) {
  if (!Array.isArray(points) || points.length < 3) return false;
  let dedans = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [lat1, lon1] = points[i];
    const [lat2, lon2] = points[j];
    if (lon1 > lon !== lon2 > lon && lat < ((lat2 - lat1) * (lon - lon1)) / (lon2 - lon1) + lat1) {
      dedans = !dedans;
    }
  }
  return dedans;
}

// Distance d'un point à un segment, en kilomètres (projection locale).
function distanceSegmentKm([la, lo], [la1, lo1], [la2, lo2]) {
  const kx = 111.32 * Math.cos((la * Math.PI) / 180);
  const ky = 110.57;
  const px = (lo - lo1) * kx, py = (la - la1) * ky;
  const sx = (lo2 - lo1) * kx, sy = (la2 - la1) * ky;
  const l2 = sx * sx + sy * sy;
  const t = l2 ? Math.max(0, Math.min(1, (px * sx + py * sy) / l2)) : 0;
  return Math.hypot(px - t * sx, py - t * sy);
}
const distanceBordKm = (p, anneau) => {
  let min = Infinity;
  for (let i = 0; i < anneau.length; i += 1) min = Math.min(min, distanceSegmentKm(p, anneau[i], anneau[(i + 1) % anneau.length]));
  return min;
};
const boite = (a) => a.reduce((b, [la, lo]) => [Math.min(b[0], la), Math.min(b[1], lo), Math.max(b[2], la), Math.max(b[3], lo)], [90, 180, -90, -180]);
const boitesSeTouchent = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

// Deux départements voisins partagent une frontière, mais leurs contours
// simplifiés (à 1 km) ne tombent pas exactement l'un sur l'autre. Un sommet
// n'enfonce donc un chevauchement que s'il est à plus de cette marge du bord.
const MARGE_KM = 1.5;
const entre = (a, b) => a.some((p) => dansPolygone(p, b) && distanceBordKm(p, b) > MARGE_KM);

/**
 * Pure : deux anneaux se chevauchent-ils vraiment ? Un sommet de l'un
 * enfoncé dans l'autre au-delà de la marge. Les secteurs ne se chevauchent
 * pas : c'est la promesse faite aux mandataires, la plateforme la tient ici.
 */
export function seChevauchent(a, b) {
  if (!a?.length || !b?.length) return false;
  if (!boitesSeTouchent(boite(a), boite(b))) return false;
  return entre(a, b) || entre(b, a);
}

/** Les anneaux d'un secteur : plusieurs (une région, des communes), ou le contour dessiné. */
export const anneauxSecteur = (s) => (s?.polygones?.length ? s.polygones : s?.points?.length >= 3 ? [s.points] : []);
export const dansSecteur = (p, s) => anneauxSecteur(s).some((a) => dansPolygone(p, a));

/**
 * Pure : une commune est-elle dans le secteur ? Un secteur fait de communes,
 * départements ou régions se lit par leurs codes : le « centre » que donne
 * l'API Géo est un barycentre, qui tombe parfois hors de la commune (Mâcon,
 * en deux morceaux). Un secteur dessiné à la main se lit par la géométrie.
 * @param {{code?: string, codeDepartement?: string, codeRegion?: string, lat: number, lon: number}} c
 */
export function communeDansSecteur(c, s) {
  // Les villes que Klocka a ajoutées à sa liste (page Mandataires, colonne Villes du CRM) en font partie, même hors du
  // contour (6 nov. 2026, Jules : « j'ai mis Lille dans ses villes et le chat me dit hors secteur »).
  if (villesDuMandataire(s).some((v) => (v.code && c?.code && String(v.code) === String(c.code)) || (v.nom && norm(v.nom) === norm(c?.nom)))) return true;
  const unites = s?.unites || [];
  if (unites.length) {
    const codes = { commune: c.code, departement: c.codeDepartement, region: c.codeRegion };
    if (unites.some((u) => codes[u.niveau] && String(codes[u.niveau]) === String(u.code))) return true;
    if (c.code && unites.every((u) => u.niveau in codes)) return false;
  }
  return dansSecteur([c.lat, c.lon], s);
}

const villesDuMandataire = (s) => (Array.isArray(s?.villes_choisies) ? s.villes_choisies : []);

/** Pure : les noms qui disent le secteur au chat, ses unités puis les villes de sa liste, sans doublon. */
export function nomsDuSecteur(s) {
  const vus = new Set();
  return [...(s?.unites || []), ...villesDuMandataire(s)].map((u) => u?.nom).filter((n) => n && !vus.has(norm(n)) && vus.add(norm(n)));
}

/** Deux secteurs se chevauchent : une même unité (département, commune…), ou la géométrie. */
export function secteursSeChevauchent(a, b) {
  const cles = new Set((a.unites || []).map((u) => `${u.niveau}:${u.code}`));
  if ((b.unites || []).some((u) => cles.has(`${u.niveau}:${u.code}`))) return true;
  const aa = anneauxSecteur(a);
  const bb = anneauxSecteur(b);
  return aa.some((x) => bb.some((y) => seChevauchent(x, y)));
}

// ---------------------------------------------------------------------------
// Secteurs — tracés et attribués par l'admin, lus par le mandataire.
// ---------------------------------------------------------------------------

export function listerSecteurs() {
  return Records.list('SecteurMandataire');
}

export function secteurDe(user) {
  return Records.list('SecteurMandataire').find((s) => s.mandataire_email === String(user?.email || '').toLowerCase()) || null;
}

/** Les villes ALX dont le centre tombe dans le secteur : là où la recherche sait chercher. */
export function villesDuSecteur(secteur) {
  if (!anneauxSecteur(secteur).length) return [];
  return Records.list('Ville')
    .filter((v) => !v.cachee && v.centre?.lat != null && dansSecteur([v.centre.lat, v.centre.lon], secteur))
    .map((v) => ({ id: v.id, nom: v.nom, centre: v.centre, code_insee: v.code_insee }));
}

/**
 * Crée ou redessine un secteur (admin seulement, la route le garantit).
 * Refuse un chevauchement : la spécification laisse le choix entre refuser et
 * signaler, on refuse — un territoire ambigu fait deux mandataires fâchés.
 */
/**
 * Crée ou redessine un secteur (admin seulement, la route le garantit). Le
 * contour vient d'un tracé à la main (`points`), d'unités administratives
 * choisies (`polygones` et `unites` : régions, départements, communes), ou
 * des deux. Refuse un chevauchement : un territoire ambigu fait deux
 * mandataires fâchés.
 */
export function poserSecteur({ id = null, nom, mandataire_email, points = [], polygones = [], unites = [] }, user) {
  const propre = (anneau) => (anneau || []).map((p) => [Number(p[0]), Number(p[1])]);
  const anneaux = [
    ...(Array.isArray(polygones) ? polygones.map(propre) : []),
    ...(Array.isArray(points) && points.length >= 3 ? [propre(points)] : []),
  ].filter((a) => a.length >= 3);
  if (!anneaux.length) return { ok: false, error: 'Un secteur a au moins trois points, ou une commune, un département, une région.' };
  if (anneaux.some((a) => a.some((p) => !isFinite(p[0]) || !isFinite(p[1])))) return { ok: false, error: 'Un point du contour est illisible.' };
  const unitesPropres = (Array.isArray(unites) ? unites : []).map((u) => ({ niveau: String(u.niveau), code: String(u.code), nom: String(u.nom || u.code) }));
  const candidat = { polygones: anneaux, unites: unitesPropres };

  const email = String(mandataire_email || '').toLowerCase() || null;
  const autres = Records.list('SecteurMandataire').filter((s) => s.id !== id);
  const conflit = autres.find((s) => secteursSeChevauchent(candidat, s));
  if (conflit) return { ok: false, error: `Ce contour empiète sur « ${conflit.nom} »${conflit.mandataire_email ? ` (${conflit.mandataire_email})` : ''}.` };
  const deja = email ? autres.find((s) => s.mandataire_email === email) : null;
  if (deja) return { ok: false, error: `${email} a déjà le secteur « ${deja.nom} ».` };

  // Le plus grand anneau reste aussi en `points` : les écrans qui ne
  // connaissent qu'un contour (le centre de la carte) continuent de marcher.
  const principal = anneaux.reduce((a, b) => (b.length > a.length ? b : a));
  const geometrie = { polygones: anneaux, unites: unitesPropres, points: principal };
  const trace = { le: new Date().toISOString(), par: user?.email || null };
  if (id) {
    const s = Records.get('SecteurMandataire', id);
    if (!s) return { ok: false, error: 'Secteur introuvable.' };
    // L'historique dit qui a modifié quoi, et quand. Les propriétaires déjà
    // suivis restent à qui les suit : rien ici ne les rattache au contour.
    const secteur = Records.update('SecteurMandataire', id, {
      nom: nom || s.nom,
      mandataire_email: email,
      ...geometrie,
      // Un contour redessiné : ses communes se relisent (elles étaient gardées trente jours).
      communes_auto: null, communes_auto_le: null, communes_auto_echec_le: null,
      historique: [...(s.historique || []), { ...trace, action: 'redessiné' }],
    });
    return { ok: true, secteur };
  }
  const secteur = Records.create('SecteurMandataire', {
    nom: nom || 'Secteur',
    mandataire_email: email,
    ...geometrie,
    cree_le: trace.le,
    historique: [{ ...trace, action: 'créé' }],
  });
  return { ok: true, secteur };
}

/** Changer le mandataire d'un secteur, sans toucher au contour. */
export function attribuerSecteur(id, mandataire_email, user) {
  const s = Records.get('SecteurMandataire', id);
  if (!s) return { ok: false, error: 'Secteur introuvable.' };
  const email = String(mandataire_email || '').toLowerCase() || null;
  const deja = email ? Records.list('SecteurMandataire').find((x) => x.id !== id && x.mandataire_email === email) : null;
  if (deja) return { ok: false, error: `${email} a déjà le secteur « ${deja.nom} ».` };
  const secteur = Records.update('SecteurMandataire', id, {
    mandataire_email: email,
    historique: [...(s.historique || []), { le: new Date().toISOString(), par: user?.email || null, action: email ? `attribué à ${email}` : 'retiré à son mandataire' }],
  });
  return { ok: true, secteur };
}

export function supprimerSecteur(id, user) {
  const s = Records.get('SecteurMandataire', id);
  if (!s) return { ok: false, error: 'Secteur introuvable.' };
  console.log(`[mandataire] secteur « ${s.nom} » supprimé par ${user?.email || '?'}`);
  Records.delete('SecteurMandataire', id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Fiche mandataire — RSAC, assurance, attestation. L'admin la tient.
// ---------------------------------------------------------------------------

const JOURS_ALERTE = 30;

function alertesDe(f) {
  const alertes = [];
  for (const [champ, mot] of [['rc_pro_expire_le', 'RC pro'], ['attestation_expire_le', "attestation d'habilitation"]]) {
    // Une date absente ne crie pas : l'alerte ne sert qu'avant une expiration réelle.
    if (!f[champ]) continue;
    const d = dansJours(f[champ]);
    if (d < 0) alertes.push(`${mot} expirée depuis ${-d} jour${-d > 1 ? 's' : ''}`);
    else if (d <= JOURS_ALERTE) alertes.push(`${mot} expire dans ${d} jour${d > 1 ? 's' : ''}`);
  }
  return alertes;
}

/**
 * Mandataire, de rôle ou en plus : un admin garde tous ses droits et peut
 * aussi être mandataire (pour tester l'espace, ou parce qu'il prospecte lui-même).
 */
export const estMandataire = (u) => u?.role === 'mandataire' || (u?.role === 'admin' && u?.aussi_mandataire === true);

/** Un admin se compte (ou non) parmi les mandataires. Le rôle admin ne bouge pas. */
export function cumulerMandataire(user, actif) {
  if (user?.role !== 'admin') return { ok: false, error: 'Réservé aux administrateurs.' };
  const u = Records.list('User').find((x) => String(x.email).toLowerCase() === String(user.email).toLowerCase());
  if (!u) return { ok: false, error: 'Compte introuvable.' };
  if ((u.aussi_mandataire === true) !== !!actif) Records.update('User', u.id, { aussi_mandataire: !!actif });
  return { ok: true, aussi_mandataire: !!actif };
}

export function listerMandataires() {
  const fiches = new Map(Records.list('FicheMandataire').map((f) => [f.email, f]));
  const secteurs = new Map(Records.list('SecteurMandataire').filter((s) => s.mandataire_email).map((s) => [s.mandataire_email, s]));
  return Records.list('User')
    .filter(estMandataire)
    .map((u) => {
      const email = String(u.email).toLowerCase();
      const f = fiches.get(email) || {};
      return {
        email,
        nom: u.full_name || null,
        admin: u.role === 'admin',
        rsac: f.rsac || null,
        rc_pro_expire_le: f.rc_pro_expire_le || null,
        attestation_expire_le: f.attestation_expire_le || null,
        arrivee_le: f.arrivee_le || null,
        analyste_email: f.analyste_email || null,
        telephone: f.telephone || null,
        notes: f.notes || null,
        // Les mentions de ses avis de valeur.
        nom_avis: f.nom_avis || null, qualite_avis: f.qualite_avis || null, ville_rsac: f.ville_rsac || null,
        carte_t: f.carte_t || null, email_avis: f.email_avis || null, ville_signature: f.ville_signature || null,
        photo_url: f.photo_url || null, signature_url: f.signature_url || null,
        secteur: secteurs.get(email) ? { id: secteurs.get(email).id, nom: secteurs.get(email).nom } : null,
        alertes: alertesDe(f),
      };
    });
}

export function poserFicheMandataire(email, patch, user) {
  const propre = String(email || '').toLowerCase();
  if (!propre) return { ok: false, error: 'Adresse du mandataire manquante.' };
  const champs = {};
  // Les mentions de ses avis de valeur aussi : nom, qualité, RSAC, carte T,
  // ville de signature, photo, signature — saisies une fois par l'admin.
  for (const c of ['rsac', 'rc_pro_expire_le', 'attestation_expire_le', 'arrivee_le', 'analyste_email', 'telephone', 'notes',
    'nom_avis', 'qualite_avis', 'ville_rsac', 'carte_t', 'email_avis', 'ville_signature', 'photo_url', 'signature_url']) {
    if (c in patch) champs[c] = patch[c] === '' ? null : patch[c];
  }
  if (champs.analyste_email) {
    champs.analyste_email = String(champs.analyste_email).trim().toLowerCase();
    if (!ANALYSTES.some((a) => a.email === champs.analyste_email)) return { ok: false, error: "Cet analyste ne fait pas partie de l'équipe." };
  }
  const existante = Records.list('FicheMandataire').find((f) => f.email === propre);
  const fiche = existante
    ? Records.update('FicheMandataire', existante.id, { ...champs, maj_par: user?.email || null })
    : Records.create('FicheMandataire', { email: propre, ...champs, maj_par: user?.email || null });
  return { ok: true, fiche, alertes: alertesDe(fiche) };
}

// Ce que le mandataire tient lui-même sur sa page Compte : comment il se
// présente sur ses documents. Le reste (RSAC, carte, assurances, qualité)
// engage l'agence : Klocka le saisit, il le lit.
export const CHAMPS_MANDATAIRE = ['nom_avis', 'telephone', 'email_avis', 'ville_signature'];

/** La fiche d'un mandataire telle qu'il la voit sur sa page Compte. */
export function compteMandataire(user) {
  const email = String(user?.email || '').toLowerCase();
  const f = Records.list('FicheMandataire').find((x) => x.email === email) || {};
  const secteur = Records.list('SecteurMandataire').find((s) => s.mandataire_email === email) || null;
  return {
    ok: true,
    modifiable: {
      nom_avis: f.nom_avis || null, telephone: f.telephone || null,
      email_avis: f.email_avis || null, ville_signature: f.ville_signature || null,
      photo_url: f.photo_url || null, signature_url: f.signature_url || null,
    },
    klocka: {
      qualite_avis: f.qualite_avis || 'Agent commercial',
      rsac: f.rsac || null, ville_rsac: f.ville_rsac || null, carte_t: f.carte_t || null,
      rc_pro_expire_le: f.rc_pro_expire_le || null, attestation_expire_le: f.attestation_expire_le || null,
      arrivee_le: f.arrivee_le || null,
      secteur: secteur ? secteur.nom : null,
    },
    alertes: alertesDe(f),
  };
}

/** Le mandataire modifie SES champs, et seulement eux. */
export function poserCompteMandataire(user, patch = {}) {
  const propres = {};
  for (const c of CHAMPS_MANDATAIRE) {
    if (!(c in (patch || {}))) continue;
    const v = patch[c] == null ? '' : String(patch[c]).trim().slice(0, c === 'nom_avis' ? 80 : 120);
    if (c === 'email_avis' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return { ok: false, error: 'Adresse e-mail illisible.' };
    propres[c] = v;
  }
  const r = poserFicheMandataire(user?.email, propres, user);
  return r.ok ? compteMandataire(user) : r;
}

// ---------------------------------------------------------------------------
// Demandes des clients — l'admin écrit, le mandataire lit anonymisé.
// ---------------------------------------------------------------------------

// --- Le mode test (31 oct. 2026, Jules : « un admin crée un client ou un bien test ; un compte mandataire ne le voit
// jamais »). Un client (DemandeClient) ou une fiche (ProprietaireMandataire) marqué `test` ne sort que pour l'équipe ;
// les anciens clients d'essai (`essai`) et le Bien d'essai (`essai_bien`) en sont aussi.

/** Pure : un client ou une fiche de test ? */
// Les demandes du banc de stress du 1er oct. 2026 (« Demande posée par le stress test (à garder) ») n'avaient pas de
// marque : gardées, elles comptent comme test (31 oct. 2026, Jules : les mandataires ne voient que les clients réels).
const DU_BANC = /stress test/i;
export const estTest = (x) => !!(x && (x.test || x.essai || x.essai_bien || DU_BANC.test(String(x.note || ''))));

/**
 * Pure : ce compte voit-il les données de test ? L'équipe, et les comptes d'essai (test.…@, comme test.mandataire@
 * kpartners.fr) pour faire le parcours avec le client test (31 oct. 2026, vérification du parcours) ; jamais un vrai
 * mandataire.
 */
export const voitTest = (user) => user?.role === 'admin' || /^test[._-]/i.test(String(user?.email || '').trim());

/** Les clients ouverts aux mandataires (actifs, montrés), bruts ; ceux de test pour l'équipe seulement. */
export function demandesOuvertes({ avecTest = false } = {}) {
  return Records.list('DemandeClient').filter((d) => d.active !== false && d.visible !== false && (avecTest || !estTest(d)));
}

/**
 * Le numéro neutre d'un client (31 oct. 2026, Jules : « des initiales suffisent souvent à reconnaître quelqu'un ») :
 * « Client n°12 », donné une fois, gardé en base (`numero_reseau`), jamais réattribué. Il ne dit rien du client.
 */
export function numeroDe(d) {
  if (d?.numero_reseau) return d.numero_reseau;
  if (!d?.id || !Records.get('DemandeClient', d.id)) return null;
  const n = Math.max(0, ...Records.list('DemandeClient').map((x) => Number(x.numero_reseau) || 0)) + 1;
  Records.update('DemandeClient', d.id, { numero_reseau: n });
  return n;
}

/**
 * Pure : les initiales d'un client (3 déc. 2026, Jules : « au lieu de mettre le numéro, juste les initiales »), revenant
 * sur la règle du 31 oct. : « Alexandre Roux » → « A. R. ». Les civilités et les petits mots sautent ; trois lettres au
 * plus. Sans nom, null (le numéro neutre reste).
 */
export function initialesDe(nom) {
  const mots = String(nom || '').replace(/[()«»"',;:/&+]/g, ' ').split(/[\s.-]+/)
    .filter((m) => m && !/^(m|mr|mme|mlle|monsieur|madame|et|de|du|des|la|le|les|d|l)$/i.test(m));
  const lettres = mots.map((m) => m.match(/\p{L}/u)?.[0]).filter(Boolean).slice(0, 3);
  return lettres.length ? lettres.map((x) => `${x.toUpperCase()}.`).join(' ') : null;
}

/**
 * Ce que le mandataire a le droit de voir d'une demande : un numéro neutre, puis les critères seuls (31 oct. 2026,
 * PLAN.md 0.2) : villes, activité cherchée, budget, rendement, exclusions. Ni nom, ni initiales, ni profil, ni apport,
 * ni remarque libre, ni date d'entrée : un petit portefeuille se reconnaît vite. Les exclusions, l'emplacement n°1 et
 * l'enseigne nationale sont lus ici dans les remarques, puis seul leur résultat sort.
 */
export function demandeAnonyme(d) {
  const numero = numeroDe(d);
  return {
    id: d.id,
    reference: numero ? `Client n°${numero}` : 'Client',
    // Les initiales, montrées à la place du numéro dans la page Clients (3 déc. 2026, Jules).
    initiales: initialesDe(d.client_nom),
    type_commerce: d.type_commerce || null,
    zones: d.zones?.length ? d.zones : d.zone_libre ? [d.zone_libre] : [],
    budget_min: d.budget_min ?? null,
    budget_max: d.budget_max ?? null,
    rendement_min: d.rendement_min ?? null,
    exclusions: exclusionsDe(d).map((f) => f.cle),
    emplacement_1: veutEmplacement1(d),
    enseigne_nationale: veutEnseigneNationale(d),
    // Plus d'informations sur le client (31 oct. 2026 au soir, Jules, revient sur PLAN.md 0.2) : où il vit, sa
    // fonction, les remarques et l'information de l'équipe, son nom masqué. Jamais son nom, ses revenus ni son apport.
    lieu_vie: d.lieu_vie || null,
    fonction: d.fonction || null,
    remarque: d.remarque || null,
    information: d.information || null,
    // Un client de test ne sort que pour l'équipe, avec la pastille « Test ».
    test: estTest(d),
  };
}

/** Les demandes servies aux mandataires : actives, et que l'admin a choisi de montrer ; jamais de test hors équipe. */
export function demandesVisibles({ avecTest = false } = {}) {
  // Les plus anciens d'abord : à la première lecture, les numéros se donnent dans cet ordre.
  return demandesOuvertes({ avecTest })
    .sort((a, b) => String(a.ouverte_le || '').localeCompare(String(b.ouverte_le || '')))
    .map((d) => demandeAnonyme(d));
}

export function listerDemandesAdmin() {
  return Records.list('DemandeClient').sort((a, b) => String(b.ouverte_le || '').localeCompare(String(a.ouverte_le || '')));
}

export function poserDemande({ id = null, ...champs }, user) {
  const propres = {
    profil: champs.profil || 'Investisseur privé',
    type_commerce: champs.type_commerce || null,
    zones: Array.isArray(champs.zones) ? champs.zones.filter(Boolean) : String(champs.zones || '').split(',').map((z) => z.trim()).filter(Boolean),
    budget_min: champs.budget_min != null && champs.budget_min !== '' ? Number(champs.budget_min) : null,
    budget_max: champs.budget_max != null && champs.budget_max !== '' ? Number(champs.budget_max) : null,
    rendement_min: champs.rendement_min != null && champs.rendement_min !== '' ? Number(champs.rendement_min) : null,
    bail: champs.bail || null,
    // Le lien vers le client reste côté admin, il ne sort jamais d'ici.
    client_email: champs.client_email || null,
    visible: champs.visible !== false,
    active: champs.active !== false,
  };
  if (id) {
    const d = Records.get('DemandeClient', id);
    if (!d) return { ok: false, error: 'Demande introuvable.' };
    // Seul le basculement visible/cachée ne compte pas comme une retouche.
    const retouche = d.source === 'monday' && ['profil', 'type_commerce', 'budget_min', 'budget_max', 'rendement_min', 'bail']
      .some((c) => String(propres[c] ?? '') !== String(d[c] ?? '')) || (d.source === 'monday' && propres.zones.join('|') !== (d.zones || []).join('|'));
    const garde = d.source === 'monday' ? { client_email: d.client_email || null, client_nom: d.client_nom || null } : {};
    return { ok: true, demande: Records.update('DemandeClient', id, { ...propres, ...garde, ...(retouche ? { edit_manuel: true } : {}), maj_par: user?.email || null }) };
  }
  return { ok: true, demande: Records.create('DemandeClient', { ...propres, ouverte_le: champs.ouverte_le || new Date().toISOString(), cree_par: user?.email || null }) };
}

// --- L'import depuis Monday ----------------------------------------------
//
// Les clients du tableau Monday qui cherchent encore (« Recherche », « Def
// Strategie ») deviennent des demandes, un peu anonymisées : ni nom, ni
// fonds propres, ni revenus, et le budget en fourchette arrondie plutôt qu'au
// chiffre exact. Le lien au client (son id Monday) reste côté admin. Une
// demande retouchée à la main n'est plus réécrite par l'import.

// Les mandataires ne voient que les clients au statut « Recherche » (31 oct. 2026, Jules) : ni Def Strategie, ni
// négociation, compromis, financement ou stand-by, même dans le groupe « Clients en cours ».
export const STATUTS_EN_RECHERCHE = ['Recherche'];
const CLE_SYNC = 'mandataire:demandes-monday';
const RELECTURE_CLIENTS = 5 * 60 * 1000; // 5 min (6 h jusqu'au 8 nov. 2026) : le webhook de Twenty fait le gros, ceci rattrape.

const arrondi = (n, pas = 50000) => Math.max(pas, Math.round(n / pas) * pas);

/** Pure : le nom du client masqué dans un texte libre — « M. Roux veut… » → « M. R. veut… ». */
export function masquerNom(texte, nom) {
  let t = String(texte || '');
  for (const mot of String(nom || '').split(/[\s-]+/).filter((m) => m.length >= 3)) {
    t = t.replace(new RegExp(`\\b${mot.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}\\b`, 'gi'), `${mot[0].toUpperCase()}.`);
  }
  return t;
}

/** Pure : une ligne Monday devient une demande anonymisée. */
export function demandeDepuisMonday(c) {
  const lieu = String(c.lieu_recherche || '').trim();
  const partout = !lieu || /^(partout|toute france|france enti[eè]re)/i.test(lieu);
  const zones = partout ? [] : lieu.split(/\s*(?:\/|,|;|\bet\b)\s*/i).map((z) => z.trim()).filter((z) => z.length > 2 && !/^\d/.test(z)).slice(0, 4);
  const budget = Number(c.budget) || null;
  const objectifs = { Equilibre: 'équilibre', 'Auto-Finance': 'autofinancement' };
  return {
    profil: `Investisseur privé${objectifs[c.objectif] ? ` · ${objectifs[c.objectif]}` : ''}`,
    type_commerce: null,
    zones,
    zone_libre: partout ? 'Toute la France' : null,
    budget_min: budget ? arrondi(budget * 0.85) : null,
    budget_max: budget ? arrondi(budget * 1.15) : null,
    rendement_min: null,
    bail: null,
    en_strategie: c.statut === 'Def Strategie',
    // Tout, sauf le nom : l'apport, les remarques de l'équipe (nom masqué),
    // et la date d'entrée du client dans Monday.
    apport: Number(c.fonds_propres) || null,
    remarque: c.remarque ? masquerNom(c.remarque, c.nom).slice(0, 1200) : null,
    information: c.information ? masquerNom(c.information, c.nom).slice(0, 400) : null,
    // Où il vit (la ville seule : « Lorient, France, Lorient » → « Lorient ») et sa fonction, nom masqué.
    lieu_vie: String(c.localisation || '').split(',')[0].trim() || null,
    fonction: c.fonction ? masquerNom(c.fonction, c.nom).slice(0, 160) : null,
    entre_le: c.entre_le || null,
  };
}

export async function synchroniserDemandesMonday({ user = null, clients: fournis = null } = {}) {
  const C = await import('./alx/clients.js');
  // Twenty CRM fait foi dès qu'il est branché (31 oct. 2026, Jules : « notre vrai fichier de clients »), même en
  // CRM=double où le reste de la plateforme lit encore Monday. Les fiches gardent leur ancien id Monday : les numéros
  // des clients ne bougent pas.
  // Avec Twenty, le groupe « Clients en cours » ET le statut « Recherche » ; sans Twenty, le statut seul.
  const twenty = !fournis && C.clientsTwentyConfigure();
  const tous = fournis || (twenty ? await C.clientsActifsTwenty() : await C.clientsActifs());
  const clients = tous.filter((c) => STATUTS_EN_RECHERCHE.includes(c.statut) && (c.groupe == null || C.enCoursTwenty(c)));
  const existantes = new Map(Records.list('DemandeClient').filter((d) => d.monday_id).map((d) => [String(d.monday_id), d]));
  let crees = 0;
  let mises_a_jour = 0;
  for (const c of clients) {
    const champs = demandeDepuisMonday(c);
    const deja = existantes.get(String(c.id));
    if (deja) {
      existantes.delete(String(c.id));
      if (deja.edit_manuel) {
        if (deja.active === false) Records.update('DemandeClient', deja.id, { active: true });
        continue;
      }
      Records.update('DemandeClient', deja.id, { ...champs, client_nom: c.nom || null, active: true, ...(c.twenty_id ? { twenty_id: c.twenty_id } : {}) });
      mises_a_jour += 1;
    } else {
      Records.create('DemandeClient', { ...champs, client_nom: c.nom || null, source: 'monday', monday_id: String(c.id), twenty_id: c.twenty_id || null, visible: true, active: true, ouverte_le: new Date().toISOString(), cree_par: user?.email || 'import Twenty CRM' });
      crees += 1;
    }
  }
  // Un client qui a trouvé (ou qui est sorti du tableau) : sa demande se ferme. Seulement celles nées de
  // l'import : un client créé par l'équipe depuis un appel (16 oct. 2026) a sa fiche Monday, mais pas
  // forcément un statut « en recherche », et ne se ferme pas tout seul.
  let fermees = 0;
  for (const d of [...existantes.values()].filter((x) => x.source === 'monday')) {
    if (d.active !== false) { Records.update('DemandeClient', d.id, { active: false }); fermees += 1; }
  }
  const bilan = { le: new Date().toISOString(), crees, mises_a_jour, fermees, en_recherche: clients.length, source: fournis ? 'fourni' : twenty ? 'Twenty CRM' : 'Monday' };
  Meta.set(CLE_SYNC, JSON.stringify(bilan));
  return { ok: true, ...bilan };
}

let clientTwentyEnAttente = null;
/**
 * Un client changé dans Twenty (8 nov. 2026, Jules : « si on change dans Twenty les clients, ça change la page Clients du
 * mandataire ») : le webhook relance l'import trois secondes plus tard (une rafale de modifications, un seul import).
 */
export function surClientTwenty(ev, { delai = 3000 } = {}) {
  if (String(ev?.eventName || '').split('.')[0] !== 'clients') return false;
  clearTimeout(clientTwentyEnAttente);
  clientTwentyEnAttente = setTimeout(() => synchroniserDemandesMonday().catch((e) => console.warn(`[mandataire] import des clients Twenty : ${e?.message || e}`)), delai);
  clientTwentyEnAttente.unref?.();
  return true;
}

export function derniereSynchro() {
  try { return JSON.parse(Meta.get(CLE_SYNC) || 'null'); } catch { return null; }
}

/** L'import se refait de lui-même au plus toutes les cinq minutes, à la lecture. */
export async function synchroniserSiVieux() {
  const d = derniereSynchro();
  if (d?.le && Date.now() - Date.parse(d.le) < RELECTURE_CLIENTS) return d;
  try {
    const { clientsConfigure, clientsTwentyConfigure } = await import('./alx/clients.js');
    if (!clientsConfigure() && !clientsTwentyConfigure()) return d;
    return await synchroniserDemandesMonday();
  } catch (e) {
    console.warn(`[mandataire] import des demandes Twenty CRM impossible : ${e?.message || e}`);
    return d;
  }
}

export function supprimerDemande(id) {
  if (!Records.get('DemandeClient', id)) return { ok: false, error: 'Demande introuvable.' };
  Records.delete('DemandeClient', id);
  return { ok: true };
}

/** Pure : une cible (commerce) répond-elle à une demande ? Activité et zone. */
export function correspond(cible, demande) {
  const activite = norm(`${cible.activite || ''} ${cible.categorie_activite || ''} ${cible.enseigne || ''}`);
  const type = norm(demande.type_commerce);
  const activiteOk = !type || type.split(/\s+/).some((m) => m.length > 2 && activite.includes(m));
  const ville = norm(cible.ville);
  // Sans zone, les villes cotées (6 nov. 2026, Jules) ; une cible sans ville passe.
  const zonesOk = demande.zones?.length ? demande.zones.some((z) => ville.includes(norm(z)) || norm(z).includes(ville)) : !ville || estVilleCotee(cible.ville);
  return activiteOk && zonesOk;
}

// ---------------------------------------------------------------------------
// Propriétaires — la fiche que le mandataire travaille.
// ---------------------------------------------------------------------------

export const STATUTS_PROPRIETAIRE = ['a_appeler', 'contacte', 'en_discussion', 'rdv_pris', 'mandat_signe', 'pas_vendeur', 'a_recontacter'];
// Les mots de la Prospection (24 oct. 2026, Jules) : À contacter, Contacté ; Pas d'intérêt pour en sortir ; au
// rendez-vous fixé, la fiche passe dans Biens. Les clés anciennes restent (les fiches déjà enregistrées).
export const LIBELLES_STATUT = {
  a_appeler: 'À contacter', contacte: 'Contacté', en_discussion: 'Contacté', rdv_pris: 'Rendez-vous fixé (dans Biens)',
  mandat_signe: 'Mandat (dans Biens)', pas_vendeur: "Pas d'intérêt", a_recontacter: 'À contacter',
};

/**
 * Un message dit à l'assistant depuis la fiche d'un commerce (31 oct. 2026, Jules) : le commerce est prospecté, son
 * point passe au rouge sur la carte du terrain. La première fois se garde (`prospecte_le`), la dernière aussi.
 */
export function noterParole(proprietaireId, user, maintenant = new Date()) {
  const p = proprietaireId ? Records.get('ProprietaireMandataire', proprietaireId) : null;
  if (!p || p.mandataire_email !== String(user?.email || '').toLowerCase()) return null;
  const le = maintenant.toISOString();
  return Records.update('ProprietaireMandataire', p.id, { prospecte_le: p.prospecte_le || le, parle_le: le });
}

export const mesProprietaires = (user) =>
  Records.list('ProprietaireMandataire').filter((p) => p.mandataire_email === String(user?.email || '').toLowerCase());

/** Une cellule du tableau corrigée à la main : le nom, le téléphone, le mail, le commerce, la remarque. */
export function modifierProprietaire(id, patch, user) {
  const p = proprietaireSien(id, user);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };
  const champs = {};
  // Toute la fiche se modifie (26 oct. 2026, Jules : « il faut qu'il puisse modifier toute la fiche ») : contact, commerce,
  // adresse, activité, remarque, prochaine action.
  // `nom_bien` : le nom du bien, changé d'un clic sur son titre (4 nov. 2026, Jules) ; vide, le bien reprend son adresse.
  for (const c of ['nom', 'telephone', 'email', 'commerce', 'remarque', 'adresse', 'ville', 'activite', 'prochaine_action', 'nom_bien']) {
    if (c in (patch || {})) champs[c] = patch[c] ? String(patch[c]).trim().slice(0, c === 'remarque' ? 1000 : 200) : null;
  }
  if ('prochaine_action_le' in (patch || {})) champs.prochaine_action_le = patch.prochaine_action_le && !Number.isNaN(Date.parse(patch.prochaine_action_le)) ? new Date(patch.prochaine_action_le).toISOString() : null;
  // Les parties libres de la fiche : un titre, un texte (ajoutées, modifiées ou retirées par Haka).
  if (Array.isArray(patch?.sections)) champs.sections = patch.sections.filter((x) => x && String(x.titre || '').trim()).slice(0, 12).map((x) => ({ titre: String(x.titre).trim().slice(0, 80), texte: String(x.texte || '').trim().slice(0, 2000) }));
  // Saisi à la main dans la fiche (25 oct. 2026, Jules) : la valeur fait foi, elle n'est plus « à confirmer ».
  const confirmes = ['telephone', 'email'].filter((c) => c in champs);
  if (confirmes.length) {
    const a = { ...(p.a_confirmer || {}) };
    for (const c of confirmes) delete a[c];
    champs.a_confirmer = a;
    if ('telephone' in champs) champs.telephone_source = champs.telephone ? 'saisi par vous' : null;
  }
  // Ce que les registres disent du commerce (exploitant, propriétaire des murs, gérant) se corrige sans toucher au
  // commerce lu : la correction se garde sur la fiche et passe devant. Vide, la lecture des registres revient.
  const corrections = { ...(p.corrections || {}) };
  let corrige = false;
  for (const c of ['exploitant', 'murs', 'gerant']) {
    if (!(c in (patch || {}))) continue;
    const v = patch[c] ? String(patch[c]).trim().slice(0, 200) : '';
    if (v) corrections[c] = v; else delete corrections[c];
    corrige = true;
  }
  if (corrige) champs.corrections = corrections;
  if (!Object.keys(champs).length) return { ok: false, error: 'Rien à modifier.' };
  return { ok: true, proprietaire: Records.update('ProprietaireMandataire', p.id, champs) };
}

export function proprietaireSien(id, user) {
  const p = Records.get('ProprietaireMandataire', id);
  return p && p.mandataire_email === String(user?.email || '').toLowerCase() ? p : null;
}

export function creerProprietaire({ nom = null, telephone = null, email = null, commerce = null, activite = null, ville = null, adresse = null, cible_id = null, prospection_id = null, statut = 'a_appeler', test = false }, user) {
  if (!nom && !commerce) return { ok: false, error: 'Il faut au moins un nom ou un commerce.' };
  // Un commerce déjà suivi ne se démarche pas deux fois — par personne. Une fiche de test ne prend rien à personne.
  if (cible_id) {
    const deja = Records.list('ProprietaireMandataire').find((p) => p.cible_id === cible_id && !['pas_vendeur'].includes(p.statut) && !estTest(p));
    if (deja) {
      const parMoi = deja.mandataire_email === String(user?.email || '').toLowerCase();
      return { ok: false, error: parMoi ? 'Ce commerce est déjà dans votre liste.' : 'Ce commerce est déjà suivi par un autre mandataire.' };
    }
    const cible = Records.get('Cible', cible_id);
    if (cible?.deal_id) return { ok: false, error: 'Ce commerce est déjà en discussion avec Klocka.' };
  }
  const p = Records.create('ProprietaireMandataire', {
    mandataire_email: String(user?.email || '').toLowerCase(),
    nom, telephone, email, commerce, activite, ville, adresse, cible_id, prospection_id,
    statut: STATUTS_PROPRIETAIRE.includes(statut) ? statut : 'a_appeler',
    tentatives: 0,
    cree_le: new Date().toISOString(),
    prochaine_action: statut === 'a_appeler' ? 'Premier appel' : null,
    prochaine_action_le: statut === 'a_appeler' ? new Date().toISOString() : null,
    historique: [{ le: new Date().toISOString(), type: 'creation', texte: 'Fiche créée' }],
    // Le marqueur de test, posé par l'équipe seulement.
    ...(test && voitTest(user) ? { test: true } : {}),
  });
  return { ok: true, proprietaire: p };
}

const nomCourt = (p) => p.commerce || p.nom || 'ce propriétaire';
export const titreProprietaire = (p) => [p.commerce || p.nom, p.ville].filter(Boolean).join(' · ');

function noterHistorique(p, entree) {
  return Records.update('ProprietaireMandataire', p.id, {
    historique: [...(p.historique || []), { le: new Date().toISOString(), ...entree }],
  });
}

/**
 * Retrouve la fiche dont parle une phrase (« le commerce à Mâcon »). Zéro ou
 * plusieurs candidats : on le dit, l'agent demande au lieu de deviner.
 */
export function retrouverProprietaire(qui, user, { ouverte = null } = {}) {
  // Mot à mot (« bar » n'est pas « barbier »), générique mis à part : « la
  // boulangerie rue Carnot » se joue sur boulangerie et carnot, pas sur rue.
  const GENERIQUES = new Set(['rue', 'avenue', 'boulevard', 'place', 'quai', 'chemin', 'allee', 'route', 'impasse', 'cours', 'les', 'des', 'commerce', 'local', 'murs', 'monsieur', 'madame', 'mme']);
  const mots = norm(qui).split(/[^a-z0-9]+/).filter((m) => m.length > 2 && !GENERIQUES.has(m));
  if (!mots.length) return { ambigu: false, candidats: [] };
  const motsDe = (p) => new Set(norm([p.nom, p.commerce, p.activite, p.ville, p.adresse].filter(Boolean).join(' ')).split(/[^a-z0-9]+/));
  const score = (p) => { const t = motsDe(p); return mots.filter((m) => t.has(m)).length; };
  const tous = mesProprietaires(user).map((p) => [p, score(p)]);
  const exacts = tous.filter(([, n]) => n === mots.length).map(([p]) => p);
  // La fiche ouverte à l'écran l'emporte quand elle fait partie des possibles (31 oct. 2026, Jules : « je suis sur la
  // fiche de l'Europe pourtant ») ; puis celle dont le commerce et la ville portent tous les mots : « Pharmacie de
  // l'Europe Lyon » n'est pas la Pharmacie des Girondins parce que son propriétaire s'appelle Malanso Europe.
  const parmi = (liste) => {
    if (ouverte?.id) { const o = liste.find((p) => p.id === ouverte.id); if (o) return [o]; }
    if (liste.length < 2) return liste;
    const parCommerce = liste.filter((p) => { const t = new Set(norm([p.commerce, p.ville].filter(Boolean).join(' ')).split(/[^a-z0-9]+/)); return mots.every((m) => t.has(m)); });
    return parCommerce.length === 1 ? parCommerce : liste;
  };
  if (exacts.length) { const c = parmi(exacts); return { ambigu: c.length > 1, candidats: c }; }
  // À un mot manquant près, le doute profite à la question : tout candidat
  // partiel est présenté comme ambigu, jamais choisi en silence.
  const partiels = tous.filter(([, n]) => n >= Math.max(1, mots.length - 1)).map(([p]) => p);
  const o = ouverte?.id && partiels.find((p) => p.id === ouverte.id);
  if (o) return { ambigu: false, candidats: [o] };
  return { ambigu: partiels.length > 0, candidats: partiels };
}

// ---------------------------------------------------------------------------
// La séquence de relance — proposée par la spécification, posée ici en
// attendant l'arbitrage de Jules : appel à J+2, mail ou courrier à J+5,
// dernier appel à J+10, puis « À recontacter » avec un rappel à J+30.
// ---------------------------------------------------------------------------

export const SEQUENCE_RELANCE = [
  { apres_jours: 2, canal: 'appel', mot: '2e appel' },
  { apres_jours: 5, canal: 'mail', mot: 'mail ou courrier' },
  { apres_jours: 10, canal: 'appel', mot: 'dernier appel' },
  { apres_jours: 30, canal: 'a_recontacter', mot: 'à recontacter' },
];

const ACCROCHES = {
  appel: (p) => `Bonjour, je me permets de revenir vers vous au sujet des murs de ${nomCourt(p)} : plusieurs de nos clients cherchent ce type de bien dans votre secteur.`,
  mail: (p) => `Bonjour, suite à mes appels restés sans réponse au sujet des murs de ${nomCourt(p)} : nous avons des acquéreurs qualifiés pour ce type d'emplacement. Un échange de dix minutes suffit pour vous dire ce que valent vos murs.`,
};

/** À 9 h de Paris, dans n jours ; un samedi ou un dimanche glisse au lundi. */
function echeanceOuvree(dans_jours) {
  const jourDe = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', weekday: 'short' }).format(d);
  const d = dansNJoursParis(dans_jours, 9);
  const jour = jourDe(d);
  if (jour === 'Sat') return dansNJoursParis(dans_jours + 2, 9);
  if (jour === 'Sun') return dansNJoursParis(dans_jours + 1, 9);
  return d;
}

function poserRelance(p, etape, user) {
  const echeance = echeanceOuvree(etape.apres_jours);
  return Records.create('Rappel', {
    // L'état de la fiche avant ce geste : l'Annuler du chat le restaure.
    retour: { tentatives: p.tentatives || 0, statut: p.statut, prochaine_action: p.prochaine_action || null, prochaine_action_le: p.prochaine_action_le || null },
    espace: 'mandataire',
    genre: 'relance',
    proprietaire_id: p.id,
    canal: etape.canal,
    nom: nomCourt(p),
    quoi: `${etape.mot === '2e appel' || etape.mot === 'dernier appel' ? 'Rappeler' : 'Relancer'} ${nomCourt(p)}${p.ville ? ` (${p.ville})` : ''} — ${etape.mot}`,
    note: ACCROCHES[etape.canal] ? ACCROCHES[etape.canal](p) : null,
    telephone: p.telephone || null,
    echeance: echeance.toISOString(),
    cree_le: new Date().toISOString(),
    cree_par: user?.email || null,
    fait_le: null,
  });
}

/** Les relances ouvertes d'une fiche s'effacent : la séquence n'en garde qu'une à la fois. */
function purgerRelances(p) {
  // Les mots qui désignent cette fiche : le commerce, le nom de famille.
  const VIDES = new Set(['rue', 'place', 'avenue', 'des', 'les', 'du', 'de', 'la', 'le', 'chez', 'sarl', 'sci', 'sas', 'monsieur', 'madame']);
  const mots = norm([p.commerce, String(p.nom || '').replace(/^(m|mme|mr|monsieur|madame)\.?\s+/i, '')].filter(Boolean).join(' '))
    .split(/[^a-z0-9]+/).filter((m) => m.length > 3 && !VIDES.has(m));
  const nomme = (r) => {
    if (r.proprietaire_id || r.genre === 'rdv' || r.espace !== 'mandataire' || r.cree_par !== p.mandataire_email) return false;
    const t = new Set(norm(`${r.quoi || ''} ${r.nom || ''}`).split(/[^a-z0-9]+/));
    return mots.some((m) => t.has(m));
  };
  const purges = Records.list('Rappel').filter((r) => !r.fait_le && (r.proprietaire_id === p.id || nomme(r)));
  for (const r of purges) Records.delete('Rappel', r.id);
  return purges;
}

/**
 * « Pas de réponse » : la tentative s'enregistre, la relance suivante se pose
 * selon la séquence. Après la dernière, le propriétaire passe « À recontacter »
 * avec un rappel lointain.
 */
export function noterSansReponse(id, user) {
  const p = proprietaireSien(id, user);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };
  if (['pas_vendeur', 'a_recontacter'].includes(p.statut)) {
    return { ok: false, error: `Cette fiche est « ${LIBELLES_STATUT[p.statut]} » : sa relance en place reste, rien n'est reposé. Demande s'il faut la repasser en suivi.` };
  }
  const tentatives = (p.tentatives || 0) + 1;
  const etape = SEQUENCE_RELANCE[Math.min(tentatives - 1, SEQUENCE_RELANCE.length - 1)];
  const fini = etape.canal === 'a_recontacter';
  purgerRelances(p);
  const rappel = poserRelance(p, fini ? { ...etape, mot: 'reprendre contact' } : etape, user);
  const maj = Records.update('ProprietaireMandataire', p.id, {
    tentatives,
    statut: fini ? 'a_recontacter' : p.statut === 'a_appeler' ? 'contacte' : p.statut,
    prochaine_action: rappel.quoi,
    prochaine_action_le: rappel.echeance,
    historique: [...(p.historique || []), { le: new Date().toISOString(), type: 'appel', texte: `Appel sans réponse (tentative ${tentatives})` }],
  });
  import('./mandataire-monday.js').then((m) => m.synchroniserEnFond(p.id)).catch(() => {});
  return {
    ok: true, cree: true, rappel_id: rappel.id, proprietaire: maj, tentatives,
    titre: rappel.quoi,
    pour: new Date(rappel.echeance).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
    passe_a_recontacter: fini,
  };
}

/** Un résultat d'appel : le statut change, l'historique s'en souvient. */
export function noterResultat(id, { statut, texte = null, rappel_dans_jours = null }, user) {
  const p = proprietaireSien(id, user);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };
  if (!STATUTS_PROPRIETAIRE.includes(statut)) return { ok: false, error: `Statut inconnu : ${statut}.` };
  purgerRelances(p);
  let rappel = null;
  if (rappel_dans_jours) {
    const echeance = echeanceOuvree(Math.max(1, Math.round(rappel_dans_jours)));
    rappel = Records.create('Rappel', {
      retour: { tentatives: p.tentatives || 0, statut: p.statut, prochaine_action: p.prochaine_action || null, prochaine_action_le: p.prochaine_action_le || null },
      espace: 'mandataire', genre: 'relance', proprietaire_id: p.id,
      nom: nomCourt(p), quoi: `Reprendre contact avec ${nomCourt(p)}${p.ville ? ` (${p.ville})` : ''}`,
      telephone: p.telephone || null, echeance: echeance.toISOString(),
      cree_le: new Date().toISOString(), cree_par: user?.email || null, fait_le: null,
    });
  }
  const maj = Records.update('ProprietaireMandataire', p.id, {
    statut,
    tentatives: 0,
    prochaine_action: rappel?.quoi || null,
    prochaine_action_le: rappel?.echeance || null,
    historique: [...(p.historique || []), { le: new Date().toISOString(), type: 'statut', texte: texte || `Statut : ${LIBELLES_STATUT[statut]}` }],
  });
  // Le rendez-vous fixé : Haka prépare le rendez-vous en fond (26 oct. 2026, la préparation, server/preparation-rdv.js).
  if (statut === 'rdv_pris' && p.statut !== 'rdv_pris') import('./preparation-rdv.js').then((m) => m.lancerPreparation(p.id, user)).catch(() => {});
  import('./mandataire-monday.js').then((m) => m.synchroniserEnFond(p.id)).catch(() => {});
  return { ok: true, proprietaire: maj, rappel_id: rappel?.id || null };
}

export function noterNote(id, texte, user) {
  const p = proprietaireSien(id, user);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };
  if (!String(texte || '').trim()) return { ok: false, error: 'Note vide.' };
  return { ok: true, proprietaire: noterHistorique(p, { type: 'note', texte: String(texte).trim() }) };
}

export function supprimerProprietaire(id, user) {
  const p = proprietaireSien(id, user);
  if (!p) return { ok: false, error: 'Fiche introuvable.' };
  const rappels = purgerRelances(p);
  // Gardée trente jours avec ses relances (1er nov. 2026, Jules : « on supprime un commerce, on retourne en arrière ») :
  // la flèche de retour des listes la remet telle quelle.
  const limite = Date.now() - 30 * 86400000;
  for (const x of Records.list(RETIREES)) if (Date.parse(x.le || 0) < limite) Records.delete(RETIREES, x.id);
  Records.create(RETIREES, { fiche_id: p.id, mandataire_email: p.mandataire_email, fiche: p, rappels, le: new Date().toISOString() });
  Records.delete('ProprietaireMandataire', p.id);
  return { ok: true };
}

const RETIREES = 'FicheRetiree';

/** Annule un retrait : la fiche revient avec son identifiant, son historique et ses relances. */
export function restaurerProprietaire(id, user) {
  const moi = String(user?.email || '').toLowerCase();
  const garde = Records.list(RETIREES).filter((x) => x.fiche_id === id && (x.mandataire_email === moi || user?.role === 'admin'))
    .sort((a, b) => String(b.le).localeCompare(String(a.le)))[0];
  if (!garde) return { ok: false, error: 'Cette fiche ne peut plus revenir.' };
  if (Records.get('ProprietaireMandataire', id)) { Records.delete(RETIREES, garde.id); return { ok: true }; }
  Records.create('ProprietaireMandataire', garde.fiche);
  for (const r of garde.rappels || []) if (!Records.get('Rappel', r.id)) Records.create('Rappel', r);
  Records.delete(RETIREES, garde.id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Prospections — chaque recherche lancée, reprise là où on l'a laissée.
// ---------------------------------------------------------------------------

export const mesProspections = (user) =>
  Records.list('ProspectionMandataire')
    .filter((p) => p.mandataire_email === String(user?.email || '').toLowerCase())
    .sort((a, b) => String(b.cree_le || '').localeCompare(String(a.cree_le || '')));

export function nomDeProspection(criteres) {
  const e = criteres.emplacement ? `n°${criteres.emplacement === 1.5 ? '1 bis' : criteres.emplacement}` : null;
  const activite = criteres.activite ? criteres.activite.charAt(0).toUpperCase() + criteres.activite.slice(1) : 'Commerces';
  return [activite, e, criteres.ville || null].filter(Boolean).join(' ');
}

export function enregistrerProspection({ criteres, mode = 'libre', demande_id = null, trouves = 0 }, user) {
  const nom = nomDeProspection(criteres || {});
  const miennes = mesProspections(user);
  const meme = miennes.find((p) => p.nom === nom);
  if (meme) return Records.update('ProspectionMandataire', meme.id, { criteres, trouves, relancee_le: new Date().toISOString() });
  const p = Records.create('ProspectionMandataire', {
    mandataire_email: String(user?.email || '').toLowerCase(),
    nom, criteres: criteres || {}, mode, demande_id,
    trouves, cree_le: new Date().toISOString(),
  });
  // Au-delà de trente, les plus vieilles partent : c'est un carnet, pas une archive.
  for (const vieille of miennes.slice(29)) Records.delete('ProspectionMandataire', vieille.id);
  return p;
}

/** L'avancement d'une prospection, compté depuis les fiches qui en sont nées. */
export function avancementProspection(prospection, proprietaires) {
  const lies = proprietaires.filter((p) => p.prospection_id === prospection.id);
  return {
    ajoutes: lies.length,
    a_appeler: lies.filter((p) => p.statut === 'a_appeler').length,
    // Un entonnoir : un RDV ou un mandat a aussi été contacté.
    contactes: lies.filter((p) => p.statut && p.statut !== 'a_appeler').length,
    rdv: lies.filter((p) => ['rdv_pris', 'mandat_signe'].includes(p.statut)).length,
    mandats: lies.filter((p) => p.statut === 'mandat_signe').length,
  };
}
