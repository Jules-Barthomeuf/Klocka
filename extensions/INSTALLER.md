# Installer les extensions Klocka

Trois extensions, un même code pour Firefox, Chrome (et Arc, Brave, Edge) et Safari :

- `klocka` : écrire la réponse au message ouvert dans Gmail, WhatsApp Web ou Google Chat (chat.google.com), et ranger
  une conversation WhatsApp ou Google Chat sur les fiches de Klocka. Rien ne part sans vous : le brouillon est posé dans la case, vous l'envoyez.
  Pendant une visio Google Meet ou Teams (dans le navigateur, pas l'appli de bureau), le mode visio : le questionnaire
  de découverte dans un panneau à droite, rempli au fil de la conversation (voir `klocka/LISEZMOI.md`).
- `chat-pixel` : un petit chat en pixels en bas à droite des pages, sans lien avec Klocka (voir son LISEZMOI.md).
- `point-de-travail` (Jules seul) : un point vert ou rouge qui mesure le temps de travail et les distractions, sans rien bloquer (voir son LISEZMOI.md).

Il faut être connecté à Klocka dans le même navigateur, avec un compte de l'équipe.

## Ouvrir l'assistant

Depuis la 1.11.0 (8 déc. 2026), l'extension agit aussi sur Yousign et Google Drive : Firefox peut demander d'autoriser
`yousign.app` et `drive.google.com` (`about:addons`, Klocka, Permissions). Les pièces d'un mail se rangent si la boîte Gmail
est connectée à Klocka, avec la lecture.

Depuis la 1.9.0 (7 déc. 2026), l'icône ouvre un panneau à côté de la page. Chrome le met à droite. Firefox le met à gauche
tant qu'on ne l'a pas déplacé : dans ses réglages de barre latérale, la passer à droite, une fois pour toutes (une
extension ne peut pas le faire). Safari garde la petite fenêtre.

L'icône Klocka est dans la barre (Firefox l'y pose ; dans Chrome, l'épingler depuis la pièce de puzzle), et
**Option + K** (Alt + K sur PC) ouvre l'assistant depuis n'importe quelle page. Dans WhatsApp Web, Gmail et Google
Chat, **Cmd + K** (Ctrl + K sur PC) l'ouvre aussi : c'est la page qui l'écoute (raccourci.js), Firefox ne laissant pas
Cmd + K à une extension ; dans Firefox, il ouvre la fenêtre à part. Dans un mail en cours d'écriture, Gmail garde
Cmd + K pour « insérer un lien ». Option + K se change dans Firefox :
`about:addons`, la roue, « Gérer les raccourcis des extensions ».

## Firefox

- Pour essayer : `about:debugging#/runtime/this-firefox`, « Charger un module complémentaire temporaire », puis le
  fichier `manifest.json` du dossier. Il reste jusqu'à la fermeture de Firefox.
- Pour de bon : Firefox n'installe que des extensions signées par Mozilla. La signature est gratuite et ne publie
  rien (« non listée ») : un compte sur addons.mozilla.org, ses clés d'API, puis `web-ext sign` donne un fichier
  `.xpi` que chacun installe d'un double-clic.
- Firefox demande l'accès aux sites à part : dans `about:addons`, l'extension, onglet « Permissions », autoriser
  l'accès à WhatsApp, Gmail, Google Chat, Google Meet, Teams et Klocka.

## Chrome, Arc, Brave, Edge

`chrome://extensions` (ou `arc://extensions`…), « Mode développeur », « Charger l'extension non empaquetée », puis le
dossier. Elle reste installée.

### Mettre à jour

(15 déc. 2026, Jules ; tutoriel de l'équipe dans le Tour du jour du 15 déc., `src/lib/tour-du-jour.js`) :
télécharger le .zip depuis le Drive et le dézipper dans un endroit où il restera, supprimer l'ancienne Klocka dans
`chrome://extensions`, « Mode développeur », « Charger l'extension non empaquetée », le dossier dézippé ; l'épingler,
recharger Gmail et réautoriser la lecture des boîtes (les réglages partent avec l'ancienne).

## Safari

Safari demande une petite application qui porte l'extension, faite avec Xcode (gratuit, sur l'App Store) :
`xcrun safari-web-extension-converter extensions/klocka`, puis « Run » dans Xcode, puis Safari > Réglages >
Extensions. Sans compte développeur Apple (99 € par an), il faut cocher « Autoriser les extensions non signées »
dans le menu Développement, à chaque lancement de Safari ; avec le compte, l'application se signe et s'installe une
fois pour toute l'équipe.

## Où pointe l'extension

L'extension parle à Klocka en ligne (`https://app.klocka.immo`), avec la session du navigateur : il faut y être connecté.
Rien à régler pour l'équipe. Sur une extension chargée en développement (celle de Jules), la roue montre en plus un
choix « Klocka : En ligne / Local » (localhost:5173) ; installée normalement, ce choix n'apparaît pas (29 nov. 2026).
