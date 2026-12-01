// L'appel, et ce qu'AK propose après.
//
// La personne choisit un agent (il se verrouille à son nom), lance le micro,
// appelle. À la fin, l'enregistrement est transcrit (Gemini), puis AK lit la
// conversation avec la fiche de l'agent et nos critères : il rend un résumé,
// l'issue de l'appel, ce qu'il faut ajouter à la fiche, et une liste de
// propositions (le mail à envoyer, la prochaine relance, la relance du mail,
// le statut). La personne coche, corrige, valide. Sans enregistrement, elle
// raconte l'appel en une phrase (ou le dicte) et AK fait pareil.
//
// Rien ne part vers l'extérieur sans un clic : un mail proposé attend dans
// « À envoyer » tant qu'on ne l'a pas envoyé.

import { Records } from '../db.js';
import { NOTE_KLOCKA } from '../klocka-nom.js';
import * as R from './regles.js';
import { agentDe, majAgent, journal, liberer, agents as tousLesAgents } from './carnet.js';
import { reglages } from './reglages.js';
import { mailDeCriteres, mailRelance, mailDemandeFiche, mailSansReponse, smsSansReponse, prenomDeLAgent } from './mails.js';

const ENTITE = 'AppelAgent';

// ---------------------------------------------------------------------------
// L'enregistrement
// ---------------------------------------------------------------------------

/** Pure : un WAV découpé en morceaux de `secondes` au plus, chacun avec son en-tête. */
export function decouperWav(buffer, secondes = 240) {
  const b = Buffer.from(buffer);
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF') return [b];
  // Le bloc « data » : 44 octets dans un WAV simple, mais on le cherche.
  let p = 12;
  let debut = 44;
  let taille = b.length - 44;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4);
    const t = b.readUInt32LE(p + 4);
    if (id === 'data') { debut = p + 8; taille = Math.min(t, b.length - debut); break; }
    p += 8 + t;
  }
  const octetsParSeconde = b.readUInt32LE(28) || 16000;
  const bloc = b.readUInt16LE(32) || 2;
  const parMorceau = Math.max(bloc, Math.floor((octetsParSeconde * secondes) / bloc) * bloc);
  const morceaux = [];
  for (let o = 0; o < taille; o += parMorceau) {
    const data = b.subarray(debut + o, debut + Math.min(taille, o + parMorceau));
    const entete = Buffer.from(b.subarray(0, 44));
    entete.write('data', 36, 'ascii');
    entete.writeUInt32LE(36 + data.length, 4);
    entete.writeUInt32LE(data.length, 40);
    morceaux.push(Buffer.concat([entete, data]));
  }
  return morceaux.length ? morceaux : [b];
}

/** Transcrit l'appel, morceau par morceau (quatre minutes chacun). */
export async function transcrire(buffer) {
  const { transcrireAudio } = await import('../llm.js');
  const textes = [];
  for (const m of decouperWav(buffer)) textes.push(await transcrireAudio({ buffer: m, mimetype: 'audio/wav' }));
  return textes.filter(Boolean).join('\n').trim();
}

// ---------------------------------------------------------------------------
// La lecture de l'appel
// ---------------------------------------------------------------------------

// Sortie de la lecture, toujours la même (spec du mode appel, 7 oct. 2026) :
// chaque champ rempli porte la phrase exacte qui le justifie et un niveau de
// confiance ; la date est dite en mots, le code la calcule (dates-fr.js).
const CONFIANCE = { type: 'string', enum: ['haute', 'moyenne', 'basse'] };
const SCHEMA = {
  type: 'object',
  properties: {
    // Ce qui s'est passé, en une phrase libre (12 oct. 2026, analystes : « chaque appel est différent ») : c'est elle qu'on lit, la case n'est qu'en coulisse.
    ce_qui_s_est_passe: { type: 'string', description: "Une phrase courte et libre, au présent, qui dit ce qui s'est passé et la suite, sans case toute faite : « Le secrétariat transmet notre demande à la direction, rappeler jeudi », « Pas de commerce en ce moment, en rentre un dans un mois », « Veut un mail avant d'en parler ». Jamais « pas de bien » si on n'a pas parlé à quelqu'un qui le sait." },
    resume: { type: 'string', description: "Deux à trois phrases, ce qui part dans Twenty CRM : ce que l'agent a dit et les informations clés (biens qu'il a ou n'a pas, mandats à venir et leur échéance, ce que chacun a promis, avec la date si dite). Sujet « L'agent », au présent. Jamais qui a appelé qui, ni l'issue, ni le nom de l'agence. Exemple : « L'agent a un bien vide actuellement et prévoit de prendre un mandat sur un commerce bien placé d'ici 2 à 3 semaines. Jules a promis de lui envoyer une présentation de notre activité. »" },
    pourquoi_relance: { type: 'string', description: "Une ou deux phrases qui expliquent la suite et sa date, avec le contexte de l'appel (« Il n'avait pas de bien, mais il rentrera un commerce en mandat dans deux à trois semaines : on le rappelle à ce moment-là. ») ; vide si rien n'a été dit sur la suite" },
    issue: { type: 'string', enum: Object.keys(R.ISSUES) },
    issue_entendue: { type: 'string', enum: ['pas_de_reponse', 'pas_de_murs', 'a_des_murs', 'pas_interesse', 'autre'], description: "ce que la conversation dit, indépendamment de l'issue tapée" },
    interlocuteur: {
      type: 'object',
      properties: {
        nom: { type: 'string', description: "le nom de la personne qui a répondu, tel qu'il a été dit ; vide s'il n'a pas été dit" },
        civilite: { type: 'string', description: 'Madame ou Monsieur, seulement si dit ou évident ; vide sinon' },
        fonction: { type: 'string', description: 'sa fonction si dite (gérant, négociateur commerce…), vide sinon' },
      },
    },
    telephone_direct: { type: 'string', description: "un numéro direct donné pendant l'appel, tel que dit ; vide sinon" },
    email_donne: { type: 'string', description: "une adresse mail donnée pendant l'appel, vide sinon" },
    date_en_mots: { type: 'string', description: "la date de rappel ou l'échéance dite, en toutes lettres et telle quelle (« jeudi prochain », « dans un mois », « après le 15 ») ; jamais calculée ; vide sinon" },
    prochaine_etape: { type: 'string', description: "ce qui a été convenu pour la suite (« il envoie la fiche demain »), vide sinon" },
    secteurs: { type: 'array', items: { type: 'string' }, description: 'villes ou quartiers où il travaille' },
    mandats: { type: 'array', items: { type: 'string' }, description: 'mandats à venir, avec leur échéance si dite' },
    biens: { type: 'array', items: { type: 'string' }, description: 'biens évoqués : adresse, type, surface, prix, loyer, seulement ce qui a été dit' },
    demandes: { type: 'array', items: { type: 'string' }, description: 'ce qu\'il nous demande' },
    demande_documents: { type: 'string', enum: ['fiche_commerciale', 'documents', ''], description: "ce que l'analyste a demandé pour le bien : fiche_commerciale si seulement la fiche commerciale (le cas habituel d'un premier échange sur un bien), documents si les pièces du dossier (bail, RCP, PV d'AG, quittances, diagnostics) ; vide si aucun bien" },
    mandat_a_venir: {
      type: 'object',
      properties: {
        quoi: { type: 'string', description: "le mandat ou le bien que l'agent pense rentrer bientôt, tel que dit (« un mandat d'ici quelques semaines ») ; vide sinon" },
        echeance_en_mots: { type: 'string', description: "son échéance en toutes lettres, telle que dite (« dans deux semaines »), jamais calculée ; vide si non dite" },
      },
    },
    bien_type: { type: 'string', description: "le type du bien évoqué, en deux ou trois mots, tel qu'on l'écrirait dans un mail (« les murs d'une boulangerie », « un local commercial loué ») ; vide si aucun bien précis" },
    bien_ville: { type: 'string', description: "la ville du bien évoqué (« Antibes ») ; vide si non dite" },
    contexte: { type: 'string', description: "une seule phrase pour le mail de demande de documents, qui rappelle le bien évoqué (« Comme évoqué, le local de la rue de France nous intéresse. ») ; vide si aucun bien précis n'a été cité" },
    nouveau_contact: {
      type: 'object',
      properties: { nom: { type: 'string' }, telephone: { type: 'string' }, email: { type: 'string' } },
      description: "un autre interlocuteur à appeler, donné pendant l'appel (« appelez Sophie au 06… ») ; vide sinon",
    },
    autre_contact: { type: 'string', description: "un autre interlocuteur de l'agence cité (nom, numéro), vide sinon" },
    // D'où vient chaque information : la phrase entendue. Sans phrase, le champ reste vide.
    citations: {
      type: 'object',
      properties: {
        interlocuteur: { type: 'string', description: "la phrase exacte où son nom ou sa fonction a été dit, vide sinon" },
        telephone: { type: 'string', description: 'la phrase exacte où le numéro direct a été donné, vide sinon' },
        email: { type: 'string', description: "la phrase exacte où l'adresse mail a été donnée, vide sinon" },
        date: { type: 'string', description: 'la phrase exacte où la date ou l\'échéance a été dite (« rappelez-moi après le 15 »), vide sinon' },
        biens: { type: 'string', description: 'la phrase exacte où un local ou des murs ont été évoqués, vide sinon' },
        prochaine_etape: { type: 'string', description: 'la phrase exacte où la suite a été convenue, vide sinon' },
        nouveau_contact: { type: 'string', description: "la phrase exacte où l'autre contact a été donné, vide sinon" },
        mandat: { type: 'string', description: "la phrase exacte où le mandat à venir a été évoqué, vide sinon" },
        autre_contact: { type: 'string', description: "la phrase exacte où l'autre interlocuteur a été cité, vide sinon" },
      },
    },
    // Le canal demandé (16 oct. 2026, Jules : « elle veut un SMS, et ça propose un mail »).
    canal_prefere: { type: 'string', enum: ['sms', 'mail', ''], description: "sms si l'interlocuteur demande qu'on lui écrive par SMS (texto) plutôt que par mail ; mail s'il demande un mail ; vide sinon" },
    // Le clip d'objection (16 oct. 2026, Jules) : l'objection que l'appel n'a pas levée part à l'équipe, avec 15 s d'audio.
    objection: {
      type: 'object',
      description: "l'objection principale de l'interlocuteur (refus, doute, frein) que l'appelant n'a pas su lever pendant l'appel ; phrase vide s'il n'y en a pas, ou si elle a été levée",
      properties: {
        phrase: { type: 'string', description: "la phrase de l'interlocuteur, mot pour mot telle qu'écrite dans la transcription, vide sinon" },
        sujet: { type: 'string', description: "l'objection en quelques mots (« ne travaille pas avec des investisseurs »), vide sinon" },
        resolue: { type: 'boolean', description: "true si l'appelant a levé l'objection pendant l'appel" },
      },
    },
    confiance: {
      type: 'object',
      description: "pour chaque champ rempli : haute si dit clairement, moyenne si mal entendu ou épelé, basse si déduit",
      properties: { interlocuteur: CONFIANCE, telephone: CONFIANCE, email: CONFIANCE, date: CONFIANCE, biens: CONFIANCE, prochaine_etape: CONFIANCE },
    },
  },
  required: ['resume', 'issue'],
};

const lignesJournal = (a) => (a.journal || []).slice(0, 6).map((j) => `${String(j.le).slice(0, 10)} ${j.type} : ${j.texte}`).join('\n') || 'aucun échange';

/**
 * Pure : l'objection non levée qu'AK a relevée, seulement si sa phrase se lit bien dans la transcription
 * (une phrase inventée ne donnerait pas de clip juste).
 */
export function objectionDe(lu, transcription) {
  const o = lu?.objection;
  const phrase = String(o?.phrase || '').trim();
  if (!phrase || o?.resolue || !transcription) return null;
  const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const mots = norm(phrase).split(' ').filter((m) => m.length > 2);
  const texte = ` ${norm(transcription)} `;
  const lus = mots.filter((m) => texte.includes(` ${m} `)).length;
  if (!mots.length || lus / mots.length < 0.6) return null;
  return { phrase: phrase.slice(0, 400), sujet: String(o.sujet || '').trim().slice(0, 140) || null };
}

/** Lit l'appel (transcription ou récit) et rend ce qu'AK en retient. */
export async function lire(a, texte, { par, maintenant, issueTapee = null, entrant = false, final = false }) {
  const { invokeLLM, llmEnabled } = await import('../llm.js');
  if (!llmEnabled) return { resume: texte.slice(0, 300), issue: 'autre' };
  const r = reglages();
  const u = Records.filter('User', { email: par })[0];
  // Deuxième version (19 oct. 2026) : la compétence publiée et ce qu'on sait déjà de l'agent, derrière APPELS_V2.
  const V2 = await import('./appels-v2.js');
  const v2 = V2.appelsV2Actif();
  const competence = v2 ? await V2.competencePubliee() : null;
  const contexte = v2 ? V2.contexteDeLaBase(a, tousLesAgents()) : null;
  const effort = v2 && final ? V2.effortFinal() : 'low';
  const lu = await invokeLLM({
    prompt: `Tu es l'alternant de Klocka (investissement en murs commerciaux). ${NOTE_KLOCKA} ${entrant ? `Un agent immobilier vient de rappeler ${u?.full_name || par}` : `${u?.full_name || par} vient d'appeler un agent immobilier`}. Lis l'appel et dis ce qu'il en ressort, en français, sans rien inventer.

L'issue, une seule :
- pas_de_reponse : personne n'a décroché ;
- repondeur : on est tombé sur la messagerie et un message a été laissé ;
- pas_de_murs : la personne qui sait nous a dit qu'il n'a pas de bien pour nous en ce moment (même s'il en aura peut-être un plus tard) ;
- a_rappeler : on n'a pas pu parler à la bonne personne, ou la demande est transmise (secrétariat, standard, collègue absent, « je transmets à mon responsable ») : on rappelle ;
- interesse : il est partant pour travailler avec nous, sans bien précis aujourd'hui ;
- a_des_murs : il a un bien qui peut nous intéresser ;
- veut_mail : il veut d'abord un mail avant d'aller plus loin ;
- pas_interesse : il ne veut pas travailler avec nous ;
- invalide : mauvais numéro, la personne n'est plus là ;
- residentiel : la personne (ou son agence) ne fait que du résidentiel, jamais de murs commerciaux ni de locaux : aucun deal possible avec elle ;
- rappelle_bientot : l'interlocuteur ne peut pas parler et rappelle (ou demande qu'on le rappelle) dans les minutes qui viennent (« je vous rappelle dans dix minutes ») : l'échange n'a pas encore eu lieu ;
- autre.

Règles : n'écris un champ que s'il a été dit, avec la phrase exacte dans « citations ». Un nom mal entendu reste tel qu'entendu, avec une confiance moyenne. Une date se recopie en mots (« jeudi prochain »), jamais en chiffres calculés. Aucun mail à écrire : les modèles sont fixes.

Nos critères (n'en invente aucun : cite seulement ceux-ci ; s'il n'y en a pas, dis seulement que nous achetons des murs commerciaux loués) :
${r.criteres || '(pas encore écrits)'}

L'agent : ${a.nom}${a.agence ? `, ${a.agence}` : ''}${a.ville ? `, ${a.ville}` : ''}. Secteurs connus : ${(a.secteurs || []).join(', ') || 'aucun'}. Ses annonces Equimmox : ${a.annonces || 0}.
Ce qu'on sait déjà :
${lignesJournal(a)}
${v2 ? `\n${V2.blocDuPrompt({ competence, contexte })}\n` : ''}
Aujourd'hui : ${R.jourDe(maintenant)}, ${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(maintenant)} (heure de Paris)${issueTapee ? `. L'analyste a tapé l'issue « ${R.ISSUES[issueTapee] || issueTapee} » : elle ne change pas, remplis seulement les détails, et dis dans issue_entendue ce que la conversation dit vraiment` : ''}.

L'appel :
${texte}`,
    response_json_schema: v2 ? { ...SCHEMA, properties: { ...SCHEMA.properties, ...V2.SCHEMA_V2 } } : SCHEMA,
    // Réflexion réduite (8 oct. 2026) : l'analyste attend devant « Je lis l'appel ».
    // Mesuré sur trois appels types : les mêmes champs, l'issue et les dates
    // identiques, en 2,6 à 6,9 s au lieu de 7,6 à 14,3 s. Haiku n'allait pas plus vite.
    effort,
  });
  // Ce qui a servi à lire, gardé sur l'appel (et dans le journal des corrections).
  return v2 ? { ...lu, lecture_v2: { competence_version: competence?.version ?? null, effort, contexte: true } } : lu;
}


/**
 * Pure : les propositions après l'appel, à partir de ce qu'AK a lu et des
 * règles. Chaque proposition est cochée d'avance ; la personne décoche.
 */
export function propositions(a, lu, { maintenant = new Date(), criteres = '', objet_criteres, autres_de_l_agence = [] } = {}) {
  const issue = lu.issue && R.ISSUES[lu.issue] ? lu.issue : 'autre';
  const suite = R.suiteDeLIssue(issue, { tentatives: a.tentatives || 0, maintenant, date_dite: lu.date_dite || null, statut: a.statut || null });
  // La date que le modèle a conseillée, déjà vérifiée par le code (appels-v2.js) : elle remplace la date par défaut.
  if (lu.relance_conseillee_le && suite.prochaine && !lu.date_dite) {
    suite.prochaine = { ...suite.prochaine, le: lu.relance_conseillee_le, date_conseillee: true, date_par_defaut_etait: suite.prochaine.le };
    suite.date_par_defaut = false;
  }
  const out = [];
  const a_email = R.normEmail(lu.email_donne) || a.emails?.[0] || null;
  out.push({ id: 'statut', type: 'statut', titre: `Noter l'appel : ${R.ISSUES[issue].toLowerCase()}${suite.statut !== a.statut ? `, statut « ${R.STATUTS[suite.statut]} »` : ''}`, issue, statut: suite.statut, tentatives: suite.tentatives });
  for (const genre of suite.mails) {
    let mail;
    if (lu.mail_objet && lu.mail_corps && genre !== 'sans_reponse') {
      const prenom = prenomDeLAgent(a.nom);
      mail = { objet: lu.mail_objet, corps: `${/^bonjour/i.test(lu.mail_corps.trim()) ? '' : `Bonjour${prenom ? ` ${prenom}` : ''},\n\n`}${lu.mail_corps.trim()}\n\nBien à vous,\n{signature}` };
    } else if (genre === 'presentation') mail = mailDeCriteres(a, { criteres, objet: objet_criteres });
    else if (genre === 'demande_fiche') mail = mailDemandeFiche(a, lu.biens || []);
    else mail = mailSansReponse(a);
    out.push({ id: 'mail', type: 'mail', titre: `Lui envoyer « ${mail.objet} »${a_email ? '' : ' (il manque son adresse)'}`, a: a_email, ...mail, genre, avec_relance: !!suite.relance_mail_jours });
    if (suite.relance_mail_jours) out.push({ id: 'relance_mail', type: 'relance_mail', titre: `Préparer la relance de ce mail, ${suite.relance_mail_jours} jours après l'envoi (tu la valideras)`, jours: suite.relance_mail_jours, apercu: mailRelance({ objet: mail.objet, sous_genre: genre }, a, maintenant) });
  }
  if (suite.sms && a.telephones?.length) out.push({ id: 'sms', type: 'sms', titre: `Préparer un SMS pour ${a.telephones[0]}`, a: a.telephones[0], corps: smsSansReponse(a) });
  if (suite.prochaine) {
    // Une date tirée de l'appel porte sa phrase ; une date par défaut est surlignée.
    const cite = lu.date_dite && lu.citations?.date ? lu.citations.date : null;
    // « Pourquoi cette date » : la phrase exacte d'abord (la date, le mandat, ou la suite convenue), puis le contexte.
    const phrase = cite || lu.citations?.mandat || lu.citations?.prochaine_etape || null;
    out.push({ id: 'relance', type: 'relance', titre: `Le rappeler le ${R.dateCourte(suite.prochaine.le)} : ${suite.prochaine.quoi}`, prochaine: suite.prochaine, ...(cite ? { source: cite } : {}), phrase, pourquoi: lu.pourquoi_relance || null, ...(suite.date_par_defaut ? { incertain: 'date par défaut : rien n\'a été dit' } : {}) });
  }
  const infos = {
    secteurs: (lu.secteurs || []).filter((s) => !(a.secteurs || []).map(R.norm).includes(R.norm(s))),
    notes: [...(lu.mandats || []).map((m) => `mandat à venir : ${m}`), ...(lu.biens || []).map((b) => `bien : ${b}`), ...(lu.demandes || []).map((d) => `demande : ${d}`)],
    email: R.normEmail(lu.email_donne) && !(a.emails || []).includes(R.normEmail(lu.email_donne)) ? R.normEmail(lu.email_donne) : null,
  };
  if (infos.secteurs.length || infos.notes.length || infos.email) {
    out.push({ id: 'fiche', type: 'fiche', titre: `Ajouter à sa fiche : ${[infos.secteurs.length ? `secteurs ${infos.secteurs.join(', ')}` : null, infos.email ? `mail ${infos.email}` : null, ...infos.notes].filter(Boolean).join(' ; ')}`, infos, ...(infos.email && lu.citations?.email ? { source: lu.citations.email } : {}), ...(infos.email && !lu.citations?.email ? { incertain: "l'adresse mail n'a pas de phrase qui la porte" } : {}) });
  }
  if (suite.autre_contact) {
    if (lu.autre_contact) out.push({ id: 'autre_contact', type: 'note', titre: `Autre contact cité : ${lu.autre_contact}`, texte: `autre contact cité : ${lu.autre_contact}`, ...(lu.citations?.autre_contact ? { source: lu.citations.autre_contact } : {}) });
    for (const x of autres_de_l_agence.slice(0, 2)) out.push({ id: `autre_${x.id}`, type: 'autre_agent', titre: `Appeler plutôt ${x.nom}, même agence (${x.telephones?.[0] || x.emails?.[0] || ''})`, agent_id: x.id });
  }
  // Le « parce que » de chaque proposition (APPELS_V2) : la raison du modèle quand il en a donné une.
  if (lu.parce_que) {
    const PAR_TYPE = { statut: lu.parce_que.issue, mail: lu.parce_que.mail, relance: lu.relance_conseillee_parce_que || lu.parce_que.relance, fiche: lu.parce_que.fiche };
    for (const p of out) if (PAR_TYPE[p.type]) p.parce_que = String(PAR_TYPE[p.type]).trim().slice(0, 300);
    for (const p of out) if (p.type === 'relance' && lu.relance_conseillee_le) p.conseillee = true;
  }
  return { issue, propositions: out };
}

/** Pure : le message d'AK après l'appel. */
export function messageDAK(a, lu, props) {
  const lignes = props.filter((p) => p.type !== 'statut').map((p, i) => `${i + 1}. ${p.titre}`);
  return [
    `Appel avec ${a.nom}${a.agence && a.agence !== a.nom ? ` (${a.agence})` : ''} : ${lu.resume || R.ISSUES[lu.issue] || 'noté'}`,
    lignes.length ? 'Voici ce que je te propose :' : null,
    ...lignes,
    lignes.length ? 'Réponds-moi « 1 2 3 », « tout », « tout sauf 2 » ou « rien ». Un mail, je te le montre en entier avant qu\'il parte.' : null,
  ].filter(Boolean).join('\n');
}

/**
 * Le message de l'alternant, écrit par le modèle : il raconte ce qu'il a
 * retenu de l'appel et ce qu'il ferait, comme un collègue assis à côté, en
 * numérotant ses propositions dans l'ordre donné. À défaut de modèle, le
 * message calculé (messageDAK).
 */
async function messageVivant(a, lu, props, par) {
  const numerotees = props.filter((p) => p.type !== 'statut');
  const secours = messageDAK(a, lu, props);
  if (!numerotees.length) return secours;
  const { invokeLLM, llmEnabled } = await import('../llm.js');
  if (!llmEnabled) return secours;
  const u = Records.filter('User', { email: par })[0];
  const prenom = (u?.full_name || '').split(' ')[0] || '';
  try {
    const r = await invokeLLM({
      prompt: `${NOTE_KLOCKA}
Tu es l'alternant de Klocka, assis à côté de ${prenom || "l'analyste"} pendant ses appels aux agents immobiliers. C'est lui qui vient d'appeler ${a.nom}${a.agence && a.agence !== a.nom ? ` (${a.agence})` : ''} ; toi, tu as écouté et pris des notes. Écris-lui en privé sur Google Chat, comme un collègue qui parle : tutoiement, naturel, sans jargon ni formule, quatre à sept lignes. Ne dis pas « je viens de raccrocher » : c'est lui qui a appelé. Adresse-toi à lui directement (« ton appel avec Sophie »), jamais à la troisième personne.

D'abord en une ou deux phrases ce que tu as retenu (ce qu'il a, ce qu'il cherche, ce qu'il promet, les dates). Puis ce que tu ferais, en reprenant EXACTEMENT ces actions, dans cet ordre, numérotées 1., 2., 3. (une par ligne, reformulées à ta façon mais sans en changer le sens, sans en ajouter, sans en retirer) :
${numerotees.map((p, i) => `${i + 1}. ${p.titre}`).join('\n')}

Termine par une question courte qui l'invite à te répondre (par exemple « je fais tout ? » ou « tu veux que je change quelque chose au mail ? »). Pas de markdown, pas d'astérisques, pas d'emoji.

Ce que tu as retenu de l'appel : ${lu.resume || ''}
${lu.mandats?.length ? `Mandats à venir : ${lu.mandats.join(' ; ')}\n` : ''}${lu.biens?.length ? `Biens cités : ${lu.biens.join(' ; ')}\n` : ''}`,
      response_json_schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
      effort: 'low',
    });
    const m = String(r?.message || '').trim();
    // Le message doit porter les numéros : sinon la réponse « 1 3 » ne voudrait rien dire.
    return numerotees.every((_, i) => new RegExp(`(^|\\n)\\s*${i + 1}[.)]`).test(m)) ? m : secours;
  } catch {
    return secours;
  }
}

/** Pure : le message sans le modèle, quand personne n'a décroché. */
export function messagePasDeReponse(a, props) {
  const relance = props.find((p) => p.type === 'relance')?.prochaine;
  const numerotees = props.filter((p) => p.type !== 'statut');
  if (numerotees.some((p) => p.type === 'mail')) {
    return [`Troisième appel sans réponse chez ${a.nom}. Je te propose :`, ...numerotees.map((p, i) => `${i + 1}. ${p.titre}`), 'Je fais tout ?'].join('\n');
  }
  return `Pas de réponse chez ${a.nom}. Je te le remets ${relance ? `le ${R.dateCourte(relance.le)}, ${relance.moment ? `plutôt ${relance.moment}` : ''}`.trim() : 'plus tard'}. Ça te va ? (dis-moi « 1 » et je le note, ou une autre date)`;
}

/** Pure : l'issue lue par AK, ramenée à celles du mode appel ; ce qui ne rentre dans aucune reste « autre ». */
export function issueDuModeAppel(issue) {
  // Plus de repli sur « Pas de bien » (12 oct. 2026) : un secrétariat qui transmet n'est pas un agent sans bien.
  if (['pas_de_reponse', 'repondeur', 'pas_de_murs', 'a_des_murs', 'pas_interesse', 'a_rappeler', 'interesse', 'veut_mail', 'residentiel', 'rappelle_bientot'].includes(issue)) return issue;
  if (issue === 'invalide') return 'pas_de_reponse';
  return 'autre';
}

// ---------------------------------------------------------------------------
// La lecture en avance (9 oct. 2026) : pendant l'appel, la transcription en
// direct est lue par AK toutes les trente secondes environ. Au raccrochage, si
// ce qui s'est dit depuis n'est qu'une courte fin sans rien qui compte (ni
// chiffre, ni adresse, ni date, ni bien : « merci, bonne journée »), la
// dernière lecture sert telle quelle et l'écran d'actions s'ouvre tout de
// suite. Sinon AK relit l'appel entier, comme avant.
// ---------------------------------------------------------------------------
const AVANCE = new Map(); // `${par}|${agent}|${entrant}` → { texte, lu, le, enCours }
const DUREE_AVANCE_MS = 15 * 60 * 1000;
const cleAvance = (par, agentId, entrant) => `${String(par || '').toLowerCase()}|${agentId}|${entrant ? 1 : 0}`;
const RISQUE_FIN = /\d|@|arobase|mail|courriel|adresse|num[ée]ro|t[ée]l[ée]phone|portable|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|semaine|mois|demain|janvier|f[ée]vrier|mars|avril|mai\b|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|rappel|mandat|\b(?:un|le|ce|des|les|mon|son|votre|leur|d'autres?)\s+biens?\b|local|murs|commerce|prix|loyer|fiche|document|coll[eè]gue|contact|s'appelle|appelez|pas int[ée]ress|non merci/i;

/** Pure : un texte lu en deux parts, l'appel et le bloc des notes (ou du résumé) de l'analyste. */
export function partsDuTexte(texte) {
  const t = String(texte || '');
  const k = t.search(/\n\n(Notes de l'analyste|Résumé de l'appel par l'analyste)/);
  return k < 0 ? { appel: t.trim(), notes: '' } : { appel: t.slice(0, k).trim(), notes: t.slice(k).trim() };
}

/** Pure : la lecture faite sur `avant` vaut-elle pour `apres` ? Mêmes notes, et seulement une courte fin sans rien qui compte. */
export function finSansEnjeu(avant, apres) {
  const a = partsDuTexte(avant);
  const b = partsDuTexte(apres);
  if (a.notes !== b.notes || !a.appel || !b.appel.startsWith(a.appel)) return false;
  const fin = b.appel.slice(a.appel.length).trim();
  return fin.length <= 220 && !RISQUE_FIN.test(fin);
}

const texteDeLecture = (transcription, recit, par) => [transcription ? `Transcription :\n${transcription}` : null, recit ? `Ce qu'en dit ${par} :\n${recit}` : null].filter(Boolean).join('\n\n');

/** Pendant l'appel : lit la transcription du moment et garde la lecture. Une seule à la fois par appel ; ne lève jamais. */
export async function lireEnAvance({ agent_id, transcription_texte, par, entrant = false, maintenant = new Date() }) {
  const a = agentDe(agent_id);
  const transcription = String(transcription_texte || '').trim();
  if (!a || transcription.length < 80) return { ok: false, raison: 'trop court' };
  const cle = cleAvance(par, agent_id, entrant);
  const avant = AVANCE.get(cle);
  if (avant?.enCours) return { ok: true, en_cours: true };
  const texte = texteDeLecture(transcription, null, par);
  if (avant?.texte === texte) return { ok: true, deja: true };
  const debut = Date.now();
  const enCours = lire(a, texte, { par, maintenant, entrant }).then((lu) => {
    AVANCE.set(cle, { texte, lu, le: Date.now(), enCours: null });
    return lu;
  }).catch(() => { const x = AVANCE.get(cle); if (x?.enCours) AVANCE.set(cle, { ...x, enCours: null }); return null; });
  AVANCE.set(cle, { ...(avant || {}), enCours, texteEnCours: texte });
  await enCours;
  return { ok: true, ms: Date.now() - debut };
}

/** La lecture d'AK, reprise de l'avance quand la fin de l'appel n'y change rien. */
async function lireOuReprendre(a, texte, opts) {
  const cle = cleAvance(opts.par, a.id, opts.entrant);
  const x = AVANCE.get(cle);
  for (const [k, v] of AVANCE) if (Date.now() - (v.le || Date.now()) > DUREE_AVANCE_MS) AVANCE.delete(k);
  // Un effort final plus élevé que celui du direct (APPEL_EFFORT_FINAL, derrière APPELS_V2) : la lecture finale se refait.
  const refaire = (await import('./appels-v2.js')).appelsV2Actif() && (await import('./appels-v2.js')).effortFinal() !== 'low';
  if (!refaire && x?.enCours && x.texteEnCours && finSansEnjeu(x.texteEnCours, texte)) {
    const lu = await x.enCours;
    if (lu) { AVANCE.delete(cle); return { ...lu, lu_en_avance: true }; }
  }
  if (!refaire && x?.lu && x.texte && finSansEnjeu(x.texte, texte)) { AVANCE.delete(cle); return { ...x.lu, lu_en_avance: true }; }
  AVANCE.delete(cle);
  return lire(a, texte, { ...opts, final: true });
}

/**
 * L'appel terminé : transcription (ou récit), lecture par AK, propositions.
 * @param {{agent_id, audio?: Buffer, recit?: string, sans_reponse?: boolean, duree_s?: number, par: string}} x
 */
export async function analyserAppel({ agent_id, audio = null, recit = null, transcription_texte = null, sans_reponse = false, duree_s = null, par, maintenant = new Date(), issue: issueTapee = null, sur_un_bien = false, entrant = false }) {
  const a = agentDe(agent_id);
  if (!a) return { ok: false, error: 'Agent introuvable.' };
  // La transcription faite en direct pendant l'appel (mode appel, 7 oct. 2026) arrive déjà en texte.
  let transcription = String(transcription_texte || '').trim() || null;
  let transcriptionEchec = null;
  if (audio?.length) {
    try { transcription = [transcription, await transcrire(audio)].filter(Boolean).join('\n') || null; } catch (e) {
      // Le mode appel ne bloque jamais sur une transcription : l'écran
      // d'actions s'ouvre sur l'issue seule, avec un champ Note.
      if (!issueTapee) return { ok: false, error: `Transcription impossible : ${e?.message || e}. Raconte l'appel en une phrase à la place.` };
      transcriptionEchec = String(e?.message || e).slice(0, 200);
    }
  }
  const texte = texteDeLecture(transcription, recit, par);
  // Personne n'a décroché, ou l'enregistrement est vide : pas besoin du modèle.
  const vide = !texte.trim() || (transcription != null && transcription.length < 40 && !recit);
  let lu;
  if (issueTapee === 'auto') {
    // Le mode appel sans boutons (7 oct. 2026) : AK lit la conversation et en
    // déduit l'issue ; l'analyste la voit, et la change d'un geste si besoin.
    lu = vide ? { resume: 'Pas de réponse.', issue: 'pas_de_reponse' } : await lireOuReprendre(a, texte, { par, maintenant, entrant });
    lu.issue = issueDuModeAppel(lu.issue);
    // Rappeler un agent pour lui dire ce qu'on pense de son bien : sans nouveau bien, il est prévenu.
    if (sur_un_bien && lu.issue === 'pas_de_murs') lu.issue = 'agent_prevenu';
    // Un rappel entrant : l'agent a appelé, ce n'est jamais un « pas de réponse ».
    if (entrant && ['pas_de_reponse', 'repondeur'].includes(lu.issue)) lu.issue = 'pas_de_murs';
    lu.issue_deduite = true;
  } else if (issueTapee && R.ISSUES[issueTapee]) {
    // L'issue tapée par l'analyste fait foi (mode appel) : la lecture ne sert
    // qu'à remplir les détails autour, jamais à la contredire.
    lu = vide || ['pas_de_reponse', 'repondeur', 'agent_prevenu'].includes(issueTapee) ? { resume: `${R.ISSUES[issueTapee]}.`, issue: issueTapee } : { ...(await lire(a, texte, { par, maintenant, issueTapee, entrant, final: true })), issue: issueTapee };
  } else {
    lu = sans_reponse || vide ? { resume: 'pas de réponse.', issue: 'pas_de_reponse' } : await lire(a, texte, { par, maintenant, final: true });
  }
  // Ce qui a été compris : le code garde ce qui a une phrase, vérifie les
  // formats, calcule la date. La date d'AK n'est jamais prise telle quelle.
  const { comprisDe } = await import('./compris.js');
  const connus = [a.nom, ...(a.contacts || []).map((x) => x.nom)].filter(Boolean);
  const compris = comprisDe(lu, { issue: lu.issue, connus, maintenant });
  // L'échéance d'un mandat à venir fait sa propre relance : elle ne repousse pas celle de la fiche.
  lu.date_dite = compris.champs.mandat?.date && compris.champs.mandat.date === compris.date_dite && lu.issue === 'a_des_murs' ? null : compris.date_dite;
  // La date de relance conseillée par le modèle (APPELS_V2) : le code la vérifie avant de la reprendre.
  const V2 = await import('./appels-v2.js');
  if (lu.lecture_v2) {
    const rc = V2.relanceConseillee(lu.relance_conseillee, { issue: lu.issue, date_dite: lu.date_dite, maintenant });
    if (rc?.ok) { lu.relance_conseillee_le = rc.le; lu.relance_conseillee_parce_que = rc.parce_que; }
    else if (rc) lu.lecture_v2 = { ...lu.lecture_v2, relance_refusee: rc.refus };
  }
  const r = reglages();
  const autres = tousLesAgents().filter((x) => x.id !== a.id && a.agence && R.norm(x.agence) === R.norm(a.agence) && x.statut !== 'archive' && x.telephones?.length);
  const { issue, propositions: props } = propositions(a, lu, { maintenant, criteres: r.criteres, objet_criteres: r.objet_criteres, autres_de_l_agence: autres });
  // Le mode appel (issue tapée) n'a pas de message à lire : l'écran suffit, sans second appel au modèle.
  const message = issueTapee ? null : issue === 'pas_de_reponse' ? messagePasDeReponse(a, props) : await messageVivant(a, { ...lu, issue }, props, par);
  // Seul ce qui est extrait se garde (6 oct. 2026) : ni la transcription ni le
  // récit dicté ne sont enregistrés, l'interlocuteur n'ayant consenti qu'à une
  // prise de notes. Ils repartent une fois vers l'écran, pour relecture.
  const appel = Records.create(ENTITE, {
    agent_id: a.id, agent: a.nom, par, le: new Date(maintenant).toISOString(), duree_s,
    // La transcription complète se garde (19 oct. 2026, Jules : « au lieu d'un résumé de trois lignes que l'IA écrit parfois mal ») ; un récit tapé aussi.
    transcription: null, recit: null, transcription_gardee: String(transcription || recit || '').trim().slice(0, 200000) || null, resume: lu.resume || null, passe: String(lu.ce_qui_s_est_passe || '').trim().slice(0, 300) || null, issue, issue_deduite: !!lu.issue_deduite, date_dite: lu.date_dite || null,
    biens: lu.biens || [], autre_contact: lu.autre_contact || null, citations: lu.citations || null, pourquoi_relance: lu.pourquoi_relance || null,
    compris, transcription_echec: transcriptionEchec,
    objection: objectionDe(lu, transcription),
    canal_prefere: ['sms', 'mail'].includes(lu.canal_prefere) ? lu.canal_prefere : null,
    propositions: props, message, etat: 'a_valider',
    ...(lu.lecture_v2 ? { lecture_v2: lu.lecture_v2, parce_que: lu.parce_que || null } : {}),
  });
  // La suite se choisit dans la page, sous l'appel (5 oct. 2026) : plus
  // d'envoi dans le chat privé, qui faisait doublon.
  return { ok: true, appel: { ...appel, transcription, recit } };
}

/**
 * Ce que la personne a choisi : la fiche mise à jour, la relance posée, le
 * mail mis dans « À envoyer » (ou envoyé tout de suite si elle a cliqué
 * Envoyer), le verrou rendu.
 * @param {{appel_id, choix: string[], mail?: {a, objet, corps}, envoyer?: boolean, user}} x
 */
export async function validerAppel({ appel_id, choix = [], mail = null, sms = null, envoyer = false, user, maintenant = new Date() }) {
  const appel = Records.get(ENTITE, appel_id);
  if (!appel || appel.etat !== 'a_valider') return { ok: false, error: 'Appel introuvable ou déjà validé.' };
  const a = agentDe(appel.agent_id);
  if (!a) return { ok: false, error: 'Agent introuvable.' };
  const par = user?.email || appel.par;
  const pris = new Set(choix);
  const props = appel.propositions.filter((p) => pris.has(p.id));
  const iso = new Date(maintenant).toISOString();
  const champs = { resume_dernier_appel: appel.resume, dernier_essai_le: iso };
  const faits = [];
  const statut = props.find((p) => p.type === 'statut');
  if (statut) {
    champs.statut = statut.statut;
    champs.tentatives = statut.tentatives;
    if (!['pas_de_reponse', 'repondeur'].includes(statut.issue)) champs.dernier_contact_le = iso;
    // Le premier de l'équipe qui appelle un agent en devient le référent, même sans réponse (1er déc. 2026, Jules : « une
    // personne qui a appelé un agent garde sa relance ») ; un mauvais numéro ne donne l'agent à personne.
    if (!a.referent && statut.issue !== 'invalide') { champs.referent = par; faits.push('tu es son référent'); }
  }
  const relance = props.find((p) => p.type === 'relance');
  champs.prochaine = relance ? relance.prochaine : statut ? null : a.prochaine;
  if (relance) faits.push(`rappel le ${R.dateCourte(relance.prochaine.le)}`);
  const fiche = props.find((p) => p.type === 'fiche');
  if (fiche) {
    champs.secteurs = [...new Set([...(a.secteurs || []), ...fiche.infos.secteurs])];
    if (fiche.infos.email) champs.emails = [...new Set([...(a.emails || []), fiche.infos.email])];
    if (fiche.infos.notes.length) champs.remarques = [fiche.infos.notes.join(' ; '), a.remarques].filter(Boolean).join(' / ').slice(0, 2000);
    faits.push('fiche complétée');
  }
  majAgent(a.id, champs);
  journal(a.id, { type: 'appel', texte: `${R.ISSUES[appel.issue]}. ${appel.resume || ''}`, par, le: appel.le });
  for (const p of props.filter((x) => x.type === 'note')) journal(a.id, { type: 'note', texte: p.texte, par });
  for (const p of props.filter((x) => x.type === 'autre_agent')) {
    majAgent(p.agent_id, { prochaine: { quoi: `remplace ${a.nom} (mauvais numéro)`, le: R.jourDe(maintenant) } });
    faits.push('autre contact mis dans la liste');
  }

  const { mettreEnAttente, envoyerMails } = await import('./mails.js');
  const pm = props.find((p) => p.type === 'mail');
  let envoi = null;
  let mailId = null;
  let smsId = null;
  if (pm) {
    const m = { ...pm, ...(mail || {}) };
    const cree = mettreEnAttente({ genre: 'agent', sous_genre: pm.genre, agent_id: a.id, nom: a.nom, agence: a.agence, a: R.normEmail(m.a), objet: m.objet, corps: m.corps, avec_relance: pris.has('relance_mail') ? pm.avec_relance || true : false, appel_id });
    mailId = cree.id;
    if (envoyer && cree.a) {
      envoi = await envoyerMails([cree.id], user);
      faits.push(envoi.envoyes ? 'mail envoyé' : envoi.simules ? 'mail simulé (aucune boîte connectée)' : `mail non parti : ${envoi.resultats?.[0]?.error || 'erreur'}`);
    } else faits.push('mail prêt dans « À envoyer »');
  }
  const ps = props.find((p) => p.type === 'sms');
  if (ps) {
    smsId = mettreEnAttente({ genre: 'sms', agent_id: a.id, nom: a.nom, a: ps.a, objet: 'SMS', corps: sms?.corps || ps.corps, appel_id }).id;
    faits.push('SMS prêt dans « À envoyer »');
  }
  // Ce que l'équipe a changé à la proposition d'AK : une suggestion écartée,
  // un mail réécrit. Sans rien de tout ça, la carte est validée telle quelle
  // (la fiabilité d'AK se mesure là-dessus).
  const corrections = appel.propositions.filter((p) => !pris.has(p.id)).map((p) => ({ champ: LIBELLE_PROPOSITION[p.type] || 'Proposition', avant: p.titre, apres: 'écartée', le: iso, par }));
  if (pm && pris.has(pm.id) && mail) {
    if (mail.objet != null && String(mail.objet).trim() !== String(pm.objet || '').trim()) corrections.push({ champ: 'Objet du mail', avant: pm.objet || '', apres: mail.objet, le: iso, par });
    else if (mail.corps != null && String(mail.corps).trim() !== String(pm.corps || '').trim()) corrections.push({ champ: 'Mail', avant: 'proposé', apres: 'réécrit', le: iso, par });
  }
  Records.update(ENTITE, appel.id, { etat: 'valide', choix: [...pris], valide_le: iso, valide_par: par, corrections, modifie: corrections.length > 0 });
  // La fiche de l'agent suit l'appel (27 nov. 2026, Jules : « à chaque fois qu'on passe un appel, ça met la fiche à jour ») :
  // sa ligne d'historique tout de suite, la lecture de l'appel en fond ; jamais bloquant.
  import('../fiche-dossier/appels-fiche.js').then(({ apresAppel }) => apresAppel(appel.id, user)).catch(() => {});
  liberer(a.id);
  return { ok: true, faits, envoi, mail_id: mailId, sms_id: smsId, agent: agentDe(a.id) };
}

// Les appels du mode essai ne comptent nulle part : ni tableau de bord, ni fiabilité d'AK.
export const appels = () => Records.list(ENTITE).filter((x) => !x.essai);
export const appelAValider = (par) => Records.filter(ENTITE, { etat: 'a_valider', par }).filter((x) => !x.essai).sort((x, y) => String(y.le).localeCompare(String(x.le)));

/**
 * L'appel raconté en trente secondes, après avoir raccroché : le vocal est
 * transcrit, AK en tire l'issue et la suite, tout est noté d'un coup sur la
 * fiche (statut, prochaine action, secteurs, mail, remarques) puis dans
 * Monday, et la carte de confirmation dit ce qui a été rempli. Un mail ou un
 * SMS proposé attend dans « À envoyer » : rien ne part tout seul.
 */
export async function raconterAppel({ agent_id, audio, duree_s = null, par, maintenant = new Date() }) {
  const a = agentDe(agent_id);
  if (!a) return { ok: false, error: 'Agent introuvable.' };
  if (!audio?.length) return { ok: false, error: "Rien n'a été enregistré : réessayez en parlant près du micro." };
  let recit;
  try { recit = await transcrire(audio); } catch (e) { return { ok: false, error: `Transcription impossible : ${e?.message || e}. Écrivez le récit à la place.` }; }
  if (!recit || recit.trim().length < 8) return { ok: false, error: "Je n'ai rien entendu : réessayez en parlant près du micro." };
  const lu = await analyserAppel({ agent_id, recit, duree_s, par, maintenant });
  if (!lu.ok) return lu;
  const v = await validerAppel({ appel_id: lu.appel.id, choix: lu.appel.propositions.filter((p) => p.coche !== false).map((p) => p.id), envoyer: false, user: { email: par }, maintenant });
  if (!v.ok) return v;
  return { ok: true, recit, carte: carteAppel(agentDe(agent_id), lu.appel, v, null) };
}

/** Pure : la carte de confirmation, tout ce qui a été rempli après l'appel. */
const LIBELLE_PROPOSITION = { statut: 'Statut', relance: 'Relance', mail: 'Mail', sms: 'SMS', fiche: 'Fiche', note: 'Note', autre_agent: 'Autre contact' };

/**
 * Une correction faite sur la carte de confirmation, après coup : le statut,
 * la date ou l'objet de la prochaine action. Elle s'applique à la fiche, part
 * dans Monday, et compte comme une modification de la carte d'AK.
 */
export async function corrigerAppel({ appel_id, champ, valeur, user = null }) {
  const appel = Records.get(ENTITE, appel_id);
  if (!appel || appel.etat !== 'valide') return { ok: false, error: 'Appel introuvable ou pas encore validé.' };
  const a = agentDe(appel.agent_id);
  if (!a) return { ok: false, error: 'Agent introuvable.' };
  const v = String(valeur ?? '').trim();
  let correction;
  if (champ === 'statut') {
    if (!R.STATUTS[v]) return { ok: false, error: 'Statut inconnu.' };
    correction = { champ: 'Statut', avant: R.STATUTS[a.statut] || a.statut || '', apres: R.STATUTS[v] };
    majAgent(a.id, { statut: v });
  } else if (champ === 'prochaine_le') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, error: 'Date invalide.' };
    const jourCourt = (j) => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' });
    correction = { champ: 'Date', avant: a.prochaine?.le ? jourCourt(String(a.prochaine.le).slice(0, 10)) : '', apres: jourCourt(v) };
    majAgent(a.id, { prochaine: { quoi: a.prochaine?.quoi || 'rappeler', le: v } });
  } else if (champ === 'prochaine_quoi') {
    if (!v) return { ok: false, error: 'Dites quoi faire.' };
    correction = { champ: 'Prochaine action', avant: a.prochaine?.quoi || '', apres: v };
    majAgent(a.id, { prochaine: { quoi: v, le: a.prochaine?.le || R.jourDe(new Date()) } });
  } else return { ok: false, error: 'Ce champ ne se corrige pas ici.' };
  if (correction.avant === correction.apres) return { ok: true, inchange: true, agent: agentDe(a.id) };
  const c = { ...correction, le: new Date().toISOString(), par: user?.email || null };
  Records.update(ENTITE, appel.id, { corrections: [...(appel.corrections || []), c], modifie: true });
  journal(a.id, { type: 'note', texte: `Correction : ${c.champ} ${c.avant || '(vide)'} → ${c.apres}`, par: user?.email || null });
  return { ok: true, correction: c, agent: agentDe(a.id) };
}

/** Pure : la semaine ISO d'une date (« S41 »). */
export function semaineIso(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const jour = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - jour);
  const debut = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - debut) / 86400000 + 1) / 7);
}

/**
 * La fiabilité d'AK : la part des cartes d'appel validées sans aucune
 * modification, semaine par semaine (les six dernières), et les dernières
 * corrections.
 */
export function fiabilite({ semaines = 6, maintenant = new Date() } = {}) {
  const valides = Records.list(ENTITE).filter((x) => !x.essai && x.etat === 'valide' && x.valide_le);
  const parSemaine = [];
  for (let i = semaines - 1; i >= 0; i -= 1) {
    const d = new Date(maintenant.getTime() - i * 7 * 86400000);
    const n = semaineIso(d);
    const dans = valides.filter((x) => { const v = new Date(x.valide_le); return semaineIso(v) === n && Math.abs(v - d) < 8 * 86400000; });
    const sans = dans.filter((x) => !x.modifie).length;
    parSemaine.push({ semaine: `S${n}`, cartes: dans.length, sans_modification: sans, taux: dans.length ? Math.round((sans / dans.length) * 100) : null });
  }
  const courante = parSemaine[parSemaine.length - 1];
  const corrections = valides.flatMap((x) => (x.corrections || []).map((c) => ({ ...c, agent_id: x.agent_id }))).sort((p, q) => String(q.le).localeCompare(String(p.le))).slice(0, 6);
  return { ...courante, semaines: parSemaine, corrections };
}

export function carteAppel(a, appel, v, monday = null) {
  const mail = (appel.propositions || []).find((p) => p.type === 'mail');
  const sms = (appel.propositions || []).find((p) => p.type === 'sms');
  return {
    appel_id: appel.id || null,
    statut_cle: a.statut || null,
    nom: a.nom,
    agence: a.agence && a.agence !== a.nom ? a.agence : null,
    ville: a.ville || null,
    telephone: a.telephones?.[0] || null,
    email: a.emails?.[0] || null,
    issue: R.ISSUES[appel.issue] || appel.issue,
    statut: R.STATUTS[a.statut] || a.statut || null,
    prochaine: a.prochaine?.quoi ? { quoi: a.prochaine.quoi, le: a.prochaine.le || null } : null,
    resume: appel.resume || null,
    secteurs: a.secteurs || [],
    remarques: a.remarques || null,
    a_envoyer: [mail ? `Mail « ${mail.objet} »` : null, sms ? 'SMS' : null].filter(Boolean),
    referent: a.referent || null,
    faits: v?.faits || [],
    monday: monday?.ok ? { ok: true, lien: monday.lien } : { ok: false, erreur: monday?.error || 'Twenty CRM non joint' },
  };
}
