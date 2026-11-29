// Le dossier du fil (29 nov. 2026, Jules : « en mode Message, sur WhatsApp ou Gmail, l'assistant reconnaît le client
// et le bien dont il parle, puis répond à partir de l'analyse du dossier au lieu de répondre en général »). Avant que le
// modèle ne lise le fil, on cherche dans Klocka la personne en face (le titre de la conversation, les noms et adresses
// du fil) et le bien dont il est question (nommé dans le fil, sinon celui que sa fiche lui lie), puis on lit le dossier
// de ce bien : ses chiffres, son simulateur, notre analyse des pièces, ce que l'équipe en a noté. Tout se fait sans
// modèle : les mêmes repérages que la Note (fichesDevinees) et les mêmes lectures que l'assistant (etat_projet,
// etat_dossier). Rien n'est écrit.

import { Records } from './db.js';

const propre = (t, n) => String(t ?? '').replace(/\r/g, '').trim().slice(0, n);
const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// Ce qu'on lit d'un bien, pour tenir dans la consigne (deux biens au plus).
const LIMITE_BIEN = 9000;
export const MAX_BIENS = 2;

const POSITIONS_LISIBLES = { presente: 'présenté', visio: 'vu en visio', positionne: 'positionné', offre: 'offre faite', signe: 'signé', abandon: 'abandonné' };

/** Pure : les adresses mail du fil, hors celles de l'équipe (les domaines de Klocka et K Partners). */
export function adressesDuFil(fil) {
  const vues = new Set();
  for (const m of String(fil || '').matchAll(/<([\w.+-]+@[\w-]+\.[\w.-]+)>/g)) {
    const a = m[1].toLowerCase();
    if (/@(klocka\.immo|klocka\.local|kpartners\.fr)$/.test(a)) continue;
    vues.add(a);
  }
  return [...vues];
}

/**
 * Pure : la personne en face parmi les clients repérés. D'abord celle que le titre de la conversation ou un participant
 * nomme (sur WhatsApp, le titre est le contact) ; sinon la seule repérée ; à plusieurs sans indice, personne.
 */
export function clientEnFace(clients = [], { titre = '', participants = [] } = {}) {
  if (!clients.length) return null;
  const indices = [titre, ...participants].map(sansAccent).filter(Boolean);
  const mots = (n) => sansAccent(n).split(/\s+/).filter((m) => m.length >= 3);
  const nomme = clients.find((c) => { const m = mots(c.nom); return m.length && indices.some((i) => m.every((x) => i.includes(x))); })
    || clients.find((c) => { const m = mots(c.nom); return m.length >= 2 && indices.some((i) => i.includes(m[m.length - 1])); });
  if (nomme) return nomme;
  return clients.length === 1 ? clients[0] : null;
}

// Les mots d'un bien qu'un client emploie pour en parler : son nom, sa ville, sa rue, son locataire (4 lettres au moins,
// hors mots creux). `b.mots` : ce texte, posé par dossierDuFil depuis le projet et le dossier.
const CREUX = new Set(['local', 'locaux', 'commerce', 'murs', 'bien', 'lots', 'rue', 'avenue', 'place', 'boulevard', 'chemin', 'route', 'france', 'centre', 'ville', 'gare']);
const motsDe = (t) => sansAccent(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 4 && !CREUX.has(m) && !/^\d+$/.test(m));
/** Pure : le fil évoque-t-il ce bien (un de ses mots, en entier) ? */
export function evoque(bien, fil) {
  const dits = new Set(motsDe(fil));
  return motsDe(`${bien.nom || ''} ${bien.mots || ''}`).some((m) => dits.has(m));
}

// L'ordre des biens d'un client quand le fil n'en nomme aucun : le plus avancé d'abord, l'abandonné en dernier.
const RANG_POSITION = { signe: 0, offre: 1, positionne: 2, interesse: 2, visio: 3, presente: 4 };
const rang = (b) => (b.position === 'abandon' ? 9 : RANG_POSITION[b.position] ?? 5);

/**
 * Pure : les biens dont parle le fil. Ceux qu'il nomme d'abord ; s'il n'en nomme aucun, ceux que la fiche du client lui
 * lie, le plus avancé (puis le plus récent) en tête : les deux premiers sont lus (`devines`, le modèle choisit d'après la
 * question), les autres restent des pistes. `position` : celle du client sur le bien (presente, offre, abandon…).
 */
export function biensDuFil({ nommes = [], duClient = [], fil = '' } = {}) {
  // Le client connu : ses biens que le fil évoque (nom, ville, adresse, locataire) passent devant tout. « Le local de
  // Lorient » est le sien à Lorient, pas les autres dossiers de Lorient (29 nov. 2026, essai sur Christophe Lepas).
  if (duClient.length) {
    const evoques = duClient.filter((b) => evoque(b, fil));
    if (evoques.length) return { biens: evoques.slice(0, MAX_BIENS), pistes: [], devines: false };
    const communs = nommes.filter((n) => duClient.some((b) => b.cle === n.cle));
    if (communs.length) return { biens: communs.slice(0, MAX_BIENS), pistes: [], devines: false };
  }
  // Un bien que le fil nomme sans qu'il soit lié au client (présenté hier, pas encore noté) : lui, et ceux du client en pistes.
  if (nommes.length) return { biens: nommes.slice(0, MAX_BIENS), pistes: duClient.slice(0, 8), devines: false };
  const tries = [...duClient].sort((a, b) => rang(a) - rang(b) || String(b.position_le || '').localeCompare(String(a.position_le || '')));
  return { biens: tries.slice(0, MAX_BIENS), pistes: tries.slice(MAX_BIENS, MAX_BIENS + 8), devines: tries.length > 1 };
}

/** La position du client sur un bien, notée sur le lien de la fiche du bien : { position, position_le }. */
function positionSur(cleBien, cleClient) {
  const f = Records.findBy('FicheDossier', 'cle', cleBien);
  const l = (f?.liees || []).find((x) => x.cle === cleClient);
  return { position: l?.position || null, position_le: l?.position_le || null };
}
const positionLisible = (p) => (p ? POSITIONS_LISIBLES[p === 'interesse' ? 'positionne' : p] || p : null);

/** Le dossier d'un bien, tel que l'assistant le lit (etat_projet, etat_dossier), en texte borné. */
async function lireBien(bien, user) {
  const { objetDe } = await import('./fiche-dossier/modele.js');
  const { executerOutil } = await import('./assistant-commande.js');
  const o = objetDe(bien.cle);
  if (!o) return null;
  const parts = {};
  try { if (o.projet_id) parts.projet = await executerOutil({ name: 'etat_projet', input: { projet_id: o.projet_id } }, user); } catch { /* le reste suffit */ }
  try { if (o.deal_id) parts.dossier = await executerOutil({ name: 'etat_dossier', input: { deal_id: o.deal_id } }, user); } catch { /* le reste suffit */ }
  if (parts.projet?.erreur) delete parts.projet;
  if (parts.dossier?.erreur) delete parts.dossier;
  if (!parts.projet && !parts.dossier) return null;
  // L'analyse des pièces est le cœur : elle passe en clair et en premier ; les chiffres en JSON compact ; les notes de
  // l'équipe (les deux lectures les portent, souvent longues, dictées) en dernier et raccourcies.
  const analyse = parts.dossier?.analyse_des_pieces || '';
  const notes = parts.projet?.notes_equipe || parts.dossier?.notes_equipe || [];
  for (const x of [parts.projet, parts.dossier]) {
    if (!x) continue;
    delete x.analyse_des_pieces; delete x.notes_equipe;
    // Les comptes qui voient le projet (l'équipe surtout) ne disent rien au client ; Monday est arrêté.
    delete x.clients; delete x.dans_monday; delete x.photos; delete x.dossier_drive;
  }
  const json = JSON.stringify(parts, (k, v) => (v === null || v === '' || (Array.isArray(v) && !v.length) ? undefined : v));
  const lignesNotes = (Array.isArray(notes) ? notes : []).slice(0, 6).map((n) => `- ${String(n.le || '').slice(0, 10)} : ${propre(n.texte, 280).replace(/\s+/g, ' ')}`);
  const blocs = [analyse ? `NOTRE ANALYSE DES PIÈCES :\n${propre(analyse, 5500)}` : 'Pas encore d\'analyse des pièces pour ce bien.', `LES CHIFFRES ET L'ÉTAT DU DOSSIER : ${json}`];
  if (lignesNotes.length) blocs.push(`NOTES DE L'ÉQUIPE (internes, les plus récentes d'abord) :\n${lignesNotes.join('\n')}`);
  const texte = blocs.join('\n');
  return { cle: bien.cle, nom: o.nom || bien.nom, projet_id: o.projet_id || null, deal_id: o.deal_id || null, texte: texte.length > LIMITE_BIEN ? `${texte.slice(0, LIMITE_BIEN)}\n(coupé)` : texte };
}

/** Le texte par lequel on reconnaît un bien : titre, ville, adresse, locataire, du projet et du dossier. */
function motsDuBien(o) {
  const p = o.projet_id ? Records.get('Project', o.projet_id) : null;
  const d = o.deal_id ? Records.findBy('Deal', 'deal_id', o.deal_id) : null;
  const lot = d?.lots?.[0]?.lot || {};
  return [p?.titre, p?.ville_secteur_champ1, p?.adresse_complete, p?.nom_locataire, d?.titre, d?.ville, lot.ville, lot.adresse, lot.locataire, lot.enseigne].filter((v) => typeof v === 'string').join(' ');
}

/** Ce que Klocka sait du client en face : sa recherche, sa fiche, ses présentations. */
async function lireClient(client) {
  const { contexteDe } = await import('./fiche-dossier/modele.js');
  const lignes = [];
  const c = contexteDe(client.cle);
  if (c?.resume) lignes.push(`Sa fiche : ${propre(c.resume, 600)}`);
  if (c?.etape) lignes.push(`Étape : ${c.etape}`);
  if (c?.actions_ouvertes?.length) lignes.push(`Prévu : ${c.actions_ouvertes.slice(0, 3).join(' ; ')}`);
  const twenty = /^twenty:clients:(.+)$/.exec(client.cle)?.[1];
  const d = twenty ? Records.findBy('DemandeClient', 'twenty_id', twenty) : /^client:(.+)$/.test(client.cle) ? Records.get('DemandeClient', client.cle.slice(7)) : null;
  if (d) {
    const recherche = [d.objectif, d.type_commerce, (d.zones || []).join(', ') || d.zone_libre, d.budget_max ? `budget jusqu'à ${d.budget_max} €` : d.budget, d.apport != null ? `apport ${d.apport} €` : null, d.rendement_min ? `rendement mini ${d.rendement_min} %` : null].filter(Boolean);
    if (recherche.length) lignes.push(`Sa recherche : ${recherche.join(' · ')}`);
    for (const p of (d.presentations || []).slice(-2)) {
      const projets = (p.projets || []).map((x) => `${x.nom || x.titre || 'projet'}${x.ressenti ? ` (${x.ressenti})` : ''}`).join(' ; ');
      if (projets) lignes.push(`Présentation du ${String(p.le || '').slice(0, 10)} : ${propre(projets, 500)}`);
    }
  }
  return lignes.join('\n');
}

/**
 * Le client et le bien dont parle le fil ouvert, et leur dossier. `surEtape` montre ce qui est fait (le raisonnement de
 * l'extension). Rend null quand rien n'est reconnu : l'assistant répond alors comme avant.
 */
export async function dossierDuFil({ canal, titre = '', fil = '', participants = [] } = {}, user, { surEtape = () => {} } = {}) {
  if (!['mail', 'whatsapp'].includes(canal) || !String(fil).trim()) return null;
  const { fichesDevinees } = await import('./fiche-dossier/ranger.js');
  const { lieesDe, objetDe } = await import('./fiche-dossier/modele.js');
  const noms = [titre, ...(Array.isArray(participants) ? participants : [])].map((p) => propre(p, 80)).filter(Boolean).slice(0, 8);
  let lies = [];
  try { lies = await fichesDevinees(`${propre(titre, 200)}\n${String(fil).slice(-8000)}`, user, { noms, limite: 12 }); } catch { lies = []; }
  const clients = lies.filter((l) => l.genre === 'client');
  // Une adresse du fil qui est celle d'un client de la plateforme.
  for (const a of adressesDuFil(fil)) {
    const d = Records.list('DemandeClient').find((x) => String(x.client_email || '').toLowerCase() === a);
    if (!d) continue;
    const cle = d.twenty_id ? `twenty:clients:${d.twenty_id}` : `client:${d.id}`;
    if (!clients.some((c) => c.cle === cle)) clients.unshift({ cle, genre: 'client', nom: d.nom_crm || d.client_nom || a, adresse: a });
  }
  const client = clients.find((c) => c.adresse) || clientEnFace(clients, { titre, participants });
  const nommes = lies.filter((l) => l.genre === 'bien');
  const duClient = client ? lieesDe(client.cle).map((l) => ({ l, o: l.genre === 'bien' ? objetDe(l.cle) : null })).filter((x) => x.o)
    .map(({ l, o }) => ({ ...l, ...positionSur(l.cle, client.cle), mots: motsDuBien(o) })) : [];
  const { biens, pistes, devines } = biensDuFil({ nommes, duClient, fil: `${titre}\n${String(fil).slice(-4000)}` });
  if (!client && !biens.length) return null;
  if (client) surEtape(`Je reconnais ${client.nom}`);
  if (devines) surEtape(`Le fil ne nomme pas de bien : je relis ceux de ${client.nom}, le plus avancé d'abord`);
  const lus = [];
  for (const b of biens) {
    surEtape(`Je relis le dossier « ${b.nom} »`);
    const l = await lireBien(b, user);
    if (l) lus.push({ ...l, position: client ? positionLisible(b.position ?? positionSur(b.cle, client.cle).position) : null });
  }
  return {
    client: client ? { cle: client.cle, nom: client.nom, texte: await lireClient(client) } : null,
    biens: lus, devines: !!devines && lus.length > 1,
    pistes: pistes.map((p) => ({ cle: p.cle, nom: p.nom })),
  };
}

/** Pure : le dossier du fil en lignes de consigne, ou [] s'il n'y a rien. */
export function lignesDuDossier(dossier) {
  if (!dossier || (!dossier.client && !dossier.biens?.length)) return [];
  const l = ['', 'CE QUE KLOCKA SAIT DE CE FIL (reconnu avant toi, dans la plateforme) :'];
  if (dossier.client) {
    l.push(`La personne en face : ${dossier.client.nom}, client de Klocka.`);
    if (dossier.client.texte) l.push(dossier.client.texte);
  }
  if (dossier.devines) l.push('', `Le fil ne nomme pas le bien : voici les ${dossier.biens.length} biens que sa fiche lie à ce client, le plus avancé d'abord. Prends celui dont parle sa question ; si rien ne permet de le savoir, demande-le au lieu de choisir.`);
  for (const b of dossier.biens || []) {
    l.push('', `${dossier.devines ? 'UN BIEN DE CE CLIENT' : 'LE BIEN DONT IL EST QUESTION'} : « ${b.nom} »${b.position ? ` (pour ce client : ${b.position})` : ''}`, b.texte);
  }
  if (dossier.pistes?.length) l.push('', `Ses autres biens, pas lus ici : ${dossier.pistes.map((p) => `« ${p.nom} »`).join(', ')}. Si sa question porte sur l'un d'eux, lis son dossier (etat_dossier, etat_projet) avant de répondre.`);
  l.push(
    '',
    "Pour répondre à une question sur ce bien (loyer, bail, charges, travaux, locataire, rendement, documents) : réponds à partir de ce dossier et de notre analyse des pièces, précisément, avec le chiffre ou la clause, et la pièce quand ça aide (« d'après le bail, art. 4 »). Ce qui n'y est pas, tu ne l'inventes pas : la réponse dit qu'on vérifie et revient vers lui.",
    "Ce qui reste entre nous ne va pas au client : les notes de l'équipe, l'avis de l'agent, le plafond ou la stratégie de négociation, les autres clients. Tu t'en sers pour être juste, tu ne le recopies pas.",
  );
  return l;
}
