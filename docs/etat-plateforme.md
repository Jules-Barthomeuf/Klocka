# État de la plateforme

Écrit le 03/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

6 personnes, 5 044 pages ouvertes, 0 demandes à l'assistant, 26 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 3 732 | 0 | 23 | 03/12/2026 |
| admin.stress@test.local (équipe) | 1 020 | 0 | 2 | 30/11/2026 |
| admin@klocka.local (équipe) | 156 | 0 | 0 | 27/11/2026 |
| test.mandataire@kpartners.fr | 131 | 0 | 0 | 03/12/2026 |
| jules.btmf@gmail.com (équipe) | 5 | 0 | 0 | 08/11/2026 |
| nora.l@klocka.immo | 0 | 0 | 1 | — |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 1 200 (24 %)
- **Dashboard** — 688 (14 %)
- **CrmTwenty** — 563 (11 %)
- **MandataireBiens** — 446 (9 %)
- **AdminProjets** — 425 (8 %)
- **Prospection** — 424 (8 %)
- **ProjetDetail** — 177 (4 %)
- **Personnalisation** — 127 (3 %)
- **Home** — 115 (2 %)
- **Statistiques** — 73 (1 %)
- **SimulateurRentabilite** — 71 (1 %)
- **Monitoring** — 43 (1 %)
- Le reste, sous 1 % : Outils, MandataireProspection, KVacance, PlancheAnalyse, KData, Productivite, KPatrimoine, PlancheDossiers, AdminUtilisateurs, Jeux, SuiviAppels, AdminSuggestions, MandataireTableauDeBord, Emailing, PlancheVerre, AdminModeles, Offres, AdminPresentations, KTransactions, MandataireClients, PlancheJeux, KZoning, public, CoutsIA, PlancheFiche, PlancheAppel, MemoireKlocka, PlancheVacance, PlancheDossier, PlancheChronologie, KExpertise, MandataireDocuments, SimulateurPublic, MandatsMandataires, AdminBanque, KProspective, Cerveau, Tokimo, KFoncier, AccesPages, PlancheMarche, KEstimation, PlancheDataRoom, VisioEssai, Nouveautes, PlancheAttente, MandataireDossier, AdminClients, AdminMandataires, tokimo, Productivit%C3%A9, Producitivt%C3%A9, Semaine, MandataireMarche, MandataireEstimation, PlancheLocataire, ValeurLocative, SuiviAudience, PlancheApresAppel, MandataireProjets, MandataireMandat, PlancheProjets, Agents, AdminAccesCrm, PlancheAutres, PlancheSuiviPieces, PlancheCartes, Users, SuiviExtension, Assistant, ALX, SuiviReunion, PlancheCarte, MandataireOffMarket, SuiviCorrections, SignerBon, klocka.immo, SuiviMandataires, Automatismes

## Ce que l'IA coûte

464,38 € sur la période, 5 583 appels, 231 644 k jetons. 95 % part en tâche de fond, sans que personne clique. 5 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Non attribué (fond) | 0,09 € par appel | 2 472 | 430,38 € | — |
| Demander quelque chose à l'assistant (mandataire) | 0,03 € par demande | 190 | 6,94 € | 17 s |
| Lire le site d'une agence (et le trouver s'il manque) | 0,0061 € par agence | 897 | 6,25 € | 4 s |
| Ranger une note sur les fiches | 0,02 € par note | 170 | 3,65 € | 5 s |
| Demander quelque chose à l'Assistant Klocka | 0,12 € par message | 28 | 2,36 € | 11 s |
| Demander quelque chose à l'assistant de l'extension | 0,03 € par demande | 30 | 1,79 € | 6 s |
| Suivre le questionnaire pendant une visio | 0,0027 € par relecture | 117 | 0,31 € | 2 s |
| Résumer une agence avant l'appel | 0,0012 € par agence | 194 | 0,24 € | 2 s |
| Lire un enregistrement (rendez-vous, appel) | 0,02 € par lecture | 10 | 0,21 € | 5 s |
| Faire le point de marché (fond) | 0,09 € par ville | 2 | 0,17 € | 1 min |
| Lire une pièce rangée | 0,03 € par pièce | 5 | 0,16 € | 16 s |
| Parler à l'assistant après un appel | 0,0076 € par demande | 19 | 0,15 € | 2 s |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : GET /api/prospection/agents/:id/page (4,14 €) · pages équipe (1,66 €) · POST /api/prospection/mode-appel/pre-lecture (1,17 €) · presse du dossier (1,12 €) · POST /api/prospection/mode-appel/issue (1,06 €) · lire le passage sur Street View (0,57 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · un plafond de 15 € par jour · des réponses courtes, une réflexion moyenne · sonnet partout, le chat compris.

## AK, l'assistant dans le chat

28 demandes, 2.57 € en tout soit 0.092 € la demande.

26 actions : 18 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 8 vraiment ratées.
Les ratées, à corriger : noter_appel ×5 · chercher_photos_projet ×2 · mail_agent ×1.
Repris par l'équipe : 2 corrections (« non, pas ça »), 0 compliment, soit 7.1 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : noter_appel ×9 · chercher_photos_projet ×4 · corriger_transfert ×3 · preparer_passation ×2 · noter_bien ×2 · mail_agent ×1 · prix_pour_rendement ×1 · rediger_loi ×1.
Pour qui : Jules 23 · Admin 2 · Nora 1.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 24 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « demander quelque chose à l'assistant (mandataire) » à 0,03 € par demande : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 95 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

