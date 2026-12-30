# Recette : l'immeuble 3D de l'onglet Copropriété

Lue par la session Claude Code du Mac de Jules quand la veille affiche `COPRO_3D <projetId> · <en ligne|local> · <n> photos · …`.
Rien de payant : la session tourne sur l'abonnement de Jules.

29 déc. 2026, Jules : « sur claude.ai j'ai juste donné le prompt "reproduis cet immeuble en 3D de façon réaliste", je l'ai
lancé, je peux voir où il en est et ensuite je vois le résultat : je veux faire pareil mais dans la plateforme ». Donc :
on construit CET immeuble dans Blender d'après ses photos, comme claude.ai, avec une boîte à outils commune (matières,
lumière, cuisson, export) et un kit commun dans la page (caméra, zones). But : 20 à 30 minutes entre « Lancer » et l'immeuble posé.

## 1. La demande (1 min)

`node scripts/copro-3d.mjs photos <projetId> [en-ligne]` range les photos et `demande.json` dans
`server/data/visites/<projetId>/photos-copro/`. `demande.json` porte la consigne de l'équipe (`note`, à suivre), la
quote-part, les PV d'AG déjà lus dans l'Analyse (`assemblees`) et la visite si elle existe. Regarder toutes les photos.

Dire où on en est, à chaque étape, en une ligne courte que l'équipe voit en direct dans l'onglet :
`node scripts/copro-3d.mjs etape <projetId> "Photos regardées : façade sur rue, toit vu de Google Earth" [en-ligne]`.
Étapes types : photos regardées, façade posée, toit et arrière, voisins et rue, zones des résolutions, vérification.

Sans aucune photo de face (ou de biais) de la façade : ne pas inventer une façade. Poser une étape qui le dit
(« Il manque une photo de la façade depuis la rue ») et s'arrêter là ; la demande reste ouverte.

## 2. Construire l'immeuble dans Blender (15 à 20 min)

29 déc. 2026, Jules : « c'est pas la bonne méthode, le collage des images sur le modèle 3D ». On ne plaque AUCUNE photo.
La méthode est celle de claude.ai et des visites de Nancy et de la Fnac : l'immeuble écrit en code dans Blender, des
matières en recettes calées sur les couleurs des photos, le soleil et le ciel calculés par Cycles, la lumière cuite dans
les textures, un fichier léger pour la page.

1. **L'échelle** : compter étages et travées sur les photos (RDC commercial 3,5 à 4,5 m, étages 2,8 à 3 m, travée 2,5 à
   3 m), croiser avec la vue du ciel et le cadastre si on l'a.
2. **Écrire `server/data/visites/<projetId>/blender/immeuble.py`** avec les fonctions de `scripts/copro-3d/fabriquer.py`
   (à lire : chacune y est expliquée) : `matiere`, `mur` (percé), `fenetre` (appui, coffre et volet roulant, rideau, la
   pièce sombre derrière), `vitrine` (la boutique ou le bureau qu'on voit derrière, store banne), `menuiserie`,
   `garde_corps`, `moulure` (`CORNICHE`, `BANDEAU`), `descente` (avec colliers), `toit`, `lucarne`, `cheminee`, `boite`,
   `cylindre`, `sphere`, `prisme`, `poly`, `texte` (enseignes), et la rue : `arbre` (`feuillage=None` : nu, l'hiver),
   `voiture`, `lampadaire`, `panneau`, `borne`, `marquage`, placés comme sur les photos ; puis `soleil`, `ciel`,
   `exposition`, `vue_depart`, `vue_photo`, `zone`. Les matières vieillissent toutes seules (recoins, coulures, pied de
   mur). Le détail fait le réalisme : chaque fenêtre en `fenetre`, chaque commerce en `vitrine`, les joints de panneaux,
   les descentes, les voitures et arbres vus sur les photos.
   Modèle : celui de MACSF (`server/data/visites/48595789-bd53-4a39-b153-459711ff03b5/blender/immeuble.py`). Le sol (rue,
   trottoir, cour) en `groupe='sol'`, la rue en `groupe='decor'` (déjà le cas des fonctions de rue). Ce qui n'est pas vu
   sur les photos reste sobre. Un soleil franc (force 8 à 10, ciel 0,7) avec `exposition(-1)` : les ombres des balcons
   et des appuis se lisent, c'est ce qui donne le relief.
3. **Comparer** (brouillon, moins d'une minute ; `--sans-cuisson` : les rendus seuls, 10 s ; la toute première fois sur
   un Mac, Blender compile ses calculs GPU, une dizaine de minutes) :
   `/Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/copro-3d/fabriquer.py -- <immeuble.py> <dossier>/brouillon --brouillon --comparer`
   puis regarder `compare-<vue>.png` à côté des photos (`vue_photo` aux mêmes angles) : proportions, travées, couleurs,
   toit. Corriger et recommencer.
4. **Le calcul final** (environ 7 min sur le Mac de Jules, débruitage compris) : la même commande vers `<dossier>/sortie`, sans `--brouillon`.
   Il écrit `maquette.glb` (lumière cuite ; le verre reste vivant pour ses reflets), `zones.json` et `index.html`.
5. **Voir dans la page** : copier `copro.json` dans `sortie/`, puis `node scripts/copro-3d.mjs apercu <projetId> <sortie> [zone]`.

## 3. Les zones et les assemblées : jamais inventées

`copro.json` :

- `zones` [{`id`, `nom`}] : une par partie de l'immeuble visée par une résolution (façade, toiture, cage d'escalier,
  colonne, caves…), chacune déclarée aussi dans la page par `k.zone({ id, nom, objets | boites, vue, cacher })`.
  `cacher` : les murs à rendre transparents pour voir une partie intérieure.
- `assemblees` vient de `demande.json`, rien d'autre : sans PV lu, `assemblees: []`, et le panneau le dit. `lot`
  {`tantiemes`, `total`} vient de la quote-part ; si elle manque, `lot: { total }` seul (le total des tantièmes de la
  copropriété, s'il se lit dans le PV) : les résolutions restent montrées, et le coût pour le lot dit « Quote-part du lot à
  renseigner ». Les comptes et budgets votés ne sont pas des dépenses nouvelles : `cout_texte: "Dans les charges courantes"`.
- Une partie qu'on ne sait pas situer sur l'immeuble (une autre entrée, un autre bâtiment de la résidence) : pas de zone ;
  la résolution reste dans le PV. Une partie située par déduction (vue du ciel) : le dire dans `resume`, « à confirmer ».
- Chaque résolution : `n`, `titre`, `issue` (vote, reporte, refuse, information), `montant` (`null` s'il n'est pas lu),
  `votes`, `zone`, `resume` (ce que dit le PV, sans plus), `aujourdhui` (seulement si une pièce le dit), `pv` (la citation).
- `exemple: true` est réservé aux démonstrations voulues par Jules (Nancy).

## 4. Poser (1 min)

`node scripts/copro-3d.mjs poser <projetId> <sortie> [en-ligne]`. Le serveur vérifie, range la scène dans un dossier
neuf (`uploads/scenes-copro/`), prévient la personne qui a lancé et garde l'ancien immeuble. Une erreur : la lire, corriger,
reposer.

L'ancien format (une description en chiffres, dessinée par `src/lib/copro-3d-moteur.js`, `poser <projetId> <copro.json>`)
reste lu pour les immeubles déjà posés ; on ne s'en sert plus pour un nouvel immeuble.
