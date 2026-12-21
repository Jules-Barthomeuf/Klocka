# Vénus et Mouchka

Les deux chats de Jules en bas à droite de chaque page, dessinés poil par poil (20 déc. 2026) : Vénus, grise tigrée à
poils longs, et Mouchka, noire et blanche. Le dessin est dans `styles/chat-illustration.js`, la vie des chats dans
`chat.js`.

Sans rapport avec Klocka : rien n'est envoyé nulle part, aucun compte, aucune IA, aucun coût. Les réglages restent dans
le navigateur.

## Ce qu'ils font

- De base, ils dorment (des z montent). Réveillés (caresse, clic, croquettes), ils restent éveillés deux à trois
  minutes : ils clignent, suivent la souris des yeux, battent de la queue, passent d'assis à couché ou allongé. Puis ils
  se couchent et se rendorment. Chaque attention prolonge leur éveil.
- Passer la souris sur un chat le caresse : il ferme les yeux de bonheur, ronronne, des coeurs montent. Endormi, il se
  réveille. L'autre, s'il est réveillé, regarde et réclame (« Et moi ? »).
- Jeu, dans la fenêtre de l'extension : Câlins (par défaut), Plume ou Laser. Avec la plume ou le laser sous la souris,
  ils se réveillent, le suivent des yeux, se tapissent, remuent l'arrière-train et bondissent dessus.
- Un clic : il miaule. Deux clics : une gamelle de croquettes, il mange (aussi par « Des croquettes » dans la fenêtre).
- Attraper un chat et tirer : on déplace les deux le long du bas de l'écran ; ils restent là, sur tous les onglets.
- Clic droit : son nom.
- Seuls les chats prennent la souris : le vide autour laisse passer vers la page.

La fenêtre de l'extension (son icône dans la barre) : les afficher ou non, les cacher sur un site, la taille,
« Les appeler » (ils miaulent), « Les remettre dans le coin ».

Ils n'apparaissent que dans les pages web : pas sur le bureau de l'ordinateur, ni dans les pages internes du
navigateur (nouvel onglet, réglages, boutique d'extensions), ni en plein écran.

## L'installer (Chrome, Chromebook, Edge, Brave, Arc ; Mac, Windows, Linux)

1. Copier le dossier `chat-pixel` sur l'ordinateur (sur un Chromebook : dans « Téléchargements », par exemple).
2. Ouvrir `chrome://extensions` (Edge : `edge://extensions`, Brave : `brave://extensions`).
3. Activer le « Mode développeur » (en haut à droite ; dans Edge, à gauche).
4. « Charger l'extension non empaquetée », puis choisir le dossier `chat-pixel`.
5. Épingler l'icône depuis la pièce de puzzle pour avoir les réglages sous la main.

Les onglets déjà ouverts ne le voient qu'après avoir été rechargés.

Sur un Chromebook géré par une école ou une entreprise, le mode développeur peut être bloqué par l'administrateur :
il faut alors passer par le Chrome Web Store (ci-dessous).

## Firefox

`about:debugging#/runtime/this-firefox`, « Charger un module complémentaire temporaire », puis le `manifest.json` du
dossier (jusqu'à la fermeture de Firefox). Pour de bon : signature gratuite et non publiée sur addons.mozilla.org
(voir `../INSTALLER.md`).

## Le donner à quelqu'un

Zipper le dossier (sans `outils/`), l'envoyer, et la personne suit « L'installer ». Pour une installation en un clic
depuis le Chrome Web Store, il faut un compte développeur Google (5 $ une fois, payés à Google) et une relecture de
quelques jours : à décider par Jules, rien n'est fait.

## Modifier le dessin

Tout le chat est dans `sprite.js` : chaque pose (`assis`, `debout`, `couche`, `allonge`, `etire`, `dort`) pose des ovales
et des traits sur une grille de 48 x 40 ; le contour, les ombres et les traits entre les pattes se calculent ensuite.
Les couleurs sont dans `PALETTE`. Après un changement :

    node extensions/chat-pixel/outils/apercu.mjs /un/dossier

refait les icônes (`images/`) et pose dans `/un/dossier` deux planches de toutes les poses, sur fond clair et sombre.
Puis recharger l'extension dans `chrome://extensions`.
