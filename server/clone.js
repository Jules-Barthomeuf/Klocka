// Le clone (18 déc. 2026, Jules : « un clone de moi qui fait les modifications que je n'ai pas le temps de faire ; il me
// pose ses questions dans la plateforme, je réponds, et il le fait ou pas »).
//
// Sans IA ici. Claude Code, ouvert dans VS Code sur le Mac de Jules (son abonnement, aucune facture), est réveillé par
// scripts/veille-clone.mjs quand une remarque arrive dans le Feedback en ligne ou quand Jules a répondu. Il lit, écrit sa
// proposition ici (PropositionClone, base locale), Jules répond dans la plateforme (QuestionsDuClone), Claude fait ou
// ne fait pas, puis met en ligne aux heures fixes et passe la remarque à « Fait » : son auteur est remercié dans l'app
// (feedback-reponses.js).
//
// Deux portes :
//   - le Feedback, lu et passé à « Fait » par le script et Claude, protégées par une clé dérivée de KLOCKA_SEED_KEY (déjà
//     dans le .env de chaque déploiement) : en-tête `x-klocka-clone` ;
//   - les propositions, écrites par Claude (même clé) et répondues par Jules seul (super admin).
import crypto from 'crypto';
import { Records } from './db.js';

export const PROPOSITIONS = 'PropositionClone';
const REMARQUES = 'Suggestion';
const ETATS = ['a_valider', 'oui', 'non', 'en_cours', 'fait', 'en_ligne', 'abandon'];
const court = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** La clé du clone, dérivée de KLOCKA_SEED_KEY pour ce seul usage ; null sans elle. */
export function cleClone(secret = process.env.KLOCKA_SEED_KEY) {
  const s = String(secret || '');
  return s.length >= 16 ? crypto.createHmac('sha256', s).update('klocka-clone-feedback-v1').digest('hex') : null;
}

/** La requête porte-t-elle la clé du clone ? */
export function parLeClone(req) {
  const attendue = cleClone();
  const recue = String(req.get?.('x-klocka-clone') || '');
  return !!attendue && recue.length === attendue.length && crypto.timingSafeEqual(Buffer.from(recue), Buffer.from(attendue));
}

/** Les remarques du Feedback créées après `depuis` (ISO), ou toutes celles encore ouvertes, de la plus ancienne à la plus récente. */
export function remarquesPour({ depuis = null } = {}) {
  return Records.list(REMARQUES)
    .filter((r) => (depuis ? String(r.created_date || '') > depuis : !['termine', 'refuse'].includes(r.statut)))
    .sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')))
    .map((r) => ({ id: r.id, le: r.created_date, statut: r.statut || 'nouveau', contenu: r.contenu || '', par: r.client_email || null, page: r.page || null, capture: r.capture_url || null, nom: r.client_name || null }));
}

/** Passe une remarque à « Fait » au nom du clone : son auteur est remercié dans l'app. */
export async function marquerFait(id) {
  const avant = Records.get(REMARQUES, id);
  if (!avant) return { ok: false, error: 'Remarque introuvable.' };
  if (avant.statut === 'termine') return { ok: true, deja: true };
  const apres = Records.update(REMARQUES, id, { statut: 'termine', fait_par: 'clone' });
  (await import('./feedback-reponses.js')).apresStatut(avant, apres, { email: 'clone@klocka.immo' });
  return { ok: true };
}

/** Claude écrit sa proposition ; une remarque n'a qu'une proposition ouverte à la fois (la nouvelle remplace l'ancienne). */
// `attente` (18 déc. 2026, Jules : « ça arrive longtemps après ») : posée par la veille dès qu'une remarque arrive, avant
// que Claude l'ait lue ; la carte dit « je regarde », sans boutons ; la vraie proposition la remplace.
// `autonome` (22 déc. 2026, Jules : « complètement autonome ; on le voit travailler, puis il dit c'est bon ») : Claude fait
// la correction seul, dans les limites cochées par Jules (clone-limites.js) ; la carte montre l'étape en cours, puis
// « C'est bon » une fois fait en local, sans boutons de choix. Ce qui sort des limites reste une question (a_valider).
export function proposer({ remarque_id = null, remarque = null, auteur = null, probleme, proposition, question = null, fichiers = [], attente = false, autonome = false, etape = null } = {}) {
  if (attente) {
    if (remarque_id && Records.filter(PROPOSITIONS, { remarque_id }).length) return { ok: true, deja: true };
    return { ok: true, proposition: Records.create(PROPOSITIONS, { remarque_id, remarque: court(remarque, 600) || null, auteur: auteur || null, attente: true, etat: 'a_valider', le: new Date().toISOString(), reponse: null }) };
  }
  if (!String(probleme || '').trim() || !String(proposition || '').trim()) return { ok: false, error: 'Le problème et la proposition sont nécessaires.' };
  if (remarque_id) {
    for (const p of Records.filter(PROPOSITIONS, { remarque_id })) if (p.etat === 'a_valider') Records.update(PROPOSITIONS, p.id, { etat: 'abandon', remplacee_le: new Date().toISOString() });
  }
  const maintenant = new Date().toISOString();
  const p = Records.create(PROPOSITIONS, {
    remarque_id, remarque: court(remarque, 600) || null, auteur: auteur || null,
    probleme: court(probleme, 1200), proposition: court(proposition, 2000), question: question ? court(question, 600) : null,
    fichiers: (Array.isArray(fichiers) ? fichiers : []).slice(0, 12).map((f) => court(f, 160)),
    etat: autonome ? 'en_cours' : 'a_valider', le: maintenant, reponse: null,
    ...(autonome ? { autonome: true, en_cours_le: maintenant, etape: court(etape || 'Je lis la remarque et le code.', 300) } : {}),
  });
  return { ok: true, proposition: p };
}

/** Jules répond : oui, non, ou autre chose (son texte) ; la réponse attend que Claude la lise. */
export function repondre(id, { decision, texte = '' } = {}, user) {
  const p = Records.get(PROPOSITIONS, id);
  if (!p) return { ok: false, error: 'Proposition introuvable.' };
  if (p.etat !== 'a_valider') return { ok: false, error: 'Déjà répondue.' };
  if (p.attente) return { ok: false, error: 'La proposition arrive.' };
  const d = ['oui', 'non', 'autre'].includes(decision) ? decision : null;
  const t = court(texte, 2000);
  if (!d || (d === 'autre' && !t)) return { ok: false, error: 'Oui, non, ou ce que tu veux à la place.' };
  return { ok: true, proposition: Records.update(PROPOSITIONS, id, { etat: d === 'non' ? 'non' : 'oui', reponse: { decision: d, texte: t || null, par: user?.email || null, le: new Date().toISOString() }, lue_par_claude: false }) };
}

/** Claude avance une proposition (en cours, fait, en ligne…) et peut y laisser un mot. */
export function avancer(id, { etat, note = null, lue = null, etape = null } = {}) {
  const p = Records.get(PROPOSITIONS, id);
  if (!p) return { ok: false, error: 'Proposition introuvable.' };
  const patch = {};
  if (etat) { if (!ETATS.includes(etat)) return { ok: false, error: 'État inconnu.' }; patch.etat = etat; patch[`${etat}_le`] = new Date().toISOString(); }
  if (note) patch.note = court(note, 1200);
  if (etape) patch.etape = court(etape, 300);
  if (lue !== null) patch.lue_par_claude = !!lue;
  return { ok: true, proposition: Records.update(PROPOSITIONS, id, patch) };
}

/** Les propositions, les plus récentes d'abord ; `ouvertes` : celles qui attendent Jules. */
export function propositions({ ouvertes = false } = {}) {
  return Records.list(PROPOSITIONS).filter((p) => !ouvertes || p.etat === 'a_valider').sort((a, b) => String(b.le).localeCompare(String(a.le)));
}

/**
 * Ce que la carte montre à Jules : les questions qui l'attendent, le travail autonome en cours (son étape), et ce qui est
 * fait sans qu'il l'ait encore vu (« C'est bon »). Les questions d'abord, puis le plus récent.
 */
export function aMontrer() {
  const rang = (p) => (p.etat === 'a_valider' ? 0 : p.etat === 'en_cours' ? 1 : 2);
  return Records.list(PROPOSITIONS)
    .filter((p) => p.etat === 'a_valider' || (p.autonome && (p.etat === 'en_cours' || (['fait', 'en_ligne'].includes(p.etat) && !p.vu_par_jules))))
    .sort((a, b) => rang(a) - rang(b) || String(b.le).localeCompare(String(a.le)));
}

/** Jules a vu « C'est bon » : la carte ne le montre plus. */
export function marquerVu(id) {
  const p = Records.get(PROPOSITIONS, id);
  if (!p) return { ok: false, error: 'Proposition introuvable.' };
  return { ok: true, proposition: Records.update(PROPOSITIONS, id, { vu_par_jules: true, vu_le: new Date().toISOString() }) };
}

/** Les réponses de Jules que Claude n'a pas encore lues. */
export const reponsesNonLues = () => Records.list(PROPOSITIONS).filter((p) => p.reponse && p.lue_par_claude === false);
