// Le mode présentation d'un projet (8 déc. 2026, Jules : « on voit exactement comme un client, on peut se balader dans
// l'application »). L'onglet d'un admin envoie l'en-tête `X-Klocka-Presentation: <id du projet>` : pour toutes les routes, il
// devient un client fictif dont le seul projet est celui-là. Les droits ne font que baisser (l'en-tête est ignoré pour
// tout autre compte), le nom et l'adresse des vrais clients ne sortent pas, et rien de ce qu'on y fait ne s'enregistre.

export const ENTETE_PRESENTATION = 'x-klocka-presentation';
export const ADRESSE_PRESENTATION = 'votre-adresse@exemple.fr';

/** L'id du projet présenté par cet onglet, ou null. */
export const projetPresente = (req) => String(req?.headers?.[ENTETE_PRESENTATION] || '').trim().slice(0, 80) || null;

/**
 * Pure. Le compte vu par les routes : l'admin qui présente devient le client fictif, tout autre compte reste le sien.
 * Un projet introuvable donne un client sans projet, jamais l'admin.
 */
export function compteEnPresentation(user, projetId) {
  if (!projetId || user?.role !== 'admin') return user;
  return {
    id: 'presentation', email: ADRESSE_PRESENTATION, full_name: '', role: 'user',
    // L'étape Recherche : celle d'un client à qui on propose un projet.
    etape_actuelle: 3, preferences: {},
    presentation: { projet_id: projetId, par: user.email },
  };
}

/** Pure. Les projets tels que le client fictif les reçoit : à son adresse, sans celles des vrais clients. */
export function projetsPourPresentation(user, data) {
  if (!user?.presentation) return data;
  const un = (p) => (p ? { ...p, client_email: ADRESSE_PRESENTATION, client_emails: [ADRESSE_PRESENTATION] } : p);
  return Array.isArray(data) ? data.map(un) : un(data);
}

// Les seules requêtes, hors lecture, qui passent : lire une liste filtrée, et demander à l'IA du simulateur.
const PERMISES = [/^\/api\/entities\/[^/]+\/filter$/, /^\/api\/simulateur\/ia$/];

/**
 * La garde : rien ne s'enregistre pendant une présentation. Ce que l'application envoie d'elle-même (usage, réglages,
 * score) reçoit une réponse sans effet, pour qu'aucune erreur ne s'affiche devant le client ; le reste est refusé.
 */
export function gardePresentation(compteReel) {
  return (req, res, next) => {
    if (!projetPresente(req) || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const chemin = req.originalUrl.split('?')[0].replace(/\/$/, '');
    if (PERMISES.some((r) => r.test(chemin))) return next();
    const reel = compteReel(req);
    if (reel?.role !== 'admin') return next();
    if (chemin.startsWith('/api/journal/')) return res.json({ consigne: false });
    if (chemin === '/api/simulateur/activite') return res.json({ suivi: false });
    if (chemin.startsWith('/api/simulateur/ecran/')) return res.json({ diffuser: false });
    if (chemin === '/api/comparaison/preference') return res.json({ enregistre: false });
    if (chemin === '/api/formation/score') return res.json({ id: null });
    if (chemin === '/api/moi/preferences') return res.json({ preferences: req.body || {} });
    if (chemin === '/api/auth/updateMe') return res.json(compteEnPresentation(reel, projetPresente(req)));
    return res.status(403).json({ error: "Rien ne s'enregistre en mode présentation." });
  };
}
