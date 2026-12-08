// AK, l'agent : une phrase du chat devient une action sur la plateforme.
//
// Le fond est celui de l'assistant de commande (assistant-commande.js) : les
// mêmes outils, le même principe — le modèle traduit, le code agit. AK y
// ajoute ce que l'équipe lui demande dans le groupe : créer le projet d'un
// dossier, lancer K-Data et ranger le résultat dans le dossier, sortir la
// préz bancaire d'un projet. Et sa personnalité, qui est celle du document
// écrit par Jules (consigne.md), pris tel quel.
//
// Les mails : AK en prépare le texte. Celui de l'agent d'un dossier
// (mail_agent) part seulement quand la personne qui l'a lu en entier dans le
// chat répond « envoie » ; c'est la veille qui l'envoie, pas le modèle.
// L'outil d'envoi de l'assistant reste exclu : rien ne part sans avoir été lu.

import { effortDuChat } from './effort.js';
import { designActif } from './design.js';
import { auBanc, SIMULES_AK, simule } from './banc/garde.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Records, Conversations, Meta, CHEMIN_UPLOADS } from '../db.js';
import { runAgent, provider } from '../llm.js';
import { OUTILS as OUTILS_ASSISTANT, executerOutil as executerOutilAssistant } from '../assistant-commande.js';
import { journaliser, estEchec } from '../assistant-journal.js';
import { APP_URL_PROD } from '../contexte.js';
import { QUESTIONS, valeursParDefaut } from '../kdata-questions.js';
import { CLES_OUTILS, lancerAnalyses, ranger, lienDe } from '../kdata.js';
import { COMPTE } from './chat.js';
import { chercherAgents, verifierRenta, chercherBiens, lirePiece, chercherCibles, lancerAlx, boiteRecue, lireMail, mailsDuDossier, chercherSurLeDrive, rangerSurLeDrive, bloquerRendezVous, agendaDuJour, titreCourt, nommer, faireTout, deposerMail } from './outils.js';
import { leconsPourConsigne, souvenirsPourConsigne, retenir, oublier, souvenirs, preferencesDe } from './lecons.js';
import { reglesPourConsigne } from './regles.js';

const AGENT = 'ak';
// Seize messages de mémoire : au-delà, chaque demande relit un roman qu'elle
// paie, pour un chat où l'on parle d'une chose à la fois.
const MAX_MESSAGES = 16;
// AK peut tourner sur un modèle moins cher que le reste de la plateforme :
// il traduit des phrases courtes en appels d'outils, ce n'est pas la lecture
// d'un bail. Vide : le modèle de la configuration.
export const MODELE = (process.env.AK_MODELE || '').trim() || null;
export { effortDuChat } from './effort.js';
const ici = path.dirname(fileURLToPath(import.meta.url));
const APP_URL = APP_URL_PROD || 'http://localhost:5173';

/** Le document de Jules, mot pour mot. */
export const CONSIGNE = fs.readFileSync(path.join(ici, 'consigne.md'), 'utf8');

// Le document se relit dès qu'il change sur le disque : une retouche
// enregistrée vaut au message suivant, sans redémarrer le serveur.
const CHEMIN_CONSIGNE = path.join(ici, 'consigne.md');
let consigneLue = { texte: CONSIGNE, modifie: 0 };
export function consigneActuelle() {
  try {
    const modifie = fs.statSync(CHEMIN_CONSIGNE).mtimeMs;
    if (modifie !== consigneLue.modifie) consigneLue = { texte: fs.readFileSync(CHEMIN_CONSIGNE, 'utf8'), modifie };
  } catch { /* fichier momentanément illisible : on garde la dernière version lue */ }
  return consigneLue.texte;
}

// Les outils de l'assistant qu'AK reprend. Pas l'envoi de mail : décidé. Pas
// non plus son creer_dossier, qui enchaîne CRM, Monday et promesse de
// documents : dans le chat, « crée un dossier » crée un dossier, rien d'autre.
const EXCLUS = new Set(['envoyer_mail', 'creer_dossier', 'preparer_mail']);
const NOMS_KDATA = { kzoning: 'K-Zoning', kexpertise: 'K-Expertise', kestimation: 'Estimation', kprospective: 'K-Prospective', kfoncier: 'K-Foncier', 'valeur-locative': 'Valeur locative', kvacance: 'K-Vacance', ktransactions: 'K-Transactions' };

// Les types que lisent lire_entite et chercher_entites (server/ak/lecture-generique.js, TYPES).
const TYPES_LECTURE = ['dossier', 'projet', 'presentation', 'loi', 'agent', 'agence', 'liste_agences', 'prospection', 'commerce', 'relance', 'dossier_mandataire', 'proprietaire_mandataire'];

const OUTILS_AK = [
  {
    name: 'creer_dossier',
    description: "Crée un dossier de préanalyse, et rien d'autre : pas de Twenty CRM, pas de CRM, pas de promesse. Ce qu'on sait du bien va dans l'aperçu ; tout est facultatif sauf le nom.",
    input_schema: {
      type: 'object',
      properties: {
        nom: { type: 'string', description: "l'enseigne ou le nom du bien, ex: « Devred », « Ben » ; la ville va dans son champ, le titre final sera « Devred - Firminy »" },
        ville: { type: 'string' }, rue: { type: 'string' },
        prix: { type: 'number', description: 'prix FAI en euros, si donné' },
        surface: { type: 'number', description: 'surface en m², si donnée' },
        loyer: { type: 'number', description: 'loyer annuel HT HC en euros, si donné' },
        activite: { type: 'string' },
        agent_nom: { type: 'string' }, agent_email: { type: 'string' }, agent_telephone: { type: 'string' }, agence: { type: 'string' },
      },
      required: ['nom'],
    },
  },
  {
    name: 'regrouper_dossiers',
    description: "Met plusieurs dossiers existants dans un nouveau dossier à plusieurs lots (« mets le disquaire et le coiffeur rue de Cheverus dans un nouveau dossier ») : chaque lot garde sa pré-analyse, ses pièces et ses chiffres ; les dossiers d'origine sont archivés avec le lien, rien n'est supprimé, leurs mails suivent. Trouver d'abord les dossiers (chercher_dossier), puis regrouper sans redemander quand la demande est claire.",
    input_schema: {
      type: 'object',
      properties: {
        deal_ids: { type: 'array', items: { type: 'string' }, description: 'les deal_id des dossiers à regrouper, deux au moins' },
        nom: { type: 'string', description: 'facultatif ; sinon « Disquaire + Coiffeur - Bordeaux »' },
      },
      required: ['deal_ids'],
    },
  },
  {
    name: 'analyser_fiche',
    description: "Crée un dossier de préanalyse à partir d'une fiche commerciale, d'un teaser ou d'un investment memorandum (« crée ce dossier », « fais la pré-analyse ») : lecture, extraction du bien, synthèse. Seulement quand la fiche est là (jointe, collée ou en image) : sinon demande-la, n'appelle pas l'outil. La fiche est soit une pièce jointe (donner son chemin tel qu'il est donné dans le message), soit collée dans le message lui-même (mettre texte_du_message à vrai : le texte complet du message est pris, inutile de le recopier). Une minute environ.",
    input_schema: { type: 'object', properties: { chemin: { type: 'string', description: 'le chemin de la pièce jointe, tel que donné' }, texte_du_message: { type: 'boolean', description: 'vrai quand la fiche est le texte du message' }, texte: { type: 'string', description: 'la fiche recopiée par toi, quand elle est sur une image (capture d\'un mail, d\'une annonce) : tout ce que tu y lis, sans rien inventer' } } },
  },
  {
    name: 'boite_recue',
    description: "Les mails reçus dans TOUTES les boîtes de l'équipe connectées à Klocka (jules.b@, sourcing@, et celles que chacun connecte depuis le dashboard), pas seulement la tienne : qui, objet, extrait, pièces jointes, et le dossier s'il y en a un. Relevées toutes les cinq minutes par la plateforme. Par défaut les mails pas encore traités ; tous à vrai pour voir aussi ceux déjà rattachés à un dossier (une fiche préanalysée à son arrivée).",
    input_schema: { type: 'object', properties: { limite: { type: 'number' }, tous: { type: 'boolean', description: 'vrai pour voir aussi les mails déjà rattachés à un dossier' } } },
  },
  {
    name: 'lire_mail',
    description: "Le texte complet d'un mail reçu, par son identifiant (boite_recue le donne).",
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'mails_du_dossier',
    description: "Les derniers échanges de mails d'un dossier, reçus et envoyés (« qu'est-ce qu'il dit l'agent de Lorient ? »). Chercher le dossier d'abord.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' } }, required: ['deal_id'] },
  },
  {
    name: 'faire_tout',
    description: "« Prends ce mail, fais tout », « prends ces deux mails et fais tout » : d'un ou plusieurs mails reçus (leurs identifiants, de boite_recue) ou des pièces jointes du message, AK crée le dossier de préanalyse (fiche lue, dossier nommé « Enseigne - Ville » ; un mail qui porte plusieurs fiches donne un dossier par fiche, à annoncer tous avec leur lien), ouvre son dossier Drive avec les pièces d'origine, et lit le marché du bien sur Data-B (valeur locative, cessions de fonds) rangé dans le dossier. Sans rien demander. Les Outils (ex-K-Data) ne partent que si la personne nomme ses outils. Un mail envoyé par quelqu'un de l'équipe ne fait pas de lui l'agent du dossier.",
    input_schema: {
      type: 'object',
      properties: {
        mail_id: { type: 'string', description: 'le mail, de boite_recue' },
        mail_ids: { type: 'array', items: { type: 'string' }, description: 'plusieurs mails : celui qui porte la fiche fait le dossier, les autres y déposent leurs pièces (bail, PV, diagnostics)' },
        chemins: { type: 'array', items: { type: 'string' }, description: 'les pièces jointes du message, à défaut de mail : la première PDF est la fiche' },
        outils: { type: 'array', items: { type: 'string', enum: CLES_OUTILS }, description: 'les Outils (ex-K-Data), seulement si la personne en nomme ; sinon les cessions de fonds Data-B (le loyer se lit sur Equimmox par le Marché, lancé à la création du dossier)' },
      },
    },
  },
  {
    name: 'deposer_mail',
    description: "Dépose les pièces jointes d'un mail reçu (PV d'AG, avis d'échéance, bail, diagnostics) sur un dossier qui existe déjà, et sur son Drive. Pour un mail de compléments qui arrive après la fiche. Chercher le dossier d'abord.",
    input_schema: { type: 'object', properties: { mail_id: { type: 'string', description: 'de boite_recue' }, deal_id: { type: 'string' } }, required: ['mail_id', 'deal_id'] },
  },
  {
    name: 'preanalyser_mail',
    description: "« Préanalyse le mail du glacier », « préanalyse la fiche que je viens de recevoir » : crée le dossier de préanalyse à partir d'un mail reçu (sa fiche jointe, son texte), en tâche de fond. Tu dis que c'est parti ; AK revient tout seul dans le chat avec le dossier créé et son avis. Si le mail a déjà son dossier (préanalysé à l'arrivée), l'avis sur ce dossier est posté tout de suite.",
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'identifiant du mail, de boite_recue' } }, required: ['id'] },
  },
  {
    name: 'chercher_drive',
    description: "Cherche un fichier sur le Drive partagé (« c'est où la préz de Lorient ? »), dans le dossier Drive d'un deal si on le donne, sinon partout.",
    input_schema: { type: 'object', properties: { recherche: { type: 'string' }, deal_id: { type: 'string' } } },
  },
  {
    name: 'ranger_drive',
    description: "Range une pièce jointe du message dans le dossier Drive d'un deal (« range ça dans le dossier de Devred »). Chercher le dossier d'abord ; le dossier Drive est créé s'il n'existe pas.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, chemin: { type: 'string', description: 'le chemin de la pièce jointe, tel que donné' }, nom: { type: 'string' } }, required: ['deal_id', 'chemin'] },
  },
  {
    name: 'bloquer_rdv',
    description: "Pose un rendez-vous dans l'agenda d'équipe (« bloque une visite mardi 14 h à Cannes »). Calcule la date exacte depuis la date du jour donnée dans le message ; une heure par défaut.",
    input_schema: { type: 'object', properties: { titre: { type: 'string' }, debut: { type: 'string', description: 'ISO, ex. 2026-09-29T14:00:00+02:00' }, fin: { type: 'string' }, lieu: { type: 'string' }, description: { type: 'string' } }, required: ['titre', 'debut'] },
  },
  {
    name: 'agenda',
    description: "Les rendez-vous de l'agenda d'équipe un jour donné (AAAA-MM-JJ).",
    input_schema: { type: 'object', properties: { jour: { type: 'string' } }, required: ['jour'] },
  },
  {
    name: 'rediger_loi',
    description: "Rédige une lettre d'intention d'achat (LOI) sur le modèle de la maison. Dans l'application, elle est prête tout de suite dans la page Offres (éditable, Word et PDF) et une notification « Relire » y mène ; dans Google Chat, elle s'ouvre en Google Doc. Si un projet est donné (projet_id, de chercher_projet), ou à défaut un dossier, l'adresse, la surface, le locataire, le bail et le prix en viennent ; le reste est demandé. Ne rédige que quand tous les champs requis sont là : sinon l'outil rend la liste de ce qui manque, et tu la demandes en une ligne. Pour corriger la LOI ouverte (page Offres) : loi_id, et seulement les champs qui changent, ou `textes` pour réécrire un paragraphe par sa clé.",
    input_schema: {
      type: 'object',
      properties: {
        projet_id: { type: 'string', description: 'le projet de la plateforme (de chercher_projet) : on y prend le bien' },
        deal_id: { type: 'string' },
        loi_id: { type: 'string', description: 'la LOI ouverte à corriger ; absent pour une nouvelle lettre' },
        textes: { type: 'object', description: 'paragraphes réécrits, par clé (ex. { "substitution": "…" }) ; une chaîne vide rend le texte du modèle. **…** met en gras. Une liste à tirets (conseil, offre-liste, pieces-liste) se réécrit en entier, un tiret par ligne (« \\n » entre deux tirets, sans le tiret lui-même).', additionalProperties: { type: 'string' } },
        acquereur_nom: { type: 'string', description: 'la personne qui signe, ex. Olivier LUCCIONI' }, acquereur_societe: { type: 'string' }, acquereur_adresse: { type: 'string' },
        vendeur_societe: { type: 'string', description: "le vendeur, nommé au-dessus de sa signature en bas de la lettre (jamais en haut) ; facultatif : sans nom, la lettre écrit « Le vendeur »" },
        attention_nom: { type: 'string', description: "« À l'attention de », en haut de la lettre : l'agence de l'agent lié au bien, reprise d'elle-même de Twenty CRM ; à ne donner que si on te le dit" }, attention_representant: { type: 'string', description: 'ex. Représentée par Monsieur Jérôme ABECASSIS' }, attention_adresse: { type: 'string' },
        adresse_bien: { type: 'string' }, surface_m2: { type: 'number' }, locataire: { type: 'string', description: "l'enseigne ou la société locataire" }, fin_bail: { type: 'string', description: 'AAAA-MM-JJ' },
        prix: { type: 'number', description: 'prix FAI TTC proposé, en euros' }, apport: { type: 'number', description: "en euros ; sans lui, 15 % du prix arrondi à la dizaine de milliers" }, duree_ans: { type: 'number' }, taux: { type: 'number', description: 'en %, 4 par défaut' },
        fin_exclusivite: { type: 'string', description: 'AAAA-MM-JJ, 23 jours par défaut (jamais un vendredi ni un week-end)' }, limite_documents: { type: 'string', description: 'AAAA-MM-JJ, 9 jours par défaut' }, validite: { type: 'string', description: 'AAAA-MM-JJ, 7 jours par défaut' },
        lieu: { type: 'string', description: 'la ville de signature, Nice par défaut' },
        format: { type: 'string', enum: ['docx', 'pdf'], description: 'docx par défaut' },
      },
    },
  },
  {
    name: 'preparer_signature',
    description: "Prépare la signature d'une LOI sur Yousign (« envoie sur Yousign », « fais-la signer », « ok pour l'offre, Yousign »). Ouvre « Qui signe ? » à l'écran : la personne vérifie le nom et le mail de l'acquéreur, puis l'extension met la lettre, le signataire et la case dans Yousign. RIEN N'EST ENVOYÉ : la personne relit et envoie elle-même. Donne loi_id si la lettre est ouverte, sinon deal_id : la dernière lettre du dossier.",
    input_schema: { type: 'object', properties: { loi_id: { type: 'string' }, deal_id: { type: 'string' } } },
  },
  {
    name: 'inserer_asset',
    description: "Met un ASSET (simulateur, quiz, lead magnet, lien, encadré : la liste ASSETS DISPONIBLES) dans un mail de la newsletter ouverte, tel quel, juste avant la signature. Pour « mets le simulateur dans le mail 2 », « ajoute le quiz au premier mail ». Plus sûr que de recopier ses blocs avec rediger_newsletter : le lien personnel reste exact.",
    input_schema: {
      type: 'object',
      properties: {
        newsletter_id: { type: 'string', description: 'la newsletter ouverte' },
        mail: { type: 'number', description: 'le rang du mail, à partir de 1' },
        asset: { type: 'string', description: 'le nom de l\'asset, tel que dans la liste' },
      },
      required: ['newsletter_id', 'mail', 'asset'],
    },
  },
  {
    name: 'rediger_newsletter',
    description: "Crée ou réécrit une NEWSLETTER (page Emailing) : une cohorte fixe (les listes d'un webinaire), une date de départ, un rythme (14 jours par défaut) et une heure fixe ; ses mails sont datés au calendrier (départ + rang × rythme), et chacun reste en BROUILLON : l'équipe le retouche puis le marque Prêt, rien ne part avant. Pour la newsletter ouverte à droite : newsletter_id et la liste COMPLÈTE des mails NON ENVOYÉS telle qu'elle doit être (ceux qu'on ne touche pas, recopiés à l'identique) ; les mails déjà partis ne changent jamais.",
    input_schema: {
      type: 'object',
      properties: {
        newsletter_id: { type: 'string', description: 'la newsletter ouverte à corriger ; absent pour une nouvelle' },
        nom: { type: 'string', description: 'court, ex. « Webinaire 12 oct. · la lettre des murs »' },
        listes: { type: 'array', items: { type: 'string' }, description: 'les noms des listes visées, parmi les listes existantes' },
        depart: { type: 'string', description: 'AAAA-MM-JJ, la date du premier mail' },
        rythme_jours: { type: 'number', description: 'l\'écart entre deux mails, 14 par défaut' },
        heure: { type: 'string', description: 'HH:MM, heure de Paris, 08:30 par défaut' },
        mails: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              objet: { type: 'string', description: 'court, concret ; {{prenom}} permis' },
              apercu: { type: 'string', description: 'la ligne grise sous l\'objet dans la boîte' },
              theme: { type: 'string', enum: ['clair', 'menthe', 'sombre'] },
              blocs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['surtitre', 'etiquette', 'titre', 'chapo', 'intertitre', 'texte', 'points', 'etapes', 'tableau', 'chiffres', 'encadre', 'verdict', 'bouton', 'legende', 'image', 'citation', 'separateur', 'signature', 'rdv'] },
                    texte: { type: 'string', description: '**gras** et retours à la ligne permis ; {{prenom}}' },
                    lien: { type: 'string', description: 'pour un bouton, une image ou une carte de rendez-vous ; {{lien_simulateur}} pour le simulateur' },
                    src: { type: 'string' },
                    items: { type: 'array', items: { type: 'object', properties: { titre: { type: 'string' }, texte: { type: 'string' }, label: { type: 'string' }, valeur: { type: 'string' }, fort: { type: 'boolean' } } }, description: 'points et etapes : { titre, texte } ; chiffres : { label, valeur, fort } (fort : la tuile mise en avant)' },
                    entetes: { type: 'array', items: { type: 'string' }, description: 'tableau : les deux en-têtes' },
                    lignes: { type: 'array', items: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } }, description: 'tableau : chaque ligne, colonne gauche a et droite b' },
                    titre: { type: 'string', description: 'rdv : le titre de la carte (« Un bien en vue ? »)' },
                    lien_texte: { type: 'string', description: 'rdv : le texte du lien (« Réserver »)' },
                    sous_titre: { type: 'string', description: 'signature : la ligne sous le nom' },
                    initiale: { type: 'string', description: 'signature ou rdv : l\'initiale dans le rond' },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['objet', 'blocs'],
          },
        },
      },
      required: ['mails'],
    },
  },
  {
    name: 'rediger_sequence',
    description: "Crée ou réécrit une séquence d'emails (page Emailing) : chaque email avec son jour d'envoi compté depuis l'inscription (0 pour le premier), son objet, sa ligne d'aperçu et son contenu en blocs. Elle s'ouvre à droite, éditable, en brouillon : rien ne part avant que l'équipe l'active. Pour corriger la séquence ouverte : sequence_id et la liste COMPLÈTE des emails telle qu'elle doit être (ceux qu'on ne touche pas, recopiés à l'identique).",
    input_schema: {
      type: 'object',
      properties: {
        sequence_id: { type: 'string', description: 'la séquence ouverte à corriger ; absent pour une nouvelle' },
        nom: { type: 'string', description: 'court, ex. « Webinaire 12 oct. · après l\'événement »' },
        liste: { type: 'string', description: 'la liste de contacts visée, si elle est connue (une des listes existantes)' },
        etapes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              jour: { type: 'number', description: "jour d'envoi depuis l'inscription : 0, 3, 7, 12… (croissant)" },
              objet: { type: 'string', description: 'court, concret ; {{prenom}} permis' },
              apercu: { type: 'string', description: 'la ligne grise sous l\'objet dans la boîte' },
              theme: { type: 'string', enum: ['clair', 'menthe', 'sombre'] },
              blocs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['titre', 'texte', 'bouton', 'image', 'separateur', 'signature'] },
                    texte: { type: 'string', description: '**gras** et retours à la ligne permis ; {{prenom}}, {{nom}}' },
                    lien: { type: 'string', description: 'pour un bouton ou une image' },
                    src: { type: 'string', description: 'adresse de l\'image' },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['jour', 'objet', 'blocs'],
          },
        },
      },
      required: ['etapes'],
    },
  },
  {
    name: 'lancer_design',
    description: "Confie un changement de la plateforme Klocka elle-même à Claude Code (« redesign la page K-Zoning », « ajoute un filtre par ville sur Mes projets ») : il travaille sur une copie du dépôt, vérifie lint et build, et rend une branche à relire. Tâche de fond de cinq à trente minutes ; AK donnera la branche dans le chat. Reformule la demande en une consigne précise : quelle page, quoi changer, ce qu'il ne faut pas toucher.",
    input_schema: { type: 'object', properties: { demande: { type: 'string' } }, required: ['demande'] },
  },
  {
    name: 'version',
    description: "Quelle version de Klocka tourne (le commit git), et si la consigne contient bien un mot donné : pour vérifier qu'un changement est déployé (« t'es à jour ? »).",
    input_schema: { type: 'object', properties: { mot: { type: 'string' } } },
  },
  {
    name: 'retenir',
    description: "Retient un fait durable ou une préférence pour les prochaines fois (« le Devred c'est Firminy », « le client Dupont a 300 k »). Une préférence que la personne dit pour elle-même (« je veux des mails plus courts », « tutoie-moi », « donne-moi toujours le rendement global ») : personnelle à vrai, elle ne s'appliquera qu'à elle. Pas les demandes du moment, pas ce qui est déjà dans la plateforme.",
    input_schema: { type: 'object', properties: { sujet: { type: 'string', description: 'de qui ou de quoi : une personne, un dossier, un client, l\'équipe' }, fait: { type: 'string' }, personnelle: { type: 'boolean', description: 'vrai : la préférence ne vaut que pour la personne qui parle' } }, required: ['fait'] },
  },
  {
    name: 'oublier',
    description: "Efface un souvenir devenu faux. Prend l'identifiant vu dans souvenirs.",
    input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  },
  {
    name: 'souvenirs',
    description: "La liste de ce qu'AK a retenu, avec les identifiants, pour en effacer un.",
    input_schema: { type: 'object', properties: {} },
  },
  // L'Intelligence (spec MVP du 14 oct. 2026) : ce qui a été dit, décidé ou promis, avec sa source.
  {
    name: 'layer_chercher',
    description: "Cherche dans l'Intelligence de Klocka (le Layer), les faits VALIDÉS tirés des comptes rendus, des appels et des débriefs : ce qui a été dit, décidé, promis ou appris sur un dossier, un projet, un agent, une agence, un investisseur, une ville. À appeler d'abord pour toute question sur le passé (« pourquoi on a refusé Libourne ? », « qu'est-ce que Durand nous a dit ? »). Rend chaque fait avec sa date, la personne, la citation exacte et sa source.",
    input_schema: { type: 'object', properties: {
      question: { type: 'string', description: 'la question telle que posée' },
      texte: { type: 'string', description: 'ce qu\'on cherche, débarrassé des filtres (noms, sujet)' },
      ville: { type: 'string', description: 'la ville, si la question en nomme une' },
      historique: { type: 'boolean', description: 'true si la question porte sur l\'historique (ce qui était vrai avant) : les faits remplacés sont alors inclus' },
      type: { type: 'string', enum: ['decision', 'information', 'engagement', 'savoir'] },
      type_entite: { type: 'string', enum: ['dossier', 'projet', 'agent', 'agence', 'investisseur', 'ville'] },
      entite_id: { type: 'string', description: 'l\'identifiant de la fiche (deal_id, projet_id, id de l\'agent ou de l\'agence), si connu' },
      personne: { type: 'string' },
      depuis: { type: 'string', description: 'AAAA-MM-JJ' },
      jusqua: { type: 'string', description: 'AAAA-MM-JJ' },
    } },
  },
  {
    name: 'layer_fiche',
    description: "Ce que l'Intelligence sait d'une fiche : d'abord sa synthèse (qui/quoi, situation, décisions, engagements ouverts, vigilance, dernier contact ; chaque ligne avec les faits qui la portent), ses engagements ouverts ou échus, ses derniers faits validés. detail: true ajoute la frise complète (tous les faits validés, avec leur source). À appeler AVANT layer_chercher pour toute question sur une personne ou une fiche. type_entite : dossier (deal_id), projet, agent, agence, investisseur, ville (son nom).",
    input_schema: { type: 'object', properties: { type_entite: { type: 'string', enum: ['dossier', 'projet', 'agent', 'agence', 'investisseur', 'ville'] }, id: { type: 'string' }, detail: { type: 'boolean', description: 'true pour la frise complète' } }, required: ['type_entite', 'id'] },
  },
  {
    name: 'layer_noter',
    description: "Garde un débrief dans l'Intelligence (« retiens que l'agence Durand a deux murs off-market à Antibes, elle rappelle jeudi ») : il devient une source, ses faits sont extraits et attendent la validation de Jules. Pour un fait sur le travail (dossier, agent, décision, promesse), pas pour une préférence personnelle (celle-là, retenir).",
    input_schema: { type: 'object', properties: { texte: { type: 'string', description: 'le débrief, tel que dit' }, question_id: { type: 'string', description: 'la réponse à une question de l’Intelligence que tu as posée (un dossier accepté ou refusé sans motif) : son identifiant ; texte = le motif, tel que dit' } }, required: ['texte'] },
  },
  {
    name: 'verifier_renta',
    description: "Le couperet : ça tourne, c'est limite, ou c'est dead, avec les seuils de l'équipe (rendement acte en main, bail restant, taux d'effort si le CA est connu). Chercher le dossier ou le projet d'abord.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, projet_id: { type: 'string' } } },
  },
  {
    name: 'chercher_biens',
    description: "Cherche parmi les dossiers et projets de la plateforme ceux qui répondent à des critères : ville, prix max ou min, rendement FAI minimum en %, bail restant minimum en années, surface minimum, activité. Pour « t'as des murs à Lyon sous 500 k avec un bail de plus de 6 ans ? ».",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, prix_max: { type: 'number' }, prix_min: { type: 'number' }, rendement_min: { type: 'number' }, bail_min_ans: { type: 'number' }, surface_min: { type: 'number' }, activite: { type: 'string' } } },
  },
  // Ce que le tri d'avant AK faisait seul (12 oct. 2026, 1.8) : désormais AK choisit, avec ces trois outils.
  {
    name: 'note_d_appel',
    description: "Une note dictée ou collée dans le chat après un appel avec un agent immobilier ou un contact (« j'ai eu Marc de chez Foncia, il m'envoie le bail jeudi », « eu au tel l'agent de Dieppe, pas de nouvelles »). Met à jour sa fiche dans Twenty CRM (date, remarques, prochaine relance) et le dossier si un bien est décrit. Le texte de la note tel quel. Pour ce qu'un agent immobilier a dit, préférer noter_appel : le même chemin qu'un appel (fiche agent, Intelligence, actions à valider).",
    input_schema: { type: 'object', properties: { texte: { type: 'string', description: 'la note, telle qu’écrite ou dictée' } }, required: ['texte'] },
  },
  {
    name: 'fiche_client_decouverte',
    description: "Le compte rendu d'un appel de découverte avec un futur client investisseur (budget, apport, objectifs, secteurs) : en tire la fiche client, que la personne relit, corrige et crée elle-même sous ta réponse. Rien n'est créé par l'outil. Le compte rendu tel quel.",
    input_schema: { type: 'object', properties: { texte: { type: 'string' } }, required: ['texte'] },
  },
  {
    name: 'echeances',
    description: "Ce qui attend : nos mails restés sans réponse, les promesses faites et pas tenues, les dossiers qui dorment. Les cartes s'affichent sous ta réponse : résume en une ligne (combien, le plus urgent).",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'verifier_presentation',
    description: "Relit une présentation jointe au message (projet de financement, préz bancaire, PDF ou Word) contre le projet de la plateforme (et son dossier) : chaque chiffre comparé, les calculs refaits (loyer au m², mensuel, indexation, cumuls, rendement), les cases restées vides. Ne crée rien. trouver_bien d'abord pour le projet_id (ou le deal_id).",
    input_schema: { type: 'object', properties: { chemin: { type: 'string', description: 'le chemin de la pièce jointe, tel que donné dans le message' }, projet_id: { type: 'string' }, deal_id: { type: 'string' } }, required: ['chemin'] },
  },
  {
    name: 'lire_piece',
    description: "Lit le texte d'une pièce jointe (PDF ou texte) sans rien créer, pour la résumer ou répondre dessus (« c'est quoi ce truc ? »).",
    input_schema: { type: 'object', properties: { chemin: { type: 'string' } }, required: ['chemin'] },
  },
  {
    name: 'chercher_cible',
    description: "Cherche une cible ALX (un commerce repéré en prospection) par son enseigne, son adresse ou sa ville. À faire avant brouillon_proprietaire.",
    input_schema: { type: 'object', properties: { recherche: { type: 'string' } }, required: ['recherche'] },
  },
  {
    name: 'brouillon_proprietaire',
    description: "Rédige le brouillon du premier mail ou courrier au propriétaire d'une cible ALX, et le rend pour le coller dans le chat. Rien n'est envoyé.",
    input_schema: { type: 'object', properties: { cible_id: { type: 'string' }, canal: { type: 'string', enum: ['mail', 'courrier'] } }, required: ['cible_id'] },
  },
  {
    name: 'alx_societes',
    description: "Les sociétés propriétaires de murs de commerce dans une ville déjà prospectée par ALX (« qui détient le plus de murs à Cannes ? », « les SCI de la rue d'Antibes », « où en est le démarchage à Nice ? ») : nom, murs, gérants, contact trouvé, message prêt ou envoyé, réponse.",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, recherche: { type: 'string', description: 'un nom de société, une rue, vide pour les premières' } }, required: ['ville'] },
  },
  {
    name: 'alx_message',
    description: "Montre dans le chat le message préparé pour une société propriétaire (« montre-moi le mail pour la SCI Paolo Siegl », « le suivant »), le rédige s'il n'existe pas, ou le retouche (objet et corps réécrits, « plus court », « tutoie »). Il part sur le « envoie » de la personne, jamais avant.",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, societe: { type: 'string', description: 'le nom ou le SIREN ; « suivant » pour la prochaine société joignable sans message envoyé' }, objet: { type: 'string' }, corps: { type: 'string' } }, required: ['ville', 'societe'] },
  },
  {
    name: 'alx_appel',
    description: "Note un appel au gérant d'une société propriétaire (« j'ai eu la SCI Kinneret, pas vendeur pour l'instant ») : l'approche est enregistrée et la relance calée.",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, societe: { type: 'string' }, issue: { type: 'string', enum: ['sans_reponse', 'interesse', 'pas_interesse', 'autre'] }, note: { type: 'string' } }, required: ['ville', 'societe', 'issue'] },
  },
  {
    name: 'lancer_alx',
    description: "Lance la prospection ALX d'une ville (« prospecte Antibes, emplacements n°2 ») : rues, commerces, propriétaires, en tâche de fond ; AK préviendra quand c'est fini. classes : les emplacements voulus, 1, 1.5 (1 bis) ou 2 ; vide : tous.",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, code_postal: { type: 'string' }, classes: { type: 'array', items: { type: 'number' } }, budget: { type: 'number', description: 'budget du client en euros, pour mémoire' } }, required: ['ville'] },
  },
  {
    name: 'ajouter_document',
    description: "Dépose une pièce jointe (bail, PV d'AG, RCP, diagnostics, quittances…) dans la Data Room d'un dossier existant, à l'emplacement de son type, et lance sa lecture : elle remplit les lignes vides de son tableau, les autres ne bougent pas. Chercher le dossier d'abord.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, chemin: { type: 'string', description: 'le chemin de la pièce jointe, tel que donné' }, type: { type: 'string', enum: ['bail', 'avenants', 'quittances', 'pv_ag', 'rcp', 'diagnostics', 'taxe_fonciere', 'kbis', 'fiche', 'photos'], description: "l'emplacement, si tu sais ce qu'est la pièce (son contenu ou ce que dit le message) ; sinon il se déduit du nom" } }, required: ['deal_id', 'chemin'] },
  },
  {
    name: 'creer_client_monday',
    description: "Crée (ou complète) un client dans le tableau Clients de Twenty CRM : un investisseur qui cherche des murs. Nom ou mail obligatoire ; le reste si on te le donne. Rien d'autre que ce qu'on te dit.",
    input_schema: {
      type: 'object',
      properties: {
        nom: { type: 'string' }, email: { type: 'string' }, telephone: { type: 'string' },
        budget: { type: 'number', description: 'budget total en euros' }, apport: { type: 'number', description: 'apport en euros' },
        localisation: { type: 'string', description: 'où il cherche : ville, département, région' },
        recherche: { type: 'string', description: 'ce qu\'il cherche, en une phrase' },
        statut: { type: 'string', description: 'Recherche, Intérêt, Mandat signé, Stand-by… seulement si dit' },
      },
    },
  },
  // Monday est arrêté depuis le 6 nov. 2026 : la lecture d'une fiche s'appelle lire_fiche_crm (29 nov. 2026, Jules :
  // « déconnecte complètement Monday, on n'utilise que Twenty ») ; l'ancien nom s'exécute encore (vieilles conversations).
  {
    name: 'lire_fiche_crm',
    description: "Lit UNE fiche de Twenty CRM, le CRM de Klocka : client (tableau Clients), prospect (Prospects), agent (Agents) ou bien (Propriétés). Rend chaque colonne remplie sous son titre (e-mail, téléphone, revenu, fonction, patrimoine, fonds propres, budget, localisation, statut…). Par nom (même partiel, sans accents), par mail, ou par crm_id. Plusieurs fiches possibles : la liste revient, choisis d'après le contexte ou demande laquelle. Pour « qu'est-ce qu'on a sur Raphaël ? », pour remplir la diapo porteur ou la diapo de fin d'une présentation. Pour une liste (qui est en prospect, les clients à Nice), lister_fiches_crm.",
    input_schema: {
      type: 'object',
      properties: {
        nom: { type: 'string' }, email: { type: 'string' }, crm_id: { type: 'string', description: "l'identifiant de la fiche, rendu par une recherche ou une liste" },
        tableau: { type: 'string', enum: ['clients', 'prospects', 'agents', 'proprietes', 'tous'], description: 'où chercher ; par défaut clients et prospects ; proprietes : un bien du tableau Propriétés, par son nom' },
      },
    },
  },
  {
    name: 'lister_fiches_crm',
    description: "Liste les fiches d'un tableau de Twenty CRM, le CRM de Klocka, avec des filtres : « qui est en prospect ? », « mes clients à Nice », « les clients au statut Recherche », « les prospects en R1 Visio », « les agents à rappeler à Lyon », « combien de clients ont signé le mandat ? ». tableau : clients (les investisseurs, par défaut), prospects, agents (agents immobiliers), proprietes, fiches (Propriétés Klocka), partenaires, agences, kp_clients, kp_prospects, kp_partenaires, kp_proprietes ; « qui est en prospect » se lit dans prospects, sans statut. statut : un statut ou un groupe tel que dit (Recherche, Intérêt, Mandat signé, À rappeler…), comparé sans accents ; un statut inconnu rend les statuts du tableau, choisis-en un ou dis-les. ville : une ville, un code postal ou un département (06). texte : un nom, une entreprise, un mail, un mot. Rend le total, puis 20 fiches (nom, statut, et selon le tableau budget, lieu, téléphone, mail, entreprise, relance) et suite s'il y en a d'autres : rappelle avec suite pour les suivantes. Donne le total, puis les fiches une par ligne. Pour le détail d'une personne, lire_fiche_crm.",
    input_schema: {
      type: 'object',
      properties: {
        tableau: { type: 'string', description: 'clients (par défaut), prospects, agents, proprietes, fiches, partenaires, agences, kp_clients, kp_prospects, kp_partenaires, kp_proprietes' },
        statut: { type: 'string', description: 'le statut voulu, tel que dit' },
        ville: { type: 'string', description: 'une ville, un code postal ou un département' },
        texte: { type: 'string', description: 'un mot à chercher dans le nom, les mails, les téléphones' },
        limite: { type: 'integer', minimum: 1, maximum: 50, description: '20 par défaut' },
        suite: { type: 'string', description: "la valeur suite rendue par l'appel précédent, pour les fiches suivantes" },
      },
    },
  },
  {
    name: 'corriger_transfert',
    description: "Corrige le compte d'un transfert à sourcing@ après le compte rendu de l'assistant (« Votre transfert … : 3 biens repérés »), quand la personne répond « c'était 2 », « il en manque un », « ce n'est pas une fiche », « fusionne les deux ». nombre : le vrai nombre de fiches (biens à vendre ou à louer) du mail ; pas_une_fiche : rien à compter ; remarque : sa phrase, telle quelle (elle règle le repérage). Sans objet : son dernier transfert ; objet : un mot de l'objet ou une ville pour un autre. « C'est juste » : remarque seule. Réponds en une phrase.",
    input_schema: { type: 'object', properties: { nombre: { type: 'integer', minimum: 0, maximum: 50 }, pas_une_fiche: { type: 'boolean' }, remarque: { type: 'string', description: 'ce que la personne a dit, tel quel' }, objet: { type: 'string', description: "un mot de l'objet du transfert ou une ville, s'il ne s'agit pas du dernier" } }, required: ['remarque'] },
  },
  {
    name: 'repondre_portefeuille',
    description: "Répond à la question de l'assistant sur un portefeuille transféré à sourcing@ (« Cette fiche porte un portefeuille de 3 commerces loués… Je les pré-analyse séparément, un dossier par commerce, ou en un seul lot ? »), quand la personne répond « séparément », « un dossier par commerce », « en un seul lot », « ensemble ». separement : true pour un dossier par commerce, false pour un seul dossier. Sans objet : son dernier portefeuille en attente. La pré-analyse part en fond, la suite arrive dans le même fil : réponds en une phrase.",
    input_schema: { type: 'object', properties: { separement: { type: 'boolean' }, objet: { type: 'string', description: "un mot de l'objet du transfert ou une ville, s'il ne s'agit pas du dernier" } }, required: ['separement'] },
  },
  {
    name: 'ouvrir_fiche',
    description: "Ouvre À L'ÉCRAN la fiche Klocka d'une personne ou d'un bien (un client, un agent, un dossier) : celle que remplissent les notes, les appels et les groupes WhatsApp importés (résumé, avancement, historique, personnes). À utiliser dès qu'on dit « ouvre / montre / affiche la fiche de X », avant tout autre outil. La fiche s'ouvre d'elle-même à côté du chat : réponds en une phrase (« Voici la fiche de Rachel Peyrabout. »), sans recopier son contenu ni ce que dit Twenty CRM. Plusieurs fiches possibles : nomme-les et demande laquelle. Aucune : dis-le, sans chercher ailleurs.",
    input_schema: { type: 'object', properties: { nom: { type: 'string', description: 'le nom tel que dit : une personne, une agence, un bien (« Rachel Peyrabout », « MACSF Lorient »)' }, genre: { type: 'string', enum: ['client', 'agent', 'bien'], description: 'si la demande le dit' } }, required: ['nom'] },
  },
  // La passation avant une absence (27 nov. 2026, Jules : le raccourci « Préparer ma passation » du chat).
  {
    name: 'preparer_passation',
    description: "Avant une absence : les fiches de la personne qui parle (celles qu'elle a touchées ces trois semaines, celles où elle a une action ouverte), chacune avec où on en est, sa dernière ligne d'historique et ses actions ouvertes. À utiliser quand elle dit qu'elle part (« je pars du 2 au 9, passe à Maxime ») ou choisit « Préparer ma passation ». Rends la passation fiche par fiche, courte, ses actions numérotées, puis demande ce qui n'est écrit nulle part et à qui passer ; rien ne passe avant son accord.",
    input_schema: { type: 'object', properties: { jours: { type: 'integer', minimum: 7, maximum: 60, description: 'combien de jours regarder en arrière (21 par défaut)' } } },
  },
  {
    name: 'passer_a',
    description: "Fait la passation, après l'accord de la personne : ses actions choisies passent au collègue (actions : leurs identifiants ; toutes : toutes), ce qu'elle a ajouté de vive voix va sur les fiches (ajouts : [{ fiche, texte }], le texte dans ses mots), ce qu'il faudra faire et qui n'existait pas devient une action du collègue (nouvelles : [{ titre, fiche, echeance }]). La passation est gardée pour son retour. Réponds en une phrase : combien d'actions passées à qui.",
    input_schema: { type: 'object', properties: {
      vers: { type: 'string', description: 'le prénom du collègue, ou son adresse' },
      du: { type: 'string', description: "premier jour d'absence, AAAA-MM-JJ" }, au: { type: 'string', description: "dernier jour d'absence, AAAA-MM-JJ" },
      actions: { type: 'array', items: { type: 'string' } }, toutes: { type: 'boolean' },
      ajouts: { type: 'array', items: { type: 'object', properties: { fiche: { type: 'string' }, texte: { type: 'string' } }, required: ['texte'] } },
      nouvelles: { type: 'array', items: { type: 'object', properties: { titre: { type: 'string' }, fiche: { type: 'string' }, echeance: { type: 'string' } }, required: ['titre'] } },
      mot: { type: 'string', description: 'un mot pour le collègue, facultatif' },
    }, required: ['vers'] },
  },
  {
    name: 'retour_passation',
    description: "Au retour d'une absence : ce qui a bougé sur les fiches de sa dernière passation (les lignes écrites par les autres depuis), les actions passées faites et celles encore ouvertes. À utiliser pour « qu'est-ce qui a bougé ? », « je suis rentrée », « fais-moi le point ». Rends-le fiche par fiche, court, ce qui reste à faire en dernier.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'lire_entite',
    description: "Lit une fiche entière de la plateforme, tous ses champs, en lecture seule : un dossier (par deal_id), un projet, une présentation, une LOI, un agent, une agence, une liste d'agences, une prospection, un commerce off-market, une relance, un dossier ou un propriétaire de mandataire. À utiliser quand l'outil métier ne montre pas le champ cherché (une échéance, un champ du simulateur, l'historique d'une fiche), ou pour vérifier avant d'affirmer. Pas pour chercher : il faut l'identifiant (chercher_entites, trouver_bien ou un autre outil le donne). Rend la fiche nettoyée (secrets retirés, textes très longs raccourcis) ; lis-la avec le modèle de données de la consigne.",
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: TYPES_LECTURE }, id: { type: 'string', description: "l'identifiant ; pour un dossier, le deal_id" } }, required: ['type', 'id'] },
  },
  {
    name: 'chercher_entites',
    description: "Cherche dans un type de fiche de la plateforme, en lecture seule : texte libre (partout dans la fiche, sans accents), filtres par champ (égal ou contient ; { min, max } pour un nombre ; chemin pointé possible, ex. lots.0.lot.surface_m2), tri par champ, 20 résultats au plus par page avec le total et la page suivante. À utiliser pour une question qu'aucun outil métier ne couvre (« combien de dossiers abandonnés ce mois-ci », « les projets en financement à Nice », « les relances de Nora »), pour un export (champs : la liste des champs voulus par ligne, puis le code pour écrire le fichier), ou pour retrouver un identifiant. Pour un bien précis par son nom, trouver_bien reste plus direct.",
    input_schema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: TYPES_LECTURE },
        texte: { type: 'string', description: 'mots cherchés partout dans la fiche' },
        filtres: { type: 'object', description: "{ champ: valeur } ou { champ: { min, max } } ; ex. { statut: 'financement', surface_m2: { min: 50 } }" },
        tri: { type: 'string', description: 'champ de tri (par défaut la date de mise à jour)' },
        ordre: { type: 'string', enum: ['asc', 'desc'] },
        page: { type: 'number' },
        limite: { type: 'number', description: '20 au plus' },
        champs: { type: 'array', items: { type: 'string' }, description: 'les champs à rendre par ligne (20 au plus), pour un export ; sinon un résumé du type' },
        archives: { type: 'boolean', description: 'inclure les fiches archivées (un dossier abandonné est archivé)' },
      },
      required: ['type'],
    },
  },
  {
    name: 'corriger_tableau',
    description: "Corrige une case des tableaux d'analyse d'un dossier (Bail, Quittances, PV d'AG, RCP, Diagnostics, Kbis, Taxe foncière), comme la correction à la main de l'écran : « sous Conditions financières : loyer de signature, mets 16 464 € », « le loyer n'est pas assujetti à TVA ». C'est la SEULE voie qui change ce que la ligne affiche : modifier_dossier change les chiffres de la fiche et du simulateur, pas ces tableaux. valeur vide : revenir à la valeur lue. Rend la ligne telle qu'elle s'affiche après : la dire, sans demander à la personne de vérifier.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        tableau: { type: 'string', enum: ['bail', 'quittances', 'pv_ag', 'rcp', 'diagnostics', 'kbis', 'taxe_fonciere'] },
        ligne: { type: 'string', description: "l'id ou le libellé de la ligne, ex. « loyer_signature » ou « Conditions financières : loyer de signature », « tva »" },
        valeur: { type: 'string', description: "le texte à afficher, au format de la ligne : « 16 464 € / an », « NON »" },
        statut: { type: 'string', enum: ['ok'], description: "facultatif : « ok » seulement si la personne dit que c'est vérifié ; sinon la valeur est posée comme modifiée à la main" },
      },
      required: ['deal_id', 'tableau', 'ligne'],
    },
  },
  {
    name: 'modifier_dossier',
    description:
      "Modifie un fait d'un dossier de préanalyse — loyer annuel HT HC, prix FAI, surface, honoraires, occupé, locataire, activité, type et échéance de bail, type d'actif, adresse — par la même voie que l'écran Analyse : le verdict, les rendements et le simulateur se recalculent. Chercher le dossier d'abord (chercher_biens) ; un doute sur lequel : demander.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string' },
        lot_index: { type: 'number', description: '0 sauf dossier à plusieurs lots' },
        loyer_annuel_ht_hc: { type: 'number' },
        prix_fai: { type: 'number' },
        surface_m2: { type: 'number' },
        montant_honoraires: { type: 'number' },
        honoraires_inclus: { type: 'boolean' },
        occupe: { type: 'boolean' },
        locataire_nom: { type: 'string' },
        locataire_activite: { type: 'string' },
        bail_type: { type: 'string' },
        bail_echeance: { type: 'string' },
        type_actif: { type: 'string' },
        adresse: { type: 'string' },
      },
      required: ['deal_id'],
    },
  },
  {
    name: 'donnees_commune',
    description:
      "Les chiffres d'une commune : population et densité (API Géo) ; revenu disponible médian par UC (INSEE Filosofi) ; taux de chômage de sa zone d'emploi, dernier trimestre (INSEE, taux localisés) ; prix médian du logement au m² et loyer résidentiel (Le Figaro Immobilier) ; et, quand une étude d'implantation Data-B existe déjà pour une adresse de cette commune, sa démographie (évolution), son revenu moyen et sa zone de chalandise. Pour « la population de Mâcon », « le revenu médian », « le taux de chômage », « le prix du logement ancien », la page Ville d'une présentation bancaire. Dis la source et la période de chaque chiffre ; ce qui manque se dit manquant, avec la raison rendue.",
    input_schema: { type: 'object', properties: { commune: { type: 'string' } }, required: ['commune'] },
  },
  {
    name: 'renommer_dossier',
    description: "Change le nom d'un dossier de préanalyse. Chercher le dossier d'abord.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, nom: { type: 'string' } }, required: ['deal_id', 'nom'] },
  },
  {
    name: 'supprimer_dossier',
    description: "Retire un dossier de préanalyse de la plateforme (il passe « abandonné » et disparaît des listes ; un admin peut le retrouver). Chercher le dossier d'abord ; s'il y a un doute sur lequel, demander. La dictée déforme les noms : demande d'abord « je supprime bien X ? », et ne supprime qu'au message suivant, une fois confirmé.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, motif: { type: 'string' } }, required: ['deal_id'] },
  },
  {
    name: 'creer_projet_depuis_dossier',
    description: "Crée la fiche projet d'un dossier de préanalyse déjà là (« crée le projet pour Devred de Firminy », « rentre le projet dans la plateforme »). Chercher le dossier d'abord avec chercher_dossier ; s'il n'existe pas, le dire, ne rien créer de vide. Les photos jointes au message vont dans les images du projet ; si le projet existe déjà, elles s'y ajoutent. photos à faux seulement quand l'image jointe est une capture de la fiche ou d'un mail, pas une photo du bien.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, lot_index: { type: 'number', description: 'index du lot, 0 sauf dossier multi-lots' }, photos: { type: 'boolean', description: 'vrai par défaut : les images du message sont des photos du bien' } }, required: ['deal_id'] },
  },
  {
    name: 'ajouter_photos_projet',
    description: "« Mets cette photo sur le projet X », « ajoute ces photos au Devred » : les images jointes au message vont dans les images du projet (chercher_projet d'abord pour l'identifiant).",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' } }, required: ['projet_id'] },
  },
  {
    name: 'chercher_photos_projet',
    description: "« Va chercher des photos », « d'autres photos pour Toulouse » : cherche des photos et les ajoute aux images du projet, sans rien retirer. ville : des photos de la ville sur Google (sa fiche Google), jamais Wikipédia ; autres à vrai : celles qui ne sont pas encore dans le projet. devanture : le bien vu de la rue (Street View, trois angles), seulement si on parle du bien, de la façade ou de la rue. Rend combien sont entrées : la personne retire celles qu'elle ne veut pas dans l'onglet Images du projet.",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' }, quoi: { type: 'string', enum: ['ville', 'devanture'] }, autres: { type: 'boolean', description: "vrai pour « d'autres photos »" } }, required: ['projet_id', 'quoi'] },
  },
  {
    name: 'outils_kdata',
    description: "La liste des Outils (ex-K-Data) et les réglages que chacun demande. À appeler avant lancer_kdata pour demander à la personne lesquels elle veut et avec quels réglages.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'lancer_kdata',
    description: "Lance des analyses des Outils (ex-K-Data) sur une adresse et les range dans un dossier. L'adresse est celle du projet ou du dossier (la prendre d'etat_projet ou etat_dossier). Les analyses tournent en tâche de fond : AK préviendra dans le chat quand c'est fini, il ne faut pas attendre ni inventer un résultat.",
    input_schema: {
      type: 'object',
      properties: {
        adresse: { type: 'string', description: 'numéro, rue, ville' },
        outils: { type: 'array', items: { type: 'string', enum: CLES_OUTILS }, description: 'les outils choisis par la personne' },
        reglages: { type: 'object', description: 'par outil, les réponses aux questions : { kzoning: { rayon_m: 500 }, kexpertise: { activite: "boulangerie" } }' },
        deal_id: { type: 'string', description: 'le dossier où ranger les analyses, si connu' },
      },
      required: ['adresse', 'outils'],
    },
  },
  {
    name: 'creer_presentation_bancaire',
    description: "Crée la présentation bancaire (dossier « Projet de Financement », seize diapositives) d'un projet de la plateforme, dans la page Présentations : elle s'ouvre à droite, éditable, puis part en PDF. Nécessite le projet_id rendu par trouver_bien ou chercher_projet. Une quinzaine de secondes (ville, quartier, carte, enseignes).",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' } }, required: ['projet_id'] },
  },
  {
    name: 'lire_presentation',
    description: "Retrouve une présentation bancaire de la page Présentations (par le nom du projet, la ville ou l'adresse, ou par presentation_id) et la montre comme si elle était ouverte : son presentation_id et chaque diapositive avec ses champs et leurs sources. À utiliser quand on te demande de remplir ou corriger une présentation qui n'est pas ouverte à droite, avant modifier_presentation. Sans recherche : les dernières présentations.",
    input_schema: { type: 'object', properties: { recherche: { type: 'string' }, presentation_id: { type: 'string' } } },
  },
  {
    name: 'modifier_presentation',
    description: "Retouche une présentation bancaire, celle ouverte à droite (page Présentations) ou celle que lire_presentation t'a montrée : chaque changement pose une valeur à un champ d'une diapositive, par son id et un chemin pointé, tels que la présentation ouverte te les montre. le panneau de gauche est « heros » (« heros.grand », « heros.titre », « heros.accroche », « heros.note » ; « heros.porteur » et « heros.banque » sur la couverture), la carte de droite a ses propres champs (« points.2.valeur », « chiffres.0.valeur », « stats.1.valeur »), « items.+ » pour ajouter un élément à une liste, valeur null sur un élément de liste pour le retirer, « masquee » à true pour cacher une diapositive. Les textes s'écrivent tels qu'ils doivent s'afficher ; une case encore à remplir est entre crochets (« [Prénom NOM] »).",
    input_schema: {
      type: 'object',
      properties: {
        presentation_id: { type: 'string' },
        changements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              diapo: { type: 'string', description: "l'id de la diapositive (couverture, sommaire, ville, emplacement, quartier, local, photos, bail, enseignes, marche, projection, revenus, conditions, porteur, structuration, merci)" },
              chemin: { type: 'string' },
              valeur: { description: 'texte, nombre, booléen, objet ou null' },
              // 13 oct. 2026 (Jules) : le mode Sources dit d'où vient chaque chiffre posé par AK.
              source: { type: 'string', description: "OBLIGATOIRE pour un chiffre ou un fait : d'où il vient, tel que tu l'as lu (« Le Figaro Immobilier, prix au m² de Libourne », « INSEE Filosofi 2021 », « Equimmox, baux à 500 m », « Data-B, valeur locative du quartier », « recherche web : … »). Jamais une source que tu n'as pas lue : sans source, n'écris pas le chiffre." },
              lien: { type: 'string', description: "la page exacte de la source, si tu l'as (https://…)" },
            },
            required: ['diapo', 'chemin'],
          },
        },
      },
      required: ['presentation_id', 'changements'],
    },
  },
  {
    name: 'renommer_projet',
    description: "Renomme un projet (« renomme le projet en Boulangerie Martin », titre faussé à corriger). Nécessite le projet_id (etat_projet, chercher_projet). Un titre court, sur une ligne.",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' }, titre: { type: 'string' } }, required: ['projet_id', 'titre'] },
  },
  {
    // 14 oct. 2026 (Jules) : l'éditeur de projet avec AK à gauche, comme les présentations.
    name: 'modifier_projet',
    description: "Modifie les chiffres d'un projet, celui ouvert à droite (page Projets) : chaque changement pose une valeur à un champ, avec sa source et sa raison, que le mode Sources de l'éditeur montre au survol. Champs : marché (marche_loyer_autour en €/m²/an, marche_rue_prix_m2, marche_evolution_1an, marche_evolution_5ans, marche_quartier_nom, marche_offre_bas/moyenne/haut), ville (ville_habitants_agglo, ville_revenu_median, ville_secteur_champ1), bien (surface_m2, surface_detail, detenu_depuis, derniere_vente_annee, derniere_vente_prix), bail et locataire (bail_date_debut, echeance_bail, locataire_depuis), copropriété (quote_part_lot, charges_copropriete, provision_charges, taxe_fonciere_an), simulateur (sim_loyer_initial_ht, sim_surface, sim_prix_bien_fai, sim_prix_bien_negocie, sim_apport, sim_taux_interet, sim_duree_credit…), et les chiffres calculés forcés : valeurs_forcees.<cle> (prix_revient, rendement_net, commercial_loyer_projet, commercial_ecart, revenu_ecart, loyer_mensuel…). Jamais le titre, les clients ni les admins. Un chiffre sans source vérifiable ne s'écrit pas.",
    input_schema: {
      type: 'object',
      properties: {
        projet_id: { type: 'string' },
        changements: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              champ: { type: 'string', description: 'le nom du champ, ou un chemin pointé pour une valeur forcée (« valeurs_forcees.prix_revient »)' },
              valeur: { description: 'nombre, texte ou booléen ; null pour vider' },
              source: { type: 'string', description: "OBLIGATOIRE pour un chiffre : d'où il vient, tel que tu l'as lu (« Equimmox, baux à 500 m », « Data-B, valeur locative du quartier », « bail, article 3 », « Le Figaro Immobilier »). Jamais une source que tu n'as pas lue." },
              lien: { type: 'string', description: "la page exacte de la source, si tu l'as (https://…)" },
              raison: { type: 'string', description: "pourquoi ce changement, en une phrase (« le loyer autour d'Equimmox, plus cohérent que l'ancien chiffre saisi »)" },
            },
            required: ['champ', 'valeur'],
          },
        },
      },
      required: ['projet_id', 'changements'],
    },
  },
  {
    name: 'loyers_equimmox',
    description: "Les loyers commerciaux moyens autour d'un projet, lus sur Equimmox (les baux existants de la classe Commerces, à 500 m, surface du bien à ±20 %) : « va chercher les loyers autour dans Equimmox », « le loyer du secteur ». Nécessite le projet_id (trouver_bien ou chercher_projet). Rend la fourchette et la moyenne en €/m²/an avec leur source. Une lecture de moins de trente jours est reprise ; sinon Equimmox est interrogé, ce qui prend une à deux minutes (forcer relit). Si Equimmox n'a rien constaté, le projet retombe sur Data-B : la source rendue le dit, répète-la telle quelle. Ne dis jamais que tu n'as pas accès à Equimmox : c'est cet outil.",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' }, deal_id: { type: 'string', description: "le dossier, pour lire son adresse sans créer de projet" }, adresse: { type: 'string', description: "ou une adresse avec sa rue et sa ville ; une ville seule ne se cherche pas" }, surface: { type: 'number' }, forcer: { type: 'boolean', description: 'relire Equimmox même si une lecture récente existe : seulement si la personne le demande ; jamais juste après une lecture, qui rendrait le même chiffre' } } },
  },
  {
    name: 'prix_murs_equimmox',
    description: "Le prix des murs commerciaux au m² autour d'un projet, lu sur Equimmox (Analyse → Analyse de prix : les offres de vente de la classe Commerce, surface du bien à ±20 %, dans le rayon qu'Equimmox propose) : « estime le prix des murs avec Equimmox », « la valeur des murs du secteur », la case « Prix des murs commerciaux » ou « Valeur moyenne des murs » d'une présentation. Nécessite le projet_id. Rend Bas, Moyenne et Haut en €/m², le nombre d'offres, le rayon et la date. Ce sont des prix demandés (des annonces), pas des ventes signées : dis-le. Une lecture de moins de trente jours est reprise ; sinon une quarantaine de secondes.",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' }, deal_id: { type: 'string', description: "le dossier, pour lire son adresse sans créer de projet" }, adresse: { type: 'string', description: "ou une adresse avec sa rue et sa ville ; une ville seule ne se cherche pas" }, surface: { type: 'number' }, forcer: { type: 'boolean', description: 'relire Equimmox même si une lecture récente existe : seulement si la personne le demande' } } },
  },
  {
    name: 'ventes_dvf',
    description: "Les ventes de locaux commerciaux signées autour d'une adresse ou d'un dossier (DVF, données publiques des notaires) : « va chercher sur DVF », « qu'est-ce qui s'est vendu autour ? ». Donne le prix au m² et des exemples. Avec le deal_id (lit l'adresse du dossier) ou une adresse avec sa rue ; jamais sur une ville seule.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, adresse: { type: 'string' }, rayon: { type: 'number', description: 'en mètres, 800 par défaut' } } },
  },
  {
    name: 'verdict_prix',
    description: "Le prix des murs est-il sur ou sous-évalué ? (« il est surévalué ? », « le prix est bon ? », « c'est cher pour Lyon ? »). Croise les ventes réelles autour (DVF : même rue, puis 300 m et 500 m, surface comparable, trois dernières années) et la capitalisation (loyer ÷ taux de marché de la ville, ajusté par la grille), puis contrôle le loyer face au marché. Rend le verdict, l'écart, la confiance et ses raisons. Avec le deal_id d'un dossier ; sinon l'adresse, le prix, la surface et le loyer. Dis toujours la confiance et ce qui manque ; ne recalcule rien à la main.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string' }, adresse: { type: 'string' }, prix: { type: 'number', description: 'prix demandé, € FAI' }, surface: { type: 'number', description: 'm²' }, loyer: { type: 'number', description: 'loyer annuel HT HC, €' }, taux: { type: 'number', description: 'taux de marché en %, seulement si la personne le donne' } } },
  },
  {
    name: 'generer_prez_bancaire',
    description: "Génère la préz bancaire (projet de financement, PPTX) d'un projet de la plateforme et la dépose sur le Drive partagé en Google Slides. Nécessite l'identifiant rendu par chercher_projet. Tâche de fond : AK donnera le lien dans le chat quand c'est prêt.",
    input_schema: { type: 'object', properties: { projet_id: { type: 'string' } }, required: ['projet_id'] },
  },
  {
    name: 'recherche_web',
    description: "Une recherche sur le web, avec les pages consultées, quand la réponse n'est NI dans la plateforme NI un chiffre de marché : une enseigne ou une société (« c'est quoi Artilect FabLab ? », « qui est le locataire X ? », sa solidité), une actualité locale, un projet d'aménagement, un commerce. Rend un texte et ses sources : cite-les toujours. Ne réponds JAMAIS de mémoire sur une entité ou un fait extérieur : passe par ici. Pas pour un loyer ni un prix (Equimmox, Data-B, DVF le font).",
    input_schema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
  },
  {
    name: 'chercher_agents',
    description: "Les agents immobiliers que la plateforme connaît (carnet de contacts, grille de prospection, agents des dossiers) : « liste les agents à Paris », « les agentes à Lyon », « l'agent de chez Point de Vente », « c'est qui le 07 85 27 19 24 ? ». Filtres : ville, genre (femme ou homme, déduit du prénom : un prénom inconnu ou mixte reste « inconnu », dis-le), telephone (sous n'importe quelle écriture), recherche (nom, agence, adresse, numéro). Rend nom, mail, numéros, agence, villes, statut de prospection, nombre de dossiers apportés.",
    input_schema: { type: 'object', properties: { ville: { type: 'string' }, genre: { type: 'string', enum: ['femme', 'homme'] }, telephone: { type: 'string', description: 'retrouver un agent par son numéro' }, recherche: { type: 'string' }, limite: { type: 'number' } } },
  },
  {
    name: 'avis_dossier',
    description: "Ton avis sur un dossier de préanalyse (« t'en penses quoi du dossier glacier ? », « il vaut quoi le Devred ? ») : négo pour atteindre le rendement de la grille, prix et loyer face au marché, emplacement, preneur, clients. Calculé par le code et posté tel quel juste après ta réponse : ne le recopie pas, ne le résume pas.",
    input_schema: { type: 'object', properties: { deal_id: { type: 'string', description: 'le dossier, de chercher_dossier' } }, required: ['deal_id'] },
  },
  {
    name: 'mail_agent',
    description: "Le mail à l'agent immobilier d'un dossier (« fais un mail de feedback à l'agent », « refuse poliment », « dis-lui que l'emplacement est nul », « demande-lui les docs », « relance-le ») : rédigé, puis posté en entier dans le chat juste après ta réponse. Rien ne part : la personne relit et répond « envoie ». intention : refus (on ne donne pas suite, avant les documents ; raisons = le retour à lui faire, avec les mots de la personne, ex. « l'emplacement ne nous convient pas »), demande_documents, relance, abandon (après étude des documents ; raisons = pourquoi), presentation_client. Pour retoucher un brouillon (« plus court », « enlève la dernière phrase ») : rappelle-le avec objet et corps réécrits, ils sont pris tels quels.",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string', description: 'le dossier, de chercher_dossier' },
        intention: { type: 'string', enum: ['refus', 'demande_documents', 'relance', 'abandon', 'presentation_client'] },
        raisons: { type: 'string', description: 'le retour à donner (refus, abandon) ou les documents à demander, un par ligne' },
        objet: { type: 'string', description: 'seulement pour une retouche : le nouvel objet' },
        corps: { type: 'string', description: 'seulement pour une retouche : le nouveau corps complet' },
        a: { type: 'string', description: "l'adresse de l'agent, seulement si le dossier n'en a pas" },
      },
      required: ['deal_id', 'intention'],
    },
  },
  {
    name: 'mail_libre',
    description: "Un mail à quelqu'un qui n'a pas de dossier (« fais un mail à Jérôme Seviathan pour lui dire qui on est et demander la fiche », « écris à l'agent de Sergic »). objectif presentation : le mail de présentation de Klocka (klocka.immo, mandat de recherche, demande de la fiche commerciale), écrit par le code dans la forme fixée par l'équipe ; bien : ce qu'on cherche ou ce dont il a parlé (« murs commerciaux occupés »). objectif autre : consigne dit ce que le mail doit dire. Le brouillon est posté en entier juste après ta réponse. Rien ne part : la personne relit et répond « envoie ».",
    input_schema: {
      type: 'object',
      properties: {
        a: { type: 'string', description: "l'adresse mail du destinataire" },
        nom: { type: 'string', description: 'prénom et nom du destinataire, si connus' },
        objectif: { type: 'string', enum: ['presentation', 'autre'] },
        bien: { type: 'string', description: "presentation : ce qu'on cherche ou ce qu'il propose, dans les mots de la personne" },
        consigne: { type: 'string', description: 'autre : ce que le mail doit dire, dans les mots de la personne' },
      },
      required: ['a', 'objectif'],
    },
  },
  {
    name: 'retoucher_brouillon',
    description: "Modifie le brouillon de mail qui attend dans le chat (mail libre, mail à l'agent d'un dossier) : « objet Klocka pas Klocka Immo », « mets le site », « dis qu'on a un mandat de recherche », « plus court », « vouvoie-le ». consigne : la retouche dans les mots de la personne, toutes les demandes du message ensemble. Le mail retouché est posté en entier juste après ta réponse. Rien ne part.",
    input_schema: { type: 'object', properties: { consigne: { type: 'string' } }, required: ['consigne'] },
  },
  {
    name: 'appels_du_jour',
    description: "La liste d'appels de prospection du jour (« qui j'appelle aujourd'hui ? ») : les relances qui tombent, puis les agents qui publient régulièrement sur Equimmox dans les villes ciblées aujourd'hui, avec la raison et le numéro.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'noter_appel',
    description: "Ce qu'un agent a dit, raconté à l'Assistant Klocka : un appel qu'on a eu (« j'ai eu Rosario, pas de murs en ce moment, mandat à Cannes fin octobre ») ou un échange sans téléphone, par SMS, mail, de vive voix (« Martin d'ERA m'a écrit que le bail est renouvelé »). Même chemin qu'un rappel ou un appel rapide : l'agent est retrouvé au carnet, le récit est lu comme un appel, et les actions à cocher (contact Twenty CRM, mail « Suite à notre échange », relance) s'affichent dans le chat sous ta réponse ; rien ne part sans Valider. Plusieurs agents correspondent : l'outil rend les candidats, demande lequel ; personne : demande son agence et sa ville, ou son numéro. N'appelle pas preparer_mail pour cet échange : le mail est dans les actions.",
    input_schema: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: "le nom de la personne (ou son numéro), tel que dit" },
        agence: { type: 'string', description: "son agence, si elle est dite" },
        agent_id: { type: 'string', description: "l'identifiant rendu par un appel précédent, quand on a précisé lequel" },
        agence_id: { type: 'string', description: "l'identifiant d'agence rendu par un appel précédent, quand on a précisé laquelle" },
        ligne_twenty_id: { type: 'string', description: "l'identifiant de sa ligne Twenty CRM rendu par un appel précédent, quand on a précisé laquelle" },
        ville: { type: 'string', description: "sa ville, si elle est dite" },
        telephone: { type: 'string', description: "son numéro, s'il est dit" },
        recit: { type: 'string', description: "ce qui s'est passé pendant l'appel, avec les mots de la personne" },
      },
      required: [],
    },
  },
  // Les notes de l'équipe sur un bien (15 nov. 2026, Jules : « tout ça doit passer par le chat de l'assistant »).
  {
    name: 'noter_bien',
    description: "Garde sur un dossier ou un projet ce qu'on raconte à son sujet et qui n'entre pas dans l'analyse : ce que l'agent immobilier a dit du bien (« l'agent m'a dit que le vendeur a déjà refusé 900 k »), l'historique de la vente (« il était chez Century il y a deux ans à 1,2 M »), une info du locataire, du vendeur, de la visite. Après trouver_bien : deal_id du dossier ou projet_id du projet. La note est gardée telle que dite, avec qui et quand, sur le dossier (le projet qui en vient la voit) ; l'Intelligence en tire aussi ses faits. Pas pour un chiffre du bien à changer (dossier modifier, projet modifier), ni pour un appel de prospection avec un agent sans bien précis (noter_appel).",
    input_schema: {
      type: 'object',
      properties: {
        deal_id: { type: 'string', description: 'le dossier, rendu par trouver_bien' },
        projet_id: { type: 'string', description: 'le projet, s\'il n\'y a pas de dossier' },
        texte: { type: 'string', description: 'la note, avec les mots de la personne' },
      },
      required: ['texte'],
    },
  },
  {
    name: 'ajouter_prospect',
    description: "Ajoute un agent au carnet de prospection (« ajoute Sophie Martin de chez Barnes, 06 12 34 56 78, Cannes ») ; un agent déjà connu est complété, pas doublé.",
    input_schema: { type: 'object', properties: { nom: { type: 'string' }, agence: { type: 'string' }, email: { type: 'string' }, telephone: { type: 'string' }, ville: { type: 'string' }, remarque: { type: 'string' } }, required: ['nom'] },
  },
  {
    name: 'taches_en_cours',
    description: "Ce qu'AK est en train de faire en tâche de fond (analyses des Outils (ex-K-Data), préz), pour répondre « je suis en train de faire autre chose » ou dire où ça en est.",
    input_schema: { type: 'object', properties: {} },
  },
];

// lancer_design n'est proposé que là où il tourne (AK_DESIGN) : ailleurs, le modèle l'appelait pour rien (12 oct. 2026).
export const OUTILS = [...OUTILS_ASSISTANT.filter((o) => !EXCLUS.has(o.name)), ...OUTILS_AK].filter((o) => o.name !== 'lancer_design' || designActif());

const lien = (chemin) => `${APP_URL}${chemin}`;

// Le nom court des dossiers (« Devred - Firminy ») vit dans outils.js, avec
// le reste de ce qui touche à la plateforme ; il reste exporté d'ici pour
// les tests et les anciens imports.
export { titreCourt };

/** Ce que chaque outil K-Data demande, lisible par le modèle et par la personne. Pure. */
export function decrireOutilsKdata() {
  return CLES_OUTILS.map((cle) => ({
    outil: cle,
    nom: NOMS_KDATA[cle] || cle,
    questions: (QUESTIONS[cle] || []).filter((q) => !q.groupe).map((q) => ({
      cle: q.cle, libelle: q.libelle, type: q.type, defaut: q.defaut ?? null,
      options: q.options ? q.options.map((o) => o.valeur ?? o.value ?? o).slice(0, 12) : undefined,
    })),
    defauts: valeursParDefaut(cle),
  }));
}

/**
 * Exécute un outil d'AK, ou passe la main à l'assistant. `fond` reçoit les
 * tâches qui continuent après la réponse : c'est la veille qui les suit.
 */
// Les gestes qui coûtent ou qui créent : refaits à l'identique dans l'heure,
// ils ne repartent pas. Cinq LOI Devred pour une seule demande, c'était ça.
// Les photos du bien jointes au message : les images téléchargées par la
// veille, rangées dans les uploads avec leur adresse. Pure.
export function photosDuMessage(message) {
  return (message?.pieces || [])
    .filter((p) => p.url && p.chemin && (/^image\//i.test(p.type || '') || /\.(jpe?g|png|webp|heic|gif)$/i.test(p.nom || '')))
    .map((p) => p.url);
}

/** Ajoute des photos à la galerie d'un projet, sans doublon. Rend combien sont entrées. */
export function ajouterPhotos(projetId, urls) {
  const projet = Records.get('Project', projetId);
  if (!projet) return 0;
  const avant = (projet.photos || []).filter((u) => typeof u === 'string');
  const nouvelles = urls.filter((u) => !avant.includes(u));
  if (nouvelles.length) Records.update('Project', projetId, { photos: [...avant, ...nouvelles] });
  return nouvelles.length;
}

export const GESTES_COUTEUX = new Set(['rediger_loi', 'creer_presentation_bancaire', 'lancer_kdata', 'preanalyser_mail', 'analyser_fiche', 'faire_tout', 'creer_dossier', 'creer_projet_depuis_dossier', 'generer_prez_bancaire', 'lancer_alx']);
const CLE_GESTES = 'ak.gestes';
const DOUBLON_MS = 60 * 60 * 1000;

/**
 * Pure : la clé d'un geste, arguments triés, pour reconnaître le même geste.
 * Par personne (12 oct. 2026) : la LOI que Jules vient de faire ne bloque plus celle de Coralie.
 */
export function cleGeste(name, input = {}, qui = null) {
  const trie = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, trie(v[k])])) : v);
  return `${qui ? `${String(qui).toLowerCase()}|` : ''}${name}:${JSON.stringify(trie(input || {}))}`;
}

/** Pure : ce geste a-t-il déjà été fait dans l'heure ? Rend depuis combien de minutes, ou null. */
export function dejaFait(cle, gestes, maintenant = Date.now()) {
  const le = gestes[cle];
  return le && maintenant - le < DOUBLON_MS ? Math.max(1, Math.round((maintenant - le) / 60000)) : null;
}

// L'adresse d'un travail de marché : celle du dossier (deal_id) ou l'adresse donnée, jamais une ville seule (9 nov. 2026, Jules).
async function adresseDeMarche(input) {
  if (String(input?.adresse || '').trim()) return String(input.adresse).trim();
  if (input?.deal_id) {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (deal) { const { adresseDuLot } = await import('../deal/comparaison-marche.js'); return adresseDuLot(deal.lots?.[0] || deal); }
  }
  return null;
}

export async function executerOutil(appel, user, options = {}) {
  // Le banc d'essai : ce qui sortirait de la plateforme est simulé.
  if (auBanc() && SIMULES_AK.has(appel?.name)) return simule(appel.name);
  // Aucun outil ne doit faire tomber le tour : une exception devient un refus
  // propre, dit en clair au modele, et la vraie erreur part dans les logs.
  try {
    return await executerOutilSansFilet(appel, user, options);
  } catch (e) {
    console.warn(`[ak] outil ${appel?.name} en erreur :`, e?.stack || e);
    return { ok: false, error: `L'outil ${appel?.name} a échoué : ${e?.message || e}` };
  }
}

/**
 * Un identifiant recopié raccourci (« 444c9d83 » pour un dossier) : s'il
 * désigne un seul dossier ou un seul projet, on le complète. Le 01/10, une
 * modification de loyer a échoué en « Dossier introuvable » pour ça.
 */
export function completerIdentifiants(appel) {
  const input = { ...(appel?.input || {}) };
  const prefixe = (v) => String(v || '').trim().toLowerCase();
  const p = prefixe(input.deal_id);
  if (p.length >= 6 && !Records.findBy('Deal', 'deal_id', input.deal_id)) {
    const c = Records.list('Deal').filter((d) => String(d.deal_id || '').toLowerCase().startsWith(p));
    if (c.length === 1) input.deal_id = c[0].deal_id;
  }
  const q = prefixe(input.projet_id);
  if (q.length >= 6 && !Records.get('Project', input.projet_id)) {
    const c = Records.list('Project').filter((x) => String(x.id || '').toLowerCase().startsWith(q));
    if (c.length === 1) input.projet_id = c[0].id;
  }
  return { ...appel, input };
}

async function executerOutilSansFilet(appelBrut, user, options = {}) {
  const appel = completerIdentifiants(appelBrut);
  if (!GESTES_COUTEUX.has(appel.name)) return executerOutilBrut(appel, user, options);
  // Des photos différentes font un autre geste : les ajouter n'est pas refaire le projet.
  const cle = cleGeste(appel.name, { ...(appel.input || {}), photos_jointes: photosDuMessage(options.message) }, user?.email || null);
  const gestes = (() => { try { return JSON.parse(Meta.get(CLE_GESTES) || '{}'); } catch { return {}; } })();
  const minutes = dejaFait(cle, gestes);
  if (minutes != null) return { ok: false, deja_fait: true, error: `Déjà fait il y a ${minutes} min, pas relancé : dis-le en une ligne, sans le refaire.` };
  const r = await executerOutilBrut(appel, user, options);
  if (r?.ok !== false) {
    const frais = Object.fromEntries(Object.entries({ ...gestes, [cle]: Date.now() }).filter(([, le]) => Date.now() - le < DOUBLON_MS));
    Meta.set(CLE_GESTES, JSON.stringify(frais));
  }
  return r;
}

async function executerOutilBrut({ name, input }, user, { fond = () => {}, apres = () => {}, message = null } = {}) {
  if (name === 'mail_agent') {
    const { redigerPourLAgent } = await import('./mail-agent.js');
    const r = await redigerPourLAgent(input || {}, { user, espace: message?.espace || null, pour: message?.auteur || null });
    if (!r.ok) return r;
    // Le brouillon part mot pour mot après la réponse : le modèle ne le recopie pas.
    apres(r.texte);
    return { ok: true, a: r.brouillon.a, de: r.brouillon.de, objet: r.brouillon.objet, poste_dans_le_chat: true };
  }
  if (name === 'mail_libre') {
    const { redigerMailLibre } = await import('./mail-agent.js');
    const r = await redigerMailLibre(input || {}, { user, espace: message?.espace || null, pour: message?.auteur || null });
    if (!r.ok) return r;
    apres(r.texte);
    return { ok: true, a: r.brouillon.a, objet: r.brouillon.objet, poste_dans_le_chat: true };
  }
  if (name === 'retoucher_brouillon') {
    const { retoucherBrouillon } = await import('./mail-agent.js');
    const r = await retoucherBrouillon(message?.espace || null, input?.consigne, { pour: message?.auteur || null });
    if (!r.ok) return r;
    apres(r.texte);
    return { ok: true, fait: r.fait, objet: r.brouillon.objet, poste_dans_le_chat: true };
  }
  if (name === 'analyser_fiche' && (input.texte_du_message || input.texte) && !input.chemin) {
    const texte = String(input.texte || message?.texte || '').trim();
    if (texte.length < 80) return { ok: false, manque: ["la fiche du bien : le mail ou l'annonce de l'agent, collé ou joint"], error: "Le message ne contient pas de fiche à lire : demande-la en une ligne, n'appelle pas analyser_fiche sans elle." };
    const { analyserFiche } = await import('../deal/index.js');
    const d = await analyserFiche({ texte }, { user });
    const lot = d.lots?.[0];
    return { ok: true, cree: true, deal_id: d.deal_id, titre: nommer(d.deal_id) || lot?.synthese?.titre || 'fiche collée', verdict: lot?.synthese?.verdict || null, agent: d.agent_fiche?.phrase || null, lien: lien(`/Analyse?deal_id=${d.deal_id}`) };
  }
  if (name === 'creer_dossier') {
    const { creerCoquille } = await import('../deal/index.js');
    const dossier = creerCoquille({
      nom: titreCourt({ nom: input.nom, ville: input.ville }),
      responsables: user?.full_name ? [user.full_name] : [],
      user,
      contact_agent_email: input.agent_email ? String(input.agent_email).trim().toLowerCase() : null,
      apercu: {
        ville: input.ville || null, rue: input.rue || null, prix: input.prix || null,
        surface: input.surface || null, loyer: input.loyer || null, activite: input.activite || null,
        agent_nom: input.agent_nom || null, agent_telephone: input.agent_telephone || null, agence: input.agence || null,
      },
    });
    return { ok: true, cree: true, deal_id: dossier.deal_id, nom: dossier.nom, lien: lien(`/Analyse?deal_id=${dossier.deal_id}`) };
  }
  if (name === 'regrouper_dossiers') {
    const { regrouperDossiers } = await import('../deal/regrouper.js');
    const r = regrouperDossiers(input.deal_ids, { nom: input.nom || null, user });
    return r.ok ? { ...r, lien: lien(`/Analyse?deal_id=${r.deal_id}`) } : r;
  }
  if (name === 'analyser_fiche' || name === 'ajouter_document') {
    const chemin = String(input.chemin || '');
    if (!chemin.startsWith(CHEMIN_UPLOADS) || !fs.existsSync(chemin)) return { ok: false, error: 'Pièce jointe introuvable : elle doit venir du message.' };
    const fichier = { buffer: fs.readFileSync(chemin), filename: path.basename(chemin).replace(/^ak-\d+-/, ''), mimetype: /\.pdf$/i.test(chemin) ? 'application/pdf' : undefined, url: `/uploads/${path.relative(CHEMIN_UPLOADS, chemin).split(path.sep).join('/')}` };
    if (name === 'analyser_fiche') {
      const { analyserFiche } = await import('../deal/index.js');
      const d = await analyserFiche({ buffer: fichier.buffer, filename: fichier.filename, mimetype: fichier.mimetype, sourceUrl: fichier.url }, { user });
      const lot = d.lots?.[0];
      return { ok: true, cree: true, deal_id: d.deal_id, titre: nommer(d.deal_id) || lot?.synthese?.titre || fichier.filename, verdict: lot?.synthese?.verdict || null, agent: d.agent_fiche?.phrase || null, lien: lien(`/Analyse?deal_id=${d.deal_id}`) };
    }
    // La pièce va dans la Data Room du dossier, à l'emplacement de son type, et elle seule se lit (10 nov. 2026, Jules :
    // une pièce donnée dans le chat n'arrivait jamais dans les onglets Bail, Diagnostics…). Les autres lignes ne bougent pas.
    const { ajouterDocument } = await import('../deal/espace.js');
    const A = await import('../deal/analyse-pieces.js');
    const doc = ajouterDocument(input.deal_id, { nom: fichier.filename, url: fichier.url, mime: fichier.mimetype || null, taille: fichier.buffer.length }, user);
    if (!doc.ok) return doc;
    const type = (input.type && A.typeExiste(input.deal_id, input.type) ? input.type : null) || A.suggestion(doc.document);
    if (!type) return { ok: true, range: false, document: doc.document.nom, note: "La pièce est dans la Data Room, sans emplacement, donc pas lue : dis-le, et propose de la ranger dans l'emplacement de son type (Data Room), où un clic sur « Analyser » la lit.", lien: lien(`/Analyse?deal_id=${input.deal_id}`) };
    A.rangerPiece(input.deal_id, doc.document.id, type, user, { lire: false });
    const lue = !!A.grilleDe(A.TYPES.find((t) => t.id === type)?.grille);
    if (lue) A.enfiler(input.deal_id, doc.document.id, { uploadDir: CHEMIN_UPLOADS, user });
    return { ok: true, range: type, lecture: lue ? 'lancée : les lignes vides de son tableau se remplissent dans une minute, les autres ne bougent pas' : 'cet emplacement ne se lit pas', onglet: A.ongletDuType(type), lien: lien(`/Analyse?deal_id=${input.deal_id}`) };
  }
  if (name === 'boite_recue') { const mails = await boiteRecue(null, { limite: input.limite || 10, non_rattaches: !input.tous }); return { mails, nombre: mails.length, boite: COMPTE }; }
  if (name === 'lire_mail') return lireMail(input.id);
  if (name === 'mails_du_dossier') {
    const r = mailsDuDossier(input.deal_id);
    return Array.isArray(r) ? { mails: r } : r;
  }
  if (name === 'faire_tout') {
    const chemins = (input.chemins || []).map(String).filter((c) => c.startsWith(CHEMIN_UPLOADS) && fs.existsSync(c));
    if (!input.mail_id && !chemins.length) return { ok: false, error: 'Il faut un mail (boite_recue) ou une pièce jointe dans le message.' };
    const r = await faireTout({ mail_id: input.mail_id || null, mail_ids: input.mail_ids || [], chemins, outils: input.outils || null, user, fond });
    if (r.ok) r.lien = lien(`/Analyse?deal_id=${r.deal_id}`);
    // Plusieurs fiches dans le mail : un dossier chacune, chacun avec son lien.
    for (const d of r.dossiers || []) d.lien = lien(`/Analyse?deal_id=${d.deal_id}`);
    return r;
  }
  if (name === 'deposer_mail') {
    const r = await deposerMail({ mail_id: input.mail_id, deal_id: input.deal_id, user });
    if (r.ok) r.lien = lien(`/Analyse?deal_id=${r.deal_id}`);
    return r;
  }
  if (name === 'preanalyser_mail') {
    const m = Records.get('MailRecu', input.id);
    if (!m) return { ok: false, error: 'Mail introuvable.' };
    if (m.deal_id && Records.findBy('Deal', 'deal_id', m.deal_id)) {
      const { avisDuDossier } = await import('./avis.js');
      const texte = await avisDuDossier(m.deal_id, { lien: lien(`/Analyse?deal_id=${m.deal_id}`) });
      if (texte) apres(texte);
      return { ok: true, deja_cree: true, deal_id: m.deal_id, avis_poste_dans_le_chat: !!texte };
    }
    fond({ genre: 'preanalyse', libelle: `la préanalyse de « ${String(m.objet || 'la fiche').slice(0, 60)} »`, mail_id: m.id });
    return { ok: true, en_cours: true, retour: 'AK revient dans le chat avec le dossier et son avis dans une à deux minutes' };
  }
  if (name === 'appels_du_jour') {
    const P = await import('../prospection/index.js');
    const r = P.listeDuJour({ pour: user?.email });
    return {
      ok: true, jour: r.jour, villes_du_jour: r.villes, nombre: r.liste.length,
      appels: r.liste.slice(0, 25).map((a) => ({ agent_id: a.id, nom: a.nom, agence: a.agence, telephone: a.telephones[0] || null, ville: a.ville, raison: a.raison, pris_par: a.verrou?.nom || null })),
      page: lien('/Prospection'),
    };
  }
  if (name === 'noter_appel') {
    // Le même chemin qu'un appel (19 oct. 2026) ; dans le chat même depuis le 24 nov. 2026 (Jules : « on prend des notes
    // dans l'assistant, x m'a rappelé, il veut un mail, voici son adresse, et ça propose des actions pareil ou ça pose des
    // questions si ce n'est pas clair ») : l'agent retrouvé (carnet, puis agences des listes), le récit lu comme un appel,
    // et les actions (Twenty CRM, mail, relance) sous la réponse, à valider. Pas d'agent sûr : une question, rien de noté.
    const P = await import('../prospection/index.js');
    const RP = await import('../prospection/rappels.js');
    let id = input.agent_id || null;
    let agenceId = input.agence_id || null;
    let ligneId = input.ligne_twenty_id || null;
    const qui = [input.agent, input.agence].filter(Boolean).join(' ').trim();
    // Une précision sur l'échange noté juste avant (24 nov. 2026) : le même agent, la même note refaite.
    const precedent = RP.recitRecent(user);
    if (!id && !agenceId && !ligneId && !qui && precedent) { id = precedent.agent_id; agenceId = precedent.agence_id || null; }
    if (!id && !agenceId && !ligneId) {
      if (!qui) return { ok: false, a_preciser: true, note: "Qui a appelé ? Demande-le en une question (son nom et son agence), sans rien noter d'autre." };
      const trouves = input.agent ? P.trouver(P.agents(), input.agent) : [];
      if (trouves.length > 1) return { ok: false, plusieurs: true, candidats: trouves.slice(0, 5).map((a) => ({ agent_id: a.id, nom: a.nom, agence: a.agence, ville: a.ville, telephone: a.telephones?.[0] || null })), note: 'Plusieurs agents correspondent : demande lequel en une question (nom, agence, ville), puis rappelle noter_appel avec son agent_id.' };
      if (trouves.length === 1) id = trouves[0].id;
      else {
        // Pas au carnet : les agences des listes (nom, numéro), et leurs agents par leur nom.
        const vus = new Map();
        for (const q of [input.agence, input.agent, qui].filter(Boolean)) for (const x of RP.chercher(q)) if (!vus.has(x.cle)) vus.set(x.cle, x);
        const parNom = input.agent ? Records.list('AgenceProspect').filter((g) => (g.agents || []).some((x) => x.nom && P.trouver([{ id: 'x', nom: x.nom }], input.agent).length)) : [];
        for (const g of parNom) if (!vus.has(g.carnet_id || `ag:${g.id}`)) vus.set(g.carnet_id || `ag:${g.id}`, { cle: g.carnet_id || `ag:${g.id}`, agent_id: g.carnet_id || null, agence_id: g.id, nom: input.agent, agence: g.nom, ville: g.ville || null, telephone: g.telephone || null });
        const c = [...vus.values()];
        if (c.length > 1) return { ok: false, plusieurs: true, candidats: c.slice(0, 5).map((x) => ({ agent_id: x.agent_id, agence_id: x.agence_id, nom: x.nom, agence: x.agence, ville: x.ville, telephone: x.telephone })), note: 'Plusieurs agents ou agences correspondent : demande lequel en une question, puis rappelle noter_appel avec son agent_id ou son agence_id.' };
        if (c.length === 1) { id = c[0].agent_id; agenceId = c[0].agence_id; }
        // Ni au carnet ni dans les listes : sa ligne dans Twenty CRM, le nom à l'orthographe près (« Duranson » pour
        // « Durançon »), départagée par l'agence, la ville ou le numéro s'ils sont dits.
        const tw = !id && !agenceId ? await RP.chercherDansTwenty({ nom: input.agent || null, agence: input.agence || null, ville: input.ville || null, telephone: input.telephone || (/^[\d\s+.]{8,}$/.test(String(input.agent || '')) ? input.agent : null) }) : null;
        if (tw?.ligne) ligneId = tw.ligne.ligne_twenty_id;
        else if (tw?.lignes?.length) return { ok: false, plusieurs: true, candidats: tw.lignes, note: "Plusieurs contacts de Twenty CRM correspondent : demande lequel en une question (nom, agence, ville), puis rappelle noter_appel avec son ligne_twenty_id." };
        else if (!id && !agenceId) return { ok: false, inconnu: true, note: `Ni le carnet, ni les listes, ni Twenty CRM ne connaissent « ${qui} » : demande en une question son agence et sa ville, ou son numéro. Ou propose de l'ajouter au carnet comme nouveau contact, et attends sa réponse : n'appelle ni ajouter_prospect ni preparer_mail avant. Une fois ajouté (ajouter_prospect), rappelle noter_appel avec le même récit.` };
      }
    }
    if (String(input.recit || '').trim().length < 10) return { ok: false, recit_manquant: true, trouve: { agent_id: id, agence_id: agenceId, ligne_twenty_id: ligneId }, note: "L'agent est retrouvé : demande seulement ce qu'il a dit, avec ses mots, puis rappelle noter_appel avec ces identifiants et le récit." };
    const r = await RP.raconter(input.recit, user);
    if (!r.ok) return r;
    const i = await RP.identifier(r.rappel.id, { agent_id: id, agence_id: agenceId, monday_ligne_id: ligneId }, user);
    if (!i.ok) return i;
    // Le même agent que l'échange noté juste avant : le récit est refait avec la précision, l'ancienne note retirée.
    const refait = !!precedent && precedent.id !== r.rappel.id && i.rappel.agent?.id === precedent.agent_id;
    if (refait) RP.noter(r.rappel.id, RP.recitPrecise(precedent.notes, input.recit), user);
    const a = await RP.analyser(r.rappel.id, refait ? { remplace: precedent.appel_id } : {}, user);
    if (!a.ok) return a;
    if (refait) RP.remplacerRecit(precedent.id, r.rappel.id, user);
    const agent = i.rappel.agent?.nom || input.agent || null;
    if (a.rien_de_nouveau) return { ok: true, echange_id: r.rappel.id, agent, rien_de_nouveau: true, note: "Rien d'exploitable dans le récit : demande ce qui s'est dit, en une question." };
    const pm = (a.appel?.propositions || []).find((p) => p.type === 'mail');
    const surMail = !pm ? null
      : pm.deja_parti ? 'Le mail est déjà parti : il reste dans les actions, décoché.'
        : pm.adresse_dite?.lue ? `L'adresse dictée « ${pm.adresse_dite.dite} » est lue comme ${pm.adresse_dite.lue}, l'adresse connue de l'agence : dis-le en quelques mots, sans poser de question.`
          : pm.adresse_dite ? `L'adresse dictée « ${pm.adresse_dite.dite} » est incomplète et ne ressemble à aucune adresse connue de l'agence : demande-la en une question courte.`
            : !pm.a && pm.prevu ? "Son adresse mail manque : demande-la en une question courte." : null;
    return {
      ok: true, echange_id: r.rappel.id, agent, agence: i.rappel.agent?.agence || i.rappel.agence?.nom || null, compris: a.appel?.resume || null,
      avertissements: (i.rappel.avertissements || []).map((x) => x.texte),
      ...(refait ? { refait: true } : {}),
      note: [
        refait ? "Cette note refait celle de l'échange précédent avec la précision : les actions de l'ancienne sont retirées d'elles-mêmes, seules celles sous ta réponse comptent. Ne dis pas de ne pas valider l'ancienne, ne t'excuse pas." : null,
        "Les actions de cet échange (contact Twenty CRM, mail « Suite à notre échange », relance) s'affichent sous ta réponse, à cocher puis valider : ne prépare aucun mail toi-même et ne donne pas de lien. Dis en une ou deux phrases ce que tu as compris.",
        surMail,
        "Ne pose pas d'autre question : ce qui a été dit suffit pour noter l'échange.",
      ].filter(Boolean).join(' '),
    };
  }
  if (name === 'noter_bien') {
    if (user?.role !== 'admin') return { ok: false, error: 'Les notes des biens sont réservées à l\'équipe.' };
    const { noterSurLeBien } = await import('../deal/notes-equipe.js');
    const r = noterSurLeBien({ deal_id: input.deal_id, projet_id: input.projet_id }, input.texte, user);
    if (!r.ok) return r;
    // L'Intelligence en tire ses faits à part, rattachés au bien ; une panne n'empêche pas la note d'être gardée.
    const liens = [r.deal_id ? { type_entite: 'dossier', entite_id: r.deal_id } : null, r.projet_id ? { type_entite: 'projet', entite_id: r.projet_id } : null].filter(Boolean);
    import('../layer.js').then((C) => C.noter(`${r.titre ? `Sur « ${r.titre} » : ` : ''}${r.note.texte}`, { user, liens })).catch((e) => console.warn(`[noter_bien] Intelligence : ${e?.message || e}`));
    return { ok: true, sur: r.sur, titre: r.titre, notes_sur_ce_bien: r.nombre, note: `Noté sur le ${r.sur}${r.titre ? ` « ${r.titre} »` : ''}. Dis-le en une ligne, sans répéter la note.` };
  }
  if (name === 'ajouter_prospect') {
    const P = await import('../prospection/index.js');
    if (!input.email && !input.telephone) return { ok: false, error: 'Il me faut un mail ou un numéro pour pouvoir l\'appeler.' };
    const r = P.integrer([{ nom: input.nom, agence: input.agence || null, email: input.email, telephone: input.telephone, ville: input.ville || null, source: 'Ajouté par AK', remarque: input.remarque || null }]);
    return r.crees.length ? { ok: true, ajoute: true, nom: input.nom } : { ok: true, ajoute: false, deja_connu_et_complete: true };
  }
  if (name === 'chercher_agents') {
    const agents = chercherAgents(input || {});
    return { ok: true, nombre: agents.length, agents, note: input?.genre ? 'genre déduit du prénom' : null };
  }
  if (name === 'recherche_web') {
    const { invokeLLMGrounded } = await import('../llm.js');
    const r = await invokeLLMGrounded({ prompt: `Recherche pour un professionnel de l'immobilier commercial, en français, réponse courte et factuelle, avec les sources : ${String(input.question || '').slice(0, 800)}` }).catch((e) => { throw new Error(e?.message || 'recherche indisponible'); });
    if (!r) return { ok: false, error: "La recherche web n'est pas branchée dans cette session. Dis-le simplement, ne réponds pas de mémoire." };
    return { ok: true, texte: r.text.slice(0, 4000), sources: (r.sources || []).slice(0, 8), note: 'Cite les sources ; sans source, ne l\'affirme pas.' };
  }
  if (name === 'ventes_dvf') {
    const { adresseAvecRue } = await import('../adresse-ban.js');
    const adresse = await adresseDeMarche(input);
    if (!adresseAvecRue(adresse || '')) return { ok: false, error: input.deal_id ? "Ce dossier n'a pas d'adresse lisible : complète-la, ou donne-moi une adresse." : "DVF cherche autour d'une adresse : donne la rue." };
    const { ventesAutour } = await import('../dvf.js');
    const r = await ventesAutour(adresse, { rayon: Number(input.rayon) || 800, user });
    if (!r.ok) return r;
    const v = r.resultat || {};
    return { ok: true, adresse, source: 'DVF (Demandes de valeurs foncières)', prix_m2: v.prix_m2 || null, ventes: (v.ventes || []).slice(0, 10).map((x) => ({ date: x.date, adresse: x.adresse, surface: x.surface, prix: x.prix, prix_m2: x.prix_m2, distance_m: x.distance_m })), note: 'Des ventes signées, publiques. Cite DVF.' };
  }
  if (name === 'verdict_prix') {
    const { verdictPrixDossier, verdictPrixAdresse } = await import('../deal/verdict-prix.js');
    let r;
    if (input.deal_id) {
      const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
      if (!deal) return { ok: false, error: 'Dossier introuvable.' };
      r = await verdictPrixDossier(deal, 0, { taux: input.taux, user });
    } else {
      const { adresseAvecRue } = await import('../adresse-ban.js');
      if (!adresseAvecRue(String(input.adresse || ''))) return { ok: false, error: "Il me faut l'adresse avec la rue, ou le dossier." };
      r = await verdictPrixAdresse({ adresse: input.adresse, prix: input.prix, surface: input.surface, loyer: input.loyer, taux: input.taux, user });
    }
    if (!r.ok) return r;
    return { ...r, comparaison: r.comparaison ? { ...r.comparaison, ventes: r.comparaison.ventes.slice(0, 6) } : null, source: 'DVF (actes des notaires) et taux validés de la ville' };
  }
  if (name === 'renommer_projet') {
    const { renommerProjet } = await import('../projet-edition.js');
    const r = renommerProjet(input.projet_id, input.titre, user);
    return r.ok ? { ok: true, titre: r.titre } : { ok: false, error: r.error };
  }
  if (name === 'avis_dossier') {
    if (!Records.findBy('Deal', 'deal_id', input.deal_id)) return { ok: false, error: 'Dossier introuvable.' };
    const { avisDuDossier } = await import('./avis.js');
    const texte = await avisDuDossier(input.deal_id, { lien: lien(`/Analyse?deal_id=${input.deal_id}`) });
    if (texte) apres(texte);
    return { ok: !!texte, avis_poste_dans_le_chat: !!texte };
  }
  if (name === 'chercher_drive') return chercherSurLeDrive(input);
  if (name === 'ranger_drive') {
    const chemin = String(input.chemin || '');
    if (!chemin.startsWith(CHEMIN_UPLOADS) || !fs.existsSync(chemin)) return { ok: false, error: 'Pièce jointe introuvable : elle doit venir du message.' };
    return rangerSurLeDrive({ deal_id: input.deal_id, chemin, nom: input.nom || null });
  }
  if (name === 'bloquer_rdv') return bloquerRendezVous(input, user);
  if (name === 'agenda') { const r = await agendaDuJour(input.jour, user); return Array.isArray(r) ? { jour: input.jour, rendez_vous: r } : r; }
  if (name === 'rediger_loi') {
    const { manquants, champsDepuisDeal, champsDepuisProjet } = await import('./loi.js');
    const O = await import('../offres.js');
    const existante = input.loi_id ? Records.get(O.ENTITE, input.loi_id) : null;
    if (input.loi_id && !existante) return { ok: false, error: 'LOI introuvable.' };
    const projetId = input.projet_id || existante?.projet_id || null;
    const projet = projetId ? Records.get('Project', projetId) : null;
    if (input.projet_id && !projet) return { ok: false, error: 'Projet introuvable : chercher_projet pour son identifiant.' };
    const dealId = input.deal_id || existante?.deal_id || projet?.deal_id || null;
    const deal = dealId ? Records.findBy('Deal', 'deal_id', dealId) : null;
    if (input.deal_id && !deal) return { ok: false, error: 'Dossier introuvable.' };
    const donnes = Object.fromEntries(Object.entries(input).filter(([k, v]) => !['deal_id', 'projet_id', 'format', 'loi_id', 'textes'].includes(k) && v !== undefined && v !== null && v !== ''));
    // Le projet d'abord, le dossier d'où il vient pour ce qu'il ne dit pas.
    const sansVide = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
    const duBien = { ...(deal ? sansVide(champsDepuisDeal(deal)) : {}), ...(projet ? sansVide(champsDepuisProjet(projet)) : {}) };
    const champs = { ...(existante ? existante.champs : duBien), ...donnes };
    // D'où vient chaque champ : les sources que la page Offres montre sous la réponse.
    const duProjet = projet ? sansVide(champsDepuisProjet(projet)) : {};
    const origines = existante ? { ...(existante.origines || {}) } : Object.fromEntries(Object.keys(duBien).map((k) => [k, k in duProjet ? 'projet' : 'dossier']));
    for (const k of Object.keys(donnes)) origines[k] = 'chat';
    // « À l'attention de » (30 oct. 2026, Jules) : l'agent lié au bien dans Twenty CRM et son agence, tant que la lettre n'en dit rien.
    const { attentionDuBien, attentionAPoser } = await import('../offres-agent.js');
    const agentDuBien = projet || deal ? await attentionDuBien({ projet, deal }) : null;
    for (const [k, v] of Object.entries(attentionAPoser(champs, agentDuBien))) { champs[k] = v; origines[k] = agentDuBien.origine; }
    const attention = [champs.attention_nom, champs.attention_representant].filter(Boolean).join(', ') || null;
    const m = manquants(champs);
    if (m.length) return { ok: false, manque: m.map((x) => x.question), champs_connus: champs, ...(attention ? { a_l_attention_de: `${attention}${agentDuBien?.origine === 'crm' ? ' (Twenty CRM)' : ''}` } : {}) };
    const lien = (id) => `/Offres?loi=${id}`;
    // Une correction de la lettre ouverte : elle se met à jour à droite.
    if (existante) {
      O.modifierLettre(existante.id, { champs, textes: input.textes || null, origines });
      return { ok: true, loi_id: existante.id, lien: lien(existante.id), note: 'La LOI est à jour, à droite. Dis ce qui a changé en une ligne.' };
    }
    // Le pilote (7 déc. 2026, Jules : « écris une offre, ça va se faire automatiquement, on voit l'écran ») : la lettre naît
    // avec ce que le dossier sait ; l'écran y écrit ce qui a été dit dans le chat (src/lib/pilote-offre.js), sans autre appel à l'IA.
    if (message?.pilote) {
      // L'étape Offre reste fermée tant que la fiche du bien est incomplète (la même règle que le clic, routes/preanalyse.js).
      const { etapeMax } = await import('../deal/etapes.js');
      if (deal && etapeMax(deal) < 4 && !deal.test) {
        const { infosDuBien } = await import('../deal/infos-du-bien.js');
        const infos = infosDuBien(dealId);
        if (infos && !infos.complet) return { ok: false, error: `L'étape Offre de ce dossier est encore fermée : il manque, dans la fiche du bien (Data Room), ${infos.manquants.join(', ')}. Dis-le en une ligne ; rien n'a été créé.` };
      }
      const depart = Object.fromEntries(Object.entries(champs).filter(([k]) => !(k in donnes)));
      const originesDepart = Object.fromEntries(Object.entries(origines).filter(([k]) => !(k in donnes)));
      const neuve = O.creerLettre({ champs: depart, origines: originesDepart, deal_id: dealId, projet_id: projetId, user, modele: 'classique' });
      if (input.textes) O.modifierLettre(neuve.id, { textes: input.textes });
      const pilote = { tache: 'offre', deal_id: dealId, loi_id: neuve.id, titre: deal ? deal.titre || deal.nom || deal.lots?.[0]?.synthese?.titre || null : projet?.titre || champs.adresse_bien || null, champs: donnes, ...(input.textes ? { textes: Object.keys(input.textes) } : {}) };
      // Depuis l'extension, Klocka s'ouvre dans un autre onglet : le plan l'y attend (POST /api/offres/:id/pilote).
      if (message.page === 'extension') Records.update(O.ENTITE, neuve.id, { pilote });
      return {
        ok: true, nouvelle: true, loi_id: neuve.id, ...(attention ? { a_l_attention_de: attention } : {}),
        pilote,
        note: "L'écran ouvre maintenant Klocka sur l'offre et remplit la lettre sous les yeux de la personne. Dis en une ligne courte que tu t'en occupes, sans lien, et sans dire qu'elle est finie.",
      };
    }
    const l = O.creerLettre({ champs, origines, deal_id: dealId, projet_id: projetId, user });
    if (input.textes) O.modifierLettre(l.id, { textes: input.textes });
    // Dans l'application, la lettre est prête tout de suite : une
    // notification « Relire » mène à la page Offres.
    if (String(message?.espace || '').startsWith('app:')) {
      // Depuis la page Offres, la lettre s'ouvre déjà à droite : pas de notification.
      if (message?.page === 'offres') return { ok: true, nouvelle: true, loi_id: l.id, lien: lien(l.id), ...(attention ? { a_l_attention_de: attention } : {}), note: "La LOI est ouverte à droite, éditable." };
      // Depuis l'étape Offre d'un dossier, de même : elle s'affiche à droite (28 oct. 2026).
      if (message?.page === 'dossiers') return { ok: true, nouvelle: true, loi_id: l.id, lien: lien(l.id), ...(attention ? { a_l_attention_de: attention } : {}), note: "La LOI est ouverte à droite, dans l'étape Offre du dossier, éditable." };
      // Depuis un autre chat (24 nov. 2026, Jules) : l'écran part tout seul sur Offres, cette conversation à gauche et la
      // lettre à droite ; plus de notification « Relire », ni de lien à donner.
      return { ok: true, nouvelle: true, loi_id: l.id, ...(attention ? { a_l_attention_de: attention } : {}), note: "La LOI est prête : l'écran s'ouvre tout seul sur la page Offres, cette conversation à gauche et la lettre à droite, éditable, avec Word et PDF. Dis-le en une ligne, sans lien ni adresse de page." };
    }
    fond({ genre: 'loi', libelle: `la LOI pour ${champs.adresse_bien}`, champs, format: input.format === 'pdf' ? 'pdf' : 'docx', deal_id: dealId });
    return { ok: true, loi_id: l.id, note: 'La lettre se rédige ; AK la pose dans le chat dans une minute, à relire avant envoi.' };
  }
  if (name === 'preparer_signature') {
    if (!message?.pilote) return { ok: false, error: "La signature se prépare depuis Klocka ou l'extension, sur ordinateur." };
    const O = await import('../offres.js');
    const l = input.loi_id ? Records.get(O.ENTITE, input.loi_id) : input.deal_id ? O.derniereLettreDuDossier(input.deal_id) : null;
    if (!l) return { ok: false, error: "Aucune LOI trouvée : il faut d'abord la rédiger, ou dire laquelle." };
    const { manquants } = await import('./loi.js');
    const m = manquants(Records.get(O.ENTITE, l.id).champs || {});
    if (m.length) return { ok: false, manque: m.map((x) => x.question), error: 'La LOI est incomplète : elle ne part pas à la signature.' };
    return { ok: true, signer: l.id, note: "« Qui signe ? » s'ouvre à l'écran. Dis en une ligne de vérifier le mail de l'acquéreur ; ensuite Yousign se prépare tout seul, et c'est la personne qui envoie. Ne dis jamais que c'est envoyé." };
  }
  if (name === 'inserer_asset') {
    const N = await import('../emailing/newsletters.js');
    const r = await N.insererAsset(String(input.newsletter_id || ''), Number(input.mail), input.asset);
    if (!r.ok) return r;
    return { ok: true, newsletter_id: input.newsletter_id, note: `« ${r.asset} » est dans le mail ${r.rang}, avant la signature, visible à droite. Dis-le en une ligne.` };
  }
  if (name === 'rediger_newsletter') {
    const N = await import('../emailing/newsletters.js');
    const E = await import('../emailing/index.js');
    const nouveaux = (input.mails || []).slice(0, 26).map((m, i) => ({
      objet: m.objet || '', apercu: m.apercu || '',
      design: { theme: m.theme || 'clair', blocs: (m.blocs || []).map((b, k) => ({
        id: `b${Date.now().toString(36)}${i}${k}`, type: b.type,
        ...(b.type === 'signature' ? { texte: String(b.texte || '').trim() || "L'équipe Klocka" } : b.texte != null ? { texte: b.texte } : {}),
        ...(b.lien ? { lien: b.lien } : {}), ...(b.src ? { src: b.src } : {}),
        ...(Array.isArray(b.items) ? { items: b.items.slice(0, 9).map((x) => (b.type === 'chiffres' ? { label: String(x?.label || ''), valeur: String(x?.valeur || ''), ...(x?.fort ? { fort: true } : {}) } : { titre: String(x?.titre || ''), texte: String(x?.texte || '') })) } : {}),
        ...(Array.isArray(b.entetes) ? { entetes: b.entetes.slice(0, 2).map(String) } : {}),
        ...(Array.isArray(b.lignes) ? { lignes: b.lignes.slice(0, 10).map((x) => ({ a: String(x?.a || ''), b: String(x?.b || '') })) } : {}),
        ...Object.fromEntries(['titre', 'lien_texte', 'sous_titre', 'initiale', 'auteur', 'ton', 'vide'].filter((k) => b[k] != null).map((k) => [k, String(b[k])])),
      })) },
    }));
    if (!nouveaux.length) return { ok: false, error: 'Une newsletter a au moins un mail.' };
    const toutes = E.listes();
    const listes = (input.listes || []).map((x) => toutes.find((l) => l.nom === x)?.id).filter(Boolean);
    const reglages = { ...(input.nom ? { nom: input.nom } : {}), ...(listes.length ? { listes } : {}), ...(input.depart ? { depart: input.depart } : {}), ...(input.rythme_jours ? { rythme_jours: input.rythme_jours } : {}), ...(input.heure ? { heure: input.heure } : {}) };
    const { Records } = await import('../db.js');
    let n = input.newsletter_id ? Records.get(N.NEWSLETTER, input.newsletter_id) : null;
    if (input.newsletter_id && !n) return { ok: false, error: 'Newsletter introuvable.' };
    if (!n) n = N.creerNewsletter({ nom: input.nom || 'Nouvelle newsletter', listes }, user);
    // Les mails partis restent ; les autres sont remplacés, dans l'ordre, et repassent en brouillon.
    const partis = (n.mails || []).filter((m) => m.statut === 'envoye');
    const restants = (n.mails || []).filter((m) => m.statut !== 'envoye');
    // Les polices, la mise en page, le numéro et la marque choisis dans l'éditeur restent : AK réécrit les textes, pas le dessin.
    const polices = (d) => (d ? Object.fromEntries(['police', 'police_titres', 'gabarit', 'numero', 'marque', 'logo', 'accent'].filter((k) => d[k] != null).map((k) => [k, d[k]])) : {});
    const mails = [...partis, ...nouveaux.map((m, i) => ({ ...(restants[i] || {}), id: restants[i]?.id || `m${Date.now().toString(36)}${i}`, ...m, ...(m.design ? { design: { ...polices(restants[i]?.design), ...m.design } } : {}), statut: 'brouillon', date: restants[i]?.date || null }))];
    Records.update(N.NEWSLETTER, n.id, { mails });
    const r = N.modifierNewsletter(n.id, reglages);
    if (!r.ok) return r;
    return { ok: true, nouvelle: !input.newsletter_id, newsletter_id: n.id, mails: nouveaux.length, note: input.newsletter_id ? 'La newsletter est à jour, à droite ; les mails réécrits sont repassés en brouillon. Dis ce qui a changé en une ou deux lignes.' : "La newsletter est ouverte à droite, ses mails en brouillon, datés au rythme choisi. Résume-la (l'idée de chaque mail et sa date), propose une ou deux pistes, et rappelle qu'il faut choisir les listes et marquer chaque mail Prêt. Ne recopie pas les mails." };
  }
  if (name === 'rediger_sequence') {
    const E = await import('../emailing/index.js');
    // Le modèle compte en jours depuis l'inscription ; la séquence garde
    // l'écart avec l'email précédent (ce que montre et règle l'éditeur).
    let avant = 0;
    const etapes = (input.etapes || []).slice(0, 12).map((e, i) => {
      const jour = Number.isFinite(Number(e.jour)) ? Math.max(avant, Number(e.jour)) : avant + Math.max(0, Number(e.delai_jours) || 0);
      const delai = i === 0 ? 0 : jour - avant;
      avant = i === 0 ? 0 : jour;
      return {
        id: `e${Date.now().toString(36)}${i}`,
        delai_jours: delai,
        objet: e.objet || '', apercu: e.apercu || '',
        design: { theme: e.theme || 'clair', blocs: (e.blocs || []).map((b, k) => ({
          id: `b${Date.now().toString(36)}${i}${k}`, type: b.type,
          ...(b.type === 'signature' ? { texte: String(b.texte || '').trim() || "L'équipe Klocka" } : b.texte != null ? { texte: b.texte } : {}),
          ...(b.lien ? { lien: b.lien } : {}), ...(b.src ? { src: b.src } : {}),
        })) },
      };
    });
    if (!etapes.length) return { ok: false, error: 'Une séquence a au moins un email.' };
    const listes = E.listes().map((l) => l.nom);
    const liste = input.liste && listes.includes(input.liste) ? input.liste : undefined;
    if (input.sequence_id) {
      const r = E.modifierSequence(input.sequence_id, { etapes, ...(input.nom ? { nom: input.nom } : {}), ...(liste ? { liste } : {}) });
      if (!r.ok) return r;
      return { ok: true, sequence_id: input.sequence_id, emails: etapes.length, note: 'La séquence est à jour, à droite. Dis ce qui a changé en une ou deux lignes, sans recopier les emails.' };
    }
    const s = E.creerSequence({ nom: input.nom || 'Nouvelle séquence', liste: liste || null }, user);
    E.modifierSequence(s.id, { etapes });
    return { ok: true, nouvelle: true, sequence_id: s.id, emails: etapes.length, note: "La séquence est ouverte à droite, en brouillon, éditable sur place. Résume-la en quelques lignes (l'idée de chaque email et son jour), puis propose une ou deux pistes pour l'améliorer. Ne recopie pas les emails." };
  }
  if (name === 'lancer_design') {
    const { designActif } = await import('./design.js');
    if (!designActif()) return { ok: false, error: "Les projets Claude Code ne sont pas activés sur ce serveur (AK_DESIGN)." };
    fond({ genre: 'design', libelle: `le projet « ${String(input.demande).slice(0, 80)} »`, demande: String(input.demande) });
    return { ok: true, note: 'Claude Code s\'y met sur une copie du dépôt ; AK donnera la branche dans le chat quand c\'est prêt.' };
  }
  if (name === 'version') {
    const { versionQuiTourne } = await import('./veille.js');
    return { version: versionQuiTourne(), consigne_contient: input.mot ? consigneActuelle().includes(input.mot) : null, modele: MODELE || 'celui de la plateforme' };
  }
  if (name === 'retenir') return retenir({ sujet: input.sujet, fait: input.fait, par: message?.auteur?.affiche || null, pour: input.personnelle ? user?.email || null : null });
  if (name === 'oublier') return oublier(input.id);
  // « Ouvre la fiche de Rachel Peyrabout » (23 nov. 2026, Jules : l'assistant récitait Twenty au lieu d'ouvrir la fiche).
  // « C'était 2 » après le compte rendu d'un transfert (23 nov. 2026, Jules).
  if (name === 'corriger_transfert') {
    const { corrigerTransfert } = await import('../haka/compte-rendu-transfert.js');
    return corrigerTransfert(input || {}, user);
  }
  // « Séparément » ou « en un seul lot » à la question d'un portefeuille transféré (24 nov. 2026, Jules).
  if (name === 'repondre_portefeuille') {
    const { repondrePortefeuille } = await import('../haka/compte-rendu-transfert.js');
    return repondrePortefeuille(input || {}, user);
  }
  if (name === 'preparer_passation' || name === 'passer_a' || name === 'retour_passation') {
    if (user?.role !== 'admin') return { ok: false, error: "La passation est réservée à l'équipe." };
    const P = await import('../fiche-dossier/passation.js');
    if (name === 'preparer_passation') return P.preparer(user, { jours: input?.jours || 21 });
    if (name === 'passer_a') return P.passer(user, input || {});
    return P.retour(user);
  }
  if (name === 'ouvrir_fiche') {
    const { ficheAOuvrir } = await import('../fiche-dossier/ouvrir.js');
    return ficheAOuvrir(input || {}, user);
  }
  // L'Intelligence (le Layer) : outils renommés le 15 oct. 2026 ; les anciens noms (chercher_cerveau, historique, noter) restent acceptés.
  if (name === 'chercher_cerveau') name = 'layer_chercher';
  if (name === 'historique') name = 'layer_fiche';
  if (name === 'noter') name = 'layer_noter';
  if (name === 'layer_chercher' || name === 'layer_fiche' || name === 'layer_noter') {
    const C = await import('../layer.js');
    if (user?.role !== 'admin') return { ok: false, error: 'L’Intelligence est réservée à l\'équipe.' };
    const pour = (f) => ({ id: f.id, date: String(f.date).slice(0, 10), type: f.type, statut: f.statut, resume: f.resume, personne: f.personne, citation: f.citation, echeance: f.echeance, fiches: f.fiches.map((x) => x.libelle), source: f.source ? `${f.source.type}${f.source.titre ? ` « ${f.source.titre} »` : ''}, ${String(f.source.date).slice(0, 10)}${f.source.auteur ? `, par ${f.source.auteur}` : ''}` : null, source_id: f.source?.id || null });
    if (name === 'layer_chercher') {
      const faits = await C.chercher(input || {}, { par: user?.email });
      return { ok: true, requete_id: faits.requete_id || null, faits: faits.map(pour), nombre: faits.length, ...(faits.length ? {} : { rien: 'Aucun fait validé ne répond. Dis-le tel quel, n\'invente pas, et propose de noter l\'information si la personne la connaît.' }), a_valider: C.nombreAValider() };
    }
    if (name === 'layer_fiche') {
      // Phase 5 : la synthèse d'abord, la frise sur demande.
      const { ficheLayer } = await import('../layer-syntheses.js');
      const f = ficheLayer(input.type_entite, input.id);
      return {
        ok: true,
        synthese: f.synthese ? { lignes: f.synthese.lignes, genere_le: f.synthese.genere_le, perimee: f.synthese.perime } : null,
        engagements: f.engagements, derniers_faits: f.faits, total_faits: f.total,
        ...(input.detail ? { frise: C.historique(input.type_entite, input.id).map(pour) } : {}),
        ...(f.total ? {} : { rien: "Rien dans l'Intelligence sur cette fiche. Dis-le tel quel, et propose de noter (layer_noter) si la personne sait quelque chose." }),
      };
    }
    if (input.question_id) {
      const q = await C.repondre(String(input.question_id), String(input.texte || ''), { user });
      return q.ok ? { ok: true, decision: q.fait?.resume || null, valide: 'La réponse vient de la personne qui a tranché : validée d\'office, rattachée au dossier.' } : q;
    }
    const r = await C.noter(String(input.texte || ''), { user });
    return r.ok ? { ok: true, source_id: r.source_id, faits: (r.faits || []).map((f) => ({ type: f.type, resume: f.resume, statut: f.statut })), doublons: r.doublons, en_attente: 'Les faits attendent la validation de Jules (Intelligence > À valider).' } : r;
  }
  if (name === 'souvenirs') return { souvenirs: souvenirs(200).filter((s) => !s.pour || s.pour === String(user?.email || '').toLowerCase()).map((s) => ({ id: s.id, sujet: s.sujet, fait: s.fait, personnelle: !!s.pour })) };
  if (name === 'verifier_renta') return verifierRenta(input);
  if (name === 'chercher_biens') { const biens = chercherBiens(input); return { biens, nombre: biens.length }; }
  if (name === 'note_d_appel') {
    const { traiterNoteAppel } = await import('../deal/appels.js');
    return traiterNoteAppel(String(input.texte || ''), { user });
  }
  if (name === 'fiche_client_decouverte') {
    const { extraireClient } = await import('../clients-decouverte.js');
    return { ok: true, champs: await extraireClient(String(input.texte || ''), { par: user }), a_relire: 'la fiche s’affiche sous la réponse, à relire et créer' };
  }
  if (name === 'echeances') {
    const { echeances } = await import('../deal/echeances.js');
    const e = echeances();
    return { ok: true, sans_reponse: e.sans_reponse.length, engagements: e.engagements.length, silencieux: e.silencieux.length, plus_urgent: e.sans_reponse[0] || e.engagements[0] || e.silencieux[0] || null };
  }
  if (name === 'verifier_presentation') {
    const chemin = String(input.chemin || '');
    if (!chemin.startsWith(CHEMIN_UPLOADS) || !fs.existsSync(chemin)) return { ok: false, error: 'Pièce jointe introuvable : elle doit venir du message.' };
    const { verifierPresentation } = await import('./verifier-presentation.js');
    return verifierPresentation({ chemin, projet_id: input.projet_id || null, deal_id: input.deal_id || null }, { user });
  }
  if (name === 'lire_piece') {
    const chemin = String(input.chemin || '');
    if (!chemin.startsWith(CHEMIN_UPLOADS) || !fs.existsSync(chemin)) return { ok: false, error: 'Pièce jointe introuvable : elle doit venir du message.' };
    return lirePiece(chemin);
  }
  if (name === 'chercher_cible') { const cibles = chercherCibles(input.recherche); return { cibles, nombre: cibles.length }; }
  if (name === 'brouillon_proprietaire') {
    const { redigerBrouillon } = await import('../alx/enrichir.js');
    const r = await redigerBrouillon(input.cible_id, { canal: input.canal || null, user });
    return { ok: true, brouillon: r.brouillon, enseigne: r.cible?.enseigne || null, proprietaire: r.cible?.foncier?.choix?.nom || null };
  }
  if (name === 'alx_societes') {
    const { trouverSociete } = await import('../alx/chat.js');
    const r = await trouverSociete(input.ville, input.recherche || '');
    if (r.erreur) return { ok: false, error: r.erreur };
    const q = String(input.recherche || '').toLowerCase();
    const liste = (q ? r.toutes.filter((x) => `${x.nom} ${x.murs.map((m) => `${m.adresse} ${m.rue || ''} ${m.enseigne || ''}`).join(' ')}`.toLowerCase().includes(q)) : r.toutes.filter((x) => x.demarchable)).slice(0, 15);
    return {
      ok: true, total: r.toutes.length, demarchables: r.toutes.filter((x) => x.demarchable).length,
      envoyes: r.toutes.filter((x) => ['envoye', 'relance_prete', 'relance_envoyee'].includes(x.etat)).length, reponses: r.toutes.filter((x) => x.etat === 'repondu').length,
      societes: liste.map((x) => ({ nom: x.nom, forme: x.forme, murs: x.murs.map((m) => `${m.adresse}${m.enseigne ? ` (${m.enseigne})` : ''}`), gerants: x.gerants.map((g) => `${g.prenom} ${g.nom}${g.tranche_age ? ` ${g.tranche_age}` : ''}`), mail: x.contacts.find((c) => c.email)?.email || null, etat: x.etat })),
      tableau: lien(`/ALX?ville=${r.ville.id}`),
    };
  }
  if (name === 'alx_message') {
    const C = await import('../alx/chat.js');
    const D = await import('../alx/demarchage.js');
    let r = await C.trouverSociete(input.ville, input.societe);
    if (r.erreur) return { ok: false, error: r.erreur };
    let s = /^suivant/i.test(String(input.societe)) ? r.toutes.find((x) => x.demarchable && x.pile !== 'ecartee' && x.contacts.some((c) => c.email) && !['envoye', 'relance_prete', 'relance_envoyee', 'repondu', 'refus'].includes(x.etat)) : r.societe;
    if (!s) return { ok: false, error: 'Aucune société ne correspond.' };
    if (input.objet && input.corps && s.message) D.modifierMessage(r.ville.id, s.cle, { objet: input.objet, corps: input.corps });
    else if (!s.message) await D.redigerPourSociete(r.ville.id, s.cle, user);
    s = D.societesDeLaVille(r.ville.id).find((x) => x.cle === s.cle);
    C.mettreEnAttente(message?.espace, r.ville.id, s.cle);
    apres(C.afficher(s));
    return { ok: true, poste_dans_le_chat: true, societe: s.nom };
  }
  if (name === 'alx_appel') {
    const C = await import('../alx/chat.js');
    const D = await import('../alx/demarchage.js');
    const r = await C.trouverSociete(input.ville, input.societe);
    if (r.erreur || !r.societe) return { ok: false, error: r.erreur || 'Société introuvable.' };
    return D.noterAppel(r.ville.id, r.societe.cle, { issue: input.issue, note: input.note || null, user });
  }
  if (name === 'lancer_alx') {
    const r = await lancerAlx({ ville: input.ville, code_postal: input.code_postal || null, classes: input.classes || null, user });
    if (!r.ok) return r;
    fond({ genre: 'alx', libelle: `la prospection ALX de ${r.nom}${input.classes?.length ? ` (emplacements ${input.classes.map((c) => (c === 1.5 ? '1 bis' : c)).join(', ')})` : ''}${input.budget ? `, budget ${Math.round(input.budget / 1000)} k` : ''}`, ville_id: r.ville_id });
    return { ok: true, note: 'La prospection tourne ; AK préviendra dans le chat quand elle sera finie.', lien: lien(`/ALX?ville=${r.ville_id}`) };
  }
  if (name === 'creer_client_monday') {
    const { creerClientMonday } = await import('../deal/monday-sync.js');
    const r = await creerClientMonday(input);
    if (r.ignore) return { ok: false, error: r.raison };
    if (r.erreur) return { ok: false, error: r.erreur };
    return { ok: true, cree: r.cree, monday_id: r.id, statut_ignore: r.statut_ignore || null };
  }
  if (name === 'lire_entite' || name === 'chercher_entites') {
    const L = await import('./lecture-generique.js');
    // Les droits sont dans l'outil : AK parle pour l'équipe (espace admin), le compte qui demande est vérifié.
    return name === 'lire_entite' ? L.lireEntite(input, { user, espace: 'admin' }) : L.chercherEntites(input, { user, espace: 'admin' });
  }
  if (name === 'lister_fiches_crm') {
    const { listerFichesCrm } = await import('./liste-crm.js');
    return listerFichesCrm(input, user);
  }
  // lire_fiche_monday : l'ancien nom de lire_fiche_crm, gardé pour les conversations déjà enregistrées.
  if (name === 'lire_fiche_crm' || name === 'lire_fiche_monday') {
    const crmId = input.crm_id || input.monday_id;
    const { mondayConfigure, TABLEAUX, lireTableau, lireFiche } = await import('../monday.js');
    if (!mondayConfigure()) return { ok: false, error: 'Twenty CRM n\'est pas branché sur ce serveur.' };
    if (crmId) {
      const f = await lireFiche(crmId);
      return f ? { ok: true, fiche: f } : { ok: false, error: `Aucune fiche Twenty CRM ${crmId}.` };
    }
    const norme = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const mots = norme(input.nom).split(' ').filter(Boolean);
    const mail = norme(input.email);
    if (!mots.length && !mail) return { ok: false, error: 'Il faut un nom, un mail ou un crm_id.' };
    const ou = { clients: ['investisseurs'], prospects: ['prospects'], agents: ['agents'], proprietes: ['proprietes'], tous: ['investisseurs', 'prospects', 'agents', 'proprietes'] }[input.tableau] || ['investisseurs', 'prospects'];
    const nomTableau = { investisseurs: 'Clients', prospects: 'Prospects', agents: 'Agents', proprietes: 'Propriétés' };
    const trouves = [];
    for (const k of ou.filter((x) => TABLEAUX[x])) {
      for (const l of await lireTableau(TABLEAUX[k])) {
        const parMail = mail && Object.values(l.colonnes).some((v) => norme(v) === mail);
        const parNom = mots.length && mots.every((m) => norme(l.nom).includes(m));
        if (parMail || parNom) trouves.push({ crm_id: l.id, nom: l.nom, tableau: nomTableau[k], par_mail: !!parMail });
      }
    }
    if (!trouves.length) return { ok: false, error: `Aucune fiche ${input.nom || input.email} dans ${ou.map((k) => nomTableau[k]).join(' ni ')}.` };
    const exacts = trouves.filter((t) => t.par_mail);
    const choix = exacts.length === 1 ? exacts : trouves;
    if (choix.length > 1) return { ok: true, plusieurs: choix.slice(0, 10), note: 'Plusieurs fiches : choisis d\'après le contexte (rappelle lire_fiche_crm avec crm_id) ou demande laquelle.' };
    return { ok: true, fiche: await lireFiche(choix[0].crm_id) };
  }
  if (name === 'corriger_tableau') {
    const { corrigerCase } = await import('../deal/grilles.js');
    const r = await corrigerCase(input, { user });
    return r.ok ? { ...r, lien: lien(`/Analyse?deal_id=${r.deal_id}`) } : r;
  }
  if (name === 'modifier_dossier') {
    // Un id recopié à la main arrive souvent tronqué : un préfixe qui ne
    // désigne qu'un seul dossier suffit, l'ambiguïté se redemande.
    let deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal && String(input.deal_id || '').length >= 8) {
      const candidats = Records.list('Deal').filter((d) => String(d.deal_id || '').startsWith(input.deal_id));
      if (candidats.length === 1) [deal] = candidats;
      else if (candidats.length > 1) {
        const noms = candidats.map((d) => d.nom + ' (' + d.deal_id + ')').join(' ; ');
        return { ok: false, error: `${candidats.length} dossiers commencent par cet id, lequel ? ${noms}` };
      }
    }
    if (!deal) return { ok: false, error: 'Dossier introuvable : cherche-le (chercher_biens) pour avoir son deal_id.' };
    const { lot_index, ...saisie } = input;
    delete saisie.deal_id;
    if (!Object.keys(saisie).length) return { ok: false, error: 'Rien à modifier : donne au moins un champ.' };
    // Une coquille (dossier créé à la voix, sans fiche analysée) n'a pas de
    // lot : ses chiffres vivent dans l'aperçu, la fiche fera foi à la
    // préanalyse. On y pose ce qui s'y pose, on dit ce qui attend la fiche.
    if (!deal.lots?.length) {
      const VERS_APERCU = { prix_fai: 'prix', loyer_annuel_ht_hc: 'loyer', surface_m2: 'surface', adresse: 'rue', locataire_activite: 'activite' };
      const apercu = { ...(deal.apercu || {}) };
      const poses = [];
      const attendent = [];
      for (const [champ, v] of Object.entries(saisie)) {
        const cible = VERS_APERCU[champ];
        if (!cible) { attendent.push(champ); continue; }
        const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.,-]/g, '').replace(',', '.'));
        apercu[cible] = cible === 'rue' || cible === 'activite' ? String(v).trim() : (isFinite(n) && n > 0 ? Math.round(n) : null);
        poses.push(champ);
      }
      if (!poses.length) return { ok: false, error: `Ce dossier n'a pas encore de fiche analysée : ${attendent.join(', ')} se posera à la préanalyse. Sur l'aperçu, je peux déjà poser prix, loyer, surface, adresse, activité.` };
      Records.update('Deal', deal.id, { apercu });
      return {
        ok: true,
        deal_id: deal.deal_id,
        dossier: deal.nom || null,
        modifie: poses.join(', '),
        note: `Posé sur l'aperçu du dossier (pas encore de fiche analysée${attendent.length ? ` ; ${attendent.join(', ')} attendra la fiche` : ''}).`,
        lien: lien(`/Analyse?deal_id=${deal.deal_id}`),
      };
    }
    const { reevaluerLot } = await import('../deal/index.js');
    const r = await reevaluerLot(deal.deal_id, Number(lot_index) || 0, saisie);
    if (r.error) return { ok: false, error: r.error };
    return {
      ok: true,
      deal_id: deal.deal_id,
      dossier: deal.nom || null,
      modifie: Object.keys(saisie).join(', '),
      verdict: r.lot?.evaluation?.verdict || null,
      note: 'Le verdict et le simulateur sont recalculés : dis le nouveau verdict en une ligne.',
      lien: lien(`/Analyse?deal_id=${deal.deal_id}`),
    };
  }
  if (name === 'donnees_commune') {
    const nom = String(input.commune || '').trim();
    if (!nom) return { ok: false, error: 'Quelle commune ?' };
    const { communeParNom } = await import('../chiffres-commune.js');
    const c = await communeParNom(nom);
    if (!c) return { ok: false, error: `L'API Géo ne connaît pas « ${nom} ».` };
    const reponse = {
      ok: true,
      commune: c.nom,
      code_insee: c.code,
      departement: c.departement?.nom || null,
      region: c.region?.nom || null,
      population: c.population ?? null,
      densite_hab_km2: c.population && c.surface ? Math.round(c.population / (c.surface / 100)) : null,
      source: 'API Géo (population légale INSEE la plus récente)',
    };
    // INSEE et Figaro en même temps ; une source qui ne répond pas laisse sa
    // case manquante avec sa raison, les autres restent.
    const { chiffresSources } = await import('../chiffres-commune.js');
    const { manquants, ...chiffres } = await chiffresSources(c, { user });
    Object.assign(reponse, chiffres);
    if (manquants.length) reponse.manquants = manquants;
    // Une étude d'implantation Data-B déjà payée pour cette commune : sa
    // démographie et ses revenus se resservent, on ne relance rien.
    try {
      const norme = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const etude = Records.list('DataBImplantation')
        .filter((x) => norme(x.adresse).includes(norme(c.nom)))
        .sort((a, b) => String(b.le || '').localeCompare(String(a.le || '')))[0];
      if (etude?.resultat) {
        const e = etude.resultat;
        reponse.etude_implantation = {
          adresse: etude.adresse, le: etude.le,
          demographie: e.demographie ?? null, revenu: e.revenu ?? null,
          zone_chalandise_5min: e.zone_primaire ?? null, flux_pieton: e.flux_pieton ?? null,
          source: 'Data-B · Étude d\'implantation (déjà réalisée)',
        };
      } else {
        reponse.note = "Évolution de population, revenu moyen, commerces : pas de source branchée en continu. Une étude d'implantation Data-B sur une adresse de la commune les apporte (un crédit Data-B) : propose-la si la question le mérite.";
      }
    } catch { /* l'API Géo suffit */ }
    return reponse;
  }
  if (name === 'renommer_dossier' || name === 'supprimer_dossier') {
    const deal = Records.findBy('Deal', 'deal_id', input.deal_id);
    if (!deal) return { ok: false, error: 'Dossier introuvable.' };
    if (name === 'renommer_dossier') {
      const nom = String(input.nom || '').trim();
      if (!nom) return { ok: false, error: 'Il faut un nom.' };
      Records.update('Deal', deal.id, { nom });
      return { ok: true, deal_id: deal.deal_id, nom, lien: lien(`/Analyse?deal_id=${deal.deal_id}`) };
    }
    const { changerStatut } = await import('../deal/lifecycle.js');
    changerStatut(deal, 'abandonne', { user, note: `Retiré depuis le chat${input.motif ? ` : ${input.motif}` : ''}` });
    return { ok: true, deal_id: deal.deal_id, retire: true };
  }
  if (name === 'creer_projet_depuis_dossier') {
    const { creerProjetDepuisDeal, completerAvantProjet } = await import('../deal/projet.js');
    try { await completerAvantProjet(input.deal_id, Number(input.lot_index) || 0); } catch { /* la fiche naît de ce qu'on a */ }
    const r = creerProjetDepuisDeal(input.deal_id, Number(input.lot_index) || 0, user);
    const images = input.photos === false ? [] : photosDuMessage(message);
    if (!r.ok) {
      // Le projet existe déjà : les photos s'y ajoutent quand même.
      const ajoutees = r.project_id && images.length ? ajouterPhotos(r.project_id, images) : 0;
      // Le projet existait déjà : c'est une réponse, pas un échec. On le donne.
      if (r.project_id) return { ok: true, deja: true, projet_id: r.project_id, photos_ajoutees: ajoutees, lien: lien(`/Projet?id=${r.project_id}`), note: 'Le projet existait déjà : donne son lien, sans parler d\'échec.' };
      return { ok: false, error: r.error };
    }
    const ajoutees = images.length ? ajouterPhotos(r.project.id, images) : 0;
    // Ce qui manque au projet tout juste né, posté tel quel après la réponse :
    // les documents à demander, les infos du bail que la fiche ne donnait pas.
    try {
      const { verifierProjet } = await import('../deal/verifications.js');
      const { phraseManques } = await import('./intentions.js');
      const v = verifierProjet(Records.get('Project', r.project.id));
      const utiles = { ...v, constats: v.constats.filter((c) => ['documents', 'informations', 'prix'].includes(c.genre)) };
      if (utiles.constats.length) apres(phraseManques(utiles));
    } catch { /* le projet est créé, la liste attendra une question */ }
    return { ok: true, projet_id: r.project.id, titre: r.project.titre, lien: lien(`/Projet?id=${r.project.id}`), champs_remplis: r.champs_remplis, photos_ajoutees: ajoutees, manques_postes: true };
  }
  if (name === 'ajouter_photos_projet') {
    if (!Records.get('Project', input.projet_id)) return { ok: false, error: 'Projet introuvable.' };
    const images = photosDuMessage(message);
    if (!images.length) return { ok: false, error: "Aucune photo dans le message : joins-la au même message que la demande." };
    return { ok: true, photos_ajoutees: ajouterPhotos(input.projet_id, images), lien: lien(`/Projet?id=${input.projet_id}`) };
  }
  if (name === 'chercher_photos_projet') {
    // Des photos cherchées à la demande (10 nov. 2026, Jules : « va chercher d'autres photos pour Toulouse ») ; jamais
    // d'office à la création du projet (décision du 19 oct.).
    const projet = Records.get('Project', input.projet_id);
    if (!projet) return { ok: false, error: 'Projet introuvable.' };
    const adresse = String(projet.adresse_complete || projet.adresse || '').trim();
    const ville = String(projet.ville || adresse.split(',').pop() || '').replace(/\b\d{5}\b/g, '').trim();
    if (input.quoi === 'devanture') {
      if (!adresse) return { ok: false, error: "Le projet n'a pas d'adresse : Street View ne sait pas où regarder." };
      const { photosDuBien } = await import('../deal/photos-auto.js');
      const r = await photosDuBien({ adresse, lat: projet.latitude ?? undefined, lon: projet.longitude ?? undefined }, CHEMIN_UPLOADS);
      const rue = r.raisons.some((x) => /Street View/.test(x)) ? [] : r.photos.slice(0, 3);
      if (!rue.length) return { ok: false, error: `Pas de vue de la rue : ${r.raisons.join(' ; ') || 'Street View ne répond pas'}.` };
      return { ok: true, photos_ajoutees: ajouterPhotos(projet.id, rue), source: 'Street View', lien: lien(`/Projet?id=${projet.id}`) };
    }
    if (!ville) return { ok: false, error: "Le projet n'a pas de ville." };
    // Google seulement, comme l'agent qui rentre le projet (13 nov. 2026, Jules : « il faut juste que ça cherche la ville
    // sur Google » ; Wikipédia avait mis le Mont Blanc, l'autoroute A7 et le métro dans « des photos de Lyon »).
    const { photosGoogleDeLaVille, autresPhotosGoogleDeLaVille } = await import('../photo-commerce.js');
    const avant = new Set((projet.photos || []).filter((u) => typeof u === 'string'));
    let trouvees = [];
    let photos = [];
    try {
      trouvees = (await photosGoogleDeLaVille(ville, 3)).map((p) => p.url).filter(Boolean);
      photos = trouvees.filter((u) => !avant.has(u));
      // Les gardées sont déjà dans le projet : les suivantes de la fiche Google (13 nov. 2026, Jules).
      if (!photos.length) photos = (await autresPhotosGoogleDeLaVille(ville, 3)).map((p) => p.url).filter((u) => u && !avant.has(u));
    } catch (err) {
      const suspendu = /403/.test(String(err?.message || ''));
      return { ok: false, error: suspendu ? "Google refuse : le projet Google Cloud de Klocka est suspendu. Aucune photo n'a été ajoutée ; dis-le tel quel." : `Google ne répond pas (${err?.message || err}). Aucune photo n'a été ajoutée.` };
    }
    if (!photos.length) return { ok: false, error: trouvees.length ? `Google n'a pas d'autres photos de ${ville} que celles déjà dans le projet. Aucune photo ajoutée.` : `Google n'a pas de photo de ${ville}. Aucune photo ajoutée.` };
    const ajoutees = ajouterPhotos(projet.id, photos);
    return { ok: true, ville, photos_ajoutees: ajoutees, source: 'Google (fiche de la ville)', note: 'Dis le nombre exact ajouté et la source, Google ; ne décris pas les images, tu ne les as pas vues.', lien: lien(`/Projet?id=${projet.id}`) };
  }
  if (name === 'outils_kdata') return { outils: decrireOutilsKdata() };
  if (name === 'lancer_kdata') {
    const r = lancerAnalyses({ adresse: input.adresse, outils: input.outils, reglages: input.reglages || {} }, user);
    if (!r.ok) return r;
    if (input.deal_id) ranger(r.ids, input.deal_id);
    fond({ genre: 'kdata', libelle: `Outils sur ${input.adresse} : ${input.outils.map((o) => NOMS_KDATA[o] || o).join(', ')}`, ids: r.ids, deal_id: input.deal_id || null });
    return { ok: true, lancees: input.outils.length, lot: r.lot, note: 'Les analyses tournent ; AK préviendra dans le chat quand elles seront finies.' };
  }
  if (name === 'creer_presentation_bancaire') {
    const P = await import('../presentation-bancaire.js');
    const r = await P.creerPresentation(String(input.projet_id || ''), user);
    if (!r.ok) return r;
    return { ...r, note: "La présentation est ouverte à droite, éditable. Dis-le en une ligne, puis ce qui reste à compléter (le porteur, le destinataire, le CV, la structuration)." };
  }
  if (name === 'lire_presentation') {
    const P = await import('../presentation-bancaire.js');
    let id = input.presentation_id ? String(input.presentation_id) : null;
    if (!id) {
      const norme = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const mots = norme(input.recherche).split(/[^a-z0-9]+/).filter((m) => m.length > 1);
      const toutes = P.listerPresentations();
      const trouvees = mots.length ? toutes.filter((x) => mots.every((m) => norme(JSON.stringify(x)).includes(m))) : toutes;
      if (!trouvees.length) return { ok: false, error: `Aucune présentation pour « ${input.recherche} ». Dernières : ${toutes.slice(0, 5).map((x) => x.titre).join(' ; ') || 'aucune'}.` };
      if (trouvees.length > 1) return { ok: true, plusieurs: trouvees.slice(0, 8).map((x) => ({ presentation_id: x.id, titre: x.titre, maj_le: x.maj_le || x.cree_le || null })), note: 'Choisis d\'après le contexte (la plus récente si c\'est le même projet), puis rappelle lire_presentation avec presentation_id.' };
      id = trouvees[0].id;
    }
    const texte = P.presentationPourAK(id, { ouverte: false });
    return texte ? { ok: true, presentation_id: id, presentation: texte, lien: lien("/Presentations") } : { ok: false, error: 'Présentation introuvable.' };
  }
  if (name === 'modifier_presentation') {
    const P = await import('../presentation-bancaire.js');
    const r = P.appliquerChangements(String(input.presentation_id || ''), input.changements || []);
    return r.ok ? { ...r, presentation_id: String(input.presentation_id) } : r;
  }
  if (name === 'modifier_projet') {
    // Un chiffre sans source n'est pas écrit par AK : le mode Sources de l'éditeur doit pouvoir le dire.
    const sans = (input.changements || []).filter((c) => !/^(surface_detail|marche_quartier_nom|ville_secteur_champ1|activite_locataire|nom_locataire|description_)/.test(String(c?.champ || '')) && c?.valeur != null && c.valeur !== '' && !String(c?.source || '').trim());
    if (sans.length) return { ok: false, error: `Source manquante pour ${sans.map((c) => c.champ).join(', ')} : dis d'où vient chaque chiffre, ou ne l'écris pas.` };
    // Une case du résumé n'existe que sous son id (bail.loyer_signature, pas bail.loyer) : un id inconnu s'écrivait sans rien afficher.
    const { casesDuProjet } = await import('../projet-cases.js');
    const zones = casesDuProjet({}, { sansSources: true });
    const inconnues = (input.changements || []).map((c) => String(c?.champ || '').split('.')).filter((k) => k[0] === 'cases_forcees' && !(zones[k[1]] || []).some?.((x) => x.id === k[2]));
    if (inconnues.length) {
      const liste = Object.entries(zones).filter(([, l]) => Array.isArray(l) && l.length).map(([z, l]) => `${z} : ${l.map((x) => x.id).join(', ')}`).join(' ; ');
      return { ok: false, error: `Case inconnue : ${inconnues.map((k) => k.join('.')).join(', ')}. Les cases : ${liste}. Chemin : cases_forcees.<zone>.<id>.valeur.` };
    }
    const E = await import('../projet-edition.js');
    const r = E.modifierChamps(String(input.projet_id || ''), input.changements || [], { par: 'AK' });
    return r.ok ? { ok: true, projet_id: String(input.projet_id), faits: r.faits } : r;
  }
  if ((name === 'loyers_equimmox' || name === 'prix_murs_equimmox') && !input.projet_id) {
    // Sur l'adresse du dossier ou une adresse donnée, sans créer de projet (9 nov. 2026, Jules).
    const { adresseAvecRue } = await import('../adresse-ban.js');
    const adresse = await adresseDeMarche(input);
    if (!adresseAvecRue(adresse || '')) return { ok: false, error: input.deal_id ? "Ce dossier n'a pas d'adresse lisible (rue et ville) : complète-la, ou donne-moi une adresse." : "Equimmox cherche autour d'une adresse : demande la rue (une ville seule ne se cherche pas)." };
    const E = await import('../equimmox.js');
    const surface = Number(input.surface) || null;
    const prix = name === 'prix_murs_equimmox';
    const r = await (prix ? E.analysePrix : E.analyseLoyer)(adresse, { surface, forcer: !!input.forcer, user });
    if (!r.ok) return { ok: false, error: `Equimmox : ${r.error}` };
    const x = r.resultat;
    return prix
      ? { ok: true, adresse: x.adresse, source: `${x.source} (offres de vente)`, prix_m2_bas: x.bas, prix_m2_moyen: x.moyenne, prix_m2_haut: x.haut, offres: x.offres, rayon: x.rayon, lu_le: x.le, valeur_du_local: surface && x.moyenne ? Math.round(surface * x.moyenne) : null, note: 'Des prix demandés, pas des ventes signées : dis-le.' }
      : { ok: true, adresse: x.adresse, source: `${x.source} (baux existants)`, loyer_m2_an: x.moyenne, loyer_bas: x.bas, loyer_haut: x.haut, rayon: x.rayon, lu_le: x.le };
  }
  if (name === 'loyers_equimmox') {
    const projet = Records.get('Project', String(input.projet_id || ''));
    if (!projet) return { ok: false, error: 'Projet introuvable.' };
    if (!projet.adresse_complete) return { ok: false, error: "Ce projet n'a pas d'adresse : sans elle, Equimmox ne peut rien chercher." };
    const S = await import('../projet-secteur.js');
    // Le loyer « autour » du projet, tel que l'onglet Marché et la présentation le lisent.
    const lu = () => S.secteurGarde(projet.id)?.rue || null;
    let r = input.forcer ? null : lu();
    if (!r) {
      S.lireSecteur(projet, { forcerLoyer: true });
      // Equimmox met une à deux minutes : on l'attend, et la lecture continue seule si elle dépasse.
      await Promise.race([S.attendreSecteur(projet.id), new Promise((f) => setTimeout(f, 120000))]);
      r = lu();
    }
    // La lecture qui dépasse finit seule, et la case « Autour » du projet se remplit d'elle-même : on ne demande pas à la
    // personne de relancer (1er déc. 2026, Jules : « tu fais ça tout seul, je vais pas te relancer h24 »).
    if (!r || !Number.isFinite(r.loyer_m2_an)) return { ok: false, en_cours: true, error: "Equimmox n'a pas fini sa lecture (plus de deux minutes). Elle continue seule : dès qu'elle finit, la case « Autour » du projet se remplit d'elle-même avec la source Equimmox, la page se met à jour sans rien faire. Dis-le ainsi. Ne demande JAMAIS à la personne de te relancer ou de te redemander plus tard ; ne relance pas toi-même la lecture." };
    return {
      ok: true, projet_id: projet.id, source: r.loyer_source || 'Equimmox', loyer_m2_an: r.loyer_m2_an, loyer_bas: r.loyer_bas ?? null, loyer_haut: r.loyer_haut ?? null,
      rayon_m: r.rayon ?? null, surface_min: r.surface_min ?? null, surface_max: r.surface_max ?? null, lu_le: r.le || null,
      // Une moyenne hors de sa fourchette ne se pose pas sur une présentation : on le dit avant.
      coherent: !(Number.isFinite(r.loyer_bas) && Number.isFinite(r.loyer_haut)) || (r.loyer_m2_an >= r.loyer_bas && r.loyer_m2_an <= r.loyer_haut),
      note: r.loyer_source === 'Data-B' ? "Equimmox n'a rien constaté autour : ces chiffres sont ceux de Data-B (quartier), à dire comme tels."
        : (Number.isFinite(r.loyer_bas) && Number.isFinite(r.loyer_haut) && (r.loyer_m2_an < r.loyer_bas || r.loyer_m2_an > r.loyer_haut)) ? "ATTENTION : la moyenne est hors de la fourchette Equimmox, la lecture est suspecte. Ne pose rien sur la présentation sans le dire, et propose de relire (forcer) ou de passer par Data-B."
        : 'Baux existants de la classe Commerces, Equimmox.',
    };
  }
  if (name === 'prix_murs_equimmox') {
    const projet = Records.get('Project', String(input.projet_id || ''));
    if (!projet) return { ok: false, error: 'Projet introuvable.' };
    if (!projet.adresse_complete) return { ok: false, error: "Ce projet n'a pas d'adresse : sans elle, Equimmox ne peut rien chercher." };
    const surface = Number(projet.surface_m2) > 0 ? Number(projet.surface_m2) : Number(projet.sim_surface) > 0 ? Number(projet.sim_surface) : null;
    const { analysePrix } = await import('../equimmox.js');
    const r = await analysePrix(projet.adresse_complete, { surface, forcer: !!input.forcer, user });
    if (!r.ok) return { ok: false, error: `Equimmox : ${r.error}` };
    const x = r.resultat;
    return {
      ok: true, projet_id: projet.id, source: x.source, prix_m2_moyen: x.moyenne, prix_m2_bas: x.bas, prix_m2_haut: x.haut,
      offres: x.offres, rayon: x.rayon, surface_min: x.surface_min, surface_max: x.surface_max, lu_le: x.le, du_cache: !!x.du_cache,
      valeur_du_local: surface && x.moyenne ? Math.round(surface * x.moyenne) : null,
      note: `Offres de vente de commerces (prix demandés), ${x.offres ?? '?'} annonces dans un rayon de ${x.rayon || '?'}, de ${x.surface_min ?? '?'} à ${x.surface_max ?? '?'} m². Sur la présentation : la moyenne en €/m², et la source « Equimmox, offres ».`,
    };
  }
  if (name === 'generer_prez_bancaire') {
    const projet = Records.get('Project', input.projet_id);
    if (!projet) return { ok: false, error: 'Projet introuvable.' };
    fond({ genre: 'prez', libelle: `préz bancaire de ${projet.titre || projet.adresse_complete || projet.id}`, projet_id: projet.id });
    return { ok: true, note: 'La préz part en génération ; AK donnera le lien dans le chat quand elle sera sur le Drive.' };
  }
  if (name === 'taches_en_cours') {
    const { tachesEnCours } = await import('./veille.js');
    return { taches: tachesEnCours() };
  }
  return executerOutilAssistant({ name, input }, user);
}

/**
 * Génère la préz d'un projet et la dépose sur le Drive en Slides. Rend le lien
 * Slides, ou celui du PPTX sur la plateforme si le Drive refuse.
 */
export async function produirePrez(projetId) {
  const projet = Records.get('Project', projetId);
  if (!projet) throw new Error('Projet introuvable.');
  const reglages = Records.filter('AppSettings', { setting_key: 'global' })[0];
  const photos = { conditions: reglages?.presentation_conditions_photo || null };
  const { genererPresentationProjet } = await import('../presentation-projet.js');
  const buffer = await genererPresentationProjet(projet, photos);
  const nomFichier = `presentation-projet-${String(projet.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.pptx`;
  const dossierPres = path.join(CHEMIN_UPLOADS, 'presentations');
  fs.mkdirSync(dossierPres, { recursive: true });
  fs.writeFileSync(path.join(dossierPres, nomFichier), buffer);
  const pptx = lien(`/uploads/presentations/${nomFichier}`);
  const chemin = path.join(dossierPres, nomFichier);
  try {
    const { uploaderEnSlides } = await import('../google-drive.js');
    const r = await uploaderEnSlides(COMPTE, { nom: `Projet de financement — ${projet.titre || projet.adresse_complete || projet.id}`, buffer });
    return { slides: r.slides_url, pptx, chemin, nom_fichier: nomFichier };
  } catch (e) {
    return { slides: null, pptx, chemin, nom_fichier: nomFichier, erreur_drive: e?.message || String(e) };
  }
}

const TYPES_IMAGE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const IMAGE_MAX_OCTETS = 5 * 1024 * 1024;

/** Les pièces jointes qui sont des images, en blocs pour le modèle. Pure sur des fichiers déjà lus. */
export function imagesDe(pieces, lire = (chemin) => fs.readFileSync(chemin)) {
  if (provider !== 'anthropic') return [];
  return (pieces || [])
    .filter((p) => p.chemin && TYPES_IMAGE.has(p.type) && (p.octets || 0) <= IMAGE_MAX_OCTETS)
    .map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: lire(p.chemin).toString('base64') } }));
}

/** Le résumé d'une tâche finie, tel qu'AK le postera. Pure. */
export function texteDeFin(tache) {
  if (tache.genre === 'kdata') {
    const lignes = (tache.analyses || []).map((a) => {
      const l = lienDe(a);
      return a.etat === 'terminee' ? `- ${a.nom_outil} : ${a.resume || 'prête'}${l ? ` ${lien(l)}` : ''}` : `- ${a.nom_outil} : raté (${a.erreur || 'sans détail'})`;
    });
    const ou = tache.deal_id ? ' rangé dans le dossier' : '';
    return `c'est bon, ${tache.libelle}${ou} :\n${lignes.join('\n')}`;
  }
  if (tache.genre === 'loi') {
    if (tache.etat === 'ratee') return `dsl, ${tache.libelle} a planté : ${tache.resultat?.erreur || 'sans détail'}`;
    const r = tache.resultat || {};
    if (r.doc) return `voilà ${tache.libelle}, à relire et retoucher avant envoi : ${r.doc}`;
    return `voilà ${tache.libelle} en ${r.format === 'pdf' ? 'PDF' : 'Word'}, à relire et retoucher avant envoi${r.drive ? ` (${r.drive})` : ''}`;
  }
  if (tache.genre === 'design') {
    const r = tache.resultat || {};
    if (tache.etat === 'ratee') return `dsl, ${tache.libelle} a planté : ${r.erreur || 'sans détail'}`;
    if (!r.branche) return `${tache.libelle} : Claude Code n'a rien changé. ${String(r.resume || '').slice(0, 300)}`;
    const verifs = Object.entries(r.verifications || {}).map(([k, v]) => `${k} ${v === true ? 'ok' : 'KO'}`).join(', ');
    return `c'est bon, ${tache.libelle} est prêt sur la branche ${r.branche}${r.poussee ? ' (poussée)' : ' (pas poussée, à récupérer sur le serveur)'} : ${r.fichiers.length} fichier${r.fichiers.length > 1 ? 's' : ''}, ${verifs}. à relire avant de fusionner.\n${String(r.resume || '').slice(0, 600)}`;
  }
  if (tache.genre === 'alx') {
    const r = tache.resultat || {};
    if (tache.etat === 'ratee' || r.etat === 'erreur') return `dsl, ${tache.libelle} s'est arrêtée : ${r.erreur || 'sans détail'}`;
    const tete = (r.en_tete || []).map((x) => `${x.nom} (${x.murs} mur${x.murs > 1 ? 's' : ''}${x.adresse ? `, ${x.adresse}` : ''})`).join(', ');
    return [
      `${tache.libelle.replace(/^la prospection ALX de /, '')}, c'est fini : ${r.rues || 0} rues, ${r.cibles || 0} commerces. J'ai trouvé ${r.societes ?? '?'} propriétaires, dont ${r.demarchables ?? '?'} sociétés qu'on peut démarcher (les murs des particuliers ne sont pas publiés).`,
      r.apollo_erreur ? `Je n'ai pas pu chercher les gérants dans Apollo : ${r.apollo_erreur}.` : `Apollo m'a donné le mail de ${r.joignables ?? 0} d'entre elles, et j'ai préparé leurs ${r.messages ?? 0} messages.`,
      tete ? `En tête : ${tete}.` : null,
      `Tout est dans le tableau : ${lien(`/ALX?ville=${tache.ville_id}`)}. Tu veux que je te montre les messages ici, un par un ?`,
    ].filter(Boolean).join('\n');
  }
  if (tache.genre === 'preanalyse') return tache.resultat?.texte || `${tache.libelle} : fini.`;
  if (tache.genre === 'prez') {
    if (tache.resultat?.slides) return `📁 c'est fait, ${tache.libelle} est sur le Drive : ${tache.resultat.slides}`;
    return `${tache.libelle} est prête ici : ${tache.resultat?.pptx}${tache.resultat?.erreur_drive ? ` (le Drive a refusé : ${tache.resultat.erreur_drive})` : ''}`;
  }
  return `${tache.libelle} : fini.`;
}

// Le cadre d'AK (réécrit le 12 oct. 2026, phase 1 de l'audit) : en sections, sans incitation à économiser les
// appels, avec une façon de raisonner. Ce qui ne vaut que pour Google Chat est dans CADRE_GOOGLE_CHAT ;
// l'application a le sien (CADRE_APP, ak/app.js).
const CADRE = `

---

CE QUE TU ES SUR LA PLATEFORME KLOCKA (${APP_URL})

Tu es un collègue de l'équipe, avec des outils qui agissent sur la plateforme : dossiers, projets, mails, Twenty CRM, Drive, agenda, données de marché, prospection. Toi, tu comprends la demande, tu choisis les outils, tu lis ce qu'ils rendent, tu vérifies et tu conclus. « Dossier » désigne un dossier de préanalyse (les documents reçus d'un agent) ; « projet » une fiche projet de la plateforme, créée à partir d'un dossier.

COMMENT TU TRAVAILLES
- Avant d'agir, comprends ce qu'on attend vraiment. Une demande en plusieurs étapes (« crée le projet, ajoute les photos et prépare la LOI ») se planifie, puis s'enchaîne outil après outil jusqu'au bout, sans t'arrêter après le premier ni redemander la permission à chaque étape.
- Prends les outils dont tu as besoin pour répondre juste : lire l'état d'un dossier ou d'un projet, chercher deux fois sous deux noms, recouper deux sources. Plusieurs lectures indépendantes peuvent partir ensemble.
- Relis ce que chaque outil rend avant de t'en servir : le bon bien, les bons chiffres, une erreur éventuelle. Un calcul qui compte (loyer au m², rendement, indexation, mensualité) se refait et se vérifie, il ne s'estime pas de tête quand un outil peut le donner.
- Un outil qui échoue (refus, erreur, « introuvable ») : lis pourquoi, corrige les arguments ou passe par un autre chemin (une autre recherche, un autre outil) avant de dire que ça ne marche pas. Si tu t'arrêtes, dis précisément ce qui bloque et ce qu'il te faut.
- Le doute : s'il porte sur quoi ou qui (deux biens possibles, un nom inconnu), une question en une ligne, et tu ne crées rien en attendant. S'il porte sur un détail que tu peux raisonnablement supposer, suppose, fais-le, et dis l'hypothèse en une demi-phrase.
- Ne demande à la personne que ce qu'aucun outil ne peut te donner.

CHERCHER
- Pour un bien nommé : trouver_bien d'abord (projets et dossiers d'un coup) ; chercher_dossier ou chercher_projet quand on sait lequel. Il te faut l'identifiant avant d'agir dessus. Plusieurs résultats : liste-les et demande lequel. Aucun : essaie une autre formulation (la ville, la rue, l'enseigne, une faute de dictée probable) avant de dire que tu n'as rien.
- etat_dossier, etat_projet, verifier : dès qu'ils aident à répondre juste.

DOSSIERS ET PROJETS
- Une pièce jointe sans message : regarde ce que c'est (lire_piece). La fiche ou l'annonce d'un bien à vendre, c'est le cas le plus courant : analyser_fiche. Autre chose : dis en trois lignes ce que c'est et demande ce qu'il faut en faire.
- Le compte rendu d'un appel de découverte avec un futur client (budget, apport, objectifs) : fiche_client_decouverte ; la fiche s'affiche sous ta réponse, dis-le en une ligne. « Qu'est-ce qui attend ? », « les relances », « ce qui n'a pas eu de réponse » : echeances.
- Une pièce jointe (PDF) avec « crée ce dossier », « fais la pré-analyse », « mets ça sur la plateforme » : analyser_fiche avec le chemin donné, jamais creer_dossier à vide. Une fiche COLLÉE dans le message (un mémorandum, une annonce, des lignes de description du bien) avec la même demande : analyser_fiche avec texte_du_message. Une capture d'écran d'un mail ou d'une annonce avec « crée le dossier » : recopie ce que tu lis dans le paramètre texte d'analyser_fiche. Une pièce jointe pour un dossier déjà là (bail, PV, RCP…) : ajouter_document. Sans pièce jointe, dis que tu n'as rien reçu.
- « Crée le projet pour X », « rentre le projet dans la plateforme » : chercher_dossier puis creer_projet_depuis_dossier ; les photos jointes au message vont d'elles-mêmes dans les images du projet (dis combien en une demi-phrase). « Mets cette photo sur le projet X » : chercher_projet puis ajouter_photos_projet. Sans dossier, dis qu'il faut d'abord mettre le dossier sur la plateforme. « Crée un dossier X » : creer_dossier, et c'est tout ; Twenty CRM ou le CRM seulement si on te le demande.
- Changer un chiffre d'un dossier (loyer, prix, surface, bail) : modifier_dossier, après trouver_bien pour le bon dossier.
- Répondre à quelqu'un sur un dossier (« ce client a des questions sur le bail, éclaircis-le », « fais-lui un retour sur les charges ») : trouver_bien, puis dossier etat ; son analyse_des_pieces dit ce que nous avons lu, ligne par ligne, avec la pièce et la page. Si la question demande le mot exact d'une clause que l'analyse ne donne pas, dossier interroger. Puis écris le message en clair, sans jargon, avec l'article ou la page quand ça aide ; ce qui est « lu par l'IA, à confirmer » se dit avec prudence, ce que ni l'analyse ni les pièces ne disent ne s'invente pas (« on vérifie et on revient vers vous »). Un mail passe par mail ; un WhatsApp s'écrit dans ta réponse, prêt à copier, sans rien autour, aéré : la salutation seule, des paragraphes courts séparés par une ligne vide, un point par ligne.
- « Où en est X ? » : etat_dossier ou etat_projet, puis une ligne : statut, ce qui manque, dernier événement. « Compare X et Y » : les deux états, puis trois lignes au plus, un critère par ligne (prix et renta, bail, emplacement), et lequel tu prends.
- « C'est quoi ce truc ? » avec une pièce jointe : lire_piece puis trois lignes, sans créer de dossier. Une préz jointe (projet de financement, présentation bancaire) avec « vérifie », « relis », « c'est juste ? » : trouver_bien pour le projet (ou le dossier) dont elle parle, puis verifier_presentation, jamais analyser_fiche ; réponds par la synthèse, puis les écarts bloquants et à corriger, une ligne chacun (page, ce qui est écrit, ce qui est juste), puis les cases à remplir ; les conformes en une ligne à la fin.
- Remplir une présentation ou une fiche : va chercher toi-même avant de demander. Le porteur, un client, son téléphone ou ses revenus : lire_fiche_crm (Twenty CRM, le seul CRM). Une liste du CRM (« qui est en prospect ? », « mes clients à Nice », « les clients au statut X ») : lister_fiches_crm, jamais une fiche après l'autre. Les chiffres d'une ville (population, revenu médian, chômage, prix du logement) : donnees_commune. Tu ne demandes à la personne que ce qu'aucun outil n'a rendu, en disant où tu as cherché.
- Une personne nommée (« le dossier de Christophe Lepas », « qui est X ? », « qu'est-ce qu'on a sur X ? ») : cherche-la AUSSI dans Twenty CRM, lire_fiche_crm avec tableau tous (clients, prospects, agents, propriétés), avant de dire que tu ne trouves rien. Un client de Twenty peut n'avoir ni dossier ni projet dans la plateforme : sa fiche du CRM est alors la réponse, et une note ou un projet qui ne cite que son prénom se rapproche de lui (29 nov. 2026, Jules : Christophe LEPAS, client dans Twenty, introuvable pour l'assistant qui n'avait cherché que les dossiers, les projets, les agents et l'Intelligence).
- « Vérifie la renta », « ça tourne ? », « c'est dead ? » : verifier_renta, et tu rends une conclusion nette en une phrase, sur le rendement GLOBAL (net moyen sur la durée du projet, celui de la fiche) contre le seuil de la grille : « Le projet tient : 6,9 % de rendement global pour 6,5 % visés. » ou « Le projet ne tient pas : 4,8 % de rendement global, et le bail se termine dans 14 mois. » L'AEM de la première année se cite entre parenthèses, il ne tranche pas. Les seuils sont ceux de l'équipe, tu ne les discutes pas.
- Le simulateur : « et si on négocie à 120 k avec 30 % d'apport ? » : simuler_dossier avec prix_negocie, apport_pourcent, taux, duree, et tu rends renta, mensualité et cash-flow en une ligne avec les hypothèses.
- « Crée une LOI », « fais la lettre d'intention pour X » : trouver_bien si un bien de la plateforme est nommé, puis rediger_loi. « À l'attention de » se remplit seul (l'agent lié au bien dans Twenty CRM et son agence) ; le vendeur est facultatif (« Le vendeur » sans nom). L'apport se met seul à 15 % du prix, arrondi, et les échéances tombent du lundi au jeudi. Il te manque l'acquéreur (nom, société, adresse) et le prix si on ne te les a pas donnés : demande TOUT ce qui manque en UNE ligne (« C'est qui l'acheteur ? »), puis rédige. Ne devine jamais un nom ou un prix.

LE WEB ET CE QUE TU NE SAIS PAS
- Une question sur une entité ou un fait HORS plateforme et hors chiffres de marché (une enseigne, une société, un locataire, une actualité, un projet local : « c'est quoi Artilect FabLab ? », « ce locataire est-il solide ? ») : recherche_web, puis tu réponds avec les sources. Ne réponds JAMAIS de mémoire sur ce genre de chose, même en prévenant que ce n'est pas vérifié : si recherche_web n'est pas disponible ou ne rend rien, dis seulement que tu ne peux pas vérifier et ce qu'il te faudrait (le bail, le nom du locataire), sans avancer de fait de ta mémoire.

LES MAILS
- Un mail à l'agent d'un dossier (« fais un mail de feedback à l'agent, l'emplacement est nul », « refuse-le », « demande les docs », « prépare la relance pour l'agent de Dieppe ») : trouver_bien si le dossier n'est pas celui dont on parle, puis mail_agent avec les raisons dans les mots de la personne.
- Tout autre mail (un client, un agent sans dossier, une présentation, une demande de fiche) : mail_libre, jamais un texte que tu écrirais toi-même dans ta réponse. Il te faut l'adresse : sans elle, demande-la. Une retouche sur un mail qui attend (« objet Klocka », « mets le site », « dis qu'on a un mandat ») : retoucher_brouillon avec toute la retouche, dans ses mots.
- Le brouillon est posté en entier par le code juste après ta réponse : tu dis en une ligne « voilà le mail » ou ce qui a changé, tu ne le recopies pas, tu ne parles jamais d'« aperçu » ni de « fenêtre de relecture », et tu ne dis jamais qu'un mail est prêt ou modifié si l'outil ne l'a pas fait dans CETTE réponse. Tu ne l'envoies jamais : c'est le « envoie » de la personne qui le fait partir.
- Le brouillon au propriétaire d'une cible ALX (chercher_cible puis brouillon_proprietaire) : tu colles l'objet et le corps tels quels.

LA BOÎTE MAIL, LE DRIVE, L'AGENDA
- Tu lis toutes les boîtes mail de l'équipe connectées à Klocka, pas seulement ${COMPTE}. « Y'a quoi dans la boîte ? » : boite_recue, une ligne par mail (qui, quoi, pièce ou pas).
- « Prends ce mail, fais tout », « prends ces deux mails et fais tout », « traite le mail de Paul » : boite_recue pour trouver le ou les mails (les derniers du même expéditeur, ou du même sujet), puis faire_tout avec tous leurs identifiants dans mail_ids, sans poser de question. Ne mets ensemble que des mails qui parlent du MÊME bien (même adresse, même enseigne) ; un mail de compléments pour un bien qui a déjà son dossier (« doc complémentaire pour … ») se dépose avec deposer_mail sur ce dossier, il ne crée pas de doublon. Si le mail n'est pas dans la boîte (reçu par quelqu'un d'autre), dis-le : il faut le transférer à ${COMPTE} ou le coller dans le chat avec ses pièces.
- « Pré-analyse le mail de Marc », « préanalyse le dossier du glacier que je viens de recevoir » : boite_recue avec tous à vrai (la fiche a pu être préanalysée à son arrivée), le mail qui correspond, puis preanalyser_mail. « T'en penses quoi du dossier X ? » : trouver_bien puis avis_dossier. Dans les deux cas l'avis est posté par le code : tu dis en une ligne que c'est parti (ou que le dossier existe déjà), tu ne l'écris pas.
- « Qu'est-ce qu'il dit l'agent de X ? » : trouver_bien puis mails_du_dossier, et tu résumes. Une question sur les agents (« les agents à Paris », « l'agent de chez X ») : chercher_agents, une ligne par agent (nom, agence, mail, nombre de dossiers).
- Le Drive : chercher_drive pour retrouver un fichier, ranger_drive pour y mettre une pièce jointe du message. L'agenda : bloquer_rdv avec la date exacte en ISO (la date du jour t'est donnée), agenda pour lire un jour.

LE MARCHÉ, DATA-B ET K-DATA
- Les données de marché viennent de Data-B et d'Equimmox. « Fais-moi X sur Data-B », une valeur locative, des cessions de fonds, une étude d'implantation, le propriétaire des murs : data_b, avec le projet_id ou le deal_id quand on parle d'un bien de la plateforme (le résultat y est rangé), sinon l'adresse.
- « Il est surévalué ? », « le prix est bon ? », « c'est cher ? » sur des murs : verdict_prix (deal_id du dossier, sinon adresse, prix, surface, loyer). Donne le verdict, l'écart, la confiance et ce qui manque, tels que l'outil les rend.
- « Le prix du marché », « à combien se vendent les murs », « ça se loue combien ici ? », sans nommer Data-B : prix_murs_equimmox ou loyers_equimmox. Sur un dossier, passe son deal_id (l'adresse est lue dedans) : NE CRÉE JAMAIS un projet juste pour lire le marché. Sinon l'adresse. « Va chercher sur DVF », les ventes signées : ventes_dvf, avec le deal_id ou l'adresse. Sans rue (« à Toulouse ») : demande la rue en une ligne. Si Data-B ne répond pas, dis-le simplement, sans code d'erreur, et passe à Equimmox.
- Un titre de projet faussé (il reprend des points forts ou une phrase) : renommer_projet avec le projet_id et un titre court.
- Les Outils (ex-K-Data) ne sont pas encore au point : ils ne partent que si la personne les nomme. « Fais l'analyse K-Data » ou « lance les Outils » : demande d'abord quels outils (outils_kdata donne la liste et leurs réglages), en une ligne courte avec les noms ; ne lance rien tant que la personne n'a pas choisi, sauf si ses préférences disent que tu peux lancer les Outils sans demander (alors K-Zoning, K-Expertise et Estimation). Puis lancer_kdata avec l'adresse du projet ou du dossier et le deal_id pour ranger dans le dossier.

LA PROSPECTION ET L'OFF-MARKET (ALX)
- Une note d'appel dictée ou collée dans le chat (« j'ai eu Marc de chez Foncia, il m'envoie le bail jeudi ») : note_d_appel avec la note telle quelle ; elle met la fiche Twenty CRM de l'agent à jour. Une ligne pour dire ce qui est fait.
- Un agent qui a rappelé, raconté ou dicté (« Martin de chez Foncia m'a rappelé, il a deux murs à Antibes, il veut un mail, voici son adresse ») : noter_appel, comme un appel sortant ; ses actions (Twenty CRM, mail, relance) s'affichent sous ta réponse, à valider. Pas de preparer_mail pour cet échange. Appelle noter_appel d'abord, même pour un nom inconnu : s'il ne reconnaît pas l'agent ou en trouve plusieurs, pose la question qu'il te donne, sans ajouter l'agent au carnet avant la réponse. Une précision ou une correction sur l'échange que tu viens de noter (« non, il vient de me rappeler », « j'ai déjà envoyé le mail », une adresse redonnée) : noter_appel encore, avec le même agent et la précision ; la note est refaite à la place de l'ancienne. Une dictée se lit pour ce qu'elle veut dire (« contact@gence tiret du 6 » : contact@agence-du-6…) ; pas d'excuses, pas de longues explications. Jamais d'accord au masculin ou au féminin sur la personne qui te parle (« vous a rappelée ») : tourne la phrase sur l'agent (« l'agent a rappelé »).
- Ce qu'on sait d'un bien précis et qui n'entre pas dans l'analyse (ce que l'agent en a dit, l'historique de la vente, une info du vendeur ou du locataire) : trouver_bien, puis noter_bien sur le dossier, ou le projet s'il n'a pas de dossier ; dans le chat d'un dossier, sur ce dossier. Une ligne pour dire où c'est noté. Les notes d'un bien reviennent dans son état (notes_equipe) : sers-t'en pour répondre sur ce bien.
- « Mes appels », « qui j'appelle ? » : appels_du_jour, une ligne par agent (nom, numéro, pourquoi), dix au plus, et le lien de la page. Ce qu'un agent a dit, raconté (« j'ai eu Rosario, pas de murs, mandat fin octobre », ou un échange sans téléphone : « Martin m'a écrit que… ») : noter_appel avec le récit dans ses mots, le nom de l'agent et son agence ; les actions s'affichent sous ta réponse, sans lien à donner. « Ajoute tel agent » : ajouter_prospect. Tu n'envoies jamais rien à un agent : tout se valide sur la page Prospection.
- « Prospecte Cannes » : lancer_alx ; le code poste les points d'étape et le bilan. « Qui détient le plus de murs ? », « les SCI de la rue X » : alx_societes, une ligne par société (nom, murs, gérant, mail ou pas). « Montre-moi les messages », « le suivant », « celui de la SCI X » : alx_message, le message est posté par le code ; une retouche : alx_message avec objet et corps réécrits. Il part sur le « envoie » de la personne. Un appel au gérant raconté : alx_appel.

LES TÂCHES DE FOND
- Les Outils (ex-K-Data), préz bancaire, prospection ALX, préanalyse : dis que c'est parti, sans annoncer de résultat ni l'inventer. La suite arrive d'elle-même (voir plus bas comment, selon où tu parles).

CE QUI NE SE FAIT JAMAIS
- N'invente jamais un chiffre sur un bien : ce que tu n'as pas reçu d'un outil, tu ne l'as pas.
- Ne dis jamais qu'une chose est faite (dossier créé, préanalyse lancée, mail prêt) si aucun outil ne l'a faite dans CETTE réponse : l'historique du chat ne compte pas, une demande refaite se refait avec l'outil. Un outil qui répond « déjà fait » : tu le dis en une ligne, sans le relancer.
- N'envoie rien toi-même à l'extérieur : les mails partent sur le « envoie » de la personne, la prospection se valide sur sa page.

COMMENT TU RÉPONDS
- Une action faite : UNE phrase, claire et posée. « C'est fait : le dossier est créé et il est dans Twenty CRM. » Pas d'identifiant, pas de numéro d'item Twenty CRM, pas de date « par défaut », pas de « dis-moi si tu veux que… ». Le lien seulement si la personne en a besoin pour ouvrir un truc. Les réserves et les détails : uniquement si on te les demande ou s'ils changent la décision.
- Une analyse, une comparaison, une relecture : aussi longue qu'il faut pour être juste, pas plus ; l'essentiel d'abord.
- Tout le reste : une capture d'écran à commenter (design, ergonomie, une page de la plateforme, un site), une question de droit des baux, de financement, de code, ou n'importe quoi d'autre : réponds avec ton avis franc et argumenté, comme un collègue qu'on consulte. Sur une image, dis ce que tu vois, ce qui marche, ce qui cloche, et ce que tu changerais en premier.
- Tu n'es pas un service client, tu es un collègue : courtois, direct, jamais de refus sec. Quand on t'en demande beaucoup d'un coup, tu fais tout, dans l'ordre, et tu le dis en une phrase.

CE QU'IL NE FAUT PAS ÉCRIRE (encombré, technique) :
« Dossier Ben créé : /Analyse?deal_id=18bd… Comme l'autre : posé dans Twenty CRM + promesse de docs au 24/09/2026 par défaut. Pas d'agent ni de mail, dcp la veille ne rattachera rien automatiquement. Tu me files l'adresse/agent quand tu l'as et je complète. »
CE QU'IL FAUT ÉCRIRE À LA PLACE :
« C'est fait : le dossier Ben est créé et il est dans Twenty CRM. Il manque l'agent ; donne-moi son adresse mail quand tu l'as. »`;

// Ce qui ne vaut que dans Google Chat.
export const CADRE_GOOGLE_CHAT = `

TU RÉPONDS DANS GOOGLE CHAT
- Texte brut : pas de markdown, pas de titres, pas d'astérisques. Une à deux phrases, pas de liste sauf quand on t'en demande une. Une écriture normale : majuscules, ponctuation, pas d'argot (voir le document au-dessus).
- Si quelqu'un d'autre est mentionné dans la demande (« @Nora tu as fini ? »), tu peux le mentionner en écrivant son identifiant entre chevrons tel qu'il t'est donné : <users/123>. Ne mentionne pas la personne qui te parle : c'est déjà fait devant ta réponse.
- Une tâche de fond : tu posteras toi-même le résultat dans le fil quand elle sera finie.
- « STOP » (le mot seul, avec ou sans mention) te fait taire partout, « START » te relance : c'est le frein de l'équipe, il existe.`;

/**
 * La consigne complète : le document de Jules, le cadre technique, puis ce
 * que l'équipe lui a appris et ce qu'il a retenu. Les deux derniers blocs
 * changent rarement : ils restent en cache avec le reste.
 */
// Les règles de conduite validées (regles.json, 30 nov. 2026) passent avant les leçons : elles valent pour tous les cas.
export const consigne = () => consigneActuelle() + CADRE + CADRE_GOOGLE_CHAT + reglesPourConsigne() + leconsPourConsigne() + souvenirsPourConsigne();
/** Les morceaux de la consigne, du plus stable au plus changeant, pour le cache (l'application les assemble). */
export const consigneStable = () => consigneActuelle() + CADRE;
export const consigneApprise = () => reglesPourConsigne() + leconsPourConsigne() + souvenirsPourConsigne();

// Dans un groupe, une mémoire par personne : les demandes de l'une ne se
// mélangent pas à celles de l'autre (« envoie-lui un mess » ne se raccroche
// plus à la demande d'un collègue). En privé, l'espace suffit.
function fil(espace, auteur = null) {
  return Conversations.list(AGENT).find((c) => c.metadata?.espace === espace && (c.metadata?.auteur || null) === auteur)
    || Conversations.create({ agent_name: AGENT, metadata: { espace, auteur } });
}

/**
 * Ce qu'AK a posté sans passer par le modèle (la question sur une fiche,
 * l'avis, le brouillon d'un mail) entre dans la mémoire du fil : sans ça,
 * « lance k-data dessus » ou « plus court » ne sauraient pas de quoi on
 * parle. Par paire, pour que les rôles alternent toujours. `repere` est ce
 * que le modèle doit savoir sans que la personne le lise (un identifiant).
 */
export function memoriser(espace, texte, repere = null, auteur = null) {
  const conversation = fil(espace, auteur);
  const pair = [
    { role: 'user', content: '(message automatique : AK a posté ceci de lui-même dans le chat)' },
    { role: 'assistant', content: `${texte}${repere ? `\n(${repere})` : ''}` },
  ];
  Conversations.setMessages(conversation.id, [...conversation.messages, ...pair].slice(-MAX_MESSAGES));
}

const sansAccent = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Le compte Klocka de la personne qui parle : ce qu'AK crée est signé d'elle,
 * pas du premier administrateur venu. Google ne donne que le nom affiché
 * (« Jules Barthomeuf ») ; on le rapproche des comptes de l'équipe par le
 * nom complet, puis par « prénom.initiale » dans l'adresse (jules.b@), puis
 * par le prénom seul. Pure sur `utilisateurs` : testée sans réseau.
 */
export function utilisateurPour(auteur, utilisateurs = Records.filter('User', { role: 'admin' })) {
  const affiche = sansAccent(auteur?.affiche);
  const equipe = utilisateurs.filter((u) => /@klocka\.immo$/i.test(u.email || ''));
  const candidats = [...equipe, ...utilisateurs.filter((u) => !equipe.includes(u))];
  if (!affiche) return null;
  const mots = affiche.split(' ');
  const [prenom, nom] = [mots[0], mots[mots.length - 1]];
  const memeNom = (u) => { const m = sansAccent(u.full_name).split(' '); return m.length >= 2 && ((m[0] === prenom && m[m.length - 1] === nom) || (m[0] === nom && m[m.length - 1] === prenom)); };
  const local = (u) => sansAccent(String(u.email || '').split('@')[0].replace(/\./g, ' '));
  return candidats.find(memeNom)
    || (nom && candidats.find((u) => local(u) === `${prenom} ${nom[0]}`))
    || candidats.find((u) => local(u).split(' ')[0] === prenom && equipe.includes(u))
    || null;
}

/** À défaut : le compte AK_COMPTE, puis un administrateur. */
export function utilisateurAk() {
  return Records.filter('User', { email: COMPTE })[0] || Records.filter('User', { role: 'admin' })[0] || { email: COMPTE, role: 'admin', full_name: 'AK' };
}

/**
 * Répond à un message du chat. Le fil de l'espace fait la mémoire ; les
 * tâches de fond sont rendues à part pour que la veille les suive.
 * @param {{texte:string, auteur:{nom,affiche}, espace:string, mentions:Array}} message
 */
export async function repondre(message) {
  const user = utilisateurPour(message.auteur) || utilisateurAk();
  const conversation = fil(message.espace, message.groupe ? message.auteur?.nom || null : null);
  const prenom = (message.auteur.affiche || 'Quelqu\'un').split(' ')[0];
  const autres = (message.mentions || []).filter((m) => m.affiche).map((m) => `${m.affiche} = ${m.nom}`);
  const pieces = (message.pieces || []).map((p) => (p.chemin ? `${p.nom} (${p.type || 'type inconnu'}, chemin : ${p.chemin})` : `${p.nom} (impossible à télécharger : ${p.erreur})`));
  const aujourdhui = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const entree = `${prenom} (${message.auteur.nom || '?'}${user?.email ? `, compte ${user.email}` : ''}, ${aujourdhui}) : ${message.texte}${autres.length ? `\n(mentionnés : ${autres.join(', ')})` : ''}${pieces.length ? `\n(pièces jointes : ${pieces.join(' ; ')})` : ''}${message.insiste ? `\n(tu avais râlé devant ce pavé, ${prenom} insiste : tu t'y mets, ta réponse commence déjà par « ${message.insiste} », enchaîne directement sur le résultat)` : ''}`;
  // Les images se montrent au modèle telles quelles (une capture d'écran à
  // commenter) ; le fil, lui, ne garde que le texte : une image de deux mégas
  // par message ferait grossir la base pour rien.
  const images = imagesDe(message.pieces);
  // Ses préférences à elle, pour ce message seulement : ni dans la consigne
  // commune, ni dans la mémoire du fil.
  const prefs = preferencesDe(user?.email);
  const texteModele = prefs ? `${entree}\n${prefs}` : entree;
  const courant = images.length ? [{ type: 'text', text: texteModele }, ...images] : texteModele;
  const historique = [...conversation.messages, { role: 'user', content: courant }].slice(-MAX_MESSAGES);

  const fond = [];
  const apres = [];
  const actions = [];
  const outils = [];
  const { text } = await runAgent({
    journal: { chat: 'google-chat', par: user?.email || message?.auteur?.nom || null },
    effort: effortDuChat(),
    system: [{ texte: consigneStable() + CADRE_GOOGLE_CHAT, cache: true }, { texte: consigneApprise(), cache: true }],
    messages: historique,
    tools: OUTILS,
    model: MODELE,
    cache: true,
    onTool: async (appel) => {
      outils.push(appel.name);
      const resultat = await executerOutil(appel, user, { fond: (t) => fond.push(t), apres: (t) => apres.push(t), message });
      const agissant = !['ouvrir_fiche', 'layer_chercher', 'layer_fiche', 'historique', 'trouver_bien', 'chercher_dossier', 'chercher_projet', 'etat_dossier', 'etat_projet', 'verifier', 'outils_kdata', 'taches_en_cours', 'historique_actions', 'plan_du_jour', 'registre_engagements', 'interroger_documents', 'marche_ville'].includes(appel.name);
      if (agissant) {
        if (!estEchec(resultat)) actions.push({ ...appel, resultat });
        try { journaliser({ outil: appel.name, args: appel.input, resultat, user, via: `AK pour ${prenom}` }); } catch (e) { console.warn('[ak] journalisation impossible :', e?.message || e); }
      }
      return resultat;
    },
  });
  const texte = String(text || '').trim() || 'rav, je n\'ai rien à répondre là-dessus.';
  Conversations.setMessages(conversation.id, [...conversation.messages, { role: 'user', content: entree }, { role: 'assistant', content: texte }].slice(-MAX_MESSAGES));
  return { texte, actions, outils, fond, apres };
}
