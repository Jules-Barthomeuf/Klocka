// Le mode visio (28 nov. 2026, Jules : « Paul fait ses visios sur Teams ou Google Meet ; il tape sur l'extension, mode
// visio, un panneau à droite qui se remplit en même temps, chaque question du questionnaire »). Une séance = une visio
// de découverte : l'extension capte les deux voix (Paul, le client) dans la page de la visio, les transcrit en temps
// réel (Voxtral, par le relais d'écoute) et envoie ici les répliques finies. Toutes les trente secondes environ, un
// modèle rapide relit ce qui est nouveau et rattache chaque réponse à son code (P2, F1…) avec la citation exacte et sa
// confiance. À la fin, Paul dicte son ressenti (bloc R), le modèle principal relit tout et prépare la fiche de sortie ;
// Paul la corrige et donne son OK : elle part sur la fiche client (DemandeClient) et dans Twenty, comme un appel
// enregistré (server/clients-equipe.js). Rien ne part sans ce OK. L'audio n'est jamais gardé ; la transcription l'est,
// avec l'appel (décision de Jules du 13 oct. : la transcription est gardée).

import { Records } from '../db.js';
import { corrigerKlocka, NOTE_KLOCKA } from '../klocka-nom.js';
import { SUIVIES, QUESTIONS, PAR_CODE, INDISPENSABLES, FICHE_SORTIE, VERSION, enTexte } from './questionnaire.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'SeanceVisio';
const MODELE_RAPIDE = MODELE_LEGER;
// Une relecture au plus toutes les quatre secondes, et seulement s'il s'est dit quelque chose de nouveau (28 nov. 2026,
// Jules : « c'est très lent, on a l'impression que ça ne marche pas » ; c'était vingt secondes). Un bout court (« Oui. »)
// attend la suite, cinq secondes au plus.
const ECART_MIN_MS = 4000;
const NOUVEAU_MIN = 25;
const COURT_MAX_MS = 5000;
const ESSAI_ECART_MS = 2000;
const CONFIANCES = ['haute', 'moyenne', 'basse'];
const PLATEFORMES = ['meet', 'teams'];
// Deux sortes de visio (29 nov. 2026, Jules : « pas forcément que le questionnaire de découverte ; il faut que ça serve aux
// autres quand ils font une présentation avec un client ») : la découverte (le questionnaire suivi en direct) et la
// présentation (la transcription seule ; à la fin, le ressenti du client sur chaque projet, les prochaines actions).
// Puis l'enregistrement simple (14 déc. 2026, Jules : « il faut que ce soit plus simple ; on partage notre écran, il faut
// pouvoir fermer l'extension et que ça enregistre quand même ; noter dans Twenty, la fiche, partout, ce n'est pas clair ») :
// un clic pour enregistrer, rien pendant l'appel, et à la fin la transcription brute rangée sur la fiche du client, sans IA,
// sans validation, sans Twenty ni mail. L'IA ne lit l'appel qu'à la demande, plus tard.
export const TYPES = ['decouverte', 'presentation', 'enregistrement'];

const texte = (v, max = 2000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

// --- La séance -------------------------------------------------------------------

export function creer(user, { client_nom = null, client_id = null, client_email = null, plateforme = null, titre = null, type = 'decouverte', essai = null } = {}, { maintenant = new Date() } = {}) {
  // L'adresse vient de l'invitation de l'agenda (29 nov. 2026) : elle sert au mail de suite si la visio ne la dit pas.
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(client_email || '').trim()) ? String(client_email).trim().toLowerCase() : null;
  return Records.create(ENTITE, {
    par: user?.email || null, debut: maintenant.toISOString(), fin: null, etat: 'en_cours', version: VERSION, type: TYPES.includes(type) ? type : 'decouverte',
    plateforme: PLATEFORMES.includes(plateforme) ? plateforme : null, titre_visio: texte(titre, 200),
    client_nom: texte(client_nom, 120), client_id: texte(client_id, 80),
    repliques: [], lu_jusqua: 0, lu_le: null, reponses: {}, ressenti: null, fiche: null, resume: null, a_completer: [],
    ...(email ? { contact: { email, telephone: null } } : {}),
    // Un appel d'essai (30 nov. 2026, server/visio/essai.js) : le vrai chemin, mais rien ne part au OK.
    ...(essai ? { essai: true, essai_id: texte(String(essai), 80) } : {}),
  });
}

/** La séance, à la personne qui l'a lancée seulement. */
export function lire(id, user) {
  const s = Records.get(ENTITE, String(id || ''));
  if (!s || (user?.email && s.par && s.par !== user.email)) return null;
  return s;
}

/** Ce que le panneau reçoit (sans la transcription entière, qui reste ici). */
export function vue(s) {
  return {
    id: s.id, type: s.type || 'decouverte', projets: s.projets || [], etat: s.etat, debut: s.debut, fin: s.fin, client_nom: s.client_nom, client_id: s.client_id, plateforme: s.plateforme,
    reponses: s.reponses || {}, repliques: (s.repliques || []).length, lu_jusqua: s.lu_jusqua || 0,
    ressenti: s.ressenti, fiche: s.fiche, resume: s.resume, preparation_erreur: s.preparation_erreur || null, a_completer: s.a_completer || [], pour_mandataires: s.pour_mandataires || null,
    client_cree: s.client_cree || null, appel_id: s.appel_id || null, crm: s.crm || null,
    raisonnement: s.raisonnement || [], propositions: s.propositions || null, contact: s.contact || null, recu: s.recu || null,
    twenty_existant: !s.essai && !!(s.client_id && Records.get('DemandeClient', s.client_id)?.monday_id), essai: !!s.essai,
  };
}

export function renommer(s, { client_nom, client_id } = {}) {
  const patch = {};
  if (client_nom !== undefined) patch.client_nom = texte(client_nom, 120);
  if (client_id !== undefined) patch.client_id = texte(client_id, 80);
  return Records.update(ENTITE, s.id, patch);
}

/**
 * Pure : les répliques reçues ajoutées aux précédentes. Chacune porte son numéro (`n`, donné par l'extension) : une
 * réplique renvoyée après une coupure n'est pas comptée deux fois.
 */
export function ajouterRepliques(avant = [], recues = [], { maintenant = new Date() } = {}) {
  const vus = new Set(avant.map((r) => r.n));
  const nouvelles = [];
  for (const r of Array.isArray(recues) ? recues : []) {
    const n = Number(r?.n);
    const t = texte(r?.texte, 4000);
    if (!Number.isFinite(n) || vus.has(n) || !t) continue;
    vus.add(n);
    // « salle » : le micro de la pièce en mode haut-parleur, Paul et le client mêlés, sans nom.
    nouvelles.push({ n, qui: ['paul', 'salle'].includes(r.qui) ? r.qui : 'client', texte: corrigerKlocka(t), t: texte(r.t, 40) || maintenant.toISOString() });
  }
  return [...avant, ...nouvelles].sort((a, b) => a.n - b.n).slice(-4000);
}

export function poserRepliques(s, recues, opts) {
  return Records.update(ENTITE, s.id, { repliques: ajouterRepliques(s.repliques || [], recues, opts) });
}

/** Pure : la transcription lisible, une réplique par ligne ; une réplique de la pièce (haut-parleur) sans nom. */
export function transcription(repliques = [], { client = 'Client', paul = 'Paul' } = {}) {
  return repliques.map((r) => (r.qui === 'salle' ? `— ${r.texte}` : `${r.qui === 'paul' ? paul : client} : ${r.texte}`)).join('\n');
}

// Le mode haut-parleur : une seule voix pour toute la pièce, à démêler par le sens.
const NOTE_PIECE = "Les lignes qui commencent par « — » viennent du micro de la pièce (Paul sans écouteurs) : Paul et le client y sont mêlés, sans nom. Déduis qui parle par le sens : une question, une relance ou une reformulation est de Paul ; ce qui dit la situation, les moyens, les envies ou les refus de l'investisseur vient du client. Une réponse qui suit une question de Paul compte comme réponse du client.";
const aDesLignesDePiece = (t) => /^— /m.test(t);

/** Pure : faut-il relire ? Du nouveau assez long, et la dernière lecture assez loin. */
export function aRelire(s, { maintenant = new Date(), force = false } = {}) {
  const nouvelles = (s.repliques || []).filter((r) => r.n > (s.lu_jusqua || 0));
  if (!nouvelles.length) return false;
  if (force) return true;
  const longueur = nouvelles.reduce((t, r) => t + r.texte.length, 0);
  // L'essai joué va vite (12 déc. 2026, Jules : « en trente secondes, toutes les questions remplies ») : une relecture
  // toutes les deux secondes au plus, sans attendre la suite d'un bout court.
  if (!s.essai && longueur < NOUVEAU_MIN && maintenant - new Date(nouvelles.at(-1).t) < COURT_MAX_MS) return false;
  return !s.lu_le || maintenant - new Date(s.lu_le) >= (s.essai ? ESSAI_ECART_MS : ECART_MIN_MS);
}

// --- La lecture en direct --------------------------------------------------------

export const SCHEMA_SUIVI = {
  type: 'object',
  properties: {
    reponses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'le code de la question (P2, F1…)' },
          etat: { type: 'string', enum: ['repondu', 'a_creuser'], description: "repondu : le client a donné une réponse nette ; a_creuser : il a abordé le point mais la réponse reste vague, à préciser" },
          valeur: { type: 'string', description: "la réponse en quelques mots, avec ses chiffres (« SCI à l'IS, déjà créée », « 900 k€ frais compris »)" },
          citation: { type: 'string', description: 'les mots exacts du client (ou de Paul quand le client confirme), recopiés de la transcription, 25 mots au plus' },
          confiance: { type: 'string', enum: CONFIANCES },
        },
        required: ['code', 'etat', 'valeur', 'citation', 'confiance'],
      },
    },
  },
  required: ['reponses'],
};

const resumeReponses = (reponses = {}) => Object.entries(reponses).map(([code, r]) => `${code} (${r.etat === 'repondu' ? 'répondu' : 'à creuser'}) : ${r.valeur}`).join('\n') || '(rien encore)';

export function consigneSuivi({ avant, nouveau, reponses, client = 'le client' }) {
  return `Tu suis en direct un appel de stratégie entre Paul, conseiller chez Klocka, et ${client}, un investisseur qui a signé avec Klocka et veut acheter des murs de commerce loués : on définit sa stratégie, ses doutes et ses craintes, les projets qu'il veut et ceux qu'il ne veut pas. ${NOTE_KLOCKA}

Le questionnaire de Paul (★ = indispensable) :
${enTexte(SUIVIES)}

Ce qui est déjà relevé :
${resumeReponses(reponses)}

Ce qui s'est dit juste avant (contexte, déjà lu) :
${avant || '(début de la visio)'}

CE QUI VIENT D'ÊTRE DIT (à lire) :
${nouveau}

${aDesLignesDePiece(nouveau) ? `${NOTE_PIECE}\n\n` : ''}Relève seulement les réponses que le passage à lire apporte, ou qui corrigent ce qui est déjà relevé. Paul ne suit pas l'ordre : une réponse se rattache à sa question où qu'elle tombe, même si Paul ne l'a pas posée. Une réponse vient du client ; ce que Paul dit ne compte que si le client le confirme (« oui, c'est ça »). La reformulation de Paul (« si je résume… ») corrigée par le client est le passage le plus fiable. Ne devine rien : rien de dit, rien de relevé. Un point abordé mais flou : etat a_creuser. Une réponse déjà relevée et inchangée : ne la répète pas. La transcription est automatique, parfois imparfaite ; les montants en « k » sont des milliers d'euros.`;
}

/** Pure : un code de question suivi pendant l'appel, ou null. */
const codeSuivi = (c) => { const k = String(c || '').trim().toUpperCase(); return PAR_CODE[k] && !PAR_CODE[k].apres ? k : null; };

/**
 * Pure : les réponses relues fusionnées aux précédentes. Une réponse nette n'est jamais rabaissée en « à creuser » ;
 * une nouvelle valeur remplace l'ancienne (le client a précisé ou changé d'avis), l'ancienne reste dans `avant`.
 */
export function fusionner(reponses = {}, lues = [], { maintenant = new Date(), codes = codeSuivi } = {}) {
  const suite = { ...reponses };
  const changes = [];
  for (const l of Array.isArray(lues) ? lues : []) {
    const code = codes(l?.code);
    const valeur = texte(l?.valeur, 400);
    if (!code || !valeur) continue;
    const etat = l.etat === 'a_creuser' ? 'a_creuser' : 'repondu';
    const ancienne = suite[code];
    if (ancienne?.etat === 'repondu' && etat === 'a_creuser') continue;
    if (ancienne && ancienne.valeur === valeur && ancienne.etat === etat) continue;
    suite[code] = {
      etat, valeur, citation: texte(l.citation, 400), confiance: CONFIANCES.includes(l.confiance) ? l.confiance : 'moyenne', le: maintenant.toISOString(),
      ...(ancienne && ancienne.valeur !== valeur ? { avant: [{ valeur: ancienne.valeur, citation: ancienne.citation || null }, ...(ancienne.avant || [])].slice(0, 3) } : {}),
    };
    changes.push(code);
  }
  return { reponses: suite, changes };
}

const enLecture = new Set();

/** Relit ce qui est nouveau, si c'est le moment ; rend la séance (relue ou non) et les codes qui ont bougé. */
export async function suivre(s, user, { maintenant = new Date(), force = false, lire: lireModele = null } = {}) {
  if (s.etat !== 'en_cours' || (s.type || 'decouverte') !== 'decouverte' || enLecture.has(s.id) || !aRelire(s, { maintenant, force })) return { seance: s, changes: [] };
  enLecture.add(s.id);
  try {
    const repliques = s.repliques || [];
    const nouvelles = repliques.filter((r) => r.n > (s.lu_jusqua || 0));
    const dejaLues = repliques.filter((r) => r.n <= (s.lu_jusqua || 0));
    const noms = { client: s.client_nom || 'Client', paul: 'Paul' };
    const avant = transcription(dejaLues, noms).slice(-1500);
    const nouveau = transcription(nouvelles, noms).slice(-12000);
    const jusqua = nouvelles.at(-1).n;
    const appeler = lireModele || (async () => {
      const { invokeLLM } = await import('../llm.js');
      return invokeLLM({ prompt: consigneSuivi({ avant, nouveau, reponses: s.reponses, client: s.client_nom || 'le client' }), response_json_schema: SCHEMA_SUIVI, modele: MODELE_RAPIDE, max_tokens: 2000 });
    });
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: 'suivre une visio', par: user?.email || null, sur: s.id }, appeler);
    const { reponses, changes } = fusionner(Records.get(ENTITE, s.id)?.reponses || s.reponses, resultat?.reponses, { maintenant });
    const seance = Records.update(ENTITE, s.id, { reponses, lu_jusqua: jusqua, lu_le: maintenant.toISOString() });
    return { seance, changes };
  } finally {
    enLecture.delete(s.id);
  }
}

// --- La fin : le ressenti, la fiche de sortie ------------------------------------

export const SCHEMA_FIN = {
  type: 'object',
  properties: {
    reponses: SCHEMA_SUIVI.properties.reponses,
    fiche: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cle: { type: 'string', enum: FICHE_SORTIE.map((f) => f.cle) },
          valeur: { type: 'string', description: "la valeur ; un nombre en chiffres seuls (900000, 6.5) ; une liste séparée par des virgules ; une liste fermée : l'une des options exactement" },
          citation: { type: 'string', description: 'les mots exacts qui la fondent, 25 mots au plus ; vide si elle vient du ressenti de Paul' },
          confiance: { type: 'string', enum: CONFIANCES },
        },
        required: ['cle', 'valeur', 'confiance'],
      },
    },
    resume: { type: 'string', description: 'le client en cinq lignes : qui il est, ce qu\'il cherche, ses moyens, ce qui le fait avancer, la suite' },
    prenom: { type: 'string', description: 'prénom du client si dit, sinon chaîne vide' },
    nom: { type: 'string', description: 'nom du client si dit, sinon chaîne vide' },
    email: { type: 'string', description: 'adresse mail du client si dite, sinon chaîne vide' },
    telephone: { type: 'string', description: 'téléphone du client si dit, sinon chaîne vide' },
    pour_mandataires: { type: 'string', description: "sa recherche en une ou deux phrases pour des mandataires : sans nom, sans contact, sans détail qui l'identifie" },
    raisonnement: { type: 'array', items: { type: 'string' }, description: "trois à cinq phrases courtes, à la première personne, sur ce que tu as compris et ce que tu en fais (« Il achète en SCI à l'IS, déjà créée. », « Le financement reste flou : je le laisse à creuser. »)" },
    mail: {
      type: 'object',
      description: "le mail de suite de Paul au client, s'il y a lieu (remerciement, ce qui a été convenu, la suite) ; vide si rien ne s'y prête",
      properties: { objet: { type: 'string' }, corps: { type: 'string', description: 'vouvoiement, cinq à dix lignes, sans formule creuse ; finit par « Bien à vous, » puis {signature} sur la ligne suivante' } },
    },
    relance: {
      type: 'object',
      description: 'la prochaine action de Paul envers ce client (envoyer des biens, rappeler, un document à recevoir)',
      properties: {
        titre: { type: 'string', description: 'courte, commence par un verbe : « Envoyer trois biens à Marc »' },
        echeance: { type: 'string', description: 'AAAA-MM-JJ, la date dite ; à défaut, trois jours ouvrés après la visio' },
        contexte: { type: 'array', items: { type: 'string' }, description: 'ce que Paul doit obtenir ou préparer, une ligne chacun, quatre au plus' },
      },
    },
  },
  required: ['reponses', 'fiche', 'resume'],
};

const optionsDe = (f) => (f.options || []).map((o) => o.toLowerCase());

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const iso = (d) => d.toISOString().slice(0, 10);
/** Pure : « samedi 29 novembre 2026 (2026-11-29) », pour que le modèle compte les jours sans se tromper. */
export const jourDit = (d) => `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()} (${iso(d)})`;
/** Pure : trois jours ouvrés après `d`, la relance par défaut. */
export function troisJoursOuvres(d) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
  for (let n = 0; n < 3;) { x.setUTCDate(x.getUTCDate() + 1); if (x.getUTCDay() % 6) n += 1; }
  return iso(x);
}
const dateOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) ? String(v) : null);

export function consigneFin({ transcription: t, reponses, ressenti, client = 'le client', aujourdhui = new Date(), paul = 'Paul' }) {
  const fiche = FICHE_SORTIE.map((f) => `${f.cle} (${f.libelle}, d'après ${f.source}${f.options ? ` ; l'une de : ${f.options.join(' / ')}` : ''})`).join('\n');
  return `Voici un appel de stratégie entier entre Paul, conseiller chez Klocka (investissement en murs commerciaux loués), et ${client}, un investisseur qui a signé avec Klocka : on y définit sa stratégie, ses doutes et ses craintes, les projets qu'il veut et ceux qu'il ne veut pas. ${NOTE_KLOCKA}

Le questionnaire de Paul (★ = indispensable) :
${enTexte(QUESTIONS)}

Ce que la lecture en direct a relevé (à vérifier sur la transcription, corriger si besoin) :
${resumeReponses(reponses)}

Ce que Paul a dicté juste après l'appel (son ressenti, bloc R) :
${ressenti || '(rien dicté)'}

TRANSCRIPTION :
${t}

${aDesLignesDePiece(t) ? `${NOTE_PIECE}\n\n` : ''}1. reponses : toutes les questions qui ont une réponse, avec la citation exacte et la confiance. Les codes R1 à R5 viennent du ressenti de Paul (citation vide), complété par ce que tu repères dans le texte (hésitations, revirements).
2. fiche : la fiche de sortie, un champ par ligne, seulement ceux qui ont une valeur :
${fiche}
3. resume, coordonnées si dites, pour_mandataires.
4. raisonnement : ce que tu as compris, en trois à cinq phrases courtes, comme tu le dirais à Paul.
5. mail : le mail que ${paul} enverrait au client ce soir : la stratégie convenue en quelques lignes (ce qu'on cherche, ce qu'on écarte), une réponse à la crainte principale s'il en a dit une, la suite. Vouvoiement. Rien d'inventé : seulement ce qui s'est dit.
6. relance : la prochaine action de Paul. Nous sommes le ${jourDit(aujourdhui)} ; « jeudi prochain » se compte depuis cette date.
Ne devine rien : une valeur non dite n'apparaît pas. Les montants en « k » sont des milliers d'euros. Un budget dit en fourchette : la borne haute pour budget_max.`;
}

/** Pure : une valeur de la fiche ramenée à son type. */
export function valeurDeFiche(f, brut) {
  if (brut == null) return null;
  if (Array.isArray(brut)) return f.type === 'multi' ? brut.map((x) => texte(String(x), 80)).filter(Boolean) : null;
  const t = String(brut).trim();
  if (!t) return null;
  if (f.type === 'nombre') {
    const m = t.replace(/\s/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/);
    if (!m) return null;
    let n = Number(m[0]);
    if (/k€?$|k\b/i.test(t) && n < 100000) n *= 1000;
    if (/m€?$|\bM\b/.test(t) && n < 1000) n *= 1000000;
    return Number.isFinite(n) ? n : null;
  }
  if (f.type === 'multi') return t.split(/\s*[,;/]\s*|\s+et\s+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  if (f.type === 'liste') { const o = optionsDe(f); const k = o.indexOf(t.toLowerCase()); return k >= 0 ? f.options[k] : t.slice(0, 80); }
  return t.slice(0, 400);
}

/** Pure : la fiche de sortie lue, nettoyée ; une entrée par champ connu. */
export function nettoyerFiche(lignes = []) {
  const fiche = {};
  for (const l of Array.isArray(lignes) ? lignes : []) {
    const f = FICHE_SORTIE.find((x) => x.cle === l?.cle);
    if (!f) continue;
    const valeur = valeurDeFiche(f, l.valeur);
    if (valeur == null || (Array.isArray(valeur) && !valeur.length)) continue;
    fiche[f.cle] = { valeur, citation: texte(l.citation, 400), confiance: CONFIANCES.includes(l.confiance) ? l.confiance : 'moyenne', source: f.source };
  }
  return fiche;
}

/** Pure : les ★ restées sans réponse nette. */
export const aCompleter = (reponses = {}) => INDISPENSABLES.filter((c) => reponses[c]?.etat !== 'repondu');

/** « Terminer » : la séance se clôt, le ressenti est pris, la fiche de sortie se prépare. */
export async function terminer(s, user, { ressenti = null, maintenant = new Date(), lire: lireModele = null } = {}) {
  if (!['en_cours', 'a_valider', 'preparation'].includes(s.etat)) return { ok: false, error: 'Cette visio est déjà rangée.' };
  const t = transcription(s.repliques || [], { client: s.client_nom || 'Client', paul: 'Paul' });
  if (t.length < 40 && !texte(ressenti)) return { ok: false, error: "Rien n'a été entendu pendant cette visio." };
  const r = texte(ressenti, 6000);
  if (s.type === 'presentation') return terminerPresentation(s, user, { t, ressenti: r, maintenant, lire: lireModele });
  const appeler = lireModele || (async () => {
    const { invokeLLM } = await import('../llm.js');
    return invokeLLM({ prompt: consigneFin({ transcription: t.slice(-120000), reponses: s.reponses, ressenti: r, client: s.client_nom || 'le client', aujourdhui: maintenant, paul: user?.full_name || 'Paul' }), response_json_schema: SCHEMA_FIN, max_tokens: 8000 });
  });
  const { mesurer } = await import('../llm-couts.js');
  const { resultat } = await mesurer({ operation: 'fiche de sortie visio', par: user?.email || null, sur: s.id }, appeler);
  // Toutes les questions comptent ici, ressenti compris.
  const { reponses } = fusionner(s.reponses, resultat?.reponses, { maintenant, codes: (c) => { const k = String(c || '').trim().toUpperCase(); return PAR_CODE[k] ? k : null; } });
  const fiche = nettoyerFiche(resultat?.fiche);
  const nom = [texte(resultat?.prenom, 60), texte(resultat?.nom, 60)].filter(Boolean).join(' ');
  // Recommencée ou rangée pendant la lecture : on n'y touche plus.
  if (['abandonnee', 'validee'].includes(Records.get(ENTITE, s.id)?.etat)) return { ok: false, error: 'Cette visio a été close entre-temps.' };
  const seance = Records.update(ENTITE, s.id, {
    etat: 'a_valider', fin: s.fin || maintenant.toISOString(), ressenti: r, reponses, fiche,
    resume: texte(resultat?.resume, 3000), a_completer: aCompleter(reponses),
    client_nom: s.client_nom || nom || null,
    contact: { email: texte(resultat?.email, 120)?.toLowerCase() || s.contact?.email || null, telephone: texte(resultat?.telephone, 40) || s.contact?.telephone || null },
    pour_mandataires: texte(resultat?.pour_mandataires, 600),
    raisonnement: (Array.isArray(resultat?.raisonnement) ? resultat.raisonnement : []).map((x) => texte(String(x || ''), 300)).filter(Boolean).slice(0, 6),
    propositions: propositionsLues(resultat, { maintenant, signature: user?.full_name || null }),
  });
  return { ok: true, seance };
}

// --- La présentation : le ressenti du client, projet par projet -------------------------------------------------

export const AVIS = ['intéressé', 'à creuser', 'pas intéressé'];
export const SCHEMA_PRESENTATION = {
  type: 'object',
  properties: {
    projets: {
      type: 'array',
      description: 'chaque projet ou bien présenté au client, dans l\'ordre de la visio',
      items: {
        type: 'object',
        properties: {
          nom: { type: 'string', description: 'le bien tel qu\'on l\'a nommé (activité, ville, adresse si dite)' },
          avis: { type: 'string', enum: AVIS },
          ressenti: { type: 'string', description: 'ce que le client en pense, ses questions, ses réserves, en une ou deux phrases' },
          citation: { type: 'string', description: 'ses mots exacts, 25 mots au plus' },
        },
        required: ['nom', 'avis', 'ressenti'],
      },
    },
    resume: SCHEMA_FIN.properties.resume,
    raisonnement: SCHEMA_FIN.properties.raisonnement,
    mail: SCHEMA_FIN.properties.mail,
    relance: SCHEMA_FIN.properties.relance,
    prenom: SCHEMA_FIN.properties.prenom,
    nom: SCHEMA_FIN.properties.nom,
    email: SCHEMA_FIN.properties.email,
    telephone: SCHEMA_FIN.properties.telephone,
  },
  required: ['projets', 'resume'],
};

export function consignePresentation({ transcription: t, ressenti, client = 'le client', aujourdhui = new Date(), conseiller = 'le conseiller' }) {
  return `Voici une visio entre ${conseiller}, de Klocka (investissement en murs commerciaux loués), et ${client}, un investisseur à qui il présente des projets (des biens à acheter). ${NOTE_KLOCKA}

Ce que ${conseiller} a dit juste après (son ressenti) :
${ressenti || '(rien)'}

TRANSCRIPTION :
${t}

${aDesLignesDePiece(t) ? `${NOTE_PIECE}\n\n` : ''}1. projets : chaque bien présenté, avec l'avis du client (intéressé, à creuser, pas intéressé), son ressenti et ses mots exacts. Un bien à peine cité sans réaction n'est pas un projet présenté.
2. resume : la visio en cinq lignes : ce qui a été montré, ce qui a plu, ce qui bloque, la suite.
3. raisonnement : ce que tu as compris, trois à cinq phrases courtes.
4. mail : le mail de suite que ${conseiller} enverrait ce soir (vouvoiement, les biens qui l'intéressent, ce qui a été convenu). Rien d'inventé.
5. relance : la prochaine action. Nous sommes le ${jourDit(aujourdhui)}.
Ne devine rien : ce qui n'a pas été dit n'apparaît pas.`;
}

/** Pure : les projets lus, nettoyés. */
export function nettoyerProjets(lus = []) {
  return (Array.isArray(lus) ? lus : []).map((p) => ({
    nom: texte(p?.nom, 160), avis: AVIS.includes(p?.avis) ? p.avis : 'à creuser', ressenti: texte(p?.ressenti, 600), citation: texte(p?.citation, 300),
  })).filter((p) => p.nom).slice(0, 12);
}

async function terminerPresentation(s, user, { t, ressenti, maintenant, lire }) {
  const appeler = lire || (async () => {
    const { invokeLLM } = await import('../llm.js');
    return invokeLLM({ prompt: consignePresentation({ transcription: t.slice(-120000), ressenti, client: s.client_nom || 'le client', aujourdhui: maintenant, conseiller: user?.full_name || 'le conseiller' }), response_json_schema: SCHEMA_PRESENTATION, max_tokens: 6000 });
  });
  const { mesurer } = await import('../llm-couts.js');
  const { resultat } = await mesurer({ operation: 'fiche de sortie visio', par: user?.email || null, sur: s.id }, appeler);
  if (['abandonnee', 'validee'].includes(Records.get(ENTITE, s.id)?.etat)) return { ok: false, error: 'Cette visio a été close entre-temps.' };
  const nom = [texte(resultat?.prenom, 60), texte(resultat?.nom, 60)].filter(Boolean).join(' ');
  const seance = Records.update(ENTITE, s.id, {
    etat: 'a_valider', fin: s.fin || maintenant.toISOString(), ressenti, reponses: {}, fiche: {}, a_completer: [],
    projets: nettoyerProjets(resultat?.projets), resume: texte(resultat?.resume, 3000), client_nom: s.client_nom || nom || null,
    contact: { email: texte(resultat?.email, 120)?.toLowerCase() || s.contact?.email || null, telephone: texte(resultat?.telephone, 40) || s.contact?.telephone || null },
    raisonnement: (Array.isArray(resultat?.raisonnement) ? resultat.raisonnement : []).map((x) => texte(String(x || ''), 300)).filter(Boolean).slice(0, 6),
    propositions: propositionsLues(resultat, { maintenant, signature: user?.full_name || null }),
  });
  return { ok: true, seance };
}

/** Pure : les projets en lignes, pour la note de Twenty et le résumé de l'appel. */
export const projetsEnLignes = (projets = []) => projets.map((p) => `${p.nom} : ${p.avis}${p.ressenti ? `. ${p.ressenti}` : ''}`);

/** Pure : le mail de suite et la relance proposés par la lecture, nettoyés ; une date manquante prend trois jours ouvrés. */
export function propositionsLues(resultat = {}, { maintenant = new Date(), signature = null } = {}) {
  const m = resultat?.mail || {};
  const r = resultat?.relance || {};
  const objet = texte(m.objet, 200);
  // La signature posée tout de suite : Paul relit son nom, pas « {signature} ».
  const corps = signature ? texte(m.corps, 6000)?.replace(/\{signature\}/g, signature) || null : texte(m.corps, 6000);
  const titre = texte(r.titre, 200);
  return {
    mail: objet && corps ? { objet, corps } : null,
    relance: titre ? { titre, echeance: dateOk(r.echeance) || troisJoursOuvres(maintenant), contexte: (Array.isArray(r.contexte) ? r.contexte : []).map((x) => texte(String(x || ''), 240)).filter(Boolean).slice(0, 4) } : null,
  };
}

const PREPARATION_MAX_MS = 3 * 60 * 1000;

/**
 * « Préparer la fiche » sans attendre : la séance passe en « preparation », la lecture tourne en arrière-plan et pose
 * « a_valider » (ou remet l'état d'avant avec `preparation_erreur`). Rend tout de suite.
 */
export function lancerPreparation(s, user, { ressenti = null, maintenant = new Date(), lire: lireModele = null } = {}) {
  if (!['en_cours', 'a_valider', 'preparation'].includes(s.etat)) return { ok: false, error: 'Cette visio est déjà rangée.' };
  const t = transcription(s.repliques || []);
  if (t.length < 40 && !texte(ressenti)) return { ok: false, error: "Rien n'a été entendu pendant cette visio." };
  const avant = s.etat === 'preparation' ? (s.etat_avant || 'en_cours') : s.etat;
  const seance = Records.update(ENTITE, s.id, { etat: 'preparation', etat_avant: avant, preparation_le: maintenant.toISOString(), preparation_erreur: null, ressenti: texte(ressenti, 6000) });
  const echec = (message) => {
    const now = Records.get(ENTITE, s.id);
    if (now?.etat === 'preparation') Records.update(ENTITE, s.id, { etat: avant, preparation_erreur: String(message || 'La préparation a échoué.').slice(0, 300) });
  };
  terminer({ ...seance, etat: avant }, user, { ressenti, maintenant, lire: lireModele })
    .then((r) => { if (!r.ok) echec(r.error); })
    .catch((e) => echec(e?.message || e));
  return { ok: true, seance };
}

/** Une préparation coupée (serveur relancé) : au-delà de trois minutes, la séance revient à son état d'avant. */
export function preparationPerdue(s, { maintenant = new Date() } = {}) {
  if (s.etat !== 'preparation' || maintenant - new Date(s.preparation_le || 0) < PREPARATION_MAX_MS) return s;
  return Records.update(ENTITE, s.id, { etat: s.etat_avant || 'en_cours', preparation_erreur: 'La préparation a été coupée : relance « Préparer la fiche ».' });
}

// --- Le OK : vers la fiche client et Twenty --------------------------------------

const OBJECTIFS = { revenu: 'Cashflow', 'sécurité': 'Patrimoniale', transmission: 'Patrimoniale' };
const PROFILS = { rendement: 'risk_taker', emplacement: 'collectionneur' };
const valeur = (fiche, cle) => fiche?.[cle]?.valeur ?? null;
const rep = (reponses, code) => reponses?.[code]?.etat === 'repondu' ? reponses[code].valeur : null;
const enListe = (v) => (Array.isArray(v) ? v : v ? [String(v)] : []);

/** Pure : la fiche de sortie en lignes lisibles (la note de Twenty, la fiche client). */
export function ficheEnLignes(fiche = {}) {
  return FICHE_SORTIE.filter((f) => fiche[f.cle] != null).map((f) => {
    const v = fiche[f.cle].valeur;
    return `${f.libelle} : ${Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? v.toLocaleString('fr-FR') : v}`;
  });
}

/**
 * Pure : la lecture d'appel (le format de server/clients-equipe.js) tirée de la fiche validée par Paul, sans repasser
 * par le modèle : ce que Paul a corrigé fait foi.
 */
export function lectureDepuisFiche({ fiche = {}, reponses = {}, resume = null, client_nom = null, contact = {}, a_completer = [], pour_mandataires = null }) {
  const [prenom, ...reste] = String(client_nom || '').trim().split(/\s+/).filter(Boolean);
  const bail = valeur(fiche, 'bail_min');
  const lignes = ficheEnLignes(fiche);
  const resumeComplet = [resume, lignes.length ? `Stratégie :\n${lignes.map((l) => `- ${l}`).join('\n')}` : null].filter(Boolean).join('\n\n');
  return {
    prenom: prenom || '', nom: reste.join(' '), email: contact?.email || '', telephone: contact?.telephone || '',
    fonction: rep(reponses, 'P1') || '', localisation: rep(reponses, 'P5') || '', patrimoine: rep(reponses, 'P3') || '',
    budget: Number(valeur(fiche, 'budget_max')) || 0, fonds_propres: Number(valeur(fiche, 'apport')) || 0,
    objectif: OBJECTIFS[String(valeur(fiche, 'objectif') || '').toLowerCase()] || '',
    profil_investisseur: PROFILS[String(valeur(fiche, 'arbitrage') || '').toLowerCase()] || '',
    remarque: resumeComplet, resume: resumeComplet, information: '',
    type_commerce: enListe(valeur(fiche, 'activites')).join(', '),
    zones: enListe(valeur(fiche, 'zones')),
    rendement_min: Number(valeur(fiche, 'rendement_min')) || 0,
    bail: bail ? `${bail} ans de bail restant au minimum` : rep(reponses, 'C6') || '',
    motivation: rep(reponses, 'O1') || '',
    situation: [rep(reponses, 'P1'), valeur(fiche, 'structure') ? `achète en ${valeur(fiche, 'structure')}` : null].filter(Boolean).join(' ; '),
    horizon: valeur(fiche, 'achat_avant') || rep(reponses, 'D3') || '',
    financement: [valeur(fiche, 'financement'), rep(reponses, 'F3')].filter(Boolean).join(' : '),
    preferences: [valeur(fiche, 'projets_voulus') ? `veut : ${valeur(fiche, 'projets_voulus')}` : null, valeur(fiche, 'compromis') ? `compromis possibles : ${valeur(fiche, 'compromis')}` : null, valeur(fiche, 'locataire') ? `locataire : ${valeur(fiche, 'locataire')}` : null, rep(reponses, 'C5'), valeur(fiche, 'arbitrage') ? `préfère ${valeur(fiche, 'arbitrage')}` : null, rep(reponses, 'E4'), rep(reponses, 'D5')].filter(Boolean),
    exclusions: [valeur(fiche, 'projets_refuses') ? `refuse : ${valeur(fiche, 'projets_refuses')}` : null, ...enListe(valeur(fiche, 'zones_exclues')).map((z) => `zone : ${z}`), ...enListe(valeur(fiche, 'activites_exclues')).map((a) => `activité : ${a}`), rep(reponses, 'C8')].filter(Boolean),
    points_attention: [valeur(fiche, 'craintes') ? `craint : ${valeur(fiche, 'craintes')}` : null, valeur(fiche, 'rassure') ? `le rassurerait : ${valeur(fiche, 'rassure')}` : null, valeur(fiche, 'decideurs') ? `décide avec : ${valeur(fiche, 'decideurs')}` : null, rep(reponses, 'R4'), rep(reponses, 'F5'), rep(reponses, 'K4')].filter(Boolean),
    questions_ouvertes: a_completer.map((c) => PAR_CODE[c]?.question).filter(Boolean),
    prochaine_etape: valeur(fiche, 'prochaine_action') || '', date_prochaine_etape: valeur(fiche, 'date_prochaine_action') || '',
    pour_mandataires: pour_mandataires || '', statut: '', source: '', mandat_signe: '',
  };
}

/** Pure : les projets corrigés dans l'œil (avis, ressenti), dans leur ordre ; sans correction, ceux de la lecture. */
export function projetsCorriges(projets = [], corriges = null) {
  if (!Array.isArray(corriges)) return projets;
  return corriges.map((c, i) => ({ ...(projets[i] || {}), ...c }));
}

/** Pure : la fiche de sortie corrigée par Paul (une valeur vide retire le champ). */
export function ficheCorrigee(fiche = {}, corrections = {}) {
  const suite = { ...fiche };
  for (const [cle, brut] of Object.entries(corrections || {})) {
    const f = FICHE_SORTIE.find((x) => x.cle === cle);
    if (!f) continue;
    const v = valeurDeFiche(f, brut);
    if (v == null || (Array.isArray(v) && !v.length)) { delete suite[cle]; continue; }
    const avant = fiche[cle];
    const pareil = JSON.stringify(avant?.valeur) === JSON.stringify(v);
    suite[cle] = pareil ? avant : { valeur: v, citation: avant?.citation || null, confiance: 'haute', source: f.source, corrige: true };
  }
  return suite;
}

/**
 * Les actions validées (29 nov. 2026, Jules : « exactement comme le mode appel : le chat, le raisonnement, la fiche, les
 * actions qu'on coche ou décoche, l'œil ; on valide, ça envoie, et ça fait tout »). Sans `actions` (anciens appels) :
 * la fiche et Twenty seulement.
 */
export function actionsValidees(actions = null) {
  const a = actions || {};
  const mail = a.mail && a.mail.on !== false ? { a: texte(a.mail.a, 200)?.toLowerCase() || null, objet: texte(a.mail.objet, 200), corps: texte(a.mail.corps, 8000) } : null;
  const relance = a.relance && a.relance.on !== false && texte(a.relance.titre, 200)
    ? { titre: texte(a.relance.titre, 200), echeance: dateOk(a.relance.echeance), contexte: (Array.isArray(a.relance.contexte) ? a.relance.contexte : []).map((x) => texte(String(x || ''), 240)).filter(Boolean).slice(0, 6) }
    : null;
  return { twenty: a.twenty !== false, mail, relance };
}

const dateLongue = (j) => { const d = new Date(`${j}T12:00:00Z`); return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`.replace(/^./, (c) => c.toUpperCase()); };

/** Pure : la ligne Twenty du reçu. */
export function ligneTwenty(m, voulu = true) {
  if (!voulu) return null;
  if (m?.etat === 'ok') return { cle: 'twenty', nom: 'Twenty CRM', resultat: m.cree ? 'Contact créé, note de la visio ajoutée' : 'Contact mis à jour, note ajoutée' };
  if (m?.etat === 'echec') return { cle: 'twenty', nom: 'Twenty CRM', resultat: m.texte || 'Twenty a refusé', echec: true };
  return { cle: 'twenty', nom: 'Twenty CRM', resultat: "Pas branché ici : rien n'y est écrit", neutre: true };
}

/** Le OK de Paul : la fiche client se complète (ou naît), Twenty reçoit les colonnes et la note, le mail part, la relance se pose. */
export async function valider(s, user, { corrections = {}, client_nom = undefined, client_id = undefined, maintenant = new Date(), monday = undefined, actions = null, envoyerMail = null } = {}) {
  if (s.etat === 'validee') return { ok: false, error: 'Cette visio est déjà rangée sur la fiche du client.' };
  if (s.etat !== 'a_valider') return { ok: false, error: "Termine d'abord la visio." };
  let nom = client_nom !== undefined ? texte(client_nom, 120) : s.client_nom;
  let id = client_id !== undefined ? texte(client_id, 80) : s.client_id;
  if (!nom && !id) return { ok: false, error: 'Donne le nom du client avant de ranger la fiche.' };
  const voulu = actionsValidees(actions);
  // Un appel d'essai : la fiche va sur un client de test (« Essai · le nom »), jamais sur un vrai client ; ni Twenty, ni
  // mail, ni relance. Le reçu dit ce qui serait parti.
  if (s.essai) {
    const { creerClient } = await import('../clients-equipe.js');
    const base = nom || (id ? Records.get('DemandeClient', id)?.client_nom : null) || 'Prospect';
    const c = creerClient({ nom: /^Essai · /.test(base) ? base : `Essai · ${base}`, test: true }, user);
    if (!c.ok) return c;
    if (!c.client.test) Records.update('DemandeClient', c.client.id, { test: true });
    nom = c.client.client_nom; id = c.client.id;
    voulu.twenty = false;
  }
  if (!s.essai && voulu.mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(voulu.mail.a || '')) return { ok: false, error: "L'adresse du mail manque : ouvre l'email (l'œil) pour la donner, ou décoche-le." };
  if (!s.essai && voulu.mail && (!voulu.mail.objet || !voulu.mail.corps)) return { ok: false, error: "Le mail n'a pas d'objet ou pas de texte." };
  const presentation = s.type === 'presentation';
  const fiche = ficheCorrigee(s.fiche || {}, corrections);
  const contact = { ...(s.contact || {}), ...(voulu.mail?.a && !s.contact?.email ? { email: voulu.mail.a } : {}) };
  const projets = presentation ? nettoyerProjets(projetsCorriges(s.projets || [], corrections.projets)) : [];
  const resumePresentation = presentation ? [s.resume, projets.length ? `Projets présentés :\n${projetsEnLignes(projets).map((l) => `- ${l}`).join('\n')}` : null].filter(Boolean).join('\n\n') : null;
  const lecture = lectureDepuisFiche({ fiche, reponses: s.reponses, resume: presentation ? resumePresentation : s.resume, client_nom: nom, contact, a_completer: s.a_completer || [], pour_mandataires: s.pour_mandataires });
  if (presentation && voulu.relance) { lecture.prochaine_etape = voulu.relance.titre; lecture.date_prochaine_etape = voulu.relance.echeance || ''; }
  const { noterAppelClient, nettoyerLecture } = await import('../clients-equipe.js');
  const { LISTES } = await import('../clients-decouverte.js');
  const lu = nettoyerLecture(lecture, LISTES);
  const contenu = transcription(s.repliques || [], { client: nom || 'Client', paul: 'Paul' }) || s.resume || '';
  const duree_s = s.debut && s.fin ? Math.round((new Date(s.fin) - new Date(s.debut)) / 1000) : null;
  const r = await noterAppelClient({ client_id: id || null, contenu: contenu.length >= 20 ? contenu : `${contenu}\n${s.resume || ''}`, source: 'enregistre', duree_s, user, lire: async () => lu, monday: voulu.twenty ? monday : null, maintenant });
  if (!r.ok) return r;
  // La découverte entière reste sur la fiche du client : chaque réponse avec sa citation, la fiche de sortie, le ressenti.
  // Une découverte remplace la précédente ; les présentations s'ajoutent, la plus récente d'abord (l'historique du client).
  const avantClient = Records.get('DemandeClient', r.client.id) || {};
  const client = Records.update('DemandeClient', r.client.id, presentation
    ? { presentations: [{ le: maintenant.toISOString(), par: user?.email || null, seance_id: s.id, appel_id: r.appel.id, projets, ressenti: s.ressenti || null, resume: s.resume || null }, ...(avantClient.presentations || [])].slice(0, 30) }
    : { decouverte: { le: maintenant.toISOString(), par: user?.email || null, seance_id: s.id, version: s.version || VERSION, reponses: s.reponses, fiche, ressenti: s.ressenti, resume: s.resume, a_completer: s.a_completer || [] } });
  Records.update('AppelClient', r.appel.id, { visio: { seance_id: s.id, plateforme: s.plateforme || null, type: s.type || 'decouverte', ...(presentation ? { projets } : {}) } });
  // La fiche du client dans les Fiches (celle que l'assistant et le CRM ouvrent), née ici si elle n'existait pas.
  const cle = `client:${client.id}`;
  try {
    const M = await import('../fiche-dossier/modele.js');
    const f = M.fiche(cle, { nom: nom || client.client_nom, genre: 'client' });
    Records.update('FicheDossier', f.id, { maj_le: maintenant.toISOString(), maj_par: user?.email || null, ...(s.resume ? { resume: s.resume } : {}) });
  } catch { /* la fiche client (DemandeClient) suffit */ }
  const recu = [{ cle: 'fiche', nom: 'Fiche client', resultat: r.nouveau ? 'Créée dans Klocka' : 'Complétée dans Klocka' }];
  const lt = ligneTwenty(r.appel.monday, voulu.twenty);
  if (lt) recu.push(lt);
  if (s.essai && voulu.mail) recu.push({ cle: 'mail', nom: 'Email', resultat: `Essai : pas envoyé${voulu.mail.a ? ` (il serait parti à ${voulu.mail.a})` : ''}`, neutre: true });
  if (s.essai && voulu.relance) recu.push({ cle: 'relance', nom: 'Relance', resultat: `Essai : pas posée (elle serait au ${dateLongue(voulu.relance.echeance || troisJoursOuvres(maintenant))})`, neutre: true });
  if (s.essai) { voulu.mail = null; voulu.relance = null; }
  if (voulu.mail) {
    const signature = user?.full_name || String(user?.email || '').split('@')[0] || 'Klocka';
    const corps = voulu.mail.corps.replace(/\{signature\}/g, signature);
    let e;
    try {
      const envoyer = envoyerMail || (async (m) => (await import('../functions.js')).functions.sendMail(m, { user }));
      e = await envoyer({ to: voulu.mail.a, subject: voulu.mail.objet, body: corps });
    } catch (err) { e = { success: false, error: err?.message || String(err) }; }
    recu.push(e?.success ? { cle: 'mail', nom: 'Email', resultat: `Envoyé à ${voulu.mail.a}` }
      : e?.simulated ? { cle: 'mail', nom: 'Email', resultat: "Pas parti : aucune boîte mail connectée", neutre: true }
        : { cle: 'mail', nom: 'Email', resultat: `Échec : non envoyé${e?.error ? ` (${String(e.error).slice(0, 120)})` : ''}`, echec: true });
  }
  if (voulu.relance) {
    const echeance = voulu.relance.echeance || troisJoursOuvres(maintenant);
    Records.create('ActionDossier', {
      titre: voulu.relance.titre, genre: 'tache', pour: nom || client.client_nom || null, contexte: voulu.relance.contexte,
      qui: 'moi', responsable: user?.email || null, echeance, statut: 'ouverte', fiches: [cle], note_id: null, brouillon: null,
      cree_par: user?.email || null, cree_le: maintenant.toISOString(), source: 'visio',
    });
    recu.push({ cle: 'relance', nom: 'Relance', resultat: `${dateLongue(echeance)}, dans À faire` });
  }
  const seance = Records.update(ENTITE, s.id, { etat: 'validee', fiche, ...(presentation ? { projets } : {}), client_nom: nom || client.client_nom, client_id: client.id, appel_id: r.appel.id, valide_le: maintenant.toISOString(), client_cree: !!r.nouveau, crm: r.appel.monday?.texte || null, recu });
  return { ok: true, seance, client, appel: r.appel, nouveau: r.nouveau, recu };
}

/**
 * La fin d'un enregistrement simple : la séance est rangée telle quelle, sans lecture ni validation. La transcription est
 * déjà sur Klocka (les répliques arrivent toutes les deux secondes pendant l'appel) : elle se lit sur la fiche du client,
 * onglet Appels, même si cette fin n'arrive jamais (onglet fermé, Meet quitté sans attendre).
 */
export function rangerEnregistrement(s, { maintenant = new Date() } = {}) {
  if (s.type !== 'enregistrement') return { ok: false, error: "Ce n'est pas un enregistrement simple." };
  if (s.etat === 'rangee') return { ok: true, seance: s };
  if (!['en_cours'].includes(s.etat)) return { ok: false, error: 'Cet appel est déjà clos.' };
  if (!(s.repliques || []).length) return { ok: false, vide: true, error: "Rien n'a été entendu pendant cet appel.", seance: Records.update(ENTITE, s.id, { etat: 'abandonnee', fin: maintenant.toISOString() }) };
  return { ok: true, seance: Records.update(ENTITE, s.id, { etat: 'rangee', fin: maintenant.toISOString() }) };
}

/** « Abandonner » : rien ne part ; la séance reste, marquée abandonnée. */
export function abandonner(s, { maintenant = new Date() } = {}) {
  if (s.etat === 'validee') return { ok: false, error: 'Cette visio est déjà rangée.' };
  return { ok: true, seance: Records.update(ENTITE, s.id, { etat: 'abandonnee', fin: s.fin || maintenant.toISOString() }) };
}

/** Les clients de l'équipe dont le nom ressemble, pour rattacher la visio à une fiche existante. */
export function clientsProches(q, { max = 8 } = {}) {
  const norme = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const n = norme(q);
  if (n.length < 2) return [];
  return Records.list('DemandeClient').filter((d) => d.client_nom && norme(d.client_nom).includes(n))
    .slice(0, max).map((d) => ({ id: d.id, nom: d.client_nom, email: d.client_email || null }));
}

/** Pure : la découverte rangée sur une fiche client, lisible (la fiche client de Klocka). */
export function decouverteLisible(dec) {
  if (!dec) return null;
  const reponses = dec.reponses || {};
  return {
    le: dec.le || null, par: dec.par || null, ressenti: dec.ressenti || null,
    // Le titre sur la fiche : les visios d'avant le 12 déc. 2026 étaient des découvertes.
    titre: String(dec.version || '').startsWith('strategie') ? 'APPEL DE STRATÉGIE' : 'DÉCOUVERTE',
    lignes: QUESTIONS.filter((q) => reponses[q.code]).map((q) => ({ code: q.code, titre: q.titre, indispensable: q.indispensable, etat: reponses[q.code].etat, valeur: reponses[q.code].valeur, citation: reponses[q.code].citation || null })),
    a_completer: (dec.a_completer || []).map((c) => ({ code: c, titre: PAR_CODE[c]?.titre || c })),
    fiche: ficheEnLignes(dec.fiche || {}),
  };
}
