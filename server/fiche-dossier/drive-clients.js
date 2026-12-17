// Le Drive des clients dans leur historique (17 déc. 2026, Jules : « va dans mon dossier Drive, va voir chaque client, les
// offres qu'on a faites, etc., et mets-les dans l'historique de chaque client dans la plateforme ; ceux qui ne sont pas
// créés, tu les crées ; je ne veux pas que ça coûte d'argent »).
//
// Sans IA, rien que le Drive et Twenty (gratuits) :
//   1. l'aperçu : le dossier choisi est parcouru une fois ; chaque sous-dossier du premier niveau est un client, rapproché
//      d'un client de Twenty par son nom (« Thiriet Bruno » = « Bruno Thiriet ») ; chaque document est rangé par son nom
//      (une LOI ou une offre, un compromis, un mandat…). Rien ne s'écrit : l'écran montre qui est trouvé, qui sera créé,
//      et ce qui ira dans chaque historique ;
//   2. l'import : un client introuvable est créé dans Twenty (groupe « Stand-by / archivée » : un client qu'on ne voit plus
//      que dans le Drive n'est pas un client en cours) ; chaque document devient une ligne datée de l'Historique de sa fiche,
//      marquée importée, avec son chemin dans le Drive. Un document n'entre qu'une fois : relancer ne double rien.

import { Records, Meta } from '../db.js';
import { fiche } from './modele.js';

const CLE_META = 'drive-clients.apercu';
const GROUPE_NOUVEAU = 'CLIENTS_STAND_BY_ARCHIVEE';

const sansAccents = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
// Les mots qui ne disent pas qui est le client.
const VIDES = new Set(['m', 'mr', 'mme', 'mlle', 'monsieur', 'madame', 'et', 'de', 'du', 'la', 'le', 'les', 'des', 'sci', 'sas', 'sarl', 'client', 'clients', 'famille', 'dossier', 'projet', 'm.']);

/** Pure : les mots d'un nom de personne, en minuscules, sans accents ni civilités. */
export function motsDuNom(nom) {
  return [...new Set(sansAccents(nom).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((m) => m.length >= 2 && !VIDES.has(m) && !/^\d+$/.test(m)))];
}

/** Pure : le nom d'un client de Twenty (texte, ou prénom et nom). */
export const nomTwenty = (c) => (typeof c?.name === 'string' ? c.name : [c?.name?.firstName, c?.name?.lastName].filter(Boolean).join(' ')).trim();

/**
 * Pure : le client de Twenty d'un nom de dossier. Les mots du plus court sont tous dans l'autre ; un seul client doit
 * répondre (deux clients possibles : on ne choisit pas).
 * @returns {{ client: object|null, ambigus: object[] }}
 */
export function rapprocher(nomDossier, clients = []) {
  const d = motsDuNom(nomDossier);
  if (!d.length) return { client: null, ambigus: [] };
  const exacts = [];
  const proches = [];
  for (const c of clients) {
    const m = motsDuNom(nomTwenty(c));
    if (!m.length) continue;
    const memes = d.length === m.length && d.every((x) => m.includes(x));
    if (memes) { exacts.push(c); continue; }
    const [court, long] = d.length <= m.length ? [d, m] : [m, d];
    // Un seul mot (le nom de famille) ne suffit que s'il est assez long pour ne pas être un prénom courant ailleurs.
    if (court.every((x) => long.includes(x)) && (court.length >= 2 || court[0].length >= 4)) proches.push(c);
  }
  const l = exacts.length ? exacts : proches;
  return l.length === 1 ? { client: l[0], ambigus: [] } : { client: null, ambigus: l };
}

// Ce qu'un document est, d'après son nom et son chemin, dans l'ordre : la première règle qui répond.
const SORTES = [
  ['Offre', /\bloi\b|lettres? d.?intention|\boffres?\b|\bpropositions?\b/],
  ['Compromis', /compromis|promesse/],
  ['Acte', /\bactes?\b|authentique/],
  ['Mandat', /mandat|lettre de mission/],
  ['Financement', /financement|\bbanque\b|\bpr[eê]t\b|accord de principe|simulation|capacit[eé] d.?emprunt/],
  ['Projet présenté', /pr[eé]sentation|\bteaser\b|\bprojet\b|\bdossier d.?investissement\b|\bpitch\b/],
  ['Stratégie', /strat[eé]gie|d[eé]couverte|compte[- ]rendu|\bcr\b|\bvisio\b|questionnaire/],
  ['Bail', /\bbail\b|\bbaux\b|avenant/],
  ['Pièce du client', /\bcni\b|identit[eé]|passeport|avis d.?imp[oô]sition|\bkbis\b|\bstatuts\b|\brib\b|justificatif|bulletin|fiche de paie|bilan/],
];

/** Pure : la sorte d'un document (« Offre », « Compromis »…), « Document » à défaut. */
export function sorteDuDocument(nom, chemin = '') {
  const t = sansAccents(`${chemin} / ${nom}`).toLowerCase();
  const n = sansAccents(nom).toLowerCase();
  // Le nom du fichier d'abord, le chemin ensuite : « Offres/CNI.pdf » est une pièce, pas une offre.
  for (const [sorte, re] of SORTES) if (re.test(n)) return sorte;
  for (const [sorte, re] of SORTES) if (re.test(t)) return sorte;
  return 'Document';
}

const IGNORES = /^image\/|^video\/|^audio\/|shortcut|application\/vnd\.google-apps\.folder/;
const sansExtension = (n) => String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').trim();

/**
 * Pure : l'aperçu, à partir du contenu du dossier (`contenuDossier`) et des clients de Twenty.
 * @returns {{ clients: Array<{ dossier, twenty_id, nom, statut: 'trouve'|'a_creer'|'ambigu', ambigus, documents }>, hors_client: number, ignores: number }}
 */
export function construireApercu(contenu, clientsTwenty = []) {
  const parDossier = new Map();
  let horsClient = 0;
  let ignores = 0;
  for (const f of contenu.fichiers || []) {
    const [premier, ...reste] = String(f.chemin || '').split('/');
    if (!premier) { horsClient += 1; continue; }
    if (IGNORES.test(f.mime || '')) { ignores += 1; continue; }
    if (!parDossier.has(premier)) parDossier.set(premier, []);
    parDossier.get(premier).push({ drive_id: f.drive_id, nom: f.nom, sorte: sorteDuDocument(f.nom, reste.join('/')), chemin: [contenu.dossier?.nom, f.chemin].filter(Boolean).join('/'), le: f.cree_le || f.modifie_le || null, url: f.url || null });
  }
  const clients = [...parDossier.entries()].map(([dossier, documents]) => {
    const { client, ambigus } = rapprocher(dossier, clientsTwenty);
    documents.sort((a, b) => String(a.le || '').localeCompare(String(b.le || '')));
    return {
      dossier,
      twenty_id: client?.id || null,
      nom: client ? nomTwenty(client) : dossier.trim(),
      statut: client ? 'trouve' : ambigus.length ? 'ambigu' : 'a_creer',
      ambigus: ambigus.slice(0, 4).map((c) => ({ id: c.id, nom: nomTwenty(c) })),
      documents,
    };
  }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return { clients, hors_client: horsClient, ignores };
}

/** Pure : la ligne d'historique d'un document. */
export const titreDuDocument = (d) => `${d.sorte} : ${sansExtension(d.nom)}`;

/**
 * Écrit les documents d'un client dans l'historique de sa fiche ; un document déjà importé est passé.
 * @returns {number} le nombre de lignes écrites
 */
export function ecrireHistorique(cle, nom, documents, par) {
  const f = fiche(cle, { nom, genre: 'client' });
  let n = 0;
  for (const d of documents) {
    const k = `drive:${d.drive_id}`;
    if (Records.findBy('EntreeDossier', 'entree_cle', k)) continue;
    const le = d.le || new Date().toISOString();
    const titre = titreDuDocument(d);
    const note = Records.create('NoteDossier', { etat: 'rangee', texte: titre, par, le, liens: [{ cle: f.cle, genre: 'client', nom }], importe: true, source: { genre: 'drive', lieu: d.chemin, url: d.url }, proposition: { titre } });
    const commun = { fiche_cle: f.cle, note_id: note.id, par, le, source: 'drive', importe: true, raison: null };
    Records.create('EntreeDossier', { ...commun, genre: 'evenement', texte: titre, ordre: 0, arrive_le: String(le).slice(0, 10), entree_cle: k });
    Records.create('EntreeDossier', { ...commun, genre: 'precision', texte: `Dans le Drive : ${d.chemin}/${d.nom}`, ordre: 1 });
    n += 1;
  }
  return n;
}

// ---------------------------------------------------------------------------
// L'état, gardé entre deux visites de l'écran (l'aperçu peut prendre une minute sur un gros Drive).
// ---------------------------------------------------------------------------

let travail = null; // la promesse en cours
// Un travail coupé par un redémarrage n'est plus « en cours » : on peut le relancer.
export const etat = () => {
  let e = null;
  try { e = JSON.parse(Meta.get(CLE_META)) || null; } catch { e = null; }
  return e && e.en_cours && !travail ? { ...e, en_cours: false, interrompu: true } : e;
};
const noter = (e) => { Meta.set(CLE_META, JSON.stringify(e)); return e; };

/** Le compte qui lit le Drive : celui de la personne s'il voit le Drive partagé, sinon un compte de Jules qui le voit. */
async function compteLecteur(email) {
  const D = await import('../google-drive.js');
  return (await D.compteDriveEffectif(email)).email;
}

/** Trouve le dossier (lien, identifiant ou nom), le parcourt et prépare l'aperçu, en fond. */
export function lancerApercu(texte, user) {
  if (travail) return etat();
  const debut = noter({ etape: 'apercu', en_cours: true, demande: String(texte || '').trim(), par: user.email, le: new Date().toISOString() });
  travail = (async () => {
    const D = await import('../google-drive.js');
    const { lister } = await import('../twenty.js');
    const compte = await compteLecteur(user.email);
    let id = D.idDeDossier(debut.demande);
    if (!id) {
      const l = await D.listerDossiers(compte, { recherche: debut.demande || 'Clients', limite: 20 });
      const meme = l.filter((x) => sansAccents(x.nom).toLowerCase() === sansAccents(debut.demande || 'Clients').toLowerCase());
      if (meme.length !== 1) return noter({ ...debut, en_cours: false, choix: (meme.length ? meme : l).slice(0, 12), erreur: l.length ? 'Plusieurs dossiers répondent : choisissez le bon, ou collez son lien.' : 'Aucun dossier de ce nom dans le Drive.' });
      id = meme[0].id;
    }
    const contenu = await D.contenuDossier(compte, id, { maxFichiers: 6000, profondeur: 6 });
    const clients = (await lister('clientsListe', { limite: 5000 })).filter((c) => !c.deletedAt);
    const a = construireApercu(contenu, clients);
    return noter({ ...debut, en_cours: false, dossier: contenu.dossier, tronque: contenu.tronque, compte, ...a });
  })().catch((e) => noter({ ...debut, en_cours: false, erreur: e?.message || String(e) })).finally(() => { travail = null; });
  return debut;
}

/** L'import de l'aperçu gardé : les clients à créer dans Twenty, puis les historiques. Les ambigus sont passés. */
export function lancerImport(user) {
  const a = etat();
  if (travail) return a;
  if (!a?.clients?.length || a.en_cours) throw Object.assign(new Error("Faites d'abord l'aperçu."), { status: 400 });
  noter({ ...a, etape: 'import', en_cours: true, import: { crees: 0, lignes: 0, clients: 0, erreurs: [] } });
  travail = (async () => {
    const { ajouter } = await import('../crm/ecran.js');
    const bilan = { crees: 0, lignes: 0, clients: 0, erreurs: [] };
    const clients = [...a.clients];
    for (const c of clients) {
      if (c.statut === 'ambigu' || !c.documents.length) continue;
      try {
        if (!c.twenty_id) {
          const r = await ajouter(user.email, 'clients', c.nom, { groupe: GROUPE_NOUVEAU });
          c.twenty_id = r?.fiche?.id || null;
          if (!c.twenty_id) throw new Error('Twenty n\'a pas rendu la fiche créée.');
          c.statut = 'cree';
          bilan.crees += 1;
        }
        const n = ecrireHistorique(`twenty:clients:${c.twenty_id}`, c.nom, c.documents, user.email);
        bilan.lignes += n;
        if (n) bilan.clients += 1;
      } catch (e) {
        bilan.erreurs.push(`${c.nom} : ${e?.message || e}`);
      }
      noter({ ...a, clients, etape: 'import', en_cours: true, import: bilan });
    }
    try { (await import('../dashboard-equipe.js')).oublierClients(); } catch { /* la liste se relira dans deux minutes */ }
    return noter({ ...a, clients, etape: 'import', en_cours: false, import: bilan, fini_le: new Date().toISOString() });
  })().catch((e) => noter({ ...etat(), en_cours: false, erreur: e?.message || String(e) })).finally(() => { travail = null; });
  return etat();
}
