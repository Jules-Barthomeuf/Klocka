// Les rendez-vous de l'équipe et les notes de Gemini (17 déc. 2026, Jules : « un truc sur la plateforme pour avoir accès
// à toutes les transcriptions des rendez-vous : le résumé d'une présentation entre Christophe Lepas et Paul, le projet
// immobilier… comme les notes de Gemini »). Un compte rendu de Gemini (PDF, Word ou texte, exporté de Google Docs) est lu
// par le code seul, sans IA : titre, date, invités, résumé, décisions, étapes suivantes, détails, transcription horodatée.
// Il devient une séance de visio (SeanceVisio, `source: 'gemini'`, rangée d'office) : la fiche du client la montre dans
// ses appels, comme une visio enregistrée par l'extension. Le client est reconnu par son nom (ou son adresse) dans Twenty.

import { Records } from '../db.js';
import { motsDuNom, rapprocher } from '../fiche-dossier/drive-clients.js';

const ENTITE = 'SeanceVisio';
const norme = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9@._ -]+/g, ' ').replace(/\s+/g, ' ').trim();
const MOIS = { janv: 1, jan: 1, fevr: 2, feb: 2, fev: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 };
const DATE = /^([a-zéû]{3,5})\.? (\d{1,2}),? (\d{4})$/i;
const HEURE = /^(\d{2}):(\d{2}):(\d{2})$/;
const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi;
// Les lignes de Gemini qui ne disent rien du rendez-vous.
const BRUIT = [/^-- \d+ of \d+ --$/, /^Veuillez évaluer/i, /^enquête\.?$/i, /^Vous voulez en voir plus/i, /^Astuce\s*:/i, /^gauche\.?$/i,
  /^Nous vous conseillons d'examiner/i, /^pas d'erreur/i, /^contiennent pas d'erreur/i, /^prend des notes$/i, /^Que pensez-vous de la qualité/i,
  /^enquête pour nous faire part/i, /^ont été utiles\.?$/i, /^Cette transcription modifiable/i, /^erreurs\. Les utilisateurs/i,
  /^Pièces jointes\b/i, /^Enregistrements de réunions\b/i, /^Please (rate|review)/i, /^You should review Gemini/i];
const TITRES = {
  resume: /^(Résumé|Summary)$/i, decisions: /^(Décisions|Decisions)$/i, etapes: /^(Étapes suivantes|Prochaines étapes|Next steps|Suggested next steps)$/i,
  details: /^(Détails|Details)$/i,
};

const dateDe = (l) => {
  const m = String(l || '').trim().match(DATE);
  if (!m) return null;
  const mois = MOIS[norme(m[1]).replace(/\.$/, '').slice(0, 5)] || MOIS[norme(m[1]).slice(0, 4)] || MOIS[norme(m[1]).slice(0, 3)];
  return mois ? `${m[3]}-${String(mois).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
};
const secondes = (h) => { const m = String(h || '').match(/(\d{1,2}):(\d{2}):(\d{2})/); return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null; };
// Des lignes coupées par la page jointes en paragraphes : une ligne qui suit un mot coupé ou une phrase ouverte la continue.
const joindre = (lignes) => lignes.join(' ').replace(/\s+/g, ' ').trim();

/**
 * Pure : un compte rendu de Gemini lu. `texte` : le texte du PDF, du Word ou du Google Doc ; `fichier` : son nom
 * (« 2026-12-16 10h30 - Benjamin MARIE - Visio avec Klocka - Notes de Gemini.pdf » donne l'heure). Rend
 * `{ titre, client, date, heure, invites, emails, accroche, resume: [{ titre, texte }], decisions, etapes: [{ qui, texte }],
 * details: [{ titre, texte }], repliques: [{ n, nom, t, texte }], duree_min }`, ou `null` si ce n'est pas un compte rendu.
 */
export function lireNotesGemini(texte, { fichier = '' } = {}) {
  const lignes = String(texte || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/\t/g, ' ').trim()).filter((l) => l && !BRUIT.some((b) => b.test(l)));
  if (lignes.length < 5) return null;
  const nomFichier = String(fichier || '').replace(/\.[a-z0-9]+$/i, '').replace(/\s*-\s*Notes (de|by) Gemini$/i, '').trim();
  const mf = nomFichier.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2})h(\d{2})\s*-\s*(.+)$/);

  // Le début des notes complètes : la date, le titre (une ou deux lignes), « Invité … ». Sinon, le haut de la première page.
  const iInvite = lignes.findIndex((l) => /^(Invités?|Invited|Participants?)\b/i.test(l));
  const iDate = lignes.findIndex((l) => dateDe(l));
  let titre = null;
  if (iInvite > 0) {
    let d = iInvite - 1;
    while (d >= 0 && !dateDe(lignes[d])) d -= 1;
    if (d >= 0 && iInvite - d > 1 && iInvite - d <= 4) titre = joindre(lignes.slice(d + 1, iInvite));
  }
  if (!titre && iDate > 0) titre = lignes[iDate - 1];
  if (!titre && mf) titre = mf[4];
  titre = String(titre || nomFichier || 'Rendez-vous').replace(/\s+/g, ' ').trim();
  const date = (mf && mf[1]) || (iDate >= 0 ? dateDe(lignes[iDate]) : null);
  const heure = mf ? `${mf[2].padStart(2, '0')}:${mf[3]}` : null;
  const ligneInvites = iInvite >= 0 ? lignes[iInvite].replace(/^(Invités?|Invited|Participants?)\s*/i, '') : (iDate >= 0 ? lignes[iDate + 1] || '' : '');
  const emails = [...new Set((ligneInvites.match(EMAIL) || []).map((e) => e.toLowerCase()))];
  const invites = ligneInvites.replace(EMAIL, ',').split(',').map((x) => x.trim()).filter((x) => x && x.length < 60);

  // La transcription : après la ligne « … - Transcription » (ou « Transcription » seule) qui suit les notes.
  let iTr = -1;
  for (let i = lignes.length - 1; i >= 0; i -= 1) if (/(^|-\s*)(Transcription|Transcript)$/i.test(lignes[i]) && HEURE.test(lignes[i + 1] || '')) { iTr = i; break; }
  if (iTr < 0) iTr = lignes.findIndex((l, i) => HEURE.test(l) && /:\s/.test(lignes[i + 1] || ''));
  const notes = iTr >= 0 ? lignes.slice(0, iTr) : lignes;
  const tr = iTr >= 0 ? lignes.slice(iTr + 1) : [];

  // Les notes complètes : à partir du dernier « Résumé » (le premier est l'aperçu du mail de Gemini).
  const index = (re, depuis = 0) => { for (let i = depuis; i < notes.length; i += 1) if (re.test(notes[i])) return i; return -1; };
  let iRes = -1;
  for (let i = 0; i < notes.length; i += 1) if (TITRES.resume.test(notes[i])) iRes = i;
  const iDec = index(TITRES.decisions, Math.max(0, iRes));
  const iEt = index(TITRES.etapes, Math.max(0, iRes));
  const iDet = index(TITRES.details, Math.max(0, iRes));
  const bornes = [iRes, iDec, iEt, iDet, notes.length].filter((x) => x >= 0).sort((a, b) => a - b);
  const partie = (i) => (i < 0 ? [] : notes.slice(i + 1, bornes.find((b) => b > i) ?? notes.length));

  // Le résumé : une accroche, puis des intertitres courts suivis de leur paragraphe.
  const res = partie(iRes);
  const accroche = res[0] || null;
  const resume = [];
  for (const l of res.slice(1)) {
    const precedente = resume.at(-1);
    const intertitre = l.length <= 70 && !/[.,;:]$/.test(l) && (!precedente || /[.!?)]$/.test(precedente.texte));
    if (intertitre || !precedente) resume.push({ titre: intertitre ? l : null, texte: intertitre ? '' : l });
    else precedente.texte = `${precedente.texte} ${l}`.trim();
  }
  const puces = (ls) => {
    const out = [];
    for (const l of ls) {
      if (/^(En accord|Agreed|Décisions en attente|Pending)$/i.test(l)) continue;
      if (/^[●•\-*]\s*/.test(l) || !out.length) out.push(l.replace(/^[●•\-*]\s*/, ''));
      else out[out.length - 1] += ` ${l}`;
    }
    return out.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  };
  const decisions = puces(partie(iDec));
  const etapes = [];
  for (const l of partie(iEt)) {
    const m = l.replace(/^[●•\-*]\s*/, '').match(/^\[([^\]]{1,60})\]\s*(.*)$/);
    if (m) etapes.push({ qui: m[1].trim(), texte: m[2].trim() });
    else if (etapes.length) etapes[etapes.length - 1].texte += ` ${l}`;
    else etapes.push({ qui: null, texte: l });
  }
  // Les détails : « Intertitre: texte (00:03:03). » à la suite ; un nouvel intertitre commence après un point.
  const details = joindre(partie(iDet)).split(/(?<=[.)])\s+(?=[A-ZÀ-Ý][^:.()]{3,140}:\s)/)
    .map((x) => { const m = x.match(/^([^:]{3,140}):\s+([\s\S]+)$/); return m ? { titre: m[1].trim(), texte: m[2].trim() } : { titre: null, texte: x.trim() }; })
    .filter((x) => x.texte);

  // La transcription : « 00:00:56 » donne l'heure, « Nom: texte » ouvre une réplique, la ligne suivante la continue.
  const repliques = [];
  let t = 0;
  let duree = null;
  for (const l of tr) {
    const fin = l.match(/^(Transcription terminée après|Transcription ended after)\s+(\d{1,2}:\d{2}:\d{2})/i);
    if (fin) { duree = secondes(fin[2]); break; }
    if (HEURE.test(l)) { t = secondes(l); continue; }
    const m = l.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’.\- ]{0,48}):\s+(.*)$/);
    if (m && m[1].split(/\s+/).length <= 5) repliques.push({ nom: m[1].trim(), t, texte: m[2].trim() });
    else if (repliques.length) repliques[repliques.length - 1].texte += ` ${l}`;
  }
  const lues = repliques.map((r, i) => ({ n: i + 1, nom: r.nom, t: r.t, texte: r.texte.replace(/\s+/g, ' ').trim() })).filter((r) => r.texte);
  if (duree == null && lues.length) duree = lues.at(-1).t + 30;
  if (!accroche && !decisions.length && !details.length && !lues.length) return null;
  return {
    titre, client: clientDuTitre(titre, invites), date, heure, invites, emails, accroche,
    resume: resume.map((r) => ({ titre: r.titre, texte: r.texte.replace(/\s+/g, ' ').trim() })).filter((r) => r.texte || r.titre),
    decisions, etapes: etapes.map((e) => ({ qui: e.qui, texte: e.texte.replace(/\s+/g, ' ').trim() })), details, repliques: lues,
    duree_min: duree != null ? Math.max(1, Math.round(duree / 60)) : null,
  };
}

/** Pure : le client nommé par le titre (« Benjamin MARIE - Visio avec Klocka » → Benjamin MARIE), sinon un invité. */
export function clientDuTitre(titre, invites = []) {
  const morceaux = String(titre || '').split(/\s+[-–|]\s+|\s*\/\s*/).map((x) => x.trim()).filter(Boolean);
  const nom = morceaux.find((m) => !/klocka|visio|r[ée]union|appel|pr[ée]sentation|call|meet|point|rendez-vous|rdv/i.test(m) && m.split(/\s+/).length <= 4);
  if (nom) return nom;
  const m = String(titre || '').match(/(?:avec|with|x)\s+([A-ZÀ-Ý][\wÀ-ÿ'’-]+(?:\s+[A-ZÀ-Ý][\wÀ-ÿ'’-]+){0,3})/);
  if (m && !/klocka/i.test(m[1])) return m[1];
  return invites.find((i) => !/klocka|zulueta/i.test(i)) || null;
}

/** Pure : le type du rendez-vous, au titre et au résumé. Une présentation de projets, sinon un appel de stratégie. */
export function typeDuRendezVous(n) {
  const titre = String(n?.titre || '');
  if (/pr[ée]sentation|projets?|biens?\b|dossiers?\b|visite/i.test(titre)) return 'presentation';
  const resume = [n?.accroche, ...(n?.resume || []).map((r) => `${r.titre || ''} ${r.texte}`)].join(' ');
  return /(projets?|biens?|actifs?) (pr[ée]sent[ée]s|propos[ée]s)|pr[ée]sentation (des|de|du) (projets?|biens?|dossiers?|l'actif)/i.test(resume) ? 'presentation' : 'decouverte';
}

/** Le texte d'un fichier envoyé par l'écran : PDF, Word, ou texte. `contenu` en base64 pour les deux premiers. */
export async function texteDuFichier({ nom = '', contenu = '', texte = null } = {}) {
  if (typeof texte === 'string' && texte.trim()) return texte;
  const octets = Buffer.from(String(contenu || ''), 'base64');
  if (/\.pdf$/i.test(nom) || octets.subarray(0, 4).toString() === '%PDF') {
    const { PDFParse } = await import('pdf-parse');
    const p = new PDFParse({ data: new Uint8Array(octets) });
    try { return (await p.getText()).text || ''; } finally { await p.destroy().catch(() => {}); }
  }
  if (/\.docx$/i.test(nom)) {
    const mammoth = (await import('mammoth')).default;
    // En HTML puis en lignes : le texte brut de mammoth colle les titres du résumé à leur paragraphe.
    const html = (await mammoth.convertToHtml({ buffer: octets })).value || '';
    return html.replace(/<(br|\/p|\/h\d|\/li|\/tr|\/td)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '● ').replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
  }
  return octets.toString('utf8');
}

// Le membre de l'équipe qui a mené le rendez-vous : un invité qui porte le nom d'un admin.
function animateur(n, equipe) {
  const noms = [...(n.invites || []), ...new Set((n.repliques || []).map((r) => r.nom))].map(norme);
  return equipe.find((u) => { const mots = norme(u.full_name).split(' ').filter((m) => m.length > 2); return mots.length && noms.some((x) => mots.every((m) => x.includes(m)) || mots.slice(-1).every((m) => x.includes(m))); }) || null;
}

const MOTS_PAS_UN_NOM = /klocka|visio|r[ée]union|appel|pr[ée]sentation|call|meet|point|rendez-vous|rdv|notes?\b|gemini|strat[ée]gie|d[ée]couverte|projets?|transcri|enregistr/i;

/**
 * Pure : les noms possibles du client d'un rendez-vous, du plus sûr au moins sûr (18 déc. 2026, Jules : « plein de clients
 * pas remplis complètement » : seuls 39 rendez-vous sur 300 s'étaient reliés) : le nom lu au titre, chaque morceau du
 * titre (« Christophe Lepas et Paul Zulueta », « Lepas x Klocka »), les invités, puis ceux qui parlent dans la
 * transcription. Jamais un nom de l'équipe (`equipe` : les noms complets des admins).
 */
export function nomsCandidats(n, equipe = []) {
  const familles = equipe.flatMap((nom) => motsDuNom(nom).slice(1)).filter((m) => m.length >= 4);
  const deLEquipe = (nom) => { const m = motsDuNom(nom); return !m.length || m.some((x) => familles.includes(x) || x === 'zulueta'); };
  const morceaux = String(n?.titre || '').split(/\s+(?:[-–|&x+]|et|and|<>|avec|with)\s+|\s*[/:,()]\s*/i);
  const tous = [n?.client, ...morceaux, ...(n?.invites || []), ...new Set((n?.repliques || []).map((r) => r.nom))]
    .map((x) => String(x || '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && !MOTS_PAS_UN_NOM.test(x) && x.split(' ').length <= 4 && !deLEquipe(x));
  return [...new Map(tous.map((x) => [motsDuNom(x).join(' '), x])).values()];
}

/**
 * Pure : le client de Twenty d'un rendez-vous : par une adresse invitée (hors équipe), puis par chacun de ses noms
 * possibles, rapprochés comme ceux du Drive (drive-clients.js, `rapprocher` : un seul client doit répondre).
 */
export function clientDeTwentyPour(n, clients = [], { equipe = [] } = {}) {
  const emails = new Set((n?.emails || []).map((e) => String(e).toLowerCase()).filter((e) => e && !/@klocka\.immo$/.test(e)));
  // L'adresse où qu'elle soit sur la ligne (son mail, une note) ; celles de l'équipe sont déjà écartées.
  const parMail = emails.size ? clients.filter((c) => { const t = JSON.stringify(c).toLowerCase(); return [...emails].some((e) => t.includes(e)); }) : [];
  if (parMail.length === 1) return parMail[0];
  for (const nom of nomsCandidats(n, equipe)) {
    const { client } = rapprocher(nom, clients);
    if (client) return client;
  }
  return null;
}

/** Une séance de Gemini relue comme des notes, pour la relier après coup. */
const notesDeLaSeance = (s) => ({ titre: s.titre_visio, client: s.client_nom, invites: s.notes?.invites || [], emails: s.notes?.emails || [], repliques: s.repliques || [] });

/**
 * Relie à leur client de Twenty les rendez-vous de Gemini restés sans client, sans IA ; leurs répliques disent qui est
 * le client. Rend { relies, restes, ids }.
 */
export async function relierRendezVous({ clients = null, equipe = null } = {}) {
  const lus = clients || await (await import('../twenty.js')).lister('clientsListe', { limite: 2000 });
  const noms = equipe || Records.list('User').filter((u) => u.role === 'admin' && u.full_name).map((u) => u.full_name);
  const seules = Records.filter(ENTITE, { source: 'gemini' }).filter((s) => !s.client_twenty_id && !s.essai);
  const ids = [];
  for (const s of seules) {
    const c = clientDeTwentyPour(notesDeLaSeance(s), lus, { equipe: noms });
    if (!c) continue;
    const nomClient = (typeof c.name === 'string' ? c.name : [c.name?.firstName, c.name?.lastName].filter(Boolean).join(' ')) || s.client_nom;
    const motsClient = motsDuNom(nomClient);
    const estClient = (nom) => motsDuNom(nom).some((m) => motsClient.includes(m));
    Records.update(ENTITE, s.id, {
      client_twenty_id: c.id, client_nom: nomClient, client_id: Records.filter('DemandeClient', { twenty_id: c.id })[0]?.id || s.client_id || null,
      repliques: (s.repliques || []).map((r) => ({ ...r, qui: estClient(r.nom) ? 'client' : 'paul' })),
    });
    ids.push(s.id);
  }
  return { relies: ids.length, restes: seules.length - ids.length, ids };
}

// Relier à la main (18 déc. 2026, Jules : « l'avis de chaque personne sur les projets qu'on a présentés, c'est crucial ») :
// les rendez-vous que le code n'a pas su relier, un client choisi d'un clic, ou « Pas un client » (réunion interne…).
// La lecture par Haiku suit dans la route, plafond 3 $ en tout (accord de Jules du 18 déc.).
export function relierALaMain(id, { twenty_id = null, nom = null, pas_un_client = false } = {}) {
  const s = Records.get(ENTITE, String(id || ''));
  if (!s || s.essai) return { ok: false, status: 404, error: 'Rendez-vous introuvable.' };
  if (pas_un_client) return { ok: true, seance: Records.update(ENTITE, s.id, { pas_un_client: true, client_twenty_id: null }) };
  const tid = String(twenty_id || '').trim();
  if (!tid) return { ok: false, error: 'Aucun client choisi.' };
  const nomClient = String(nom || '').trim() || s.client_nom || null;
  const motsClient = motsDuNom(nomClient);
  const estClient = (n) => motsDuNom(n).some((m) => motsClient.includes(m));
  const change = s.client_twenty_id !== tid;
  return { ok: true, change, seance: Records.update(ENTITE, s.id, {
    client_twenty_id: tid, client_nom: nomClient, pas_un_client: false,
    client_id: Records.filter('DemandeClient', { twenty_id: tid })[0]?.id || null,
    repliques: (s.repliques || []).map((r) => (r.nom ? { ...r, qui: estClient(r.nom) ? 'client' : 'paul' } : r)),
    ...(change ? { contexte_lu: null } : {}),
  }) };
}

/** Les noms à chercher pour un rendez-vous sans client : ceux du titre et des invités, hors équipe. */
export const candidatsDe = (s) => nomsCandidats(notesDeLaSeance(s), nomsEquipe()).slice(0, 4);

/**
 * Un compte rendu de Gemini rangé : une séance de visio née « rangée », datée du rendez-vous, avec les notes de Gemini
 * et la transcription. Le même compte rendu importé deux fois n'en fait qu'une (`source_cle`). Aucune IA.
 */
const nomsEquipe = () => Records.list('User').filter((u) => u.role === 'admin' && u.full_name).map((u) => u.full_name);

export async function importerNotes(user, fichier, { clients = null, maintenant = new Date() } = {}) {
  const texte = await texteDuFichier(fichier);
  const n = lireNotesGemini(texte, { fichier: fichier?.nom });
  if (!n) return { ok: false, error: `${fichier?.nom || 'Ce fichier'} : pas un compte rendu de Gemini lisible.` };
  const source_cle = `gemini:${norme(n.titre)}:${n.date || ''}:${n.heure || ''}`;
  let lus = clients;
  const twenty = async () => { if (!lus) { try { lus = await (await import('../twenty.js')).lister('clientsListe', { limite: 2000 }); } catch { lus = []; } } return lus; };
  const deja = Records.filter(ENTITE, { source_cle })[0];
  if (deja) {
    // Déjà là : relié à Twenty s'il ne l'était pas (le client a pu y entrer depuis).
    const c = deja.client_twenty_id ? null : clientDeTwentyPour(n, await twenty(), { equipe: nomsEquipe() });
    const s = c ? Records.update(ENTITE, deja.id, { client_twenty_id: c.id, client_id: Records.filter('DemandeClient', { twenty_id: c.id })[0]?.id || deja.client_id || null }) : deja;
    return { ok: true, deja: true, seance: vueRendezVous(s) };
  }
  const equipe = Records.list('User').filter((u) => u.role === 'admin' && u.full_name);
  const c = clientDeTwentyPour(n, await twenty(), { equipe: equipe.map((u) => u.full_name) });
  const anim = animateur(n, equipe);
  const debut = n.date ? heureDeParis(n.date, n.heure || '09:00') : maintenant;
  const fin = new Date(debut.getTime() + (n.duree_min || 30) * 60000);
  const nomClient = c ? (typeof c.name === 'string' ? c.name : [c.name?.firstName, c.name?.lastName].filter(Boolean).join(' ')) || n.client : n.client;
  const demande = c ? Records.filter('DemandeClient', { twenty_id: c.id })[0] : null;
  const motsClient = norme(nomClient).split(' ').filter((m) => m.length > 2);
  const estClient = (nom) => norme(nom).split(' ').some((m) => motsClient.includes(m));
  const s = Records.create(ENTITE, {
    par: anim?.email || user?.email || null, importe_par: user?.email || null, source: 'gemini', source_cle, fichier: String(fichier?.nom || '').slice(0, 200),
    debut: debut.toISOString(), fin: fin.toISOString(), etat: 'rangee', type: typeDuRendezVous(n), plateforme: 'meet', titre_visio: n.titre.slice(0, 200),
    client_nom: nomClient || null, client_twenty_id: c?.id || null, client_id: demande?.id || null,
    contact: n.emails[0] ? { email: n.emails[0], telephone: null } : undefined,
    repliques: n.repliques.map((r) => ({ n: r.n, qui: estClient(r.nom) ? 'client' : 'paul', nom: r.nom, texte: r.texte, t: new Date(debut.getTime() + r.t * 1000).toISOString(), s: r.t })),
    resume: [n.accroche, ...n.resume.map((r) => r.texte)].filter(Boolean).join(' ').slice(0, 4000) || null,
    notes: { accroche: n.accroche, resume: n.resume, decisions: n.decisions, etapes: n.etapes, details: n.details, invites: n.invites, emails: n.emails },
    reponses: {}, a_completer: [], lu_jusqua: 0,
  });
  return { ok: true, seance: vueRendezVous(s) };
}

// --- Depuis Google Drive (17 déc. 2026, Jules : « Importer me redirige vers le Drive, je sélectionne ce que je veux et ça
// les remplit ») : le sélecteur de Google rend des fichiers et des dossiers ; un dossier est lu en entier (sous-dossiers
// compris), et seuls les comptes rendus y sont gardés (Google Doc, PDF, Word dont le nom dit Gemini ou Transcription :
// le dossier « Meet Recordings » range aussi les vidéos). Chaque fichier est ensuite importé seul, à la demande de l'écran,
// qui montre l'avancée. Un fichier du Drive déjà importé ne se retélécharge pas (`drive_id`).

const MIME_DOSSIER = 'application/vnd.google-apps.folder';
const MIME_LISIBLES = /^(application\/vnd\.google-apps\.document|application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain)$/;
export const estCompteRendu = (f, { dans_dossier = false } = {}) => MIME_LISIBLES.test(String(f?.mime || '')) && (!dans_dossier || /gemini|transcri/i.test(String(f?.nom || '')));

/** Le compte Google de la personne, avec le Drive (le sien seulement, comme le « + » partout). */
export async function compteDrivePropre(user) {
  const { listAccounts } = await import('../email.js');
  return (listAccounts(user?.email) || []).find((a) => a.peut_drive)?.id || null;
}

/** Les comptes rendus d'un choix dans Google Drive, dossiers dépliés, avec ceux déjà importés. */
export async function listeDuDrive(user, selection = [], { G = null, compte: impose = null } = {}) {
  const compte = impose || await compteDrivePropre(user);
  if (!compte) return { ok: false, error: "Aucun compte Google avec le Drive n'est connecté à votre profil." };
  const D = G || await import('../google-drive.js');
  const choix = (Array.isArray(selection) ? selection : []).filter((x) => x?.drive_id).slice(0, 300);
  const fichiers = [];
  for (const x of choix) {
    if (x.mime === MIME_DOSSIER) {
      const c = await D.contenuDossier(compte, String(x.drive_id), { maxFichiers: 1000 });
      for (const f of c.fichiers) if (estCompteRendu(f, { dans_dossier: true })) fichiers.push({ drive_id: f.drive_id, nom: f.nom, mime: f.mime });
    } else if (estCompteRendu(x)) fichiers.push({ drive_id: String(x.drive_id), nom: String(x.nom || 'Sans nom'), mime: x.mime });
  }
  const vus = new Set(Records.list(ENTITE).map((s) => s.drive_id).filter(Boolean));
  const uniques = [...new Map(fichiers.map((f) => [f.drive_id, f])).values()];
  return { ok: true, fichiers: uniques.map((f) => ({ ...f, deja: vus.has(f.drive_id) })) };
}

/** Un compte rendu du Drive importé : téléchargé (un Google Doc sort en PDF), lu, rangé. */
export async function importerDuDrive(user, { drive_id, nom = '' } = {}, { G = null, clients = null, compte: impose = null } = {}) {
  const id = String(drive_id || '');
  if (!id) return { ok: false, error: 'Fichier inconnu.' };
  const deja = Records.filter(ENTITE, { drive_id: id })[0];
  if (deja) return { ok: true, deja: true, seance: vueRendezVous(deja) };
  const compte = impose || await compteDrivePropre(user);
  if (!compte) return { ok: false, error: "Aucun compte Google avec le Drive n'est connecté à votre profil." };
  const D = G || await import('../google-drive.js');
  const f = await D.telechargerFichier(compte, id, { propre: true });
  const r = await importerNotes(user, { nom: f.nom || nom, contenu: f.buffer.toString('base64') }, { clients });
  if (r.ok && r.seance?.id) Records.update(ENTITE, r.seance.id, { drive_id: id });
  return r;
}

/** Pure : une date et une heure de Paris (« 2026-12-16 », « 10:30 ») en instant, quel que soit le fuseau du serveur. */
export function heureDeParis(date, heure) {
  const brut = Date.parse(`${date}T${heure}:00Z`);
  const vu = new Date(brut).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T');
  return new Date(brut - (Date.parse(`${vu}Z`) - brut));
}

const prenom = (email) => { const p = String(email || '').split('@')[0].split(/[._-]/)[0]; return p ? p[0].toUpperCase() + p.slice(1) : null; };
const TYPES = { decouverte: 'Appel de stratégie', presentation: 'Présentation', enregistrement: 'Appel enregistré' };

/** Pure : une ligne de la liste des rendez-vous. */
export function vueRendezVous(s) {
  const d = Date.parse(s.debut), f = Date.parse(s.fin);
  return {
    id: s.id, titre: s.titre_visio || `${TYPES[s.type || 'decouverte'] || 'Rendez-vous'}${s.client_nom ? ` · ${s.client_nom}` : ''}`,
    type: s.type || 'decouverte', sorte: TYPES[s.type || 'decouverte'] || 'Rendez-vous', client: s.client_nom || null, client_twenty_id: s.client_twenty_id || null, client_id: s.client_id || null,
    le: s.debut || null, duree_min: Number.isFinite(d) && Number.isFinite(f) ? Math.max(1, Math.round((f - d) / 60000)) : null,
    par: prenom(s.par) || 'Klocka', source: s.source || (s.importe ? 'import' : 'extension'),
    accroche: s.notes?.accroche || null, resume: String(s.resume || '').replace(/\s+/g, ' ').trim().slice(0, 320) || null,
    repliques: (s.repliques || []).length,
    sans_client: !s.client_twenty_id && !s.pas_un_client, pas_un_client: !!s.pas_un_client, lu: !!s.contexte_lu,
    // Les sortes de ses moments forts, pour les points de couleur des Présentations récentes (18 déc. 2026).
    moments_sortes: Array.isArray(s.moments) ? s.moments.map((m) => m.sorte) : null,
  };
}

/** Pure : un rendez-vous ouvert, comme les notes de Gemini : résumé, décisions, étapes, détails, transcription. */
export function rendezVousOuvert(s) {
  const n = s.notes || {};
  const nomDe = (r) => r.nom || (r.qui === 'client' ? s.client_nom || 'Client' : r.qui === 'paul' ? prenom(s.par) || 'Klocka' : '');
  const debut = Date.parse(s.debut);
  return {
    ...vueRendezVous(s),
    invites: n.invites || [], accroche: n.accroche || null,
    resume_parties: n.resume?.length ? n.resume : (s.resume ? [{ titre: null, texte: s.resume }] : []),
    decisions: n.decisions || [], etapes: n.etapes || [], details: n.details || [], ressenti: s.ressenti || null, extrait: s.extrait || null,
    moments: Array.isArray(s.moments) ? s.moments : null,
    repliques: (s.repliques || []).map((r) => ({ n: r.n, nom: nomDe(r), qui: r.qui === 'client' ? 'client' : 'equipe', texte: r.texte,
      s: Number.isFinite(r.s) ? r.s : (Number.isFinite(debut) && Date.parse(r.t) ? Math.max(0, Math.round((Date.parse(r.t) - debut) / 1000)) : null) })),
  };
}

/** Tous les rendez-vous de l'équipe, du plus récent au plus ancien (hors essais et visios abandonnées). */
export function rendezVousDeLEquipe(seances = Records.list(ENTITE)) {
  return seances
    .filter((s) => !s.essai && s.etat !== 'abandonnee' && ((s.repliques || []).length || s.resume))
    .sort((a, b) => String(b.debut || '').localeCompare(String(a.debut || '')))
    .map(vueRendezVous);
}
