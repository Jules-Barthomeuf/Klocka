import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { CLE_LOCALE, appliquerPrefs, lirePrefs } from '@/lib/personnalisation'
import { precharger } from '@/lib/precharger'
import { pageDeChemin } from '@/lib/adresses'
import '@/index.css'

// Les préférences avant le premier rendu : pas de clignotement pour qui a
// choisi le clair, un autre accent ou une autre police.
appliquerPrefs(lirePrefs());
// Un réglage changé dans un autre onglet ou dans la page qui contient celle-ci (l'aperçu de la page Dossiers, 6 déc.
// 2026) : la couleur, le halo et le thème suivent tout de suite.
window.addEventListener('storage', (e) => { if (e.key === CLE_LOCALE) appliquerPrefs(lirePrefs()); });

ReactDOM.createRoot(document.getElementById('root')).render(
  // <React.StrictMode>
  <App />
  // </React.StrictMode>,
)

// La page demandée part tout de suite (29 déc. 2026, Jules : « réduis les temps de chargement au maximum ») : son fragment
// attendait que la session soit vérifiée. À la racine, c'est la page d'ouverture choisie dans Personnalisation.
// Les autres pages se préchargent plus tard, une fois celle-ci affichée (prechargerEnFond, src/lib/precharger.js) :
// neuf d'entre elles partaient d'ici au premier temps mort, donc pendant l'ouverture, et la ralentissaient.
precharger(pageDeChemin(window.location.pathname) || lirePrefs().accueil || 'Home');

// Un déploiement remplace les fragments de l'application, chacun nommé par une
// empreinte. Un onglet resté ouvert garde l'ancienne liste et demande un
// fichier qui n'existe plus : la page refuse alors de s'ouvrir, avec « error
// loading dynamically imported module ». On recharge une fois, ce qui va
// chercher la nouvelle liste. L'horodatage évite la boucle si le fichier
// manque vraiment.
const CLE_FRAGMENT = 'klocka_fragment_recharge';
window.addEventListener('vite:preloadError', (e) => {
  const dernier = Number(sessionStorage.getItem(CLE_FRAGMENT) || 0);
  if (Date.now() - dernier < 30000) return;
  e.preventDefault();
  sessionStorage.setItem(CLE_FRAGMENT, String(Date.now()));
  window.location.reload();
});

if (import.meta.hot) {
  import.meta.hot.on('vite:beforeUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:beforeUpdate' }, '*');
  });
  import.meta.hot.on('vite:afterUpdate', () => {
    window.parent?.postMessage({ type: 'sandbox:afterUpdate' }, '*');
  });
}

// Installable : le service worker n'intercepte rien, il rend seulement
// l'application éligible à « Ajouter à l'écran d'accueil » partout.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
