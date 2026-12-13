// Le barème des primes de l'équipe (10 déc. 2026, Jules), sans dépendance : le serveur (suivi-transactions.js,
// objectifs.js) et l'écran de l'objectif (objectif-calcul.js) le lisent au même endroit.
// Seul : 500 € ; leader 350 €, co-leader 150 €. À partir de son 6e projet : 700 €, 450 €, 250 €. Une prime se touche quand
// le projet va au bout ; un projet arrêté ne rapporte rien et ne compte pas pour le palier.
export const PRIMES = { seul: [500, 700], leader: [350, 450], coleader: [150, 250], palier: 6 };
