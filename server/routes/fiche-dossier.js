// La fiche du dossier (19 nov. 2026) : chercher de quoi lier une note, la faire lire, la ranger au OK ou l'annuler,
// lire une fiche, le jour de chacun, cocher une action. Réservé à l'équipe ; server/fiche-dossier fait le travail.

import { Records } from '../db.js';
import fs from 'fs';
import { ok, wrap, currentUser, upload } from '../contexte.js';

export function monterFicheDossier(app) {
  const equipe = (req, res) => {
    const user = currentUser(req);
    if (user?.role !== 'admin') { res.status(403).json({ error: 'Réservé à l\'équipe.' }); return null; }
    return user;
  };
  const M = () => import('../fiche-dossier/modele.js');
  const refus = (res, r) => res.status(400).json({ error: r.error || 'Impossible.' });

  app.get('/api/fiche-dossier/chercher', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await import('../fiche-dossier/chercher.js')).chercher(String(req.query.q || ''), user));
  }));

  // Les liens proposés en ouvrant « Lier » : ce que la note et la conversation importée nomment.
  // Ce qui se lie tout seul pendant qu'on écrit, et ce qui se choisit d'un tap.
  app.post('/api/fiche-dossier/liens-auto', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { texte, liens } = req.body || {};
    const { suggererPourLier } = await import('../fiche-dossier/chercher.js');
    const { equipe: lEquipe } = await import('../fiche-dossier/modele.js');
    // Le dossier dont parle le chat (30 nov. 2026) donne le contexte : un prénom se lit parmi les personnes de CE
    // dossier. Il ne se lie pas d'office ici (chaque question du chat partirait en note) : le rangement le reprend.
    let duChat = [];
    try { const F = await import('../fiche-dossier/fil-du-chat.js'); duChat = F.dossiersDuFil(F.filPropre(req.body?.fil)); } catch { duChat = []; }
    const mains = Array.isArray(liens) ? liens.slice(0, 8).map(String) : [];
    ok(res, await suggererPourLier({ texte: String(texte || '').slice(0, 6000), liens: [...mains, ...duChat.map((d) => d.cle)].slice(0, 8) }, user, { equipe: lEquipe().map((p) => p.prenom) }));
  }));
  app.post('/api/fiche-dossier/suggestions', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { texte, noms } = req.body || {};
    const { suggerer } = await import('../fiche-dossier/chercher.js');
    const { equipe: lEquipe } = await import('../fiche-dossier/modele.js');
    ok(res, { suggestions: await suggerer({ texte: String(texte || '').slice(0, 6000), noms: Array.isArray(noms) ? noms.slice(0, 10) : [] }, user, { equipe: lEquipe().map((p) => p.prenom) }) });
  }));
  // La note lue par l'assistant : une proposition, rien de rangé. `remplace` : la proposition d'avant (un lien ajouté).
  app.post('/api/fiche-dossier/notes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    // `conversation` : un export WhatsApp importé (le .txt, ou celui du .zip), lu à part du texte tapé.
    // `action_id` : la note prise depuis la fiche d'appel d'une relance ; `transcription` : l'appel enregistré (20 nov. 2026).
    // `libre` (22 nov. 2026) : une note collée sans « Lier » ; l'assistant devine les fiches et n'y range que ce qui en parle.
    // `envoye` (27 nov. 2026) : un message du Brouillon copié puis dit « envoyé » ; il entre dans l'historique au OK.
    const { remplace, conversation, action_id: actionId, enregistrement_id: enrId, libre, envoye } = req.body || {};
    // `fil` (30 nov. 2026) : les derniers messages du chat, pour le dossier dont il parle ; `devinees` : les fiches
    // liées d'office pendant la frappe, que personne n'a choisies.
    const fil = Array.isArray(req.body?.fil) ? (await import('../fiche-dossier/fil-du-chat.js')).filPropre(req.body.fil) : null;
    const devinees = Array.isArray(req.body?.devinees) ? req.body.devinees.slice(0, 8) : [];
    let { texte, transcription, liens } = req.body || {};
    // Le mode Enregistrement : ce qui a été dit (gardé ici, morceau par morceau), puis les notes tapées pendant.
    if (enrId) {
      const E = await import('../fiche-dossier/enregistrement.js');
      const e = E.lire(enrId, user);
      if (!e) return refus(res, { error: 'Enregistrement introuvable.' });
      // `direct` : la transcription en direct, plus à jour que les morceaux de trente secondes (une fin de sujet).
      const direct = typeof req.body?.direct === 'string' ? req.body.direct.trim() : '';
      const dit = E.lisible(direct || E.texteDe(e));
      if (!dit.trim() && !String(texte || '').trim()) return refus(res, { error: "Rien n'a encore été transcrit." });
      texte = [dit, String(texte || '').trim() ? `Notes prises pendant :\n${String(texte).trim()}` : null].filter(Boolean).join('\n\n');
      transcription = true;
      // Les fiches dont la conversation parle, reconnues sans qu'on ait rien lié : les noms sûrs (une personne connue,
      // le bien d'une ville), à côté de ce qui est lié à la main.
      const lies = Array.isArray(liens) ? liens : [];
      const { suggererPourLier } = await import('../fiche-dossier/chercher.js');
      const { equipe: lEquipe } = await import('../fiche-dossier/modele.js');
      const extrait = texte.length > 12000 ? `${texte.slice(0, 6000)}\n${texte.slice(-6000)}` : texte;
      try {
        const { surs } = await suggererPourLier({ texte: extrait, liens: lies.map((l) => String(l?.cle || l)).slice(0, 8) }, user, { equipe: lEquipe().map((p) => p.prenom) });
        liens = [...lies, ...surs.filter((x) => !lies.some((l) => (l?.cle || l) === x.cle)).map((x) => ({ cle: x.cle, genre: x.genre, nom: x.nom }))].slice(0, 8);
      } catch { liens = lies; }
    }
    // Dite depuis la barre d'une fiche (27 nov. 2026, Jules : « sur la carte d'un client, dire : il va revenir vers nous plus
    // tard, on lui a déjà présenté un truc ; ça modifie le résumé, le dossier, l'historique, les notes ») : la fiche est
    // liée, et les fiches que la note nomme sûrement (« le Basic Fit de Lorient ») s'y ajoutent, comme pour un enregistrement.
    if (req.body?.depuis_fiche && !enrId && Array.isArray(liens) && liens.length && String(texte || '').trim()) {
      try {
        const { suggererPourLier } = await import('../fiche-dossier/chercher.js');
        const { equipe: lEquipe } = await import('../fiche-dossier/modele.js');
        const { surs } = await suggererPourLier({ texte: String(texte).slice(0, 6000), liens: liens.map((l) => String(l?.cle || l)).slice(0, 8) }, user, { equipe: lEquipe().map((p) => p.prenom) });
        liens = [...liens, ...surs.filter((x) => !liens.some((l) => (l?.cle || l) === x.cle)).map((x) => ({ cle: x.cle, genre: x.genre, nom: x.nom }))].slice(0, 8);
      } catch { /* la fiche seule suffit */ }
    }
    // En flux (?flux=1) : les étapes arrivent une à une, puis le résultat.
    const flux = req.query.flux ? (await import('../flux.js')).ouvrirFlux(res) : null;
    try {
      const r = await (await import('../fiche-dossier/ranger.js')).proposer({ texte, liens, conversation, action_id: actionId ? String(actionId) : null, transcription: !!transcription, libre: !!libre, envoye: !!envoye, fil, devinees }, user, { surEtape: (t) => flux?.etape(t) });
      if (!r.ok) return flux ? flux.erreur(new Error(r.error)) : refus(res, r);
      if (remplace) {
        const avant = Records.get('NoteDossier', String(remplace));
        if (avant?.etat === 'proposee' && avant.par === user.email) Records.update('NoteDossier', avant.id, { etat: 'remplacee', remplacee_par: r.note_id || null });
      }
      return flux ? flux.fin(r) : ok(res, r);
    } catch (e) {
      if (flux) return flux.erreur(e);
      throw e;
    }
  }));
  // L'extension Klocka (28 nov. 2026) : un brouillon de réponse au fil ouvert dans Gmail, WhatsApp Web ou Google Chat, rien n'est envoyé.
  app.post('/api/extension/repondre', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { canal, titre, fil, demande, participants } = req.body || {};
    const r = await (await import('../fiche-dossier/repondre.js')).brouillonDeReponse({ canal: String(canal || ''), titre, fil: String(fil || '').slice(0, 60000), demande, participants }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // L'assistant de l'extension (28 nov. 2026) : le moteur du chat de la plateforme, la conversation ouverte en contexte, et
  // trois outils que le navigateur exécute (demandés par le flux, rendus par /api/extension/outil).
  app.post('/api/extension/assistant', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const texte = String(req.body?.texte || '').trim().slice(0, 20000);
    if (!texte) return refus(res, { error: 'Le message est vide.' });
    const c = req.body?.contexte && typeof req.body.contexte === 'object' ? req.body.contexte : {};
    const contexte = { page: 'extension', pilote: c.pilote === true, moi: String(user.full_name || user.email || ''), canal: ['mail', 'chat', 'libre'].includes(c.canal) ? c.canal : 'whatsapp', titre: String(c.titre || '').slice(0, 200), fil: String(c.fil || '').slice(0, 60000), brouillon: String(c.brouillon || '').slice(0, 8000), conversations: Array.isArray(c.conversations) ? c.conversations.slice(0, 60).map(String) : [] };
    // Le mail ouvert dans Gmail (30 nov. 2026) : sa boîte, son fil et ses pièces jointes, pour lire une pièce.
    if (contexte.canal === 'mail') {
      const id = (v) => (/^[0-9a-zA-Z_-]{6,40}$/.test(String(v || '')) ? String(v) : null);
      contexte.compte = /^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(String(c.compte || '')) ? String(c.compte).toLowerCase() : null;
      contexte.fil_id = id(c.fil_id);
      contexte.messages_ids = Array.isArray(c.messages_ids) ? c.messages_ids.map(id).filter(Boolean).slice(-20) : [];
      contexte.pieces = Array.isArray(c.pieces) ? c.pieces.map((n) => String(n).slice(0, 120)).slice(0, 20) : [];
      // La boîte ouverte sans « Lire cette boîte » (15 déc. 2026) : on y écrit, sans rien lire.
      contexte.boite_non_lue = c.boite_non_lue === true;
      contexte.mail_ouvert = c.mail_ouvert === true;
    }
    // Une page du web ouverte (8 déc. 2026) : son adresse ; son texte seulement quand la personne vient de demander de la lire.
    if (contexte.canal === 'libre' && c.onglet_web) {
      contexte.onglet_web = /^https?:\/\//i.test(String(c.onglet_web)) ? String(c.onglet_web).slice(0, 600) : "son adresse n'est pas connue";
      const p = c.page_web && typeof c.page_web === 'object' ? c.page_web : null;
      if (p) contexte.page_web = { url: String(p.url || '').slice(0, 600), titre: String(p.titre || '').slice(0, 300), texte: String(p.texte || '').slice(0, 20000), telephones: Array.isArray(p.telephones) ? p.telephones : [], mails: Array.isArray(p.mails) ? p.mails : [], donnees: String(p.donnees || '').slice(0, 4000) };
    }
    // Sa façon d'écrire (ses messages envoyés et ses retouches), pour les messages que l'assistant pose dans la case.
    try { contexte.style = (await import('../fiche-dossier/modele.js')).styleDe(user.email); } catch { contexte.style = null; }
    const { ouvrirFlux } = await import('../flux.js');
    const { mesurer } = await import('../llm-couts.js');
    const { repondreApp } = await import('../ak/app.js');
    const { demanderAuNavigateur } = await import('../ak/extension.js');
    const flux = ouvrirFlux(res);
    let coupe = false;
    const arret = new AbortController();
    res.on('close', () => { if (!res.writableEnded) { coupe = true; arret.abort(); } });
    try {
      // Le client et le bien dont parle le fil (29 nov. 2026, Jules) : reconnus dans la plateforme, leur dossier lu
      // avant que le modèle ne réponde (server/extension-dossier.js).
      const participants = Array.isArray(c.participants) ? c.participants.slice(0, 8).map((p) => String(p).slice(0, 80)) : [];
      try { contexte.dossier = await (await import('../extension-dossier.js')).dossierDuFil({ ...contexte, participants }, user, { surEtape: flux.etape }); } catch { contexte.dossier = null; }
      // La voie directe (8 déc. 2026, server/extension-direct.js) : une phrase claire part à l'écran sans l'assistant complet.
      if (contexte.pilote) {
        const X = await import('../extension-direct.js');
        const historique = Array.isArray(req.body?.historique) ? req.body.historique : [];
        // « Préanalyse ce bien », « préanalyse ces fiches » sur une page du web (11 déc. 2026, Jules) : sans l'assistant, l'extension
        // ouvre et lit la ou les fiches (dix au plus), chacune part en pré-analyse.
        const F = contexte.canal === 'libre' && contexte.onglet_web ? await import('../extension-fiches-page.js') : null;
        const combien = F?.demandeDeFiches(texte);
        if (combien) {
          const { demanderAuNavigateur: demander } = await import('../ak/extension.js');
          flux.etape(combien === 'plusieurs' ? "J'ouvre chaque fiche de la page" : 'Je prends la fiche de la page');
          const r = await demander({ name: 'preanalyser_fiches_de_la_page', input: { plusieurs: combien === 'plusieurs' } }, user.email, flux.brut, { delai: 180000 });
          const f = r?.ok ? F.preanalyserPages(r.pages, user) : r;
          const dire = f?.ok ? `${f.lancees > 1 ? `Les ${f.lancees} fiches partent` : 'La fiche part'} en pré-analyse : ${f.lancees > 1 ? 'chaque dossier arrive' : 'le dossier arrive'} dans Dossiers d'ici une à deux minutes.${f.lancees > 1 ? `\n${f.titres.filter(Boolean).map((t) => `- ${t}`).join('\n')}` : ''}` : f?.error || "Je n'ai pas pu lire la page.";
          return flux.fin({ texte: dire, outils: ['preanalyser_fiches_de_la_page'], memoire: f?.ok ? `- à l'écran : ${f.lancees} fiche(s) de la page ${contexte.onglet_web} parties en pré-analyse.` : null, reconnu: null });
        }
        let direct = X.demandeDirecte(texte, { canal: contexte.canal, dossier: contexte.dossier, historique });
        const raccourci = !direct && contexte.page_web ? X.raccourciDePage(texte) : null;
        if (raccourci) { flux.etape('Je lis la page'); direct = (await mesurer({ operation: "page lue par l'extension", par: user.email }, () => X.lirePourLaPage(raccourci, contexte.page_web)).catch((e) => { console.warn('[extension] page :', e?.message || e); return { resultat: null }; })).resultat; }
        if (direct?.dire) return flux.fin({ texte: direct.dire, outils: [], memoire: null, reconnu: null });
        // « Cherche son numéro » : l'extension ouvre la recherche sous les yeux, puis la renvoie (POST /api/extension/recherche).
        if (direct?.recherche) {
          const q = (await import('../extension-taches.js')).preparerRecherche(user);
          if (!q) return flux.fin({ texte: "Je ne sais plus qui chercher : redemande-le depuis la page de l'annonce.", outils: [], memoire: null, reconnu: null });
          flux.brut({ recherche: q });
          return flux.fin({ texte: 'ok', outils: [], memoire: null, reconnu: null });
        }
        if (direct && !coupe) {
          const T = await import('../extension-taches.js');
          const pieces = direct.name === 'ranger_piece_jointe' ? await import('../extension-pieces.js') : null;
          flux.etape(pieces ? 'Je prends les pièces du mail' : T.LIBELLES_ECRAN[direct.name](direct.input));
          const r = pieces ? await pieces.executerPiece(direct, user, contexte) : await T.executerEcran(direct, user, contexte);
          if (r.mission) flux.brut({ mission: { id: r.mission, tache: r.tache } });
          if (r.mission || raccourci || r.dire) return flux.fin({ texte: r.mission ? 'ok' : r.dire || r.error, suites: r.suites || [], outils: [direct.name], memoire: null, reconnu: null });
        }
      }
      const { resultat } = await mesurer({ operation: "assistant de l'extension", par: user.email }, () => repondreApp({
        texte, historique: Array.isArray(req.body?.historique) ? req.body.historique : [], user, contexte, surEtape: flux.etape, estAnnule: () => coupe, signal: arret.signal,
        // Le Drive s'ouvre dès que l'outil part, sans attendre la phrase de l'assistant (8 déc. 2026, Jules).
        surDrive: (id) => flux.brut({ drive: id }),
        surMission: (mission) => flux.brut({ mission }),
        surOutilNavigateur: (appel) => demanderAuNavigateur(appel, user.email, flux.brut, { nom: user.full_name || '' }),
      }));
      // `memoire` : ce que ses outils ont lu, qui revient avec l'historique au message suivant (comme dans la plateforme).
      const reconnu = contexte.dossier ? { client: contexte.dossier.client?.nom || null, biens: contexte.dossier.biens.map((b) => ({ nom: b.nom, projet_id: b.projet_id, deal_id: b.deal_id })) } : null;
      // Une tâche à faire à l'écran (7 déc. 2026, Jules) : l'extension ouvre Klocka, le pilote y travaille.
      const pilote = (resultat.actions || []).find((x) => x.resultat?.pilote)?.resultat.pilote || null;
      const signer = (resultat.actions || []).find((x) => x.resultat?.signer)?.resultat.signer || null;
      flux.fin({ texte: resultat.texte, ...(contexte.suites_proposees ? { suites: contexte.suites_proposees } : {}), outils: resultat.outils, memoire: resultat.memoire || null, reconnu, ...(pilote ? { piloter: pilote.loi_id } : {}), ...(signer ? { signer } : {}) });
      // Pour le Suivi : une demande sur un brouillon déjà dans la case est une régénération ; un brouillon posé compte.
      try { (await import('../extension-adoption.js')).noterDemande(user, { canal: contexte.canal, regeneration: !!String(c.brouillon || '').trim(), brouillon_pose: (resultat.outils || []).includes('poser_brouillon') }); } catch { /* le suivi ne bloque rien */ }
    } catch (e) {
      flux.erreur(e);
    }
  }));
  // Le rangement dans le Drive, vu de l'extension (8 déc. 2026) : où il en est, puis « aussi dans la plateforme ? ».
  app.get('/api/extension/drive/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const t = (await import('../extension-drive.js')).lireRangement(req.params.id, user);
    if (!t) return res.status(404).json({ error: "Ce rangement n'est plus suivi : regarde le Drive." });
    ok(res, t);
  }));
  app.post('/api/extension/drive/:id/arreter', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await import('../extension-drive.js')).arreterRangement(req.params.id, user));
  }));
  app.post('/api/extension/drive/:id/plateforme', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await import('../extension-drive.js')).verserDansLaPlateforme(req.params.id, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/extension/recherche', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = req.body?.page && typeof req.body.page === 'object' ? req.body.page : null;
    const page = p ? { url: String(p.url || '').slice(0, 600), titre: String(p.titre || '').slice(0, 300), texte: String(p.texte || '').slice(0, 20000), telephones: Array.isArray(p.telephones) ? p.telephones : [], mails: Array.isArray(p.mails) ? p.mails : [], donnees: '' } : null;
    const { mesurer } = await import('../llm-couts.js');
    const { resultat: r } = await mesurer({ operation: "page lue par l'extension", par: user.email }, () => import('../extension-taches.js').then((T) => T.finirRecherche(user, page)));
    ok(res, r.mission ? { mission: r.mission, tache: r.tache, trouve: r.trouve } : r.ok && r.trouve ? { trouve: r.trouve } : { dire: r.dire || r.error, suites: r.suites || [] });
  }));
  // Le mode Prospection de l'extension (9 déc. 2026, server/extension-prospection.js) : la page lue, puis « Appeler », « Ajouter au
  // CRM », « Plus tard », « Cherche son numéro » sur un agent de la carte.
  const agentDuCorps = (b) => { const a = b?.agent && typeof b.agent === 'object' ? b.agent : {}; const t = (k, n) => String(a[k] ?? '').slice(0, n); return { prenom: t('prenom', 60), nom: t('nom', 80), agence: t('agence', 120), telephone: t('telephone', 40), email: t('email', 120), ville: t('ville', 80), lien: /^https?:/i.test(String(b?.lien || '')) ? String(b.lien).slice(0, 600) : null, remarque: t('remarque', 240) }; };
  app.post('/api/extension/prospection/page', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const p = req.body?.page && typeof req.body.page === 'object' ? req.body.page : {};
    const page = { url: String(p.url || '').slice(0, 600), titre: String(p.titre || '').slice(0, 300), texte: String(p.texte || '').slice(0, 20000), telephones: Array.isArray(p.telephones) ? p.telephones.slice(0, 15) : [], mails: Array.isArray(p.mails) ? p.mails.slice(0, 15) : [], donnees: String(p.donnees || '').slice(0, 4000) };
    const { mesurer } = await import('../llm-couts.js');
    const { resultat } = await mesurer({ operation: "prospection par l'extension", par: user.email }, () => import('../extension-prospection.js').then((P) => P.regarderPage(page, user)));
    ok(res, resultat);
  }));
  app.post('/api/extension/prospection/appeler', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await import('../extension-prospection.js')).pourAppeler(agentDuCorps(req.body), user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Appeler la personne du mail ouvert (11 déc. 2026, server/extension-appel-mail.js) : son numéro et son agent du carnet.
  app.post('/api/extension/appel-mail', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = req.body || {};
    const r = (await import('../extension-appel-mail.js')).pourAppelerDuMail({ email: String(b.email || '').slice(0, 200), nom: String(b.nom || '').slice(0, 120), texte: String(b.texte || '').slice(0, 20000) });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/extension/prospection/crm', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const a = agentDuCorps(req.body);
    const r = await (await import('../extension-taches.js')).executerEcran({ name: 'ajouter_agent', input: { ...a, ou: 'crm' } }, user, { page_web: a.lien ? { url: a.lien } : null });
    ok(res, r.mission ? { mission: r.mission, tache: r.tache } : { dire: r.dire || r.error });
  }));
  app.post('/api/extension/prospection/chercher', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { recherche: (await import('../extension-taches.js')).chercherPour(user, agentDuCorps(req.body)) });
  }));
  // Les missions de l'extension (8 déc. 2026, server/extension-missions.js) : le pilote prend son plan, puis, pour une fiche venue
  // d'un mail, la pièce à déposer et le dossier à relier au mail.
  app.post('/api/extension/missions/:id/prendre', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { plan: (await import('../extension-missions.js')).prendreMission(req.params.id, user) });
  }));
  app.get('/api/extension/missions/:id/fiche/:i', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const prive = (await import('../extension-missions.js')).priveDe(req.params.id, user);
    const f = prive ? await (await import('../extension-taches.js')).ficheDeLaMission(prive, Number(req.params.i)) : null;
    if (!f) return res.status(404).json({ error: "Cette fiche n'est plus suivie : redemande-la dans l'extension." });
    res.setHeader('Content-Type', f.mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
    res.send(f.buffer);
  }));
  app.post('/api/extension/missions/:id/dossier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const prive = (await import('../extension-missions.js')).priveDe(req.params.id, user);
    const r = await (await import('../extension-taches.js')).lierDossier(prive, { i: Number(req.body?.i) || 0, deal_id: String(req.body?.deal_id || ''), fini: req.body?.fini === true }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Les pouces de l'extension (29 nov. 2026) : un avis sur une réponse de l'assistant, et leur bilan pour le Suivi.
  app.post('/api/extension/avis', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../extension-avis.js')).noter(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Les discussions de l'extension (1er déc. 2026, Jules : « voir les messages qu'ils ont mis dans l'extension ») : le chat
  // entier, gardé après chaque échange ; lu dans le Suivi par qui gère les accès seulement (server/extension-discussions.js).
  app.post('/api/extension/discussion', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../extension-discussions.js')).garder(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // La fiche d'un mail rentrée depuis la carte de Gmail (9 déc. 2026, server/extension-fiche-mail.js) : déjà là ?, rentrer,
  // pré-analyser, et où en est la pré-analyse.
  const FM = () => import('../extension-fiche-mail.js');
  app.post('/api/extension/fiche-mail/deja', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const M = await FM();
    ok(res, { deja: M.dejaRentree(M.contexteDeGmail(req.body || {})) });
  }));
  app.post('/api/extension/fiche-mail/rentrer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await FM()).rentrer(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/extension/fiche-mail/preanalyser', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await FM()).preanalyser(user, req.body?.ids));
  }));
  app.post('/api/extension/fiche-mail/documents', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await FM()).dossierDesDocuments(user, req.body || {}));
  }));
  app.post('/api/extension/fiche-mail/verser', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await FM()).verserDocuments(user, req.body || {});
    if (!r.ok) return res.status(400).json({ error: r.error || 'Impossible.', ...(r.dire ? { dire: r.dire } : {}) });
    ok(res, r);
  }));
  app.post('/api/extension/fiche-mail/drive', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await FM()).documentsDansLeDrive(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/extension/fiche-mail/etat', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { dossiers: (await FM()).etat(user, req.body?.ids) });
  }));
  app.get('/api/extension/discussions', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { discussions: (await import('../extension-discussions.js')).mesDiscussions(user) });
  }));
  app.get('/api/extension/discussions/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const d = (await import('../extension-discussions.js')).maDiscussion(req.params.id, user);
    if (!d) return res.status(404).json({ error: 'Conversation introuvable.' });
    ok(res, d);
  }));
  const lecteurDesDiscussions = async (req, res) => {
    const user = equipe(req, res); if (!user) return null;
    const { estSuperAdmin } = await import('../acces-pages.js');
    if (!estSuperAdmin(user)) { res.status(403).json({ error: 'Réservé à qui gère les accès.' }); return null; }
    const noms = new Map(Records.list('User').map((u) => [String(u.email || '').toLowerCase(), u.full_name || null]));
    return (e) => noms.get(String(e || '').toLowerCase()) || null;
  };
  app.get('/api/suivi/extension/discussions', wrap(async (req, res) => {
    const nomDe = await lecteurDesDiscussions(req, res); if (!nomDe) return;
    const jours = Math.min(365, Math.max(1, Number(req.query.jours) || 30));
    ok(res, { discussions: (await import('../extension-discussions.js')).lister({ jours, nomDe }) });
  }));
  app.get('/api/suivi/extension/discussions/:id', wrap(async (req, res) => {
    const nomDe = await lecteurDesDiscussions(req, res); if (!nomDe) return;
    const d = (await import('../extension-discussions.js')).lire(req.params.id, { nomDe });
    if (!d) return res.status(404).json({ error: 'Discussion introuvable.' });
    ok(res, d);
  }));
  // Le Suivi de l'extension : adoption, qualité, impact (server/extension-adoption.js).
  app.get('/api/suivi/extension', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const jours = Math.min(365, Math.max(1, Number(req.query.jours) || 30));
    ok(res, await (await import('../extension-adoption.js')).suivi({ jours }));
  }));
  // Le temps d'un mail sans et avec l'extension, chronométré par Jules : la base des heures gagnées.
  app.put('/api/suivi/extension/temps', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../extension-adoption.js')).poserTempsMail(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Un message envoyé après un brouillon de l'extension : appris pour le style, rien d'autre.
  app.post('/api/extension/envoye', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { canal, pour, texte, initial } = req.body || {};
    const r = (await import('../fiche-dossier/repondre.js')).enregistrerEnvoi({ canal: String(canal || ''), pour, texte, initial }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/extension/outil', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { reponseDuNavigateur } = await import('../ak/extension.js');
    if (!reponseDuNavigateur(req.body?.id, user.email, req.body?.resultat)) return res.status(404).json({ error: 'Plus rien n\'attend cette réponse.' });
    ok(res, { ok: true });
  }));
  // Le récap de la semaine (27 nov. 2026) : mis en forme, relu, envoyé ; vu par chacun à partir du lundi suivant.
  app.get('/api/recap-semaine/destinataires', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { personnes: (await import('../fiche-dossier/recap-semaine.js')).destinatairesPossibles(user) });
  }));
  app.post('/api/recap-semaine/structurer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = await (await import('../fiche-dossier/recap-semaine.js')).structurer({ texte: req.body?.texte, avant: req.body?.avant || null }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/recap-semaine', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../fiche-dossier/recap-semaine.js')).envoyer(req.body || {}, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.get('/api/recap-semaine/recus', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { recaps: (await import('../fiche-dossier/recap-semaine.js')).recus(user) });
  }));
  app.post('/api/recap-semaine/:id/lu', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../fiche-dossier/recap-semaine.js')).marquerLu(req.params.id, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Le Brouillon (27 nov. 2026) : la page de texte libre de la personne, lue et écrite telle quelle.
  app.get('/api/fiche-dossier/brouillon', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { estSuperAdmin } = await import('../acces-pages.js');
    // `voir_tous` : l'écran montre le choix « Tout le monde » (1er déc. 2026, Jules seul, comme l'Historique).
    ok(res, { ...(await import('../fiche-dossier/brouillon.js')).lire(user, req.query.id ? String(req.query.id) : null), voir_tous: estSuperAdmin(user) });
  }));
  // Les notes de tout le monde, en lecture (1er déc. 2026, Jules) : pour qui gère les accès seulement.
  app.get('/api/fiche-dossier/brouillon/tous', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { estSuperAdmin } = await import('../acces-pages.js');
    if (!estSuperAdmin(user)) return res.status(403).json({ error: 'Réservé à qui gère les accès.' });
    const noms = new Map(Records.list('User').map((u) => [String(u.email || '').toLowerCase(), u.full_name || null]));
    ok(res, { notes: (await import('../fiche-dossier/brouillon.js')).notesDeTous({ nomDe: (e) => noms.get(String(e || '').toLowerCase()) || null }) });
  }));
  app.put('/api/fiche-dossier/brouillon', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../fiche-dossier/brouillon.js')).ecrire(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // La page Notes (21 déc. 2026, Jules) : les notes libres de la personne, autant qu'elle veut.
  const NOTES = () => import('../fiche-dossier/brouillon.js');
  app.get('/api/notes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { estSuperAdmin } = await import('../acces-pages.js');
    ok(res, { notes: (await NOTES()).mesNotes(user), voir_tous: estSuperAdmin(user) });
  }));
  app.post('/api/notes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await NOTES()).creer(user, req.body || {});
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.put('/api/notes/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await NOTES()).ecrire(user, { titre: req.body?.titre, texte: req.body?.texte, id: req.params.id });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.delete('/api/notes/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await NOTES()).supprimer(user, req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/notes/:id/remettre', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await NOTES()).supprimer(user, req.params.id, { remettre: true });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Les agents préférés (20 nov. 2026) : les étoiles de l'équipe, et l'étoile de la personne à mettre ou retirer.
  app.get('/api/fiche-dossier/agents-preferes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, (await import('../fiche-dossier/preferes.js')).etoiles(user));
  }));
  app.post('/api/fiche-dossier/agents-preferes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const P = await import('../fiche-dossier/preferes.js');
    const r = P.basculerPrefere(user, (await import('../fiche-dossier/une-cle.js')).cleUnique(req.body?.cle));
    if (!r.ok) return refus(res, r);
    // Un agent mis en préféré a sa photo (22 nov. 2026, Jules) : cherchée d'elle-même s'il n'en a pas.
    if (r.etoile) (await import('../photos-fiches.js')).photoAuto((await import('../fiche-dossier/une-cle.js')).cleUnique(req.body?.cle));
    ok(res, { ...r, ...P.etoiles(user) });
  }));

  // Les photos des fiches (22 nov. 2026, Jules) : toutes d'un coup pour les listes, et l'import d'une photo.
  app.get('/api/fiche-dossier/photos', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const P = await import('../photos-fiches.js');
    // Une fiche : toutes ses photos (plusieurs personnes, 23 nov. 2026) ; sinon la première de chaque fiche.
    ok(res, req.query.cle ? { photos: P.photosDe((await import('../fiche-dossier/une-cle.js')).cleUnique(req.query.cle)) } : P.toutesLesPhotos());
  }));
  app.delete('/api/fiche-dossier/photo/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../photos-fiches.js')).retirerPhoto((await import('../fiche-dossier/une-cle.js')).cleUnique(req.query.cle), req.params.id);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/photo', upload.single('fichier'), wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    if (!req.file) return res.status(400).json({ error: 'Aucune photo reçue.' });
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(req.file.mimetype || '')) { fs.unlink(req.file.path, () => {}); return res.status(400).json({ error: 'Une photo : JPEG, PNG ou WebP.' }); }
    const r = (await import('../photos-fiches.js')).poserPhoto((await import('../fiche-dossier/une-cle.js')).cleUnique(req.body?.cle), `/uploads/${req.file.filename}`, { par: user.email, id: req.body?.id || null, ajouter: req.body?.ajouter === '1' });
    if (!r.ok) { fs.unlink(req.file.path, () => {}); return refus(res, r); }
    ok(res, r);
  }));
  // Le mode Enregistrement (20 nov. 2026) : un enregistrement ouvert, ses morceaux de trente secondes, sa fin.
  const ENR = () => import('../fiche-dossier/enregistrement.js');
  app.post('/api/fiche-dossier/enregistrements', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const E = await ENR();
    ok(res, { enregistrement: E.vue(E.creer(user)) });
  }));
  app.get('/api/fiche-dossier/enregistrements/en-cours', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const E = await ENR();
    ok(res, { enregistrement: E.vue(E.enCoursDe(user)) || null });
  }));
  app.post('/api/fiche-dossier/enregistrements/:id/morceau', upload.single('audio'), wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const E = await ENR();
    const e = E.lire(req.params.id, user);
    if (!e) return refus(res, { error: 'Enregistrement introuvable.' });
    if (!req.file) return res.status(400).json({ error: 'Morceau vide.' });
    const audio = fs.readFileSync(req.file.path);
    fs.promises.unlink(req.file.path).catch(() => {});
    try {
      const texte = await (await import('../prospection/appel.js')).transcrire(audio);
      const apres = E.poserMorceau(e, req.body?.i, texte);
      ok(res, { ok: true, texte, enregistrement: E.vue(apres) });
    } catch (err) {
      res.status(502).json({ error: `Morceau non transcrit : ${err?.message || err}` });
    }
  }));
  // La fin d'un sujet : `passage` (ce que la transcription en direct a écrit depuis la dernière mise à jour), ou, sans
  // direct, `depuis` (le rang du caractère où commence la suite dans le texte des morceaux).
  app.post('/api/fiche-dossier/enregistrements/:id/sujet', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const E = await ENR();
    const e = E.lire(req.params.id, user);
    if (!e) return refus(res, { error: 'Enregistrement introuvable.' });
    const { passage, depuis } = req.body || {};
    const t = typeof passage === 'string' && passage.trim() ? passage : E.texteDe(e).slice(Math.max(0, Number(depuis) || 0));
    ok(res, await E.sujetClos(t, user));
  }));
  app.post('/api/fiche-dossier/enregistrements/:id/fin', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const E = await ENR();
    const e = E.lire(req.params.id, user);
    if (!e) return refus(res, { error: 'Enregistrement introuvable.' });
    ok(res, { enregistrement: E.vue(E.finir(e, { abandon: !!req.body?.abandon })) });
  }));
  // Mes notes : toutes celles de la personne, une recherche ; une note ouverte avec ce qui en a été rangé.
  app.get('/api/fiche-dossier/mes-notes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { notes: (await M()).mesNotes(user, { q: String(req.query.q || '').slice(0, 120) }) });
  }));
  app.get('/api/fiche-dossier/notes/:id/rangement', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).noteEtRangement(req.params.id);
    if (!r) return res.status(404).json({ error: 'Note introuvable.' });
    ok(res, r);
  }));
  app.get('/api/fiche-dossier/notes/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const n = Records.get('NoteDossier', req.params.id);
    if (!n) return res.status(404).json({ error: 'Note introuvable.' });
    ok(res, { note_id: n.id, texte: n.texte, etat: n.etat, liens: n.liens, proposition: n.proposition, le: n.le });
  }));
  app.post('/api/fiche-dossier/notes/:id/ranger', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).rangerNote(Records.get('NoteDossier', req.params.id), req.body || {}, user);
    if (!r.ok) return refus(res, r);
    // Les règles de travail que la note énonce partent au Cerveau, à valider (22 nov. 2026).
    try { r.regles = (await (await import('../fiche-dossier/import.js')).garderRegles(Records.get('NoteDossier', req.params.id), user)).regles; } catch { r.regles = 0; }
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/notes/:id/annuler', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).annulerNote(Records.get('NoteDossier', req.params.id), user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Le message tapé juste sous une carte (30 nov. 2026, Jules : « enlève le dossier lié à … ») : une correction refait
  // la proposition (la carte d'avant est remplacée, ou défaite si elle était validée) ; sinon `genre` dit d'où repartir.
  app.post('/api/fiche-dossier/notes/:id/corriger', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const n = Records.get('NoteDossier', req.params.id);
    const texte = String(req.body?.texte || '').slice(0, 4000);
    const fil = (await import('../fiche-dossier/fil-du-chat.js')).filPropre(req.body?.fil);
    const flux = req.query.flux ? (await import('../flux.js')).ouvrirFlux(res) : null;
    try {
      const r = await (await import('../fiche-dossier/corriger.js')).corrigerNote(n, texte, user, { fil, surEtape: (t) => flux?.etape(t) });
      if (!r.ok) return flux ? flux.erreur(new Error(r.error)) : refus(res, r);
      return flux ? flux.fin(r) : ok(res, r);
    } catch (e) {
      if (flux) return flux.erreur(e);
      throw e;
    }
  }));
  // Une réponse d'un trait aux questions d'une note : répartie entre elles (20 nov. 2026, Jules).
  app.post('/api/fiche-dossier/notes/:id/reponses', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const n = Records.get('NoteDossier', req.params.id);
    if (!n || n.etat !== 'proposee') return refus(res, { error: 'Cette note est déjà rangée.' });
    const { repartirReponses } = await import('../fiche-dossier/ranger.js');
    ok(res, await repartirReponses({ ...n, reponses: req.body?.deja || {} }, req.body?.texte, user));
  }));
  // Une proposition laissée sans OK, écartée : elle ne revient plus dans « Aujourd'hui ».
  app.post('/api/fiche-dossier/notes/:id/ecarter', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const n = Records.get('NoteDossier', req.params.id);
    if (!n || n.etat !== 'proposee') return refus(res, { error: 'Rien à écarter.' });
    Records.update('NoteDossier', n.id, { etat: 'ecartee', ecartee_le: new Date().toISOString(), ecartee_par: user.email });
    ok(res, { ok: true });
  }));

  // L'onglet Stratégie de la fiche d'un client (13 déc. 2026, server/visio/strategie-client.js).
  app.get('/api/fiche-dossier/strategie', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const cle = (await import('../fiche-dossier/une-cle.js')).cleUnique(req.query.cle);
    ok(res, (await import('../visio/strategie-client.js')).strategieDuClient(cle, { nom: String(req.query.nom || '').trim().slice(0, 120) || null, id: String(req.query.id || '').trim().slice(0, 80) || null }));
  }));
  // Le brief avant une présentation (19 déc. 2026, server/brief-presentation.js) : ceux à lire, un brief, « Plus tard ».
  const B = () => import('../brief-presentation.js');
  app.get('/api/briefs/a-lire', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { briefs: (await B()).briefsALire(user.email) });
  }));
  // Avant « :id » : le brief d'un projet pour un client, depuis sa fiche (21 déc. 2026).
  app.get('/api/briefs/du-projet', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const cle = req.query.cle ? (await import('../fiche-dossier/une-cle.js')).cleUnique(req.query.cle) : null;
    const b = await (await B()).briefDuProjet({ projet_id: req.query.projet, email: req.query.email || null, cle, pour: user.email });
    if (!b) return res.status(404).json({ error: 'Brief introuvable.' });
    ok(res, { brief: b });
  }));
  app.get('/api/briefs/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const b = await (await B()).ouvrirBrief(req.params.id, user);
    if (!b) return res.status(404).json({ error: 'Brief introuvable.' });
    ok(res, { brief: b });
  }));
  app.post('/api/briefs/:id/plus-tard', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { ok: (await B()).mettreDeCote(req.params.id, user) });
  }));
  // Mettre un agent du carnet au CRM, au clic sur son Détails (18 déc. 2026) : sa ligne retrouvée, sinon créée.
  app.post('/api/fiche-dossier/agent/au-crm', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const cle = String(req.body?.cle || '');
    if (!/^agent:/.test(cle)) return res.status(400).json({ error: 'Seul un agent du carnet se met au CRM ici.' });
    const r = await (await import('../crm/klocka.js')).mettreAgentAuCrm(cle.slice(6));
    if (!r.ok) return res.status(r.status || 500).json({ error: r.error });
    ok(res, r);
  }));
  app.get('/api/fiche-dossier/fiche', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const m = await M();
    // Un agent du carnet sans sa ligne du CRM la cherche d'abord (16 déc. 2026) : sa fiche a alors ses champs modifiables.
    if (/^agent:/.test(String(req.query.cle || ''))) await (await import('../crm/klocka.js')).relierAgentAuCrm(String(req.query.cle).slice(6)).catch((e) => console.error('[fiche] relier au CRM', e?.message || e));
    // La clé qui fait foi (25 nov. 2026, Jules : « une seule fiche par bien, la même dans l'assistant et le CRM »).
    const cle = (await import('../fiche-dossier/une-cle.js')).cleUnique(req.query.cle);
    // Une fiche du CRM ouverte d'un clic sur son nom (22 nov. 2026, Jules) : sa fiche de Klocka prend ce nom, au même format.
    const nom = String(req.query.nom || '').trim().slice(0, 120);
    // Une ligne du tableau Agences (twenty:agence:, 28 nov. 2026) : une agence, ou un mandataire nommé comme un agent ;
    // sans l'agence dans Klocka, le genre que l'écran a lu sur la ligne (`genre`).
    if (nom && /^twenty:(agentImmobilier|clients|agence|prospects|kpProspects|kpClients):/.test(cle)) {
      const ligne = cle.startsWith('twenty:agence:') ? (await import('../fiche-dossier/coordonnees.js')).agenceDeLaLigne(cle.split(':').slice(2).join(':')) : null;
      const genre = /^twenty:(clients|prospects|kpProspects|kpClients):/.test(cle) ? 'client'
        : !cle.startsWith('twenty:agence:') ? 'agent'
          : ligne ? (ligne.genre === 'mandataire' ? 'agent' : 'agence') : req.query.genre === 'agent' ? 'agent' : 'agence';
      const propre = genre === 'agent' ? (await import('../nom-agent.js')).nomAgent(nom) || nom : nom;
      const f = m.fiche(cle, { nom: propre, genre });
      if (!f.nom || ['Fiche du CRM', 'Sans nom'].includes(f.nom)) Records.update('FicheDossier', f.id, { nom: propre });
    }
    // Les appels du mode appel sur la fiche de l'agent, sans IA (26 nov. 2026, Jules : « quand on a eu un premier contact,
    // ce qu'il s'est passé ») : ceux d'aujourd'hui compris, sans attendre un import.
    if (cle.startsWith('agent:')) (await import('../fiche-dossier/import.js')).historiqueDesAppels({ agentId: cle.slice(6) });
    // L'activité d'un client sur la plateforme (27 nov. 2026, Jules) : ses connexions dans l'historique, avant la lecture.
    const fc = Records.findBy('FicheDossier', 'cle', cle);
    const client = fc?.genre === 'client';
    const log = (quoi) => (e) => { console.error(`[fiche] ${quoi}`, e?.message || e); return null; };
    // Ce qui se lit dans Twenty part en même temps, plus l'un après l'autre (28 nov. 2026, Jules : « lorsqu'on clique sur
    // une fiche, que ça aille plus vite ») : la date d'entrée d'un client (dans l'historique), son activité, ses
    // transactions, les coordonnées de la fiche et les collaborateurs d'une agence.
    const C = await import('../fiche-dossier/coordonnees.js');
    const [, activite, transactions, coordonnees, collaborateurs] = await Promise.all([
      // Quand il est entré (27 nov. 2026, Jules) : la date de Monday gardée dans Twenty, dans l'historique.
      client ? import('../fiche-dossier/clients-twenty.js').then((x) => x.entreeALOuverture(fc)).catch(log('entrée')) : null,
      client ? import('../fiche-dossier/activite-client.js').then((x) => x.activiteDuClient(fc)).catch(log('activité')) : null,
      // Ses transactions de Twenty (27 nov. 2026, Jules : « est-ce qu'il négocie, finance, signe le compromis »).
      client ? import('../fiche-dossier/transactions-client.js').then((x) => x.transactionsDuClient(fc)).catch(log('transactions')) : null,
      // Les coordonnées en haut de chaque fiche, et les collaborateurs d'une agence (28 nov. 2026, Jules : « la même carte
      // pour toutes les agences et tous les agents »).
      /^(deal|projet):/.test(cle) ? null : C.coordonnees(cle).catch(log('coordonnées')),
      /^twenty:agence:/.test(cle) ? C.collaborateurs(cle).catch(log('collaborateurs')) : null,
    ]);
    let v = m.ficheVue(cle);
    if (!v) return res.status(404).json({ error: 'Fiche introuvable.' });
    if (activite) v.activite = activite;
    const entre = Records.findBy('FicheDossier', 'cle', v.cle)?.entre_le;
    if (entre) v.entre_le = entre;
    if (transactions) v.transactions = transactions;
    // Où on en est, dans le résumé d'un client (18 déc. 2026, Jules) : rendez-vous, projets présentés, offres ; sans IA.
    if (v.genre === 'client') {
      try {
        const twentyId = String(v.cle).startsWith('twenty:clients:') ? String(v.cle).slice('twenty:clients:'.length) : v.crm?.objet === 'clients' ? v.crm.id : null;
        // Toutes ses adresses de Twenty, puis son compte et sa demande (ou-on-en-est.js, adressesDuClient).
        let emails = [];
        if (twentyId) { try { const t = await (await import('../twenty.js')).lire('clientsListe', twentyId); emails = [t?.eMail?.primaryEmail, ...(t?.eMail?.additionalEmails || [])].filter(Boolean); } catch { /* Twenty absent : la fiche et la demande suffisent */ } }
        v.ou_on_en_est = await (await import('../fiche-dossier/ou-on-en-est.js')).ouOnEnEstDuClient({ cle: v.cle, twentyId, email: coordonnees?.email || null, emails, transactions: transactions?.lignes || [] });
      } catch (e) { console.error('[fiche] où on en est', e?.message || e); }
    }
    if (v.genre !== 'bien' && coordonnees && Object.keys(coordonnees).length) v.coordonnees = coordonnees;
    if (v.genre === 'agence') v.collaborateurs = collaborateurs || [];
    // À qui le bien a été présenté (27 nov. 2026, Jules) : les clients assignés à ses projets, et s'ils l'ont ouvert.
    if (v.genre === 'bien') { try { const p = (await import('../fiche-dossier/activite-client.js')).presenteA(v.cle); if (p.length) v.presente_a = p; } catch (e) { console.error('[fiche] présenté à', e?.message || e); } }
    // Les fiches qu'il nous a envoyées, une ligne par mail dans l'historique (27 nov. 2026, Jules) ; rien d'autre ne bouge.
    // Retrouvées aussi par l'adresse et le téléphone de sa fiche Twenty (18 déc. 2026), pas seulement par son nom.
    if (v.genre === 'agent') {
      const FE = await import('../fiche-dossier/fiches-envoyees.js');
      const par = { nom: v.nom, emails: [coordonnees?.email], telephones: [coordonnees?.telephone, ...(coordonnees?.autres_telephones || [])] };
      if (FE.historiqueDesEnvois(v.cle, par)) v = m.ficheVue(cle);
      const envois = FE.envoisDeLAgent(v.cle, { ...par, prenomDe: m.prenomDe });
      if (envois) v.envois = envois;
      else {
        // Pas encore de fiche, mais des promesses : elles se montrent quand même, toutes en attente (18 déc. 2026).
        const promesses = FE.promessesSansFiche(v.cle);
        if (promesses) v.envois = { lignes: [], total: 0, devenir: { fiches: 0, dossiers: 0, projets: 0 }, promesses };
      }
    }
    // Une fiche ouverte devient une fiche récente de la personne (la pastille « Fiches » de l'accueil).
    m.noterOuverture(v.cle, user);
    ok(res, v);
  }));
  // Une note écrite dans l'onglet Notes d'une fiche, gardée telle quelle.
  app.post('/api/fiche-dossier/fiche/notes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).noterSurLaFiche(req.body?.cle, req.body?.texte, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Mettre une chose dans « À faire », telle qu'on l'écrit (2 déc. 2026, Jules) : le mode Rappel du chat, et le
  // « Oui » sous une note.
  app.post('/api/fiche-dossier/a-faire', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    // « Ajouter un rappel » de À faire donne son jour (ou null, sans date) : il prime sur la date lue dans le texte (3 déc. 2026).
    const avecJour = req.body && Object.prototype.hasOwnProperty.call(req.body, 'echeance') ? { echeance: req.body.echeance ?? null } : {};
    const r = await (await import('../fiche-dossier/a-faire-libre.js')).ajouterAFaire(String(req.body?.texte || '').slice(0, 1000), user, avecJour);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // « À faire » : ses actions ouvertes ; et la conversation où l'action est née, pour y revenir.
  app.get('/api/fiche-dossier/mes-actions', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const actions = (await M()).mesActions(user);
    // Les comptes rendus de transfert fermés sans être ouverts (23 nov. 2026, Jules) : une ligne qui ouvre leur conversation.
    const { comptesRendusAFaire } = await import('../haka/compte-rendu-transfert.js');
    // Et les notifications gardées qu'on a fermées sans les ouvrir (23 nov. 2026, Jules).
    const { aFaire } = await import('../notifications.js');
    ok(res, { actions: [...comptesRendusAFaire(user.email), ...aFaire(user), ...actions], dues: actions.filter((a) => a.du).length, faites: (await M()).faitesDuJour(user) });
  }));
  app.get('/api/fiche-dossier/actions/:id/conversation', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const a = Records.get('ActionDossier', req.params.id);
    if (!a) return res.status(404).json({ error: 'Action introuvable.' });
    const { conversationDeLaNote } = await import('../assistant-conversations.js');
    ok(res, { conversation_id: conversationDeLaNote(user, a.note_id) });
  }));
  app.get('/api/fiche-dossier/recentes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { fiches: (await M()).fichesRecentesDe(user, { limite: 10 }) });
  }));
  // La planche de la fiche (1er déc. 2026, Jules) : la fiche, son téléphone et son mail, les fiches envoyées par l'agent.
  app.get('/api/fiche-dossier/planche', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await import('../fiche-dossier/planche.js')).plancheDeLaFiche(String(req.query.cle || ''));
    if (!r.ok) return res.status(404).json({ error: r.error });
    ok(res, r);
  }));
  // Le résumé en points de la planche de la fiche (1er déc. 2026, Jules : « plus court, plus de structure »).
  app.get('/api/fiche-dossier/planche/points', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, await (await import('../fiche-dossier/planche.js')).resumeEnPoints(String(req.query.cle || '')));
  }));
  // Toutes les fiches, pour « Tout voir » (1er déc. 2026, Jules) : la recherche se fait à l'écran.
  app.get('/api/fiche-dossier/toutes', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { fiches: (await M()).toutesLesFiches(user) });
  }));
  app.get('/api/fiche-dossier/aujourdhui', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const m = await M();
    ok(res, { ...m.aujourdhui(user), recentes: m.fichesRecentes({ limite: 6 }) });
  }));
  app.patch('/api/fiche-dossier/actions/:id', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).changerAction(req.params.id, req.body || {}, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // La relecture des fiches remplies par l'import (22 nov. 2026, Jules : « valider par fiche, pas fait par fait ») : celles
  // de la personne d'abord ; OK fait tomber l'étiquette « importé ».
  app.get('/api/fiche-dossier/a-relire', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    ok(res, { fiches: (await M()).aRelire(user) });
  }));
  app.post('/api/fiche-dossier/fiche/valider', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).validerFiche(req.body?.cle, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));

  // Délier deux fiches d'une croix (24 nov. 2026, Jules : « retirer un bien d'un agent, cliquer sur une croix pour le
  // délier d'Alexis ») ; « Annuler » les relie tels qu'ils étaient.
  app.post('/api/fiche-dossier/delier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).delier(req.body?.de, req.body?.vers);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Lier deux fiches depuis « Plus » de la fiche (1er déc. 2026, Jules) : { a, b } = { cle, genre, nom }.
  app.post('/api/fiche-dossier/lier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const { cleUnique } = await import('../fiche-dossier/une-cle.js');
    const net = (x) => (x && typeof x.cle === 'string' ? { cle: cleUnique(x.cle), genre: ['bien', 'agent', 'client', 'agence'].includes(x.genre) ? x.genre : 'bien', nom: String(x.nom || '').slice(0, 200) || 'Sans nom' } : null);
    const r = (await M()).lierDeuxFiches(net(req.body?.a), net(req.body?.b));
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/relier', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const avant = (Array.isArray(req.body?.avant) ? req.body.avant : []).filter((x) => x && typeof x.de === 'string' && typeof x.vers === 'string').slice(0, 4);
    ok(res, (await M()).relier(avant));
  }));

  // Retirer une ligne d'une fiche d'une croix (30 nov. 2026, Jules : « enlever ce qu'on veut, dans l'historique etc. ») :
  // marquée retirée, jamais effacée ; « Annuler » la remet.
  app.put('/api/fiche-dossier/fiche/resume', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).poserResume({ cle: req.body?.cle, resume: req.body?.resume }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  // Un projet présenté, ouvert depuis la fiche d'un client (18 déc. 2026, Jules) : ce qu'il en a dit en visio (s'il y en a
  // eu), puis ses visites du projet et du simulateur sur la plateforme, avec un résumé écrit par le code. Sans IA.
  app.get('/api/fiche-dossier/projet-presente', wrap(async (req, res) => {
    if (!equipe(req, res)) return;
    const cle = String(req.query.cle || ''), projetId = String(req.query.projet || ''), nom = String(req.query.nom || '');
    const f = Records.findBy('FicheDossier', 'cle', cle);
    if (!f) return res.status(404).json({ error: 'Fiche introuvable.' });
    const twentyId = cle.startsWith('twenty:clients:') ? cle.slice('twenty:clients:'.length) : null;
    const O = await import('../fiche-dossier/ou-on-en-est.js');
    let emails = [];
    if (twentyId) { try { const t = await (await import('../twenty.js')).lire('clientsListe', twentyId); emails = [t?.eMail?.primaryEmail, ...(t?.eMail?.additionalEmails || [])].filter(Boolean); } catch { /* Twenty absent */ } }
    const adresses = O.adressesDuClient({ cle, twentyId, emails });
    const bas = (t) => String(t || '').trim().toLowerCase();
    const dits = (f.dits?.projets || []).filter((d) => (projetId && d.projet_id === projetId) || (nom && bas(d.nom) === bas(nom)));
    const seances = twentyId ? Records.filter('SeanceVisio', { client_twenty_id: twentyId }).filter((x) => !x.essai && x.etat !== 'abandonnee') : [];
    const p = projetId ? Records.get('Project', projetId) : null;
    const interactions = p ? (await import('../fiche-dossier/activite-client.js')).interactionsSurLeProjet(adresses, p.id) : { compte: adresses.length > 0, visites: [], resume: "Ce projet n'est pas sur la plateforme : aucune interaction à lire." };
    ok(res, {
      projet: p ? { id: p.id, nom: p.titre || nom, lien: `/Projets?id=${p.id}`, adresse: p.adresse_complete || null } : { id: null, nom, lien: null, adresse: null },
      dits, visios: seances.length, visios_lues: seances.filter((x) => x.contexte_lu).length, interactions,
    });
  }));
  // Renommer la fiche (18 déc. 2026, Jules) ; Twenty, lui, est écrit par l'écran CRM.
  app.put('/api/fiche-dossier/fiche/nom', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const r = (await M()).poserNom({ cle: req.body?.cle, nom: req.body?.nom }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/fiche/retirer', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const sorte = ['entree', 'journal', 'action'].includes(req.body?.sorte) ? req.body.sorte : 'entree';
    const r = (await M()).retirerDeLaFiche({ cle: req.body?.cle, id: req.body?.id, sorte }, user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/fiche/remettre', wrap(async (req, res) => {
    const user = equipe(req, res); if (!user) return;
    const avant = (Array.isArray(req.body?.avant) ? req.body.avant : []).filter((x) => x && typeof x.id === 'string' && ['entree', 'action'].includes(x.sorte)).slice(0, 200);
    ok(res, (await M()).remettreSurLaFiche(avant));
  }));

  // L'import des fiches (22 nov. 2026, Paramètres > Import des fiches) : Jules seul le lance.
  const I = () => import('../fiche-dossier/import.js');
  const gerant = async (req, res) => {
    const user = equipe(req, res); if (!user) return null;
    const { estSuperAdmin } = await import('../acces-pages.js');
    if (!estSuperAdmin(user)) { res.status(403).json({ error: "Réservé à qui gère l'équipe." }); return null; }
    return user;
  };
  app.get('/api/fiche-dossier/import', wrap(async (req, res) => {
    if (!(await gerant(req, res))) return;
    ok(res, (await I()).etatImport());
  }));
  // Le Drive des clients dans leur historique (17 déc. 2026, Jules) : l'aperçu, puis l'import ; sans IA.
  const DC = () => import('../fiche-dossier/drive-clients.js');
  app.get('/api/fiche-dossier/import/drive-clients', wrap(async (req, res) => {
    if (!(await gerant(req, res))) return;
    ok(res, { etat: (await DC()).etat() });
  }));
  app.post('/api/fiche-dossier/import/drive-clients/apercu', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    ok(res, { etat: (await DC()).lancerApercu(req.body?.dossier || 'Clients', user) });
  }));
  app.post('/api/fiche-dossier/import/drive-clients/importer', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    try { ok(res, { etat: (await DC()).lancerImport(user) }); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  }));
  app.post('/api/fiche-dossier/import/squelette', wrap(async (req, res) => {
    if (!(await gerant(req, res))) return;
    const m = await I();
    const r = m.squelette();
    let clients = null;
    try { clients = await m.clientsDeTwenty(); } catch (e) { clients = { erreur: e?.message || String(e) }; }
    // L'activité sur la plateforme et les transactions de Twenty de chaque client, d'habitude écrites à l'ouverture de
    // sa fiche, passées ici pour toutes (27 nov. 2026, Jules : « que toutes les fiches soient prêtes lundi ») ; en fond,
    // un client après l'autre : le compte de chacun se cherche dans Twenty.
    const fichesClients = Records.filter('FicheDossier', { genre: 'client' });
    if (!process.env.NODE_TEST_CONTEXT) setImmediate(async () => {
      const [{ activiteDuClient }, { transactionsDuClient }] = await Promise.all([import('../fiche-dossier/activite-client.js'), import('../fiche-dossier/transactions-client.js')]);
      let actifs = 0; let enTransaction = 0;
      for (const f of fichesClients) {
        try { if (await activiteDuClient(f)) actifs += 1; } catch (e) { console.error('[fiche] activité', f.cle, e?.message || e); }
        try { if (await transactionsDuClient(Records.get('FicheDossier', f.id))) enTransaction += 1; } catch (e) { console.error('[fiche] transactions', f.cle, e?.message || e); }
      }
      console.log(`[fiche] squelette clients : ${fichesClients.length} fiches, ${actifs} comptes liés, ${enTransaction} avec transactions`);
    });
    ok(res, { ...r, clients, clients_suivis: fichesClients.length });
  }));
  app.get('/api/fiche-dossier/import/chat/espaces', wrap(async (req, res) => {
    if (!(await gerant(req, res))) return;
    try { ok(res, { espaces: await (await I()).espacesChat(String(req.query.compte || '')) }); } catch (e) { refus(res, { error: e?.message }); }
  }));
  app.post('/api/fiche-dossier/import/chat', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    const { compte, espace, titre, depuis, auteurs } = req.body || {};
    if (!compte || !espace) return refus(res, { error: 'Choisissez le compte et la conversation.' });
    try { ok(res, await (await I()).lancerGoogleChat({ compte: String(compte), espace: String(espace), titre: titre || null, depuis: depuis || null, auteurs: Array.isArray(auteurs) ? auteurs : [] }, user)); } catch (e) { refus(res, { error: e?.message }); }
  }));
  app.post('/api/fiche-dossier/import/whatsapp', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    const r = (await I()).lancerWhatsapp(Array.isArray(req.body?.fichiers) ? req.body.fichiers.slice(0, 200) : [], user, { exportePar: req.body?.exporte_par || null });
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/import/textes', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    const r = (await I()).lancerTextes(Array.isArray(req.body?.textes) ? req.body.textes.slice(0, 200) : [], user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
  app.post('/api/fiche-dossier/import/appels', wrap(async (req, res) => {
    const user = await gerant(req, res); if (!user) return;
    const r = await (await I()).lancerAppels(user);
    if (!r.ok) return refus(res, r);
    ok(res, r);
  }));
}
