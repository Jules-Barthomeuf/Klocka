// Appeler depuis un mail (11 déc. 2026, Jules : « on arrive sur un mail, on ouvre l'extension, on fait Appeler : ça nous envoie
// la notif pour le numéro, on appelle direct et ça enregistre, exactement comme le mode appel »). Le numéro se prend dans le mail
// de la personne (sa signature comprise), sinon au carnet ; l'agent du carnet, trouvé par son mail ou son numéro, est choisi
// d'avance dans la fenêtre d'appel. Sans IA : l'extension envoie ensuite le numéro au portable et ouvre la fenêtre d'appel.

import * as R from './prospection/regles.js';
import { agents } from './prospection/carnet.js';

// « 06 51 96 69 14 », « 06.51.96.69.14 », « +33 6 51 96 69 14 », « +33 (0)6 51… », « 0651966914 ».
const NUMERO = /(?<![\d+])(?:\+33\s?(?:\(0\)\s?)?|0033\s?|0)[1-9](?:[\s.-]?\d{2}){4}(?!\d)/g;
const mobile = (n) => /^[67]/.test(n);

/** Pure : les numéros d'un texte, une fois chacun, les portables d'abord ; affichés « 06 51 96 69 14 ». */
export function numerosDuTexte(texte) {
  const vus = new Set();
  const liste = [];
  for (const m of String(texte || '').matchAll(NUMERO)) {
    const n = R.normTel(m[0]);
    if (!n || vus.has(n)) continue;
    vus.add(n);
    liste.push(n);
  }
  return liste.sort((a, b) => Number(mobile(b)) - Number(mobile(a))).map(R.telAffiche);
}

/** Pure : l'agent du carnet qui a ce mail, sinon l'un de ces numéros. */
export function agentDuMail(liste, { email = null, telephones = [] } = {}) {
  const e = R.normEmail(email || '');
  const parMail = e ? (liste || []).find((a) => (a.emails || []).map(R.normEmail).includes(e)) : null;
  if (parMail) return parMail;
  const tels = new Set(telephones.map(R.normTel).filter(Boolean));
  return tels.size ? (liste || []).find((a) => (a.telephones || []).some((t) => tels.has(R.normTel(t)))) || null : null;
}

/**
 * Qui appeler, et à quel numéro. Un portable lu dans le mail passe avant celui du carnet (la signature est la plus récente) ;
 * un fixe du mail passe après.
 */
export function pourAppelerDuMail({ email = null, nom = null, texte = '' } = {}, { liste = agents() } = {}) {
  const lus = numerosDuTexte(texte);
  const agent = agentDuMail(liste, { email, telephones: lus });
  const duCarnet = (agent?.telephones || []).map(R.telAffiche).filter(Boolean);
  const telephone = lus.find((t) => mobile(R.normTel(t))) || duCarnet[0] || lus[0] || null;
  const qui = agent?.nom || String(nom || '').trim() || null;
  if (!telephone) return { ok: false, error: `Je ne trouve pas de numéro${qui ? ` pour ${qui}` : ''}, ni dans le mail ni au carnet.` };
  return { ok: true, telephone, qui, agent_id: agent?.id || null, agence: agent?.agence || null };
}
