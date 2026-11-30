// Dupliquer un dossier ou un projet (30 nov. 2026, Jules : « dans le dossier un truc dupliquer le dossier, et dans
// projet ça ne marche pas lorsqu'on duplique »). La copie se fait au serveur, en une fois : l'éditeur de projet ne sait
// travailler que sur un projet enregistré (l'ancienne copie ouvrait un formulaire sans identifiant, qui ne s'enregistrait
// pas). Les fichiers sont recopiés : supprimer une pièce efface son fichier, la copie ne doit pas perdre les siens.

import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { Records } from './db.js';

// Ce qu'une copie de dossier ne reprend pas : ce qui le lie ailleurs (projet, Drive, mandataire, Monday), son fil, son
// journal. Le reste (fiche, lots, pièces, analyse, simulateur, notes) suit.
const HORS_DOSSIER = ['id', 'created_date', 'updated_date', 'created_by', 'deal_id', 'cree_le', 'cree_par', 'suivi', 'projet_id',
  'dossier_doc_id', 'drive_folder_id', 'drive_folder_url', 'monday_item_id', 'dossier_mandataire_id', 'mandataire_email', 'origine',
  'conversations', 'relance_prevue_le', 'source_mail'];
// Ce qu'une copie de projet ne reprend pas : son journal, sa vérification, le suivi du client, la présentation générée.
const HORS_PROJET = ['id', 'created_date', 'updated_date', 'created_by', 'created_by_id', 'journal_champs', 'suivi_message_envoye',
  'suivi_retour_client', 'verification_date', 'verification_note', 'verification_statut', 'verification_fields', 'verificateur_email',
  'presentation_pptx_url', 'presentation_generee_le', 'is_sample'];

const sans = (o, cles) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !cles.includes(k)));

/** Pure : les noms de fichiers de /uploads cités dans un objet. */
export function fichiersCites(objet) {
  const vus = new Set();
  for (const m of JSON.stringify(objet ?? null).matchAll(/\/uploads\/([A-Za-z0-9._%-]+)/g)) vus.add(m[1]);
  return [...vus];
}

/** Recopie les fichiers cités dans `objet` et rend l'objet qui cite les copies. Un fichier absent garde son adresse. */
export function avecFichiersCopies(objet, uploadDir) {
  let texte = JSON.stringify(objet);
  for (const nom of fichiersCites(objet)) {
    const source = path.join(uploadDir, decodeURIComponent(nom));
    if (!source.startsWith(uploadDir) || !fs.existsSync(source)) continue;
    const copie = `${Date.now()}-${randomUUID().slice(0, 8)}-${decodeURIComponent(nom).replace(/^\d{10,}-[0-9a-f]{8}-/, '')}`;
    fs.copyFileSync(source, path.join(uploadDir, copie));
    texte = texte.split(`/uploads/${nom}`).join(`/uploads/${encodeURIComponent(copie)}`);
  }
  return JSON.parse(texte);
}

/** Pure : le nom d'une copie (« X (copie) », puis « X (copie 2) »…), parmi les noms déjà pris. */
export function nomDeCopie(nom, pris = []) {
  const base = String(nom || 'Sans nom').replace(/\s*\(copie(?: \d+)?\)\s*$/i, '').trim() || 'Sans nom';
  const deja = new Set(pris.map((x) => String(x || '').trim().toLowerCase()));
  for (let i = 1; ; i += 1) {
    const n = `${base} (copie${i > 1 ? ` ${i}` : ''})`;
    if (!deja.has(n.toLowerCase())) return n;
  }
}

/** Duplique un dossier. Rend { ok, deal_id } ou { ok: false, statut, error }. */
export function dupliquerDossier(dealId, { user = null, uploadDir }) {
  const d = Records.findBy('Deal', 'deal_id', dealId);
  if (!d) return { ok: false, statut: 404, error: 'Dossier introuvable' };
  const nom = nomDeCopie(d.nom || d.titre || d.lots?.[0]?.synthese?.titre, Records.list('Deal').map((x) => x.nom));
  const maintenant = new Date().toISOString();
  const copie = {
    ...avecFichiersCopies(sans(d, HORS_DOSSIER), uploadDir),
    deal_id: randomUUID(),
    nom,
    cree_le: maintenant,
    cree_par: user?.email || null,
    projet_id: null,
    archived: false,
    // Le projet n'est pas copié : un dossier qui en avait un revient à « dépouillé », prêt à en créer un.
    statut: d.statut === 'projet_cree' ? 'depouille' : d.statut,
    suivi: [{ le: maintenant, par: user?.email || null, type: 'creation', detail: `Dossier dupliqué depuis « ${d.nom || dealId} »` }],
  };
  Records.create('Deal', copie, user?.email);
  return { ok: true, deal_id: copie.deal_id, nom };
}

/** Duplique un projet. Rend { ok, projet } ou { ok: false, statut, error }. */
export function dupliquerProjet(id, { user = null, uploadDir }) {
  const p = Records.get('Project', id);
  if (!p) return { ok: false, statut: 404, error: 'Projet introuvable' };
  const titre = nomDeCopie(p.titre, Records.list('Project').map((x) => x.titre));
  // Le dossier d'origine reste lié en lecture (analyse, pièces) ; il ne met à jour que son propre projet (projet_id).
  const projet = Records.create('Project', { ...avecFichiersCopies(sans(p, HORS_PROJET), uploadDir), titre, archived: false }, user?.email);
  return { ok: true, projet };
}
