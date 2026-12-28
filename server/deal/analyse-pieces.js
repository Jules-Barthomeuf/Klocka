// L'analyse pièce par pièce (29 oct. 2026, Jules).
//
// Ce qui ne marchait pas : la machine décidait seule (quelle pièce est un
// bail, quelle fiche utiliser), une pièce ajoutée relançait toute la lecture,
// une valeur ne se corrigeait pas toujours et la source ne s'ouvrait pas.
// Les analystes repassaient par Gemini, où ils voient la pièce et vérifient
// d'un coup d'oeil.
//
// Ici :
//   - l'humain classe, l'IA extrait : une pièce n'est lue que rangée par
//     quelqu'un dans un emplacement (Bail, Quittances, PV d'AG…). Le nom du
//     fichier propose un emplacement, il ne range jamais ;
//   - une pièce = une lecture : ranger un PV d'AG lit ce PV, rien d'autre. Les
//     critères demandés sont ceux de la grille de son emplacement ;
//   - chaque valeur a sa preuve : page et citation, la citation retrouvée dans
//     le texte du PDF quand il en a un (« vérifiée »), sinon dite non retrouvée ;
//   - chaque case a un état posé par l'analyste (vérifiée, corrigée,
//     introuvable) qu'aucune relecture n'écrase ;
//   - les croisements signalent l'écart, l'analyste choisit la valeur retenue.
//
// Tout vit sur le dossier, dans `Deal.analyse_pieces` :
//   docs[docId]  = { type, par, le, extraction: { statut, le, erreur }, valeurs: { critere: { valeur, page, citation, verifiee, donnees } }, questions: [...] }
//   cases[g.c]   = { statut: 'verifie'|'corrige'|'introuvable'|null, valeur, source, note, par, le }
//   ecarts[cle]  = { retenu, par, le }

import { Records } from '../db.js';
import { chercherPassage } from '../../src/lib/passage-cite.js';
import { GRILLES, warnings } from './grilles.js';
import { CATEGORIE_PAR_TYPE, typeDepuisCategorie } from './grille.js';
import { repriseAutorisee, MESSAGE_REPRISES } from './reprises.js';
import { immeubleDe } from './immeuble-3d.js';
import { recouper } from './recoupement.js';
import { indicesIlcGardes } from '../ilc.js';

// --- Deux grilles de plus, pour les pièces que l'ancienne lecture ignorait --------------------
export const GRILLES_EN_PLUS = {
  taxe_fonciere: {
    titre: 'Taxe foncière',
    criteres: [
      { id: 'annee', libelle: "Année de l'avis", format: '« 2025 »', regle: 'Information.' },
      { id: 'montant', libelle: 'Montant de la taxe foncière', format: '« X XXX € »', regle: 'Information.' },
      { id: 'teom', libelle: "Taxe d'enlèvement des ordures ménagères", format: '« XXX € », ou « Aucune ».', regle: 'Information.' },
      { id: 'local', libelle: 'Adresse et local imposés', format: 'Court, tel que l\'avis l\'écrit.', regle: 'Information.' },
    ],
    schema: {
      annee: { type: 'object', properties: { texte: { type: 'string' } } },
      montant: { type: 'object', properties: { texte: { type: 'string' }, montant: { type: 'number' } } },
      teom: { type: 'object', properties: { texte: { type: 'string' }, montant: { type: 'number' } } },
      local: { type: 'object', properties: { texte: { type: 'string' } } },
    },
  },
  kbis: {
    titre: 'Kbis du locataire',
    criteres: [
      { id: 'denomination', libelle: 'Dénomination', format: '« SARL TARTANPION »', regle: 'Information.' },
      { id: 'immatriculation', libelle: 'Immatriculation', format: '« RCS Paris 123 456 789, immatriculée le JJ/MM/AAAA »', regle: 'Information.' },
      { id: 'capital', libelle: 'Capital social', format: '« X XXX € »', regle: 'Information.' },
      { id: 'dirigeant', libelle: 'Dirigeant', format: 'Nom et fonction.', regle: 'Information.' },
      { id: 'activite', libelle: 'Activité déclarée', format: 'Telle que l\'extrait l\'écrit.', regle: 'Information.' },
      { id: 'procedure', libelle: 'Procédure collective', format: '« Aucune », ou la procédure et sa date.', regle: 'Warning si une procédure collective est en cours.' },
      { id: 'date_extrait', libelle: "Date de l'extrait", format: 'JJ/MM/AAAA', regle: "À vérifier si l'extrait a plus de trois mois." },
    ],
    schema: {
      denomination: { type: 'object', properties: { texte: { type: 'string' } } },
      immatriculation: { type: 'object', properties: { texte: { type: 'string' } } },
      capital: { type: 'object', properties: { texte: { type: 'string' } } },
      dirigeant: { type: 'object', properties: { texte: { type: 'string' } } },
      activite: { type: 'object', properties: { texte: { type: 'string' } } },
      procedure: { type: 'object', properties: { texte: { type: 'string' }, en_cours: { type: 'boolean', description: 'true si une sauvegarde, un redressement ou une liquidation est en cours' } } },
      date_extrait: { type: 'object', properties: { texte: { type: 'string' }, date: { type: 'string', description: 'JJ/MM/AAAA' } } },
    },
  },
};

export const grilleDe = (id) => GRILLES[id] || GRILLES_EN_PLUS[id] || null;

// Ce que l'onglet Bien attend des pièces (29 oct. 2026, Jules : « il doit se servir des pièces qu'on a importées pour
// remplir le plus d'infos possibles »). Lu en même temps que la grille de la pièce, gardé avec ses valeurs, mais montré
// seulement dans l'onglet Bien : les grilles de Jules ne changent pas.
const BIEN_ADRESSE = { id: 'bien_adresse', libelle: 'Adresse du local et lots', format: 'Adresse complète, puis les lots s\'ils sont dits : « 12 rue Foch, 56100 Lorient · lots 3 et 12 ».' };
const BIEN_SURFACE = { id: 'bien_surface', libelle: 'Surface du local', format: '« XX m² » en disant laquelle (Carrez, utile, louée), et par niveau si la pièce les distingue.', schema: { type: 'object', properties: { texte: { type: 'string' }, m2: { type: 'number', description: 'la surface totale du local en m²' } } } };
export const CRITERES_BIEN = {
  bail: [BIEN_ADRESSE, BIEN_SURFACE, { id: 'bien_bailleur', libelle: 'Bailleur', format: 'Le nom du bailleur, tel que le bail l\'écrit : « SCI DU PORT ».' }],
  avenants: [{ id: 'bien_bailleur', libelle: 'Bailleur', format: 'Le nom du bailleur, s\'il est dit.' }],
  taxe_fonciere: [{ id: 'bien_proprietaire', libelle: 'Propriétaire imposé', format: 'Le nom du ou des propriétaires sur l\'avis.' }],
  diagnostics: [BIEN_ADRESSE, BIEN_SURFACE],
  rcp: [{ id: 'bien_lots', libelle: 'Lots du local', format: 'Les numéros de lots du local et leurs tantièmes, s\'ils sont dits.' }],
};

// Les résolutions d'un PV d'AG (30 oct. 2026, Jules : « une ligne par résolution ») : lues avec le PV, montrées dans un
// onglet par assemblée (« PV d'AG 2024 ») sous la grille de la copropriété, pas dans la grille elle-même.
export const ISSUES_RESOLUTION = ['adoptee', 'rejetee', 'ajournee', 'sans_vote'];
export const CRITERES_PV = [
  { id: 'date_ag', libelle: "Date de l'assemblée", format: 'JJ/MM/AAAA', schema: { type: 'object', properties: { texte: { type: 'string' }, date: { type: 'string', description: 'JJ/MM/AAAA' } } } },
  {
    id: 'resolutions', libelle: 'Résolutions', format: "Le nombre de résolutions, ex. « 14 résolutions ». Le détail va dans donnees.resolutions : une entrée par résolution, dans l'ordre du PV, sans en sauter aucune.",
    schema: {
      type: 'object',
      properties: {
        texte: { type: 'string' },
        resolutions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              numero: { type: 'string', description: 'le numéro de la résolution, tel que le PV l\'écrit' },
              nom: { type: 'string', description: "l'intitulé court de la résolution, ex. « Ravalement de la façade sur rue »" },
              issue: { type: 'string', enum: ISSUES_RESOLUTION },
              majorite: { type: 'string', description: 'la majorité requise, ex. « article 25 », si le PV la dit' },
              tantiemes: { type: 'string', description: 'les voix en tantièmes, ex. « Pour 6 120 / Contre 980 / Abstention 0 », telles que le PV les écrit' },
              montant: { type: 'number', description: 'le montant voté ou proposé en euros, sinon null' },
              page: { type: 'number' },
              citation: { type: 'string', description: 'la phrase qui donne le résultat du vote, mot pour mot, 200 caractères au plus' },
            },
          },
        },
      },
    },
  },
];
// La date d'un avenant (26 nov. 2026, Jules : « un bail et son avenant, l'analyse a pris la clause du bail alors qu'elle
// avait été modifiée dans l'avenant ») : entre deux avenants, le plus récent l'emporte.
const CRITERES_AVENANT = [{ id: 'date_avenant', libelle: "Date de l'avenant", format: "JJ/MM/AAAA : la date de signature de l'avenant, sinon celle de sa prise d'effet." }];
const CRITERES_EN_PLUS = { pv_ag: CRITERES_PV, avenants: CRITERES_AVENANT };

/** Tout ce qu'une pièce lit : les critères de sa grille, ce que l'onglet Bien attend d'elle, puis ce qu'elle lit en plus. */
export const criteresLus = (type) => [...(grilleDe(TYPES.find((t) => t.id === type)?.grille)?.criteres || []), ...(CRITERES_BIEN[type] || []), ...(CRITERES_EN_PLUS[type] || [])];

// --- Les emplacements : un par type de pièce, dans l'ordre où l'équipe les reçoit --------------
export const TYPES = [
  { id: 'bail', titre: 'Bail', grille: 'bail', attendus: 1, categorie: CATEGORIE_PAR_TYPE.bail },
  { id: 'avenants', titre: 'Avenants', grille: 'bail', attendus: 0, categorie: CATEGORIE_PAR_TYPE.avenants },
  { id: 'quittances', titre: 'Quittances de loyer', grille: 'quittances', attendus: 3, categorie: CATEGORIE_PAR_TYPE.quittances },
  { id: 'pv_ag', titre: "PV d'AG", grille: 'pv_ag', attendus: 3, categorie: CATEGORIE_PAR_TYPE.pv_ag },
  { id: 'rcp', titre: 'Règlement de copropriété', grille: 'rcp', attendus: 1, categorie: CATEGORIE_PAR_TYPE.rcp },
  { id: 'diagnostics', titre: 'Diagnostics', grille: 'diagnostics', attendus: 1, categorie: CATEGORIE_PAR_TYPE.diagnostics },
  { id: 'taxe_fonciere', titre: 'Avis de taxe foncière', grille: 'taxe_fonciere', attendus: 1, categorie: CATEGORIE_PAR_TYPE.taxe_fonciere },
  { id: 'kbis', titre: 'Kbis du locataire', grille: 'kbis', attendus: 0, categorie: CATEGORIE_PAR_TYPE.kbis },
  // Rangées pour qu'on ne les confonde plus avec une pièce lue ; elles ne sont pas lues.
  { id: 'fiche', titre: 'Fiche du bien', grille: null, attendus: 0, categorie: 'Fiche commerciale' },
  // Les images du projet (30 oct. 2026, Jules) : déposées ici, elles passent dans les photos du projet. Pas lues.
  { id: 'photos', titre: 'Images du projet', grille: null, attendus: 0, categorie: 'Photos' },
  // Les plans du local (25 nov. 2026, Jules : « le plan si on a ») : déposés ici, ils passent dans l'onglet Bien du projet. Pas lus.
  { id: 'plans', titre: 'Plans du local', grille: null, attendus: 0, categorie: CATEGORIE_PAR_TYPE.plans },
  { id: 'autre', titre: 'Autre pièce', grille: null, attendus: 0, categorie: CATEGORIE_PAR_TYPE.autre },
];
const TYPE = Object.fromEntries(TYPES.map((t) => [t.id, t]));
// Les zones sans grille qui ne se lisent pas du tout : les images vont aux photos du projet, la fiche a l'onglet Bien/Contexte.
export const ZONES_SANS_LECTURE = new Set(['photos', 'fiche']);
/** L'onglet de l'Analyse où se lit une pièce de ce type (« pv_ag » → « copropriete »), ou null. */
export const ongletDuType = (type) => GRILLES_LUES.find((g) => g.id === TYPE[type]?.grille)?.onglet || null;

// Les grilles lues, et l'onglet de l'analyse où chacune s'affiche.
export const GRILLES_LUES = [
  { id: 'bail', onglet: 'bail' },
  { id: 'kbis', onglet: 'bail' },
  { id: 'taxe_fonciere', onglet: 'bail' },
  { id: 'quittances', onglet: 'quittances' },
  { id: 'pv_ag', onglet: 'copropriete' },
  { id: 'rcp', onglet: 'copropriete' },
  { id: 'diagnostics', onglet: 'diagnostics' },
];
// Trois quittances ou trois PV disent chacun leur période : leurs valeurs s'empilent. Ailleurs, deux
// pièces qui ne disent pas la même chose (bail et avenant, deux avis) demandent un choix.
const EMPILEES = new Set(['quittances', 'pv_ag']);
// Les lignes ajoutées à la main sous un tableau (9 nov. 2026, Jules : « rajouter une ligne sous un tableau, n'importe quel onglet »).
const lignesPersoDe = (etat, gid) => (etat?.lignes_perso?.[gid] || []);
const grillePersoOk = (gid) => !!GRILLES[gid];

// Le nom d'une fiche commerciale dit souvent « bail » (« murs loués, bail 3/6/9 ») : on la reconnaît d'abord.
const NOM_DE_FICHE = /\bfiche|teaser|plaquette|pr[ée]sentation|annonce|descriptif|opportunit/i;

/** L'emplacement que le nom ou la catégorie de la pièce propose. Une proposition : rien n'est rangé sans clic. */
export function suggestion(doc = {}) {
  const nom = `${doc.nom || ''}`;
  // « État descriptif de division » dit « descriptif » sans être une fiche.
  if (/descriptif[\s_-]+de[\s_-]+division|\bedd\b/i.test(nom.replace(/_/g, ' '))) return 'rcp';
  if (NOM_DE_FICHE.test(nom)) return 'fiche';
  const t = typeDepuisCategorie(doc.categorie || null, nom);
  if (t === 'edd') return 'rcp';
  if (t === 'charges') return 'pv_ag';
  return TYPE[t] && t !== 'autre' ? t : null;
}

// --- La lecture d'une pièce -----------------------------------------------------------------------
const decrireDonnees = (schema) =>
  Object.entries(schema?.properties || {})
    .filter(([k]) => k !== 'texte')
    .map(([k, p]) => {
      const sorte = p.type === 'boolean' ? 'vrai / faux' : p.type === 'number' ? 'nombre' : p.type === 'array' ? (p.items?.type === 'object' ? `liste d'objets { ${decrireDonnees(p.items)} }` : 'liste de textes') : 'texte';
      return `${k} (${sorte}${p.enum ? ` : ${p.enum.join(' | ')}` : ''}${p.description ? ` ; ${p.description}` : ''})`;
    })
    .join(', ');

/** La consigne de lecture d'une pièce : les critères de la grille de son emplacement, rien d'autre. */
export function consigneLecture({ type, nom, criteres, grille, contexte = null, aujourdHui = new Date().toISOString().slice(0, 10) }) {
  const t = TYPE[type];
  const lignes = criteres.map((c) => {
    const donnees = decrireDonnees(c.schema || grille.schema?.[c.id]);
    return `- ${c.id} (${c.libelle}) : format ${c.format}${donnees ? `\n  donnees : ${donnees}` : ''}`;
  });
  return [
    `Tu lis « ${nom} », rangé par l'analyste comme : ${t?.titre || type}. C'est une pièce d'un dossier d'investissement en murs commerciaux.`,
    contexte ? `Ce que l'analyste sait de cette pièce, à prendre en compte pour la lire (il ne remplace pas ce que la pièce dit) : « ${contexte} »` : null,
    type === 'avenants' ? "Un avenant ne modifie souvent que quelques clauses : ne relève que ce que CET avenant dit." : null,
    `Pour chaque critère ci-dessous, relève ce que CETTE pièce dit, et rien d'autre. Ne devine rien, ne complète pas avec ce qu'une autre pièce dirait : si la pièce ne traite pas le critère, "valeur" est une chaîne vide.`,
    `Pour chaque valeur trouvée : "page", la page où elle se lit (les marques « --- page N --- » la donnent quand elles sont là), et "citation", la phrase du document qui la prouve, recopiée mot pour mot (300 caractères au plus, sans reformuler).`,
    `"valeur" suit le format demandé, en français. "donnees" porte les champs listés sous le critère, à null quand la pièce ne permet pas de les remplir. Dates au format JJ/MM/AAAA. Aujourd'hui : ${aujourdHui}.`,
    '',
    'Critères :',
    ...lignes,
    '',
    'Réponds UNIQUEMENT en JSON : {"criteres": {"<id>": {"valeur": "...", "page": 3, "citation": "...", "donnees": {}}}}',
  ].filter((l) => l != null).join('\n');
}

const nettoyer = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** La réponse du modèle, ramenée aux critères demandés. Un critère omis est un critère sans valeur. */
export function lireReponse(brut, criteres) {
  const texte = typeof brut === 'string' ? brut : JSON.stringify(brut || {});
  const debut = texte.indexOf('{');
  const fin = texte.lastIndexOf('}');
  if (debut === -1 || fin <= debut) throw new Error("Le modèle n'a pas rendu de réponse lisible.");
  const objet = JSON.parse(texte.slice(debut, fin + 1));
  const rendus = objet?.criteres && typeof objet.criteres === 'object' ? objet.criteres : objet;
  const sortie = {};
  for (const c of criteres) {
    const r = rendus?.[c.id] || {};
    const valeur = String(r.valeur ?? '').trim().slice(0, 2000);
    const page = Number.isFinite(Number(r.page)) && Number(r.page) > 0 ? Math.round(Number(r.page)) : null;
    sortie[c.id] = {
      valeur,
      page: valeur ? page : null,
      citation: valeur ? nettoyer(r.citation, 400) || null : null,
      donnees: valeur && r.donnees && typeof r.donnees === 'object' ? r.donnees : {},
    };
  }
  return sortie;
}

// --- La preuve : la citation retrouvée dans le texte de la pièce ----------------------------------
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Le texte de chaque page, depuis le texte marqué « --- page N --- ». */
export function pagesDuTexte(texte) {
  const pages = [];
  const re = /---\s*page\s+(\d+)\s*---/gi;
  let m;
  let avant = null;
  while ((m = re.exec(texte))) {
    if (avant) pages[avant.n - 1] = texte.slice(avant.fin, m.index);
    avant = { n: Number(m[1]), fin: re.lastIndex };
  }
  if (avant) pages[avant.n - 1] = texte.slice(avant.fin);
  return pages.map((p) => p || '');
}

/**
 * La page où la citation se lit vraiment : la page dite d'abord, puis toutes. La citation entière, sinon
 * son début (le modèle recopie rarement au caractère près). `verifiee` à null quand la pièce n'a pas de
 * texte (scan) : on ne sait pas, on ne prétend rien.
 */
// La même recherche que la visionneuse (src/lib/passage-cite.js, 3 déc. 2026, Jules : « parfois ça source mal ») :
// la page qui lit le mieux la citation, mots coupés, « […] » et colonnes compris ; vérifiée dès qu'elle en lit les
// trois cinquièmes.
export function trouverPage(pages, citation, pageDite = null) {
  if (!citation || !pages?.length) return { page: pageDite, verifiee: null };
  if (norm(citation).length < 8) return { page: pageDite, verifiee: null };
  const ordre = pageDite && pageDite <= pages.length ? [pageDite - 1, ...pages.keys()] : [...pages.keys()];
  let meilleure = null;
  for (const i of ordre) {
    const r = chercherPassage(pages[i], citation);
    if (r && (!meilleure || r.couverture > meilleure.couverture)) meilleure = { page: i + 1, couverture: r.couverture };
    if (meilleure?.couverture >= 0.95) break;
  }
  return meilleure && meilleure.couverture >= 0.6 ? { page: meilleure.page, verifiee: true } : { page: pageDite, verifiee: false };
}

async function pagesDe(piece) {
  if (piece?.mimetype !== 'application/pdf' || !piece.buffer?.length) return null;
  try {
    const { coucheTexteDuPdf } = await import('./ingest.js');
    const couche = await coucheTexteDuPdf(piece.buffer);
    return couche ? pagesDuTexte(couche.texte) : null;
  } catch {
    return null;
  }
}

// --- L'état sur le dossier ----------------------------------------------------------------------------
const dealDe = (dealId) => Records.findBy('Deal', 'deal_id', dealId) || null;

// Toujours relire le dossier avant d'écrire : la file de lecture et l'écran écrivent en même temps.
function majEtat(dealId, fn) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const etat = structuredClone(brut.analyse_pieces || {});
  etat.docs = etat.docs || {};
  etat.cases = etat.cases || {};
  etat.ecarts = etat.ecarts || {};
  const r = fn(etat, brut);
  if (r === false) return null;
  Records.update('Deal', brut.id, { analyse_pieces: etat });
  return etat;
}

/** Ranger une pièce dans un emplacement (ou l'en retirer, type vide). Sa lecture d'avant ne vaut plus. */
export function rangerPiece(dealId, docId, type, user, { lire = true } = {}) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, error: 'Dossier introuvable' };
  if (!(brut.documents_espace || []).some((d) => d.id === docId)) return { ok: false, error: 'Pièce introuvable' };
  const t = type ? typeDuDossier(brut, type) : null;
  if (type && !t) return { ok: false, error: 'Emplacement inconnu' };
  majEtat(dealId, (etat) => {
    const avant = etat.docs[docId] || {};
    if (!t) { delete etat.docs[docId]; return; }
    etat.docs[docId] = {
      type: t.id,
      par: user?.email || null,
      le: new Date().toISOString(),
      // Déposée dans la Data Room, la pièce n'est pas lue (29 oct. 2026, Jules) : la lecture se demande.
      extraction: t.grille && lire ? { statut: 'en_attente', le: new Date().toISOString() } : null,
      valeurs: {},
      questions: avant.questions || [],
      contexte: avant.contexte || null,
    };
  });
  // La catégorie de la Data Room suit le choix de l'analyste : c'est lui qui a classé.
  if (t) {
    const frais = dealDe(dealId);
    Records.update('Deal', frais.id, { documents_espace: (frais.documents_espace || []).map((d) => (d.id === docId ? { ...d, categorie: t.categorie, categorie_auto: false } : d)) });
  }
  return { ok: true, lire: !!t?.grille && lire };
}

// Un type de pièce que l'analyste nomme lui-même (29 oct. 2026, Jules : un « + » à la place d'« Autre pièce »,
// pour que jamais une pièce n'arrive sans qu'on sache ce qu'elle est). Il n'a pas de grille : il n'est pas lu.
const typesPerso = (brut) => brut?.analyse_pieces?.types_perso || [];
function typeDuDossier(brut, id) {
  if (TYPE[id]) return TYPE[id];
  const p = typesPerso(brut).find((x) => x.id === id);
  return p ? { id: p.id, titre: p.titre, grille: null, attendus: 0, categorie: p.titre } : null;
}
export const typeExiste = (dealId, id) => !!typeDuDossier(dealDe(dealId), id);

export function creerType(dealId, titre, user) {
  const t = String(titre || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!t) return { ok: false, error: 'Nommez le type de document.' };
  const id = `perso_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const fait = majEtat(dealId, (etat) => { etat.types_perso = [...(etat.types_perso || []), { id, titre: t, par: user?.email || null, le: new Date().toISOString() }]; });
  return fait ? { ok: true, id, titre: t } : { ok: false, error: 'Dossier introuvable' };
}

/** Retirer un type créé, seulement vide : une pièce n'est jamais perdue avec sa zone. */
export function retirerType(dealId, id) {
  let erreur = null;
  const fait = majEtat(dealId, (etat) => {
    if (Object.values(etat.docs).some((d) => d.type === id)) { erreur = 'Retirez d\'abord ses pièces.'; return false; }
    etat.types_perso = (etat.types_perso || []).filter((x) => x.id !== id);
  });
  if (erreur) return { ok: false, error: erreur };
  return fait ? { ok: true } : { ok: false, error: 'Dossier introuvable' };
}

/** Le contexte d'une pièce, dit par l'analyste (« bail en tacite reconduction depuis 2014 ») : l'IA le lit avec elle. */
export function poserContexte(dealId, docId, contexte, user) {
  const brut = dealDe(dealId);
  if (!brut) return { ok: false, error: 'Dossier introuvable' };
  if (!(brut.documents_espace || []).some((d) => d.id === docId)) return { ok: false, error: 'Pièce introuvable' };
  const t = String(contexte || '').trim().slice(0, 2000);
  majEtat(dealId, (etat) => {
    const d = etat.docs[docId] || (etat.docs[docId] = { type: null, valeurs: {}, questions: [] });
    d.contexte = t || null;
    d.contexte_par = t ? user?.email || null : null;
    d.contexte_le = t ? new Date().toISOString() : null;
  });
  return { ok: true };
}

/**
 * La Data Room (29 oct. 2026, Jules : « plusieurs dropbox, une par type ; on met les documents, ça ne fait
 * rien, on voit juste que c'est bien importé ») : chaque emplacement et ses pièces, puis les types créés par
 * l'analyste. Une pièce importée avant les emplacements se range d'après sa catégorie ; sans catégorie connue,
 * dans « Sans type », qui ne s'affiche que s'il en reste.
 */
export function lireDepots(dealId) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const etat = brut.analyse_pieces?.docs || {};
  const perso = typesPerso(brut);
  const typeDe = (d) => {
    if (etat[d.id]?.type && typeDuDossier(brut, etat[d.id].type)) return etat[d.id].type;
    const t = d.categorie ? typeDepuisCategorie(d.categorie, '') : null;
    if (t === 'edd') return 'rcp';
    if (/fiche/i.test(d.categorie || '')) return 'fiche';
    return TYPE[t] ? t : 'autre';
  };
  // Une pièce qu'aucune grille ne lit se lit en résumé et tableau (1er déc. 2026, lecture-libre.js) : son état est là.
  const libreType = (id) => !ZONES_SANS_LECTURE.has(id) && !grilleDe(typeDuDossier(brut, id)?.grille);
  const docs = (brut.documents_espace || []).map((d) => { const type = typeDe(d); return { id: d.id, nom: d.nom, url: d.url, mime: d.mime || null, taille: d.taille || 0, ajoute_le: d.ajoute_le || null, ajoute_par: d.ajoute_par || null, type, contexte: etat[d.id]?.contexte || null, nom_propose: etat[d.id]?.nom_propose || null, drive_url: d.drive_range_le ? d.drive_url || null : null, drive_range_le: d.drive_range_le || null, lecture: (libreType(type) ? etat[d.id]?.libre?.statut : etat[d.id]?.extraction?.statut) || null }; });
  const zone = (t, perso = false) => ({ id: t.id, titre: t.titre, attendus: t.attendus || 0, perso, lue: !!grilleDe(t.grille), libre: !grilleDe(t.grille) && !ZONES_SANS_LECTURE.has(t.id), documents: docs.filter((d) => d.type === t.id) });
  const sansType = zone({ id: 'autre', titre: 'Sans type' });
  const lisibles = new Set(TYPES.filter((t) => grilleDe(t.grille)).map((t) => t.id));
  const aLireDocs = docs.filter((d) => lisibles.has(d.type) || (libreType(d.type) && typeDuDossier(brut, d.type)));
  return {
    drive_folder_url: brut.drive_folder_url || null,
    // Pour « Lancer l'analyse » : les pièces lisibles jamais lues, et celles déjà lues.
    nouvelles: aLireDocs.filter((d) => !d.lecture || d.lecture === 'erreur').length,
    deja_lues: aLireDocs.filter((d) => d.lecture && d.lecture !== 'erreur').length,
    emplacements: [
      ...TYPES.filter((t) => t.id !== 'autre').map((t) => zone(t)),
      ...perso.map((t) => zone(t, true)),
      ...(sansType.documents.length ? [sansType] : []),
    ],
  };
}

function marquer(dealId, docId, type, extraction) {
  majEtat(dealId, (etat) => {
    const d = etat.docs[docId];
    if (!d || d.type !== type) return false;
    d.extraction = extraction;
  });
}

async function lireParDefaut({ buffer, mimetype, nom, prompt }) {
  const { generateFromDocument } = await import('../llm.js');
  return generateFromDocument({ buffer, mimetype, nom, prompt });
}

/**
 * Lit une pièce rangée : les critères de la grille de son emplacement (ou un seul, `seulement`), avec la
 * preuve de chacun. N'écrit que dans `docs[docId].valeurs` : les cases décidées par l'analyste n'y sont pas.
 */
export async function lirePiece(dealId, docId, { uploadDir, user, seulement = null, lire = lireParDefaut } = {}) {
  const brut = dealDe(dealId);
  const etatDoc = brut?.analyse_pieces?.docs?.[docId];
  if (!etatDoc) return { ok: false, error: 'Pièce non rangée' };
  const type = etatDoc.type;
  const grille = grilleDe(TYPE[type]?.grille);
  if (!grille) return { ok: false, error: "Cet emplacement ne se lit pas" };
  const tous = criteresLus(type);
  const criteres = seulement ? tous.filter((c) => seulement.includes(c.id)) : tous;
  if (!criteres.length) return { ok: false, error: 'Critère inconnu' };
  const { chargerPiece } = await import('./espace.js');
  const piece = chargerPiece(dealId, docId, uploadDir);
  if (!piece?.buffer) {
    const erreur = "Le fichier n'est plus sur le serveur : déposez-le à nouveau.";
    marquer(dealId, docId, type, { statut: 'erreur', le: new Date().toISOString(), erreur });
    return { ok: false, error: erreur };
  }
  marquer(dealId, docId, type, { statut: 'en_cours', le: new Date().toISOString(), ...(seulement ? { critere: seulement[0] } : {}) });
  try {
    const { mesurer } = await import('../llm-couts.js');
    const prompt = consigneLecture({ type, nom: piece.nom, criteres, grille, contexte: etatDoc.contexte || null });
    const { resultat } = await mesurer({ operation: "lecture d'une pièce", par: user?.email || null, sur: dealId, libelle: piece.nom }, () =>
      lire({ buffer: piece.buffer, mimetype: piece.mimetype || 'application/pdf', nom: piece.nom, prompt })
    );
    const valeurs = lireReponse(resultat, criteres);
    const pages = await pagesDe(piece);
    for (const v of Object.values(valeurs)) {
      if (!v.valeur) continue;
      Object.assign(v, pages ? trouverPage(pages, v.citation, v.page) : { verifiee: null });
    }
    if (valeurs.resolutions?.valeur) {
      valeurs.resolutions.donnees = { ...valeurs.resolutions.donnees, resolutions: resolutionsLues(valeurs.resolutions.donnees).map((r) => ({ ...r, ...(pages ? trouverPage(pages, r.citation, r.page) : { verifiee: null }) })) };
    }
    majEtat(dealId, (etat) => {
      const d = etat.docs[docId];
      // Rangée ailleurs pendant la lecture : cette lecture ne vaut plus rien.
      if (!d || d.type !== type) return false;
      d.valeurs = seulement ? { ...(d.valeurs || {}), ...valeurs } : valeurs;
      d.extraction = { statut: 'fait', le: new Date().toISOString(), par: user?.email || null };
      // Une ligne vérifiée ou corrigée à la main reste telle quelle (10 nov. 2026, Jules : « sans toucher aux autres
      // lignes ») ; la pièce qui dit autre chose se signale dans la case (`relue`). Avant, elle la repassait à vérifier.
    });
    import('./projet.js').then((m) => m.projetSuitLeDossier(dealId, user)).catch(() => {});
    return { ok: true, valeurs };
  } catch (e) {
    marquer(dealId, docId, type, { statut: 'erreur', le: new Date().toISOString(), erreur: e?.message || 'Lecture impossible' });
    return { ok: false, error: e?.message || 'Lecture impossible' };
  }
}

// --- La file : une pièce à la fois, l'écran n'attend pas ------------------------------------------------
const file = [];
let enMarche = false;

export function enfiler(dealId, docId, opts = {}) {
  const cle = `${dealId}:${docId}:${(opts.seulement || []).join(',')}`;
  if (file.some((t) => t.cle === cle)) return;
  if (!opts.seulement) {
    const d = dealDe(dealId)?.analyse_pieces?.docs?.[docId];
    if (d) marquer(dealId, docId, d.type, { statut: 'en_attente', le: new Date().toISOString() });
  }
  file.push({ cle, dealId, docId, opts });
  tourner();
}

async function tourner() {
  if (enMarche) return;
  enMarche = true;
  try {
    while (file.length) {
      const t = file.shift();
      await lirePiece(t.dealId, t.docId, t.opts).catch((e) => console.warn(`[analyse-pieces] ${e?.message || e}`));
    }
  } finally {
    enMarche = false;
  }
}

/** Au démarrage : les pièces laissées en route reprennent leur lecture. */
export function reprendreEnAttente(uploadDir) {
  let n = 0;
  for (const d of Records.list('Deal')) {
    for (const [docId, x] of Object.entries(d.analyse_pieces?.docs || {})) {
      if (!['en_attente', 'en_cours'].includes(x.extraction?.statut)) continue;
      if (!repriseAutorisee('pieces', d.deal_id, docId)) { marquer(d.deal_id, docId, x.type, { statut: 'erreur', le: new Date().toISOString(), erreur: MESSAGE_REPRISES }); continue; }
      enfiler(d.deal_id, docId, { uploadDir });
      n += 1;
    }
  }
  return n;
}

// --- Les cases ---------------------------------------------------------------------------------------------
const val = (c) => (c && typeof c === 'object' && 'valeur' in c ? c.valeur : c ?? null);
const eur = (v) => (v == null ? null : `${Math.round(v).toLocaleString('fr-FR')} €`);

/** Un nombre dans un texte : « 26 400 € / an » → 26400. */
export function nombreDe(texte) {
  const m = String(texte || '').replace(/[\u00a0\u202f]/g, ' ').match(/\d[\d ]*(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/ /g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function alertesEnPlus(gid, cid, x) {
  if (gid === 'kbis' && cid === 'procedure' && x.en_cours) return { statut: 'warning', motif: 'Procédure collective en cours.' };
  if (gid === 'kbis' && cid === 'date_extrait') {
    const [j, m, a] = String(x.date || x.texte || '').split('/').map(Number);
    const le = a ? Date.UTC(a, m - 1, j) : null;
    if (le && Date.now() - le > 92 * 86400000) return { statut: 'a_verifier', motif: "L'extrait a plus de trois mois." };
  }
  return null;
}

function documentsDe(brut) {
  const etat = brut.analyse_pieces || {};
  return (brut.documents_espace || []).map((d) => {
    const x = etat.docs?.[d.id] || null;
    return {
      id: d.id, nom: d.nom, url: d.url, mime: d.mime || null, ajoute_le: d.ajoute_le || null, titre: nomLisible(d, x),
      type: x?.type || null, range_par: x?.par || null, extraction: x?.extraction || null,
      lus: x?.valeurs ? Object.values(x.valeurs).filter((v) => v.valeur).length : 0,
      questions: x?.questions || [],
      suggestion: x?.type ? null : suggestion(d),
    };
  });
}

/**
 * Le nom d'une pièce à l'écran (29 oct. 2026, Jules : « je veux juste voir le nom corrigé, Bail commercial ») : le
 * nom proposé pour le Drive, sinon le nom du fichier s'il se lit, sinon le type de la pièce ; sans extension.
 * Un nom de scanner (« doc01657520260325093508-1.pdf ») ne se montre jamais.
 */
export function nomLisible(d, x) {
  const sans = (n) => String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').trim();
  const machine = (n) => /^(doc|scan|img|image|dsc|pxl|document|file|fichier)?[\s_-]*\d[\d_\s.-]{5,}$/i.test(sans(n)) || /^(img|dsc|pxl|scan)[\s_-]*\d{3,}/i.test(sans(n)) || !/[a-zà-ÿ]{2}/i.test(sans(n));
  if (x?.nom_propose) return sans(x.nom_propose);
  if (d?.nom && !machine(d.nom)) return sans(d.nom);
  return TYPES.find((t) => t.id === x?.type)?.titre || 'Pièce';
}

const isoDeDate = (t) => { const m = String(t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const dateAvenant = (d, etat) => isoDeDate(etat.docs?.[d.id]?.valeurs?.date_avenant?.valeur) || String(d.ajoute_le || '').slice(0, 10);
/** Pure : l'ordre des pièces du bail, les avenants devant le bail, le plus récent d'abord. */
export function ordreBail(a, b, etat = {}) {
  const avA = a.type === 'avenants';
  const avB = b.type === 'avenants';
  if (avA !== avB) return avA ? -1 : 1;
  if (avA && avB) return dateAvenant(b, etat).localeCompare(dateAvenant(a, etat));
  return 0;
}

/** Deux textes qui disent la même chose, aux espaces, accents, ponctuation et casse près. */
export const memeTexte = (a, b) => norm(a).replace(/ /g, '') === norm(b).replace(/ /g, '');

/** Une grille, case par case : la valeur montrée, son état, ses sources, l'alerte de la règle. */
function lireGrille(gid, brut, docs, ctx) {
  const grille = grilleDe(gid);
  const etat = brut.analyse_pieces || {};
  const types = TYPES.filter((t) => t.grille === gid).map((t) => t.id);
  // Sur le bail, un avenant modifie ce qu'il touche : il passe devant le bail, le plus récent d'abord (26 nov. 2026, Jules).
  // Ce qu'il ne dit pas reste lu dans le bail. Ailleurs, l'ordre des types.
  const pieces = docs.filter((d) => types.includes(d.type)).sort((a, b) => (gid === 'bail' ? ordreBail(a, b, etat) : 0) || types.indexOf(a.type) - types.indexOf(b.type));
  const enLecture = pieces.some((d) => ['en_attente', 'en_cours'].includes(d.extraction?.statut));
  const lignes = grille.criteres.map((c) => {
    const cle = `${gid}.${c.id}`;
    const humain = etat.cases?.[cle] || null;
    const sources = pieces
      .map((d) => {
        const v = etat.docs?.[d.id]?.valeurs?.[c.id];
        return v?.valeur ? { document_id: d.id, document_nom: d.nom, document_titre: d.titre, document_url: d.url, mime: d.mime, type: d.type, valeur: v.valeur, page: v.page, citation: v.citation, verifiee: v.verifiee ?? null, donnees: v.donnees || {} } : null;
      })
      .filter(Boolean)
      // La même pièce déposée deux fois, le même passage : une seule source (1er déc. 2026, Jules : « ça montre les mêmes
      // documents et le même passage »).
      .filter((s, i, tous) => EMPILEES.has(gid) || tous.findIndex((t) => norm(t.document_titre) === norm(s.document_titre) && memeTexte(t.citation || t.valeur, s.citation || s.valeur)) === i);
    // Une pièce lue après coup ne change pas une ligne qu'une autre pièce remplit déjà (10 nov. 2026, Jules : « analyser
    // ce document sans toucher aux autres lignes ») : elle remplit les lignes vides, et là où elle dit autre chose la
    // case demande un choix. Avant, la plus récente l'emportait (30 oct.).
    let retenue = (humain?.source && sources.find((s) => s.document_id === humain.source)) || sources[0] || null;
    // La page choisie à la main (menu « ··· », 5 déc. 2026) : l'œil ouvre la pièce retenue à cette page-là.
    if (retenue && humain?.page_main) {
      const i = sources.indexOf(retenue);
      retenue = { ...retenue, page: humain.page_main, page_main: true };
      sources[i] = retenue;
    }
    // Deux sources ne disent autre chose que si ni leur valeur ni leur passage ne se rejoignent (1er déc. 2026, Jules) :
    // « 1 200 € » et « 1200 € », ou deux lectures du même passage tournées autrement, disent la même chose.
    const differentes = sources.some((a) => sources.some((b) => !memeTexte(a.valeur, b.valeur) && !(a.citation && b.citation && memeTexte(a.citation, b.citation))));
    let statut;
    let valeur = null;
    if (humain?.statut === 'corrige') { statut = 'corrige'; valeur = humain.valeur; }
    else if (humain?.statut === 'verifie') { statut = 'verifie'; valeur = humain.valeur ?? retenue?.valeur ?? null; }
    else if (humain?.statut === 'introuvable') statut = 'introuvable';
    else if (retenue) { statut = 'ia'; valeur = EMPILEES.has(gid) ? sources.map((s) => s.valeur).join('\n') : retenue.valeur; }
    else if (!pieces.length) statut = 'manquant';
    else if (enLecture) statut = 'lecture';
    else if (pieces.every((d) => !d.extraction)) statut = 'non_lu';
    else statut = 'introuvable';
    // Une valeur vérifiée que la relecture contredit : on le dit, on ne la remplace pas.
    // Une ligne corrigée ou vérifiée à la main ne bouge pas ; une pièce qui dit autre chose se signale.
    const autre = (EMPILEES.has(gid) ? [retenue].filter(Boolean) : sources).find((s) => humain?.valeur && norm(s.valeur) !== norm(humain.valeur));
    const relue = ['verifie', 'corrige'].includes(humain?.statut) && autre ? autre.valeur : null;
    // La règle juge la valeur lue par l'IA. C'est la note de l'IA : ni le vert ni une valeur modifiée ne l'effacent,
    // seule la personne la retire dans la case Notes (30 oct. 2026, Jules).
    let alerte = null;
    if (retenue && statut !== 'introuvable') {
      const x = { texte: retenue.valeur, ...retenue.donnees };
      alerte = (GRILLES[gid] ? warnings(gid, c.id, x, ctx) : null) || alertesEnPlus(gid, c.id, x);
    }
    return {
      id: c.id, cle, libelle: c.libelle, format: c.format, regle: c.regle,
      statut, valeur, sources, retenue: retenue?.document_id || null,
      a_choisir: !EMPILEES.has(gid) && differentes && !humain?.source && !['corrige', 'introuvable'].includes(humain?.statut),
      relue, alerte, note: humain?.note || null, valeur_main: humain?.statut === 'corrige' ? humain.valeur : humain?.valeur_main || null,
      par: humain?.par || null, le: humain?.le || null, introuvable_par: humain?.statut === 'introuvable' ? humain.par : null,
    };
  });
  // Les lignes masquées depuis le menu « ··· » ne s'affichent plus (5 déc. 2026).
  for (let i = lignes.length - 1; i >= 0; i--) if (etat.cases?.[lignes[i].cle]?.masquee) lignes.splice(i, 1);
  // Les lignes ajoutées à la main : une valeur et une note libres, l'intitulé modifiable, aucune source.
  for (const p of lignesPersoDe(etat, gid)) {
    const cle = `${gid}.${p.id}`;
    const humain = etat.cases?.[cle] || null;
    const ok = humain?.statut === 'verifie' || humain?.statut === 'corrige';
    lignes.push({
      id: p.id, cle, libelle: p.libelle || '', format: '', regle: null, perso: true,
      statut: ok ? humain.statut : 'perso', valeur: ok ? humain.valeur : humain?.valeur_main ?? null,
      sources: [], retenue: null, a_choisir: false, relue: null, alerte: null,
      note: humain?.note || null, valeur_main: humain?.statut === 'corrige' ? humain.valeur : humain?.valeur_main || null,
      par: humain?.par || null, le: humain?.le || null,
    });
  }
  return { id: gid, titre: etat?.titres?.[gid] || grille.titre, titre_defaut: grille.titre, pieces: pieces.map((d) => ({ id: d.id, nom: d.nom, titre: d.titre || null, type: d.type, url: d.url || null, mime: d.mime || null, extraction: d.extraction })), lignes };
}

// --- Les lignes ajoutées à la main sous un tableau ----------------------------------------------------------
let compteurLignePerso = 0;
const nouvelIdPerso = () => `perso_${Date.now().toString(36)}_${(compteurLignePerso++).toString(36)}`;

/** Ajoute une ligne vide sous un tableau de l'analyse (Bail, Quittances, Copropriété, Diagnostics). */
export function ajouterLigne(dealId, grilleId, { libelle = '' } = {}) {
  if (!grillePersoOk(grilleId)) return { ok: false, error: 'Tableau inconnu.' };
  const id = nouvelIdPerso();
  const fait = majEtat(dealId, (etat) => {
    etat.lignes_perso = etat.lignes_perso || {};
    etat.lignes_perso[grilleId] = [...(etat.lignes_perso[grilleId] || []), { id, libelle: String(libelle || '').slice(0, 200) }];
  });
  return fait ? { ok: true, id } : { ok: false, error: 'Dossier introuvable' };
}

/**
 * Le titre d'un tableau, changé à la main (5 déc. 2026, Jules : « on doit pouvoir modifier le titre d'un tableau ») ;
 * vide, il revient à celui de la grille.
 */
export function renommerTableau(dealId, grilleId, titre) {
  if (!grillePersoOk(grilleId)) return { ok: false, error: 'Tableau inconnu.' };
  const t = String(titre ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const fait = majEtat(dealId, (etat) => {
    etat.titres = etat.titres || {};
    if (t) etat.titres[grilleId] = t; else delete etat.titres[grilleId];
  });
  return fait ? { ok: true, titre: t || null } : { ok: false, error: 'Dossier introuvable' };
}

/** Renomme l'intitulé d'une ligne ajoutée à la main. */
export function renommerLigne(dealId, grilleId, ligneId, libelle) {
  const fait = majEtat(dealId, (etat) => {
    const liste = etat.lignes_perso?.[grilleId];
    const l = liste?.find((x) => x.id === ligneId);
    if (!l) return false;
    l.libelle = String(libelle || '').slice(0, 200);
  });
  return fait ? { ok: true } : { ok: false, error: 'Ligne introuvable' };
}

/** Retire une ligne ajoutée à la main, avec sa valeur et sa note. */
export function supprimerLigne(dealId, grilleId, ligneId) {
  const fait = majEtat(dealId, (etat) => {
    const liste = etat.lignes_perso?.[grilleId];
    if (!liste?.some((x) => x.id === ligneId)) return false;
    etat.lignes_perso[grilleId] = liste.filter((x) => x.id !== ligneId);
    if (etat.cases) delete etat.cases[`${grilleId}.${ligneId}`];
  });
  return fait ? { ok: true } : { ok: false, error: 'Ligne introuvable' };
}

// --- Les résolutions des PV d'AG : un onglet par assemblée, une ligne par résolution ---------------------------
const texteCourt = (v, n) => (v == null ? null : nettoyer(v, n) || null);

/** Les résolutions lues d'un PV, nettoyées : le modèle peut rendre n'importe quoi dans `donnees`. */
export function resolutionsLues(donnees) {
  const liste = Array.isArray(donnees?.resolutions) ? donnees.resolutions : [];
  return liste.filter((r) => r && typeof r === 'object' && (r.nom || r.numero)).slice(0, 80).map((r) => ({
    numero: texteCourt(r.numero, 20),
    nom: texteCourt(r.nom, 300) || `Résolution ${texteCourt(r.numero, 20)}`,
    issue: ISSUES_RESOLUTION.includes(r.issue) ? r.issue : null,
    majorite: texteCourt(r.majorite, 60),
    tantiemes: texteCourt(r.tantiemes, 200),
    montant: Number.isFinite(Number(r.montant)) && r.montant !== null && r.montant !== '' ? Number(r.montant) : null,
    page: Number.isFinite(Number(r.page)) && Number(r.page) > 0 ? Math.round(Number(r.page)) : null,
    citation: texteCourt(r.citation, 400),
    ...(r.verifiee !== undefined ? { verifiee: r.verifiee } : {}),
  }));
}

// Le statut d'une résolution (30 oct. 2026, Jules) : « À vérifier » de base, ou « Vérifié », comme les grilles. Les
// statuts Important et Pas important d'avant se lisent « À vérifier ».
export const STATUTS_RESOLUTION = ['a_verifier', 'verifie'];

const anneeDe = (...textes) => {
  for (const t of textes) {
    const m = String(t || '').match(/\b(19|20)\d{2}\b/);
    if (m) return Number(m[0]);
  }
  return null;
};
const dateIsoDe = (t) => {
  const m = String(t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
};

/** Les assemblées lues, de la plus ancienne à la plus récente, chacune avec ses résolutions et leur statut. */
export function assembleesAG(brut, docs) {
  const etat = brut.analyse_pieces || {};
  const statuts = etat.resolutions || {};
  const ags = docs.filter((d) => d.type === 'pv_ag').map((d) => {
    const v = etat.docs?.[d.id]?.valeurs || {};
    const date = v.date_ag?.donnees?.date || v.date_ag?.valeur || null;
    const vus = new Set();
    const resolutions = resolutionsLues(v.resolutions?.donnees).map((r, i) => {
      let cle = `${d.id}:${r.numero ? norm(r.numero).replace(/ /g, '') || i + 1 : i + 1}`;
      if (vus.has(cle)) cle = `${cle}.${i + 1}`;
      vus.add(cle);
      const s = statuts[cle] || null;
      const verifiee = s?.statut === 'verifie';
      return { cle, ...r, statut: verifiee ? 'verifie' : 'a_verifier', par: verifiee ? s.par || null : null, le: verifiee ? s.le || null : null, cachee: !!s?.cachee };
    });
    return {
      document_id: d.id, document_nom: d.nom, document_titre: d.titre, document_url: d.url, mime: d.mime, extraction: d.extraction,
      date: dateIsoDe(date), annee: anneeDe(date, d.titre, d.nom),
      // Lu avant le 30 oct. : le PV n'a pas encore ses résolutions, une relecture les donne.
      lu_sans_resolutions: !!d.extraction && d.extraction.statut === 'fait' && !v.resolutions,
      resolutions,
    };
  });
  return ags.sort((a, b) => (a.date || `${a.annee || 9999}`).localeCompare(b.date || `${b.annee || 9999}`));
}

/**
 * Poser le statut d'une résolution, ou la cacher (30 oct. 2026, Jules : « un petit œil » au survol de sa case). `cle`
 * peut nommer tout un PV (son id seul) avec `{ cachee: false }` : toutes ses résolutions cachées reviennent.
 */
export function statuerResolution(dealId, cle, statut, user, { cachee } = {}) {
  if (statut != null && !STATUTS_RESOLUTION.includes(statut)) return { ok: false, error: 'Statut inconnu' };
  if (statut == null && typeof cachee !== 'boolean') return { ok: false, error: 'Rien à changer' };
  const docId = String(cle || '').split(':')[0];
  const toutLePV = !String(cle || '').includes(':');
  if (toutLePV && cachee !== false) return { ok: false, error: 'Résolution inconnue' };
  let erreur = null;
  const fait = majEtat(dealId, (etat) => {
    if (etat.docs[docId]?.type !== 'pv_ag') { erreur = 'Résolution inconnue'; return false; }
    etat.resolutions = etat.resolutions || {};
    const cles = toutLePV ? Object.keys(etat.resolutions).filter((c) => c.startsWith(`${docId}:`)) : [cle];
    for (const c of cles) {
      const r = { ...(etat.resolutions[c] || {}) };
      if (statut === 'verifie') Object.assign(r, { statut, par: user?.email || null, le: new Date().toISOString() });
      else if (statut === 'a_verifier') { delete r.statut; delete r.par; delete r.le; }
      if (cachee === true) r.cachee = true;
      else if (cachee === false) delete r.cachee;
      if (Object.keys(r).length) etat.resolutions[c] = r;
      else delete etat.resolutions[c];
    }
  });
  if (erreur) return { ok: false, error: erreur };
  if (!fait) return { ok: false, error: 'Dossier introuvable' };
  return { ok: true };
}

// La donnée lue retenue d'une case, quand elle vient d'une pièce (pas d'une correction).
function donneesDe(grilles, gid, cid) {
  const l = grilles[gid]?.lignes.find((x) => x.id === cid);
  if (!l || l.statut === 'corrige' || l.statut === 'introuvable') return { texte: l?.valeur || null };
  const s = l.sources.find((x) => x.document_id === l.retenue);
  return s ? { texte: l.valeur, ...s.donnees, _source: s } : { texte: l.valeur };
}

const sourceDe = (d, libelle) => (d._source ? { source: libelle, document_id: d._source.document_id, document_nom: d._source.document_nom, document_url: d._source.document_url, page: d._source.page, citation: d._source.citation } : { source: libelle });
const ouiNonDe = (d) => (typeof d.oui === 'boolean' ? d.oui : /^\s*oui/i.test(d.texte || '') ? true : /^\s*non/i.test(d.texte || '') ? false : null);
const periodiciteDe = (d) => (d.periodicite && d.periodicite !== 'inconnu' ? d.periodicite : /trimestr/i.test(d.texte || '') ? 'trimestriel' : /mensuel|par mois/i.test(d.texte || '') ? 'mensuel' : /annuel|par an/i.test(d.texte || '') ? 'annuel' : null);

/** Les croisements entre pièces : ils signalent l'écart et montrent chaque valeur ; l'analyste retient. */
export function croiser(grilles, lot = {}, decisions = {}) {
  const sortie = [];
  const pousser = (cle, libelle, onglet, valeurs, ecart, motif) => {
    if (valeurs.length < 2) return;
    sortie.push({ cle, libelle, onglet, valeurs, ecart, motif: ecart ? motif : null, retenu: decisions[cle]?.retenu || null, par: decisions[cle]?.par || null });
  };

  // Le loyer : fiche commerciale, bail (signature), quittances ramenées à l'année.
  const fiche = Number(val(lot.loyer_annuel_ht_hc)) || null;
  const bail = donneesDe(grilles, 'bail', 'loyer_signature');
  // Un loyer écrit « par mois » ou « par trimestre » se ramène à l'année.
  const parAn = (t) => (/mois|mensuel/i.test(String(t || '')) ? 12 : /trimestr/i.test(String(t || '')) ? 4 : 1);
  const bailAn = Number(bail.annuel_ht) || (nombreDe(bail.texte) ? nombreDe(bail.texte) * parAn(bail.texte) : null);
  const q = donneesDe(grilles, 'quittances', 'loyer_hc_ht');
  const qMontant = Number(q.montant) || nombreDe(q.texte);
  const qPer = periodiciteDe(q) || 'mensuel';
  const qAn = qMontant ? qMontant * (qPer === 'trimestriel' ? 4 : qPer === 'annuel' ? 1 : 12) : null;
  const loyers = [
    fiche ? { id: 'fiche', valeur: `${eur(fiche)} / an`, n: fiche, source: 'Fiche commerciale' } : null,
    bailAn ? { id: 'bail', valeur: `${eur(bailAn)} / an`, n: bailAn, ...sourceDe(bail, 'Bail') } : null,
    qAn ? { id: 'quittances', valeur: `${eur(qAn)} / an (${eur(qMontant)} ${qPer === 'trimestriel' ? 'par trimestre' : qPer === 'annuel' ? 'par an' : 'par mois'})`, n: qAn, ...sourceDe(q, 'Quittances') } : null,
  ].filter(Boolean);
  const ns = loyers.map((l) => l.n);
  const ecartLoyer = ns.length > 1 && Math.max(...ns) / Math.min(...ns) - 1 > 0.05;
  pousser('loyer', 'Loyer annuel HT HC', 'quittances', loyers.map(({ n, ...l }) => l), ecartLoyer, "Les pièces ne donnent pas le même loyer (plus de 5 % d'écart). Le loyer de signature peut différer du loyer actuel par l'indexation.");

  // La TVA : bail contre quittances.
  const tvaB = donneesDe(grilles, 'bail', 'tva');
  const tvaQ = donneesDe(grilles, 'quittances', 'tva');
  const tvas = [[tvaB, 'Bail', 'bail'], [tvaQ, 'Quittances', 'quittances']].map(([d, lib, id]) => (ouiNonDe(d) == null ? null : { id, valeur: ouiNonDe(d) ? 'Avec TVA' : 'Sans TVA', ...sourceDe(d, lib) })).filter(Boolean);
  pousser('tva', 'TVA sur le loyer', 'quittances', tvas, tvas.length > 1 && tvas[0].valeur !== tvas[1].valeur, 'Le bail et les quittances ne disent pas la même chose sur la TVA.');

  // La fréquence de paiement.
  const modeB = donneesDe(grilles, 'bail', 'mode_reglement');
  const pers = [[modeB, 'Bail', 'bail'], [q, 'Quittances', 'quittances']].map(([d, lib, id]) => { const p = d.texte ? periodiciteDe(d) : null; return p ? { id, valeur: p, ...sourceDe(d, lib) } : null; }).filter(Boolean);
  pousser('frequence', 'Fréquence de paiement', 'quittances', pers, pers.length > 1 && pers[0].valeur !== pers[1].valeur, 'Le bail et les quittances ne donnent pas la même fréquence.');

  // Le locataire : bail contre Kbis.
  const parties = donneesDe(grilles, 'bail', 'parties');
  const kbis = donneesDe(grilles, 'kbis', 'denomination');
  const locBail = parties.locataire || parties.texte;
  const loc = [locBail ? { id: 'bail', valeur: locBail, ...sourceDe(parties, 'Bail') } : null, kbis.texte ? { id: 'kbis', valeur: kbis.texte, ...sourceDe(kbis, 'Kbis') } : null].filter(Boolean);
  const a = norm(locBail).replace(/\b(sarl|sas|sasu|eurl|sa|sci|snc)\b/g, '').trim();
  const b = norm(kbis.texte).replace(/\b(sarl|sas|sasu|eurl|sa|sci|snc)\b/g, '').trim();
  pousser('locataire', 'Locataire', 'bail', loc, loc.length > 1 && !!a && !!b && !a.includes(b) && !b.includes(a), "Le locataire du bail n'est pas la société du Kbis.");

  return sortie;
}

/**
 * Les chiffres du simulateur que les autres onglets de l'analyse donnent (30 oct. 2026, Jules : « que les chiffres du
 * simulateur se remplissent automatiquement avec les données des autres pages ») : loyer, TVA, charges et taxe foncière
 * refacturées, montant de la taxe foncière, surface. Chaque chiffre dit d'où il vient. Le loyer retenu dans l'écart
 * gagne, sinon les quittances (le loyer d'aujourd'hui), sinon le bail.
 */
export function simulateurDesGrilles(grilles, brut = {}, ecarts = []) {
  const valeurs = {};
  const sources = {};
  const poser = (cle, v, source) => { if (v == null || v === '' || Number.isNaN(v)) return; valeurs[cle] = v; sources[cle] = source; };

  const loyer = ecarts.find((e) => e.cle === 'loyer');
  const retenu = loyer?.retenu && loyer.valeurs.find((v) => v.id === loyer.retenu);
  const bail = donneesDe(grilles, 'bail', 'loyer_signature');
  // Un loyer écrit « par mois » ou « par trimestre » se ramène à l'année.
  const parAn = (t) => (/mois|mensuel/i.test(String(t || '')) ? 12 : /trimestr/i.test(String(t || '')) ? 4 : 1);
  const bailAn = Number(bail.annuel_ht) || (nombreDe(bail.texte) ? nombreDe(bail.texte) * parAn(bail.texte) : null);
  const q = donneesDe(grilles, 'quittances', 'loyer_hc_ht');
  const qMontant = Number(q.montant) || nombreDe(q.texte);
  const qPer = periodiciteDe(q) || 'mensuel';
  const qAn = qMontant ? qMontant * (qPer === 'trimestriel' ? 4 : qPer === 'annuel' ? 1 : 12) : null;
  if (retenu) poser('loyerInitialHTHC', nombreDe(retenu.valeur), `${retenu.source} (retenu)`);
  else if (qAn) poser('loyerInitialHTHC', Math.round(qAn), 'Quittances');
  else if (bailAn) poser('loyerInitialHTHC', Math.round(bailAn), 'Bail');

  const tvaB = ouiNonDe(donneesDe(grilles, 'bail', 'tva'));
  const tvaQ = ouiNonDe(donneesDe(grilles, 'quittances', 'tva'));
  if (tvaB != null) poser('loyerSoumisTVA', tvaB, 'Bail');
  else if (tvaQ != null) poser('loyerSoumisTVA', tvaQ, 'Quittances');

  const charges = donneesDe(grilles, 'bail', 'charges');
  poser('chargesCoproRefacturables', typeof charges.copro_refacturee === 'boolean' ? charges.copro_refacturee : ouiNonDe(charges), 'Bail');
  const taxes = donneesDe(grilles, 'bail', 'taxes');
  poser('taxeFonciereRefacturable', typeof taxes.taxe_fonciere_refacturee === 'boolean' ? taxes.taxe_fonciere_refacturee : ouiNonDe(taxes), 'Bail');
  const tf = donneesDe(grilles, 'taxe_fonciere', 'montant');
  const tfMontant = Number(tf.montant) || nombreDe(tf.texte);
  if (tfMontant) poser('taxeFonciere', Math.round(tfMontant), 'Avis de taxe foncière');

  // La surface : celle de l'onglet Bien si quelqu'un l'a posée, sinon la première pièce qui la dit (bail, puis diagnostics).
  const main = brut.analyse_pieces?.cases?.['bien.surface'];
  const surfaceMain = main?.valeur ? nombreDe(main.valeur) : null;
  if (surfaceMain) poser('surface', surfaceMain, 'Onglet Bien');
  else {
    const docs = brut.analyse_pieces?.docs || {};
    for (const type of ['bail', 'diagnostics']) {
      const lue = Object.values(docs).find((x) => x?.type === type && x.valeurs?.bien_surface?.valeur);
      const m2 = lue && (Number(lue.valeurs.bien_surface.donnees?.m2) || nombreDe(lue.valeurs.bien_surface.valeur));
      if (m2) { poser('surface', m2, type === 'bail' ? 'Bail' : 'Diagnostics'); break; }
    }
  }
  return { valeurs, sources };
}

/** Tout ce que l'écran montre : emplacements, pièces à ranger, grilles case par case, écarts. */
export function lireAnalyse(dealId) {
  const brut = dealDe(dealId);
  if (!brut) return null;
  const docs = documentsDe(brut);
  const lot = brut.lots?.[0]?.lot || {};
  // Le contexte des règles des grilles : la fiche, puis ce que le bail et les quittances ont donné.
  const ctx = { loyer_fiche: Number(val(lot.loyer_annuel_ht_hc)) || null, debut: null, a_quittances: docs.some((d) => d.type === 'quittances'), periodicite_quittances: null, tva_bail: null, provision_bail: null };
  const premiere = {};
  for (const gid of ['bail', 'quittances']) premiere[gid] = lireGrille(gid, brut, docs, ctx);
  const ech = donneesDe(premiere, 'bail', 'echeance');
  if (ech.debut) ctx.debut = Date.parse(String(ech.debut).split('/').reverse().join('-')) || null;
  ctx.tva_bail = ouiNonDe(donneesDe(premiere, 'bail', 'tva'));
  ctx.periodicite_quittances = ctx.a_quittances ? periodiciteDe(donneesDe(premiere, 'quittances', 'loyer_hc_ht')) || 'inconnu' : null;
  const grilles = Object.fromEntries(GRILLES_LUES.map(({ id }) => [id, lireGrille(id, brut, docs, ctx)]));
  const ecarts = croiser(grilles, lot, brut.analyse_pieces?.ecarts || {});
  const assemblees = assembleesAG(brut, docs);
  // Le Recoupement (28 déc. 2026, Jules) : les pièces entre elles, calculé ici sans IA (recoupement.js).
  const recoupement = recouper({ grilles, lot, docs, etatDocs: brut.analyse_pieces?.docs || {}, assemblees, croises: ecarts, decisions: brut.analyse_pieces?.ecarts || {}, indices: indicesIlcGardes(), ajouts: brut.analyse_pieces?.recoupement_ajouts || [] });
  const aVoir = (onglet) =>
    // Les croisements ne s'affichent plus (29 oct. 2026, Jules) : ils ne comptent plus.
    GRILLES_LUES.filter((g) => g.onglet === onglet).reduce((n, g) => n + grilles[g.id].lignes.filter((l) => l.statut === 'ia' || l.a_choisir || l.relue).length, 0);
  return {
    emplacements: TYPES.map((t) => ({ id: t.id, titre: t.titre, lue: !!t.grille, attendus: t.attendus, documents: docs.filter((d) => d.type === t.id) })),
    a_ranger: docs.filter((d) => !d.type),
    grilles: GRILLES_LUES.map(({ id, onglet }) => ({ ...grilles[id], onglet })),
    ecarts,
    simulateur: simulateurDesGrilles(grilles, brut, ecarts),
    assemblees,
    // L'immeuble en 3D de l'onglet Copropriété (22 déc. 2026, Jules) : voir immeuble-3d.js, sans IA.
    immeuble: immeubleDe({ assemblees, quotePartTexte: grilles.rcp?.lignes.find((l) => l.id === 'quote_part')?.valeur || null, brut }),
    recoupement,
    a_voir: { ...Object.fromEntries(['bail', 'quittances', 'copropriete', 'diagnostics'].map((o) => [o, aVoir(o)])), recoupement: recoupement.a_voir },
    en_lecture: docs.filter((d) => ['en_attente', 'en_cours'].includes(d.extraction?.statut)).length,
    // Les cases tranchées de la grille Marché, calculée par l'écran à partir de la lecture du marché.
    cases_marche: Object.fromEntries(Object.entries(brut.analyse_pieces?.cases || {}).filter(([k]) => k.startsWith('marche.')).map(([k, v]) => [k.slice(7), v])),
  };
}

/**
 * Le geste de l'analyste sur une case : vérifier (la valeur montrée devient la sienne), corriger, dire
 * introuvable, retenir une pièce plutôt qu'une autre, noter, ou réinitialiser (retour à la lecture).
 */
export function deciderCase(dealId, grilleId, critereId, { action, valeur, source, note, main = false } = {}, user) {
  // L'onglet Bien a ses propres lignes (« bien.surface », « bien.vendeur »…) : modifiables comme les grilles.
  const grille = grilleDe(grilleId);
  // Bien et Marché (29 oct. 2026) ont leurs propres lignes, calculées ailleurs : toute ligne au bon format.
  const perso = lignesPersoDe(dealDe(dealId)?.analyse_pieces || {}, grilleId).some((p) => p.id === critereId);
  const connue = perso || (grilleId === 'bien' || grilleId === 'marche' ? /^[a-z_]{2,40}$/.test(String(critereId)) : !!grille?.criteres.some((c) => c.id === critereId));
  if (!connue) return { ok: false, error: 'Case inconnue' };
  const cle = `${grilleId}.${critereId}`;
  const signe = { par: user?.email || null, le: new Date().toISOString() };
  let erreur = null;
  const fait = majEtat(dealId, (etat) => {
    const original = etat.cases[cle];
    const avant = original || {};
    switch (action) {
      case 'verifier': {
        const v = String(valeur ?? '').trim();
        if (!v) { erreur = 'Rien à vérifier : la case est vide.'; return false; }
        // Une valeur saisie à la main passe en OK (`main`, 29 oct. 2026, Jules) et reste de côté pour le tour suivant
        // de l'état ; valider la lecture garde celle d'avant.
        etat.cases[cle] = { ...avant, ...signe, statut: 'verifie', valeur: v.slice(0, 2000), valeur_main: main ? v.slice(0, 2000) : avant.statut === 'corrige' ? avant.valeur : avant.valeur_main || null };
        break;
      }
      case 'corriger': {
        const v = String(valeur ?? '').trim();
        if (!v) { erreur = 'La valeur corrigée est vide.'; return false; }
        etat.cases[cle] = { ...avant, ...signe, statut: 'corrige', valeur: v.slice(0, 2000) };
        break;
      }
      case 'introuvable':
        etat.cases[cle] = { ...avant, ...signe, statut: 'introuvable', valeur: null };
        break;
      case 'retenir':
        // Retenir une autre pièce rend la case à la lecture de cette pièce, non vérifiée.
        etat.cases[cle] = { note: avant.note || null, ...signe, statut: null, valeur: null, source: source || null };
        break;
      case 'noter': {
        const t = String(note ?? '').trim().slice(0, 2000);
        etat.cases[cle] = { ...avant, note: t || null, ...(Object.keys(avant).length ? {} : signe) };
        break;
      }
      case 'exclure': {
        // Une source décochée sur une ligne de Marché (30 oct. 2026, Jules) : elle reste affichée, grisée, et ne compte plus.
        const src = String(source || '').slice(0, 60);
        if (!src) { erreur = 'Source inconnue'; return false; }
        const liste = new Set(avant.exclues || []);
        if (liste.has(src)) liste.delete(src); else liste.add(src);
        etat.cases[cle] = { ...avant, exclues: [...liste] };
        break;
      }
      // Le menu « ··· » d'une ligne du tableau (5 déc. 2026, Jules : « on peut supprimer la ligne, modifier la page
      // source ») : masquer retire la ligne du tableau (Annuler la rend) ; `page` change la page de la pièce retenue où
      // l'œil ouvre, vide pour revenir à celle lue.
      case 'masquer':
        etat.cases[cle] = { ...avant, masquee: true };
        break;
      case 'afficher': {
        const { masquee, ...reste } = avant;
        void masquee;
        if (Object.keys(reste).length) etat.cases[cle] = reste; else delete etat.cases[cle];
        break;
      }
      case 'page': {
        const brut = String(valeur ?? '').trim();
        const n = Number.parseInt(brut, 10);
        if (brut && !(n >= 1 && n <= 5000)) { erreur = 'Page inconnue.'; return false; }
        const { page_main, ...reste } = avant;
        void page_main;
        const suite = brut ? { ...reste, page_main: n } : reste;
        if (Object.keys(suite).length) etat.cases[cle] = suite; else delete etat.cases[cle];
        break;
      }
      case 'reinitialiser': {
        // La valeur saisie à la main reste de côté : un clic de plus sur l'état la remet (29 oct. 2026, Jules).
        const main = avant.statut === 'corrige' ? avant.valeur : avant.valeur_main || null;
        // La page choisie à la main reste aussi (5 déc. 2026).
        if (avant.note || main || avant.page_main) etat.cases[cle] = { note: avant.note || null, valeur_main: main, ...(avant.page_main ? { page_main: avant.page_main } : {}), par: avant.par, le: avant.le };
        else delete etat.cases[cle];
        break;
      }
      default:
        erreur = 'Geste inconnu';
        return false;
    }
    retenirVersion(etat, cle, original, user);
  });
  if (erreur) return { ok: false, error: erreur };
  if (!fait) return { ok: false, error: 'Dossier introuvable' };
  return { ok: true };
}

// Les versions du dossier (29 oct. 2026, Jules : « retour en arrière ou en avant à la version ») : chaque geste sur
// une case garde la case d'avant et celle d'après ; Annuler remet l'une, Rétablir l'autre. Un geste nouveau efface
// ce qu'on pouvait rétablir. Gardées sur le dossier, partagées par l'équipe, les 200 dernières.
const VERSIONS_MAX = 200;
function retenirVersion(etat, cle, avant, user) {
  const apres = etat.cases[cle] ?? null;
  if (JSON.stringify(avant ?? null) === JSON.stringify(apres)) return;
  etat.versions = [...(etat.versions || []), { cle, avant: avant ?? null, apres, par: user?.email || null, le: new Date().toISOString() }].slice(-VERSIONS_MAX);
  etat.a_retablir = [];
}

function poserCase(etat, cle, contenu) {
  if (contenu) etat.cases[cle] = contenu;
  else delete etat.cases[cle];
}

/** Revenir d'une version (`sens` : 'annuler' ou 'retablir'). */
export function changerDeVersion(dealId, sens) {
  let rien = false;
  const fait = majEtat(dealId, (etat) => {
    const depuis = sens === 'retablir' ? (etat.a_retablir || []) : (etat.versions || []);
    const v = depuis.at(-1);
    if (!v) { rien = true; return false; }
    poserCase(etat, v.cle, sens === 'retablir' ? v.apres : v.avant);
    if (sens === 'retablir') { etat.a_retablir = depuis.slice(0, -1); etat.versions = [...(etat.versions || []), v]; }
    else { etat.versions = depuis.slice(0, -1); etat.a_retablir = [...(etat.a_retablir || []), v]; }
  });
  if (rien) return { ok: false, error: sens === 'retablir' ? 'Rien à rétablir.' : 'Rien à annuler.' };
  if (!fait) return { ok: false, error: 'Dossier introuvable' };
  return { ok: true };
}

/** Combien de versions on peut défaire et refaire. */
export function versionsDe(dealId) {
  const etat = dealDe(dealId)?.analyse_pieces || {};
  return { annuler: (etat.versions || []).length, retablir: (etat.a_retablir || []).length };
}

/** La valeur retenue d'un écart (`fiche`, `bail`, `quittances`, `kbis`), ou rien pour rouvrir. */
export function deciderEcart(dealId, cle, retenu, user) {
  const fait = majEtat(dealId, (etat) => {
    if (retenu) etat.ecarts[cle] = { retenu: String(retenu).slice(0, 40), par: user?.email || null, le: new Date().toISOString() };
    else delete etat.ecarts[cle];
  });
  return fait ? { ok: true } : { ok: false, error: 'Dossier introuvable' };
}

/**
 * Une chose à vérifier dans les pièces, ajoutée au recoupement depuis la commande en bas (28 déc. 2026, Jules) : le mot
 * seul est gardé sur le dossier, la recherche se refait à chaque lecture (recoupement.js, sans IA). `retirer` l'enlève.
 */
export function verifierDansLesPieces(dealId, mot, { retirer = false } = {}) {
  const m = String(mot || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!m) return { ok: false, error: 'Tapez ce que vous voulez vérifier' };
  const cle = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fait = majEtat(dealId, (etat) => {
    const liste = (etat.recoupement_ajouts || []).filter((x) => cle(x) !== cle(m));
    etat.recoupement_ajouts = retirer ? liste : [...liste, m].slice(-20);
  });
  return fait ? { ok: true, ajouts: fait.recoupement_ajouts } : { ok: false, error: 'Dossier introuvable' };
}

/** Les pièces à relire pour une case : celles de son emplacement. */
export function piecesDeLaGrille(dealId, grilleId) {
  const brut = dealDe(dealId);
  const types = TYPES.filter((t) => t.grille === grilleId).map((t) => t.id);
  return Object.entries(brut?.analyse_pieces?.docs || {}).filter(([, d]) => types.includes(d.type)).map(([id]) => id);
}

// --- Une question libre sur la pièce ouverte, comme dans Gemini ---------------------------------------------
export async function poserQuestion(dealId, docId, question, { uploadDir, user, lire = lireParDefaut } = {}) {
  const q = String(question || '').trim().slice(0, 1000);
  if (!q) return { ok: false, error: 'La question est vide.' };
  const { chargerPiece } = await import('./espace.js');
  const piece = chargerPiece(dealId, docId, uploadDir);
  if (!piece) return { ok: false, error: 'Pièce introuvable' };
  if (!piece.buffer) return { ok: false, error: "Le fichier n'est plus sur le serveur : déposez-le à nouveau." };
  const contexte = dealDe(dealId)?.analyse_pieces?.docs?.[docId]?.contexte || null;
  const prompt = [
    `Question d'un analyste sur ce document : « ${q} »`,
    contexte ? `Ce que l'analyste sait de cette pièce : « ${contexte} »` : null,
    `Réponds à partir de CE document seulement, en français, court et précis. Si le document ne répond pas, dis-le.`,
    `Donne la page où se lit la réponse (les marques « --- page N --- » la donnent quand elles sont là) et la phrase exacte du document qui la prouve, recopiée mot pour mot.`,
    `Réponds UNIQUEMENT en JSON : {"reponse": "...", "page": 3, "citation": "..."}`,
  ].filter(Boolean).join('\n');
  const { mesurer } = await import('../llm-couts.js');
  const { resultat } = await mesurer({ operation: 'question sur une pièce', par: user?.email || null, sur: dealId, libelle: piece.nom }, () =>
    lire({ buffer: piece.buffer, mimetype: piece.mimetype || 'application/pdf', nom: piece.nom, prompt })
  );
  const texte = String(resultat || '');
  let r = {};
  try { r = JSON.parse(texte.slice(texte.indexOf('{'), texte.lastIndexOf('}') + 1)); } catch { r = { reponse: texte.trim() }; }
  const page = Number(r.page) > 0 ? Math.round(Number(r.page)) : null;
  const citation = nettoyer(r.citation, 400) || null;
  const pages = await pagesDe(piece);
  const preuve = pages ? trouverPage(pages, citation, page) : { page, verifiee: null };
  const entree = { question: q, reponse: String(r.reponse || '').trim().slice(0, 4000) || "Pas de réponse.", citation, ...preuve, par: user?.email || null, le: new Date().toISOString() };
  majEtat(dealId, (etat) => {
    const d = etat.docs[docId] || (etat.docs[docId] = { type: null, valeurs: {}, questions: [] });
    d.questions = [entree, ...(d.questions || [])].slice(0, 20);
  });
  return { ok: true, ...entree };
}

// --- L'onglet Bien, nourri par les pièces ---------------------------------------------------------------------
const CATEGORIE_BIEN = { bail: 'Bail commercial', avenants: 'Avenants', taxe_fonciere: 'Taxe foncière', kbis: 'Kbis', diagnostics: 'Diagnostics', rcp: 'Règlement de copropriété', quittances: 'Quittances', pv_ag: "PV d'AG copro" };

/**
 * Les pièces lues, mises au format des lignes de la matrice que l'onglet Bien sait lire (server/deal/bien-analyse.js) :
 * une ligne par pièce, ses cellules adresse, surface, parties, taxe foncière, destination, procédures. Rien si
 * aucune pièce n'a encore été lue.
 */
export function lignesBienDesPieces(brut) {
  const docs = brut?.analyse_pieces?.docs || {};
  const sortie = [];
  for (const d of brut?.documents_espace || []) {
    const x = docs[d.id];
    if (!x?.type || !x.valeurs || x.extraction?.statut !== 'fait') continue;
    const v = (id) => (x.valeurs[id]?.valeur ? x.valeurs[id] : null);
    const cel = (c, texte = c?.valeur) => (c && texte ? { reponse: texte, page: c.page || null, citation: c.citation || null } : null);
    const cellules = {};
    const poser = (col, c) => { if (c) cellules[col] = c; };
    poser('adresse', cel(v('bien_adresse')) || cel(v('local')));
    const surf = v('bien_surface');
    poser('surface', surf ? cel(surf, surf.donnees?.m2 ? `${surf.donnees.m2} m² · ${surf.valeur}` : surf.valeur) : null);
    const parties = [v('bien_bailleur') && `Bailleur : ${v('bien_bailleur').valeur}`, v('bien_proprietaire') && `Propriétaire : ${v('bien_proprietaire').valeur}`, (x.type === 'bail' && v('parties')) && `Preneur : ${v('parties').donnees?.locataire || v('parties').valeur}`, x.type === 'kbis' && v('denomination') && `Preneur : ${v('denomination').valeur}${v('capital') ? `, capital ${v('capital').valeur}` : ''}`].filter(Boolean);
    const sourceParties = v('bien_bailleur') || v('bien_proprietaire') || v('parties') || v('denomination');
    poser('parties', parties.length ? cel(sourceParties, parties.join(' ; ')) : null);
    poser('taxe_fonciere', cel(v('montant')));
    poser('destination', cel(v('destination')));
    poser('procedures', cel(v('procedure')));
    poser('creation', cel(v('immatriculation')));
    if (Object.keys(cellules).length) sortie.push({ document_id: d.id, document_nom: d.nom, document_url: d.url, categorie: CATEGORIE_BIEN[x.type] || d.categorie || '', cellules });
  }
  return sortie;
}

