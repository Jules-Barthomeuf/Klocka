// Se former, l'espace de formation des clients (5 déc. 2026, Jules : « une partie de formation en immobilier commercial,
// pas vraiment des jeux, des trucs qui les forment ; on commence par le jeu du loyer, avec un classement à la fin ; un
// client ne doit pas savoir le nom d'un autre client ; à la fin de chaque manche, un retour : rue moins passante, pourquoi
// c'est plus cher ou moins cher »).
//
// Les manches sont celles de La rue (server/jeux-immo.js). Ce fichier y ajoute :
// - le pseudo du classement : choisi par le client, proposé par défaut, unique ; l'équipe y figure sous « Équipe Klocka » ;
// - l'explication d'une manche : seulement des faits déjà en base (l'Emplacement lu de l'adresse, les autres rues de la
//   même ville, l'annonce elle-même), chacun suivi de la leçon générale qu'il illustre. Aucun appel au modèle.

import { Records } from './db.js';
import { norm } from './prospection/regles.js';

// --- Le pseudo -----------------------------------------------------------------------------------------------------

const MOTS = ['Arpenteur', 'Bailleur', 'Investisseur', 'Négociateur', 'Stratège', 'Prospecteur', 'Bâtisseur', 'Rentier'];

/** Pure : un pseudo proposé, un mot du métier et un nombre (« Arpenteur 27 »). */
export function pseudoPropose(alea = Math.random) {
  return `${MOTS[Math.floor(alea() * MOTS.length)]} ${10 + Math.floor(alea() * 90)}`;
}

/** Pure : un pseudo lisible, ou l'erreur à dire. Lettres, chiffres, espaces, tiret, apostrophe ; 3 à 24 caractères. */
export function pseudoValide(brut) {
  const p = String(brut || '').replace(/\s+/g, ' ').trim();
  if (p.length < 3) return { ok: false, error: 'Trois caractères au moins.' };
  if (p.length > 24) return { ok: false, error: 'Vingt-quatre caractères au plus.' };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '’-]*$/u.test(p)) return { ok: false, error: 'Des lettres et des chiffres seulement.' };
  if (/klocka|[ée]quipe/i.test(p)) return { ok: false, error: 'Ce pseudo est réservé.' };
  return { ok: true, pseudo: p };
}

/** Le pseudo d'un compte : le sien, ou un pseudo libre proposé et gardé dès la première lecture. */
export function pseudoDe(user) {
  if (!user) return null;
  if (user.pseudo_formation) return user.pseudo_formation;
  const pris = new Set(Records.list('User').map((u) => norm(u.pseudo_formation || '')).filter(Boolean));
  let p = pseudoPropose();
  for (let k = 0; k < 20 && pris.has(norm(p)); k += 1) p = pseudoPropose();
  Records.update('User', user.id, { pseudo_formation: p });
  return p;
}

/** Change le pseudo d'un compte, s'il est valide et libre. */
export function changerPseudo(user, brut) {
  const v = pseudoValide(brut);
  if (!v.ok) return v;
  const pris = Records.list('User').some((u) => u.id !== user.id && norm(u.pseudo_formation || '') === norm(v.pseudo));
  if (pris) return { ok: false, error: 'Ce pseudo est déjà pris.' };
  Records.update('User', user.id, { pseudo_formation: v.pseudo });
  return { ok: true, pseudo: v.pseudo };
}

// --- Le classement -------------------------------------------------------------------------------------------------

/**
 * Pure : les lignes du classement vu d'un client. Une ligne par partie terminée (on peut y être plusieurs fois). Un
 * client n'y lit que des pseudos ; l'équipe s'y lit « Équipe Klocka », sans prénom. `pseudos` : email → pseudo.
 */
export function lignesAnonymes(scores, { moi, pseudos = new Map() } = {}) {
  const email = String(moi || '').toLowerCase();
  return scores.map((s) => {
    const equipe = s.equipe !== false;
    return {
      id: s.id, rang: s.rang, points: s.points, sur: s.sur, le: s.le,
      moi: s.par === email,
      equipe,
      nom: s.par === email ? 'Vous' : equipe ? 'Équipe Klocka' : (pseudos.get(s.par) || 'Investisseur'),
    };
  });
}

// --- L'explication d'une manche ------------------------------------------------------------------------------------

// Ce que chaque signal de l'Emplacement apprend : une règle générale du commerce, jamais un chiffre inventé.
const LECONS = {
  commerces: 'Plus une rue compte de commerces, plus elle attire de passants : les enseignes paient pour y être.',
  vacance: 'Des locaux vides disent une rue qui perd ses clients : les loyers y baissent.',
  enseignes: 'Les enseignes nationales choisissent les meilleurs emplacements ; leur présence tire les loyers vers le haut.',
  avis: 'Les avis Google des commerces voisins mesurent la fréquentation réelle de la rue.',
  transports: 'Un métro, un tram ou une gare à deux pas amènent des passants devant la vitrine.',
};
const ORDRE = ['commerces', 'enseignes', 'vacance', 'avis', 'transports'];

const mediane = (t) => {
  const s = t.slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const nf = (x) => new Intl.NumberFormat('fr-FR').format(Math.round(x));

/**
 * Pure : où se place une valeur parmi celles de la même ville. Rien sous trois autres points de comparaison : une
 * médiane de deux ne dit rien.
 */
export function faceALaVille(valeur, autres, { ville, unite, quoi, quels = 'autres relevés' }) {
  const m = mediane(autres.filter((x) => x > 0));
  if (!(valeur > 0) || !m || autres.length < 3) return null;
  const ecart = Math.round(((valeur - m) / m) * 100);
  const ou = Math.abs(ecart) < 10 ? 'au niveau' : ecart > 0 ? `${ecart} % au-dessus` : `${-ecart} % en dessous`;
  return {
    sens: Math.abs(ecart) < 10 ? 'egal' : ecart > 0 ? 'plus' : 'moins',
    texte: `${quoi} ${ou} de la médiane des ${nf(autres.length)} ${quels} à ${ville} (${nf(m)} ${unite}).`,
  };
}

/**
 * Pure : le sens d'un signal de l'Emplacement : « plus » tire le loyer vers le haut. Sa valeur va de 0 à 1 et vaut
 * toujours mieux haute (pour les locaux vides aussi : peu de vides, valeur haute).
 */
const sensDe = (v) => (!(v >= 0) ? 'egal' : v >= 0.6 ? 'plus' : v <= 0.4 ? 'moins' : 'egal');

/**
 * Pure : l'explication d'une manche de loyer. `analyse` : la lecture de l'Emplacement de l'adresse (AnalyseRue), s'il y
 * en a une ; `rues` : toutes les rues jouables (pour la comparaison dans la ville).
 */
export function explicationLoyer(m, { analyse = null, rues = [] } = {}) {
  const lignes = [];
  const ville = faceALaVille(m.loyer?.milieu, rues.filter((r) => norm(r.ville) === norm(m.ville) && norm(r.adresse) !== norm(m.adresse)).map((r) => r.loyer.milieu),
    { ville: m.ville, unite: '€ / m² / an', quoi: 'Cette rue se loue', quels: 'autres rues relevées' });
  const signaux = analyse?.resultat?.passage?.signaux || [];
  for (const cle of ORDRE) {
    const s = signaux.find((x) => x.cle === cle);
    if (!s?.texte) continue;
    lignes.push({ cle, nom: s.nom, fait: capitale(s.texte), lecon: LECONS[cle], sens: sensDe(s.valeur) });
  }
  return { ville, lignes: lignes.slice(0, 4) };
}

/** Pure : l'explication d'une manche de prix des murs (l'annonce elle-même et les autres annonces de la ville). */
export function explicationPrix(m, { annonces = [] } = {}) {
  const lignes = [];
  const ville = faceALaVille(m.prix_m2, annonces.filter((a) => norm(a.ville) === norm(m.ville) && a.id !== m.id).map((a) => a.prix_m2),
    { ville: m.ville, unite: '€ / m²', quoi: 'Ce local est affiché', quels: 'autres annonces de murs' });
  if (m.loue && m.loyer > 0 && m.prix > 0) {
    const r = Math.round((m.loyer / m.prix) * 1000) / 10;
    lignes.push({ cle: 'loue', nom: 'Vendu loué', fait: `Loué ${nf(m.loyer)} € par an : à ce prix, il rapporte ${String(r).replace('.', ',')} % brut.`,
      lecon: 'Des murs loués se paient sur leur loyer : prix = loyer ÷ rendement attendu. Un bon locataire fait monter le prix.', sens: 'egal' });
  } else if (m.loue === false) {
    lignes.push({ cle: 'libre', nom: 'Vendu libre', fait: 'Le local est vendu sans locataire.',
      lecon: 'Des murs libres se paient sur ce qu\'on pourra en faire : l\'acheteur porte le risque de trouver un locataire.', sens: 'egal' });
  }
  if (m.surface > 0) {
    const petit = m.surface < 60; const grand = m.surface > 250;
    lignes.push({ cle: 'surface', nom: 'Surface', fait: `${nf(m.surface)} m².`,
      lecon: petit ? 'Les petites surfaces se vendent plus cher au m² : plus d\'acheteurs peuvent se les offrir.'
        : grand ? 'Les grandes surfaces se vendent moins cher au m² : peu d\'acheteurs, et un loyer au m² plus bas.'
          : 'Au m², le prix baisse quand la surface monte : à retenir pour comparer deux locaux.',
      sens: petit ? 'plus' : grand ? 'moins' : 'egal' });
  }
  return { ville, lignes };
}

const capitale = (t) => { const s = String(t || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : s; };

// --- La partie d'un client -----------------------------------------------------------------------------------------

/** Les manches de La rue pour un client, chacune avec son explication. Rien qui renvoie vers une source ou une annonce. */
export async function partieRue(n = 6) {
  const J = await import('./jeux-immo.js');
  const rues = J.ruesJouables();
  const annonces = await J.annoncesPrixM2();
  const analyses = new Map();
  // Une lecture se retrouve par l'adresse reconnue (BAN) ou par l'adresse écrite, celle de la manche.
  for (const a of Records.list('AnalyseRue')) {
    for (const k of new Set([norm(a.adresse), norm(a.resultat?.adresse?.ecrite)].filter(Boolean))) {
      if (!analyses.has(k) || String(a.le) > String(analyses.get(k).le)) analyses.set(k, a);
    }
  }
  return J.manchesAlternees(rues, annonces, n).map((m) => {
    if (m.type === 'prix') {
      const { id: _id, publie_le: _p, retire_le: _r, ...reste } = m;
      return { ...reste, explication: explicationPrix(m, { annonces }) };
    }
    const { lu_le: _l, ...reste } = m;
    return { ...reste, explication: explicationLoyer(m, { analyse: analyses.get(norm(m.adresse)), rues }) };
  });
}

// --- Le rendement ----------------------------------------------------------------------------------------------------
// Une vraie annonce de murs loués (export des murs en vente) : on connaît le loyer, on estime le rendement ; le prix
// demandé donne la réponse. L'explication : le rendement face aux autres annonces de la ville, le loyer au m².

const virgule = (x) => String(Math.round(x * 10) / 10).replace('.', ',');

/** Pure : l'explication d'une manche de rendement. */
export function explicationRendement(m, { annonces = [] } = {}) {
  const memes = annonces.filter((a) => norm(a.ville) === norm(m.ville) && a.id !== m.id);
  const med = mediane(memes.map((a) => a.rendement));
  let ville = null;
  if (memes.length >= 3 && med) {
    const ecart = Math.round((m.rendement - med) * 10) / 10;
    ville = {
      sens: Math.abs(ecart) < 0.5 ? 'egal' : ecart > 0 ? 'plus' : 'moins',
      texte: Math.abs(ecart) < 0.5
        ? `Un rendement au niveau de la médiane des ${nf(memes.length)} autres annonces de murs loués à ${m.ville} (${virgule(med)} %).`
        : `Un rendement ${virgule(Math.abs(ecart))} point${Math.abs(ecart) >= 2 ? 's' : ''} ${ecart > 0 ? 'au-dessus' : 'en dessous'} de la médiane des ${nf(memes.length)} autres annonces de murs loués à ${m.ville} (${virgule(med)} %).`,
    };
  }
  const lignes = [{
    cle: 'risque', nom: 'Rendement et risque', sens: m.rendement >= 8 ? 'plus' : m.rendement <= 5.5 ? 'moins' : 'egal',
    fait: m.rendement >= 8 ? `${virgule(m.rendement)} % : un rendement élevé.` : m.rendement <= 5.5 ? `${virgule(m.rendement)} % : un rendement bas.` : `${virgule(m.rendement)} % : un rendement dans la moyenne.`,
    lecon: 'Plus l\'emplacement et le locataire sont sûrs, plus les acheteurs acceptent un rendement bas, donc un prix haut. Un rendement élevé paie un risque : rue moins sûre, bail court, locataire fragile.',
  }];
  const loyersM2 = memes.map((a) => a.loyer_m2).filter((x) => x > 0);
  const medM2 = mediane(loyersM2);
  if (m.loyer_m2 > 0 && medM2 && loyersM2.length >= 3) {
    const e = Math.round(((m.loyer_m2 - medM2) / medM2) * 100);
    if (Math.abs(e) >= 20) {
      lignes.push({
        cle: 'loyer_m2', nom: 'Loyer au m²', sens: e > 0 ? 'plus' : 'moins',
        fait: `Loyer de ${nf(m.loyer_m2)} € / m² / an, ${Math.abs(e)} % ${e > 0 ? 'au-dessus' : 'en dessous'} des autres annonces de la ville.`,
        lecon: e > 0 ? 'Un loyer au-dessus du marché fait peur aux acheteurs : il risque de baisser au renouvellement. Ils demandent alors un rendement plus haut.'
          : 'Un loyer sous le marché rassure : il a de la marge pour monter. Les acheteurs acceptent un rendement plus bas.',
      });
    }
  }
  return { ville, lignes };
}

/** Les manches du rendement, chacune avec son explication ; sans lien vers l'annonce. */
export async function partieRendement(n = 6) {
  const J = await import('./jeux-immo.js');
  const annonces = await J.annoncesRendement();
  const tirage = annonces.map((a) => [Math.random(), a]).sort((x, y) => x[0] - y[0]).slice(0, n).map((x) => x[1]);
  return tirage.map((m) => {
    const { url: _u, id: _i, publie_le: _p, retire_le: _r, ...reste } = m;
    return { type: 'rendement', ...reste, explication: explicationRendement(m, { annonces }) };
  });
}

// --- Deux actifs et le bail piégé ------------------------------------------------------------------------------------

const melanger = (t, alea = Math.random) => { const r = t.slice(); for (let i = r.length - 1; i > 0; i -= 1) { const j = Math.floor(alea() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const avecRendement = (x) => ({ ...x, rendement: Math.round((x.loyer / x.prix) * 1000) / 10 });

/** Pure : des duels tirés des paires inventées (server/formation-contenus.js), chacun avec son rendement calculé. */
export function duels(paires, n = 6, alea = Math.random) {
  return melanger(paires, alea).slice(0, n).map((p) => ({ ...p, a: avecRendement(p.a), b: avecRendement(p.b) }));
}

/** Pure : des baux à lire, leurs clauses mélangées, le piège parmi elles. */
export function bauxAJouer(baux, n = 6, alea = Math.random) {
  return melanger(baux, alea).slice(0, n).map((b) => ({
    id: b.id, titre: b.titre, lecon: b.lecon,
    clauses: melanger([{ ...b.piege, piege: true }, ...b.courantes.map((c) => ({ ...c, piege: false }))], alea),
  }));
}

// --- La progression --------------------------------------------------------------------------------------------------

/** Pure : par exercice, les parties d'une personne, son meilleur score, sa moyenne et son rang (meilleure partie). */
export function progression(scores, email, jeux) {
  const moi = String(email || '').toLowerCase();
  const out = {};
  for (const jeu of jeux) {
    const tout = scores.filter((s) => s.jeu === jeu);
    const miens = tout.filter((s) => s.par === moi);
    const meilleur = miens.length ? Math.max(...miens.map((s) => s.points)) : null;
    out[jeu] = {
      parties: miens.length,
      meilleur,
      moyenne: miens.length ? Math.round(miens.reduce((x, s) => x + s.points, 0) / miens.length) : null,
      sur: miens[0]?.sur || null,
      rang: meilleur == null ? null : 1 + tout.filter((s) => s.points > meilleur).length,
      derniere: miens.map((s) => s.le).sort().pop() || null,
    };
  }
  return out;
}
