// La vie du local (30 déc. 2026, Jules : « fais la 1 au maximum », après « si le locataire part demain, qu'est-ce qu'il
// me reste ? ») : tout ce qui s'est passé à l'adresse du bien, pour l'onglet Bien du projet.
//
// Deux sources publiques et gratuites, sans IA :
// - le BODACC (annonces commerciales, depuis 2008) : les commerces créés, vendus, en procédure ou radiés à ce numéro de
//   cette rue. L'acheteur d'un fonds est dans `listepersonnes`, son vendeur dans `listeprecedentproprietaire`, chacun
//   avec son SIREN : c'est par le SIREN qu'une annonce sans établissement (une liquidation, une radiation) se rattache
//   à un commerce de l'adresse ;
// - DVF (cinq ans) : les ventes de la parcelle qui portent un local commercial, donc les murs.
//
// Ce qu'on n'en tire pas : le BODACC dit qu'un commerce a ouvert, a été vendu ou a fermé, jamais si le local est resté
// vide. La phrase ne parle donc jamais de vacance. Une adresse d'immeuble mêle la boutique du rez-de-chaussée et les
// sociétés domiciliées dans les étages : on écarte celles dont l'activité est un bureau (conseil, holding, logiciel…),
// et on le dit (`ecartees`).

import { Records } from './db.js';
import { cleRue } from './bodacc.js';
import { ErreurSource } from './marche/erreurs.js';

const ENTITE = 'VieDuLocal';
const GARDE_JOURS = 30;
const API = 'https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records';
const PAGE = 100;
const PAGES_MAX = 10;
const FAMILLES = ['creation', 'immatriculation', 'vente', 'collective', 'radiation'];
const TYPE_COMMERCIAL = 'Local industriel. commercial ou assimilé';

// Ce qui se tient derrière une vitrine. « vente » seul ne suffit pas : « vente de logiciels » est un bureau.
const COMMERCE = /(commerce|magasin|boutique|restaura|brasserie|\bbars?\b|caf[ée]|traiteur|boulang|p[âa]tiss|boucher|charcut|fromag|[ée]picer|alimentation|primeur|supérette|superette|optique|lunett|opticien|coiff|esth[ée]ti|beaut[ée]|onglerie|pharmac|parfum|fleur|pressing|laverie|cordonn|bijou|horlog|pr[êe]t[- ][àa][- ]porter|v[êe]tement|chaussure|maroquin|tabac|presse|librair|papeter|pizz|sandwich|snack|kebab|sushi|cr[êe]pe|glacier|caviste|\bvins?\b|spiritueux|jouet|t[ée]l[ée]phon|auto[- ][ée]cole|salon|\bspa\b|institut|tatou|fitness|salle de sport|agence immobili|agence de voyage|banque|location de v[ée]hicule|d[ée]coration|ameublement|meuble|quincaill|bricolage|droguer|animalerie|photograph|cadeau|bazar|fripe|retouche|serrur|cycle|v[ée]lo|clinique v[ée]t|v[ée]t[ée]rinaire|dentaire|audition|audioprothés|cr[èe]che|[ée]picerie fine|chocolat|confiser|torr[ée]f|th[ée]|bio\b)/i;
// Ce qui se tient dans un bureau d'étage ou une domiciliation.
const BUREAU = /(conseil|holding|acquisition|d[ée]tention|prise de participation|gestion de (patrimoine|participations|portefeuille|soci[ée]t[ée]s)|logiciel|informatique|programmation|ing[ée]nierie|[ée]tudes?\b|formation|travail temporaire|mise [àa] disposition de personnel|terrains? bois|groupement forestier|marchand de biens|si[èe]ge social|domiciliation|activit[ée]s? des si[èe]ges|recrutement|communication|marketing|publicit|audit|expertise comptable|avocat|architecte|production audiovisuelle|[ée]dition|investissement|financ|courtage)/i;

// Ce qui ne se tient pas derrière une vitrine, même quand le mot « commerce » ou « vente » y est : les micro-entreprises
// domiciliées à l'adresse (livreurs, coursiers, vente en ligne, artisans qui vont chez le client). L'emporte toujours.
const HORS_BOUTIQUE = /(en ligne|internet|e-commerce|[àa] domicile|livr(eur|aison)|coursier|\bvtc\b|chauffeur|taxi|ambulant|non s[ée]dentaire|sur les march[ée]s|foires|d[ée]m[ée]nag|nettoyage|b[âa]timent|ma[çc]onn|plomb|[ée]lectricit|peinture|second oeuvre|second œuvre|services? [àa] la personne|aide [àa] domicile|transport)/i;

const lireJson = (v) => {
  if (!v) return null;
  try { return typeof v === 'string' ? JSON.parse(v) : v; } catch { return null; }
};
const premier = (x) => (Array.isArray(x) ? x[0] : x) || null;
const sirenPropre = (s) => String(s || '').replace(/\s/g, '').slice(0, 9);
const numeroDe = (n) => String(n || '').match(/\d+/)?.[0] || '';

/** Pure : l'activité d'un établissement se tient-elle derrière une vitrine (« commerce »), dans un bureau, ou on ne sait pas ? */
export function classerActivite(texte) {
  const t = String(texte || '');
  if (!t.trim()) return null;
  if (HORS_BOUTIQUE.test(t)) return 'bureau';
  const commerce = COMMERCE.test(t);
  const bureau = BUREAU.test(t);
  if (commerce && !bureau) return 'commerce';
  if (bureau && !commerce) return 'bureau';
  // Les deux : « vente de lunettes et conseil » reste une boutique ; « conseil en commerce » un bureau. Le premier mot
  // trouvé l'emporte.
  if (commerce && bureau) return t.search(COMMERCE) < t.search(BUREAU) ? 'commerce' : 'bureau';
  return null;
}

/** Pure : une annonce BODACC lue en un événement, avec son adresse, ses parties et son activité. */
export function lireAnnonce(a) {
  const etab = premier(lireJson(a.listeetablissements)?.etablissement);
  const pers = premier(lireJson(a.listepersonnes)?.personne);
  const precedent = premier(lireJson(a.listeprecedentproprietaire)?.personne) || premier(lireJson(a.listeprecedentexploitant)?.personne);
  const jugement = lireJson(a.jugement);
  const adresse = etab?.adresse || pers?.adresseSiegeSocial || null;
  const nom = (p) => p?.denomination || [p?.prenom, p?.nom].filter(Boolean).join(' ') || p?.nomCommercial || null;
  const origine = String(etab?.origineFonds || '');
  const prix = origine.match(/prix stipul[ée]\s+de\s+([\d\s.,]+)\s*euros/i);
  return {
    id: a.id || null,
    date: a.dateparution || null,
    famille: a.familleavis || null,
    numero: numeroDe(adresse?.numeroVoie),
    voie: [adresse?.typeVoie, adresse?.nomVoie].filter(Boolean).join(' '),
    etablissement: !!etab,
    activite: etab?.activite ? String(etab.activite).replace(/^le fonds de commerce d[e']\s*/i, '').replace(/\.$/, '').trim() : null,
    qui: nom(pers) || String(a.commercant || '').split(',')[0].trim() || null,
    siren: sirenPropre(pers?.numeroImmatriculation?.numeroIdentification || premier(a.registre)),
    vendeur: nom(precedent),
    siren_vendeur: sirenPropre(precedent?.numeroImmatriculation?.numeroIdentification),
    prix: prix ? Math.round(Number(prix[1].replace(/\s/g, '').replace(',', '.'))) || null : null,
    nature: jugement?.nature || null,
    lien: a.url_complete || null,
  };
}

/**
 * Pure : les événements du local, d'après les annonces lues. Garde les annonces à ce numéro de cette rue ; parmi elles,
 * celles d'un commerce (son activité), puis celles sans établissement d'une société déjà connue comme commerce de
 * l'adresse (sa liquidation, sa radiation) ou du locataire du projet. Rend { evenements, exploitants, ecartees }.
 */
export function evenementsDuLocal(annonces, { numero, rue, sirenLocataire = null, nomLocataire = null }) {
  const cible = cleRue(rue);
  const num = numeroDe(numero);
  const ici = (annonces || []).map(lireAnnonce).filter((e) => e.numero && e.numero === num && cleRue(e.voie) === cible);
  const commerces = new Set();
  const nomPropre = (n) => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (/^\d{9}$/.test(String(sirenLocataire || ''))) commerces.add(sirenLocataire);
  const locataire = nomPropre(nomLocataire);
  // D'abord les annonces qui disent l'activité : elles font la liste des commerces de l'adresse.
  const classees = ici.map((e) => {
    const sorte = e.activite ? classerActivite(e.activite) : null;
    // Une cession de fonds dont on ne lit pas l'activité est presque toujours une boutique ; une création sans activité
    // lisible ne dit rien.
    const commerce = sorte === 'commerce' || (sorte == null && e.famille === 'vente' && e.etablissement);
    if (commerce) { if (e.siren) commerces.add(e.siren); if (e.siren_vendeur) commerces.add(e.siren_vendeur); }
    return { ...e, sorte: commerce ? 'commerce' : sorte };
  });
  const garde = [];
  let ecartees = 0;
  for (const e of classees) {
    const duLocataire = locataire && nomPropre(e.qui) && (nomPropre(e.qui).includes(locataire) || locataire.includes(nomPropre(e.qui)));
    if (e.sorte === 'commerce' || (e.siren && commerces.has(e.siren)) || duLocataire) garde.push(e);
    else ecartees += 1;
  }
  garde.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // La radiation ou la procédure d'un exploitant qui avait déjà cédé le fonds n'est pas une fermeture du local : la
  // société qui a vendu s'éteint, le commerce continue chez son repreneur (23 bd des Dames, Marseille : vendu en 2008,
  // radié en 2015). On ne la montre pas.
  const cede = new Map();
  for (const e of garde) if (e.famille === 'vente' && e.siren_vendeur && !cede.has(e.siren_vendeur)) cede.set(e.siren_vendeur, e.date);
  for (let k = garde.length - 1; k >= 0; k--) {
    const e = garde[k];
    if ((e.famille === 'radiation' || e.famille === 'collective') && e.siren && cede.has(e.siren) && String(e.date) > String(cede.get(e.siren))) garde.splice(k, 1);
  }
  // Les exploitants : un par SIREN (sinon par nom), avec sa première et sa dernière annonce, et sa fin s'il y en a une.
  const parQui = new Map();
  for (const e of garde) {
    const parties = [[e.siren, e.qui], ...(e.famille === 'vente' && e.vendeur ? [[e.siren_vendeur, e.vendeur]] : [])];
    for (const [siren, qui] of parties) {
      if (!qui) continue;
      const cle = siren || nomPropre(qui);
      const x = parQui.get(cle) || { siren: siren || null, nom: qui, activite: null, premiere: e.date, derniere: e.date, ferme: false };
      x.derniere = e.date;
      if (e.activite && qui === e.qui && e.sorte === 'commerce') x.activite = e.activite;
      if (qui === e.qui && (e.famille === 'radiation' || /liquidation/i.test(e.nature || ''))) x.ferme = true;
      parQui.set(cle, x);
    }
  }
  return { evenements: garde.map(evenementPourEcran), exploitants: [...parQui.values()], ecartees };
}

/** Pure : un événement à montrer, en mots. */
export function evenementPourEcran(e) {
  const quoi = e.famille === 'vente'
    ? `${e.qui || 'Un repreneur'} reprend le fonds${e.vendeur ? ` de ${e.vendeur}` : ''}`
    : e.famille === 'creation' || e.famille === 'immatriculation'
      ? `${e.qui || 'Un commerce'} s'installe`
      : e.famille === 'collective'
        ? `${e.qui || 'L\'exploitant'} : ${String(e.nature || 'procédure collective').toLowerCase()}`
        : `${e.qui || 'L\'exploitant'} est radié`;
  const ton = e.famille === 'collective' || e.famille === 'radiation' ? (/liquidation/i.test(e.nature || '') || e.famille === 'radiation' ? 'alerte' : 'attention') : null;
  return {
    cle: `bodacc-${e.id || `${e.date}-${e.famille}`}`,
    date: e.date,
    source: 'BODACC',
    titre: quoi,
    detail: [e.activite, e.prix ? `fonds vendu ${new Intl.NumberFormat('fr-FR').format(e.prix)} €` : null].filter(Boolean).join(' · ') || null,
    ton,
    lien: e.lien,
  };
}

/** Pure : les ventes DVF de la parcelle qui portent un local commercial, en événements. */
export function ventesDesMurs(mutations) {
  const nf = new Intl.NumberFormat('fr-FR');
  return (mutations || [])
    .filter((m) => (m.types || []).includes(TYPE_COMMERCIAL))
    .map((m) => ({
      cle: `dvf-${m.id}`,
      date: m.date,
      source: 'DVF',
      titre: m.commercial_pur ? 'Les murs commerciaux sont vendus' : 'Vente dans l\'immeuble, avec un local commercial',
      detail: [m.prix ? `${nf.format(m.prix)} €` : null, m.surface_commerciale ? `${nf.format(m.surface_commerciale)} m² commerciaux` : null, m.lots > 1 && !m.commercial_pur ? `${m.lots} lots dans l'acte` : null].filter(Boolean).join(' · ') || null,
      ton: null,
      lien: null,
    }));
}

const annee = (iso) => String(iso || '').slice(0, 4);

/**
 * Pure : la phrase en tête, calculée sur ce qui a été lu, jamais sur ce qu'on suppose. Rien de lu : null (pas de phrase
 * plutôt qu'une phrase vide de sens).
 */
export function phraseVieDuLocal({ evenements = [], exploitants = [] }) {
  const bodacc = evenements.filter((e) => e.source === 'BODACC');
  if (!bodacc.length && !evenements.length) return null;
  const parties = [];
  if (exploitants.length) {
    const depuis = annee(bodacc[0]?.date);
    const activite = exploitants.map((x) => x.activite).filter(Boolean).at(-1);
    const court = activite ? String(activite).split(/[,;.(]/)[0].trim().toLowerCase() : null;
    parties.push(`${exploitants.length === 1 ? 'Un exploitant connu' : `${exploitants.length} exploitants connus`} depuis ${depuis}${court && court.length <= 48 ? ` (${court})` : ''}`);
  }
  const cessions = bodacc.filter((e) => e.cle && /reprend le fonds/.test(e.titre));
  if (cessions.length) parties.push(cessions.length === 1 ? `un fonds repris en ${annee(cessions[0].date)}` : `${cessions.length} reprises de fonds`);
  const fins = bodacc.filter((e) => e.ton === 'alerte');
  const difficultes = bodacc.filter((e) => e.ton === 'attention');
  if (fins.length) parties.push(fins.length === 1 ? `une fermeture en ${annee(fins[0].date)}` : `${fins.length} fermetures`);
  else if (difficultes.length) parties.push(difficultes.length === 1 ? `une procédure en ${annee(difficultes[0].date)}` : `${difficultes.length} procédures`);
  else if (exploitants.length) parties.push('aucune liquidation');
  const murs = evenements.filter((e) => e.source === 'DVF');
  if (murs.length) parties.push(murs.length === 1 ? `les murs vendus en ${annee(murs[0].date)}` : `les murs vendus ${murs.length} fois`);
  if (!parties.length) return null;
  const t = parties.join(', ');
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
}

/** Un appel à l'API du BODACC. */
async function appeler(params) {
  let r;
  try {
    r = await fetch(`${API}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new ErreurSource(`Le BODACC n'a pas répondu (${e?.message || e}).`, { service: 'BODACC', cause: e });
  }
  if (!r.ok) throw new ErreurSource(`Le BODACC a répondu ${r.status}.`, { service: 'BODACC', statut: r.status });
  return r.json();
}

/** Les annonces du BODACC à ce numéro de cette rue, depuis 2008 : filtrées chez la source par le code postal, le mot de la rue et le numéro. */
async function annoncesDeLAdresse({ numero, rue, code_postal }) {
  const mot = cleRue(rue).split(' ').sort((a, b) => b.length - a.length)[0]?.replace(/["\\]/g, '');
  const num = numeroDe(numero);
  if (!mot || !num || !code_postal) return [];
  const familles = `familleavis in (${FAMILLES.map((f) => `"${f}"`).join(', ')})`;
  const ou = `cp="${code_postal}" and ${familles} and ((search(listeetablissements, "${mot}") and search(listeetablissements, "${num}")) or (search(listepersonnes, "${mot}") and search(listepersonnes, "${num}")))`;
  const lues = [];
  for (let i = 0; i < PAGES_MAX; i++) {
    const d = await appeler({ where: ou, limit: String(PAGE), offset: String(i * PAGE), order_by: 'dateparution desc' });
    lues.push(...(d.results || []));
    if (lues.length >= (d.total_count ?? 0) || !(d.results || []).length) break;
  }
  return lues;
}

const cleAdresse = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** La vie du local gardée pour ce projet et son adresse actuelle, ou null. Sans appel (le lien public). */
export function vieDuLocalGardee(projet) {
  const adresse = cleAdresse(projet?.adresse_complete);
  if (!projet?.id || !adresse) return null;
  return Records.filter(ENTITE, { project_id: projet.id }).find((x) => x.adresse === adresse)?.vie || null;
}

/**
 * La vie du local d'un projet : gardée si elle a moins de 30 jours, sinon lue (BODACC et DVF, gratuits). `lire` :
 * { resoudre, annonces, parcelle, mutations } (remplacés dans les tests). Rend { ok, vie } ou { ok: false, error }.
 */
export async function vieDuLocal(projet, { forcer = false, lire = {}, sirenLocataire = null } = {}) {
  const adresse = cleAdresse(projet?.adresse_complete);
  if (!adresse) return { ok: false, error: 'Le projet n\'a pas d\'adresse.' };
  const garde = Records.filter(ENTITE, { project_id: projet.id }).find((x) => x.adresse === adresse);
  if (garde?.vie && !forcer && Date.now() - Date.parse(garde.vie.le) < GARDE_JOURS * 86400000) return { ok: true, vie: garde.vie };

  const resoudre = lire.resoudre || (await import('./adresse-ban.js')).resoudreAdresse;
  const a = await resoudre(projet.adresse_complete).catch(() => null);
  if (!a?.numero || !a?.rue || !a?.code_postal) return { ok: false, error: 'L\'adresse n\'a pas de numéro reconnu : l\'histoire du local ne peut pas être lue.' };

  let annonces;
  try {
    annonces = await (lire.annonces || annoncesDeLAdresse)({ numero: a.numero, rue: a.rue, code_postal: a.code_postal });
  } catch (e) {
    return { ok: false, error: e.message };
  }
  const { evenements, exploitants, ecartees } = evenementsDuLocal(annonces, { numero: a.numero, rue: a.rue, sirenLocataire, nomLocataire: projet.nom_locataire || null });

  // Les murs : les ventes de la parcelle (DVF, cinq ans). Une panne de DVF ne perd pas le BODACC.
  let murs = [];
  let parcelle = null;
  try {
    const plan = lire.parcelle ? await lire.parcelle(projet) : await (await import('./parcelle-projet.js')).parcelleDuProjet(projet).then((r) => (r.ok ? r.plan : null));
    parcelle = plan?.parcelle?.proche ? null : plan?.parcelle?.idu || null;
    if (parcelle) {
      const mutations = await (lire.mutations || (await import('./dvf.js')).mutationsDeLaParcelle)(parcelle.slice(0, 5), parcelle);
      murs = ventesDesMurs(mutations);
    }
  } catch { murs = []; }

  const tous = [...evenements, ...murs].sort((x, y) => String(x.date).localeCompare(String(y.date)));
  const vie = {
    adresse: a.label || projet.adresse_complete,
    evenements: tous,
    exploitants,
    phrase: phraseVieDuLocal({ evenements: tous, exploitants }),
    ecartees,
    depuis_bodacc: '2008',
    parcelle,
    lien_bodacc: `https://www.bodacc.fr/pages/annonces-commerciales-recherche/?q=${encodeURIComponent(`${a.numero} ${a.rue} ${a.ville || a.code_postal}`)}`,
    le: new Date().toISOString(),
  };
  const donnees = { project_id: projet.id, adresse, vie };
  if (garde) Records.update(ENTITE, garde.id, donnees); else Records.create(ENTITE, donnees);
  return { ok: true, vie };
}
