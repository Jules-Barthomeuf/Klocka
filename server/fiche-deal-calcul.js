// Le calcul de la fiche d'un deal (21 déc. 2026, Jules : la maquette « V9 · style simulateur, onglets » mise dans la
// plateforme), sans base ni IA : partagé par le serveur (server/promesses-deals.js) et l'écran (PanneauDeal).

import { ouverte } from './promesses-calcul.js';

const jour = (t) => String(t || '').slice(0, 10) || null;
const ecart = (de, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);
const plus = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const sansAccents = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const propre = (t) => String(t || '').toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const bienEcrit = (m) => (m.length > 1 && m === m.toUpperCase() ? propre(m) : m);

/** Pure : « Christophe Lepas » → « C. Lepas » ; un couple (« Tony & Aurélie Pitiot ») reste entier. */
export function nomCourt(nom) {
  const t = String(nom || '').trim();
  if (!t) return '';
  const m = t.split(/\s+/).map(bienEcrit);
  if (/[&,]| et /i.test(t) || m.length < 2) return m.join(' ');
  return `${m[0][0].toUpperCase()}. ${m.slice(1).join(' ')}`;
}

/** Pure : la ville d'une transaction : celle de l'adresse, sinon la deuxième partie de son nom (« LEPAS - LORIENT »). */
export function villeDuDeal({ bien = null, nom = null } = {}) {
  const a = String(bien || '').trim();
  const cp = a.match(/\b\d{5}\s+([^,\d]+)/);
  if (cp) return bienEcrit(cp[1].trim());
  if (a.includes(',')) {
    const v = a.split(',').map((x) => x.trim()).filter((x) => x && !/^france$/i.test(x)).pop();
    if (v && !/\d/.test(v)) return bienEcrit(v);
  }
  const p = String(nom || '').split(' - ')[1];
  return p && !/^\d+$/.test(p.trim()) ? bienEcrit(p.trim()) : null;
}

export const titreDuDeal = (c) => [nomCourt(c.clients) || 'Client à préciser', villeDuDeal(c)].filter(Boolean).join(' - ');

/** Pure : les jours perdus par nous : ceux où une de nos promesses était en retard, comptés une seule fois. */
export function joursPerdusParNous(promesses, aujourdhui) {
  const jours = new Set();
  for (const p of promesses || []) {
    if (p.annulee || p.cote !== 'nous' || !p.echeance) continue;
    const n = ecart(p.echeance, jour(p.faite_le) || aujourdhui);
    for (let i = 1; i <= n; i += 1) jours.add(plus(p.echeance, i));
  }
  return jours.size;
}

export const ROLES = [
  ['client', 'Client'], ['agent', 'Agent'], ['vendeur', 'Vendeur'],
  ['notaire_acheteur', "Notaire de l'acheteur"], ['notaire_vendeur', 'Notaire du vendeur'], ['banque', 'Banque'], ['autre', 'Autre'],
];
const MOTS_ROLES = [
  ['client', /\b(client|cliente|acheteur|acquereur)\b/], ['agent', /\b(agent|agence)\b/], ['vendeur', /\b(vendeur|vendeuse|proprietaire)\b/],
  ['notaire', /\b(notaire|maitre)\b/], ['banque', /\b(banque|banquier|courtier)\b/],
];

/** Pure : à qui parle un échange noté (« Appel à l'agent : … ») : le premier rôle nommé, ou null. */
export function roleDuTexte(texte) {
  const t = sansAccents(texte).replace(/['’]/g, ' ');
  const l = MOTS_ROLES.map(([k, r]) => [k, t.search(r)]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
  return l[0]?.[0] || null;
}

/** Pure : la date limite du prêt : celle saisie, sinon 45 jours après le compromis signé (dite « estimée »). */
export function limiteDuPret({ saisie = null, date_compromis = null }) {
  if (saisie) return { date: saisie, estimee: false };
  return date_compromis ? { date: plus(date_compromis, 45), estimee: true } : null;
}

/**
 * Pure : les échéances des contrats d'un deal en cours, celles qui comptent à son étape. `e` : carte.deal.echeances ;
 * `pret` : la date limite du prêt saisie. Une date seulement estimée et déjà passée ne se montre pas : elle ne prouve rien.
 */
export function echeancesDuContrat({ statut, e = null, pret = null, date_compromis = null, date_acte = null }, aujourdhui) {
  const avantFinancement = statut === 'LOI_EN_COURS' || statut === 'OFFRE_ACCEPTEE';
  const sure = (k) => !!e && (e.source === 'loi' || (e.saisies || []).includes(k));
  const l = [];
  if (statut === 'LOI_EN_COURS' && e?.validite) l.push({ cle: 'validite', date: e.validite, estimee: !sure('validite'), texte: 'Fin de validité de la LOI', detail: 'le vendeur doit répondre avant' });
  if (avantFinancement && e?.exclusivite) l.push({ cle: 'exclusivite', date: e.exclusivite, estimee: !sure('exclusivite'), texte: "Fin de l'exclusivité", detail: 'après, le vendeur est libre' });
  const p = statut === 'FINALISEE' ? null : limiteDuPret({ saisie: pret, date_compromis });
  if (p) l.push({ cle: 'pret', ...p, danger: true, texte: 'Date limite du prêt', detail: 'la plus dangereuse' });
  if (statut !== 'FINALISEE' && date_acte) l.push({ cle: 'acte', date: date_acte, estimee: false, fixe: true, texte: "Signature de l'acte", detail: 'date écrite au CRM' });
  return l.filter((x) => !(x.estimee && x.date < aujourdhui));
}

/**
 * Pure : les lignes de la frise des promesses. `passe` : tenues, en retard et échéances dépassées ; `avenir` : à venir,
 * jour même compris ; `sansDate` : celles sans date, celles qui attendent une autre en dernier. Chaque ligne :
 * { type: 'promesse' | 'echeance', date, x, etat: 'tenue' | 'retard' | 'avenir' | 'sans_date' }.
 */
export function friseDuDeal({ ouvertes = [], tenues = [], echeances = [] }, aujourdhui) {
  const parDate = (a, b) => String(a.date).localeCompare(String(b.date));
  const dates = [
    ...tenues.map((x) => ({ type: 'promesse', date: jour(x.faite_le), x, etat: 'tenue' })),
    ...ouvertes.filter((x) => x.echeance).map((x) => ({ type: 'promesse', date: x.echeance, x, etat: x.echeance < aujourdhui ? 'retard' : 'avenir' })),
    ...echeances.map((x) => ({ type: 'echeance', date: x.date, x, etat: x.date < aujourdhui ? 'retard' : 'avenir' })),
  ].sort(parDate);
  return {
    passe: dates.filter((l) => l.etat === 'tenue' || l.etat === 'retard'),
    avenir: dates.filter((l) => l.etat === 'avenir'),
    sansDate: ouvertes.filter((x) => !x.echeance).map((x) => ({ type: 'promesse', date: null, x, etat: 'sans_date' })),
  };
}

/** Pure : la promesse qu'on attend avant de commencer celle-ci, tant qu'elle est ouverte ; sinon null. */
export const attendApres = (p, promesses) => (p.apres_id && (promesses || []).find((x) => x.id === p.apres_id && ouverte(x))) || null;

/** Pure : le dernier jour où l'on a parlé à chacun : { client, agent, vendeur, notaire, banque } (dates ISO ou null). */
export function derniersContacts({ echanges = [], appels = [], agent = null }) {
  const out = { client: null, agent, vendeur: null, notaire: null, banque: null };
  const garder = (k, le) => { if (k && le && String(le) > String(out[k] || '')) out[k] = le; };
  for (const e of echanges) garder(roleDuTexte(e.texte), e.le || e.created_date);
  for (const a of appels) garder('client', a.le);
  return out;
}

export { quandDe } from './promesses-calcul.js';
