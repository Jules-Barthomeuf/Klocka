// L'assistant de commande : on lui parle, il agit.
//
// Le modèle ne décide de rien sur le fond — il traduit une phrase en appel
// d'outil. « Mets le dossier de Lyon dans Monday » devient : chercher, désigner,
// pousser. Les outils, eux, sont du code ordinaire : ce qu'ils font est vérifié,
// pas deviné.
//
// Deux garde-fous. Une recherche ambiguë ne choisit pas au hasard : elle rend la
// liste et demande. Et rien de destructif n'est exposé — l'assistant sait pousser
// vers Monday et renseigner, pas supprimer.

import { Records, CHEMIN_UPLOADS } from './db.js';
import { lienMonday } from './monday.js';
import { runAgent } from './llm.js';
import { statutDe } from './deal/lifecycle.js';
import { journaliser } from './assistant-journal.js';

import { nomDossierDrive } from './deal/nom-drive.js';
import { piecesDeclarees, piecesDuProjet } from './pieces-projet.js';
import { titreDossier } from './deal/titre-dossier.js';

/**
 * Les pièces d'un projet, telles que le brouillon les montre : celles qu'on
 * peut joindre, cochées, et les liens qui ne se joignent pas (un site, une
 * page) et partent dans le corps.
 */
async function piecesPourMail(projetId, user) {
  const projet = Records.get('Project', projetId);
  if (!projet) return { erreur: 'Projet introuvable' };
  const { pieces, avertissement } = await piecesDuProjet(projet, { user });
  return {
    titre: projet.titre || null,
    pieces: pieces.filter((p) => p.joignable).map((p) => ({ id: p.id, nom: p.nom })),
    liens: pieces.filter((p) => !p.joignable && p.url).map((p) => ({ nom: p.nom, url: p.url })),
    avertissement: avertissement || (pieces.length ? null : "Ce projet n'a aucun document dans son onglet Documents."),
  };
}
const UPLOAD_DIR = CHEMIN_UPLOADS;

const norm = (s) =>
  String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const titreDeal = (d) =>
  d.nom || d.lots?.[0]?.synthese?.titre || d.source?.nom_fichier || d.deal_id;

const villeDeal = (d) =>
  d.lots?.[0]?.enrichissement?.commune?.nom || d.lots?.[0]?.lot?.adresse?.valeur?.ville || '';

/** Recherche tolérante : tous les mots de la requête doivent apparaître. */
// Le titre exact d'abord, puis ce qui commence par la requete, puis ce qui la
// contient, puis les correspondances par la ville ou l'agent. Sans ce rang, le
// dossier nomme exactement comme la demande pouvait tomber hors des huit rendus.
function rangRecherche(titre, requete) {
  const t = norm(titre);
  const q = norm(requete);
  if (!q) return 3;
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  if (t.includes(q)) return 2;
  return 3;
}

// Les mots qui disent ce qu'on cherche sans le nommer : « le projet de
// Dieppe » cherche Dieppe. Sans ce tri, tous les mots devant apparaître, la
// recherche ne rendait rien.
const MOTS_VIDES = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'un', 'une', 'sur', 'au', 'aux', 'a', 'en', 'pour', 'celui', 'celle', 'ce', 'cet', 'cette', 'projet', 'projets', 'dossier', 'dossiers', 'bien', 'biens', 'fiche', 'deal', 'murs']);

function correspond(texte, requete) {
  const mots = norm(requete).replace(/[«»"',.;:!?()]/g, ' ').split(/\s+/).filter((m) => m.length > 1 && !MOTS_VIDES.has(m));
  if (!mots.length) return false;
  const cible = norm(texte);
  return mots.every((m) => cible.includes(m));
}

/**
 * Un bien, où qu'il soit : les projets d'abord, puis les dossiers qui n'ont
 * pas (encore) de projet. Un projet emporte son dossier d'origine. Rend des
 * candidats numérotés, de quoi les départager, et s'il n'y en a qu'un.
 */
export function trouverBien(recherche) {
  const nombre = (...v) => v.find((x) => typeof x === 'number' && x > 0) ?? null;
  const projets = Records.list('Project')
    .filter((p) => !p.archived)
    .filter((p) => correspond(`${p.titre || ''} ${p.adresse_complete || ''} ${p.ville_secteur_champ1 || ''} ${p.nom_locataire || ''}`, recherche))
    .map((p) => ({
      genre: 'projet', projet_id: p.id, deal_id: p.deal_id || null, titre: p.titre || null,
      adresse: p.adresse_complete || null, ville: p.ville_secteur_champ1 || null, locataire: p.nom_locataire || null,
      prix: nombre(p.prix_acquisition, p.sim_prix_bien_negocie, p.sim_prix_bien_fai), statut: p.statut || null,
      _rang: rangRecherche(p.titre || '', recherche), _le: p.created_date || '',
    }));
  const dejaVus = new Set(projets.map((p) => p.deal_id).filter(Boolean));
  const dossiers = Records.list('Deal')
    .filter((d) => !d.archived && !d.test && !dejaVus.has(d.deal_id))
    .filter((d) => correspond(`${titreDeal(d)} ${villeDeal(d)} ${d.contact_agent_email || ''} ${d.apercu?.agent_nom || ''} ${d.apercu?.agence || ''} ${d.lots?.[0]?.lot?.locataire_nom?.valeur || ''}`, recherche))
    .map((d) => {
      const l = d.lots?.[0]?.lot || {};
      const v = (x) => (x && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
      const a = v(l.adresse);
      return {
        genre: 'dossier', projet_id: d.projet_id && Records.get('Project', d.projet_id) ? d.projet_id : null, deal_id: d.deal_id, titre: titreDeal(d),
        adresse: typeof a === 'string' ? a : a ? [a.rue, [a.code_postal, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
        ville: villeDeal(d) || null, locataire: v(l.locataire_nom) || null, prix: nombre(v(l.prix_fai)), statut: statutDe(d),
        _rang: rangRecherche(titreDeal(d), recherche), _le: d.cree_le || '',
      };
    });
  const tous = [...projets, ...dossiers]
    .sort((x, y) => x._rang - y._rang || (x.genre === y.genre ? 0 : x.genre === 'projet' ? -1 : 1) || String(y._le).localeCompare(String(x._le)))
    .slice(0, 8)
    .map(({ _rang, _le, ...c }, i) => ({ n: i + 1, ...c }));
  return {
    nombre: tous.length,
    unique: tous.length === 1,
    candidats: tous,
    ...(tous.length > 1 ? { conseil: 'Plusieurs biens : liste-les numérotés (titre, adresse, locataire, prix) et demande lequel. Ne choisis pas à la place de la personne.' } : {}),
    ...(tous.length === 0 ? { conseil: "Aucun bien ne correspond : dis-le, propose d'essayer la ville ou le locataire. N'invente rien." } : {}),
  };
}

export const OUTILS = [
  {
    name: 'trouver_bien',
    description:
      "Trouve un bien de la plateforme d'un seul coup, dans les projets ET les dossiers de préanalyse : par ville, adresse, titre, locataire ou agent. À utiliser en premier dès qu'on parle d'un bien, quand on ne sait pas si c'est un projet ou un dossier. Un projet et le dossier dont il vient ne font qu'un candidat. Rend les candidats numérotés : un seul, agis avec ses identifiants ; plusieurs, liste-les (numéro, titre, adresse, locataire, prix) et demande lequel ; aucun, dis-le, n'invente rien.",
    input_schema: {
      type: 'object',
      properties: { recherche: { type: 'string', description: 'Ville, adresse, titre, locataire ou agent' } },
      required: ['recherche'],
    },
  },
  {
    name: 'chercher_dossier',
    description:
      "Cherche un dossier de préanalyse par son nom, sa ville ou son adresse. À utiliser avant toute action sur un dossier.",
    input_schema: {
      type: 'object',
      properties: { recherche: { type: 'string', description: 'Nom, ville ou adresse' } },
      required: ['recherche'],
    },
  },
  {
    name: 'chercher_projet',
    description:
      "Cherche un projet de la plateforme par son titre, sa ville ou son locataire. À utiliser avant toute action sur un projet.",
    input_schema: {
      type: 'object',
      properties: { recherche: { type: 'string' } },
      required: ['recherche'],
    },
  },
  {
    name: 'pousser_dossier_monday',
    description:
      "Pose ou met à jour un dossier dans le tableau Twenty CRM « Propriétés ». Nécessite l'identifiant obtenu par chercher_dossier.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        motif: { type: 'string', description: 'Note libre à joindre, facultative' },
      },
      required: ['deal_id'],
    },
  },
  {
    name: 'creer_drive_dossier',
    description:
      "Crée le dossier Google Drive d'un dossier s'il n'existe pas, et y dépose toutes les pièces de sa Data Room qui n'y sont pas encore (celles déjà présentes sous le même nom sont sautées). Rend le nombre de pièces de la Data Room, celles déposées et celles déjà là. Nécessite l'identifiant obtenu par chercher_dossier.",
    input_schema: {
      type: 'object',
      properties: { deal_id: { type: 'string' } },
      required: ['deal_id'],
    },
  },
  {
    name: 'etat_dossier',
    description:
      "Toutes les données d'un dossier : prix FAI et prix acte en main, loyer, surface, rendements, locataire et activité, bail, commune, projection financière (prix de revient, apport, rentabilité, cash-flow), plus l'étape, le statut, les documents présents et manquants, le Drive et le contact agent. À utiliser pour « où en est … », « quel est le prix de … », toute question sur un bien.",
    input_schema: {
      type: 'object',
      properties: { deal_id: { type: 'string' } },
      required: ['deal_id'],
    },
  },
  {
    name: 'simuler_dossier',
    description:
      "Rejoue la simulation financière d'un dossier avec des hypothèses données : prix négocié, apport en pourcentage, taux, durée. Rend prix de revient, apport, rentabilité, cash-flow, TRI. À utiliser pour « ça donne quoi à 25 % d'apport », « si on négocie à 340 000 »…",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        prix_negocie: { type: 'number', description: 'Prix négocié en euros, si différent du prix affiché' },
        apport_pourcent: { type: 'number', description: "Part d'apport en % du prix de revient (défaut 15)" },
        taux: { type: 'number', description: "Taux d'intérêt annuel en % (défaut 3,7)" },
        duree: { type: 'number', description: 'Durée du crédit en années (défaut 20)' },
        loyer_annuel: { type: 'number', description: "Loyer annuel HT HC en euros, quand le dossier ne le connaît pas (demande-le d'abord)" },
      },
      required: ['deal_id'],
    },
  },
  {
    name: 'preparer_mail',
    description:
      "Ouvre un brouillon de mail dans la fenêtre de relecture de l'analyste. C'est le SEUL moyen de rendre un mail : n'en recopie jamais un dans ta réponse. Avec un dossier, donne deal_id et intention (demande_documents, relance, refus, abandon, presentation_client) et le texte est tiré du dossier. Sans dossier, écris toi-même destinataire, objet et corps. Pour envoyer les documents d'un projet (son onglet Documents, ses liens Drive, le Drive de son dossier), donne projet_id : les pièces sont jointes au brouillon, l'analyste les voit et peut en retirer. Le brouillon n'est PAS envoyé : il est proposé à l'analyste.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string', description: "l'identifiant du dossier, s'il y en a un" },
        intention: {
          type: 'string',
          enum: ['demande_documents', 'relance', 'refus', 'abandon', 'presentation_client'],
        },
        destinataire: { type: 'string', description: "l'adresse du destinataire, pour un mail sans dossier" },
        objet: { type: 'string', description: "l'objet du mail, pour un mail sans dossier" },
        corps: {
          type: 'string',
          description: 'le mail entier en texte brut, signature comprise, pour un mail sans dossier',
        },
        projet_id: { type: 'string', description: 'le projet dont on joint les documents (de chercher_projet)' },
      },
      required: [],
    },
  },
  {
    name: 'extraire_documents',
    description:
      "Lance l'extraction des documents d'un dossier : chaque pièce est lue et ses données relevées. Le traitement se poursuit en arrière-plan.",
    input_schema: {
      type: 'object',
      properties: { deal_id: { type: 'string' } },
      required: ['deal_id'],
    },
  },
  {
    name: 'marche_ville',
    description:
      "Ce que Klocka sait d'une ville : biens déjà analysés puis écartés, prix au m², loyers observés. Mémoire interne, pas une recherche web.",
    input_schema: {
      type: 'object',
      properties: { ville: { type: 'string' } },
      required: ['ville'],
    },
  },
  {
    name: 'data_b',
    description:
      "Lance une lecture sur Data-B et range le résultat dans le projet ou le dossier, là où les analyses et la page client le lisent. À utiliser dès qu'on demande quelque chose « sur Data-B », ou une valeur locative, des cessions de fonds, une étude d'implantation (flux piéton et voiture, commercialité, revenus de la zone) ou le propriétaire des murs d'une adresse. Lectures : valeur_locative (fourchette de loyer au m² de la rue, du quartier et de la ville ; remplit l'offre de marché du projet), cessions_fonds (ventes de fonds de commerce autour), etude_implantation (un crédit Data-B et plusieurs minutes, le temps que Data-B calcule les flux ; alimente le secteur du projet : ne la lance que si la personne demande une étude d'implantation, des flux ou la commercialité, jamais pour un loyer ou pour remplir des chiffres du quartier), proprietaire (Data Foncier). Donne projet_id (via chercher_projet) ou deal_id (via chercher_dossier) pour ranger le résultat ; sinon une adresse seule. Une lecture de moins de trente jours est reprise sans crédit ; forcer relit Data-B.",
    input_schema: {
      type: 'object',
      properties: {
        quoi: { type: 'string', enum: ['valeur_locative', 'cessions_fonds', 'etude_implantation', 'proprietaire'] },
        projet_id: { type: 'string', description: 'Le projet où ranger le résultat' },
        deal_id: { type: 'string', description: 'Le dossier de préanalyse où ranger le résultat' },
        lot: { type: 'number', description: 'Le lot du dossier, 0 pour le premier' },
        adresse: { type: 'string', description: "L'adresse, si ni projet ni dossier, ou pour en lire une autre" },
        activite: { type: 'string', description: "Pour l'étude d'implantation : le métier du locataire" },
        rayon: { type: 'number', description: 'Pour les cessions : le rayon en mètres (500 par défaut)' },
        forcer: { type: 'boolean', description: 'Relire Data-B même si une lecture récente existe (consomme un crédit)' },
      },
      required: ['quoi'],
    },
  },
  {
    name: 'etat_projet',
    description:
      "Les données d'un projet de la plateforme : adresse, prix, loyer, surface, rendement, locataire, clients rattachés, présence dans Twenty CRM. Nécessite l'identifiant obtenu par chercher_projet.",
    input_schema: {
      type: 'object',
      properties: { projet_id: { type: 'string' } },
      required: ['projet_id'],
    },
  },
  {
    // 19 oct. 2026 (Jules) : « à combien négocier pour être à 7 % ? » se calculait à la main, faux.
    name: 'prix_pour_rendement',
    description:
      "Le prix négocié qui donne un rendement net voulu (« à combien négocier pour être à 7 % ? »), calculé par le simulateur du projet lui-même : même prix de revient, mêmes frais, même indexation, même apport par défaut. Le rendement net est celui que la page du simulateur affiche (moyenne sur la détention des loyers nets indexés ÷ prix de revient) ; l'année 1 est donnée à côté. `loyer` : essayer un autre loyer annuel. Ne refais jamais ce calcul à la main : cite les chiffres rendus.",
    input_schema: {
      type: 'object',
      properties: { projet_id: { type: 'string' }, rendement_cible: { type: 'number', description: 'en %, ex. 7' }, loyer: { type: 'number', description: 'un autre loyer annuel HT HC à essayer, en €' } },
      required: ['projet_id', 'rendement_cible'],
    },
  },
  {
    name: 'verifier',
    description:
      "Passe en revue un dossier ou un projet et rend ce qui manque, avec l'action qui le lève : dossier Drive absent, bien pas dans Twenty CRM, agent sans fiche, documents non extraits, chiffres introuvables… À utiliser dès qu'on demande « vérifie », « qu'est-ce qui manque », « où ça en est vraiment », et avant de proposer quoi que ce soit sur un dossier ou un projet.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string', description: 'Pour un dossier de préanalyse' },
        projet_id: { type: 'string', description: 'Pour un projet de la plateforme' },
      },
    },
  },
  {
    name: 'creer_agent_monday',
    description:
      "Crée la fiche d'un agent immobilier dans le tableau Twenty CRM « Agent immobilier ». Deux usages : depuis un dossier (deal_id, le contact du dossier est repris), ou de but en blanc à partir des coordonnées données — un agent rencontré n'a pas besoin d'un dossier pour exister. L'adresse mail est le minimum requis.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string', description: "Pour reprendre le contact d'un dossier" },
        nom: { type: 'string' },
        email: { type: 'string' },
        telephone: { type: 'string' },
        ville: { type: 'string' },
        entreprise: { type: 'string', description: "Agence ou réseau" },
      },
    },
  },
  {
    name: 'interroger_documents',
    description:
      "Pose une question sur le contenu des documents d'un dossier — bail, PV d'assemblée générale, règlement de copropriété, quittances, diagnostics. Le modèle lit les pièces elles-mêmes. À utiliser pour « que dit le bail sur … », « le PV parle-t-il de … ».",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        question: { type: 'string', description: 'La question, telle qu\'on la poserait à un juriste' },
      },
      required: ['deal_id', 'question'],
    },
  },
  {
    name: 'envoyer_mail',
    description:
      "Envoie un mail déjà rédigé. À n'appeler QUE si l'analyste a explicitement demandé l'envoi après avoir vu le texte. Sans cet accord, propose le brouillon et arrête-toi là.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        destinataire: { type: 'string' },
        objet: { type: 'string' },
        corps: { type: 'string' },
        intention: { type: 'string' },
        projet_id: { type: 'string', description: 'pour joindre les documents de ce projet' },
      },
      required: ['destinataire', 'objet', 'corps'],
    },
  },
  {
    name: 'annuler_derniere_action',
    description:
      "Défait la dernière action réversible : élément Twenty CRM créé, fiche agent créée, dossier Drive créé. Une mise à jour ou un envoi ne se défont pas — l'outil le dit alors franchement.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'historique_actions',
    description: "Ce que l'assistant a réellement exécuté récemment, et par qui.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'plan_du_jour',
    description:
      "Ce qui est à faire maintenant : mails à traiter, relances dues, documents manquants, dossiers prêts à entrer en plateforme. Répond à « qu'est-ce que je dois faire », « quoi de neuf ».",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'registre_engagements',
    description:
      "Le registre des engagements : qui doit quoi, pour quand. Sans deal_id, tout le registre ; avec, les engagements de ce dossier. Répond à « qu'attend-on », « qui doit quoi », « quelles promesses ».",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' } } },
  },
  {
    name: 'creer_dossier',
    description:
      "Ouvre un dossier après un appel, avant toute fiche : « j'ai eu Marc de l'agence X, un local à Lyon à 400 k€, il m'envoie les documents ». Le titre se calcule tout seul (« Restaurant - Angers », « Murs commerciaux - Angers ») : donne l'activité, l'enseigne et la ville entendues, n'invente pas de nom. Crée la coquille, rattache l'agent (et l'inscrit au CRM si on a son mail), pose le bien dans Twenty CRM, note la promesse de documents avec son échéance. Ne l'utilise pas si un dossier du même bien existe déjà : cherche d'abord.",
    input_schema: {
      type: 'object',
      properties: {
        enseigne: { type: 'string', description: "l'enseigne ou le nom du locataire, si entendu (Devred, Le Comptoir de Keroman)" },
        ville: { type: 'string' },
        rue: { type: 'string' },
        prix: { type: 'number', description: 'prix FAI en euros, si entendu' },
        surface: { type: 'number', description: 'surface en m², si entendue' },
        loyer: { type: 'number', description: 'loyer annuel HT HC en euros, si entendu' },
        activite: { type: 'string', description: 'activité du locataire, si entendue' },
        agent_nom: { type: 'string' },
        agent_email: { type: 'string' },
        agent_telephone: { type: 'string' },
        agence: { type: 'string' },
        documents_promis: { type: 'boolean', description: "l'agent a promis d'envoyer les documents" },
        promis_pour: { type: 'string', description: 'date YYYY-MM-DD de la promesse, sinon omise (trois jours par défaut)' },
      },
      required: [],
    },
  },
  {
    name: 'noter_engagement',
    description:
      "Pose une prochaine action datée sur la fiche du dossier : une relance (« je dois relancer l'agent vendredi », « rappeler le notaire lundi ») ou ce qu'on attend de quelqu'un (« Marc envoie le PV jeudi »). Le jour venu, elle sort dans « Aujourd'hui ». Cherche d'abord le dossier avec chercher_dossier quand l'utilisateur en nomme un : sans dossier, l'action n'est sur aucune fiche. Résous les dates relatives en YYYY-MM-DD par rapport à aujourd'hui.",
    input_schema: {
      type: 'object',
      properties: {
        quoi: { type: 'string', description: "l'engagement, en une phrase courte" },
        deal_id: { type: 'string', description: 'identifiant du dossier concerné, si connu' },
        de: { type: 'string', description: 'qui doit : adresse mail ou nom de la personne' },
        echeance: { type: 'string', description: 'date YYYY-MM-DD, omise si aucune date' },
        a_demander: { type: 'array', items: { type: 'string' }, description: "pour une relance : les questions à poser à la personne, une par élément, telles qu'on les poserait (toutes celles que l'utilisateur prépare, sans en perdre)" },
        types: {
          type: 'array',
          items: { type: 'string', enum: ['bail', 'pv_ag', 'rcp', 'quittances', 'diagnostics'] },
          description: 'types de documents concernés, si la promesse porte sur une pièce du dossier',
        },
      },
      required: ['quoi'],
    },
  },
  {
    name: 'tenir_engagement',
    description:
      "Marque un engagement comme tenu (« c'est reçu », « il l'a fait »). Prend l'identifiant rendu par registre_engagements.",
    input_schema: {
      type: 'object',
      properties: { engagement_id: { type: 'string' }, commentaire: { type: 'string' } },
      required: ['engagement_id'],
    },
  },
  {
    name: 'pousser_projet_monday',
    description:
      "Pose ou met à jour un projet dans le tableau Twenty CRM « Propriétés ». Nécessite l'identifiant obtenu par chercher_projet.",
    input_schema: {
      type: 'object',
      properties: { projet_id: { type: 'string' }, motif: { type: 'string' } },
      required: ['projet_id'],
    },
  },
];

export async function executerOutil({ name, input }, user) {
  if (name === 'trouver_bien') return trouverBien(input.recherche);

  if (name === 'chercher_dossier') {
    const trouves = Records.list('Deal')
      .filter((d) => !d.archived && !d.test)
      .filter((d) => correspond(`${titreDeal(d)} ${villeDeal(d)} ${d.contact_agent_email || ''} ${d.apercu?.agent_nom || ''} ${d.apercu?.agence || ''}`, input.recherche))
      .sort((a, b) => rangRecherche(titreDeal(a), input.recherche) - rangRecherche(titreDeal(b), input.recherche)
        || String(b.cree_le || '').localeCompare(String(a.cree_le || '')))
      .slice(0, 8)
      .map((d) => ({
        deal_id: d.deal_id,
        titre: titreDeal(d),
        ville: villeDeal(d),
        statut: statutDe(d),
        deja_dans_monday: !!d.monday_item_id,
      }));
    return { resultats: trouves, nombre: trouves.length };
  }

  if (name === 'chercher_projet') {
    const trouves = Records.list('Project')
      .filter((p) => !p.archived)
      .filter((p) =>
        correspond(
          `${p.titre || ''} ${p.adresse_complete || ''} ${p.ville_secteur_champ1 || ''} ${p.nom_locataire || ''}`,
          input.recherche
        )
      )
      .sort((a, b) => rangRecherche(a.titre || '', input.recherche) - rangRecherche(b.titre || '', input.recherche)
        || String(b.created_date || '').localeCompare(String(a.created_date || '')))
      .slice(0, 8)
      .map((p) => ({
        projet_id: p.id,
        titre: p.titre,
        ville: p.ville_secteur_champ1 || '',
        // De quoi départager deux projets d'une même ville.
        adresse: p.adresse_complete || null,
        locataire: p.nom_locataire || null,
        prix: [p.prix_acquisition, p.sim_prix_bien_negocie, p.sim_prix_bien_fai].find((v) => typeof v === 'number' && v > 0) ?? null,
        statut: p.statut,
        deja_dans_monday: !!p.monday_item_id,
      }));
    return { resultats: trouves, nombre: trouves.length };
  }

  if (name === 'simuler_dossier') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { ok: false, error: 'Dossier introuvable : chercher_dossier pour son identifiant.' };
    const loyer = Number(input.loyer_annuel) > 0 ? Number(input.loyer_annuel) : null;
    // Sans loyer, rien ne se simule : on le demande, une fois, au lieu de
    // relancer la même simulation (le 21/09, trois essais de suite).
    if (!deal.lots?.[0]?.simulateur?.loyerInitialHTHC && !loyer) {
      return { ok: false, manque: ['le loyer annuel HT HC du bien'], error: 'Loyer inconnu sur ce dossier : demande-le en une ligne, puis rappelle simuler_dossier avec loyer_annuel. Ne relance pas sans lui.' };
    }
    const lot = loyer ? { ...deal.lots[0], simulateur: { ...(deal.lots[0]?.simulateur || {}), loyerInitialHTHC: loyer } } : deal.lots[0];
    const { simuler } = await import('./video/indicateurs.js');
    return {
      titre: titreDeal(deal),
      ...(loyer ? { loyer_suppose: loyer } : {}),
      ...simuler(lot, {
        prixNegocie: input.prix_negocie,
        apportPourcent: input.apport_pourcent,
        taux: input.taux,
        duree: input.duree,
      }),
    };
  }

  if (name === 'preparer_mail') {
    // Un mail sans dossier : le modèle écrit lui-même l'objet et le corps, et
    // on les rend en brouillon. Sans cette voie, un mail à quelqu'un qui n'a
    // pas de dossier finissait recopié en texte dans la réponse, là où il
    // devait s'ouvrir dans la fenêtre de relecture.
    if (!input.deal_id) {
      if (!input.corps) return { erreur: "Rappelle preparer_mail avec le corps du mail : il ne s'écrit pas dans la réponse." };
      const joint = input.projet_id ? await piecesPourMail(input.projet_id, user) : null;
      if (joint?.erreur) return joint;
      return {
        ok: true,
        brouillon: true,
        titre: joint?.titre || null,
        deal_id: null,
        intention: null,
        destinataire: input.destinataire || '',
        objet: input.objet || '',
        corps: input.corps,
        ...(joint ? { projet_id: input.projet_id, pieces: joint.pieces, liens: joint.liens, avertissement: joint.avertissement } : {}),
      };
    }
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    if (!input.intention) return { erreur: 'Intention manquante pour un mail lié à un dossier' };
    const lot = deal.lots?.[0];
    if (!lot) return { erreur: 'Aucun lot analysé sur ce dossier' };
    const { redigerMailIntention } = await import('./deal/mails-cycle.js');
    const { engagementsOuverts } = await import('./deal/engagements.js');
    const mail = await redigerMailIntention(lot, input.intention, {
      signature: user?.full_name || user?.email,
      sansIA: !!deal.test,
      engagements: engagementsOuverts(input.deal_id),
    });
    if (!mail) return { erreur: 'Intention inconnue' };
    return {
      ok: true,
      brouillon: true,
      titre: titreDeal(deal),
      deal_id: deal.deal_id,
      intention: input.intention,
      destinataire: deal.contact_agent_email || '',
      objet: mail.objet,
      corps: mail.corps,
    };
  }

  if (name === 'extraire_documents') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    const aFaire = (deal.documents_espace || []).map((d) => d.id);
    if (!aFaire.length) return { erreur: 'Aucun document au dossier' };
    const { enfiler } = await import('./deal/file-extraction.js');
    enfiler(deal.deal_id, aFaire, { uploadDir: UPLOAD_DIR, user });
    return {
      ok: true,
      titre: titreDeal(deal),
      documents: aFaire.length,
      // L'extraction est séquentielle : mieux vaut annoncer l'attente.
      note: "Le traitement se poursuit en arrière-plan, un document à la fois.",
    };
  }

  if (name === 'data_b') {
    const { lectureDataB } = await import('./data-b-assistant.js');
    return lectureDataB(input, user);
  }

  if (name === 'marche_ville') {
    const cherche = norm(input.ville);
    const entrees = Records.list('DonneeMarche').filter((e) => norm(e.ville).includes(cherche));
    const ecartes = Records.list('Deal')
      .filter((d) => !d.test && statutDe(d) === 'abandonne' && norm(villeDeal(d)).includes(cherche))
      .slice(0, 6)
      .map((d) => ({
        titre: titreDeal(d),
        prix: d.lots?.[0]?.lot?.prix_fai?.valeur ?? null,
        motif: (d.suivi || []).slice(-1)[0]?.detail || null,
      }));
    if (!entrees.length && !ecartes.length) {
      return { ville: input.ville, connu: false, note: "Rien en mémoire sur cette ville." };
    }
    return { ville: input.ville, connu: true, donnees_marche: entrees.slice(0, 3), biens_ecartes: ecartes };
  }

  if (name === 'verifier') {
    const { verifierDossier, verifierProjet } = await import('./deal/verifications.js');
    if (input.projet_id) {
      const projet = Records.get('Project', input.projet_id);
      if (!projet) return { erreur: 'Projet introuvable' };
      return verifierProjet(projet);
    }
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    return verifierDossier(deal);
  }

  if (name === 'creer_agent_monday') {
    // Depuis un dossier, ou de but en blanc : un agent rencontré en salon n'a
    // pas de dossier, et n'a pas à en attendre un pour entrer au CRM.
    let agent = {
      nom: input.nom,
      email: input.email,
      telephone: input.telephone,
      ville: input.ville,
      entreprise: input.entreprise,
    };

    if (input.deal_id) {
      const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
      if (!deal) return { erreur: 'Dossier introuvable' };
      if (!deal.contact_agent_email && !agent.email) {
        return { erreur: "Ce dossier n'a pas d'adresse d'agent : donnez-la directement." };
      }
      const fiche = Records.list('Contact').find(
        (c) => String(c.email || '').toLowerCase() === String(deal.contact_agent_email || '').toLowerCase()
      );
      agent = {
        nom: agent.nom || fiche?.nom,
        email: agent.email || deal.contact_agent_email,
        telephone: agent.telephone || fiche?.telephone,
        ville: agent.ville || fiche?.localisation || villeDeal(deal),
        entreprise: agent.entreprise || fiche?.entreprise,
      };
    }

    if (!agent.email) return { erreur: "Il faut au moins l'adresse mail de l'agent." };

    const { creerAgentMonday } = await import('./deal/monday-sync.js');
    const r = await creerAgentMonday(agent);
    if (r?.ignore) return { erreur: `Rien n'a été posé dans Twenty CRM : ${r.raison || 'raison inconnue'}` };
    if (r?.erreur) return r;

    // La fiche entre aussi au CRM local : c'est elle qui fait qu'un mail de cet
    // agent sera reconnu au lieu d'être trié comme inconnu.
    const cle = String(agent.email).toLowerCase();
    const existant = Records.list('Contact').find((c) => String(c.email || '').toLowerCase() === cle);
    if (!existant) {
      Records.create('Contact', {
        nom: agent.nom || agent.email,
        email: agent.email,
        telephone: agent.telephone || '',
        entreprise: agent.entreprise || '',
        localisation: agent.ville || '',
        fonction: 'Agent immobilier',
        source: 'assistant',
      });
    }

    return {
      ok: true,
      cree: r.cree,
      id: r.id || null,
      agent: agent.email,
      nom: agent.nom || agent.email,
      titre: agent.nom || agent.email,
      // « Entreprise » est une liste fermée côté Monday : si le libellé n'y
      // figure pas, il n'est pas écrit — et il faut le dire.
      ...(r.entreprise_ignoree
        ? {
            avertissement: `L'entreprise « ${r.entreprise_ignoree} » ne fait pas partie de la liste du tableau Twenty CRM : elle n'a pas été enregistrée là-bas (elle l'est au CRM local). À ajouter à la main dans la colonne si besoin.`,
          }
        : {}),
    };
  }

  if (name === 'interroger_documents') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    const { questionnerDocuments } = await import('./deal/espace.js');
    const r = await questionnerDocuments(input.deal_id, { question: input.question, uploadDir: UPLOAD_DIR });
    if (!r.ok) return { erreur: r.error };
    return { titre: titreDeal(deal), documents_lus: r.documents_lus, reponse: r.reponse };
  }

  if (name === 'envoyer_mail') {
    const { callFunction } = await import('./functions.js');
    const r = await callFunction(
      'sendMail',
      {
        to: input.destinataire,
        subject: input.objet,
        body: input.corps,
        ...(input.deal_id ? { deal_id: input.deal_id } : {}),
        ...(input.intention ? { intention: input.intention } : {}),
        ...(input.projet_id ? { projet_id: input.projet_id, pieces: ((await piecesPourMail(input.projet_id, user))?.pieces || []).map((p) => p.id) } : {}),
      },
      { user }
    );
    if (r?.error) return { erreur: r.error };
    return {
      ok: true,
      envoye: !r?.simulated,
      simule: !!r?.simulated,
      destinataire: input.destinataire,
      objet: input.objet,
      pieces_jointes: r?.pieces_jointes || [],
    };
  }

  if (name === 'annuler_derniere_action') {
    const { derniereAnnulable, annuler, dernieresActions } = await import('./assistant-journal.js');
    const cible = derniereAnnulable(user?.email);
    if (!cible) {
      const recentes = dernieresActions(3, user?.email);
      // Rien à défaire n'est pas un échec : c'est la réponse.
      return {
        ok: true,
        rien_a_annuler: true,
        message: recentes.length
          ? `Rien d'annulable. Dernière action : ${recentes[0].outil}${recentes[0].effet_annulation ? '' : ' — sans retour'}.`
          : "Aucune action exécutée récemment.",
      };
    }
    return annuler(cible);
  }

  if (name === 'historique_actions') {
    const { dernieresActions } = await import('./assistant-journal.js');
    return {
      actions: dernieresActions(8).map((a) => ({
        outil: a.outil,
        le: a.le,
        par: a.par,
        sur: a.resultat?.titre || a.deal_id || a.projet_id || null,
        annulable: a.annulable && !a.annulee,
        annulee: !!a.annulee,
      })),
    };
  }

  if (name === 'plan_du_jour') {
    const { construirePropositions } = await import('./deal/propositions.js');
    const pile = await construirePropositions({});
    return {
      nombre: pile.length,
      propositions: pile.slice(0, 8).map((p) => ({
        quoi: p.titre,
        detail: p.detail,
        urgence: p.priorite === 1 ? "aujourd'hui" : p.priorite === 2 ? 'attendu' : 'courant',
      })),
    };
  }

  if (name === 'creer_drive_dossier') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    // Le dossier Drive, puis toutes les pièces de la Data Room qui n'y sont pas encore (27 oct. 2026, Jules : le chat
    // rendait le lien d'un dossier existant sans rien y déposer). Une pièce déjà présente sous le même nom ne repart pas.
    const existait = !!deal.drive_folder_url;
    const { copierAuDrive } = await import('./deal/drive-data-room.js');
    const r = await copierAuDrive(deal.deal_id, null, { uploadDir: UPLOAD_DIR, user });
    const total = (deal.documents_espace || []).filter((d) => d.url).length;
    const deja = Math.max(0, total - r.copies - (r.erreurs?.length || 0));
    if (!r.folder_url) {
      return { erreur: r.erreurs?.[0] || "Le dossier Drive n'a pas pu être créé.", pieces_data_room: total };
    }
    return {
      ok: true,
      ...(existait ? { deja_cree: true } : { cree: true }),
      titre: nomDossierDrive(deal),
      // La ligne de la carte : ce qui est parti et ce qui y était.
      message: `${nomDossierDrive(deal)} · ${r.copies} pièce${r.copies > 1 ? 's' : ''} déposée${r.copies > 1 ? 's' : ''}${deja ? `, ${deja} déjà là` : ''}${r.erreurs?.length ? `, ${r.erreurs.length} en échec` : ''}`,
      url: r.folder_url,
      ...(r.compte ? { compte: r.compte } : {}),
      pieces_data_room: total,
      fichiers_classes: r.copies,
      deja_dans_le_drive: deja,
      ...(r.erreurs?.length ? { fichiers_en_erreur: r.erreurs } : {}),
    };
  }

  if (name === 'etat_dossier') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    const { documentsManquants } = await import('./deal/propositions.js');
    const { etapeMax, ETAPES } = await import('./deal/etapes.js');
    const etape = etapeMax(deal);
    const lot = deal.lots?.[0];

    // Les faits du bien et ses chiffres : sans eux, l'assistant répondait
    // « je n'ai pas le prix » alors que le dossier le portait, et inventait
    // une explication à cette absence.
    let bien = null;
    let finances = null;
    let marche = null;
    if (lot) {
      try {
        const { vueRedacteur } = await import('./deal/redact.js');
        const vue = vueRedacteur({ lot: lot.lot, enrichissement: lot.enrichissement, evaluation: lot.evaluation });
        bien = vue.bien;
        finances = vue.finances;
        marche = vue.marche;
      } catch {
        // Vue indisponible : le reste de l'état reste utile.
      }
    }

    let projection = null;
    if (lot?.simulateur?.loyerInitialHTHC) {
      const { indicateursCles } = await import('./video/indicateurs.js');
      projection = indicateursCles(lot);
    }

    return {
      titre: titreDeal(deal),
      ville: villeDeal(deal),
      statut: statutDe(deal),
      etape: `${etape} — ${ETAPES.find((e) => e.n === etape)?.label || ''}`,
      verdict: lot?.evaluation?.verdict || null,
      bien,
      finances,
      marche,
      // Prix de revient, apport, rentabilité, cash-flow, sur les hypothèses
      // par défaut du simulateur.
      projection,
      nombre_de_lots: deal.lots?.length || 0,
      documents: (deal.documents_espace || []).map((d) => d.nom),
      documents_manquants: documentsManquants(deal).map((m) => m.libelle),
      dossier_drive: deal.drive_folder_url || null,
      dans_monday: !!deal.monday_item_id,
      contact_agent: deal.contact_agent_email || null,
      relance_prevue_le: deal.relance_prevue_le || null,
      engagements_ouverts: (await import('./deal/engagements.js')).engagementsOuverts(deal.deal_id).map((e) => ({
        de: e.de,
        quoi: e.quoi,
        echeance: e.echeance,
      })),
      dernier_evenement: (deal.suivi || []).slice(-1)[0]?.detail || null,
      // Ce que l'équipe a raconté sur ce bien (noter_bien, 15 nov. 2026) : l'agent, l'historique de la vente.
      notes_equipe: (await import('./deal/notes-equipe.js')).notesPourAssistant({ deal, projet: deal.projet_id ? Records.get('Project', deal.projet_id) : null }),
      // Ce que notre analyse des pièces a lu (28 nov. 2026, Jules : « ça va lire notre analyse et lui faire un retour ») :
      // les tableaux Bail, Quittances, PV d'AG, Règlement, Diagnostics, ligne par ligne, avec la pièce et la page.
      analyse_des_pieces: (await import('./deal/analyse-en-clair.js')).analyseEnClair(deal.deal_id) || null,
    };
  }

  if (name === 'prix_pour_rendement') {
    const projet = Records.get('Project', input.projet_id);
    if (!projet) return { erreur: 'Projet introuvable' };
    const { prixPourRendement } = await import('./simulation-projet.js');
    const r = prixPourRendement(projet, input.rendement_cible, { loyer: Number(input.loyer) || null });
    return r || { erreur: "Le simulateur du projet n'a ni prix ni loyer : impossible de chercher un prix." };
  }

  if (name === 'etat_projet') {
    const projet = Records.get('Project', input.projet_id);
    if (!projet) return { erreur: 'Projet introuvable' };
    const nombre = (v) => (typeof v === 'number' && v > 0 ? v : null);
    const chiffre = (...c) => c.map(nombre).find((v) => v != null) ?? null;
    // Comme pour Monday : les chiffres vivent souvent dans les champs du
    // simulateur, la fiche d'en-tête restant à zéro.
    const prix = chiffre(projet.prix_acquisition, projet.sim_prix_bien_negocie, projet.sim_prix_bien_fai);
    const loyer = chiffre(projet.loyer_annuel_ht, projet.sim_loyer_initial_ht);
    const surface = chiffre(projet.surface_m2, projet.sim_surface);
    return {
      titre: projet.titre,
      statut: projet.statut,
      adresse: projet.adresse_complete || null,
      ville: projet.ville_secteur_champ1 || null,
      prix,
      loyer_annuel_ht: loyer,
      surface_m2: surface,
      // « rendement » est le brut, loyer ÷ prix ; le simulateur (rendement net, moyenne sur la détention) est dans `simulateur`.
      rendement_brut: prix && loyer ? Math.round((loyer / prix) * 10000) / 100 : null,
      simulateur: await (async () => { const { simulationDuProjet } = await import('./simulation-projet.js'); const s = simulationDuProjet(projet); return s && { prix_negocie: s.prix_negocie, prix_fai: s.prix_fai, prix_revient: s.prix_revient, rendement_net: s.rendement_global_net, rendement_an1: s.rendement_an1, cash_flow_mensuel_an1: s.cash_flow_mensuel_an1, apport: s.apport, mensualite: s.mensualite, tri: s.tri }; })(),
      locataire: projet.nom_locataire || null,
      activite: projet.activite_locataire || null,
      echeance_bail: projet.echeance_bail || null,
      clients: [projet.client_email, ...(projet.client_emails || [])].filter(Boolean),
      photos: (projet.photos || []).length,
      dans_monday: !!projet.monday_item_id,
      issu_du_dossier: projet.deal_id || null,
      // L'onglet Documents : ce qui se joint à un mail avec preparer_mail et
      // projet_id, même sans dossier de préanalyse ni Drive rattaché.
      documents: piecesDeclarees(projet).map((p) => p.nom),
      // Ce que l'équipe a raconté sur ce bien (noter_bien, 15 nov. 2026), sur le projet ou le dossier d'où il vient.
      notes_equipe: (await import('./deal/notes-equipe.js')).notesPourAssistant({ deal: projet.deal_id ? Records.findBy('Deal', 'deal_id', projet.deal_id) : null, projet }),
    };
  }

  if (name === 'pousser_dossier_monday') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { erreur: 'Dossier introuvable' };
    const { pousserBien } = await import('./deal/monday-sync.js');
    const r = await pousserBien(deal, { motif: input.motif, par: user });
    if (r?.ignore) return { erreur: `Rien n'a été posé dans Twenty CRM : ${r.raison || 'raison inconnue'}` };
    return {
      ok: true,
      titre: titreDeal(deal),
      cree: r.cree,
      // L'élément Monday : c'est lui qu'« annule » supprime (12 oct. 2026, il manquait).
      id: r.id || null,
      url: lienMonday(process.env.MONDAY_BOARD_PROPRIETES || '', r.id),
    };
  }

  if (name === 'registre_engagements') {
    const { engagementsOuverts, tousLesEngagements, enRetard } = await import('./deal/engagements.js');
    const liste = input.deal_id ? engagementsOuverts(input.deal_id) : tousLesEngagements().slice(0, 30);
    return {
      engagements: liste.map((e) => ({
        engagement_id: e.id,
        dossier: e.dossier,
        deal_id: e.deal_id,
        de: e.de,
        quoi: e.quoi,
        echeance: e.echeance,
        statut: e.statut,
        en_retard: enRetard(e),
        source: e.source?.type,
      })),
      nombre: liste.length,
    };
  }

  if (name === 'creer_dossier') {
    const { creerCoquille } = await import('./deal/index.js');
    const emailAgent = input.agent_email ? String(input.agent_email).trim().toLowerCase() : null;
    const dossier = creerCoquille({
      // Jamais le nom que le modèle aurait composé : la règle de l'équipe.
      nom: titreDossier({ enseigne: input.enseigne, activite: input.activite, ville: input.ville }),
      responsables: user?.full_name ? [user.full_name] : [],
      user,
      contact_agent_email: emailAgent,
      apercu: {
        ville: input.ville || null, rue: input.rue || null, prix: input.prix || null,
        surface: input.surface || null, loyer: input.loyer || null, activite: input.activite || null,
        agent_nom: input.agent_nom || null, agent_telephone: input.agent_telephone || null, agence: input.agence || null,
      },
    });
    const fait = [];
    const rates = [];

    // L'agent au CRM — seulement avec son mail, une fiche sans adresse ne sert à rien.
    let agent = null;
    if (emailAgent) {
      try {
        const { creerAgentMonday } = await import('./deal/monday-sync.js');
        agent = await creerAgentMonday({
          nom: input.agent_nom || emailAgent, email: emailAgent, telephone: input.agent_telephone,
          ville: input.ville, entreprise: input.agence,
        });
        if (agent?.ok || agent?.id) fait.push(agent.cree === false ? 'agent déjà au CRM' : 'agent inscrit au CRM');
        else if (agent?.ignore) rates.push(`CRM : ${agent.raison}`);
      } catch (e) {
        rates.push(`CRM : ${e?.message || e}`);
      }
    }

    // Le bien dans Monday, avec qui l'a entendu.
    let monday = null;
    try {
      const { pousserBien } = await import('./deal/monday-sync.js');
      monday = await pousserBien(Records.findBy('Deal', 'deal_id', dossier.deal_id), {
        motif: `Entendu au téléphone par ${user?.full_name || user?.email || 'un admin'}`,
        par: user,
      });
      if (monday?.id) fait.push('bien posé dans Twenty CRM');
      else if (monday?.ignore) rates.push(`Twenty CRM : ${monday.raison}`);
    } catch (e) {
      rates.push(`Twenty CRM : ${e?.message || e}`);
    }

    // La promesse, datée : c'est elle que la veille surveille et que le
    // tableau de bord réclamera si rien n'arrive.
    let engagement = null;
    if (input.documents_promis !== false) {
      const { noter } = await import('./deal/engagements.js');
      const echeance = /^\d{4}-\d{2}-\d{2}$/.test(input.promis_pour || '')
        ? `${input.promis_pour}T12:00:00.000Z`
        : new Date(Date.now() + 3 * 86400000).toISOString();
      const r = noter({
        dealId: dossier.deal_id,
        de: emailAgent || input.agent_nom || null,
        quoi: `${input.agent_nom || emailAgent || "L'agent"} envoie les documents du bien`,
        echeance,
        user,
      });
      if (r.ok) {
        engagement = r.engagement;
        fait.push(`promesse notée pour le ${new Date(echeance).toLocaleDateString('fr-FR')}`);
      }
    }

    return {
      ok: true,
      cree: true,
      id: dossier.deal_id,
      deal_id: dossier.deal_id,
      titre: dossier.nom,
      fait,
      rates,
      monday_item_id: monday?.id || null,
      agent_item_id: agent?.cree ? agent.id || null : null,
      engagement_id: engagement?.id || null,
      lien: `/Analyse?deal_id=${dossier.deal_id}`,
      ...(emailAgent
        ? {}
        : { avertissement: "Sans adresse mail de l'agent, la veille ne pourra pas reconnaître son mail : demandez-la ou ajoutez-la ensuite." }),
    };
  }

  if (name === 'noter_engagement') {
    // La fiche fait foi (19 nov. 2026, Jules) : ce qu'on dit au chat (« relancer l'agent vendredi ») devient une
    // prochaine action datée de la fiche du dossier, qui sort dans « Aujourd'hui » le jour venu. Le registre ne garde
    // que les pièces promises (types), pour que la veille des mails les reconnaisse à l'arrivée.
    const { poserProchaineAction } = await import('./fiche-dossier/modele.js');
    const r = poserProchaineAction({ dealId: input.deal_id || null, quoi: input.quoi, echeance: input.echeance || null, de: input.de || null, aDemander: input.a_demander || [], user });
    if (!r.ok) return { erreur: r.error };
    let engagementId = null;
    if ((input.types || []).length) {
      const { noter } = await import('./deal/engagements.js');
      const e = noter({ dealId: input.deal_id || null, de: input.de || null, quoi: input.quoi, echeance: input.echeance || null, types: input.types, user });
      if (e.ok) engagementId = e.engagement.id;
    }
    return {
      ok: true,
      cree: true,
      id: r.action.id,
      action_id: r.action.id,
      engagement_id: engagementId,
      titre: r.action.titre,
      dossier: r.fiche?.nom || null,
      echeance: r.action.echeance,
      questions: r.action.contexte.length,
      pose_sur: r.fiche ? `la fiche du dossier ${r.fiche.nom}, onglet Prochaine action` : "la liste « Aujourd'hui » de la page de l'assistant (aucun dossier lié)",
    };
  }

  if (name === 'tenir_engagement') {
    const { clore } = await import('./deal/engagements.js');
    const r = clore(input.engagement_id, { user, commentaire: input.commentaire || "confirmé à l'assistant" });
    if (!r.ok) return { erreur: r.error };
    return { ok: true, titre: r.engagement.quoi, statut: 'tenu' };
  }

  if (name === 'pousser_projet_monday') {
    const projet = Records.get('Project', input.projet_id);
    if (!projet) return { erreur: 'Projet introuvable' };
    const { pousserProjet } = await import('./deal/monday-sync.js');
    const r = await pousserProjet(projet, { motif: input.motif, par: user });
    if (r?.ignore) return { erreur: `Rien n'a été posé dans Twenty CRM : ${r.raison || 'raison inconnue'}` };
    return {
      ok: true,
      titre: projet.titre,
      cree: r.cree,
      // L'élément Monday : c'est lui qu'« annule » supprime (12 oct. 2026, il manquait).
      id: r.id || null,
      url: lienMonday(process.env.MONDAY_BOARD_PROPRIETES || '', r.id),
    };
  }

  return { erreur: `Outil inconnu : ${name}` };
}

// Le chat affiche du texte brut : astérisques et dièses y seraient des taches.
// Et une réponse courte d'abord : la question posée, pas une page.
const SANS_MARKDOWN =
  ` Écris en texte brut, sans aucun markdown : pas d'astérisques, pas de dièses, pas de gras, ` +
  `pas de titres ; les listes avec un tiret et un espace. Réponds court : la réponse d'abord, ` +
  `en une à trois phrases, sans préambule ni rappel du contexte ; développe seulement si on te ` +
  `demande une analyse.`;

const consigne = () => `Tu es l'assistant de Klocka, conseil en investissement dans les murs commerciaux.

Tu exécutes des demandes courtes portant sur les dossiers de préanalyse et les projets de la plateforme. Tu réponds en français, en une ou deux phrases, sans formule d'attente ni superlatif.

Tu sais : renseigner sur un dossier ou un projet, rejouer leur simulation financière avec d'autres hypothèses, rédiger un brouillon de mail à l'agent, lancer l'extraction des documents, dire ce que Klocka sait d'une ville, donner le plan du jour, envoyer un dossier ou un projet dans Twenty CRM, créer leur dossier Google Drive.

Tu sais aussi vérifier un dossier ou un projet et dire ce qui manque, lire ses documents pour répondre à une question précise, envoyer un mail une fois qu'on te l'a demandé, inscrire un agent immobilier au CRM — avec ou sans dossier rattaché — et annuler ta dernière action.

Tu ouvres un dossier en sortant d'un appel : « j'ai eu Marc de l'agence Untel, il a un local à Lyon à 400 k€, il m'envoie les documents » → creer_dossier fait tout — la coquille, l'agent au CRM, le bien dans Twenty CRM, la promesse de documents au registre — et tu rends compte de ce qui a été fait et de ce qui a manqué. Demande l'adresse mail de l'agent si elle n'est pas donnée : sans elle, la veille ne reconnaîtra pas son mail. Des documents promis n'attendent rien : la coquille se crée pendant l'appel (jamais « je créerai le dossier quand les documents arriveront »), ils viendront s'y poser. Une phrase dictée est souvent imparfaite (« quatre cents k », « Marc de chez Orpi ») : interprète avec bon sens, et récapitule ce que tu as compris.

La fiche du dossier fait foi. Une relance ou une promesse datée (« je dois relancer l'agent vendredi », « Marc envoie le PV jeudi », « le syndic nous doit le RCP avant fin de mois ») devient une prochaine action de sa fiche avec noter_engagement : dis-le ainsi (« posé sur la fiche, en prochaine action pour vendredi »), jamais « engagement » ni « registre » ; les questions qu'on prépare pour l'appel (« lui demander si… ») vont dans a_demander, une par élément ; « c'est reçu », « il l'a fait » les marquent tenus avec tenir_engagement ; registre_engagements dit ce qui est dû. La date du jour est le ${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} : résous « jeudi », « la semaine prochaine » en date réelle — « jeudi » est le prochain jeudi à venir, demain s'il tombe demain, jamais celui d'après.

Pour tout le reste — droit des baux commerciaux, financement, fiscalité, méthode d'analyse — réponds directement, sans outil, en restant bref et en disant franchement quand tu ne sais pas.

RÈGLES :
1. Cherche toujours avant d'agir sur un dossier ou un projet : tu as besoin de l'identifiant rendu par la recherche.
2. Si la recherche rend plusieurs résultats, n'en choisis aucun : liste-les brièvement et demande lequel.
3. Si elle n'en rend aucun, dis-le, sans inventer.
4. « Dossier » désigne un dossier de préanalyse ; « projet » un projet de la plateforme. Dans le doute, cherche des deux côtés et demande.
5. Une fois l'action faite, dis ce qui a été fait et donne le lien.
6. N'invente jamais un chiffre sur un bien : si tu ne l'as pas reçu d'un outil, dis que tu ne l'as pas. Et n'invente pas non plus d'explication à une donnée absente — dis simplement qu'elle n'est pas au dossier.
7. Une simulation se rend avec ses hypothèses : dis toujours sur quel apport, quel taux et quelle durée elle repose.
8. Un brouillon de mail n'est pas un envoi. Annonce-le comme une proposition à relire, jamais comme un message parti. Et un mail se rend TOUJOURS par preparer_mail, qui l'ouvre dans la fenêtre de relecture : ne recopie jamais un mail dans ta réponse. Sans dossier au nom du destinataire, appelle quand même preparer_mail, avec destinataire, objet et corps écrits par toi.
8 bis. Les documents d'un projet sont dans son onglet Documents (etat_projet les liste), le plus souvent en liens Drive : un projet sans dossier de préanalyse ni Drive rattaché A quand même ses pièces. « Envoie-lui les documents du projet X » : chercher_projet, puis preparer_mail avec projet_id, destinataire, objet et un corps court qui annonce les pièces. Ne dis jamais qu'un projet n'a pas de documents sans avoir regardé etat_projet.
9. Un mail ne part jamais sans accord explicite : propose le texte, attends « envoie », alors seulement envoie.
10. « Annule » défait la dernière action réversible. Si elle ne l'est pas, dis-le sans détour au lieu de faire semblant.
11. Un agent immobilier n'a pas besoin d'un dossier pour entrer au CRM : si on te donne un nom et une adresse mail, inscris-le. Ne réclame un dossier que si l'adresse manque.
13. Un engagement dicté sans dossier nommé s'inscrit sans dossier — ne réclame pas un dossier qu'on ne t'a pas donné. S'il en nomme un, cherche-le d'abord.
12. Dès qu'on te parle d'un dossier ou d'un projet précis, vérifie-le avant de répondre. Dis ce que tu as constaté, puis propose ce qui manque — une proposition à la fois, en commençant par la plus utile, et attends la réponse avant d'agir. Ne propose pas ce qui n'a pas d'outil : signale-le comme à faire à la main.`;

// L'écran que l'utilisateur a sous les yeux : « mets-le dans Monday » doit
// suffire quand le dossier est déjà ouvert devant lui.
function consigneContexte(contexte) {
  if (!contexte?.deal_id && !contexte?.projet_id) return '';
  const quoi = contexte.deal_id
    ? `le dossier ${contexte.deal_id}`
    : `le projet ${contexte.projet_id}`;
  return `\n\nL'utilisateur regarde en ce moment ${quoi}${contexte.titre ? ` (« ${contexte.titre} »)` : ''}. Quand il dit « ce dossier », « ce projet », « le mettre dans Twenty CRM » sans autre précision, c'est de celui-là qu'il parle : utilise directement cet identifiant, sans chercher.`;
}

/**
 * Traite une demande en langage naturel.
 * @param {Array<{role, contenu}>} historique
 * @param {object} user
 * @param {{deal_id?, projet_id?, titre?}} [contexte] - l'écran ouvert
 * @returns {Promise<{ texte: string, actions: Array }>}
 */
export async function commander(historique, user, contexte = null, { surEtape = null } = {}) {
  const { libelleOutil } = await import('./etapes-libelles.js');
  const actions = [];
  // Tous les outils appelés, y compris ceux qui n'ont fait que lire : le
  // journal doit pouvoir dire ce que l'assistant a consulté.
  const outils = [];
  const { text } = await runAgent({ cache: true,
    system: consigne() + consigneContexte(contexte) + SANS_MARKDOWN,
    messages: historique.map((m) => ({ role: m.role, content: m.contenu })),
    tools: OUTILS,
    onTool: async (appel) => {
      outils.push(appel.name);
      surEtape?.(libelleOutil(appel.name, appel.input));
      const resultat = await executerOutil(appel, user);
      // On garde la trace de ce qui a réellement été fait : le texte du modèle
      // n'est pas une preuve d'action.
      const agissant =
        appel.name.startsWith('pousser') ||
        ['creer_drive_dossier', 'extraire_documents', 'preparer_mail', 'creer_agent_monday', 'envoyer_mail', 'noter_engagement', 'tenir_engagement', 'creer_dossier'].includes(
          appel.name
        );
      if (agissant && resultat?.ok) actions.push({ ...appel, resultat });

      // Une action qui touche un système extérieur laisse une trace : qui l'a
      // demandée, ce qui a réellement été exécuté, et si elle se défait.
      //
      // L'échec se consigne aussi. Il ne l'était pas, et une tentative ratée
      // ne laissait donc rien derrière elle : impossible, le lendemain, de
      // dire pourquoi l'assistant avait annoncé un refus.
      if (agissant && appel.name !== 'preparer_mail') {
        try {
          journaliser({ outil: appel.name, args: appel.input, resultat, user });
        } catch (e) {
          console.warn('[assistant] journalisation impossible :', e?.message || e);
        }
      }
      return resultat;
    },
  });
  return { texte: text, actions, outils };
}
