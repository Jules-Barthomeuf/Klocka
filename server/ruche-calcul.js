// La Ruche (13 déc. 2026, maquette de Jules : « la position et les couleurs portent l'information, plus le texte ; une partie
// action ») : le calcul pur, partagé par le serveur (server/plateau.js) et l'écran (l'exemple inventé de DashboardEquipe).
// Sans IA ni base : la chaleur d'un client, pourquoi il ressort et la prochaine action sont écrites par des règles.

/** « 46 min », « 1 h 05 » : une durée courte. */
export function dureeCourte(ms) {
  const m = Math.round((ms || 0) / 60000);
  if (m < 1) return ms > 0 ? '1 min' : '0 min';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}

/** Le jour d'une date, à Paris : « 2026-12-13 ». */
export const jourCle = (v) => new Date(v).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });

/** Les jours entre deux dates, à Paris (0 : le même jour). */
export const joursEntre = (avant, apres) => Math.round((Date.parse(jourCle(apres)) - Date.parse(jourCle(avant))) / 86400000);

// La chaleur d'un client (maquette du 13 déc. 2026, à revoir avec l'équipe) : ses minutes, 3 points par visite, 8 par question
// posée à l'IA. Chaud à 30, tiède à 12.
export const CHALEUR = { parVisite: 3, parQuestion: 8, chaud: 30, tiede: 12 };

/** Pure : la chaleur d'un client sur la semaine. */
export function chaleurDe({ temps_ms = 0, connexions = 0, questions = 0 } = {}) {
  const score = Math.round(temps_ms / 60000 + CHALEUR.parVisite * connexions + CHALEUR.parQuestion * questions);
  return { score, niveau: score >= CHALEUR.chaud ? 'chaud' : score >= CHALEUR.tiede ? 'tiède' : 'froid' };
}

// Les anneaux de la Ruche : la distance au centre dit le jour de la dernière visite.
export const ANNEAUX = [[0, 0], [1, 1], [2, 3], [4, 6], [7, Infinity]];

/** Pure : l'anneau d'une dernière visite (0 aujourd'hui, 1 hier, 2 il y a deux ou trois jours, 3 jusqu'à six, 4 plus tôt). */
export function anneauDe(derniere, maintenant = Date.now()) {
  const n = Math.max(0, joursEntre(derniere, maintenant));
  return ANNEAUX.findIndex(([a, b]) => n >= a && n <= b);
}

const JOURS_COURTS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
/** Pure : le nom de chaque anneau, « Aujourd'hui », « Hier », « Jeu. – ven. », « Plus tôt ». */
export function nomsDesAnneaux(maintenant = Date.now()) {
  const jour = (n) => JOURS_COURTS[new Date(Date.parse(jourCle(maintenant)) - n * 86400000 + 12 * 3600000).getUTCDay()];
  return ["Aujourd'hui", 'Hier', `${jour(3)} – ${jour(2).toLowerCase()}`, `${jour(6)} – ${jour(4).toLowerCase()}`, 'Plus tôt'];
}

const prenomDe = (nom) => String(nom || '').trim().split(/\s+/)[0] || '';

/**
 * Pure : pourquoi un client ressort, et quoi faire. `c` : { nom, connexions, temps_ms, questions, vus: [{ nom, genre, temps_ms }],
 * en_ce_moment, chaleur }. Rend { pourquoi, action, message } ; `message` est le texte proposé pour WhatsApp.
 */
export function aTraiter(c) {
  const projet = (c.vus || []).find((v) => v.genre === 'dossier');
  const outil = (c.vus || []).find((v) => v.genre !== 'dossier');
  const n = c.connexions || 0, q = c.questions || 0;
  const morceaux = [`${n} visite${n > 1 ? 's' : ''}, ${dureeCourte(c.temps_ms)} en tout`];
  if (projet) morceaux.push(`dont ${dureeCourte(projet.temps_ms)} sur « ${projet.nom} »`);
  else if (outil) morceaux.push(`surtout ${outil.nom}`);
  let pourquoi = morceaux.join(', ');
  if (q) pourquoi += ` ; ${q} question${q > 1 ? 's' : ''} posée${q > 1 ? 's' : ''} à l'IA`;
  if (c.en_ce_moment) pourquoi += ' ; sur la plateforme en ce moment';
  const chaud = c.chaleur?.niveau === 'chaud';
  let action;
  if (q && projet) action = `L'appeler pour reprendre ses questions sur « ${projet.nom} »`;
  else if (q) action = "L'appeler pour reprendre ses questions";
  else if (projet) action = chaud ? `L'appeler sur « ${projet.nom} »` : `Lui écrire un mot sur « ${projet.nom} »`;
  else if (outil) action = chaud ? `L'appeler sur ${outil.nom}` : 'Lui écrire pour prendre de ses nouvelles';
  else action = 'Lui écrire pour prendre de ses nouvelles';
  const p = prenomDe(c.nom);
  const message = projet
    ? `Bonjour ${p}, j'ai vu que vous regardiez « ${projet.nom} » sur Klocka. Voulez-vous qu'on en parle quelques minutes ?`
    : `Bonjour ${p}, j'espère que vous allez bien. Avez-vous trouvé ce que vous cherchiez sur Klocka ? Je suis disponible si vous voulez qu'on en parle.`;
  return { pourquoi, action, message };
}
