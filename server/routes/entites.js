// Le CRUD générique des entités, et son contrôle d accès.
//
// Sorti de index.js, qui portait cent soixante-quatorze routes dans un seul
// fichier de près de trois mille lignes.

import { Records } from '../db.js';
import { filtrerListe, verdictAcces, visiblePar } from '../acces-entites.js';
import { currentUser, normEmail, ok, retirerChampsProteges, sansSecret, wrap } from '../contexte.js';
import { projetsPourPresentation } from '../mode-presentation.js';
import { ecrireCompte } from '../famille.js';
import { listerProjets } from '../projets-liste.js';
import { assignationsDeLaPeriode, avecAuteur } from '../assignations-projets.js';

// L'entité User est traitée à part : ses enregistrements portent l'empreinte du
// mot de passe et le rôle. On les nettoie en lecture, et on interdit d'y
// toucher via ce CRUD générique — le rôle se change entre admins seulement,
// le mot de passe uniquement par son propriétaire.
const estUser = (entity) => entity === 'User';
const nettoyer = (entity, data, user = null) =>
  entity === 'Project' ? projetsPourPresentation(user, data) : !estUser(entity) ? data : Array.isArray(data) ? data.map(sansSecret) : sansSecret(data);

// Les règles d'accès vivent dans leur propre module, avec leur test : une entité
// qui se rouvre par erreur ne casse aucun écran et n'apparaît dans aucun
// journal. Voir server/acces-entites.js.
//
// Renvoie l'utilisateur, ou null après avoir répondu 401/403.
// @param {boolean} [ecriture] - la requête modifie-t-elle quelque chose ?
function accesEntite(req, res, entity, { ecriture = false } = {}) {
  const user = currentUser(req);
  const verdict = verdictAcces(user, entity, { ecriture });
  if (!verdict.ok) {
    res.status(verdict.statut).json({ error: verdict.erreur });
    return null;
  }
  return user;
}

/** Monte les routes « entities » sur l'application. */
export function monterEntites(app) {

  // La liste des Projets par pages (30 oct. 2026, Jules : « que les plus récents ») : 20 par page, le plus récent
  // d'abord, la recherche et les archivés filtrés ici ; la page n'envoie plus les centaines de projets d'un coup.
  // Mêmes droits que la liste générique.
  // Les projets assignés aux clients sur une période (11 déc. 2026, Jules) : le mois en cours par défaut, ?du=&au= en
  // AAAA-MM-JJ. L'équipe admin seule ; lu sans IA.
  app.get('/api/projets/assignations', wrap((req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Connexion requise.' });
    if (user.role !== 'admin') return res.status(403).json({ error: "Réservé à l'équipe." });
    ok(res, assignationsDeLaPeriode({ du: req.query.du, au: req.query.au }));
  }));

  app.get('/api/projets/page', wrap(async (req, res) => {
    const user = accesEntite(req, res, 'Project');
    if (!user) return;
    const visibles = filtrerListe(user, 'Project', Records.list('Project', { sort: '-created_date' }));
    // Les clients possibles de chaque projet en cours (le même rapprochement que /api/monday/projets/clients), pour le
    // sélecteur Avec clients / Sans client et le tri par clients ; rien si le CRM n'est pas configuré.
    const clientsParProjet = {};
    try {
      const { mondayConfigure } = await import('../monday.js');
      if (mondayConfigure()) {
        const { investisseursPourProjet } = await import('../deal/monday-sync.js');
        for (const p of visibles) {
          if (p.archived) continue;
          const n = (await investisseursPourProjet(p)).length;
          if (n) clientsParProjet[p.id] = n;
        }
      }
    } catch { /* la liste reste servie sans les clients */ }
    // « archives=1 » : l'ancienne adresse des archivés, gardée.
    const vue = req.query.vue || (req.query.archives === '1' ? 'archives' : 'tous');
    ok(res, listerProjets(visibles, { ...req.query, vue }, clientsParProjet));
  }));
  app.get('/api/entities/:entity', wrap((req, res) => {
    const { entity } = req.params;
    const user = accesEntite(req, res, entity);
    if (!user) return;
    const { sort, limit, skip } = req.query;
    let data = Records.list(entity, {
      sort,
      limit: limit != null ? Number(limit) : undefined,
      skip: skip != null ? Number(skip) : undefined,
    });
    const liste = nettoyer(entity, filtrerListe(user, entity, data), user);
    // « champs=a,b » : ces champs seuls (18 déc. 2026, Jules : « tout en dessous d'une seconde ») ; la recherche du rail et
    // la commande à la voix lisaient 400 projets entiers (2,5 Mo) à chaque page pour un titre et une adresse.
    const champs = String(req.query.champs || '').split(',').map((c) => c.trim()).filter(Boolean);
    if (!champs.length || !Array.isArray(liste)) return ok(res, liste);
    ok(res, liste.map((r) => Object.fromEntries(['id', ...champs].filter((c) => r[c] !== undefined).map((c) => [c, r[c]]))));
  }));

  app.post('/api/entities/:entity/filter', wrap((req, res) => {
    const { entity } = req.params;
    const user = accesEntite(req, res, entity);
    if (!user) return;
    const { query, sort, limit } = req.body || {};
    let data = Records.filter(entity, query, { sort, limit: limit != null ? Number(limit) : undefined });
    ok(res, nettoyer(entity, filtrerListe(user, entity, data), user));
  }));

  app.get('/api/entities/:entity/:id', wrap((req, res) => {
    const user = accesEntite(req, res, req.params.entity);
    if (!user) return;
    const rec = Records.get(req.params.entity, req.params.id);
    if (!rec) return res.status(404).json({ error: 'Not found' });
    // Même réponse qu'un enregistrement inexistant : ne pas révéler l'existence
    // d'un dossier auquel on n'a pas accès.
    const visible = visiblePar(user, req.params.entity);
    if (visible && !visible(rec)) return res.status(404).json({ error: 'Not found' });
    ok(res, nettoyer(req.params.entity, rec, user));
  }));

  app.post('/api/entities/:entity', wrap((req, res) => {
    const user = accesEntite(req, res, req.params.entity, { ecriture: true });
    if (!user) return;
    if (estUser(req.params.entity) && user?.role !== 'admin') {
      return res.status(403).json({ error: 'Seul un administrateur peut créer un compte.' });
    }
    const corps = estUser(req.params.entity)
      ? { ...retirerChampsProteges(req.body), email: normEmail(req.body?.email), role: req.body?.role === 'admin' ? 'admin' : 'user' }
      : req.body || {};
    ok(res, nettoyer(req.params.entity, Records.create(req.params.entity, corps, user?.email)));
  }));

  app.put('/api/entities/:entity/:id', wrap(async (req, res) => {
    const { entity, id } = req.params;
    const user = accesEntite(req, res, entity, { ecriture: true });
    if (!user) return;
    let patch = req.body || {};
    // La visite virtuelle et l'immeuble 3D d'un projet ne s'écrivent que par leurs routes (visite-3d.js, copro-3d.js) : l'éditeur qui enregistre une
    // copie ancienne du projet ne doit pas l'effacer.
    if (entity === 'Project' && ('visite_3d' in patch || 'copro_3d' in patch)) { patch = { ...patch }; delete patch.visite_3d; delete patch.copro_3d; }

    if (estUser(entity)) {
      const estAdmin = user?.role === 'admin';
      if (!estAdmin && user?.id !== id) {
        return res.status(403).json({ error: 'Vous ne pouvez modifier que votre propre compte.' });
      }
      // Le mot de passe ne passe jamais par ici. Le rôle, seulement entre admins.
      patch = retirerChampsProteges(patch);
      if (estAdmin && ['admin', 'user', 'mandataire'].includes(req.body?.role)) { patch.role = req.body.role; if (req.body.role !== 'admin') patch.aussi_mandataire = false; }
    }

    // Un non-admin ne modifie que ce qui le concerne — un projet où il figure,
    // sa propre stratégie. Le contrôle ne visait que les projets : la stratégie
    // et la remarque d'un autre se modifiaient en connaissant leur identifiant.
    const visible = visiblePar(user, entity);
    if (visible) {
      const rec = Records.get(entity, id);
      if (!rec || !visible(rec)) return res.status(404).json({ error: 'Not found' });
    }

    // Les corrections de l'équipe sur un projet rentré, notées pour que la plateforme apprenne (13 nov. 2026, Jules) :
    // l'avant se lit avant d'écrire. Une note ratée n'empêche jamais l'enregistrement.
    const avantProjet = entity === 'Project' && user.role === 'admin' ? Records.get('Project', id) : null;
    // L'historique (prix, loyer, apport, dates du bail) : tous les projets, quiconque les modifie (22 déc. 2026, Nora).
    const avantHistorique = entity === 'Project' ? avantProjet || Records.get('Project', id) : null;
    // Une remarque du Feedback passée à « Fait » par l'équipe : son auteur en est prévenu dans l'app (feedback-reponses.js).
    const avantRemarque = entity === 'Suggestion' && user.role === 'admin' && 'statut' in patch ? Records.get('Suggestion', id) : null;

    // Son propre compte, pour un membre d'une famille : le dossier va chez le titulaire.
    const rec = estUser(entity) && user.role !== 'admin' ? ecrireCompte(user, patch) : avecAuteur(user.email, () => Records.update(entity, id, patch));
    if (!rec) return res.status(404).json({ error: 'Not found' });
    if (avantRemarque) {
      try { (await import('../feedback-reponses.js')).apresStatut(avantRemarque, rec, user); } catch (e) { console.warn('[feedback] fait :', e?.message || e); }
    }
    if (avantHistorique) {
      try { (await import('../historique-projet.js')).noterHistorique(avantHistorique, patch, user.email); } catch (e) { console.warn('[historique] note impossible :', e?.message || e); }
    }
    if (avantProjet) {
      try { await (await import('../corrections-projet.js')).noterCorrections(avantProjet, patch, user.email); } catch (e) { console.warn('[corrections] note impossible :', e?.message || e); }
    }
    ok(res, nettoyer(entity, rec));
  }));

  app.delete('/api/entities/:entity/:id', wrap(async (req, res) => {
    const user = accesEntite(req, res, req.params.entity, { ecriture: true });
    if (!user) return;
    // La suppression est un geste d'administrateur, quelle que soit l'entité.
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Réservé aux administrateurs.' });
    }
    const supprime = Records.delete(req.params.entity, req.params.id);
    // Un projet supprimé libère son dossier : sans cela le dossier reste marqué
    // « projet créé » en pointant un projet disparu, et refuse d'en créer un autre.
    let dossier_libere = null;
    if (req.params.entity === 'Project') {
      const { delierProjet } = await import('../deal/projet.js');
      dossier_libere = delierProjet(req.params.id, user);
    }
    ok(res, { ...(supprime && typeof supprime === 'object' ? supprime : {}), dossier_libere });
  }));
}
