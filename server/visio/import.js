// Un transcript importé (12 déc. 2026, Jules : « dans la page Clients de Twenty, un moyen de sélectionner le client et
// lui importer un transcript ; ça fait comme quand on enregistre en live, ça fait le résumé, et on peut aller voir le
// transcript complet »). Le texte collé (ou lu d'un fichier .txt, .vtt, .srt) est découpé en répliques, posé dans une
// séance de visio comme si l'appel venait d'être enregistré, puis lu par la même préparation que le live (seance.js :
// questionnaire de stratégie, fiche de sortie, résumé). Le OK passe par le même `valider` : la fiche client de Klocka,
// la ligne de Twenty et sa note ; le mail et la relance restent à part (Jules, 12 déc. : « ça, on laisse pour après »).
// Une lecture Sonnet par import, au clic seulement.

import { Records } from '../db.js';

const ENTITE = 'SeanceVisio';
const norme = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Un horodatage en tête de ligne : « 00:01:23 », « [12:04] », « (1:02:03.500) », « 00:00:01.000 --> 00:00:04.000 ».
const HEURE = /^[[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?[\])]?(?:\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)?\s*[-–:]?\s*/;
const NOM = "[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9'’.\\- ]{0,38}";
const AVEC_NOM = new RegExp(`^(${NOM}?)\\s*(?:\\([^)]{0,20}\\))?\\s*[:：]\\s+(.+)$`);
const SEUL_NOM = new RegExp(`^${NOM}$`);
const MOTS_PAS_NOMS = new Set(['note', 'notes', 'objet', 'ps', 'nb', 'remarque', 'resume', 'transcription', 'transcript', 'date', 'heure', 'webvtt', 'participants']);

const nomPlausible = (n) => {
  const t = String(n || '').trim();
  if (!t || t.split(/\s+/).length > 4 || /[.?!,;]$/.test(t) || /^\d+$/.test(t)) return false;
  return !MOTS_PAS_NOMS.has(norme(t));
};

/**
 * Pure : le texte d'un appel découpé en répliques `{ n, qui, texte }`. Reconnaît « Nom : texte » (horodatage devant ou
 * pas), les voix des sous-titres (« <v Nom>texte »), et le format de Meet ou de Teams (le nom seul sur sa ligne, puis
 * ce qu'il dit). `qui` : « client » pour le client (son nom ressemble à `client`), « paul » pour l'équipe (`equipe` :
 * prénoms et noms de l'équipe), et à défaut celui qui ouvre l'appel est le conseiller. Sans aucun nom : des paragraphes
 * sans locuteur (« salle »), que la lecture sait prendre.
 */
export function lireTranscript(texte, { client = null, equipe = [] } = {}) {
  const lignes = String(texte || '').replace(/\r/g, '').split('\n')
    .map((l) => l.replace(/<v\s+([^>]+)>/gi, '$1: ').replace(/<\/?[a-z][^>]*>/gi, '').trim())
    .filter((l) => l && !/^webvtt\b/i.test(l) && !/^\d+$/.test(l))
    .map((l) => l.replace(HEURE, '').trim())
    .filter(Boolean);
  // Les noms seuls sur leur ligne qui reviennent au moins deux fois : des locuteurs (format de Meet ou de Teams).
  const seuls = new Map();
  for (const l of lignes) if (SEUL_NOM.test(l) && nomPlausible(l)) seuls.set(l, (seuls.get(l) || 0) + 1);
  // « Nom : texte » : un nom qui ne revient pas (« Il m'a dit : … ») est une phrase, pas un locuteur.
  const dits = new Map();
  for (const l of lignes) { const m = l.match(AVEC_NOM); if (m && nomPlausible(m[1])) dits.set(m[1].trim(), (dits.get(m[1].trim()) || 0) + 1); }
  const locuteur = (n) => (dits.get(n) || 0) >= 2 || lignes.length < 6;
  const brutes = [];
  let courant = null;
  for (const l of lignes) {
    const m = l.match(AVEC_NOM);
    if (m && nomPlausible(m[1]) && locuteur(m[1].trim())) { courant = m[1].trim(); brutes.push({ nom: courant, texte: m[2].trim() }); continue; }
    if ((seuls.get(l) || 0) >= 2) { courant = l; continue; }
    const der = brutes.at(-1);
    if (der && der.nom === courant && der.texte.length < 3500) der.texte += ` ${l}`;
    else brutes.push({ nom: courant, texte: l });
  }
  const noms = [...new Set(brutes.map((b) => b.nom).filter(Boolean))];
  if (!noms.length) {
    // Aucun locuteur : des paragraphes d'environ 600 signes, sans nom.
    const tout = lignes.join(' ');
    const morceaux = tout.match(/[^.!?]+[.!?]*\s*/g) || [tout];
    const paras = [];
    for (const p of morceaux) { if (paras.length && paras.at(-1).length < 600) paras[paras.length - 1] += p; else paras.push(p); }
    return paras.map((p, i) => ({ n: i + 1, qui: 'salle', texte: p.trim() })).filter((r) => r.texte);
  }
  const motsClient = new Set(norme(client).split(' ').filter((m) => m.length > 2));
  const motsEquipe = new Set(['paul', 'klocka', 'conseiller', 'conseillere', 'moi', 'analyste', ...equipe.flatMap((e) => norme(e).split(' ')).filter((m) => m.length > 2)]);
  const estClient = (nom) => norme(nom).split(' ').some((m) => motsClient.has(m));
  const estEquipe = (nom) => !estClient(nom) && norme(nom).split(' ').some((m) => motsEquipe.has(m));
  const clients = noms.filter(estClient);
  const qui = {};
  if (clients.length) for (const n of noms) qui[n] = clients.includes(n) ? 'client' : 'paul';
  else if (noms.some(estEquipe)) for (const n of noms) qui[n] = estEquipe(n) ? 'paul' : 'client';
  else for (const n of noms) qui[n] = n === brutes.find((b) => b.nom)?.nom ? 'paul' : 'client';
  return brutes.map((b, i) => ({ n: i + 1, qui: b.nom ? qui[b.nom] : 'salle', texte: b.texte.trim() })).filter((r) => r.texte);
}

/** La fiche de Klocka d'un client de Twenty : celle qui lui est reliée, ou une nouvelle à son nom, reliée à sa ligne. */
export async function clientDeTwenty(twentyId, { lire = null, maintenant = new Date(), user = null } = {}) {
  const { ficheKlocka, nomTwenty } = await import('../crm/klocka.js');
  const lecture = lire || (await import('../twenty.js')).lire;
  const f = await ficheKlocka('clients', twentyId, { lire: lecture });
  if (f?.type === 'client') {
    const d = Records.get('DemandeClient', f.id);
    // Reliée à sa ligne de Twenty par `twenty_id` seulement : le OK écrit sur cette ligne, sans en créer une autre.
    return d && !d.monday_id && d.twenty_id ? Records.update('DemandeClient', d.id, { monday_id: d.twenty_id }) : d;
  }
  const t = await lecture('clients', twentyId).catch(() => null);
  if (!t?.id) return null;
  return Records.create('DemandeClient', {
    client_nom: nomTwenty(t) || 'Client', twenty_id: t.id, monday_id: t.id, profil: 'Investisseur privé', source: 'equipe',
    active: true, visible: false, edit_manuel: true, ouverte_le: maintenant.toISOString(), cree_par: user?.email || null,
  });
}

/**
 * L'import : la séance naît (« import », sans plateforme), les répliques s'y posent, la préparation se lance en
 * arrière-plan. Rend la séance en « preparation » ; l'écran la relit jusqu'à « a_valider », comme le panneau du live.
 */
export async function importer(user, { contenu, twenty_id = null, client_id = null, type = 'decouverte' } = {}, { lire = null, lireModele = null, maintenant = new Date() } = {}) {
  const S = await import('./seance.js');
  const texte = String(contenu || '').trim();
  if (texte.length < 80) return { ok: false, error: 'Le transcript est trop court : collez l\'appel en entier.' };
  if (texte.length > 400000) return { ok: false, error: 'Le transcript est trop long (400 000 signes au plus).' };
  const d = client_id ? Records.get('DemandeClient', String(client_id)) : twenty_id ? await clientDeTwenty(String(twenty_id), { lire, maintenant, user }) : null;
  if (!d) return { ok: false, error: 'Client introuvable dans Twenty ni dans Klocka.' };
  const equipe = Records.list('User').filter((u) => u.role === 'admin' && u.full_name).map((u) => u.full_name);
  const repliques = lireTranscript(texte, { client: d.client_nom, equipe });
  if (!repliques.length) return { ok: false, error: 'Rien de lisible dans ce transcript.' };
  let s = S.creer(user, { client_nom: d.client_nom, client_id: d.id, type: S.TYPES.includes(type) ? type : 'decouverte' }, { maintenant });
  const t = maintenant.toISOString();
  s = Records.update(ENTITE, s.id, { importe: true, fin: t, repliques: S.ajouterRepliques([], repliques.map((r) => ({ ...r, t })), { maintenant }) });
  const r = S.lancerPreparation(s, user, { maintenant, lire: lireModele });
  if (!r.ok) return r;
  return { ok: true, seance: r.seance, repliques: repliques.length, client: { id: d.id, nom: d.client_nom } };
}
