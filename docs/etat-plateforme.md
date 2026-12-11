# État de la plateforme

Écrit le 11/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

6 personnes, 6 422 pages ouvertes, 0 demandes à l'assistant, 29 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 4 850 | 0 | 24 | 11/12/2026 |
| admin.stress@test.local (équipe) | 1 051 | 0 | 2 | 10/12/2026 |
| admin@klocka.local (équipe) | 377 | 0 | 2 | 10/12/2026 |
| test.mandataire@kpartners.fr | 101 | 0 | 0 | 03/12/2026 |
| client.stress@test.local | 43 | 0 | 0 | 10/12/2026 |
| nora.l@klocka.immo | 0 | 0 | 1 | — |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 2 116 (33 %)
- **Dashboard** — 886 (14 %)
- **AdminProjets** — 725 (11 %)
- **Prospection** — 561 (9 %)
- **CrmTwenty** — 485 (8 %)
- **ProjetDetail** — 190 (3 %)
- **Productivite** — 153 (2 %)
- **SimulateurRentabilite** — 148 (2 %)
- **Home** — 123 (2 %)
- **Personnalisation** — 113 (2 %)
- **Statistiques** — 79 (1 %)
- **CoutsIA** — 54 (1 %)
- Le reste, sous 1 % : Monitoring, Outils, PlancheCrm, Formation, PlancheAnalyse, SuiviTransactions, AdminSuggestions, SuiviAppels, PlancheCashFlow, KPatrimoine, Jeux, PlancheDossiers, MandataireBiens, AdminPresentations, PlancheVerre, Offres, MandataireProspection, Relances, PlancheProjet, Emailing, AdminModeles, KData, MandataireClients, SuiviSimulateur, PlancheJeux, MesProjets, Tokimo, MemoireKlocka, PlancheFiche, PlancheAppel, PlancheVacance, SuiviExtension, PlancheDossier, PlancheChronologie, Ressources, AdminBanque, AdminUtilisateurs, AppelFenetre, PlancheRichesse, MesPresentations, MandataireTableauDeBord, AccesPages, PlancheMarche, KZoning, Appeler, Semaine, MonCompte, Productivit%C3%A9, PlancheDataRoom, VisioEssai, Nouveautes, PlancheAttente, MandataireDossier, MandataireDocuments, PlancheCartesDeal, SuiviAeo, MandatsMandataires, Suggestions, Feedback, Producitivt%C3%A9, MandataireMarche, MandataireEstimation, PlancheLocataire, ProspectionMandataires, Comparateur, PlancheKanban, Appels, PlancheTableau, KExpertise, PlancheApresAppel, MandataireProjets, MandataireMandat, PlancheProjets, AdminMandataires, PlancheImport, Parametres, OffMarket, TokimoAdmin, AdminClients, PlancheAutres, PlancheSuiviPieces, PlancheCartes, Users, Assistant, ALX, SuiviReunion, PlancheCarte, KFoncier, KTransactions, MandataireOffMarket, SuiviCorrections, SimulateurPublic

## Ce que l'IA coûte

457,99 € sur la période, 5 445 appels, 231 330 k jetons. 94 % part en tâche de fond, sans que personne clique. 3 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Non attribué (fond) | 0,09 € par appel | 2 427 | 430,00 € | — |
| Lire le site d'une agence (et le trouver s'il manque) | 0,0061 € par agence | 905 | 6,32 € | 4 s |
| Chercher la page web de la personne appelée | 0,08 € par personne | 46 | 4,29 € | 24 s |
| Ranger une note sur les fiches | 0,02 € par note | 170 | 3,65 € | 5 s |
| Demander quelque chose à l'assistant de l'extension | 0,03 € par demande | 41 | 3,22 € | 11 s |
| Demander quelque chose à l'Assistant Klocka | 0,12 € par message | 27 | 2,31 € | 8 s |
| Lire la page équipe d'une agence | 0,0032 € par agence | 435 | 1,66 € | 2 s |
| Lire un appel et proposer la suite | 0,0011 € par appel | 229 | 1,63 € | 4 s |
| Chercher la presse sur un dossier | 0,20 € par dossier | 5 | 1,14 € | 1 min |
| Lire le passage devant le bien sur Street View | 0,01 € par bien | 58 | 0,59 € | 7 s |
| Trouver les liens du locataire | 0,09 € par dossier | 5 | 0,33 € | 22 s |
| Résumer une agence avant l'appel | 0,0012 € par agence | 281 | 0,32 € | 4 s |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : essai cerveau (0,05 €) · POST /api/admin/presentations-bancaires (0,0096 €) · simulateur (0,0060 €) · essai (0,0013 €) · essai portrait (0,0001 €) · POST /api/fiche-dossier/enregistrements/:id/morceau (0 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · deux recherches web par appel, gardées un mois, sans plafond · des réponses courtes, une réflexion moyenne · sonnet pour lire et parler, haiku 5.5 pour le reste.

## AK, l'assistant dans le chat

27 demandes, 2.51 € en tout soit 0.093 € la demande.

29 actions : 21 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 8 vraiment ratées.
Les ratées, à corriger : noter_appel ×5 · chercher_photos_projet ×2 · mail_agent ×1.
Repris par l'équipe : 2 corrections (« non, pas ça »), 0 compliment, soit 7.4 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : noter_appel ×9 · rediger_loi ×4 · chercher_photos_projet ×4 · corriger_transfert ×3 · preparer_passation ×2 · noter_bien ×2 · mail_agent ×1 · prix_pour_rendement ×1.
Pour qui : Jules 24 · Admin 4 · Nora 1.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 33 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « lire le site d'une agence (et le trouver s'il manque) » à 0,0061 € par agence : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 94 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

