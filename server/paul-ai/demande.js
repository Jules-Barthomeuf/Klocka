// Les demandes reçues sur WhatsApp (19 déc. 2026, Jules : « Paul m'a dit "le loyer est conforme à notre BP ? compare par
// rapport à notre LOI" ; Christophe : "vérifiez dans le règlement de copro que le commerce est autorisé" ; il faudrait une
// notification de l'extension : j'ai la LOI et le simulateur, tu veux que je compare ? Oui, et ensuite ça écrit le message ;
// ça marche pour tout ; si ce n'est pas sûr à 100 %, ça pose une petite question ; oui, non, et autre chose »).
// L'extension repère la demande sans IA (extensions/klocka/whatsapp.js) ; au « Oui », ce module fait la tâche avec les
// outils de LECTURE (dossiers, projets et simulateur, LOI, Twenty, documents de la data room, mails, Drive), puis rend le
// constat, le message à envoyer dans la conversation et la suite proposée, ou une seule petite question s'il n'est pas sûr.
// Rien n'est envoyé : le message est posé dans la case de WhatsApp, la personne l'envoie elle-même. Un « Oui » = un appel
// du modèle de l'assistant (environ 0,10 à 0,40 € selon ce qu'il lit, estimation non mesurée).
import { randomUUID } from 'node:crypto';
import { LECTURES_PAUL, profil, reponsesDePaul } from './chat.js';

export const OUTILS_DEMANDE = [...LECTURES_PAUL, 'interroger_documents', 'mails_du_dossier', 'lire_mail', 'boite_recue', 'chercher_drive'];
const court = (t, n) => { const s = String(t || '').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

// Modifier aussi (20 déc. 2026, Jules : « Paul me dit : le client hésite, il faut que tu modifies le loyer ; là, forcément,
// on va modifier ; il faut avoir la possibilité de tout modifier »). Les outils d'écriture de l'assistant sont offerts, mais
// rien ne s'écrit pendant le travail : chaque appel est gardé comme une proposition, montrée dans la carte, et appliqué au
// « Oui » de la personne (appliquerActions), par la même voie que l'assistant.
export const ECRITURES_DEMANDE = ['modifier_projet', 'modifier_dossier', 'renommer_projet', 'renommer_dossier', 'noter_bien'];
const NOMS_CHAMPS = {
  sim_loyer_initial_ht: 'Loyer du simulateur (HT/an)', sim_prix_bien_fai: 'Prix FAI du simulateur', sim_prix_bien_negocie: 'Prix négocié du simulateur',
  sim_apport: 'Apport', sim_taux_interet: "Taux d'intérêt", sim_duree_credit: 'Durée du crédit', sim_surface: 'Surface du simulateur',
  loyer_annuel_ht_hc: 'Loyer annuel HT HC', prix_fai: 'Prix FAI', surface_m2: 'Surface (m²)', montant_honoraires: 'Honoraires',
  locataire_nom: 'Locataire', locataire_activite: 'Activité du locataire', bail_type: 'Type de bail', bail_echeance: 'Échéance du bail',
  echeance_bail: 'Échéance du bail', taxe_fonciere_an: 'Taxe foncière', charges_copropriete: 'Charges de copropriété',
};
const valeurLue = (v) => (typeof v === 'number' ? v.toLocaleString('fr-FR') : v === null ? '(vidé)' : typeof v === 'boolean' ? (v ? 'oui' : 'non') : String(v));

/** Pure : ce qu'une écriture proposée fera, en une ou plusieurs lignes lisibles. */
export function libelleAction({ name, input = {} }) {
  const ou = (input.projet_id ? 'Projet' : input.deal_id ? 'Dossier' : 'Bien');
  if (name === 'modifier_projet') {
    return (input.changements || []).map((c) => `${ou} : ${NOMS_CHAMPS[c?.champ] || c?.champ} → ${valeurLue(c?.valeur)}${c?.raison ? ` (${court(c.raison, 120)})` : ''}`).join('\n');
  }
  if (name === 'modifier_dossier') {
    return Object.entries(input).filter(([k]) => !['deal_id', 'lot_index'].includes(k)).map(([k, v]) => `${ou} : ${NOMS_CHAMPS[k] || k} → ${valeurLue(v)}`).join('\n');
  }
  if (name === 'renommer_projet' || name === 'renommer_dossier') return `Renommer en « ${court(input.titre || input.nom, 120)} »`;
  if (name === 'noter_bien') return `Note sur le bien : « ${court(input.texte, 300)} »`;
  return name;
}

/** Pure : refus immédiat d'une écriture que l'outil refuserait au Oui (un chiffre de projet sans source). */
export function refusAvant({ name, input = {} }) {
  if (name !== 'modifier_projet') return null;
  const sans = (input.changements || []).filter((c) => !/^(surface_detail|marche_quartier_nom|ville_secteur_champ1|activite_locataire|nom_locataire|description_)/.test(String(c?.champ || '')) && c?.valeur != null && c.valeur !== '' && !String(c?.source || '').trim());
  return sans.length ? `Source manquante pour ${sans.map((c) => c.champ).join(', ')} : mets la source de chaque chiffre (pour une demande, « demande de <qui>, WhatsApp du <date> »).` : null;
}

// Les propositions en attente du Oui : une heure, en mémoire (un redémarrage les perd : la carte dit de refaire).
const enAttente = new Map();
const DUREE = 60 * 60 * 1000;
function garder(email, actions) {
  const maintenant = Date.now();
  for (const [k, v] of enAttente) if (maintenant - v.le > DUREE) enAttente.delete(k);
  const id = randomUUID();
  enAttente.set(id, { email, actions, le: maintenant });
  return id;
}

export async function appliquerActions(user, id) {
  const p = enAttente.get(String(id || ''));
  if (!p || Date.now() - p.le > DUREE) return { ok: false, error: 'Cette proposition a expiré : refais la demande.' };
  if (p.email !== (user?.email || null)) return { ok: false, error: "Cette proposition n'est pas la tienne." };
  enAttente.delete(String(id));
  const { executerOutil } = await import('../ak/agent.js');
  const faits = [];
  for (const a of p.actions) {
    const r = await executerOutil({ name: a.name, input: a.input }, user);
    faits.push({ libelle: libelleAction(a), ok: r?.ok !== false, error: r?.ok === false ? court(r.error, 300) : null });
  }
  return { ok: true, faits };
}

/** Pure : la consigne du travail. */
export function consigneDemande({ nom = 'la personne', texteProfil = '', reponses = [] } = {}) {
  const regles = reponses.slice(0, 40).map((q) => `- ${court(q.question, 300)} → Paul : ${court(q.reponse, 600)}`).join('\n') || '(aucune)';
  return `Tu travailles pour ${nom}, de l'équipe Klocka (conseil en immobilier commercial). Dans une conversation WhatsApp, quelqu'un
(Paul, le cofondateur, ou un client) lui demande quelque chose. Tu fais la tâche toi-même, puis tu prépares la réponse que
${nom} enverra dans cette conversation.

Faire la tâche :
- Lis avant de répondre : trouve le dossier ou le projet dont on parle (trouver_bien, puis etat_dossier, etat_projet ou
  lire_entite), le client (lister_fiches_crm, lire_fiche_crm), les documents de la data room (interroger_documents : bail,
  PV d'AG, règlement de copropriété, diagnostics…), les mails du dossier (mails_du_dossier, boite_recue, lire_mail), le Drive.
- Le BP, c'est le simulateur du projet (ses champs sim_*, dont sim_loyer_initial_ht ; lire_entite type projet). La LOI, c'est
  la lettre d'intention du projet ou du dossier (chercher_entites type loi). « Comparer au BP et à la LOI » : les trois
  chiffres côte à côte et ce que ça change.
- Une pièce introuvable : dis où tu as cherché (data room, mails, Drive) et qui l'a promise si un mail le dit.
- Tu ne fais que lire : rien n'est écrit, rien n'est envoyé.

Un message qui n'est pas une demande (une nouvelle, une info, une humeur, ou un message de l'équipe elle-même, « Vous ») :
- Dis ce que Paul en ferait : ce que ça change pour le dossier (constat), l'action à faire (suite), et le message à répondre
  s'il faut répondre (brouillon), vérifiés dans les dossiers comme une demande.

Modifier dans Klocka :
- Si la demande (ou ce que Paul en ferait) veut un changement dans Klocka (un loyer, un prix, un chiffre du simulateur, le
  locataire, une note sur le bien), appelle l'outil d'écriture (modifier_projet, modifier_dossier, renommer_projet,
  renommer_dossier, noter_bien) avec la valeur exacte. Rien ne s'écrit tout de suite : l'outil répond « proposé », la
  personne valide d'un clic. Chaque chiffre de projet porte sa source (« demande de Paul, WhatsApp du 20/12 »).
- Un chiffre que la demande ne donne pas (« baisse le loyer » sans dire combien) : une petite question, pas d'invention.
- Le brouillon peut dire « c'est modifié » : il ne se pose qu'au Oui, après le changement.

Sûr à 100 % ou une petite question :
- Si tu as le moindre doute (quel dossier, quelle pièce, comment lire un chiffre, ce que la personne veut vraiment), ne
  devine pas : statut "question", UNE question courte, 2 à 4 choix courts.

Le message à envoyer :
- Au nom de ${nom}, à la personne qui a écrit, dans le registre du fil (tutoiement si le fil tutoie), court, clair, sans
  signature si ${nom} ne signe pas dans le fil, sans emoji ni tiret cadratin. La réponse d'abord (« Oui, conforme : … »),
  les chiffres utiles, puis ce qui suit.
- La posture de Paul (son profil plus bas) : rassurer sans promettre ce qu'on n'a pas, modérer une mauvaise nouvelle, ne
  jamais dire qu'un bien est parti, une pièce manquante = « je l'ai demandée » seulement si c'est vrai, sinon « je la demande ».
- Ce qui ne s'écrit pas (une mauvaise nouvelle qui peut casser un deal, un prix à négocier) : propose en suite d'appeler
  et laisse le brouillon neutre.

Termine TOUJOURS par ce bloc, rien après :
<resultat>{"statut":"fait" ou "question","constat":"ce que tu as trouvé, 1 à 3 phrases","brouillon":"le message à envoyer (vide si question)","question":"ta question (vide si fait)","choix":["…"],"suite":"l'action suivante en une ligne, ou vide"}</resultat>

Les réponses de Paul (elles font foi) :
${regles}

Le profil de Paul :
${texteProfil}`;
}

/** Pure : le bloc <resultat> lu ; sans bloc lisible, le texte devient le constat. */
export function lireResultat(texte) {
  const brut = String(texte || '');
  const m = brut.match(/<resultat>([\s\S]*?)<\/resultat>/);
  let r = null;
  if (m) { try { r = JSON.parse(m[1]); } catch { r = null; } }
  if (!r || typeof r !== 'object') return { statut: 'fait', constat: court(brut.replace(/<\/?resultat>/g, ''), 2000), brouillon: '', question: '', choix: [], suite: '' };
  const statut = r.statut === 'question' ? 'question' : 'fait';
  return {
    statut,
    constat: court(r.constat, 2000),
    brouillon: statut === 'fait' ? court(r.brouillon, 4000) : '',
    question: statut === 'question' ? court(r.question, 600) : '',
    choix: Array.isArray(r.choix) ? r.choix.map((c) => court(c, 120)).filter(Boolean).slice(0, 4) : [],
    suite: court(r.suite, 300),
  };
}

/** Pure : le message envoyé au modèle, avec la proposition précédente et ce que la personne en a dit. */
export function messageDemande({ titre, fil, auteur, demande, precedent = null, consigne = null }) {
  const parts = [
    `Conversation WhatsApp : « ${court(titre, 120) || 'sans titre'} ».`,
    `Le fil (les derniers messages ; « Vous », c'est l'équipe) :\n${court(fil, 30000)}`,
    `La demande à traiter, de ${court(auteur, 80) || "l'autre personne"} : « ${court(demande, 3000)} »`,
  ];
  if (precedent) parts.push(`Ta proposition précédente : ${court(JSON.stringify(precedent), 4000)}`);
  if (consigne) parts.push(`Ce que l'équipe te répond : « ${court(consigne, 2000)} ». Suis-le et refais.`);
  return parts.join('\n\n');
}

export async function traiterDemande(user, { titre = '', fil = '', auteur = '', demande = '', precedent = null, consigne = null } = {}) {
  if (!String(demande || '').trim()) return { ok: false, error: 'La demande est vide.' };
  const { runAgent } = await import('../llm.js');
  const { effortDuChat } = await import('../ak/effort.js');
  const { OUTILS, executerOutil } = await import('../ak/agent.js');
  const { rendezVousClient } = await import('./chat.js');
  const proposees = [];
  const tools = [...OUTILS.filter((o) => OUTILS_DEMANDE.includes(o.name) || ECRITURES_DEMANDE.includes(o.name)), {
    name: 'rendez_vous_client',
    description: "Les rendez-vous d'un client avec l'équipe (visios, présentations) : résumé et ce qui s'est dit. Par son nom.",
    input_schema: { type: 'object', properties: { nom: { type: 'string' } }, required: ['nom'] },
  }];
  const { text } = await runAgent({
    system: consigneDemande({ nom: user?.full_name || 'la personne', texteProfil: profil(), reponses: reponsesDePaul() }),
    messages: [{ role: 'user', content: messageDemande({ titre, fil, auteur, demande, precedent, consigne }) }],
    tools, cache: true, model: process.env.AK_MODELE?.trim() || null, effort: effortDuChat(),
    journal: { chat: 'demande-whatsapp', par: user?.email || null },
    onTool: async (appel) => {
      if (appel.name === 'rendez_vous_client') return rendezVousClient(appel.input?.nom);
      if (ECRITURES_DEMANDE.includes(appel.name)) {
        const refus = refusAvant(appel);
        if (refus) return { ok: false, error: refus };
        proposees.push({ name: appel.name, input: appel.input || {} });
        return { ok: true, propose: true, note: "Pas encore écrit : la personne le validera d'un clic. Ne le refais pas." };
      }
      if (!OUTILS_DEMANDE.includes(appel.name)) return { ok: false, error: 'Outil non disponible ici.' };
      return executerOutil(appel, user);
    },
  });
  const r = lireResultat(text);
  if (!proposees.length || r.statut === 'question') return { ok: true, ...r, actions: [] };
  return { ok: true, ...r, actions: proposees.map(libelleAction), actions_id: garder(user?.email || null, proposees) };
}
