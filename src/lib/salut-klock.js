// Ce que Klock dit en accueillant quelqu'un sur la page Assistant (22 déc. 2026, Jules : « sur la page Assistant, il faut
// qu'on voie Klock qui nous salue »). Sans IA : le prénom, le moment de la journée et le jour. La phrase change d'un jour à
// l'autre (tirée par la date, pas au hasard), pour qu'on ait envie de revenir voir ce qu'il raconte, sans qu'elle saute à
// chaque rechargement.

const MOMENTS = {
  tot: ["Déjà là ? On attaque quoi ?", "Le café est prêt de mon côté. On commence par quoi ?", "Tôt ce matin ! Dis-moi par quoi on commence."],
  matin: ["Qu'est-ce qu'on fait avancer ce matin ?", "Une note, un dossier, un mail : je prends.", "Dis-moi ce qui t'attend, je m'occupe du reste."],
  midi: ["Je garde la boutique pendant ta pause, si tu veux.", "Une question avant d'aller manger ?", "On boucle un truc avant la pause ?"],
  aprem: ["On continue ? Je suis chaud.", "Qu'est-ce que je peux te préparer ?", "Une relance, une analyse, un mail : vas-y."],
  soir: ["Encore là ? Je t'aide à finir.", "On termine quoi avant de partir ?", "Dernier effort, je suis avec toi."],
  nuit: ["Il est tard… on fait vite et on va dormir ?", "Toi aussi tu ne dors pas ? Dis-moi.", "Je suis réveillé, moi. Vas-y."],
};
const LUNDI = ["Nouvelle semaine. On commence par quoi ?", "Bon lundi ! Qu'est-ce qui t'attend cette semaine ?"];
const VENDREDI = ["Dernière ligne droite de la semaine. On boucle quoi ?", "Vendredi ! On finit en beauté ?"];

/** Pure : le moment de la journée d'une heure (0 à 23). */
export function momentDe(heure) {
  if (heure < 5) return "nuit";
  if (heure < 8) return "tot";
  if (heure < 12) return "matin";
  if (heure < 14) return "midi";
  if (heure < 18) return "aprem";
  if (heure < 22) return "soir";
  return "nuit";
}

/** Pure : { bonjour, phrase, moment } pour ce prénom à cette date. */
export function salutKlock(prenom, maintenant = new Date()) {
  const moment = momentDe(maintenant.getHours());
  const jour = maintenant.getDay();
  const liste = jour === 1 && moment !== "nuit" && moment !== "soir" ? LUNDI
    : jour === 5 && (moment === "aprem" || moment === "soir") ? VENDREDI
    : MOMENTS[moment];
  const graine = Math.floor((maintenant.getTime() - maintenant.getTimezoneOffset() * 60000) / 86400000);
  const mot = moment === "nuit" ? "Coucou" : moment === "soir" ? "Bonsoir" : "Salut";
  return { bonjour: `${mot}${prenom ? ` ${prenom}` : ""} !`, phrase: liste[graine % liste.length], moment };
}
