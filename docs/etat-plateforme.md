# État de la plateforme

Écrit le 28/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

8 personnes, 5 099 pages ouvertes, 0 demandes à l'assistant, 5 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 3 955 | 0 | 3 | 28/12/2026 |
| admin@klocka.local (équipe) | 426 | 0 | 2 | 23/12/2026 |
| admin.stress@test.local (équipe) | 391 | 0 | 0 | 19/12/2026 |
| jules.btmf@gmail.com (équipe) | 143 | 0 | 0 | 19/12/2026 |
| jules@test.local (équipe) | 82 | 0 | 0 | 18/12/2026 |
| client.stress@test.local | 55 | 0 | 0 | 14/12/2026 |
| test.mandataire@kpartners.fr | 41 | 0 | 0 | 03/12/2026 |
| nora@test.local (équipe) | 6 | 0 | 0 | 22/12/2026 |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 1 501 (29 %)
- **DashboardEquipe** — 810 (16 %)
- **Dashboard** — 478 (9 %)
- **AdminProjets** — 454 (9 %)
- **Prospection** — 291 (6 %)
- **Relances** — 224 (4 %)
- **CrmTwenty** — 223 (4 %)
- **SimulateurRentabilite** — 176 (3 %)
- **Productivite** — 174 (3 %)
- **CoutsIA** — 58 (1 %)
- **AdminSuggestions** — 54 (1 %)
- **Statistiques** — 41 (1 %)
- Le reste, sous 1 % : PlancheCrm, SuiviTransactions, Formation, ProjetDetail, Personnalisation, Home, Monitoring, PlancheCashFlow, Notes, Emailing, PlancheProjet, MandataireProspection, PlancheRelances, SuiviSimulateur, MesProjets, MemoireKlocka, MandataireBiens, SuiviAppels, MandataireClients, Tokimo, PlancheSuivis, PlancheAppel, PlancheEntonnoir, SuiviExtension, PlancheDossier, Secrets, PlancheTransactions, Levres, KData, Ressources, PlancheRelation, PlancheRelancesUne, Objectifs, AppelFenetre, PlancheRichesse, MesPresentations, PlancheFiche, Enregistrer, PlanchePriorites, PlancheFicheClient, PlancheVisio, Appeler, AdminPresentations, Offres, MonCompte, PlancheDataRoom, VisioEssai, PlancheRelationLayout, Semaine, Comparateur, AdminClients, PlancheCartesDeal, SuiviAeo, MandatsMandataires, Outils, Suggestions, Feedback, Jeux, Cerveau, Assistant, PlancheMailRelance, PlancheOngletsRelation, ProspectionMandataires, PlancheKanban, Appels, PlancheTableau, Productivit%C3%A9, PlancheRecoupement, PrototypeProjet, PlancheVueRelances, PlancheContexteClient, PlancheChoix, PlancheMomentsForts, PlancheFondFiche, L%C3%A8vres, PlancheTransaction, PlancheDashboard, PlancheFicheClients, PlancheClients, planchevisio, planche-visio, PlancheCalendrier, AdminMandataires, PlancheImport, Parametres, AdminModeles, OffMarket, TokimoAdmin, Producitivt%C3%A9, PlancheAutres, PlancheSuiviPieces, PlancheDossiers, PlancheCartes, Users

## Ce que l'IA coûte

7,81 € sur la période, 1 405 appels, 4 221 k jetons. 12 % part en tâche de fond, sans que personne clique. 46 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Demander quelque chose à l'assistant de l'extension | 0,05 € par demande | 24 | 2,36 € | 15 s |
| Chercher la presse sur un dossier | 0,19 € par dossier | 6 | 1,16 € | 1 min |
| Non attribué (fond) | 0,0081 € par appel | 28 | 0,92 € | — |
| Demander quelque chose à l'Assistant Klocka | 0,19 € par message | 3 | 0,52 € | 8 s |
| Analyser une fiche commerciale | 0,01 € par fiche | 39 | 0,40 € | 5 s |
| Suivre le questionnaire pendant une visio | 0,0026 € par relecture | 125 | 0,32 € | 2 s |
| Chercher la page web de la personne appelée | 0,02 € par personne | 11 | 0,23 € | 5 s |
| Ranger une note sur les fiches | 0,02 € par note | 11 | 0,20 € | 3 s |
| Lire un appel et proposer la suite | 0,0001 € par appel | 60 | 0,17 € | 3 s |
| Résumer une agence avant l'appel | 0,0012 € par agence | 132 | 0,13 € | 7 s |
| Le client simulé d'un essai de visio | 0,0038 € par réplique | 18 | 0,13 € | 5 s |
| Préparer la fiche de sortie d'une visio | 0,05 € par visio | 3 | 0,13 € | 24 s |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : essai effort high (0,10 €) · essai effort medium (0,08 €) · POST /api/paul-ai/demander (0,06 €) · essai cerveau (0,05 €) · POST /api/admin/presentations-bancaires (0,0096 €) · simulateur (0,0072 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · deux recherches web par appel, gardées un mois, sans plafond · des réponses courtes, une réflexion moyenne · sonnet pour lire et parler, haiku 5.5 pour le reste.

## AK, l'assistant dans le chat

3 demandes, 0.57 € en tout soit 0.19 € la demande.

5 actions : 4 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 1 vraiment ratées.
Les ratées, à corriger : mail_agent ×1.
Repris par l'équipe : 0 correction (« non, pas ça »), 0 compliment, soit 0 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : rediger_loi ×3 · mail_agent ×1 · prix_pour_rendement ×1.
Pour qui : Jules 3 · Admin 2.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 29 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « demander quelque chose à l'assistant de l'extension » à 0,05 € par demande : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 12 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

