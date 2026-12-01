// Une data room transférée à sourcing@, rangée dans le Drive du dossier (1er déc. 2026, Jules : « transférer à sourcing,
// lui dire rentre cette data room dans le dossier Drive. Ça va chercher le dossier dans le Drive. S'il existe, il range
// les documents dedans. S'il n'existe pas, ça ne le range pas. Il faut que ça les range dans des sous-dossiers : PV,
// copropriété, diagnostics, bail… Ça lui répond par mail : j'ai bien mis les pièces dans le Drive, avec un lien »).
//
// Rien n'entre dans la plateforme : la Data Room se remplit ensuite par « Importer depuis Google Drive », après que
// l'équipe a regardé le Drive. Le dossier Drive se cherche, il ne se crée jamais :
//   1. le dossier Klocka reconnu (l'agent d'origine, le nom ou la ville dans le message) et son Drive retenu ;
//   2. sinon un dossier du Drive au nom du dossier Klocka ;
//   3. sinon un dossier du Drive dont le nom reprend les mots du message et de l'objet.
// Chaque pièce est lue (deux pages, comme l'import Drive), nommée (« Bail commercial - SARL RIMEL - 16.03.2026.pdf ») et
// posée dans le sous-dossier de sa famille ; une pièce de même nom déjà là n'est pas redéposée.

import { Records } from '../db.js';
import { TYPES } from './analyse-pieces.js';
import { assemblerNom } from './data-room.js';
import { nomDossierDrive } from './nom-drive.js';

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VIDES = new Set(['drive', 'google', 'dossier', 'dossiers', 'data', 'room', 'dataroom', 'rentre', 'rentrer', 'range', 'ranger', 'mets', 'mettre', 'dans', 'cette', 'ces', 'les', 'des', 'pieces', 'piece', 'documents', 'document', 'merci', 'stp', 'svp', 'pour', 'avec', 'sans', 'bien', 'murs', 'local', 'commercial', 'commerce', 'rue', 'avenue', 'boulevard', 'place', 'transfert', 'forwarded', 'message', 'bonjour', 'cordialement', 'voici', 'ensemble', 'tous', 'toutes']);
/** Pure : les mots qui peuvent nommer un dossier (« Data room Lorient 12 rue Foch » → lorient, foch). */
export const motsDuMessage = (s) => [...new Set(sansAccents(s).split(/[^a-z0-9]+/).filter((m) => m.length >= 4 && !VIDES.has(m) && !/^\d+$/.test(m)))];

/** Les cases d'une data room, sans dossier Klocka : les types de la Data Room. */
const CASES = TYPES.map((t) => ({ id: t.id, titre: t.titre }));

// La lecture de chaque pièce (1er déc. 2026, Jules : « c'est très important que ça aille bien regarder chaque document et
// le mettre dans le bon sous-dossier ; un bon modèle ») : Sonnet 5.5, jusqu'à quatre pages de texte, et les sous-dossiers
// décrits ; un scan est lu en entier par le modèle.
const MODELE = 'claude-sonnet-5-5';
const FAMILLES = [
  ['bail', '01 Bail', 'le bail commercial lui-même, son renouvellement, une cession de bail'],
  ['avenants', '01 Bail', 'un avenant au bail, un protocole modifiant le bail, une lettre de révision du loyer'],
  ['quittances', '02 Quittances', "quittances et avis d'échéance de loyer, appels de loyer, relevés de compte locataire"],
  ['pv_ag', "03 PV d'AG", "procès-verbaux d'assemblée générale de copropriété, convocations à une AG"],
  ['rcp', '03 Copropriété', 'règlement de copropriété, état descriptif de division, modificatifs, carnet d\'entretien, appels de charges du syndic, pré-état daté'],
  ['diagnostics', '04 Diagnostics', 'DPE, amiante, plomb, termites, électricité, gaz, ERP/état des risques, DTA, audit énergétique'],
  ['taxe_fonciere', '05 Fiscalité et société', 'avis de taxe foncière, impôts du bien'],
  ['kbis', '05 Fiscalité et société', 'Kbis, statuts, liasse fiscale, bilans du locataire ou de la société'],
  ['fiche', '00 Fiche du bien', "fiche commerciale, plaquette, annonce, présentation de l'agent"],
  ['photos', '07 Photos', 'photos du local, de la façade, de la rue'],
  ['plans', '08 Plans', 'plans du local, cadastre, plans de masse'],
  ['autre', '06 Autres pièces', "tout le reste : permis de construire, titre de propriété, assurance, contrats, courriers…"],
];
const consigneDrive = (nom) => [
  `Une data room d'un investissement en murs commerciaux est rangée dans le Google Drive du bien. Voici la pièce « ${nom} ».`,
  `Regarde-la vraiment (son titre, ses parties, ce qu'elle établit), pas seulement son nom de fichier, et choisis son "type" parmi :`,
  ...FAMILLES.map(([id, , quoi]) => `- ${id} : ${quoi}`),
  `Puis de quoi la nommer proprement :`,
  `- "intitule" : ce qu'est le document, court, avec les mots du métier (« Bail commercial », « Avenant n°2 au bail », « PV d'AG », « Règlement de copropriété », « DPE », « Permis de construire »…) ;`,
  `- "precision" : ce qui la distingue des autres pièces, cinq mots au plus (le locataire d'un bail, le type d'un diagnostic, l'année d'une AG) ; chaîne vide si rien d'utile ;`,
  `- "date" : la date qui la situe, JJ.MM.AAAA, « mois AAAA » pour une quittance, « AAAA » pour un avis d'impôt ; chaîne vide si elle n'en dit pas.`,
  `N'invente rien.`,
].join('\n');
const SCHEMA_DRIVE = { type: 'object', properties: { type: { type: 'string', enum: FAMILLES.map(([id]) => id) }, intitule: { type: 'string' }, precision: { type: 'string' }, date: { type: 'string' } }, required: ['type', 'intitule', 'precision', 'date'] };
/** Pure : le sous-dossier d'un type. */
export const sousDossierDe = (type) => (FAMILLES.find(([id]) => id === type) || FAMILLES[FAMILLES.length - 1])[1];

async function classerPourDrive({ buffer, mime, nom }) {
  if (/^image\//i.test(mime || '') || /\.(png|jpe?g|webp|heic|gif)$/i.test(nom || '')) return { type: 'photos' };
  const prompt = consigneDrive(nom);
  if (mime === 'application/pdf') {
    const { coucheTexteDuPdf } = await import('./ingest.js');
    const { pagesDuTexte } = await import('./analyse-pieces.js');
    const couche = await coucheTexteDuPdf(buffer).catch(() => null);
    if (couche) {
      const debut = pagesDuTexte(couche.texte).slice(0, 4).join('\n').slice(0, 14000);
      const { invokeLLM } = await import('../llm.js');
      return invokeLLM({ prompt: `Texte de la pièce (quatre premières pages) :\n${debut}\n\n${prompt}`, response_json_schema: SCHEMA_DRIVE, modele: MODELE, max_tokens: 2000 });
    }
  }
  if (!/pdf|word|officedocument|text\/|rtf|opendocument/i.test(mime || '')) return null;
  const { generateFromDocument } = await import('../llm.js');
  const brut = String(await generateFromDocument({ buffer, mimetype: mime, nom, prompt: `${prompt}\nRéponds UNIQUEMENT en JSON : {"type": "...", "intitule": "...", "precision": "...", "date": "..."}` }) || '');
  return JSON.parse(brut.slice(brut.indexOf('{'), brut.lastIndexOf('}') + 1));
}

/** Le compte Google de l'équipe qui a le Drive : celui de la personne d'abord. */
async function compteDrive(email) {
  const { comptesEquipe } = await import('../google-oauth.js');
  const comptes = comptesEquipe().filter((a) => a.peut_drive);
  const voulu = String(email || '').toLowerCase();
  return comptes.find((a) => String(a.email).toLowerCase() === voulu)?.email || comptes[0]?.email || null;
}

/**
 * Pure : le meilleur dossier parmi `dossiers` pour ces `mots` : le plus de mots dans son nom, au moins deux (un seul s'il
 * n'y en a qu'un à chercher), et seul en tête. Les sous-dossiers de rangement (« 01 Bail ») ne comptent pas.
 */
export function meilleurDossier(dossiers, mots) {
  if (!mots.length) return null;
  const vus = new Map();
  for (const d of dossiers) {
    if (/^\d{2}\s/.test(d.nom || '')) continue;
    const nom = sansAccents(d.nom);
    const score = mots.filter((m) => nom.includes(m)).length;
    if (score) vus.set(d.id, { ...d, score });
  }
  const tries = [...vus.values()].sort((a, b) => b.score - a.score);
  const min = mots.length === 1 ? 1 : 2;
  if (!tries[0] || tries[0].score < min) return null;
  if (tries[1] && tries[1].score === tries[0].score) return null;
  return tries[0];
}

/** Le dossier Drive du bien, cherché sans jamais le créer. Rend { dossier: {id, nom, url}, deal, par } ou { dossier: null }. */
export async function trouverDossierDrive({ compte, G, deal = null, lu = {} }) {
  if (deal?.drive_folder_id) {
    const d = await G.lireDossier(compte, deal.drive_folder_id);
    if (d) return { dossier: d, deal, par: 'dossier' };
  }
  if (deal) {
    const nom = nomDossierDrive(deal);
    const memes = await G.listerDossiers(compte, { recherche: nom, limite: 10 }).catch(() => []);
    const d = memes.find((x) => sansAccents(x.nom) === sansAccents(nom)) || null;
    if (d) return { dossier: d, deal, par: 'nom' };
  }
  const mots = motsDuMessage(`${lu.note || ''} ${lu.objet_origine || ''} ${deal ? deal.nom || '' : ''}`).slice(0, 6);
  const vus = new Map();
  for (const m of mots.sort((a, b) => b.length - a.length).slice(0, 4)) {
    for (const d of await G.listerDossiers(compte, { recherche: m, limite: 30 }).catch(() => [])) vus.set(d.id, d);
  }
  const d = meilleurDossier([...vus.values()], mots);
  return d ? { dossier: { id: d.id, nom: d.nom, url: d.url }, deal, par: 'mots' } : { dossier: null, deal, mots };
}

/**
 * Range les `fichiers` du mail ([{ nom, mime, buffer }]) dans le Drive du bien. `vise` : le dossier Klocka reconnu
 * (deal_id), s'il y en a un. Rend ce qui a été fait, pour le mail de réponse.
 */
export async function rangerFichiersDansDrive(fichiers, { membre, lu = {}, vise = null, drive = null, classer = null } = {}) {
  const G = drive || (await import('../google-drive.js'));
  const compte = drive ? 'test@klocka.test' : await compteDrive(membre?.email);
  if (!compte) return { fait: 'drive', trouve: false, erreur: "aucun compte Google de l'équipe n'a l'accès au Drive" };
  const deal = vise ? Records.findBy('Deal', 'deal_id', vise) : null;
  const trouve = await trouverDossierDrive({ compte, G, deal, lu });
  if (!trouve.dossier) return { fait: 'drive', trouve: false, deal_id: deal?.deal_id || null, nom: deal?.nom || null, cherche: deal ? nomDossierDrive(deal) : (trouve.mots || []).join(' '), n: fichiers.length };
  // Le dossier Klocka reconnu retient son Drive, s'il ne le connaissait pas.
  if (deal && !deal.drive_folder_id) Records.update('Deal', deal.id, { drive_folder_id: trouve.dossier.id, drive_folder_url: trouve.dossier.url });

  const lire = classer || classerPourDrive;
  const { mesurer } = await import('../llm-couts.js');
  const ranges = [];
  let i = 0;
  const travailleur = async () => {
    while (i < fichiers.length) {
      const f = fichiers[i++];
      let lu2 = null;
      try {
        const { resultat } = await mesurer({ operation: 'classer une pièce du Drive', par: membre?.email || null, sur: deal?.deal_id || null, libelle: f.nom }, () =>
          lire({ buffer: f.buffer, mime: f.mime, nom: f.nom, chemin: '', cases: CASES }));
        lu2 = resultat && typeof resultat === 'object' ? resultat : null;
      } catch (e) {
        console.warn(`[transfert-drive] « ${f.nom} » : ${e?.message || e}`);
      }
      const type = FAMILLES.some(([id]) => id === lu2?.type) ? lu2.type : 'autre';
      const nom = lu2?.intitule ? assemblerNom({ intitule: lu2.intitule, precision: lu2.precision, date: lu2.date }, f.nom) : f.nom;
      ranges.push({ id: `p${ranges.length + 1}`, nom, nom_origine: f.nom, type, sous: sousDossierDe(type), buffer: f.buffer, mime: f.mime || 'application/octet-stream' });
    }
  };
  await Promise.all([1, 2, 3].map(travailleur));
  const groupes = new Map();
  for (const p of ranges) {
    if (!groupes.has(p.sous)) groupes.set(p.sous, []);
    groupes.get(p.sous).push({ id: p.id, nom: p.nom, buffer: p.buffer, mime: p.mime });
  }
  const fait = await G.rangerDataRoom(compte, {
    titre: trouve.dossier.nom,
    dossierId: trouve.dossier.id,
    groupes: [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sousDossier, f]) => ({ sousDossier, fichiers: f })),
  });
  return {
    fait: 'drive',
    trouve: true,
    deal_id: deal?.deal_id || null,
    nom: deal?.nom || trouve.dossier.nom,
    dossier: { ...trouve.dossier, url: fait.folder_url || trouve.dossier.url },
    par: trouve.par,
    pieces: ranges.map((p) => ({ nom: p.nom, sous: p.sous, deja: !!fait.liens?.[p.id]?.deja, url: fait.liens?.[p.id]?.drive_url || null, erreur: !fait.liens?.[p.id] })),
    erreurs: fait.erreurs || [],
  };
}

/** Pure : le mail de réponse au collègue. */
export function mailDeReponse(r, { objet = '' } = {}) {
  const sujet = `Re: ${String(objet || 'votre transfert').replace(/^\s*((tr|fwd?|re)\s*:\s*)+/i, '').trim()}`;
  if (r.erreur) return { objet: sujet, corps: `Bonjour,\n\nJe n'ai rien rangé : ${r.erreur}.\n\nL'Assistant Klocka` };
  if (!r.trouve) {
    return {
      objet: sujet,
      corps: [
        'Bonjour,',
        '',
        `Je n'ai pas trouvé le dossier Google Drive de ce bien${r.cherche ? ` (cherché : « ${r.cherche} »)` : ''} : je n'ai rien rangé.`,
        `Renvoyez le mail en donnant le nom du dossier Drive dans votre message, par exemple « range dans le Drive de Lorient - 12 rue Foch ».`,
        '',
        "L'Assistant Klocka",
      ].join('\n'),
    };
  }
  const neuves = r.pieces.filter((p) => !p.deja && !p.erreur);
  const deja = r.pieces.filter((p) => p.deja);
  const parSous = new Map();
  for (const p of neuves) { if (!parSous.has(p.sous)) parSous.set(p.sous, []); parSous.get(p.sous).push(p.nom); }
  const lignes = [...parSous.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([sous, noms]) => [`${sous} :`, ...noms.map((n) => `  - ${n}`)]);
  return {
    objet: sujet,
    corps: [
      'Bonjour,',
      '',
      neuves.length
        ? `J'ai bien mis ${neuves.length} pièce${neuves.length > 1 ? 's' : ''} dans le Drive de « ${r.dossier.nom} », rangée${neuves.length > 1 ? 's' : ''} par sous-dossier :`
        : `Toutes ces pièces étaient déjà dans le Drive de « ${r.dossier.nom} » : rien à ajouter.`,
      '',
      ...lignes,
      ...(deja.length ? ['', `Déjà présentes, non redéposées : ${deja.map((p) => p.nom).join(', ')}.`] : []),
      ...(r.erreurs.length ? ['', `Non rangées : ${r.erreurs.join(' ; ')}.`] : []),
      '',
      `Le dossier, pour regarder et vérifier : ${r.dossier.url}`,
      '',
      "Une fois vérifié : dans Klocka, le dossier, Analyse, Data Room, « Importer depuis Google Drive », puis ce dossier.",
      '',
      "L'Assistant Klocka",
    ].join('\n'),
  };
}
