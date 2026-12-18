// Une présentation inventée pour la planche des moments forts (18 déc. 2026, Jules) : un client et un projet qui n'existent
// pas, pour juger du dessin. Les vrais moments forts viendront de la lecture des transcriptions (à décider).

export const CLIENT = "Thomas Lefèvre";
export const EQUIPIER = "Paul Zulueta";
export const PROJET = "Local loué à une dark kitchen · Lyon 7e";
export const LE = "2026-11-12T10:00:00.000Z";

const T = (m, s) => m * 60 + s;
const R = [
  [T(0, 4), "p", "Bonjour Thomas, merci d'être là. Aujourd'hui je vous présente le local de la rue de Marseille, dans le 7e."],
  [T(0, 12), "c", "Bonjour Paul. Oui, j'ai regardé la fiche hier soir, rapidement."],
  [T(0, 21), "p", "Parfait. C'est un local de 140 m² en rez-de-chaussée, loué à une dark kitchen depuis deux ans."],
  [T(0, 33), "c", "Une dark kitchen, c'est de la livraison seulement, c'est ça ?"],
  [T(0, 39), "p", "Exactement, pas de clients sur place. Ils cuisinent pour Deliveroo et Uber Eats."],
  [T(0, 52), "c", "D'accord. Et le quartier, c'est plutôt quoi ? Commercial ?"],
  [T(1, 1), "p", "C'est mixte, avec beaucoup de résidentiel autour, des immeubles d'habitation au-dessus."],
  [T(1, 14), "c", "Alors ça, honnêtement, ça me fait un peu peur. Une dark kitchen dans un quartier résidentiel, avec les livreurs en scooter toute la soirée, les odeurs… Je me demande si les voisins ne vont pas se plaindre, ou si la copropriété ne va pas bloquer."],
  [T(1, 41), "p", "C'est une vraie question. Le bail autorise la restauration, et la copropriété a validé l'extraction en 2024. Je vous enverrai le PV."],
  [T(1, 58), "c", "Oui, envoyez-le moi, c'est important pour moi."],
  [T(2, 10), "p", "Côté chiffres, le loyer est de 2 650 € par mois hors charges, soit 31 800 € par an."],
  [T(2, 22), "p", "Le prix demandé est de 420 000 €, frais compris on est autour de 445 000 €."],
  [T(2, 35), "c", "Donc on est à combien de rendement ?"],
  [T(2, 40), "p", "Autour de 7,2 % brut sur le prix de revient."],
  [T(2, 47), "c", "Ah, 7,2, c'est intéressant. C'est mieux que ce que j'ai vu jusqu'ici à Lyon, franchement."],
  [T(3, 2), "p", "Oui, c'est au-dessus du marché, justement à cause du locataire."],
  [T(3, 15), "c", "Et le bail, il reste combien de temps ?"],
  [T(3, 20), "p", "Bail 3-6-9 signé en 2024, donc la prochaine sortie possible pour le locataire est en 2027."],
  [T(3, 34), "c", "2027, c'est court. S'il part dans un an, je me retrouve avec un local vide. Ça, il faut que je le prenne en compte."],
  [T(3, 52), "p", "C'est juste. Le locataire a investi 80 000 € dans la cuisine, il a peu de raisons de partir, mais ce n'est pas garanti."],
  [T(4, 10), "c", "Il a combien de restaurants, ce groupe ?"],
  [T(4, 16), "p", "Six cuisines en France, chiffre d'affaires en hausse sur les deux derniers bilans. Je vous mets les bilans dans la Data Room."],
  [T(4, 31), "c", "D'accord. Et pour le financement, vous pensez qu'une banque suit sur ce type d'actif ?"],
  [T(4, 40), "p", "Oui, avec votre apport de 90 000 €, on a deux banques qui financent déjà ce type de local. Je peux vous mettre en relation."],
  [T(4, 58), "c", "Mon budget, c'est 450 000 maximum, tout compris. Je ne veux pas aller au-dessus."],
  [T(5, 9), "p", "On est dedans. Et on peut négocier : le vendeur est pressé, il a déjà baissé une fois."],
  [T(5, 20), "c", "Ah, ça c'est bon à savoir. Vous pensez qu'on peut descendre à combien ?"],
  [T(5, 27), "p", "Je pense qu'une offre à 395 000 € est défendable, vu la durée du bail."],
  [T(5, 40), "c", "Ok. Je veux bien aller voir le local avant de faire une offre. Et voir le quartier le soir, justement."],
  [T(5, 52), "p", "Très bonne idée. Je vous propose jeudi prochain à 19 h, pour voir l'activité des livreurs."],
  [T(6, 3), "c", "Jeudi 19 h, c'est parfait. Je viendrai avec ma femme."],
  [T(6, 11), "p", "Parfait. Je vous envoie le PV de copropriété, les bilans et le bail d'ici demain."],
  [T(6, 20), "c", "Merci Paul, à jeudi."],
];
export const REPLIQUES = R.map(([s, q, texte], n) => ({ n, s, qui: q === "c" ? "client" : "equipe", nom: q === "c" ? CLIENT : EQUIPIER, texte }));

export const RESUME = "Thomas trouve le rendement (7,2 %) meilleur que ce qu'il a vu à Lyon, mais l'activité de dark kitchen dans un quartier résidentiel l'inquiète, comme la durée courte du bail (sortie possible en 2027). Budget ferme : 450 000 € tout compris. Il veut visiter un soir avant toute offre ; Paul vise une offre à 395 000 €.";

// Les moments forts : `de` et `a` sont les numéros des répliques encadrées.
export { SORTES } from "@/lib/moments-forts";

export const MOMENTS = [
  { sorte: "crainte", de: 7, a: 7, titre: "Il a peur de l'activité dark kitchen en quartier résidentiel",
    lecture: "Thomas craint les nuisances (livreurs en scooter le soir, odeurs) et qu'elles fassent réagir les voisins ou la copropriété. Ce n'est pas l'actif qui le gêne, c'est le risque de conflit.",
    reponse: "Lui envoyer le PV de copropriété de 2024 (extraction validée) et lui faire voir le quartier un soir.", citation: "Une dark kitchen dans un quartier résidentiel… ça me fait un peu peur." },
  { sorte: "interet", de: 14, a: 14, titre: "Le rendement de 7,2 % le séduit",
    lecture: "C'est le meilleur rendement qu'il ait vu à Lyon. C'est l'argument qui le retient sur ce projet malgré ses craintes.",
    reponse: "Rappeler ce chiffre face à ses objections, avec la comparaison des autres biens qu'il a vus.", citation: "7,2, c'est intéressant. C'est mieux que ce que j'ai vu jusqu'ici à Lyon." },
  { sorte: "objection", de: 18, a: 18, titre: "Le bail peut s'arrêter en 2027",
    lecture: "La prochaine sortie possible du locataire est proche : il a peur d'un local vide dans un an. Il le prendra en compte dans son prix.",
    reponse: "Mettre en avant les 80 000 € investis par le locataire et ses bilans en hausse ; s'en servir pour négocier.", citation: "2027, c'est court. S'il part dans un an, je me retrouve avec un local vide." },
  { sorte: "question", de: 22, a: 23, titre: "Une banque suivra-t-elle ce type d'actif ?",
    lecture: "Il doute que le financement passe sur une dark kitchen. Paul l'a rassuré : deux banques financent déjà ce type de local.",
    reponse: "Le mettre en relation avec la banque cette semaine.", citation: "Vous pensez qu'une banque suit sur ce type d'actif ?" },
  { sorte: "chiffre", de: 24, a: 24, titre: "Budget ferme : 450 000 € tout compris",
    lecture: "Une limite nette, dite sans hésiter. Le projet (445 000 € frais compris) est juste dessous : aucune marge pour des travaux.",
    reponse: "Rester sous ce plafond ; viser l'offre à 395 000 € pour lui laisser de l'air.", citation: "Mon budget, c'est 450 000 maximum, tout compris." },
  { sorte: "etape", de: 28, a: 30, titre: "Visite jeudi à 19 h, avec sa femme",
    lecture: "Il veut voir le local et le quartier le soir avant toute offre. Sa femme vient : elle compte dans la décision.",
    reponse: "Préparer la visite (heure de pointe des livreurs) ; envoyer PV, bilans et bail d'ici demain.", citation: "Je veux bien aller voir le local avant de faire une offre." },
];
