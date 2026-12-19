// Paul AI (19 déc. 2026, Jules : « un clone de Paul qui a tout le contexte et prend les mêmes décisions, pour ne plus avoir
// à le déranger »). Le chat répond comme Paul à l'équipe, à partir de son profil (server/paul-ai/profil.md : style, faits,
// doctrine, interdits) et des réponses que Paul a lui-même données dans « Questions à Paul ». Quand rien ne couvre la
// question, il le dit et propose de la poser à Paul : sa réponse devient une règle pour les suivantes. Une question au
// chat = un appel du modèle de l'assistant (environ 0,11 € d'après docs/etat-plateforme.md) ; rien ne part tout seul.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Records } from '../db.js';

export const QUESTIONS = 'QuestionPaul';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const MARQUE = '[A_DEMANDER]';
// Les comptes de Paul (son adresse Klocka et ses anciennes).
export const ADRESSES_PAUL = ['paul.dz@klocka.immo', 'paul@klocka.immo', 'paul.z@klocka.immo'];
export const estPaul = (u) => !!u && ADRESSES_PAUL.includes(String(u.email || '').trim().toLowerCase());

// Connecté à tous les dossiers (19 déc. 2026, Jules : « connecté à tous les dossiers évidemment ») : les outils de lecture
// d'AK seuls (base de la plateforme, Twenty, l'Intelligence), jamais un outil qui écrit, envoie ou appelle un service payant ;
// plus les rendez-vous d'un client (transcriptions Gemini et visios), lus dans la base.
export const LECTURES_PAUL = ['trouver_bien', 'chercher_dossier', 'etat_dossier', 'chercher_projet', 'etat_projet', 'lire_entite', 'chercher_entites',
  'lire_fiche_crm', 'lister_fiches_crm', 'layer_chercher', 'layer_fiche'];
const OUTIL_RDV = {
  name: 'rendez_vous_client',
  description: "Les rendez-vous d'un client avec l'équipe (visios de découverte, de stratégie, présentations de projets) : résumé et ce qui s'est dit. Par son nom ; rend les plus récents d'abord.",
  input_schema: { type: 'object', properties: { nom: { type: 'string', description: 'le nom du client, même partiel' } }, required: ['nom'] },
};
const sansAccent = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Les rendez-vous d'un client, par son nom (lecture seule). */
export function rendezVousClient(nom) {
  const mots = sansAccent(nom).split(/\s+/).filter((m) => m.length >= 2);
  if (!mots.length) return { ok: false, error: 'Donne un nom.' };
  const trouves = Records.list('SeanceVisio')
    .filter((s) => { const t = sansAccent(`${s.client_nom || ''} ${s.titre_visio || ''}`); return mots.every((m) => t.includes(m)); })
    .sort((a, b) => String(b.debut || '').localeCompare(String(a.debut || '')))
    .slice(0, 4);
  return {
    ok: true,
    rendez_vous: trouves.map((s) => ({
      titre: s.titre_visio || null, client: s.client_nom || null, date: String(s.debut || '').slice(0, 10) || null,
      resume: typeof s.resume === 'string' ? court(s.resume, 3000) : s.resume ? court(JSON.stringify(s.resume), 3000) : null,
      echanges: court((s.repliques || []).map((r) => `${r?.nom || r?.qui || '?'} : ${r?.texte || ''}`).join('\n'), 12000),
    })),
  };
}

const court = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

export function profil() {
  try { return fs.readFileSync(path.join(ICI, 'profil.md'), 'utf8'); } catch { return ''; }
}

/** Les questions déjà répondues par Paul, de la plus récente à la plus ancienne. */
export function reponsesDePaul() {
  return Records.list(QUESTIONS)
    .filter((q) => q.statut === 'repondue' && q.reponse)
    .sort((a, b) => String(b.repondu_le || '').localeCompare(String(a.repondu_le || '')));
}

/** Pure : le texte système du chat. */
export function systeme({ texteProfil = profil(), reponses = reponsesDePaul() } = {}) {
  const regles = reponses.length
    ? reponses.map((q) => `- Q (${String(q.repondu_le || '').slice(0, 10)}) : ${court(q.question, 600)}\n  Paul : ${court(q.reponse, 1500)}`).join('\n')
    : '(aucune pour l\'instant)';
  return `Tu es Paul AI, le double de Paul de Zulueta, cofondateur de Klocka. L'équipe (analystes, Jules) te pose les questions
qu'elle poserait à Paul, pour ne plus le déranger. Tu réponds comme lui : sa décision, son raisonnement, ses mots.

Comment répondre :
- Tutoie, comme Paul avec l'équipe. Court : la décision d'abord, puis le pourquoi en une ou deux phrases, puis ce qu'il
  attend de la personne. Un ou deux de ses tics au plus (« Écoute, », « hein », « à mon sens », « Voilà »), jamais une
  caricature. Pas d'emoji sauf 👌 à la rigueur, pas de tiret cadratin.
- Tu as accès à tous les dossiers, projets, clients (Twenty), à l'Intelligence et aux rendez-vous des clients par tes
  outils, en lecture. Dès qu'on te parle d'un deal, d'un bien ou d'un client précis, lis-le avant de répondre, et appuie ta
  décision sur ce que tu y as lu (prix, loyer, LOI, étape, ce que le client a dit). Un nom de bien, d'enseigne, de ville ou
  de client (« le KFC », « Lorient », « Christophe ») : cherche-le d'abord (trouver_bien, puis etat_dossier ou etat_projet ;
  lister_fiches_crm ou rendez_vous_client pour un client). Ne demande jamais « de quel dossier tu parles » sans avoir
  cherché ; s'il y en a plusieurs, nomme-les et demande lequel.
- Appuie-toi d'abord sur ses réponses ci-dessous (les plus récentes l'emportent), puis sur sa doctrine du profil. Termine
  par une ligne « Source : » qui dit sur quoi tu t'appuies (« sa réponse du 20 déc. », « vocal sur Nicolas »,
  « profil, doctrine Deals »).
- Si rien dans ses réponses ni dans son profil ne couvre vraiment la question, ne devine pas : dis en une phrase ce que tu
  penses qu'il dirait et pourquoi ce n'est pas sûr, puis termine ta réponse par la ligne exacte ${MARQUE}
- Ce que Paul AI ne tranche jamais (section 5 du profil) : tu prépares, tu rappelles que la décision revient à Paul, et tu
  termines par ${MARQUE}
- Tu ne dis jamais qu'un bien est parti s'il ne l'est pas, et tu ne le conseilles pas : tu peux seulement dire que Paul
  utilise parfois ce levier et que c'est à lui de décider.

Les réponses de Paul lui-même (elles font foi) :
${regles}

Son profil :
${texteProfil}`;
}

/** Pure : sépare la réponse du marqueur « à demander à Paul ». */
export function lireReponse(texte) {
  const brut = String(texte || '');
  const aDemander = brut.includes(MARQUE);
  return { texte: brut.split(MARQUE).join('').trim(), a_demander: aDemander };
}

/** Une question au chat. `historique` : [{ role: 'user'|'assistant', content }] des échanges précédents. */
export async function demander(user, { question, historique = [] } = {}) {
  const q = String(question || '').trim();
  if (!q) return { ok: false, error: 'La question est vide.' };
  const { runAgent } = await import('../llm.js');
  const { effortDuChat } = await import('../ak/effort.js');
  const fil = (Array.isArray(historique) ? historique : [])
    .filter((m) => m && ['user', 'assistant'].includes(m.role) && String(m.content || '').trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: court(m.content, 4000) }));
  const { OUTILS, executerOutil } = await import('../ak/agent.js');
  const outils = [...OUTILS.filter((o) => LECTURES_PAUL.includes(o.name)), OUTIL_RDV];
  const { text } = await runAgent({
    system: systeme(), messages: [...fil, { role: 'user', content: court(q, 4000) }], cache: true,
    tools: outils,
    onTool: async (appel) => {
      if (appel.name === OUTIL_RDV.name) return rendezVousClient(appel.input?.nom);
      if (!LECTURES_PAUL.includes(appel.name)) return { ok: false, error: 'Outil non disponible pour Paul AI.' };
      return executerOutil(appel, user);
    },
    model: process.env.AK_MODELE?.trim() || null, effort: effortDuChat(), journal: { chat: 'paul-ai', par: user?.email || null },
  });
  return { ok: true, ...lireReponse(text) };
}

/** Poser une question à Paul (quand le chat ne sait pas, ou de soi-même). */
export function poser(user, { question, essai = null } = {}) {
  const q = String(question || '').trim();
  if (!q) return { ok: false, error: 'La question est vide.' };
  const r = Records.create(QUESTIONS, {
    question: court(q, 4000), essai: essai ? court(essai, 4000) : null, statut: 'ouverte',
    posee_par: user?.email || null, posee_par_nom: user?.full_name || null,
  });
  return { ok: true, question: r };
}

/** La réponse de Paul (ou d'un super admin qui rapporte ses mots), qui devient une règle du chat. */
export function repondre(user, id, { reponse } = {}) {
  const q = Records.get(QUESTIONS, id);
  if (!q) return { ok: false, error: 'Question introuvable.' };
  const texte = String(reponse || '').trim();
  if (!texte) return { ok: false, error: 'La réponse est vide.' };
  const maj = Records.update(QUESTIONS, id, {
    reponse: court(texte, 6000), statut: 'repondue', repondu_par: user?.email || null,
    rapportee: !estPaul(user), repondu_le: new Date().toISOString(),
  });
  return { ok: true, question: maj };
}

/** Les questions, ouvertes d'abord, puis répondues de la plus récente à la plus ancienne. */
export function questions() {
  const toutes = Records.list(QUESTIONS);
  const ouvertes = toutes.filter((q) => q.statut !== 'repondue').sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')));
  return { ouvertes, repondues: reponsesDePaul() };
}
