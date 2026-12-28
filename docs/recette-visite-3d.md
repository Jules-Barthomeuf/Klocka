# Recette : la visite virtuelle d'un projet

Lue par la session Claude Code du Mac de Jules quand la veille du clone affiche `VISITE_3D <projetId> · <en ligne|local> · …`
(28 déc. 2026, Jules). Modèle : sa « Visite du local Nancy » faite sur claude.ai, posée en local sur le projet « Nancy 3D ».
Améliorer ce fichier améliore les visites suivantes ; améliorer l'afficheur (`src/lib/visite-3d-moteur.js`,
`src/components/projet/VisiteVirtuelle.jsx`) améliore toutes les visites, anciennes comprises.

## 1. Récupérer la demande

```
node scripts/visite-3d.mjs photos <projetId> [en-ligne]
```

La première ligne donne titre, adresse, surface et la note de l'équipe. Les photos arrivent dans
`server/data/visites/<projetId>/photos/`. Les regarder toutes : pièces, plan (s'il y en a un), façade.

## 2. Fabriquer la visite

Dossier de travail : `server/data/visites/<projetId>/visite/`, avec :

- `p/<piece>.jpg` : panorama équirectangulaire 4096 × 2048 de chaque pièce, rendu à hauteur d'œil (1,5 m), et
  `p/<piece>-s.jpg` en 1024 × 512 (montré d'abord, pendant que le grand charge).
- `m/<niveau>.json` + `m/<niveau>.jpg` : la maquette d'un niveau (facultative). JSON : `p` positions des faces texturées
  (Uint16 en base64, valeur = (v + 10) × 2000), `u` leurs UV (Uint16 normalisés), `q` positions des faces colorées, `i`
  leurs indices (Uint32), `c` leurs couleurs (Uint8 RVB). Le `.jpg` est la texture cuite (4096 × 4096).
- `r/<nom>.jpg` : les vraies photos, réduites (1500 px de large), montrées par « Photo réelle ».
- `visite.json` : la description (voir l'exemple de Nancy, `uploads/visites/<id Nancy 3D>/…/visite.json`) :
  `titre`, `sous_titre`, `depart`, `plan_vue` (viewBox du plan, en mètres), `niveaux` [{`nom`, `maquette`, `plan` (chemin
  SVG en mètres), `indicatif`}], `pieces` [{`id`, `nom`, `sous`, `niveau`, `x`, `y` (mètres sur le plan), `sol` (hauteur
  du sol), `oeil`, `cap` (degrés de départ), `inclinaison`, `photos` (indices dans `photos`), `hors_plan` pour la rue}],
  `liens` [[a, b]] (portes), `escaliers` [{`de`, `vers`, `pos` [x, y, hauteur], `nom`, `sens` u|d}], `photos` [{`src`,
  `legende`}], `maquette` {`centres`, `rayons`, `decalages`, `depart`}, `surfaces` {`total`, `note`, `niveaux`
  [{`nom`, `lignes` [[nom, m²]]}]}, `a_verifier` {`intro`, `points` [{`titre`, `texte`}]}.

Méthode (celle de Nancy) : monter la salle en 3D d'après le plan et les photos (murs, ouvertures, sols, couleurs, mobilier
copié des photos), dans Blender (gratuit, à installer sur le Mac : il n'y est pas au 28 déc. 2026), puis rendre un
panorama par pièce et cuire la maquette. Ce qui est inventé ou incertain va dans `a_verifier`, sans détour.

Ne rien inventer de payant : aucun service ni API facturés. Tout se fait sur le Mac.

## 3. Envoyer

```
node scripts/visite-3d.mjs poser <projetId> server/data/visites/<projetId>/visite [en-ligne]
```

Chaque fichier part seul, puis `fin` vérifie `visite.json` et la présence de chaque fichier demandé. Refusée, rien ne
change : corriger et renvoyer. Acceptée, la visite paraît dans l'onglet Visite et celui qui a lancé est notifié.

## 4. Une modification demandée dans le chat

Le chat « Modifier la visite », sous la visite, fait seul et tout de suite les retouches simples, sans IA
(`server/visite-3d-ordres.js`) : renommer une pièce, sa description, la pièce de départ, cacher ou remettre une pièce,
titre et sous-titre, une surface, un point « à vérifier », « annule ». Le reste arrive ici :
`VISITE_3D <projetId> · <en ligne|local> · modification · <titre> · <message>`.

Règle de Jules (28 déc. 2026) : **ne jamais refaire toute la visite pour une modification**. Seulement ce qui change.

```
node scripts/visite-3d.mjs demande <projetId> [en-ligne]                         # la note (messages en attente) et le fil
node scripts/visite-3d.mjs en-place <projetId> server/data/visites/<projetId>/modif [en-ligne]   # la visite en place, pour travailler
```

- Préparer un dossier de retouche qui ne tient QUE les fichiers changés : `p/<piece>.jpg` et `p/<piece>-s.jpg` des pièces
  refaites, `m/<niveau>.*` si la maquette change, `visite.json` seulement s'il change.
- L'envoyer avec la réponse, une ou deux phrases simples sur ce qui a changé :
  `node scripts/visite-3d.mjs retoucher <projetId> <dossier> [en-ligne] --reponse "Parquet clair posé dans la salle."`
  Les anciens fichiers sont gardés dans `.historique/` du dossier de la visite ; les écrans ne relisent que les fichiers
  retouchés.
- Une question, ou ce qui ne se fait pas sans service payant : répondre sans rien envoyer,
  `node scripts/visite-3d.mjs repondre <projetId> "Chêne ou pin ?" [en-ligne]`.
- Une demande sur l'afficheur lui-même (couleur d'un bouton, disposition) change le code pour toutes les visites : la
  traiter comme un FEEDBACK (limites de Klock), puis `repondre`.
- `poser` (une nouvelle version complète) reste pour « Relancer » avec de nouvelles photos.
