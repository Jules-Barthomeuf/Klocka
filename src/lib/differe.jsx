import React, { Suspense, lazy } from "react";

// Un gros composant qui ne sert qu'une fois quelque chose d'ouvert (29 déc. 2026, Jules : « réduis les temps de chargement
// au maximum ») : l'éditeur d'un dossier ou d'un projet arrivait avec la liste, qui l'attendait pour s'afficher.
// `urgent` : l'adresse l'ouvre directement, il part donc avec la page. Sinon la page l'appelle d'avance par `precharger`,
// une fois au calme (auCalme, src/lib/precharger.js) : au clic, il est déjà là.

export function differe(importer, { urgent = false } = {}) {
  const Composant = lazy(importer);
  const precharger = () => { importer().catch(() => {}); };
  if (urgent) precharger();
  function Differe(props) {
    return <Suspense fallback={null}><Composant {...props} /></Suspense>;
  }
  Differe.precharger = precharger;
  return Differe;
}

/** L'adresse porte-t-elle l'un de ces paramètres ? */
export const adressePorte = (...noms) => {
  if (typeof window === "undefined") return false;
  const p = new URLSearchParams(window.location.search);
  return noms.some((n) => p.has(n));
};
