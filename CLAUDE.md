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
- Le Feedback (page Feedback et bulle en haut à droite) enregistre une remarque, rien de plus : Jules la lit et change son état à la main. Rien ne s'y déclenche tout seul, et rien ne doit s'y brancher.

## Design
- `docs/design-system.md` dit quoi choisir pour tout écran : couleurs par rôle (jetons de `src/design/jetons.json`, jamais d'hexadécimal), les sept tailles de texte, les rayons, les listes en lignes, l'écran scindé chat / aperçu, les documents imprimés, les mots de l'interface. Lisez-le avant tout choix visuel, et reprenez un motif existant plutôt que d'en inventer un.
- Une décision de design prise avec Jules s'y ajoute, datée, pour ne pas avoir à la reposer.

## Vérifications
- `npm run lint`, `npm test` et `npm run build` doivent passer avant un commit.
- Le serveur ne se recharge pas tout seul : `kill $(pgrep -f "node server/index.js")`, le superviseur le relance en une dizaine de secondes.
