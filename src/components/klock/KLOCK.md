# Klock : description complète pour l'intégration

Klock est le personnage de la page Feedback de Klocka. C'est une petite horloge qui reçoit les feedbacks de l'équipe à la place d'un champ vide. Il s'ennuie quand personne n'est là, réagit quand on arrive, écoute pendant qu'on écrit, demande une précision si c'est flou, travaille, puis confirme.

Son principe : **il est imprévisible**. Deux feedbacks de suite ne se déroulent jamais pareil.

## 1. Les fichiers

| Fichier | Rôle | À modifier ? |
|---|---|---|
| `Klock.tsx` | Le dessin (SVG) et la bulle. On lui donne une action, il la joue. | Non |
| `klock.css` | Les 25 animations et les couleurs des deux thèmes. | Non, sauf les variables de couleur |
| `klock-cerveau.ts` | Le comportement : humeurs, répliques, enchaînements. Hook `useKlock()`. | Oui, pour les phrases et les probabilités |
| `PageFeedback.exemple.tsx` | Une page complète qui assemble le tout, avec une API à brancher. | À adapter à l'app |
| `demo.html` | Démonstration à ouvrir dans un navigateur, sans installation. | Référence visuelle |

Le code est en React et TypeScript, sans autre dépendance. Si l'app n'est pas en React : garder `klock.css` tel quel, copier le SVG de `Klock.tsx` et porter la logique de `klock-cerveau.ts`.

## 2. Consignes pour Claude Code

1. Lire ce document, puis ouvrir `demo.html` pour voir le résultat attendu.
2. Copier `Klock.tsx`, `klock.css` et `klock-cerveau.ts` sans redessiner ni simplifier le SVG.
3. Repérer la page Feedback actuelle et l'endroit où le feedback est enregistré.
4. Assembler la page en suivant `PageFeedback.exemple.tsx`, avec les composants et la navigation de l'app.
5. Brancher le thème clair / sombre de l'app sur la propriété `theme`.
6. Brancher les deux appels serveur décrits en partie 8.
7. Vérifier la liste de la partie 11.

## 3. À quoi il ressemble

Dessin dans un carré de 400 × 400, affiché à 300 px sur la page.

- **Corps :** une horloge ronde, tour pervenche épais, cadran, 12 graduations (4 longues, 8 petites).
- **Oreilles :** les deux aiguilles, plantées en haut du tour. La petite à gauche, la grande à droite. Ce sont elles qui expriment l'humeur : dressées quand il écoute, écartées quand il est content, tombantes quand il est triste ou endormi.
- **Yeux :** deux ronds pleins et **fixes**. Seul le petit reflet à l'intérieur bouge.
- **Mains et pieds :** deux pieds, et des mains rondes sans bras qui apparaissent quand il en a besoin.

Trois règles à ne pas casser :

1. **Les aiguilles passent toujours devant tout**, visage et objets compris. Elles sont dessinées en dernier dans le corps.
2. **Le rond de l'œil ne bouge jamais**, seul le reflet se déplace, de 8 unités au maximum.
3. **Le tour reste pervenche** (`#A6ABF2`) dans les deux thèmes.

## 4. Couleurs

| Élément | Variable | Clair | Sombre |
|---|---|---|---|
| Tour | `--k-tour` | `#A6ABF2` | `#A6ABF2` |
| Cadran | `--k-cadran` | `#FFFFFF` | `#000000` |
| Yeux, bouche, sourcils, grandes graduations | `--k-encre` | `#0B0C16` | `#F4F5FA` |
| Reflet des yeux | `--k-reflet` | `#FFFFFF` | `#000000` |
| Aiguilles, mains, pieds | `--k-membre` | `#0B0C16` | `#F4F5FA` |
| Petites graduations | `--k-grad` | `#8C91C9` | `#8C91C9` |
| Ordinateur, téléphone, tapis | `--k-objet` | `#2B2F7A` | `#4A50B4` |
| Ombre au sol | `--k-sol` | pervenche foncé à 18 % | pervenche à 22 % |

Couleurs fixes des accessoires : ambre `#F2B04B` (ampoule, crayon, point d'interrogation, éclats), vert `#2E9E68` (coche), indigo `#6A70D8` (tasse, loupe, rouleau).

**La page autour**

| Élément | Clair | Sombre |
|---|---|---|
| Fond de page | `#F1EFEA` | `#191919` |
| Carte | `#FFFFFF` | `#262626` |
| Boutons secondaires | `#ECEBE7` | `#383838` |
| Texte | `#111114` | `#FFFFFF` |
| Texte secondaire | `#5C5C66` | `#B4B4C4` |
| Bouton principal | `#111114`, texte blanc | `#FFFFFF`, texte `#111114` |
| Bulle | `#0B0C16`, texte `#F4F5FA` | `#F4F5FA`, texte `#0B0C16` |

Police : celle de l'app (DM Sans dans la maquette).

## 5. Ses 25 actions

| Action (`action`) | Ce qu'on voit | Quand |
|---|---|---|
| `ennui` | Paupières lourdes, tape du pied, bâille | Personne ne lui parle |
| `dodo` | Dort, Zzz | Seul, ou sieste pendant une pause |
| `jongle` | Jongle avec trois balles | Seul |
| `cafe` | Boit un café | Seul, ou en pause |
| `court` | Court sur un tapis | Seul, ou travail quand il est pressé |
| `reveil` | Saute, mains en l'air, éclats | Accueil content |
| `etire` | S'étire en bâillant | Accueil endormi, ou pause |
| `grogne` | Sourcils froncés, petites fumées | Accueil chafouin |
| `supplie` | Mains jointes, grands yeux | Accueil flemmard, feedback très long, erreur |
| `sursaut` | Bondit, yeux écarquillés | Dérangé pendant qu'il dort ou jongle |
| `surpris` | Sourcils levés, point d'exclamation | Accueil ou réaction |
| `pret` | Sourit, suit la souris des yeux | Attend le feedback |
| `ecoute` | Aiguilles dressées, regarde le texte | On est en train d'écrire |
| `comprend` | Hoche la tête, ampoule | Réaction au texte |
| `note` | Écrit sur un carnet | Réaction, ou lecture par le serveur |
| `question` | Penche la tête, point d'interrogation | Demande une précision |
| `non` | Secoue la tête | Champ envoyé vide |
| `ordi` | Lunettes, ordinateur, papiers qui volent | Travail |
| `bricole` | Marteau sur un écrou | Travail |
| `loupe` | Œil agrandi à la loupe | Travail |
| `peinture` | Repeint un mur | Travail |
| `telephone` | Passe un coup de fil | Travail |
| `fini` | Saute, confettis, coche verte | Feedback pris en compte |
| `fier` | Clin d'œil, coche verte | Feedback pris en compte |
| `rire` | Se tortille de rire | On clique sur lui |

## 6. Ses humeurs

Une humeur est tirée au sort à l'ouverture de la page, puis à chaque nouveau feedback (jamais deux fois la même de suite). Elle change l'accueil, les répliques et le rythme.

| Humeur | Part | Accueil type | Particularité |
|---|---|---|---|
| `bonne` | 34 % | « Oh, trop bien ! Un feedback ! » | Rythme normal |
| `flemme` | 19 % | « Oh non… pas un feedback trop long, cette fois. » | Presque une pause sur deux |
| `presse` | 17 % | « Vite, dis-moi ! » | Court souvent, jamais de pause |
| `reveur` | 17 % | « Deux secondes, j'émerge… » | Prend son temps |
| `chafouin` | 13 % | « Mouais. C'est pour quoi ? » | Sourcils froncés, puis il s'adoucit |

Garder `chafouin` rare et toujours le faire finir gentiment (« T'avais raison »). Le but est d'obtenir plus de feedbacks, pas de décourager.

Toutes les phrases sont en haut de `klock-cerveau.ts`. Ton : tutoiement, court, drôle, jamais méchant envers la personne. Garder les répliques sous 50 caractères environ pour que la bulle tienne sur une ligne.

## 7. Le déroulé

### Personne ne lui parle
Il fait une occupation au hasard : `ennui` 34 %, `dodo` 30 %, `cafe` 13 %, `jongle` 13 %, `court` 10 %. Il en change tout seul toutes les 14 à 26 secondes. Bouger la souris ne le réveille pas.

### On clique dans le champ ou sur lui
Il réagit pendant 2,3 à 3,1 s. Dans 40 % des cas, la réaction dépend de ce qu'il faisait (« Hein ? Quoi ? Je dormais pas ! »), sinon de son humeur. Puis il passe en `pret`. Après 28 à 45 s sans rien, il retourne à ses occupations.

### On écrit
- Il passe en `ecoute` et son regard suit le texte qui avance.
- Après une pause de 0,9 à 1,7 s dans la frappe, et à partir de 12 caractères, il réagit (3 fois sur 4).
- Au-delà de 180 caractères, il fait une remarque sur la longueur, une seule fois par feedback.

### On envoie
- Champ vide : `non`, et rien n'est envoyé.
- Sinon : `note` (« Alors, je lis… ») pendant que l'IA lit le feedback.

### Il demande une précision, seulement si nécessaire
La question s'affiche dans la bulle. La carte montre le feedback, des réponses en un clic, un champ libre et un bouton « Je ne sais pas ». Deux questions au maximum par feedback.

### Il travaille
Règle importante : **une seule animation de travail par feedback en général**. Jamais la liste complète à la suite.

- environ 6 fois sur 10 : une seule animation ;
- environ 2 fois sur 10 : deux animations ;
- environ 2 fois sur 10 : une animation, une pause (café, étirement ou sieste), puis la même animation.

Il ne reprend jamais une des deux dernières animations utilisées, sauf `court` quand il est pressé. L'animation dure **autant que le vrai travail** : c'est la réponse du serveur qui l'arrête. Si c'est long, il change de phrase toutes les 7 à 11 s. Si c'est instantané, on garde au moins 1,9 s à l'écran.

### C'est fini
`fini` ou `fier`, avec « Feedback pris en compte ! » dans la bulle et « Les modifications arrivent bientôt » dans la carte, puis le bouton « Envoyer un autre feedback ».

### Ça échoue
Ajouté par rapport à la maquette : `supplie` (« Oups, ça n'est pas parti. On réessaie ? »), avec un bouton « Réessayer ». Le texte n'est jamais perdu.

## 8. À brancher côté serveur

### `useKlock()` : qui appelle quoi

| Ce qui se passe | Appel |
|---|---|
| Clic dans le champ | `klock.reveille()` |
| Clic sur Klock | `klock.touche()` |
| Chaque frappe | `klock.ecrit(texte)` |
| Envoi d'un champ vide | `klock.champVide()` |
| Feedback ou réponse envoyés, l'IA lit | `klock.lit()` |
| L'IA a besoin d'une précision | `klock.demande({ texte, choix })` |
| Le traitement démarre | `klock.travaille(precise)` (`true` s'il y a eu une question) |
| Le traitement est terminé | `klock.termine()` |
| Erreur | `klock.echoue()` |
| Nouveau feedback / nouvel essai | `klock.recommence()` / `klock.recommence(false)` |

Il renvoie aussi l'état à afficher : `action`, `mot`, `humeur`, `phase`, `pause`, `question`.

### Appel 1 : `analyse(texte, precisions)`
L'IA décide si le feedback est assez clair. Réponse attendue :

```json
{ "clair": false, "question": "C'est sur quelle page ?", "choix": ["Assistant", "Dossiers", "Appels", "Simulateur"] }
```

Consigne à donner à l'IA :

> Tu lis un feedback envoyé par un membre de l'équipe Klocka sur l'application interne. Dis si un développeur peut agir dessus sans poser de question : il doit savoir où ça se passe et quel est le problème ou le souhait. Si oui, réponds `{"clair": true}`. Si non, pose UNE seule question, la plus utile, en moins de 50 caractères, en tutoyant, et propose 2 à 5 réponses courtes. Ne redemande jamais une information déjà donnée. Dans le doute, considère que c'est clair. Réponds uniquement en JSON.

Fournir aussi à l'IA la page d'où vient la personne : cela évite la plupart des « C'est sur quelle page ? ».

### Appel 2 : `traite(texte, precisions)`
Enregistre le feedback et lance l'automatisation. L'appel se termine quand le feedback est **pris en compte**, pas quand la modification est en ligne.

À enregistrer : le texte, les précisions, l'auteur, la page d'origine, la date.

## 9. Mise en page

- Colonne centrée : bulle (60 px de haut, réservés même sans texte), Klock (300 px), carte (640 px de large au maximum, arrondi 28 px, 204 px de haut au minimum).
- **Klock est debout sur la carte** : marge basse de −38 px, et la carte passe devant lui (`position: relative`).
- La page ne doit pas sauter quand la bulle apparaît ou change.
- Sur un petit écran : Klock peut descendre à 220 px avec `taille`, la marge basse passe alors à environ −28 px.

## 10. Accessibilité

- Les phrases de Klock sont annoncées aux lecteurs d'écran (`aria-live="polite"`), le dessin est ignoré.
- Avec « Réduire les animations » activé, chaque action garde sa pose sans bouger. C'est déjà dans `klock.css`.
- Boutons et champs : 44 px de haut au minimum.

## 11. À vérifier avant de mettre en ligne

- [ ] Les 25 actions s'affichent comme dans `demo.html`, en clair et en sombre.
- [ ] Les aiguilles passent devant le visage pendant `ordi`.
- [ ] Les ronds des yeux ne bougent pas, seul le reflet suit la souris.
- [ ] Un feedback clair ne déclenche aucune question.
- [ ] « Bof » déclenche une question, et jamais plus de deux.
- [ ] Trois feedbacks de suite donnent trois déroulés différents.
- [ ] Un traitement de 30 s et un traitement instantané s'affichent bien tous les deux.
- [ ] Réseau coupé : le texte est toujours là après « Réessayer ».
- [ ] Changer de page pendant le travail ne provoque pas d'erreur.

## 12. À décider par Jules

1. **« Les modifications arrivent bientôt »** promet que chaque feedback sera appliqué. Si certains peuvent être refusés ou attendent une validation, écrire plutôt « C'est noté, on regarde ça vite ».
2. **Le retour à la personne** quand sa modification est en ligne n'est pas encore dessiné. Une notification avec Klock (`fier`) ferait un bon moment pour lui donner envie d'en renvoyer.
3. **Le fond sombre** de cette page est gris (`#191919`), alors que les autres maquettes sombres de l'app sont sur fond noir. Soit on étend le gris, soit on remet cette page en noir.
