// Les exercices écrits de Se former (5 déc. 2026, Jules : « je veux qu'on invente des actifs pour le Deux actifs, pas ceux
// de Klocka »). Tout est inventé : aucun dossier, aucune adresse, aucun locataire réel. Chaque réponse dit son pourquoi et la
// leçon qu'elle illustre ; les chiffres d'une paire se tiennent (le rendement se calcule ici, sur le prix et le loyer).
// À relire par Jules : un choix ou une phrase qui ne lui va pas se corrige ici, et nulle part ailleurs.

// --- Deux actifs -----------------------------------------------------------------------------------------------------

export const PAIRES = [
  {
    id: 'rendement-risque',
    theme: 'Le rendement qui cache un risque',
    a: { titre: 'Prêt-à-porter indépendant', lieu: 'Rue secondaire, ville de 60 000 habitants', prix: 210000, loyer: 18900,
      faits: [['Locataire', 'Boutique ouverte il y a 2 ans'], ['Bail', 'Se termine dans 14 mois'], ['La rue', 'Un local vide sur quatre'], ['Surface', '70 m²']] },
    b: { titre: 'Pharmacie', lieu: 'Rue principale, même ville', prix: 420000, loyer: 25200,
      faits: [['Locataire', 'Pharmacie en place depuis 22 ans'], ['Bail', 'Renouvelé l\'an dernier pour 9 ans'], ['La rue', 'Aucun local vide'], ['Surface', '110 m²']] },
    choix: 'b',
    pourquoi: [
      'Les 9 % de A rémunèrent un vrai risque : un locataire jeune, un bail qui finit dans un an et une rue qui se vide.',
      'Si le locataire de A part, le local peut rester vide des mois : chaque mois sans loyer efface une partie de l\'écart de rendement.',
      'B rapporte moins, mais son loyer est sûr pour neuf ans, dans une rue qui attire.',
    ],
    lecon: 'Un rendement élevé n\'est pas un cadeau : c\'est le prix du risque. Demandez-vous toujours ce qui se passe si le locataire part.',
  },
  {
    id: 'loyer-trop-haut',
    theme: 'Le loyer trop haut',
    a: { titre: 'Restauration rapide, enseigne nationale', lieu: 'Centre-ville, ville de 120 000 habitants', prix: 600000, loyer: 42000,
      faits: [['Locataire', 'Enseigne nationale'], ['Le loyer', '60 % au-dessus des loyers de la rue'], ['Bail', 'Se termine dans 2 ans'], ['Surface', '90 m²']] },
    b: { titre: 'Opticien indépendant', lieu: 'Même rue', prix: 450000, loyer: 27000,
      faits: [['Locataire', 'En place depuis 15 ans, bilans bénéficiaires'], ['Le loyer', 'Au niveau des loyers de la rue'], ['Bail', '6 ans restants'], ['Surface', '85 m²']] },
    choix: 'b',
    pourquoi: [
      'Le loyer de A est 60 % au-dessus du marché : à la fin du bail, dans deux ans, l\'enseigne renégociera à la baisse ou partira.',
      'Ramené au loyer du marché (environ 26 000 € par an), A ne rapporte plus que 4,4 % au prix demandé.',
      'B est loué au prix du marché : son loyer tiendra, même avec un autre locataire.',
    ],
    lecon: 'Un grand nom ne suffit pas : vérifiez que le loyer est au niveau du marché. Un loyer trop haut gonfle le prix et ne dure pas.',
  },
  {
    id: 'brut-net',
    theme: 'Brut ou net',
    a: { titre: 'Boulangerie', lieu: 'Quartier résidentiel, grande ville', prix: 300000, loyer: 21000,
      faits: [['Taxe foncière', '2 500 € par an, payée par le propriétaire'], ['Gros travaux', 'Toiture à refaire, à la charge du propriétaire'], ['Locataire', 'Boulanger en place depuis 8 ans'], ['Bail', '5 ans restants']] },
    b: { titre: 'Boucherie', lieu: 'Même quartier', prix: 320000, loyer: 20800,
      faits: [['Taxe foncière', 'Remboursée par le locataire'], ['Gros travaux', 'Immeuble ravalé il y a 3 ans'], ['Locataire', 'Boucher en place depuis 10 ans'], ['Bail', '6 ans restants']] },
    choix: 'b',
    pourquoi: [
      'A affiche 7 % brut, mais le propriétaire paie la taxe foncière : 2 500 € par an.',
      'Sans même compter la toiture, A tombe à 6,2 % net ; avec les travaux, plus bas encore.',
      'B rapporte 6,5 % et les garde : la taxe foncière est remboursée et l\'immeuble est en bon état.',
    ],
    lecon: 'Comparez toujours le rendement net : ce qui reste après la taxe foncière, les charges et les travaux qui restent au propriétaire.',
  },
  {
    id: 'destination',
    theme: 'Ce que dit le bail',
    a: { titre: 'Cigarette électronique', lieu: 'Rue commerçante, ville moyenne', prix: 280000, loyer: 19600,
      faits: [['Destination du bail', 'Vente de cigarettes électroniques uniquement'], ['Locataire', 'Ouvert il y a 3 ans'], ['Local', '55 m², vitrine de 5 m'], ['Bail', '6 ans restants']] },
    b: { titre: 'Caviste', lieu: 'Même rue', prix: 280000, loyer: 19600,
      faits: [['Destination du bail', 'Tous commerces, sauf activités bruyantes'], ['Locataire', 'Ouvert il y a 4 ans'], ['Local', '55 m², vitrine de 5 m'], ['Bail', '6 ans restants']] },
    choix: 'b',
    pourquoi: [
      'Même prix, même loyer, même rue : la différence est dans le bail.',
      'Le bail de B autorise presque tous les commerces : si le caviste vend son fonds, les repreneurs ne manquent pas.',
      'Celui de A n\'autorise qu\'une activité : le fonds se revend plus difficilement, et le locataire est plus fragile si son marché se retourne.',
    ],
    lecon: 'Une destination large rend le local plus facile à relouer et le fonds plus facile à vendre : c\'est de la valeur pour le propriétaire.',
  },
  {
    id: 'locataire',
    theme: 'Le locataire',
    a: { titre: 'Restaurant', lieu: 'Centre-ville, ville de 90 000 habitants', prix: 380000, loyer: 26600,
      faits: [['Locataire', 'Société créée il y a 6 mois, premier restaurant'], ['Garanties', 'Aucune caution, dépôt d\'un mois'], ['Bail', 'Neuf, 9 ans'], ['Surface', '120 m²']] },
    b: { titre: 'Restaurant', lieu: 'Même rue', prix: 380000, loyer: 26600,
      faits: [['Locataire', 'Société de 12 ans, trois restaurants, bilans bénéficiaires'], ['Garanties', 'Caution bancaire de six mois de loyer'], ['Bail', '7 ans restants'], ['Surface', '120 m²']] },
    choix: 'b',
    pourquoi: [
      'Les deux rapportent 7 % : à rendement égal, on prend le loyer le plus sûr.',
      'Un premier restaurant sans historique est le cas le plus risqué : beaucoup ferment dans leurs premières années.',
      'B a fait ses preuves, et la caution bancaire couvre six mois de loyer si quelque chose tourne mal.',
    ],
    lecon: 'Lisez le locataire comme un banquier : son ancienneté, ses bilans et ses garanties disent si le loyer sera payé.',
  },
  {
    id: 'rue-qui-se-vide',
    theme: 'La rue qui se vide',
    a: { titre: 'Agence immobilière', lieu: 'Rue commerçante, ville moyenne', prix: 230000, loyer: 19550,
      faits: [['La rue', 'Un local vide sur quatre'], ['Tendance', 'Deux enseignes parties l\'an dernier'], ['Locataire', 'En place depuis 6 ans'], ['Bail', '4 ans restants']] },
    b: { titre: 'Agence bancaire', lieu: 'Rue commerçante, même ville', prix: 330000, loyer: 21450,
      faits: [['La rue', 'Aucun local vide'], ['Tendance', 'Trois enseignes nationales arrivées en deux ans'], ['Locataire', 'En place depuis 20 ans'], ['Bail', '5 ans restants']] },
    choix: 'b',
    pourquoi: [
      'A rapporte plus parce que sa rue décline : un local sur quatre est vide et les enseignes partent.',
      'Si l\'agence part, il faudra relouer face aux autres locaux vides, et souvent à un loyer plus bas.',
      'La rue de B attire les enseignes : son loyer et la valeur des murs ont de quoi tenir.',
    ],
    lecon: 'Les locaux vides autour sont le premier signal d\'une rue qui perd ses clients. Regardez la rue avant le rendement.',
  },
  {
    id: 'emplacement',
    theme: 'Petit au centre, ou grand en périphérie',
    a: { titre: 'Boutique de centre-ville', lieu: 'La meilleure rue d\'une grande ville', prix: 500000, loyer: 27500,
      faits: [['Surface', '45 m², vitrine de 6 m'], ['Locataire', 'Enseigne de cosmétiques, 7 ans restants'], ['La demande', 'Plusieurs enseignes cherchent dans cette rue'], ['Revente', 'Murs très recherchés']] },
    b: { titre: 'Moyenne surface en zone commerciale', lieu: 'Périphérie, même ville', prix: 500000, loyer: 40000,
      faits: [['Surface', '600 m², parking'], ['Locataire', 'Bricolage indépendant, 3 ans restants'], ['La demande', 'Plusieurs cellules vides dans la zone'], ['Revente', 'Peu d\'acheteurs pour ce format']] },
    choix: 'a',
    pourquoi: [
      'B rapporte plus, mais un grand local en périphérie trouve peu de candidats : plusieurs cellules sont déjà vides.',
      'A est petit et sur la meilleure rue : si le locataire part, d\'autres enseignes attendent, et les murs se revendent vite.',
      'Pour un premier investissement, un actif facile à relouer et à revendre protège mieux le capital.',
    ],
    lecon: 'L\'emplacement fait la valeur de revente. Un local qui se reloue en quelques semaines vaut plus qu\'un rendement élevé difficile à tenir.',
  },
  {
    id: 'copropriete',
    theme: 'Les travaux de la copropriété',
    a: { titre: 'Fleuriste', lieu: 'Centre-ville, ville moyenne', prix: 250000, loyer: 16250,
      faits: [['Copropriété', 'Ravalement voté, appels de fonds l\'an prochain : 30 000 € pour ce lot'], ['Locataire', 'En place depuis 9 ans'], ['Bail', '6 ans restants'], ['Surface', '50 m²']] },
    b: { titre: 'Cordonnerie', lieu: 'Même quartier', prix: 260000, loyer: 16380,
      faits: [['Copropriété', 'Immeuble entretenu, pas de travaux votés'], ['Locataire', 'En place depuis 11 ans'], ['Bail', '5 ans restants'], ['Surface', '50 m²']] },
    choix: 'b',
    pourquoi: [
      'Les appels de fonds du ravalement tomberont après l\'achat : c\'est le nouveau propriétaire de A qui paiera 30 000 €.',
      'Avec cette dépense, A coûte en réalité 280 000 € : il ne rapporte plus que 5,8 %.',
      'B rapporte un peu moins sur le papier, sans mauvaise surprise.',
    ],
    lecon: 'Avant d\'acheter un lot en copropriété, lisez les procès-verbaux des dernières assemblées : les travaux votés changent le vrai prix.',
  },
];

// --- Le bail piégé ---------------------------------------------------------------------------------------------------

// Les clauses courantes, chacune avec ce qu'elle apprend.
const C = {
  duree: { texte: 'Le bail est consenti pour neuf années entières et consécutives.', note: 'La durée classique d\'un bail commercial.' },
  triennale: { texte: 'Le preneur pourra donner congé à l\'expiration de chaque période triennale, six mois à l\'avance.', note: 'Le congé tous les trois ans : la règle normale.' },
  ilc: { texte: 'Le loyer sera révisé chaque année selon l\'indice des loyers commerciaux (ILC).', note: 'L\'indexation annuelle protège le loyer de l\'inflation.' },
  foncier: { texte: 'Le preneur remboursera au bailleur la taxe foncière des locaux loués.', note: 'Le cas le plus courant : le locataire rembourse la taxe foncière.' },
  depot: { texte: 'Le preneur versera un dépôt de garantie égal à trois mois de loyer hors taxes.', note: 'Trois mois : le montant habituel.' },
  art606: { texte: 'Les grosses réparations de l\'article 606 du Code civil restent à la charge du bailleur.', note: 'Imposé par la loi depuis 2014 : elles ne peuvent pas être mises à la charge du locataire.' },
  cession: { texte: 'En cas de cession du fonds, le cédant restera garant du paiement des loyers pendant trois ans.', note: 'La loi limite cette garantie à trois ans.' },
  destination: { texte: 'Les locaux sont destinés à toute activité de commerce de détail, à l\'exclusion des activités bruyantes.', note: 'Une destination large : le local reste facile à relouer.' },
  entretien: { texte: 'Le preneur entretiendra les locaux et effectuera les réparations locatives.', note: 'L\'entretien courant revient au locataire.' },
};

export const BAUX = [
  {
    id: 'foncier', titre: 'Bail d\'une boulangerie',
    piege: { texte: 'La taxe foncière reste à la charge du bailleur.',
      explication: 'Le propriétaire paie lui-même la taxe foncière, souvent un à deux mois de loyer par an : le rendement réel baisse d\'autant.' },
    courantes: [C.duree, C.ilc, C.depot],
    lecon: 'Vérifiez qui paie la taxe foncière : dans un local commercial, elle se refacture le plus souvent au locataire.',
  },
  {
    id: 'sans-indexation', titre: 'Bail d\'une boutique de vêtements',
    piege: { texte: 'Le loyer est fixé pour toute la durée du bail et ne fera l\'objet d\'aucune indexation.',
      explication: 'Sans indexation, le loyer reste figé neuf ans pendant que les prix montent : avec 3 % d\'inflation par an, il perd près d\'un quart de sa valeur réelle.' },
    courantes: [C.duree, C.foncier, C.triennale],
    lecon: 'Un bail doit prévoir la révision annuelle du loyer, en général sur l\'ILC.',
  },
  {
    id: 'sortie-libre', titre: 'Bail d\'un salon de coiffure',
    piege: { texte: 'Le preneur pourra quitter les lieux à tout moment, sous réserve d\'un préavis de trois mois.',
      explication: 'Le locataire peut partir quand il veut avec trois mois de préavis : le loyer n\'est garanti que trois mois, au lieu de trois ans dans un bail classique.' },
    courantes: [C.ilc, C.foncier, C.depot],
    lecon: 'Dans un bail commercial classique, le locataire ne part qu\'à la fin de chaque période de trois ans. Une sortie libre retire la sécurité qui fait la valeur des murs.',
  },
  {
    id: 'hausse-seulement', titre: 'Bail d\'une agence de voyages',
    piege: { texte: 'Le loyer sera indexé chaque année sur l\'ILC, à la seule condition que l\'indice soit en hausse ; il ne pourra jamais baisser.',
      explication: 'Une indexation qui ne joue qu\'à la hausse est réputée non écrite par les tribunaux : le locataire peut faire tomber toute la clause, et le loyer n\'est plus indexé du tout.' },
    courantes: [C.duree, C.art606, C.foncier],
    lecon: 'Une clause trop favorable au propriétaire peut se retourner contre lui : une indexation doit jouer dans les deux sens.',
  },
  {
    id: 'mise-aux-normes', titre: 'Bail d\'un restaurant',
    piege: { texte: 'Le bailleur prendra à sa charge tous les travaux de mise aux normes liés à l\'activité du preneur.',
      explication: 'Les normes d\'un restaurant (extraction des fumées, accessibilité, sécurité incendie) peuvent coûter des dizaines de milliers d\'euros : ici, c\'est le propriétaire qui paie.' },
    courantes: [C.triennale, C.cession, C.entretien],
    lecon: 'Les travaux liés à l\'activité du locataire doivent rester à sa charge ; le propriétaire garde les grosses réparations de l\'immeuble.',
  },
  {
    id: 'sans-depot', titre: 'Bail d\'un caviste',
    piege: { texte: 'Le preneur ne versera aucun dépôt de garantie.',
      explication: 'Sans dépôt de garantie, rien ne couvre un loyer impayé ou des dégâts au départ du locataire.' },
    courantes: [C.destination, C.ilc, C.art606],
    lecon: 'Le dépôt de garantie, souvent trois mois de loyer, est la première protection du propriétaire.',
  },
];
