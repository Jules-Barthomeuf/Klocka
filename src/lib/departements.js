// Les départements, leur nom et le point de leur préfecture : de quoi ranger des biens par lieu sans appel extérieur
// (le Cerveau, 19 déc. 2026 : « les projets liés entre eux en fonction de leur emplacement »). Coordonnées approchées.

const L = `01|Ain|46.21|5.23;02|Aisne|49.56|3.62;03|Allier|46.57|3.33;04|Alpes-de-Haute-Provence|44.09|6.24;05|Hautes-Alpes|44.56|6.08;06|Alpes-Maritimes|43.70|7.27;07|Ardèche|44.74|4.60;08|Ardennes|49.77|4.72;09|Ariège|42.97|1.61;10|Aube|48.30|4.08;11|Aude|43.21|2.35;12|Aveyron|44.35|2.57;13|Bouches-du-Rhône|43.30|5.37;14|Calvados|49.18|-0.37;15|Cantal|44.93|2.44;16|Charente|45.65|0.16;17|Charente-Maritime|46.16|-1.15;18|Cher|47.08|2.40;19|Corrèze|45.27|1.77;21|Côte-d'Or|47.32|5.04;22|Côtes-d'Armor|48.51|-2.76;23|Creuse|46.17|1.87;24|Dordogne|45.18|0.72;25|Doubs|47.24|6.02;26|Drôme|44.93|4.89;27|Eure|49.02|1.15;28|Eure-et-Loir|48.45|1.49;29|Finistère|48.20|-4.30;2A|Corse-du-Sud|41.93|8.74;2B|Haute-Corse|42.70|9.45;30|Gard|43.84|4.36;31|Haute-Garonne|43.60|1.44;32|Gers|43.65|0.59;33|Gironde|44.84|-0.58;34|Hérault|43.61|3.88;35|Ille-et-Vilaine|48.11|-1.68;36|Indre|46.81|1.69;37|Indre-et-Loire|47.39|0.69;38|Isère|45.19|5.72;39|Jura|46.67|5.55;40|Landes|43.89|-0.50;41|Loir-et-Cher|47.59|1.33;42|Loire|45.44|4.39;43|Haute-Loire|45.04|3.88;44|Loire-Atlantique|47.22|-1.55;45|Loiret|47.90|1.91;46|Lot|44.45|1.44;47|Lot-et-Garonne|44.20|0.62;48|Lozère|44.52|3.50;49|Maine-et-Loire|47.47|-0.55;50|Manche|49.12|-1.09;51|Marne|49.10|4.20;52|Haute-Marne|48.11|5.14;53|Mayenne|48.07|-0.77;54|Meurthe-et-Moselle|48.69|6.18;55|Meuse|48.77|5.16;56|Morbihan|47.66|-2.76;57|Moselle|49.12|6.18;58|Nièvre|46.99|3.16;59|Nord|50.63|3.06;60|Oise|49.43|2.08;61|Orne|48.43|0.09;62|Pas-de-Calais|50.29|2.78;63|Puy-de-Dôme|45.78|3.08;64|Pyrénées-Atlantiques|43.30|-0.37;65|Hautes-Pyrénées|43.23|0.08;66|Pyrénées-Orientales|42.70|2.90;67|Bas-Rhin|48.57|7.75;68|Haut-Rhin|48.08|7.36;69|Rhône|45.76|4.84;70|Haute-Saône|47.62|6.15;71|Saône-et-Loire|46.31|4.83;72|Sarthe|48.00|0.20;73|Savoie|45.56|5.92;74|Haute-Savoie|45.90|6.13;75|Paris|48.86|2.35;76|Seine-Maritime|49.44|1.10;77|Seine-et-Marne|48.54|2.66;78|Yvelines|48.80|2.13;79|Deux-Sèvres|46.32|-0.46;80|Somme|49.89|2.30;81|Tarn|43.93|2.15;82|Tarn-et-Garonne|44.02|1.35;83|Var|43.12|5.93;84|Vaucluse|43.95|4.81;85|Vendée|46.67|-1.43;86|Vienne|46.58|0.34;87|Haute-Vienne|45.83|1.26;88|Vosges|48.17|6.45;89|Yonne|47.80|3.57;90|Territoire de Belfort|47.64|6.86;91|Essonne|48.63|2.44;92|Hauts-de-Seine|48.89|2.21;93|Seine-Saint-Denis|48.91|2.44;94|Val-de-Marne|48.79|2.46;95|Val-d'Oise|49.04|2.08;971|Guadeloupe|16.24|-61.53;972|Martinique|14.62|-61.06;973|Guyane|4.94|-52.33;974|La Réunion|-20.88|55.45;976|Mayotte|-12.78|45.23`;

export const DEPARTEMENTS = new Map(L.split(";").map((x) => { const [code, nom, lat, lon] = x.split("|"); return [code, { code, nom, lat: Number(lat), lon: Number(lon) }]; }));

/** Le département d'un code postal (« 13008 » → « 13 », « 20090 » → « 2A », « 97400 » → « 974 »), ou null. */
export function departementDuCode(cp) {
  const c = String(cp || "").match(/\b(\d{5})\b/)?.[1];
  if (!c) return null;
  if (c.startsWith("97")) return DEPARTEMENTS.has(c.slice(0, 3)) ? c.slice(0, 3) : null;
  if (c.startsWith("20")) return Number(c) < 20200 ? "2A" : "2B";
  return DEPARTEMENTS.has(c.slice(0, 2)) ? c.slice(0, 2) : null;
}

/** La distance en km entre deux départements (de préfecture à préfecture). */
export function distanceKm(a, b) {
  const x = DEPARTEMENTS.get(a), y = DEPARTEMENTS.get(b);
  if (!x || !y) return Infinity;
  const r = Math.PI / 180;
  const dLat = (y.lat - x.lat) * r, dLon = (y.lon - x.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(x.lat * r) * Math.cos(y.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** L'angle d'un département vu du centre de la France, le nord en haut (pour un cercle qui ressemble à la carte). */
export function angleDepuisLeCentre(code) {
  const d = DEPARTEMENTS.get(code);
  if (!d) return null;
  return Math.atan2(-(d.lat - 46.6), (d.lon - 2.4) * Math.cos((46.6 * Math.PI) / 180));
}

// Les régions : leur nom court et leurs départements.
const R = `ARA|Auvergne-Rhône-Alpes|01 03 07 15 26 38 42 43 63 69 73 74;BFC|Bourgogne-Franche-Comté|21 25 39 58 70 71 89 90;BRE|Bretagne|22 29 35 56;CVL|Centre-Val de Loire|18 28 36 37 41 45;COR|Corse|2A 2B;GES|Grand Est|08 10 51 52 54 55 57 67 68 88;HDF|Hauts-de-France|02 59 60 62 80;IDF|Île-de-France|75 77 78 91 92 93 94 95;NOR|Normandie|14 27 50 61 76;NAQ|Nouvelle-Aquitaine|16 17 19 23 24 33 40 47 64 79 86 87;OCC|Occitanie|09 11 12 30 31 32 34 46 48 65 66 81 82;PDL|Pays de la Loire|44 49 53 72 85;PAC|Provence-Alpes-Côte d'Azur|04 05 06 13 83 84;OM|Outre-mer|971 972 973 974 976`;

export const REGIONS = new Map(R.split(";").map((x) => {
  const [code, nom, deps] = x.split("|");
  const l = deps.split(" ");
  const pts = l.map((d) => DEPARTEMENTS.get(d)).filter(Boolean);
  return [code, { code, nom, departements: l, lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lon: pts.reduce((s, p) => s + p.lon, 0) / pts.length }];
}));
const regionDuDep = new Map([...REGIONS.values()].flatMap((r) => r.departements.map((d) => [d, r.code])));

/** La région d'un département (« 13 » → « PAC »), ou null. */
export const regionDe = (dep) => regionDuDep.get(dep) || null;

/** L'angle d'une région vu du centre de la France, le nord en haut. */
export function angleRegion(code) {
  const r = REGIONS.get(code);
  if (!r) return null;
  return Math.atan2(-(r.lat - 46.6), (r.lon - 2.4) * Math.cos((46.6 * Math.PI) / 180));
}
