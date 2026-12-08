// Les outils d'AK, version 2 (partie 3a, 13 oct. 2026) : 82 outils regroupés en
// 28 par domaine, avec un paramètre `action`. Chaque action appelle EXACTEMENT
// l'ancien outil (même nom côté exécution, mêmes paramètres, repris de son
// schéma) : le comportement ne change pas, seule la façon de le présenter au
// modèle change. Les gestes qui créent, suppriment, dépensent un crédit ou
// écrivent chez un tiers restent des outils à part. Les outils rares sont
// chargés à la demande (defer_loading, recherche d'outils d'Anthropic).
// Actif seulement avec AK_CONSIGNE=v2 (server/ak/app.js).

/**
 * Les groupes. `actions` : { action: 'ancien_outil' | { outil, fixe } } ; un groupe d'une seule entrée
 * sans action garde l'ancien outil tel quel. `differe` : chargé à la demande.
 */
export const GROUPES = [
  { nom: 'trouver_bien', defaut: 'recherche', actions: { recherche: 'trouver_bien', dossier: 'chercher_dossier', projet: 'chercher_projet', criteres: 'chercher_biens' },
    tete: "Retrouver un bien de la plateforme. À utiliser dès qu'un bien est nommé (une ville, une rue, une enseigne, un locataire) : recherche cherche dans les projets et les dossiers d'un coup ; dossier ou projet quand on sait lequel ; criteres pour des biens qui répondent à des critères (ville, prix, rendement, bail). Il te faut l'identifiant avant d'agir sur un bien. Pas pour compter ou exporter (chercher_entites). Rend les candidats avec leurs identifiants ; plusieurs : liste-les et demande lequel ; aucun : essaie une autre formulation avant de dire que tu n'as rien." },
  { nom: 'ouvrir_fiche', seul: 'ouvrir_fiche' },
  // La réponse à la question d'un portefeuille (24 nov. 2026) rejoint la correction du compte : un seul outil des transferts.
  { nom: 'transfert', defaut: 'corriger', actions: { corriger: 'corriger_transfert', portefeuille: 'repondre_portefeuille' },
    tete: "Un transfert à sourcing@, après le compte rendu de l'assistant dans le fil. corriger : la personne corrige le compte (« c'était 2 », « il en manque un », « ce n'est pas une fiche », « c'est juste ») ; portefeuille : elle répond à la question d'un portefeuille (« séparément », « un dossier par commerce », « en un seul lot ») et la pré-analyse part en fond, la suite arrive dans le même fil. Réponds en une phrase." },
  { nom: 'lire_entite', seul: 'lire_entite' },
  { nom: 'chercher_entites', seul: 'chercher_entites' },
  { nom: 'dossier', actions: { etat: 'etat_dossier', verifier: 'verifier', simuler: 'simuler_dossier', renta: 'verifier_renta', avis: 'avis_dossier', modifier: 'modifier_dossier', corriger_tableau: 'corriger_tableau', renommer: 'renommer_dossier', interroger: 'interroger_documents', extraire: 'extraire_documents', ajouter_document: 'ajouter_document', noter: 'noter_bien' },
    tete: "Un dossier de préanalyse déjà sur la plateforme (après trouver_bien) : son état, la vérification, le simulateur, la renta (conclusion nette sur le rendement global contre le seuil de la grille), l'avis, une modification de chiffre (loyer, prix, surface, bail : le verdict et le simulateur se recalculent), un renommage, une question à ses pièces, une pièce à ajouter, une note sur le bien (noter : ce que l'agent en a dit, l'historique de la vente, ce qui n'entre pas dans l'analyse ; deal_id, ou projet_id pour un projet sans dossier ; ses notes reviennent dans etat). Pas pour créer un dossier (creer_dossier) ni le supprimer (supprimer_dossier). Rend ce que rend chaque action ; une modification dit ce qui a changé. corriger_tableau : une case des tableaux Bail, Quittances, PV d'AG, RCP ou Diagnostics (« sous loyer de signature mets 16 464 € », « pas assujetti à TVA ») ; modifier ne touche pas ces tableaux." },
  { nom: 'creer_dossier', defaut: 'depuis_fiche', actions: { depuis_fiche: 'analyser_fiche', vide: 'creer_dossier', regrouper: 'regrouper_dossiers' },
    tete: "Créer un dossier. depuis_fiche : une fiche commerciale, une annonce, un mémorandum ou un teaser (pièce jointe, texte collé, capture recopiée) : le dossier est créé ET préanalysé ; c'est le cas courant. vide : « crée un dossier X » sans pièce, et rien d'autre (Twenty CRM seulement si on le demande). Pas pour une pièce d'un dossier qui existe déjà (dossier, action ajouter_document), ni pour relire une présentation (presentation, action relire). regrouper : « mets X et Y dans un nouveau dossier », deux biens vendus ensemble ou du même immeuble (après trouver_bien) : un nouveau dossier à plusieurs lots, chaque lot garde sa pré-analyse ; les dossiers d'origine sont archivés, rien n'est supprimé." },
  { nom: 'supprimer_dossier', seul: 'supprimer_dossier' },
  { nom: 'projet', actions: { etat: 'etat_projet', photos: 'ajouter_photos_projet', chercher_photos: 'chercher_photos_projet', modifier: 'modifier_projet', renommer: 'renommer_projet', prix_pour_rendement: 'prix_pour_rendement' },
    tete: "Un projet de la plateforme (après trouver_bien) : son état (statut, simulateur, bail, marché), des photos à lui ajouter (photos : celles jointes au message ; chercher_photos : « va chercher des photos », « d'autres photos de la ville », la devanture vue de la rue), ses chiffres à modifier, chacun avec sa source (modifier), ou le prix négocié qui donne un rendement voulu, calculé par son simulateur (prix_pour_rendement : « à combien négocier pour être à 7 % ? », jamais à la main). Une note sur le bien (ce que l'agent en a dit, l'historique de la vente) : dossier, action noter, avec le projet_id. Pour un champ que l'état ne montre pas, lire_entite (type projet). Rend l'état du projet, ce qui a été ajouté, ou ce qui a changé (avant, après)." },
  { nom: 'creer_projet', seul: 'creer_projet_depuis_dossier' },
  { nom: 'presentation', actions: { creer: 'creer_presentation_bancaire', lire: 'lire_presentation', modifier: 'modifier_presentation', relire: 'verifier_presentation', drive: 'generer_prez_bancaire' },
    tete: "La présentation bancaire d'un projet (page Présentations). creer : la construire depuis son projet ; lire : la retrouver et la montrer ; modifier : une ou plusieurs retouches d'un coup sur la présentation ouverte (chaque chiffre posé porte sa source) ; relire : une préz jointe ou existante, chaque chiffre face au projet ; drive : l'ancienne génération PPTX vers le Drive, seulement si on la demande. Pas pour une création de dossier. Avant une création ou une relecture longue, lis la fiche presentation-bancaire (lire_procedure)." },
  { nom: 'marche', actions: { valeur_locative: 'loyers_equimmox', cessions: { outil: 'data_b', fixe: { quoi: 'cessions_fonds' } }, proprietaire: { outil: 'data_b', fixe: { quoi: 'proprietaire' } }, commune: 'donnees_commune', ville: 'marche_ville', loyers_equimmox: 'loyers_equimmox', prix_murs: 'prix_murs_equimmox', ventes_dvf: 'ventes_dvf', verdict_prix: 'verdict_prix', web: 'recherche_web' },
    tete: "Les données de marché, toujours sourcées : valeur_locative (les loyers autour, lus sur Equimmox comme dans la partie Marché), cessions et proprietaire (Data-B, rangés dans le projet ou le dossier si on donne son identifiant), commune (habitants, revenu médian, chômage, prix du logement : INSEE, Le Figaro), ville (le point de marché d'une ville), loyers_equimmox (loyers des baux autour d'un projet), prix_murs (prix des murs au m², offres de vente Equimmox), verdict_prix (le prix des murs d'un dossier ou d'une adresse est-il sur ou sous-évalué : ventes DVF et capitalisation, avec la confiance). web : une recherche web sourcée sur une enseigne, une société, un locataire, une actualité ou un projet local, jamais de mémoire. Equimmox est la seule source de loyer ; jamais un chiffre de tête. Pas pour une étude d'implantation (etude_implantation : un crédit). Rend les chiffres avec leur source ; répète-la." },
  { nom: 'etude_implantation', differe: true, seul: { outil: 'data_b', fixe: { quoi: 'etude_implantation' } },
    description: "L'étude d'implantation Data-B d'une adresse : flux piéton et voiture, commercialité, revenus de la zone. Coûte un crédit Data-B et prend plusieurs minutes. Seulement si la personne demande une étude d'implantation, des flux ou la commercialité ; jamais pour un loyer ou pour remplir des chiffres du quartier. Avec le projet_id ou le deal_id (le résultat y est rangé), sinon l'adresse." },
  { nom: 'kdata', differe: true, actions: { outils: 'outils_kdata', lancer: 'lancer_kdata' },
    tete: "K-Data, seulement quand la personne le nomme : outils (la liste et leurs réglages : propose-les en une ligne courte avec leurs noms), lancer (avec l'adresse du projet ou du dossier et le deal_id pour ranger dans le dossier). Ne lance rien tant que la personne n'a pas choisi, sauf si ses préférences disent de lancer sans demander (alors K-Zoning, K-Expertise et Estimation)." },
  { nom: 'mail', actions: { agent: 'mail_agent', libre: 'mail_libre', retoucher: 'retoucher_brouillon' },
    tete: "Rédiger un brouillon de mail, qui s'affiche sous ta réponse ; rien ne part sans le « envoie » de la personne. agent : à l'agent d'un dossier (feedback, refus, demande de pièces, relance), avec les raisons dans ses mots ; libre : tout autre mail (client, agent sans dossier), il faut l'adresse ; retoucher : une retouche sur le mail qui attend, toute la retouche d'un coup. Pas pour écrire le mail toi-même dans ta réponse. Rend le brouillon : ne le recopie pas." },
  { nom: 'boite', actions: { liste: 'boite_recue', lire: 'lire_mail', du_dossier: 'mails_du_dossier', deposer: 'deposer_mail', preanalyser: 'preanalyser_mail' },
    tete: "Les boîtes mail de l'équipe connectées à Klocka : liste (les mails reçus, une ligne chacun), lire (un mail entier), du_dossier (les mails d'un dossier, à résumer), deposer (un mail de compléments sur le dossier de son bien, sans doublon), preanalyser (la fiche d'un mail reçu). Pour tout faire d'un mail (dossier, préanalyse, Twenty CRM), faire_tout. Rend les mails ou ce qui a été fait." },
  { nom: 'faire_tout', seul: 'faire_tout' },
  // Twenty CRM, le seul CRM depuis l'arrêt de Monday (6 nov. 2026) : crm_lire et crm_ecrire (29 nov. 2026, avant monday_lire
  // et monday_ecrire, encore traduits par versAncien). La liste filtrée (« qui est en prospect ? ») vient d'arriver.
  { nom: 'crm_lire', actions: { liste: 'lister_fiches_crm', fiche: 'lire_fiche_crm' },
    tete: "Lire Twenty CRM, le CRM de Klocka (clients, prospects, agents, propriétés). liste : les fiches d'un tableau avec des filtres (« qui est en prospect ? », « mes clients à Nice », « les clients au statut Recherche ») : le total, 20 fiches, suite pour les suivantes ; fiche : une personne ou un bien en détail (« qu'est-ce qu'on a sur Raphaël ? »), par nom, mail ou crm_id. Jamais une fiche après l'autre pour faire une liste." },
  { nom: 'crm_ecrire', actions: { dossier: 'pousser_dossier_monday', projet: 'pousser_projet_monday', agent: 'creer_agent_monday', client: 'creer_client_monday' },
    tete: "Écrire dans Twenty CRM (un tiers) : dossier ou projet dans le tableau Propriétés, agent dans Agent immobilier, client dans Clients. Seulement quand on le demande, et tu dis ce qui a été posé. Pour lire Twenty CRM, crm_lire." },
  // La signature sur Yousign (8 déc. 2026) va avec la lettre : sans action, c'est la rédaction, comme avant.
  { nom: 'rediger_loi', defaut: 'rediger', actions: { rediger: 'rediger_loi', signer: 'preparer_signature' },
    tete: "La lettre d'intention d'achat (LOI). rediger : la rédiger sur le modèle de la maison, ou corriger celle qui est ouverte (loi_id et seulement ce qui change) ; l'outil rend ce qui manque, demande-le en une ligne. signer : « envoie sur Yousign », « fais-la signer » : ouvre « Qui signe ? » à l'écran, puis l'extension prépare Yousign ; RIEN n'est envoyé, la personne relit et envoie elle-même." },
  { nom: 'prospection', actions: { note_d_appel: 'note_d_appel', appels_du_jour: 'appels_du_jour', noter_appel: 'noter_appel', ajouter_prospect: 'ajouter_prospect', agents: 'chercher_agents', fiche_client: 'fiche_client_decouverte' },
    tete: "La prospection des agents et les clients : note_d_appel (une note dictée ou collée, la fiche Twenty CRM de l'agent se met à jour), appels_du_jour, noter_appel (ce qu'un agent a dit, raconté : un appel eu, un rappel, ou un échange sans téléphone ; ses actions s'affichent dans le chat, à valider ; pas de preparer_mail pour cet échange), ajouter_prospect, agents (les agents que la plateforme connaît), fiche_client (le compte rendu d'un appel de découverte avec un futur client). Rien ne part vers un agent : tout se valide sur la page Prospection." },
  { nom: 'suivi', actions: { plan_du_jour: 'plan_du_jour', echeances: 'echeances', engagements: 'registre_engagements', noter_engagement: 'noter_engagement', tenir_engagement: 'tenir_engagement', taches: 'taches_en_cours', historique: 'historique_actions', version: 'version', passation: 'preparer_passation', passer_a: 'passer_a', retour_passation: 'retour_passation' },
    tete: "Le suivi : passation (avant une absence : ses fiches, où on en est, ses actions ouvertes), passer_a (après son « ok » : ses actions au collègue, ses ajouts sur les fiches, les actions neuves), retour_passation (au retour : ce qui a bougé), plan_du_jour, echeances (relances, ce qui attend, ce qui n'a pas eu de réponse), engagements (le registre), noter_engagement et tenir_engagement, taches (les tâches de fond en cours), historique (ce qu'AK a fait), version (la version de la plateforme)." },
  { nom: 'annuler_derniere_action', seul: 'annuler_derniere_action' },
  { nom: 'lire_piece', seul: 'lire_piece' },
  { nom: 'off_market', differe: true, actions: { cible: 'chercher_cible', brouillon: 'brouillon_proprietaire', societes: 'alx_societes', message: 'alx_message', appel: 'alx_appel', lancer: 'lancer_alx' },
    tete: "L'off-market : cible (un commerce repéré), brouillon (au propriétaire d'une cible), societes (les sociétés qui détiennent les murs), message (les messages aux gérants, un par un, ou une retouche), appel (un appel au gérant raconté), lancer (la prospection d'une ville). Rien ne part sans le « envoie » de la personne." },
  { nom: 'emailing', differe: true, actions: { newsletter: 'rediger_newsletter', sequence: 'rediger_sequence', asset: 'inserer_asset' },
    tete: "L'emailing (page Emailing) : newsletter, sequence, asset (un asset dans un mail). Avant de rédiger, lis la fiche emailing (lire_procedure)." },
  { nom: 'drive', differe: true, actions: { chercher: 'chercher_drive', ranger: 'ranger_drive', creer_dossier: 'creer_drive_dossier' },
    tete: "Le Drive partagé : chercher un fichier, ranger une pièce jointe du message, créer le dossier Drive d'un deal." },
  { nom: 'agenda', differe: true, actions: { lire: 'agenda', bloquer: 'bloquer_rdv' },
    tete: "L'agenda : lire un jour, bloquer un rendez-vous (la date exacte en ISO ; la date du jour t'est donnée)." },
  { nom: 'layer', actions: { chercher: 'layer_chercher', fiche: 'layer_fiche', noter: 'layer_noter' },
    tete: "L'Intelligence de Klocka (le Layer) : ce qui a été dit, décidé, promis, appris (comptes rendus, appels, débriefs, réunions). chercher d'abord pour toute question sur le passé ; fiche : ce qu'on sait d'une fiche ; noter un débrief (« retiens que… »)." },
  { nom: 'memoire', differe: true, actions: { retenir: 'retenir', oublier: 'oublier', lire: 'souvenirs' },
    tete: "Ce que tu retiens d'une personne ou de l'équipe : retenir, oublier, lire tes souvenirs." },
];

const premierePhrase = (t) => { const s = String(t || '').trim(); const i = s.search(/[.!?](\s|$)/); const p = i > 0 ? s.slice(0, i + 1) : s; return p.length > 160 ? `${p.slice(0, 159).replace(/\s+\S*$/, "")}…` : p; };
const cible = (a) => (typeof a === 'string' ? { outil: a, fixe: {} } : { outil: a.outil, fixe: a.fixe || {} });

/** Les définitions v2, construites sur les anciennes (`anciens` : OUTILS d'agent.js) ; outil_lire_procedure en plus. */
export function outilsV2(anciens, { listeProcedures = '' } = {}) {
  const par = new Map(anciens.map((o) => [o.name, o]));
  const defs = [];
  for (const g of GROUPES) {
    if (g.seul) {
      const c = cible(g.seul);
      const ancien = par.get(c.outil);
      if (!ancien) continue;
      const props = { ...(ancien.input_schema?.properties || {}) };
      for (const k of Object.keys(c.fixe)) delete props[k];
      defs.push({ name: g.nom, description: g.description || ancien.description, input_schema: { ...ancien.input_schema, properties: props, required: (ancien.input_schema?.required || []).filter((k) => !(k in c.fixe)) }, ...(g.differe ? { defer_loading: true } : {}) });
      continue;
    }
    const proprietes = {};
    const lignes = [];
    for (const [action, a] of Object.entries(g.actions)) {
      const c = cible(a);
      const ancien = par.get(c.outil);
      if (!ancien) continue;
      for (const [k, v] of Object.entries(ancien.input_schema?.properties || {})) if (!(k in c.fixe) && !(k in proprietes)) proprietes[k] = v;
      const requis = (ancien.input_schema?.required || []).filter((k) => !(k in c.fixe));
      lignes.push(`- ${action} : ${premierePhrase(ancien.description)}${requis.length ? ` (il faut : ${requis.join(', ')})` : ''}`);
    }
    const actions = Object.keys(g.actions).filter((k) => par.has(cible(g.actions[k]).outil));
    if (!actions.length) continue;
    defs.push({
      name: g.nom,
      description: `${g.tete}\nActions :\n${lignes.join('\n')}`,
      input_schema: { type: 'object', properties: { action: { type: 'string', enum: actions, ...(g.defaut ? { description: `par défaut ${g.defaut}` } : {}) }, ...proprietes }, required: g.defaut ? [] : ['action'] },
      ...(g.differe ? { defer_loading: true } : {}),
    });
  }
  defs.push({
    name: 'lire_procedure',
    description: `Lit une fiche métier avant une procédure longue, pour la faire comme l'équipe : ${listeProcedures}. Rend la fiche (les étapes, ce qu'il faut demander, ce qui ne se fait jamais, et pour le bail et la data room les grilles de l'équipe).`,
    input_schema: { type: 'object', properties: { nom: { type: 'string' } }, required: ['nom'] },
  });
  return defs;
}

// Les anciens noms de groupes, pour un appel d'une conversation déjà enregistrée.
const ANCIENS_GROUPES = { monday_lire: { nom: 'crm_lire', action: 'fiche' }, monday_ecrire: { nom: 'crm_ecrire' } };

/** Pure : l'appel v2 traduit en appel de l'ancien outil, ou null s'il n'est pas un outil v2. */
export function versAncien({ name, input = {} } = {}) {
  const ancien = ANCIENS_GROUPES[name];
  if (ancien) return versAncien({ name: ancien.nom, input: ancien.action ? { action: ancien.action, ...input } : input });
  const g = GROUPES.find((x) => x.nom === name);
  if (!g) return null;
  if (g.seul) { const c = cible(g.seul); return { name: c.outil, input: { ...input, ...c.fixe } }; }
  const action = input.action || g.defaut;
  const a = g.actions[action];
  if (!a) return { erreur: `Action inconnue pour ${name} : « ${input.action} ». Actions : ${Object.keys(g.actions).join(', ')}.` };
  const c = cible(a);
  const { action: _a, ...reste } = input;
  return { name: c.outil, input: { ...reste, ...c.fixe } };
}

/** Les outils d'Anthropic de la v2 : le bac à sable, la recherche web simple (la récente a son propre bac à sable), la recherche d'outils. */
export const SERVEURS_V2 = [
  { type: 'code_execution_20260521', name: 'code_execution' },
  // Deux recherches par question (3 déc. 2026, Jules : « 10 $ par jour ») : chaque page lue entre dans la question, au prix de Sonnet.
  { type: 'web_search_20250305', name: 'web_search', max_uses: Math.max(1, Number(process.env.RECHERCHE_WEB_MAX) || 2) },
  { type: 'tool_search_tool_bm25_20251119', name: 'tool_search_tool_bm25' },
];
