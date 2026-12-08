// Une data room transférée à sourcing@, rangée dans le Drive du bien (1er déc. 2026, Jules : « transférer à sourcing, lui
// dire rentre cette data room dans le dossier Drive ; il faut que ça les range dans des sous-dossiers : PV, copropriété,
// diagnostics, bail… Ça lui répond par mail : j'ai bien mis les pièces dans le Drive, avec un lien »).
//
// Rien n'entre dans la plateforme : la Data Room se remplit ensuite par « Importer depuis Google Drive », après que
// l'équipe a regardé le Drive. Le dossier du bien est dans « Klocka Projets » (Jules, même jour : « ça a mis le projet dans
// klocka instagram poste ; je veux que ça crée un dossier dans Klocka Projets au format Adresse - Ville ») :
//   1. le Drive déjà retenu du dossier Klocka reconnu ;
//   2. sinon, dans Klocka Projets, le dossier dont le nom porte l'adresse et la ville du bien ;
//   3. sinon, il y est créé : « 12 rue Foch - Lorient ».
// L'adresse et la ville sont celles du dossier Klocka reconnu, sinon celles que les pièces donnent (le bail d'abord).
// Chaque pièce est lue par Sonnet 5.5, nommée (« Bail commercial - SARL RIMEL - 16.03.2026.pdf ») et posée dans le
// sous-dossier de sa famille ; une pièce de même nom déjà là n'est pas redéposée.

import { Records } from '../db.js';
import { assemblerNom } from './data-room.js';
import { suggestion } from './analyse-pieces.js';

// La lecture de chaque pièce (1er déc. 2026, Jules : « c'est très important que ça aille bien regarder chaque document et
// le mettre dans le bon sous-dossier ; un bon modèle ») : Sonnet 5.5, jusqu'à quatre pages de texte, et les sous-dossiers
// décrits ; un scan est lu en entier par le modèle.
// Haiku 5.5 depuis le 2 déc. 2026 (Jules : « un modèle moins coûteux que Sonnet ») : vingt fois moins cher, assez pour
// dire ce qu'est une pièce et lire une adresse.
const MODELE = 'claude-haiku-5-5';
// Les sous-dossiers sans numéro (1er déc. 2026, Jules : « je ne veux pas que ça les numérote, juste Copropriété, Bail,
// Plans… »).
const FAMILLES = [
  ['bail', 'Bail', 'le bail commercial lui-même, son renouvellement, une cession de bail'],
  ['avenants', 'Bail', 'un avenant au bail, un protocole modifiant le bail, une lettre de révision du loyer'],
  ['quittances', 'Quittances', "quittances et avis d'échéance de loyer, appels de loyer, relevés de compte locataire"],
  ['pv_ag', "PV d'AG", "procès-verbaux d'assemblée générale de copropriété, convocations à une AG"],
  ['rcp', 'Copropriété', 'règlement de copropriété, état descriptif de division, modificatifs, carnet d\'entretien, appels de charges du syndic, pré-état daté'],
  ['diagnostics', 'Diagnostics', 'DPE, amiante, plomb, termites, électricité, gaz, ERP/état des risques, DTA, audit énergétique'],
  ['taxe_fonciere', 'Fiscalité et société', 'avis de taxe foncière, impôts du bien'],
  ['kbis', 'Fiscalité et société', 'Kbis, statuts, liasse fiscale, bilans du locataire ou de la société'],
  ['fiche', 'Fiche du bien', "fiche commerciale, plaquette, annonce, présentation de l'agent"],
  ['photos', 'Photos', 'photos du local, de la façade, de la rue'],
  ['plans', 'Plans', 'plans du local, cadastre, plans de masse'],
  ['autre', 'Autres pièces', "tout le reste : permis de construire, titre de propriété, assurance, contrats, courriers…"],
];
const consigneDrive = (nom) => [
  `Une data room d'un investissement en murs commerciaux est rangée dans le Google Drive du bien. Voici la pièce « ${nom} ».`,
  `Regarde-la vraiment (son titre, ses parties, ce qu'elle établit), pas seulement son nom de fichier, et choisis son "type" parmi :`,
  ...FAMILLES.map(([id, , quoi]) => `- ${id} : ${quoi}`),
  `Puis de quoi la nommer proprement :`,
  `- "intitule" : ce qu'est le document, court, avec les mots du métier (« Bail commercial », « Avenant n°2 au bail », « PV d'AG », « Règlement de copropriété », « DPE », « Permis de construire »…) ;`,
  `- "precision" : ce qui la distingue des autres pièces, cinq mots au plus (le locataire d'un bail, le type d'un diagnostic, l'année d'une AG) ; chaîne vide si rien d'utile ;`,
  `- "date" : la date qui la situe, JJ.MM.AAAA, « mois AAAA » pour une quittance, « AAAA » pour un avis d'impôt ; chaîne vide si elle n'en dit pas.`,
  `- "adresse" : le numéro et la voie du local commercial dont parle la pièce (« 12 rue Foch »), sans code postal ni ville ; pas l'adresse d'une partie, d'un notaire ou d'un syndic ; chaîne vide si la pièce ne la donne pas ;`,
  `- "ville" : la commune de ce local, avec ses majuscules d'usage (« Lorient », « Saint-Nazaire ») ; chaîne vide si la pièce ne la donne pas ;`,
  `- "adresse_preuve" : la phrase de la pièce où se lit cette adresse, mot pour mot, 200 caractères au plus (« Désignation : un local commercial sis 12 rue Foch… ») ; chaîne vide sans adresse.`,
  `N'invente rien.`,
].join('\n');
const SCHEMA_DRIVE = { type: 'object', properties: { type: { type: 'string', enum: FAMILLES.map(([id]) => id) }, intitule: { type: 'string' }, precision: { type: 'string' }, date: { type: 'string' }, adresse: { type: 'string' }, ville: { type: 'string' }, adresse_preuve: { type: 'string' } }, required: ['type', 'intitule', 'precision', 'date', 'adresse', 'ville', 'adresse_preuve'] };
/** Pure : le sous-dossier d'un type. */
export const sousDossierDe = (type) => (FAMILLES.find(([id]) => id === type) || FAMILLES[FAMILLES.length - 1])[1];

/** Les `n` premières pages d'un PDF, en PDF ; le PDF entier s'il ne se découpe pas. */
async function premieresPages(buffer, n) {
  try {
    const { PDFDocument } = await import('pdf-lib');
    const source = await PDFDocument.load(buffer, { ignoreEncryption: true });
    if (source.getPageCount() <= n) return buffer;
    const pdf = await PDFDocument.create();
    const pages = await pdf.copyPages(source, [...Array(n).keys()]);
    for (const pg of pages) pdf.addPage(pg);
    return Buffer.from(await pdf.save());
  } catch {
    return buffer;
  }
}

/** Une promesse bornée : au-delà de `ms`, elle échoue (la pièce se range alors par son nom). */
const borne = (promesse, ms, quoi) => Promise.race([promesse, new Promise((_, ko) => setTimeout(() => ko(new Error(`${quoi} : plus de ${Math.round(ms / 1000)} s`)), ms).unref?.())]);
// Une minute au plus pour tout le geste (1er déc. 2026, Jules : « je veux que le processus prenne une minute au maximum ») :
// toutes les pièces lues en même temps, 35 s pour la lecture ; une pièce pas lue à temps se range d'après son nom.
const DELAI_LECTURE_MS = 35_000;

export async function classerPourDrive({ buffer, mime, nom }) {
  const prompt = consigneDrive(nom);
  // Une image se lit aussi (1er déc. 2026 : « avenant bail .png », un document photographié, partait dans Photos) ; seule
  // une image que le modèle ne lit pas (HEIC) reste une photo.
  if (/\.heic$/i.test(nom || '') || /heic/i.test(mime || '')) return { type: 'photos' };
  if (/^image\//i.test(mime || '') || /\.(png|jpe?g|webp|gif)$/i.test(nom || '')) {
    const { generateFromDocument } = await import('../llm.js');
    const m = /^image\/(jpeg|png|gif|webp)$/i.test(mime || '') ? mime : /\.png$/i.test(nom) ? 'image/png' : /\.webp$/i.test(nom) ? 'image/webp' : /\.gif$/i.test(nom) ? 'image/gif' : 'image/jpeg';
    const brut = String(await generateFromDocument({ buffer, mimetype: m, nom, modele: MODELE, prompt: `${prompt}\nUne photo du local, de la façade ou de la rue est de type "photos" ; un document photographié ou scanné prend le type du document.\nRéponds UNIQUEMENT en JSON : {"type": "...", "intitule": "...", "precision": "...", "date": "...", "adresse": "...", "ville": "...", "adresse_preuve": "..."}` }) || '');
    return JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1));
  }
  if (mime === 'application/pdf') {
    const { coucheTexteDuPdf } = await import('./ingest.js');
    const { pagesDuTexte } = await import('./analyse-pieces.js');
    const couche = await coucheTexteDuPdf(buffer).catch(() => null);
    if (couche) {
      const debut = pagesDuTexte(couche.texte).slice(0, 3).join('\n').slice(0, 10000);
      const { invokeLLM } = await import('../llm.js');
      return invokeLLM({ prompt: `Texte de la pièce (trois premières pages) :\n${debut}\n\n${prompt}`, response_json_schema: SCHEMA_DRIVE, modele: MODELE, max_tokens: 2000 });
    }
  }
  if (!/pdf|word|officedocument|text\/|rtf|opendocument/i.test(mime || '')) return null;
  const { generateFromDocument } = await import('../llm.js');
  // Un scan : ses quatre premières pages suffisent à dire ce qu'il est, et un PDF de cent pages ne bloque plus tout.
  const lu = mime === 'application/pdf' ? await premieresPages(buffer, 3) : buffer;
  const brut = String(await generateFromDocument({ buffer: lu, mimetype: mime, nom, modele: MODELE, prompt: `${prompt}\nRéponds UNIQUEMENT en JSON : {"type": "...", "intitule": "...", "precision": "...", "date": "...", "adresse": "...", "ville": "...", "adresse_preuve": "..."}` }) || '');
  return JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1));
}

/** Le compte Google de l'équipe qui a le Drive : celui de la personne d'abord. */
export async function compteDrive(email) {
  const { comptesEquipe } = await import('../google-oauth.js');
  const comptes = comptesEquipe().filter((a) => a.peut_drive);
  const voulu = String(email || '').toLowerCase();
  return comptes.find((a) => String(a.email).toLowerCase() === voulu)?.email || comptes[0]?.email || null;
}

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const propre = (s) => String(s || '').replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const GENERIQUES = new Set(['rue', 'avenue', 'av', 'boulevard', 'bd', 'place', 'pl', 'chemin', 'route', 'allee', 'impasse', 'quai', 'cours', 'square', 'passage', 'faubourg', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'bis', 'ter']);
const motsUtiles = (s) => sansAccents(s).split(/[^a-z0-9]+/).filter((m) => m && !GENERIQUES.has(m));

/** Pure : le nom du dossier Drive d'un bien, « Adresse - Ville » (« 12 rue Foch - Lorient »). */
// En majuscules (2 déc. 2026, Jules : « ADRESSE - VILLE, en majuscules »).
export const nomAdresseVille = ({ adresse, ville }) => [propre(adresse), propre(ville)].filter(Boolean).join(' - ').slice(0, 120).toLocaleUpperCase('fr-FR');

/** Pure : un nom de dossier désigne-t-il ce bien ? Sa ville et chaque mot de sa voie (numéro compris) y sont, dans un ordre ou l'autre. */
export function dossierDuBien(nom, bien) {
  const mots = new Set(motsUtiles(nom));
  const ville = motsUtiles(bien.ville);
  const voie = motsUtiles(bien.adresse);
  return ville.length > 0 && voie.length > 0 && [...ville, ...voie].every((m) => mots.has(m));
}

// Ce qui dit le mieux où est le bien : le bail et la fiche d'abord.
const POIDS = { bail: 4, fiche: 3, avenants: 2, diagnostics: 2, taxe_fonciere: 2, quittances: 2, rcp: 1, pv_ag: 1 };
/** Pure : l'adresse et la ville du bien d'après les pièces lues, la plus appuyée (par le bail d'abord). */
export function bienDesPieces(lues) {
  const votes = new Map();
  for (const l of lues) {
    if (!propre(l?.adresse) || !propre(l?.ville)) continue;
    const cle = `${motsUtiles(l.adresse).join(' ')}|${motsUtiles(l.ville).join(' ')}`;
    const v = votes.get(cle) || { adresse: propre(l.adresse), ville: propre(l.ville), poids: 0 };
    v.poids += POIDS[l.type] || 1;
    votes.set(cle, v);
  }
  const [meilleur] = [...votes.values()].sort((a, b) => b.poids - a.poids);
  return meilleur ? { adresse: meilleur.adresse, ville: meilleur.ville } : null;
}

// L'adresse tranchée (1er déc. 2026, Jules : « ça a mis 200 boulevard Albert 1er, Bordeaux, alors que ce n'est pas ça ;
// il faut qu'il arrive à mettre la bonne adresse ») : un vote par pièce prenait l'adresse d'une partie ou d'un autre dossier.
// Sonnet 5.5 lit toutes les adresses trouvées avec leur phrase, le mail transféré et le dossier Klocka pressenti, et dit
// laquelle est celle du local, et si ce dossier Klocka est bien le même bien.
const SCHEMA_ADRESSE = { type: 'object', properties: { adresse: { type: 'string' }, ville: { type: 'string' }, dossier_klocka_meme_bien: { type: 'boolean' }, raison: { type: 'string' } }, required: ['adresse', 'ville', 'dossier_klocka_meme_bien'] };

/** Pure : la question posée au modèle. */
export function consigneAdresse({ pieces, mail = {}, dossierKlocka = null }) {
  return [
    `Une data room d'un investissement en murs commerciaux a été transférée par mail. Il faut nommer son dossier Google Drive « Adresse - Ville » : l'adresse du local commercial vendu ou loué, pas celle d'une partie (bailleur, locataire, vendeur, syndic, notaire, agence, entreprise, architecte).`,
    `Le mail :`,
    `Objet : ${String(mail.objet || '').slice(0, 300)}`,
    `${String(mail.texte || '').slice(0, 4000)}`,
    '',
    `Les adresses lues dans les pièces :`,
    ...pieces.map((p) => `- « ${p.nom_origine || p.nom} » (${p.type}) : ${[p.adresse, p.ville].filter(Boolean).join(', ') || 'aucune'}${p.preuve ? ` ; phrase : « ${p.preuve} »` : ''}`),
    dossierKlocka ? `\nUn dossier de la plateforme semble correspondre : « ${dossierKlocka.nom} »${dossierKlocka.adresse ? `, adresse ${dossierKlocka.adresse}` : ''}. Dis s'il s'agit vraiment du même bien.` : '',
    '',
    `Rends l'adresse du local (numéro et voie, sans code postal) et sa ville (majuscules d'usage). La fiche du bien et la désignation des locaux du bail font foi ; le mail de l'agent aussi. Chaînes vides si rien ne permet de le dire. N'invente rien.`,
  ].filter((x) => x !== '').join('\n');
}

async function arbitrerAdresse(entree, lire = null) {
  const demander = lire || (async (prompt) => (await import('../llm.js')).invokeLLM({ prompt, response_json_schema: SCHEMA_ADRESSE, modele: MODELE, max_tokens: 1000 }));
  return borne(demander(consigneAdresse(entree)), 20_000, "l'adresse du bien");
}

/** L'adresse et la ville d'un dossier Klocka, s'il les connaît. */
export function bienDuDossier(deal) {
  const lot = deal?.lots?.[0] || {};
  const a = lot?.lot?.adresse?.valeur || {};
  const ville = propre(lot?.enrichissement?.commune?.nom || a.ville);
  const adresse = propre(a.rue);
  // « SAINT-NAZAIRE » s'écrit « Saint-Nazaire » dans le nom du dossier.
  return adresse && ville ? { adresse, ville: ville.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) } : null;
}

/**
 * Le dossier du bien dans Klocka Projets : le Drive retenu du dossier Klocka, sinon celui qui porte son adresse et sa
 * ville, sinon créé « Adresse - Ville ». Rend { dossier: {id, nom, url}, par: 'dossier' | 'trouve' | 'cree' } ou { dossier: null }.
 */
export async function dossierDuBienDansProjets({ compte, G, deal = null, bien = null }) {
  if (deal?.drive_folder_id) {
    const d = await G.lireDossier(compte, deal.drive_folder_id);
    if (d) return { dossier: d, par: 'dossier' };
  }
  if (!bien) return { dossier: null };
  const { dossiers } = await G.dossiersDesProjets(compte);
  const la = dossiers.find((d) => dossierDuBien(d.nom, bien));
  if (la) return { dossier: la, par: 'trouve' };
  return { dossier: await G.creerDossierProjet(compte, nomAdresseVille(bien)), par: 'cree' };
}

/**
 * Range les `fichiers` du mail ([{ nom, mime, buffer }]) dans le Drive du bien. `vise` : le dossier Klocka reconnu
 * (deal_id), s'il y en a un. Rend ce qui a été fait, pour le mail de réponse. `surEtape` : chaque pas, pour l'extension
 * qui montre le rangement se faire (server/extension-drive.js).
 */
export async function rangerFichiersDansDrive(fichiers, { membre, lu = {}, mail = {}, vise = null, drive = null, classer = null, adresser = null, surEtape = () => {} } = {}) {
  const G = drive || (await import('../google-drive.js'));
  const compte = drive ? 'test@klocka.test' : await compteDrive(membre?.email);
  if (!compte) return { fait: 'drive', trouve: false, erreur: "aucun compte Google de l'équipe n'a l'accès au Drive" };
  let deal = vise ? Records.findBy('Deal', 'deal_id', vise) : null;

  const lire = classer || classerPourDrive;
  const { mesurer } = await import('../llm-couts.js');
  const ranges = [];
  // Les lectures qui ont échoué parce que l'IA elle-même ne répond pas (clé refusée, surcharge) : si toutes échouent
  // ainsi, le mail le dit, au lieu d'accuser l'adresse (2 déc. 2026 : « je n'ai pas trouvé l'adresse » avec une clé morte).
  let pannesIA = 0;
  const { estPanneIA } = await import('../credit-ia.js');
  let i = 0;
  const limite = Date.now() + DELAI_LECTURE_MS;
  const travailleur = async () => {
    while (i < fichiers.length) {
      const f = fichiers[i++];
      let lu2 = null;
      try {
        const t0 = Date.now();
        const { resultat } = await mesurer({ operation: 'classer une pièce du Drive', par: membre?.email || null, sur: deal?.deal_id || null, libelle: f.nom }, () =>
          borne(lire({ buffer: f.buffer, mime: f.mime, nom: f.nom }), Math.max(1000, limite - Date.now()), f.nom));
        console.log(`[transfert-drive] « ${f.nom} » lue en ${Math.round((Date.now() - t0) / 1000)} s : ${resultat?.type || '?'}`);
        lu2 = resultat && typeof resultat === 'object' ? resultat : null;
      } catch (e) {
        if (estPanneIA(e)) pannesIA += 1;
        console.warn(`[transfert-drive] « ${f.nom} » : ${e?.message || e}`);
      }
      const type = FAMILLES.some(([id]) => id === lu2?.type) ? lu2.type : (suggestion({ nom: f.nom }) || (/\.(png|jpe?g|webp|heic|gif)$/i.test(f.nom) ? 'photos' : 'autre'));
      const nom = lu2?.intitule ? assemblerNom({ intitule: lu2.intitule, precision: lu2.precision, date: lu2.date }, f.nom) : f.nom;
      ranges.push({ id: `p${ranges.length + 1}`, nom, nom_origine: f.nom, type, sous: sousDossierDe(type), adresse: lu2?.adresse || '', ville: lu2?.ville || '', preuve: String(lu2?.adresse_preuve || '').slice(0, 300), buffer: f.buffer, mime: f.mime || 'application/octet-stream' });
      const p = ranges[ranges.length - 1];
      surEtape({ quoi: 'lue', id: p.id, nom: p.nom, sous: p.sous });
    }
  };
  console.log(`[transfert-drive] ${fichiers.length} pièce(s) à lire pour ${membre?.email || '?'}`);
  await Promise.all(Array.from({ length: Math.min(12, fichiers.length) }, travailleur));
  if (fichiers.length && pannesIA === fichiers.length) {
    return { fait: 'drive', trouve: false, deal_id: deal?.deal_id || null, nom: deal?.nom || null, erreur: "l'IA ne répond pas en ce moment, je n'ai pu lire aucune pièce. Renvoie le mail un peu plus tard", n: fichiers.length };
  }
  // Le dossier du bien : après la lecture, qui donne son adresse quand le dossier Klocka ne la connaît pas.
  let bien = null;
  try {
    const duDossier = bienDuDossier(deal);
    const { resultat: a } = await mesurer({ operation: 'classer une pièce du Drive', par: membre?.email || null, sur: deal?.deal_id || null, libelle: "l'adresse du bien" }, () =>
      arbitrerAdresse({ pieces: ranges, mail: { objet: mail.objet || lu.objet_origine, texte: mail.texte || lu.note }, dossierKlocka: deal ? { nom: deal.nom, adresse: duDossier ? nomAdresseVille(duDossier) : null } : null }, adresser));
    if (propre(a?.adresse) && propre(a?.ville)) bien = { adresse: propre(a.adresse), ville: propre(a.ville) };
    // Le dossier Klocka pressenti n'est gardé que s'il s'agit du même bien : sinon ni son Drive ni son adresse.
    if (deal && a && a.dossier_klocka_meme_bien === false) deal = null;
    console.log(`[transfert-drive] adresse retenue : ${bien ? nomAdresseVille(bien) : 'aucune'}${a?.raison ? ` (${String(a.raison).slice(0, 160)})` : ''}`);
  } catch (e) {
    console.warn(`[transfert-drive] adresse : ${e?.message || e}`);
  }
  bien = bien || bienDuDossier(deal) || bienDesPieces(ranges);
  const trouve = await dossierDuBienDansProjets({ compte, G, deal, bien });
  if (!trouve.dossier) return { fait: 'drive', trouve: false, deal_id: deal?.deal_id || null, nom: deal?.nom || null, erreur: "je n'ai trouvé l'adresse du bien ni dans le dossier ni dans les pièces, donc pas de dossier où les ranger", n: fichiers.length };
  // Le dossier Klocka reconnu retient son Drive, s'il ne le connaissait pas.
  if (deal && !deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: trouve.dossier.id, drive_folder_url: trouve.dossier.url });
  surEtape({ quoi: 'dossier', dossier: trouve.dossier, cree: trouve.par === 'cree', deal_id: deal?.deal_id || null });
  const groupes = new Map();
  for (const p of ranges) {
    if (!groupes.has(p.sous)) groupes.set(p.sous, []);
    groupes.get(p.sous).push({ id: p.id, nom: p.nom, buffer: p.buffer, mime: p.mime });
  }
  console.log(`[transfert-drive] dossier « ${trouve.dossier.nom} » (${trouve.par}) : dépôt de ${ranges.length} pièce(s)`);
  const fait = await G.rangerDataRoom(compte, {
    titre: trouve.dossier.nom,
    dossierId: trouve.dossier.id,
    groupes: [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sousDossier, f]) => ({ sousDossier, fichiers: f })),
    surFichier: (x) => surEtape({ quoi: 'posee', ...x }),
  });
  return {
    fait: 'drive',
    trouve: true,
    deal_id: deal?.deal_id || null,
    nom: deal?.nom || trouve.dossier.nom,
    dossier: { ...trouve.dossier, url: fait.folder_url || trouve.dossier.url },
    par: trouve.par,
    cree: trouve.par === 'cree',
    pieces: ranges.map((p) => ({ nom: p.nom, type: p.type, drive_id: fait.liens?.[p.id]?.drive_file_id || null, sous: p.sous, deja: !!fait.liens?.[p.id]?.deja, url: fait.liens?.[p.id]?.drive_url || null, erreur: !fait.liens?.[p.id] })),
    erreurs: fait.erreurs || [],
  };
}

/**
 * Pure : le mail de réponse au collègue, en réponse à son transfert (2 déc. 2026, Jules : « il doit répondre au message,
 * pas envoyer un nouvel email », avec son texte). `prenom` : le prénom du collègue.
 */
export function mailDeReponse(r, { objet = '', prenom = '' } = {}) {
  const sujet = `Re: ${String(objet || 'votre transfert').replace(/^\s*(re)\s*:\s*/i, '').trim()}`;
  const salut = `Salut${prenom ? ` ${prenom}` : ''},`;
  if (r.erreur) return { objet: sujet, corps: [salut, '', `Je n'ai rien rangé : ${r.erreur}.`, '', 'Asta la vista'].join('\n') };
  if (!r.trouve) {
    return { objet: sujet, corps: [salut, '', "Je n'ai rien rangé : je n'ai pas trouvé le dossier Google Drive de ce bien.", "Renvoie le mail en donnant son adresse dans ton message, par exemple « range dans le Drive : 12 rue Foch, Lorient ».", '', 'Asta la vista'].join('\n') };
  }
  const deja = r.pieces.filter((p) => p.deja);
  return {
    objet: sujet,
    corps: [
      salut,
      '',
      `J'ai bien rentré dans le dossier voici le lien pour que tu checkes que tout va bien : ${r.dossier.url}`,
      '',
      'Une fois que tu as vérifié, clique sur importer depuis google drive, sélectionne le dossier et ça va importer tous les documents directement.',
      ...(deja.length ? ['', `Déjà dans le dossier, pas remises : ${deja.map((p) => p.nom).join(', ')}.`] : []),
      ...(r.erreurs?.length ? ['', `Pas rangées : ${r.erreurs.join(' ; ')}.`] : []),
      '',
      'Asta la vista',
    ].join('\n'),
  };
}
