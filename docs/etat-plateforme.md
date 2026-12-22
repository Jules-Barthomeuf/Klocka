# État de la plateforme

Écrit le 22/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

9 personnes, 6 652 pages ouvertes, 0 demandes à l'assistant, 21 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 4 998 | 0 | 16 | 22/12/2026 |
| admin.stress@test.local (équipe) | 970 | 0 | 2 | 19/12/2026 |
| admin@klocka.local (équipe) | 359 | 0 | 2 | 22/12/2026 |
| jules.btmf@gmail.com (équipe) | 143 | 0 | 0 | 19/12/2026 |
| jules@test.local (équipe) | 82 | 0 | 0 | 18/12/2026 |
| client.stress@test.local | 55 | 0 | 0 | 14/12/2026 |
| test.mandataire@kpartners.fr | 41 | 0 | 0 | 03/12/2026 |
| nora@test.local (équipe) | 4 | 0 | 0 | 18/12/2026 |
| nora.l@klocka.immo | 0 | 0 | 1 | — |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 1 826 (27 %)
- **Dashboard** — 831 (12 %)
- **DashboardEquipe** — 805 (12 %)
- **AdminProjets** — 663 (10 %)
- **Prospection** — 350 (5 %)
- **CrmTwenty** — 346 (5 %)
- **Relances** — 224 (3 %)
- **Productivite** — 185 (3 %)
- **ProjetDetail** — 176 (3 %)
- **SimulateurRentabilite** — 174 (3 %)
- **Statistiques** — 100 (2 %)
- **Personnalisation** — 87 (1 %)
- Le reste, sous 1 % : Home, AdminSuggestions, CoutsIA, Monitoring, PlancheCrm, SuiviTransactions, Formation, PlancheCashFlow, SuiviAppels, Jeux, PlancheDossiers, AdminPresentations, Notes, Offres, Emailing, PlancheProjet, MemoireKlocka, MandataireProspection, PlancheRelances, SuiviSimulateur, MesProjets, MandataireBiens, PlancheJeux, MandataireClients, Tokimo, PlancheSuivis, PlancheFiche, PlancheAppel, PlancheEntonnoir, SuiviExtension, PlancheDossier, PlancheChronologie, Secrets, PlancheTransactions, Levres, KData, Ressources, AdminBanque, PlancheRelation, PlancheRelancesUne, Objectifs, AppelFenetre, Outils, PlancheRichesse, MesPresentations, PlancheVacance, Enregistrer, PlanchePriorites, PlancheFicheClient, PlancheVisio, Appeler, MonCompte, Productivit%C3%A9, PlancheDataRoom, VisioEssai, Nouveautes, PlancheAttente, Assistant, PlancheRelationLayout, Semaine, Comparateur, AdminClients, PlancheCartesDeal, SuiviAeo, MandatsMandataires, Suggestions, Feedback, Producitivt%C3%A9, Cerveau, PlancheMailRelance, PlancheOngletsRelation, ProspectionMandataires, PlancheKanban, Appels, PlancheTableau, KPatrimoine, PrototypeProjet, PlancheVueRelances, PlancheContexteClient, PlancheChoix, PlancheMomentsForts, PlancheFondFiche, L%C3%A8vres, PlancheTransaction, PlancheDashboard, PlancheFicheClients, PlancheClients, planchevisio, planche-visio, PlancheCalendrier, AdminMandataires, PlancheImport, Parametres, AdminModeles, OffMarket, TokimoAdmin, PlancheAutres, PlancheSuiviPieces, PlancheCartes, Users, ALX, SuiviReunion, PlancheCarte

## Ce que l'IA coûte

16,47 € sur la période, 1 718 appels, 7 397 k jetons. 8 % part en tâche de fond, sans que personne clique. 49 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Chercher la page web de la personne appelée | 0,08 € par personne | 42 | 3,66 € | 22 s |
| Demander quelque chose à l'assistant de l'extension | 0,03 € par demande | 42 | 3,46 € | 11 s |
| Ranger une note sur les fiches | 0,02 € par note | 108 | 2,44 € | 4 s |
| Demander quelque chose à l'Assistant Klocka | 0,11 € par message | 17 | 1,25 € | 7 s |
| Non attribué (fond) | 0,0072 € par appel | 41 | 1,18 € | — |
| Chercher la presse sur un dossier | 0,19 € par dossier | 6 | 1,16 € | 1 min |
| Analyser une fiche commerciale | 0,01 € par fiche | 41 | 0,42 € | 5 s |
| Trouver les liens du locataire | 0,06 € par dossier | 6 | 0,35 € | 20 s |
| Suivre le questionnaire pendant une visio | 0,0026 € par relecture | 125 | 0,32 € | 2 s |
| Lire un appel et proposer la suite | 0,0006 € par appel | 74 | 0,29 € | 3 s |
| Lire une pièce rangée | 0,03 € par pièce | 7 | 0,18 € | 13 s |
| Résumer une agence avant l'appel | 0,0012 € par agence | 137 | 0,14 € | 7 s |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : essai effort high (0,10 €) · essai effort medium (0,08 €) · POST /api/paul-ai/demander (0,06 €) · essai cerveau (0,05 €) · POST /api/admin/presentations-bancaires (0,0096 €) · simulateur (0,0060 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · deux recherches web par appel, gardées un mois, sans plafond · des réponses courtes, une réflexion moyenne · sonnet pour lire et parler, haiku 5.5 pour le reste.

## AK, l'assistant dans le chat

17 demandes, 1.36 € en tout soit 0.08 € la demande.

21 actions : 15 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 6 vraiment ratées.
Les ratées, à corriger : noter_appel ×5 · mail_agent ×1.
Repris par l'équipe : 1 correction (« non, pas ça »), 0 compliment, soit 5.9 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : noter_appel ×8 · rediger_loi ×4 · corriger_transfert ×3 · preparer_passation ×2 · mail_agent ×1 · prix_pour_rendement ×1 · ajouter_prospect ×1 · mail_libre ×1.
Pour qui : Jules 16 · Admin 4 · Nora 1.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 27 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « chercher la page web de la personne appelée » à 0,08 € par personne : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 8 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

