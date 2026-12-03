// Le modèle des tâches mécaniques (3 déc. 2026, Jules : « que l'application marche avec 10 $ par jour, en gardant toutes
// les fonctionnalités ») : trier, classer, extraire les faits d'un mail, écrire une phrase de relance, juger une photo,
// résumer une agence. Haiku 5.5 coûte dix fois moins que Haiku 4.5 et vingt fois moins que Sonnet. Sonnet reste là où le
// raisonnement est le travail : la lecture des pièces, l'analyse, les chats. MODELE_LEGER le règle.
// À part de llm.js pour que chaque module le lise sans charger le client du modèle.
export const MODELE_LEGER = (process.env.MODELE_LEGER || 'claude-haiku-5-5').trim();
