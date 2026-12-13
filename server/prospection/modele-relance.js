// Le modèle de mail de « Garder le contact » (13 déc. 2026, Jules : « le premier jour, ils vont avoir plusieurs modèles, ils
// vont pouvoir choisir et définir leur mail de relance type ; ça propose directement 4 trucs ; on modifie ce qu'on veut,
// l'objet, etc., et on fait Enregistrer comme modèle ; après, on a juste celui-ci, proposé à chaque fois »).
// Pur, sans base : lu aussi par l'écran pour remplir le modèle pendant qu'on l'écrit.
//
// Les mots entre accolades se remplissent pour chaque agent : {prénom}, {à ville}, {recherches} (une phrase),
// {liste des recherches} (une ligne par recherche) et {signature}.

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
export function variablesRelance({ prenom = '', ville = '', recherches = [], analyste = '', telephone = '' } = {}) {
  const v = String(ville || '').trim();
  const n = recherches.length;
  return {
    'prénom': String(prenom || '').trim(),
    'à ville': v ? `à ${v}` : 'dans votre secteur',
    recherches: n
      ? `${n === 1 ? 'un investisseur cherche' : `${n} investisseurs cherchent`} en ce moment des murs commerciaux loués ${v ? `à ${v}` : 'dans votre secteur'}`
      : 'nous cherchons toujours des murs commerciaux loués pour nos investisseurs, jusqu\'à 3 M€ et dès 5 % de rendement',
    'liste des recherches': (n ? recherches.slice(0, 3) : ['Murs commerciaux loués, budget jusqu\'à 3 M€, rendement dès 5 %']).map((l) => `- ${l}`).join('\n'),
    signature: [`${analyste || 'L\'équipe'}, Klocka`, telephone].filter(Boolean).join('\n'),
  };
}

/** Pure : le modèle rempli. Sans prénom, « Bonjour {prénom}, » devient « Bonjour, ». */
export function remplirModele({ objet = '', texte = '' }, vars) {
  const r = (s) => String(s || '')
    .replace(/Bonjour \{prénom\}/g, vars['prénom'] ? `Bonjour ${vars['prénom']}` : 'Bonjour')
    .replace(/\{([^{}]+)\}/g, (tout, k) => (k in vars ? vars[k] : tout));
  return { objet: r(objet).replace(/\s+/g, ' ').trim(), texte: r(texte).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() };
}
