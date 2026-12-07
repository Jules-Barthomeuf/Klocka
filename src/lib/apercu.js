// Le mode « aperçu » d'une page (6 déc. 2026, Jules : « la liste à gauche, et à droite l'aperçu du dossier à la
// dernière page vue ») : la page Dossiers charge un dossier dans un cadre, avec `?apercu=1`. Dans ce cadre, ni barre de
// navigation ni chat ; regarder n'y compte pas comme une ouverture et ne change pas la dernière page vue de l'équipe.
export const EN_APERCU = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("apercu");

// Le cadre le dit à la page : index.css y cache ce qui flotte encore (avis, photo du compte, coin du haut).
// Une page regardée au survol se montre finie : ni entrée en fondu, ni glissé (index.css, et ProjetDetail pour framer-motion ; 7 déc. 2026, Jules : « trop long à afficher »).
if (EN_APERCU && typeof document !== "undefined") {
  document.documentElement.classList.add("k-apercu");
}

/** Le cadre dit à la page Dossiers qu'un dossier est montré, après `delai` millisecondes. */
export function direPret(dealId, delai = 0) {
  if (!EN_APERCU || typeof window === "undefined" || window.parent === window) return;
  setTimeout(() => window.parent.postMessage({ klocka: "apercu-pret", deal_id: dealId }, window.location.origin), delai);
}

// Le cadre se dit prêt de lui-même une seconde et demie après son chargement, quelle que soit la page où le dossier l'a
// mené (sa dernière page vue peut être son projet, sur la page Projets) ; Analyse.jsx le dit plus tôt quand le dossier
// est dessiné.
if (EN_APERCU && typeof window !== "undefined" && window.parent !== window) {
  const dealId = new URLSearchParams(window.location.search).get("deal_id");
  // Un projet (`?id=`, page Projets) se dit prêt lui-même (ProjetDetail).
  const dire = () => { if (dealId) direPret(dealId, 1500); };
  if (document.readyState === "complete") dire(); else window.addEventListener("load", dire, { once: true });
}
