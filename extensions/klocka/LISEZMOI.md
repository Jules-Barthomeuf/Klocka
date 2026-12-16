# Klocka dans le navigateur

Un clic sur l'icône en haut à droite ouvre le chat de l'assistant Klocka, dessiné d'après la maquette de Jules
(28 nov. 2026) : fond noir, la roue des réglages à gauche (taille du texte, « Ouvrir dans une fenêtre à part » : une
fenêtre qu'on déplace et redimensionne, qui garde sa place), « Klocka » au centre et la croix ; le nom de la conversation, « Conversation WhatsApp lue »
et l'interrupteur pervenche ; l'assistant avec le portrait choisi dans Klocka ; la saisie et l'envoi. « Lier »,
l'historique, le crayon et les réglages ont été retirés le même jour ; l'adresse de Klocka est dans reglages.js
(https://app.klocka.immo ; localhost se pose dans le stockage pour essayer en local).

- dessous, la conversation ouverte (WhatsApp Web, ou Google Chat sur chat.google.com, message privé ou espace) ou la
  boîte (Gmail) et son interrupteur : une conversation non activée n'est jamais lue, pour les conversations personnelles.
  Google Chat (28 nov. 2026) se lit et s'écrit comme WhatsApp ; les messages arrivent à Klocka sous la même forme
  (« [15:25, 24/11/2026] Maxime PAMA: … », « Vous » pour soi), canal « chat ». Le Chat glissé dans Gmail n'est pas lu :
  il faut ouvrir chat.google.com ;
- l'assistant ouvre par une question (« Que veux-tu faire avec Paul Dz ? ») et des pilules : « Répondre à Paul »,
  « Ranger dans Klocka », « Copier la conversation » ;
- en bas, la saisie : c'est l'assistant de la plateforme (même moteur, mêmes outils : dossiers, projets, fiches,
  rappels, notes), avec la conversation ou le mail ouvert en contexte (POST /api/extension/assistant, en flux). Il a trois
  outils de plus, que le navigateur exécute à sa demande (server/ak/extension.js) : lire une autre conversation activée
  de la même application (l'extension l'ouvre par la liste de gauche, la lit, revient), poser un brouillon dans la case de réponse (rien n'est envoyé), ranger
  la conversation par « Ce que j'en retiens » (cocher, puis « Ranger » ou « Laisser »). Exemples : « écris à Paul pour
  lui demander des précisions sur la question de Christophe Lepas », « fais-moi un résumé du dossier KFC » ;
- un chat par conversation et par onglet, retrouvé à la réouverture.

Pas de pré-analyse ni de transfert ici (Jules, 28 nov. 2026) : une fiche reçue se transfère toujours à sourcing@.

Le travail se fait dans le fond (`fond.js`) : la fenêtre peut se fermer, elle retrouve où on en est. Côté serveur :
`POST /api/extension/repondre` (server/fiche-dossier/repondre.js) et les routes de la fiche du dossier.

Gmail, WhatsApp Web et Google Chat changent leur page de temps en temps : si la lecture ou l'écriture casse, c'est dans
`gmail.js`, `whatsapp.js` ou `gchat.js` (les sélecteurs), rien d'autre.

## Le mode visio (28 nov. 2026)

Pendant une visio de découverte sur Google Meet ou Teams dans le navigateur (meet.google.com, teams.microsoft.com,
teams.live.com ; l'appli Teams de bureau n'est pas visible d'une extension), un panneau posé à droite de la page suit
le questionnaire de découverte de Paul (`server/visio/questionnaire.js`, un canevas à remplacer par sa version finale).
Il s'ouvre par la fenêtre de l'extension ou Cmd + K sur la page ; il se déplace par son
en-tête, change de taille par son coin, se réduit en pastille, et garde sa place.

- « Démarrer l'enregistrement » : `visio-page.js`, chargé dans le monde de la page dès son ouverture, prend les deux
  voix dans la visio même (la piste envoyée pour Paul, les pistes reçues pour le client). Ni partage d'écran ni capture
  d'onglet : le même moyen pour Chrome, Firefox et Safari. Une page Meet ouverte avant l'installation de l'extension se
  recharge AVANT de rejoindre l'appel.
- Le fond (`fond.js`) relaie chaque voix au relais de transcription de Klocka (Voxtral temps réel), avec un jeton de
  dix minutes (`POST /api/visio/jeton`) : la page de la visio n'a pas la session de Klocka.
- Les répliques partent toutes les huit secondes (`/api/visio/seances/:id/repliques`) ; Klocka relit au plus toutes
  les vingt secondes avec un modèle rapide et coche chaque question (réponse nette ou « à creuser »), avec la citation
  exacte. Une ligne se déplie : la question, la relance, la réponse et sa citation. Après 25 minutes, les ★ qui
  manquent se signalent.
- « Terminer et valider » : le ressenti de Paul (bloc R), dicté ou écrit ; « Préparer la fiche » relit toute la visio
  (modèle principal, une demi-minute) ; la fiche de sortie se corrige champ par champ ; « OK, ranger dans Klocka »
  la range sur la fiche du client (nouvelle ou retrouvée par son nom) et dans Twenty, comme un appel enregistré, avec
  la transcription. Rien ne part avant ce OK ; « Abandonner » ne range rien. Sur la fiche client de Klocka, la partie
  « Découverte » montre chaque réponse avec sa citation.
- Une page rechargée retrouve la visio en cours (en pause, à reprendre).

## Les modes : Assistant, Notes, Visio, Message (29 nov. 2026, Jules)

Un clic sur l'icône ouvre la fenêtre sous l'icône, comme avant (le panneau latéral, essayé le 29 nov. 2026, a été
retiré : Jules préfère la fenêtre ; « Ouvrir dans une fenêtre à part », dans la roue, reste ouverte d'une conversation
à l'autre). L'accueil (« Que veux-tu faire ? », titre balayé d'un gris comme le Dashboard)
liste les quatre modes, celui de la page en couleur d'accent ; pas de rond autour des icônes, pas de case « Ouvrir
directement » (retirées par Jules). Dans un mode, rien sous la barre : une flèche à gauche de la roue ramène à l'accueil.
Le panneau visio a la même flèche, en haut à gauche : l'accueil s'affiche à sa place, dans la page (`fenetre.html?
dansPage=1` dans un cadre) ; « Visio » ramène le panneau, la croix ferme tout ; l'enregistrement continue.
- **Assistant** : le chat de la plateforme (`/api/extension/assistant`, canal « libre ») ; chaque échange rejoint
  l'Historique de la page Assistant. « Lier » (le bouton du chat de la plateforme, sans contour) cherche une fiche ; ce
  qu'on écrit avec une fiche liée passe par « Ce que j'en retiens ». Le « + » de la barre : une nouvelle conversation.
- **Notes** : la même Note que l'onglet Note de l'Assistant, en texte libre, enregistrée une seconde après la frappe.
- **Message** : le mode d'avant sur la conversation ouverte (Google Chat : un message sans en-tête est de l'auteur du
  message du dessus ; il n'y a plus de « ? »).
- **Visio** : le panneau sur la page.

## Les réglages de la roue (29 nov. 2026, Jules)

Taille du texte ; thème Sombre ou Clair ; couleur Basalte, Prusse, Azur, Émeraude, Framboise, Graphite ou Pétrole, celles de la plateforme (`apparence.js`, commun
à la fenêtre et au panneau, clé `apparence`) ; Agenda : « Connecter » ouvre la connexion de l'agenda Google dans Klocka
(lecture seule, celle des absences). Avec l'agenda, le panneau visio retrouve l'événement de la visio ouverte (par son
lien Meet, Teams ou Zoom, sinon celui en cours) et nomme le client avant l'appel (`GET /api/visio/agenda`) ; l'adresse
de l'invité sert au mail de suite.

## Découverte ou Présentation (29 nov. 2026, Jules)

Avant l'appel, le panneau demande la sorte de visio. Découverte : le questionnaire. Présentation (pour l'équipe qui
présente des projets à un client) : pas de questionnaire, la transcription prend la place ; après, l'avis du client sur
chaque projet (intéressé, à creuser, pas intéressé, son ressenti et ses mots), corrigeable dans l'œil ou le chat, puis
la fiche client (« Présentation » sous la Découverte, la plus récente d'abord ; la transcription est avec l'appel dans
« Ses appels »), Twenty, le mail et la relance.

## Après la visio : comme le mode appel (29 nov. 2026, Jules)

« Terminer et valider » ouvre le chat dans le panneau : l'assistant relit la visio (sa frise de raisonnement), puis
« Voici ce que je propose » : Maintenant (Créer ou Compléter la fiche client, Contact Twenty CRM, Email au client), puis
la relance à sa date ; chaque étape a son œil (le détail, modifiable : la fiche, ce qui part dans Twenty, le mail, la
relance) et son interrupteur (la fiche ne se décoche pas). Dessous, la fiche du client. On précise en écrivant ou en
dictant (« confiance 4 sur 5 », « pas de mail », « relance lundi ») : `POST /api/visio/seances/:id/assistant` change les
actions et la fiche. Valider fait tout : la fiche client (et sa fiche dans les Fiches), Twenty, le mail depuis la boîte
connectée, la relance dans « À faire ». Puis « Tout est complété », en blanc, une ligne cochée par chose faite.

## Un mail s'écrit dans Gmail, jamais dans le chat de la plateforme (30 nov. 2026, Jules)

« Mets un mail à Jean Bozec pour obtenir les documents sur La Vida » : l'assistant prenait l'outil de mail de la plateforme, dont le brouillon partait dans le chat de Klocka (que la petite fenêtre ne montre pas), avec « écris envoie ». Dans l'extension, ces outils (`mail`, `mail_agent`, `mail_libre`, `preparer_mail`, `retoucher_brouillon`, `envoyer_mail`) sont retirés (`OUTILS_MAIL_PLATEFORME`) : un mail s'écrit avec `poser_brouillon`, et la personne l'envoie elle-même. Pour un autre destinataire ou un autre sujet que le fil ouvert, `poser_brouillon` prend `nouveau`, `a` (l'adresse, trouvée dans la plateforme ou Twenty CRM) et `objet` : `gmail.js` ouvre une fenêtre « Nouveau message », remplit le destinataire et l'objet, et pose le texte ; si le destinataire n'a pas pu être rempli, l'assistant le dit avec l'adresse.

## Les écrans d'attente, au milieu (30 nov. 2026, maquette de Jules)

Une conversation pas encore activée, une boîte Gmail pas activée, « Ouvre un mail » ou « Ouvre une conversation », l'extension éteinte, un accès à autoriser, une page à recharger : le même écran (`ecranCentre`), au milieu de la fenêtre, la petite étoile, la phrase en blanc (16 px, 600), un seul bouton pervenche dessous (« Activer pour cette discussion », « Activer pour cette boîte »…), rien d'autre jusqu'à « Un problème ? ». Tant que la conversation n'est pas activée, ni la ligne d'état ni l'interrupteur ne s'affichent au-dessus.

## « Résumer » à la place de « Copier la conversation » (30 nov. 2026, Jules)

En mode Message, à côté de « Répondre à … » : « Résumer la conversation » (WhatsApp, Google Chat) ou « Résumer le fil » (Gmail). L'assistant de l'extension, qui a le fil sous les yeux (et le client et le bien reconnus), répond en trois lignes : « En bref : », « Décidé : », « En suspens : » (ce qui reste à faire et qui le doit). Rien n'est posé dans la case. « Copier la conversation » est retirée.

## L'essai dans le menu des sortes de visio (30 nov. 2026, Jules)

« Dans Sorte de visio, à droite, Essai, à la place de l'icône dans la barre du haut ; enlève la petite phrase sous le nom du mode, mets une infobulle. » La fiole quitte la barre : « Essai » (la fiole et le mot) est à droite du titre « Sorte de visio » et lance d'un clic l'appel joué tout seul, dans la sorte choisie. Les deux sortes ne montrent que leur nom ; ce qu'elles font (« Les questions de Paul, cochées pendant l'appel », « L'avis du client sur chaque projet montré ») passe en infobulle au survol.

## L'essai à droite de la barre (30 nov. 2026, Jules)

« Le mode essai, un truc comme Sorte de visio mais à droite : on clique dessus et ça lance. » L'essai n'est plus dans le menu : une fiole à droite de la barre (avant Réduire), visible avant l'appel, lance d'un clic l'appel joué tout seul, dans la sorte de visio choisie (Découverte ou Présentation). Le menu « Sorte de visio » garde ses deux choix, sans icône à gauche.

## La même barre partout, les ronds de la trame (30 nov. 2026, Jules)

« Le truc Klocka en haut, il n'est pas à la même place partout ; je veux que la barre du dessus soit la même. » Le panneau visio prend la barre de la fenêtre de l'extension : 44 px, un filet dessous, la flèche à 8 px du bord, « Klocka » au milieu avec son balayage, des outils de 30 px gris pâle ; il garde seulement ses outils en plus (le menu ou Recommencer, Réduire, Fermer).

Dans la trame et les questions, « En attente » devient un rond vide à la couleur d'accent, qui se remplit et se coche quand la question a sa réponse (« À creuser » et « Manque » restent en mots). Le test du micro écrit « Clique sur le micro pour tester », « Parle pour tester » et « Micro OK » en pervenche (la couleur d'accent), et ses barres sont devenues les trois ondes de la dictée de la plateforme.

## Un seul mode de son (30 nov. 2026, Jules)

« En écouteurs ça marche, en haut-parleur non, alors que je n'ai pas d'écouteurs ; on met qu'un mode, qui marche pour les deux. » Le choix Haut-parleur / Écouteurs est retiré : les deux voix sont toujours prises séparément dans la visio (la sienne dans ce que la visio envoie, celle du client dans ce qu'elle reçoit), ce qui ne dépend pas de ce qui sort du son, la visio retirant déjà de son micro l'écho du client. L'ancien haut-parleur rouvrait le micro brut, que Firefox ne donnait pas pendant que Meet le tenait : la transcription ne recevait rien (« can't flush audio before sending any audio bytes »). Le test du micro et la dictée du ressenti ouvrent le micro depuis le panneau lui-même (`micDirect`), avec les réglages de la visio ; la page ne sert plus qu'à prendre les voix de la visio. La section qui suit reste pour l'histoire.

## Le son : haut-parleur ou écouteurs (28 nov. 2026, Jules)

« Paul fera les calls avec le son, sans les écouteurs. » Avant de lancer, le panneau propose « Haut-parleur » (par
défaut) ou « Écouteurs », choix gardé d'une visio à l'autre.
- Haut-parleur : le micro est pris brut (sans annulation d'écho, qui effacerait la voix du client sortie des
  haut-parleurs, ni réduction de bruit ni gain automatique). Il entend toute la pièce : une seule voix, « salle »,
  envoyée sans nom (« — … » dans la transcription) ; la consigne de lecture fait démêler qui parle par le sens. Permet
  aussi de tout essayer seul, en jouant Paul et le client.
- Écouteurs : les deux voix prises séparément dans la visio (la piste envoyée, les pistes reçues), comme avant.

## Recommencer, diagnostic, Firefox (28 nov. 2026)

- L'icône « Recommencer » (flèche en arc) de l'en-tête du panneau clôt la visio à toute étape sans rien envoyer, après
  une confirmation dans le panneau (pas de boîte du navigateur : peu sûre depuis une extension dans Firefox).
- Pendant l'enregistrement, une ligne de diagnostic : « Son reçu » ou « Aucun son du micro », l'état de la
  transcription (prête, connexion, reconnexion, erreur), « Lu par Klocka il y a n s » ; et les derniers mots entendus.
- Firefox : la règle de sécurité par défaut des extensions MV3 y contient `upgrade-insecure-requests`, qui changeait
  la connexion `ws://localhost` du relais en `wss://` (refusée) : la transcription restait en « reconnexion ». Le
  manifeste pose donc sa propre règle (`content_security_policy.extension_pages`). Le son passe de la page au panneau
  en texte (base64), Firefox filtrant les tampons binaires entre la page et l'extension.
- Essayé dans Firefox 161 sans fenêtre (WebDriver BiDi, faux micro, page servie à meet.google.com, Klocka factice) :
  panneau par Cmd + K, haut-parleur, transcription, lecture, Recommencer.

## La fiche se prépare en arrière-plan (29 nov. 2026)

« Préparer la fiche » répondait « Could not establish connection. Receiving end does not exist » : la demi-minute de
lecture attendait dans un seul message entre le panneau et le fond de l'extension, que le navigateur endormait avant
la réponse. Désormais `POST /terminer` rend tout de suite (séance « preparation », server/visio/seance.js
`lancerPreparation`), le panneau relit la séance toutes les deux secondes jusqu'à « a_valider » ou l'erreur, et tout
message au fond qui tombe sur un fond endormi est retenté une fois. Une préparation coupée (serveur relancé) revient à
son état d'avant au bout de trois minutes. Planche de tous les moments du panneau : https://claude.ai/artifact/Tj6AfiWM1fNoVL9zGZfMgm


## Réécrire le brouillon à sa place (29 nov. 2026, Jules)

Dans Gmail, « Plus chaleureux », « Plus court » ou toute demande sur le ton reprend le brouillon déjà dans la case, avec
les retouches faites à la main : l'extension le lit (ce qui est avant la signature et le mail cité) et l'envoie à
l'assistant (`contexte.brouillon`), qui le réécrit en entier ; le nouveau texte prend la place de l'ancien, la signature
et le mail cité restent. Pareil dans une fenêtre « Nouveau message ».

## Le client et le bien du fil (29 nov. 2026, Jules)

« En mode Message, sur WhatsApp ou Gmail, l'assistant reconnaît le client et le bien dont il parle, puis répond à partir de l'analyse du dossier au lieu de répondre en général. » Avant que le modèle ne lise le fil, `server/extension-dossier.js` cherche, sans modèle :

- **la personne en face** : le titre de la conversation WhatsApp, les noms du fil, et dans Gmail les adresses des expéditeurs (celles de l'équipe écartées) ;
- **le bien** : celui du client que le fil évoque (son nom, sa ville, sa rue, son locataire : « le local de Lorient » est le sien à Lorient, pas les autres dossiers de Lorient) ; sinon un bien que le fil nomme ; sinon les deux biens que sa fiche lui lie, le plus avancé d'abord, et le modèle choisit d'après la question ou la demande.

Le dossier lu est celui que lit l'assistant de la plateforme (`etat_projet`, `etat_dossier`) : notre analyse des pièces en premier (la clause, la pièce, la page), les chiffres et le simulateur, puis les notes de l'équipe en court. La consigne dit de répondre avec le chiffre ou la clause, de dire qu'on vérifie ce qui n'y est pas, et de ne pas recopier au client ce qui reste interne (notes, avis de l'agent, négociation, autres clients). Le raisonnement montre « Je reconnais Christophe LEPAS », « Je relis le dossier « MACSF » ». La pilule « Répondre à … » lit le même dossier. Google Chat (entre collègues) et le mode Message hors messagerie n'en font pas.

## Avant l'appel : le nom, le son, le micro, la trame (30 nov. 2026, Jules)

L'écran d'avant l'appel, de haut en bas (Haut-parleur / Écouteurs retiré le même jour, voir « Un seul mode de son ») : « Questionnaire de découverte », le nom du client, Haut-parleur / Écouteurs, le test du micro (seize barres à l'accent qui suivent le niveau, « Parle pour tester », puis « Micro OK » en menthe dès qu'une voix est entendue, « Micro refusé » sinon), puis « Votre trame » (les trois premières indispensables, « Tout voir »). La transcription n'y est plus : elle commence avec l'appel. Le test démarre au clic sur le micro (« Clique sur le micro pour tester » ; sans ce geste, le navigateur laisse le son de la page muet), un second clic l'arrête ; il ouvre le micro (`visio-page.js`, voix « test », brut en haut-parleur comme l'appel), rien n'est transcrit, et « Démarrer l'enregistrement » prend la suite. Le nom, le son et le micro sont à la même distance l'un de l'autre (12 px, l'écart de `.milieu`).

Une page de visio ouverte avant une mise à jour de l'extension garde l'ancien script de la page (`visio-page.js`, chargé dans la page même, qui ne part qu'avec elle) : il ne connaissait pas le test du micro, et rien ne bougeait. Le panneau et le script parlent désormais par un protocole numéroté (`PROTOCOLE`, à monter des deux côtés quand un ordre change) : le nouveau script s'installe à côté de l'ancien, qui se tait. Si rien ne revient trois secondes après le clic, le panneau dit « Je n'entends rien : recharge la page ». Le test dit aussi où il bloque : « Micro refusé : autorise-le (barre d'adresse) », « Autorise le micro (barre d'adresse) » (une demande restée sans réponse), « Aucun micro trouvé », « Micro occupé par une autre application », « Son bloqué : clique encore sur le micro », « Le micro ne donne aucun son » ; un clic sur un test bloqué le relance. Chaque étape s'écrit aussi dans la console de la page (« [Klocka visio] test du micro »).

## Le mode du site d'office, l'ordre de l'accueil (30 nov. 2026, Jules)

« Quand j'arrive dans Google Meet, ça doit directement ouvrir le questionnaire de découverte, dès que je clique sur l'extension, pas « Que veux-tu faire » ; si je vais dans Message, pareil ; et on peut toujours revenir en arrière. » Au clic sur l'extension : sur Meet ou Teams, le panneau visio s'ouvre sur la visio de départ choisie dans la roue (Découverte ou Présentation) ; dans Gmail, WhatsApp ou Google Chat, le mode Message. La flèche ramène à l'accueil, qui ne vaut que pour la fenêtre ouverte : au clic suivant, le mode du site revient. Un mode choisi dans l'onglet (Assistant, Notes) est gardé. L'accueil se lit dans l'ordre Message, Assistant, Visio, Notes.

## L'appel joué tout seul, et le panneau ouvert d'office (30 nov. 2026, Jules)

« Je ne veux pas utiliser ma voix, je veux juste pouvoir faire comme un mode essai dans l'appel. » Dans le menu du panneau (le hamburger, avant l'appel), « Essai » se coche ; « Lancer l'essai » tire un prospect au sort (ou, en Présentation, un client inventé et deux projets récents de la plateforme), puis l'appel se joue tout seul, sans micro : Paul et le client sont écrits par Klocka par morceaux de douze répliques (`dialogueEssai`, server/visio/essai.js ; la première arrive en une dizaine de secondes, la suite s'écrit pendant que le début défile) et défilent dans la transcription au rythme de la parole. Le questionnaire se coche comme dans un vrai appel ; Pause arrête le défilement ; « Terminer et valider » mène au chat, à la fiche et aux actions. Au OK, rien ne part (client de test « Essai · le nom », ni Twenty, ni mail, ni relance), et « Tout est complété » le dit.

« Lorsqu'on va dans un site de visio, ça doit automatiquement ouvrir le truc visio lorsqu'on clique sur notre extension. » Sur Meet ou Teams, la fenêtre de l'extension pose le panneau et se ferme ; elle reste sur l'accueil quand on y revient exprès (la flèche du panneau), ou quand l'extension n'a pas encore l'accès à la page.

La page `/VisioEssai` (le client simulé qui répond à ta voix) reste là, sans entrée dans le menu.

## L'essai de visio (30 nov. 2026, Jules)

« Il faut qu'on travaille vraiment sur la visio de Paul : un mode essai qui me permet de faire comme si je faisais un vrai call, avec soit un prospect, soit un client, et qu'on fait la présentation. » Dans le menu du panneau (le hamburger, avant l'appel), « Faire un essai » ouvre la page `/VisioEssai` de Klocka. On y choisit la découverte avec un prospect (tiré parmi six profils d'investisseurs) ou la présentation à un client (inventé, ou un vrai client joué d'après sa fiche, avec les projets à présenter), et son caractère : ouvert, méfiant, pressé, bavard.

Le panneau se pose seul sur la page (le manifeste la charge comme Meet) et tout suit le vrai chemin : ton micro, la transcription, le questionnaire coché en direct, la fiche, le chat d'après, les actions. En face, le client simulé (`server/visio/essai.js`) répond quand tu te tais (1,8 s de silence), environ deux secondes plus tard, à voix haute (la voix française du navigateur) ; sa réplique entre dans le panneau nommée « Client », telle qu'il l'a dite, et ce que le micro entend pendant qu'il parle n'est pas transcrit. Au OK, rien ne part : la fiche va sur un client de test « Essai · le nom » (jamais le vrai client), ni Twenty, ni mail, ni relance ; le reçu dit ce qui serait parti.

## Les pièces jointes du mail ouvert (30 nov. 2026, Jules)

Dans Gmail, l'assistant lit les pièces jointes du fil ouvert : « relis le compromis et fais-moi les observations pour le client », « quel taux dans l'offre de prêt ? », « compare au dossier ». `gmail.js` donne la boîte ouverte, l'identifiant du fil et de ses messages (les `data-legacy-…` que Gmail garde dans la page) et les noms des pièces à l'écran ; `server/extension-pieces.js` lit les pièces dans Gmail avec l'accès de lecture de la boîte connectée (le fichier ne passe jamais par le navigateur).

- `lire_piece_jointe` : le texte du PDF page par page (« --- page 3 --- »), 60 000 caractères d'un coup, la suite par `pages`. Un scan ou une photo est transcrit une fois par le modèle (geste « Lire une pièce jointe scannée », une minute pour huit pages), puis relu sans repayer.
- `ranger_piece_jointe`, sur demande seulement : la pièce va dans la Data Room du dossier, par le même dépôt que l'écran, qui la classe et la fait lire par l'analyse des pièces.
- Qui lit quoi : sa propre boîte, une boîte qu'on a connectée (sourcing@ est à Jules), ou un admin. Une boîte non connectée, ou connectée sans la lecture, se dit en clair.
- Avec le client et le bien reconnus dans le fil, la pièce se compare à notre analyse et à la LOI.

## Suite du 29 nov. 2026 (Jules)

- « Un problème ? » tout en bas de chaque écran de la fenêtre (pas dans le panneau visio) : la page Feedback de Klocka.
- Panneau visio : plus de bascule Découverte / Présentation ; « Klocka » au milieu de l'en-tête et, avant l'appel, un
  menu hamburger pour choisir la sorte de visio. Elle s'ouvre sur « Visio de départ », réglée dans la roue (Découverte
  par défaut).
- La fenêtre posée dans la page (la flèche du panneau) marche dans Firefox : sans accès aux onglets ni à la mémoire de
  session dans un cadre, elle demande les onglets au fond (`onglet:*`, réservé aux pages de l'extension) et les chats
  sont rangés dans la mémoire locale, vidée au démarrage du navigateur.

## L'icône (29 nov. 2026, Jules)

L'étoile de Jules, blanche sur fond noir (`images/etoile-source.png`, 1024 px), recadrée au plus près de l'étoile (ses
pointes touchent presque les bords) pour rester lisible dans la case de 16 px de la barre (`images/icone-etoile2-<taille>.png`). Au démarrage, le fond remet l'icône du
manifeste (`action.setIcon({})`) : quelques versions avaient posé une autre image, que Firefox gardait. Chaque
changement d'icône prend des noms de fichiers neufs : Firefox garde l'image d'un fichier déjà connu.

## L'assistant se signe de l'étoile (29 nov. 2026, Jules)

Dans la fenêtre et dans le chat d'après la visio, les messages de l'assistant portent l'étoile de Klocka, sans fond, à la
couleur du texte, à la place du portrait choisi dans Klocka. Les portraits (`images/haka-*.png`) sont retirés de
l'extension.

## L'autorisation de lire, demandée en arrivant (7 déc. 2026, Jules)

« Ça n'écrit plus dans la case de message dans WhatsApp ; lorsqu'on arrive sur la conversation, on doit pouvoir faire comme avant, autoriser à lire ou non. » L'accueil du 6 déc. laissait écrire à l'Assistant sur une conversation jamais autorisée : il ne la voyait pas et rendait un texte à copier. La fenêtre demande maintenant d'abord, sur chaque nouvelle conversation (ou boîte Gmail) : « Autoriser la lecture » ou « Ne pas lire ». Le refus est gardé (`refus`, storage.local) et ne se redemande pas ; l'accueil porte « Autoriser la lecture » après un refus, « Ne plus lire » sinon. Une messagerie dont le script ne répond pas (accès à donner, page à recharger) le dit aussi d'emblée, avec « Continuer sans lire ». Une conversation autorisée sans message lisible reçoit tout de même le brouillon.

## La calculatrice (7 déc. 2026, Jules)

« Lorsqu'on ouvre un mail avec des chiffres, une calculatrice apparaît directement ; rajoute ce mode dans l'extension. » `calcul.js` lit les chiffres d'un texte (montants, %, m²) et calcule une opération écrite à la française ; `calculatrice.js` la dessine ; `gmail-calcul.js` la pose en bas à droite de Gmail quand le mail ouvert porte au moins deux chiffres, dont un montant de 1 000 € ou plus. Seulement dans une boîte dont la lecture est autorisée. Sans IA, sans réseau. Un clic sur un chiffre du mail le met dans l'opération ; le prix, le loyer à l'année et la surface reconnus donnent loyer ÷ prix, prix et loyer au m², et se corrigent. Depuis le 15 déc. 2026 (Jules : « juste un rond en bas à droite avec l'icône de calculatrice, on peut l'ouvrir »), seul un rond apparaît ; un clic ouvre la calculatrice, la croix la referme en rond. « Calculatrice dans les mails », dans la roue, l'arrête partout. Dans la fenêtre, « Calculatrice » est un raccourci de l'accueil, sur toutes les pages. Tests : `server/extension-calcul.test.js`.

## Appel de stratégie et essai d'appel (12 déc. 2026, Jules)

- La « Découverte » devient l'**appel de stratégie** : le client a signé, on parle de ses doutes, de ses craintes, du projet qu'il veut et de ceux qu'il refuse. Le questionnaire est dans `server/visio/questionnaire.js` (codes K et J ajoutés) ; la clé interne reste `decouverte`.
- **Essai d'appel**, dans les raccourcis de l'accueil de l'extension, sur toutes les pages : un onglet `/VisioEssai?joue=strategie` s'ouvre, le panneau s'y pose et l'appel entre Paul et un client inventé se joue tout seul, sans micro. Sur l'écran d'avant l'appel du panneau, un bouton « Essai : regarder un appel de stratégie joué » fait de même. Au OK, rien ne part (client de test, ni Twenty, ni mail, ni relance).
- L'essai joué tient en une trentaine de secondes (12 déc. 2026, Jules) : 18 à 24 répliques denses, où chaque question reçoit une réponse ; elles sont écrites par le modèle rapide, avec un premier morceau de 6 répliques. Chaque réplique s'affiche 0,4 s plus 25 ms par mot, 1,8 s au plus. Côté serveur, la relecture a lieu toutes les 2 s, et une dernière relecture est faite à la fin.
