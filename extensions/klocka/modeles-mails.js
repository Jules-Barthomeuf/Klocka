// Les mails types (15 déc. 2026, Jules) : choisis dans le menu déroulant sous le mail ouvert, posés tels quels dans la case de
// réponse de Gmail, sans IA. Les {…} sont à remplir à la main. `conseil` : ce que le chat rappelle ensuite ; `verifier` :
// il propose d'aller montrer l'offre (LOI) dans Klocka, l'écran prenant le contrôle. Au vouvoiement (15 déc. 2026, Jules).
// Un mail type de plus : une entrée ici, rien d'autre.

export const MODELES_MAILS = [
  {
    cle: "notaire",
    nom: "Réponse au notaire",
    texte: `Bonjour Maître,

Je vous remercie pour votre message et pour les éléments transmis.

Concernant l'acquisition des murs de commerce situés à {ville}, l'offre est bien acceptée à {prix FAI} € FAI. Pour la ventilation entre le prix net vendeur et les honoraires d'agence, je vous confirme que la répartition du prix est la suivante : {prix net vendeur} € net vendeur et {frais d'agence} € de frais d'agence TTC.
En sus du prix net vendeur et des frais d'agence, devront être ajoutés au compromis les honoraires de mon conseil Klocka soit {honoraires Klocka} € TTC à ma charge (vous trouverez d'ailleurs le mandat de recherche en pièce-jointe).

Concernant les conditions de financement :
Montant à emprunter via un crédit bancaire : {montant emprunté} €
Apport personnel : {apport} €
Taux d'emprunt hors assurance : {taux} %

Je reste attentif à la réception du projet d'acte.

Bien cordialement.`,
    conseil: "Mettez le mandat de recherche en pièce jointe. Et vérifiez bien dans la LOI le taux du crédit et l'apport.\n\nVoulez-vous que j'aille vérifier en vous montrant ? Klocka prend alors le contrôle de votre écran.",
    verifier: true,
  },
];
