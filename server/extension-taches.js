// Ce que l'assistant de l'extension fait faire à l'écran (8 déc. 2026, Jules : « tu fais un par un : la pré-analyse depuis un mail,
// le projet, le dossier bancaire, ce qui manque, l'annonce, l'agent »). L'assistant choisit l'outil et dit ce qu'il a lu ; ici
// on cherche dans Klocka et dans le CRM, sans IA, et on pose une mission (extension-missions.js) que le pilote joue à l'écran.
// Chaque outil rend `mission` : l'extension ouvre Klocka tout de suite, et la réponse vient du pilote.

import { Records } from './db.js';
import { creerMission } from './extension-missions.js';

const propre = (t, n = 200) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const VU = "C'est parti à l'écran : Klocka s'ouvre, montre le travail, et sa réponse s'affiche ensuite dans le chat. N'ajoute rien, réponds seulement « ok ».";
const titreDe = (d) => d.nom || d.titre || d.lots?.[0]?.synthese?.titre || 'ce dossier';
const DEAL = { type: 'string', description: 'le dossier Klocka, trouvé par trouver_bien ou reconnu dans le fil' };

export const OUTILS_ECRAN = [
  {
    name: 'rentrer_preanalyse',
    description: "Rentre en pré-analyse la ou les fiches du mail ouvert dans Gmail (« rentre cette fiche en pré-analyse », « préanalyse ce mail », « crée le dossier ») : l'écran crée le dossier dans Klocka, y dépose la fiche et montre la pré-analyse se remplir. Seulement quand la personne le demande. `fiches` : une entrée par fiche de bien, avec le nom court du dossier (« Krys - Nantes » : l'enseigne ou l'activité, puis la ville) ; jamais le bail, un PV ou un diagnostic. Sans pièce jointe, le texte du mail sert de fiche : donne `nom` seul.",
    input_schema: { type: 'object', properties: {
      fiches: { type: 'array', items: { type: 'object', properties: { fichier: { type: 'string', description: 'le nom de la pièce jointe' }, nom: { type: 'string', description: 'le nom court du dossier' } }, required: ['fichier', 'nom'] } },
      nom: { type: 'string', description: 'sans pièce jointe : le nom court du dossier' },
      quand_meme: { type: 'boolean', description: "vrai seulement si la personne demande de le créer alors qu'on vient de lui dire qu'un dossier existe" },
    } },
  },
  {
    name: 'travailler_sur_dossier',
    description: "Fait un travail sur un dossier Klocka, sous les yeux de la personne. tache « manque » : ce qui manque (« qu'est-ce qui manque ? », « on a tout ? »), l'écran parcourt la Data Room puis les tableaux de l'analyse ; « projet » : crée le projet (la page que voit le client) ; « bancaire » : prépare la présentation bancaire depuis le projet, avec le client s'il est nommé. Il faut le dossier : trouve-le d'abord. Une relance à écrire ensuite se fait avec poser_brouillon.",
    input_schema: { type: 'object', properties: {
      tache: { type: 'string', enum: ['manque', 'projet', 'bancaire'] }, deal_id: DEAL,
      projet_id: { type: 'string', description: 'bancaire : le projet, si le bien n\'a pas de dossier' },
      client: { type: 'string', description: 'bancaire : le nom du client qui emprunte, tel que dit' }, banque: { type: 'string', description: 'bancaire : la banque, si elle est dite' },
    }, required: ['tache'] },
  },
  {
    name: 'comparer_a_l_offre',
    description: "Compare un compromis (ou une promesse, une contre-offre) reçu dans le mail ouvert à l'offre faite dans Klocka (« vérifie le compromis », « ça correspond à notre offre ? »). En deux temps : d'abord avec deal_id seul, il rend l'offre ; lis ensuite la pièce (lire_piece_jointe), puis rappelle-le avec `points`, un par sujet comparé : prix, acquéreur, vendeur, bien et surface, locataire, bail, dépôt de garantie, apport, durée et taux du prêt, conditions suspensives, dates, frais, honoraires. Seulement ce que tu as lu, avec sa page. L'écran montre alors chaque point sur l'offre.",
    input_schema: { type: 'object', properties: {
      deal_id: DEAL, piece: { type: 'string', description: 'le nom de la pièce lue' }, loi_id: { type: 'string', description: "l'offre à comparer, quand le dossier en a plusieurs : celle du même acquéreur que la pièce" },
      points: { type: 'array', items: { type: 'object', properties: {
        sujet: { type: 'string', description: 'court : « Prix », « Condition de prêt »' },
        champ: { type: 'string', enum: ['acquereur_nom', 'acquereur_societe', 'vendeur_societe', 'adresse_bien', 'surface_m2', 'locataire', 'fin_bail', 'prix', 'apport', 'duree_ans', 'taux', 'fin_exclusivite', 'validite'], description: "le champ de l'offre, s'il y en a un" },
        offre: { type: 'string', description: "ce que dit l'offre, « rien » si elle n'en parle pas" }, compromis: { type: 'string', description: 'ce que dit la pièce, « rien » si elle n\'en parle pas' },
        page: { type: 'string' }, pareil: { type: 'boolean' },
      }, required: ['sujet', 'offre', 'compromis', 'pareil'] } },
      verifier: { type: 'boolean', description: "vrai pour seulement montrer l'apport, le taux, la durée et le prix de l'offre, sans pièce à comparer (« vérifie la LOI », « montre-moi l'apport et le taux ») : l'écran les montre sur l'offre, le brouillon de la case est comparé" },
    }, required: ['deal_id'] },
  },
  {
    name: 'regarder_annonce',
    description: "Une annonce de bien ouverte dans le navigateur (lue avec lire_page ou donnée dans la consigne) : « on l'a déjà ? » et « ça intéresse quel client ? ». L'écran cherche le bien dans les dossiers, puis regarde les clients du CRM (budget, lieu de recherche), et revient sur l'annonce avec la réponse. Donne ce que l'annonce dit, rien de deviné.",
    input_schema: { type: 'object', properties: {
      question: { type: 'string', enum: ['deja', 'clients', 'les_deux'], description: 'les_deux par défaut' },
      bien: { type: 'object', properties: { titre: { type: 'string' }, adresse: { type: 'string', description: 'numéro et rue, si dits' }, code_postal: { type: 'string' }, ville: { type: 'string' }, prix: { type: 'number', description: 'prix de vente en euros' }, loyer_annuel: { type: 'number', description: 'loyer annuel HT HC en euros (un loyer mensuel multiplié par 12)' }, surface_m2: { type: 'number' }, locataire: { type: 'string' } } },
    }, required: ['bien'] },
  },
  {
    name: 'ajouter_agent',
    description: "Ajoute l'agent immobilier de la page ouverte (une annonce, un site d'agence, un mail). ou « crm » : dans Twenty CRM (« ajoute cet agent au CRM ») ; « appels » : dans la liste « À appeler » de la Prospection (« mets-le dans la liste d'appels », « à appeler ») ; « les_deux ». L'écran montre l'ajout. Seulement les coordonnées lues sur la page, jamais devinées ; s'il y a plusieurs agents et que la personne n'en désigne pas un, demande lequel.",
    input_schema: { type: 'object', properties: {
      ou: { type: 'string', enum: ['crm', 'appels', 'les_deux'] }, prenom: { type: 'string' }, nom: { type: 'string', description: 'nom de famille' }, agence: { type: 'string' }, telephone: { type: 'string' }, email: { type: 'string' }, ville: { type: 'string', description: "la ville de l'agence" }, site: { type: 'string' },
      remarque: { type: 'string', description: 'en une ligne : le bien vu, « annonce de murs loués à Nantes, 450 000 € »' },
    }, required: ['ou'] },
  },
];
const NOMS = new Set(OUTILS_ECRAN.map((o) => o.name));
export const estOutilEcran = (nom) => NOMS.has(nom);
export const LIBELLES_ECRAN = {
  rentrer_preanalyse: () => 'Je prends la fiche du mail',
  travailler_sur_dossier: (i) => ({ manque: 'Je regarde ce que le dossier contient', projet: 'Je prépare le projet', bancaire: 'Je prépare le dossier bancaire' }[i?.tache] || 'Je regarde le dossier'),
  comparer_a_l_offre: (i) => (i?.points?.length ? "Je compare à l'offre" : "Je relis l'offre"),
  regarder_annonce: () => 'Je cherche ce bien et les clients',
  ajouter_agent: (i) => (i?.ou === 'appels' ? "Je l'ajoute à la liste d'appels" : "Je prépare sa fiche dans le CRM"),
  prioriser_agent: () => 'Je le mets en tête de la liste',
};

const dealDe = (id) => { const d = id ? Records.findBy('Deal', 'deal_id', propre(id, 80)) : null; return d && !d.archived ? d : null; };
const parti = (user, plan, prive = null) => ({ ok: true, mission: creerMission(user, plan, prive), tache: plan.tache, a_dire: VU });

// --- La pré-analyse depuis un mail ------------------------------------------------------------------------------------------
const MAX_FICHES = 10; // 11 déc. 2026, Jules : « jusqu'à 10 avec l'extension »

/**
 * La fiche du mail ouvert dans Gmail : ses pièces lues par l'accès de la boîte, celles qui ont l'air d'une fiche (ou celles
 * qu'on nomme), le mail, et le dossier qui l'a déjà. Commun à la pré-analyse à l'écran et à la carte de Gmail
 * (server/extension-fiche-mail.js). Rend { ok: false, error }, { deja }, ou { adresse, mail, garde, fiches, texte }.
 */
export async function fichesDuMail(input, user, contexte, { gmail = null } = {}) {
  const G = gmail || await import('./gmail-inbox.js');
  const { piecesDuFil, trouverPiece } = await import('./extension-pieces.js');
  const F = await import('./deal/fiches-auto.js');
  const r = await piecesDuFil(contexte, user, { gmail });
  if (!r.ok) return r;
  const demandees = (Array.isArray(input.fiches) ? input.fiches : []).map((f) => ({ piece: trouverPiece(r.pieces, f?.fichier), nom: propre(f?.nom, 90) })).filter((f) => f.piece);
  if (input.fiches?.length && !demandees.length) return { ok: false, error: 'Aucune de ces pièces dans ce fil.', pieces: r.pieces.map((p) => p.nom) };
  // Sans choix dit : les pièces qui ont l'air d'une fiche, une fois chacune.
  const choisies = demandees.length ? demandees : r.pieces.filter((p, i, t) => F.estUneFiche(p.nom) && t.findIndex((x) => x.nom === p.nom) === i).map((piece) => ({ piece, nom: '' }));
  const messageId = choisies[0]?.piece.message_id || contexte.messages_ids?.at(-1) || null;
  let mail = null;
  try { mail = messageId ? await G.lireMessage(r.adresse, messageId) : (contexte.fil_id ? (await G.lireFil(r.adresse, contexte.fil_id)).at(-1) : null); } catch (e) { return { ok: false, error: `Gmail n'a pas rendu le mail : ${e?.message || e}` }; }
  if (!mail) return { ok: false, error: 'Je ne retrouve pas ce mail dans Gmail : ouvre-le de nouveau, puis redemande.' };
  const garde = Records.list('MailRecu').find((m) => m.gmail_message_id === mail.gmail_message_id && m.compte === mail.compte) || null;
  // La même fiche déjà en dossier : le mail lui-même, sa conversation, ou la même pièce reçue il y a peu.
  if (!input.quand_meme) {
    const c = F.contexteDesConversations();
    const vu = { ...mail, id: garde?.id || null };
    const deja = dealDe(garde?.deal_id) || dealDe(F.dossierDeLaConversation(vu, c)) || dealDe(F.doublonDe(vu, { mails: c.mails, deals: c.deals }));
    if (deja) return { deja, mail, garde };
  }
  const fiches = [];
  for (const { piece, nom } of choisies) {
    if (!/\.zip$/i.test(piece.nom)) { fiches.push({ nom, fichier: piece.nom, mime: piece.mime, piece }); continue; }
    try {
      const { fichesDuZip } = await import('./deal/zip-fiches.js');
      for (const f of await fichesDuZip(await G.telechargerPieceJointe(r.adresse, piece.message_id, piece.piece_id))) fiches.push({ nom: '', fichier: f.nom, mime: f.mime, buffer: f.buffer });
    } catch (e) { return { ok: false, error: `« ${piece.nom} » ne s'ouvre pas : ${e?.message || e}` }; }
  }
  if (fiches.length > MAX_FICHES) return { ok: false, error: `Il y a ${fiches.length} fiches dans ce mail, et j'en rentre ${MAX_FICHES} au plus à l'écran : dis-moi lesquelles, ou transfère le mail à sourcing@ avec « préanalyse ».`, fiches: fiches.map((f) => f.fichier) };
  const texte = fiches.length ? null : [mail.objet ? `Objet : ${mail.objet}` : null, mail.texte || contexte.fil].filter(Boolean).join('\n\n').slice(0, 20000);
  if (!fiches.length && (texte || '').length < 80) return { ok: false, error: "Ce mail n'a ni fiche jointe ni texte à analyser." };
  return { ok: true, adresse: r.adresse, mail, garde, fiches, texte };
}
export const nommeFiche = (f) => f.nom || propre(String(f.fichier || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' '), 90);

async function rentrerPreanalyse(input, user, contexte, { gmail = null } = {}) {
  if (contexte?.canal !== 'mail' || !contexte?.fil) return { ok: false, error: 'Ouvre le mail qui porte la fiche dans Gmail, puis redemande.' };
  const t = await fichesDuMail(input, user, contexte, { gmail });
  if (t.deja) return parti(user, { tache: 'montrer', deal_id: t.deja.deal_id, titre: titreDe(t.deja), texte: `Cette fiche a déjà son dossier : « ${titreDe(t.deja)} ». Je te l'ai ouvert, je n'ai rien créé.`, suites: ["Crée-le quand même"], memoire: `La fiche du mail ouvert est déjà dans le dossier ${t.deja.deal_id}. « Crée-le quand même » : rentrer_preanalyse avec quand_meme.` });
  if (!t.ok) return t;
  // Plusieurs fiches (11 déc. 2026, Jules : « juste envoie ces fiches en préanalyse et ça le fait ») : en fond, quatre à la fois,
  // un dossier chacune ; l'écran ne les joue plus l'une après l'autre, une minute chacune.
  if (t.fiches.length >= 2) {
    const M = await import('./extension-fiche-mail.js');
    const r = await M.rentrerLesFiches(user, t, contexte, { gmail });
    if (!r.ok) return r;
    M.preanalyser(user, r.dossiers.map((d) => d.deal_id));
    const dire = `Les ${r.dossiers.length} fiches partent en pré-analyse : chaque dossier arrive dans Dossiers d'ici une à deux minutes.\n${r.dossiers.map((d) => `- ${d.titre}`).join('\n')}`;
    return { ok: true, dire, lancees: r.dossiers.length, dossiers: r.dossiers, note: 'Les fiches partent en pré-analyse, en fond. Dis-le en une ligne, sans rien ajouter.' };
  }
  const { mail, garde, fiches, texte } = t;
  const nomme = nommeFiche;
  const prenom = propre(user?.full_name, 60).split(' ')[0];
  return parti(user, {
    tache: 'preanalyse', responsable: prenom, quand_meme: !!input.quand_meme,
    fiches: fiches.length ? fiches.map((f, i) => ({ i, nom: nomme(f), fichier: f.fichier })) : [{ i: 0, nom: propre(input.nom, 90) || propre(mail.objet, 90) || 'Nouveau dossier', texte }],
  }, { adresse: t.adresse, mail, mail_id: garde?.id || null, fiches });
}

/** Une fiche du mail, donnée à la page qui la dépose dans le dossier. */
export async function ficheDeLaMission(prive, i, { gmail = null } = {}) {
  const f = prive?.fiches?.[i];
  if (!f) return null;
  const G = gmail || await import('./gmail-inbox.js');
  const buffer = f.buffer || await G.telechargerPieceJointe(prive.adresse, f.piece.message_id, f.piece.piece_id);
  return { nom: f.fichier, mime: f.mime || 'application/octet-stream', buffer };
}

/**
 * Le dossier créé à l'écran, relié au mail d'où vient la fiche : l'agent, l'origine (pour les Statistiques, qui ne comptent
 * ainsi la fiche qu'une fois), puis, la pré-analyse finie, le mail marqué comme traité.
 */
export async function lierDossier(prive, { i = 0, deal_id, fini = false }, user) {
  const deal = dealDe(deal_id);
  if (!prive?.mail || !deal) return { ok: false, error: 'Dossier introuvable.' };
  const { referentielTri } = await import('./deal/tri-mails.js');
  const ref = referentielTri();
  const interne = (e) => { const x = String(e || '').toLowerCase(); return ref.internes.has(x) || ref.domaines.has(x.split('@')[1] || ''); };
  const { expediteurDOrigine } = await import('./deal/fiches-stats.js');
  const m = prive.mail;
  const agent = interne(m.de_email) ? expediteurDOrigine(m.texte, interne)?.email || null : m.de_email || null;
  let garde = prive.mail_id ? Records.get('MailRecu', prive.mail_id) : null;
  if (!garde) { garde = Records.create('MailRecu', { ...m, retenu_parce_que: "fiche rentrée depuis l'extension", interne: interne(m.de_email) }); prive.mail_id = garde.id; }
  const piece = prive.fiches?.[i]?.fichier || null;
  let nom = null; let memes = [];
  Records.update('Deal', deal.id, {
    ...(deal.contact_agent_email || !agent ? {} : { contact_agent_email: agent }),
    source_mail: { mail_recu_id: garde.id, de: m.de, objet: m.objet, date: m.date, ...(piece ? { piece } : {}), par_extension: String(user?.email || '').toLowerCase() },
  });
  if (fini && deal.lots?.length) {
    const ids = [...new Set([...(garde.deal_ids || []), garde.deal_id, deal.deal_id].filter(Boolean))];
    // Nommé d'après le fichier, faute de mieux : la fiche lue, le dossier prend son vrai nom (« Krys - Nantes »).
    const lot = deal.lots[0];
    if (prive.fiches?.length && !prive.fiches[i]?.nom) {
      const { titreDuLot } = await import('./deal/titre-dossier.js');
      nom = titreDuLot(lot?.lot, lot?.enrichissement) || null;
      if (nom) Records.update('Deal', deal.id, { nom });
    }
    const { bienDuDossier, chercherDoublons } = await import('./haka/doublons.js');
    memes = chercherDoublons(bienDuDossier(deal), Records.list('Deal').filter((d) => d.deal_id !== deal.deal_id && d.statut !== 'abandonne')).filter((d) => d.niveau !== 'proche').map((d) => d.titre).slice(0, 3);
    Records.update('MailRecu', garde.id, { deal_id: garde.deal_id || deal.deal_id, ...(ids.length > 1 ? { deal_ids: ids } : {}) });
    const { ajouterSuivi } = await import('./deal/lifecycle.js');
    ajouterSuivi(Records.get('Deal', deal.id), { type: 'mail_recu', detail: `Fiche rentrée depuis le mail « ${propre(m.objet, 100)} »${m.de_email ? ` de ${m.de_email}` : ''}` }, user);
  }
  return { ok: true, nom, memes };
}

// --- Un dossier : ce qui manque, le projet, le dossier bancaire ---------------------------------------------------------------
async function travaillerSurDossier(input, user, contexte, { clients = null } = {}) {
  const biens = contexte?.dossier?.biens?.filter((b) => b.deal_id) || [];
  const deal = dealDe(input.deal_id) || (!input.deal_id && !input.projet_id && biens.length === 1 ? dealDe(biens[0].deal_id) : null);
  if (input.tache !== 'bancaire' && !deal) return { ok: false, error: 'De quel dossier parles-tu ? Trouve-le avec trouver_bien, ou demande-le.' };
  if (input.tache === 'manque') {
    const { ceQuiManque, phrase } = await import('./deal/ce-qui-manque.js');
    const b = ceQuiManque(deal.deal_id, { piecesMail: contexte?.canal === 'mail' ? contexte.pieces || [] : [] });
    const texte = phrase(titreDe(deal), b);
    return parti(user, { tache: 'manque', deal_id: deal.deal_id, titre: titreDe(deal), bilan: b, texte, retour: contexte?.canal === 'mail', suites: b.manquantes.length ? ['Écris la relance'] : [], memoire: `Ce qui manque au dossier ${deal.deal_id} (« ${titreDe(deal)} »${deal.contact_agent_email ? `, agent ${deal.contact_agent_email}` : ''}). « Écris la relance » : un mail à l'agent pour demander ces pièces, avec poser_brouillon.` });
  }
  if (input.tache === 'projet') return parti(user, { tache: 'projet', deal_id: deal.deal_id, titre: titreDe(deal), projet_id: deal.projet_id && Records.get('Project', deal.projet_id) ? deal.projet_id : null, memoire: `Projet du dossier ${deal.deal_id}.` });
  if (input.tache !== 'bancaire') return { ok: false, error: 'Tâche inconnue.' };
  const projet = Records.get('Project', propre(input.projet_id, 80) || deal?.projet_id || '');
  if (!projet) return { ok: false, error: deal ? `« ${titreDe(deal)} » n'a pas encore de projet : le dossier bancaire part de lui. Propose de faire le projet d'abord.` : 'Quel projet ? Trouve-le avec trouver_bien, ou demande-le.' };
  const deja = Records.list('PresentationBancaire').filter((p) => p.projet_id === projet.id).sort((a, b) => String(b.maj_le || '').localeCompare(String(a.maj_le || '')))[0] || null;
  let client = null;
  if (propre(input.client)) {
    const r = await trouverClient(propre(input.client, 80), user, { clients });
    if (!r.ok) return r;
    client = r.client;
  }
  return parti(user, { tache: 'bancaire', projet_id: projet.id, titre: projet.titre || projet.adresse_complete || 'le projet', presentation_id: deja?.id || null, client: client?.nom || null, champs: champsBancaires(client, propre(input.banque, 80)), memoire: `Présentation bancaire du projet ${projet.id}${client ? `, client ${client.nom}` : ''}.` });
}

/** Le client nommé, dans Clients puis Prospects ; plusieurs du même nom : on demande. */
async function trouverClient(nom, user, { clients = null } = {}) {
  let liste = clients;
  if (!liste) {
    try {
      const E = await import('./crm/ecran.js');
      const qui = { email: user?.email, admin: user?.role === 'admin', mandataire: false };
      const lire = async (t) => (await E.page(qui, t, { q: nom, limite: 10, favoris: false })).fiches || [];
      liste = await lire('clients');
      if (!liste.length) liste = await lire('prospects');
    } catch (e) { return { ok: false, error: `Je n'ai pas pu lire le CRM : ${e?.message || e}` }; }
  }
  const mots = plat(nom).split(' ').filter(Boolean);
  const bons = liste.filter((c) => mots.every((m) => plat(c.name).includes(m)));
  if (!bons.length) return { ok: false, error: `Je ne trouve pas « ${nom} » dans les Clients ni les Prospects du CRM : demande le nom exact, ou fais le dossier sans client.` };
  if (bons.length > 1) return { ok: false, error: `Plusieurs personnes : ${bons.slice(0, 5).map((c) => c.name).join(', ')}. Demande laquelle.` };
  const c = bons[0];
  return { ok: true, client: { nom: c.name, fonction: propre(c.fonction, 80), revenu: Number(c.revenu) || null, fonds: Number(c.fondPropre ?? c.fondsPropre) || null, email: c.eMail?.primaryEmail || c.email?.primaryEmail || null, telephone: telephoneDe(c.telephone || c.numero) } };
}
const plat = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const telephoneDe = (t) => { const n = [t?.primaryPhoneCallingCode, t?.primaryPhoneNumber].filter(Boolean).join(' ').trim(); return n ? n.replace(/^\+33\s*0?/, '0').replace(/\s/g, '').replace(/^(0\d)(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5') : null; };
const euros = (n) => `${Math.round(Number(n)).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} €`;

/** Pure : ce que le CRM sait du client, à sa place dans la présentation. Ce qu'il ne sait pas reste entre crochets. */
export function champsBancaires(client, banque = '') {
  const l = [];
  const mettre = (diapo, chemin, valeur, dire) => { if (valeur) l.push({ diapo, chemin, valeur: String(valeur), dire }); };
  mettre('couverture', 'heros.porteur', client?.nom, 'Le porteur du projet, en couverture');
  mettre('couverture', 'heros.banque', banque, 'La banque');
  mettre('porteur', 'heros.titre', client?.nom, 'Son nom');
  mettre('porteur', 'situation.0.valeur', client?.fonction, 'Son métier');
  mettre('porteur', 'revenus.0.valeur', client?.revenu ? euros(client.revenu) : null, 'Ses revenus');
  if (client?.fonds) { mettre('porteur', 'revenus.1.label', 'Fonds propres', 'Ses fonds propres'); mettre('porteur', 'revenus.1.valeur', euros(client.fonds), 'Ses fonds propres'); }
  mettre('merci', 'porteur', client?.nom, 'Le contact, à la fin');
  mettre('merci', 'telephone', client?.telephone, 'Son téléphone');
  mettre('merci', 'email', client?.email, 'Son mail');
  return l;
}

// --- Le compromis face à l'offre ----------------------------------------------------------------------------------------------
async function comparer(input, user, contexte) {
  if (input.verifier) return verifierOffre(input, user, contexte);
  const deal = dealDe(input.deal_id);
  if (!deal) return { ok: false, error: 'Dossier introuvable : trouver_bien pour son identifiant.' };
  const O = await import('./offres.js');
  const siennes = O.listerLettres().filter((x) => x.deal_id === deal.deal_id);
  const l = siennes.find((x) => x.id === input.loi_id) || siennes[0];
  if (!l) return { ok: false, error: `Il n'y a pas d'offre sur « ${titreDe(deal)} » dans Klocka : il n'y a rien à quoi comparer.` };
  const points = (Array.isArray(input.points) ? input.points : []).map((p) => ({ sujet: propre(p?.sujet, 60), champ: p?.champ || null, offre: propre(p?.offre, 200) || 'rien', compromis: propre(p?.compromis, 200) || 'rien', page: propre(p?.page, 12), pareil: p?.pareil === true })).filter((p) => p.sujet).slice(0, 20);
  if (!points.length) {
    const d = await O.lireLettre(l.id);
    return { ok: true, loi_id: l.id, offre: d.lettre.champs, ...(siennes.length > 1 ? { autres_offres: siennes.filter((x) => x.id !== l.id).slice(0, 6).map((x) => ({ loi_id: x.id, acquereur: x.acquereur, prix: x.prix })) } : {}), texte_de_l_offre: d.blocs.map((b) => b.texte).filter((t) => typeof t === 'string').join('\n').replace(/\*\*/g, '').slice(0, 9000), suite: "Lis maintenant la pièce avec lire_piece_jointe, puis rappelle comparer_a_l_offre avec `points`." };
  }
  return parti(user, { tache: 'comparaison', deal_id: deal.deal_id, loi_id: l.id, titre: titreDe(deal), points, retour: contexte?.canal === 'mail', texte: phraseComparaison(points, propre(input.piece, 100)), memoire: `Comparaison à l'offre ${l.id} du dossier ${deal.deal_id}.`, suites: points.some((p) => !p.pareil) ? ['Écris nos observations'] : [] });
}

// --- La LOI vérifiée avant de répondre au notaire (15 déc. 2026, Jules) ----------------------------------------------------------
// « Vérifiez bien dans la LOI le taux du crédit et l'apport » : l'écran montre l'apport, le taux, la durée et le prix sur l'offre, et
// le brouillon posé dans la case est relu (par le code, sans IA) pour dire s'il dit la même chose.
async function verifierOffre(input, user, contexte) {
  const deal = dealDe(input.deal_id);
  if (!deal) return { ok: false, dire: 'Je ne retrouve plus ce dossier dans Klocka.' };
  const O = await import('./offres.js');
  const siennes = O.listerLettres().filter((x) => x.deal_id === deal.deal_id);
  const l = siennes.find((x) => x.id === input.loi_id) || siennes[0];
  if (!l) return { ok: false, dire: `Il n'y a pas d'offre sur « ${titreDe(deal)} » dans Klocka : je n'ai pas de LOI à vous montrer.` };
  const champs = (await O.lireLettre(l.id)).lettre?.champs || {};
  const points = pointsDeLOffre(champs, contexte?.brouillon || '');
  return parti(user, { tache: 'comparaison', deal_id: deal.deal_id, loi_id: l.id, titre: titreDe(deal), points, retour: contexte?.canal === 'mail', texte: phraseVerification(points), memoire: `LOI ${l.id} du dossier ${deal.deal_id} montrée (apport, taux).`, suites: [] });
}

/** Pure : un nombre écrit à la française (« 50 000 », « 4,5 », « 50.000 »), ou null. */
export function nombreLu(t) {
  let x = String(t ?? '').replace(/[\s\u00a0\u202f]/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, '');
  x = x.replace(',', '.');
  const n = Number(x);
  return x && Number.isFinite(n) ? n : null;
}
/** Pure : ce que le brouillon dit de l'apport et du taux (null : pas écrit, ou encore entre accolades). */
export function financementDuBrouillon(texte) {
  const t = String(texte || '');
  const apport = /apport[^:\n]*:\s*([\d][\d\s\u00a0\u202f.,]*)\s*€/i.exec(t)?.[1];
  const taux = /taux[^:\n]*:\s*([\d][\d.,]*)\s*%/i.exec(t)?.[1];
  return { apport: nombreLu(apport), taux: nombreLu(taux) };
}
/** Pure : les points montrés sur l'offre, l'apport et le taux d'abord, comparés au brouillon quand il les dit. */
export function pointsDeLOffre(champs = {}, brouillon = '') {
  const b = financementDuBrouillon(brouillon);
  const ecrit = !!String(brouillon || '').trim();
  const point = (sujet, champ, valeur, lu, lisible) => {
    if (valeur == null || valeur === '') return { sujet, champ, offre: 'rien', dit: "rien dans l'offre", pareil: false, compare: false };
    const compare = lu != null;
    const pareil = compare ? Math.abs((nombreLu(valeur) ?? NaN) - lu) < 0.005 : true;
    return { sujet, champ, offre: lisible(valeur), mail: compare ? lisible(lu) : null, dit: lisible(valeur), pareil, compare, a_remplir: ecrit && !compare };
  };
  return [
    point('Apport', 'apport', champs.apport, b.apport, euros),
    point('Taux', 'taux', champs.taux, b.taux, (v) => `${String(v).replace('.', ',')} %`),
    champs.duree_ans ? { sujet: 'Durée', champ: 'duree_ans', offre: `${champs.duree_ans} ans`, dit: `${champs.duree_ans} ans`, pareil: true, compare: false } : null,
    champs.prix ? { sujet: 'Prix', champ: 'prix', offre: euros(champs.prix), dit: euros(champs.prix), pareil: true, compare: false } : null,
  ].filter(Boolean);
}
/** Pure : la réponse dans le chat de l'extension. */
export function phraseVerification(points) {
  const l = ["Dans notre offre (LOI) :", ...points.map((p) => `- ${p.sujet} : ${p.offre === 'rien' ? "rien d'écrit" : p.offre}`)];
  const ecarts = points.filter((p) => p.compare && !p.pareil);
  const bons = points.filter((p) => p.compare && p.pareil);
  const vides = points.filter((p) => p.a_remplir);
  if (ecarts.length) l.push('', 'Différent dans votre mail :', ...ecarts.map((p) => `- ${p.sujet} : votre mail dit ${p.mail}, l'offre ${p.offre}`));
  if (bons.length && !ecarts.length) l.push('', `Votre mail dit ${bons.length > 1 ? 'les mêmes' : 'le même'} : ${bons.map((p) => p.sujet.toLowerCase()).join(' et ')}.`);
  if (vides.length) l.push('', `À remplir dans votre mail : ${vides.map((p) => p.sujet.toLowerCase()).join(' et ')}.`);
  l.push('', "N'oubliez pas le mandat de recherche en pièce jointe.");
  return l.join('\n');
}

/** Pure : les écarts d'abord, puis ce qui est conforme. */
export function phraseComparaison(points, piece = '') {
  const ecarts = points.filter((p) => !p.pareil); const bons = points.filter((p) => p.pareil);
  const page = (p) => (p.page ? ` (p. ${String(p.page).replace(/^p(age)?\.?\s*/i, '')})` : '');
  const l = [ecarts.length ? `${ecarts.length} différence${ecarts.length > 1 ? 's' : ''} avec notre offre${piece ? ` dans « ${piece} »` : ''} :` : `${piece ? `« ${piece} »` : 'La pièce'} correspond à notre offre sur les ${points.length} points lus.`];
  const dit = (qui, v) => (/^rien$/i.test(v) ? `${qui} n'en parle pas` : `${qui} dit ${v}`);
  for (const p of ecarts) l.push(`- ${p.sujet} : ${dit("l'offre", p.offre)}, ${dit('la pièce', p.compromis)}${page(p)}`);
  if (ecarts.length && bons.length) l.push('', `Conforme : ${bons.map((p) => p.sujet.toLowerCase()).join(', ')}.`);
  l.push('', 'À relire avant de signer : je compare ce que j\'ai lu, ça ne remplace pas le notaire.');
  return l.join('\n');
}

// --- Une annonce, et son agent --------------------------------------------------------------------------------------------------
async function regarderAnnonce(input, user, contexte, { clients = null } = {}) {
  const A = await import('./annonce-bien.js');
  const bien = A.bienDeLAnnonce({ ...(input.bien || {}), lien: contexte?.page_web?.url });
  if (!bien.ville && !bien.code_postal && !bien.prix) return { ok: false, error: "L'annonce ne donne ni ville ni prix : je n'ai rien à chercher. Dis-le, et demande-les.", dire: "Cette annonce ne donne ni ville ni prix : je n'ai rien à chercher. Dis-les-moi, et je regarde." };
  const q = ['deja', 'clients'].includes(input.question) ? input.question : 'les_deux';
  const deja = q !== 'clients' ? A.dejaChezNous(bien) : null;
  let trouves = null; let erreurClients = null;
  if (q !== 'deja') { try { trouves = A.clientsInteresses(bien, clients || await A.lireClients()); } catch (e) { erreurClients = e?.message || String(e); } }
  return parti(user, { tache: 'annonce', bien, question: q, deja, clients: trouves, texte: A.phrase({ deja, clients: trouves, erreurClients }), retour: true, memoire: `Annonce « ${bien.titre || bien.ville} », ${bien.lien || ''}. Dossiers : ${(deja?.dossiers || []).map((d) => d.deal_id).join(', ') || 'aucun'}.` });
}

export const LISTE_A_APPELER = 'À appeler';

/** La liste « À appeler » de la Prospection (Jules : « on va avoir une liste comme une ville ») ; créée au premier agent. */
export function listeAAppeler(user) {
  return Records.list('ListeAgences').find((l) => l.source === 'extension' && !l.archivee)
    || Records.create('ListeAgences', { ville: LISTE_A_APPELER, type: 'agences', source: 'extension', etat: 'fini', lancee_par: user?.email || null, lancee_le: new Date().toISOString(), fini_le: new Date().toISOString(), journal: [] });
}

async function ajouterAgent(input, user, contexte, { lignes = null } = {}) {
  const R = await import('./prospection/regles.js');
  const email = R.normEmail(input.email || '') || null;
  const telephone = R.normTel(input.telephone) ? R.telAffiche(input.telephone) : null;
  const a = { prenom: propre(input.prenom, 60), nom: propre(input.nom, 80), agence: propre(input.agence, 120), telephone, email, ville: propre(input.ville, 80), remarque: propre(input.remarque, 240), lien: contexte?.page_web?.url && /^https?:/i.test(contexte.page_web.url) ? contexte.page_web.url.slice(0, 600) : null };
  const complet = [a.prenom, a.nom].filter(Boolean).join(' ');
  if (!complet && !a.agence) return { ok: false, error: "Je ne vois ni le nom de l'agent ni celui de l'agence : demande-les.", dire: "Je ne vois ni agent ni agence sur cette page. Dis-moi qui c'est, et je l'ajoute." };
  const ou = ['crm', 'appels', 'les_deux'].includes(input.ou) ? input.ou : 'crm';
  // L'agence déjà en base (9 déc. 2026, Jules : « l'agence y est » ; « il le rentre bien en base ») : son numéro suffit pour l'appeler.
  const enBase = agenceEnBase({ ...a, complet }, R);
  // Sans numéro ni mail sur la page (9 déc. 2026, Jules : « qu'il propose de faire une recherche tout seul ») : on le propose.
  if (!telephone && !email && !input.cherche) {
    RECHERCHES.set(cleDe(user), { input: { ...input, ou }, lien: a.lien, le: Date.now() });
    const base = enBase ? ` L'agence est déjà chez nous : ${enBase.agence.nom}, liste ${enBase.liste.ville}${enBase.agence.telephone ? `, au ${enBase.agence.telephone}` : ''}.` : '';
    return { ok: false, suites: ['Cherche son numéro'], error: `La page n'affiche ni son numéro ni son mail.${base} Ne demande rien d'autre : dis-le en une phrase, et dis que je peux le chercher sur le web (« Cherche son numéro »).`, dire: `La page n'affiche ni le numéro ni le mail de ${complet || a.agence}.${base} Je cherche son numéro sur le web ?` };
  }
  const telAgence = enBase?.agence.telephone && R.normTel(enBase.agence.telephone) ? R.telAffiche(enBase.agence.telephone) : null;
  if (ou !== 'appels' && !telephone && !email) return { ok: false, error: "Ni téléphone ni mail sur la page : souvent le numéro se montre d'un clic sur l'annonce. Demande à la personne de l'afficher, puis de redemander.", dire: "Je ne vois ni téléphone ni mail. Le numéro se montre souvent d'un clic sur l'annonce : affiche-le, puis redemande." };
  if (ou !== 'crm' && !telephone && !telAgence) return { ok: false, error: "Il faut un numéro pour l'appeler, et la page n'en montre pas : demande à la personne de l'afficher (souvent d'un clic sur l'annonce), puis de redemander.", dire: "Il me faut un numéro pour la liste d'appels, et la page n'en montre pas. Il s'affiche souvent d'un clic sur l'annonce : montre-le, puis redemande." };
  // Tout ce qu'on sait de l'agent revient avec la réponse : « aussi dans le CRM » ne relit pas la page.
  const plan = { tache: 'agent', ou, agent: { ...a, complet: complet || a.agence }, retour: !!a.lien || contexte?.canal === 'mail', memoire: `agent ajouté (${ou}) : ${JSON.stringify(a)}. « Aussi dans… » : ajouter_agent avec ces mêmes coordonnées.` };
  if (ou !== 'appels') {
    let existant = null;
    try {
      const l = lignes || await (await import('./prospection/monday-agents.js')).lignes();
      const t = R.normTel(telephone);
      existant = l.find((x) => (email && (x.emails || []).map((e) => R.normEmail(e)).includes(email)) || (t && R.normTel(x.telephone) === t)) || null;
    } catch (e) { return { ok: false, error: `Je n'ai pas pu lire les agents du CRM : ${e?.message || e}` }; }
    if (existant) plan.existant = { id: existant.id, nom: [existant.prenom, existant.nom].filter((x, i, t) => x && !(i === 0 && String(t[1] || '').includes(x))).join(' '), entreprise: existant.entreprise || null, spoc: existant.spoc || null };
  }
  if (ou !== 'crm') {
    // Déjà dans une liste d'une ville (9 déc. 2026, Jules : « est-ce qu'on a cette agence en base ? si non, rajoute-la ») : on la
    // montre là où elle est, sans doublon dans « À appeler ».
    if (enBase) {
      const { agence: ailleurs, liste: l } = enBase;
      // La personne entre dans l'agence, si elle n'y est pas : elle est en base, avec son numéro s'il est connu.
      const siens = ailleurs.agents || [];
      const ajoute = !!complet && !siens.some((x) => plat(x.nom) === plat(complet) || (telephone && R.normTel(x.telephone) === R.normTel(telephone)));
      if (ajoute) Records.update('AgenceProspect', ailleurs.id, { agents: [...siens, { nom: complet, telephone, email, source: 'Extension' }] });
      const MA = await import('./prospection/mode-appel.js');
      const st = MA.annoter([ailleurs])[0]?.statut || {};
      Object.assign(plan, { liste_id: l.id, agence_id: ailleurs.id, agence_nom: ailleurs.nom, ajoute_a_l_agence: ajoute, ...prioriser(ailleurs, plan), deja_ailleurs: { ville: l.ville, appelee: !!(st.appelee || ['contact', 'relance', 'morte'].includes(st.etat)), quand: st.quand ? String(st.quand).slice(0, 10) : null } });
      return parti(user, plan);
    }
    const liste = listeAAppeler(user);
    const agence = a.agence || complet;
    const t = R.normTel(telephone);
    // Déjà dans la liste : le même numéro, ou la même agence dans la même ville (deux « Century 21 » ne se confondent pas).
    const deja = Records.filter('AgenceProspect', { liste_id: liste.id }).find((x) => [x.telephone, ...(x.agents || []).map((y) => y.telephone)].some((n) => R.normTel(n) === t) || (plat(x.nom) === plat(agence) && plat(x.ville) === plat(a.ville)));
    const fiche = deja || Records.create('AgenceProspect', { liste_id: liste.id, nom: agence, telephone: complet && a.agence ? null : telephone, email: complet && a.agence ? null : email, ville: a.ville || null, site: /^https?:/i.test(input.site || '') ? propre(input.site, 300) : null, agents: [], gerants: [], sources: ['Extension'], annonce: a.lien, note_ajout: a.remarque || null, ajoutee_par: user?.email || null, cree_le: new Date().toISOString() });
    const agents = fiche.agents || [];
    const connu = agents.some((x) => R.normTel(x.telephone) === t || (complet && plat(x.nom) === plat(complet)));
    // Demandé exprès : elle se montre même si l'agence a déjà été appelée ou passée, jusqu'au prochain appel.
    Records.update('AgenceProspect', fiche.id, { ...(complet && a.agence && !connu ? { agents: [...agents, { nom: complet, telephone, email, source: 'Extension' }] } : {}), hors_cible: false, passee: null, remise_en_prospection: { le: new Date().toISOString(), par: user?.email || null } });
    Object.assign(plan, { liste_id: liste.id, agence_id: fiche.id, agence_nom: fiche.nom, deja_liste: !!deja, ...prioriser(fiche, plan) });
  }
  return parti(user, plan);
}

/** Pure : la question qui suit un agent à appeler : le mettre en tête de sa liste. */
function prioriser(agence, plan) {
  return { suites: ['Oui, en priorité', 'Non'], memoire: `${plan.memoire} À prioriser : agence_id=${agence.id}.` };
}

/**
 * L'agence de la page déjà dans une liste d'une ville : le même numéro, ou le même nom dans la même ville. « TOIT Immobilier Didot »
 * et « Toit Immobilier », « Paris 14e » et « Paris » se rejoignent ; deux agences d'un même réseau dans deux villes, non.
 */
export function agenceEnBase(a, R, { listes = Records.list('ListeAgences'), agences = Records.list('AgenceProspect') } = {}) {
  const vivantes = new Map(listes.filter((l) => !l.essai && !l.archivee && l.source !== 'extension').map((l) => [l.id, l]));
  const tel = R.normTel(a.telephone);
  const sansMots = (t) => plat(t).replace(/\b(agence|immobilier|immobiliere|immo|sarl|sas|transactions?)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const nom = sansMots(a.agence);
  const ville = plat(a.ville).split(' ')[0];
  const memeNom = (x) => { const n = sansMots(x.nom); return nom.length >= 3 && n.length >= 3 && (n === nom || nom.startsWith(`${n} `) || n.startsWith(`${nom} `)); };
  const trouve = agences.find((x) => vivantes.has(x.liste_id) && !x.hors_cible && ([x.telephone, ...(x.agents || []).map((y) => y.telephone)].some((n) => tel && R.normTel(n) === tel)
    || (ville && memeNom(x) && plat(x.ville || vivantes.get(x.liste_id).ville).split(' ')[0] === ville)));
  return trouve ? { agence: trouve, liste: vivantes.get(trouve.liste_id) } : null;
}

// Les agents à chercher sur le web, un par personne, un quart d'heure (9 déc. 2026, Jules : « on voit qu'il fait une recherche »).
const RECHERCHES = new Map();
const cleDe = (user) => String(user?.email || '').toLowerCase();

/** Le mode Prospection (9 déc. 2026) : un agent de la page à chercher, sans rien ajouter ensuite ; la carte se complète seule. */
export function chercherPour(user, agent) {
  RECHERCHES.set(cleDe(user), { input: { ...agent, trouver: true }, lien: agent.lien || null, le: Date.now() });
  return preparerRecherche(user);
}

/** « Cherche son numéro » : la recherche à montrer, ou null s'il n'y a personne à chercher. */
export function preparerRecherche(user) {
  const r = RECHERCHES.get(cleDe(user));
  if (!r || Date.now() - r.le > 15 * 60000) return null;
  const i = r.input;
  const qui = [i.prenom, i.nom].filter(Boolean).join(' ') || i.agence;
  return { qui, q: [qui ? `"${qui}"` : null, i.agence && i.agence !== qui ? i.agence : null, i.ville, 'téléphone'].filter(Boolean).join(' ') };
}

/** La page de la recherche lue : ce qu'elle donne de la personne s'ajoute, et l'agent part comme demandé. */
export async function finirRecherche(user, page, { lire = null, lignes = null } = {}) {
  const r = RECHERCHES.get(cleDe(user));
  if (!r) return { ok: false, dire: "Je ne sais plus qui chercher : redemande-le depuis la page de l'annonce." };
  RECHERCHES.delete(cleDe(user));
  const { lireRecherche } = await import('./extension-direct.js');
  const trouve = page ? await lireRecherche(page, r.input, { lire }).catch(() => null) : null;
  if (r.input.trouver) return trouve ? { ok: true, trouve } : { ok: false, dire: "Je n'ai trouvé ni son numéro ni son mail sur le web." };
  const res = await ajouterAgent({ ...r.input, ...(trouve || {}), cherche: true }, user, { page_web: r.lien ? { url: r.lien } : null }, { lignes });
  if (!res.ok) return { ...res, dire: `Je n'ai trouvé ni son numéro ni son mail sur le web. ${res.dire || ''}`.trim() };
  return { ...res, trouve: !!(trouve?.telephone || trouve?.email) };
}

/** « Oui, en priorité » : l'agence passe en tête de la liste de la personne, jusqu'au premier appel. */
async function mettreEnPriorite({ agence_id: id }, user) {
  const a = Records.get('AgenceProspect', String(id || ''));
  if (!a) return { ok: false, dire: 'Je ne retrouve plus cette agence.' };
  const l = Records.get('ListeAgences', a.liste_id);
  const R = await import('./prospection/regles.js');
  const qui = (a.agents || []).filter((x) => x.source === 'Extension').at(-1) || null;
  Records.update('AgenceProspect', a.id, { prioritaire: { le: R.jourDe(new Date()), par: cleDe(user), nom: qui?.nom || null, telephone: qui?.telephone || null }, hors_cible: false, passee: null });
  return parti(user, { tache: 'agent', ou: 'appels', priorite: true, liste_id: a.liste_id, agence_id: a.id, agence_nom: a.nom, agent: { complet: qui?.nom || a.nom, agence: a.nom, telephone: qui?.telephone || a.telephone || null }, liste_nom: l?.ville || '', retour: false, memoire: `Agence ${a.id} en tête de la liste ${l?.ville || ''}.` });
}

/** Un outil de l'écran, exécuté pour l'assistant de l'extension. Les doublures servent aux tests. */
export async function executerEcran({ name, input = {} }, user, contexte = {}, doublures = {}) {
  if (name === 'rentrer_preanalyse') return rentrerPreanalyse(input, user, contexte, doublures);
  if (name === 'travailler_sur_dossier') return travaillerSurDossier(input, user, contexte, doublures);
  if (name === 'comparer_a_l_offre') return comparer(input, user, contexte);
  if (name === 'regarder_annonce') return regarderAnnonce(input, user, contexte, doublures);
  if (name === 'ajouter_agent') {
    const r = await ajouterAgent(input, user, contexte, doublures);
    // Ce que la personne peut répondre d'un clic (« Cherche son numéro ») : la route le donne à l'extension.
    if (r.suites && contexte) contexte.suites_proposees = r.suites;
    return r;
  }
  if (name === 'prioriser_agent') return mettreEnPriorite(input, user);
  return { ok: false, error: `Outil inconnu : ${name}` };
}
