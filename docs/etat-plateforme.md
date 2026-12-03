# État de la plateforme

Écrit le 03/12/2026 par `npm run etat`, sur les 30 derniers jours. Ne le modifiez pas à la main : il est réécrit.

Ce fichier existe pour qu'une session de travail connaisse l'usage réel avant de proposer quoi que ce soit. Les écrans Suivi et Coûts IA disent la même chose, en plus détaillé.

## Qui travaille

6 personnes, 5 045 pages ouvertes, 0 demandes à l'assistant, 26 actions exécutées.

| Personne | Pages | IA | Actions | Vu le |
| --- | ---: | ---: | ---: | --- |
| jules.b@klocka.immo (équipe) | 3 697 | 0 | 23 | 03/12/2026 |
| admin.stress@test.local (équipe) | 1 020 | 0 | 2 | 30/11/2026 |
| test.mandataire@kpartners.fr | 167 | 0 | 0 | 03/12/2026 |
| admin@klocka.local (équipe) | 156 | 0 | 0 | 27/11/2026 |
| jules.btmf@gmail.com (équipe) | 5 | 0 | 0 | 08/11/2026 |
| nora.l@klocka.immo | 0 | 0 | 1 | — |

## Les pages qui comptent

L'ordre est celui de l'usage, pas celui du menu. Une page en tête mérite le soin qu'on donne à ce qui sert tous les jours ; une page absente de cette liste n'est pas ouverte.

- **Analyse** — 1 200 (24 %)
- **Dashboard** — 697 (14 %)
- **CrmTwenty** — 568 (11 %)
- **AdminProjets** — 425 (8 %)
- **Prospection** — 424 (8 %)
- **MandataireBiens** — 412 (8 %)
- **ProjetDetail** — 177 (4 %)
- **Personnalisation** — 127 (3 %)
- **Home** — 117 (2 %)
- **Statistiques** — 73 (1 %)
- **SimulateurRentabilite** — 71 (1 %)
- **MandataireProspection** — 45 (1 %)
- Le reste, sous 1 % : Monitoring, Outils, KVacance, Productivite, PlancheAnalyse, KData, KPatrimoine, PlancheDossiers, AdminUtilisateurs, Jeux, MandataireClients, SuiviAppels, AdminSuggestions, Emailing, MandataireTableauDeBord, PlancheVerre, AdminModeles, Offres, AdminPresentations, KTransactions, PlancheJeux, KZoning, public, CoutsIA, PlancheFiche, PlancheAppel, MemoireKlocka, PlancheVacance, PlancheDossier, PlancheChronologie, KExpertise, SimulateurPublic, MandatsMandataires, AdminBanque, MandataireDocuments, KProspective, Cerveau, Tokimo, AdminClients, KFoncier, AccesPages, PlancheMarche, KEstimation, PlancheDataRoom, VisioEssai, Nouveautes, PlancheAttente, MandataireDossier, AdminMandataires, tokimo, Productivit%C3%A9, Producitivt%C3%A9, Semaine, MandataireMarche, MandataireEstimation, PlancheLocataire, ValeurLocative, SuiviAudience, PlancheApresAppel, MandataireProjets, MandataireMandat, PlancheProjets, Agents, AdminAccesCrm, PlancheAutres, PlancheSuiviPieces, PlancheCartes, Users, SuiviExtension, Assistant, ALX, SuiviReunion, PlancheCarte, MandataireOffMarket, SuiviCorrections, SignerBon, klocka.immo, SuiviMandataires, Automatismes

## Ce que l'IA coûte

463,08 € sur la période, 5 535 appels, 231 271 k jetons. 93 % part en tâche de fond, sans que personne clique. 5 % des jetons d'entrée sont servis par le cache, à un dixième du prix.

| Geste | Prix courant | Volume | Total | Durée |
| --- | ---: | ---: | ---: | ---: |
| Non attribué (fond) | 0,09 € par appel | 2 472 | 430,38 € | — |
| Lire le site d'une agence (et le trouver s'il manque) | 0,0061 € par agence | 897 | 6,25 € | 4 s |
| Demander quelque chose à l'assistant (mandataire) | 0,03 € par demande | 157 | 5,62 € | 16 s |
| Chercher la page web de la personne appelée | 0,09 € par personne | 39 | 4,14 € | 28 s |
| Ranger une note sur les fiches | 0,02 € par note | 170 | 3,65 € | 5 s |
| Demander quelque chose à l'Assistant Klocka | 0,12 € par message | 28 | 2,36 € | 11 s |
| Lire un appel et proposer la suite | 0,01 € par appel | 229 | 2,30 € | 5 s |
| Demander quelque chose à l'assistant de l'extension | 0,03 € par demande | 30 | 1,79 € | 6 s |
| Lire la page équipe d'une agence | 0,0032 € par agence | 435 | 1,66 € | 2 s |
| Chercher la presse sur un dossier | 0,25 € par dossier | 4 | 1,12 € | 2 min |
| Lire le passage devant le bien sur Street View | 0,01 € par bien | 54 | 0,57 € | 6 s |
| Répondre dans le fil d'un dossier | 0,0047 € par message | 54 | 0,32 € | 3 min |

Le prix courant est la médiane : un dossier hors norme ne doit pas fausser ce qu'on paie d'habitude.

Pas encore rangé dans un geste, à classer dans `server/llm-couts.js` : essai cerveau (0,05 €) · essai (0,0013 €) · essai portrait (0,0001 €) · POST /api/fiche-dossier/enregistrements/:id/morceau (0 €) · POST /api/prospection/mode-appel/morceau (0 €).

## Les leviers sur la dépense

Ce qui attend une décision de Jules. Ne les reproposez pas comme des idées neuves : ils sont mesurés, ils attendent un arbitrage.

- **Postgres et un worker séparé pour l'Assistant Klocka** (une décision) — la veille et les tâches de l'Assistant Klocka hors du processus web. Un seul processus Render porte le web, la veille et les tâches de l'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l'exige : Postgres et un worker à part, la file « À valider » reste la même. `Quand haka_taches dépasse ~200 tâches par jour, ou qu'un redémarrage interrompt des pas externes chaque semaine`
- **Le traitement différé** (une décision) — moitié prix sur tout. L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai. `Concerne la lecture des pièces et la veille, jamais le chat`

Déjà en place, à ne pas défaire : le cache des pièces · le texte du pdf plutôt que ses images · ne pas relire une pièce inchangée · le prix annoncé avant de relire · un mail écarté n'est plus rejugé · la veille toutes les quinze minutes · deux recherches web par appel, gardées un mois, sans plafond · des réponses courtes, une réflexion moyenne · sonnet pour lire et parler, haiku 5.5 pour le reste.

## AK, l'assistant dans le chat

28 demandes, 2.57 € en tout soit 0.092 € la demande.

26 actions : 18 réussies, 0 questions posées (il manquait une information), 0 doublons évités, 8 vraiment ratées.
Les ratées, à corriger : noter_appel ×5 · chercher_photos_projet ×2 · mail_agent ×1.
Repris par l'équipe : 2 corrections (« non, pas ça »), 0 compliment, soit 7.1 % des demandes corrigées. C'est le chiffre à faire baisser.

Ce qu'il a fait : noter_appel ×9 · chercher_photos_projet ×4 · corriger_transfert ×3 · preparer_passation ×2 · noter_bien ×2 · mail_agent ×1 · prix_pour_rendement ×1 · rediger_loi ×1.
Pour qui : Jules 23 · Admin 2 · Nora 1.

## Ce qu'il faut en retenir

- L'écran de travail, c'est **Analyse** : 24 % des pages ouvertes. Une régression y coûte plus cher qu'ailleurs.
- Le geste le plus cher est « lire le site d'une agence (et le trouver s'il manque) » à 0,0061 € par agence : tout ce qui évite de le refaire vaut mieux qu'une optimisation de jetons.
- 93 % de la dépense part sans personne devant l'écran : la veille et les tâches de fond se règlent, elles ne se surveillent pas.

