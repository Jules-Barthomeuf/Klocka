# Point de travail (17 déc. 2026, pour Jules seul)

Une extension qui mesure le vrai temps de travail. Elle ne bloque rien : on va où on veut, elle compte.

L'icône est un point : **vert** au travail, **rouge** sur un site ou une app qui distrait (avec une notification
« Vous n'êtes plus en train de travailler ») ou après 3 minutes sans clavier ni souris, **gris** quand le mode est
coupé. Un clic sur l'icône : le temps travaillé aujourd'hui, le nombre de distractions, l'interrupteur du mode, et en
bas les listes de sites et d'apps (une par ligne).

- Une distraction compte au-delà de 3 secondes ; une vidéo regardée sans toucher le clavier reste une distraction ;
  une visio (Meet, Teams, Zoom, FaceTime…) sans toucher l'ordi reste du travail ; écran verrouillé ou ordi en veille =
  pause.
- Les apps du Mac (hors navigateur) : un petit programme (`hote/`) dit à l'extension quelle app est devant, par
  `lsappinfo` (aucune autorisation à donner). À relier une fois : `extensions/point-de-travail/hote/installer.sh`
  (Firefox ; pour Chrome, `installer.sh <id de l'extension>`), puis recharger l'extension. Le navigateur doit être
  ouvert pour que le temps soit compté.
- La caméra (18 déc. 2026) : `hote/regard` (Swift, Vision d'Apple, sur le Mac, aucune image gardée ni envoyée)
  regarde 2 à 3 fois par seconde s'il y a un visage devant l'écran et où pointe la tête. Ne pas regarder l'écran plus
  de 30 s, ou ne plus être devant depuis 10 s, c'est la pause, et le temps depuis le départ repasse du travail à la
  pause (on ne travaillait plus) ; regarder l'écran sans toucher le clavier (lire), c'est du travail.
  En visio, regarder ses notes reste du travail, partir non. La fenêtre donne le pourcentage du jour : sur le temps
  devant l'ordi, la part au travail les yeux sur l'écran. « Régler le regard » : 8 s à balayer l'écran des yeux, qui
  fixent ce qui compte comme « l'écran » (sans réglage, seule la présence compte). Interrupteur pour couper la caméra ;
  elle s'éteint aussi mode coupé ou écran verrouillé. `installer.sh` le compile en une petite app, Regard.app, ouverte par l'hôte : macOS demande la caméra pour « Regard »
  la première fois (Firefox ne transmet pas sa permission aux programmes qu'il lance).
- Tout reste dans le stockage de l'extension, jour par jour (temps de travail, distraction, pause, et chaque passage
  avec son heure), 60 jours. Rien ne part sur un serveur.
- Aucun lien avec Klocka : la page Productivité et le bloqueur de sites sont retirés le même jour (Jules : des pauses
  posées à la main ne disaient pas le vrai temps).
- Le calcul est dans `presence.js`, testé par `server/point-de-travail.test.js`.
