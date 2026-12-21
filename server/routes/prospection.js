// La prospection : la liste du jour, l'appel et ce qu'AK propose après, « À
// envoyer », les décisions Oui ou Non, le carnet des agents, le tableau de
// bord et les réglages. Réservé à l'équipe. La plateforme fait foi ;
// server/prospection/ fait le travail.

import fs from 'fs';
import { Records } from '../db.js';
import { ok, wrap, currentUser, upload, uploadAudio, MORCEAUX_AUDIO_MAX } from '../contexte.js';

// Les croisements de liste avec le CRM en cours (la file d'appel ne les attend plus).
const croisementsEnCours = new Set();

export function monterProspection(app) {
  const admin = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  const P = () => import('../prospection/index.js');
  const refus = (res, r) => res.status(400).json({ error: r.error || 'Impossible.' });

  // --- La journée ------------------------------------------------------------

  app.get('/api/prospection/jour', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const jour = p.listeDuJour({ pour: user.email });
    const aValider = p.appelAValider(user.email)[0] || null;
    const r = p.reglages();
    const { listeDeDecisions } = await import('../prospection/decisions.js');
    ok(res, {
      ...jour,
      villes_cibles: r.villes,
      criteres: !!String(r.criteres || '').trim(),
      appel_a_valider: aValider,
      a_envoyer: p.aEnvoyer().length,
      decisions: (await listeDeDecisions()).length,
      recherche: p.rechercheEnCours(),
      etat: p.etatProspection(),
    });
  }));

  app.post('/api/prospection/villes-du-jour', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const villes = Array.isArray(req.body?.villes) ? req.body.villes : [];
    const r = p.reglages();
    const suite = p.enregistrerReglages({ villes_du_jour: villes, villes: [...new Set([...r.villes, ...villes.map((v) => String(v).trim()).filter(Boolean)])] }, user.email);
    ok(res, { villes: suite.villes_du_jour.villes });
  }));

  app.post('/api/prospection/agents/:id/prendre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const r = p.verrouiller(req.params.id, user.email);
    if (!r.ok) return res.status(409).json({ error: r.error });
    ok(res, { ok: true, agent: p.agentDe(req.params.id) });
  }));

  app.post('/api/prospection/agents/:id/lacher', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    (await P()).liberer(req.params.id, user.email);
    ok(res, { ok: true });
  }));

  // L'appel terminé : l'enregistrement (WAV), un récit, ou « pas de réponse ».
  app.post('/api/prospection/agents/:id/appel', upload.single('audio'), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const audio = req.file ? fs.readFileSync(req.file.path) : null;
    if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
    const p = await P();
    const r = await p.analyserAppel({
      agent_id: req.params.id, audio, par: user.email,
      recit: String(req.body?.recit || '').trim().slice(0, 4000) || null,
      sans_reponse: /^(1|true)$/.test(String(req.body?.sans_reponse || '')),
      duree_s: Number(req.body?.duree_s) || null,
    });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // --- Le mode appel : une ville, une file, une issue en un geste ------------
  const MA = () => import('../prospection/mode-appel.js');
  // La journée de l'analyste, en haut du mode appel (1er déc. 2026, Jules) : appels sur l'objectif, intéressés, fiches
  // promises, relances dues et relances faites aujourd'hui (sur cinq).
  app.get('/api/prospection/mode-appel/aujourdhui', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const moi = String(user.email || '').toLowerCase();
    const R_ = await import('../prospection/regles.js');
    const jour = R_.jourDe(new Date());
    const j = (await MA()).journeeDe(Records.list('AppelAgent'), moi, jour);
    const mr = await (await import('../prospection/mes-relances.js')).mesRelances(user);
    ok(res, { ...j, relances_faites: mr.faites, relances_objectif: mr.par_jour, relances_dues: mr.lot.filter((x) => !x.fait).length + mr.restantes });
  }));
  app.get('/api/prospection/mode-appel/file', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const liste = String(req.query.liste || '');
    // Le croisement avec Monday a plus de six heures : on le refait avant de
    // présenter la file (qui, quand, relance due), sans bloquer si Monday tombe.
    const lignes = Records.list('AgenceProspect').filter((a) => a.liste_id === liste);
    const plusVieux = lignes.reduce((m, a) => (!a.monday_verifie_le ? 0 : Math.min(m, Date.parse(a.monday_verifie_le))), Infinity);
    // En fond depuis le 15 nov. 2026 (« accélère le chargement ») : attendre le CRM retenait la file jusqu'à 19 s. La
    // file part avec ce qu'on sait ; le croisement se pose pour la relecture suivante. Un seul à la fois par liste.
    if (lignes.length && (plusVieux === 0 || Date.now() - plusVieux > 6 * 3600 * 1000) && !croisementsEnCours.has(liste)) {
      croisementsEnCours.add(liste);
      import('../prospection/monday-connus.js').then((m) => m.marquerListe(liste)).catch(() => { /* la file part avec ce qu'on sait */ }).finally(() => croisementsEnCours.delete(liste));
    }
    const r = (await MA()).fileDAppel(liste, user);
    if (!r.ok) return refus(res, r);
    if (r.clients?.length) r.clients = (await import('../fiche-dossier/modele.js')).avecTetesDeClients(r.clients);
    // Le cahier des charges clients, sous les yeux avant d'appeler.
    const cahier = await (await import('../prospection/modeles-appel.js')).cahierDesCharges();
    ok(res, { ...r, cahier, issues: (await MA()).ISSUES_APPEL, raisons_passer: (await MA()).RAISONS_PASSER });
  }));
  // --- Le Suivi : les règles contrôlées chaque nuit, la qualité d'AK (9 oct. 2026) ---
  const CT = () => import('../prospection/controles.js');
  app.get('/api/monitoring/regles', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { rapport: (await CT()).dernierRapport() });
  }));
  // Lancer le contrôle maintenant, et recevoir le rapport (en local : redirigé ou simulé, sous le garde-fou des envois).
  app.post('/api/monitoring/regles', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await CT()).controlerEtEnvoyer({ envoyer: req.body?.envoyer !== false, testeur: user.email }));
  }));
  // Le Suivi des appels : l'usage de chacun en Prospection, Relances et Rappel (9 oct. 2026).
  // Le CSV de tous les appels, toutes leurs données (10 déc. 2026, Jules : « juste un bouton Télécharger le CSV »).
  app.get('/api/monitoring/appels/csv', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { csvAppels } = await import('../export-appels.js');
    const { csv } = csvAppels();
    const jour = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="appels-klocka-${jour}.csv"`);
    res.send(csv);
  }));
  app.get('/api/monitoring/appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { suiviAppels, SOURCES } = await import('../prospection/suivi-appels.js');
    const source = SOURCES[req.query.source] ? String(req.query.source) : null;
    ok(res, suiviAppels({ jours: Math.min(365, Math.max(1, Number(req.query.jours) || 30)), source, par: req.query.moi ? currentUser(req)?.email : null }));
  }));
  // Le Suivi des mandataires : ce que chaque mandataire K Partners fait de son espace (9 oct. 2026).
  app.get('/api/monitoring/mandataires', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { suiviMandataires } = await import('../suivi-mandataires.js');
    ok(res, suiviMandataires({ jours: Math.min(365, Math.max(1, Number(req.query.jours) || 30)) }));
  }));
  // Le Suivi de l'activité : les gestes qui font une vente, le parcours des biens, le portefeuille (2 nov. 2026).
  app.get('/api/monitoring/activite', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { suiviActivite } = await import('../suivi-activite.js');
    const { estTest } = await import('../mandataire-espace.js');
    ok(res, suiviActivite({ periode: String(req.query.periode || 'annee'), estTest }));
  }));
  // Le tableau de bord d'un mandataire : le même, sur ses seuls biens (2 nov. 2026).
  app.get('/api/mandataire/tableau-de-bord', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!['mandataire', 'admin'].includes(user?.role)) return res.status(403).json({ error: 'Réservé aux mandataires K Partners.' });
    const { suiviActivite } = await import('../suivi-activite.js');
    const { estTest } = await import('../mandataire-espace.js');
    ok(res, suiviActivite({ periode: String(req.query.periode || 'annee'), estTest, email: user.email }));
  }));
  // Remettre le Suivi des appels à zéro, ou tout réafficher : rien ne s'efface.
  app.post('/api/monitoring/appels/remettre-a-zero', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { ok: true, remise_a_zero: (await import('../prospection/suivi-appels.js')).remettreAZero(user.email) });
  }));
  // Prospection > Tableau de bord (15 nov. 2026, Jules) : appels, avancement des villes, dossiers du mois, ville proposée.
  app.get('/api/prospection/tableau-de-bord', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await import('../prospection/tableau-de-bord.js')).tableauDeBord());
  }));
  // Prospection > Suivi (13 oct. 2026, Jules) : les mêmes chiffres que Suivi > Appels (vue d'ensemble,
  // par analyste, journal), ouverts à qui a la Prospection.
  app.get('/api/prospection/suivi-appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { suiviAppels, SOURCES } = await import('../prospection/suivi-appels.js');
    const source = SOURCES[req.query.source] ? String(req.query.source) : null;
    // « ?moi=1 » : les appels de la personne connectée seulement (Mes appels).
    ok(res, suiviAppels({ jours: Math.min(365, Math.max(1, Number(req.query.jours) || 30)), source, par: req.query.moi ? currentUser(req)?.email : null }));
  }));
  // Compte > Mails (13 oct. 2026) : les mails de chacun, à partir de ceux de l'équipe.
  app.get('/api/mes-mails', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { mails: await (await import('../mails-perso.js')).mesMails(user) });
  }));
  app.put('/api/mes-mails/:slug', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await import('../mails-perso.js')).enregistrer(user, req.params.slug, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.delete('/api/mes-mails/:slug', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await import('../mails-perso.js')).revenir(user, req.params.slug));
  }));
  app.post('/api/monitoring/appels/:id/validation', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await import('../prospection/suivi-appels.js')).marquerValidation(req.params.id, !!req.body?.valide, user);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Supprimer un appel du journal (21 oct. 2026) : son auteur, ou Jules. Le même pour Suivi et Prospection > Suivi.
  for (const chemin of ['/api/monitoring/appels/:id', '/api/prospection/suivi-appels/:id']) {
    app.delete(chemin, wrap(async (req, res) => {
      const user = admin(req, res);
      if (!user) return;
      const r = await (await import('../prospection/suivi-appels.js')).supprimerAppel(req.params.id, user);
      if (!r.ok) return res.status(r.statut || 400).json({ error: r.error });
      ok(res, r);
    }));
  }
  app.post('/api/monitoring/appels/tout-afficher', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    (await import('../prospection/suivi-appels.js')).toutAfficher();
    ok(res, { ok: true });
  }));
  app.get('/api/monitoring/qualite-ak', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, (await CT()).qualiteAK({ semaines: Math.min(26, Number(req.query.semaines) || 8) }));
  }));

  // --- « Il me rappelle » : un agent rappelle (spec du 8 oct. 2026) ----------
  const RP = () => import('../prospection/rappels.js');
  const reponse = (res, r) => (r.ok ? ok(res, r) : refus(res, r));
  app.get('/api/prospection/rappels/en-cours', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { rappels: (await RP()).enCours(user) });
  }));
  app.post('/api/prospection/rappels', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    if (req.body?.essai) return ok(res, await (await RP()).ouvrirEssaiRappel(user, { sens: req.body?.sens }));
    ok(res, (await RP()).ouvrir(user, { sens: req.body?.sens, notes: req.body?.notes }));
  }));
  app.get('/api/prospection/rappels/chercher', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { Records } = await import('../db.js');
    const r = req.query.rappel ? Records.get('RappelEntrant', String(req.query.rappel)) : null;
    ok(res, { resultats: (await RP()).chercher(String(req.query.q || ''), { essaiListeId: r?.essai ? r.essai_liste_id : null }) });
  }));
  app.get('/api/prospection/rappels/appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { resultats: (await RP()).appelsFaits(String(req.query.q || '').slice(0, 80)) });
  }));
  app.get('/api/prospection/rappels/:id', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).lire(req.params.id, user));
  }));
  // Stop : les morceaux transcrits pendant l'appel, et ceux qui ne l'étaient pas encore (en audio, à leur place).
  app.post('/api/prospection/rappels/:id/fin', uploadAudio.array('audio', MORCEAUX_AUDIO_MAX), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    let morceaux = [];
    try { morceaux = JSON.parse(req.body?.morceaux || '[]'); } catch { morceaux = []; }
    const audios = (req.files || []).map((f) => f.buffer || (f.path ? fs.readFileSync(f.path) : null)).filter(Boolean);
    for (const f of req.files || []) if (f.path) fs.unlink(f.path, () => {});
    reponse(res, await (await RP()).finir(req.params.id, { morceaux, audios, notes: req.body?.notes ?? null, duree_s: Number(req.body?.duree_s) || null, note_vocale: req.body?.note_vocale || null }, user));
  }));
  app.post('/api/prospection/rappels/:id/notes', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).noter(req.params.id, req.body?.notes, user));
  }));
  app.post('/api/prospection/rappels/:id/identifier', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    reponse(res, await (await RP()).identifier(req.params.id, { agent_id: b.agent_id || null, agence_id: b.agence_id || null, nouveau: b.nouveau || null, monday_ligne_id: b.monday_ligne_id || null }, user));
  }));
  app.post('/api/prospection/rappels/:id/reidentifier', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).reidentifier(req.params.id, user));
  }));
  app.post('/api/prospection/rappels/:id/lever', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, await (await RP()).lever(req.params.id, user));
  }));
  app.post('/api/prospection/rappels/:id/analyser', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const flux = req.query.flux === '1' ? (await import('../flux.js')).ouvrirFlux(res) : null;
    let r;
    try { r = await (await RP()).analyser(req.params.id, { remplace: req.body?.remplace || null, issue: req.body?.issue || 'auto', surEtape: flux?.etape || null }, user); } catch (e) { if (flux) return flux.erreur(e); throw e; }
    if (!flux) return reponse(res, r);
    if (!r.ok) return flux.erreur({ message: r.error || 'Impossible.' });
    flux.fin(r);
  }));
  app.post('/api/prospection/rappels/:id/titre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).titrer(req.params.id, req.body?.titre, user));
  }));
  app.post('/api/prospection/rappels/:id/rien-de-nouveau', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, await (await RP()).rienDeNouveau(req.params.id, user));
  }));
  app.post('/api/prospection/rappels/:id/terminer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).terminer(req.params.id, user));
  }));
  app.post('/api/prospection/rappels/:id/abandonner', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    reponse(res, (await RP()).abandonner(req.params.id, user));
  }));

  // --- Mes relances (1er déc. 2026, Jules) : un agent, un analyste ; cinq par jour dans « À faire » -------------
  const MR = () => import('../prospection/mes-relances.js');
  app.get('/api/prospection/mes-relances', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await MR()).mesRelances(user));
  }));
  // La vue Agents (10 déc. 2026, Jules) : niveau A/B/C, fiches envoyées, dernier contact, prochaine relance de chaque agent.
  app.get('/api/prospection/agents-niveaux', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, (await import('../prospection/niveaux.js')).vueAgents());
  }));
  // Fiches promises (18 déc. 2026, Jules) : les agents qui ont promis une fiche (ou se sont montrés intéressés) dans un
  // appel de l'équipe, et dont la Mémoire n'a rien reçu depuis. Lu à chaque appel, sans IA.
  app.get('/api/prospection/fiches-promises', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await import('../prospection/fiches-promises.js')).fichesPromisesEnDirect());
  }));
  // La boîte des fiches promises (19 déc. 2026, Jules) : les cartes à gauche, le mail préparé à droite, envoyé d'un clic
  // depuis la boîte Gmail de qui clique (server/prospection/boite-promesses.js).
  const BP = () => import('../prospection/boite-promesses.js');
  app.get('/api/prospection/fiches-promises/boite', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await BP()).boiteEnDirect());
  }));
  app.get('/api/prospection/fiches-promises/appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const agent = String(req.query.agent || '');
    const agence = String(req.query.agence || '');
    if (!agent && !agence) return res.status(400).json({ error: 'Agent manquant.' });
    ok(res, { appels: (await BP()).appelsDeLAgent(agent || null, { agenceId: agence || null }) });
  }));
  app.post('/api/prospection/fiches-promises/envoyer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    const r = await (await BP()).envoyerPromesse({ agent_id: b.agent_id, appel_id: b.appel_id || null, a: b.a, objet: b.objet, corps: b.corps }, user);
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    ok(res, r);
  }));
  // Réécrire le mail en disant ce qu'on veut (19 déc. 2026, accord de Jules : Haiku 5.5, au clic, moins d'un centime).
  app.post('/api/prospection/fiches-promises/reecrire', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    const r = await (await BP()).reecrireMail({ agent_id: b.agent_id, appel_id: b.appel_id || null, objet: b.objet, corps: b.corps, demande: b.demande }, user);
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/fiches-promises/ecarter', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await BP()).ecarterPromesse({ agent_id: req.body?.agent_id, appel_id: req.body?.appel_id || null }, user);
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    ok(res, r);
  }));
  // Relances (11 déc. 2026, Jules) : la vue d'ensemble en calendrier, et Aujourd'hui en cartes (appel et mail de chaque agent).
  app.get('/api/prospection/relances/calendrier', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await MR()).calendrier(user, { mois: req.query.mois ? String(req.query.mois) : null }));
  }));
  // Décaler une relance à un autre jour (11 déc. 2026, Jules : glisser le nom dans le calendrier), et l'annuler.
  app.post('/api/prospection/relances/decaler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MR()).decalerRelance({ cle: req.body?.cle || null, agent_id: req.body?.agent_id || null, jour: req.body?.jour || null }, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/relances/decaler/annuler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MR()).annulerDecalage(req.body?.id, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/relances/aujourdhui', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await MR()).aujourdhui(user));
  }));
  // « Passer » avec sa raison (19 déc. 2026, Jules : déjà envoyé, pas maintenant avec une date, mauvais agent).
  app.post('/api/prospection/relances/passer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await import('../prospection/garde-fous-relances.js')).passerRelance(req.body || {}, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/relances/fil', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await MR()).filAgent(String(req.query.agent || ''), { frais: req.query.frais === '1' });
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Les mails à valider (fiche non reçue, sans réponse, recherches clients des B et des C) : rien ne part sans un clic.
  app.get('/api/prospection/relances/mails', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { ok: true, mails: (await import('../prospection/relances.js')).mailsAValider() });
  }));
  // Les canevas de mail des relances, à chacun (13 déc. 2026, Jules : « customiser mes relances »), server/prospection/canevas-relance.js.
  app.get('/api/prospection/relances/canevas', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { ok: true, canevas: (await import('../prospection/canevas-relance.js')).canevasDe(user.email) });
  }));
  app.post('/api/prospection/relances/canevas', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    try { ok(res, (await import('../prospection/canevas-relance.js')).enregistrerCanevas(user, req.body || {})); } catch (e) { if (!e.status) throw e; res.status(e.status).json({ error: e.message }); }
  }));
  app.post('/api/prospection/relances/canevas/:id/supprimer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    try { ok(res, (await import('../prospection/canevas-relance.js')).supprimerCanevas(user, req.params.id)); } catch (e) { if (!e.status) throw e; res.status(e.status).json({ error: e.message }); }
  }));
  app.post('/api/prospection/mes-relances/plus', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await MR()).cinqDePlus(user));
  }));
  // « Est-ce à toi ? » : oui, l'agent devient le sien ; non, on ne le lui redemande plus.
  app.post('/api/prospection/mes-relances/a-moi', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    const r = (await MR()).repondreAMoi({ agent_id: b.agent_id ? String(b.agent_id) : null, agence_id: b.agence_id ? String(b.agence_id) : null, oui: b.oui === true }, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mes-relances/a-moi/annuler', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, (await MR()).annulerReponse(req.body?.avant));
  }));
  // « Pas à moi » sur une relance du lot (2 déc. 2026) : l'agent n'est plus à moi, sa place se remplit ; « Annuler » le défait.
  app.post('/api/prospection/mes-relances/pas-a-moi', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MR()).pasAMoi(String(req.body?.cle || ''), user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mes-relances/pas-a-moi/annuler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await MR()).annulerPasAMoi(req.body?.avant, user));
  }));
  // Supprimer une relance de la carte : elle sort des relances, sa place du jour se libère ; « Annuler » la remet.
  app.post('/api/prospection/mes-relances/supprimer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MR()).supprimerRelance(String(req.body?.cle || ''), user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mes-relances/faite', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MR()).marquerFaite(String(req.body?.cle || ''), user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mes-relances/remettre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await MR()).remettreRelance(req.body?.avant, user));
  }));
  // Pour reprendre : le dernier échange résumé, le mail parti ou non, la façon d'ouvrir l'appel.
  app.get('/api/prospection/mes-relances/reprise', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await MR()).reprise(String(req.query.agence || ''), { agentId: req.query.agent ? String(req.query.agent) : null, motif: req.query.motif ? String(req.query.motif) : null, raison: req.query.raison ? String(req.query.raison).slice(0, 400) : null });
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));

  // --- Les relances (page Relances, spec du 8 oct. 2026) ---------------------
  const RL = () => import('../prospection/relances.js');
  // La liste partagée et le tableau de bord.
  app.get('/api/prospection/relances', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { ...(await (await RL()).relances()), moi: String(user.email || '').toLowerCase() });
  }));
  // « Pris par » : relu toutes les secondes et demie par chaque écran, tenu en mémoire.
  app.get('/api/prospection/relances/prises', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const rl = await RL();
    ok(res, { prises: rl.prises(), version: rl.version() });
  }));
  app.post('/api/prospection/relances/prendre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await RL()).prendre(String(req.body?.cle || ''), user);
    if (!r.ok) return res.status(409).json({ error: r.error, prise_par: r.prise_par || null });
    ok(res, r);
  }));
  app.post('/api/prospection/relances/garder', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await RL()).garder(String(req.body?.cle || ''), user));
  }));
  app.post('/api/prospection/relances/lacher', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await RL()).lacher(String(req.body?.cle || ''), user));
  }));
  // La fiche du mode appel pour la ligne prise.
  // Les relances d'un agent pour la fiche unique (11 déc. 2026, Jules) : niveau, dernier appel, prochain appel et mail.
  app.get('/api/prospection/relances/agent', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const f = Records.get('AgentImmo', String(req.query.agent || ''));
    if (!f) return res.status(404).json({ error: 'Agent introuvable.' });
    ok(res, { relances: (await import('../prospection/niveaux.js')).relancesDeLaFiche(f) });
  }));
  app.get('/api/prospection/relances/fiche', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await RL()).ficheDeRelance(String(req.query.agence || ''), user);
    if (!r.ok) return refus(res, r);
    if (r.clients?.length) r.clients = (await import('../fiche-dossier/modele.js')).avecTetesDeClients(r.clients);
    const cahier = await (await import('../prospection/modeles-appel.js')).cahierDesCharges();
    ok(res, { ...r, cahier, issues: (await MA()).ISSUES_APPEL, raisons_passer: {} });
  }));
  app.post('/api/prospection/relances/session', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await RL()).ouvrirSession(user));
  }));
  // Des lignes de la Prospection envoyées dans Relances.
  app.post('/api/prospection/relances/envoyer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 500) : [];
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins une agence.' });
    ok(res, await (await RL()).envoyer(ids, user));
  }));
  // Les relances par mail (10 oct. 2026) : l'IA prépare, l'analyste valide ; validé, c'est une relance.
  const RM = () => import('../prospection/relances-mail.js');
  app.get('/api/prospection/relances/par-mail', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const M = await RM();
    const { candidats, sans_adresse } = await M.candidats();
    ok(res, { mails: M.relancesMailAValider(), a_preparer: candidats.length, sans_adresse });
  }));
  app.post('/api/prospection/relances/par-mail/preparer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await RM()).preparerRelancesMail({ user }));
  }));
  app.post('/api/prospection/relances/par-mail/valider-tout', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await RM()).validerTout(Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [], user));
  }));
  app.post('/api/prospection/relances/par-mail/:id/valider', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await RM()).validerRelanceMail(req.params.id, { objet: req.body?.objet ?? null, corps: req.body?.corps ?? null, a: req.body?.a ?? null }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/relances/par-mail/:id/ignorer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await RM()).ignorerRelanceMail(req.params.id, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Les mails de relance à valider : Envoyer, Modifier, Ignorer. Rien ne part sans un clic.
  const mailDeRelance = async (id) => (await RL()).mailsAValider().some((m) => m.id === id);
  app.post('/api/prospection/relances/mails/:id/envoyer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    if (!(await mailDeRelance(req.params.id))) return res.status(404).json({ error: 'Mail introuvable ou déjà parti.' });
    // Un canevas pas fini ne part pas (14 déc. 2026, Jules : un vrai essai est parti avec « {mois} » et « {ville} »).
    const { accoladesRestantes } = await import('../prospection/modele-relance.js');
    const aEnvoyer = Records.get('ProspectionMail', req.params.id) || {};
    const reste = accoladesRestantes(aEnvoyer.objet, aEnvoyer.corps);
    if (reste.length) return res.status(400).json({ error: `À compléter avant l'envoi : ${reste.join(', ')}` });
    const r = await (await import('../prospection/mails.js')).envoyerMails([req.params.id], user);
    const x = r.resultats?.[0];
    if (!x?.ok) return res.status(400).json({ error: x?.error || "Le mail n'est pas parti." });
    ok(res, x);
  }));
  app.post('/api/prospection/relances/mails/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!(await mailDeRelance(req.params.id))) return res.status(404).json({ error: 'Mail introuvable ou déjà parti.' });
    const r = (await import('../prospection/mails.js')).modifierMail(req.params.id, { objet: req.body?.objet, corps: req.body?.corps, a: req.body?.a });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/relances/mails/:id/ignorer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    if (!(await mailDeRelance(req.params.id))) return res.status(404).json({ error: 'Mail introuvable ou déjà parti.' });
    const r = (await import('../prospection/mails.js')).ecarterMail(req.params.id, user.email);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // « Ne plus le contacter » depuis un mail de relance (14 déc. 2026, Jules).
  app.post('/api/prospection/relances/ne-plus-contacter', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await RL()).nePlusContacter({ agent_id: req.body?.agent_id, mail_id: req.body?.mail_id }, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // La liste des relances, lignes cochées (8 oct. 2026) : supprimer, ou renvoyer en prospection.
  app.post('/api/prospection/relances/retirer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await RL()).retirerDesRelances(req.body?.cles, user));
  }));
  app.post('/api/prospection/relances/prospection', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await RL()).renvoyerEnProspection(req.body?.cles, user));
  }));
  // L'agence à l'écran : tenue pour soi, renouvelée tant qu'elle y reste.
  app.post('/api/prospection/mode-appel/reserver', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MA()).reserver(req.body?.agence_id, user);
    if (!r.ok) return res.status(409).json({ error: r.error, prise: !!r.prise });
    ok(res, r);
  }));
  // « Passer », avec sa raison : fermée, pas pertinente, plus tard.
  app.post('/api/prospection/mode-appel/passer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MA()).passer(req.body?.agence_id, String(req.body?.raison || ''), user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // « Supprimer », avec son pourquoi (24 nov. 2026, Jules) : la carte sort pour tous, le pourquoi peut écarter les
  // cartes du même genre (server/prospection/ecarter-agences.js) ; « Annuler » rend la carte et éteint la règle née ici.
  app.post('/api/prospection/mode-appel/supprimer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MA()).supprimer(req.body?.agence_id, String(req.body?.pourquoi || ''), user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/mode-appel/supprimer/annuler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const { annulerSuppression } = await import('../prospection/ecarter-agences.js');
    const r = annulerSuppression(req.body?.agence_id, req.body?.regle_id || null, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // La carte d'un client des recherches (4 déc. 2026) : où il vit, où il cherche.
  app.get('/api/prospection/mode-appel/clients/:id/carte', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await import('../prospection/carte-client.js')).carteDuClient(req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // L'agent qui rappelle : retrouvé par son nom ou son numéro.
  app.get('/api/prospection/mode-appel/chercher', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, (await MA()).chercher(String(req.query.q || '').slice(0, 80)));
  }));
  app.post('/api/prospection/mode-appel/sessions', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await MA()).ouvrirSession(req.body?.liste_id, user, { demarrer: !!req.body?.demarrer });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Le mode essai : quatre agences fictives remises à zéro, rien ne sort (ni Monday, ni mail).
  app.post('/api/prospection/mode-appel/essai', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await MA()).ouvrirEssai(user));
  }));
  // « Ma session » (17 nov. 2026, Jules) : commencer, pause, reprendre, terminer ; et ses chiffres.
  app.post('/api/prospection/mode-appel/sessions/:id/etat', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const action = String(req.body?.action || '');
    if (!['demarrer', 'pause', 'reprendre', 'terminer'].includes(action)) return res.status(400).json({ error: 'Action inconnue.' });
    const r = (await import('../prospection/ma-session.js')).changerEtat(req.params.id, action, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/mode-appel/sessions/:id/stats', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await import('../prospection/ma-session.js')).maSession(req.params.id, user);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/mode-appel/sessions/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await MA()).recapSession(req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Appeler : l'agence entre au carnet et se verrouille trente minutes.
  app.post('/api/prospection/mode-appel/prendre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MA()).prendre(req.body?.agence_id, user);
    if (!r.ok) return res.status(409).json({ error: r.error });
    // L'appel commence : Monday se relit maintenant, pour que sa ligne soit prête au raccrochage.
    (await import('../prospection/monday-agents.js')).prechauffer();
    ok(res, r);
  }));
  // La lecture en avance (9 oct. 2026) : pendant l'appel, la transcription du
  // moment (et les notes) est lue par AK ; au raccrochage, si la fin n'y change
  // rien, cette lecture sert et l'écran d'actions s'ouvre aussitôt.
  app.post('/api/prospection/mode-appel/pre-lecture', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const agentId = String(req.body?.agent_id || '');
    if (!agentId) return res.status(400).json({ error: 'Agent manquant.' });
    (await import('../prospection/monday-agents.js')).prechauffer();
    let textes = [];
    try { textes = JSON.parse(String(req.body?.morceaux || '[]')); } catch { textes = []; }
    let transcription = (Array.isArray(textes) ? textes : []).map((t) => String(t || '')).filter(Boolean).join('\n').trim() || null;
    const notes = String(req.body?.notes || '').trim().slice(0, 4000) || null;
    if (notes) transcription = (await import('../prospection/rappels.js')).texteAAnalyser(transcription, notes);
    const r = await (await import('../prospection/appel.js')).lireEnAvance({ agent_id: agentId, transcription_texte: transcription, par: user.email });
    ok(res, r);
  }));
  // L'issue tapée en raccrochant, avec le vocal pour les vraies conversations.
  // La transcription en direct (7 oct. 2026) : un morceau de quelques
  // secondes, transcrit et rendu tout de suite. L'audio n'est pas gardé.
  // L'analyse d'appel, deuxième version (19 oct. 2026) : l'interrupteur (Jules seul) et la raison d'un changement, d'un clic.
  app.get('/api/prospection/appels-v2', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const V2 = await import('../prospection/appels-v2.js');
    ok(res, { actif: V2.appelsV2Actif(), effort_final: V2.effortFinal(), competence: !!(await V2.competencePubliee()) });
  }));
  app.post('/api/prospection/appels-v2/interrupteur', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const { SUPER_ADMINS } = await import('../acces-pages.js');
    if (!SUPER_ADMINS.includes(String(user.email || '').toLowerCase())) return res.status(403).json({ error: 'Réservé à Jules.' });
    ok(res, { actif: (await import('../prospection/appels-v2.js')).poserAppelsV2(!!req.body?.actif) });
  }));
  // L'assistant d'après l'appel (9 nov. 2026) : ce qu'on lui dit change les actions proposées à l'écran, ou répond sur l'appel.
  app.post('/api/prospection/mode-appel/appels/:id/assistant', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await import('../prospection/assistant-appel.js')).repondreAssistant({ appel_id: req.params.id, message: req.body?.message, historique: Array.isArray(req.body?.historique) ? req.body.historique : [], etat: req.body?.etat || {}, user });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Le retour d'AK sur l'appel (15 nov. 2026) : demandé dans le chat d'après l'appel, gardé avec l'appel, vu dans Suivi.
  app.post('/api/prospection/mode-appel/appels/:id/retour', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await import('../prospection/retour-appel.js')).retourSurAppel({ appel_id: req.params.id, user, refaire: !!req.body?.refaire });
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Le résumé IA de la carte d'appel (15 nov. 2026) : gardé avec l'agence, refait quand ce qu'on sait d'elle change.
  app.get('/api/prospection/mode-appel/agences/:id/resume', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await import('../prospection/resume-agence.js')).resumeDeLAgence(req.params.id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    // Les mails échangés (7 déc. 2026), relus à chaque fois et jamais donnés à l'IA : aucun résumé ne se refait pour eux.
    const agence = Records.get('AgenceProspect', req.params.id);
    ok(res, { ...r, mails: agence ? (await import('../prospection/mails-agence.js')).mailsDeLAgence(agence) : null });
  }));
  // L'aperçu au survol d'une ligne (7 déc. 2026) : le résumé déjà écrit ou ce qu'on sait de l'agence, sans IA.
  app.get('/api/prospection/mode-appel/agences/:id/apercu', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await import('../prospection/resume-agence.js')).apercuDeLAgence(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Les biens des collaborateurs de la carte d'appel (25 nov. 2026, Jules : « voir leurs biens pour cibler celui qu'on
  // appelle ») : l'écran envoie ses personnes, la Mémoire rend les annonces Equimmox et les fiches reçues de chacune.
  app.post('/api/prospection/mode-appel/agences/:id/biens', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts.slice(0, 80) : [];
    const r = (await import('../prospection/biens-collaborateurs.js')).biensDeLAgenceProspect(req.params.id, contacts);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // La page donnée par l'équipe (28 nov. 2026, Jules : « je te donne juste les liens ») : la page d'une personne (`nom`)
  // ou la page équipe de l'agence (sans nom), lue sans recherche web, rangée dans ses collaborateurs.
  app.post('/api/prospection/mode-appel/agences/:id/page', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const url = String(req.body?.url || '').trim().slice(0, 600);
    const nom = String(req.body?.nom || '').trim().slice(0, 80) || null;
    if (!url) return res.status(400).json({ error: 'Collez le lien de la page.' });
    const r = await (await import('../prospection/page-donnee.js')).lirePageDonnee(req.params.id, { url, nom });
    if (!r.ok) return res.status(r.error === 'Agence introuvable.' ? 404 : 400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mode-appel/appels/:id/raison', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await import('../prospection/appels-v2.js')).noterRaison(req.params.id, req.body?.cle, req.body?.raison);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Les étapes retirées par la personne (19 oct. 2026) : elles ne sont plus proposées après un appel.
  app.get('/api/prospection/mode-appel/preferences', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { retirees: [...(await import('../prospection/preferences-appel.js')).retirees(user.email)] });
  }));
  app.post('/api/prospection/mode-appel/preferences/:quoi', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const P = await import('../prospection/preferences-appel.js');
    const r = req.params.quoi === 'retablir' ? P.retablir(user.email, String(req.body?.type || '')) : P.retirer(user.email, String(req.body?.type || ''));
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mode-appel/morceau', upload.single('audio'), wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!req.file) return res.status(400).json({ error: 'Morceau vide.' });
    const audio = fs.readFileSync(req.file.path);
    fs.promises.unlink(req.file.path).catch(() => {});
    try {
      const texte = await (await import('../prospection/appel.js')).transcrire(audio);
      ok(res, { ok: true, i: Number(req.body?.i) || 0, texte });
    } catch (e) {
      res.status(502).json({ error: `Morceau non transcrit : ${e?.message || e}` });
    }
  }));
  // La fin de l'appel : la transcription faite en direct ; les morceaux restés
  // sans texte (réseau, transcription ratée) arrivent en audio, dans l'ordre.
  app.post('/api/prospection/mode-appel/issue', uploadAudio.array('audio', MORCEAUX_AUDIO_MAX), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    // `?flux=1` : chaque étape part au moment où elle se fait (comme le chat), puis le résultat.
    const flux = req.query.flux === '1' ? (await import('../flux.js')).ouvrirFlux(res) : null;
    const fichiers = req.files || [];
    const audios = fichiers.map((f) => fs.readFileSync(f.path));
    for (const f of fichiers) fs.promises.unlink(f.path).catch(() => {});
    let transcription = String(req.body?.transcription || '').trim() || null;
    let audio = null;
    let morceaux = null;
    try { morceaux = req.body?.morceaux ? JSON.parse(req.body.morceaux) : null; } catch { morceaux = null; }
    if (Array.isArray(morceaux)) {
      const A = await import('../prospection/appel.js');
      let k = 0;
      const textes = [];
      if (morceaux.some((m) => typeof m !== 'string')) flux?.etape("Je transcris la fin de l'appel");
      for (const m of morceaux) {
        if (typeof m === 'string') { textes.push(m); continue; }
        const b = audios[k++];
        if (b) { try { textes.push(await A.transcrire(b)); } catch { textes.push(''); } }
      }
      transcription = textes.filter(Boolean).join('\n').trim() || null;
    } else if (audios.length) audio = audios[0];
    // Les notes tapées pendant l'appel : AK les lit après la transcription, elles l'emportent (email, numéro, nom, date).
    const notesAppel = String(req.body?.notes || '').trim().slice(0, 4000) || null;
    if (notesAppel) { const avecTranscription = !!transcription; transcription = (await import('../prospection/rappels.js')).texteAAnalyser(transcription, notesAppel); flux?.etape(avecTranscription ? 'Je lis vos notes : elles l\'emportent sur la transcription' : 'Je lis votre résumé de l\'appel'); }
    let r;
    try {
      r = await (await MA()).noterIssue({
        agence_id: req.body?.agence_id, agent_id: req.body?.agent_id || null, issue: req.body?.issue, notes: notesAppel,
        session_id: req.body?.session_id || null, audio, transcription, remplace: req.body?.remplace || null,
        recit: String(req.body?.recit || '').trim().slice(0, 4000) || null,
        numero: req.body?.numero || null, motif: req.body?.motif || null, surEtape: flux?.etape || null, mondayEssai: req.body?.monday_essai === '1' || req.body?.monday_essai === true, dureeS: req.body?.duree_s || null, source: req.body?.source || null, user,
      });
    } catch (e) {
      if (flux) return flux.erreur(e);
      throw e;
    }
    if (!r.ok) return flux ? flux.erreur({ message: r.error || 'Impossible.' }) : refus(res, r);
    if (flux) return flux.fin({ ...r, transcription });
    ok(res, { ...r, transcription });
  }));
  app.post('/api/prospection/mode-appel/appels/:id/valider', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    const r = await (await MA()).validerIssue({
      appel_id: req.params.id, choix: Array.isArray(b.choix) ? b.choix : [], mail: b.mail || null,
      relance_le: b.relance_le || null, relance2_le: b.relance2_le || null, monday_ligne: b.monday_ligne || null, monday_cases: b.monday_cases && typeof b.monday_cases === 'object' ? b.monday_cases : null, sans_twenty: b.sans_twenty === true, note: String(b.note || '').slice(0, 2000), sms: b.sms != null ? String(b.sms).slice(0, 1000) : null, sms_a: b.sms_a != null ? String(b.sms_a).slice(0, 40) : null,
      cle: b.cle ? String(b.cle).slice(0, 80) : null, session_id: b.session_id || null, issue: b.issue || null,
      depuisFenetre: !!b.depuis_fenetre, etapesVues: Array.isArray(b.etapes_vues) ? b.etapes_vues.slice(0, 30) : null,
      corrections: Array.isArray(b.corrections) ? b.corrections : [], contact_choisi: b.contact_choisi === true, passe: b.passe != null ? String(b.passe).slice(0, 300) : null, user,
    });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // « Annuler », dans les dix secondes qui suivent la validation.
  app.post('/api/prospection/mode-appel/appels/:id/annuler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MA()).annulerValidation(req.params.id, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // « C'est bien cette ligne ? » : la ligne Monday choisie après coup.
  app.post('/api/prospection/mode-appel/appels/:id/ligne-monday', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await MA()).choisirLigneMonday(req.params.id, req.body?.ligne_id || 'nouvelle');
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Réessayer Monday tout de suite, depuis le récapitulatif.
  app.post('/api/prospection/mode-appel/appels/:id/reessayer', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    await (await MA()).reessayerAttentes({ max: 50 });
    const r = (await MA()).recu(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/mode-appel/appels/:id/brouillon', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await MA()).brouillonOuvert(req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // L'appel resté sans issue (application fermée) : rendu à la réouverture.
  app.get('/api/prospection/mode-appel/en-suspens', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    // Un rappel entrant a son propre bandeau (« Rappel à terminer ») : il ne revient pas ici.
    const appel = Records.list('AppelAgent').filter((x) => x.par === user.email && x.etat === 'a_valider' && x.agence_id && !x.essai_archive && !x.rappel_id && Date.now() - Date.parse(x.le) < 2 * 86400000).sort((x, y) => String(y.le).localeCompare(String(x.le)))[0] || null;
    ok(res, { appel: appel ? { id: appel.id, agence_id: appel.agence_id, agence: Records.get('AgenceProspect', appel.agence_id)?.nom || appel.agent, issue: appel.issue_tapee || appel.issue, le: appel.le, propositions: appel.propositions, compris: appel.compris, resume: appel.resume } : null });
  }));
  app.post('/api/prospection/mode-appel/appels/:id/renvoyer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MA()).renvoyerMail(req.params.id, user);
    if (!r.recu) return refus(res, r);
    ok(res, r);
  }));
  // Le temps après l'appel, mesuré par l'écran (13 oct. 2026).
  app.post('/api/prospection/mode-appel/appels/:id/temps', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await import('../prospection/suivi-appels.js')).noterTemps(req.params.id, String(req.body?.etape || ''), req.body?.ms);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // La part de parole : l'audio entier de l'appel, envoyé après coup, sans rien bloquer (16 oct. 2026).
  app.post('/api/prospection/mode-appel/appels/:id/parole', upload.single('audio'), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const wav = req.file ? fs.readFileSync(req.file.path) : null;
    if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
    if (!wav?.length) return res.status(400).json({ error: 'Aucun audio.' });
    const r = await (await import('../prospection/suivi-appels.js')).noterParole(req.params.id, wav);
    if (!r.ok) return res.status(r.error === 'Appel introuvable.' ? 404 : 502).json({ error: r.error });
    ok(res, r);
  }));
  // Le clip d'objection (16 oct. 2026) : quinze secondes autour de l'objection non levée, pour l'équipe.
  app.post('/api/prospection/mode-appel/appels/:id/objection', upload.single('audio'), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const wav = req.file ? fs.readFileSync(req.file.path) : null;
    if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
    const O = await import('../objections.js');
    const r = O.deposer({ appel_id: req.params.id, wav, par: user.email });
    if (!r.ok) return res.status(400).json({ error: r.error });
    // Plus de notification (22 oct. 2026, Jules : « il faut juste que je voie mes notifications ») : l'objection attend sur le Dashboard.
    ok(res, r);
  }));
  // Les objections sur le Dashboard : toute l'équipe les écoute et y répond.
  app.get('/api/objections', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { objections: (await import('../objections.js')).liste({ ouvertes: req.query.toutes !== '1' }) });
  }));
  app.get('/api/objections/:id/audio', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const p = (await import('../objections.js')).fichier(req.params.id);
    if (!p) return res.status(404).json({ error: "Le clip n'existe plus (effacé après 30 jours)." });
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    fs.createReadStream(p).pipe(res);
  }));
  app.post('/api/objections/:id/reponse', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await import('../objections.js')).repondre(req.params.id, req.body?.texte, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/objections/:id/resoudre', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await import('../objections.js')).resoudre(req.params.id, req.body?.resolue !== false, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/mode-appel/appels/:id/recu', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await MA()).recu(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));

  // L'appel raconté en trente secondes : noté sur la fiche et dans Monday d'un coup.
  app.post('/api/prospection/agents/:id/raconter', upload.single('audio'), wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const audio = req.file ? fs.readFileSync(req.file.path) : null;
    if (req.file) fs.promises.unlink(req.file.path).catch(() => {});
    const r = await (await P()).raconterAppel({ agent_id: req.params.id, audio, par: user.email, duree_s: Number(req.body?.duree_s) || null });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // Ma journée : la ville, qui appeler, l'avancement, « À envoyer », la fiabilité d'AK.
  // Aujourd'hui (19 oct. 2026, Jules) : à relancer, à rappeler, les miens ou toute l'équipe ; et les appels d'un agent, transcriptions complètes.
  app.get('/api/prospection/aujourdhui', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await import('../prospection/aujourdhui.js')).aujourdhuiDeLaBase({ pour: user.email, tous: req.query.tous === '1' }));
  }));
  app.get('/api/prospection/agents/:id/appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await import('../prospection/aujourdhui.js')).appelsDeLAgent(req.params.id);
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/prospection/ma-journee', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, await (await P()).maJournee({ ville: req.query.ville || null, pour: user.email }));
  }));
  // Corriger la carte de confirmation d'un appel (statut, date, prochaine action).
  app.post('/api/prospection/appels/:id/corriger', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const { corrigerAppel } = await import('../prospection/appel.js');
    const r = await corrigerAppel({ appel_id: req.params.id, champ: req.body?.champ, valeur: req.body?.valeur, user });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/appels/:id/valider', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const b = req.body || {};
    const r = await p.validerAppel({ appel_id: req.params.id, choix: Array.isArray(b.choix) ? b.choix : [], mail: b.mail || null, sms: b.sms || null, envoyer: !!b.envoyer, user });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // --- La grille -------------------------------------------------------------
  //
  // Le carnet en tableau, comme l'ancienne Google Sheet : un onglet par
  // ville, les colonnes de l'équipe, et « à appeler aujourd'hui » qui
  // réduit l'onglet à la liste du jour de cette ville.

  app.get('/api/prospection/grille', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const { ongletDe } = await import('../prospection/carnet.js');
    const R = await import('../prospection/regles.js');
    const tous = p.agents();
    const compte = {};
    for (const a of tous) { const o = ongletDe(a); compte[o] = (compte[o] || 0) + 1; }
    const onglets = Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([nom, n]) => ({ nom, n }));
    const onglet = String(req.query.onglet || '');
    const dansOnglet = onglet ? tous.filter((a) => ongletDe(a) === onglet) : tous;
    // La liste du jour de l'onglet : ses relances, ses publieurs réguliers, ses nouveaux.
    const villes = onglet ? [onglet, ...new Set(dansOnglet.map((a) => a.ville).filter(Boolean))] : p.villesDuJour();
    const jour = R.listeDuJour(dansOnglet, { villes, nouveauxParJour: onglet ? 0 : 10 });
    const raisons = new Map(jour.map((a) => [a.id, { raison: a.raison, rang: a.rang }]));
    const seulementJour = req.query.jour === '1';
    const lignes = (seulementJour ? jour.map((a) => tous.find((x) => x.id === a.id)) : dansOnglet)
      .filter(Boolean)
      .map(({ journal, ...a }) => ({ ...a, onglet: ongletDe(a), a_appeler: raisons.get(a.id) || null, verrou: R.verrouTenu(a.verrou) ? a.verrou : null, journal: (journal || []).slice(0, 5) }));
    if (!seulementJour) lignes.sort((x, y) => (x.a_appeler ? 0 : 1) - (y.a_appeler ? 0 : 1) || String(x.nom).localeCompare(String(y.nom)));
    const { EQUIPE } = await import('../prospection/equipe.js');
    ok(res, { onglets, total: tous.length, onglet, a_appeler: jour.length, equipe: EQUIPE, lignes: lignes.slice(0, 1500) });
  }));

  app.post('/api/prospection/import-sheet', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const { importerSheet } = await import('../prospection/carnet.js');
    const r = await importerSheet(req.body?.lien, user.email);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  app.get('/api/prospection/appels/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const a = Records.get('AppelAgent', req.params.id);
    if (!a) return res.status(404).json({ error: 'Appel introuvable.' });
    ok(res, { appel: a });
  }));

  // --- Le carnet --------------------------------------------------------------

  app.get('/api/prospection/agents', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const p = await P();
    const q = String(req.query.q || '').trim();
    const tous = p.agents();
    const liste = (q ? p.trouver(tous, q).concat(tous.filter((a) => `${a.nom} ${a.agence || ''} ${a.ville || ''}`.toLowerCase().includes(q.toLowerCase()))) : tous)
      .filter((a, i, l) => l.findIndex((x) => x.id === a.id) === i)
      .sort((x, y) => (y.score || 0) - (x.score || 0) || String(y.dernier_contact_le || '').localeCompare(String(x.dernier_contact_le || '')) || String(x.nom).localeCompare(String(y.nom)));
    ok(res, { total: tous.length, agents: liste.slice(0, 300).map(({ journal, ...a }) => ({ ...a, journal_n: (journal || []).length })) });
  }));

  // La page Agents (16 oct. 2026) : tous les agents, et l'intégralité des appels de chacun.
  // Qui parle, lu au sens par un modèle rapide, toutes les trois secondes pendant l'appel (16 nov. 2026, Jules).
  app.post('/api/prospection/mode-appel/etiqueter', wrap(async (req, res) => {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Connexion requise.' });
    const { etiqueterVoix } = await import('../prospection/etiqueter-voix.js');
    ok(res, await etiqueterVoix(req.body?.lignes || [], { analyste: req.body?.analyste || null, interlocuteur: req.body?.interlocuteur || null }));
  }));

  // La page de la personne de l'appel (16 nov. 2026, Jules) : page équipe, LinkedIn, ou trouvée par une recherche web.
  app.get('/api/prospection/agents/:id/page', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { pagePersonne } = await import('../prospection/page-personne.js');
    ok(res, await pagePersonne(String(req.params.id), { nom: String(req.query?.nom || '').trim().slice(0, 120) || null }));
  }));
  // La carte d'avant l'appel : l'équipe de l'agence chez Apollo (recherche gratuite, rien de révélé), gardée 90 jours.
  app.get('/api/prospection/mode-appel/agences/:id/equipe', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const agence = Records.get('AgenceProspect', String(req.params.id));
    if (!agence) return ok(res, { gens: [] });
    const { equipeDeLAgence } = await import('../prospection/agences-apollo.js');
    let gens = [];
    try { gens = await equipeDeLAgence(agence, { ville: String(req.query?.ville || agence.ville || '').trim() || null }); } catch (e) { console.warn(`[apollo équipe] ${agence.nom} : ${e?.message || e}`); }
    // Les photos de la page équipe du site (17 nov. 2026, Jules : « le nom complet et la photo ») : gratuites, sans IA.
    let photos = {};
    try {
      const { photosDeLAgence } = await import('../prospection/photos-equipe.js');
      const noms = [...(agence.agents || []).map((x) => x.nom), ...(agence.gerants || []).map((g) => g.nom), ...gens.map((g) => g.nom_complet)].filter(Boolean);
      photos = await photosDeLAgence(Records.get('AgenceProspect', agence.id) || agence, noms);
    } catch (e) { console.warn(`[photos équipe] ${agence.nom} : ${e?.message || e}`); }
    // Les noms complets (17 nov. 2026, Jules) : cherchés une fois par agence, en tâche de fond ; l'écran relit la route
    // tant que la recherche tourne.
    const frais = Records.get('AgenceProspect', agence.id);
    const enCours = !!gens.length && !frais?.apollo_equipe?.noms_cherches_le;
    if (enCours) (await import('../prospection/agences-apollo.js')).chercherNomsComplets(agence.id).catch(() => {});
    // Le site de l'agence (17 nov. 2026, Jules) : la page équipe (qui fait quoi, les numéros perso), les villes, la taille,
    // les offres ; lu une fois, en tâche de fond ; l'écran relit la route tant que la lecture tourne.
    // Sans site, il est d'abord retrouvé (autre fiche, e-mail pro, sinon une recherche web, une fois par agence).
    const siteEnCours = !frais?.site_lu && (!!frais?.site || (frais?.genre !== 'mandataire' && !frais?.site_cherche_le && !!(frais?.telephone || frais?.adresse)));
    if (siteEnCours) (await import('../prospection/site-agence.js')).lireSiteAgence(agence.id).catch((e) => console.warn(`[site agence] ${agence.nom} : ${e?.message || e}`));
    // Les interlocuteurs recalculés avec tout ce qu'on sait maintenant (site, Apollo, photos).
    const MA = await import('../prospection/mode-appel.js');
    const fiche = frais?.carnet_id ? Records.get('AgentImmo', frais.carnet_id) : null;
    const place = req.query?.place != null && req.query.place !== '' ? Number(req.query.place) : null;
    const contacts = MA.contactsDe(frais, fiche, place);
    // Les photos manquantes cherchées sur internet (17 nov. 2026, Jules), une fois les noms complets et le site lus.
    // En veille (PHOTOS_WEB=1 pour l'allumer) : essayée le 17 nov. 2026, elle n'a trouvé aucune des 9 personnes sans photo
    // de trois agences (des profils LinkedIn seulement, illisibles) ; une recherche par agence pour rien.
    const photosEnCours = /^(1|true|oui)$/i.test(process.env.PHOTOS_WEB || '') && !enCours && !siteEnCours && !frais?.photos_equipe?.photos_web_le && contacts.some((x) => !x.standard && !x.photo);
    if (photosEnCours) {
      const { chercherPhotosWeb } = await import('../prospection/photos-equipe.js');
      chercherPhotosWeb(agence.id, contacts.filter((x) => !x.standard && !x.photo).map((x) => ({ nom: x.nom, poste: x.fonction }))).catch(() => {});
    }
    // Les têtes par Google Images (17 nov. 2026, Jules) : les quatre premières personnes sans photo, une fois chacune.
    const PE = await import('../prospection/photos-equipe.js');
    const cherches = frais?.photos_equipe?.cherches || {};
    const sansTete = !enCours && !siteEnCours && PE.imagesBranchees()
      ? contacts.filter((x) => !x.standard && !x.photo && !/\s\p{L}\.$/u.test(String(x.nom || '').trim()) && !cherches[PE.cleNom(x.nom)]).slice(0, 10) : [];
    if (sansTete.length) PE.chercherPhotosImages(agence.id, sansTete.map((x) => ({ nom: x.nom })), { max: 10 }).catch(() => {});
    // La chaîne entière d'un trait (17 nov. 2026) : les têtes cherchées dès la fin du site et des noms, sans attendre
    // une relecture de l'écran ; rien n'est refait de ce qui tourne déjà.
    if (enCours || siteEnCours) (await import('../prospection/preparer-carte.js')).preparerCarte(agence.id, { ville: String(req.query?.ville || '').trim() || null });
    ok(res, { gens: frais?.apollo_equipe?.gens || gens, photos: Records.get('AgenceProspect', agence.id)?.photos_equipe?.par_nom || photos, contacts, noms_en_cours: enCours, site_en_cours: siteEnCours, photos_en_cours: photosEnCours || sansTete.length > 0, site_le: frais?.site_lu?.le || null });
  }));
  // Les cartes des agences suivantes de la file préparées pendant l'appel en cours (17 nov. 2026, Jules : « que les
  // photos arrivent en même temps que le reste »).
  app.post('/api/prospection/mode-appel/preparer', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map((x) => String(x || '').slice(0, 80)).filter((id) => Records.get('AgenceProspect', id));
    ok(res, (await import('../prospection/preparer-carte.js')).preparerSuivantes(ids));
  }));
  // Pendant l'appel : la rue de l'adresse dite, en Street View.
  app.get('/api/prospection/mode-appel/lieu', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { lieuDeLAdresse } = await import('../prospection/lieu-appel.js');
    const q = (k, n) => String(req.query?.[k] || '').trim().slice(0, n) || null;
    ok(res, await lieuDeLAdresse(q('adresse', 200), { ville: q('ville', 80), suite: q('suite', 80), agence: q('agence', 80) }));
  }));
  // Pendant l'appel : le nom de la personne lu dans la conversation et les notes, sa page cherchée sans attendre.
  app.post('/api/prospection/mode-appel/personne', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { reperer } = await import('../prospection/page-personne.js');
    const b = req.body || {};
    ok(res, await reperer(String(b.agent_id || ''), { texte: String(b.texte || '').slice(-6000), notes: String(b.notes || '').slice(0, 4000), connu: String(b.connu || '').trim().slice(0, 120) || null, analyste: String(b.analyste || '').slice(0, 60) || null }));
  }));

  app.get('/api/prospection/agents-liste', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { agents: (await import('../prospection/agents-liste.js')).listerAgents() });
  }));
  app.get('/api/prospection/agents/:id/appels', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { appels: (await import('../prospection/agents-liste.js')).appelsDeLAgent(req.params.id) });
  }));
  app.get('/api/prospection/agents/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const p = await P();
    const a = p.agentDe(req.params.id);
    if (!a) return res.status(404).json({ error: 'Agent introuvable.' });
    ok(res, { agent: a, appels: p.appels().filter((x) => x.agent_id === a.id).sort((x, y) => String(y.le).localeCompare(String(x.le))).slice(0, 20) });
  }));

  // La fiche d'un agent ou d'une agence en un coup d'œil (16 oct. 2026) ; la lecture par l'IA à part, elle peut prendre quelques secondes.
  app.get('/api/prospection/fiche/:type/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!['agent', 'agence'].includes(req.params.type)) return res.status(400).json({ error: 'Type inconnu.' });
    const F = await import('../prospection/fiche-contact.js');
    const f = req.params.type === 'agence' ? await F.ficheAgence(req.params.id) : await F.ficheAgent(req.params.id);
    if (!f) return res.status(404).json({ error: 'Fiche introuvable.' });
    ok(res, f);
  }));
  app.post('/api/prospection/fiche/:type/:id/lire', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!['agent', 'agence'].includes(req.params.type)) return res.status(400).json({ error: 'Type inconnu.' });
    const r = await (await import('../prospection/fiche-contact.js')).lire(req.params.type, req.params.id, { forcer: !!req.body?.forcer });
    if (!r) return res.status(404).json({ error: 'Fiche introuvable.' });
    ok(res, r);
  }));

  app.post('/api/prospection/agents', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const b = req.body || {};
    if (!String(b.nom || b.agence || '').trim()) return res.status(400).json({ error: 'Un nom ou une agence.' });
    if (!b.email && !b.telephone) return res.status(400).json({ error: 'Un mail ou un téléphone, pour pouvoir l\'appeler.' });
    const p = await P();
    const r = p.integrer([{ nom: b.nom, agence: b.agence, email: b.email, telephone: b.telephone, ville: b.ville, onglet: b.onglet || null, source: 'Ajouté à la main', remarque: b.remarque || null }]);
    ok(res, { cree: r.crees[0] || null, deja_connu: !r.crees.length });
  }));

  app.post('/api/prospection/agents/:id', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const a = p.agentDe(req.params.id);
    if (!a) return res.status(404).json({ error: 'Agent introuvable.' });
    const b = req.body || {};
    const R = await import('../prospection/regles.js');
    const champs = {};
    const { CHAMPS_LIBRES } = await import('../prospection/carnet.js');
    for (const k of ['nom', 'agence', 'ville', 'remarques', ...CHAMPS_LIBRES]) if (b[k] !== undefined) champs[k] = String(b[k] || '').slice(0, 2000) || null;
    if (b.telephones !== undefined) champs.telephones = [...new Set([].concat(b.telephones).map(R.telAffiche).filter(Boolean))];
    if (b.emails !== undefined) champs.emails = [...new Set([].concat(b.emails).map(R.normEmail).filter(Boolean))];
    if (b.secteurs !== undefined) champs.secteurs = [...new Set([].concat(b.secteurs).map((s) => String(s).trim()).filter(Boolean))];
    if (b.statut !== undefined && R.STATUTS[b.statut]) champs.statut = b.statut;
    if (b.referent !== undefined) champs.referent = b.referent || null;
    if (b.prochaine !== undefined) champs.prochaine = b.prochaine?.le ? { quoi: String(b.prochaine.quoi || 'rappeler').slice(0, 200), le: b.prochaine.le } : null;
    p.majAgent(a.id, champs);
    p.journal(a.id, { type: 'note', texte: `Fiche modifiée : ${Object.keys(champs).join(', ')}`, par: user.email });
    ok(res, { agent: p.agentDe(a.id) });
  }));

  // --- À envoyer --------------------------------------------------------------

  app.get('/api/prospection/envois', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const p = await P();
    ok(res, { mails: p.aEnvoyer(), programmes: p.programmes() });
  }));

  app.post('/api/prospection/envois/envoyer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 100) : [];
    if (!ids.length) return res.status(400).json({ error: 'Rien de choisi.' });
    ok(res, await (await P()).envoyerMails(ids, user));
  }));

  app.post('/api/prospection/envois/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await P()).modifierMail(req.params.id, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  app.post('/api/prospection/envois/:id/ecarter', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await P()).ecarterMail(req.params.id, user.email);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // --- Les décisions ------------------------------------------------------------

  app.get('/api/prospection/decisions', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { listeDeDecisions } = await import('../prospection/decisions.js');
    const p = await P();
    ok(res, { dossiers: await listeDeDecisions(), raisons: p.RAISONS_NON });
  }));

  app.post('/api/prospection/decisions/:deal', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const b = req.body || {};
    if (!['oui', 'non'].includes(b.decision)) return res.status(400).json({ error: 'Oui ou Non.' });
    const r = await (await P()).decider(req.params.deal, { decision: b.decision, raison: b.raison || null, sans_mail: !!b.sans_mail, user });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // --- Tableau de bord et réglages ----------------------------------------------

  app.get('/api/prospection/tableau', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await P()).tableauDeBord());
  }));

  app.get('/api/prospection/reglages', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const p = await P();
    const { etatDesAlertes } = await import('../prospection/alertes.js');
    const { casse } = await import('../prospection/sources.js');
    const villes = new Map();
    for (const d of Records.list('Deal')) {
      const brut = String(d.lots?.[0]?.lot?.adresse?.valeur?.ville || '').replace(/\s+\d+.*$/, '').trim();
      if (!brut || d.test) continue;
      const v = casse(brut.toLowerCase());
      villes.set(v, (villes.get(v) || 0) + 1);
    }
    ok(res, {
      reglages: p.reglages(),
      villes_des_dossiers: [...villes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([v]) => v),
      nuit: p.derniereNuit(),
      alertes: etatDesAlertes(),
      carnet: p.agents().length,
      etat: p.etatProspection(),
    });
  }));

  app.post('/api/prospection/reglages', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, { reglages: (await P()).enregistrerReglages(req.body || {}, user.email) });
  }));

  // Un fichier d'agents : un export Apollo, une Google Sheet ou un Excel.
  app.post('/api/prospection/import', upload.single('fichier'), wrap(async (req, res) => {
    if (!admin(req, res)) return;
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier.' });
    const nom = String(req.file.originalname || '');
    const buffer = fs.readFileSync(req.file.path);
    fs.promises.unlink(req.file.path).catch(() => {});
    const { candidatsDuFichier, lireCsv } = await import('../prospection/sources.js');
    let lignes;
    try {
      if (/\.xlsx$/i.test(nom)) { const { lireXlsx } = await import('../xlsx.js'); lignes = lireXlsx(buffer); }
      else lignes = lireCsv(buffer.toString('utf8'));
    } catch (e) { return res.status(400).json({ error: e?.message || 'Fichier illisible.' }); }
    const source = String(req.body?.source || '').trim().slice(0, 40) || (/apollo/i.test(nom) ? 'Apollo' : 'Import');
    const { candidats, sansContact } = candidatsDuFichier(lignes, { source });
    if (!candidats.length) return res.status(400).json({ error: `Aucun agent avec un mail ou un téléphone dans ce fichier (${lignes.length} lignes lues).` });
    const r = (await P()).integrer(candidats);
    ok(res, { lignes: lignes.length, crees: r.crees.length, completes: r.completes, sans_contact: sansContact });
  }));

  app.post('/api/prospection/equimmox', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const p = await P();
    const villes = (Array.isArray(req.body?.villes) ? req.body.villes : p.villesDuJour()).map((v) => String(v).trim()).filter(Boolean).slice(0, 10);
    if (!villes.length) return res.status(400).json({ error: 'Choisis d\'abord les villes du jour.' });
    ok(res, p.lancerRecherche(villes, { par: user.email }));
  }));

  app.get('/api/prospection/equimmox', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { recherche: (await P()).rechercheEnCours() });
  }));

  app.post('/api/prospection/import-monday', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await P()).importerDepuisMonday();
    ok(res, { lus: r.lus, crees: r.crees.length, completes: r.completes });
  }));

  // --- L'agent IA : les agences immobilières d'une ville, en listes partagées ---
  const IA = () => import('../prospection/agent-ia.js');
  // Une page d'annuaire de réseau collée (23 oct. 2026) : ses conseillers entrent dans la liste de la ville.
  app.post('/api/prospection/agent-ia/listes/:id/mandataires/coller', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await IA()).collerMandataires(req.params.id, { texte: String(req.body?.texte || '').slice(0, 400000), reseau: req.body?.reseau }, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Le numéro vu sur la fiche du réseau, noté à la main.
  app.post('/api/prospection/agent-ia/mandataires/:id/telephone', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await IA()).noterNumero(req.params.id, req.body?.telephone, user);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Le numéro d'un mandataire par Apollo, au clic (payant, en dernier recours).
  app.post('/api/prospection/agent-ia/mandataires/:id/apollo', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await IA()).numeroApollo(req.params.id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    ok(res, r);
  }));
  // Les annuaires des réseaux de mandataires (23 oct. 2026) : où en est leur vérification (robots.txt, conditions).
  app.get('/api/prospection/agent-ia/annuaires', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const { ANNUAIRES } = await import('../prospection/mandataires.js');
    const { Records } = await import('../db.js');
    const sites = Records.list('SiteAgence');
    ok(res, { annuaires: ANNUAIRES.map((a) => { const s = sites.find((x) => x.origine === a.origine); return { reseau: a.reseau, nom: a.nom, origine: a.origine, lecteur: !!a.lecteur, categorie: s?.categorie || null, motif: s?.motif || null, phrase: s?.phrase || null, verifie_le: s?.verifie_le || null }; }) });
  }));
  app.get('/api/prospection/agent-ia/listes', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { listes: (await IA()).listes() });
  }));
  // Une liste tirée des personnes de la ville chez Apollo (18 nov. 2026, Jules : « Grenoble 2 ») ; elle se fait en fond.
  app.post('/api/prospection/agent-ia/listes-par-personnes', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const ville = String(req.body?.ville || '').trim();
    if (ville.length < 2) return res.status(400).json({ error: 'Quelle ville ?' });
    const nom = String(req.body?.nom || `${ville} 2`).trim().slice(0, 80);
    const { creerListeParPersonnes } = await import('../prospection/liste-par-personnes.js');
    creerListeParPersonnes({ ville, nom, par: user.email }).catch((e) => console.warn(`[liste] ${nom} :`, e?.message || e));
    ok(res, { lancee: true, nom });
  }));
  app.get('/api/prospection/agent-ia/listes/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const l = (await IA()).liste(req.params.id);
    if (!l) return res.status(404).json({ error: 'Liste introuvable.' });
    ok(res, l);
  }));
  // Revérifier dans Monday qui est déjà en contact, sans relancer la recherche.
  app.post('/api/prospection/agent-ia/listes/:id/monday', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const I = await IA();
    const l = I.liste(req.params.id);
    if (!l) return res.status(404).json({ error: 'Liste introuvable.' });
    const { contactsMonday } = await import('../prospection/monday-connus.js');
    await contactsMonday({ forcer: true });
    const r = await I.verifierMonday({ id: req.params.id });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // À qui est une ligne : l'équipe qu'on peut nommer, et nommer ou retirer.
  app.get('/api/prospection/agent-ia/equipe', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, { equipe: (await IA()).equipe(), moi: String(currentUser(req)?.email || '').toLowerCase() });
  }));
  app.post('/api/prospection/agent-ia/agences/retirer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    ok(res, (await IA()).retirerAgences(Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 500) : [], user, req.body?.motif || null));
  }));
  app.get('/api/prospection/agent-ia/listes/:id/retirees', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const I = await IA();
    ok(res, { retirees: I.retirees(req.params.id), regles: I.reglesApprises().map((r) => ({ cle: r.cle, motif: r.motif, libelle: I.METIERS_EXCLUS.find((m) => m.cle === r.cle)?.libelle || r.cle })) });
  }));
  app.post('/api/prospection/agent-ia/agences/:id/remettre', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await IA()).remettreAgence(req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/agent-ia/agences/:id/pour', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await IA()).attribuer(req.params.id, { email: req.body?.email || null, retirer: !!req.body?.retirer }, currentUser(req));
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Compléter les colonnes vides (adresse, site, fiche Maps, numéro, gérants,
  // agents), sans rien remplacer de ce qui est rempli. En fond.
  app.post('/api/prospection/agent-ia/listes/:id/completer', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await IA()).completer(req.params.id, currentUser(req));
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.delete('/api/prospection/agent-ia/listes/:id', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = (await IA()).supprimerListe(req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/agent-ia/lancer', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = (await IA()).lancer(req.body?.ville, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Monday (« Prospection Agent Immo ») : les agences cochées, ou la note dite après un appel.
  const MC = () => import('../prospection/monday-contacts.js');
  app.post('/api/prospection/agent-ia/monday', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 200) : [];
    if (!ids.length) return res.status(400).json({ error: 'Cochez au moins une agence.' });
    const r = await (await MC()).agencesVersMonday(ids, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/monday/note', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MC()).noteVersMonday(String(req.body?.texte || '').slice(0, 3000), user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Le mail d'une agence : son brouillon (nos critères), puis l'envoi d'un clic.
  app.get('/api/prospection/agent-ia/agences/:id/mail', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    const r = await (await MC()).brouillon(req.params.id, { agent: req.query.agent || null });
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  app.post('/api/prospection/agent-ia/mail', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await MC()).envoyerMail(req.body || {}, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/agent-ia/agences/:id/appeler', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await IA()).pourAppeler(req.params.id, { agent: req.body?.agent ?? null }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/prospection/agent-ia/agences/:id/carnet', wrap(async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    const r = await (await IA()).auCarnet(req.params.id, { agent: req.body?.agent ?? null }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  app.post('/api/prospection/tour', wrap(async (req, res) => {
    if (!admin(req, res)) return;
    ok(res, await (await P()).tour());
  }));
}
