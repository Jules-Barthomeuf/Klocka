// Répondre à un Feedback (12 déc. 2026, Jules : « je dois pouvoir répondre à chaque feedback, ils le voient dans une
// notification dans leur app : c'est bon, j'ai réglé le problème »). La réponse est écrite à la main par l'équipe ; rien
// ne part tout seul. Son auteur la voit à sa prochaine ouverture de l'app (un avis en bas, une fois), sous sa remarque
// dans sa page Feedback, et sur son portable s'il en a relié un.
import { Records } from './db.js';

const ENTITE = 'Suggestion';
const bas = (v) => String(v || '').trim().toLowerCase();
const court = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** L'équipe répond (ou corrige sa réponse ; vide, la retire). L'auteur la verra comme nouvelle. */
export async function repondre(user, id, texte, { notifier = null } = {}) {
  if (user?.role !== 'admin') return { ok: false, error: "Réservé à l'équipe." };
  const r = Records.get(ENTITE, id);
  if (!r) return { ok: false, error: 'Remarque introuvable.' };
  const t = String(texte || '').trim().slice(0, 4000);
  if (!t) return { ok: true, remarque: Records.update(ENTITE, id, { reponse: null, reponse_vue: null }) };
  const nom = String(user.full_name || '').trim().split(/\s+/)[0] || bas(user.email).split('@')[0];
  const remarque = Records.update(ENTITE, id, { reponse: { texte: t, par: bas(user.email), nom, le: new Date().toISOString() }, reponse_vue: false });
  // Sur le portable de l'auteur, s'il en a relié un (l'équipe seule peut en relier).
  const auteur = bas(r.client_email);
  if (auteur && auteur !== bas(user.email)) {
    try {
      const envoyer = notifier || (await import('./portable.js')).notifierPersonne;
      await envoyer(auteur, { titre: `${nom} a répondu à votre remarque`, corps: court(t, 160), url: '/Feedback' });
    } catch (e) { console.warn('[feedback] notification', e?.message || e); }
  }
  return { ok: true, remarque };
}

/**
 * Une remarque passée à « Fait » (18 déc. 2026, Jules : « quand je mets fait, ils doivent recevoir une petite notif sur
 * leur plateforme, pas sur le téléphone : votre feedback a bien été pris en compte, merci ») : l'auteur la verra à sa
 * prochaine ouverture de l'app, une fois. Repassée à autre chose avant qu'il l'ait vue, elle ne s'annonce plus. Rien
 * d'autre : c'est le geste de l'équipe qui la déclenche, jamais un automatisme.
 */
export function apresStatut(avant, apres, user) {
  if (!avant || !apres || avant.statut === apres.statut) return null;
  if (apres.statut === 'termine') {
    // Sa propre remarque, marquée faite par lui-même : rien à lui annoncer.
    if (bas(apres.client_email) === bas(user?.email)) return null;
    return Records.update(ENTITE, apres.id, { fait_le: new Date().toISOString(), fait_vu: false });
  }
  if (avant.statut === 'termine' && apres.fait_vu === false) return Records.update(ENTITE, apres.id, { fait_vu: null });
  return null;
}

/** Pure : ce que l'auteur n'a pas encore vu : les réponses de l'équipe, et ses remarques passées à « Fait ». */
export function reponsesNonVues(email, remarques) {
  const e = bas(email);
  const siennes = (remarques || []).filter((r) => bas(r.client_email) === e);
  return [
    ...siennes.filter((r) => r.reponse?.texte && r.reponse_vue === false)
      .map((r) => ({ id: r.id, genre: 'reponse', remarque: court(r.contenu, 90), reponse: r.reponse.texte, nom: r.reponse.nom, le: r.reponse.le })),
    ...siennes.filter((r) => r.statut === 'termine' && r.fait_vu === false)
      .map((r) => ({ id: r.id, genre: 'fait', remarque: court(r.contenu, 90), le: r.fait_le || null })),
  ];
}

export const nonVuesDe = (user) => (user?.email ? reponsesNonVues(user.email, Records.filter(ENTITE, { client_email: user.email })) : []);

/** L'auteur les a vues : elles ne s'annoncent plus. */
export function marquerVues(user, ids) {
  const e = bas(user?.email);
  let n = 0;
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 50)) {
    const r = Records.get(ENTITE, id);
    if (!r || bas(r.client_email) !== e) continue;
    const vu = { ...(r.reponse_vue === false ? { reponse_vue: true } : {}), ...(r.fait_vu === false ? { fait_vu: true } : {}) };
    if (Object.keys(vu).length) { Records.update(ENTITE, id, vu); n += 1; }
  }
  return { ok: true, vues: n };
}
