# État de la plateforme

Écrit le 09/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

6 personnes, 6 582 pages ouvertes, 0 demandes à l'assistant, 28 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 4 970 | 0 | 23 | 09/12/2026 |
| admin.stress@test.local (équipe) | 1 127 | 0 | 2 | 07/12/2026 |
| admin@klocka.local (équipe) | 368 | 0 | 2 | 09/12/2026 |
| test.mandataire@kpartners.fr | 101 | 0 | 0 | 03/12/2026 |
| client.stress@test.local | 16 | 0 | 0 | 05/12/2026 |
| nora.l@klocka.immo | 0 | 0 | 1 | — |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 2 208 (34 %)
- **Dashboard** — 869 (13 %)
- **AdminProjets** — 737 (11 %)
- **Prospection** — 558 (8 %)
- **CrmTwenty** — 484 (7 %)
- **ProjetDetail** — 187 (3 %)
- **Productivite** — 153 (2 %)
- **SimulateurRentabilite** — 148 (2 %)
- **Home** — 124 (2 %)
- **Personnalisation** — 118 (2 %)
- **Statistiques** — 79 (1 %)
- **Monitoring** — 53 (1 %)
- Le reste, sous 1 % : Outils, MandataireBiens, CoutsIA, PlancheCrm, KVacance, Formation, PlancheAnalyse, KData, AdminSuggestions, MandataireProspection, PlancheCashFlow, KPatrimoine, SuiviAppels, Jeux, PlancheDossiers, AdminPresentations, MandataireClients, PlancheVerre, Offres, AdminModeles, PlancheProjet, Emailing, KTransactions, MandataireTableauDeBord, PlancheJeux, Tokimo, MemoireKlocka, KZoning, PlancheFiche, PlancheAppel, PlancheVacance, SuiviExtension, PlancheDossier, PlancheChronologie, KExpertise, SimulateurPublic, SuiviSimulateur, Ressources, AdminBanque, AdminUtilisateurs, KProspective, AppelFenetre, PlancheRichesse, MesPresentations, KFoncier, AccesPages, PlancheMarche, KEstimation, Semaine, MonCompte, MesProjets, Productivit%C3%A9, PlancheDataRoom, VisioEssai, Nouveautes, PlancheAttente, MandataireDossier, MandataireDocuments, SuiviAeo, MandatsMandataires, Suggestions, Feedback, Producitivt%C3%A9, MandataireMarche, MandataireEstimation, PlancheLocataire, ValeurLocative, Appeler, Appels, PlancheTableau, PlancheApresAppel, MandataireProjets, MandataireMandat, PlancheProjets, PlancheImport, Parametres, OffMarket, TokimoAdmin, AdminClients, PlancheAutres, PlancheSuiviPieces, PlancheCartes, Users, Assistant, ALX, SuiviReunion, PlancheCarte, MandataireOffMarket, SuiviCorrections

## Ce que l'IA coûte

458,32 € sur la période, 5 420 appels, 231 118 k jetons. 94 % part en tâche de fond, sans que personne clique. 3 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Non attribué (fond) | 0,09 € par appel | 2 427 | 430,00 € | — |
| Lire le site d'une agence (et le trouver s'il manque) | 0,0061 € par agence | 901 | 6,30 € | 4 s |
| Chercher la page web de la personne appelée | 0,08 € par personne | 44 | 4,25 € | 25 s |
| Ranger une note sur les fiches | 0,02 € par note | 170 | 3,65 € | 5 s |
| Demander quelque chose à l'assistant de l'extension | 0,03 € par demande | 39 | 2,98 € | 11 s |
| Demander quelque chose à l'Assistant Klocka | 0,12 € par message | 27 | 2,31 € | 8 s |
| Lire la page équipe d'une agence | 0,0032 € par agence | 435 | 1,66 € | 2 s |
| Lire un appel et proposer la suite | 0,0011 € par appel | 227 | 1,63 € | 4 s |
| Chercher la presse sur un dossier | 0,20 € par dossier | 5 | 1,14 € | 1 min |
| Demander quelque chose à l'assistant (mandataire) | 0,08 € par demande | 10 | 0,70 € | 24 s |
| Lire le passage devant le bien sur Street View | 0,01 € par bien | 58 | 0,59 € | 7 s |
| Trouver les liens du locataire | 0,09 € par dossier | 5 | 0,33 € | 22 s |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : essai cerveau (0,05 €) · POST /api/admin/presentations-bancaires (0,0096 €) · simulateur (0,0054 €) · essai (0,0013 €) · essai portrait (0,0001 €) · POST /api/fiche-dossier/enregistrements/:id/morceau (0 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · deux recherches web par appel, gardées un mois, sans plafond · des réponses courtes, une réflexion moyenne · sonnet pour lire et parler, haiku 5.5 pour le reste.

## AK, l'assistant dans le chat

27 demandes, 2.51 € en tout soit 0.093 € la demande.

28 actions : 20 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 8 vraiment ratées.
Les ratées, à corriger : noter_appel ×5 · chercher_photos_projet ×2 · mail_agent ×1.
Repris par l'équipe : 2 corrections (« non, pas ça »), 0 compliment, soit 7.4 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : noter_appel ×9 · chercher_photos_projet ×4 · rediger_loi ×3 · corriger_transfert ×3 · preparer_passation ×2 · noter_bien ×2 · mail_agent ×1 · prix_pour_rendement ×1.
Pour qui : Jules 23 · Admin 4 · Nora 1.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 34 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « lire le site d'une agence (et le trouver s'il manque) » à 0,0061 € par agence : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 94 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

