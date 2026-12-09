// Une annonce vue sur un site (8 déc. 2026, Jules : « sur une annonce : on l'a déjà ? ça intéresse quel client ? »). Le même bien
// dans nos dossiers et dans la Mémoire, puis les clients du CRM dont le budget et la zone collent. Sans IA : l'assistant a lu
// l'annonce, ici on compare.

import { Records } from './db.js';
import { montant } from './montants.js';
import { bienDuDossier, comparerBiens } from './haka/doublons.js';
import { zoneCouvre } from './prospection/mode-appel.js';

const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const val = (x) => (x && typeof x === 'object' && 'valeur' in x ? (x.absent ? null : x.valeur) : x);
const nombre = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.,]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const proche = (a, b, t) => !!a && !!b && Math.abs(a - b) <= t * Math.max(a, b);
// « Lyon 3e » et « Lyon », « Paris 75011 » et « Paris » : la même ville.
const ville = (v) => norm(v).replace(/\b(\d+(er|e|eme)?|arrondissement|cedex)\b/g, '').replace(/\s+/g, ' ').trim();

/** Pure : l'annonce telle que l'assistant l'a lue, en valeurs comparables. */
export function bienDeLAnnonce(b = {}) {
  const cp = String(b.code_postal || '').replace(/\D/g, '').slice(0, 5) || null;
  return {
    titre: String(b.titre || '').trim().slice(0, 160) || null, rue: String(b.adresse || '').trim().slice(0, 160) || null, ville: String(b.ville || '').trim().slice(0, 80) || null, code_postal: cp,
    prix: nombre(b.prix), loyer: nombre(b.loyer_annuel), surface: nombre(b.surface_m2), locataire: String(b.locataire || '').trim().slice(0, 80) || null,
    lien: /^https?:\/\//i.test(b.lien || '') ? String(b.lien).slice(0, 600) : null,
  };
}

/**
 * Pure : ce bien est-il celui de l'annonce, et pourquoi ? Une annonce donne rarement l'adresse : sans elle, il faut la même
 * ville et deux indices parmi le prix, la surface, le loyer et le locataire. `sur` : l'adresse exacte, ou trois indices.
 */
export function memeBien(annonce, x) {
  const meme = annonce.rue && x.adresse ? comparerBiens({ adresse: { rue: annonce.rue, code_postal: annonce.code_postal, ville: annonce.ville }, prix: annonce.prix }, { adresse: x.adresse, prix: x.prix }) : 'different';
  const exact = meme === 'identique' || meme === 'meme_adresse';
  const memeVille = (annonce.code_postal && x.adresse?.code_postal && String(x.adresse.code_postal) === annonce.code_postal) || (!!ville(annonce.ville) && ville(annonce.ville) === ville(x.adresse?.ville));
  if (!exact && !memeVille) return null;
  const a = norm(annonce.locataire); const b = norm(x.locataire);
  const indices = [
    exact ? 'la même adresse' : meme === 'proche' ? 'la même rue' : null,
    proche(annonce.prix, x.prix, 0.04) ? `${annonce.prix === x.prix ? 'le même prix' : 'un prix proche'} (${montant(x.prix)})` : null,
    proche(annonce.surface, x.surface, 0.03) ? `${annonce.surface === x.surface ? 'la même surface' : 'une surface proche'} (${String(x.surface).replace('.', ',')} m²)` : null,
    proche(annonce.loyer, x.loyer, 0.03) ? (annonce.loyer === x.loyer ? 'le même loyer' : 'un loyer proche') : null,
    a.length > 2 && b.length > 2 && (a.includes(b) || b.includes(a)) ? `le même locataire (${x.locataire})` : null,
  ].filter(Boolean);
  if (!exact && indices.length < 2) return null;
  return { sur: exact || indices.length >= 3, indices };
}

const duDeal = (d) => { const l = d.lots?.[0]?.lot || {}; const b = bienDuDossier(d); return { adresse: b.adresse, prix: nombre(b.prix), surface: nombre(val(l.surface_m2)), loyer: nombre(val(l.loyer_annuel_ht_hc)), locataire: val(l.locataire_nom) || null }; };

/** Les dossiers et les biens de la Mémoire qui sont ce bien, les plus sûrs d'abord. */
export function dejaChezNous(annonce, { deals = Records.list('Deal'), memoire = Records.list('BienMemoire') } = {}) {
  const trier = (t) => t.sort((a, b) => Number(b.sur) - Number(a.sur) || b.indices.length - a.indices.length).slice(0, 4);
  const dossiers = trier(deals.filter((d) => !d.archived && d.deal_id && d.lots?.length).map((d) => { const m = memeBien(annonce, duDeal(d)); return m ? { deal_id: d.deal_id, titre: d.nom || d.lots[0].synthese?.titre || 'Dossier sans nom', ecarte: d.statut === 'abandonne', ...m } : null; }).filter(Boolean));
  const vus = new Set(dossiers.map((d) => d.deal_id));
  // Une annonce relevée chez Equimmox n'est pas un bien reçu ; celle d'un dossier déjà trouvé ne se redit pas.
  const recus = trier(memoire.filter((b) => !b.supprime_le && b.origine !== 'equimmox' && !vus.has(b.deal_id)).map((b) => {
    const m = memeBien(annonce, { adresse: b.adresse, prix: nombre(b.prix), surface: nombre(b.surface_m2), loyer: nombre(b.loyer_annuel), locataire: b.locataire_nom || null });
    return m ? { id: b.id, titre: [b.locataire_nom || b.locataire_activite, b.adresse?.rue, b.adresse?.ville || b.ville].filter(Boolean).join(', ') || 'Un bien reçu', recu_le: b.recu_le || null, agent: b.agent?.agence || b.agent?.nom || b.agent_email || null, ...m } : null;
  }).filter(Boolean));
  return { dossiers, recus };
}

// Un client servi (signé, au compromis, en financement) ou parti ne cherche plus ; « en stand-by » reste, en dernier.
const ARRETES = new Set(['ABANDONNE', 'PROJET_SIGNE', 'COMPROMIS', 'FINANCEMENT']);
const GRANDES = /grandes? villes?|top \d+|metropoles?/;

/**
 * Pure : les clients du tableau Clients que ce bien peut intéresser, chacun avec ses raisons. Un budget trop court ou une zone
 * écrite ailleurs écarte ; un critère absent n'écarte pas, mais il faut au moins une vraie raison.
 */
export function clientsInteresses(annonce, clients = [], { max = 6 } = {}) {
  const dep = annonce.code_postal ? (annonce.code_postal.startsWith('97') ? annonce.code_postal.slice(0, 3) : annonce.code_postal.slice(0, 2)) : null;
  const vus = [];
  for (const c of clients) {
    if (ARRETES.has(c.statutClient)) continue;
    const raisons = [];
    let score = 0;
    const budget = nombre(c.budget);
    if (annonce.prix && budget) {
      if (budget < annonce.prix * 0.9) continue;
      const part = budget / annonce.prix;
      if (part > 4) continue;
      score += part <= 1.6 ? 3 : part <= 2.5 ? 2 : 0;
      if (part <= 2.5) raisons.push(`budget ${montant(budget)}`);
    }
    const zone = String(c.lieuDeRecherche || '').trim();
    if (zone) {
      const portee = zoneCouvre(zone, { ville: annonce.ville, departement: dep });
      // « Toute France », écrit sans « la », et « grande ville » ne disent pas une autre zone.
      const large = /toute (la )?france|partout/.test(norm(zone)) || GRANDES.test(norm(zone));
      if (!portee && !large && (annonce.ville || dep)) continue;
      score += portee === 'ville' ? 4 : portee === 'region' ? 3 : 1;
      raisons.push(`cherche : ${zone.replace(/\s*\/\/\s*/g, ', ')}`);
    }
    const apport = nombre(c.fondPropre);
    if (annonce.prix && apport && apport >= annonce.prix * 0.15) { score += 1; raisons.push(`apport ${montant(apport)}`); }
    if (c.statutClient === 'RECHERCHE') score += 1;
    if (c.statutClient === 'STAND_BY') { score -= 1; raisons.push('en stand-by'); }
    if (score >= 3 && raisons.length) vus.push({ id: c.id, nom: c.name || 'Client sans nom', raisons, score });
  }
  return vus.sort((a, b) => b.score - a.score).slice(0, max);
}

/** Les clients de Twenty, gardés deux minutes : deux questions sur la même annonce ne les relisent pas. */
let garde = null;
export async function lireClients() {
  if (garde && Date.now() - garde.le < 120000) return garde.clients;
  const { requeteTwenty, twentyConfigure } = await import('./twenty.js');
  if (!twentyConfigure()) throw new Error("Twenty CRM n'est pas branché ici.");
  const clients = [];
  for (let apres = null; ;) {
    const r = await requeteTwenty('GET', `/clientsListe?limit=60&depth=0${apres ? `&starting_after=${apres}` : ''}`);
    const l = r?.data?.clientsListe || [];
    clients.push(...l);
    if (!r?.pageInfo?.hasNextPage || !l.length) break;
    apres = r.pageInfo.endCursor;
  }
  garde = { le: Date.now(), clients };
  return clients;
}

const jour = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null);

/** Pure : la réponse, telle qu'elle se lit dans l'extension et sur l'annonce. */
export function phrase({ deja = null, clients = null, erreurClients = null }) {
  const l = [];
  if (deja) {
    const surs = deja.dossiers.filter((d) => d.sur); const peut = deja.dossiers.filter((d) => !d.sur);
    for (const d of surs) l.push(`On l'a déjà : « ${d.titre} »${d.ecarte ? ', un dossier abandonné' : ''} (${d.indices.join(', ')}).`);
    for (const d of peut) l.push(`Peut-être déjà chez nous : « ${d.titre} »${d.ecarte ? ', un dossier abandonné' : ''} (${d.indices.join(', ')}).`);
    for (const r of deja.recus) l.push(`${r.sur ? 'Déjà reçu' : 'Peut-être déjà reçu'}${r.recu_le ? ` le ${jour(r.recu_le)}` : ''}${r.agent ? ` de ${r.agent}` : ''} : « ${r.titre} » (${r.indices.join(', ')}).`);
    if (!l.length) l.push("On ne l'a pas : ni dossier, ni fiche reçue pour ce bien.");
  }
  if (clients || erreurClients) {
    if (l.length) l.push('');
    if (erreurClients) l.push(`Je n'ai pas pu lire les clients du CRM : ${erreurClients}`);
    else if (clients.length) l.push(clients.length > 1 ? `${clients.length} clients peuvent être intéressés :` : 'Un client peut être intéressé :', ...clients.map((c) => `- ${c.nom} : ${c.raisons.join(', ')}`));
    else l.push("Aucun client du CRM ne colle à ce bien, d'après les budgets et les zones de recherche.");
  }
  return l.join('\n');
}
