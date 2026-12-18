// Le mode visio de l'extension (28 nov. 2026) : le questionnaire de découverte suivi en direct pendant une visio Meet ou
// Teams, puis la fiche de sortie validée par Paul. Réservé à l'équipe ; server/visio/ fait le travail.

import { ok, wrap, currentUser } from '../contexte.js';

export function monterVisio(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  const S = () => import('../visio/seance.js');
  const refus = (res, r) => res.status(400).json({ error: r.error || 'Impossible.' });
  const seance = async (req, res, user) => {
    const s = (await S()).lire(req.params.id, user);
    if (!s) { res.status(404).json({ error: 'Visio introuvable.' }); return null; }
    return s;
  };

  app.get('/api/visio/questionnaire', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, (await import('../visio/questionnaire.js')).questionnairePublic());
  }));
  // Le jeton du relais de transcription : la page de la visio n'a pas la session de Klocka.
  app.post('/api/visio/jeton', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await import('../visio/jetons.js')).donnerJeton(user));
  }));
  // La visio de l'heure dans l'agenda de la personne (29 nov. 2026) : le nom du client, déjà marqué avant l'appel.
  app.get('/api/visio/agenda', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await import('../visio/agenda.js')).visioDuMoment(user, { url: String(req.query.url || '') }));
  }));
  app.get('/api/visio/clients', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, { clients: (await S()).clientsProches(String(req.query.q || '')) });
  }));
  app.post('/api/visio/seances', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const M = await S();
    ok(res, { seance: M.vue(M.creer(user, req.body || {})) });
  }));
  app.get('/api/visio/seances/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    const M = await S();
    ok(res, { seance: M.vue(M.preparationPerdue(s)) });
  }));
  // Un transcript importé depuis Twenty CRM (12 déc. 2026, server/visio/import.js) : la séance naît, la fiche se prépare
  // comme après une visio ; l'écran relit la séance, puis la valide par les routes du live.
  app.post('/api/visio/import', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = req.body || {};
    const r = await (await import('../visio/import.js')).importer(user, { contenu: b.contenu, twenty_id: b.twenty_id || null, client_id: b.client_id || null, type: b.type });
    if (!r.ok) return refus(res, r);
    ok(res, { seance: (await S()).vue(r.seance), repliques: r.repliques, client: r.client });
  }));
  // Les rendez-vous de l'équipe (17 déc. 2026, server/visio/gemini.js) : toutes les visios gardées, et les comptes rendus
  // de Gemini importés d'un clic, lus par le code seul (aucune IA). Dans Mes clients, colonne de droite.
  const G = () => import('../visio/gemini.js');
  app.get('/api/rendez-vous', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, { rendez_vous: (await G()).rendezVousDeLEquipe() });
  }));
  // Avant /api/rendez-vous/:id, qui la cachait (18 déc. 2026 : la fiche n'avait jamais « ce qui s'est dit »).
  // Ce qui s'est dit sur un client, case par case et projet par projet (17 déc. 2026, rendez-vous-contexte.js).
  app.get('/api/rendez-vous/dits', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    ok(res, (await import('../visio/rendez-vous-contexte.js')).ditsDuClient(String(req.query.twenty_id || '')));
  }));
  // Relier un rendez-vous à la main (18 déc. 2026, Jules) : chercher le client dans Twenty, le choisir, ou « Pas un client ».
  app.get('/api/rendez-vous/clients', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const q = String(req.query.q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (q.length < 2) return ok(res, { clients: [] });
    const { clients = [] } = await (await import('../dashboard-equipe.js')).clientsDuDashboard({ tous: true });
    const mots = q.split(/\s+/);
    const norme = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    ok(res, { clients: clients.filter((c) => mots.every((m) => norme(c.nom).includes(m))).slice(0, 8).map((c) => ({ id: c.id, nom: c.nom, lieu: c.lieu, statut: c.statut, photo: c.photo })) });
  }));
  app.post('/api/rendez-vous/:id/relier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await G()).relierALaMain(req.params.id, req.body || {});
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    let fiche = null;
    if (!req.body?.pas_un_client) {
      const L = await import('../visio/rendez-vous-contexte.js');
      fiche = await L.lireApresRelier(r.seance.id, user);
    }
    try { (await import('../dashboard-equipe.js')).oublierClients(); } catch { /* la liste se relira dans deux minutes */ }
    ok(res, { rendez_vous: (await G()).vueRendezVous(r.seance), fiche });
  }));
  // Les moments forts (18 déc. 2026, server/visio/moments-forts.js) : lus par Haiku à la première ouverture, une fois.
  app.post('/api/rendez-vous/:id/moments', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await import('../visio/moments-forts.js')).lireMomentsForts(req.params.id, user);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/rendez-vous/:id', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const { Records } = await import('../db.js');
    const s = Records.get('SeanceVisio', String(req.params.id || ''));
    if (!s || s.essai) return res.status(404).json({ error: 'Rendez-vous introuvable.' });
    const g = await G();
    ok(res, { rendez_vous: { ...g.rendezVousOuvert(s), candidats: s.client_twenty_id ? [] : g.candidatsDe(s) } });
  }));
  app.post('/api/rendez-vous/import', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = req.body || {};
    if (!b.nom || !(b.contenu || b.texte)) return res.status(400).json({ error: 'Aucun fichier.' });
    const r = await (await G()).importerNotes(user, { nom: String(b.nom).slice(0, 200), contenu: b.contenu || '', texte: b.texte || null });
    if (!r.ok) return refus(res, r);
    // La fiche du client remplie par Haiku, une fois par rendez-vous relié à Twenty : notes et transcription lues en
    // entier, ce qui s'est dit gardé case par case (17 déc. 2026, Jules ; rendez-vous-contexte.js).
    let fiche = null;
    try { fiche = await (await import('../visio/rendez-vous-contexte.js')).lireRendezVousComplet(r.seance.id, user); } catch (e) { fiche = { ok: false, error: e?.message || 'Lecture impossible.' }; }
    ok(res, { ...r, fiche });
  }));
  // Depuis Google Drive (17 déc. 2026) : la liste des comptes rendus d'un choix, puis chaque fichier, un à un.
  app.post('/api/rendez-vous/drive/liste', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await G()).listeDuDrive(user, req.body?.selection);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/rendez-vous/drive/fichier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await G()).importerDuDrive(user, { drive_id: req.body?.drive_id, nom: req.body?.nom });
    if (!r.ok) return refus(res, r);
    let fiche = null;
    try { fiche = await (await import('../visio/rendez-vous-contexte.js')).lireRendezVousComplet(r.seance.id, user); } catch (e) { fiche = { ok: false, error: e?.message || 'Lecture impossible.' }; }
    ok(res, { ...r, fiche });
  }));
  // La transcription complète (12 déc. 2026, Jules : « dans la fiche après l'appel, il doit aussi y avoir le transcript
  // complet ») : toutes les répliques de la séance, lues à la demande par la fiche du panneau (la vue n'en donne que le nombre).
  app.get('/api/visio/seances/:id/transcription', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    ok(res, { repliques: (s.repliques || []).map(({ n, qui, texte, t }) => ({ n, qui, texte, t: t || null })) });
  }));
  app.post('/api/visio/seances/:id/client', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    const M = await S();
    ok(res, { seance: M.vue(M.renommer(s, req.body || {})) });
  }));
  // Les répliques finies depuis le dernier envoi ; la lecture du questionnaire suit si c'est le moment.
  app.post('/api/visio/seances/:id/repliques', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    let s = await seance(req, res, user); if (!s) return;
    const M = await S();
    if (s.etat !== 'en_cours') return ok(res, { seance: M.vue(s), changes: [] });
    s = M.poserRepliques(s, req.body?.repliques);
    const r = await M.suivre(s, user, { force: !!req.body?.relire });
    ok(res, { seance: M.vue(r.seance), changes: r.changes });
  }));
  // La fiche de sortie se prépare en arrière-plan (29 nov. 2026, Jules : « Préparer la fiche : could not establish
  // connection, receiving end does not exist ») : une demi-minute d'attente dans un seul message de l'extension, et le
  // fond de l'extension s'endormait avant la réponse. La route rend tout de suite (état « preparation ») ; le panneau
  // relit la séance jusqu'à « a_valider », ou l'erreur.
  app.post('/api/visio/seances/:id/terminer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    let s = await seance(req, res, user); if (!s) return;
    const M = await S();
    if (Array.isArray(req.body?.repliques)) s = M.poserRepliques(s, req.body.repliques);
    // L'enregistrement simple (14 déc. 2026) : rangé tel quel, sans IA.
    if (s.type === 'enregistrement') {
      const e = M.rangerEnregistrement(s);
      if (!e.ok) return refus(res, e);
      return ok(res, { seance: M.vue(e.seance) });
    }
    const r = M.lancerPreparation(s, user, { ressenti: req.body?.ressenti });
    if (!r.ok) return refus(res, r);
    ok(res, { seance: M.vue(r.seance) });
  }));
  // Le chat d'après la visio (29 nov. 2026) : un message de Paul, une décision (cocher, corriger, réécrire) ; rien ne part.
  app.post('/api/visio/seances/:id/assistant', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    const b = req.body || {};
    const r = await (await import('../visio/apres.js')).repondre(s, user, { message: b.message, historique: Array.isArray(b.historique) ? b.historique : [], etat: b.etat || {} });
    if (!r.ok) return refus(res, r);
    ok(res, { decision: r.decision, seance: (await S()).vue(r.seance) });
  }));
  // Un pouce sur une réponse du chat d'après la visio (le panneau ne parle qu'à /api/visio/).
  app.post('/api/visio/avis', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../extension-avis.js')).noter(user, { ...(req.body || {}), mode: 'visio', canal: 'visio' });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/visio/seances/:id/valider', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    const M = await S();
    const b = req.body || {};
    const r = await M.valider(s, user, { corrections: b.corrections || {}, actions: b.actions || null, ...(b.client_nom !== undefined ? { client_nom: b.client_nom } : {}), ...(b.client_id !== undefined ? { client_id: b.client_id } : {}) });
    if (!r.ok) return refus(res, r);
    ok(res, { seance: M.vue(r.seance), client: { id: r.client.id, nom: r.client.client_nom }, nouveau: r.nouveau, crm: r.appel?.monday?.texte || null, recu: r.recu });
  }));
  // Le mode essai (30 nov. 2026, server/visio/essai.js) : la page /VisioEssai joue l'appel, un prospect ou un client simulé.
  const E = () => import('../visio/essai.js');
  app.get('/api/visio/essai/choix', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const q = String(req.query.q || '');
    ok(res, { clients: (await S()).clientsProches(q), projets: (await E()).projetsPourEssai(q) });
  }));
  app.post('/api/visio/essai', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { essai: await (await E()).creerEssai(user, req.body || {}) });
  }));
  // L'appel joué tout seul, depuis le panneau (30 nov. 2026) : le personnage, puis l'appel par morceaux.
  app.post('/api/visio/essai/joue', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { essai: await (await E()).creerEssaiJoue(user, req.body || {}) });
  }));
  app.post('/api/visio/essai/:id/dialogue', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const M = await E();
    const e = M.lireEssai(req.params.id, user);
    if (!e) return res.status(404).json({ error: 'Essai introuvable : recommence-le.' });
    const r = await M.dialogueEssai(e, { deja: req.body?.deja });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/visio/essai/:id/replique', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const M = await E();
    const e = M.lireEssai(req.params.id, user);
    if (!e) return res.status(404).json({ error: 'Essai introuvable : recommence-le.' });
    const r = await M.repliqueDuClient(e, { historique: req.body?.historique });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/visio/seances/:id/abandonner', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const s = await seance(req, res, user); if (!s) return;
    const M = await S();
    const r = M.abandonner(s);
    if (!r.ok) return refus(res, r);
    ok(res, { seance: M.vue(r.seance) });
  }));
}
