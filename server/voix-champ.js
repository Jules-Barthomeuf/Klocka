// Modifier un champ à la voix, compris par Haiku (16 déc. 2026, Jules : « j'ai dit modifie le loyer à 50 000 € et ça
// modifie l'indexation à 50 000 % ; comment le rendre intelligent ? », puis « oui, avec Haiku »). L'écran envoie la phrase
// dictée et les champs affichés (libellé, valeur, unité) ; le modèle choisit le champ et la valeur, rien d'autre. Le code
// vérifie ensuite : un champ qui existe, pas verrouillé, une valeur qui a un sens dans son unité. Un appel court, effort
// bas, compté sous « voix champ » (llm-couts.js).

const SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: "l'id du champ visé, parmi la liste : toujours un, le plus probable" },
    valeur: { type: ['number', 'string', 'null'], description: "la valeur dite, dans l'unité du champ : un nombre seul (50000, 4.5) ; du texte pour un champ texte ; null si aucune valeur n'est dite" },
  },
  required: ['id', 'valeur'],
};

/** Pure : la consigne. `champs` : [{ id, libelle, valeur, unite, verrouille }]. */
export function consigneVoixChamp(phrase, champs = []) {
  const lignes = champs.slice(0, 80).map((c) => `- ${c.id} | ${String(c.libelle || '').slice(0, 60)} | valeur actuelle : ${String(c.valeur ?? '').slice(0, 40) || 'vide'}${c.unite ? ` | unité : ${c.unite}` : ''}${c.verrouille ? ' | verrouillé' : ''}`);
  return [
    "Une personne de l'équipe Klocka (immobilier commercial) parle à l'application pour modifier un champ affiché à l'écran.",
    'La phrase vient d\'une dictée et peut être mal transcrite : « mais » ou « mé » pour « mets », « la porte » pour « l\'apport », des nombres en chiffres ou en lettres.',
    '',
    `Phrase dictée : « ${String(phrase || '').slice(0, 300)} »`,
    '',
    'Champs affichés (id | libellé | valeur actuelle | unité) :',
    ...lignes,
    '',
    'Choisis le champ que la personne veut modifier et la valeur à y écrire.',
    "- Le loyer est un montant en euros par an : « le loyer » vise le champ du loyer lui-même, jamais l'indexation, la vacance ou un pourcentage du loyer.",
    "- La valeur est dans l'unité du champ : 50 000 € → 50000 ; 4,5 % → 4.5 ; 20 ans → 20 ; « 50 k » → 50000.",
    '- Ne pose jamais de question : choisis toujours le champ le plus probable, même en cas de doute (16 déc. 2026, Jules : « pas grave s\'il se trompe, je veux qu\'il le fasse »).',
    'Réponds en JSON : { "id", "valeur" }.',
  ].join('\n');
}

const nombre = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = String(v ?? '').replace(/[\s  €%]/g, '').replace(',', '.');
  return t && Number.isFinite(Number(t)) ? Number(t) : null;
};

/**
 * Pure : la réponse du modèle vérifiée. Rend { id, valeur, libelle } à écrire, ou { dire } (question, verrouillé,
 * valeur sans sens). Un pourcentage au-delà de 100, une durée au-delà de 99 ans, un montant négatif : refusés.
 */
export function verifierVoixChamp(brut, champs = []) {
  if (!brut || typeof brut !== 'object') return { dire: "Je n'ai pas compris quel champ modifier." };
  const c = champs.find((x) => x.id === brut.id);
  if (!c) return { dire: String(brut.question || "Je ne vois pas quel champ modifier. Dites son nom tel qu'il est écrit à l'écran.").slice(0, 200) };
  if (c.verrouille) return { dire: `« ${c.libelle} » est verrouillé sur cet écran : il vient du projet, modifiez-le dans le projet.` };
  // Pas de valeur dite (« modifie le loyer ») : le champ s'ouvre, l'écran attend le nombre.
  if (brut.valeur === null || brut.valeur === undefined || brut.valeur === '') return { id: c.id, valeur: null, libelle: c.libelle };
  const unite = String(c.unite || '').toLowerCase();
  const n = nombre(brut.valeur);
  if (unite) {
    if (n === null) return { id: c.id, valeur: null, libelle: c.libelle };
    if (unite.includes('%') && (n > 100 || n < -100)) return { dire: `${n} % pour « ${c.libelle} », ce n'est pas possible. Quel champ vouliez-vous modifier ?` };
    if (/\ban/.test(unite) && (n < 0 || n > 99)) return { dire: `${n} ans pour « ${c.libelle} », ce n'est pas possible.` };
    if (unite.includes('€') && n < 0) return { dire: `Un montant négatif pour « ${c.libelle} », ce n'est pas possible.` };
    return { id: c.id, valeur: n, libelle: c.libelle };
  }
  const v = n ?? String(brut.valeur ?? '').trim();
  if (v === '') return { dire: `Quelle valeur pour « ${c.libelle} » ?` };
  return { id: c.id, valeur: v, libelle: c.libelle };
}

/** L'appel : la phrase et les champs, une réponse vérifiée. */
export async function comprendreVoixChamp({ phrase, champs }) {
  const { invokeLLM, MODELE_RECHERCHE_LEGERE } = await import('./llm.js');
  const liste = (Array.isArray(champs) ? champs : []).filter((c) => c && c.id).slice(0, 80);
  if (!liste.length) return { dire: 'Je ne vois aucun champ à modifier sur cet écran.' };
  const brut = await invokeLLM({ prompt: consigneVoixChamp(phrase, liste), response_json_schema: SCHEMA, modele: MODELE_RECHERCHE_LEGERE, effort: 'low', max_tokens: 300 });
  return verifierVoixChamp(brut, liste);
}
