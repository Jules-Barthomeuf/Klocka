// L'appel joué tout seul (30 nov. 2026, Jules : « je ne veux pas utiliser ma voix, je veux juste pouvoir faire comme un
// mode essai dans l'appel ») : depuis le menu du panneau, « Essai » joue l'appel entier, Paul et le client écrits par le
// modèle par morceaux (dialogueEssai), qui défilent dans le panneau comme une vraie transcription. Sans micro.
//
// Le mode essai de la visio (30 nov. 2026, Jules : « il faut qu'on travaille vraiment sur la visio de Paul ; mets un
// mode essai dans l'extension qui me permet de faire comme si je faisais un vrai call, avec soit un prospect, soit un
// client, et qu'on fait la présentation »). Une page de Klocka (/VisioEssai) joue l'appel : en face, un prospect ou un
// client simulé par le modèle, qui répond à voix haute ; le panneau du mode visio s'y pose comme sur Meet, et tout le
// reste est le vrai chemin (le micro, la transcription, le questionnaire suivi en direct, la fiche, les actions). Au OK,
// rien ne part : la fiche va sur un client de test, ni Twenty, ni mail, ni relance (server/visio/seance.js, `essai`).

import { Records } from '../db.js';
import { MODELE_LEGER } from '../modeles.js';

const ENTITE = 'EssaiVisio';
const propre = (t, n) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export const CARACTERES = {
  ouvert: "Ouvert et curieux : tu réponds volontiers, tu poses des questions simples, tu fais confiance si on t'explique bien.",
  mefiant: "Méfiant : tu as déjà été déçu par un intermédiaire. Tu demandes ce que Klocka gagne, pourquoi ne pas traiter en direct avec l'agent, ce qui garantit le loyer. Tu ne donnes tes chiffres qu'une fois rassuré.",
  presse: "Pressé : tu réponds court, tu coupes les longues explications (« d'accord, et concrètement ? »), tu veux savoir vite si ça vaut le coup.",
  bavard: "Bavard : tu racontes ta vie, tu pars sur des digressions (ta famille, ton métier, un ancien investissement), il faut te ramener au sujet.",
};

// Des investisseurs comme ceux que Klocka reçoit : de quoi tenir une découverte entière, révélé au fil des questions.
export const PROFILS = [
  { genre: 'm', prenoms: ['Thomas', 'Julien', 'Nicolas'], noms: ['Garnier', 'Lemoine', 'Fabre'], profil: 'Médecin généraliste libéral, 45 ans, à Lyon, marié, deux enfants. A déjà deux appartements en location (résidentiel), lassé des locataires. Budget autour de 500 000 €, apport 80 000 €, revenus élevés, très imposé. Veut un complément de revenus pour la retraite. Ne connaît pas bien la SCI à l\'IS. Préfère la région lyonnaise, ouvert à toute la France si le rendement suit (au moins 6,5 %).' },
  { genre: 'f', prenoms: ['Claire', 'Sophie', 'Camille'], noms: ['Morel', 'Roussel', 'Perrin'], profil: 'Directrice produit dans une entreprise tech, 38 ans, à Paris, célibataire. Découvre les murs de commerce par un podcast. Budget 300 000 €, apport 50 000 €. Hésite entre une SCI à l\'IS et l\'achat en nom propre. Veut quelque chose sans gestion. Aime les centres-villes vivants, pas de zone commerciale.' },
  { genre: 'm', prenoms: ['Philippe', 'Laurent', 'Éric'], noms: ['Dubreuil', 'Marchand', 'Vasseur'], profil: 'Chef d\'entreprise (BTP), 52 ans, à Bordeaux, a une holding avec 900 000 € de trésorerie. Budget jusqu\'à 1,5 M€, peut emprunter. Exigeant : rendement de 7 % minimum, locataire solide, bail récent. Veut aller vite et voir des dossiers concrets. A déjà acheté un local seul, s\'est fait avoir sur les charges.' },
  { genre: 'f', prenoms: ['Monique', 'Françoise', 'Annie'], noms: ['Lefèvre', 'Girard', 'Bonnet'], profil: 'Retraitée de l\'enseignement, 66 ans, à Nantes, veuve. 350 000 € de liquidités, ne veut pas de crédit. Très prudente : veut une enseigne nationale, pas de travaux, pas de risque. Pense à transmettre à ses enfants. Préfère l\'Ouest (Pays de la Loire, Bretagne).' },
  { genre: 'm', prenoms: ['Kevin', 'Hugo', 'Maxime'], noms: ['Duval', 'Lambert', 'Caron'], profil: 'Commercial, 31 ans, à Lille, en couple. Enthousiaste mais peu d\'expérience. Budget 200 000 €, apport 20 000 €, banque pas encore consultée. A vu des vidéos sur YouTube, parle de « cash-flow positif » et d\'effet de levier. Ouvert à toute la France.' },
  { genre: 'f', prenoms: ['Nathalie', 'Isabelle', 'Valérie'], noms: ['Fournier', 'Mercier', 'Blanc'], profil: 'Pharmacienne titulaire, 43 ans, à Rennes, mariée à un pharmacien. Budget 700 000 € à deux, apport 130 000 €. A une société d\'exercice et pense à une SCI familiale. Veut de la Bretagne ou de la Normandie, un bail long, un locataire de santé ou de services.' },
];

const hasard = (liste, r = Math.random) => liste[Math.floor(r() * liste.length)];

/** Pure : un prospect tiré au sort, avec son caractère. */
export function prospectAuHasard({ caractere = 'ouvert' } = {}, r = Math.random) {
  const p = hasard(PROFILS, r);
  const nom = `${hasard(p.prenoms, r)} ${hasard(p.noms, r)}`;
  return { nom, genre: p.genre, profil: p.profil, caractere: CARACTERES[caractere] ? caractere : 'ouvert' };
}

/** Pure : ce qu'un client de la plateforme cherche, en une phrase, depuis sa fiche. */
export function profilDuClient(d, resume = null) {
  const morceaux = [
    d.profil ? `${d.profil}.` : null,
    d.objectif ? `Objectif : ${d.objectif}.` : null,
    (d.zones || []).length || d.zone_libre ? `Zones : ${(d.zones || []).join(', ') || d.zone_libre}.` : null,
    d.budget_max ? `Budget jusqu'à ${d.budget_max} €.` : d.budget ? `Budget : ${d.budget}.` : null,
    d.apport != null ? `Apport : ${d.apport} €.` : null,
    d.rendement_min ? `Rendement minimum : ${d.rendement_min} %.` : null,
    d.type_commerce ? `Commerces recherchés : ${d.type_commerce}.` : null,
    resume ? `Ce que l'équipe sait de lui : ${propre(resume, 700)}` : null,
  ].filter(Boolean);
  return morceaux.join(' ') || 'Investisseur privé en murs de commerce.';
}

/** Pure : un projet présenté, tel que le client l'a reçu avant l'appel (le teaser). */
export function projetEnLigne(p) {
  const n = (v) => (typeof v === 'number' && v > 0 ? v : null);
  const prix = n(p.prix);
  const loyer = n(p.loyer_annuel_ht);
  return [`« ${p.titre} »`, p.ville, p.adresse, prix ? `prix ${prix} €` : null, loyer ? `loyer ${loyer} € HT par an` : null, p.rendement_brut ? `rendement brut ${p.rendement_brut} %` : null, p.locataire ? `locataire ${p.locataire}${p.activite ? ` (${p.activite})` : ''}` : null, p.echeance_bail ? `bail jusqu'au ${p.echeance_bail}` : null, n(p.surface_m2) ? `${p.surface_m2} m²` : null].filter(Boolean).join(', ');
}

/** Pure : la consigne du personnage, pour le modèle. */
export function consigneDuPersonnage({ type, nom, profil, caractere, projets = [] }) {
  const l = [
    `Tu joues ${nom}, ${type === 'presentation' ? 'un client de Klocka' : 'un client qui vient de signer avec Klocka'} en visio avec quelqu'un de Klocka (Klocka accompagne des particuliers qui investissent dans des murs de commerce : recherche des biens, analyse, négociation, financement, jusqu'à l'acte chez le notaire).`,
    `Qui tu es : ${profil}`,
    `Ton caractère : ${CARACTERES[caractere] || CARACTERES.ouvert}`,
  ];
  if (type === 'presentation') {
    l.push(
      projets.length
        ? `On te présente des projets que tu as reçus avant l'appel :\n${projets.map((p) => `- ${p}`).join('\n')}`
        : "On va te présenter des projets : tu ne les connais pas encore, tu les découvres pendant l'appel.",
      "Pendant la présentation : réagis à chaque projet selon tes critères, pose une question précise à la fois (le bail, le locataire, les charges, les travaux, le prix négociable, le rendement net, la ville), et à un moment donne ton avis net sur chacun (« celui-là m'intéresse », « pas pour moi, parce que… », « à voir si… »). Si on te demande la suite, dis ce que tu veux faire (une visite, une offre, réfléchir, voir ta banque).",
    );
  } else {
    l.push("C'est l'appel de stratégie : tu as signé avec Klocka, et on définit ensemble ce qu'on va chercher pour toi. On va te demander tes doutes et tes craintes, le projet que tu veux et ceux que tu refuses, ton financement, tes critères. Tu as de vraies craintes (dis-les quand on te met en confiance, pas d'emblée), des envies précises et des refus nets ; tu peux hésiter, changer d'avis, demander comment Klocka va s'y prendre.");
  }
  l.push(
    "Tu parles à l'oral, en français, en vouvoyant ou en tutoyant comme ton interlocuteur. Une à trois phrases, quarante mots au plus, sans liste ni chiffre en tableau, avec les hésitations d'un vrai appel si ça vient (« euh », « disons »). Une seule question à la fois.",
    "Tu ne sors jamais du rôle, tu ne dis jamais que tu es une IA, tu restes cohérent avec ce que tu as déjà dit. Si ce que dit ton interlocuteur est incompréhensible (une transcription ratée), demande-lui de répéter.",
    "Quand ton interlocuteur conclut l'appel (au revoir, merci, à bientôt), réponds par un au revoir court, et `fin` vaut vrai.",
  );
  return l.join('\n');
}

const SCHEMA = { type: 'object', properties: { texte: { type: 'string' }, fin: { type: 'boolean' } }, required: ['texte'] };

/** Le personnage d'un essai : un prospect tiré au sort, ou un client (de la plateforme ou inventé) et ses projets. */
export async function creerEssai(user, { type = 'decouverte', caractere = 'ouvert', client_id = null, projets = [] } = {}, { maintenant = new Date(), hasard: r = Math.random } = {}) {
  const t = type === 'presentation' ? 'presentation' : 'decouverte';
  const car = CARACTERES[caractere] ? caractere : 'ouvert';
  let perso;
  const client = client_id ? Records.get('DemandeClient', String(client_id)) : null;
  if (client) {
    let resume = null;
    try {
      const { contexteDe } = await import('../fiche-dossier/modele.js');
      resume = contexteDe(client.twenty_id ? `twenty:clients:${client.twenty_id}` : `client:${client.id}`)?.resume || contexteDe(`client:${client.id}`)?.resume || null;
    } catch { resume = null; }
    perso = { nom: client.nom_crm || client.client_nom || 'Client', genre: null, profil: profilDuClient(client, resume), caractere: car, client_reel: true };
  } else {
    perso = prospectAuHasard({ caractere: car }, r);
  }
  const lignes = [];
  const titres = [];
  if (t === 'presentation') {
    const { executerOutil } = await import('../assistant-commande.js');
    for (const id of (Array.isArray(projets) ? projets : []).slice(0, 4)) {
      try {
        const p = await executerOutil({ name: 'etat_projet', input: { projet_id: String(id) } }, user);
        if (p && !p.erreur) { lignes.push(projetEnLigne(p)); titres.push(p.titre); }
      } catch { /* un projet de moins */ }
    }
  }
  const consigne = consigneDuPersonnage({ type: t, nom: perso.nom, profil: perso.profil, caractere: car, projets: lignes });
  const e = Records.create(ENTITE, { par: user?.email || null, le: maintenant.toISOString(), type: t, caractere: car, nom: perso.nom, genre: perso.genre, profil: perso.profil, client_reel: !!perso.client_reel, projets: titres, consigne });
  return vueEssai(e);
}

/** Ce que la page reçoit : de quoi se préparer, sans la consigne. */
export function vueEssai(e) {
  return { id: e.id, type: e.type, caractere: e.caractere, nom: e.nom, genre: e.genre, profil: e.profil, client_reel: !!e.client_reel, projets: e.projets || [] };
}

export function lireEssai(id, user) {
  const e = Records.get(ENTITE, String(id || ''));
  return e && (!user?.email || e.par === user.email) ? e : null;
}

/** Pure : l'appel jusqu'ici, pour le modèle ; le dernier mot est celui de la personne de Klocka. */
export function filDeLEssai(historique = []) {
  return (Array.isArray(historique) ? historique : []).slice(-40)
    .map((h) => ({ qui: h?.qui === 'client' ? 'client' : 'moi', texte: propre(h?.texte, 1200) }))
    .filter((h) => h.texte);
}

/** La réplique suivante du personnage. */
export async function repliqueDuClient(e, { historique = [] } = {}, { lire = null } = {}) {
  const fil = filDeLEssai(historique);
  if (!fil.length) return { ok: false, error: "Rien n'a encore été dit." };
  const prompt = [
    e.consigne,
    '',
    "L'APPEL JUSQU'ICI (« Klocka » : ton interlocuteur ; « Toi » : ce que tu as dit) :",
    fil.map((h) => `${h.qui === 'client' ? 'Toi' : 'Klocka'} : ${h.texte}`).join('\n'),
    '',
    'Ta réplique, maintenant, en JSON : { "texte": ta réplique, "fin": vrai si tu dis au revoir }.',
  ].join('\n');
  const { mesurer } = await import('../llm-couts.js');
  const appeler = lire || (async () => (await import('../llm.js')).invokeLLM({ prompt, response_json_schema: SCHEMA, effort: 'low', max_tokens: 400 }));
  const { resultat } = await mesurer({ operation: 'client simulé (essai visio)', par: e.par || null }, appeler);
  const texte = String(resultat?.texte || '').replace(/—/g, ',').trim();
  if (!texte) return { ok: false, error: "Le client n'a rien répondu : réessaie." };
  return { ok: true, texte, fin: !!resultat?.fin };
}

/** Les projets que l'on peut présenter dans un essai : ceux de la plateforme, par leur titre ou leur ville. */
export function projetsPourEssai(q = '') {
  const n = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const mots = n(q).split(/\s+/).filter(Boolean);
  return Records.list('Project').filter((p) => !p.archived && p.titre)
    .filter((p) => mots.every((m) => n(`${p.titre} ${p.ville_secteur_champ1 || ''} ${p.nom_locataire || ''}`).includes(m)))
    .sort((a, b) => String(b.updated_date || b.created_date || '').localeCompare(String(a.updated_date || a.created_date || '')))
    .slice(0, 12)
    .map((p) => ({ id: p.id, titre: p.titre, ville: p.ville_secteur_champ1 || null }));
}

// --- L'appel joué tout seul ------------------------------------------------------------------------------------------

const SCHEMA_DIALOGUE = {
  type: 'object',
  properties: {
    repliques: { type: 'array', items: { type: 'object', properties: { qui: { type: 'string', enum: ['paul', 'client'] }, texte: { type: 'string' } }, required: ['qui', 'texte'] } },
    fin: { type: 'boolean' },
  },
  required: ['repliques'],
};
// L'appel joué en trente secondes (12 déc. 2026, Jules : « là c'est trop long, il faut qu'en trente secondes toutes les
// questions soient remplies ») : une vingtaine de répliques denses, écrites par le modèle rapide, un premier morceau court
// pour démarrer vite, le reste pendant qu'il défile.
export const MORCEAU = 12;
export const PREMIER_MORCEAU = 6;
export const MAX_REPLIQUES = 30;
const tailleMorceau = (deja) => (deja.length ? MORCEAU : PREMIER_MORCEAU);

/** Un essai joué tout seul : le personnage tiré au sort ; pour une présentation, des projets récents de la plateforme. */
export async function creerEssaiJoue(user, { type = 'decouverte' } = {}, { hasard: r = Math.random } = {}) {
  const t = type === 'presentation' ? 'presentation' : 'decouverte';
  const caractere = hasard(Object.keys(CARACTERES), r);
  const projets = t === 'presentation' ? projetsPourEssai('').filter((p) => p.ville).slice(0, 6).sort(() => r() - 0.5).slice(0, 2).map((p) => p.id) : [];
  const e = await creerEssai(user, { type: t, caractere, projets }, { hasard: r });
  Records.update(ENTITE, e.id, { joue: true });
  return e;
}

/** Pure : la consigne d'un morceau de l'appel joué, Paul et le client. */
export function consigneDialogue(e, { deja = [], questionnaire = '' } = {}) {
  const presentation = e.type === 'presentation';
  const l = [
    "Tu écris un appel en visio, réaliste, entre Paul (de Klocka : Klocka accompagne des particuliers qui investissent dans des murs de commerce, de la recherche à l'acte chez le notaire) et l'investisseur décrit plus bas. Ce sera un essai du mode visio de Klocka : la transcription défile comme si l'appel avait lieu.",
    `L'INVESTISSEUR : ${e.nom}. ${e.profil}`,
    `Son caractère : ${CARACTERES[e.caractere] || CARACTERES.ouvert}`,
    presentation
      ? `C'est une PRÉSENTATION : Paul présente ${e.projets?.length ? `ces projets : ${e.projets.join(', ')}` : 'deux projets'}, un par un (adresse, prix, loyer, locataire, bail) ; le client réagit, pose des questions, donne un avis net sur chacun (intéressé, pas pour lui et pourquoi, à voir si…) ; à la fin, ils conviennent de la suite (visite, offre, réflexion, banque).`
      : `C'est un APPEL DE STRATÉGIE : le client a signé avec Klocka ; Paul définit avec lui sa stratégie d'achat. Ils parlent vraiment de ses doutes et de ses craintes, du projet qu'il veut et de ceux qu'il refuse, des compromis qu'il accepterait, de son financement et de ses critères. C'est un appel ÉCLAIR pour un essai : Paul pose deux à quatre questions d'une même partie dans une réplique ; le client répond à TOUTES, nettement, avec ses chiffres et ses mots. CHAQUE question du questionnaire reçoit une réponse claire, sans exception ; suis l'ordre du questionnaire. Paul finit par reformuler la stratégie et convenir d'une prochaine étape datée.\nLE QUESTIONNAIRE :\n${questionnaire}`,
    "Une réplique, c'est ce qu'une personne dit d'une traite, à l'oral, en français : Paul une ou deux phrases, le client deux à quatre phrases (soixante mots au plus). Paul vouvoie le client. L'appel entier tient en 18 à 24 répliques : des salutations d'une ligne, puis le fond, puis un au revoir d'une ligne.",
  ];
  if (deja.length) {
    l.push('', "L'APPEL JUSQU'ICI :", deja.map((x) => `${x.qui === 'paul' ? 'Paul' : e.nom} : ${x.texte}`).join('\n'), '', `Écris la suite : les ${tailleMorceau(deja)} répliques suivantes (moins si l'appel se termine). \`fin\` vaut vrai quand la dernière est l'au revoir.`);
  } else {
    l.push('', `Écris le début : les ${tailleMorceau(deja)} premières répliques. \`fin\` vaut faux.`);
  }
  return l.join('\n');
}

/** Le morceau suivant de l'appel joué, d'après ce qui a déjà été joué. */
export async function dialogueEssai(e, { deja = [] } = {}, { lire = null } = {}) {
  const passe = (Array.isArray(deja) ? deja : []).slice(-MAX_REPLIQUES).map((x) => ({ qui: x?.qui === 'paul' ? 'paul' : 'client', texte: propre(x?.texte, 600) })).filter((x) => x.texte);
  if (passe.length >= MAX_REPLIQUES) return { ok: true, repliques: [], fin: true };
  let questionnaire = '';
  try { questionnaire = (await import('./questionnaire.js')).enTexte(); } catch { questionnaire = ''; }
  const prompt = consigneDialogue(e, { deja: passe, questionnaire });
  const { mesurer } = await import('../llm-couts.js');
  const appeler = lire || (async () => (await import('../llm.js')).invokeLLM({ prompt, response_json_schema: SCHEMA_DIALOGUE, effort: 'low', modele: MODELE_LEGER, max_tokens: 2500 }));
  const { resultat } = await mesurer({ operation: 'client simulé (essai visio)', par: e.par || null }, appeler);
  const repliques = (Array.isArray(resultat?.repliques) ? resultat.repliques : [])
    .map((x) => ({ qui: x?.qui === 'paul' ? 'paul' : 'client', texte: String(x?.texte || '').replace(/—/g, ',').trim() }))
    .filter((x) => x.texte).slice(0, tailleMorceau(passe) + 2);
  if (!repliques.length) return { ok: false, error: "L'appel d'essai ne s'est pas écrit : réessaie." };
  return { ok: true, repliques, fin: !!resultat?.fin || passe.length + repliques.length >= MAX_REPLIQUES };
}
