// Un message à Klock qui signale un problème de la plateforme (22 déc. 2026, demande de Nora, oui de Jules : « un seul
// endroit pour parler à Klock et signaler un problème »). Des mots repérés, sans IA : Klock propose alors d'envoyer le
// message à l'équipe, et « Non, c'est une question » le laisse partir au chat comme avant. Un faux positif coûte un clic.

// Les bornes de mot tiennent compte des lettres accentuées (« planté », « cassé ») : \b ne les connaît pas.
const D = "(?<![\\p{L}])";
const F = "(?![\\p{L}])";
const MOTIFS = [
  `${D}(bugs?|beugs?|bugu?ée?s?|buggu?ée?s?|bugge|bugue|beugue|crash)`,
  `${D}(plante|plantée?)${F}`,
  `${D}(marchent|marche|fonctionnent|fonctionne|s'affichent|s'affiche|chargent|charge|s'ouvrent|s'ouvre|répond|s'enregistre|enregistre|se lance)\\s+(pas|plus)${F}`,
  `${D}page (blanche|vide)${F}`,
  `${D}rien ne (se passe|s'affiche|marche|charge)${F}`,
  `${D}(message d'erreur|une erreur|erreur (500|502|404))${F}`,
  `${D}cassée?${F}`,
].map((m) => new RegExp(m, "iu"));

/** Pure : le texte ressemble-t-il au signalement d'un problème de la plateforme ? */
export function ressembleAUnProbleme(texte) {
  const t = String(texte || "").trim();
  if (t.length < 4) return false;
  return MOTIFS.some((m) => m.test(t));
}
