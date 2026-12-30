## Approach
- Read existing files before writing. Don't re-read unless changed.
- Thorough in reasoning, concise in output.
- Skip files over 100KB unless required.
- No sycophantic openers or closing fluff.
- No emojis or em-dashes.
- Do not guess APIs, versions, flags, commit SHAs, or package names. Verify by reading code or docs before asserting.

## Dépenses
- Avant toute tâche coûteuse, s'arrêter, dire ce qu'elle va coûter et attendre le oui de Jules (7 déc. 2026, pour toutes les sessions). Le mode autonome ne dispense pas de demander, et un oui vaut pour cette tâche seulement.
- Est coûteux : un service payant appelé pour de vrai (IA, Google, Apollo, Equimmox, Data-B…), un traitement ou une recherche en masse, une tâche de fond ou un automatisme qui appellerait un service payant, plusieurs agents ou un workflow, un gros chantier de code.
- La demande tient en quelques lignes : ce qui sera fait, le coût estimé (et ce qui n'est pas mesuré), l'option gratuite ou moins chère s'il y en a une.
- Par défaut, se servir de ce qui est déjà en base. Ne jamais lancer une recherche payante que Jules n'a pas demandée.

## Continuité
- `docs/etat-plateforme.md` dit l'usage réel : qui travaille, quelles pages comptent, ce que l'IA coûte par geste, et les leviers qui attendent une décision. Lisez-le avant de proposer une amélioration, une refonte ou une économie : ce fichier évite de reproposer ce qui est déjà mesuré ou déjà en place.
- Il est écrit par le serveur au démarrage puis une fois par jour, et à la main par `npm run etat` (`npm run etat -- 90` pour 90 jours). Écrit, jamais édité : une correction se fait dans `server/etat-plateforme.js` ou dans les leviers de `server/llm-couts.js`.
- Le Feedback (page Feedback et bulle en haut à droite) enregistre une remarque, rien de plus : Jules la lit et change son état à la main. Rien ne s'y déclenche tout seul, et rien ne doit s'y brancher. Seule exception (12 déc. 2026, Jules) : l'équipe peut y répondre à la main, et l'auteur voit la réponse dans son app (avis, page Feedback, portable relié) ; voir `server/feedback-reponses.js`. Et quand l'équipe passe une remarque à « Fait », son auteur en est remercié dans l'app, pas sur le portable (18 déc. 2026, Jules).

## Design
- `docs/design-system.md` dit quoi choisir pour tout écran : couleurs par rôle (jetons de `src/design/jetons.json`, jamais d'hexadécimal), les sept tailles de texte, les rayons, les listes en lignes, l'écran scindé chat / aperçu, les documents imprimés, les mots de l'interface. Lisez-le avant tout choix visuel, et reprenez un motif existant plutôt que d'en inventer un.
- Une décision de design prise avec Jules s'y ajoute, datée, pour ne pas avoir à la reposer.

## Vérifications
- `npm run lint`, `npm test` et `npm run build` doivent passer avant un commit (exception : la retouche seulement visuelle ou de texte, voir Déployer).
- Le serveur ne se recharge pas tout seul : `kill $(pgrep -f "node server/index.js")`, le superviseur le relance en une dizaine de secondes.

## Déployer (9 déc. 2026, Jules : « que ça aille hyper rapidement »)
- Rien ne part en ligne sans que Jules le demande. Quand il dit « déploie » (ou « mets en ligne », « pousse »), on y va tout de suite : pas de question, pas de récapitulatif avant, sauf si une vérification échoue.
- Par défaut, on déploie tout l'arbre, le travail des autres sessions compris. Seulement certains fichiers si Jules le précise.
- Vérifications lancées en même temps, pas l'une après l'autre : `npm run lint & npm test & npm run build & wait`, en regardant le code de sortie de chacune. Pour une retouche seulement visuelle ou de texte (CSS, classes, libellés), lint et build suffisent, sans `npm test`.
- Puis, sans attendre autre chose :
  1. `git rev-list --count HEAD..origin/main` doit valoir 0 (sinon, intégrer d'abord).
  2. Commit, puis `git push origin HEAD:l0-fondations HEAD:main`.
  3. Lancer le déploiement par l'API, sans attendre que Render voie le push : POST `https://api.render.com/v1/services/srv-dbq19gou01pc739i1h20/deploys` avec `{"commitId": "<sha>"}`, clé `RENDER_API_KEY` du `.env`, jamais affichée.
  4. Suivre jusqu'à `live` (3 à 4 min, compter une minute de coupure), puis vérifier `https://klocka-fra.onrender.com/api/health`.
- Message final : une ligne avec le commit et « en ligne », ou ce qui a échoué.

## Le clone (18 déc. 2026, Jules)
- Une session Claude Code ouverte dans VS Code (abonnement de Jules, aucune facture) surveille par `node scripts/veille-clone.mjs` (outil Monitor, sans IA, une ligne = un réveil ; Monitor dure 30 min au plus : le réarmer).
- `FEEDBACK <id>` (autonome depuis le 22 déc. 2026, Jules) : lire la remarque, le code et les limites (`node scripts/clone-api.mjs GET /api/clone/limites`, cochées par Jules sur /LimitesKlock). Si chaque geste nécessaire est Oui : poser la carte de travail (POST `/api/clone/propositions` avec `autonome: true`, `etape`), faire la modification en tenant `etape` à jour (`avancer` avec `etape`), lint et tests, puis `avancer` à `fait` avec une note de trois lignes (la carte dit « C'est bon, c'est fait en local »). Si un geste est Non ou absent de la liste : UNE proposition ordinaire `{ remarque_id, remarque, auteur, probleme, proposition, question?, fichiers }` qui dit quel geste il faut, et ne rien coder avant la réponse. En cas de doute sur un geste, il est Non.
- `REPONSE <id>` : oui ou « autre » (suivre son texte) : faire la modification, lint et tests, puis `avancer` à `fait` (avec une note). Non : `avancer` à `non`. Toujours marquer `lue: true`. Chaque décision et sa raison s'ajoutent à la mémoire pour penser comme lui.
- `MISE_EN_LIGNE` (13 h et 20 h) : Jules a autorisé d'avance ces mises en ligne groupées des corrections qu'il a validées : la procédure de « Déployer », puis POST `/api/clone/feedbacks/<remarque_id>/fait` en ligne (l'auteur est remercié dans l'app) et `avancer` à `en_ligne`. Rien d'autre ne part en ligne sans lui.
- `MODELE_3D <dealId> · <en ligne|local> · …` (22 déc. 2026, Jules) : l'équipe a déposé des captures Google Earth d'un bien. `node scripts/immeuble-3d.mjs captures <dealId>` (ajouter `en-ligne` si la ligne le dit), regarder chaque image, écrire la fiche de l'immeuble en JSON (champs et bornes : `ficheValide` de `server/deal/immeuble-3d.js` ; couleurs en `#rrggbb` prises sur les images, étages RDC compris, travées = fenêtres par étage sur rue, toit `ardoise|tuiles|zinc|terrasse`, `mansarde`, `vitrine.store` si un store se voit, `balcons` = numéros d'étage à balcon par fenêtre, `balcons_filants` = étages à balcon sur toute la largeur, `parement` `pierre|enduit|brique`, `rdc` `vitrine|fenetres`, `garde_corps` si les fenêtres descendent au plancher derrière un garde-corps, `voisins` gauche/droite avec leur `toit` ; des photos de l'intérieur donnent `interieur` : `activite` `boutique|restaurant|cafe|bureau|vide`, `surface_m2` si dite, `sol` `parquet|carrelage|beton|moquette|tomettes`, `sol_couleur`, `murs`, `mobilier`, `accent`, `eclairage` `chaud|froid`, `elements` vus parmi `ELEMENTS` ; une fiche peut ne porter que `interieur`), puis `node scripts/immeuble-3d.mjs poser <dealId> <fiche.json> [en-ligne]`. Une fiche, rien d'autre : pas de modèle, pas de code. Jules l'a autorisé d'avance, en ligne compris.
- `VISITE_3D <projetId> · <en ligne|local> · …` (28 déc. 2026, Jules : « les admins mettent les photos, ça fait le truc et on le voit en 3D dans la page ») : l'équipe a déposé les photos d'un local dans l'onglet Visite d'un projet puis « Lancer ». Suivre `docs/recette-visite-3d.md` : `node scripts/visite-3d.mjs photos <projetId> [en-ligne]`, fabriquer la visite (panoramas, maquette, `visite.json`, au modèle du projet « Nancy 3D »), puis `node scripts/visite-3d.mjs poser <projetId> <dossier> [en-ligne]`. Rien de payant ; ce qui est inventé va dans `a_verifier`. Une ligne `· modification ·` vient du chat « Modifier la visite » : recette, partie 4 ; jamais toute la visite refaite, seulement les fichiers changés (`retoucher … --reponse`), ou `repondre`.
- `COPRO_3D <projetId> · <en ligne|local> · …` (29 déc. 2026, Jules : « un module d'import séparé pour la visite 3D et la copropriété », puis « faire pareil que sur claude.ai, mais dans la plateforme ») : l'équipe a déposé des photos de l'extérieur dans l'onglet Copropriété d'un projet, une consigne si besoin, puis « Lancer ». Suivre `docs/recette-copro-3d.md` : `node scripts/copro-3d.mjs photos <projetId> [en-ligne]`, construire l'immeuble dans Blender (`scripts/copro-3d/fabriquer.py` : matières en recettes, aucune photo plaquée, lumière Cycles cuite dans les textures), dire chaque étape (`etape`), vérifier (`--comparer`, `apercu`), puis `poser <projetId> <sortie> [en-ligne]`. Rien de payant, et aucun PV d'AG inventé.
- Jamais : un service payant appelé, une donnée supprimée, un geste hors des limites cochées sans son oui.
