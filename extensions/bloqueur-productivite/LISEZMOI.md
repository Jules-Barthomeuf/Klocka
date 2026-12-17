# Bloqueur du temps de travail

Une extension pour Firefox, Chrome (Arc, Brave, Edge) et Safari qui ferme les sites choisis dans la page Productivité
de Klocka pendant les temps de travail, et les rouvre aux pauses et après la fin de la journée.

## Installer

Voir `extensions/INSTALLER.md` (Firefox, Chrome, Safari). Puis ouvrir la page Productivité de Klocka une fois : elle
envoie la journée à l'extension et affiche « Bloqueur actif dans ce navigateur ».

## Comment ça marche

- La page Productivité envoie la journée (début, fin, pauses, sites) à chaque changement ; l'extension la garde.
  Une journée changée sur un autre appareil arrive à la prochaine ouverture de la page dans ce navigateur.
- Toutes les 30 secondes, l'extension regarde l'heure : pendant le travail, les sites renvoient vers une page
  « Ce site attend la pause » qui dit quand vient la prochaine ; les onglets déjà ouverts y passent aussi.
- Le calcul (`journee.js`) est une copie courte de `src/lib/productivite.js` : à changer des deux côtés.

## Le point de travail (17 déc. 2026, pour Jules seul)

L'icône de l'extension est un point : **vert** au travail, **rouge** sur un site ou une app qui distrait (avec une
notification « Vous n'êtes plus en train de travailler ») ou après 3 minutes sans clavier ni souris, **gris** quand le
mode est coupé. Un clic sur l'icône : le temps travaillé aujourd'hui, le nombre de distractions, l'interrupteur du mode,
et en bas les listes de sites et d'apps (modifiables).

- Une distraction compte au-delà de 3 secondes ; une vidéo regardée sans toucher le clavier reste une distraction ;
  une visio (Meet, Teams, Zoom, FaceTime…) sans toucher l'ordi reste du travail ; écran verrouillé ou ordi en veille =
  pause.
- Les apps du Mac (hors navigateur) : un petit programme (`hote/`) dit à l'extension quelle app est devant, par
  `lsappinfo` (aucune autorisation à donner). À relier une fois : `extensions/bloqueur-productivite/hote/installer.sh`
  (Firefox ; pour Chrome, `installer.sh <id de l'extension>`), puis recharger l'extension. Il faut que le navigateur
  soit ouvert pour que rien ne soit compté.
- Tout reste dans le stockage de l'extension, jour par jour (temps de travail, distraction, pause, et chaque passage
  avec son heure), 60 jours. Rien ne part sur un serveur.
- Le calcul est dans `presence.js`, testé par `server/presence-productivite.test.js`.
