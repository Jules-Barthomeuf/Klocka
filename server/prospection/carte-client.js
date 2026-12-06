// La carte d'un client des recherches de la Prospection (4 déc. 2026, Jules : « on clique sur la petite carte de France,
// on voit la carte au-dessus, là où il vit si on le sait, et un cercle là où il cherche ; s'il cherche dans toute la
// France, le cercle est partout »). Le domicile vient de `lieu_vie` (ou `ville`) de la demande ; les zones, de ses zones
// écrites. Les villes passent par le géocodeur de la plateforme (deal/geocodage.js, API Adresse), une fois : la réponse
// est gardée en mémoire. Une zone qui n'est pas une commune (« Est de la France ») ne se place pas.

import { Records } from '../db.js';

const PARTOUT = /(toute la france|france entiere|partout|toutes? regions?|peu importe|indifferent)/;
const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-']/g, ' ').replace(/\s+/g, ' ').trim();
const gardes = new Map();

async function placer(nom, geocoder) {
  const cle = norm(nom);
  if (!cle) return null;
  if (gardes.has(cle)) return gardes.get(cle);
  const g = await geocoder({ commune: String(nom).trim() });
  const r = g ? { nom: String(nom).trim(), lat: g.lat, lon: g.lon } : null;
  gardes.set(cle, r);
  return r;
}

/** Pure : la demande dit-elle « partout » (aucune zone, ou « toute la France ») ? */
export function cherchePartout(d) {
  const zones = [...(d?.zones || []), d?.zone_libre].filter(Boolean);
  return !zones.length || zones.some((z) => PARTOUT.test(norm(z)));
}

/** Le domicile et les zones d'un client, placés. `geocoder` remplace le géocodeur dans les tests. */
export async function carteDuClient(demandeId, { geocoder = null } = {}) {
  const d = Records.get('DemandeClient', demandeId);
  if (!d) return { ok: false, error: 'Recherche introuvable.' };
  const geo = geocoder || (await import('../deal/geocodage.js')).geocoder;
  const partout = cherchePartout(d);
  const lieu = d.lieu_vie || d.ville || null;
  const domicile = lieu ? await placer(lieu, geo) : null;
  const zones = [];
  if (!partout) {
    for (const z of [...(d.zones || []), d.zone_libre].filter(Boolean).slice(0, 4)) {
      const p = await placer(z, geo);
      if (p) zones.push(p);
    }
  }
  return { ok: true, lieu_vie: lieu, domicile, partout, zones };
}
