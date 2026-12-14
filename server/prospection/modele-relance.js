// Le modèle de mail de « Garder le contact » (13 déc. 2026, Jules : « le premier jour, ils vont avoir plusieurs modèles, ils
// vont pouvoir choisir et définir leur mail de relance type ; ça propose directement 4 trucs ; on modifie ce qu'on veut,
// l'objet, etc., et on fait Enregistrer comme modèle ; après, on a juste celui-ci, proposé à chaque fois »).
// Pur, sans base : lu aussi par l'écran pour remplir le modèle pendant qu'on l'écrit.
//
// Les mots entre accolades se remplissent pour chaque agent : {prénom}, {à ville}, {recherches} (une phrase),
// {liste des recherches} (une ligne par recherche) et {signature}. Depuis le 14 déc. 2026 (Jules, sur un vrai essai : « ça
// devrait remplir les champs ») : {ville}, {mois} (le mois du dernier appel où on l'a eu), {analyste} (le prénom de qui
// envoie). Ce qu'on ne sait pas reste entre accolades, et l'écran bloque l'envoi tant qu'il en reste : {détail de l'appel}
// s'écrit à la main, le résumé de l'appel affiché à côté. Le nom se lit avant un « : » ({détail de l'appel : ex. …}).

const SIGNE = '\n\nBien à vous,\n{signature}';

export const MODELES_PROPOSES = [
  {
    cle: 'nouvelles', nom: 'Prendre des nouvelles', objet: 'Des nouvelles de Klocka',
    texte: `Bonjour {prénom},\n\nJ'espère que vous allez bien. Je prends de vos nouvelles : comment va l'activité en ce moment ?\n\nDe notre côté, {recherches}. Si un bien de ce type passe chez vous, même avant sa mise en ligne, pensez à nous : je vous réponds vite, avec un avis sur le prix.${SIGNE}`,
  },
  {
    cle: 'recherches', nom: 'Nos recherches', objet: 'Nos investisseurs cherchent {à ville}',
    texte: `Bonjour {prénom},\n\nUn petit point sur ce que nos investisseurs cherchent {à ville} en ce moment :\n{liste des recherches}\n\nAvez-vous quelque chose d'approchant en portefeuille, ou qui arrive bientôt ? Je vous réponds dans la journée.${SIGNE}`,
  },
  {
    cle: 'off_market', nom: 'Avant la mise en vente', objet: 'Un local loué avant sa mise en vente ?',
    texte: `Bonjour {prénom},\n\nJe reviens vers vous avec une question : avez-vous croisé récemment un local commercial loué dont le propriétaire pense à vendre, même sans mandat signé ?\n\nNos investisseurs sont prêts à se positionner rapidement. Si un dossier vous vient en tête, cinq minutes au téléphone suffisent pour voir si cela colle.${SIGNE}`,
  },
  {
    cle: 'court', nom: 'Court', objet: 'Toujours preneurs',
    texte: `Bonjour {prénom},\n\nUn petit mot pour garder le contact : nous restons preneurs de murs commerciaux loués {à ville}. Un bien en vue ?${SIGNE}`,
  },
];

/** Pure : ce qui remplit les accolades pour un agent. `clients` : les lignes des recherches de sa zone. */
export function variablesRelance({ prenom = '', ville = '', recherches = [], analyste = '', telephone = '', appel = null, maintenant = new Date() } = {}) {
  const v = String(ville || '').trim();
  const n = recherches.length;
  const mois = moisDe(appel?.le, maintenant);
  const prenomAnalyste = String(analyste || '').trim().split(/\s+/)[0] || '';
  return {
    ...(v ? { ville: v } : {}),
    ...(mois ? { mois } : {}),
    ...(prenomAnalyste ? { analyste: prenomAnalyste } : {}),
    'prénom': String(prenom || '').trim(),
    'à ville': v ? `à ${v}` : 'dans votre secteur',
    recherches: n
      ? `${n === 1 ? 'un investisseur cherche' : `${n} investisseurs cherchent`} en ce moment des murs commerciaux loués ${v ? `à ${v}` : 'dans votre secteur'}`
      : 'nous cherchons toujours des murs commerciaux loués pour nos investisseurs, jusqu\'à 3 M€ et dès 5 % de rendement',
    'liste des recherches': (n ? recherches.slice(0, 3) : ['Murs commerciaux loués, budget jusqu\'à 3 M€, rendement dès 5 %']).map((l) => `- ${l}`).join('\n'),
    signature: [`${analyste || 'L\'équipe'}, Klocka`, telephone].filter(Boolean).join('\n'),
  };
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Pure : « octobre », ou « octobre 2025 » si ce n'est pas l'année en cours ; null sans date. */
export function moisDe(iso, maintenant = new Date()) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.getFullYear() === maintenant.getFullYear() ? MOIS[d.getMonth()] : `${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Pure : le dernier appel où on a eu l'agent (ni répondeur, ni sans réponse, ni numéro faux), { le, resume }, ou null. */
export function dernierAppelJoint(appels = []) {
  const joint = appels.filter((x) => x?.le && !x.essai && (!x.etat || x.etat === 'valide') && !['pas_de_reponse', 'repondeur', 'invalide'].includes(x.issue))
    .sort((a, b) => String(b.le).localeCompare(String(a.le)))[0];
  return joint ? { le: joint.le, resume: String(joint.resume || '').trim() || null } : null;
}

/** Le nom d'une accolade : ce qui précède un « : », sans majuscule ({Ville}, {détail de l'appel : ex. …}). */
const nomDeCle = (k) => String(k).split(':')[0].trim().toLowerCase();

/** Pure : les accolades qui restent dans un texte (sauf {signature}, posée à l'envoi), sans doublon. */
export function accoladesRestantes(...textes) {
  const vus = new Set();
  for (const t of textes) for (const m of String(t || '').matchAll(/\{([^{}]+)\}/g)) if (nomDeCle(m[1]) !== 'signature') vus.add(`{${m[1]}}`);
  return [...vus];
}

/** Pure : le modèle rempli. Sans prénom, « Bonjour {prénom}, » devient « Bonjour, ». */
export function remplirModele({ objet = '', texte = '' }, vars) {
  const r = (s) => String(s || '')
    .replace(/Bonjour \{prénom\}/g, vars['prénom'] ? `Bonjour ${vars['prénom']}` : 'Bonjour')
    .replace(/\{([^{}]+)\}/g, (tout, k) => (k in vars ? vars[k] : nomDeCle(k) in vars ? vars[nomDeCle(k)] : tout));
  return { objet: r(objet).replace(/\s+/g, ' ').trim(), texte: r(texte).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() };
}
